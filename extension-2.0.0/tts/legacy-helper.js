(() => {
  "use strict";

  async function readLegacySettings() {
    const tokenKey = AI_NTTS_CONFIG.tokenStorageKey || "helperToken";
    const premiumKey = AI_NTTS_CONFIG.premiumStorageKey || "premiumLicense";
    const stored = await chrome.storage.local.get({
      legacyHelperEnabled: false,
      helperDisabled: false,
      [tokenKey]: "",
      [premiumKey]: ""
    });
    const embeddedToken = AI_NTTS_SHARED.normalizeShortCode(AI_NTTS_CONFIG.token || "");
    const token = stored.helperDisabled
      ? ""
      : AI_NTTS_SHARED.normalizeShortCode(stored[tokenKey] || embeddedToken);
    return {
      enabled: Boolean(stored.legacyHelperEnabled),
      paired: AI_NTTS_SHARED.isShortCode(token),
      token,
      premiumLicense: AI_NTTS_SHARED.normalizeShortCode(stored[premiumKey] || "")
    };
  }

  function helperHeaders(settings, extra = {}) {
    const headers = { "X-AI-TTS-Token": settings.token, ...extra };
    if (settings.premiumLicense.length === 6) {
      headers["X-AI-TTS-Premium"] = settings.premiumLicense;
    }
    return headers;
  }

  async function connectionState() {
    try {
      const response = await fetch(`${AI_NTTS_CONFIG.serviceBaseUrl}/health`, { cache: "no-store" });
      if (!response.ok) return "unreachable";
      const settings = await readLegacySettings();
      if (!settings.paired) return "unpaired";
      const voices = await fetch(`${AI_NTTS_CONFIG.serviceBaseUrl}/voices`, {
        headers: helperHeaders(settings),
        cache: "no-store"
      });
      if (voices.status === 401) return "unauthorized";
      if (!voices.ok) return "unreachable";
      const body = await voices.json();
      return body?.ok ? "connected" : "unauthorized";
    } catch (_error) {
      return "unreachable";
    }
  }

  let availableCache = { at: 0, value: false };
  const AVAILABLE_CACHE_MS = 8000;

  async function isAvailable() {
    const settings = await readLegacySettings();
    if (!settings.enabled || !settings.paired) {
      availableCache = { at: 0, value: false };
      return false;
    }
    const now = Date.now();
    if (now - availableCache.at < AVAILABLE_CACHE_MS) return availableCache.value;
    const value = (await connectionState()) === "connected";
    availableCache = { at: now, value };
    return value;
  }

  globalThis.AI_NTTS_LEGACY_HELPER = Object.freeze({
    readLegacySettings,
    connectionState,
    isAvailable
  });
})();

