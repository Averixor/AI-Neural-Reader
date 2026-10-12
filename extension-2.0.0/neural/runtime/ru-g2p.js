(() => {
  "use strict";
  if (typeof globalThis.AI_NTTS_G2P_CORE?.create !== "function") {
    throw new Error("g2p-core.js must load before ru-g2p.js");
  }
  if (!globalThis.AI_NTTS_RU_G2P_DATA) {
    throw new Error("ru-g2p-data.js must load before ru-g2p.js");
  }

  const RU_LETTERS = Object.freeze({
    а: "a", б: "b", в: "v", г: "ɡ", д: "d", е: "e", ё: "jo", ж: "ʒ",
    з: "z", и: "i", й: "j", к: "k", л: "l", м: "m", н: "n", о: "o",
    п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "ts",
    ч: "tʃ", ш: "ʃ", щ: "ʃtʃ", ъ: "", ы: "ɨ", ь: "ʲ", э: "ɛ", ю: "ju",
    я: "ja", "'": "", "’": "", "ʼ": ""
  });

  function addPrimaryStress(phonemes) {
    const value = String(phonemes || "");
    if (!value || value.includes("ˈ")) return value;
    let done = false;
    return value.replace(/[aeiouɨɛɑɒɔʊəæ]/iu, (vowel) => {
      if (done) return vowel;
      done = true;
      return `ˈ${vowel}`;
    });
  }

  function fallbackWord(token) {
    const raw = String(token || "").normalize("NFC").toLocaleLowerCase("ru-RU");
    if (!raw) return "";
    let out = "";
    for (const character of raw) {
      if (/[0-9]/u.test(character)) {
        out += character;
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(RU_LETTERS, character)) {
        out += RU_LETTERS[character];
        continue;
      }
      if (/[a-z]/i.test(character)) {
        const lower = character.toLowerCase();
        out += lower === "g" ? "ɡ" : lower;
      }
    }
    return addPrimaryStress(out);
  }

  globalThis.AI_NTTS_RU_G2P = globalThis.AI_NTTS_G2P_CORE.create(globalThis.AI_NTTS_RU_G2P_DATA, {
    locale: "ru-RU",
    fallbackWord,
    fallbackPhonemize: (text) => {
      const words = String(text || "").split(/\s+/u).filter(Boolean);
      return words.map((word) => fallbackWord(word)).filter(Boolean).join(" ");
    }
  });
})();
