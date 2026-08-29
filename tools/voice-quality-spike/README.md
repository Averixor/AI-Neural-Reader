# Voice quality spike (dev only)

**Not shipped.** This folder is for local A/B listening of Ukrainian Piper voices. It does not modify `extension-2.0.0`, the Store bundle, or `backend-manager.js`.

## Voices under test

| ID | Production equivalent | Notes |
| ---- | ---------------------- | ------- |
| `01-medium-tetiana` | Current 2.0.0 local neural (Tetiana via speaker 2) | Symlink to bundled `uk_UA-ukrainian_tts-medium` (~74 MB) |
| `02-tetiana-high` | Helper Premium fallback voice | Single-speaker high model (~109 MB) |
| `03-mykyta-high` | — | Male high voice for comparison |
| `04-oleksa-high` | — | Male high voice for comparison |

See [MODELS.md](./MODELS.md) for HuggingFace URLs, sizes, and SHA-256 checksums.

## Prerequisites (Fedora)

```bash
sudo dnf install python3 curl coreutils   # sha256sum is in coreutils
chmod +x tools/voice-quality-spike/run.sh
```

Network access to `huggingface.co` is required for the three high models (~330 MB total).

## Run full A/B batch

From the repository root:

```bash
./tools/voice-quality-spike/run.sh
```

This will:

1. Create `.venv/` and install `piper-tts==1.7.0` (same pin as the helper service)
2. Symlink the medium baseline from `extension-2.0.0/neural/models/uk/`
3. Download high models into `models/` (verified SHA-256)
4. Synthesize every line in [corpus-uk.txt](./corpus-uk.txt) for all four variants
5. Write WAV files to `output/`

### Quick smoke (one sample, one variant)

```bash
./tools/voice-quality-spike/run.sh --limit-samples 1 --limit-variants 1
```

### Download only

```bash
./tools/voice-quality-spike/run.sh --download-only
```

### Re-synthesize without re-download

```bash
./tools/voice-quality-spike/run.sh --synthesize-only
```

## Output naming

```text
output/<variant-id>__<sample-id>__<slug>.wav
```

Example: `output/01-medium-tetiana__greeting__greeting.wav`

Compare the same `<sample-id>` across variants:

```bash
# Play greeting across all four voices (mpv or ffplay)
for f in tools/voice-quality-spike/output/*__greeting__*.wav; do echo "=== $f ==="; mpv --no-video "$f"; done
```

Or open `output/` in your file manager and sort by name — samples align in blocks of four.

## Corpus samples

| Sample ID | Purpose |
| --------- | ------- |
| `greeting` | Short intro line |
| `long-paragraph` | Sustained narration / pacing |
| `numbers-dates` | Dates, phone, currency, time |
| `questions` | Rising intonation |
| `emotional-positive` | Upbeat delivery |
| `emotional-concern` | Softer / apologetic tone |
| `stress-intonation` | Ukrainian stress contrasts |
| `mixed-punctuation` | Dialogue, quotes, ellipsis |

Edit `corpus-uk.txt` freely; lines starting with `# sample:` start a new sample block.

## Licenses

- **High voices** (`tetiana`, `mykyta`, `oleksa`): [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices) — CC0 / public domain per MODEL_CARD files.
- **Medium baseline** (`ukrainian_tts-medium`): CC0 Ukrainian TTS dataset; bundled model card at `extension-2.0.0/neural/licenses/uk_UA-ukrainian_tts-medium.MODEL_CARD`.

This spike is for internal quality evaluation only. Do not redistribute downloaded ONNX files separately from their license terms.

The medium baseline uses **direct text** input (`phoneme_type: text`), matching `extension-2.0.0/neural/piper-engine.js` via `synthesize.py` (NFC + casefold + speaker id). High models use standard Piper espeak phonemization.

## Future (out of scope for this spike)

- Post-install download of independent HQ packages per `voiceId` (see `extension-2.0.0/voice-catalog.js` and `ARCHITECTURE-2.0.0.md`)
- `tetiana-high` / `mykyta-high` as separate `uk-female-hq` / `uk-male-hq` packages (not multi-speaker medium)
- Wiring download manager + HQ voices into production backend selection
- Automated MOS scoring — human listening is the acceptance test here

## Gitignored paths

- `.venv/`
- `models/`
- `output/`
