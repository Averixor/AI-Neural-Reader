# Chrome Web Store — покрокова інструкція (українське меню)

Розширення: **AI Neural Reader 2.0.0**  
ZIP: `AI-Neural-Reader-2.0.0-Chrome-Web-Store.zip`

У Developer Dashboard відкрийте своє розширення → ліворуч або зверху знайдіть вкладку **«Конфіденційність»** (іноді **«Практики конфіденційності»** / **Privacy practices**).

---

## Крок 0 — Завантажити пакет

1. Вкладка **«Пакет»** / **Package** (не Конфіденційність).
2. Завантажте файл `AI-Neural-Reader-2.0.0-Chrome-Web-Store.zip`.
3. Дочекайтеся, поки помилка «декілька файлів маніфесту» **зникне** (у новому ZIP лише один `manifest.json`).

---

## Крок 1 — URL політики конфіденційності

Знайдіть поле на кшталт:

- **«URL політики конфіденційності»**
- або **Privacy policy URL**

**Вставте (без змін):**

```
https://gist.github.com/Averixor/d717a1c12697f0506eed31c7f14edc66
```

---

## Крок 2 — Одна мета (Single purpose)

Знайдіть поле **«Опис однієї мети»** / **Single purpose description**.

**Вставте англійською (CWS приймає English):**

```
Help users follow changing web text: notify or refresh a user-selected active page when its visible content changes, and read user-selected or user-triggered assistant text aloud with on-device voices or an optional local helper.
```

---

## Крок 3 — Віддалений код (Remote code)

Питання на кшталт: **«Чи використовує розширення віддалений код?»**

**Виберіть: Ні / No**

Якщо є поле **обґрунтування / justification** — вставте:

```
All code executed by the Chrome extension ships inside the extension package. The service worker, content scripts, options page, and offscreen document load only extension-local JavaScript (importScripts and <script src> from chrome-extension://). ONNX Runtime Web and Piper inference run from bundled files; CSP allows wasm-unsafe-eval only for that packaged WebAssembly. The optional Legacy Helper is a separately installed localhost companion; Chrome never loads or evaluates its code as extension code.

Network access to huggingface.co and cdn-lfs*.huggingface.co downloads fixed Piper voice model binaries (.onnx and .json) after the user chooses a High Quality voice. Each file is SHA-256 verified against a packaged voice-package.json descriptor and stored locally in IndexedDB for on-device inference. These downloads are static model data, not JavaScript or other remotely executed code. The extension does not use eval(), new Function(), or remote <script> tags.
```

---

## Крок 4 — Які дані збираєте (Data usage)

Розділ **«Дані користувача»** / **User data** / **Data usage**.

### Що ПОЗНАЧИТИ (один пункт):

| Українською в формі (може трохи відрізнятися) | English in form |
|------------------------------------------------|-----------------|
| **Вміст веб-сайту** | Website content |

### Що НЕ позначати:

- Особиста інформація (PII)
- Дані автентифікації
- Особисті повідомлення (окремо)
- Історія переглядів
- Активність користувача
- Місцезнаходження
- Здоров'я
- Фінансові дані

### Підпитання про «Вміст веб-сайту»:

| Питання (орієнтовний переклад) | Відповідь |
|--------------------------------|-----------|
| Потрібно для основної функції? / Required for core functionality? | **Так / Yes** |
| Ефемерні / не зберігаються розробником? / Ephemeral? | **Так / Yes** |
| Продаються третім особам? / Sold? | **Ні / No** |
| Використовуються не за призначенням? / Unrelated purposes? | **Ні / No** |
| Для кредитного рейтингу? / Creditworthiness? | **Ні / No** |

**Що це означає простими словами:** розширення читає текст відповіді AI або явно виділений текст **лише після вашої команди**. Якщо ви окремо вмикаєте монітор поточної вкладки, видимий текст порівнюється локально; зберігається тільки тимчасовий відбиток. Текст, URL і відбиток **не надсилаються розробнику**.

---

## Крок 5 — Обґрунтування дозволів хоста (Host permissions)

Жовте **попередження** тут може лишитися — це нормально. Головне — **заповнити текст**.

Знайдіть поле **«Обґрунтування дозволів хоста»** або окремі поля для кожного хоста.

**Вставте цілком (plain text, без посилань):**

```
Supported AI chat pages (ChatGPT, Gemini, Claude, DeepSeek, Grok/X, Qwen, Perplexity, Poe, Mistral, and Groq) — Permanently declared host access is limited to these sites and is used to inject chat playback controls and access assistant-response text after the user presses play or enables Auto Read. Page URLs, titles, chat names, and unrelated page content are not collected or sent to the developer. Selected-text playback and Page Update Monitor on other sites use temporary activeTab access only after the user invokes the matching context-menu command.

http://127.0.0.1:8765/* — Connect only to the optional Legacy Helper that the user explicitly enables in Settings. Used for health checks, voice listing, speech synthesis, and aggregate stats on the user's own machine. Requires a pairing token stored in the Chrome profile. Not used in the default Zero Setup path.

https://huggingface.co/* and https://cdn-lfs*.huggingface.co/* — Download fixed, SHA-256-verified Piper ONNX voice model files when the user selects a High Quality voice that is not bundled. Files are cached locally in IndexedDB and used for on-device speech synthesis. No chat text or browsing data is sent to Hugging Face; only static model binaries are requested.
```

**Важливо:** не копіюйте з чату Cursor — там URL перетворюються на клікабельні посилання. Копіюйте з файлу `CHROME-WEB-STORE-PRIVACY.txt` у проєкті.

---

## Крок 6 — Інші дозволи (якщо форма питає окремо)

Якщо для кожного дозволу є своє поле «Навіщо потрібен?»:

### tts

```
Use Chrome built-in system text-to-speech voices when the operating system provides a matching voice for the user's selected language. Speech is synthesized locally; the developer does not receive the text.
```

### unlimitedStorage

```
Cache downloaded High Quality Piper voice model binaries in IndexedDB after the user explicitly chooses to download a voice package. Only verified model files are stored on-device for offline neural speech synthesis.
```

### storage

```
Store speech preferences, optional Legacy Helper pairing token, optional Premium license key, voice download metadata, four local reliability counters, and session-only page-monitor mode/interval by numeric tab ID. No monitored URL or page text is stored. No analytics; counters are not transmitted.
```

### contextMenus

```
Add two explicit user commands on regular webpages: "Read selected text" for highlighted text and "Monitor page updates" for the current tab. Neither command runs until the user chooses it.
```

### activeTab

```
Grant temporary access only to the tab where the user explicitly chooses "Read selected text" or "Monitor page updates". This avoids persistent access to all websites. Access is used to show the reader/monitor panel and to process the selected or visible text locally; page content and URLs are not sent to the developer.
```

### scripting

```
Inject the packaged reader/monitor JavaScript and CSS into the active tab only after the user invokes a context-menu command. The injected panel provides playback controls, word progress, and opt-in page-change notifications or refresh. No remote code is injected.
```

### offscreen

```
Run bundled ONNX Runtime Web (WebAssembly) and play generated audio in a Manifest V3 offscreen document for Local Neural speech synthesis.
```

---

## Крок 7 — Сертифікації Limited Use (внизу сторінки)

Три чекбокси на кшталт:

- Дотримання політики даних Chrome Web Store
- Limited Use requirements
- (третій подібний пункт)

**Позначте всі три.**

---

## Крок 8 — Зберегти і подати

1. **«Зберегти чернетку»** / Save draft
2. Перевірте, що немає **червоної** помилки про манифести
3. **«Надіслати на розгляд»** / Submit for review

---

## Швидка карта: де що в меню

```
Developer Dashboard
└── Ваше розширення (AI Neural Reader)
    ├── Пакет          → завантажити ZIP
    ├── Конфіденційність → ВСІ кроки 1–7 вище
    ├── Магазин / Store listing → назва, опис, скріншоти (окремо)
    └── Опублікувати / Submit
```

---

## Файли для копіювання текстів

| Файл | Як відкрити |
|------|-------------|
| `CHROME-WEB-STORE-PRIVACY.txt` | Ctrl+P → `CHROME` |
| `CWS-PRIVACY-UKRAINIAN-GUIDE.md` | цей файл |
| `CWS-PRIVACY-FORM.md` | Ctrl+P → `CWS-PRIVACY` |
