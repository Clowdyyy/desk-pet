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
# as somebody who already knows him; FRESH=1: the very first start
[ -n "${FRESH:-}" ] || python3 -I -c 'import json, sys; print(json.dumps({"lastVersion": json.load(open(sys.argv[1]))["version-name"]}))' "$REPO/extension/desk-pet@clowdy/metadata.json" > "$T/config/desk-pet.json"
[ -n "${PET_LANG:-}" ] && python3 -I -c 'import json, sys; p, l = sys.argv[1:]; s = json.load(open(p)); json.dump({**s, "lang": l}, open(p, "w"))' "$T/config/desk-pet.json" "$PET_LANG"
[ -n "${SEED_SETTINGS:-}" ] && cp "$SEED_SETTINGS" "$T/config/desk-pet.json"
# his settings app, unless NO_APP=1 (then GNOME's Extensions shows the window)
mkdir -p "$T/data/applications"
A="$T/data/applications/io.github.clowdyyy.DeskPet.desktop"
if [ -n "${NO_APP:-}" ]; then
    if [ -e "$A" ]; then unlink "$A"; fi
else
    printf '[Desktop Entry]\nType=Application\nName=Ghostling\nExec=gjs -m "%s/desk-pet@clowdy/app.js"\n' "$EXT" > "$A"
fi
mkdir -p "$EXT/wtest@clowdy"
cp "$SCEN" "$EXT/wtest@clowdy/extension.js"
# without a graphics card the shell switches animations off, and the scenarios look at flights
echo "import('gi://St').then(m => { const s = m.default.Settings.get(); if (!s.enable_animations) s.uninhibit_animations(); });" >> "$EXT/wtest@clowdy/extension.js"
echo '{"uuid":"wtest@clowdy","name":"wtest","description":"test driver","shell-version":["48","49","50","51"]}' > "$EXT/wtest@clowdy/metadata.json"
if [ -n "${FAKES:-}" ]; then # no real sound, network, power or player
    python3 -I "$REPO/tests/shell/fakes.py" "$T"
    PATH="$T/bin:$PATH"
fi
if [ -n "${PREPARE:-}" ]; then # a helper that stays for the whole test
    mkdir -p "$T/bin"; printf '#!/bin/sh\n' > "$T/bin/systemctl"; chmod +x "$T/bin/systemctl" # install.sh must not reach the real one
    PATH="$T/bin:$PATH"
    python3 "$REPO/$PREPARE" "$T" > "$T/prepare.log" 2>&1 &
    trap 'kill $!' EXIT
fi
cat > "$T/inner.sh" <<EOF
#!/bin/bash
[ "\$GSETTINGS_BACKEND" = keyfile ] || { echo "refusing: not isolated"; exit 1; }
gsettings set org.gnome.shell disable-user-extensions false
gsettings set org.gnome.shell disabled-extensions "[]"
gsettings set org.gnome.shell enabled-extensions "[$([ -n "${NO_PET:-}" ] || echo "'desk-pet@clowdy',")'wtest@clowdy']"
gsettings set org.gnome.shell welcome-dialog-last-shown-version '99'
gsettings set org.gnome.desktop.interface enable-hot-corners false # the test pointer starts in that corner
timeout ${SHELL_SECS:-80} gnome-shell --headless --virtual-monitor ${MONITOR:-1920x1080} --wayland --no-x11 --wayland-display=deskpet-0 > "$T/shell.log" 2>&1
EOF
chmod +x "$T/inner.sh"
cd "$T" && env -u WAYLAND_DISPLAY -u DISPLAY -u XDG_SESSION_ID HOME="$HOME" \
  XDG_DATA_HOME="$T/data" XDG_CONFIG_HOME="$T/config" XDG_STATE_HOME="$T/state" XDG_CACHE_HOME="$T/cache" \
  XDG_RUNTIME_DIR="$T/run" GSETTINGS_BACKEND=keyfile DESK_PET_DEBUG=1 DESK_PET_TEST_DIR="$T/petdata" DESK_PET_GEMINI_FAKE="$T/petdata/fake.json" WTEST_OUT="$T/out" COVER_JS="$REPO/tests/shell/cover-window.js" \
  timeout $(( ${SHELL_SECS:-80} + 20 )) dbus-run-session -- "$T/inner.sh" > "$T/session.log" 2>&1
grep -E 'wtest|desk-pet|JS ERROR|TypeError|ReferenceError|SyntaxError|Error:' "$T/shell.log" | grep -v 'already installed'
