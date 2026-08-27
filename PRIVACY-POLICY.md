# AI Neural Reader Privacy Policy

**Effective date:** 27 August 2026

**Extension version:** 1.1.1

## English

AI Neural Reader adds speech playback controls to supported AI chat websites and lets the user read selected text through the browser context menu.

### Data processed

When the user explicitly starts playback or enables Auto Read, the extension processes only the text selected for speech plus the user's speech settings, such as language, voice, speed, pitch and volume.

The extension does not collect passwords, payment information, browsing history, advertising identifiers, personal profiles or the contents of messages that the user has not chosen to read.

### Local helper and online Neural Voices

Speech requests are first sent to the AI Neural Reader helper running on the user's own computer at `127.0.0.1:8765`. Requests require a private pairing token stored in that Chrome profile.

If the user explicitly enables **Use online Neural Voices**, the local helper sends the text selected for speech and the speech-generation settings required for that request—voice, rate, volume and pitch—to Microsoft's online speech service to generate audio. Microsoft processes that data according to its own terms and privacy practices. AI Neural Reader does not control Microsoft's processing.

If online consent is disabled, the extension uses the local Piper backend when a model for the selected language is installed. Piper creates speech on the user's computer and does not send the selected text to Microsoft. If no matching Piper model is installed, the extension asks the user to enable online Neural Voices instead of sending text without consent.

### Storage and retention

Chrome local storage contains speech preferences, the local helper pairing token, an optional Premium license key and four numeric reliability totals: synthesis requests, successes, failures and cache hits. The Premium key is sent only to the loopback helper to authorize extra languages. It is not sent to Microsoft. The extension does not create a per-event log and does not record event timestamps, visited AI services, URLs, page titles, chat names, selected voices, backend, message text or user identifiers. These local counters are not transmitted.

While audio is active or paused, `chrome.storage.session` temporarily holds the generated audio payload, playback identifier and current position so playback can resume if Chrome recreates its offscreen audio document. When playback ends or is stopped, the active audio payload is removed. Up to 12 small terminal status records (playback identifier, status and an optional playback error, without audio or message text) may remain until the browser session ends or older records are replaced. All session storage is cleared when the browser session ends.

The helper keeps generated audio only in a bounded in-memory cache for faster repeat playback. Its optional token-protected `/stats` endpoint returns only four in-memory totals for the current helper process: requests, successes, failures and cache hits. It does not retain per-request timestamps, language, voice, backend, character counts or message text. The audio cache and helper statistics are cleared when the helper restarts. Extension settings and the four aggregate counters remain in the Chrome profile until the user clears them or removes the extension.

### Sharing, selling and advertising

AI Neural Reader has no ads and does not sell user data. It does not send analytics to the developer or any analytics provider. The only external transfer performed by the current release is the selected speech text and the voice, rate, volume and pitch settings required to synthesize it, sent to Microsoft after the user enables online Neural Voices.

### Chrome Web Store Limited Use

The use of information received from Google APIs will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements.

### Permissions

- `storage` stores settings, the pairing token, an optional Premium license and local-only counters.
- `contextMenus` provides the Read selected text command.
- `offscreen` plays generated audio in Manifest V3.
- access to `http://127.0.0.1:8765/*` connects only to the locally installed helper.
- site-specific content scripts add playback controls on the supported AI chat domains listed in the extension manifest.

### User controls

The user can disable online Neural Voices, disable Auto Read, disconnect the helper, clear local counters, reset settings or uninstall the extension at any time.

### Contact

Questions or privacy requests: `averixor@outlook.com`.

---

## Українська

AI Neural Reader додає кнопки озвучування на підтримувані сайти AI-чатів і дає змогу читати виділений текст через контекстне меню браузера.

### Які дані обробляються

Коли користувач явно запускає відтворення або вмикає авточитання, розширення обробляє лише текст, обраний для озвучування, і налаштування мовлення: мову, голос, швидкість, висоту й гучність.

Розширення не збирає паролі, платіжні дані, історію переглядів, рекламні ідентифікатори, профілі користувачів або вміст повідомлень, які користувач не обрав для читання.

### Локальна служба та онлайн Neural Voices

Запити спочатку надсилаються локальній службі AI Neural Reader на комп'ютері користувача за адресою `127.0.0.1:8765`. Для запитів потрібен приватний токен підключення, який зберігається у відповідному профілі Chrome.

Якщо користувач явно вмикає **Використовувати онлайн Neural Voices**, локальна служба передає онлайн-службі мовлення Microsoft обраний для читання текст і потрібні для цього запиту параметри синтезу — голос, швидкість, гучність і висоту — для створення аудіо. Microsoft обробляє ці дані відповідно до власних умов і політик конфіденційності. AI Neural Reader не контролює таку обробку.

Якщо онлайн-згоду вимкнено, розширення використовує локальний Piper, коли встановлено модель для вибраної мови. Piper створює мовлення на комп'ютері користувача й не надсилає обраний текст Microsoft. Якщо відповідної моделі Piper немає, розширення пропонує ввімкнути онлайн Neural Voices, а не надсилає текст без згоди.

### Зберігання та строки

Локальне сховище Chrome містить налаштування мовлення, токен локальної служби, необов’язковий Premium-ключ і чотири числові підсумки надійності: кількість запитів синтезу, успіхів, помилок і cache hits. Premium-ключ надсилається лише loopback-службі, щоб дозволити додаткові мови. Його не передають Microsoft. Розширення не створює журнал окремих подій і не записує час використання, відвідані AI-сервіси, URL, заголовки сторінок, назви чатів, вибрані голоси, backend, тексти повідомлень чи ідентифікатори. Ці локальні лічильники не передаються.

Поки аудіо відтворюється або стоїть на паузі, `chrome.storage.session` тимчасово зберігає створене аудіо, ідентифікатор відтворення та поточну позицію. Це дає змогу відновити звук, якщо Chrome повторно створить offscreen-документ. Після завершення або зупинки активний аудіопакет видаляється. До 12 невеликих terminal-записів (ідентифікатор, статус і необов’язкова помилка відтворення, без аудіо чи тексту повідомлення) можуть залишатися до завершення браузерної сесії або витіснення старіших записів. Усе session-сховище очищується наприкінці браузерної сесії.

Локальна служба зберігає створене аудіо лише в обмеженому кеші оперативної пам'яті для швидкого повторного відтворення. Її необов'язковий захищений токеном `/stats` повертає лише чотири підсумки від поточного запуску процесу: запити, успіхи, помилки й cache hits. Служба не зберігає час, мову, голос, backend, кількість символів або текст окремих запитів. Кеш і helper stats очищуються після перезапуску служби. Налаштування та чотири агреговані лічильники залишаються у профілі Chrome, доки користувач їх не очистить або не видалить розширення.

### Передача, продаж і реклама

AI Neural Reader не містить реклами й не продає дані користувачів. Розширення не надсилає аналітику розробнику або сторонньому сервісу аналітики. Єдина зовнішня передача в поточній версії — обраний для озвучування текст і потрібні для його синтезу параметри голосу, швидкості, гучності та висоти, надіслані Microsoft після ввімкнення online Neural Voices користувачем.

### Chrome Web Store Limited Use

Використання інформації, отриманої через Google API, відповідатиме Chrome Web Store User Data Policy, зокрема вимогам Limited Use.

### Дозволи

- `storage` зберігає налаштування, токен підключення, необов’язковий Premium-ключ і локальні лічильники.
- `contextMenus` додає команду читання виділеного тексту.
- `offscreen` відтворює створене аудіо у Manifest V3.
- доступ до `http://127.0.0.1:8765/*` потрібний лише для локальної служби.
- site-specific content scripts додають кнопки озвучування на домени AI-чатів, зазначені у маніфесті.

### Керування користувачем

Користувач у будь-який момент може вимкнути онлайн Neural Voices або авточитання, від'єднати локальну службу, очистити локальні лічильники, скинути налаштування чи видалити розширення.

### Контакт

Запитання щодо конфіденційності: `averixor@outlook.com`.
