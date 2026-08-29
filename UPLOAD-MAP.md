# Chrome Web Store upload map

## Package — Legacy line (1.1.4)

- ZIP: `AI-Neural-Reader-1.1.4-Chrome-Web-Store.zip`
- SHA-256: `1f7b31a50a752cad85ada9cfae6ddf4c3cf10a323c86bde005b58982b15e5786`
- Manifest name: localized through `_locales/*/messages.json`
- Version: `1.1.4`
- Default locale: `en`

## Package — Zero Setup line (2.0.0)

- ZIP: `AI-Neural-Reader-2.0.0-Chrome-Web-Store.zip` (**build locally** — ~65 MB class with RU ♀ bootstrap only; not tracked in git)
- SHA-256: rebuild with `sh tools/build-release.sh` then check `CHECKSUMS.txt`
- Source: `extension-2.0.0/` (manifest `2.0.0`; bundled Local Neural **RU ♀ only**; **14 HQ packages** via `voice-packages/*/manifest.json` + `voice-catalog.js` + download manager)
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
5. Refresh privacy policy Gist if `PRIVACY-POLICY.md` changed.
6. Use listing **Zero Setup 2.0.0 upload note** sections for Store copy refresh.
7. Submit for review.

## Helper (Linux / Windows / macOS)

- Archive: `AI-Neural-Reader-Helper-1.1.0.tar.gz`
- SHA-256: `978602faa558591f387e2373f232bd740e1f5b0b24634223d333c7b557b69cc5`
- Public installer/support: `https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d`
- **Linux:** `install-helper.sh` → user systemd unit
- **Windows:** `install-helper.ps1` → Scheduled Task (Python 3.10+)
- **macOS:** `install-helper-macos.sh` → LaunchAgent
- **ChromeOS:** Linux (Crostini) + Linux bootstrap
- Sync Gist from repo: `sh tools/sync-gist.sh`

Розширення автоматично визначає ОС і показує відповідну команду в Settings. Користувач виконує її один раз; далі — pairing token.

## Store listing — global assets

- Store icon: `icons/icon-128.png`
- Global screenshots: `screenshots/global/01…05`
- Small promo tile: `promo-small-440x280.png`
- Marquee promo tile: `promo-marquee-1400x560.png`

## Localized listings

Для кожної локалі: Package name/summary з `_locales/<locale>/messages.json`, Detailed description з `listings/<locale>.md`, п'ять скріншотів з `screenshots/<locale>/`.

## Privacy and distribution fields

- Privacy policy: `PRIVACY-POLICY.md` → `https://gist.github.com/Averixor/d717a1c12697f0506eed31c7f14edc66`
- Helper download/support: `https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d`
- Support/contact: `averixor@outlook.com`

## Фінальна здача 1.1.4 (лише акаунт власника)

1. Завантажити **`AI-Neural-Reader-1.1.4-Chrome-Web-Store.zip`** (SHA вище) замість 1.1.2.
2. Privacy practices — зберегти чернетку після заміни ZIP.
3. Перевірити preview (світла/темна тема).
4. Smoke test: Linux/Windows/macOS helper install → pairing → озвучування на чаті.
5. `Надіслати на розгляд`.

Для **2.0.0** див. розділ **Package — Zero Setup line** вище.
