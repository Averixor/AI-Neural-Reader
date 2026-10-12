# AI Neural Reader Privacy Policy

**Effective date:** 31 August 2026

**Extension versions:** 1.1.4 (Legacy Helper line) and 2.0.0 (Zero Setup line)

This policy covers both product lines. Sections labeled **2.0.0** apply only to the Zero Setup release.

## English

AI Neural Reader adds speech playback controls to supported AI chat websites, lets the user read selected text on regular webpages through the browser context menu, and provides an opt-in update monitor for the active tab.

### Data processed

When the user explicitly starts playback or enables Auto Read, the extension processes only the text selected for speech plus the user's speech settings, such as language, voice, speed, pitch and volume.

When the user explicitly enables **Monitor page updates** for the current tab, the extension compares a temporary local fingerprint of visible page text and DOM changes. In prompt mode it displays an on-page refresh question; in auto mode it refreshes only that tab. The fingerprint, page text and URL are not transmitted or written to persistent storage. Monitoring is disabled by default and is removed at the end of the browser session or when the user disables it.

The extension does not collect passwords, payment information, browsing history, advertising identifiers, personal profiles or the contents of messages that the user has not chosen to read. The page monitor ignores form fields and editable content, and pauses automatic refresh when entered text is detected.

### Zero Setup 2.0.0 — default speech backends

Version **2.0.0** does **not** require a local helper for default playback.

**System TTS (`chrome.tts`):** When the operating system provides a matching voice, Chrome synthesizes speech locally. The selected text and speech settings are processed by the OS/browser TTS stack on the device. AI Neural Reader does not send that text to the developer.

**Local Neural (on-device Piper):** Bundled Russian female model (`ru_RU-irina-medium`) and ONNX Runtime Web run **inside the extension’s offscreen document** on the user’s device. Additional High Quality voice packages (Ukrainian, Russian male, English, Spanish, German, French, Polish — female and male) download **once** from Hugging Face when the user selects that voice; files are SHA-256 verified and cached locally (IndexedDB). Inference, audio generation and playback stay on-device after download. The selected text does not leave the device for Local Neural. Bundled-model inference needs no network; first-time HQ package install needs network only for the model download.

**Legacy Helper (Advanced, optional):** If the user explicitly enables Legacy Helper and pairs a localhost service, behavior matches the 1.1.4 helper section below. Helper is never required in 2.0.0.

Audio buffers are **not** sent through extension messaging in 2.0.0; only playback session identifiers and status are exchanged between components.

### Local helper and online Neural Voices (1.1.4 and 2.0.0 Advanced)

Speech requests are first sent to the AI Neural Reader helper running on the user's own computer at `127.0.0.1:8765`. Requests require a private **6-character pairing code** (Helper token) stored in that Chrome profile.

If the user explicitly enables **Use online Neural Voices**, the local helper sends the text selected for speech and the speech-generation settings required for that request—voice, rate, volume and pitch—to Microsoft's online speech service to generate audio. Microsoft processes that data according to its own terms and privacy practices. AI Neural Reader does not control Microsoft's processing.

If online consent is disabled, the extension uses the local Piper backend when a model for the selected language is installed. Piper creates speech on the user's computer and does not send the selected text to Microsoft. If no matching Piper model is installed, the extension asks the user to enable online Neural Voices instead of sending text without consent.

### Storage and retention

Chrome local storage contains speech preferences, the local helper **6-character pairing code**, an optional **6-character Premium code** and four numeric reliability totals: synthesis requests, successes, failures and cache hits. The Premium code is sent only to the loopback helper to authorize extra languages. It is not sent to Microsoft. The extension does not create a per-event log and does not record event timestamps, visited AI services, URLs, page titles, chat names, selected voices, backend, message text or user identifiers. These local counters are not transmitted.

While audio is active or paused, `chrome.storage.session` temporarily holds playback identifiers and status so playback can resume if Chrome recreates its offscreen audio document. It also holds enabled page-monitor settings by numeric tab identifier (mode and interval only), plus a short-lived extension-update notice; it does not store monitored URLs, page text or fingerprints. In **2.0.0**, generated audio stays in the offscreen document; session storage does not hold audio payloads or message text. In **1.1.4**, session storage may temporarily hold a generated audio payload for buffer playback. When playback ends or is stopped, active audio data is removed. Up to 12 small terminal status records (playback identifier, status and an optional playback error, without audio or message text) may remain until the browser session ends or older records are replaced. All session storage is cleared when the browser session ends.

The helper keeps generated audio only in a bounded in-memory cache for faster repeat playback. Its optional token-protected `/stats` endpoint returns only four in-memory totals for the current helper process: requests, successes, failures and cache hits. It does not retain per-request timestamps, language, voice, backend, character counts or message text. The audio cache and helper statistics are cleared when the helper restarts. Extension settings and the four aggregate counters remain in the Chrome profile until the user clears them or removes the extension.

### Sharing, selling and advertising

AI Neural Reader has no ads and does not sell user data. It does not send analytics to the developer or any analytics provider. In **2.0.0** default use, speech stays on-device (System TTS or bundled Local Neural). The only external transfer in the optional Advanced helper path is the selected speech text and synthesis settings sent to Microsoft after the user enables online Neural Voices (see above).

### Chrome Web Store Limited Use

The use of information received from Google APIs will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements.

### Permissions

- `storage` stores settings, the 6-character Helper token, an optional 6-character Premium code and local-only counters.
- `unlimitedStorage` (2.0.0) allows IndexedDB to cache downloaded High Quality Piper voice model binaries beyond the default extension storage quota. Only model files the user chose to download are stored.
- `contextMenus` provides the explicit Read selected text and Monitor page updates commands.
- `activeTab` (2.0.0) grants temporary access only after the user invokes one of those commands on the current tab; the extension does not request persistent access to every website.
- `scripting` (2.0.0) injects the packaged reader/monitor panel into that user-selected active tab.
- `offscreen` plays generated audio in Manifest V3 (including Local Neural WASM inference in 2.0.0).
- `tts` (2.0.0) uses Chrome system voices when available.
- access to `http://127.0.0.1:8765/*` connects only to the locally installed helper when Advanced Legacy mode is enabled.
- access to `https://huggingface.co/*` and Hugging Face CDN hosts (`cdn-lfs*.huggingface.co`) downloads fixed Piper voice model binaries (`.onnx` and `.json`) when the user selects a High Quality voice that is not bundled. Each file is SHA-256 verified and cached on-device. No chat text, browsing history or user identifiers are sent to Hugging Face; only static model file requests are made.
- site-specific content scripts add playback controls on the supported AI chat domains listed in the extension manifest. Other regular websites are accessed temporarily only after a context-menu command.

### User controls

The user can disable online Neural Voices, disable Auto Read, disconnect the helper, clear local counters, reset settings or uninstall the extension at any time.

### Contact

Questions or privacy requests: `averixor@outlook.com`.

---

## Українська

AI Neural Reader додає кнопки озвучування на підтримувані сайти AI-чатів, дає змогу читати виділений текст на звичайних вебсторінках через контекстне меню браузера та містить необов'язковий монітор оновлень активної вкладки.

**Версії:** 1.1.4 (Legacy Helper) та 2.0.0 (Zero Setup). Розділи **2.0.0** стосуються лише Zero Setup.

### Які дані обробляються

Коли користувач явно запускає відтворення або вмикає авточитання, розширення обробляє лише текст, обраний для озвучування, і налаштування мовлення: мову, голос, швидкість, висоту й гучність.

Коли користувач явно вмикає **Монітор оновлень сторінки** для поточної вкладки, розширення локально порівнює тимчасовий відбиток видимого тексту й зміни DOM. У режимі запиту воно показує пропозицію оновити сторінку, а в автоматичному режимі оновлює лише цю вкладку. Відбиток, текст і URL не передаються та не записуються в постійне сховище. Монітор вимкнений за замовчуванням і видаляється наприкінці сесії браузера або після вимкнення користувачем.

Розширення не збирає паролі, платіжні дані, історію переглядів, рекламні ідентифікатори, профілі користувачів або вміст повідомлень, які користувач не обрав для читання. Монітор ігнорує поля форм і редагований вміст та призупиняє автоматичне оновлення, якщо виявлено введений текст.

### Zero Setup 2.0.0 — типові backend озвучування

Версія **2.0.0** **не** вимагає локальної helper-служби для типового сценарію.

**System TTS (`chrome.tts`):** якщо в ОС є відповідний голос, Chrome синтезує мовлення локально. Обраний текст і параметри мовлення обробляються TTS-стеком ОС/браузера на пристрої. Розширення не надсилає цей текст розробнику.

**Local Neural (на пристрої, Piper):** вбудована російська жіноча модель (`ru_RU-irina-medium`) і ONNX Runtime Web працюють **у offscreen-документі розширення**. Додаткові HQ-пакети (українська, російський чоловічий, EN/ES/DE/FR/PL — жіночий і чоловічий) завантажуються **один раз** з Hugging Face після вибору голосу; файли перевіряються SHA-256 і кешуються локально (IndexedDB). Інференс і відтворення залишаються на пристрої. Текст не покидає пристрій для Local Neural. Для bundled-моделі мережа не потрібна; мережа потрібна лише для першого завантаження HQ-пакета.

**Legacy Helper (Advanced, необов’язково):** якщо користувач явно вмикає Legacy Helper і під’єднує localhost-службу, діє розділ про helper нижче (як у 1.1.4). Helper ніколи не є обов’язковим у 2.0.0.

У 2.0.0 аудіобуфери **не** передаються через повідомлення розширення; між компонентами обмінюються лише ідентифікатори сесій і статуси.

### Локальна служба та онлайн Neural Voices (1.1.4 і Advanced 2.0.0)

Запити спочатку надсилаються локальній службі AI Neural Reader на комп'ютері користувача за адресою `127.0.0.1:8765`. Для запитів потрібен приватний **шестизначний Helper token**, який зберігається у відповідному профілі Chrome.

Якщо користувач явно вмикає **Використовувати онлайн Neural Voices**, локальна служба передає онлайн-службі мовлення Microsoft обраний для читання текст і потрібні для цього запиту параметри синтезу — голос, швидкість, гучність і висоту — для створення аудіо. Microsoft обробляє ці дані відповідно до власних умов і політик конфіденційності. AI Neural Reader не контролює таку обробку.

Якщо онлайн-згоду вимкнено, розширення використовує локальний Piper, коли встановлено модель для вибраної мови. Piper створює мовлення на комп'ютері користувача й не надсилає обраний текст Microsoft. Якщо відповідної моделі Piper немає, розширення пропонує ввімкнути онлайн Neural Voices, а не надсилає текст без згоди.

### Зберігання та строки

Локальне сховище Chrome містить налаштування мовлення, **шестизначний Helper token**, необов’язковий **шестизначний Premium-код** і чотири числові підсумки надійності: кількість запитів синтезу, успіхів, помилок і cache hits. Premium-код надсилається лише loopback-службі, щоб дозволити додаткові мови. Його не передають Microsoft. Розширення не створює журнал окремих подій і не записує час використання, відвідані AI-сервіси, URL, заголовки сторінок, назви чатів, вибрані голоси, backend, тексти повідомлень чи ідентифікатори. Ці локальні лічильники не передаються.

Поки аудіо відтворюється або стоїть на паузі, `chrome.storage.session` тимчасово зберігає ідентифікатори відтворення та статуси. Воно також зберігає налаштування ввімкненого монітора за числовим ідентифікатором вкладки (лише режим та інтервал) і короткочасне повідомлення про оновлення розширення; URL, текст і відбиток сторінки не зберігаються. У **2.0.0** створене аудіо залишається в offscreen-документі; session-сховище не містить аудіопакетів чи тексту повідомлень. У **1.1.4** session-сховище може тимчасово зберігати аудіопакет для buffer-відтворення. Після завершення або зупинки активні аудіодані видаляються. До 12 невеликих terminal-записів (ідентифікатор, статус і необов’язкова помилка відтворення, без аудіо чи тексту повідомлення) можуть залишатися до завершення браузерної сесії або витіснення старіших записів. Усе session-сховище очищується наприкінці браузерної сесії.

Локальна служба зберігає створене аудіо лише в обмеженому кеші оперативної пам'яті для швидкого повторного відтворення. Її необов'язковий захищений токеном `/stats` повертає лише чотири підсумки від поточного запуску процесу: запити, успіхи, помилки й cache hits. Служба не зберігає час, мову, голос, backend, кількість символів або текст окремих запитів. Кеш і helper stats очищуються після перезапуску служби. Налаштування та чотири агреговані лічильники залишаються у профілі Chrome, доки користувач їх не очистить або не видалить розширення.

### Передача, продаж і реклама

AI Neural Reader не містить реклами й не продає дані користувачів. Розширення не надсилає аналітику розробнику або сторонньому сервісу аналітики. У типовому **2.0.0** озвучування залишається на пристрої (System TTS або bundled Local Neural). Зовнішня передача можлива лише в необов’язковому Advanced helper-шляху — обраний текст і параметри синтезу Microsoft після явної згоди на online Neural Voices.

### Chrome Web Store Limited Use (UK)

Використання інформації, отриманої через Google API, відповідатиме Chrome Web Store User Data Policy, зокрема вимогам Limited Use.

### Дозволи

- `storage` зберігає налаштування, шестизначний Helper token, необов’язковий шестизначний Premium-код і локальні лічильники.
- `unlimitedStorage` (2.0.0) дозволяє кешувати завантажені HQ-моделі Piper в IndexedDB понад стандартну квоту сховища розширення. Зберігаються лише файли моделей, які користувач сам обрав для завантаження.
- `contextMenus` додає явні команди читання виділеного тексту та моніторингу оновлень сторінки.
- `activeTab` (2.0.0) надає тимчасовий доступ лише після виклику однієї з цих команд на поточній вкладці; постійний доступ до всіх сайтів не запитується.
- `scripting` (2.0.0) додає пакетовану панель читання/моніторингу в обрану користувачем активну вкладку.
- `offscreen` відтворює аудіо у Manifest V3 (у т.ч. Local Neural WASM у 2.0.0).
- `tts` (2.0.0) використовує системні голоси Chrome, коли вони доступні.
- доступ до `http://127.0.0.1:8765/*` потрібний лише для локальної helper-служби в режимі Advanced Legacy.
- доступ до `https://huggingface.co/*` і CDN Hugging Face (`cdn-lfs*.huggingface.co`) завантажує фіксовані бінарні файли моделей Piper (`.onnx` і `.json`), коли користувач обирає HQ-голос, який не входить у пакет розширення. Кожен файл перевіряється SHA-256 і кешується на пристрої. Текст чату, історія переглядів і ідентифікатори користувача **не** надсилаються на Hugging Face — лише запити статичних файлів моделей.
- site-specific content scripts додають кнопки озвучування на домени AI-чатів, зазначені у маніфесті. Інші звичайні сайти отримують лише тимчасовий доступ після команди контекстного меню.

### Керування користувачем

Користувач у будь-який момент може вимкнути онлайн Neural Voices або авточитання, від'єднати локальну службу, очистити локальні лічильники, скинути налаштування чи видалити розширення.

### Контакт

Запитання щодо конфіденційності: `averixor@outlook.com`.
