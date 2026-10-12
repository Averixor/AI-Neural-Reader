(() => {
  "use strict";

  const STORAGE_KEY = () => AI_NTTS_CONFIG.premiumStorageKey || "premiumLicense";
  const CODE_LENGTH = globalThis.AI_NTTS_SHARED?.SHORT_CODE_LENGTH || 6;

  function normalizeLicense(license) {
    if (typeof AI_NTTS_SHARED?.normalizeShortCode === "function") {
      return AI_NTTS_SHARED.normalizeShortCode(license);
    }
    return String(license || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  }

  function isLicenseFormatValid(license) {
    if (typeof AI_NTTS_SHARED?.isShortCode === "function") {
      return AI_NTTS_SHARED.isShortCode(license);
    }
    return normalizeLicense(license).length === CODE_LENGTH;
  }

  function allowlistCodes() {
    const codes = AI_NTTS_CONFIG.premiumAllowlistCodes || [];
    return codes
      .map((entry) => normalizeLicense(entry))
      .filter((entry) => entry.length === CODE_LENGTH);
  }

  function validateLicense(license) {
    const normalized = normalizeLicense(license);
    if (normalized.length !== CODE_LENGTH) return false;
    const allowlist = allowlistCodes();
    if (!allowlist.length) return false;
    return allowlist.includes(normalized);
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
    const active = formatted ? validateLicense(license) : false;
    return Object.freeze({
      active,
      formatted,
      configured: allowlistCodes().length > 0
    });
  }

  globalThis.AI_NTTS_PREMIUM = Object.freeze({
    CODE_LENGTH,
    isLicenseFormatValid,
    normalizeLicense,
    validateLicense,
    readStoredLicense,
    isActive,
    status
  });
})();
