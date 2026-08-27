# Technical preflight — AI Neural Reader 1.1.2
<!-- cspell:ignore согласен Давайте начнем меня есть вопрос Проверка завершена успешно знаю точного ответа Можешь помочь -->

**Checked:** 27 August 2026

**Result:** 1.1.2 is a complete Store-ready release. Deterministic gates pass. Connection status distinguishes unreachable / unpaired / unauthorized / connected. The remaining items are owner-only Chrome Web Store clicks, not missing product work.

## Package integrity — PASS

- Manifest V3 parses as JSON; version `1.1.2`; minimum Chrome version `116`; default locale `en`.
- `manifest.json` is at the root of `AI-Neural-Reader-1.1.2-Chrome-Web-Store.zip`.
- The Store ZIP contains only extension runtime files, four icons and seven `_locales` folders.
- No Python, `__pycache__`, systemd unit, installer shell script, README, helper service or `config.template.js` is present.
- The installed private helper token does not occur in the public package.
- ZIP integrity test passes.
- Store ZIP was extracted and compared byte-for-byte with `extension-1.1.2`.
- Store ZIP SHA-256: `d8d7939d0c6fc99a9bccd5e7b718b897ced7715b2fb5fd347cd0d458939bb81e`.
- Store ZIP build forces `TZ=UTC` so DOS timestamps are timezone-independent (`1980 Jan 1 00:00:00`).

## Code and permissions — PASS

- All six packaged JavaScript files pass `node --check`.
- All seven locale message files parse as JSON.
- The exact Store ZIP loaded as an unpacked extension in a fresh Chromium 151 profile: its Manifest V3 service worker registered, the options page opened with all 7 languages and 14 Neural voices, and DevTools reported no runtime exceptions or error-level page logs.
- `chrome.runtime.getContexts()` is guarded by `minimum_chrome_version: 116`, matching the API's first supported Chrome version.
- Context-menu setup uses the callback form of `removeAll()` and runs only from `runtime.onInstalled`; a delayed-callback harness verified that `create()` cannot race ahead on Chrome 116–122.
- Requested permissions remain `storage`, `contextMenus` and `offscreen`; no `tabs`, `<all_urls>` or broad web host permission was added.
- Host permission is limited to `http://127.0.0.1:8765/*`; content scripts remain limited to the declared AI-chat URLs.
- Runtime messaging converts stale extension-context and unavailable-helper failures into actionable user messages.
- Settings connection status distinguishes `unreachable`, `unpaired`, `unauthorized` and `connected` via `AI_NTTS_CONNECTION_STATUS`.
- Pairing no longer sends the raw token through `chrome.runtime` messages; Settings writes the candidate to `chrome.storage.local` and confirms via `AI_NTTS_CONNECTION_STATUS`.
- Site profiles now include generic selector fallbacks, prune nested matches and retain `data-ai-ntts-bound` duplicate protection.

## Playback and streaming — PASS with live-browser follow-up

- Playback uses a unique `playbackId`; starting audio from another tab marks the previous job cancelled without letting the previous tab stop the new audio.
- Active audio payload and pause position are held temporarily in `chrome.storage.session`. Resume recreates the offscreen document and starts at the saved position if Chrome closed it after 30 seconds of silence.
- A deterministic background harness passed: A playing → B interrupts A → B pauses at 12.5 s → offscreen disappears → B resumes at 12.5 s → B ends.
- A separate offscreen harness passed play, seek, pause, resume and ended-event routing.
- The offscreen player now accepts a missing legacy `playbackId`, creates a UUID and returns it. A VM harness reproduced the old 1.0.8-background/new-1.0.9-offscreen message and passed without `playback id is missing`.
- Auto Read flushes after 1.7 seconds of inactivity but no longer marks the response permanently finished or disconnects immediately; later DOM mutations resume reading. Idle observers are cleaned after ten minutes.

## Text and language handling — PASS

- The six reported Russian failures (`Да, я согласен…`, `Давайте начнем…`, `У меня есть вопрос`, `Проверка завершена успешно`, `Я не знаю точного ответа`, `Можешь помочь мне`) and matching Ukrainian controls were tested against both `shared.js` and the helper detector; all passed.
- A 2,501-character unbroken token split into `1000 + 1000 + 501`; every chunk respected the requested maximum.
- Invalid numeric volume falls back to `1` instead of becoming `NaN`.
- Context-menu text now shares the same link, code and Markdown cleanup rules as message playback.
- Pitch is labelled in Hz for Edge voices; the UI states that Piper uses the model's natural pitch.

## Privacy and diagnostics — PASS with publication dependency

- The Store build contains no per-event product analytics, timestamps, AI-site categories, page metadata or voice-choice history.
- Upgrade initialization removes the legacy `analytics` and `localUsageCounters` keys from 1.0.8.
- Only four aggregate reliability totals are retained: requests, successes, failures and cache hits. There are no backend-specific counters.
- The token-protected helper `/stats` response was checked against the exact same four-key allowlist; an unauthenticated request returned HTTP 401.
- New helper journal entries were checked after real synthesis and contain no per-request language, voice, backend or text-length fields.
- The bilingual privacy-policy draft discloses local processing, temporary session audio state, and the text plus voice/rate/volume/pitch sent to Microsoft after explicit online consent. It includes the Chrome Web Store Limited Use statement.
- The configured public policy URL `https://gist.github.com/Averixor/d717a1c12697f0506eed31c7f14edc66` returns HTTPS 200; raw SHA-256 is `349100febdf93cc0398c153c4e66d594b74b40814a2ae696c0f0af074446b966` and matches `PRIVACY-POLICY.md` exactly.
- The developer contact is `averixor@outlook.com`.

## Helper 1.1.0 — PASS on this laptop

- `ai-tts-helper.service` is active and `/health` reports version `1.1.0`.
- `/stats` is loopback-only and token-protected; an unauthenticated request returns HTTP 401.
- The extension aborts a helper fetch after 25 seconds. The helper enforces a configurable request deadline clamped to 5–24 seconds and is configured to 22 seconds on this laptop. Edge synthesis timeout is clamped to 5–18 seconds (default 12) instead of a hard 7-second cap that aborted working Neural requests. A wrong-length pairing token returns HTTP 401 rather than 500. A slow-synthesis regression returned HTTP 504 after 5.01 seconds in the minimum-bound test.
- Piper subprocess cancellation kills and awaits the child before propagating `CancelledError`.
- An `auto` request no longer reuses or stores a Piper fallback in a way that masks a recovered Edge backend.
- Edge supports two allowed voices for each of 7 languages: Ukrainian, Russian, English, Spanish, German, French and Polish. Piper remains model-dependent and is configured for Ukrainian and Russian on this laptop.
- Real synthesis produced readable audio for Ukrainian and Russian through both Edge and Piper:
  - Edge Ukrainian: MP3, 31,536 bytes, 5.256 s;
  - Edge Russian: MP3, 31,968 bytes, 5.328 s;
  - Piper Ukrainian: PCM WAV, 205,868 bytes, 4.667 s;
  - Piper Russian: PCM WAV, 165,932 bytes, 3.762 s.
- After adding the five languages, a fresh authenticated helper run produced Edge MP3 for all seven: UK 5.280 s, RU 5.832 s, EN 4.272 s, ES 5.208 s, DE 5.736 s, FR 5.064 s and PL 4.872 s.

## Public helper package — PASS

- `AI-Neural-Reader-Helper-1.1.0.tar.gz` contains only the helper source, pinned requirements, config example, installer, reversible uninstaller and third-party notices.
- Helper archive SHA-256: `e4f41b8535e2c4a38ad2183ef249bc69103fbcff8241ed0750dd19aadd3f3327`.
- The installer uses user-owned XDG paths, generates a 64-hex pairing token (preserved on re-run), creates a hardened user systemd unit and never requests root access.
- Re-run does `systemctl --user enable` plus `restart` so an already-running helper process loads the newly installed files, then reports whether the pairing token was created or preserved and prints `Token file: ~/.config/ai-tts-helper/token`.
- Public installer/support Gist `https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d` is synced to this tree's `MANIFEST.sha256`.
- Ukrainian `tetiana-high` and Russian `irina-medium` Piper models are downloaded from `rhasspy/piper-voices` and accepted only after their pinned SHA-256 values match.
- The public HTTPS bootstrap downloaded every companion file, verified `MANIFEST.sha256`, installed into isolated XDG paths, exposed 14 authenticated voices and preserved an installed uninstaller.
- Public installer/support URL: `https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d` (HTTPS 200).
- An isolated online-only installation started on a separate port; a wrong token returned 401, authenticated `/voices` returned 14 voices, and a retry produced English Edge MP3 (21,744 bytes).
- A separate isolated default installation downloaded both Piper models, verified their hashes, and produced Ukrainian WAV (175,148 bytes) and Russian WAV (154,668 bytes).

## Marketing assets — PASS

- Seven localized listing files, 35 localized screenshots and five distinct language-neutral global screenshots are present; all 40 PNG files are opaque 1280×800.
- Localized screenshots `01` and `02` were regenerated for all seven locales: the copy no longer limits speech to Ukrainian/Russian, and the voice screen shows all seven languages with two real configured voices per language.
- Store icon is opaque 128×128; promo tiles are opaque 440×280 and 1400×560.
- English and Ukrainian 50-second videos and the 60-second Russian storyboard master remain included.
- `ffprobe` reports both the video and audio streams of the Russian master as exactly 60.000 seconds.
- English, Ukrainian and Russian subtitle files parse as WebVTT; the English and Ukrainian files now include the `WEBVTT` header and dot-separated timestamps.

## Dashboard draft — READY for owner upload

- Rebuild the Store listing package from this tree: `AI-Neural-Reader-1.1.2-Chrome-Web-Store.zip` (SHA-256 `d8d7939d0c6fc99a9bccd5e7b718b897ced7715b2fb5fd347cd0d458939bb81e`). This ZIP includes the Ukrainian in-page overlay. Replace the previously uploaded 1.1.1 draft ZIP before Submit.
- All seven localized descriptions exactly match `listings/*.md`. Each locale has five localized screenshots, and the separate global fallback has five distinct language-neutral screenshots.
- The public helper/support URL and privacy policy gist are current. After replacing the ZIP, Dashboard should still show `Submit for review`.

## Owner-only publication steps

These cannot be finished from the repo. They are the last human actions:

1. Upload `AI-Neural-Reader-1.1.2-Chrome-Web-Store.zip` to the Chrome Web Store draft (replace the previous published 1.1.1 package).
2. Optionally upload a promo video to YouTube and paste the URL; video is not a required Store field.
3. In a clean Chrome profile, load the Store ZIP, pair the helper, then smoke real chat pages: 35-second pause/resume, cross-tab interruption, Claude streaming with a pause longer than 1.7 seconds, and a stopped-helper error toast.
4. Review the light/dark Store listing preview, then Submit for review from the owner's developer account.
