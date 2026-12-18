#!/bin/bash
# Fetches the speech library the app is built with and checks it: the crate itself would take any file it gets.
# Usage: tools/speech-libs.sh <folder> <windows|arm|intel>...   then build with SHERPA_ONNX_ARCHIVE_DIR=<folder>
set -euo pipefail
dir=$1; shift; mkdir -p "$dir"; cd "$dir"; v=v2.0.4
for what in "$@"; do
  case $what in
    windows) f=win-x64-static-MT-Release-lib sum=e20324f24f74efd6977b7b17bd21f0304e019c49f57f03fc81b40302c29a2be3 ;;
    arm) f=osx-arm64-static-lib sum=9ad41dac6b0dec78a6750a494eb596c9eadce91e0f232bfe1b361b1ced7cd25e ;;
    intel) f=osx-x64-static-lib sum=70a47de34c8a1708d80720940b3f197fefef690fd6837e1cbb1772527041a9a2 ;;
    *) echo "unknown: $what"; exit 1 ;;
  esac
  f=sherpa-onnx-$v-$f.tar.bz2
  curl -fsSL --retry 3 -o "$f" "https://github.com/k2-fsa/sherpa-onnx/releases/download/$v/$f"
  if command -v sha256sum >/dev/null; then got=$(sha256sum < "$f"); else got=$(shasum -a 256 < "$f"); fi
  [ "${got%% *}" = "$sum" ] || { echo "$f is damaged or was changed"; exit 1; }
  echo "$f ok"
done
