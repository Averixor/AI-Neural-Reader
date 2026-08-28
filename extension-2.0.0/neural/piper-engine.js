(() => {
  "use strict";

  const CATALOG = Object.freeze({
    uk: Object.freeze({
      language: "uk",
      voiceId: "uk_UA-ukrainian_tts-medium",
      modelPath: "neural/models/uk/uk_UA-ukrainian_tts-medium.onnx",
      configPath: "neural/models/uk/uk_UA-ukrainian_tts-medium.onnx.json",
      defaultSpeaker: 2,
      directText: true
    }),
    ru: Object.freeze({
      language: "ru",
      voiceId: "ru_RU-denis-medium",
      modelPath: "neural/models/ru/ru_RU-denis-medium.onnx",
      configPath: "neural/models/ru/ru_RU-denis-medium.onnx.json",
      defaultSpeaker: 0,
      directText: false
    })
  });

  const MAX_INFERENCE_CHARS = 280;
  const SILENCE_MS = 90;
  const runtimeBaseUrl = chrome.runtime.getURL("neural/runtime/");
  let activeVoice = null;
  let activeLoad = null;
  let inferenceQueue = Promise.resolve();

  if (!globalThis.ort?.InferenceSession || typeof globalThis.AI_NTTS_RU_G2P?.phonemize !== "function") {
    throw new Error("Local Neural runtime did not load");
  }

  ort.env.wasm.wasmPaths = runtimeBaseUrl;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;

  function normalizeLanguage(language) {
    const normalized = String(language || "").trim().toLowerCase().replace("_", "-");
    if (normalized === "uk" || normalized.startsWith("uk-")) return "uk";
    if (normalized === "ru" || normalized.startsWith("ru-")) return "ru";
    return "";
  }

  function descriptorFor(language) {
    return CATALOG[normalizeLanguage(language)] || null;
  }

  function isSupported(language) {
    return Boolean(descriptorFor(language));
  }

  function splitText(text, maxLength = MAX_INFERENCE_CHARS) {
    const normalized = String(text || "").replace(/\s+/g, " ").trim();
    if (!normalized) return [];
    if (normalized.length <= maxLength) return [normalized];
    const sentences = normalized.match(/[^.!?…]+[.!?…]*/gu) || [normalized];
    const chunks = [];
    let current = "";

    const flush = () => {
      const value = current.trim();
      if (value) chunks.push(value);
      current = "";
    };

    for (const sentenceValue of sentences) {
      const sentence = sentenceValue.trim();
      if (!sentence) continue;
      if (sentence.length <= maxLength) {
        if (`${current} ${sentence}`.trim().length > maxLength) flush();
        current = current ? `${current} ${sentence}` : sentence;
        continue;
      }
      flush();
      let piece = "";
      for (const word of sentence.split(/\s+/u)) {
        if (`${piece} ${word}`.trim().length > maxLength) {
          if (piece) chunks.push(piece);
          if (word.length > maxLength) {
            for (let offset = 0; offset < word.length; offset += maxLength) {
              chunks.push(word.slice(offset, offset + maxLength));
            }
            piece = "";
          } else {
            piece = word;
          }
        } else {
          piece = piece ? `${piece} ${word}` : word;
        }
      }
      current = piece;
    }
    flush();
    return chunks;
  }

  async function readJson(path) {
    const response = await fetch(chrome.runtime.getURL(path), { cache: "force-cache" });
    if (!response.ok) throw new Error(`Local Neural config unavailable: HTTP ${response.status}`);
    return response.json();
  }

  async function releaseActiveVoice() {
    const previous = activeVoice;
    activeVoice = null;
    if (previous?.session?.release) {
      try {
        await previous.session.release();
      } catch (_) {
        // A stale offscreen document may already have released the WASM session.
      }
    }
  }

  async function loadVoice(language) {
    const descriptor = descriptorFor(language);
    if (!descriptor) throw new Error(`Local Neural does not support ${language}`);
    if (activeVoice?.language === descriptor.language) return activeVoice;
    if (activeLoad?.language === descriptor.language) return activeLoad.promise;

    const promise = (async () => {
      await releaseActiveVoice();
      const config = await readJson(descriptor.configPath);
      const session = await ort.InferenceSession.create(
        chrome.runtime.getURL(descriptor.modelPath),
        {
          executionProviders: ["wasm"],
          graphOptimizationLevel: "all",
          executionMode: "sequential"
        }
      );
      activeVoice = {
        language: descriptor.language,
        descriptor,
        config,
        session,
        loadedAt: Date.now()
      };
      return activeVoice;
    })();
    activeLoad = { language: descriptor.language, promise };
    try {
      return await promise;
    } finally {
      if (activeLoad?.promise === promise) activeLoad = null;
    }
  }

  function directTextIds(text, config) {
    const idMap = config.phoneme_id_map || {};
    const pad = idMap._?.[0] ?? 0;
    const bos = idMap["^"]?.[0] ?? 1;
    const eos = idMap["$"]?.[0] ?? 2;
    const spaceIds = idMap[" "] || [];
    const ids = [bos];
    const normalized = String(text || "").normalize("NFC").toLocaleLowerCase("uk-UA");

    for (const character of normalized) {
      const mapped = idMap[character] || (/\s/u.test(character) ? spaceIds : null);
      if (!mapped?.length) continue;
      ids.push(...mapped, pad);
    }
    ids.push(eos);
    if (ids.length <= 2) throw new Error("Local Neural text contains no supported Ukrainian characters");
    return ids;
  }

  function phonemeTextIds(text, config) {
    const idMap = config.phoneme_id_map || {};
    const pad = idMap._?.[0] ?? 0;
    const bos = idMap["^"]?.[0] ?? 1;
    const eos = idMap["$"]?.[0] ?? 2;
    const spaceIds = idMap[" "] || [];
    const phonemes = AI_NTTS_RU_G2P.phonemize(text).normalize("NFC").replace(/\u0361/gu, "");
    const ids = [bos];
    const unsupported = new Set();
    for (const character of phonemes) {
      const mapped = idMap[character] || (/\s/u.test(character) ? spaceIds : null);
      if (!mapped?.length) {
        if (!/[\p{P}\p{S}]/u.test(character)) unsupported.add(character);
        continue;
      }
      ids.push(...mapped, pad);
    }
    ids.push(eos);
    if (unsupported.size) {
      throw new Error(`Local Neural Russian phonemizer produced unsupported symbols: ${[...unsupported].join(" ")}`);
    }
    if (ids.length <= 2) throw new Error("Local Neural phonemizer returned no Russian phonemes");
    return ids;
  }

  function speakerFor(voice, requestedVoice) {
    const speakers = voice.config.speaker_id_map || {};
    if (!Object.keys(speakers).length) return null;
    const requested = String(requestedVoice || "");
    if (voice.language === "uk") {
      if (/Ostap|Mykyta|Остап|Микита/iu.test(requested)) return speakers.mykyta ?? 1;
      if (/Polina|Tetiana|Поліна|Тетяна/iu.test(requested)) return speakers.tetiana ?? 2;
    }
    return voice.descriptor.defaultSpeaker;
  }

  async function inferChunk(voice, text, options) {
    const config = voice.config;
    const phonemeIds = voice.descriptor.directText
      ? directTextIds(text, config)
      : phonemeTextIds(text, config);
    const ids = BigInt64Array.from(phonemeIds, (value) => BigInt(value));
    const configuredLengthScale = Number(config.inference?.length_scale) || 1;
    const speed = Math.max(0.75, Math.min(2, Number(options.speed) || 1));
    const feeds = {
      input: new ort.Tensor("int64", ids, [1, ids.length]),
      input_lengths: new ort.Tensor("int64", BigInt64Array.of(BigInt(ids.length)), [1]),
      scales: new ort.Tensor("float32", Float32Array.of(
        Number(config.inference?.noise_scale) || 0.667,
        configuredLengthScale / speed,
        Number(config.inference?.noise_w) || 0.8
      ), [3])
    };
    const speaker = speakerFor(voice, options.voice);
    if (speaker !== null) {
      feeds.sid = new ort.Tensor("int64", BigInt64Array.of(BigInt(speaker)), [1]);
    }
    const result = await voice.session.run(feeds);
    const output = result.output || result[voice.session.outputNames?.[0]];
    if (!(output?.data instanceof Float32Array) || !output.data.length) {
      throw new Error("Local Neural inference returned no audio");
    }
    return output.data;
  }

  function joinPcm(parts, sampleRate) {
    const silenceLength = Math.round(sampleRate * SILENCE_MS / 1000);
    const totalLength = parts.reduce((total, part) => total + part.length, 0)
      + Math.max(0, parts.length - 1) * silenceLength;
    const result = new Float32Array(totalLength);
    let offset = 0;
    for (const part of parts) {
      result.set(part, offset);
      offset += part.length + silenceLength;
    }
    return result;
  }

  function pcmToWav(pcm, sampleRate) {
    const headerLength = 44;
    const buffer = new ArrayBuffer(headerLength + pcm.length * 2);
    const view = new DataView(buffer);
    const writeAscii = (offset, value) => {
      for (let index = 0; index < value.length; index += 1) {
        view.setUint8(offset + index, value.charCodeAt(index));
      }
    };
    writeAscii(0, "RIFF");
    view.setUint32(4, buffer.byteLength - 8, true);
    writeAscii(8, "WAVE");
    writeAscii(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeAscii(36, "data");
    view.setUint32(40, pcm.length * 2, true);
    for (let index = 0; index < pcm.length; index += 1) {
      const sample = Math.max(-1, Math.min(1, pcm[index]));
      view.setInt16(44 + index * 2, sample < 0 ? sample * 32768 : sample * 32767, true);
    }
    return new Blob([buffer], { type: "audio/wav" });
  }

  function withInferenceLock(task) {
    const run = inferenceQueue.catch(() => undefined).then(task);
    inferenceQueue = run.then(() => undefined, () => undefined);
    return run;
  }

  async function prepare(language) {
    const normalized = normalizeLanguage(language);
    if (!normalized) return { ok: false, state: "unsupported", language: normalized };
    const voice = await withInferenceLock(() => loadVoice(normalized));
    return {
      ok: true,
      state: "ready",
      language: voice.language,
      voiceId: voice.descriptor.voiceId,
      loadedAt: voice.loadedAt
    };
  }

  async function synthesize(text, options = {}) {
    const language = normalizeLanguage(options.language);
    if (!language) throw new Error(`Local Neural does not support ${options.language}`);
    return withInferenceLock(async () => {
      const voice = await loadVoice(language);
      const chunks = splitText(text);
      if (!chunks.length) throw new Error("Local Neural received empty text");
      const parts = [];
      for (const chunk of chunks) {
        parts.push(await inferChunk(voice, chunk, options));
      }
      const sampleRate = Number(voice.config.audio?.sample_rate) || 22050;
      return {
        blob: pcmToWav(joinPcm(parts, sampleRate), sampleRate),
        language,
        voiceId: voice.descriptor.voiceId,
        sampleRate,
        chunks: chunks.length
      };
    });
  }

  function status(language) {
    const normalized = normalizeLanguage(language);
    const descriptor = descriptorFor(normalized);
    if (!descriptor) return { ok: true, supported: false, state: "unsupported", language: normalized };
    if (activeVoice?.language === normalized) {
      return {
        ok: true,
        supported: true,
        packaged: true,
        state: "ready",
        language: normalized,
        voiceId: descriptor.voiceId,
        loadedAt: activeVoice.loadedAt
      };
    }
    if (activeLoad?.language === normalized) {
      return { ok: true, supported: true, packaged: true, state: "preparing", language: normalized };
    }
    return { ok: true, supported: true, packaged: true, state: "packaged", language: normalized };
  }

  globalThis.AI_NTTS_PIPER = Object.freeze({
    CATALOG,
    isSupported,
    prepare,
    synthesize,
    status,
    splitText
  });
})();
