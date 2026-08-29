#!/bin/sh
set -eu

gist_id="e5b5ce0cd67d6480cd79d481f0f6de4d"
gist_version=$(curl -sf "https://api.github.com/gists/$gist_id/commits" | grep -o '"version": "[^"]*"' | head -1 | cut -d'"' -f4)
if [ -z "$gist_version" ]; then
  printf 'Failed to resolve helper Gist revision.\n' >&2
  exit 1
fi

release_base="https://gist.githubusercontent.com/Averixor/$gist_id/raw/$gist_version"
download_dir=$(mktemp -d "${TMPDIR:-/tmp}/ai-neural-reader-helper.XXXXXX")
cleanup() { rm -rf "$download_dir"; }
trap cleanup EXIT INT TERM

curl --fail --location --retry 3 --output "$download_dir/MANIFEST.sha256" "$release_base/MANIFEST.sha256"

while IFS= read -r line || [ -n "$line" ]; do
  case "$line" in
    ''|\#*) continue ;;
  esac
  file=${line#*  }
  if [ -z "$file" ] || [ -f "$download_dir/$file" ]; then
    continue
  fi
  curl --fail --location --retry 3 --output "$download_dir/$file" "$release_base/$file"
done < "$download_dir/MANIFEST.sha256"

cd "$download_dir"
while read -r hash path; do
  [ -n "$hash" ] || continue
  [ -f "$path" ] || { printf 'Missing file from manifest: %s\n' "$path" >&2; exit 1; }
  printf '%s  %s\n' "$hash" "$path" | shasum -a 256 --check --status
done < MANIFEST.sha256

chmod +x install-macos.sh
exec ./install-macos.sh "$@"
