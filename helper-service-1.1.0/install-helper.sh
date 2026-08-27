#!/bin/sh
set -eu

umask 077

for command_name in curl sha256sum; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    printf 'Required command is missing: %s\n' "$command_name" >&2
    exit 1
  fi
done

release_base="https://gist.githubusercontent.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d/raw"
download_dir=$(mktemp -d /tmp/ai-neural-reader-helper-XXXXXX)

cleanup() {
  rm -rf -- "$download_dir"
}
trap cleanup EXIT HUP INT TERM

for release_file in \
  MANIFEST.sha256 \
  README.md \
  THIRD-PARTY-NOTICES.md \
  config.example.json \
  install.sh \
  requirements-edge.txt \
  requirements-piper.txt \
  server.py \
  uninstall.sh
do
  curl --fail --location --retry 3 --silent --show-error \
    --output "$download_dir/$release_file" "$release_base/$release_file"
done

(
  cd "$download_dir"
  sha256sum --check MANIFEST.sha256
)
chmod 700 "$download_dir/install.sh" "$download_dir/uninstall.sh" "$download_dir/server.py"
"$download_dir/install.sh" "$@"
