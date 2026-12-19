#!/usr/bin/env python3
"""Stand-ins for the programs he uses, so that a headless test never touches the real sound, network, power or player.
Usage: fakes.py <workdir>: fills <workdir>/bin (every call is written to <workdir>/out/calls.log) and installs a toy Spotify."""
import sys
from pathlib import Path

T = Path(sys.argv[1])
BIN, CALLS, STATE = T / 'bin', T / 'out' / 'calls.log', T / 'spotify.state'
BIN.mkdir(exist_ok=True)


def tool(name, body=''):
    p = BIN / name
    p.write_text(f'#!/bin/bash\necho "{name} $*" >> "{CALLS}"\n{body}\n')
    p.chmod(0o755)


for name in ('systemctl', 'gnome-session-quit', 'wpctl', 'nmcli', 'rfkill', 'bluetoothctl', 'gnome-control-center', 'pw-record'):
    tool(name)
tool('gio', '[ "$1" = trash ] && exit 0\nexec /usr/bin/gio "$@"')
tool('pw-dump', 'echo "[]"')
# a browser on pause and, once it is started, Spotify
STATE.unlink(missing_ok=True)
tool('playerctl', f'''S="{STATE}"; s=$(cat "$S" 2>/dev/null)
case "$*" in
  *metadata*) printf 'firefox\\tPaused\\t\\tSome video\\n'; [ -n "$s" ] && printf 'spotify\\t%s\\tThe Ghosts\\tBoo\\n' "$s";;
  "-p spotify play") [ -n "$s" ] && echo Playing > "$S";;
  "-p spotify pause") [ -n "$s" ] && echo Paused > "$S";;
esac
exit 0''')
app = T / 'spotify.js'
app.write_text(f'''imports.gi.versions.Gtk = '4.0';
const {{Gtk, Gio, GLib}} = imports.gi;
GLib.set_prgname('spotify');
Gtk.init();
Gio.bus_own_name(Gio.BusType.SESSION, 'org.mpris.MediaPlayer2.spotify', 0, null, () => GLib.file_set_contents('{STATE}', 'Paused'), null);
new Gtk.Window({{title: 'Spotify', default_width: 500, default_height: 400}}).present();
new GLib.MainLoop(null, false).run();
''')
apps = T / 'data' / 'applications'
apps.mkdir(parents=True, exist_ok=True)
(apps / 'spotify.desktop').write_text(f'[Desktop Entry]\nType=Application\nName=Spotify\nExec=gjs {app}\n')
for d in ('Documents', 'Pictures'):
    (T / d).mkdir(exist_ok=True)
    for f in (T / d).rglob('*'):
        if f.is_file():
            f.unlink()
(T / 'config' / 'user-dirs.dirs').write_text(f'XDG_DOCUMENTS_DIR="{T}/Documents"\nXDG_PICTURES_DIR="{T}/Pictures"\n')
