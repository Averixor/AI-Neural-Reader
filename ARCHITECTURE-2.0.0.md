# AI Neural Reader 2.0.0 — Architecture

Canonical technical specification for the Zero Setup product line.

## Product lines

| Line | Directory | Role |
| --- | --- | --- |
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
| --- | --- | --- |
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
Legacy Helper explicitly enabled AND paired AND connected?
    ↓ yes → Legacy Helper
    ↓ no
Local Neural packaged or preparing (UA/RU, not error)?
    ↓ yes → Local Neural (prepare on first use / prep UI)
    ↓ no → Error / model preparation UI
```

Legacy Helper (Advanced) requires explicit enable + pairing + successful health check. Pairing alone does **not** enable Legacy Helper or online consent.

### Local Neural model choice (target canon — 14 independent voices)

**Product rule:** 7 languages × 2 genders = **14 independent voice IDs**. Each voice maps to its own downloadable Piper package. This is **not** a multi-speaker “one model with switcher” product — UA female ≠ UA male as separate packages, same for RU/EN/ES/DE/FR/PL.

Canonical registry: [`extension-2.0.0/voice-catalog.js`](extension-2.0.0/voice-catalog.js).

| Language | Female voiceId (MS Neural ref) | Male voiceId (MS Neural ref) | packageId (female / male) |
| --- | --- | --- | --- |
| Ukrainian | `uk-UA-PolinaNeural` | `uk-UA-OstapNeural` | `uk-female-hq` / `uk-male-hq` |
| Russian | `ru-RU-DariyaNeural` | `ru-RU-DmitryNeural` | `ru-female-hq` / `ru-male-hq` |
| English | `en-US-JennyNeural` | `en-US-GuyNeural` | `en-female-hq` / `en-male-hq` |
| Spanish | `es-ES-ElviraNeural` | `es-ES-AlvaroNeural` | `es-female-hq` / `es-male-hq` |
| German | `de-DE-KatjaNeural` | `de-DE-ConradNeural` | `de-female-hq` / `de-male-hq` |
| French | `fr-FR-DeniseNeural` | `fr-FR-HenriNeural` | `fr-female-hq` / `fr-male-hq` |
| Polish | `pl-PL-ZofiaNeural` | `pl-PL-MarekNeural` | `pl-female-hq` / `pl-male-hq` |

**UI:** Settings show only localized **Female / Male** per language section — no technical model names. Each radio shows package state: `Ready` / `Download N MB`.

### Release gates

| Gate | Meaning | Command | Store target |
| --- | --- | --- | --- |
| **Zero Setup engine** | Install → 🔊 → speech (System TTS and/or bundled RU ♀) | `node tools/tts-contract-check.mjs` | Smoke engine |
| **14 Voice Product** | 14 independent locked packages + manifests + no multi-speaker reuse | `node tools/voice-product-gate.mjs` | **Required** for the 14-voice product release |

### Locked Piper targets (single-speaker packages)

Canonical locks: [`tools/voice-discovery/MODELS-LOCKED.md`](tools/voice-discovery/MODELS-LOCKED.md).

| voiceId | packageId | Piper modelId |
| --- | --- | --- |
| `uk-UA-PolinaNeural` | `uk-female-hq` | `uk_UA-tetiana-high` |
| `uk-UA-OstapNeural` | `uk-male-hq` | `uk_UA-mykyta-high` |
| `ru-RU-DariyaNeural` | `ru-female-hq` | `ru_RU-irina-medium` (also Store bootstrap) |
| `ru-RU-DmitryNeural` | `ru-male-hq` | `ru_RU-dmitri-medium` |
| `en-US-JennyNeural` | `en-female-hq` | `en_US-lessac-high` |
| `en-US-GuyNeural` | `en-male-hq` | `en_US-ryan-high` |
| `es-ES-ElviraNeural` | `es-female-hq` | `es_ES-mls_10246-low` |
| `es-ES-AlvaroNeural` | `es-male-hq` | `es_ES-davefx-medium` |
| `de-DE-KatjaNeural` | `de-female-hq` | `de_DE-kerstin-low` |
| `de-DE-ConradNeural` | `de-male-hq` | `de_DE-thorsten-high` |
| `fr-FR-DeniseNeural` | `fr-female-hq` | `fr_FR-siwis-medium` |
| `fr-FR-HenriNeural` | `fr-male-hq` | `fr_FR-tom-medium` |
| `pl-PL-ZofiaNeural` | `pl-female-hq` | `pl_PL-gosia-medium` |
| `pl-PL-MarekNeural` | `pl-male-hq` | `pl_PL-darkman-medium` |

**Store ZIP bootstrap:** only `ru_RU-irina-medium` (RU ♀). Multi-speaker `uk_UA-ukrainian_tts-medium` is **removed**. UA and all other HQ voices download on demand.

Bundling all 14 HQ models in the Store ZIP is **forbidden** (~1–1.5 GB).

### Post-install voice package download (canon)

```text
Install extension (Zero Setup: runtime + RU ♀ bootstrap)
    ↓
User opens Settings → picks language + Female/Male (voiceId stored)
    ↓
UI shows Download N MB → fetch voice-packages/{packageId}/voice-package.json
    ↓
Download ONNX + config from Hugging Face → SHA-256 verify → IndexedDB cache
    ↓
State Ready → offline Local Neural for that voiceId only
```

Example: user selects UA female + RU female + EN male → **3 packages**, not 14.

Implementation: [`voice-catalog.js`](extension-2.0.0/voice-catalog.js) (SSOT) + [`tts/voice-package-manager.js`](extension-2.0.0/tts/voice-package-manager.js). Product gate: [`tools/voice-product-gate.mjs`](tools/voice-product-gate.mjs).

### Legacy note (deprecated pattern)

Earlier docs / interim builds used multi-speaker `uk_UA-ukrainian_tts-medium` with a speaker switcher. That pattern is **forbidden** in the final catalog (contract-tested).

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

- Target: **14 independent voice packages** (see voice catalog); UK + RU bootstrap bundled for Zero Setup gate.
- First Store `2.0.0`: slim bootstrap (RU ♀) + System TTS; HQ packages via on-demand download (Phase 3b — **landed** in `voice-package-manager.js`; product gate required).
- Post-install model download: one package per `voiceId`, cached locally, user selects which to fetch.
- Runtime/WASM/phonemizer = packaged extension code; voice ONNX = downloadable data.

## Permissions

- `"tts"` — **required** in manifest from Phase 0 (Chrome cannot request it later as optional).
- `"offscreen"`, `"storage"`, `"contextMenus"`, `"activeTab"`, `"scripting"` — playback plus explicit per-tab reader/page-monitor injection; no persistent `<all_urls>` host access.
- `host_permissions` for `127.0.0.1:8765` — Legacy Advanced only.

## Premium (2.0 transition)

Premium must **not** block Zero Setup when a system voice exists for EN/DE/FR/PL. Monetization adapts after core 2.0 architecture works.

## Privacy summary

| Backend | Data leaves device? |
| --- | --- |
| System TTS | OS-local synthesis |
| Local Neural | Extension-local inference |
| Legacy Helper | Optional loopback; Microsoft only with explicit online consent |

## Roadmap

| Phase | Milestone | Store gate? |
| --- | --- | --- |
| 0 | `ARCHITECTURE-2.0.0.md`, `extension-2.0.0/` scaffold, build/check | No |
| 1 | System TTS, playback-session, remove hard helper gate | Milestone only |
| 2 | backend-manager, Legacy Advanced toggle | No |
| 3 | Local Neural UA/RU bootstrap + 14-voice catalog | **Required before Store** |
| 3b | On-demand HQ voice package download (14 packages) | Yes (product gate) |
| 4 | Cross-platform smoke | **Then Store 2.0.0** |

Do **not** mix Phase 1 (system TTS) and Phase 3 (WASM) in one PR.

## SemVer

| Manifest | When |
| --- | --- |
| 2.0.0 | Store Zero Setup (Phase 4 passed) |
| 2.0.x | Patch |
| 2.1.0 | Compatible feature |
| 3.0.0 | Next major architecture |

## Implementation addendum (shipped in 2.0.0 tree)

Bundled Local Neural bootstrap in [`extension-2.0.0/neural/`](extension-2.0.0/neural/) (not all 14 HQ packages):

| voiceId | Bootstrap Piper | Input | Phonemizer |
| --- | --- | --- | --- |
| `uk-UA-PolinaNeural` | `uk_UA-ukrainian_tts-medium` (interim, speaker 2) | Direct text | Built into model |
| `uk-UA-OstapNeural` | `uk_UA-ukrainian_tts-medium` (interim, speaker 1) | Direct text | Built into model |
| `ru-RU-DariyaNeural` | `ru_RU-irina-medium` | Phonemes | MIT [`ru-g2p.js`](extension-2.0.0/neural/runtime/ru-g2p.js) |

Voice registry and package IDs: [`voice-catalog.js`](extension-2.0.0/voice-catalog.js). Inference resolves **`opts.voice` (voiceId)**, not language + speaker switcher.

Runtime: ONNX Runtime Web 1.18 (`ort.wasm.min.js` + `ort-wasm-simd.wasm`), inference in offscreen document via [`piper-engine.js`](extension-2.0.0/neural/piper-engine.js). Audio stays in offscreen (`Blob` + `Audio`); only session IDs and status cross the messaging boundary.

Package size class: ~127 MB Store ZIP (bundled models + runtime; under 2 GB Store limit). Asset hashes: [`neural/ASSETS.sha256`](extension-2.0.0/neural/ASSETS.sha256).

Verified checks: `node tools/tts-contract-check.mjs`, `node tools/release-check.mjs`; optional `node tools/neural-smoke.mjs` with Playwright Chromium.
