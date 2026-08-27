#!/bin/sh
set -eu

repo_root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
store_source="$repo_root/extension-1.1.1"
helper_source="$repo_root/helper-service-1.1.0"
store_zip="$repo_root/AI-Neural-Reader-1.1.1-Chrome-Web-Store.zip"
helper_archive="$repo_root/AI-Neural-Reader-Helper-1.1.0.tar.gz"
build_root=$(mktemp -d /tmp/ai-neural-reader-build-XXXXXX)

cleanup() {
  rm -rf -- "$build_root"
}
trap cleanup EXIT HUP INT TERM

store_stage="$build_root/store"
helper_stage="$build_root/AI-Neural-Reader-Helper-1.1.0"
install -d "$store_stage" "$helper_stage"
cp -a "$store_source/." "$store_stage/"

for helper_file in \
  README.md \
  MANIFEST.sha256 \
  THIRD-PARTY-NOTICES.md \
  config.example.json \
  install-helper.sh \
  install.sh \
  requirements-edge.txt \
  requirements-piper.txt \
  server.py \
  uninstall.sh
do
  cp -a "$helper_source/$helper_file" "$helper_stage/$helper_file"
done

chmod 700 "$helper_stage/install-helper.sh" "$helper_stage/install.sh" "$helper_stage/uninstall.sh" "$helper_stage/server.py"
find "$store_stage" "$helper_stage" -exec touch -h -d '1980-01-01 00:00:00 UTC' {} +

store_zip_tmp="$build_root/store.zip"
(
  cd "$store_stage"
  TZ=UTC LC_ALL=C find . -type f -printf '%P\n' | LC_ALL=C sort | TZ=UTC zip -X -q "$store_zip_tmp" -@
)
mv -f -- "$store_zip_tmp" "$store_zip"

helper_tar_tmp="$build_root/helper.tar.gz"
(
  cd "$build_root"
  LC_ALL=C tar --sort=name --mtime='1980-01-01 00:00:00 UTC' --owner=0 --group=0 --numeric-owner \
    -cf - AI-Neural-Reader-Helper-1.1.0 | gzip -n >"$helper_tar_tmp"
)
mv -f -- "$helper_tar_tmp" "$helper_archive"

checksums_tmp="$build_root/CHECKSUMS.txt"
(
  cd "$repo_root"
  sha256sum \
    AI-Neural-Reader-1.1.1-Chrome-Web-Store.zip \
    AI-Neural-Reader-Helper-1.1.0.tar.gz \
    video/ai-neural-reader-promo-storyboard-ru-60s-1920x1080.mp4 \
    video/ai-neural-reader-promo-storyboard-ru-60s.vtt \
    video/narration-en.vtt \
    video/narration-uk.vtt \
    helper-service-1.1.0/server.py \
    helper-service-1.1.0/config.example.json \
    helper-service-1.1.0/install-helper.sh \
    helper-service-1.1.0/install.sh \
    helper-service-1.1.0/uninstall.sh \
    helper-service-1.1.0/MANIFEST.sha256 \
    helper-service-1.1.0/requirements-edge.txt \
    helper-service-1.1.0/requirements-piper.txt
) >"$checksums_tmp"
mv -f -- "$checksums_tmp" "$repo_root/CHECKSUMS.txt"

printf 'Built %s\n' "$store_zip"
printf 'Built %s\n' "$helper_archive"
sha256sum "$store_zip" "$helper_archive"
