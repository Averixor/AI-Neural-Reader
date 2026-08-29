# Local Neural third-party notices

AI Neural Reader 2.0.0 packages the following components locally. Runtime code,
WASM, model weights, and model configuration are loaded only from the installed
extension. No executable code is fetched after installation.

## ONNX Runtime Web 1.18.0

- Project: [microsoft/onnxruntime](https://github.com/microsoft/onnxruntime)
- Package: `onnxruntime-web@1.18.0`
- Registry artifact: [onnxruntime-web-1.18.0.tgz](https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.18.0.tgz)
- npm integrity: `sha512-o1UKj4ABIj1gmG7ae0RKJ3/GT+3yoF0RRpfDfeoe0huzRW4FDRLfbkDETmdFAvnJEXuYDE0YT+hhkia0352StQ==`
- Files used: `runtime/ort.wasm.min.js`, `runtime/ort-wasm-simd.wasm`
- License: MIT; see `licenses/onnxruntime-1.18.0-MIT.txt`.

The packaged runtime files are byte-identical to the named npm package.

## phonemize 2.0.0 — adapted Russian G2P

- Project: [hans00/phonemize](https://github.com/hans00/phonemize)
- Package: `phonemize@2.0.0`
- Source revision: `213bb17b350fd1df4fd03598d820e1a3019d3922`
- Registry artifact: [phonemize-2.0.0.tgz](https://registry.npmjs.org/phonemize/-/phonemize-2.0.0.tgz)
- npm integrity: `sha512-g/GowiiBQ5ikeq2pxHds/Whbnpbl9dcxx24C3PJicSzmLvCHenC71ReXwkaY4f/j9E05tv6hc9PTJoH8nPyC9A==`
- File used: `runtime/ru-g2p.js`
- License: MIT; see `licenses/phonemize-2.0.0-MIT.txt`.

`ru-g2p.js` is an extension-local browser adaptation of the package's Russian
rule-based G2P. The adaptation adds explicit Cyrillic transliteration and a
small browser API. It is approximate by design and does not include eSpeak-NG
or any GPL runtime.

## Piper voice models

- Repository: [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices)
- Pinned revision: `39ab474be869e9181350af6a65e4953eef67aaa0`
- Ukrainian voices: on-demand HQ packages `uk_UA-tetiana-high` / `uk_UA-mykyta-high` (no multi-speaker bootstrap in Store ZIP)
- Russian female: bundled `ru_RU-irina-medium` (also `ru-female-hq`); Russian male: on-demand `ru_RU-dmitri-medium`
- Repository license: MIT; see `licenses/piper-voices-MIT.txt`.
- Dataset declarations: CC0; see the two packaged `MODEL_CARD` files.

The exact model and configuration hashes are recorded in `ASSETS.sha256`.
