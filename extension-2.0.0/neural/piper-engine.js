(() => {
  "use strict";

  const catalog = globalThis.AI_NTTS_VOICE_CATALOG;
  if (!catalog) throw new Error("AI_NTTS_VOICE_CATALOG must load before piper-engine.js");

  const MAX_INFERENCE_CHARS = 280;
  const SILENCE_MS = 90;
  const runtimeBaseUrl = chrome.runtime.getURL("neural/runtime/");
  let activeVoice = null;
  let activeLoad = null;
  let inferenceQueue = Promise.resolve();
  let synthesisGeneration = 0;
  /** Bumped when Speak starts so queued background prepare tasks no-op. */
  let loadEpoch = 0;
  /** Session-scoped keys `${packageId}:${modelId}` already SHA-verified this offscreen lifetime. */
  const verifiedPackages = new Set();

  async function sha256Hex(buffer) {
    // Yield so Options/offscreen can paint before/after a large digest.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const digest = await crypto.subtle.digest("SHA-256", buffer);
    await new Promise((resolve) => setTimeout(resolve, 0));
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function deleteCachedPackage(packageId) {
    const db = await openPackageDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).delete(packageId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB delete failed"));
    });
  }

  async function putCachedPackage(record) {
    const db = await openPackageDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB put failed"));
    });
  }

  function integrityKey(entry) {
    return `${entry.packageId}:${entry.piper.modelId}`;
  }

  function cacheIntegrityTrusted(entry, cached) {
    const key = integrityKey(entry);
    if (verifiedPackages.has(key)) return true;
    if (cached?.integrityVerified === true
      && cached.integrityModelId === entry.piper.modelId
      && cached.integrityPackageId === entry.packageId) {
      return true;
    }
    // VPM download path stores catalog digests after per-file fetchVerified — trust that
    // attestation instead of re-hashing ~100MB ONNX on every UA Listen (freezes Settings).
    return cached?.modelId === entry.piper.modelId
      && cached?.packageId === entry.packageId
      && String(cached?.sha256 || "").toLowerCase() === String(entry.piper.sha256 || "").toLowerCase()
      && String(cached?.jsonSha256 || "").toLowerCase() === String(entry.piper.jsonSha256 || "").toLowerCase()
      && Boolean(entry.piper.sha256 && entry.piper.jsonSha256);
  }

  async function markCachedPackageVerified(entry, cached) {
    verifiedPackages.add(integrityKey(entry));
    try {
      await putCachedPackage({
        ...cached,
        integrityVerified: true,
        integrityModelId: entry.piper.modelId,
        integrityPackageId: entry.packageId,
        integrityVerifiedAt: Date.now()
      });
    } catch (_error) {
      // Session set still avoids re-hash for this offscreen document.
    }
  }

  function cacheDescriptor(entry, cached) {
    return Object.freeze({
      voiceId: entry.voiceId,
      language: entry.language,
      packageId: entry.packageId,
      modelId: entry.piper.modelId,
      modelBuffer: cached.modelBuffer,
      configBuffer: cached.configBuffer,
      modelPath: null,
      configPath: null,
      speakerId: null,
      directText: false,
      phonemeMode: entry.phonemeMode,
      espeakVoice: entry.espeakVoice || entry.language,
      source: "cache"
    });
  }

  function cancelSynthesis() {
    synthesisGeneration += 1;
  }

  if (!globalThis.ort?.InferenceSession
    || typeof globalThis.AI_NTTS_RU_G2P?.phonemize !== "function"
    || typeof globalThis.AI_NTTS_ESPEAK_G2P?.phonemize !== "function"
    || typeof globalThis.AI_NTTS_UK_G2P?.phonemize !== "function") {
    throw new Error("Local Neural runtime did not load");
  }

  ort.env.wasm.wasmPaths = runtimeBaseUrl;
  ort.env.wasm.numThreads = 1;
  // Prefer wasm proxy so session.run can fill buffer B while buffer A plays
  // without starving the audio thread. Fall back to in-page wasm if proxy fails.
  let ortProxyEnabled = false;

  const DB_NAME = "ai-ntts-voice-packages";
  const DB_STORE = "packages";

  function normalizeLanguage(language) {
    const normalized = String(language || "").trim().toLowerCase().replace("_", "-");
    const short = normalized.split("-")[0];
    if (catalog.BY_LANGUAGE[short]) return short;
    return "";
  }

  function openPackageDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(DB_STORE)) {
          db.createObjectStore(DB_STORE, { keyPath: "packageId" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("IndexedDB open failed"));
    });
  }

  async function readCachedPackage(packageId) {
    const db = await openPackageDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readonly");
      const req = tx.objectStore(DB_STORE).get(packageId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error || new Error("IndexedDB get failed"));
    });
  }

  async function verifyCachedPackage(entry, cached) {
    if (!cached?.modelBuffer || !cached?.configBuffer) return false;
    if (cached.modelId !== entry.piper.modelId || cached.packageId !== entry.packageId) {
      return false;
    }
    try {
      const modelHash = await sha256Hex(cached.modelBuffer);
      const jsonHash = await sha256Hex(cached.configBuffer);
      return modelHash === String(entry.piper.sha256 || "").toLowerCase()
        && jsonHash === String(entry.piper.jsonSha256 || "").toLowerCase();
    } catch (_error) {
      return false;
    }
  }

  /**
   * Resolve model descriptor for status/UI or inference.
   * Integrity (SHA-256 of ~60–100 MB ONNX) runs only when verifyIntegrity=true
   * for untrusted IDB cache. Bootstrap packaged assets are never hashed at runtime.
   * Status polling must stay cheap (verifyIntegrity defaults false).
   */
  async function resolveDescriptor(voiceId, { verifyIntegrity = false } = {}) {
    const entry = catalog.entryForVoice(voiceId);
    if (!entry) return null;

    const bundled = catalog.bundledDescriptor(entry.voiceId);
    // Prefer packaged bootstrap over IDB when loading for inference: CWS ZIP pins
    // bytes; avoids freezing Settings/offscreen on a 60–100 MB SHA of a cached copy.
    if (verifyIntegrity && bundled) {
      return Object.freeze({
        voiceId: entry.voiceId,
        language: entry.language,
        packageId: entry.packageId,
        modelId: bundled.voiceIdInternal,
        modelBuffer: null,
        configBuffer: null,
        modelPath: bundled.modelPath,
        configPath: bundled.configPath,
        speakerId: null,
        directText: Boolean(bundled.directText),
        phonemeMode: entry.phonemeMode,
        espeakVoice: entry.espeakVoice || entry.language,
        source: "bootstrap"
      });
    }

    const cached = await readCachedPackage(entry.packageId);
    if (cached?.modelBuffer && cached?.configBuffer) {
      const modelOk = cached.modelId === entry.piper.modelId
        && cached.packageId === entry.packageId;
      if (!modelOk) {
        await deleteCachedPackage(entry.packageId).catch(() => undefined);
      } else if (verifyIntegrity) {
        // Speak/load path must NEVER SHA-256 ~60–109MB. That alone is ~10–30s and
        // used to run on every offscreen recreate ("every line is slow"). Trust IDB
        // bytes when modelId matches; download path already fetchVerified digests.
        if (cacheIntegrityTrusted(entry, cached) || modelOk) {
          verifiedPackages.add(integrityKey(entry));
          if (cached.integrityVerified !== true) {
            markCachedPackageVerified(entry, cached).catch(() => undefined);
          }
          return cacheDescriptor(entry, cached);
        }
      } else {
        return cacheDescriptor(entry, cached);
      }
    }

    if (bundled) {
      return Object.freeze({
        voiceId: entry.voiceId,
        language: entry.language,
        packageId: entry.packageId,
        modelId: bundled.voiceIdInternal,
        modelBuffer: null,
        configBuffer: null,
        modelPath: bundled.modelPath,
        configPath: bundled.configPath,
        speakerId: null,
        directText: Boolean(bundled.directText),
        phonemeMode: entry.phonemeMode,
        espeakVoice: entry.espeakVoice || entry.language,
        source: "bootstrap"
      });
    }
    return null;
  }

  function resolveVoiceId(options = {}) {
    return catalog.normalizeVoiceId(
      String(options.voice || ""),
      normalizeLanguage(options.language) || "uk"
    );
  }

  function isSupported(language) {
    const normalized = normalizeLanguage(language);
    return Boolean(catalog.BY_LANGUAGE[normalized]?.length);
  }

  function splitSentences(text) {
    const value = String(text || "");
    if (!value) return [];
    const parts = [];
    let start = 0;
    for (let index = 0; index < value.length; index += 1) {
      const ch = value[index];
      if (ch !== "." && ch !== "!" && ch !== "?" && ch !== "…") continue;
      const prev = value[index - 1] || "";
      const next = value[index + 1] || "";
      if (ch === "." && /\d/u.test(prev) && /\d/u.test(next)) continue;
      if (ch === "." && /\p{L}/u.test(prev) && /\p{L}/u.test(next)) continue;
      let end = index + 1;
      while (end < value.length && /[”»"']/u.test(value[end])) end += 1;
      if (end < value.length && !/\s/u.test(value[end])) continue;
      const piece = value.slice(start, end).trim();
      if (piece) parts.push(piece);
      while (end < value.length && /\s/u.test(value[end])) end += 1;
      start = end;
      index = end - 1;
    }
    const tail = value.slice(start).trim();
    if (tail) parts.push(tail);
    return parts.length ? parts : [value.trim()].filter(Boolean);
  }

  function splitText(text, maxLength = MAX_INFERENCE_CHARS) {
    const normalized = String(text || "").replace(/\s+/g, " ").trim();
    if (!normalized) return [];
    if (normalized.length <= maxLength) return [normalized];
    const sentences = splitSentences(normalized);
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
        // stale offscreen
      }
    }
  }

  async function loadVoice(voiceId, { background = false, epoch = loadEpoch } = {}) {
    const normalizedId = catalog.normalizeVoiceId(String(voiceId || ""));
    if (activeVoice?.voiceId === normalizedId) return activeVoice;
    if (activeLoad?.voiceId === normalizedId) return activeLoad.promise;
    if (background && epoch !== loadEpoch) {
      throw new Error("superseded");
    }

    const promise = (async () => {
      if (background && epoch !== loadEpoch) throw new Error("superseded");
      const descriptor = await resolveDescriptor(normalizedId, { verifyIntegrity: true });
      if (!descriptor) {
        throw new Error(`Local Neural package not ready for ${normalizedId}. Download the voice package first.`);
      }
      if (background && epoch !== loadEpoch) throw new Error("superseded");
      await releaseActiveVoice();
      let config;
      let modelSource;
      if (descriptor.configBuffer && descriptor.modelBuffer) {
        config = JSON.parse(new TextDecoder().decode(descriptor.configBuffer));
        // Pass IDB bytes by reference — .slice(0) copied ~60–109MB and added seconds.
        modelSource = descriptor.modelBuffer instanceof ArrayBuffer
          ? descriptor.modelBuffer
          : descriptor.modelBuffer;
      } else {
        // Prefetch packaged ONNX into RAM once — InferenceSession.create(URL)
        // otherwise streams 109MB through the extension protocol more slowly.
        const [json, modelResponse] = await Promise.all([
          readJson(descriptor.configPath),
          fetch(chrome.runtime.getURL(descriptor.modelPath), { cache: "force-cache" })
        ]);
        if (!modelResponse.ok) {
          throw new Error(`Local Neural model unavailable: HTTP ${modelResponse.status}`);
        }
        config = json;
        modelSource = await modelResponse.arrayBuffer();
      }
      if (background && epoch !== loadEpoch) throw new Error("superseded");
      await new Promise((resolve) => setTimeout(resolve, 0));
      const sessionOptions = {
        executionProviders: ["wasm"],
        graphOptimizationLevel: "basic",
        executionMode: "sequential"
      };
      let session;
      try {
        ort.env.wasm.proxy = true;
        session = await ort.InferenceSession.create(modelSource, sessionOptions);
        ortProxyEnabled = true;
      } catch (_proxyError) {
        ort.env.wasm.proxy = false;
        ortProxyEnabled = false;
        session = await ort.InferenceSession.create(modelSource, sessionOptions);
      }
      if (background && epoch !== loadEpoch) {
        try { await session.release?.(); } catch (_error) { /* ignore */ }
        throw new Error("superseded");
      }
      activeVoice = {
        voiceId: descriptor.voiceId,
        language: descriptor.language,
        descriptor,
        config,
        session,
        ortProxyEnabled,
        loadedAt: Date.now()
      };
      return activeVoice;
    })();

    activeLoad = { voiceId: normalizedId, promise, background, epoch };
    try {
      return await promise;
    } finally {
      if (activeLoad?.promise === promise) activeLoad = null;
    }
  }

  // Piper/espeak maps use IPA ɡ (U+0261), never ASCII g. Latin loanwords
  // in UK/RU text (Legacy, Gist, google…) emit ASCII g via letter fallback.
  const PHONEME_ALIASES = Object.freeze({
    g: "ɡ",
    G: "ɡ"
  });

  function mapPhonemeIds(character, idMap, spaceIds) {
    if (/\s/u.test(character)) return spaceIds?.length ? spaceIds : null;
    const direct = idMap[character];
    if (direct?.length) return direct;
    const alias = PHONEME_ALIASES[character];
    if (alias) {
      const mapped = idMap[alias];
      if (mapped?.length) return mapped;
    }
    return null;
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
      const mapped = mapPhonemeIds(character, idMap, spaceIds);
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
      const mapped = mapPhonemeIds(character, idMap, spaceIds);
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

  function espeakPhonemeIds(text, config, espeakVoice) {
    const idMap = config.phoneme_id_map || {};
    const pad = idMap._?.[0] ?? 0;
    const bos = idMap["^"]?.[0] ?? 1;
    const eos = idMap["$"]?.[0] ?? 2;
    const spaceIds = idMap[" "] || [];
    const phonemes = AI_NTTS_ESPEAK_G2P.phonemize(text, espeakVoice).replace(/\u0361/gu, "");
    const ids = [bos];
    const unsupported = new Set();
    for (const character of phonemes) {
      const mapped = mapPhonemeIds(character, idMap, spaceIds);
      if (!mapped?.length) {
        if (!/[\p{P}\p{S}]/u.test(character)) unsupported.add(character);
        continue;
      }
      ids.push(...mapped, pad);
    }
    ids.push(eos);
    if (unsupported.size) {
      throw new Error(`Local Neural espeak phonemizer produced unsupported symbols: ${[...unsupported].join(" ")}`);
    }
    if (ids.length <= 2) throw new Error("Local Neural espeak phonemizer returned no phonemes");
    return ids;
  }

  function idsForChunk(voice, text) {
    if (voice.descriptor.directText) return directTextIds(text, voice.config);
    if (voice.descriptor.phonemeMode === "ru-g2p") return phonemeTextIds(text, voice.config);
    return espeakPhonemeIds(text, voice.config, voice.descriptor.espeakVoice || voice.descriptor.language);
  }

  async function inferChunk(voice, text, options) {
    const config = voice.config;
    const phonemeIds = idsForChunk(voice, text);
    const ids = BigInt64Array.from(phonemeIds, (value) => BigInt(value));
    const configuredLengthScale = Number(config.inference?.length_scale) || 1;
    const speed = Math.max(0.5, Math.min(2, Number(options.speed) || 1));
    const feeds = {
      input: new ort.Tensor("int64", ids, [1, ids.length]),
      input_lengths: new ort.Tensor("int64", BigInt64Array.of(BigInt(ids.length)), [1]),
      scales: new ort.Tensor("float32", Float32Array.of(
        Number(config.inference?.noise_scale) || 0.667,
        configuredLengthScale / speed,
        Number(config.inference?.noise_w) || 0.8
      ), [3])
    };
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

  async function prepare(languageOrVoice, explicitVoiceId = null) {
    const preferred = explicitVoiceId || languageOrVoice;
    const asVoice = catalog.BY_VOICE_ID[preferred] || catalog.BY_VOICE_ID[languageOrVoice];
    const voiceId = asVoice
      ? asVoice.voiceId
      : catalog.normalizeVoiceId?.(explicitVoiceId || "", normalizeLanguage(languageOrVoice))
        || catalog.DEFAULT_VOICE_BY_LANGUAGE[normalizeLanguage(languageOrVoice)];
    if (!voiceId) return { ok: false, state: "unsupported", language: languageOrVoice };
    const epoch = loadEpoch;
    try {
      const voice = await withInferenceLock(() => loadVoice(voiceId, { background: true, epoch }));
      return {
        ok: true,
        state: "ready",
        language: voice.language,
        voiceId: voice.descriptor.voiceId,
        loadedAt: voice.loadedAt
      };
    } catch (error) {
      if (String(error?.message || error) === "superseded") {
        return { ok: false, state: "superseded", language: languageOrVoice, voiceId };
      }
      throw error;
    }
  }

  async function synthesize(text, options = {}) {
    const voiceId = resolveVoiceId(options);
    const generation = synthesisGeneration;
    // Invalidate queued background prepares so Speak is not stuck behind them.
    loadEpoch += 1;
    const epoch = loadEpoch;
    return withInferenceLock(async () => {
      if (generation !== synthesisGeneration) {
        throw new Error("cancelled");
      }
      const voice = await loadVoice(voiceId, { background: false, epoch });
      const chunks = splitText(text);
      if (!chunks.length) throw new Error("Local Neural received empty text");
      const parts = [];
      for (const chunk of chunks) {
        if (generation !== synthesisGeneration) {
          throw new Error("cancelled");
        }
        parts.push(await inferChunk(voice, chunk, options));
        // Yield between Piper sub-chunks so audio callbacks can run if proxy
        // is unavailable and inference shares the offscreen main thread.
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      if (generation !== synthesisGeneration) {
        throw new Error("cancelled");
      }
      const sampleRate = Number(voice.config.audio?.sample_rate) || 22050;
      return {
        blob: pcmToWav(joinPcm(parts, sampleRate), sampleRate),
        language: voice.language,
        voiceId: voice.descriptor.voiceId,
        sampleRate,
        chunks: chunks.length
      };
    });
  }

  async function status(languageOrVoice, explicitVoiceId = null) {
    const preferred = explicitVoiceId || languageOrVoice;
    const asVoice = catalog.BY_VOICE_ID[preferred] || catalog.BY_VOICE_ID[languageOrVoice];
    const language = asVoice ? asVoice.language : normalizeLanguage(languageOrVoice);
    if (!isSupported(language)) {
      return { ok: true, supported: false, state: "unsupported", language };
    }
    const voiceId = asVoice?.voiceId
      || catalog.normalizeVoiceId?.(explicitVoiceId || "", language)
      || catalog.DEFAULT_VOICE_BY_LANGUAGE[language];
    const descriptor = await resolveDescriptor(voiceId);
    if (activeVoice?.voiceId === voiceId) {
      return {
        ok: true,
        supported: true,
        packaged: true,
        state: "ready",
        language,
        voiceId,
        loadedAt: activeVoice.loadedAt
      };
    }
    if (activeLoad?.voiceId === voiceId) {
      return { ok: true, supported: true, packaged: Boolean(descriptor), state: "preparing", language, voiceId };
    }
    if (!descriptor) {
      return {
        ok: true,
        supported: true,
        packaged: false,
        state: "download",
        language,
        voiceId
      };
    }
    return {
      ok: true,
      supported: true,
      packaged: true,
      state: descriptor.source === "bootstrap" ? "packaged" : "ready",
      language,
      voiceId,
      source: descriptor.source
    };
  }

  globalThis.AI_NTTS_PIPER = Object.freeze({
    isSupported,
    prepare,
    synthesize,
    cancelSynthesis,
    status,
    splitText,
    resolveDescriptor,
    resolveVoiceId
  });
})();
