#!/bin/bash
# Run desk-pet in an isolated headless GNOME Shell (never touches the real session).
# Usage: tests/shell/run-headless.sh <scenario.js> <workdir>
set -u
SCEN=$(readlink -f "$1"); T=$(readlink -f "$2")
REPO=$(cd "$(dirname "$0")/../.." && pwd)
mkdir -p "$T"/{data,config,state,cache,run,petdata,out}
chmod 700 "$T/run"
EXT="$T/data/gnome-shell/extensions"
mkdir -p "$EXT"
rm -rf "${EXT:?}/desk-pet@clowdy" "${EXT:?}/wtest@clowdy" "${T:?}/config/desk-pet.json" "${T:?}/config/desk-pet" "${T:?}"/petdata/* "${T:?}"/out/*
cp -a "$REPO/extension/desk-pet@clowdy" "$EXT/"
[ -n "${SEED_SETTINGS:-}" ] && cp "$SEED_SETTINGS" "$T/config/desk-pet.json"
mkdir -p "$EXT/wtest@clowdy"
cp "$SCEN" "$EXT/wtest@clowdy/extension.js"
echo '{"uuid":"wtest@clowdy","name":"wtest","description":"test driver","shell-version":["50"]}' > "$EXT/wtest@clowdy/metadata.json"
for e in user-theme@gnome-shell-extensions.gcampax.github.com; do
  [ -d "$EXT/$e" ] || cp -a "$HOME/.local/share/gnome-shell/extensions/$e" "$EXT/" 2>/dev/null || true
done
mkdir -p "$T/data/themes"; [ -e "$T/data/themes/WhiteSur-Dark" ] || ln -s "$HOME/.themes/WhiteSur-Dark" "$T/data/themes/WhiteSur-Dark"
cat > "$T/inner.sh" <<EOF
#!/bin/bash
[ "\$GSETTINGS_BACKEND" = keyfile ] || { echo "refusing: not isolated"; exit 1; }
gsettings set org.gnome.shell disable-user-extensions false
gsettings set org.gnome.shell disabled-extensions "[]"
gsettings set org.gnome.shell enabled-extensions "['user-theme@gnome-shell-extensions.gcampax.github.com','desk-pet@clowdy','wtest@clowdy']"
gsettings set org.gnome.shell.extensions.user-theme name 'WhiteSur-Dark' 2>/dev/null
gsettings set org.gnome.shell welcome-dialog-last-shown-version '99'
timeout ${SHELL_SECS:-80} gnome-shell --headless --virtual-monitor 1920x1080 --wayland --no-x11 --wayland-display=deskpet-0 > "$T/shell.log" 2>&1
EOF
chmod +x "$T/inner.sh"
cd "$T" && env -u WAYLAND_DISPLAY -u DISPLAY -u XDG_SESSION_ID HOME="$HOME" \
  XDG_DATA_HOME="$T/data" XDG_CONFIG_HOME="$T/config" XDG_STATE_HOME="$T/state" XDG_CACHE_HOME="$T/cache" \
  XDG_RUNTIME_DIR="$T/run" GSETTINGS_BACKEND=keyfile DESK_PET_DEBUG=1 DESK_PET_TEST_DIR="$T/petdata" DESK_PET_GEMINI_FAKE="$T/petdata/fake.json" WTEST_OUT="$T/out" COVER_JS="$REPO/tests/shell/cover-window.js" \
  timeout $(( ${SHELL_SECS:-80} + 20 )) dbus-run-session -- "$T/inner.sh" >/dev/null 2>&1
grep -E 'wtest|desk-pet|JS ERROR|TypeError|ReferenceError|SyntaxError|Error:' "$T/shell.log" | grep -v 'already installed'
