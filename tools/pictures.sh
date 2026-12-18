#!/bin/bash
# Makes the pictures of the README in docs/ from the real extension in a headless GNOME Shell.
# Usage: tools/pictures.sh <work folder>
set -euo pipefail
REPO=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
mkdir -p "$1" "$REPO/docs"
T=$(readlink -f "$1")
for l in en ru; do
    echo "{\"lang\":\"$l\"}" > "$T/$l.json"
    MONITOR=1280x800 SEED_SETTINGS="$T/$l.json" SHELL_SECS=60 "$REPO/tests/shell/run-headless.sh" "$REPO/tests/shell/wtest-readme.js" "$T/pics-$l" > "$T/pics-$l.txt" 2>&1 &
    SEED_SETTINGS="$T/$l.json" SHELL_SECS=40 "$REPO/tests/shell/run-headless.sh" "$REPO/tests/shell/wtest-prefs.js" "$T/prefs-$l" > "$T/prefs-$l.txt" 2>&1 &
done
wait
gjs -m "$REPO/tools/hero.js" "$REPO/docs/hero.png"
gjs -m "$REPO/tools/sheet.js" "$T/sheet"
cp "$T/sheet/all.png" "$REPO/docs/looks.png"
for l in en ru; do
    o="$T/pics-$l/out"
    ffmpeg -v error -y -framerate 25 -i "$o/f%04d.png" -vf "fps=12.5,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none:diff_mode=rectangle" "$REPO/docs/demo.$l.gif"
    for n in ask answer confirm flames menu; do cp "$o/$n.png" "$REPO/docs/$n.$l.png"; done
    cp "$T/prefs-$l/out/p-look.png" "$REPO/docs/settings.$l.png"
    cp "$T/prefs-$l/out/p-claude.png" "$REPO/docs/assistant.$l.png"
done
