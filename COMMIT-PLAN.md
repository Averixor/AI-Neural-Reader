# Suggested git commits (when requested)

Do **not** mix 1.1.4 legacy line commits with 2.0.0 Zero Setup phases.

## 1. Legacy line housekeeping (if not already on origin)

```bash
git add extension-1.1.4/ CHECKSUMS.txt AI-Neural-Reader-1.1.4-Chrome-Web-Store.zip
git commit -m "Rename extension tree to 1.1.4 and refresh Store ZIP checksum."
```

## 2. Architecture and docs pointer

```bash
git add ARCHITECTURE-2.0.0.md README.md SMOKE-2.0.0.md cspell.json
git commit -m "Document Zero Setup 2.0.0 architecture and smoke gate."
```

## 3. Phase 0–1 — scaffold and System TTS

```bash
git add extension-2.0.0/manifest.json extension-2.0.0/config.js extension-2.0.0/platform.js
git add extension-2.0.0/shared.js extension-2.0.0/content.js extension-2.0.0/content.css
git add extension-2.0.0/tts/system-tts.js extension-2.0.0/tts/playback-session.js
git add extension-2.0.0/background.js extension-2.0.0/options.html extension-2.0.0/options.js extension-2.0.0/options.css
git add extension-2.0.0/_locales extension-2.0.0/icons extension-2.0.0/offscreen.html
git commit -m "Add extension-2.0.0 System TTS path and remove helper hard gate."
```

## 4. Phase 2 — backend manager and Legacy Advanced

```bash
git add extension-2.0.0/tts/backend-manager.js extension-2.0.0/tts/legacy-helper.js
git commit -m "Add backend manager with optional Legacy Helper Advanced mode."
```

## 5. Phase 3 — Local Neural bundled assets

```bash
git add extension-2.0.0/neural/ extension-2.0.0/tts/local-neural.js extension-2.0.0/tts/model-manager.js
git add extension-2.0.0/offscreen.js
git commit -m "Bundle Local Neural UA/RU with offscreen ONNX inference."
```

## 6. Release tooling and Store docs

```bash
git add tools/build-release.sh tools/release-check.mjs tools/tts-contract-check.mjs tools/neural-smoke.mjs
git add CHECKSUMS.txt
# Do NOT git-add AI-Neural-Reader-2.0.0-Chrome-Web-Store.zip (~127 MB; exceeds GitHub 100 MB limit)
git add PRIVACY-POLICY.md TECHNICAL-PREFLIGHT.md UPLOAD-MAP.md listings/
git commit -m "Add 2.0.0 release checks, neural smoke, and Store documentation."
```

Rebuild before commit 6: `sh tools/build-release.sh && node tools/release-check.mjs`
