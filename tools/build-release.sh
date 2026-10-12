#!/bin/sh
set -eu

repo_root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
store_source="$repo_root/extension-1.1.4"
store_source_2="$repo_root/extension-2.0.0"
helper_source="$repo_root/helper-service-1.1.0"
store_zip="$repo_root/AI-Neural-Reader-1.1.4-Chrome-Web-Store.zip"
store_zip_2="$repo_root/AI-Neural-Reader-2.0.0-Chrome-Web-Store.zip"
helper_archive="$repo_root/AI-Neural-Reader-Helper-1.1.0.tar.gz"
build_root=$(mktemp -d /tmp/ai-neural-reader-build-XXXXXX)

cleanup() {
  rm -rf -- "$build_root"
}
trap cleanup EXIT HUP INT TERM

store_stage="$build_root/store"
store_stage_2="$build_root/store-2.0"
helper_stage="$build_root/AI-Neural-Reader-Helper-1.1.0"
install -d "$store_stage" "$store_stage_2" "$helper_stage"
cp -a "$store_source/." "$store_stage/"
cp -a "$store_source_2/." "$store_stage_2/"

for helper_file in \
  README.md \
  MANIFEST.sha256 \
  THIRD-PARTY-NOTICES.md \
  config.example.json \
  install-helper.sh \
  install-helper.ps1 \
  install-helper-macos.sh \
  install.sh \
  install.ps1 \
  install-macos.sh \
  requirements-edge.txt \
  requirements-piper.txt \
  server.py \
  uninstall.sh \
  uninstall.ps1 \
  uninstall-macos.sh
do
  cp -a "$helper_source/$helper_file" "$helper_stage/$helper_file"
done

chmod 700 "$helper_stage/install-helper.sh" "$helper_stage/install.sh" "$helper_stage/uninstall.sh" "$helper_stage/server.py"
chmod 700 "$helper_stage/install-helper-macos.sh" "$helper_stage/install-macos.sh" "$helper_stage/uninstall-macos.sh"
find "$store_stage" "$store_stage_2" "$helper_stage" -exec touch -h -d '1980-01-01 00:00:00 UTC' {} +

store_zip_tmp="$build_root/store.zip"
(
  cd "$store_stage"
  TZ=UTC LC_ALL=C find . -type f -printf '%P\n' | LC_ALL=C sort | TZ=UTC zip -X -q "$store_zip_tmp" -@
)
mv -f -- "$store_zip_tmp" "$store_zip"

store_zip_2_tmp="$build_root/store-2.0.zip"
(
  cd "$store_stage_2"
  TZ=UTC LC_ALL=C find . -type f -printf '%P\n' | LC_ALL=C sort | TZ=UTC zip -X -q "$store_zip_2_tmp" -@
)
mv -f -- "$store_zip_2_tmp" "$store_zip_2"

# Keep Load unpacked folder identical to the 2.0.0 ZIP (gitignored mirror).
store_unpacked_2="$repo_root/AI-Neural-Reader-2.0.0-Chrome-Web-Store"
rm -rf -- "$store_unpacked_2"
install -d "$store_unpacked_2"
cp -a "$store_stage_2/." "$store_unpacked_2/"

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
    AI-Neural-Reader-1.1.4-Chrome-Web-Store.zip \
    AI-Neural-Reader-2.0.0-Chrome-Web-Store.zip \
    AI-Neural-Reader-Helper-1.1.0.tar.gz \
    video/ai-neural-reader-promo-storyboard-ru-60s-1920x1080.mp4 \
    video/ai-neural-reader-promo-storyboard-ru-60s.vtt \
    video/narration-en.vtt \
    video/narration-uk.vtt \
    helper-service-1.1.0/server.py \
    helper-service-1.1.0/config.example.json \
    helper-service-1.1.0/install-helper.sh \
    helper-service-1.1.0/install-helper.ps1 \
    helper-service-1.1.0/install-helper-macos.sh \
    helper-service-1.1.0/install.ps1 \
    helper-service-1.1.0/install-macos.sh \
    helper-service-1.1.0/uninstall.ps1 \
    helper-service-1.1.0/uninstall-macos.sh \
    helper-service-1.1.0/install.sh \
    helper-service-1.1.0/uninstall.sh \
    helper-service-1.1.0/MANIFEST.sha256 \
    helper-service-1.1.0/requirements-edge.txt \
    helper-service-1.1.0/requirements-piper.txt
) >"$checksums_tmp"
mv -f -- "$checksums_tmp" "$repo_root/CHECKSUMS.txt"

printf 'Built %s\n' "$store_zip"
printf 'Built %s\n' "$store_zip_2"
printf 'Synced %s\n' "$store_unpacked_2"
printf 'Built %s\n' "$helper_archive"
sha256sum "$store_zip" "$store_zip_2" "$helper_archive"
