# Chrome Web Store upload map

## Package

- ZIP: `AI-Neural-Reader-1.0.9-Chrome-Web-Store.zip`
- Manifest name: localized through `_locales/*/messages.json`
- Version: `1.0.9`
- Default locale: `en`

## Store listing — global assets

- Store icon: `icons/icon-128.png`
- Small promo tile: `promo-small-440x280.png`
- Marquee promo tile: `promo-marquee-1400x560.png`

Промозображення глобальні: Chrome Web Store не локалізує promotional tiles окремо для кожної мови.

## Localized listings

Для кожної локалі скопіювати Package name, Package summary і Detailed description з відповідного файла та завантажити п'ять скриншотів у вказаному порядку.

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

- Privacy policy: опублікувати `PRIVACY-POLICY.md` на стабільній HTTPS-сторінці й вставити URL.
- Helper download: додати стабільний HTTPS URL інсталятора Linux helper.
- Support/contact: вказати `averixor@outlook.com` і support URL у Dashboard.
- Data disclosure: задекларувати обробку тексту та параметрів синтезу (голос, швидкість, гучність, висота), які передаються Microsoft лише після згоди на online Neural Voices.

## Перед кнопкою Submit for review

1. Завантажити ZIP і дочекатися успішного парсингу маніфесту.
2. Заповнити Privacy practices відповідно до `PRIVACY-POLICY.md`.
3. Додати всі 7 локалей і перевірити, що кожна має свої 5 скриншотів.
4. Перевірити listing preview на світлій і темній темах.
5. Встановити завантажений draft у чистому профілі Chrome, під'єднати helper і протестувати українське та російське мовлення.
6. Лише після цього надсилати на перевірку.
