(() => {
  "use strict";
  if (typeof globalThis.AI_NTTS_G2P_CORE?.create !== "function") {
    throw new Error("g2p-core.js must load before uk-g2p.js");
  }
  if (!globalThis.AI_NTTS_UK_G2P_DATA) {
    throw new Error("uk-g2p-data.js must load before uk-g2p.js");
  }

  // Approximate espeak-aligned letter rules for OOV Ukrainian words.
  // Keeps selection reading working beyond the small demo lexicon.
  const UK_LETTERS = Object.freeze({
    а: "a", б: "b", в: "β", г: "h", ґ: "ɡ", д: "d", е: "ɛ", є: "jɛ",
    ж: "ʒ", з: "z", и: "ɪ", і: "i", ї: "ji", й: "j", к: "k", л: "l",
    м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u",
    ф: "f", х: "x", ц: "ts", ч: "tʃ", ш: "ʃ", щ: "ʃtʃ", ь: "ʲ",
    ю: "ju", я: "ja", "'": "", "’": "", "ʼ": "", "\u2019": ""
  });

  function addPrimaryStress(phonemes) {
    const value = String(phonemes || "");
    if (!value || value.includes("ˈ")) return value;
    let done = false;
    return value.replace(/[aeiouɛɪɑɒɔʊəæ]/iu, (vowel) => {
      if (done) return vowel;
      done = true;
      return `ˈ${vowel}`;
    });
  }

  function fallbackWord(token) {
    const raw = String(token || "").normalize("NFC").toLocaleLowerCase("uk-UA");
    if (!raw) return "";
    let out = "";
    for (const character of raw) {
      if (/[0-9]/u.test(character)) {
        out += character;
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(UK_LETTERS, character)) {
        out += UK_LETTERS[character];
        continue;
      }
      if (/[a-z]/i.test(character)) {
        // Piper phoneme maps use IPA ɡ, not ASCII g.
        const lower = character.toLowerCase();
        out += lower === "g" ? "ɡ" : lower;
      }
    }
    return addPrimaryStress(out);
  }

  globalThis.AI_NTTS_UK_G2P = globalThis.AI_NTTS_G2P_CORE.create(globalThis.AI_NTTS_UK_G2P_DATA, {
    locale: "uk-UA",
    fallbackWord,
    fallbackPhonemize: (text) => {
      const words = String(text || "").split(/\s+/u).filter(Boolean);
      return words.map((word) => fallbackWord(word)).filter(Boolean).join(" ");
    }
  });
})();
