# AI Neural Reader 1.1.2 — Chrome Web Store launch kit

Цей каталог містить готові матеріали для сторінки AI Neural Reader у Chrome Web Store.

## Готово

- чистий ZIP розширення з `manifest.json` у корені;
- окремий Linux helper-архів із user-level installer, uninstaller, pinned dependencies і перевіркою Piper-моделей за SHA-256;
- значки 16, 32, 48 і 128 px;
- 7 локалізованих карток продукту: English, Українська, Русский, Español, Deutsch, Français і Polski;
- реальне автовизначення та Microsoft Neural TTS для 7 мов: української, російської, англійської, іспанської, німецької, французької та польської;
- 5 локалізованих скриншотів для кожної мови — 35 PNG 1280×800;
- окремий глобальний fallback — 5 безтекстових PNG 1280×800 у `screenshots/global/`;
- малий промобанер 440×280 і marquee-банер 1400×560;
- англійське та українське промовідео тривалістю 50 секунд;
- окремий російськомовний 60-секундний master за детальною продуктовою розкадровкою, з оригінальною ambient-доріжкою, реальними Neural/Piper voice samples і субтитрами;
- локальні агреговані лічильники надійності без журналу подій, часу чи AI-сайтів і token-protected helper `/stats` без віддаленої телеметрії;
- політика конфіденційності, карта завантаження й технічний preflight.

## Основні файли

- `AI-Neural-Reader-1.1.2-Chrome-Web-Store.zip` — фінальний пакет 1.1.2 для Chrome Web Store (SHA-256 у `CHECKSUMS.txt`).
- `AI-Neural-Reader-Helper-1.1.0.tar.gz` — публічний companion-пакет для Linux; не завантажується у Chrome Web Store.
- Public helper installer and support page: `https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d`.
- `extension-1.1.2/` — розпакована копія того самого публічного пакета.
- `helper-service-1.1.0/` — джерело Linux helper (версія служби 1.1.0).
- `listings/` — назва, короткий і повний опис для кожної локалі.
- `screenshots/<locale>/` — п'ять знімків екрана відповідною мовою.
- `icons/icon-128.png` — значок магазину.
- `promo-small-440x280.png` і `promo-marquee-1400x560.png` — глобальні промозображення.
- `video/` — готові MP4, аудіодоріжки та WebVTT-субтитри; рекомендований новий master: `ai-neural-reader-promo-storyboard-ru-60s-1920x1080.mp4`.
- `PRIVACY-POLICY.md` — текст для публічної сторінки політики конфіденційності.
- `UPLOAD-MAP.md` — покрокове зіставлення полів Dashboard з файлами.
- `TECHNICAL-PREFLIGHT.md` — результати перевірок і залишкові блокери.

## Важлива межа

Chrome-розширення не може саме запустити Linux TTS. Для Neural Voices і Piper потрібна локальна служба AI Neural Reader на `127.0.0.1:8765`. На цьому ноутбуці вона вже встановлена й активна. Публічна HTTPS-сторінка installer/support створена, перевірена й указана у Store listing.

Microsoft Neural Voices підтримують усі 7 мов. Офлайн Piper працює лише для мов, моделі яких встановлено локально; комплектна конфігурація містить українську та російську моделі.

Версія 1.1.2 — реліз «під ключ» для Chrome Web Store: 7 мов Neural TTS, український інтерфейс оверлея й Settings з чотирма станами підключення (unreachable / unpaired / unauthorized / connected), Premium-гейт (UK/RU без ключа, EN/ES/DE/FR/PL з ключем helper). Оплата карток у розширенні немає; ключ видають командою `python3 tools/issue-premium-key.py`.

Репозиторій зібрано й перевірено (`node tools/release-check.mjs`). Публічний helper Gist синхронізовано з `helper-service-1.1.0/`. Публікація в Store — завантаження ZIP і Submit з акаунта власника; кроки в `UPLOAD-MAP.md`.
