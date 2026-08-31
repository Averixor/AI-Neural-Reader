#!/usr/bin/env bash
# Dev-only A/B spike for Ukrainian Piper voices. Not used by the extension.
set -euo pipefail

script_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
models_dir="$script_dir/models"
output_dir="$script_dir/output"
venv_dir="$script_dir/.venv"
corpus_file="$script_dir/corpus-uk.txt"

download_only=0
synthesize_only=0
limit_samples=0
limit_variants=0

usage() {
  cat <<'EOF'
Usage: ./run.sh [options]

  --download-only       Download/link models, skip synthesis
  --synthesize-only     Skip downloads (models must already exist)
  --limit-samples N     Synthesize only first N corpus samples (0 = all)
  --limit-variants N    Synthesize only first N voice variants (0 = all)
  -h, --help            Show this help

Output WAV files: output/<variant-id>__<sample-id>__<slug>.wav
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --download-only) download_only=1 ;;
    --synthesize-only) synthesize_only=1 ;;
    --limit-samples) limit_samples=${2:?}; shift ;;
    --limit-variants) limit_variants=${2:?}; shift ;;
    -h|--help) usage; exit 0 ;;
    *) printf 'Unknown option: %s\n' "$1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done

for command_name in python3 curl sha256sum; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    printf 'Required command is missing: %s\n' "$command_name" >&2
    exit 1
  fi
done

if [ ! -f "$corpus_file" ]; then
  printf 'Missing corpus: %s\n' "$corpus_file" >&2
  exit 1
fi

download_verified() {
  local source_url=$1
  local destination=$2
  local expected_hash=$3
  if [ -f "$destination" ] && printf '%s  %s\n' "$expected_hash" "$destination" | sha256sum --check --status; then
    printf '  OK (cached): %s\n' "$(basename -- "$destination")"
    return
  fi
  local partial="${destination}.part"
  printf '  Downloading: %s\n' "$(basename -- "$destination")"
  curl --fail --location --retry 3 --output "$partial" "$source_url"
  printf '%s  %s\n' "$expected_hash" "$partial" | sha256sum --check --status
  mv -f -- "$partial" "$destination"
}

link_medium_baseline() {
  install -d -m 755 "$models_dir/medium"
  local hf="https://huggingface.co/rhasspy/piper-voices/resolve/main/uk/uk_UA/ukrainian_tts/medium"
  # Medium multi-speaker baseline is no longer shipped in extension-2.0.0; fetch for spike A/B only.
  download_verified \
    "$hf/uk_UA-ukrainian_tts-medium.onnx" \
    "$models_dir/medium/uk_UA-ukrainian_tts-medium.onnx" \
    "7920419ac5f6fd8b6450520f24b52ed5a319cb53dd018fbcd71c9e079cbac84f"
  download_verified \
    "$hf/uk_UA-ukrainian_tts-medium.onnx.json" \
    "$models_dir/medium/uk_UA-ukrainian_tts-medium.onnx.json" \
    "4e96e72917ca9b94edc77d6ccfee03a73f450ba2fc1ca93c2e562bc014e5aa55"
  printf '  Downloaded medium baseline for spike comparison (not Store bootstrap)\n'
}

setup_venv() {
  if [ ! -x "$venv_dir/bin/python" ]; then
    printf 'Creating Python venv in %s\n' "$venv_dir"
    python3 -m venv "$venv_dir"
  fi
  "$venv_dir/bin/python" -m pip install --disable-pip-version-check --quiet -r "$script_dir/requirements.txt"
}

download_models() {
  install -d -m 755 "$models_dir"
  link_medium_baseline

  local hf_base="https://huggingface.co/rhasspy/piper-voices/resolve/main/uk/uk_UA"
  install -d -m 755 "$models_dir/tetiana-high" "$models_dir/mykyta-high" "$models_dir/oleksa-high"

  printf 'Fetching high-quality Piper models (~330 MB total)...\n'

  download_verified \
    "$hf_base/tetiana/high/uk_UA-tetiana-high.onnx" \
    "$models_dir/tetiana-high/uk_UA-tetiana-high.onnx" \
    "1206d8447b99632badeb63d6132241f76cf551874e5254eb8836db36aed7c85c"
  download_verified \
    "$hf_base/tetiana/high/uk_UA-tetiana-high.onnx.json" \
    "$models_dir/tetiana-high/uk_UA-tetiana-high.onnx.json" \
    "c96a051028976afc74269f73470651384deb6872431f890cad3b6424d09e812b"

  download_verified \
    "$hf_base/mykyta/high/uk_UA-mykyta-high.onnx" \
    "$models_dir/mykyta-high/uk_UA-mykyta-high.onnx" \
    "081d253cd246d7d4d698c6dd147b74cad498dafd213527887a3a490519138243"
  download_verified \
    "$hf_base/mykyta/high/uk_UA-mykyta-high.onnx.json" \
    "$models_dir/mykyta-high/uk_UA-mykyta-high.onnx.json" \
    "b5db6b4efb02d4a0e8f128253fd64e82dfa72d1105e9060b0c6fd9610eec6a4f"

  download_verified \
    "$hf_base/oleksa/high/uk_UA-oleksa-high.onnx" \
    "$models_dir/oleksa-high/uk_UA-oleksa-high.onnx" \
    "e5524d8d6b3685abd6daa616edae22c782b1eaa1541c0e5922183cf5f2d155b7"
  download_verified \
    "$hf_base/oleksa/high/uk_UA-oleksa-high.onnx.json" \
    "$models_dir/oleksa-high/uk_UA-oleksa-high.onnx.json" \
    "296374263ad11d2c6c187a9e4cedf72a5b7ba3ddfc438da5eb8bf32fda3ede42"
}

synthesize_all() {
  install -d -m 755 "$output_dir"
  local piper_py="$venv_dir/bin/python"

  mapfile -t variants < <(python3 - "$models_dir" <<'PY'
import json
import sys
from pathlib import Path

models_dir = Path(sys.argv[1])
variants = [
    {
        "id": "01-medium-tetiana",
        "label": "ukrainian_tts-medium / Tetiana (speaker 2)",
        "model": models_dir / "medium" / "uk_UA-ukrainian_tts-medium.onnx",
        "speaker": "2",
    },
    {
        "id": "02-tetiana-high",
        "label": "uk_UA-tetiana-high",
        "model": models_dir / "tetiana-high" / "uk_UA-tetiana-high.onnx",
        "speaker": "",
    },
    {
        "id": "03-mykyta-high",
        "label": "uk_UA-mykyta-high",
        "model": models_dir / "mykyta-high" / "uk_UA-mykyta-high.onnx",
        "speaker": "",
    },
    {
        "id": "04-oleksa-high",
        "label": "uk_UA-oleksa-high",
        "model": models_dir / "oleksa-high" / "uk_UA-oleksa-high.onnx",
        "speaker": "",
    },
]
for variant in variants:
    model = variant["model"]
    if not model.is_file():
        raise SystemExit(f"Model missing: {model}")
    if not model.with_suffix(".onnx.json").is_file():
        raise SystemExit(f"Config missing: {model.with_suffix('.onnx.json')}")
    print("\t".join([variant["id"], variant["label"], str(model), variant["speaker"]]))
PY
)

  mapfile -t samples < <(python3 - "$corpus_file" <<'PY'
import re
import sys
from pathlib import Path

corpus = Path(sys.argv[1]).read_text(encoding="utf-8").splitlines()
current_id = "sample"
current_lines = []

def flush():
    global current_id, current_lines
    text = " ".join(line.strip() for line in current_lines if line.strip())
    if text:
        slug = re.sub(r"[^a-z0-9]+", "-", current_id.lower()).strip("-") or "sample"
        print(f"{current_id}\t{slug}\t{text}")
    current_lines = []

for raw in corpus:
    line = raw.strip()
    if not line:
        flush()
        continue
    if line.startswith("# sample:"):
        flush()
        current_id = line.split(":", 1)[1].strip()
        continue
    if line.startswith("#"):
        continue
    current_lines.append(line)
flush()
PY
)

  local variant_count=${#variants[@]}
  local sample_count=${#samples[@]}
  if [ "$limit_variants" -gt 0 ] && [ "$limit_variants" -lt "$variant_count" ]; then
    variant_count=$limit_variants
  fi
  if [ "$limit_samples" -gt 0 ] && [ "$limit_samples" -lt "$sample_count" ]; then
    sample_count=$limit_samples
  fi

  printf 'Synthesizing %s samples × %s variants → %s\n' "$sample_count" "$variant_count" "$output_dir"

  local v=0
  while [ "$v" -lt "$variant_count" ]; do
    IFS=$'\t' read -r variant_id _ model_path speaker <<<"${variants[$v]}"
    local s=0
    while [ "$s" -lt "$sample_count" ]; do
      IFS=$'\t' read -r sample_id sample_slug sample_text <<<"${samples[$s]}"
      local out_file="$output_dir/${variant_id}__${sample_id}__${sample_slug}.wav"
      if [ -f "$out_file" ] && [ "$out_file" -nt "$model_path" ]; then
        printf '  skip (exists): %s\n' "$(basename -- "$out_file")"
      else
        printf '  synth: %s / %s\n' "$variant_id" "$sample_id"
        if [ -n "$speaker" ]; then
          "$piper_py" "$script_dir/synthesize.py" \
            --model "$model_path" \
            --output "$out_file" \
            --text "$sample_text" \
            --speaker "$speaker"
        else
          "$piper_py" "$script_dir/synthesize.py" \
            --model "$model_path" \
            --output "$out_file" \
            --text "$sample_text"
        fi
      fi
      s=$((s + 1))
    done
    v=$((v + 1))
  done

  printf '\nDone. %s WAV files in %s\n' "$(find "$output_dir" -maxdepth 1 -name '*.wav' | wc -l)" "$output_dir"
}

setup_venv

if [ "$synthesize_only" -eq 0 ]; then
  download_models
fi

if [ "$download_only" -eq 1 ]; then
  printf 'Download complete (--download-only).\n'
  exit 0
fi

synthesize_all
