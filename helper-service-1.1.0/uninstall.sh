#!/bin/sh
set -eu

purge=0
if [ "${1:-}" = "--purge" ]; then
  purge=1
elif [ "$#" -gt 0 ]; then
  printf 'Usage: ./uninstall.sh [--purge]\n' >&2
  exit 2
fi

data_home=${XDG_DATA_HOME:-"$HOME/.local/share"}
config_home=${XDG_CONFIG_HOME:-"$HOME/.config"}
app_dir="$data_home/ai-neural-reader"
config_dir="$config_home/ai-tts-helper"
unit_file="$config_home/systemd/user/ai-tts-helper.service"

case "$app_dir" in
  */ai-neural-reader) ;;
  *) printf 'Refusing unexpected application path: %s\n' "$app_dir" >&2; exit 1 ;;
esac
case "$config_dir" in
  */ai-tts-helper) ;;
  *) printf 'Refusing unexpected configuration path: %s\n' "$config_dir" >&2; exit 1 ;;
esac

if command -v systemctl >/dev/null 2>&1; then
  systemctl --user disable --now ai-tts-helper.service >/dev/null 2>&1 || true
fi
rm -f -- "$unit_file"
if command -v systemctl >/dev/null 2>&1; then
  systemctl --user daemon-reload
fi
rm -rf -- "$app_dir"

if [ "$purge" -eq 1 ]; then
  rm -rf -- "$config_dir"
  printf 'AI Neural Reader helper, models, configuration and pairing token were removed.\n'
else
  printf 'AI Neural Reader helper and models were removed. Configuration and token were kept in %s.\n' "$config_dir"
fi
