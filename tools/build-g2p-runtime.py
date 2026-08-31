#!/usr/bin/env python3
"""Build MIT G2P runtime modules from Piper/espeak reference phonemization."""

from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path

from piper import PiperVoice

ROOT = Path(__file__).resolve().parents[1]
EXT = ROOT / "extension-2.0.0"
RUNTIME = EXT / "neural" / "runtime"
GOLDEN = ROOT / "tools" / "g2p-golden.json"
WORDLISTS = ROOT / "tools" / "g2p-wordlists"

MODELS = {
    "uk": ("/tmp/uk_UA-tetiana-high.onnx", "/tmp/uk_UA-tetiana-high.onnx.json"),
    "ru": (str(EXT / "neural/models/ru/ru_RU-irina-medium.onnx"), str(EXT / "neural/models/ru/ru_RU-irina-medium.onnx.json")),
    "en": ("/tmp/en_US-amy-medium.onnx", "/tmp/en_US-amy-medium.onnx.json"),
    "es": ("/tmp/es_ES-sharvard-medium.onnx", "/tmp/es_ES-sharvard-medium.onnx.json"),
    "de": ("/tmp/de_DE-thorsten-high.onnx", "/tmp/de_DE-thorsten-high.onnx.json"),
    "fr": ("/tmp/fr_FR-siwis-medium.onnx", "/tmp/fr_FR-siwis-medium.onnx.json"),
    "pl": ("/tmp/pl_PL-gosia-medium.onnx", "/tmp/pl_PL-gosia-medium.onnx.json"),
}

GLOBAL_NAMES = {
    "uk": "AI_NTTS_UK_G2P",
    "ru": "AI_NTTS_RU_G2P",
    "en": "AI_NTTS_EN_G2P",
    "es": "AI_NTTS_ES_G2P",
    "de": "AI_NTTS_DE_G2P",
    "fr": "AI_NTTS_FR_G2P",
    "pl": "AI_NTTS_PL_G2P",
}


def piper_phonemes(voice: PiperVoice, text: str) -> str:
    phonemes = voice.phonemize(text)
    return "".join("".join(word) for sentence in phonemes for word in sentence)


def phrase_key(text: str, lang: str) -> str:
    value = unicodedata.normalize("NFC", text.strip())
    if lang == "es":
        value = re.sub(r"^[¡¿]+", "", value)
    return value.lower()


def normalize_key(text: str, lower: bool = True) -> str:
    value = unicodedata.normalize("NFC", text.strip())
    return value.lower() if lower else value


def tokenize_words(text: str) -> list[str]:
    return [part for part in re.split(r"(\s+|[,.!?;:()\"«»¿¡\-–—…])", text) if part]


def collect_words(*sources: str) -> set[str]:
    words: set[str] = set()
    for source in sources:
        for token in tokenize_words(source):
            if token and not re.fullmatch(r"[\s,.!?;:()\"«»¿¡\-–—…]+", token):
                words.add(normalize_key(token))
    return words


def js_string(value: str) -> str:
    return json.dumps(value, ensure_ascii=False)


def write_data_file(lang: str, phrases: dict[str, str], words: dict[str, str]) -> None:
    lines = [
        "(() => {",
        '  "use strict";',
        f"  globalThis.AI_NTTS_{lang.upper()}_G2P_DATA = Object.freeze({{",
        "    phrases: Object.freeze({",
    ]
    for key, value in sorted(phrases.items()):
        lines.append(f"      {js_string(key)}: {js_string(value)},")
    lines.extend([
        "    }),",
        "    words: Object.freeze({",
    ])
    for key, value in sorted(words.items()):
        lines.append(f"      {js_string(key)}: {js_string(value)},")
    lines.extend([
        "    })",
        "  });",
        "})();",
        "",
    ])
    (RUNTIME / f"{lang}-g2p-data.js").write_text("\n".join(lines), encoding="utf-8")


LOCALE_OPTIONS = {
    "uk": '{ locale: "uk-UA" }',
    "ru": '{ locale: "ru-RU" }',
    "en": '{ locale: "en-US" }',
    "es": '{ locale: "es-ES", stripLeadingSpanish: true }',
    "de": '{ locale: "de-DE" }',
    "fr": '{ locale: "fr-FR" }',
    "pl": '{ locale: "pl-PL" }',
}


def write_wrapper(lang: str) -> None:
    global_name = GLOBAL_NAMES[lang]
    data_global = f"AI_NTTS_{lang.upper()}_G2P_DATA"
    options = LOCALE_OPTIONS.get(lang, "{}")
    content = f"""(() => {{
  "use strict";
  if (typeof globalThis.AI_NTTS_G2P_CORE?.create !== "function") {{
    throw new Error("g2p-core.js must load before {lang}-g2p.js");
  }}
  if (!globalThis.{data_global}) {{
    throw new Error("{lang}-g2p-data.js must load before {lang}-g2p.js");
  }}
  globalThis.{global_name} = globalThis.AI_NTTS_G2P_CORE.create(globalThis.{data_global}, {options});
}})();
"""
    (RUNTIME / f"{lang}-g2p.js").write_text(content, encoding="utf-8")


def load_wordlist(lang: str) -> list[str]:
    path = WORDLISTS / f"{lang}.txt"
    if not path.exists():
        return []
    return [line.strip() for line in path.read_text(encoding="utf-8").splitlines() if line.strip() and not line.startswith("#")]


def build_language(lang: str, golden_items: list[dict[str, str]]) -> tuple[dict[str, str], dict[str, str]]:
    model_path, config_path = MODELS[lang]
    voice = PiperVoice.load(model_path, config_path)

    phrases: dict[str, str] = {}
    words: dict[str, str] = {}

    for item in golden_items:
        text = item["text"]
        ipa = item.get("phonemes") or piper_phonemes(voice, text)
        phrases[phrase_key(text, lang)] = ipa
        for word in collect_words(text):
            if word not in words:
                words[word] = piper_phonemes(voice, word)

    for phrase in load_wordlist(lang):
        key = phrase_key(phrase, lang)
        if key not in phrases:
            phrases[key] = piper_phonemes(voice, phrase)
        for word in collect_words(phrase):
            if word not in words:
                words[word] = piper_phonemes(voice, word)

    for word in load_wordlist(lang):
        key = normalize_key(word)
        if key not in words:
            words[key] = piper_phonemes(voice, word)

    return phrases, words


def main() -> None:
    golden = json.loads(GOLDEN.read_text(encoding="utf-8"))
    WORDLISTS.mkdir(parents=True, exist_ok=True)
    RUNTIME.mkdir(parents=True, exist_ok=True)

    for lang in MODELS:
        print(f"Building {lang}...")
        phrases, words = build_language(lang, golden.get(lang, []))
        write_data_file(lang, phrases, words)
        write_wrapper(lang)
        print(f"  phrases={len(phrases)} words={len(words)}")

    print("Done.")


if __name__ == "__main__":
    main()
