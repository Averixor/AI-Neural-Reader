# Chrome Web Store — Privacy tab (2.0.0)

> **Меню українською?** Покрокова інструкція: **`CWS-PRIVACY-UKRAINIAN-GUIDE.md`** (Ctrl+P → `UKRAINIAN`).  
> **Тексти для copy-paste:** **`CHROME-WEB-STORE-PRIVACY.txt`** (Ctrl+P → `CHROME`) — без markdown-посилань.

Готові тексти для вкладки **Конфіденційність / Privacy practices** при подачі `AI-Neural-Reader-2.0.0-Chrome-Web-Store.zip`.

**Privacy policy URL (не змінювати):**  
`https://gist.github.com/Averixor/d717a1c12697f0506eed31c7f14edc66`

Синхронізація Gist з репо: `node tools/sync-privacy-gist.mjs`

---

## Дві різні проблеми — не плутати

| Проблема | Симптом | Як прибрати |
|----------|---------|-------------|
| **A. Декілька manifest.json у ZIP** | «У пакеті знайдено декілька файлів маніфесту» — завантаження **не вдається** | **Код/ZIP**, не форма конфіденційності. У ZIP має бути **один** `manifest.json` (кореневий MV3). Дескриптори голосів — `voice-packages/*/voice-package.json`. Перезібрати: `sh tools/build-release.sh`. |
| **B. Попередження host/site access** | Жовте/інформаційне попередження про доступ до AI-чатів, Hugging Face або loopback | **Тексти обґрунтування** нижче. Повністю «прибрати» попередження без зміни функцій і `manifest.json` **неможливо**. Це **не блокер** подачі, якщо justification точно описує кожну групу хостів. |

Перевірка ZIP перед upload:

```bash
unzip -Z1 AI-Neural-Reader-2.0.0-Chrome-Web-Store.zip | grep manifest.json
# Має бути ТІЛЬКИ: manifest.json
```

---

## Single purpose (English)

```
Help users follow changing web text: notify or refresh a user-selected active page when its visible content changes, and read user-selected or user-triggered assistant text aloud with on-device voices or an optional local helper.
```

---

## Remote code execution

**Answer:** **No**

**Justification (English, paste as-is):**

```
All code executed by the Chrome extension ships inside the extension package. The service worker, content scripts, options page, and offscreen document load only extension-local JavaScript (importScripts and <script src> from chrome-extension://). ONNX Runtime Web and Piper inference run from bundled files; CSP allows wasm-unsafe-eval only for that packaged WebAssembly. The optional Legacy Helper is a separately installed localhost companion; Chrome never loads or evaluates its code as extension code.

Network access to huggingface.co and cdn-lfs*.huggingface.co downloads fixed Piper voice model binaries (.onnx and .json) after the user chooses a High Quality voice. Each file is SHA-256 verified against a packaged voice-package.json descriptor and stored locally in IndexedDB for on-device inference. These downloads are static model data, not JavaScript or other remotely executed code. The extension does not use eval(), new Function(), or remote <script> tags.
```

---

## Data usage — checkboxes

**Check only:** **Website content**

**Do NOT check:** PII, Authentication information, Personal communications (separate), Web history, User activity, Location, Health, Financial.

| Field | Value |
|-------|-------|
| Required for core functionality | **Yes** |
| Ephemeral / not retained by developer | **Yes** (speech text is processed for playback only) |
| Sold to third parties | **No** |
| Used for unrelated purposes | **No** |
| Used for creditworthiness | **No** |

**Certifications at bottom:** check all three **Limited Use** boxes.

**Website content — what it is:** text from AI chat DOM, text explicitly selected for speech on a regular webpage, and visible text inspected locally while the user enables the per-tab Page Update Monitor. The monitor keeps only a temporary fingerprint, never the page text or URL. Processing starts only after the user invokes a command. Default 2.0.0 speech and all page monitoring stay on-device — **not sent to the developer**.

---

## Host permissions justification (English)

Paste for the host-permissions field (or per-host if the form splits them):

```
Supported AI chat pages (ChatGPT, Gemini, Claude, DeepSeek, Grok/X, Qwen, Perplexity, Poe, Mistral, and Groq) — Permanently declared host access is limited to these sites and is used to inject chat playback controls and access assistant-response text after the user presses play or enables Auto Read. Page URLs, titles, chat names, and unrelated page content are not collected or sent to the developer. Selected-text playback and Page Update Monitor on other sites use temporary activeTab access only after the user invokes the matching context-menu command.

http://127.0.0.1:8765/* — Connect only to the optional Legacy Helper that the user explicitly enables in Settings. Used for health checks, voice listing, speech synthesis, and aggregate stats on the user's own machine. Requires a pairing token stored in the Chrome profile. Not used in the default Zero Setup path.

https://huggingface.co/* and https://cdn-lfs*.huggingface.co/* — Download fixed, SHA-256-verified Piper ONNX voice model files when the user selects a High Quality voice that is not bundled. Files are cached locally in IndexedDB and used for on-device speech synthesis. No chat text or browsing data is sent to Hugging Face; only static model binaries are requested.
```

---

## Other permissions (if the form asks separately)

### `tts`

```
Use Chrome built-in system text-to-speech voices when the operating system provides a matching voice for the user's selected language. Speech is synthesized locally; the developer does not receive the text.
```

### `unlimitedStorage`

```
Cache downloaded High Quality Piper voice model binaries in IndexedDB after the user explicitly chooses to download a voice package. Only verified model files are stored on-device for offline neural speech synthesis.
```

### `storage`

```
Store speech preferences, optional Legacy Helper pairing token, optional Premium license key, voice download metadata, four local reliability counters, and session-only page-monitor mode/interval by numeric tab ID. No monitored URL or page text is stored. No analytics; counters are not transmitted.
```

### `contextMenus`

```
Add two explicit user commands on regular webpages: «Read selected text» for highlighted text and «Monitor page updates» for the current tab. Neither command runs until the user chooses it.
```

### `activeTab`

```
Grant temporary access only to the tab where the user explicitly chooses «Read selected text» or «Monitor page updates». This avoids persistent access to all websites. Access is used to show the reader/monitor panel and to process the selected or visible text locally; page content and URLs are not sent to the developer.
```

### `scripting`

```
Inject the packaged reader/monitor JavaScript and CSS into the active tab only after the user invokes a context-menu command. The injected panel provides playback controls, word progress, and opt-in page-change notifications or refresh. No remote code is injected.
```

### `offscreen`

```
Run bundled ONNX Runtime Web (WebAssembly) and play generated audio in a Manifest V3 offscreen document for Local Neural speech synthesis.
```

---

## Privacy policy sync checklist

Before **Submit for review**:

1. `sh tools/build-release.sh`
2. `node tools/voice-product-gate.mjs`
3. `node tools/release-check.mjs` → PASS
4. `node tools/sync-privacy-gist.mjs` (if `PRIVACY-POLICY.md` changed)
5. Upload **`AI-Neural-Reader-2.0.0-Chrome-Web-Store.zip`**
6. Fill Privacy tab using texts above
7. Save draft → verify preview → Submit

Current 2.0.0 ZIP SHA-256: see `CHECKSUMS.txt` (rebuild updates hash).
