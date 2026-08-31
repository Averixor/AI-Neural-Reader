# AI Neural Reader 2.0.0 — Zero Setup smoke checklist

Manual verification before Store submit (`2.0.0`). Run on **each** supported desktop platform.

## Preconditions

- Fresh Chrome profile (or reset extension storage).
- **Do not** install Legacy Helper.
- **Do not** open terminal / run install scripts.
- Load unpacked `extension-2.0.0/` or install dev ZIP.

## Voice architecture (2.0 canon)

- **14 independent voices:** 7 languages × Female/Male — each with its own `voiceId` and `packageId` (see `extension-2.0.0/voice-catalog.js`).
- Settings UI: localized gender choice only — no Piper/ONNX names; each option shows `Ready` or `Download N MB`.
- Store ZIP includes runtime + RU ♀ bootstrap only; other HQ packages download on first select/use.
- Product gate: `node tools/voice-product-gate.mjs` must PASS before calling the 14-voice release complete.

## Backend selection (2.0 canon)

Smoke records the **actual** backend used — not a platform-specific expectation:

```text
Local Neural ready → Local Neural
else System TTS available → System TTS
else Legacy Helper, only if Advanced + paired
else preparation / error UI
```

Examples that are all **PASS**:

- Windows: Local Neural on first 🔊 (bundled UK/RU ready).
- Windows: System TTS first, Local Neural after models warm up.
- Linux: Local Neural even when `chrome.tts` has no matching voice.

**FAIL** examples: setup/helper gate before any backend attempt; no speech; pause/resume/stop broken; unexpected terminal/install prompt.

## Selected text and page monitor

- On a regular `https://` webpage, select text → right-click → **Read selected text**. Confirm the floating player appears with Pause, Stop, volume, speed, overall progress, and a highlighted current word.
- Pause and resume during System TTS; stop during Local Neural playback. Confirm no `onMessage` exception appears after reloading the extension.
- Right-click an unselected part of a regular page → **Monitor page updates**. In prompt mode, add/wait for new page content and confirm the refresh question appears.
- Switch the monitor to Auto-refresh. Confirm it refreshes only that tab and falls back to a prompt when a non-empty input, textarea, or editable field is present.
- Reload the extension while a supported AI chat tab is open. Confirm the in-page update banner offers **Refresh now** instead of silently breaking the old content script.
- Confirm `chrome://` and Chrome Web Store pages fail safely (Chrome blocks extension injection there).

## Core scenario (Phase 4 gate)

On every platform:

```text
fresh Chrome profile
→ install extension
→ do not install helper
→ open supported chat (e.g. ChatGPT)
→ press 🔊
→ hear speech
→ pause
→ resume
→ stop
```

**Store gate (critical):**

> Clean Chrome + extension installed + no Helper + no terminal → press 🔊 → hear normal speech; pause / resume / stop work.

Record which backend actually ran (`local-neural` or `system-tts`). Either is PASS if speech and controls work.

## Per-OS verification card

Copy one block per platform and fill in after manual run:

```text
OS:
Chrome version:
Fresh profile: YES
Legacy Helper installed: NO

Install: PASS/FAIL
Settings = Ready: PASS/FAIL

🔊 speech: PASS/FAIL
Backend actually used: local-neural / system-tts
Pause: PASS/FAIL
Resume: PASS/FAIL
Stop: PASS/FAIL

Auto Read: PASS/FAIL
Unexpected setup/helper prompt: YES/NO

Result: PASS/FAIL
Notes:
```

## Optional automated smoke (Local Neural)

Not part of `release-check` (requires Playwright). Run on a machine with Chromium available:

```bash
npx playwright install chromium
node tools/neural-smoke.mjs
```

Expect: UK/RU `local-neural`, 22050 Hz WAV, controls `playing → paused → playing → cancelled`, no `dataUrl` in runtime messages.

Use Playwright’s bundled Chromium if system Chrome blocks `--load-extension` in automated runs (`tools/neural-smoke.mjs` defaults to it).

## Phase 4 results log

**Automated (Linux dev host, 2026-08-28):** `node tools/neural-smoke.mjs` — **PASS**

- UK: `uk-UA-PolinaNeural` → bootstrap `uk_UA-ukrainian_tts-medium`, 22050 Hz, controls OK
- RU: `ru-RU-DariyaNeural` → bootstrap `ru_RU-irina-medium`, 22050 Hz, controls OK
- No `dataUrl` in runtime messages

Prerequisite: `npm install --no-save playwright && npx playwright install chromium` (optional; not bundled in repo).

**Manual chat scenario** (fresh profile, no helper, ChatGPT 🔊):

| Platform | Result | Backend | 🔊 | pause | resume | stop | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Windows | pending | — | pending | pending | pending | pending | Owner verify before Store |
| macOS | pending | — | pending | pending | pending | pending | Owner verify before Store |
| ChromeOS | pending | — | pending | pending | pending | pending | Owner verify before Store |
| Linux | pending | — | pending | pending | pending | pending | `neural-smoke` PASS; full chat UI pending owner |

Phase 1–3 automated contract checks: `node tools/tts-contract-check.mjs` — PASS.

- [x] Phase 3 ONNX path verified (neural-smoke UK/RU)
- [ ] Phase 4 full chat UI on all four platforms (owner gate before Store submit)

## Phase 1 milestone (Zero Setup path)

- [ ] Helper absent or disabled.
- [ ] 🔊 does **not** open setup/helper gate before backend attempt.
- [ ] Speech heard via Local Neural and/or System TTS (record actual backend).
- [ ] Pause/resume/stop work for the active session.

## Phase 3 milestone (Local Neural)

- [ ] UK/RU speech via Local Neural when bundled models are ready (any platform).
- [ ] Real path: `text → inference → audio → offscreen → sound` (not just model download UI).
- [ ] Linux: missing `chrome.tts` voice is **not** a FAIL if Local Neural works.

## Advanced (optional)

- [ ] Legacy Helper explicitly enabled + paired still works.
- [ ] Default path unaffected when Advanced disabled.

## Auto Read sample

- [ ] Enable Auto Read in Settings.
- [ ] New assistant message triggers speech without helper gate.

## Settings

- [ ] Status shows **Ready** when extension can speak (Local Neural and/or System TTS).
- [ ] Helper install UI only under Advanced section.

## After four platform PASS

1. Fill verification cards and table above.
2. Rebuild and verify:

```bash
sh tools/build-release.sh
node tools/release-check.mjs
```

1. Confirm final SHA-256 in `CHECKSUMS.txt` (and docs if hash changed).
2. Upload `AI-Neural-Reader-2.0.0-Chrome-Web-Store.zip` per [UPLOAD-MAP.md](UPLOAD-MAP.md).

Both build steps must PASS before Store upload.
