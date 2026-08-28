(() => {
  "use strict";

  const SUPPORTED_LANGUAGES = Object.freeze(["uk", "ru"]);

  function normalizeLanguage(language) {
    const normalized = String(language || "").toLowerCase().replace("_", "-");
    if (normalized === "uk" || normalized.startsWith("uk-")) return "uk";
    if (normalized === "ru" || normalized.startsWith("ru-")) return "ru";
    return "";
  }

  function isSupported(language) {
    return SUPPORTED_LANGUAGES.includes(normalizeLanguage(language));
  }

  function bridge() {
    if (!globalThis.AI_NTTS_OFFSCREEN_BRIDGE) {
      throw new Error("Local Neural offscreen bridge is unavailable");
    }
    return globalThis.AI_NTTS_OFFSCREEN_BRIDGE;
  }

  async function status(language) {
    const normalized = normalizeLanguage(language);
    if (!normalized) {
      return { ok: true, supported: false, packaged: false, state: "unsupported", language: normalized };
    }
    return bridge().modelStatus(normalized);
  }

  async function isModelReady(language) {
    const result = await status(language);
    return Boolean(result?.ok && result?.state === "ready");
  }

  async function prepareModel(language) {
    const normalized = normalizeLanguage(language);
    if (!normalized) {
      return { ok: false, supported: false, state: "unsupported", language: normalized };
    }
    return bridge().prepareModel(normalized);
  }

  async function speak(text, opts = {}, tabId = null) {
    const language = normalizeLanguage(opts.language);
    if (!language) {
      return { ok: false, error: "Local Neural supports Ukrainian and Russian only", errorCode: "unsupported_language" };
    }
    return bridge().startBuffer({
      backend: "local-neural",
      text,
      opts: { ...opts, language },
      tabId
    });
  }

  globalThis.AI_NTTS_LOCAL_NEURAL = Object.freeze({
    SUPPORTED_LANGUAGES,
    normalizeLanguage,
    isSupported,
    status,
    isModelReady,
    prepareModel,
    speak
  });
})();
