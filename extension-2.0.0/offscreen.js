(() => {
  "use strict";

  const HELPER_TIMEOUT_MS = 25000;
  let current = null;

  function errorText(error) {
    return String(error?.message || error || "unknown error");
  }

  function audioPosition(entry, forceComplete = false) {
    const currentTime = Math.max(0, Number(entry.audio?.currentTime || 0));
    const rawDuration = Number(entry.audio?.duration || 0);
    const duration = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 0;
    const progress = forceComplete ? 1 : (duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0);
    return { currentTime, duration, progress };
  }

  function notify(entry, status, error = "", detail = {}) {
    chrome.runtime.sendMessage({
      target: "ai-ntts-background",
      type: "AI_NTTS_AUDIO_EVENT",
      playbackId: entry.playbackId,
      backend: entry.backend,
      status,
      error,
      ...detail
    }).catch(() => undefined);
  }

  function releaseAudio(entry) {
    if (entry.audio) {
      entry.audio.pause();
      entry.audio.removeAttribute("src");
      entry.audio.load();
      entry.audio = null;
    }
    if (entry.objectUrl) {
      URL.revokeObjectURL(entry.objectUrl);
      entry.objectUrl = "";
    }
  }

  function finish(entry, status, error = "") {
    if (current !== entry) return;
    const detail = audioPosition(entry, status === "ended");
    current = null;
    notify(entry, status, error, detail);
    releaseAudio(entry);
  }

  function stopCurrent(shouldNotify = true, reason = "cancelled") {
    if (typeof AI_NTTS_PIPER?.cancelSynthesis === "function") {
      AI_NTTS_PIPER.cancelSynthesis();
    }
    if (!current) return false;
    const entry = current;
    current = null;
    entry.cancelled = true;
    entry.controller?.abort();
    releaseAudio(entry);
    if (shouldNotify) notify(entry, "cancelled", reason);
    return true;
  }

  async function readLegacySettings() {
    const tokenKey = AI_NTTS_CONFIG.tokenStorageKey || "helperToken";
    const premiumKey = AI_NTTS_CONFIG.premiumStorageKey || "premiumLicense";
    const stored = await chrome.storage.local.get({
      legacyHelperEnabled: false,
      helperDisabled: false,
      onlineConsent: false,
      [tokenKey]: "",
      [premiumKey]: ""
    });
    const embeddedToken = String(AI_NTTS_CONFIG.token || "").trim();
    return {
      enabled: Boolean(stored.legacyHelperEnabled),
      token: stored.helperDisabled ? "" : String(stored[tokenKey] || embeddedToken).trim(),
      premiumLicense: String(stored[premiumKey] || "").trim(),
      onlineConsent: Boolean(stored.onlineConsent)
    };
  }

  function helperHeaders(settings, { premiumValidated = false } = {}) {
    const headers = {
      "Content-Type": "application/json",
      "X-AI-TTS-Token": settings.token
    };
    if (premiumValidated && settings.premiumLicense) {
      headers["X-AI-TTS-Premium"] = settings.premiumLicense;
    }
    return headers;
  }

  async function synthesizeLegacy(entry, text, opts) {
    const settings = await readLegacySettings();
    if (!settings.enabled) throw new Error("Legacy Helper is disabled");
    if (settings.token.length < 32) throw new Error("Legacy Helper is not paired");
    const language = String(opts.language || "");
    let premiumValidated = false;
    if (typeof AI_NTTS_PREMIUM?.validateLicense === "function" && settings.premiumLicense) {
      premiumValidated = await AI_NTTS_PREMIUM.validateLicense(settings.premiumLicense);
    }
    if (language && !AI_NTTS_SHARED.isFreeLanguage(language) && !premiumValidated) {
      throw new Error(AI_NTTS_SHARED.premiumRequiredMessage(language));
    }
    const payload = {
      text,
      language,
      voice: opts.voice,
      speed: opts.speed,
      pitch: opts.pitch,
      volume: opts.volume,
      backend: String(opts.backend || "auto")
    };
    if (!settings.onlineConsent && payload.backend !== "piper") {
      if (!AI_NTTS_SHARED.hasOfflineVoice(language)) {
        const name = AI_NTTS_SHARED.LANGUAGE_NAMES[language] || language;
        throw new Error(`Enable online Neural Voices to read ${name}`);
      }
      payload.backend = "piper";
    }

    const controller = new AbortController();
    entry.controller = controller;
    const timeoutId = setTimeout(() => controller.abort("timeout"), HELPER_TIMEOUT_MS);
    try {
      const response = await fetch(`${AI_NTTS_CONFIG.serviceBaseUrl}/synthesize`, {
        method: "POST",
        headers: helperHeaders(settings, { premiumValidated }),
        body: JSON.stringify(payload),
        signal: controller.signal,
        cache: "no-store"
      });
      if (!response.ok) {
        let reason = `HTTP ${response.status}`;
        try {
          const body = await response.json();
          if (body?.error) reason = String(body.error);
        } catch (_) {
          // Keep the status-only reason.
        }
        throw new Error(reason);
      }
      return {
        blob: await response.blob(),
        backend: "legacy",
        helperBackend: response.headers.get("X-AI-TTS-Backend") || "unknown",
        cache: response.headers.get("X-AI-TTS-Cache") || "miss"
      };
    } catch (error) {
      if (error?.name === "AbortError" && !entry.cancelled) {
        throw new Error("speech helper timed out");
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
      entry.controller = null;
    }
  }

  async function synthesize(entry, text, opts) {
    if (entry.backend === "local-neural") {
      const result = await AI_NTTS_PIPER.synthesize(text, opts);
      return { ...result, backend: "local-neural", cache: "miss" };
    }
    if (entry.backend === "legacy") return synthesizeLegacy(entry, text, opts);
    throw new Error(`Unsupported buffer backend: ${entry.backend}`);
  }

  async function attachAndPlay(entry, blob, volume) {
    if (entry.cancelled || current !== entry) throw new Error("cancelled");
    const objectUrl = URL.createObjectURL(blob);
    const audio = new Audio(objectUrl);
    audio.preload = "auto";
    if (!Number.isFinite(entry.volume)) entry.volume = Math.max(0, Math.min(1, Number(volume ?? 1)));
    audio.volume = entry.volume;
    audio.playbackRate = Math.max(
      0.5,
      Math.min(2, Number(entry.desiredSpeed || entry.baseSpeed || 1) / Math.max(0.75, entry.baseSpeed || 1))
    );
    entry.objectUrl = objectUrl;
    entry.audio = audio;
    audio.addEventListener("ended", () => finish(entry, "ended"), { once: true });
    audio.addEventListener("error", () => finish(entry, "error", "audio decode failed"), { once: true });
    const reportProgress = () => {
      const now = performance.now();
      if (now - entry.lastProgressAt < 180) return;
      entry.lastProgressAt = now;
      notify(entry, "progress", "", audioPosition(entry));
    };
    audio.addEventListener("loadedmetadata", reportProgress);
    audio.addEventListener("durationchange", reportProgress);
    audio.addEventListener("timeupdate", reportProgress);
    if (entry.pauseRequested) {
      audio.load();
      notify(entry, "paused", "", audioPosition(entry));
      return "paused";
    }
    await audio.play();
    if (entry.cancelled || current !== entry) throw new Error("cancelled");
    notify(entry, "playing", "", audioPosition(entry));
    return "playing";
  }

  async function speakBuffer(message) {
    stopCurrent(false);
    const entry = {
      playbackId: String(message.playbackId || crypto.randomUUID()),
      backend: String(message.backend || ""),
      audio: null,
      objectUrl: "",
      controller: null,
      cancelled: false,
      pauseRequested: false,
      lastProgressAt: 0,
      baseSpeed: Math.max(0.75, Math.min(2, Number(message.opts?.speed ?? 1))),
      desiredSpeed: Math.max(0.75, Math.min(2, Number(message.opts?.speed ?? 1))),
      volume: Math.max(0, Math.min(1, Number(message.opts?.volume ?? 1)))
    };
    current = entry;
    try {
      const result = await synthesize(entry, String(message.text || "").trim(), message.opts || {});
      if (entry.cancelled || current !== entry) return { ok: false, error: "cancelled", cancelled: true };
      const status = await attachAndPlay(entry, result.blob, message.opts?.volume);
      return {
        ok: true,
        playbackId: entry.playbackId,
        backend: entry.backend,
        status,
        cache: result.cache || "miss",
        helperBackend: result.helperBackend || "",
        voiceId: result.voiceId || "",
        sampleRate: result.sampleRate || 0,
        chunks: result.chunks || 0
      };
    } catch (error) {
      const messageText = errorText(error);
      if (entry.cancelled || current !== entry || messageText === "cancelled") {
        return { ok: false, error: "cancelled", cancelled: true };
      }
      finish(entry, "error", messageText);
      return { ok: false, error: messageText };
    }
  }

  function pause(playbackId) {
    if (!current || current.playbackId !== String(playbackId || "")) {
      return { ok: false, error: "no active audio" };
    }
    current.pauseRequested = true;
    if (current.audio) current.audio.pause();
    notify(current, "paused", "", audioPosition(current));
    return { ok: true, currentTime: Number(current.audio?.currentTime || 0), status: "paused" };
  }

  async function resume(playbackId) {
    if (!current || current.playbackId !== String(playbackId || "")) {
      return { ok: false, error: "no active audio" };
    }
    current.pauseRequested = false;
    if (current.audio) await current.audio.play();
    notify(current, "playing", "", audioPosition(current));
    return { ok: true, status: "playing" };
  }

  function setVolume(playbackId, value) {
    if (!current || current.playbackId !== String(playbackId || "")) {
      return { ok: false, error: "no active audio" };
    }
    const volume = Math.max(0, Math.min(1, Number(value ?? 1)));
    current.volume = volume;
    if (current.audio) current.audio.volume = volume;
    return { ok: true, value: volume };
  }

  function setRate(playbackId, value) {
    if (!current || current.playbackId !== String(playbackId || "")) {
      return { ok: false, error: "no active audio" };
    }
    const speed = Math.max(0.75, Math.min(2, Number(value ?? 1)));
    current.desiredSpeed = speed;
    const playbackRate = Math.max(0.5, Math.min(2, speed / Math.max(0.75, current.baseSpeed || 1)));
    if (current.audio) current.audio.playbackRate = playbackRate;
    return { ok: true, value: speed };
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.target !== "ai-ntts-offscreen") return false;
    if (sender?.id !== chrome.runtime.id || sender.tab) {
      sendResponse({ ok: false, error: "forbidden" });
      return false;
    }
    if (message.command === "model-status") {
      const target = message.voiceId || message.language;
      Promise.resolve(AI_NTTS_PIPER.status(target))
        .then(sendResponse)
        .catch((error) => sendResponse({
          ok: false,
          supported: AI_NTTS_PIPER.isSupported(message.language || message.voiceId),
          state: "error",
          language: String(message.language || ""),
          voiceId: String(message.voiceId || ""),
          error: errorText(error)
        }));
      return true;
    }
    if (message.command === "prepare-model") {
      const target = message.voiceId || message.language;
      AI_NTTS_PIPER.prepare(target)
        .then(sendResponse)
        .catch((error) => sendResponse({
          ok: false,
          supported: AI_NTTS_PIPER.isSupported(message.language || message.voiceId),
          state: "error",
          language: String(message.language || ""),
          voiceId: String(message.voiceId || ""),
          error: errorText(error)
        }));
      return true;
    }
    if (message.command === "speak-buffer") {
      speakBuffer(message)
        .then(sendResponse)
        .catch((error) => sendResponse({ ok: false, error: errorText(error) }));
      return true;
    }
    if (message.command === "pause") {
      sendResponse(pause(message.playbackId));
      return false;
    }
    if (message.command === "resume") {
      resume(message.playbackId)
        .then(sendResponse)
        .catch((error) => sendResponse({ ok: false, error: errorText(error) }));
      return true;
    }
    if (message.command === "set-volume") {
      sendResponse(setVolume(message.playbackId, message.value));
      return false;
    }
    if (message.command === "set-rate") {
      sendResponse(setRate(message.playbackId, message.value));
      return false;
    }
    if (message.command === "stop") {
      const matches = !message.playbackId || current?.playbackId === String(message.playbackId);
      const wasActive = matches ? stopCurrent(message.notify !== false, String(message.reason || "cancelled")) : false;
      sendResponse({ ok: true, wasActive });
      return false;
    }
    if (message.command === "active-status") {
      sendResponse(current
        ? {
            ok: true,
            active: true,
            playbackId: current.playbackId,
            backend: current.backend,
            status: current.pauseRequested ? "paused" : "playing"
          }
        : { ok: true, active: false });
      return false;
    }
    return false;
  });
})();
