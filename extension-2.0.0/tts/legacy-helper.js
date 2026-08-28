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
    const embeddedToken = String(AI_NTTS_CONFIG.token || "").trim();
    const token = stored.helperDisabled ? "" : String(stored[tokenKey] || embeddedToken).trim();
    return {
      enabled: Boolean(stored.legacyHelperEnabled),
      paired: token.length >= 32,
      token,
      premiumLicense: String(stored[premiumKey] || "").trim()
    };
  }

  function helperHeaders(settings, extra = {}) {
    const headers = { "X-AI-TTS-Token": settings.token, ...extra };
    if (settings.premiumLicense.length >= 32) {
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

  async function isAvailable() {
    const settings = await readLegacySettings();
    if (!settings.enabled || !settings.paired) return false;
    return (await connectionState()) === "connected";
  }

  globalThis.AI_NTTS_LEGACY_HELPER = Object.freeze({
    readLegacySettings,
    connectionState,
    isAvailable
  });
})();
