(() => {
  "use strict";

  /** Bundled / free Local Neural languages — never fall back to System TTS silently. */
  const FREE_NEURAL_LANGUAGES = new Set(["uk", "ru"]);

  function normalizeLanguage(language) {
    const normalized = String(language || "uk").toLowerCase().replace("_", "-");
    const short = normalized.split("-")[0];
    if (typeof AI_NTTS_LOCAL_NEURAL.normalizeLanguage === "function") {
      return AI_NTTS_LOCAL_NEURAL.normalizeLanguage(short) || short;
    }
    return short;
  }

  function neuralStateReady(neuralStatus) {
    const state = neuralStatus?.state;
    return state === "ready" || state === "packaged" || state === "preparing";
  }

  async function hasPremiumAccess() {
    if (typeof AI_NTTS_PREMIUM?.isActive === "function") {
      return AI_NTTS_PREMIUM.isActive();
    }
    return false;
  }

  async function selectBackend(language) {
    const normalized = normalizeLanguage(language);
    const neuralSupported = AI_NTTS_LOCAL_NEURAL.isSupported(normalized);
    const premiumActive = await hasPremiumAccess();
    const freeNeural = FREE_NEURAL_LANGUAGES.has(normalized);
    let neuralStatus = null;

    if (neuralSupported) {
      neuralStatus = await AI_NTTS_MODEL_MANAGER.status(normalized);
      const canUseNeural = neuralStateReady(neuralStatus) && (freeNeural || premiumActive);
      if (canUseNeural) {
        return { backend: "local-neural", neuralStatus, premiumActive, freeNeural };
      }
    }

    if (!freeNeural && await AI_NTTS_SYSTEM_TTS.hasVoiceForLanguage(normalized)) {
      if (neuralSupported) AI_NTTS_MODEL_MANAGER.startBackgroundPrep(normalized).catch(() => undefined);
      return { backend: "system", neuralStatus, premiumActive, freeNeural };
    }

    if (await AI_NTTS_LEGACY_HELPER.isAvailable()) {
      return { backend: "legacy", neuralStatus, premiumActive, freeNeural };
    }

    if (neuralSupported && neuralStatus?.state !== "error" && (freeNeural || premiumActive)) {
      return { backend: "local-neural", neuralStatus, premiumActive, freeNeural };
    }

    return { backend: "none", neuralStatus, premiumActive, freeNeural };
  }

  async function speak(text, opts = {}, tabId = null) {
    const language = String(opts.language || "uk");
    const selection = await selectBackend(language);
    if (selection.backend === "local-neural") {
      return AI_NTTS_LOCAL_NEURAL.speak(text, opts, tabId);
    }
    if (selection.backend === "system") {
      await globalThis.AI_NTTS_OFFSCREEN_BRIDGE.stopActiveBuffer("interrupted");
      return AI_NTTS_PLAYBACK.speakSystem(text, opts, tabId);
    }
    if (selection.backend === "legacy") {
      return globalThis.AI_NTTS_OFFSCREEN_BRIDGE.startBuffer({
        backend: "legacy",
        text,
        opts,
        tabId
      });
    }
    const neuralError = selection.neuralStatus?.error;
    if (!selection.freeNeural && !selection.premiumActive && AI_NTTS_SHARED?.premiumRequiredMessage) {
      return {
        ok: false,
        error: AI_NTTS_SHARED.premiumRequiredMessage(normalizeLanguage(language)),
        errorCode: "premium_required"
      };
    }
    return {
      ok: false,
      error: neuralError || "No TTS backend available for this language.",
      errorCode: neuralError ? "local_neural_error" : "no_tts_backend"
    };
  }

  globalThis.AI_NTTS_BACKEND_MANAGER = Object.freeze({ selectBackend, speak, hasPremiumAccess });
})();
