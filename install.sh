#!/bin/bash
# Install desk-pet for the current user: extension symlink, sprites, limits timer.
set -eu
REPO=$(cd "$(dirname "$0")" && pwd)
python3 -I "$REPO/sprites/gen_sprites.py" "$REPO/extension/desk-pet@clowdy/assets" >/dev/null
EXT=~/.local/share/gnome-shell/extensions/desk-pet@clowdy
[ -L "$EXT" ] || { [ ! -e "$EXT" ] && ln -s "$REPO/extension/desk-pet@clowdy" "$EXT"; }
mkdir -p ~/.config/systemd/user
ln -sf "$REPO/limits/desk-pet-limits.service" ~/.config/systemd/user/desk-pet-limits.service
ln -sf "$REPO/limits/desk-pet-limits.timer" ~/.config/systemd/user/desk-pet-limits.timer
systemctl --user daemon-reload
systemctl --user enable --now desk-pet-limits.timer >/dev/null
systemctl --user start desk-pet-limits.service
python3 -I - <<'PY'
import ast, subprocess
cur = ast.literal_eval(subprocess.check_output(['gsettings', 'get', 'org.gnome.shell', 'enabled-extensions'], text=True).strip().replace('@as ', ''))
if 'desk-pet@clowdy' not in cur:
    cur.append('desk-pet@clowdy')
    subprocess.check_call(['gsettings', 'set', 'org.gnome.shell', 'enabled-extensions', str(cur)])
PY
echo "desk-pet installed; log out and back in to load the extension."
