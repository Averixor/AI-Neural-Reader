from piper import PiperVoice
import json

v = PiperVoice.load("/tmp/uk.onnx", "/tmp/uk.onnx.json")
samples = [
    "Вітаю!", "привіт", "українська", "щось", "ґудзик", "єдиний", "їжак",
    "груба", "вода", "жінка", "чоловік", "сьогодні", "м'який", "п'ять", "зірка",
    "хата", "любов", "ніч", "день", "кінь", "біль", "сіль", "під",
]
expected = []
for sample in samples:
    phonemes = v.phonemize(sample)
    expected.append("".join("".join(word) for sentence in phonemes for word in sentence))
print(json.dumps({"samples": samples, "expected": expected}, ensure_ascii=False))
