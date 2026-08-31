#!/usr/bin/env python3
"""Refresh phoneme strings in tools/g2p-golden.json via Piper/espeak."""

from __future__ import annotations

import json
from pathlib import Path

from piper import PiperVoice

ROOT = Path(__file__).resolve().parents[1]
GOLDEN = ROOT / "tools" / "g2p-golden.json"
EXT = ROOT / "extension-2.0.0"

MODELS = {
    "uk": ("/tmp/uk_UA-tetiana-high.onnx", "/tmp/uk_UA-tetiana-high.onnx.json"),
    "ru": (str(EXT / "neural/models/ru/ru_RU-irina-medium.onnx"), str(EXT / "neural/models/ru/ru_RU-irina-medium.onnx.json")),
    "en": ("/tmp/en_US-amy-medium.onnx", "/tmp/en_US-amy-medium.onnx.json"),
    "es": ("/tmp/es_ES-sharvard-medium.onnx", "/tmp/es_ES-sharvard-medium.onnx.json"),
    "de": ("/tmp/de_DE-thorsten-high.onnx", "/tmp/de_DE-thorsten-high.onnx.json"),
    "fr": ("/tmp/fr_FR-siwis-medium.onnx", "/tmp/fr_FR-siwis-medium.onnx.json"),
    "pl": ("/tmp/pl_PL-gosia-medium.onnx", "/tmp/pl_PL-gosia-medium.onnx.json"),
}


def main() -> None:
    golden = json.loads(GOLDEN.read_text(encoding="utf-8"))
    voices = {
        lang: PiperVoice.load(model, config)
        for lang, (model, config) in MODELS.items()
    }
    for lang, items in golden.items():
        voice = voices[lang]
        for item in items:
            phonemes = voice.phonemize(item["text"])
            item["phonemes"] = "".join("".join(word) for sentence in phonemes for word in sentence)
    GOLDEN.write_text(json.dumps(golden, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("Refreshed", sum(len(v) for v in golden.values()), "golden samples")


if __name__ == "__main__":
    main()
