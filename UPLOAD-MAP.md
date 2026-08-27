# Chrome Web Store upload map

## Package

- ZIP: `AI-Neural-Reader-1.1.1-Chrome-Web-Store.zip`
- Manifest name: localized through `_locales/*/messages.json`
- Version: `1.1.1`
- Default locale: `en`

## Linux helper

- Archive: `AI-Neural-Reader-Helper-1.1.0.tar.gz`
- Public installer/support: `https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d`
- Install after extraction: `./install.sh`
- Lightweight online-only install: `./install.sh --without-piper`
- Uninstall: `./uninstall.sh`; `--purge` also removes configuration and pairing token
- The public bootstrap downloads and verifies the text-only helper release from the HTTPS Gist. The local archive and its SHA-256 from `CHECKSUMS.txt` remain an alternative downloadable bundle.

## Store listing — global assets

- Store icon: `icons/icon-128.png`
- Global screenshots: `screenshots/global/01…05` (language-neutral, upload in filename order)
- Small promo tile: `promo-small-440x280.png`
- Marquee promo tile: `promo-marquee-1400x560.png`

Промозображення глобальні: Chrome Web Store не локалізує promotional tiles окремо для кожної мови.

## Localized listings

Для кожної локалі скопіювати Package name і Package summary з `_locales/<locale>/messages.json` (ті самі рядки дубльовані в `listings/<locale>.md`) і Detailed description з відповідного файла listings, потім завантажити п'ять скриншотів у вказаному порядку.

- English: `listings/en.md`, `screenshots/en/01…05`
- Українська: `listings/uk.md`, `screenshots/uk/01…05`
- Русский: `listings/ru.md`, `screenshots/ru/01…05`
- Español: `listings/es.md`, `screenshots/es/01…05`
- Deutsch: `listings/de.md`, `screenshots/de/01…05`
- Français: `listings/fr.md`, `screenshots/fr/01…05`
- Polski: `listings/pl.md`, `screenshots/pl/01…05`

У кожній папці:

1. `01-chat-controls-1280x800.png`
2. `02-voices-1280x800.png`
3. `03-auto-read-1280x800.png`
4. `04-selected-text-1280x800.png`
5. `05-ai-sites-1280x800.png`

Глобальний fallback використовує окремий набір без тексту, а не дублікати англійської локалі:

1. `screenshots/global/01-playback-controls-1280x800.png`
2. `screenshots/global/02-natural-voices-1280x800.png`
3. `screenshots/global/03-auto-read-1280x800.png`
4. `screenshots/global/04-selected-text-1280x800.png`
5. `screenshots/global/05-local-helper-privacy-1280x800.png`

## Promotional video

Chrome Web Store приймає YouTube URL, а не локальний MP4. Готові master-файли:

- English: `video/ai-neural-reader-promo-en-1920x1080.mp4`
- Українська: `video/ai-neural-reader-promo-uk-1920x1080.mp4`
- Русский, детальний 60-секундний master: `video/ai-neural-reader-promo-storyboard-ru-60s-1920x1080.mp4`
- subtitles: `video/narration-en.vtt`, `video/narration-uk.vtt`
- Russian master subtitles: `video/ai-neural-reader-promo-storyboard-ru-60s.vtt`

Для російської локалі рекомендовано використовувати новий 60-секундний master: він показує скрол довгої відповіді, кнопку озвучування, Auto Read, контекстне меню Wikipedia, перемикання Polina/Ostap і швидкості, офлайн Piper, п'ять AI-сайтів та фінальний CTA.

Завантаження на YouTube не виконано. Після завантаження вставити URL у відповідну локалізовану картку.

## Privacy and distribution fields

- Privacy policy: `PRIVACY-POLICY.md` published at `https://gist.github.com/Averixor/d717a1c12697f0506eed31c7f14edc66`; raw SHA-256 `a9efb0ee852fb9f6b0c1013dcecc85cb7bd38bbb1e74ae219b79a8f900efd30c` matches the local file.
- Helper download/support: у Dashboard указано `https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d`; сторінка містить bootstrap, SHA-256 manifest і команди install/uninstall.
- Support/contact: `averixor@outlook.com` і support URL налаштовано.
- Data disclosure: обробку тексту та параметрів синтезу (голос, швидкість, гучність, висота), які передаються Microsoft лише після згоди на online Neural Voices, задекларовано.

## Фінальна здача (лише акаунт власника)

Реліз 1.1.1 у репозиторії повний. Залишились кліки в Chrome Web Store:

1. Завантажити **новий** `AI-Neural-Reader-1.1.1-Chrome-Web-Store.zip` (SHA-256 `ac6b26593439e19d40478d0ea83a8d54752ada421a021a14f19bbe8617851841`) замість попереднього чернеткового ZIP. У ньому український оверлей на сторінках чатів.
2. Privacy practices вже мають відповідати `PRIVACY-POLICY.md` 1.1.1; за потреби просто відкрити й зберегти чернетку після заміни ZIP.
3. Сім локалей і два набори скриншотів уже в картці; перевірити preview на світлій і темній темах.
4. За бажанням завантажити промо на YouTube й вставити URL (не обов’язкове поле Store).
5. У чистому профілі Chrome: встановити цей ZIP, під’єднати helper, прогнати паузу 35 с, перебиття з іншої вкладки, стрім Claude з паузою >1.7 с і тост коли helper вимкнений.
6. `Надіслати на розгляд` — лише з акаунта власника.
