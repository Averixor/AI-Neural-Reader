# Chrome Web Store upload map

## Package

- ZIP: `AI-Neural-Reader-1.1.4-Chrome-Web-Store.zip`
- SHA-256: `645a5fc955c62e7482f92c8df3dbd5a4a52ebe032ee4bed225644644e2a97bf1`
- Manifest name: localized through `_locales/*/messages.json`
- Version: `1.1.4`
- Default locale: `en`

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

Для кожної локалі: Package name/summary з `_locales/<locale>/messages.json`, Detailed description з `listings/<locale>.md`, п'ять скрinшотів з `screenshots/<locale>/`.

## Privacy and distribution fields

- Privacy policy: `PRIVACY-POLICY.md` → `https://gist.github.com/Averixor/d717a1c12697f0506eed31c7f14edc66`
- Helper download/support: `https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d`
- Support/contact: `averixor@outlook.com`

## Фінальна здача (лише акаунт власника)

1. Завантажити **`AI-Neural-Reader-1.1.4-Chrome-Web-Store.zip`** (SHA вище) замість 1.1.2.
2. Privacy practices — зберегти чернетку після заміни ZIP.
3. Перевірити preview (світла/темна тема).
4. Smoke test: Linux/Windows/macOS helper install → pairing → озвучування на чаті.
5. `Надіслати на розгляд`.
