# Technical preflight — AI Neural Reader 1.1.4

**Checked:** 28 August 2026

**Result:** 1.1.4 is Store-ready. Cross-platform guided setup (Linux / Windows / macOS / ChromeOS detection) ships in the extension; helper installers for all three desktop OS families are in `helper-service-1.1.0/` and the public Gist. Chrome still cannot auto-run installers — user executes one command once per machine.

## Package integrity — PASS

- Manifest V3; version `1.1.4`; minimum Chrome `116`; default locale `en`.
- Store ZIP: `AI-Neural-Reader-1.1.4-Chrome-Web-Store.zip`
- Store ZIP SHA-256: `1f7b31a50a752cad85ada9cfae6ddf4c3cf10a323c86bde005b58982b15e5786`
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
- Helper archive SHA-256: `978602faa558591f387e2373f232bd740e1f5b0b24634223d333c7b557b69cc5`
- Public Gist synced via `tools/sync-gist.sh` — `https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d`
- Bootstrap scripts verify `MANIFEST.sha256` before running platform installers.

## Inherited from 1.1.2 — still PASS

- Four connection states: unreachable / unpaired / unauthorized / connected.
- Pairing via `chrome.storage.local` + `AI_NTTS_CONNECTION_STATUS` (no raw token in runtime messages).
- Permissions: `storage`, `contextMenus`, `offscreen`; host permission loopback only.
- 7 languages, 14 Neural voices, Premium gate for EN/ES/DE/FR/PL.
- Local reliability counters only; no product analytics.

## Owner-only publication steps

1. Upload `AI-Neural-Reader-1.1.4-Chrome-Web-Store.zip` to Chrome Web Store (replace 1.1.2 package).
2. Smoke test on at least one target OS: install helper from Settings command → pair token → play on a chat page.
3. Submit for review from the owner developer account.

See `UPLOAD-MAP.md` and `HELPER-SETUP.md` for Dashboard fields and per-OS commands.

---

## AI Neural Reader 2.0.0 — Zero Setup (technical preflight)

**Checked:** 28 August 2026 (dev tree)

**Result:** 2.0.0 code + automated checks PASS. **Store submit** only after Phase 4 manual chat smoke on all desktop platforms (see `SMOKE-2.0.0.md`).

### Package integrity — PASS (2.0.0)

- Manifest V3; version `2.0.0`; minimum Chrome `116`; default locale `en`.
- Permissions: `storage`, `contextMenus`, `offscreen`, `tts`; loopback host permission for optional Legacy Helper only.
- CSP: `script-src 'self' 'wasm-unsafe-eval'` for bundled ONNX Runtime Web.
- Store ZIP: `AI-Neural-Reader-2.0.0-Chrome-Web-Store.zip` (build locally with `sh tools/build-release.sh`; ~127 MB — **not** in git; GitHub limit 100 MB)
- Store ZIP SHA-256: `b3c7225d412aa897d8f21246a59b5fc1bed8821f2860aad5d8ce8be45e2d78bd`
- Source tree: `extension-2.0.0/` (includes bundled neural assets under `neural/`).
- ZIP size class ~127 MB (under 2 GB Store limit).
- `node tools/release-check.mjs` — PASS (includes `tts-contract-check.mjs`, neural asset hash verification).

### Zero Setup architecture — PASS

- Default path: no helper required. User 🔊 does not gate on helper setup.
- Backend order: Local Neural (UK/RU when ready) → System TTS → Legacy Helper (explicit Advanced) → error/model prep UI.
- System TTS: per-utterance `chrome.tts` events; single active system session; previous utterance marked interrupted.
- Local Neural: Piper ONNX in offscreen; MIT RU G2P; no audio dataUrl through runtime messages.
- Premium does not block System TTS or bundled Local Neural UK/RU.

### Bundled neural assets — PASS

- UK: `uk_UA-ukrainian_tts-medium` (direct text, CC0 dataset per model card).
- RU: `ru_RU-denis-medium` + MIT `ru-g2p.js` (no GPL phonemizer bundle).
- Runtime: ONNX Runtime Web 1.18; hashes in `extension-2.0.0/neural/ASSETS.sha256`.
- Optional browser smoke: `npx playwright install chromium && node tools/neural-smoke.mjs` (not in release-check).

### Owner-only 2.0.0 publication steps

1. Complete Phase 4 manual smoke table in `SMOKE-2.0.0.md` on Windows, macOS, ChromeOS, Linux.
2. Update privacy policy Gist if text changed (`PRIVACY-POLICY.md`).
3. Upload `AI-Neural-Reader-2.0.0-Chrome-Web-Store.zip` (SHA from `CHECKSUMS.txt`).
4. Update Store listing copy using `listings/*.md` **Zero Setup 2.0.0 upload note** sections.
5. Submit for review from owner developer account.
