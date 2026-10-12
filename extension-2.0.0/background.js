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
  "tts/premium.js",
  "tts/backend-manager.js"
);

const MENU_ID = "ai-neural-reader-speak-selection";
const MONITOR_MENU_ID = "ai-neural-reader-monitor-page";
const SUPPORTED_PAGE_PATTERNS = [
  "https://chatgpt.com/*",
  "https://chat.openai.com/*",
  "https://gemini.google.com/*",
  "https://claude.ai/*",
  "https://chat.deepseek.com/*",
  "https://grok.com/*",
  "https://x.com/i/grok*",
  "https://chat.qwen.ai/*",
  "https://www.perplexity.ai/*",
  "https://perplexity.ai/*",
  "https://poe.com/*",
  "https://chat.mistral.ai/*",
  "https://chat.groq.com/*"
];
const RELIABILITY_KEY = "localReliabilityCounters";
const LEGACY_USAGE_KEYS = ["localUsageCounters", "analytics"];
const ACTIVE_PLAYBACK_KEY = "activePlayback";
const PENDING_PLAYBACK_KEY = "pendingPlayback";
const PLAYBACK_TERMINALS_KEY = "playbackTerminals";
const UPDATE_NOTICE_KEY = "extensionUpdateNotice";
const DISMISSED_UPDATE_VERSION_KEY = "dismissedUpdateVersion";
const PAGE_MONITOR_KEY = "pageMonitorTabs";
const MAX_PLAYBACK_TERMINALS = 12;
const PLAYBACK_PREPARING_TIMEOUT_MS = 5 * 60 * 1000;
/** Stall watchdog only — legitimate chunk audio often exceeds 60s. */
const PLAYBACK_PLAYING_STALL_MS = 90 * 1000;
const SUPPORTED_PAGE_REGEXES = SUPPORTED_PAGE_PATTERNS.map((pattern) => new RegExp(
  `^${pattern.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`
));

let offscreenCreating = null;
let initializePromise = null;
let reliabilityWriteQueue = Promise.resolve();
let playbackWriteQueue = Promise.resolve();
/** Ports from offscreen keep the MV3 service worker awake during long synth. */
const keepAlivePorts = new Set();
const cancelledSessions = new Map();

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "ai-ntts-sw-keepalive") return;
  keepAlivePorts.add(port);
  port.onDisconnect.addListener(() => keepAlivePorts.delete(port));
});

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
  // Logger only — never throw. A DevTools breakpoint here freezes all TTS.
  try {
    console.error(`[AI Neural Reader] ${label}:`, detail || "unknown error");
  } catch (_ignore) { /* ignore */ }
}

async function warmDefaultVoices() {
  try {
    const stored = await chrome.storage.local.get(AI_NTTS_SHARED.DEFAULT_SETTINGS);
    const settings = AI_NTTS_SHARED.normalizeSettings(stored);
    await ensureOffscreenDocument();
    // Warm ONLY the primary language. Serial RU→UK prep made first UA Listen
    // wait ~60–90s behind a useless Russian ORT load.
    const primary = settings.languageMode === "auto"
      ? (settings.defaultLanguage || "uk")
      : settings.languageMode;
    const language = ["uk", "ru"].includes(primary) ? primary : "uk";
    const voiceId = AI_NTTS_SHARED.voiceForLanguage(settings, language);
    await AI_NTTS_MODEL_MANAGER.startBackgroundPrep(language, voiceId).catch((error) => {
      logError(`Warm-up failed for ${language}`, error);
    });
  } catch (error) {
    logError("Local Neural warm-up failed", error);
  }
}

async function initialize() {
  const current = await chrome.storage.local.get(Object.keys(AI_NTTS_SHARED.DEFAULT_SETTINGS));
  const normalized = AI_NTTS_SHARED.normalizeSettings(current);
  normalized.volume = 1;
  await chrome.storage.local.set(normalized);
  await chrome.storage.local.remove(LEGACY_USAGE_KEYS);
  // Do not await — keep SW startup fast; model loads in offscreen in parallel.
  void warmDefaultVoices();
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
    chrome.contextMenus.create({
      id: MONITOR_MENU_ID,
      title: chrome.i18n.getMessage("menuMonitorPage") || "Monitor page updates — AI Neural Reader",
      contexts: ["page"]
    }, () => {
      const createError = chrome.runtime.lastError;
      if (createError) logError("Failed to create the page monitor menu", createError);
    });
  });
}

chrome.runtime.onInstalled.addListener((details) => {
  scheduleInitialize().catch((error) => logError("Initialize after install failed", error));
  rebuildContextMenu();
  if (details.reason === "update") {
    announceExtensionUpdate(details.previousVersion || "").catch((error) => {
      logError("Failed to announce extension update", error);
    });
  }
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

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_ID && info.selectionText) {
    startSelectionFromContextMenu(info.selectionText, tab).catch((error) => {
      setActionErrorBadge(true);
      logError("Selection playback failed", error);
    });
    return;
  }
  if (info.menuItemId === MONITOR_MENU_ID) {
    startPageMonitorFromContextMenu(tab).catch((error) => {
      setActionErrorBadge(true);
      logError("Page monitor failed", error);
    });
  }
});

function isSupportedPageUrl(url) {
  return SUPPORTED_PAGE_REGEXES.some((pattern) => pattern.test(String(url || "")));
}

async function ensureSelectionReader(tabId) {
  if (!Number.isInteger(tabId)) return false;
  try {
    const response = await chrome.tabs.sendMessage(tabId, { type: "AI_NTTS_SELECTION_READER_PING" });
    if (response?.ok) return true;
  } catch (_) {
    // The reader has not been injected into this page yet.
  }
  await Promise.all([
    chrome.scripting.insertCSS({ target: { tabId }, files: ["selection-reader.css"] }),
    chrome.scripting.executeScript({ target: { tabId }, files: ["selection-reader.js"] })
  ]);
  return true;
}

async function recentUpdateNotice() {
  const [sessionStored, localStored] = await Promise.all([
    chrome.storage.session.get({ [UPDATE_NOTICE_KEY]: null }),
    chrome.storage.local.get({ [DISMISSED_UPDATE_VERSION_KEY]: "" })
  ]);
  const notice = sessionStored[UPDATE_NOTICE_KEY];
  if (!notice || Date.now() - Number(notice.updatedAt || 0) > 24 * 60 * 60 * 1000) return null;
  if (String(notice.version || "") === String(localStored[DISMISSED_UPDATE_VERSION_KEY] || "")) {
    return null;
  }
  return notice;
}

async function dismissUpdateNotice(version = "") {
  const sessionStored = await chrome.storage.session.get({ [UPDATE_NOTICE_KEY]: null });
  const notice = sessionStored[UPDATE_NOTICE_KEY];
  const dismissedVersion = String(version || notice?.version || chrome.runtime.getManifest().version || "");
  await Promise.all([
    chrome.storage.session.remove(UPDATE_NOTICE_KEY),
    chrome.storage.local.set({ [DISMISSED_UPDATE_VERSION_KEY]: dismissedVersion })
  ]);
  return { ok: true, version: dismissedVersion };
}

async function announceExtensionUpdate(previousVersion) {
  const notice = {
    previousVersion: String(previousVersion || ""),
    version: chrome.runtime.getManifest().version,
    updatedAt: Date.now()
  };
  const dismissed = await chrome.storage.local.get({ [DISMISSED_UPDATE_VERSION_KEY]: "" });
  // Re-announce only when the installed version differs from the last dismissed one.
  if (String(dismissed[DISMISSED_UPDATE_VERSION_KEY] || "") === String(notice.version)) {
    return;
  }
  await chrome.storage.session.set({ [UPDATE_NOTICE_KEY]: notice });
  const tabs = await chrome.tabs.query({});
  await Promise.allSettled(tabs
    .filter((tab) => Number.isInteger(tab.id) && isSupportedPageUrl(tab.url))
    .map(async (tab) => {
      await ensureSelectionReader(tab.id);
      await chrome.tabs.sendMessage(tab.id, { type: "AI_NTTS_EXTENSION_UPDATED", ...notice });
    }));
}

async function startSelectionFromContextMenu(text, tab) {
  const tabId = Number.isInteger(tab?.id) ? tab.id : null;
  let overlayReady = false;
  if (tabId !== null) {
    try {
      overlayReady = await ensureSelectionReader(tabId);
    } catch (error) {
      logError("Selection reader overlay unavailable on this page", error);
    }
  }
  return playSelection(text, tabId, overlayReady);
}

async function readPageMonitorTabs() {
  const stored = await chrome.storage.session.get({ [PAGE_MONITOR_KEY]: {} });
  return stored[PAGE_MONITOR_KEY] && typeof stored[PAGE_MONITOR_KEY] === "object"
    ? stored[PAGE_MONITOR_KEY]
    : {};
}

async function setPageMonitorForTab(tabId, config) {
  if (!Number.isInteger(tabId)) return;
  const tabs = await readPageMonitorTabs();
  if (config?.enabled) {
    tabs[String(tabId)] = {
      enabled: true,
      mode: config.mode === "auto" ? "auto" : "prompt",
      intervalSeconds: Math.max(5, Math.min(300, Number(config.intervalSeconds || 15))),
      updatedAt: Date.now()
    };
  } else {
    delete tabs[String(tabId)];
  }
  await chrome.storage.session.set({ [PAGE_MONITOR_KEY]: tabs });
}

async function startPageMonitorFromContextMenu(tab) {
  const tabId = Number.isInteger(tab?.id) ? tab.id : null;
  if (tabId === null) throw new Error("No active page");
  await ensureSelectionReader(tabId);
  const config = { enabled: true, mode: "prompt", intervalSeconds: 15 };
  await setPageMonitorForTab(tabId, config);
  await chrome.tabs.sendMessage(tabId, { type: "AI_NTTS_PAGE_MONITOR_CONFIG", ...config });
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status !== "complete") return;
  readPageMonitorTabs().then(async (tabs) => {
    const config = tabs[String(tabId)];
    if (!config?.enabled) return;
    await ensureSelectionReader(tabId);
    await chrome.tabs.sendMessage(tabId, { type: "AI_NTTS_PAGE_MONITOR_CONFIG", ...config });
  }).catch(() => undefined);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  setPageMonitorForTab(tabId, null).catch(() => undefined);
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
  const embeddedToken = AI_NTTS_SHARED.normalizeShortCode(AI_NTTS_CONFIG.token || "");
  const token = stored.helperDisabled
    ? ""
    : AI_NTTS_SHARED.normalizeShortCode(stored[tokenKey] || embeddedToken);
  return {
    token,
    premiumLicense: AI_NTTS_SHARED.normalizeShortCode(stored[premiumKey] || ""),
    legacyHelperEnabled: Boolean(stored.legacyHelperEnabled),
    onlineConsent: Boolean(stored.onlineConsent)
  };
}

function helperHeaders(privateSettings) {
  const headers = { "X-AI-TTS-Token": privateSettings.token };
  if (
    typeof AI_NTTS_PREMIUM?.isLicenseFormatValid === "function"
      ? AI_NTTS_PREMIUM.isLicenseFormatValid(privateSettings.premiumLicense)
      : privateSettings.premiumLicense.length === 6
  ) {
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

async function registerHelperOrigin() {
  const privateSettings = await readPrivateSettings();
  if (!AI_NTTS_SHARED.isShortCode(privateSettings.token)) {
    return { ok: false, error: "helper is not paired" };
  }
  const origin = `chrome-extension://${chrome.runtime.id}`;
  try {
    const response = await fetch(`${AI_NTTS_CONFIG.serviceBaseUrl}/register-origin`, {
      method: "POST",
      headers: {
        ...helperHeaders(privateSettings),
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ origin }),
      cache: "no-store"
    });
    if (!response.ok) {
      return { ok: false, error: `HTTP ${response.status}` };
    }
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
  if (!AI_NTTS_SHARED.isShortCode(privateSettings.token)) {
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
    registerHelperOrigin().catch(() => undefined);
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
  if (!AI_NTTS_SHARED.isShortCode(privateSettings.token)) return { ok: false, error: "helper is not paired" };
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
      // WORKERS keeps the document alive during long ONNX synthesis and pauses;
      // AUDIO_PLAYBACK alone is closed by Chrome after 30s without audible audio.
      reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK, chrome.offscreen.Reason.WORKERS],
      justification: "Run packaged Local Neural speech synthesis, keep a worker alive during prep/pause, and play local audio"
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

function notifyBufferTab(active, status, error = "", detail = {}) {
  if (!Number.isInteger(active?.tabId)) return;
  chrome.tabs.sendMessage(active.tabId, {
    type: "AI_NTTS_PLAYBACK_EVENT",
    sessionId: active.playbackId,
    backend: active.backend,
    status,
    error,
    ...detail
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
      reason,
      clearPrefetch: true
    }).catch(() => undefined);
    await appendPlaybackTerminal(active.playbackId, "cancelled", active.backend, reason);
    await clearActivePlayback(active.playbackId);
    notifyBufferTab(active, "cancelled", reason);
    return { ok: true, wasActive: true };
  });
}

async function readPendingPlayback() {
  const stored = await chrome.storage.session.get({ [PENDING_PLAYBACK_KEY]: null });
  return stored[PENDING_PLAYBACK_KEY];
}

async function finalizeBufferStart(playbackId, backend, result) {
  return withPlaybackLock(async () => {
    const active = await readActivePlayback();
    const pending = await readPendingPlayback();
    if (active?.playbackId !== playbackId) {
      if (pending?.playbackId === playbackId) {
        if (!result?.ok) {
          const status = result?.cancelled ? "cancelled" : "error";
          const error = String(result?.error || (status === "cancelled" ? "cancelled" : "audio playback failed"));
          await appendPlaybackTerminal(playbackId, status, backend, error);
          await chrome.storage.session.remove(PENDING_PLAYBACK_KEY);
          notifyBufferTab(pending, status, error);
        }
        return;
      }
      if (!result?.ok) {
        const status = result?.cancelled ? "cancelled" : "error";
        const error = String(result?.error || (status === "cancelled" ? "cancelled" : "audio playback failed"));
        await appendPlaybackTerminal(playbackId, status, backend, error);
      }
      return;
    }
    if (!result?.ok) {
      const status = result?.cancelled ? "cancelled" : "error";
      const error = String(result?.error || (status === "cancelled" ? "cancelled" : "audio playback failed"));
      await appendPlaybackTerminal(playbackId, status, backend, error);
      await clearActivePlayback(playbackId);
      notifyBufferTab(active, status, error);
      return;
    }
    active.status = result.status === "queued"
      ? "preparing"
      : (result.status === "paused" ? "paused" : "playing");
    await chrome.storage.session.set({ [ACTIVE_PLAYBACK_KEY]: active });
    notifyBufferTab(active, active.status);
  });
}

/** Offscreen docs do not expose chrome.storage — pass Helper auth from the SW. */
async function buildHelperAuthForOffscreen() {
  const privateSettings = await readPrivateSettings();
  let premiumValidated = false;
  if (
    privateSettings.premiumLicense
    && typeof AI_NTTS_PREMIUM?.validateLicense === "function"
  ) {
    premiumValidated = await AI_NTTS_PREMIUM.validateLicense(privateSettings.premiumLicense);
  }
  return {
    enabled: Boolean(privateSettings.legacyHelperEnabled),
    token: privateSettings.token,
    premiumLicense: privateSettings.premiumLicense,
    onlineConsent: Boolean(privateSettings.onlineConsent),
    premiumValidated
  };
}

async function bufferOptsForOffscreen(backend, opts = {}) {
  const payload = {
    language: opts.language,
    voice: opts.voice,
    speed: opts.speed,
    pitch: opts.pitch,
    volume: 1,
    backend: opts.backend
  };
  if (backend === "legacy") {
    payload.helperAuth = await buildHelperAuthForOffscreen();
  }
  return payload;
}

async function startBuffer({ backend, text, opts = {}, tabId = null }) {
  const playbackId = String(opts.sessionId || crypto.randomUUID());
  const normalizedText = String(text || "").trim();
  const queue = Boolean(opts.queue);
  if (!normalizedText) return { ok: false, error: "empty text" };
  if (sessionWasCancelled(playbackId)) {
    return { ok: false, error: "cancelled", cancelled: true };
  }

  await AI_NTTS_PLAYBACK.interruptActiveSystemSession("interrupted");
  let queuedBehind = false;
  await withPlaybackLock(async () => {
    const previous = await readActivePlayback();
    if (previous?.playbackId && previous.playbackId !== playbackId) {
      if (queue) {
        // Keep buffer A playing; register B as pending for seamless handoff.
        queuedBehind = true;
        const pending = {
          playbackId,
          backend,
          tabId: Number.isInteger(tabId) ? tabId : previous.tabId,
          status: "preparing",
          language: String(opts.language || ""),
          error: ""
        };
        await chrome.storage.session.set({ [PENDING_PLAYBACK_KEY]: pending });
        notifyBufferTab(pending, "preparing");
      } else {
        await sendToOffscreen("stop", {
          playbackId: previous.playbackId,
          notify: false,
          reason: "interrupted"
        }).catch(() => undefined);
        await appendPlaybackTerminal(previous.playbackId, "cancelled", previous.backend, "interrupted");
        notifyBufferTab(previous, "cancelled", "interrupted");
        await chrome.storage.session.remove(PENDING_PLAYBACK_KEY);
      }
    }
    if (!queuedBehind) {
      const active = {
        playbackId,
        backend,
        tabId: Number.isInteger(tabId) ? tabId : null,
        status: "preparing",
        language: String(opts.language || ""),
        error: ""
      };
      await chrome.storage.session.set({ [ACTIVE_PLAYBACK_KEY]: active });
      notifyBufferTab(active, "preparing");
    }
  });

  const speakPayload = {
    playbackId,
    prefetchKey: playbackId,
    backend,
    text: normalizedText,
    queue: queuedBehind,
    opts: await bufferOptsForOffscreen(backend, opts)
  };

  void sendToOffscreen("speak-buffer", speakPayload)
    .then((result) => finalizeBufferStart(playbackId, backend, result))
    .catch((error) => finalizeBufferStart(playbackId, backend, {
      ok: false,
      error: String(error?.message || error)
    }));

  return {
    ok: true,
    sessionId: playbackId,
    backend,
    cache: "miss",
    status: queuedBehind ? "queued" : "preparing",
    queued: queuedBehind
  };
}

async function prefetchBuffer({ backend, text, opts = {} }) {
  const prefetchKey = String(opts.sessionId || opts.prefetchKey || crypto.randomUUID());
  const normalizedText = String(text || "").trim();
  if (!normalizedText) return { ok: false, error: "empty text", prefetchKey };
  try {
    const result = await sendToOffscreen("prefetch-buffer", {
      prefetchKey,
      backend,
      text: normalizedText,
      opts: await bufferOptsForOffscreen(backend, opts)
    });
    return { ok: Boolean(result?.ok), prefetchKey, ...(result || {}) };
  } catch (error) {
    return { ok: false, prefetchKey, error: String(error?.message || error) };
  }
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
  const pending = await readPendingPlayback();
  if (pending?.playbackId === playbackId) {
    return {
      ok: true,
      known: true,
      status: "preparing",
      backend: pending.backend || "buffer",
      error: pending.error || ""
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
    let active = await readActivePlayback();
    if (active?.playbackId !== playbackId) {
      const pending = await readPendingPlayback();
      // Seamless dual-buffer handoff: A ended, B auto-started in offscreen.
      if (
        pending?.playbackId === playbackId
        && ["playing", "progress", "paused", "ended", "error", "cancelled"].includes(message.status)
      ) {
        active = {
          ...pending,
          status: message.status === "progress" ? "playing" : message.status
        };
        await chrome.storage.session.set({ [ACTIVE_PLAYBACK_KEY]: active });
        await chrome.storage.session.remove(PENDING_PLAYBACK_KEY);
      } else {
        return;
      }
    }
    if (message.status === "progress") {
      // First audible frames often arrive while session is still "preparing".
      if (active.status === "preparing") {
        active.status = "playing";
      }
      active.lastProgressAt = Date.now();
      await chrome.storage.session.set({ [ACTIVE_PLAYBACK_KEY]: active });
      const uiStatus = active.status === "paused" ? "paused" : "playing";
      notifyBufferTab(active, uiStatus, "", {
        currentTime: Number(message.currentTime || 0),
        duration: Number(message.duration || 0),
        progress: Math.max(0, Math.min(1, Number(message.progress || 0)))
      });
      return;
    }
    const status = ["playing", "paused", "ended", "cancelled", "error"].includes(message.status)
      ? message.status
      : "error";
    if (status === "playing" || status === "paused") {
      active.status = status;
      active.lastProgressAt = Date.now();
      await chrome.storage.session.set({ [ACTIVE_PLAYBACK_KEY]: active });
      notifyBufferTab(active, status, "", {
        currentTime: Number(message.currentTime || 0),
        duration: Number(message.duration || 0),
        progress: Math.max(0, Math.min(1, Number(message.progress || 0)))
      });
      return;
    }
    const error = String(message.error || "");
    await appendPlaybackTerminal(playbackId, status, active.backend, error);
    await clearActivePlayback(playbackId);
    notifyBufferTab(active, status, error, {
      currentTime: Number(message.currentTime || 0),
      duration: Number(message.duration || 0),
      progress: status === "ended" ? 1 : Math.max(0, Math.min(1, Number(message.progress || 0)))
    });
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
  modelStatus(languageOrVoice) {
    return sendToOffscreen("model-status", { language: languageOrVoice, voiceId: languageOrVoice });
  },
  prepareModel(languageOrVoice) {
    return sendToOffscreen("prepare-model", { language: languageOrVoice, voiceId: languageOrVoice });
  },
  startBuffer,
  prefetchBuffer,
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
    volume: 1,
    queue: Boolean(message.queue || payload.queue)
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
  const preparingDeadline = Date.now() + PLAYBACK_PREPARING_TIMEOUT_MS;
  let playingSince = null;
  while (true) {
    const status = await unifiedPlaybackStatus(sessionId);
    if (!["playing", "paused", "preparing"].includes(status.status)) {
      return status.status === "ended"
        ? { ok: true }
        : { ok: false, error: status.error || status.status };
    }
    if (status.status === "preparing") {
      playingSince = null;
      if (Date.now() >= preparingDeadline) {
        await unifiedPlaybackControl("stop", sessionId).catch(() => undefined);
        return { ok: false, error: "playback_timeout", errorCode: "playback_timeout" };
      }
    } else if (status.status === "paused") {
      playingSince = null;
    } else {
      // Kill only on progress stall — not on absolute play length (chunks can be >60s).
      const active = await readActivePlayback();
      const lastProgressAt = Number(active?.lastProgressAt || 0);
      if (playingSince === null) playingSince = Date.now();
      const stallFrom = lastProgressAt || playingSince;
      if (Date.now() - stallFrom >= PLAYBACK_PLAYING_STALL_MS) {
        await unifiedPlaybackControl("stop", sessionId).catch(() => undefined);
        return { ok: false, error: "playback_timeout", errorCode: "playback_timeout" };
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
}

function sendTabMessage(tabId, message) {
  if (!Number.isInteger(tabId)) return Promise.resolve();
  return chrome.tabs.sendMessage(tabId, message).catch(() => undefined);
}

function selectionChunkOpts(settings, chunk, live) {
  const speed = AI_NTTS_SHARED.snapSpeed(live.speed ?? settings.speed);
  const pitch = Number(live.pitch ?? settings.pitch);
  const language = settings.languageMode === "auto"
    ? AI_NTTS_SHARED.detectLanguage(chunk, settings.defaultLanguage)
    : settings.languageMode;
  return {
    language,
    voice: AI_NTTS_SHARED.voiceForLanguage(settings, language),
    speed,
    pitch,
    volume: 1
  };
}

async function playSelection(text, tabId = null, overlayReady = false) {
  const stored = await chrome.storage.local.get(AI_NTTS_SHARED.DEFAULT_SETTINGS);
  const settings = AI_NTTS_SHARED.normalizeSettings(stored);
  const clean = AI_NTTS_SHARED.cleanPlainText(text, settings).replace(/\s+/g, " ").trim();
  const chunks = AI_NTTS_SHARED.splitIntoChunks(clean);
  if (!chunks.length) return;
  const updateNotice = await recentUpdateNotice();
  setActionErrorBadge(false);
  if (overlayReady) {
    await sendTabMessage(tabId, {
      type: "AI_NTTS_SELECTION_READER_START",
      text: clean,
      volume: 1,
      speed: settings.speed,
      updateNotice
    });
  }

  // Dual-buffer stream: A plays, B synthesizes/queues, B starts the instant A ends.
  const sessionIds = chunks.map(() => crypto.randomUUID());
  const offsets = [];
  let searchFrom = 0;
  for (const chunk of chunks) {
    const foundAt = clean.indexOf(chunk, searchFrom);
    const chunkOffset = foundAt >= 0 ? foundAt : searchFrom;
    offsets.push(chunkOffset);
    searchFrom = chunkOffset + chunk.length;
  }
  const tabSender = Number.isInteger(tabId) ? { tab: { id: tabId } } : null;

  for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex += 1) {
    const chunk = chunks[chunkIndex];
    const sessionId = sessionIds[chunkIndex];
    if (overlayReady) {
      await sendTabMessage(tabId, {
        type: "AI_NTTS_SELECTION_READER_CHUNK",
        sessionId,
        chunkOffset: offsets[chunkIndex],
        chunkLength: chunk.length,
        chunkIndex,
        chunkCount: chunks.length
      });
    }
    const live = await chrome.storage.local.get({
      speed: settings.speed,
      pitch: settings.pitch
    });
    const payload = selectionChunkOpts(settings, chunk, live);

    // Chunk 0 starts immediately; later chunks were already queued as buffer B.
    if (chunkIndex === 0) {
      const result = await speakChunk({
        requestId: sessionId,
        text: chunk,
        payload
      }, tabSender);
      if (!result?.ok) {
        if (result?.cancelled || result?.error === "cancelled") {
          await sendTabMessage(tabId, { type: "AI_NTTS_SELECTION_READER_COMPLETE", status: "cancelled" });
          return;
        }
        await sendTabMessage(tabId, {
          type: "AI_NTTS_SELECTION_READER_COMPLETE",
          status: "error",
          error: String(result?.error || "TTS error")
        });
        throw new Error(result?.error || "TTS error");
      }
    }

    // While A speaks, synthesize + queue B so handoff is gapless.
    const nextIndex = chunkIndex + 1;
    if (nextIndex < chunks.length) {
      const nextChunk = chunks[nextIndex];
      const nextPayload = selectionChunkOpts(settings, nextChunk, live);
      void speakChunk({
        requestId: sessionIds[nextIndex],
        text: nextChunk,
        queue: true,
        payload: { ...nextPayload, queue: true }
      }, tabSender).catch((error) => logError("Buffer-B queue failed", error));
    }

    const completion = await waitForPlayback(sessionId);
    if (!completion.ok) {
      if (completion.error === "cancelled") {
        await sendTabMessage(tabId, { type: "AI_NTTS_SELECTION_READER_COMPLETE", status: "cancelled" });
        return;
      }
      await sendTabMessage(tabId, {
        type: "AI_NTTS_SELECTION_READER_COMPLETE",
        status: "error",
        error: String(completion.error || "playback failed")
      });
      throw new Error(completion.error || "playback failed");
    }
  }
  await sendTabMessage(tabId, { type: "AI_NTTS_SELECTION_READER_COMPLETE", status: "ended" });
}

async function readinessSummary() {
  const [system, localNeural, voicePackages, premium] = await Promise.all([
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
    })),
    AI_NTTS_PREMIUM.status().catch(() => ({ active: false, formatted: false, configured: false }))
  ]);
  return { ok: true, system, localNeural, voicePackages, premium };
}

function replyAsync(promise, sendResponse) {
  Promise.resolve(promise)
    .then((result) => sendResponse(result))
    .catch((error) => sendResponse({ ok: false, error: String(error?.message || error) }));
}

async function handleVoicePackageEnsure(message, sendResponse) {
  const voiceId = String(message.voiceId || "");
  try {
    const current = await AI_NTTS_VOICE_PACKAGE_MANAGER.status(voiceId);
    if (current.state === "ready") {
      sendResponse({ ok: true, ...current });
      return;
    }
    AI_NTTS_VOICE_PACKAGE_MANAGER.ensureReady(voiceId, { force: Boolean(message.force) })
      .catch((error) => logError("Voice package ensure failed", error));
    sendResponse({
      ok: true,
      voiceId,
      state: current.state === "downloading" ? "downloading" : "download",
      progress: current.progress || 0,
      pending: true
    });
  } catch (error) {
    sendResponse({ ok: false, error: String(error?.message || error) });
  }
}

function isOwnExtensionSender(sender) {
  return Boolean(sender && sender.id === chrome.runtime.id);
}

function isOffscreenSender(sender) {
  if (!isOwnExtensionSender(sender)) return false;
  const url = String(sender.url || sender.documentUrl || "");
  const prefix = `chrome-extension://${chrome.runtime.id}/`;
  return url.startsWith(prefix) && /offscreen\.html(?:[?#]|$)/.test(url);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.target === "ai-ntts-offscreen") return false;
  if (message?.target === "ai-ntts-background" && message.type === "AI_NTTS_AUDIO_EVENT") {
    if (!isOffscreenSender(sender)) return false;
    handleOffscreenEvent(message).catch((error) => logError("Offscreen event failed", error));
    return false;
  }
  if (!isOwnExtensionSender(sender)) {
    sendResponse({ ok: false, error: "forbidden" });
    return false;
  }
  if (message?.type === "AI_NTTS_REGISTER_HELPER_ORIGIN") {
    replyAsync(registerHelperOrigin(), sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_SPEAK") {
    replyAsync(speakChunk(message, sender), sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_PREFETCH") {
    replyAsync((async () => {
      const text = String(message.text || message.payload?.text || "").trim();
      if (!text) return { ok: false, error: "empty text" };
      const payload = message.payload || {};
      return AI_NTTS_BACKEND_MANAGER.prefetch(text, {
        sessionId: String(message.sessionId || message.requestId || crypto.randomUUID()),
        language: String(payload.language || "uk"),
        voice: payload.voice,
        speed: payload.speed,
        pitch: payload.pitch,
        volume: 1
      });
    })(), sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_CANCEL") {
    const sessionId = String(message.requestId || message.sessionId || "");
    markSessionCancelled(sessionId);
    replyAsync(
      unifiedPlaybackControl("stop", sessionId).catch(() => undefined).then(() => ({ ok: true })),
      sendResponse
    );
    return true;
  }
  if (message?.type === "AI_NTTS_SYSTEM_TTS_AVAILABILITY") {
    replyAsync(readinessSummary(), sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_LOCAL_NEURAL_STATUS") {
    replyAsync(AI_NTTS_MODEL_MANAGER.summary(), sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_PREPARE_LOCAL_NEURAL") {
    replyAsync((async () => {
      const language = String(message.language || "uk");
      let voiceId = message.voiceId || message.voice || "";
      if (!voiceId) {
        const stored = await chrome.storage.local.get(AI_NTTS_SHARED.DEFAULT_SETTINGS);
        const settings = AI_NTTS_SHARED.normalizeSettings(stored);
        voiceId = AI_NTTS_SHARED.voiceForLanguage(settings, language);
      }
      return AI_NTTS_MODEL_MANAGER.startBackgroundPrep(language, voiceId);
    })(), sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_VOICE_PACKAGE_SUMMARY") {
    replyAsync(AI_NTTS_VOICE_PACKAGE_MANAGER.summary(), sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_VOICE_PACKAGE_ENSURE") {
    handleVoicePackageEnsure(message, sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_VOICE_PACKAGE_CANCEL") {
    replyAsync(AI_NTTS_VOICE_PACKAGE_MANAGER.cancelDownload(message.voiceId), sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_HEALTH") {
    replyAsync(health(), sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_CONNECTION_STATUS") {
    replyAsync(connectionStatus(), sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_PREMIUM_STATUS") {
    replyAsync(
      AI_NTTS_PREMIUM.status().then((premium) => ({ ok: true, premium })),
      sendResponse
    );
    return true;
  }
  if (message?.type === "AI_NTTS_PAIR_STATUS") {
    replyAsync(pairingStatus(), sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_GET_LOCAL_USAGE") {
    replyAsync(
      chrome.storage.local.get({ [RELIABILITY_KEY]: {} }).then((stored) => ({
        ok: true,
        counters: stored[RELIABILITY_KEY] || {}
      })),
      sendResponse
    );
    return true;
  }
  if (message?.type === "AI_NTTS_RESET_LOCAL_USAGE") {
    replyAsync(chrome.storage.local.remove(RELIABILITY_KEY).then(() => ({ ok: true })), sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_GET_HELPER_STATS") {
    replyAsync(helperStats(), sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_PLAYBACK_CONTROL") {
    replyAsync(unifiedPlaybackControl(String(message.action || ""), String(message.sessionId || "")), sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_PLAYBACK_STATUS") {
    replyAsync(unifiedPlaybackStatus(String(message.sessionId || "")), sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_SELECTION_SET_VOLUME") {
    // Volume UI removed — always full level; use OS mixer instead.
    chrome.storage.local.set({ volume: 1 }).then(async () => {
      const active = await readActivePlayback();
      if (active?.playbackId) {
        await sendToOffscreen("set-volume", { playbackId: active.playbackId, value: 1 }).catch(() => undefined);
      }
      sendResponse({ ok: true, value: 1 });
    }).catch((error) => sendResponse({ ok: false, error: String(error?.message || error) }));
    return true;
  }
  if (message?.type === "AI_NTTS_SELECTION_SET_SPEED") {
    const speed = AI_NTTS_SHARED.snapSpeed(message.value ?? 1);
    chrome.storage.local.set({ speed }).then(async () => {
      const active = await readActivePlayback();
      if (active?.playbackId) {
        await sendToOffscreen("set-rate", { playbackId: active.playbackId, value: speed }).catch(() => undefined);
      }
      sendResponse({ ok: true, value: speed });
    }).catch((error) => sendResponse({ ok: false, error: String(error?.message || error) }));
    return true;
  }
  if (message?.type === "AI_NTTS_DISMISS_UPDATE_NOTICE") {
    replyAsync(dismissUpdateNotice(String(message.version || "")), sendResponse);
    return true;
  }
  if (message?.type === "AI_NTTS_PAGE_MONITOR_SET" && Number.isInteger(sender?.tab?.id)) {
    const config = {
      enabled: Boolean(message.enabled),
      mode: message.mode === "auto" ? "auto" : "prompt",
      intervalSeconds: message.intervalSeconds
    };
    setPageMonitorForTab(sender.tab.id, config).then(
      () => sendResponse({ ok: true }),
      (error) => sendResponse({ ok: false, error: String(error?.message || error) })
    );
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
