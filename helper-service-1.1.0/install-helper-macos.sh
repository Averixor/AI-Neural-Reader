#!/bin/sh
set -eu

release_base="https://gist.githubusercontent.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d/raw"
download_dir=$(mktemp -d "${TMPDIR:-/tmp}/ai-neural-reader-helper.XXXXXX")
cleanup() { rm -rf "$download_dir"; }
trap cleanup EXIT INT TERM

for file in \
  MANIFEST.sha256 README.md THIRD-PARTY-NOTICES.md config.example.json \
  install-macos.sh uninstall-macos.sh requirements-edge.txt requirements-piper.txt server.py
do
  curl --fail --location --retry 3 --output "$download_dir/$file" "$release_base/$file"
done

cd "$download_dir"
while read -r hash path; do
  [ -n "$hash" ] || continue
  [ -f "$path" ] || { printf 'Missing file from manifest: %s\n' "$path" >&2; exit 1; }
  printf '%s  %s\n' "$hash" "$path" | shasum -a 256 --check --status
done < MANIFEST.sha256

chmod +x install-macos.sh
exec ./install-macos.sh "$@"
