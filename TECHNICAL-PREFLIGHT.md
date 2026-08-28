# Technical preflight — AI Neural Reader 1.1.4

**Checked:** 28 August 2026

**Result:** 1.1.4 is Store-ready. Cross-platform guided setup (Linux / Windows / macOS / ChromeOS detection) ships in the extension; helper installers for all three desktop OS families are in `helper-service-1.1.0/` and the public Gist. Chrome still cannot auto-run installers — user executes one command once per machine.

## Package integrity — PASS

- Manifest V3; version `1.1.4`; minimum Chrome `116`; default locale `en`.
- Store ZIP: `AI-Neural-Reader-1.1.4-Chrome-Web-Store.zip`
- Store ZIP SHA-256: `645a5fc955c62e7482f92c8df3dbd5a4a52ebe032ee4bed225644644e2a97bf1`
- ZIP contains only extension runtime files (includes new `platform.js`).
- No Python, installer scripts or helper service inside the Store ZIP.
- `node tools/release-check.mjs` — PASS.

## Cross-platform setup — PASS (new in 1.1.4)

- `platform.js` detects OS via `chrome.runtime.getPlatformInfo` with User-Agent fallback.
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
