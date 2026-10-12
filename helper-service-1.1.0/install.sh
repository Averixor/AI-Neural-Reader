#!/bin/sh
set -eu

umask 077

script_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
python_command=${PYTHON:-python3}
with_piper=1
start_service=1

usage() {
  printf '%s\n' \
    "Usage: ./install.sh [--without-piper] [--no-start]" \
    "" \
    "  --without-piper  Install online Neural Voices only." \
    "  --no-start       Create files and the user service without starting it." \
    "" \
    "Environment:" \
    "  PYTHON           Python interpreter to use (default: first python3 with venv/pip)." \
    "  HF_ENDPOINT      Hugging Face base URL (default: https://huggingface.co)."
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --without-piper) with_piper=0 ;;
    --no-start) start_service=0 ;;
    -h|--help) usage; exit 0 ;;
    *) printf 'Unknown option: %s\n' "$1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done

python_has_pip_venv() {
  interpreter=$1
  "$interpreter" -c 'import ensurepip, sys, venv; assert sys.version_info >= (3, 10); ensurepip.version()' >/dev/null 2>&1
}

for command_name in curl sha256sum; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    printf 'Required command is missing: %s\n' "$command_name" >&2
    exit 1
  fi
done

if [ -n "${PYTHON:-}" ]; then
  if ! command -v "$python_command" >/dev/null 2>&1; then
    printf 'Required command is missing: %s\n' "$python_command" >&2
    exit 1
  fi
else
  selected=""
  for candidate in python3 python3.13 python3.12 python3.11 python3.10; do
    if command -v "$candidate" >/dev/null 2>&1 && python_has_pip_venv "$candidate"; then
      selected=$candidate
      break
    fi
  done
  if [ -z "$selected" ]; then
    printf '%s\n' \
      "No Python 3.10+ interpreter with venv/pip was found." \
      "Debian/Ubuntu: sudo apt install python3-venv" \
      "If python3 is 3.14: sudo apt install python3.14-venv" \
      "Or set PYTHON to a working interpreter, for example: PYTHON=python3.12" >&2
    exit 1
  fi
  if [ "$selected" != python3 ]; then
    printf 'python3 cannot create a venv with pip; using %s instead.\n' "$selected"
  fi
  python_command=$selected
fi

for source_file in server.py uninstall.sh requirements-edge.txt requirements-piper.txt; do
  if [ ! -f "$script_dir/$source_file" ]; then
    printf 'Installer archive is incomplete: %s is missing.\n' "$source_file" >&2
    exit 1
  fi
done

data_home=${XDG_DATA_HOME:-"$HOME/.local/share"}
config_home=${XDG_CONFIG_HOME:-"$HOME/.config"}
app_dir="$data_home/ai-neural-reader"
service_dir="$app_dir/service"
models_dir="$app_dir/models"
edge_venv="$app_dir/venv-edge"
piper_venv="$app_dir/venv-piper"
config_dir="$config_home/ai-tts-helper"
config_file="$config_dir/config.json"
token_file="$config_dir/token"
unit_dir="$config_home/systemd/user"
unit_file="$unit_dir/ai-tts-helper.service"

install -d -m 700 "$app_dir" "$service_dir" "$models_dir" "$config_dir" "$unit_dir"
install -m 700 "$script_dir/server.py" "$service_dir/server.py"
install -m 700 "$script_dir/uninstall.sh" "$app_dir/uninstall.sh"
for documentation_file in README.md THIRD-PARTY-NOTICES.md config.example.json; do
  if [ -f "$script_dir/$documentation_file" ]; then
    install -m 600 "$script_dir/$documentation_file" "$app_dir/$documentation_file"
  fi
done

ensure_venv() {
  venv_path=$1
  venv_label=$2

  if [ -x "$venv_path/bin/python" ] &&
      "$venv_path/bin/python" -m pip --version >/dev/null 2>&1; then
    return
  fi

  if [ -e "$venv_path" ]; then
    printf 'Repairing incomplete %s virtual environment: %s\n' "$venv_label" "$venv_path"
    rm -rf -- "$venv_path"
  fi

  if ! "$python_command" -m venv "$venv_path"; then
    rm -rf -- "$venv_path"
    python_version=$("$python_command" -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')
    printf '%s\n' \
      "Could not create the $venv_label virtual environment with pip." \
      "Install venv support for Python $python_version, then run the installer again." \
      "Debian/Ubuntu: sudo apt install python${python_version}-venv" \
      "Fallback package: sudo apt install python3-venv" >&2
    return 1
  fi

  if ! "$venv_path/bin/python" -m pip --version >/dev/null 2>&1; then
    rm -rf -- "$venv_path"
    printf '%s\n' \
      "Python created the $venv_label virtual environment without pip." \
      "The incomplete environment was removed; install the matching venv package and retry." >&2
    return 1
  fi
}

ensure_venv "$edge_venv" "Edge TTS"
"$edge_venv/bin/python" -m pip install --disable-pip-version-check --quiet --requirement "$script_dir/requirements-edge.txt"

huggingface_base=${HF_ENDPOINT:-https://huggingface.co}
huggingface_base=${huggingface_base%/}

download_verified() {
  source_url=$1
  destination=$2
  expected_hash=$3
  if [ -f "$destination" ] && printf '%s  %s\n' "$expected_hash" "$destination" | sha256sum --check --status; then
    return
  fi
  printf 'Downloading %s\n' "${destination##*/}"
  partial="$destination.part"
  curl --fail --location --connect-timeout 15 --retry 8 --retry-delay 2 \
    --retry-all-errors --retry-connrefused \
    --output "$partial" "$source_url"
  printf '%s  %s\n' "$expected_hash" "$partial" | sha256sum --check --status
  mv -f -- "$partial" "$destination"
  chmod 600 "$destination"
}

if [ "$with_piper" -eq 1 ]; then
  ensure_venv "$piper_venv" "Piper"
  "$piper_venv/bin/python" -m pip install --disable-pip-version-check --quiet --requirement "$script_dir/requirements-piper.txt"
  download_verified \
    "$huggingface_base/rhasspy/piper-voices/resolve/main/uk/uk_UA/tetiana/high/uk_UA-tetiana-high.onnx" \
    "$models_dir/uk_UA-tetiana-high.onnx" \
    "1206d8447b99632badeb63d6132241f76cf551874e5254eb8836db36aed7c85c"
  download_verified \
    "$huggingface_base/rhasspy/piper-voices/resolve/main/uk/uk_UA/tetiana/high/uk_UA-tetiana-high.onnx.json" \
    "$models_dir/uk_UA-tetiana-high.onnx.json" \
    "c96a051028976afc74269f73470651384deb6872431f890cad3b6424d09e812b"
  download_verified \
    "$huggingface_base/rhasspy/piper-voices/resolve/main/ru/ru_RU/irina/medium/ru_RU-irina-medium.onnx" \
    "$models_dir/ru_RU-irina-medium.onnx" \
    "8ff38212d23da300bbe3705c645e6e5b9475f0bfde01558eb17813e22acaaaaa"
  download_verified \
    "$huggingface_base/rhasspy/piper-voices/resolve/main/ru/ru_RU/irina/medium/ru_RU-irina-medium.onnx.json" \
    "$models_dir/ru_RU-irina-medium.onnx.json" \
    "c2ec28bb38e2b59e93b959b3e40348c1afebbd272f30fed5d41205d08e98a9d7"
fi

token_created=0
if [ ! -s "$token_file" ] || ! "$python_command" -c 'import sys; t="".join(c for c in open(sys.argv[1]).read().upper() if c.isalnum()); sys.exit(0 if len(t)==6 else 1)' "$token_file"; then
  "$python_command" -c 'import secrets; a="ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; print("".join(secrets.choice(a) for _ in range(6)))' >"$token_file"
  token_created=1
fi
chmod 600 "$token_file"
allowlist_file="$config_dir/premium-allowlist.txt"
if [ ! -f "$allowlist_file" ]; then
  printf '%s\n' "# Premium codes (6 letters/digits), one per line" >"$allowlist_file"
  chmod 600 "$allowlist_file"
fi

"$python_command" - "$config_file" "$token_file" "$piper_venv/bin/python" "$models_dir" "$with_piper" <<'PY'
import json
import sys
from pathlib import Path

config_path = Path(sys.argv[1])
token_path = Path(sys.argv[2])
piper_python = Path(sys.argv[3])
models_dir = Path(sys.argv[4])
with_piper = sys.argv[5] == "1"

try:
    config = json.loads(config_path.read_text(encoding="utf-8"))
except (FileNotFoundError, json.JSONDecodeError):
    config = {}

origins = config.get("allowed_extension_origins") or []
if not isinstance(origins, list):
    origins = []
config.update({
    "host": "127.0.0.1",
    "port": int(config.get("port", 8765)),
    "token_file": str(token_path),
    "premium_allowlist_file": str(token_path.parent / "premium-allowlist.txt"),
    "allowed_extension_origins": [
        str(origin).strip()
        for origin in origins
        if str(origin).strip().startswith("chrome-extension://")
    ],
    "enable_stats_endpoint": bool(config.get("enable_stats_endpoint", False)),
    "default_language": config.get("default_language", "uk"),
    "request_timeout_seconds": 22,
    "edge_attempts": 1,
    "edge_connect_timeout_seconds": 5,
    "edge_receive_timeout_seconds": 15,
    "edge_total_timeout_seconds": 12,
})

defaults = {
    "uk": "uk-UA-PolinaNeural",
    "ru": "ru-RU-SvetlanaNeural",
    "en": "en-US-AvaNeural",
    "es": "es-ES-ElviraNeural",
    "de": "de-DE-KatjaNeural",
    "fr": "fr-FR-DeniseNeural",
    "pl": "pl-PL-ZofiaNeural",
}
defaults.update(config.get("default_voices") or {})
config["default_voices"] = defaults

piper = dict(config.get("piper") or {})
piper["python"] = str(piper_python)
models = dict(piper.get("models") or {})
if with_piper:
    models.update({
        "uk": str(models_dir / "uk_UA-tetiana-high.onnx"),
        "ru": str(models_dir / "ru_RU-irina-medium.onnx"),
    })
piper["models"] = models
config["piper"] = piper

temporary = config_path.with_suffix(".json.new")
temporary.write_text(json.dumps(config, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
temporary.chmod(0o600)
temporary.replace(config_path)
PY

helper_port=$("$python_command" -c 'import json, sys; print(json.load(open(sys.argv[1], encoding="utf-8"))["port"])' "$config_file")

"$python_command" - "$unit_file" "$edge_venv/bin/python" "$service_dir/server.py" "$config_file" <<'PY'
import sys
from pathlib import Path

unit_path = Path(sys.argv[1])

def quote(value: str) -> str:
    return '"' + value.replace('\\', '\\\\').replace('"', '\\"').replace('%', '%%') + '"'

exec_start = " ".join(quote(value) for value in (sys.argv[2], sys.argv[3], "--config", sys.argv[4]))
# User units cannot drop kernel capabilities. ProtectKernel*, LockPersonality
# and SystemCallArchitectures fail on systemd --user with status 218/CAPABILITIES.
unit = f"""[Unit]
Description=AI Neural Reader local TTS helper
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
ExecStart={exec_start}
Restart=on-failure
RestartSec=3
Environment=PYTHONDONTWRITEBYTECODE=1
NoNewPrivileges=yes
PrivateTmp=yes
RestrictSUIDSGID=yes
RestrictRealtime=yes
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
UMask=0077

[Install]
WantedBy=default.target
"""
unit_path.write_text(unit, encoding="utf-8")
unit_path.chmod(0o600)
PY

if [ "$start_service" -eq 1 ]; then
  if ! command -v systemctl >/dev/null 2>&1; then
    printf 'systemctl is required to start the user service. Re-run with --no-start for file-only installation.\n' >&2
    exit 1
  fi
  systemctl --user daemon-reload
  systemctl --user enable ai-tts-helper.service
  systemctl --user restart ai-tts-helper.service
  ready=0
  attempt=0
  while [ "$attempt" -lt 60 ]; do
    if curl --silent --fail "http://127.0.0.1:$helper_port/health" >/dev/null 2>&1; then
      ready=1
      break
    fi
    attempt=$((attempt + 1))
    sleep 0.25
  done
  if [ "$ready" -ne 1 ]; then
    printf 'The helper did not become ready on 127.0.0.1:%s. Recent service log:\n' "$helper_port" >&2
    journalctl --user -u ai-tts-helper.service -n 20 --no-pager >&2 || true
    exit 1
  fi
fi

token_value="$("$python_command" -c 'import sys; print("".join(c for c in open(sys.argv[1]).read().upper() if c.isalnum())[:6])' "$token_file" 2>/dev/null || true)"
if [ "$token_created" -eq 1 ]; then
  printf '%s\n' "Created a new 6-character Helper token."
else
  printf '%s\n' "Existing Helper token preserved (re-run safe)."
fi
printf '%s\n' \
  "AI Neural Reader helper 1.1.0 is installed." \
  "Helper token (6 letters/digits): ${token_value:-see file}" \
  "Token file: $token_file" \
  "Show token again: cat $token_file" \
  "Uninstall command: $app_dir/uninstall.sh" \
  "Paste the 6-character code into Settings → Helper token → Під’єднати."
