# Technical preflight — AI Neural Reader 1.1.4

**Checked:** 28 August 2026

**Result:** 1.1.4 is Store-ready. Cross-platform guided setup (Linux / Windows / macOS / ChromeOS detection) ships in the extension; helper installers for all three desktop OS families are in `helper-service-1.1.0/` and the public Gist. Chrome still cannot auto-run installers — user executes one command once per machine.

## Package integrity — PASS

- Manifest V3; version `1.1.4`; minimum Chrome `116`; default locale `en`.
- Store ZIP: `AI-Neural-Reader-1.1.4-Chrome-Web-Store.zip`
- Store ZIP SHA-256: `6ce5402e8c80010e4d687bdfce7418424ce7c5c98bce369a1f1fe118924bad53`
- ZIP contains only extension runtime files (includes new `platform.js`).
- No Python, installer scripts or helper service inside the Store ZIP.
- Source tree: `extension-1.1.4/` (matches manifest version and Store ZIP).
- `node tools/release-check.mjs` — PASS.

## Cross-platform setup — PASS (new in 1.1.4)

- `platform.js` detects OS via `chrome.runtime.getPlatformInfo` with User-Agent fallback; unknown OS values (including OpenBSD) map to `other`, not Linux.
- `config.js` exposes `AI_NTTS_PLATFORM_GUIDES` for linux, windows, macos, chromeos, android, other.
- Settings and in-page setup modal show OS-specific install command, token path, restart and troubleshooting steps.
- `background.js`, content scripts and options page load `platform.js`.

## Helper 1.1.0 — PASS (repo + Gist)

- Linux: `install.sh` / `install-helper.sh` / `uninstall.sh` (systemd user unit).
- Windows: `install.ps1` / `install-helper.ps1` / `uninstall.ps1` (Scheduled Task).
- macOS: `install-macos.sh` / `install-helper-macos.sh` / `uninstall-macos.sh` (LaunchAgent `com.ainr.tts-helper`).
- Helper archive SHA-256: `aa09021e25a3f7cee759305ce1e6d9a3c1346c0988a52afd977259b9e2ddf057`
- Public Gist synced via `tools/sync-gist.sh` — `https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d`
- Bootstrap scripts verify `MANIFEST.sha256` before running platform installers.

## Inherited from 1.1.2 — still PASS

- Four connection states: unreachable / unpaired / unauthorized / connected.
- Pairing via `chrome.storage.local` + `AI_NTTS_CONNECTION_STATUS` (no raw token in runtime messages).
- Permissions: `storage`, `contextMenus`, `offscreen`; host permission loopback only.
- 7 languages, 14 Neural voices, Premium gate for EN/ES/DE/FR/PL (6-character Premium codes via `premiumAllowlistCodes`; Helper token also 6 characters).
- Local reliability counters only; no product analytics.

## Owner-only publication steps

1. Upload `AI-Neural-Reader-1.1.4-Chrome-Web-Store.zip` to Chrome Web Store (replace 1.1.2 package).
2. Smoke test on at least one target OS: install helper from Settings command → pair token → play on a chat page.
3. Submit for review from the owner developer account.

See `UPLOAD-MAP.md` and `HELPER-SETUP.md` for Dashboard fields and per-OS commands.

---

## AI Neural Reader 2.0.0 — Zero Setup (technical preflight)

**Checked:** 31 August 2026 (dev tree)

**Result:** 2.0.0 code + automated checks PASS. **Store submit** only after Phase 4 manual chat smoke on all desktop platforms (see `SMOKE-2.0.0.md`).

### Package integrity — PASS (2.0.0)

- Manifest V3; version `2.0.0`; minimum Chrome `116`; default locale `en`.
- Permissions: `activeTab`, `contextMenus`, `offscreen`, `scripting`, `storage`, `tts`, `unlimitedStorage`; `activeTab` + `scripting` inject the packaged reader/page-monitor only after a context-menu action, without persistent `<all_urls>` access. Loopback + Hugging Face host permissions remain for optional Legacy Helper and HQ package download.
- CSP: `script-src 'self' 'wasm-unsafe-eval'` for bundled ONNX Runtime Web.
- Store ZIP: `AI-Neural-Reader-2.0.0-Chrome-Web-Store.zip` (build locally; RU ♀ bootstrap only — multi-speaker UA removed).
- Store 2.0 ZIP SHA-256 (last `build-release.sh`): `aa4d1c625d8693cdaf0159c86f7a5f06b1c05e6df5a9e0a3c776ec5aeebca3c4` — see `CHECKSUMS.txt` after rebuild.
- **CWS rule:** Store ZIP contains **exactly one** `manifest.json` (root). Voice package descriptors: `voice-packages/*/voice-package.json` (`release-check.mjs` enforces this).
- Source tree: `extension-2.0.0/` + `voice-packages/*/voice-package.json`.
- `node tools/tts-contract-check.mjs` — Zero Setup engine gate.
- `node tools/voice-product-gate.mjs` — **14 Voice Product Gate** (required).
- `node tools/release-check.mjs` — PASS when both gates + ZIP integrity hold.

### Zero Setup architecture — PASS

- Default path: no helper required. User 🔊 does not gate on helper setup.
- Backend order: Local Neural (when package ready) → System TTS → Legacy Helper (explicit Advanced) → error/model prep UI.
- Voice catalog SSOT: 14 independent locked `voiceId`s; Female/Male UI with per-voice Download/Ready state.
- Download manager: `tts/voice-package-manager.js` (voice-package.json → SHA-256 → IndexedDB).
- System TTS: per-utterance `chrome.tts` events; single active system session.
- Local Neural: Piper ONNX in offscreen; resolves by `voiceId`; MIT RU G2P for RU; no audio dataUrl through runtime messages.

### Bundled neural assets — PASS (slim bootstrap)

- RU female (`ru-RU-DariyaNeural`): bundled `ru_RU-irina-medium` + MIT `ru-g2p.js`.
- All other 13 voices: on-demand HQ packages (see `tools/voice-discovery/MODELS-LOCKED.md`).
- Multi-speaker `uk_UA-ukrainian_tts-medium` **removed** from Store ZIP.
- Runtime: ONNX Runtime Web 1.18; hashes in `extension-2.0.0/neural/ASSETS.sha256`.
- Optional browser smoke: `npx playwright install chromium && node tools/neural-smoke.mjs` (bundled RU ♀).

### Owner-only 2.0.0 publication steps

1. Complete Phase 4 manual smoke table in `SMOKE-2.0.0.md` on Windows, macOS, ChromeOS, Linux.
2. Update privacy policy Gist if text changed (`PRIVACY-POLICY.md` → `node tools/sync-privacy-gist.mjs`).
3. Fill Privacy tab using [CWS-PRIVACY-FORM.md](CWS-PRIVACY-FORM.md).
4. Upload `AI-Neural-Reader-2.0.0-Chrome-Web-Store.zip` (SHA from `CHECKSUMS.txt`).
5. Update Store listing copy using `listings/*.md` **Zero Setup 2.0.0 upload note** sections.
6. Submit for review from owner developer account.
