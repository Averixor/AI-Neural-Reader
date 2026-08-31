(() => {
  "use strict";

  const catalog = globalThis.AI_NTTS_VOICE_CATALOG;
  const SUPPORTED_LANGUAGES = Object.freeze(Object.keys(catalog?.BY_LANGUAGE || { uk: 1, ru: 1 }));

  function normalizeLanguage(language) {
    const normalized = String(language || "").toLowerCase().replace("_", "-");
    const short = normalized.split("-")[0];
    return SUPPORTED_LANGUAGES.includes(short) ? short : "";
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
    return Boolean(result?.ok && (result?.state === "ready" || result?.state === "packaged"));
  }

  async function prepareModel(language) {
    const normalized = normalizeLanguage(language);
    if (!normalized) {
      return { ok: false, supported: false, state: "unsupported", language: normalized };
    }
    const voiceId = catalog?.DEFAULT_VOICE_BY_LANGUAGE?.[normalized];
    if (voiceId && globalThis.AI_NTTS_VOICE_PACKAGE_MANAGER) {
      const pkg = await AI_NTTS_VOICE_PACKAGE_MANAGER.ensureReady(voiceId);
      if (!pkg.ok && pkg.state !== "ready") {
        return { ok: false, state: pkg.state || "error", language: normalized, error: pkg.error };
      }
    }
    return bridge().prepareModel(normalized);
  }

  async function speak(text, opts = {}, tabId = null) {
    const language = normalizeLanguage(opts.language);
    if (!language) {
      return { ok: false, error: "Local Neural language unsupported", errorCode: "unsupported_language" };
    }
    const voiceId = catalog?.normalizeVoiceId?.(opts.voice, language) || opts.voice;
    if (voiceId && globalThis.AI_NTTS_VOICE_PACKAGE_MANAGER) {
      const ready = await AI_NTTS_VOICE_PACKAGE_MANAGER.status(voiceId);
      if (ready.state !== "ready") {
        const ensured = await AI_NTTS_VOICE_PACKAGE_MANAGER.ensureReady(voiceId);
        if (!ensured.ok && ensured.state !== "ready") {
          return {
            ok: false,
            error: ensured.error || `Local Neural package not ready for ${voiceId}. Download the voice package first.`,
            errorCode: ensured.errorCode || "package_missing"
          };
        }
      }
    }
    return bridge().startBuffer({
      backend: "local-neural",
      text,
      opts: { ...opts, language, voice: voiceId },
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
