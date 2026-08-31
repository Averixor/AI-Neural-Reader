#!/bin/sh
set -eu

umask 077

for command_name in curl sha256sum; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    printf 'Required command is missing: %s\n' "$command_name" >&2
    exit 1
  fi
done

gist_id="e5b5ce0cd67d6480cd79d481f0f6de4d"
gist_version=$(curl --silent --show-error --fail --connect-timeout 15 --retry 5 --retry-delay 2 \
  "https://api.github.com/gists/$gist_id/commits" | grep -o '"version": "[^"]*"' | head -1 | cut -d'"' -f4)
if [ -z "$gist_version" ]; then
  printf 'Failed to resolve helper Gist revision.\n' >&2
  exit 1
fi

release_base="https://gist.githubusercontent.com/Averixor/$gist_id/raw/$gist_version"
download_dir=$(mktemp -d /tmp/ai-neural-reader-helper-XXXXXX)

cleanup() {
  rm -rf -- "$download_dir"
}
trap cleanup EXIT HUP INT TERM

curl --fail --location --connect-timeout 15 --retry 5 --retry-delay 2 --silent --show-error \
  --output "$download_dir/MANIFEST.sha256" "$release_base/MANIFEST.sha256"

while IFS= read -r line || [ -n "$line" ]; do
  case "$line" in
    ''|\#*) continue ;;
  esac
  release_file=${line#*  }
  if [ -z "$release_file" ] || [ -f "$download_dir/$release_file" ]; then
    continue
  fi
  curl --fail --location --connect-timeout 15 --retry 5 --retry-delay 2 --silent --show-error \
    --output "$download_dir/$release_file" "$release_base/$release_file"
done < "$download_dir/MANIFEST.sha256"

(
  cd "$download_dir"
  sha256sum --check MANIFEST.sha256
)

chmod 700 "$download_dir/install.sh" "$download_dir/uninstall.sh" "$download_dir/server.py"
"$download_dir/install.sh" "$@"
