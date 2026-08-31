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
    systemVoice: false,
    helper: false,
    premiumActive: false,
    prepCalls: 0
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
      status: async () => ({
        ok: state.localState !== "error",
        supported: state.localSupported,
        packaged: state.localSupported,
        state: state.localState,
        error: state.localState === "error" ? "model failed" : ""
      }),
      startBackgroundPrep: async () => {
        state.prepCalls += 1;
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
    "local-neural",
    "paired Legacy Helper must not override ready Local Neural"
  );
  state.helper = false;

  state.localState = "packaged";
  assert.equal((await context.AI_NTTS_BACKEND_MANAGER.selectBackend("ru")).backend, "local-neural");
  assert.equal((await context.AI_NTTS_BACKEND_MANAGER.selectBackend("uk")).backend, "local-neural");
  assert.equal(state.prepCalls, 0, "packaged UA/RU must not fall back to System TTS");

  state.systemVoice = false;
  assert.equal((await context.AI_NTTS_BACKEND_MANAGER.selectBackend("uk")).backend, "local-neural");

  state.localState = "preparing";
  state.helper = true;
  assert.equal(
    (await context.AI_NTTS_BACKEND_MANAGER.selectBackend("ru")).backend,
    "local-neural",
    "UA/RU stay on Local Neural while preparing (no System TTS fallback)"
  );

  state.helper = false;
  assert.equal(
    (await context.AI_NTTS_BACKEND_MANAGER.selectBackend("ru")).backend,
    "local-neural",
    "paired-but-disabled helper must not override Local Neural preparation path"
  );

  state.localState = "error";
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
  assert(state.prepCalls >= 1, "background prep may warm EN model while on System TTS");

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
}

async function testConcurrentModelState() {
  const local = makeStorageArea();
  const context = makeContext({
    chrome: { storage: { local } },
    AI_NTTS_LOCAL_NEURAL: {
      SUPPORTED_LANGUAGES: ["uk", "ru"],
      normalizeLanguage: (language) => (["uk", "ru"].includes(language) ? language : ""),
      isSupported: (language) => ["uk", "ru"].includes(language),
      status: async (language) => ({ ok: true, supported: true, packaged: true, state: "packaged", language }),
      prepareModel: async (language) => {
        await new Promise((resolvePromise) => setTimeout(resolvePromise, language === "uk" ? 20 : 5));
        return { ok: true, state: "ready", language, voiceId: `${language}-voice` };
      }
    }
  });
  load("tts/model-manager.js", context);
  await Promise.all([
    context.AI_NTTS_MODEL_MANAGER.startBackgroundPrep("uk"),
    context.AI_NTTS_MODEL_MANAGER.startBackgroundPrep("ru")
  ]);
  const stored = await context.AI_NTTS_MODEL_MANAGER.readPrepState();
  assert.equal(stored.uk.state, "ready");
  assert.equal(stored.ru.state, "ready");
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
    const unsupported = [...new Set([...phonemes].filter((character) => (
      !config.phoneme_id_map[character] && !/[\p{P}\p{S}\s]/u.test(character)
    )))];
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
    "Українська мова належить до слав'янської групи."
  ];
  for (const sample of samples) {
    const phonemes = context.AI_NTTS_UK_G2P.phonemize(sample).replace(/\u0361/gu, "");
    assert(phonemes.length > 3, `empty phonemes for: ${sample}`);
    assert(!/[А-Яа-яІіЇїЄєҐґ]/u.test(phonemes), `Cyrillic leaked into phonemes: ${phonemes}`);
    assert(phonemes.includes("ˈ"), `missing stress for: ${sample}`);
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

await testPlaybackSessions();
await testBackendSelection();
await testConcurrentModelState();
testRussianG2P();
testUkrainianG2P();
testEspeakG2PRouter();
testStaticContracts();

console.log("TTS contract check PASS");
console.log("- system session events and controls");
console.log("- Local Neural/System/Legacy selection order + Premium gating");
console.log("- concurrent UA/RU model preparation state");
console.log("- Russian G2P model-symbol coverage");
console.log("- Ukrainian espeak-aligned G2P");
console.log("- espeak G2P router (uk/en/es/fr/de/pl)");
console.log("- offscreen messaging and asset hashes");
