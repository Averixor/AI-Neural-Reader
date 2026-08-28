# AI Neural Reader 1.1.4 — Chrome Web Store launch kit

Цей каталог містить готові матеріали для сторінки AI Neural Reader у Chrome Web Store.

## Готово

- чистий ZIP розширення з `manifest.json` у корені;
- companion helper для **Linux, Windows і macOS** (версія служби 1.1.0);
- автовизначення ОС у розширенні (`platform.js`) і покрокові інструкції в Settings / на сторінці чату;
- значки 16, 32, 48 і 128 px;
- 7 локалізованих карток продукту;
- Microsoft Neural TTS для 7 мов;
- 35 локалізованих + 5 глобальних скриншотів;
- промобанери, відео, політика конфіденційності, карта завантаження й технічний preflight.

## Основні файли

- `AI-Neural-Reader-1.1.4-Chrome-Web-Store.zip` — пакет для Chrome Web Store (SHA-256 у `CHECKSUMS.txt`).
- `AI-Neural-Reader-Helper-1.1.0.tar.gz` — companion-пакет helper (Linux + Windows + macOS installers); **не** входить у Store ZIP.
- Public installer/support Gist: `https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d`.
- `extension-1.1.2/` — джерело розширення (manifest version **1.1.4**).
- `helper-service-1.1.0/` — джерело helper.
- `HELPER-SETUP.md` — інструкції для кожної платформи.
- `tools/sync-gist.sh` — синхронізація helper Gist з локального дерева.

## Важлива межа

Chrome-розширення **не може** саме встановлювати локальні програми — це обмеження безпеки на Linux, Windows і macOS. Розширення 1.1.4 робить максимум можливе: визначає ОС, показує готову команду, відкриває Settings і перевіряє pairing після одноразового install користувачем.

Версія **1.1.4** додає cross-platform guided setup поверх 1.1.2 (7 мов, Premium-гейт, 4 стани підключення). Helper лишається **1.1.0** функціонально.

Збірка: `sh tools/build-release.sh` → `node tools/release-check.mjs`. Gist: `sh tools/sync-gist.sh`.
