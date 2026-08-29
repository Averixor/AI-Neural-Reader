# Ukrainian voice models (dev spike)

All high-quality single-speaker voices come from [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices) (CC0 / public domain per model cards). The medium baseline is downloaded into gitignored `models/` for comparison only — this spike does **not** ship it in the Store ZIP.

| Spike ID | Model | Speaker | Approx. ONNX size | HuggingFace base URL |
| --- | --- | --- | --- | --- |
| `01-medium-tetiana` | `uk_UA-ukrainian_tts-medium` | Tetiana (speaker id **2**) | ~74 MB | Spike download (legacy multi-speaker baseline) |
| `02-tetiana-high` | `uk_UA-tetiana-high` | default | ~109 MB (~114 MB on disk) | [tetiana/high](https://huggingface.co/rhasspy/piper-voices/tree/main/uk/uk_UA/tetiana/high) |
| `03-mykyta-high` | `uk_UA-mykyta-high` | default | ~109 MB | [mykyta/high](https://huggingface.co/rhasspy/piper-voices/tree/main/uk/uk_UA/mykyta/high) |
| `04-oleksa-high` | `uk_UA-oleksa-high` | default | ~109 MB | [oleksa/high](https://huggingface.co/rhasspy/piper-voices/tree/main/uk/uk_UA/oleksa/high) |

## Direct download URLs (ONNX + config)

```text
https://huggingface.co/rhasspy/piper-voices/resolve/main/uk/uk_UA/tetiana/high/uk_UA-tetiana-high.onnx
https://huggingface.co/rhasspy/piper-voices/resolve/main/uk/uk_UA/tetiana/high/uk_UA-tetiana-high.onnx.json
https://huggingface.co/rhasspy/piper-voices/resolve/main/uk/uk_UA/mykyta/high/uk_UA-mykyta-high.onnx
https://huggingface.co/rhasspy/piper-voices/resolve/main/uk/uk_UA/mykyta/high/uk_UA-mykyta-high.onnx.json
https://huggingface.co/rhasspy/piper-voices/resolve/main/uk/uk_UA/oleksa/high/uk_UA-oleksa-high.onnx
https://huggingface.co/rhasspy/piper-voices/resolve/main/uk/uk_UA/oleksa/high/uk_UA-oleksa-high.onnx.json
```

## SHA-256 (verified in helper installer where noted)

| File | SHA-256 |
| --- | --- |
| `uk_UA-tetiana-high.onnx` | `1206d8447b99632badeb63d6132241f76cf551874e5254eb8836db36aed7c85c` (helper `install.sh`) |
| `uk_UA-tetiana-high.onnx.json` | `c96a051028976afc74269f73470651384deb6872431f890cad3b6424d09e812b` (helper `install.sh`) |
| `uk_UA-mykyta-high.onnx` | `081d253cd246d7d4d698c6dd147b74cad498dafd213527887a3a490519138243` (HF LFS) |
| `uk_UA-mykyta-high.onnx.json` | `b5db6b4efb02d4a0e8f128253fd64e82dfa72d1105e9060b0c6fd9610eec6a4f` |
| `uk_UA-oleksa-high.onnx` | `e5524d8d6b3685abd6daa616edae22c782b1eaa1541c0e5922183cf5f2d155b7` (HF LFS) |
| `uk_UA-oleksa-high.onnx.json` | `296374263ad11d2c6c187a9e4cedf72a5b7ba3ddfc438da5eb8bf32fda3ede42` |
| `uk_UA-ukrainian_tts-medium.onnx` | `7920419ac5f6fd8b6450520f24b52ed5a319cb53dd018fbcd71c9e079cbac84f` |
| `uk_UA-ukrainian_tts-medium.onnx.json` | `4e96e72917ca9b94edc77d6ccfee03a73f450ba2fc1ca93c2e562bc014e5aa55` |

Total download for three high models: ~330 MB ONNX + small JSON configs. Medium baseline is fetched separately for A/B only (~74 MB).
