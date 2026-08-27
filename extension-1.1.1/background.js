importScripts("config.js", "shared.js");

const MENU_ID = "ai-neural-reader-speak-selection";
const RELIABILITY_KEY = "localReliabilityCounters";
const LEGACY_USAGE_KEYS = ["localUsageCounters", "analytics"];
const ACTIVE_PLAYBACK_KEY = "activePlayback";
const PLAYBACK_TERMINALS_KEY = "playbackTerminals";
const MAX_PLAYBACK_TERMINALS = 12;
const SYNTHESIS_FETCH_TIMEOUT_MS = 25000;
const activeRequests = new Map();
let offscreenCreating = null;
let initializePromise = null;
let reliabilityWriteQueue = Promise.resolve();
let playbackWriteQueue = Promise.resolve();

async function initialize() {
  const current = await chrome.storage.local.get(Object.keys(AI_NTTS_SHARED.DEFAULT_SETTINGS));
  const normalized = AI_NTTS_SHARED.normalizeSettings(current);
  if (!Object.hasOwn(current, "onlineConsent") && String(AI_NTTS_CONFIG.token || "").length >= 32) {
    normalized.onlineConsent = true;
  }
  await chrome.storage.local.set(normalized);
  await chrome.storage.local.remove(LEGACY_USAGE_KEYS);
}

function rebuildContextMenu() {
  chrome.contextMenus.removeAll(() => {
    const removeError = chrome.runtime.lastError;
    if (removeError) {
      console.error("Failed to reset the context menu", removeError.message);
      return;
    }
    chrome.contextMenus.create({
      id: MENU_ID,
      title: chrome.i18n.getMessage("menuSpeakSelection") || "Read selected text — Neural TTS",
      contexts: ["selection"]
    }, () => {
      const createError = chrome.runtime.lastError;
      if (createError) console.error("Failed to create the context menu", createError.message);
    });
  });
}

function scheduleInitialize() {
  if (!initializePromise) {
    initializePromise = initialize().finally(() => { initializePromise = null; });
  }
  return initializePromise;
}

function logError(label, error) {
  const detail = error && typeof error === "object" && "message" in error
    ? String(error.message || "")
    : String(error || "");
  console.error(label, detail || "unknown error");
}

chrome.runtime.onInstalled.addListener(() => {
  scheduleInitialize().catch((error) => logError("Initialize after install failed", error));
  rebuildContextMenu();
});
chrome.runtime.onStartup.addListener(() => {
  scheduleInitialize().catch((error) => logError("Initialize on startup failed", error));
});
scheduleInitialize().catch((error) => logError("Initialize failed", error));

function setActionErrorBadge(enabled) {
  chrome.action.setBadgeText({ text: enabled ? "!" : "" });
  if (enabled) chrome.action.setBadgeBackgroundColor({ color: "#8d2525" });
}

chrome.action.onClicked.addListener(() => {
  setActionErrorBadge(false);
  chrome.runtime.openOptionsPage();
});

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId !== MENU_ID || !info.selectionText) return;
  playSelection(info.selectionText).catch((error) => {
    setActionErrorBadge(true);
    logError("Selection playback failed", error);
  });
});

function recordReliability(outcome, cache = "miss") {
  if (!["request", "success", "failure"].includes(outcome)) return Promise.resolve();
  reliabilityWriteQueue = reliabilityWriteQueue.catch(() => undefined).then(async () => {
    const stored = await chrome.storage.local.get({ [RELIABILITY_KEY]: {} });
    const counters = { ...stored[RELIABILITY_KEY] };
    const increment = (key) => {
      counters[key] = Math.min(Number.MAX_SAFE_INTEGER, Number(counters[key] || 0) + 1);
    };
    if (outcome === "request") increment("requests");
    if (outcome === "failure") increment("failures");
    if (outcome === "success") {
      increment("successes");
      if (cache === "hit") increment("cacheHits");
    }
    await chrome.storage.local.set({ [RELIABILITY_KEY]: counters });
  });
  return reliabilityWriteQueue;
}

async function readPrivateSettings() {
  const tokenKey = AI_NTTS_CONFIG.tokenStorageKey || "helperToken";
  const premiumKey = AI_NTTS_CONFIG.premiumStorageKey || "premiumLicense";
  const stored = await chrome.storage.local.get({
    [tokenKey]: "",
    [premiumKey]: "",
    helperDisabled: false,
    onlineConsent: false
  });
  const embeddedToken = String(AI_NTTS_CONFIG.token || "").trim();
  return {
    token: stored.helperDisabled ? "" : String(stored[tokenKey] || embeddedToken).trim(),
    premiumLicense: String(stored[premiumKey] || "").trim(),
    onlineConsent: Boolean(stored.onlineConsent)
  };
}

function helperHeaders(privateSettings, extra = {}) {
  const headers = {
    "X-AI-TTS-Token": privateSettings.token,
    ...extra
  };
  if (privateSettings.premiumLicense.length >= 32) {
    headers["X-AI-TTS-Premium"] = privateSettings.premiumLicense;
  }
  return headers;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const pieces = [];
  const blockSize = 0x8000;
  for (let index = 0; index < bytes.length; index += blockSize) {
    pieces.push(String.fromCharCode(...bytes.subarray(index, index + blockSize)));
  }
  return btoa(pieces.join(""));
}

async function synthesize(message) {
  const requestId = String(message.requestId || crypto.randomUUID());
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, SYNTHESIS_FETCH_TIMEOUT_MS);
  activeRequests.set(requestId, controller);
  await recordReliability("request").catch(() => undefined);
  try {
    const privateSettings = await readPrivateSettings();
    if (privateSettings.token.length < 32) {
      throw new Error("Open AI Neural Reader settings and pair the local helper first");
    }
    const payload = { ...(message.payload || {}) };
    const language = String(payload.language || "");
    if (language && !AI_NTTS_SHARED.isFreeLanguage(language) && privateSettings.premiumLicense.length < 32) {
      throw new Error(AI_NTTS_SHARED.premiumRequiredMessage(language));
    }
    if (!privateSettings.onlineConsent && payload.backend !== "piper") {
      if (!AI_NTTS_SHARED.hasOfflineVoice(payload.language)) {
        const languageName = AI_NTTS_SHARED.LANGUAGE_NAMES[payload.language] || payload.language;
        throw new Error(`Enable online Neural Voices to read ${languageName}`);
      }
      payload.backend = "piper";
    }
    const response = await fetch(`${AI_NTTS_CONFIG.serviceBaseUrl}/synthesize`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...helperHeaders(privateSettings)
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
      cache: "no-store"
    });
    if (!response.ok) {
      let reason = `HTTP ${response.status}`;
      try {
        const body = await response.json();
        if (body?.error) reason = body.error;
      } catch (_) {
        // Keep the status-only error.
      }
      throw new Error(reason);
    }
    const mime = response.headers.get("Content-Type") || "audio/mpeg";
    const backend = response.headers.get("X-AI-TTS-Backend") || "unknown";
    const buffer = await response.arrayBuffer();
    await recordReliability("success", response.headers.get("X-AI-TTS-Cache") || "miss").catch(() => undefined);
    return {
      ok: true,
      dataUrl: `data:${mime};base64,${arrayBufferToBase64(buffer)}`,
      backend
    };
  } catch (error) {
    if (error?.name !== "AbortError" || timedOut) await recordReliability("failure").catch(() => undefined);
    return {
      ok: false,
      error: error?.name === "AbortError"
        ? (timedOut ? "speech helper timed out" : "cancelled")
        : String(error?.message || error)
    };
  } finally {
    clearTimeout(timeoutId);
    activeRequests.delete(requestId);
  }
}

async function playSelection(text) {
  const stored = await chrome.storage.local.get(AI_NTTS_SHARED.DEFAULT_SETTINGS);
  const settings = AI_NTTS_SHARED.normalizeSettings(stored);
  const clean = AI_NTTS_SHARED.cleanPlainText(text, settings).replace(/\s+/g, " ").trim();
  const chunks = AI_NTTS_SHARED.splitIntoChunks(clean);
  if (!chunks.length) return;
  setActionErrorBadge(false);
  for (const chunk of chunks) {
    const language = settings.languageMode === "auto"
      ? AI_NTTS_SHARED.detectLanguage(chunk, settings.defaultLanguage)
      : settings.languageMode;
    const response = await synthesize({
      requestId: crypto.randomUUID(),
      payload: {
        text: chunk,
        language,
        voice: AI_NTTS_SHARED.voiceForLanguage(settings, language),
        speed: settings.speed,
        pitch: settings.pitch,
        volume: settings.volume,
        backend: "auto"
      }
    });
    if (!response.ok) throw new Error(response.error || "TTS helper error");
    const playback = await startPlayback(response.dataUrl, crypto.randomUUID());
    if (!playback?.ok) throw new Error(playback?.error || "audio playback failed");
    const completion = await waitForPlayback(playback.playbackId);
    if (!completion.ok) throw new Error(completion.error || "audio playback failed");
  }
}

async function health() {
  try {
    const response = await fetch(`${AI_NTTS_CONFIG.serviceBaseUrl}/health`, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  }
}

async function validateToken(candidate) {
  const token = String(candidate || "").trim();
  if (token.length < 32) {
    return { ok: false, state: "unpaired", errorCode: "token_too_short", error: "token is too short" };
  }
  try {
    const response = await fetch(`${AI_NTTS_CONFIG.serviceBaseUrl}/voices`, {
      headers: { "X-AI-TTS-Token": token },
      cache: "no-store"
    });
    if (response.status === 401) {
      return { ok: false, state: "unauthorized", errorCode: "unauthorized", error: "unauthorized" };
    }
    if (!response.ok) {
      return { ok: false, state: "unreachable", errorCode: "http_error", error: `HTTP ${response.status}` };
    }
    const body = await response.json();
    if (!body?.ok) {
      return { ok: false, state: "unauthorized", errorCode: "unauthorized", error: "unauthorized" };
    }
    return { ok: true, state: "connected", premium: Boolean(body?.premium) };
  } catch (_error) {
    return { ok: false, state: "unreachable", errorCode: "unreachable", error: "unreachable" };
  }
}

async function pairingStatus() {
  const status = await connectionStatus();
  if (status.state === "connected") {
    return { ok: true, premium: Boolean(status.premium), version: status.version };
  }
  return {
    ok: false,
    state: status.state,
    errorCode: status.errorCode || status.state,
    error: status.errorCode || status.state,
    version: status.version
  };
}

async function connectionStatus() {
  const healthResult = await health();
  if (!healthResult?.ok) {
    return { state: "unreachable", errorCode: "unreachable", error: "unreachable" };
  }
  const version = healthResult.version || "1.1";
  const privateSettings = await readPrivateSettings();
  if (privateSettings.token.length < 32) {
    return { state: "unpaired", version, errorCode: "unpaired" };
  }
  try {
    const response = await fetch(`${AI_NTTS_CONFIG.serviceBaseUrl}/voices`, {
      headers: helperHeaders(privateSettings),
      cache: "no-store"
    });
    if (response.status === 401) {
      return { state: "unauthorized", version, errorCode: "unauthorized" };
    }
    if (!response.ok) {
      return { state: "unreachable", version, errorCode: "http_error", error: `HTTP ${response.status}` };
    }
    const body = await response.json();
    if (!body?.ok) {
      return { state: "unauthorized", version, errorCode: "unauthorized" };
    }
    return { state: "connected", version, premium: Boolean(body?.premium) };
  } catch (_error) {
    return { state: "unreachable", version, errorCode: "unreachable", error: "unreachable" };
  }
}

async function helperStats() {
  const privateSettings = await readPrivateSettings();
  if (privateSettings.token.length < 32) return { ok: false, error: "helper is not paired" };
  try {
    const response = await fetch(`${AI_NTTS_CONFIG.serviceBaseUrl}/stats`, {
      headers: helperHeaders(privateSettings),
      cache: "no-store"
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  }
}

async function ensureOffscreenDocument() {
  const documentUrl = chrome.runtime.getURL("offscreen.html");
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [documentUrl]
  });
  if (contexts.length) return;
  if (!offscreenCreating) {
    offscreenCreating = chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK],
      justification: "Play speech synthesized by the local TTS helper"
    }).finally(() => { offscreenCreating = null; });
  }
  await offscreenCreating;
}

async function sendToOffscreen(command, payload = {}) {
  await ensureOffscreenDocument();
  return chrome.runtime.sendMessage({
    target: "ai-ntts-offscreen",
    command,
    ...payload
  });
}

function withPlaybackLock(task) {
  const run = playbackWriteQueue.catch(() => undefined).then(task);
  playbackWriteQueue = run.then(() => undefined, () => undefined);
  return run;
}

async function appendPlaybackTerminal(playbackId, status, error = "") {
  const stored = await chrome.storage.session.get({ [PLAYBACK_TERMINALS_KEY]: [] });
  const terminals = Array.isArray(stored[PLAYBACK_TERMINALS_KEY])
    ? stored[PLAYBACK_TERMINALS_KEY].filter((entry) => entry?.playbackId !== playbackId)
    : [];
  terminals.push({ playbackId, status, ...(error ? { error } : {}) });
  await chrome.storage.session.set({
    [PLAYBACK_TERMINALS_KEY]: terminals.slice(-MAX_PLAYBACK_TERMINALS)
  });
}

async function clearActivePlayback(playbackId) {
  const stored = await chrome.storage.session.get({ [ACTIVE_PLAYBACK_KEY]: null });
  if (stored[ACTIVE_PLAYBACK_KEY]?.playbackId === playbackId) {
    await chrome.storage.session.remove(ACTIVE_PLAYBACK_KEY);
  }
}

function startPlayback(dataUrl, requestedPlaybackId) {
  return withPlaybackLock(async () => {
    const playbackId = String(requestedPlaybackId || crypto.randomUUID());
    const stored = await chrome.storage.session.get({ [ACTIVE_PLAYBACK_KEY]: null });
    const previous = stored[ACTIVE_PLAYBACK_KEY];
    if (previous?.playbackId && previous.playbackId !== playbackId) {
      await appendPlaybackTerminal(previous.playbackId, "cancelled", "cancelled");
    }
    await ensureOffscreenDocument();
    await sendToOffscreen("stop", { notify: false }).catch(() => undefined);
    const active = {
      playbackId,
      dataUrl: String(dataUrl || ""),
      currentTime: 0,
      status: "playing"
    };
    await chrome.storage.session.set({ [ACTIVE_PLAYBACK_KEY]: active });
    const result = await sendToOffscreen("play", {
      dataUrl: active.dataUrl,
      playbackId,
      startTime: 0
    });
    if (!result?.ok) {
      const error = String(result?.error || "audio playback failed");
      await appendPlaybackTerminal(playbackId, "error", error);
      await clearActivePlayback(playbackId);
      return { ok: false, error };
    }
    return { ok: true, playbackId };
  });
}

function controlPlayback(action, requestedPlaybackId) {
  return withPlaybackLock(async () => {
    const playbackId = String(requestedPlaybackId || "");
    const stored = await chrome.storage.session.get({ [ACTIVE_PLAYBACK_KEY]: null });
    const active = stored[ACTIVE_PLAYBACK_KEY];
    if (!active || !playbackId || active.playbackId !== playbackId) {
      return { ok: false, error: "no active audio" };
    }
    if (action === "stop") {
      await sendToOffscreen("stop", { playbackId, notify: false }).catch(() => undefined);
      await appendPlaybackTerminal(playbackId, "cancelled", "cancelled");
      await clearActivePlayback(playbackId);
      return { ok: true };
    }
    if (action === "pause") {
      const result = await sendToOffscreen("pause", { playbackId });
      if (!result?.ok) return result;
      active.currentTime = Math.max(0, Number(result.currentTime) || 0);
      active.status = "paused";
      await chrome.storage.session.set({ [ACTIVE_PLAYBACK_KEY]: active });
      return { ok: true };
    }
    if (action === "resume") {
      let result = await sendToOffscreen("resume", { playbackId });
      if (!result?.ok && result?.error === "no active audio") {
        result = await sendToOffscreen("play", {
          dataUrl: active.dataUrl,
          playbackId,
          startTime: active.currentTime
        });
      }
      if (!result?.ok) return result;
      active.status = "playing";
      await chrome.storage.session.set({ [ACTIVE_PLAYBACK_KEY]: active });
      return { ok: true };
    }
    return { ok: false, error: "unsupported audio control" };
  });
}

async function playbackStatus(requestedPlaybackId) {
  await playbackWriteQueue.catch(() => undefined);
  const playbackId = String(requestedPlaybackId || "");
  const stored = await chrome.storage.session.get({
    [ACTIVE_PLAYBACK_KEY]: null,
    [PLAYBACK_TERMINALS_KEY]: []
  });
  const active = stored[ACTIVE_PLAYBACK_KEY];
  if (active?.playbackId === playbackId) return { ok: true, status: active.status };
  const terminals = Array.isArray(stored[PLAYBACK_TERMINALS_KEY]) ? stored[PLAYBACK_TERMINALS_KEY] : [];
  const terminal = [...terminals].reverse().find((entry) => entry?.playbackId === playbackId);
  if (terminal) return { ok: true, status: terminal.status, error: terminal.error || "" };
  return { ok: true, status: "cancelled", error: "cancelled" };
}

function handleOffscreenEvent(message) {
  return withPlaybackLock(async () => {
    const playbackId = String(message.playbackId || "");
    if (!playbackId) return;
    const status = ["ended", "cancelled", "error"].includes(message.status) ? message.status : "error";
    const stored = await chrome.storage.session.get({ [ACTIVE_PLAYBACK_KEY]: null });
    if (stored[ACTIVE_PLAYBACK_KEY]?.playbackId !== playbackId) return;
    await appendPlaybackTerminal(playbackId, status, String(message.error || ""));
    await clearActivePlayback(playbackId);
  });
}

async function waitForPlayback(playbackId) {
  while (true) {
    const status = await playbackStatus(playbackId);
    if (!["playing", "paused"].includes(status.status)) {
      return status.status === "ended" ? { ok: true } : { ok: false, error: status.error || status.status };
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== "string") return false;
  if (message.target === "ai-ntts-background" && message.type === "AI_NTTS_AUDIO_EVENT") {
    handleOffscreenEvent(message).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message.type === "AI_NTTS_SYNTHESIZE") {
    synthesize(message).then(sendResponse);
    return true;
  }
  if (message.type === "AI_NTTS_CANCEL") {
    activeRequests.get(String(message.requestId || ""))?.abort();
    sendResponse({ ok: true });
    return false;
  }
  if (message.type === "AI_NTTS_HEALTH") {
    health().then(sendResponse);
    return true;
  }
  if (message.type === "AI_NTTS_CONNECTION_STATUS") {
    connectionStatus().then(sendResponse);
    return true;
  }
  if (message.type === "AI_NTTS_VALIDATE_TOKEN") {
    validateToken(message.token).then(sendResponse);
    return true;
  }
  if (message.type === "AI_NTTS_PAIR_STATUS") {
    pairingStatus().then(sendResponse);
    return true;
  }
  if (message.type === "AI_NTTS_GET_LOCAL_USAGE") {
    chrome.storage.local.get({ [RELIABILITY_KEY]: {} }).then((stored) => sendResponse({
      ok: true,
      counters: stored[RELIABILITY_KEY]
    }));
    return true;
  }
  if (message.type === "AI_NTTS_RESET_LOCAL_USAGE") {
    chrome.storage.local.remove([RELIABILITY_KEY, ...LEGACY_USAGE_KEYS]).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message.type === "AI_NTTS_GET_HELPER_STATS") {
    helperStats().then(sendResponse);
    return true;
  }
  if (message.type === "AI_NTTS_PLAY_AUDIO") {
    startPlayback(message.dataUrl, message.playbackId).then(sendResponse).catch((error) => {
      sendResponse({ ok: false, error: String(error?.message || error) });
    });
    return true;
  }
  if (message.type === "AI_NTTS_AUDIO_CONTROL") {
    controlPlayback(String(message.action || "stop"), message.playbackId).then(sendResponse).catch((error) => {
      sendResponse({ ok: false, error: String(error?.message || error) });
    });
    return true;
  }
  if (message.type === "AI_NTTS_AUDIO_STATUS") {
    playbackStatus(message.playbackId).then(sendResponse).catch((error) => {
      sendResponse({ ok: false, error: String(error?.message || error) });
    });
    return true;
  }
  if (message.type === "AI_NTTS_OPEN_OPTIONS") {
    chrome.runtime.openOptionsPage();
    sendResponse({ ok: true });
    return false;
  }
  return false;
});
