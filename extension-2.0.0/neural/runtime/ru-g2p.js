(() => {
  "use strict";

  // Adapted from phonemize 2.0.0 (MIT), RussianG2P.
  // The browser wrapper and explicit Cyrillic transliteration are local changes.
  const ONES = Object.freeze([
    "ноль", "один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять",
    "десять", "одиннадцать", "двенадцать", "тринадцать", "четырнадцать", "пятнадцать",
    "шестнадцать", "семнадцать", "восемнадцать", "девятнадцать"
  ]);
  const TENS = Object.freeze({
    20: "двадцать", 30: "тридцать", 40: "сорок", 50: "пятьдесят",
    60: "шестьдесят", 70: "семьдесят", 80: "восемьдесят", 90: "девяносто"
  });
  const HUNDREDS = Object.freeze({
    100: "сто", 200: "двести", 300: "триста", 400: "четыреста", 500: "пятьсот",
    600: "шестьсот", 700: "семьсот", 800: "восемьсот", 900: "девятьсот"
  });
  const THOUSAND_FORMS = Object.freeze(["тысяча", "тысячи", "тысяч"]);
  const MILLION_FORMS = Object.freeze(["миллион", "миллиона", "миллионов"]);
  const BILLION_FORMS = Object.freeze(["миллиард", "миллиарда", "миллиардов"]);
  const PERCENT_FORMS = Object.freeze(["процент", "процента", "процентов"]);
  const RUBLE_FORMS = Object.freeze(["рубль", "рубля", "рублей"]);
  const DOLLAR_FORMS = Object.freeze(["доллар", "доллара", "долларов"]);

  const CYRILLIC_TO_LATIN = Object.freeze({
    а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "zh", з: "z",
    и: "i", й: "j", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
    с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh",
    щ: "shch", ъ: "\"", ы: "y", ь: "'", э: "e", ю: "yu", я: "ya"
  });
  const LATIN_TO_IPA = Object.freeze({
    a: "a", e: "e", i: "i", o: "o", u: "u", y: "ɨ",
    b: "b", v: "v", g: "ɡ", d: "d", z: "z", j: "j", k: "k", l: "l",
    m: "m", n: "n", p: "p", r: "r", s: "s", t: "t", f: "f", "'": "ʲ", "\"": ""
  });
  const DIGRAPHS = Object.freeze([
    ["shch", "ɕː"], ["zh", "ʐ"], ["kh", "x"], ["ts", "t͡s"],
    ["ch", "t͡ɕ"], ["sh", "ʂ"]
  ]);
  const NON_PALATALIZING = new Set(["j", "ʃ", "ʒ", "t͡s", "ts", "ɕː", "ʂ", "ʐ"]);
  const DEVOICE = Object.freeze({ b: "p", d: "t", "ɡ": "k", z: "s", v: "f", "ʐ": "ʂ" });
  const VOWELS_LATIN = new Set(["a", "e", "i", "o", "u", "y"]);
  const VOWELS_IPA = new Set(["a", "e", "i", "o", "u", "ɨ"]);

  function pluralForm(value, forms) {
    const lastHundred = value % 100;
    if (lastHundred >= 11 && lastHundred <= 14) return forms[2];
    const last = value % 10;
    if (last === 1) return forms[0];
    return last >= 2 && last <= 4 ? forms[1] : forms[2];
  }

  function readUnder1000(value) {
    if (value === 0) return "";
    const words = [];
    const hundreds = Math.floor(value / 100) * 100;
    if (hundreds > 0) words.push(HUNDREDS[hundreds]);
    const remainder = value % 100;
    if (remainder > 0 && remainder < 20) {
      words.push(ONES[remainder]);
    } else if (remainder >= 20) {
      words.push(TENS[Math.floor(remainder / 10) * 10]);
      if (remainder % 10) words.push(ONES[remainder % 10]);
    }
    return words.join(" ");
  }

  function readThousands(value) {
    return readUnder1000(value)
      .replace(/(^| )один$/u, "$1одна")
      .replace(/(^| )два$/u, "$1две");
  }

  function numberToWords(value) {
    if (value === 0) return ONES[0];
    if (value < 0) return `минус ${numberToWords(-value)}`;
    const billions = Math.floor(value / 1_000_000_000);
    const millions = Math.floor((value % 1_000_000_000) / 1_000_000);
    const thousands = Math.floor((value % 1_000_000) / 1_000);
    const remainder = value % 1_000;
    const words = [];
    if (billions) words.push(readUnder1000(billions), pluralForm(billions, BILLION_FORMS));
    if (millions) words.push(readUnder1000(millions), pluralForm(millions, MILLION_FORMS));
    if (thousands) words.push(readThousands(thousands), pluralForm(thousands, THOUSAND_FORMS));
    if (remainder) words.push(readUnder1000(remainder));
    return words.join(" ");
  }

  function readWithUnit(rawValue, forms) {
    const value = Number.parseInt(rawValue, 10);
    return `${numberToWords(value)} ${pluralForm(value, forms)}`;
  }

  function expandNumbers(text) {
    return String(text || "")
      .replace(/(\d+)\s*(?:₽|руб\.)/gu, (_match, value) => readWithUnit(value, RUBLE_FORMS))
      .replace(/\$\s*(\d+)/gu, (_match, value) => readWithUnit(value, DOLLAR_FORMS))
      .replace(/(\d+)%/gu, (_match, value) => readWithUnit(value, PERCENT_FORMS))
      .replace(/(\d+)[.,](\d+)/gu, (_match, whole, fractional) => {
        const decimal = [...fractional].map((digit) => ONES[Number.parseInt(digit, 10)] || digit).join(" ");
        return `${numberToWords(Number.parseInt(whole, 10))} точка ${decimal}`;
      })
      .replace(/\d+/gu, (value) => numberToWords(Number.parseInt(value, 10)));
  }

  function transliterate(text) {
    return [...String(text || "").normalize("NFC").toLocaleLowerCase("ru-RU")]
      .map((character) => CYRILLIC_TO_LATIN[character] ?? character)
      .join("");
  }

  function applyStressAndReduction(phonemes) {
    const vowels = [];
    for (let index = 0; index < phonemes.length; index += 1) {
      if (VOWELS_IPA.has(phonemes[index])) vowels.push(index);
    }
    if (!vowels.length) return;
    const stressedPosition = vowels.length === 1 ? 0 : vowels.length - 2;
    const stressedVowel = vowels[stressedPosition];
    const pretonicVowel = stressedPosition > 0 ? vowels[stressedPosition - 1] : -1;
    let syllableStart = stressedVowel;
    while (syllableStart > 0 && !VOWELS_IPA.has(phonemes[syllableStart - 1])) syllableStart -= 1;

    for (let index = 0; index < vowels.length; index += 1) {
      const position = vowels[index];
      if (position === stressedVowel) continue;
      if (phonemes[position] === "o" || phonemes[position] === "a") {
        phonemes[position] = position === pretonicVowel || index === 0 ? "ɐ" : "ə";
      } else if (phonemes[position] === "e") {
        phonemes[position] = "ɪ";
      }
    }
    phonemes.splice(syllableStart, 0, "ˈ");
  }

  function processWord(word) {
    const value = transliterate(word);
    const phonemes = [];
    for (let offset = 0; offset < value.length;) {
      let digraph = null;
      for (const [letters, ipa] of DIGRAPHS) {
        if (value.startsWith(letters, offset)) {
          digraph = { ipa, length: letters.length };
          break;
        }
      }
      if (digraph) {
        phonemes.push(digraph.ipa);
        offset += digraph.length;
        continue;
      }

      const character = value[offset];
      if (character === "y" && offset + 1 < value.length && "aou".includes(value[offset + 1])) {
        const vowel = value[offset + 1];
        const previous = phonemes[phonemes.length - 1];
        if (previous && !VOWELS_LATIN.has(previous[0]) && !NON_PALATALIZING.has(previous) && previous !== "j") {
          phonemes[phonemes.length - 1] = `${previous}ʲ`;
          phonemes.push(vowel);
        } else {
          phonemes.push("j", vowel);
        }
        offset += 2;
        continue;
      }

      const mapped = LATIN_TO_IPA[character] ?? character;
      if (character === "e" || character === "i") {
        const previous = phonemes[phonemes.length - 1];
        if (previous && !VOWELS_LATIN.has(previous[0]) && !NON_PALATALIZING.has(previous)
          && previous !== "j" && !previous.endsWith("ʲ")) {
          phonemes[phonemes.length - 1] = `${previous}ʲ`;
        }
      }
      if (mapped) phonemes.push(mapped);
      offset += 1;
    }

    for (let index = phonemes.length - 1; index >= 0; index -= 1) {
      const phoneme = phonemes[index];
      if (DEVOICE[phoneme]) {
        phonemes[index] = DEVOICE[phoneme];
        break;
      }
      if (phoneme !== "ʲ" && (VOWELS_IPA.has(phoneme) || ["m", "n", "l", "r", "j"].includes(phoneme))) break;
    }
    applyStressAndReduction(phonemes);
    return phonemes.join("");
  }

  function phonemize(text) {
    const expanded = expandNumbers(text).trim();
    if (!expanded) return "";
    return expanded
      .split(/(\s+)/u)
      .map((part) => (/^\s+$/u.test(part) ? " " : processWord(part)))
      .join("")
      .replace(/\s+/gu, " ")
      .trim();
  }

  globalThis.AI_NTTS_RU_G2P = Object.freeze({ phonemize });
})();
