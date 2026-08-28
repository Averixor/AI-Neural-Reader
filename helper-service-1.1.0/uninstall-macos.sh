#!/bin/sh
set -eu

purge=0
while [ "$#" -gt 0 ]; do
  case "$1" in
    --purge) purge=1 ;;
    *) printf 'Unknown option: %s\n' "$1" >&2; exit 2 ;;
  esac
  shift
done

label="com.ainr.tts-helper"
app_dir="${XDG_DATA_HOME:-$HOME/.local/share}/ai-neural-reader"
config_dir="${XDG_CONFIG_HOME:-$HOME/.config}/ai-tts-helper"
plist_file="$HOME/Library/LaunchAgents/com.ainr.tts-helper.plist"

launchctl bootout "gui/$(id -u)/$label" >/dev/null 2>&1 || true
rm -f "$plist_file"
rm -rf "$app_dir"
if [ "$purge" -eq 1 ]; then
  rm -rf "$config_dir"
  printf '%s\n' "AI Neural Reader helper, models, configuration and pairing token were removed."
else
  printf '%s\n' "AI Neural Reader helper and models were removed. Configuration and token were kept in $config_dir."
fi
