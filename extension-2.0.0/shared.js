(() => {
  "use strict";

  const catalog = globalThis.AI_NTTS_VOICE_CATALOG;
  if (!catalog) throw new Error("AI_NTTS_VOICE_CATALOG must load before shared.js");

  const LANGUAGES = Object.freeze(["uk", "ru", "en", "es", "de", "fr", "pl"]);
  const LANGUAGE_NAMES = Object.freeze({
    uk: "Українська",
    ru: "Русский",
    en: "English",
    es: "Español",
    de: "Deutsch",
    fr: "Français",
    pl: "Polski"
  });
  const VOICE_SETTING_KEYS = Object.freeze({
    uk: "voiceUk",
    ru: "voiceRu",
    en: "voiceEn",
    es: "voiceEs",
    de: "voiceDe",
    fr: "voiceFr",
    pl: "voicePl"
  });

  const VOICES = Object.freeze(Object.fromEntries(
    LANGUAGES.map((language) => [language, Object.freeze(catalog.voicesForLanguage(language))])
  ));

  /** Helper pairing + Premium: short typed codes (not long hex). */
  const SHORT_CODE_LENGTH = 6;

  function normalizeShortCode(value) {
    return String(value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  }

  function isShortCode(value) {
    return normalizeShortCode(value).length === SHORT_CODE_LENGTH;
  }

  /** Fixed speed menu: 0.5× … 2× in 0.25 steps (no free slider). */
  const SPEED_PRESETS = Object.freeze([0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]);

  function snapSpeed(value, fallback = 1) {
    const n = Number(value);
    const seed = Number.isFinite(n) ? n : Number(fallback) || 1;
    let best = SPEED_PRESETS[0];
    let bestDist = Math.abs(seed - best);
    for (let i = 1; i < SPEED_PRESETS.length; i += 1) {
      const preset = SPEED_PRESETS[i];
      const dist = Math.abs(seed - preset);
      if (dist < bestDist) {
        best = preset;
        bestDist = dist;
      }
    }
    return best;
  }

  const DEFAULT_SETTINGS = Object.freeze({
    autoRead: false,
    onlineConsent: false,
    legacyHelperEnabled: false,
    languageMode: "auto",
    defaultLanguage: "uk",
    voiceUk: catalog.DEFAULT_VOICE_BY_LANGUAGE.uk,
    voiceRu: catalog.DEFAULT_VOICE_BY_LANGUAGE.ru,
    voiceEn: catalog.DEFAULT_VOICE_BY_LANGUAGE.en,
    voiceEs: catalog.DEFAULT_VOICE_BY_LANGUAGE.es,
    voiceDe: catalog.DEFAULT_VOICE_BY_LANGUAGE.de,
    voiceFr: catalog.DEFAULT_VOICE_BY_LANGUAGE.fr,
    voicePl: catalog.DEFAULT_VOICE_BY_LANGUAGE.pl,
    speed: 1,
    pitch: 0,
    volume: 1,
    readCode: false,
    readLinks: false,
    stripMarkdown: true
  });

  const UK_LETTERS = /[іїєґ]/gi;
  const RU_LETTERS = /[ыэёъ]/gi;
  const PL_LETTERS = /[ąćęłńśźż]/giu;
  const DE_LETTERS = /[äöüß]/giu;
  const ES_LETTERS = /[ñ¿¡]/g;
  const FR_LETTERS = /[àâæçéèêëîïôœùûüÿ]/giu;
  const CYRILLIC = /[а-яёіїєґ]/giu;
  const LATIN = /[a-zà-ÿąćęłńóśźżäöüßñœç]/giu;
  const CYR_TOKEN = /[а-яёіїєґ]+/giu;
  const LAT_TOKEN = /[a-zà-ÿąćęłńóśźżäöüßñœç']+/giu;
  const OFFLINE_LANGUAGES = Object.freeze(["uk", "ru"]);
  const FREE_LANGUAGES = Object.freeze(["uk", "ru"]);
  const UK_WORDS = new Set([
    "авжеж", "адже", "але", "будь", "від", "відповідь", "вже", "гарна", "дякую",
    "допомогти", "є", "зараз", "згоден", "згодна", "запитання", "із", "коли",
    "лише", "мене", "мені", "можеш", "можна", "навіть", "ось", "перевірити",
    "перевірка", "перевірку", "після", "почнімо", "потрібно", "привіт", "продовжуй",
    "ранку", "роботу", "розкажи", "сьогодні", "спочатку", "так", "також", "тільки", "вітаю",
    "точної", "треба", "українська", "український", "успішно", "хоча", "це", "цей",
    "ця", "ці", "чому", "що", "щоб", "як", "який", "яка", "які"
  ]);
  const RU_WORDS = new Set([
    "благодарю", "вопрос", "вопросы", "вот", "впрочем", "готовый", "да", "давайте",
    "доброе", "ещё", "есть", "завершена", "здравствуйте", "когда", "которая",
    "которые", "который", "меня", "мне", "можешь", "можно", "надо", "начнем",
    "начнём", "нужно", "однако", "ответ", "ответа", "от", "пожалуйста", "помочь",
    "помощь", "после", "почему", "подробнее", "проверить", "проверка", "проверку",
    "привет", "продолжай", "работу", "расскажи", "русская", "русский", "сначала",
    "согласен", "согласна", "сегодня", "сейчас", "спасибо", "также", "точного",
    "только", "успешно", "утро", "хорошая", "хотя", "это", "этот", "эта", "эти",
    "что", "чтобы", "как"
  ]);
  const EN_WORDS = new Set([
    "the", "and", "you", "that", "this", "with", "from", "have", "your", "what",
    "will", "would", "they", "are", "not", "for", "please", "thanks", "hello",
    "hi", "yes", "no", "okay", "sure", "good", "morning", "sorry", "ready", "done", "help"
  ]);
  const ES_WORDS = new Set([
    "que", "los", "las", "una", "para", "como", "este", "esta", "pero", "porque",
    "también", "hola", "gracias", "usted", "está", "buenos", "días", "buenas", "vale",
    "sí", "claro", "puedo", "ayudar", "hecho", "listo"
  ]);
  const DE_WORDS = new Set([
    "und", "nicht", "ich", "das", "die", "der", "eine", "einen", "bitte", "danke",
    "hallo", "nicht", "auch", "oder", "werden", "guten", "morgen", "ja", "nein",
    "klar", "gerne", "fertig", "bereit", "helfen", "kann"
  ]);
  const FR_WORDS = new Set([
    "les", "une", "des", "est", "que", "pour", "dans", "avec", "cette", "vous",
    "nous", "bonjour", "merci", "pas", "sur", "salut", "oui", "non", "bien", "sûr",
    "prêt", "prête", "aider", "peux", "voici"
  ]);
  const PL_WORDS = new Set([
    "że", "się", "nie", "jest", "oraz", "także", "można", "bardzo", "które",
    "który", "proszę", "dziękuję", "cześć", "jestem", "może", "dzień", "dobry", "tak",
    "nie", "jasne", "gotowe", "pomóc", "mogę", "witam"
  ]);

  function countMatches(text, expression) {
    return (text.match(expression) || []).length;
  }

  function countKnownWords(text, words, tokenPattern) {
    const tokens = String(text || "").toLocaleLowerCase().match(tokenPattern) || [];
    return tokens.reduce((total, token) => total + (words.has(token) ? 1 : 0), 0);
  }

  function hasOfflineVoice(language) {
    return OFFLINE_LANGUAGES.includes(language);
  }

  function isFreeLanguage(language) {
    return FREE_LANGUAGES.includes(language);
  }

  function premiumRequiredMessage(language) {
    const languageName = LANGUAGE_NAMES[language] || language;
    return `Для ${languageName} потрібен Premium. Відкрийте налаштування та активуйте ключ.`;
  }

  function requiresPremiumForNeural(language) {
    return !isFreeLanguage(language);
  }

  function voiceForLanguage(settings, language) {
    const key = VOICE_SETTING_KEYS[language] || VOICE_SETTING_KEYS.uk;
    return settings[key] || DEFAULT_SETTINGS[key];
  }

  function detectLanguage(text, fallback = "uk") {
    const safeFallback = LANGUAGES.includes(fallback) ? fallback : "uk";
    const scores = {
      uk: countMatches(text, UK_LETTERS) * 5 + countKnownWords(text, UK_WORDS, CYR_TOKEN) * 2,
      ru: countMatches(text, RU_LETTERS) * 5 + countKnownWords(text, RU_WORDS, CYR_TOKEN) * 2,
      pl: countMatches(text, PL_LETTERS) * 6 + countKnownWords(text, PL_WORDS, LAT_TOKEN) * 2,
      de: countMatches(text, DE_LETTERS) * 6 + countKnownWords(text, DE_WORDS, LAT_TOKEN) * 2,
      es: countMatches(text, ES_LETTERS) * 6 + countKnownWords(text, ES_WORDS, LAT_TOKEN) * 2,
      fr: countMatches(text, FR_LETTERS) * 5 + countKnownWords(text, FR_WORDS, LAT_TOKEN) * 2,
      en: countKnownWords(text, EN_WORDS, LAT_TOKEN) * 2
    };
    const cyrillic = countMatches(text, CYRILLIC);
    const latin = countMatches(text, LATIN);
    if (cyrillic >= 3 && cyrillic >= latin) {
      if (scores.uk === scores.ru) return safeFallback === "ru" ? "ru" : "uk";
      return scores.uk > scores.ru ? "uk" : "ru";
    }
    const latinLangs = ["pl", "de", "es", "fr", "en"];
    let best = safeFallback;
    let bestScore = -1;
    for (const language of latinLangs) {
      if (scores[language] > bestScore) {
        bestScore = scores[language];
        best = language;
      }
    }
    if (bestScore <= 0) return safeFallback;
    return best;
  }

  function finiteNumber(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function normalizeSettings(raw = {}) {
    const settings = { ...DEFAULT_SETTINGS, ...raw };
    for (const language of LANGUAGES) {
      const key = VOICE_SETTING_KEYS[language];
      settings[key] = catalog.normalizeVoiceId(settings[key], language);
      if (!VOICES[language].some((voice) => voice.value === settings[key])) {
        settings[key] = DEFAULT_SETTINGS[key];
      }
    }
    if (!["auto", ...LANGUAGES].includes(settings.languageMode)) settings.languageMode = "auto";
    if (!LANGUAGES.includes(settings.defaultLanguage)) settings.defaultLanguage = "uk";
    settings.autoRead = Boolean(settings.autoRead);
    settings.onlineConsent = Boolean(settings.onlineConsent);
    settings.legacyHelperEnabled = Boolean(settings.legacyHelperEnabled);
    settings.readCode = Boolean(settings.readCode);
    settings.readLinks = Boolean(settings.readLinks);
    settings.stripMarkdown = Boolean(settings.stripMarkdown ?? DEFAULT_SETTINGS.stripMarkdown);
    settings.speed = snapSpeed(finiteNumber(settings.speed, DEFAULT_SETTINGS.speed));
    settings.pitch = Math.min(50, Math.max(-50, finiteNumber(settings.pitch, DEFAULT_SETTINGS.pitch)));
    // Playback always uses full volume; OS/device mixer controls loudness.
    settings.volume = 1;
    return settings;
  }

  function cleanPlainText(text, rawSettings = {}) {
    const options = { ...DEFAULT_SETTINGS, ...rawSettings };
    let clean = String(text || "").normalize("NFKC").replace(/\u200B/g, " ");
    if (!options.readCode) {
      clean = clean.replace(/```[\s\S]*?```/g, " ");
      clean = clean.replace(/^\s*(?:\$|#|>)\s*(?:sudo|apt|dnf|pacman|npm|pnpm|yarn|git|curl|wget)\b.*$/gim, " ");
    }
    if (!options.readLinks) clean = clean.replace(/\b(?:https?:\/\/|www\.)\S+/gi, " ");
    if (options.stripMarkdown) {
      clean = clean
        .replace(/^\s{0,3}#{1,6}\s+/gm, "")
        .replace(/^\s*>\s?/gm, "")
        .replace(/^\s*[-*+]\s+/gm, "")
        .replace(/^\s*\d+[.)]\s+/gm, "")
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/__([^_]+)__/g, "$1")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
    }
    return clean
      .replace(/[ \t]+/g, " ")
      .replace(/\n[ \t]+/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  // Split on real sentence ends only — never on decimals/versions like "2.0.0"
  // (naive /[^.]+/ made every "2." a chunk → 15s WASM silence for 1–5 words).
  function splitSentences(text) {
    const value = String(text || "");
    if (!value) return [];
    const parts = [];
    let start = 0;
    for (let index = 0; index < value.length; index += 1) {
      const ch = value[index];
      if (ch !== "." && ch !== "!" && ch !== "?" && ch !== "…") continue;
      const prev = value[index - 1] || "";
      const next = value[index + 1] || "";
      // Keep 2.0.0 / 24.5 / IP-like digit.digit sequences intact.
      if (ch === "." && /\d/u.test(prev) && /\d/u.test(next)) continue;
      // Keep abbreviations like т.д. / e.g. when letter.letter with no space.
      if (ch === "." && /\p{L}/u.test(prev) && /\p{L}/u.test(next)) continue;
      let end = index + 1;
      while (end < value.length && /[”»"']/u.test(value[end])) end += 1;
      // Sentence end must be followed by whitespace or EOS.
      if (end < value.length && !/\s/u.test(value[end])) continue;
      const piece = value.slice(start, end).trim();
      if (piece) parts.push(piece);
      while (end < value.length && /\s/u.test(value[end])) end += 1;
      start = end;
      index = end - 1;
    }
    const tail = value.slice(start).trim();
    if (tail) parts.push(tail);
    return parts.length ? parts : [value.trim()].filter(Boolean);
  }

  // Keep chunks moderate so Local Neural can start audible audio quickly; long
  // 400+ char blobs spend many seconds in WASM with a frozen/silent UI.
  function splitIntoChunks(text, maxLength = 220) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return [];
    const numericLimit = Number(maxLength);
    const limit = Number.isFinite(numericLimit) ? Math.max(1, Math.floor(numericLimit)) : 220;
    const sentences = splitSentences(clean);
    const chunks = [];
    let current = "";
    const pushToken = (token) => {
      if ((`${current} ${token}`).trim().length <= limit) {
        current = (`${current} ${token}`).trim();
        return;
      }
      if (current) {
        chunks.push(current);
        current = "";
      }
      if (token.length <= limit) {
        current = token;
        return;
      }
      let segment = "";
      for (const character of token) {
        if (segment && (segment + character).length > limit) {
          chunks.push(segment);
          segment = character;
        } else {
          segment += character;
        }
      }
      current = segment;
    };
    for (const sentence of sentences) {
      const value = sentence.trim();
      if (!value) continue;
      if ((`${current} ${value}`).trim().length <= limit) {
        current = (`${current} ${value}`).trim();
        continue;
      }
      if (current) chunks.push(current);
      current = "";
      if (value.length <= limit) {
        current = value;
        continue;
      }
      for (const word of value.split(/\s+/)) pushToken(word);
    }
    if (current) chunks.push(current);
    return chunks;
  }

  function lastSentenceBoundary(text) {
    let boundary = 0;
    const expression = /[.!?…]+[”»"']?(?:\s+|$)|\n+/gu;
    for (const match of text.matchAll(expression)) boundary = match.index + match[0].length;
    return boundary;
  }

  globalThis.AI_NTTS_SHARED = Object.freeze({
    LANGUAGES,
    LANGUAGE_NAMES,
    OFFLINE_LANGUAGES,
    FREE_LANGUAGES,
    VOICE_SETTING_KEYS,
    VOICES,
    VOICE_CATALOG: catalog,
    DEFAULT_SETTINGS,
    SHORT_CODE_LENGTH,
    normalizeShortCode,
    isShortCode,
    SPEED_PRESETS,
    snapSpeed,
    hasOfflineVoice,
    isFreeLanguage,
    requiresPremiumForNeural,
    premiumRequiredMessage,
    voiceForLanguage,
    detectLanguage,
    normalizeSettings,
    cleanPlainText,
    splitIntoChunks,
    lastSentenceBoundary
  });
})();
