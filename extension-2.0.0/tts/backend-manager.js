(() => {
  "use strict";

  /** Bundled / free Local Neural languages (no Premium for HQ packages). */
  const FREE_NEURAL_LANGUAGES = new Set(["uk", "ru"]);

  function normalizeLanguage(language) {
    const normalized = String(language || "uk").toLowerCase().replace("_", "-");
    const short = normalized.split("-")[0];
    if (typeof AI_NTTS_LOCAL_NEURAL.normalizeLanguage === "function") {
      return AI_NTTS_LOCAL_NEURAL.normalizeLanguage(short) || short;
    }
    return short;
  }

  function resolveVoiceId(language, voiceId) {
    const catalog = globalThis.AI_NTTS_VOICE_CATALOG;
    if (catalog?.normalizeVoiceId) {
      return catalog.normalizeVoiceId(voiceId, language);
    }
    return voiceId || catalog?.DEFAULT_VOICE_BY_LANGUAGE?.[language] || "";
  }

  function neuralStateFullyReady(neuralStatus) {
    return neuralStatus?.state === "ready" || neuralStatus?.state === "packaged";
  }

  function neuralCanPrepare(neuralStatus) {
    const state = neuralStatus?.state;
    return state === "packaged" || state === "preparing" || state === "download" || state === "downloading";
  }

  async function hasPremiumAccess() {
    if (typeof AI_NTTS_PREMIUM?.isActive === "function") {
      return AI_NTTS_PREMIUM.isActive();
    }
    return false;
  }

  function kickPackageDownload(voiceId) {
    const manager = globalThis.AI_NTTS_VOICE_PACKAGE_MANAGER;
    if (!voiceId || typeof manager?.ensureReady !== "function") return;
    manager.ensureReady(voiceId).catch(() => undefined);
  }

  async function selectBackend(language, voiceId = null) {
    const normalized = normalizeLanguage(language);
    const resolvedVoice = resolveVoiceId(normalized, voiceId);
    const neuralSupported = AI_NTTS_LOCAL_NEURAL.isSupported(normalized);
    const premiumActive = await hasPremiumAccess();
    const freeNeural = FREE_NEURAL_LANGUAGES.has(normalized);
    let neuralStatus = null;

    if (neuralSupported) {
      neuralStatus = await AI_NTTS_MODEL_MANAGER.status(normalized, resolvedVoice);
    }

    const neuralAllowed = neuralSupported && (freeNeural || premiumActive);

    // Explicit Advanced path: when Legacy Helper is enabled + paired + healthy,
    // prefer it over in-browser WASM Local Neural (edge-tts / Helper Piper is
    // the continuous HQ stream the user opted into).
    if (await AI_NTTS_LEGACY_HELPER.isAvailable()) {
      return { backend: "legacy", neuralStatus, premiumActive, freeNeural, voiceId: resolvedVoice };
    }

    // Zero Setup default: packaged/ready Local Neural.
    if (neuralAllowed && neuralStateFullyReady(neuralStatus)) {
      return { backend: "local-neural", neuralStatus, premiumActive, freeNeural, voiceId: resolvedVoice };
    }

    if (neuralAllowed && neuralCanPrepare(neuralStatus)) {
      kickPackageDownload(resolvedVoice);
      return { backend: "local-neural", neuralStatus, premiumActive, freeNeural, voiceId: resolvedVoice };
    }

    if (await AI_NTTS_SYSTEM_TTS.hasVoiceForLanguage(normalized)) {
      return { backend: "system", neuralStatus, premiumActive, freeNeural, voiceId: resolvedVoice };
    }

    return { backend: "none", neuralStatus, premiumActive, freeNeural, voiceId: resolvedVoice };
  }

  async function speak(text, opts = {}, tabId = null) {
    const language = String(opts.language || "uk");
    const voiceId = resolveVoiceId(normalizeLanguage(language), opts.voice);
    const selection = await selectBackend(language, voiceId);
    const speakOpts = { ...opts, voice: selection.voiceId || voiceId || opts.voice };

    if (selection.backend === "legacy") {
      return globalThis.AI_NTTS_OFFSCREEN_BRIDGE.startBuffer({
        backend: "legacy",
        text,
        opts: speakOpts,
        tabId
      });
    }

    if (selection.backend === "local-neural") {
      const result = await AI_NTTS_LOCAL_NEURAL.speak(text, speakOpts, tabId);
      if (result?.ok) return result;
      if (await AI_NTTS_LEGACY_HELPER.isAvailable()) {
        return globalThis.AI_NTTS_OFFSCREEN_BRIDGE.startBuffer({
          backend: "legacy",
          text,
          opts: speakOpts,
          tabId
        });
      }
      if (await AI_NTTS_SYSTEM_TTS.hasVoiceForLanguage(normalizeLanguage(language))) {
        await globalThis.AI_NTTS_OFFSCREEN_BRIDGE.stopActiveBuffer("interrupted").catch(() => undefined);
        const fallback = await AI_NTTS_PLAYBACK.speakSystem(text, speakOpts, tabId);
        if (fallback?.ok) return { ...fallback, fallbackFrom: "local-neural" };
      }
      return result;
    }

    if (selection.backend === "system") {
      await globalThis.AI_NTTS_OFFSCREEN_BRIDGE.stopActiveBuffer("interrupted").catch(() => undefined);
      return AI_NTTS_PLAYBACK.speakSystem(text, speakOpts, tabId);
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

  async function prefetch(text, opts = {}) {
    const language = String(opts.language || "uk");
    const voiceId = resolveVoiceId(normalizeLanguage(language), opts.voice);
    const selection = await selectBackend(language, voiceId);
    if (selection.backend !== "local-neural" && selection.backend !== "legacy") {
      return { ok: false, skipped: true, backend: selection.backend };
    }
    const speakOpts = {
      ...opts,
      voice: selection.voiceId || voiceId || opts.voice,
      sessionId: opts.sessionId || opts.prefetchKey || crypto.randomUUID()
    };
    return globalThis.AI_NTTS_OFFSCREEN_BRIDGE.prefetchBuffer({
      backend: selection.backend,
      text,
      opts: speakOpts
    });
  }

  globalThis.AI_NTTS_BACKEND_MANAGER = Object.freeze({
    selectBackend,
    speak,
    prefetch,
    hasPremiumAccess
  });
})();
