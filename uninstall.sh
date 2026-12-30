#!/bin/bash
# Removes desk-pet. Your settings, the Gemini key and the voice models are kept;
# the script prints where they are, so you can delete them yourself.
set -euo pipefail

UUID=desk-pet@clowdy
DATA="${XDG_DATA_HOME:-${HOME:?}/.local/share}"
CONF="${XDG_CONFIG_HOME:-${HOME:?}/.config}"
EXTS="$DATA/gnome-shell/extensions"
EXT="$EXTS/$UUID"

gnome-extensions disable "$UUID" 2>/dev/null || true
# the reading of buttons the autopilot switched on goes back to how it was (only what it changed itself)
if [ -f "$EXT/desk_pet_a11y.py" ]; then python3 -I "$EXT/desk_pet_a11y.py" off >/dev/null 2>&1 || true; fi
for t in desk-pet-limits desk-pet-mail; do
    systemctl --user disable --now "$t.timer" >/dev/null 2>&1 || true
    for f in "$CONF/systemd/user/$t.service" "$CONF/systemd/user/$t.timer"; do
        if [ -e "$f" ] || [ -L "$f" ]; then unlink "$f"; fi
    done
done
systemctl --user daemon-reload || true
for f in "$DATA/applications/io.github.clowdyyy.DeskPet.desktop" "$DATA/icons/hicolor/scalable/apps/io.github.clowdyyy.DeskPet.svg"; do
    if [ -e "$f" ]; then unlink "$f"; fi
done
if [ -L "$EXT" ]; then
    unlink "$EXT"
elif [ -d "$EXT" ]; then
    rm -r "${EXTS:?}/desk-pet@clowdy"
fi

echo "desk-pet is removed. Kept, delete them if you do not need them any more:"
for p in "$CONF/desk-pet.json" "$CONF/desk-pet" "$DATA/desk-pet" "${XDG_CACHE_HOME:-$HOME/.cache}/desk-pet"; do
    if [ -e "$p" ]; then echo "  $p"; fi
done
