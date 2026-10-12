# Chrome Web Store upload map

## Package — Legacy line (1.1.4)

- ZIP: `AI-Neural-Reader-1.1.4-Chrome-Web-Store.zip`
- SHA-256: `6ce5402e8c80010e4d687bdfce7418424ce7c5c98bce369a1f1fe118924bad53`
- Manifest name: localized through `_locales/*/messages.json`
- Version: `1.1.4`
- Default locale: `en`

## Package — Zero Setup line (2.0.0)

- ZIP: `AI-Neural-Reader-2.0.0-Chrome-Web-Store.zip` (**build locally** — not tracked in git; includes bundled RU ♀ + UK ♀ HQ)
- SHA-256: `aa4d1c625d8693cdaf0159c86f7a5f06b1c05e6df5a9e0a3c776ec5aeebca3c4` (rebuild with `sh tools/build-release.sh` then check `CHECKSUMS.txt`)
- Source: `extension-2.0.0/` (manifest `2.0.0`; bundled Local Neural **RU ♀ + UK ♀**; remaining HQ via `voice-packages/*/voice-package.json` + download manager)
- **CWS upload rule:** Store ZIP must contain **exactly one** `manifest.json` (root MV3 only). Voice descriptors use `voice-package.json` — see [CWS-PRIVACY-FORM.md](CWS-PRIVACY-FORM.md).
- Product gate: `node tools/voice-product-gate.mjs` (required for 14-voice release)
- Architecture: [ARCHITECTURE-2.0.0.md](ARCHITECTURE-2.0.0.md)
- Preflight: [TECHNICAL-PREFLIGHT.md](TECHNICAL-PREFLIGHT.md) § 2.0.0
- Smoke gate: [SMOKE-2.0.0.md](SMOKE-2.0.0.md) (manual Phase 4 required before submit)
- Helper **not** required for default 2.0.0 playback; Legacy Helper remains optional Advanced mode only

**2.0.0 upload steps (owner):**

1. Run `sh tools/build-release.sh`, `node tools/voice-product-gate.mjs`, and `node tools/release-check.mjs`.
2. Optional: `npx playwright install chromium && node tools/neural-smoke.mjs`.
3. Complete Phase 4 manual smoke on all target platforms.
4. Upload **`AI-Neural-Reader-2.0.0-Chrome-Web-Store.zip`** (verify SHA-256).
5. Refresh privacy policy Gist if `PRIVACY-POLICY.md` changed (`node tools/sync-privacy-gist.mjs`).
6. Fill Privacy tab — [CWS-PRIVACY-FORM.md](CWS-PRIVACY-FORM.md).
7. Use listing **Zero Setup 2.0.0 upload note** sections for Store copy refresh.
8. Submit for review.

## Optional Legacy Helper (Linux / Windows / macOS)

- Archive: `AI-Neural-Reader-Helper-1.1.0.tar.gz`
- SHA-256: `aa09021e25a3f7cee759305ce1e6d9a3c1346c0988a52afd977259b9e2ddf057`
- Public installer/support: `https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d`
- **Linux:** `install-helper.sh` → user systemd unit
- **Windows:** `install-helper.ps1` → Scheduled Task (Python 3.10+)
- **macOS:** `install-helper-macos.sh` → LaunchAgent
- **ChromeOS:** experimental Linux (Crostini) route; localhost forwarding depends on the device configuration
- Sync Gist from repo: `sh tools/sync-gist.sh`

У 2.0.0 Helper не потрібен для Zero Setup. Команда показується лише в Advanced-секції; користувач сам встановлює службу й під'єднує **шестизначний Helper token** (літери та цифри). Premium — окремий шестизначний код (`tools/issue-premium-key.py` → `premiumAllowlistCodes`).

## Store listing — global assets

- Store icon: `icons/icon-128.png`
- Global screenshots: `screenshots/global/01…05`
- Small promo tile: `promo-small-440x280.png`
- Marquee promo tile: `promo-marquee-1400x560.png`

## Localized listings

Для кожної локалі: Package name/summary з `_locales/<locale>/messages.json`, Detailed description з `listings/<locale>.md`, п'ять скріншотів з `screenshots/<locale>/`.

## Privacy and distribution fields

- Privacy policy: `PRIVACY-POLICY.md` → `https://gist.github.com/Averixor/d717a1c12697f0506eed31c7f14edc66`
- **Privacy tab copy-paste texts (2.0.0):** [CWS-PRIVACY-FORM.md](CWS-PRIVACY-FORM.md)
- Sync privacy Gist: `node tools/sync-privacy-gist.mjs`
- Helper download/support: `https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d`
- Support/contact: `averixor@outlook.com`

## Фінальна здача 1.1.4 (лише акаунт власника)

1. Завантажити **`AI-Neural-Reader-1.1.4-Chrome-Web-Store.zip`** (SHA вище) замість 1.1.2.
2. Privacy practices — зберегти чернетку після заміни ZIP.
3. Перевірити preview (світла/темна тема).
4. Smoke test: Linux/Windows/macOS helper install → pairing → озвучування на чаті.
5. `Надіслати на розгляд`.

Для **2.0.0** див. розділ **Package — Zero Setup line** вище.
