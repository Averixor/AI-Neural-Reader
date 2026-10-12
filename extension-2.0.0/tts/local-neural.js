(() => {
  "use strict";

  const catalog = globalThis.AI_NTTS_VOICE_CATALOG;
  const SUPPORTED_LANGUAGES = Object.freeze(Object.keys(catalog?.BY_LANGUAGE || { uk: 1, ru: 1 }));
  const PACKAGE_WAIT_MS = 3 * 60 * 1000;

  function normalizeLanguage(language) {
    const normalized = String(language || "").toLowerCase().replace("_", "-");
    const short = normalized.split("-")[0];
    return SUPPORTED_LANGUAGES.includes(short) ? short : "";
  }

  function isSupported(language) {
    return SUPPORTED_LANGUAGES.includes(normalizeLanguage(language));
  }

  function resolveVoiceId(languageOrVoice, languageHint = "") {
    if (catalog?.BY_VOICE_ID?.[languageOrVoice]) return languageOrVoice;
    const language = normalizeLanguage(languageHint || languageOrVoice);
    if (!language) return "";
    if (catalog?.normalizeVoiceId) {
      return catalog.normalizeVoiceId(languageOrVoice, language);
    }
    return catalog?.DEFAULT_VOICE_BY_LANGUAGE?.[language] || "";
  }

  function bridge() {
    if (!globalThis.AI_NTTS_OFFSCREEN_BRIDGE) {
      throw new Error("Local Neural offscreen bridge is unavailable");
    }
    return globalThis.AI_NTTS_OFFSCREEN_BRIDGE;
  }

  async function status(language, voiceId = null) {
    const normalized = normalizeLanguage(language);
    if (!normalized) {
      return { ok: true, supported: false, packaged: false, state: "unsupported", language: normalized };
    }
    const asVoice = catalog?.BY_VOICE_ID?.[voiceId] || catalog?.BY_VOICE_ID?.[language];
    const resolved = asVoice?.voiceId
      || resolveVoiceId(voiceId, normalized)
      || catalog?.DEFAULT_VOICE_BY_LANGUAGE?.[normalized]
      || normalized;
    return bridge().modelStatus(resolved);
  }

  async function isModelReady(language, voiceId = null) {
    const result = await status(language, voiceId);
    return Boolean(result?.ok && result?.state === "ready");
  }

  async function prepareModel(languageOrVoice, voiceId = null) {
    const asLanguageVoice = catalog?.BY_VOICE_ID?.[languageOrVoice];
    const asExplicitVoice = catalog?.BY_VOICE_ID?.[voiceId];
    const asVoice = asExplicitVoice || asLanguageVoice;
    const language = asVoice ? asVoice.language : normalizeLanguage(languageOrVoice);
    if (!language) {
      return { ok: false, supported: false, state: "unsupported", language: languageOrVoice };
    }
    const resolved = asVoice?.voiceId
      || resolveVoiceId(voiceId || languageOrVoice, language)
      || catalog?.DEFAULT_VOICE_BY_LANGUAGE?.[language];
    if (resolved && globalThis.AI_NTTS_VOICE_PACKAGE_MANAGER) {
      const pkg = await AI_NTTS_VOICE_PACKAGE_MANAGER.ensureReady(resolved);
      if (!pkg.ok && pkg.state !== "ready") {
        return { ok: false, state: pkg.state || "error", language, voiceId: resolved, error: pkg.error };
      }
    }
    return bridge().prepareModel(resolved || language);
  }

  function notifyPreparing(tabId, sessionId, detail = {}) {
    if (!Number.isInteger(tabId) || !sessionId) return;
    chrome.tabs.sendMessage(tabId, {
      type: "AI_NTTS_PLAYBACK_EVENT",
      sessionId,
      backend: "local-neural",
      status: "preparing",
      ...detail
    }).catch(() => undefined);
  }

  async function ensurePackageReady(voiceId, opts = {}, tabId = null) {
    const ready = await AI_NTTS_VOICE_PACKAGE_MANAGER.status(voiceId);
    if (ready.state === "ready") return { ok: true, ...ready };

    const ensurePromise = AI_NTTS_VOICE_PACKAGE_MANAGER.ensureReady(voiceId);
    const started = Date.now();
    const sessionId = String(opts.sessionId || "");
    while (true) {
      const live = await AI_NTTS_VOICE_PACKAGE_MANAGER.status(voiceId);
      notifyPreparing(tabId, sessionId, {
        downloadProgress: Number(live.progress) || 0,
        phase: live.state === "downloading" ? "download" : "prepare"
      });
      chrome.storage.session.set({ aiNttsDownloadHeartbeat: Date.now() }).catch(() => undefined);

      if (live.state === "ready") return { ok: true, ...live };
      if (live.state === "error") {
        return {
          ok: false,
          error: live.error || `Local Neural package not ready for ${voiceId}.`,
          errorCode: live.errorCode || "package_missing"
        };
      }
      if (Date.now() - started >= PACKAGE_WAIT_MS) {
        try { await AI_NTTS_VOICE_PACKAGE_MANAGER.cancelDownload(voiceId); } catch (_e) { /* ignore */ }
        return {
          ok: false,
          error: "HQ voice download timed out. Open Settings → Prepare, then try again.",
          errorCode: "package_download_timeout"
        };
      }

      const raced = await Promise.race([
        ensurePromise.then((result) => ({ done: true, result })),
        new Promise((resolve) => setTimeout(() => resolve({ done: false }), 1000))
      ]);
      if (raced.done) {
        const ensured = raced.result;
        if (ensured?.ok || ensured?.state === "ready") return { ok: true, ...ensured };
        return {
          ok: false,
          error: ensured?.error || `Local Neural package not ready for ${voiceId}.`,
          errorCode: ensured?.errorCode || "package_missing"
        };
      }
    }
  }

  async function speak(text, opts = {}, tabId = null) {
    const language = normalizeLanguage(opts.language);
    if (!language) {
      return { ok: false, error: "Local Neural language unsupported", errorCode: "unsupported_language" };
    }
    const voiceId = resolveVoiceId(opts.voice, language) || opts.voice;
    if (voiceId && globalThis.AI_NTTS_VOICE_PACKAGE_MANAGER) {
      const ensured = await ensurePackageReady(voiceId, opts, tabId);
      if (!ensured.ok) {
        return {
          ok: false,
          error: ensured.error || `Local Neural package not ready for ${voiceId}.`,
          errorCode: ensured.errorCode || "package_missing"
        };
      }
    }
    return bridge().startBuffer({
      backend: "local-neural",
      text,
      opts: { ...opts, language, voice: voiceId, queue: Boolean(opts.queue) },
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
