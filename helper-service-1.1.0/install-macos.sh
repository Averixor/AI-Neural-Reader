#!/bin/sh
set -eu

umask 077

script_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
with_piper=1
start_service=1

usage() {
  printf '%s\n' \
    "Usage: ./install-macos.sh [--without-piper] [--no-start]" \
    "" \
    "  --without-piper  Install online Neural Voices only." \
    "  --no-start       Create files and the LaunchAgent without starting it."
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

for command_name in python3 curl shasum; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    printf 'Required command is missing: %s\n' "$command_name" >&2
    exit 1
  fi
done

for source_file in server.py uninstall-macos.sh requirements-edge.txt requirements-piper.txt; do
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
launch_agents_dir="$HOME/Library/LaunchAgents"
plist_file="$launch_agents_dir/com.ainr.tts-helper.plist"
label="com.ainr.tts-helper"

install -d -m 700 "$app_dir" "$service_dir" "$models_dir" "$config_dir" "$launch_agents_dir"
install -m 700 "$script_dir/server.py" "$service_dir/server.py"
install -m 700 "$script_dir/uninstall-macos.sh" "$app_dir/uninstall-macos.sh"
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

  python3 -m venv "$venv_path"
  if ! "$venv_path/bin/python" -m pip --version >/dev/null 2>&1; then
    rm -rf -- "$venv_path"
    printf '%s\n' "Python created the $venv_label virtual environment without pip." >&2
    return 1
  fi
}

ensure_venv "$edge_venv" "Edge TTS"
"$edge_venv/bin/python" -m pip install --disable-pip-version-check --quiet --requirement "$script_dir/requirements-edge.txt"

download_verified() {
  source_url=$1
  destination=$2
  expected_hash=$3
  if [ -f "$destination" ] && printf '%s  %s\n' "$expected_hash" "$destination" | shasum -a 256 --check --status; then
    return
  fi
  printf 'Downloading %s\n' "${destination##*/}"
  partial="$destination.part"
  curl --fail --location --connect-timeout 15 --retry 5 --retry-delay 2 \
    --output "$partial" "$source_url"
  printf '%s  %s\n' "$expected_hash" "$partial" | shasum -a 256 --check --status
  mv -f -- "$partial" "$destination"
  chmod 600 "$destination"
}

if [ "$with_piper" -eq 1 ]; then
  ensure_venv "$piper_venv" "Piper"
  "$piper_venv/bin/python" -m pip install --disable-pip-version-check --quiet --requirement "$script_dir/requirements-piper.txt"
  download_verified \
    "https://huggingface.co/rhasspy/piper-voices/resolve/main/uk/uk_UA/tetiana/high/uk_UA-tetiana-high.onnx" \
    "$models_dir/uk_UA-tetiana-high.onnx" \
    "1206d8447b99632badeb63d6132241f76cf551874e5254eb8836db36aed7c85c"
  download_verified \
    "https://huggingface.co/rhasspy/piper-voices/resolve/main/uk/uk_UA/tetiana/high/uk_UA-tetiana-high.onnx.json" \
    "$models_dir/uk_UA-tetiana-high.onnx.json" \
    "c96a051028976afc74269f73470651384deb6872431f890cad3b6424d09e812b"
  download_verified \
    "https://huggingface.co/rhasspy/piper-voices/resolve/main/ru/ru_RU/irina/medium/ru_RU-irina-medium.onnx" \
    "$models_dir/ru_RU-irina-medium.onnx" \
    "8ff38212d23da300bbe3705c645e6e5b9475f0bfde01558eb17813e22acaaaaa"
  download_verified \
    "https://huggingface.co/rhasspy/piper-voices/resolve/main/ru/ru_RU/irina/medium/ru_RU-irina-medium.onnx.json" \
    "$models_dir/ru_RU-irina-medium.onnx.json" \
    "c2ec28bb38e2b59e93b959b3e40348c1afebbd272f30fed5d41205d08e98a9d7"
fi

token_created=0
if [ ! -s "$token_file" ] || ! python3 -c 'import sys; t="".join(c for c in open(sys.argv[1]).read().upper() if c.isalnum()); sys.exit(0 if len(t)==6 else 1)' "$token_file"; then
  python3 -c 'import secrets; a="ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; print("".join(secrets.choice(a) for _ in range(6)))' >"$token_file"
  token_created=1
fi
chmod 600 "$token_file"
allowlist_file="$config_dir/premium-allowlist.txt"
if [ ! -f "$allowlist_file" ]; then
  printf '%s\n' "# Premium codes (6 letters/digits), one per line" >"$allowlist_file"
  chmod 600 "$allowlist_file"
fi

python3 - "$config_file" "$token_file" "$piper_venv/bin/python" "$models_dir" "$with_piper" <<'PY'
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

python3 - "$plist_file" "$label" "$edge_venv/bin/python" "$service_dir/server.py" "$config_file" <<'PY'
import plistlib
import sys
from pathlib import Path

plist_path = Path(sys.argv[1])
label = sys.argv[2]
python_bin = sys.argv[3]
server_py = sys.argv[4]
config_file = sys.argv[5]

payload = {
    "Label": label,
    "ProgramArguments": [python_bin, server_py, "--config", config_file],
    "RunAtLoad": True,
    "KeepAlive": True,
    "StandardOutPath": str(Path.home() / ".local/share/ai-neural-reader/helper.log"),
    "StandardErrorPath": str(Path.home() / ".local/share/ai-neural-reader/helper.log"),
    "EnvironmentVariables": {"PYTHONDONTWRITEBYTECODE": "1"},
}
plist_path.write_bytes(plistlib.dumps(payload))
PY
chmod 600 "$plist_file"

if [ "$start_service" -eq 1 ]; then
  launchctl bootout "gui/$(id -u)/$label" >/dev/null 2>&1 || true
  launchctl bootstrap "gui/$(id -u)" "$plist_file"
  launchctl enable "gui/$(id -u)/$label"
  launchctl kickstart -k "gui/$(id -u)/$label"
  ready=0
  attempt=0
  while [ "$attempt" -lt 20 ]; do
    if curl --silent --fail "http://127.0.0.1:8765/health" >/dev/null 2>&1; then
      ready=1
      break
    fi
    attempt=$((attempt + 1))
    sleep 0.25
  done
  if [ "$ready" -ne 1 ]; then
    printf 'The helper did not become ready. Check: tail -f ~/.local/share/ai-neural-reader/helper.log\n' >&2
    exit 1
  fi
fi

token_value="$(python3 -c 'import sys; print("".join(c for c in open(sys.argv[1]).read().upper() if c.isalnum())[:6])' "$token_file" 2>/dev/null || true)"
if [ "$token_created" -eq 1 ]; then
  printf '%s\n' "Created a new 6-character Helper token."
else
  printf '%s\n' "Existing Helper token preserved (re-run safe)."
fi
printf '%s\n' \
  "AI Neural Reader helper 1.1.0 is installed on macOS." \
  "Helper token (6 letters/digits): ${token_value:-see file}" \
  "Token file: $token_file" \
  "Show token again: cat $token_file" \
  "Uninstall command: $app_dir/uninstall-macos.sh" \
  "Paste the 6-character code into Settings → Helper token → Connect."
