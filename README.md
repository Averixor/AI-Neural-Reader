# AI Neural Reader — Chrome Web Store launch kit

**Active development:** [Zero Setup 2.0](ARCHITECTURE-2.0.0.md) in `extension-2.0.0/` (manifest `2.0.0`).

**Stable legacy line:** `extension-1.1.4/` (manifest `1.1.4`, Advanced Helper).

Цей каталог містить готові матеріали для сторінки AI Neural Reader у Chrome Web Store.

## Готово

- чистий ZIP розширення з **одним** `manifest.json` у корені (дескриптори HQ-голосів — `voice-packages/*/voice-package.json`, не `manifest.json`);
- companion helper для **Linux, Windows і macOS** (версія служби 1.1.0);
- автовизначення ОС у розширенні (`platform.js`) і покрокові інструкції в Settings / на сторінці чату;
- значки 16, 32, 48 і 128 px;
- 7 локалізованих карток продукту;
- Microsoft Neural TTS через необов'язковий Legacy Helper (UK/RU без Premium; EN/ES/DE/FR/PL з шестизначним Premium-кодом);
- Helper token і Premium — **шестизначні** коди (літери/цифри); видача Premium: `tools/issue-premium-key.py`;
- озвучування виділеного тексту на звичайних вебсторінках через ПКМ із плаваючим Play/Pause/Stop-плеєром, прогресом і послівним трекінгом;
- увімкнений користувачем монітор змін поточної сторінки: запит на оновлення або безпечне автооновлення;
- 35 локалізованих + 5 глобальних скриншотів;
- промобанери, відео, політика конфіденційності, карта завантаження й технічний preflight.

## Основні файли

- `AI-Neural-Reader-1.1.4-Chrome-Web-Store.zip` — пакет для Chrome Web Store (SHA-256 у `CHECKSUMS.txt`).
- `AI-Neural-Reader-Helper-1.1.0.tar.gz` — companion-пакет helper (Linux + Windows + macOS installers); **не** входить у Store ZIP.
- Public installer/support Gist: `https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d`.
- `extension-1.1.4/` — джерело розширення (manifest version **1.1.4**).
- `extension-2.0.0/` — Zero Setup розробка (manifest **2.0.0**); див. [ARCHITECTURE-2.0.0.md](ARCHITECTURE-2.0.0.md).
- `AI-Neural-Reader-2.0.0-Chrome-Web-Store.zip` — **локальний** build-пакет 2.0 (~59 MB). Збірка: `sh tools/build-release.sh`; SHA-256 у `CHECKSUMS.txt`.
- `helper-service-1.1.0/` — джерело helper.
- `HELPER-SETUP.md` — інструкції необов'язкового Legacy Helper (Advanced у 2.0.0; основний backend старої лінійки 1.1.4).
- `SMOKE-2.0.0.md` — cross-platform Zero Setup smoke checklist перед Store `2.0.0`.
- `CWS-PRIVACY-FORM.md` — готові тексти для вкладки Privacy (2.0.0).
- `tools/sync-privacy-gist.mjs` — синхронізація privacy Gist з `PRIVACY-POLICY.md`.

## Важлива межа

Chrome-розширення **не може** саме встановлювати локальні програми — це обмеження безпеки на Linux, Windows і macOS. Розширення 1.1.4 робить максимум можливе: визначає ОС, показує готову команду, відкриває Settings і перевіряє pairing після одноразового install користувачем.

Версія **1.1.4** додає cross-platform guided setup поверх 1.1.2 (7 мов, Premium-гейт, 4 стани підключення). Helper лишається **1.1.0** функціонально.

Збірка: `sh tools/build-release.sh` → `node tools/release-check.mjs` → `node tools/tts-contract-check.mjs`. Gist: `sh tools/sync-gist.sh`.

Optional Local Neural browser smoke (Playwright, not in release-check):

```bash
npx playwright install chromium
node tools/neural-smoke.mjs
```

Див. [SMOKE-2.0.0.md](SMOKE-2.0.0.md) для Phase 4 manual gate перед Store `2.0.0`.
