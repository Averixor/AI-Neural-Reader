# AI Neural Reader 2.0.0 — Zero Setup smoke checklist

Manual verification before Store submit (`2.0.0`). Run on **each** supported desktop platform.

## Preconditions

- Fresh Chrome profile (or reset extension storage).
- **Do not** install Legacy Helper.
- **Do not** open terminal / run install scripts.
- Load unpacked `extension-2.0.0/` or install dev ZIP.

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

Both must PASS before Store upload.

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

- UK: `uk_UA-ukrainian_tts-medium`, 22050 Hz, controls OK
- RU: `ru_RU-denis-medium`, 22050 Hz, controls OK
- No `dataUrl` in runtime messages

Prerequisite: `npm install --no-save playwright && npx playwright install chromium` (optional; not bundled in repo).

**Manual chat scenario** (fresh profile, no helper, ChatGPT 🔊):

| Platform | 🔊 speech | pause | resume | stop | Notes |
|----------|-----------|-------|--------|------|-------|
| Windows | pending | pending | pending | pending | Owner verify before Store |
| macOS | pending | pending | pending | pending | Owner verify before Store |
| ChromeOS | pending | pending | pending | pending | Owner verify before Store |
| Linux | pending | pending | pending | pending | Local Neural automated PASS (`neural-smoke`); full chat UI pending owner |

Phase 1–3 automated contract checks: `node tools/tts-contract-check.mjs` — PASS.

- [x] Phase 3 ONNX path verified (neural-smoke UK/RU)
- [ ] Phase 4 full chat UI on all four platforms (owner gate before Store submit)

## Phase 1 milestone (System TTS)

- [ ] Helper absent or disabled.
- [ ] 🔊 does **not** open setup/helper gate before System TTS attempt.
- [ ] Win/macOS/Cros: speech via system voice when available.
- [ ] Pause/resume/stop work for system session.

## Phase 3 milestone (Local Neural)

- [ ] Linux clean Chrome, no helper: UK/RU speech via Local Neural.
- [ ] Real path: `text → inference → audio → offscreen → sound` (not just model download UI).

## Advanced (optional)

- [ ] Legacy Helper explicitly enabled + paired still works.
- [ ] Default path unaffected when Advanced disabled.

## Auto Read sample

- [ ] Enable Auto Read in Settings.
- [ ] New assistant message triggers speech without helper gate.

## Settings

- [ ] Status shows **Ready** when System TTS voices exist.
- [ ] Helper install UI only under Advanced section.

## Build verification

```bash
sh tools/build-release.sh
node tools/release-check.mjs
```

Both must PASS before Store upload.
