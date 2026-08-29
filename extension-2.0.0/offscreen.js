(() => {
  "use strict";

  const HELPER_TIMEOUT_MS = 25000;
  let current = null;

  function errorText(error) {
    return String(error?.message || error || "unknown error");
  }

  function notify(entry, status, error = "") {
    chrome.runtime.sendMessage({
      target: "ai-ntts-background",
      type: "AI_NTTS_AUDIO_EVENT",
      playbackId: entry.playbackId,
      backend: entry.backend,
      status,
      error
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
    current = null;
    releaseAudio(entry);
    notify(entry, status, error);
  }

  function stopCurrent(shouldNotify = true, reason = "cancelled") {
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

  function helperHeaders(settings) {
    const headers = {
      "Content-Type": "application/json",
      "X-AI-TTS-Token": settings.token
    };
    if (settings.premiumLicense.length >= 32) {
      headers["X-AI-TTS-Premium"] = settings.premiumLicense;
    }
    return headers;
  }

  async function synthesizeLegacy(entry, text, opts) {
    const settings = await readLegacySettings();
    if (!settings.enabled) throw new Error("Legacy Helper is disabled");
    if (settings.token.length < 32) throw new Error("Legacy Helper is not paired");
    const language = String(opts.language || "");
    if (language && !AI_NTTS_SHARED.isFreeLanguage(language) && settings.premiumLicense.length < 32) {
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
        headers: helperHeaders(settings),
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
    audio.volume = Math.max(0, Math.min(1, Number(volume ?? 1)));
    entry.objectUrl = objectUrl;
    entry.audio = audio;
    audio.addEventListener("ended", () => finish(entry, "ended"), { once: true });
    audio.addEventListener("error", () => finish(entry, "error", "audio decode failed"), { once: true });
    if (entry.pauseRequested) {
      audio.load();
      notify(entry, "paused");
      return "paused";
    }
    await audio.play();
    if (entry.cancelled || current !== entry) throw new Error("cancelled");
    notify(entry, "playing");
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
      pauseRequested: false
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
    notify(current, "paused");
    return { ok: true, currentTime: Number(current.audio?.currentTime || 0), status: "paused" };
  }

  async function resume(playbackId) {
    if (!current || current.playbackId !== String(playbackId || "")) {
      return { ok: false, error: "no active audio" };
    }
    current.pauseRequested = false;
    if (current.audio) await current.audio.play();
    notify(current, "playing");
    return { ok: true, status: "playing" };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.target !== "ai-ntts-offscreen") return false;
    if (message.command === "model-status") {
      Promise.resolve(AI_NTTS_PIPER.status(message.language))
        .then(sendResponse)
        .catch((error) => sendResponse({
          ok: false,
          supported: AI_NTTS_PIPER.isSupported(message.language),
          state: "error",
          language: String(message.language || ""),
          error: errorText(error)
        }));
      return true;
    }
    if (message.command === "prepare-model") {
      AI_NTTS_PIPER.prepare(message.language)
        .then(sendResponse)
        .catch((error) => sendResponse({
          ok: false,
          supported: AI_NTTS_PIPER.isSupported(message.language),
          state: "error",
          language: String(message.language || ""),
          error: errorText(error)
        }));
      return true;
    }
    if (message.command === "speak-buffer") {
      speakBuffer(message).then(sendResponse);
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
