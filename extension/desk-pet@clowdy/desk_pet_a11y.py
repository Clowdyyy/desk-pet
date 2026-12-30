#!/usr/bin/env python3
"""Reading the buttons of programs (accessibility), for the autopilot. Switched on only after the user said yes.

  desk_pet_a11y.py on       switch on what is off, write down exactly that
  desk_pet_a11y.py off      put back only what the record says (uninstall.sh runs it)
  desk_pet_a11y.py status   {"reading": bool, "needs_login": bool}

Three switches: GNOME's toolkit-accessibility (GTK programs), the accessibility bus's IsEnabled (everything on the bus),
and QT_ACCESSIBILITY=1 for the next login (Qt programs such as Telegram). A screen reader is never switched on.
"""
import json
import os
import subprocess
import sys
from pathlib import Path

ENV_LINE = 'QT_ACCESSIBILITY=1\n'
GS = ['org.gnome.desktop.interface', 'toolkit-accessibility']
BUS = ['gdbus', 'call', '--session', '--dest', 'org.a11y.Bus', '--object-path', '/org/a11y/bus', '--method']


def _paths(home, environ):
    home = Path(home)
    config = Path(environ.get('XDG_CONFIG_HOME') or home / '.config')
    data = Path(environ.get('XDG_DATA_HOME') or home / '.local/share')
    return config / 'environment.d/50-desk-pet-a11y.conf', data / 'desk-pet/a11y.json'


def _out(run, argv):
    try:
        r = run(argv, capture_output=True, text=True, timeout=5)
        return r.stdout.strip() if r.returncode == 0 else ''
    except (OSError, subprocess.SubprocessError):
        return ''


def _toolkit(run):
    return _out(run, ['gsettings', 'get', *GS]) == 'true'


def _bus(run):
    return 'true' in _out(run, [*BUS, 'org.freedesktop.DBus.Properties.Get', 'org.a11y.Status', 'IsEnabled'])


def _set_toolkit(run, on):
    _out(run, ['gsettings', 'set', *GS, 'true' if on else 'false'])


def _set_bus(run, on):
    _out(run, [*BUS, 'org.freedesktop.DBus.Properties.Set', 'org.a11y.Status', 'IsEnabled', '<true>' if on else '<false>'])


def _read(record):
    try:
        return json.loads(record.read_text())
    except (OSError, ValueError):
        return {}


def status(run=subprocess.run, home=Path.home(), environ=os.environ):
    env_file, _ = _paths(home, environ)
    reading = _toolkit(run) or _bus(run)
    return {'reading': reading, 'needs_login': env_file.exists() and environ.get('QT_ACCESSIBILITY') != '1'}


def on(run=subprocess.run, home=Path.home(), environ=os.environ):
    env_file, record = _paths(home, environ)
    done = _read(record)  # switched on before by us: still ours to put back
    if not _toolkit(run):
        _set_toolkit(run, True)
        done['toolkit'] = True
    if not _bus(run):
        _set_bus(run, True)
        done['bus'] = True
    if environ.get('QT_ACCESSIBILITY') != '1' and not env_file.exists():
        env_file.parent.mkdir(parents=True, exist_ok=True)
        env_file.write_text(ENV_LINE)
        done['env'] = True
    if done:
        record.parent.mkdir(parents=True, exist_ok=True)
        record.write_text(json.dumps(done))
    return status(run, home, environ)


def off(run=subprocess.run, home=Path.home(), environ=os.environ):
    env_file, record = _paths(home, environ)
    done = _read(record)
    if done.get('toolkit'):
        _set_toolkit(run, False)
    if done.get('bus'):
        _set_bus(run, False)
    try:
        if done.get('env') and env_file.read_text() == ENV_LINE:  # a file the user has added to is theirs now
            env_file.unlink()
    except OSError:
        pass
    try:
        record.unlink()
    except OSError:
        pass
    return {'reading': False}


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'status'
    print(json.dumps({'on': on, 'off': off, 'status': status}.get(cmd, status)()))
