importScripts(
  "config.js",
  "platform.js",
  "voice-catalog.js",
  "shared.js",
  "tts/system-tts.js",
  "tts/playback-session.js",
  "tts/local-neural.js",
  "tts/model-manager.js",
  "tts/voice-package-manager.js",
  "tts/legacy-helper.js",
  "tts/backend-manager.js"
);

const MENU_ID = "ai-neural-reader-speak-selection";
const RELIABILITY_KEY = "localReliabilityCounters";
const LEGACY_USAGE_KEYS = ["localUsageCounters", "analytics"];
const ACTIVE_PLAYBACK_KEY = "activePlayback";
const PLAYBACK_TERMINALS_KEY = "playbackTerminals";
const MAX_PLAYBACK_TERMINALS = 12;

let offscreenCreating = null;
let initializePromise = null;
let reliabilityWriteQueue = Promise.resolve();
let playbackWriteQueue = Promise.resolve();
const cancelledSessions = new Map();

function markSessionCancelled(sessionId) {
  const now = Date.now();
  for (const [id, timestamp] of cancelledSessions) {
    if (now - timestamp > 60000) cancelledSessions.delete(id);
  }
  if (sessionId) cancelledSessions.set(sessionId, now);
}

function sessionWasCancelled(sessionId) {
  return Boolean(sessionId && cancelledSessions.has(sessionId));
}

function logError(label, error) {
  const detail = error && typeof error === "object" && "message" in error
    ? String(error.message || "")
    : String(error || "");
  console.error(label, detail || "unknown error");
}

async function initialize() {
  const current = await chrome.storage.local.get(Object.keys(AI_NTTS_SHARED.DEFAULT_SETTINGS));
  const normalized = AI_NTTS_SHARED.normalizeSettings(current);
  await chrome.storage.local.set(normalized);
  await chrome.storage.local.remove(LEGACY_USAGE_KEYS);
}

function scheduleInitialize() {
  if (!initializePromise) {
    initializePromise = initialize().finally(() => { initializePromise = null; });
  }
  return initializePromise;
}

function rebuildContextMenu() {
  chrome.contextMenus.removeAll(() => {
    const removeError = chrome.runtime.lastError;
    if (removeError) {
      logError("Failed to reset the context menu", removeError);
      return;
    }
    chrome.contextMenus.create({
      id: MENU_ID,
      title: chrome.i18n.getMessage("menuSpeakSelection") || "Read selected text — Neural TTS",
      contexts: ["selection"]
    }, () => {
      const createError = chrome.runtime.lastError;
      if (createError) logError("Failed to create the context menu", createError);
    });
  });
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
    legacyHelperEnabled: false,
    onlineConsent: false
  });
  const embeddedToken = String(AI_NTTS_CONFIG.token || "").trim();
  return {
    token: stored.helperDisabled ? "" : String(stored[tokenKey] || embeddedToken).trim(),
    premiumLicense: String(stored[premiumKey] || "").trim(),
    legacyHelperEnabled: Boolean(stored.legacyHelperEnabled),
    onlineConsent: Boolean(stored.onlineConsent)
  };
}

function helperHeaders(privateSettings) {
  const headers = { "X-AI-TTS-Token": privateSettings.token };
  if (privateSettings.premiumLicense.length >= 32) {
    headers["X-AI-TTS-Premium"] = privateSettings.premiumLicense;
  }
  return headers;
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
    if (!body?.ok) return { state: "unauthorized", version, errorCode: "unauthorized" };
    return {
      state: "connected",
      version,
      premium: Boolean(body.premium),
      enabled: privateSettings.legacyHelperEnabled
    };
  } catch (_) {
    return { state: "unreachable", version, errorCode: "unreachable", error: "unreachable" };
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

async function helperStats() {
  const privateSettings = await readPrivateSettings();
  if (!privateSettings.legacyHelperEnabled) return { ok: false, error: "Legacy Helper is disabled" };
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
      justification: "Run packaged Local Neural speech synthesis and play local audio"
    }).finally(() => { offscreenCreating = null; });
  }
  await offscreenCreating;
}

async function sendToOffscreen(command, payload = {}) {
  await ensureOffscreenDocument();
  let lastError = null;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      return await chrome.runtime.sendMessage({
        target: "ai-ntts-offscreen",
        command,
        ...payload
      });
    } catch (error) {
      lastError = error;
      if (!/Receiving end does not exist|Could not establish connection/i.test(String(error?.message || error))) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  throw lastError || new Error("Offscreen document did not become ready");
}

function withPlaybackLock(task) {
  const run = playbackWriteQueue.catch(() => undefined).then(task);
  playbackWriteQueue = run.then(() => undefined, () => undefined);
  return run;
}

async function readActivePlayback() {
  const stored = await chrome.storage.session.get({ [ACTIVE_PLAYBACK_KEY]: null });
  return stored[ACTIVE_PLAYBACK_KEY];
}

async function appendPlaybackTerminal(playbackId, status, backend, error = "") {
  const stored = await chrome.storage.session.get({ [PLAYBACK_TERMINALS_KEY]: [] });
  const terminals = Array.isArray(stored[PLAYBACK_TERMINALS_KEY])
    ? stored[PLAYBACK_TERMINALS_KEY].filter((entry) => entry?.playbackId !== playbackId)
    : [];
  terminals.push({ playbackId, status, backend, ...(error ? { error } : {}) });
  await chrome.storage.session.set({
    [PLAYBACK_TERMINALS_KEY]: terminals.slice(-MAX_PLAYBACK_TERMINALS)
  });
}

async function clearActivePlayback(playbackId) {
  const active = await readActivePlayback();
  if (active?.playbackId === playbackId) {
    await chrome.storage.session.remove(ACTIVE_PLAYBACK_KEY);
  }
}

function notifyBufferTab(active, status, error = "") {
  if (!Number.isInteger(active?.tabId)) return;
  chrome.tabs.sendMessage(active.tabId, {
    type: "AI_NTTS_PLAYBACK_EVENT",
    sessionId: active.playbackId,
    backend: active.backend,
    status,
    error
  }).catch(() => undefined);
}

async function terminalFor(playbackId) {
  const stored = await chrome.storage.session.get({ [PLAYBACK_TERMINALS_KEY]: [] });
  const terminals = Array.isArray(stored[PLAYBACK_TERMINALS_KEY]) ? stored[PLAYBACK_TERMINALS_KEY] : [];
  return [...terminals].reverse().find((entry) => entry?.playbackId === playbackId) || null;
}

function stopActiveBuffer(reason = "cancelled") {
  return withPlaybackLock(async () => {
    const active = await readActivePlayback();
    if (!active?.playbackId) return { ok: true, wasActive: false };
    await sendToOffscreen("stop", {
      playbackId: active.playbackId,
      notify: false,
      reason
    }).catch(() => undefined);
    await appendPlaybackTerminal(active.playbackId, "cancelled", active.backend, reason);
    await clearActivePlayback(active.playbackId);
    notifyBufferTab(active, "cancelled", reason);
    return { ok: true, wasActive: true };
  });
}

async function startBuffer({ backend, text, opts = {}, tabId = null }) {
  const playbackId = String(opts.sessionId || crypto.randomUUID());
  const normalizedText = String(text || "").trim();
  if (!normalizedText) return { ok: false, error: "empty text" };
  if (sessionWasCancelled(playbackId)) {
    return { ok: false, error: "cancelled", cancelled: true };
  }

  await AI_NTTS_PLAYBACK.interruptActiveSystemSession("interrupted");
  await withPlaybackLock(async () => {
    const previous = await readActivePlayback();
    if (previous?.playbackId && previous.playbackId !== playbackId) {
      await sendToOffscreen("stop", {
        playbackId: previous.playbackId,
        notify: false,
        reason: "interrupted"
      }).catch(() => undefined);
      await appendPlaybackTerminal(previous.playbackId, "cancelled", previous.backend, "interrupted");
      notifyBufferTab(previous, "cancelled", "interrupted");
    }
    await chrome.storage.session.set({
      [ACTIVE_PLAYBACK_KEY]: {
        playbackId,
        backend,
        tabId: Number.isInteger(tabId) ? tabId : null,
        status: "playing",
        language: String(opts.language || ""),
        error: ""
      }
    });
  });

  let result;
  try {
    result = await sendToOffscreen("speak-buffer", {
      playbackId,
      backend,
      text: normalizedText,
      opts: {
        language: opts.language,
        voice: opts.voice,
        speed: opts.speed,
        pitch: opts.pitch,
        volume: opts.volume,
        backend: opts.backend
      }
    });
  } catch (error) {
    result = { ok: false, error: String(error?.message || error) };
  }

  return withPlaybackLock(async () => {
    const active = await readActivePlayback();
    if (active?.playbackId !== playbackId) {
      const terminal = await terminalFor(playbackId);
      if (terminal?.status === "error") {
        return { ok: false, error: terminal.error || "audio playback failed" };
      }
      return { ok: false, error: "cancelled", cancelled: true };
    }
    if (!result?.ok) {
      const status = result?.cancelled ? "cancelled" : "error";
      const error = String(result?.error || (status === "cancelled" ? "cancelled" : "audio playback failed"));
      await appendPlaybackTerminal(playbackId, status, backend, error);
      await clearActivePlayback(playbackId);
      notifyBufferTab(active, status, error);
      return { ok: false, error, cancelled: status === "cancelled" };
    }
    active.status = result.status === "paused" ? "paused" : "playing";
    await chrome.storage.session.set({ [ACTIVE_PLAYBACK_KEY]: active });
    notifyBufferTab(active, active.status);
    return {
      ok: true,
      sessionId: playbackId,
      backend,
      cache: result.cache || "miss",
      voiceId: result.voiceId || "",
      sampleRate: result.sampleRate || 0,
      chunks: result.chunks || 0
    };
  });
}

async function playbackStatus(requestedPlaybackId) {
  await playbackWriteQueue.catch(() => undefined);
  const playbackId = String(requestedPlaybackId || "");
  const active = await readActivePlayback();
  if (active?.playbackId === playbackId) {
    return {
      ok: true,
      known: true,
      status: active.status,
      backend: active.backend,
      error: active.error || ""
    };
  }
  const terminal = await terminalFor(playbackId);
  if (terminal) {
    return {
      ok: true,
      known: true,
      status: terminal.status,
      backend: terminal.backend || "buffer",
      error: terminal.error || ""
    };
  }
  return { ok: true, known: false, status: "cancelled", backend: "buffer", error: "unknown session" };
}

async function controlBuffer(action, requestedPlaybackId) {
  const playbackId = String(requestedPlaybackId || "");
  if (action === "stop") {
    const active = await readActivePlayback();
    if (!active || active.playbackId !== playbackId) return { ok: false, error: "no active audio" };
    return stopActiveBuffer("cancelled");
  }
  return withPlaybackLock(async () => {
    const active = await readActivePlayback();
    if (!active || active.playbackId !== playbackId) {
      return { ok: false, error: "no active audio" };
    }
    if (!["pause", "resume"].includes(action)) {
      return { ok: false, error: "unsupported audio control" };
    }
    const result = await sendToOffscreen(action, { playbackId });
    if (!result?.ok) return result;
    active.status = action === "pause" ? "paused" : "playing";
    await chrome.storage.session.set({ [ACTIVE_PLAYBACK_KEY]: active });
    notifyBufferTab(active, active.status);
    return { ok: true };
  });
}

async function handleOffscreenEvent(message) {
  return withPlaybackLock(async () => {
    const playbackId = String(message.playbackId || "");
    if (!playbackId) return;
    const active = await readActivePlayback();
    if (active?.playbackId !== playbackId) return;
    const status = ["playing", "paused", "ended", "cancelled", "error"].includes(message.status)
      ? message.status
      : "error";
    if (status === "playing" || status === "paused") {
      active.status = status;
      await chrome.storage.session.set({ [ACTIVE_PLAYBACK_KEY]: active });
      notifyBufferTab(active, status);
      return;
    }
    const error = String(message.error || "");
    await appendPlaybackTerminal(playbackId, status, active.backend, error);
    await clearActivePlayback(playbackId);
    notifyBufferTab(active, status, error);
  });
}

async function unifiedPlaybackStatus(sessionId) {
  const systemStatus = await AI_NTTS_PLAYBACK.sessionStatus(sessionId);
  if (systemStatus.known) return systemStatus;
  const bufferStatus = await playbackStatus(sessionId);
  if (bufferStatus.known) return bufferStatus;
  return { ok: true, known: false, status: "cancelled", error: "unknown session", backend: "unknown" };
}

async function unifiedPlaybackControl(action, sessionId) {
  const systemStatus = await AI_NTTS_PLAYBACK.sessionStatus(sessionId);
  if (systemStatus.known) return AI_NTTS_PLAYBACK.controlSystem(sessionId, action);
  const bufferStatus = await playbackStatus(sessionId);
  if (bufferStatus.known) return controlBuffer(action, sessionId);
  return { ok: false, error: "no active session" };
}

globalThis.AI_NTTS_OFFSCREEN_BRIDGE = Object.freeze({
  modelStatus(language) {
    return sendToOffscreen("model-status", { language });
  },
  prepareModel(language) {
    return sendToOffscreen("prepare-model", { language });
  },
  startBuffer,
  stopActiveBuffer
});

async function speakChunk(message, sender) {
  const text = String(message.text || message.payload?.text || "").trim();
  if (!text) return { ok: false, error: "empty text" };
  const payload = message.payload || {};
  const opts = {
    sessionId: String(message.sessionId || message.requestId || crypto.randomUUID()),
    language: String(payload.language || "uk"),
    voice: payload.voice,
    speed: payload.speed,
    pitch: payload.pitch,
    volume: payload.volume
  };
  if (sessionWasCancelled(opts.sessionId)) {
    return { ok: false, error: "cancelled", cancelled: true };
  }
  await recordReliability("request").catch(() => undefined);
  let result;
  try {
    result = await AI_NTTS_BACKEND_MANAGER.speak(text, opts, sender?.tab?.id ?? null);
  } catch (error) {
    result = { ok: false, error: String(error?.message || error) };
  }
  if (sessionWasCancelled(opts.sessionId)) {
    await unifiedPlaybackControl("stop", opts.sessionId).catch(() => undefined);
    result = { ok: false, error: "cancelled", cancelled: true };
  }
  if (result?.ok) {
    await recordReliability("success", result.cache || "miss").catch(() => undefined);
  } else if (!result?.cancelled && result?.error !== "cancelled") {
    await recordReliability("failure").catch(() => undefined);
  }
  return result;
}

async function waitForPlayback(sessionId) {
  while (true) {
    const status = await unifiedPlaybackStatus(sessionId);
    if (!["playing", "paused"].includes(status.status)) {
      return status.status === "ended"
        ? { ok: true }
        : { ok: false, error: status.error || status.status };
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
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
    const result = await speakChunk({
      text: chunk,
      payload: {
        language,
        voice: AI_NTTS_SHARED.voiceForLanguage(settings, language),
        speed: settings.speed,
        pitch: settings.pitch,
        volume: settings.volume
      }
    }, null);
    if (!result?.ok) throw new Error(result?.error || "TTS error");
    const completion = await waitForPlayback(result.sessionId);
    if (!completion.ok) throw new Error(completion.error || "playback failed");
  }
}

async function readinessSummary() {
  const [system, localNeural, voicePackages] = await Promise.all([
    AI_NTTS_SYSTEM_TTS.availabilitySummary(),
    AI_NTTS_MODEL_MANAGER.summary().catch((error) => ({
      ok: false,
      error: String(error?.message || error),
      byLanguage: {}
    })),
    AI_NTTS_VOICE_PACKAGE_MANAGER.summary().catch((error) => ({
      ok: false,
      error: String(error?.message || error),
      byVoiceId: {}
    }))
  ]);
  return { ok: true, system, localNeural, voicePackages };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.target === "ai-ntts-offscreen") return false;
  if (message?.target === "ai-ntts-background" && message.type === "AI_NTTS_AUDIO_EVENT") {
    handleOffscreenEvent(message).catch((error) => logError("Offscreen event failed", error));
    return false;
  }
  if (message?.type === "AI_NTTS_SPEAK") {
    speakChunk(message, sender).then(sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_CANCEL") {
    const sessionId = String(message.requestId || message.sessionId || "");
    markSessionCancelled(sessionId);
    unifiedPlaybackControl("stop", sessionId)
      .catch(() => undefined)
      .then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message?.type === "AI_NTTS_SYSTEM_TTS_AVAILABILITY") {
    readinessSummary().then(sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_LOCAL_NEURAL_STATUS") {
    AI_NTTS_MODEL_MANAGER.summary().then(sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_PREPARE_LOCAL_NEURAL") {
    AI_NTTS_MODEL_MANAGER.startBackgroundPrep(message.language).then(sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_VOICE_PACKAGE_SUMMARY") {
    AI_NTTS_VOICE_PACKAGE_MANAGER.summary().then(sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_VOICE_PACKAGE_ENSURE") {
    AI_NTTS_VOICE_PACKAGE_MANAGER.ensureReady(message.voiceId, { force: Boolean(message.force) })
      .then(sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_HEALTH") {
    health().then(sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_CONNECTION_STATUS") {
    connectionStatus().then(sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_PAIR_STATUS") {
    pairingStatus().then(sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_GET_LOCAL_USAGE") {
    chrome.storage.local.get({ [RELIABILITY_KEY]: {} }).then((stored) => {
      sendResponse({ ok: true, counters: stored[RELIABILITY_KEY] || {} });
    });
    return true;
  }
  if (message?.type === "AI_NTTS_RESET_LOCAL_USAGE") {
    chrome.storage.local.remove(RELIABILITY_KEY).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message?.type === "AI_NTTS_GET_HELPER_STATS") {
    helperStats().then(sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_PLAYBACK_CONTROL") {
    unifiedPlaybackControl(String(message.action || ""), String(message.sessionId || ""))
      .then(sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_PLAYBACK_STATUS") {
    unifiedPlaybackStatus(String(message.sessionId || "")).then(sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_OPEN_OPTIONS") {
    const focusSetup = Boolean(message.focusSetup);
    const beforeOpen = focusSetup
      ? chrome.storage.session.set({ aiNttsFocusSetup: true })
      : Promise.resolve();
    beforeOpen.then(() => chrome.runtime.openOptionsPage()).then(
      () => sendResponse({ ok: true }),
      (error) => sendResponse({ ok: false, error: String(error?.message || error) })
    );
    return true;
  }
  return false;
});
