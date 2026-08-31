(() => {
  "use strict";

  const NORMALIZE_VOICE = Object.freeze({
    uk: "uk",
    ru: "ru",
    "en-us": "en-us",
    en: "en-us",
    es: "es",
    de: "de",
    fr: "fr",
    pl: "pl"
  });

  const ENGINE = Object.freeze({
    uk: "AI_NTTS_UK_G2P",
    ru: "AI_NTTS_RU_G2P",
    "en-us": "AI_NTTS_EN_G2P",
    es: "AI_NTTS_ES_G2P",
    de: "AI_NTTS_DE_G2P",
    fr: "AI_NTTS_FR_G2P",
    pl: "AI_NTTS_PL_G2P"
  });

  function normalizeVoice(voice) {
    const key = String(voice || "en-us").trim().toLowerCase();
    return NORMALIZE_VOICE[key] || key;
  }

  function resolveEngine(voice) {
    const normalized = normalizeVoice(voice);
    const globalName = ENGINE[normalized];
    const engine = globalName ? globalThis[globalName] : null;
    if (typeof engine?.phonemize !== "function") {
      throw new Error(`Local Neural G2P runtime did not load for voice: ${voice}`);
    }
    return engine;
  }

  function phonemize(text, voice) {
    return resolveEngine(voice).phonemize(String(text || "")).normalize("NFD");
  }

  globalThis.AI_NTTS_ESPEAK_G2P = Object.freeze({ phonemize, normalizeVoice });
})();
