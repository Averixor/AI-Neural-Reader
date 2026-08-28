# AI Neural Reader 2.0.0 — Architecture

Canonical technical specification for the Zero Setup product line.

## Product lines

| Line | Directory | Role |
|------|-----------|------|
| Legacy / Advanced | `extension-1.1.4/` | Stable helper-centric release. **Do not modify** for 2.x work. |
| Zero Setup | `extension-2.0.0/` | Primary development. Helper is never mandatory. |

Manifest versioning: `2.0.0 → 2.0.1 → …` without `-alpha/-beta/-rc`. Internal milestones live only in git/docs (`system-tts-milestone`, `local-neural-prototype`, …).

## Vision

On a clean Chrome profile, **without helper and without terminal**, the user presses 🔊 on a supported chat and hears speech. Pause, resume, and stop work through one control contract.

## Non-goals (2.0.0 scope)

- Mandatory helper install or pairing for default playback.
- Bundling WASM/models in the first system-TTS milestone PR.
- Web Speech `speechSynthesis` as a release guarantee (opportunistic dev only).
- Premium gating Zero Setup speech when a system voice exists for that language.

## Platform reality: `chrome.tts`

Chrome documents **native** system TTS for **Windows, macOS, and ChromeOS**. Linux is not in that list; speech there may appear only with a separate TTS engine extension or other implementation.

**Consequence:**

- Phase 1 (`chrome.tts`) is a required milestone, **not** the sole Store gate on Linux.
- Local Neural UA/RU is **mandatory pre-release** for Store `2.0.0`.
- Store `2.0.0` ships only after Phase 4 cross-platform smoke.

## Release gate (Store 2.0.0)

User scenario on every supported desktop platform:

```text
fresh Chrome profile
→ install extension
→ do not install helper
→ open supported chat
→ press 🔊
→ hear speech
→ pause
→ resume
→ stop
```

| Platform | Primary path | Fallback without helper |
|----------|--------------|-------------------------|
| Windows / macOS / ChromeOS | System TTS — often instant | Local Neural when preferred/ready |
| Linux | Local Neural when no system voice | System TTS if voice exists; else model prep UI |

Helper is **never** required on the default path.

### Phase acceptance gates

**Phase 1:** Helper is absent or disabled. User path 🔊 does **not** call setup/helper gate before attempting System TTS.

**Phase 3:** Linux on clean Chrome without helper can speak UK/RU via Local Neural — real `text → inference → audio → offscreen → sound`, not merely “model downloaded”.

**Phase 4 / Store:** Full user scenario above on each desktop platform.

## First launch (speed UX)

```text
System TTS available?
    → speak immediately

parallel:
    prepare Local Neural (UA/RU)
    → when ready, become preferred backend
```

## Fallback chain (2.0.0)

```text
Local Neural ready?
    ↓ yes → Local Neural
    ↓ no
System TTS voice available?
    ↓ yes → System TTS
    ↓ no
Legacy Helper explicitly enabled AND paired?
    ↓ yes → Legacy Helper
    ↓ no → Error / model preparation UI
```

Legacy Helper (Phase 2+) requires explicit Advanced enable + pairing.

## Core architecture

```text
content.js / shared.js     UI, chunking, Auto Read (unchanged layer)
        ↓
speak(text, opts)          unified entry
        ↓
backend-manager.js         backend selection (Phase 2+)
        ↓
├── local-neural.js        WASM inference → offscreen (Phase 3)
├── system-tts.js          chrome.tts (Phase 1)
└── legacy-helper.js       loopback synthesize → offscreen (Advanced)
        ↓
playback-session.js        unified pause / resume / stop / status
        ↓
chrome.tts API             system backend
offscreen.js               buffer backends
```

System and buffer playback stay **different mechanisms**. Only the **control contract** is unified.

## Playback contract

- `speak(text, opts) → { sessionId, backend }`
- `pause(sessionId)` / `resume(sessionId)` / `stop(sessionId)` / `status(sessionId)`

Statuses: `playing`, `paused`, `ended`, `cancelled`, `error`.

### System TTS rules

- Status via **events** (`start`, `end`, `pause`, `resume`, `interrupted`, `cancelled`, `error`). Background holds session state and notifies content.
- **Polling** is safety fallback only (not all voices emit all events).
- `chrome.tts.pause/resume/stop` are **global** to the engine → **one active system-TTS session** at a time.
- Starting a new system utterance **must** explicitly finish/mark the previous session `interrupted` so multi-tab UI does not fight over state.

### Buffer backend rules (Local Neural, Legacy Helper)

- Synthesis and playback stay close to **offscreen** (or dedicated worker).
- Pass **sessionId and status** between components — **not** multi-megabyte PCM/dataUrl through `chrome.runtime.sendMessage`.
- Existing offscreen audio path from 1.1.4 is reused.

## Local Neural (Phase 3)

- UK + RU in-extension via WASM/ONNX + phonemizer.
- First prototype: **bundled models** (simpler Store/privacy than post-install download).
- Post-install model download is a separate Store/privacy decision: models = data; runtime/WASM/phonemizer = packaged extension code.

## Permissions

- `"tts"` — **required** in manifest from Phase 0 (Chrome cannot request it later as optional).
- `"offscreen"`, `"storage"`, `"contextMenus"` — unchanged.
- `host_permissions` for `127.0.0.1:8765` — Legacy Advanced only.

## Premium (2.0 transition)

Premium must **not** block Zero Setup when a system voice exists for EN/DE/FR/PL. Monetization adapts after core 2.0 architecture works.

## Privacy summary

| Backend | Data leaves device? |
|---------|---------------------|
| System TTS | OS-local synthesis |
| Local Neural | Extension-local inference |
| Legacy Helper | Optional loopback; Microsoft only with explicit online consent |

## Roadmap

| Phase | Milestone | Store gate? |
|-------|-----------|-------------|
| 0 | `ARCHITECTURE-2.0.0.md`, `extension-2.0.0/` scaffold, build/check | No |
| 1 | System TTS, playback-session, remove hard helper gate | Milestone only |
| 2 | backend-manager, Legacy Advanced toggle | No |
| 3 | Local Neural UA/RU | **Required before Store** |
| 4 | Cross-platform smoke | **Then Store 2.0.0** |

Do **not** mix Phase 1 (system TTS) and Phase 3 (WASM) in one PR.

## SemVer

| Manifest | When |
|----------|------|
| 2.0.0 | Store Zero Setup (Phase 4 passed) |
| 2.0.x | Patch |
| 2.1.0 | Compatible feature |
| 3.0.0 | Next major architecture |

## Implementation addendum (shipped in 2.0.0 tree)

Bundled Local Neural assets in [`extension-2.0.0/neural/`](extension-2.0.0/neural/):

| Language | Piper model | Input | Phonemizer |
|----------|-------------|-------|------------|
| Ukrainian | `uk_UA-ukrainian_tts-medium` | Direct text (3 speakers) | Built into model |
| Russian | `ru_RU-denis-medium` | Phonemes | MIT [`ru-g2p.js`](extension-2.0.0/neural/runtime/ru-g2p.js) (no GPL eSpeak bundle) |

Runtime: ONNX Runtime Web 1.18 (`ort.wasm.min.js` + `ort-wasm-simd.wasm`), inference in offscreen document via [`piper-engine.js`](extension-2.0.0/neural/piper-engine.js). Audio stays in offscreen (`Blob` + `Audio`); only session IDs and status cross the messaging boundary.

Package size class: ~127 MB Store ZIP (bundled models + runtime; under 2 GB Store limit). Asset hashes: [`neural/ASSETS.sha256`](extension-2.0.0/neural/ASSETS.sha256).

Verified checks: `node tools/tts-contract-check.mjs`, `node tools/release-check.mjs`; optional `node tools/neural-smoke.mjs` with Playwright Chromium.
