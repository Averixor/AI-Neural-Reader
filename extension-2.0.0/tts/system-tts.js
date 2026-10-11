(() => {
  "use strict";

  const LANG_TAGS = Object.freeze({
    uk: Object.freeze(["uk-UA", "uk"]),
    ru: Object.freeze(["ru-RU", "ru"]),
    en: Object.freeze(["en-US", "en-GB", "en"]),
    es: Object.freeze(["es-ES", "es"]),
    de: Object.freeze(["de-DE", "de"]),
    fr: Object.freeze(["fr-FR", "fr"]),
    pl: Object.freeze(["pl-PL", "pl"])
  });

  const VOICES_CACHE_MS = 60000;
  let voicesCache = null;
  let voicesCacheAt = 0;

  async function getVoices() {
    const now = Date.now();
    if (voicesCache && now - voicesCacheAt < VOICES_CACHE_MS) return voicesCache;
    const voices = await chrome.tts.getVoices();
    voicesCache = Array.isArray(voices) ? voices : [];
    voicesCacheAt = now;
    return voicesCache;
  }

  function invalidateVoices() {
    voicesCache = null;
    voicesCacheAt = 0;
  }

  if (chrome.tts?.onVoicesChanged?.addListener) {
    chrome.tts.onVoicesChanged.addListener(invalidateVoices);
  } else if (chrome.ttsEngine?.onVoicesChanged?.addListener) {
    chrome.ttsEngine.onVoicesChanged.addListener(invalidateVoices);
  }

  function voiceMatchesLanguage(voice, language) {
    const lang = String(voice?.lang || "").toLowerCase();
    const tags = LANG_TAGS[language] || [language];
    return tags.some((tag) => {
      const normalized = String(tag).toLowerCase();
      return lang === normalized || lang.startsWith(`${normalized}-`);
    });
  }

  async function hasVoiceForLanguage(language) {
    return (await getVoices()).some((voice) => voiceMatchesLanguage(voice, language));
  }

  async function resolveVoiceName(language, preferredVoice) {
    const matches = (await getVoices()).filter((voice) => voiceMatchesLanguage(voice, language));
    if (!matches.length) return null;
    const preferred = String(preferredVoice || "");
    const wantMale = /Andrew|Guy|Dmitry|Ostap|Alvaro|Conrad|Henri|Marek|Mykyta/i.test(preferred);
    const wantFemale = /Polina|Jenny|Ava|Dariya|Svetlana|Elvira|Katja|Denise|Zofia|Tetiana|Irina/i.test(preferred);
    if (wantMale) {
      const male = matches.find((voice) => /male|man|муж|чолов/i.test(`${voice.gender || ""} ${voice.voiceName || ""}`));
      if (male) return male.voiceName;
    }
    if (wantFemale) {
      const female = matches.find((voice) => /female|woman|жен|жін/i.test(`${voice.gender || ""} ${voice.voiceName || ""}`));
      if (female) return female.voiceName;
    }
    return matches[0].voiceName;
  }

  function buildSpeakOptions(opts = {}) {
    const options = {
      rate: Math.max(0.1, Math.min(10, Number(opts.speed) || 1)),
      volume: Math.max(0, Math.min(1, Number(opts.volume ?? 1)))
    };
    if (opts.voiceName) options.voiceName = opts.voiceName;
    const pitchOffset = Number(opts.pitch);
    if (Number.isFinite(pitchOffset)) {
      options.pitch = Math.max(0.1, Math.min(2, 1 + pitchOffset / 100));
    }
    if (typeof opts.onEvent === "function") options.onEvent = opts.onEvent;
    return options;
  }

  async function speak(text, opts = {}) {
    try {
      await chrome.tts.speak(String(text || ""), buildSpeakOptions(opts));
    } catch (error) {
      invalidateVoices();
      throw error;
    }
  }

  function pause() {
    chrome.tts.pause();
    return Promise.resolve();
  }

  function resume() {
    chrome.tts.resume();
    return Promise.resolve();
  }

  function stop() {
    chrome.tts.stop();
    return Promise.resolve();
  }

  async function isSpeaking() {
    return Boolean(await chrome.tts.isSpeaking());
  }

  async function availabilitySummary() {
    const voices = await getVoices();
    const byLanguage = Object.fromEntries(
      Object.keys(LANG_TAGS).map((language) => [
        language,
        voices.some((voice) => voiceMatchesLanguage(voice, language))
      ])
    );
    return {
      ok: true,
      voiceCount: voices.length,
      byLanguage,
      anyVoice: voices.length > 0
    };
  }

  globalThis.AI_NTTS_SYSTEM_TTS = Object.freeze({
    getVoices,
    invalidateVoices,
    hasVoiceForLanguage,
    resolveVoiceName,
    speak,
    pause,
    resume,
    stop,
    isSpeaking,
    availabilitySummary
  });
})();
