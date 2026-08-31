(() => {
  "use strict";

  // Shared Piper/espeak-aligned G2P engine: phrase-first, then word lexicon, then clause via Piper-built words.

  function normalizeText(text, lower) {
    return String(text || "").normalize("NFC").trim().toLocaleLowerCase(lower);
  }

  function isSpace(token) {
    return /^\s+$/u.test(token);
  }

  function isPunctuation(token) {
    return /^[,.!?;:()"'«»¿¡\-–—…]+$/u.test(token);
  }

  function splitTokens(text) {
    return String(text || "").split(/(\s+|[,.!?;:()"'«»¿¡\-–—…])/u).filter(Boolean);
  }

  function joinTokens(parts) {
    return parts.join("").replace(/\s+/gu, " ").trim();
  }

  function create(data, options = {}) {
    const locale = options.locale || "en-US";
    const lower = options.lower !== false;
    const stripLeadingSpanish = options.stripLeadingSpanish === true;
    const phrases = data?.phrases || {};
    const words = data?.words || {};

    function prepare(text) {
      let value = String(text || "").normalize("NFC");
      value = value.replace(/[\u2018\u2019\u0060\u00B4]/gu, "'");
      if (stripLeadingSpanish) {
        value = value.replace(/(^|\s)[¡¿]+/gu, "$1");
        value = value.replace(/^[¡¿]+/u, "");
      }
      return value;
    }

    function lookupPhrase(text) {
      const raw = prepare(text).trim();
      const candidates = [
        normalizeText(raw, lower),
        normalizeText(raw, false),
        raw.toLocaleLowerCase(locale),
        raw
      ];
      for (const candidate of candidates) {
        if (phrases[candidate]) return phrases[candidate];
      }

      const clauses = raw.split(/(?<=[.!?…])\s+/u).filter(Boolean);
      if (clauses.length > 1) {
        const assembled = clauses.map((clause) => lookupPhrase(clause) || phonemizeWords(clause)).filter(Boolean);
        if (assembled.length === clauses.length) return joinTokens(assembled);
      }
      return "";
    }

    function lookupWord(token) {
      const raw = token.trim();
      if (!raw) return "";
      const candidates = [
        normalizeText(raw, lower),
        raw.toLocaleLowerCase(locale),
        raw
      ];
      for (const candidate of candidates) {
        if (words[candidate]) return words[candidate];
      }
      if (raw.includes("-")) {
        const parts = raw.split("-").map((part) => part.trim()).filter(Boolean);
        if (parts.length > 1) {
          const mapped = parts.map((part) => lookupWord(part)).filter(Boolean);
          if (mapped.length === parts.length) return mapped.join("");
        }
      }
      return "";
    }

    function phonemizeWords(text) {
      const tokens = splitTokens(prepare(text));
      const parts = [];
      for (const token of tokens) {
        if (isSpace(token)) {
          parts.push(" ");
          continue;
        }
        if (isPunctuation(token)) {
          parts.push(token.trim());
          continue;
        }
        const mapped = lookupWord(token);
        if (!mapped) return "";
        parts.push(mapped);
      }
      return joinTokens(parts);
    }

    function phonemize(text) {
      const prepared = prepare(text);
      if (!prepared.trim()) return "";

      const exact = lookupPhrase(prepared);
      if (exact) return exact.normalize("NFD");

      const byWords = phonemizeWords(prepared);
      if (byWords) return byWords.normalize("NFD");

      if (typeof options.fallbackPhonemize === "function") {
        const fallback = options.fallbackPhonemize(prepared);
        if (fallback) return String(fallback).normalize("NFD");
      }

      throw new Error("Local Neural G2P lexicon miss");
    }

    return Object.freeze({ phonemize });
  }

  globalThis.AI_NTTS_G2P_CORE = Object.freeze({ create });
})();
