(() => {
  "use strict";

  async function selectBackend(language) {
    const neuralSupported = AI_NTTS_LOCAL_NEURAL.isSupported(language);
    let neuralStatus = null;
    if (neuralSupported) {
      neuralStatus = await AI_NTTS_MODEL_MANAGER.status(language);
      if (neuralStatus?.state === "ready") {
        return { backend: "local-neural", neuralStatus };
      }
    }

    if (await AI_NTTS_SYSTEM_TTS.hasVoiceForLanguage(language)) {
      if (neuralSupported) AI_NTTS_MODEL_MANAGER.startBackgroundPrep(language).catch(() => undefined);
      return { backend: "system", neuralStatus };
    }

    if (await AI_NTTS_LEGACY_HELPER.isAvailable()) {
      return { backend: "legacy", neuralStatus };
    }

    if (neuralSupported && neuralStatus?.state !== "error") {
      return { backend: "local-neural", neuralStatus };
    }
    return { backend: "none", neuralStatus };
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
    return {
      ok: false,
      error: neuralError || "No TTS backend available for this language.",
      errorCode: neuralError ? "local_neural_error" : "no_tts_backend"
    };
  }

  globalThis.AI_NTTS_BACKEND_MANAGER = Object.freeze({ selectBackend, speak });
})();
