(() => {
  "use strict";

  const STORAGE_KEY = () => AI_NTTS_CONFIG.premiumStorageKey || "premiumLicense";

  function normalizeLicense(license) {
    return String(license || "").trim();
  }

  function isLicenseFormatValid(license) {
    return normalizeLicense(license).length >= 32;
  }

  async function sha256Hex(text) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  async function validateLicense(license) {
    const normalized = normalizeLicense(license);
    if (!isLicenseFormatValid(normalized)) return false;
    const allowlist = AI_NTTS_CONFIG.premiumAllowlistHashes || [];
    if (!allowlist.length) return false;
    const digest = await sha256Hex(normalized);
    return allowlist.includes(digest);
  }

  async function readStoredLicense() {
    if (typeof chrome?.storage?.local?.get !== "function") {
      return "";
    }
    const stored = await chrome.storage.local.get({ [STORAGE_KEY()]: "" });
    return normalizeLicense(stored[STORAGE_KEY()]);
  }

  async function isActive() {
    return validateLicense(await readStoredLicense());
  }

  async function status() {
    const license = await readStoredLicense();
    const formatted = isLicenseFormatValid(license);
    const active = formatted ? await validateLicense(license) : false;
    return Object.freeze({
      active,
      formatted,
      configured: (AI_NTTS_CONFIG.premiumAllowlistHashes || []).length > 0
    });
  }

  globalThis.AI_NTTS_PREMIUM = Object.freeze({
    isLicenseFormatValid,
    validateLicense,
    readStoredLicense,
    isActive,
    status
  });
})();
