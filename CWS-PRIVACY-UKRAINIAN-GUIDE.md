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

[https://gist.github.com/Averixor/d717a1c12697f0506eed31c7f14edc66](https://gist.github.com/Averixor/d717a1c12697f0506eed31c7f14edc66)

---

## Крок 2 — Одна мета (Single purpose)

Знайдіть поле **«Опис однієї мети»** / **Single purpose description**.

**Дії:**

1. Видаліть у полі **весь** попередній текст (якщо був).
2. Вставте **лише** абзац нижче — англійською, одним блоком, без українського перекладу і без маркерів.
3. **Не** вставляйте цей текст у поле **Website content** (Крок 4) — там інший, довший опис.

**Вставте англійською (CWS приймає English):**

```text
Help users follow changing web text: notify or refresh a user-selected active page when its visible content changes, and read user-selected or user-triggered assistant text aloud with on-device voices or an optional local helper.
```

Той самий текст — у `CHROME-WEB-STORE-PRIVACY.txt` (блок `--- SINGLE PURPOSE ---`).

---

## Крок 3 — Віддалений код (Remote code)

Питання на кшталт: **«Чи використовує розширення віддалений код?»**

Відповідь: **Ні / No**.

Якщо є поле **обґрунтування / justification** — вставте:

```text
All code executed by the Chrome extension ships inside the extension package. The service worker, content scripts, options page, and offscreen document load only extension-local JavaScript (importScripts and <script src> from chrome-extension://). ONNX Runtime Web and Piper inference run from bundled files; CSP allows wasm-unsafe-eval only for that packaged WebAssembly. The optional Legacy Helper is a separately installed localhost companion; Chrome never loads or evaluates its code as extension code.

Network access to huggingface.co and cdn-lfs*.huggingface.co downloads fixed Piper voice model binaries (.onnx and .json) after the user chooses a High Quality voice. Each file is SHA-256 verified against a packaged voice-package.json descriptor and stored locally in IndexedDB for on-device inference. These downloads are static model data, not JavaScript or other remotely executed code. The extension does not use eval(), new Function(), or remote <script> tags.
```

---

## Крок 4 — Які дані збираєте (Data usage)

Розділ **«Дані користувача»** / **User data** / **Data usage**.

### Що ПОЗНАЧИТИ (один пункт)

| Українською в формі (може трохи відрізнятися) | English in form |
| --------------------------------------------- | --------------- |
| **Вміст веб-сайту**                           | Website content |

### Що НЕ позначати

- Особиста інформація (PII)
- Дані автентифікації
- Особисті повідомлення (окремо)
- Історія переглядів
- Активність користувача
- Місцезнаходження
- Здоров'я
- Фінансові дані

### Підпитання про «Вміст веб-сайту»

| Питання (орієнтовний переклад)                                    | Відповідь     |
| ----------------------------------------------------------------- | ------------- |
| Потрібно для основної функції? / Required for core functionality? | **Так / Yes** |
| Ефемерні / не зберігаються розробником? / Ephemeral?              | **Так / Yes** |
| Продаються третім особам? / Sold?                                 | **Ні / No**   |
| Використовуються не за призначенням? / Unrelated purposes?        | **Ні / No**   |
| Для кредитного рейтингу? / Creditworthiness?                      | **Ні / No**   |

**Що це означає простими словами:** розширення читає текст відповіді AI або явно виділений текст **лише після вашої команди**. Якщо ви окремо вмикаєте монітор поточної вкладки, видимий текст порівнюється локально; зберігається тільки тимчасовий відбиток. Текст, URL і відбиток **не надсилаються розробнику**.

---

## Крок 5 — Обґрунтування дозволів хоста (Host permissions)

Жовте **попередження** тут може лишитися — це нормально. Головне — **заповнити текст**.

**Ліміт поля CWS: 1000 символів.** Повна версія (три абзаци) не вміщається (~1082). Вставте **COMPACT** нижче (682 символи).

Знайдіть поле **«Обґрунтування дозволів хоста»** або окремі поля для кожного хоста.

**Вставте цілком (plain text, без посилань):**

```text
Supported AI chat pages (ChatGPT, Gemini, Claude, DeepSeek, Grok/X, Qwen, Perplexity, Poe, Mistral, Groq): inject playback UI and access assistant-response text only after play or Auto Read. No URLs, titles, or unrelated content collected. Selected-text and Page Update Monitor on other sites use activeTab after a context-menu command.
http://127.0.0.1:8765/* — Legacy Helper for Advanced mode (opt-in + 6-character Helper token): local health, voices, synthesis, stats. Not used in Zero Setup.
https://huggingface.co/* and https://cdn-lfs*.huggingface.co/* — Download SHA-256-verified Piper ONNX models for unbundled High-Quality voices; cache in IndexedDB. No text, history, or identifiers sent.
```

**Важливо:** не копіюйте з чату Cursor — там URL перетворюються на клікабельні посилання. Копіюйте з файлу `CHROME-WEB-STORE-PRIVACY.txt` у проєкті.

---

## Крок 6 — Інші дозволи (якщо форма питає окремо)

Якщо для кожного дозволу є своє поле «Навіщо потрібен?»:

### tts

Use Chrome built-in system text-to-speech voices when the operating system provides a matching voice for the user's selected language. Speech is synthesized locally; the developer does not receive the text.

### unlimitedStorage

```text
Cache downloaded High Quality Piper voice model binaries in IndexedDB after the user explicitly chooses to download a voice package. Only verified model files are stored on-device for offline neural speech synthesis.
```

### storage

Store speech preferences, optional Legacy Helper 6-character pairing code, optional 6-character Premium code, voice download metadata, four local reliability counters, and session-only page-monitor mode/interval by numeric tab ID. No monitored URL or page text is stored. No analytics; counters are not transmitted.

### contextMenus

```text
Add two explicit user commands on regular webpages: "Read selected text" for highlighted text and "Monitor page updates" for the current tab. Neither command runs until the user chooses it.
```

### activeTab

```text
Grant temporary access only to the tab where the user explicitly chooses "Read selected text" or "Monitor page updates". This avoids persistent access to all websites. Access is used to show the reader/monitor panel and to process the selected or visible text locally; page content and URLs are not sent to the developer.
```

### scripting

```text
Inject the packaged reader/monitor JavaScript and CSS into the active tab only after the user invokes a context-menu command. The injected panel provides playback controls, word progress, and opt-in page-change notifications or refresh. No remote code is injected.
```

### offscreen

```text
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

```text
Developer Dashboard
└── Ваше розширення (AI Neural Reader)
    ├── Пакет          → завантажити ZIP
    ├── Конфіденційність → ВСІ кроки 1–7 вище
    ├── Магазин / Store listing → назва, опис, скріншоти (окремо)
    └── Опублікувати / Submit
```

---

## Файли для копіювання текстів

| Файл                             | Як відкрити            |
| -------------------------------- | ---------------------- |
| `CHROME-WEB-STORE-PRIVACY.txt`   | Ctrl+P → `CHROME`      |
| `CWS-PRIVACY-UKRAINIAN-GUIDE.md` | цей файл               |
| `CWS-PRIVACY-FORM.md`            | Ctrl+P → `CWS-PRIVACY` |
