#!/usr/bin/env node

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const extension = join(root, "extension-2.0.0");

function source(path) {
  return readFileSync(join(extension, path), "utf8");
}

function load(path, context) {
  vm.runInContext(source(path), context, { filename: path });
}

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

function makeStorageArea(initial = {}) {
  const values = clone(initial);
  return {
    values,
    async get(query = null) {
      if (query === null || query === undefined) return clone(values);
      if (typeof query === "string") return { [query]: clone(values[query]) };
      if (Array.isArray(query)) {
        return Object.fromEntries(query.map((key) => [key, clone(values[key])]));
      }
      const result = clone(query);
      for (const key of Object.keys(query)) {
        if (Object.hasOwn(values, key)) result[key] = clone(values[key]);
      }
      return result;
    },
    async set(patch) {
      Object.assign(values, clone(patch));
    },
    async remove(keys) {
      for (const key of Array.isArray(keys) ? keys : [keys]) delete values[key];
    },
    async clear() {
      for (const key of Object.keys(values)) delete values[key];
    }
  };
}

function makeContext(extra = {}) {
  const context = {
    console,
    crypto: { randomUUID },
    Promise,
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => undefined,
    ...extra
  };
  context.globalThis = context;
  vm.createContext(context);
  return context;
}

async function testPlaybackSessions() {
  {
    const session = makeStorageArea();
    const notifications = [];
    const context = makeContext({
      chrome: {
        storage: { session },
        tabs: { sendMessage: async (tabId, message) => notifications.push({ tabId, message }) }
      },
      AI_NTTS_SYSTEM_TTS: {
        resolveVoiceName: async () => "Test voice",
        speak: async (_text, options) => {
          options.onEvent({ type: "start" });
          options.onEvent({ type: "word", charIndex: 3 });
          options.onEvent({ type: "end" });
        },
        stop: async () => undefined,
        pause: async () => undefined,
        resume: async () => undefined,
        isSpeaking: async () => false,
        hasVoiceForLanguage: async () => true
      }
    });
    load("tts/playback-session.js", context);
    const result = await context.AI_NTTS_PLAYBACK.speakSystem("коротко", { language: "ru" }, 7);
    assert.equal(result.ok, true);
    assert.equal(result.completed, true, "a terminal event before speak() resolves must not resurrect a session");
    const status = await context.AI_NTTS_PLAYBACK.sessionStatus(result.sessionId);
    assert.equal(status.status, "ended");
    assert.equal(session.values.activeTtsSession, undefined);
    assert(notifications.some(({ message }) => message.status === "ended"));
    assert(notifications.some(({ message }) => message.boundary === "word" && message.charIndex === 3));
    assert(notifications.some(({ message }) => message.status === "ended" && message.progress === 1));
  }

  {
    const session = makeStorageArea();
    const calls = [];
    const context = makeContext({
      chrome: {
        storage: { session },
        tabs: { sendMessage: async () => undefined }
      },
      AI_NTTS_SYSTEM_TTS: {
        resolveVoiceName: async () => "Test voice",
        speak: async () => calls.push("speak"),
        stop: async () => calls.push("stop"),
        pause: async () => calls.push("pause"),
        resume: async () => calls.push("resume"),
        isSpeaking: async () => true,
        hasVoiceForLanguage: async () => true
      }
    });
    load("tts/playback-session.js", context);
    const result = await context.AI_NTTS_PLAYBACK.speakSystem("тест", { language: "ru" }, 9);
    assert.equal(result.completed, false);
    await context.AI_NTTS_PLAYBACK.controlSystem(result.sessionId, "pause");
    assert.equal((await context.AI_NTTS_PLAYBACK.sessionStatus(result.sessionId)).status, "paused");
    await context.AI_NTTS_PLAYBACK.controlSystem(result.sessionId, "resume");
    assert.equal((await context.AI_NTTS_PLAYBACK.sessionStatus(result.sessionId)).status, "playing");
    await context.AI_NTTS_PLAYBACK.controlSystem(result.sessionId, "stop");
    assert.equal((await context.AI_NTTS_PLAYBACK.sessionStatus(result.sessionId)).status, "cancelled");
    assert.deepEqual(calls, ["speak", "pause", "resume", "stop"]);
  }
}

async function testBackendSelection() {
  const state = {
    localSupported: true,
    localState: "packaged",
    voiceStates: {},
    systemVoice: false,
    helper: false,
    premiumActive: false,
    prepCalls: 0,
    prepVoices: []
  };
  const context = makeContext({
    AI_NTTS_SHARED: {
      isFreeLanguage: (language) => ["uk", "ru"].includes(language),
      premiumRequiredMessage: (language) => `Premium required for ${language}`
    },
    AI_NTTS_PREMIUM: {
      isActive: async () => state.premiumActive
    },
    AI_NTTS_LOCAL_NEURAL: {
      isSupported: () => state.localSupported,
      speak: async () => ({ ok: true, backend: "local-neural", sessionId: "local" })
    },
    AI_NTTS_MODEL_MANAGER: {
      status: async (_language, voiceId = null) => {
        const resolvedState = (voiceId && state.voiceStates[voiceId]) || state.localState;
        return {
          ok: resolvedState !== "error",
          supported: state.localSupported,
          packaged: state.localSupported,
          state: resolvedState,
          voiceId: voiceId || "",
          error: resolvedState === "error" ? "model failed" : ""
        };
      },
      startBackgroundPrep: async (_language, voiceId = null) => {
        state.prepCalls += 1;
        if (voiceId) state.prepVoices.push(voiceId);
        return { ok: true };
      }
    },
    AI_NTTS_SYSTEM_TTS: {
      hasVoiceForLanguage: async () => state.systemVoice
    },
    AI_NTTS_PLAYBACK: {
      speakSystem: async () => ({ ok: true, backend: "system", sessionId: "system" })
    },
    AI_NTTS_LEGACY_HELPER: {
      isAvailable: async () => state.helper
    },
    AI_NTTS_OFFSCREEN_BRIDGE: {
      stopActiveBuffer: async () => ({ ok: true }),
      startBuffer: async ({ backend }) => ({ ok: true, backend, sessionId: backend })
    }
  });
  load("tts/backend-manager.js", context);

  state.localState = "ready";
  state.systemVoice = true;
  assert.equal((await context.AI_NTTS_BACKEND_MANAGER.selectBackend("ru")).backend, "local-neural");

  state.localState = "ready";
  state.helper = true;
  assert.equal(
    (await context.AI_NTTS_BACKEND_MANAGER.selectBackend("uk")).backend,
    "legacy",
    "enabled+connected Legacy Helper must win over Local Neural (Advanced path)"
  );
  state.helper = false;

  state.localState = "packaged";
  state.systemVoice = true;
  state.prepCalls = 0;
  assert.equal(
    (await context.AI_NTTS_BACKEND_MANAGER.selectBackend("ru")).backend,
    "local-neural",
    "packaged bundled RU must prefer Local Neural over silent System TTS"
  );
  assert.equal(
    (await context.AI_NTTS_BACKEND_MANAGER.selectBackend("uk")).backend,
    "local-neural",
    "packaged UA must prefer Local Neural over System TTS"
  );
  assert.equal(state.prepCalls, 0, "Local Neural path does not need background System prep");

  state.systemVoice = false;
  assert.equal(
    (await context.AI_NTTS_BACKEND_MANAGER.selectBackend("uk")).backend,
    "local-neural",
    "without System TTS, packaged UA uses Local Neural"
  );

  state.localState = "preparing";
  state.systemVoice = true;
  assert.equal(
    (await context.AI_NTTS_BACKEND_MANAGER.selectBackend("ru")).backend,
    "local-neural",
    "preparing UA/RU must keep HQ Local Neural priority (not System TTS)"
  );

  state.localState = "download";
  state.systemVoice = true;
  assert.equal(
    (await context.AI_NTTS_BACKEND_MANAGER.selectBackend("uk")).backend,
    "local-neural",
    "downloadable UK HQ stays on Local Neural (System TTS is not the quality path)"
  );

  state.localState = "download";
  state.systemVoice = false;
  state.helper = true;
  assert.equal(
    (await context.AI_NTTS_BACKEND_MANAGER.selectBackend("ru")).backend,
    "legacy",
    "connected Legacy Helper beats downloadable Local Neural"
  );

  state.helper = false;
  assert.equal(
    (await context.AI_NTTS_BACKEND_MANAGER.selectBackend("ru")).backend,
    "local-neural",
    "without Helper, download/preparing uses Local Neural prep path"
  );

  state.localState = "error";
  state.systemVoice = true;
  assert.equal(
    (await context.AI_NTTS_BACKEND_MANAGER.selectBackend("ru")).backend,
    "system",
    "neural error must fall back to System TTS when available"
  );

  state.systemVoice = false;
  state.helper = true;
  assert.equal((await context.AI_NTTS_BACKEND_MANAGER.selectBackend("ru")).backend, "legacy");

  state.helper = false;
  assert.equal((await context.AI_NTTS_BACKEND_MANAGER.selectBackend("ru")).backend, "none");

  state.localSupported = false;
  state.systemVoice = true;
  const system = await context.AI_NTTS_BACKEND_MANAGER.speak("hello", { language: "en" });
  assert.equal(system.backend, "system");

  state.prepCalls = 0;
  state.localSupported = true;
  state.localState = "ready";
  state.systemVoice = true;
  state.premiumActive = false;
  assert.equal(
    (await context.AI_NTTS_BACKEND_MANAGER.selectBackend("en")).backend,
    "system",
    "EN without Premium must use System TTS"
  );
  assert.equal(state.prepCalls, 0, "EN without Premium must not start Local Neural prep");

  state.premiumActive = true;
  assert.equal(
    (await context.AI_NTTS_BACKEND_MANAGER.selectBackend("en")).backend,
    "local-neural",
    "EN with Premium must use Local Neural"
  );

  state.premiumActive = false;
  state.systemVoice = false;
  state.helper = false;
  state.localState = "error";
  const blocked = await context.AI_NTTS_BACKEND_MANAGER.speak("hello", {
    language: "en",
    voice: "en-US-JennyNeural"
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.errorCode, "premium_required");

  state.localSupported = true;
  state.systemVoice = true;
  state.helper = false;
  state.premiumActive = false;
  state.voiceStates = {
    "ru-RU-DariyaNeural": "ready",
    "ru-RU-DmitryNeural": "download",
    "uk-UA-PolinaNeural": "ready",
    "uk-UA-OstapNeural": "download"
  };
  state.localState = "download";
  state.prepCalls = 0;
  state.prepVoices = [];
  assert.equal(
    (await context.AI_NTTS_BACKEND_MANAGER.selectBackend("ru", "ru-RU-DariyaNeural")).backend,
    "local-neural",
    "ready female RU uses Local Neural"
  );
  assert.equal(
    (await context.AI_NTTS_BACKEND_MANAGER.selectBackend("ru", "ru-RU-DmitryNeural")).backend,
    "local-neural",
    "male RU downloadable package stays on Local Neural (ensureReady downloads it)"
  );
  assert.equal(
    (await context.AI_NTTS_BACKEND_MANAGER.selectBackend("uk", "uk-UA-OstapNeural")).backend,
    "local-neural",
    "male UA downloadable package stays on Local Neural"
  );
}

async function testConcurrentModelState() {
  const local = makeStorageArea();
  const context = makeContext({
    chrome: { storage: { local } },
    AI_NTTS_VOICE_CATALOG: {
      BY_VOICE_ID: {
        "uk-UA-PolinaNeural": { voiceId: "uk-UA-PolinaNeural", language: "uk" },
        "uk-UA-OstapNeural": { voiceId: "uk-UA-OstapNeural", language: "uk" },
        "ru-RU-DariyaNeural": { voiceId: "ru-RU-DariyaNeural", language: "ru" },
        "ru-RU-DmitryNeural": { voiceId: "ru-RU-DmitryNeural", language: "ru" }
      },
      DEFAULT_VOICE_BY_LANGUAGE: {
        uk: "uk-UA-PolinaNeural",
        ru: "ru-RU-DariyaNeural"
      },
      normalizeVoiceId: (voiceId, language) => voiceId
        || (language === "uk" ? "uk-UA-PolinaNeural" : language === "ru" ? "ru-RU-DariyaNeural" : "")
    },
    AI_NTTS_SHARED: {
      DEFAULT_SETTINGS: {
        voiceUk: "uk-UA-PolinaNeural",
        voiceRu: "ru-RU-DariyaNeural"
      },
      normalizeSettings: (raw) => raw,
      voiceForLanguage: (settings, language) => (
        language === "uk" ? settings.voiceUk : language === "ru" ? settings.voiceRu : ""
      )
    },
    AI_NTTS_LOCAL_NEURAL: {
      SUPPORTED_LANGUAGES: ["uk", "ru"],
      normalizeLanguage: (language) => (["uk", "ru"].includes(language) ? language : ""),
      isSupported: (language) => ["uk", "ru"].includes(language),
      status: async (language, voiceId) => ({
        ok: true,
        supported: true,
        packaged: true,
        state: "packaged",
        language,
        voiceId: voiceId || `${language}-voice`
      }),
      prepareModel: async (language, voiceId) => {
        await new Promise((resolvePromise) => setTimeout(resolvePromise, language === "uk" ? 20 : 5));
        return {
          ok: true,
          state: "ready",
          language,
          voiceId: voiceId || `${language}-voice`
        };
      }
    }
  });
  load("tts/model-manager.js", context);
  await Promise.all([
    context.AI_NTTS_MODEL_MANAGER.startBackgroundPrep("uk", "uk-UA-PolinaNeural"),
    context.AI_NTTS_MODEL_MANAGER.startBackgroundPrep("ru", "ru-RU-DariyaNeural")
  ]);
  const stored = await context.AI_NTTS_MODEL_MANAGER.readPrepState();
  assert.equal(stored["uk:uk-UA-PolinaNeural"].state, "ready");
  assert.equal(stored["ru:ru-RU-DariyaNeural"].state, "ready");

  await Promise.all([
    context.AI_NTTS_MODEL_MANAGER.startBackgroundPrep("uk", "uk-UA-PolinaNeural"),
    context.AI_NTTS_MODEL_MANAGER.startBackgroundPrep("uk", "uk-UA-OstapNeural")
  ]);
  const afterGender = await context.AI_NTTS_MODEL_MANAGER.readPrepState();
  assert.equal(afterGender["uk:uk-UA-PolinaNeural"].state, "ready");
  assert.equal(afterGender["uk:uk-UA-OstapNeural"].state, "ready");
  assert.notEqual(
    afterGender["uk:uk-UA-PolinaNeural"].voiceId,
    afterGender["uk:uk-UA-OstapNeural"].voiceId,
    "female and male prep state must not overwrite each other"
  );

  local.values.voiceUk = "uk-UA-OstapNeural";
  local.values.voiceRu = "ru-RU-DmitryNeural";
  const summary = await context.AI_NTTS_MODEL_MANAGER.summary();
  assert.equal(summary.byLanguage.uk.voiceId, "uk-UA-OstapNeural");
  assert.equal(summary.byLanguage.ru.voiceId, "ru-RU-DmitryNeural");
}

function makeMemoryIndexedDb() {
  const stores = new Map();
  function store(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name);
  }
  return {
    open(name, version) {
      const request = {
        result: null,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null
      };
      queueMicrotask(() => {
        const db = {
          objectStoreNames: { contains: (storeName) => stores.has(storeName) || storeName === "packages" },
          createObjectStore(storeName) {
            store(storeName);
            return {};
          },
          transaction(storeName, mode) {
            const data = store(storeName);
            const tx = {
              error: null,
              oncomplete: null,
              onerror: null,
              objectStore() {
                return {
                  get(key) {
                    const req = { result: data.has(key) ? data.get(key) : undefined, onsuccess: null, onerror: null };
                    queueMicrotask(() => req.onsuccess?.());
                    return req;
                  },
                  put(record) {
                    data.set(record.packageId, record);
                    return {};
                  },
                  delete(key) {
                    data.delete(key);
                    return {};
                  }
                };
              }
            };
            queueMicrotask(() => {
              if (mode) tx.oncomplete?.();
            });
            return tx;
          }
        };
        store("packages");
        request.result = db;
        request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    }
  };
}

async function testVoicePackageReadyValidation() {
  const local = makeStorageArea({
    voicePackageMeta: {
      "uk-male-hq": { state: "ready", progress: 100, voiceId: "uk-UA-OstapNeural" }
    }
  });
  const context = makeContext({
    chrome: {
      storage: { local },
      runtime: { getURL: (path) => `https://extension.local/${path}` }
    },
    indexedDB: makeMemoryIndexedDb(),
    crypto: {
      randomUUID,
      subtle: {
        digest: async () => new Uint8Array(32).buffer
      }
    },
    fetch: async () => ({ ok: false, status: 404 }),
    AI_NTTS_SHARED: {
      isFreeLanguage: (language) => ["uk", "ru"].includes(language),
      premiumRequiredMessage: (language) => `Premium required for ${language}`
    },
    AI_NTTS_PREMIUM: { isActive: async () => true }
  });
  load("voice-catalog.js", context);
  load("tts/voice-package-manager.js", context);
  const vpm = context.AI_NTTS_VOICE_PACKAGE_MANAGER;

  const emptyReady = await vpm.status("uk-UA-OstapNeural");
  assert.equal(emptyReady.state, "download", "meta ready without IDB bytes must heal to download");
  assert.equal(
    local.values.voicePackageMeta["uk-male-hq"].state,
    "download",
    "stale ready meta must be rewritten to download"
  );

  const dbOpen = context.indexedDB.open("ai-ntts-voice-packages", 1);
  await new Promise((resolvePromise) => {
    dbOpen.onsuccess = () => resolvePromise();
  });
  const db = dbOpen.result;
  await new Promise((resolvePromise, reject) => {
    const tx = db.transaction("packages", "readwrite");
    tx.objectStore("packages").put({
      packageId: "uk-male-hq",
      voiceId: "uk-UA-OstapNeural",
      modelBuffer: new ArrayBuffer(0),
      configBuffer: new ArrayBuffer(0)
    });
    tx.oncomplete = () => resolvePromise();
    tx.onerror = () => reject(tx.error);
  });
  local.values.voicePackageMeta["uk-male-hq"] = {
    state: "ready",
    progress: 100,
    voiceId: "uk-UA-OstapNeural"
  };
  const zeroLen = await vpm.status("uk-UA-OstapNeural");
  assert.equal(zeroLen.state, "download", "zero-length IDB buffers must not count as ready");

  await new Promise((resolvePromise, reject) => {
    const tx = db.transaction("packages", "readwrite");
    tx.objectStore("packages").put({
      packageId: "uk-male-hq",
      voiceId: "uk-UA-OstapNeural",
      modelBuffer: new ArrayBuffer(16),
      configBuffer: new ArrayBuffer(8)
    });
    tx.oncomplete = () => resolvePromise();
    tx.onerror = () => reject(tx.error);
  });
  const valid = await vpm.status("uk-UA-OstapNeural");
  assert.equal(valid.state, "ready", "non-empty IDB buffers mark package ready");

  const badHashResolve = await vpm.resolveModel("uk-UA-OstapNeural");
  assert(
    !badHashResolve || badHashResolve.source !== "cache",
    "resolveModel must reject IDB cache when SHA-256 does not match catalog"
  );
  assert.equal(
    local.values.voicePackageMeta["uk-male-hq"].state,
    "download",
    "hash mismatch must heal package meta to download"
  );

  const bootstrap = await vpm.status("ru-RU-DariyaNeural");
  assert.equal(bootstrap.state, "ready", "bootstrap RU female stays ready without IDB");
  assert.equal(bootstrap.source, "bootstrap");
}

function testSessionCacheContracts() {
  const background = source("background.js");
  const piper = source("neural/piper-engine.js");
  const vpm = source("tts/voice-package-manager.js");
  const offscreen = source("offscreen.js");
  const systemTts = source("tts/system-tts.js");
  const playback = source("tts/playback-session.js");

  assert(background.includes("playback_timeout"), "waitForPlayback must expose playback_timeout");
  assert(
    background.includes("PLAYBACK_PLAYING_STALL_MS") || background.includes("lastProgressAt"),
    "waitForPlayback must use a progress-stall watchdog (not a hard 60s play cut)"
  );
  assert(
    background.includes("preparingDeadline") && background.includes("playingSince"),
    "waitForPlayback must separate preparing budget from playing stall tracking"
  );
  assert(
    background.includes("PLAYBACK_PREPARING_TIMEOUT_MS") || /5\s*\*\s*60\s*\*\s*1000/.test(background),
    "waitForPlayback must cap preparing separately from play"
  );
  const finalizeStart = background.indexOf("async function finalizeBufferStart");
  assert(finalizeStart >= 0, "finalizeBufferStart must exist");
  const finalizeBlock = background.slice(finalizeStart, finalizeStart + 1200);
  assert(
    finalizeBlock.includes("appendPlaybackTerminal"),
    "finalizeBufferStart must append terminal playback records"
  );
  assert(
    finalizeBlock.includes("active?.playbackId") || finalizeBlock.includes("active.playbackId"),
    "finalizeBufferStart must compare active playbackId for mismatch handling"
  );

  const resolveDescStart = piper.indexOf("async function resolveDescriptor");
  assert(resolveDescStart >= 0, "piper resolveDescriptor must exist");
  const resolveDesc = piper.slice(resolveDescStart, resolveDescStart + 2800);
  assert(
    resolveDesc.includes("verifyIntegrity") && piper.includes("verifyCachedPackage"),
    "piper must gate SHA-256 behind verifyIntegrity for status vs load"
  );
  assert(
    piper.includes("verifyIntegrity: true") || piper.includes("verifyIntegrity:true"),
    "loadVoice must verify SHA-256 on IndexedDB cache before inference"
  );
  assert(
    /verifyIntegrity\s*=\s*false/.test(resolveDesc),
    "status path resolveDescriptor must default verifyIntegrity=false (avoid freezing Settings)"
  );
  assert(
    piper.includes("integrityVerified") || piper.includes("verifiedPackages") || piper.includes("cacheIntegrityTrusted"),
    "piper must reuse verified IDB integrity (avoid re-hashing ~60MB on every Listen)"
  );
  assert(
    resolveDesc.includes("bootstrap") && resolveDesc.includes("bundled"),
    "load path must prefer packaged bootstrap over hashing IDB for bundled voices"
  );
  assert(
    background.includes("AI_NTTS_DISMISS_UPDATE_NOTICE") && background.includes("dismissedUpdateVersion"),
    "update banner must be dismissable in storage"
  );
  assert(piper.includes("function cancelSynthesis"), "piper must expose cancelSynthesis");
  assert(piper.includes("synthesisGeneration"), "piper synthesize must honor generation cancel token");

  const resolveModelStart = vpm.indexOf("async function resolveModel");
  assert(resolveModelStart >= 0, "VPM resolveModel must exist");
  const resolveModel = vpm.slice(resolveModelStart - 400, resolveModelStart + 1400);
  assert(
    resolveModel.includes("sha256Hex") || resolveModel.includes("buffersMatchCatalog"),
    "VPM resolveModel must verify SHA-256 on IndexedDB read"
  );
  assert(
    vpm.includes("integrityVerified: true") || vpm.includes("cacheAttestedByDownload"),
    "VPM download must attest integrity so Listen skips re-hashing HQ ONNX"
  );

  const speakBufferIdx = offscreen.indexOf('message.command === "speak-buffer"');
  assert(speakBufferIdx >= 0, "offscreen speak-buffer command must exist");
  const speakBufferBlock = offscreen.slice(speakBufferIdx, speakBufferIdx + 500);
  assert(speakBufferBlock.includes(".catch("), "speak-buffer must catch promise rejections");
  assert(offscreen.includes("cancelSynthesis"), "stopCurrent must cancel Piper synthesis");
  assert(offscreen.includes("savePausedSnapshot"), "pause must persist audio snapshot across offscreen eviction");
  assert(offscreen.includes("restoreFromSnapshot"), "resume must restore paused audio after offscreen recreation");
  assert(offscreen.includes("keepalive-worker"), "offscreen must host a keepalive worker");
  assert(offscreen.includes("KEEP_ALIVE_IDLE_MS"), "keepalive must cover inter-chunk synth gaps");
  assert(
    offscreen.includes("ai-ntts-sw-keepalive") && background.includes("ai-ntts-sw-keepalive"),
    "offscreen must hold a runtime port so the service worker stays awake during synth"
  );
  assert(
    background.includes("Reason.WORKERS") && background.includes("Reason.AUDIO_PLAYBACK"),
    "offscreen document must use AUDIO_PLAYBACK + WORKERS reasons"
  );
  const sharedSource = source("shared.js");
  assert(
    /splitIntoChunks\([\s\S]*?maxLength\s*=\s*220\)/.test(sharedSource)
      || sharedSource.includes("maxLength = 220"),
    "TTS chunks must stay moderate (~220) for faster first audio"
  );
  assert(
    sharedSource.includes("splitSentences") && sharedSource.includes("digit"),
    "chunk splitter must preserve decimals/versions like 2.0.0"
  );
  const selectionReader = source("selection-reader.js");
  assert(selectionReader.includes("heardAudio"), "selection reader must wait for real audio before advancing");
  assert(
    selectionReader.includes('state.status = "preparing"'),
    "selection reader must show preparing until playback events arrive"
  );
  assert(
    piper.includes("ort.env.wasm.proxy = true") && piper.includes("ortProxyEnabled"),
    "ORT wasm proxy must be attempted so buffer-B synth can run while buffer A plays"
  );
  assert(
    piper.includes('graphOptimizationLevel: "basic"') || piper.includes("graphOptimizationLevel:\"basic\""),
    "ORT session create must use basic graph opts for faster first audio"
  );
  assert(
    background.includes("warmDefaultVoices"),
    "background must warm UK/RU voices so the first line is not a cold 30s load"
  );
  const resolveDescHot = piper.slice(
    piper.indexOf("async function resolveDescriptor"),
    piper.indexOf("async function resolveDescriptor") + 2200
  );
  assert(
    !resolveDescHot.includes("await verifyCachedPackage"),
    "speak/load path must not SHA-256 ONNX on every offscreen recreate"
  );
  assert(
    offscreen.includes("ensureSilentAudioKeepAlive") && offscreen.includes("data-ai-ntts-keepalive"),
    "offscreen must keep near-silent audio so Chrome does not kill the warm ORT session"
  );
  assert(
    background.includes("AI_NTTS_BACKEND_MANAGER.prefetch(nextChunk")
      || background.includes("Dual-buffer"),
    "playSelection must prefetch next chunk (buffer B) while current audio plays"
  );

  assert(
    systemTts.includes("chrome.tts.onVoicesChanged") || systemTts.includes("chrome.tts?.onVoicesChanged"),
    "system TTS must listen for chrome.tts.onVoicesChanged"
  );
  assert(playback.includes("startedAtEvent"), "system poll must track start events");
  assert(playback.includes("heardSpeaking"), "system poll must track isSpeaking observations");
  assert(playback.includes("never_started"), "system poll must error when speech never starts");
}

function testRussianG2P() {
  const context = makeContext();
  load("neural/runtime/g2p-core.js", context);
  load("neural/runtime/ru-g2p-data.js", context);
  load("neural/runtime/ru-g2p.js", context);
  const config = JSON.parse(source("neural/models/ru/ru_RU-irina-medium.onnx.json"));
  const samples = [
    "Привет, мир!",
    "Сегодня 28 августа 2026 года.",
    "Ёж, съешь ещё этих мягких французских булок.",
    "Проверка змішаного Chrome API тексту: українські літери і, ї, є та ґ."
  ];
  for (const sample of samples) {
    const phonemes = context.AI_NTTS_RU_G2P.phonemize(sample).replace(/\u0361/gu, "");
    assert(phonemes.length > 3, `empty phonemes for: ${sample}`);
    assert(!/[А-Яа-яЁёІіЇїЄєҐґ]/u.test(phonemes), `Cyrillic leaked into phonemes: ${phonemes}`);
    const unsupported = [...new Set([...phonemes].filter((character) => {
      if (/[\p{P}\p{S}\s]/u.test(character)) return false;
      if (config.phoneme_id_map[character]) return false;
      // Same alias as piper-engine.js — ASCII g → IPA ɡ.
      if (character === "g" && config.phoneme_id_map["ɡ"]) return false;
      return true;
    }))];
    assert.deepEqual(unsupported, [], `unsupported Russian phonemes: ${unsupported.join(" ")}`);
  }
}

function testUkrainianG2P() {
  const context = makeContext();
  load("neural/runtime/g2p-core.js", context);
  load("neural/runtime/uk-g2p-data.js", context);
  load("neural/runtime/uk-g2p.js", context);
  const samples = [
    "Вітаю!",
    "привіт",
    "українська",
    "м'який",
    "п'ять",
    "Українська мова належить до слав'янської групи.",
    // OOV selection text must not throw lexicon miss (letter fallback).
    "Чудовий вечір для перевірки читання довільного тексту.",
    // Latin loanwords must emit IPA ɡ, not ASCII g (breaks Piper maps).
    "Legacy Helper google"
  ];
  for (const sample of samples) {
    const phonemes = context.AI_NTTS_UK_G2P.phonemize(sample).replace(/\u0361/gu, "");
    assert(phonemes.length > 3, `empty phonemes for: ${sample}`);
    assert(!/[А-Яа-яІіЇїЄєҐґ]/u.test(phonemes), `Cyrillic leaked into phonemes: ${phonemes}`);
    assert(phonemes.includes("ˈ"), `missing stress for: ${sample}`);
    assert(!/[gG]/.test(phonemes), `ASCII g leaked into UK phonemes: ${phonemes}`);
  }
}

function testEspeakG2PRouter() {
  const context = makeContext();
  load("neural/runtime/g2p-core.js", context);
  for (const file of [
    "neural/runtime/uk-g2p-data.js",
    "neural/runtime/en-g2p-data.js",
    "neural/runtime/es-g2p-data.js",
    "neural/runtime/fr-g2p-data.js",
    "neural/runtime/de-g2p-data.js",
    "neural/runtime/pl-g2p-data.js",
    "neural/runtime/uk-g2p.js",
    "neural/runtime/en-g2p.js",
    "neural/runtime/es-g2p.js",
    "neural/runtime/fr-g2p.js",
    "neural/runtime/de-g2p.js",
    "neural/runtime/pl-g2p.js",
    "neural/runtime/espeak-g2p.js"
  ]) {
    load(file, context);
  }
  assert.equal(context.AI_NTTS_ESPEAK_G2P.normalizeVoice("en-us"), "en-us");
  const uk = context.AI_NTTS_ESPEAK_G2P.phonemize("Вітаю!", "uk");
  assert(uk.includes("β"), `uk espeak route failed: ${uk}`);
  const en = context.AI_NTTS_ESPEAK_G2P.phonemize("Hello world!", "en-us");
  assert(en.includes("h"), `en espeak route failed: ${en}`);
}

function testStaticContracts() {
  const manifest = JSON.parse(source("manifest.json"));
  assert.equal(
    manifest.content_security_policy?.extension_pages,
    "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';"
  );
  assert.equal(manifest.version, "2.0.0");
  assert(manifest.permissions.includes("tts"));

  const background = source("background.js");
  const content = source("content.js");
  const offscreen = source("offscreen.js");
  const playback = source("tts/playback-session.js");
  const shared = source("shared.js");
  const messageCode = `${background}\n${content}\n${offscreen}`;
  const catalogContext = makeContext();
  load("voice-catalog.js", catalogContext);
  assert(catalogContext.AI_NTTS_VOICE_CATALOG?.ENTRIES?.length === 14, "voice-catalog must define 14 voices");
  assert(shared.includes("AI_NTTS_VOICE_CATALOG"), "shared.js must consume voice-catalog.js");
  for (const entry of catalogContext.AI_NTTS_VOICE_CATALOG.ENTRIES) {
    assert(entry.piper?.status === "locked", `${entry.voiceId} must be locked`);
    assert(entry.piper?.modelId, `${entry.voiceId} must have piper.modelId`);
    assert(entry.piper?.numSpeakers === 1, `${entry.voiceId} must be single-speaker`);
    assert(!entry.bootstrap || entry.bootstrap.speakerId == null, `${entry.voiceId} bootstrap must not use speakerId`);
  }
  const modelIds = catalogContext.AI_NTTS_VOICE_CATALOG.ENTRIES.map((e) => e.piper.modelId);
  assert.equal(new Set(modelIds).size, 14, "each voice must map to a unique piper modelId");
  assert(background.includes("voice-package-manager.js"), "background must load voice-package-manager");
  assert(background.includes("tts/premium.js"), "background must load premium.js");
  assert(shared.includes('FREE_LANGUAGES = Object.freeze(["uk", "ru"])'), "only uk/ru are free neural languages");
  assert(!messageCode.includes("dataUrl"), "audio dataUrl must not cross extension messages");
  assert(!messageCode.includes("AI_NTTS_PLAY_AUDIO"), "legacy audio message path must be removed");
  assert(!messageCode.includes("AI_NTTS_SYNTHESIZE"), "synthesis must remain inside offscreen");
  assert(!playback.includes("chrome.tts.onEvent"), "chrome.tts has no global onEvent contract");
  assert(!content.includes("ensureHelperReady"), "default content path must not require helper setup");
  assert(/legacyHelperEnabled:\s*false/.test(shared), "Legacy Helper must default to disabled");

  execFileSync("sha256sum", ["-c", "ASSETS.sha256"], {
    cwd: join(extension, "neural"),
    stdio: "pipe"
  });
}

function testOptionsUxContracts() {
  const options = source("options.js");
  const content = source("content.js");

  const prepareStart = options.indexOf('getElementById(`prepare-${language}`).addEventListener("click"');
  assert(prepareStart >= 0, "prepare-uk/ru click handlers must exist");
  const prepareBlock = options.slice(prepareStart, prepareStart + 1200);
  assert(prepareBlock.includes("readVoiceField"), "Prepare must use readVoiceField for selected voice");
  assert(
    prepareBlock.includes("ensureSelectedVoicePackage"),
    "Prepare must call ensureSelectedVoicePackage for selected voice"
  );
  assert(
    prepareBlock.includes("AI_NTTS_PREPARE_LOCAL_NEURAL") && prepareBlock.includes("voiceId"),
    "Prepare must send selected voiceId to AI_NTTS_PREPARE_LOCAL_NEURAL"
  );
  assert(
    !/uk-UA-PolinaNeural|ru-RU-DariyaNeural/.test(prepareBlock),
    "Prepare handlers must not hardcode Polina/Dariya"
  );

  const saveTokenMatch = options.match(/async function saveToken\(\) \{[\s\S]*?\n  \}/);
  assert(saveTokenMatch, "saveToken must exist");
  assert(
    /legacyHelperEnabled:\s*true/.test(saveTokenMatch[0]),
    "successful token connect must enable legacyHelperEnabled"
  );

  assert(
    content.includes("settings.legacyHelperEnabled"),
    "content playback errors must consult legacyHelperEnabled"
  );
  assert(
    /if\s*\(\s*!settings\.legacyHelperEnabled\s*\)/.test(content)
      || /if\s*\(\s*settings\.legacyHelperEnabled\s*\)/.test(content),
    "Zero Setup path must gate helper setup on legacyHelperEnabled"
  );

  const setupPanelMatch = content.match(/async function showSetupPanel[\s\S]*?\n  \}/);
  assert(setupPanelMatch, "showSetupPanel must exist");
  const setupBody = setupPanelMatch[0];
  assert(
    setupBody.includes('querySelector(".ai-ntts-setup-open")'),
    "Settings open must be bound to setup-open button"
  );
  const autoOpen = setupBody.replace(
    /querySelector\("\.ai-ntts-setup-open"\)[\s\S]*?openSetupOptions\(\);/,
    ""
  );
  assert(
    !autoOpen.includes("openSetupOptions()"),
    "showSetupPanel must not auto-open options outside the button listener"
  );

  const cancelStart = options.indexOf('cancelDownloadBtn.addEventListener("click"');
  assert(cancelStart >= 0, "voice-download-cancel handler must exist");
  const cancelBlock = options.slice(cancelStart, cancelStart + 900);
  assert(
    !/readVoiceField\(\s*["']voiceUk["']\s*\)/.test(cancelBlock),
    "cancel must not fall back to voiceUk"
  );
  assert(
    !/readVoiceField\(\s*["']voiceRu["']\s*\)/.test(cancelBlock),
    "cancel must not fall back to voiceRu"
  );
  assert(
    cancelBlock.includes("dataset.voice") || cancelBlock.includes("downloading"),
    "cancel must resolve voiceId from dataset or single downloading package"
  );

  assert(
    !/selectedVoiceId === ["']ru-RU-DariyaNeural["']/.test(options),
    "bootstrap label must use package source, not hardcoded Dariya voiceId"
  );
  assert(
    options.includes('source === "bootstrap"') || options.includes("source === 'bootstrap'"),
    "RU bootstrap status text must key off package source"
  );
}

function testHelperSecurityContracts() {
  const helperRoot = join(root, "helper-service-1.1.0");
  const server = readFileSync(join(helperRoot, "server.py"), "utf8");
  const config = source("config.js");
  const background = source("background.js");
  const offscreen = source("offscreen.js");
  const installSh = readFileSync(join(helperRoot, "install.sh"), "utf8");
  const installPs1 = readFileSync(join(helperRoot, "install.ps1"), "utf8");
  const installMacos = readFileSync(join(helperRoot, "install-macos.sh"), "utf8");

  assert(server.includes("def origin_allowed"), "server.py must define origin_allowed");
  assert(server.includes("allowed_extension_origins"), "server.py must use allowed_extension_origins");
  assert(server.includes("async def register_origin"), "server.py must expose register_origin");
  assert(server.includes("class RateLimiter"), "server.py must define RateLimiter");
  assert(
    /RateLimiter\(\s*max_per_minute\s*=\s*30\s*,\s*max_queue\s*=\s*8\s*\)/.test(server),
    "synthesize rate limit must be RateLimiter(max_per_minute=30, max_queue=8)"
  );

  const healthMatch = server.match(/async def health\([\s\S]*?\n(?:async def |def |class |@)/);
  assert(healthMatch, "server.py health() must exist");
  const healthBody = healthMatch[0];
  assert(
    /web\.json_response\(\s*\{\s*"ok":\s*True\s*\}\s*\)/.test(healthBody)
      || /return web\.json_response\(\{"ok": True\}\)/.test(healthBody),
    "public /health must return only { ok: true }"
  );
  assert(!healthBody.includes("premium_configured"), "public /health must not expose premium_configured");
  assert(!/"service"\s*:/.test(healthBody), "public /health must not expose service");
  assert(!/"version"\s*:/.test(healthBody), "public /health must not expose version");
  assert(server.includes("async def health_details"), "service/version belong in /health/details");

  assert(config.includes("HELPER_BOOTSTRAP_SHA256"), "config.js must pin HELPER_BOOTSTRAP_SHA256");
  assert(config.includes("sha256sum"), "Linux install command must verify with sha256sum");
  assert(config.includes("Get-FileHash"), "Windows install command must verify with Get-FileHash");

  for (const [name, script] of [
    ["install.sh", installSh],
    ["install.ps1", installPs1],
    ["install-macos.sh", installMacos]
  ]) {
    assert(
      /Token file:/i.test(script),
      `${name} must print Token file path`
    );
    assert(
      /Helper token \(6 letters\/digits\):/i.test(script)
        || /6-character Helper token/i.test(script),
      `${name} must describe the 6-character Helper token`
    );
    assert(
      /Show token again:/i.test(script)
        || /Get-Content/i.test(script),
      `${name} must print a read-command for the token file`
    );
  }
  assert(installSh.includes("cat $token_file") || installSh.includes("cat \"$token_file\""), "install.sh read-command must use cat");
  assert(installMacos.includes("cat $token_file") || installMacos.includes("cat \"$token_file\""), "install-macos.sh read-command must use cat");
  assert(installPs1.includes("Get-Content"), "install.ps1 read-command must use Get-Content");
  assert(
    /Paste the 6-character code into Settings/i.test(installSh)
      && /Paste the 6-character code into Settings/i.test(installMacos)
      && /Paste the 6-character code into Settings/i.test(installPs1),
    "installers must tell users to paste the 6-character code into Settings"
  );

  assert(background.includes("function isOwnExtensionSender"), "background.js must define isOwnExtensionSender");
  assert(
    /sender\.id\s*===\s*chrome\.runtime\.id/.test(background),
    "background.js must compare sender.id to chrome.runtime.id"
  );

  assert(
    /sender\?\.id\s*!==\s*chrome\.runtime\.id/.test(offscreen),
    "offscreen.js must reject messages from foreign senders"
  );
  assert(
    offscreen.includes("AI_NTTS_PREMIUM.validateLicense")
      || /AI_NTTS_PREMIUM\?\.validateLicense/.test(offscreen),
    "offscreen.js legacy synthesize must call validateLicense"
  );
  const legacyMatch = offscreen.match(/async function synthesizeLegacy[\s\S]*?\n  async function /);
  assert(legacyMatch, "offscreen.js synthesizeLegacy must exist");
  assert(
    /validateLicense/.test(legacyMatch[0]),
    "synthesizeLegacy must validate premium via validateLicense"
  );
  assert(
    !/premiumLicense\.length\s*>=\s*32/.test(legacyMatch[0])
      && !/X-AI-TTS-Premium[\s\S]{0,80}length\s*>=\s*32/.test(
        offscreen.match(/function helperHeaders[\s\S]*?\n  async function /)?.[0] || ""
      ),
    "X-AI-TTS-Premium must not be set merely for premiumLicense.length >= 32"
  );
  assert(
    /premiumValidated/.test(offscreen.match(/function helperHeaders[\s\S]*?\n  async function /)?.[0] || ""),
    "helperHeaders must gate X-AI-TTS-Premium on premiumValidated"
  );
}

await testPlaybackSessions();
await testBackendSelection();
await testConcurrentModelState();
await testVoicePackageReadyValidation();
testRussianG2P();
testUkrainianG2P();
testEspeakG2PRouter();
testStaticContracts();
testOptionsUxContracts();
testSessionCacheContracts();
testHelperSecurityContracts();

console.log("TTS contract check PASS");
console.log("- system session events and controls");
console.log("- Local Neural/System/Legacy selection order + Premium gating");
console.log("- concurrent UA/RU model preparation state (voice-keyed)");
console.log("- voice package ready requires non-empty IDB bytes");
console.log("- Russian G2P model-symbol coverage");
console.log("- Ukrainian espeak-aligned G2P");
console.log("- espeak G2P router (uk/en/es/fr/de/pl)");
console.log("- offscreen messaging and asset hashes");
console.log("- options/content UX contracts (A6–A8, B6–B9)");
console.log("- session/cache contracts (A9, B1–B5)");
console.log("- helper security contracts (A10, A11, B10–B13, C1)");
