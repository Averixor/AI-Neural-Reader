(() => {
  "use strict";

  const HELPER_TIMEOUT_MS = 25000;
  let current = null;
  let keepAliveWorker = null;
  let keepAliveIdleTimer = null;
  /** Hold WORKERS reason between chunks so Chrome does not evict during synth. */
  const KEEP_ALIVE_IDLE_MS = 120000;
  /** @type {Map<string, { promise?: Promise<any>, result?: any, error?: string }>} */
  const prefetchCache = new Map();

  // Chrome closes an offscreen document created with AUDIO_PLAYBACK after 30 s
  // without audible audio. A long pause therefore destroys the <audio> element
  // and its position. The paused snapshot below survives that, so resume can
  // continue from the same second instead of failing / restarting the text.
  // A dedicated Worker (WORKERS reason) also keeps the document alive during
  // long synthesis and while paused.
  const PAUSE_DB = "ai-ntts-paused-playback";
  const PAUSE_STORE = "snapshot";
  const PAUSE_KEY = "current";

  function ensureKeepAliveWorker() {
    if (keepAliveWorker) return;
    try {
      keepAliveWorker = new Worker(chrome.runtime.getURL("neural/keepalive-worker.js"));
    } catch (_error) {
      keepAliveWorker = null;
    }
  }

  function releaseKeepAliveWorker() {
    if (keepAliveIdleTimer) {
      clearTimeout(keepAliveIdleTimer);
      keepAliveIdleTimer = null;
    }
    if (!keepAliveWorker) return;
    try { keepAliveWorker.terminate(); } catch (_error) { /* ignore */ }
    keepAliveWorker = null;
  }

  function syncKeepAlive() {
    if (current || prefetchCache.size) {
      if (keepAliveIdleTimer) {
        clearTimeout(keepAliveIdleTimer);
        keepAliveIdleTimer = null;
      }
      ensureKeepAliveWorker();
      return;
    }
    // After a chunk ends, keep the worker briefly so the next synthesize
    // (often >30s on first load / weak CPUs) is not killed mid-flight.
    ensureKeepAliveWorker();
    if (keepAliveIdleTimer) clearTimeout(keepAliveIdleTimer);
    keepAliveIdleTimer = setTimeout(() => {
      keepAliveIdleTimer = null;
      if (!current && !prefetchCache.size) releaseKeepAliveWorker();
    }, KEEP_ALIVE_IDLE_MS);
  }

  function openPauseDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(PAUSE_DB, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(PAUSE_STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function pauseDbRun(mode, run) {
    const db = await openPauseDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(PAUSE_STORE, mode);
        const request = run(tx.objectStore(PAUSE_STORE));
        tx.oncomplete = () => resolve(request?.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }

  function savePausedSnapshot(entry) {
    if (!entry?.blob || !entry.audio) return Promise.resolve();
    const snapshot = {
      playbackId: entry.playbackId,
      backend: entry.backend,
      blob: entry.blob,
      currentTime: Math.max(0, Number(entry.audio.currentTime || 0)),
      volume: Number.isFinite(entry.volume) ? entry.volume : 1,
      baseSpeed: entry.baseSpeed,
      desiredSpeed: entry.desiredSpeed,
      savedAt: Date.now()
    };
    return pauseDbRun("readwrite", (store) => store.put(snapshot, PAUSE_KEY)).catch(() => undefined);
  }

  function loadPausedSnapshot() {
    return pauseDbRun("readonly", (store) => store.get(PAUSE_KEY)).catch(() => null);
  }

  function clearPausedSnapshot() {
    return pauseDbRun("readwrite", (store) => store.delete(PAUSE_KEY)).catch(() => undefined);
  }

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
      entry.audio.remove();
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
    void clearPausedSnapshot();
    syncKeepAlive();
  }

  function stopCurrent(shouldNotify = true, reason = "cancelled", options = {}) {
    if (typeof AI_NTTS_PIPER?.cancelSynthesis === "function") {
      AI_NTTS_PIPER.cancelSynthesis();
    }
    if (!current) return false;
    const entry = current;
    current = null;
    entry.cancelled = true;
    entry.controller?.abort();
    releaseAudio(entry);
    if (!options.keepPausedSnapshot) void clearPausedSnapshot();
    syncKeepAlive();
    if (shouldNotify) notify(entry, "cancelled", reason);
    return true;
  }

  function prefetchKeyOf(message) {
    return String(message?.prefetchKey || message?.playbackId || "").trim();
  }

  async function takePrefetch(key) {
    if (!key || !prefetchCache.has(key)) return null;
    const entry = prefetchCache.get(key);
    prefetchCache.delete(key);
    syncKeepAlive();
    try {
      if (entry?.promise) return await entry.promise;
      if (entry?.result) return entry.result;
      if (entry?.error) throw new Error(entry.error);
    } catch (error) {
      return null;
    }
    return null;
  }

  async function prefetchBuffer(message) {
    const key = prefetchKeyOf(message);
    const text = String(message.text || "").trim();
    if (!key || !text) return { ok: false, error: "empty prefetch" };
    if (prefetchCache.has(key)) {
      const existing = prefetchCache.get(key);
      if (existing?.promise) {
        try { await existing.promise; } catch (_error) { /* surfaced on speak */ }
      }
      return { ok: true, prefetchKey: key, cached: true };
    }
    ensureKeepAliveWorker();
    const backend = String(message.backend || "local-neural");
    const entry = {
      playbackId: key,
      backend,
      cancelled: false,
      controller: null
    };
    const promise = (async () => {
      const result = await synthesize(entry, text, message.opts || {});
      return { ...result, backend };
    })();
    const cacheEntry = { promise };
    prefetchCache.set(key, cacheEntry);
    syncKeepAlive();
    try {
      const result = await promise;
      // Only publish if speak has not already consumed this prefetch entry.
      if (prefetchCache.get(key) === cacheEntry) {
        prefetchCache.set(key, { result });
      }
      syncKeepAlive();
      return { ok: true, prefetchKey: key, cached: false };
    } catch (error) {
      const messageText = errorText(error);
      if (prefetchCache.get(key) === cacheEntry) {
        prefetchCache.set(key, { error: messageText });
      }
      syncKeepAlive();
      return { ok: false, prefetchKey: key, error: messageText };
    }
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
      volume: 1,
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

  function waitForAudioReady(audio) {
    if (audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const onReady = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error("audio decode failed"));
      };
      const cleanup = () => {
        audio.removeEventListener("canplay", onReady);
        audio.removeEventListener("loadeddata", onReady);
        audio.removeEventListener("error", onError);
      };
      audio.addEventListener("canplay", onReady, { once: true });
      audio.addEventListener("loadeddata", onReady, { once: true });
      audio.addEventListener("error", onError, { once: true });
    });
  }

  async function attachAndPlay(entry, blob, volume, startTime = 0) {
    if (entry.cancelled || current !== entry) throw new Error("cancelled");
    if (!(blob instanceof Blob) || blob.size < 64) {
      throw new Error("Local Neural produced empty audio");
    }
    const objectUrl = URL.createObjectURL(blob);
    const audio = new Audio();
    audio.preload = "auto";
    // Keep the element in the offscreen DOM — detached Audio can fail silently
    // under Chrome's media pipeline on some Linux builds.
    audio.setAttribute("data-ai-ntts-playback", entry.playbackId);
    document.body.appendChild(audio);
    if (!Number.isFinite(entry.volume)) entry.volume = Math.max(0, Math.min(1, Number(volume ?? 1)));
    audio.volume = entry.volume;
    audio.muted = false;
    audio.playbackRate = Math.max(
      0.5,
      Math.min(2, Number(entry.desiredSpeed || entry.baseSpeed || 1) / Math.max(0.75, entry.baseSpeed || 1))
    );
    entry.objectUrl = objectUrl;
    entry.audio = audio;
    entry.blob = blob;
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
    audio.src = objectUrl;
    await waitForAudioReady(audio);
    if (entry.cancelled || current !== entry) throw new Error("cancelled");
    if (startTime > 0) {
      try { audio.currentTime = startTime; } catch (_) { /* keep position 0 */ }
    }
    if (entry.pauseRequested) {
      notify(entry, "paused", "", audioPosition(entry));
      return "paused";
    }
    try {
      await audio.play();
    } catch (error) {
      // One retry after a short yield — first play after long ONNX load can race.
      await new Promise((resolve) => setTimeout(resolve, 40));
      if (entry.cancelled || current !== entry) throw new Error("cancelled");
      await audio.play().catch(() => {
        throw new Error(String(error?.message || error || "audio play failed"));
      });
    }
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
      volume: 1
    };
    current = entry;
    ensureKeepAliveWorker();
    try {
      const prefetched = await takePrefetch(prefetchKeyOf(message) || entry.playbackId);
      const result = prefetched?.blob
        ? prefetched
        : await synthesize(entry, String(message.text || "").trim(), message.opts || {});
      if (entry.cancelled || current !== entry) return { ok: false, error: "cancelled", cancelled: true };
      const status = await attachAndPlay(entry, result.blob, 1);
      return {
        ok: true,
        playbackId: entry.playbackId,
        backend: entry.backend,
        status,
        cache: prefetched?.blob ? "prefetch" : (result.cache || "miss"),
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
    ensureKeepAliveWorker();
    void savePausedSnapshot(current);
    notify(current, "paused", "", audioPosition(current));
    return { ok: true, currentTime: Number(current.audio?.currentTime || 0), status: "paused" };
  }

  async function restoreFromSnapshot(playbackId) {
    const snapshot = await loadPausedSnapshot();
    if (!snapshot || snapshot.playbackId !== playbackId || !(snapshot.blob instanceof Blob)) return false;
    stopCurrent(false, "cancelled", { keepPausedSnapshot: true });
    const entry = {
      playbackId,
      backend: String(snapshot.backend || "local-neural"),
      audio: null,
      objectUrl: "",
      controller: null,
      cancelled: false,
      pauseRequested: false,
      lastProgressAt: 0,
      baseSpeed: Number(snapshot.baseSpeed) || 1,
      desiredSpeed: Number(snapshot.desiredSpeed) || 1,
      volume: Number.isFinite(snapshot.volume) ? snapshot.volume : 1,
      blob: snapshot.blob
    };
    current = entry;
    ensureKeepAliveWorker();
    try {
      await attachAndPlay(entry, snapshot.blob, entry.volume, Number(snapshot.currentTime) || 0);
      void clearPausedSnapshot();
      return true;
    } catch (error) {
      if (current === entry) finish(entry, "error", errorText(error));
      return false;
    }
  }

  async function resume(playbackId) {
    const id = String(playbackId || "");
    if (!current || current.playbackId !== id) {
      // The offscreen document was closed while paused (30 s AUDIO_PLAYBACK limit).
      if (await restoreFromSnapshot(id)) return { ok: true, status: "playing", restored: true };
      return { ok: false, error: "no active audio" };
    }
    current.pauseRequested = false;
    if (current.audio) {
      current.audio.muted = false;
      current.audio.volume = Number.isFinite(current.volume) ? current.volume : 1;
      await current.audio.play();
    }
    void clearPausedSnapshot();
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
    if (message.command === "prefetch-buffer") {
      prefetchBuffer(message)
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
      void clearPausedSnapshot();
      if (message.clearPrefetch) prefetchCache.clear();
      const matches = !message.playbackId || current?.playbackId === String(message.playbackId);
      const wasActive = matches ? stopCurrent(message.notify !== false, String(message.reason || "cancelled")) : false;
      if (message.clearPrefetch || message.reason === "cancelled") {
        releaseKeepAliveWorker();
      } else {
        syncKeepAlive();
      }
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
