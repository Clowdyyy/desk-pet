#!/bin/bash
# Installs desk-pet for the current user. Nothing needs root and nothing outside your home is changed.
#   ./install.sh                 the ghost, his flames and the settings window
#   ./install.sh --voice         + calling him by name (about 100 MB, works offline)
#   ./install.sh --voice=all     every language; also: --voice=ru, --voice=en, --voice=uz
#   ./install.sh --mail          + new Gmail messages (the Google account from GNOME settings)
#   ./install.sh --link          use the files of this folder directly (for development)
set -euo pipefail

REPO=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
UUID=desk-pet@clowdy
SRC="$REPO/extension/$UUID"
DATA="${XDG_DATA_HOME:-${HOME:?}/.local/share}"
CONF="${XDG_CONFIG_HOME:-${HOME:?}/.config}"
EXTS="$DATA/gnome-shell/extensions"
EXT="$EXTS/$UUID"
UNITS="$CONF/systemd/user"
MODELS=${DESK_PET_MODELS_URL:-https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models}
SHERPA=2.0.4
VOSK=0.3.45
VOSK_MODELS=${DESK_PET_VOSK_URL:-https://alphacephei.com/vosk/models}

say() { printf '%s\n' "$*"; }
die() { printf 'desk-pet: %s\n' "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null || die "$1 is missing. Install it first: $2"; }

VOICE='' MAIL='' LINK=''
for arg in "$@"; do
    case $arg in
        --voice) VOICE=auto ;;
        --voice=ru | --voice=en | --voice=uz | --voice=all) VOICE=${arg#*=} ;;
        --mail) MAIL=1 ;;
        --link) LINK=1 ;;
        -h | --help) sed -n '2,7p' "${BASH_SOURCE[0]}" | cut -c3-; exit 0 ;;
        *) die "unknown option $arg (see --help)" ;;
    esac
done

[ "$(id -u)" != 0 ] || die "run me as yourself, without sudo"
need python3 "sudo apt install python3"
need gjs "sudo apt install gjs"
need systemctl "desk-pet needs systemd"
if command -v gnome-shell >/dev/null; then
    v=$(gnome-shell --version | grep -oE '[0-9]+' | head -1)
    { [ "$v" -ge 48 ] && [ "$v" -le 51 ]; } || say "Warning: written for GNOME Shell 48 to 51, you have $v. He may not start."
else
    say "Warning: GNOME Shell was not found. desk-pet works only in GNOME."
fi

# ---------- the extension ----------
mkdir -p "$EXTS"
if [ -n "$LINK" ]; then
    if [ -d "$EXT" ] && [ ! -L "$EXT" ]; then
        die "$EXT is a folder. Run ./uninstall.sh first, then ./install.sh --link"
    fi
    ln -sfn "$SRC" "$EXT"
elif [ "$(readlink -f "$EXT" || true)" = "$(readlink -f "$SRC")" ]; then
    say "Already linked to this folder, keeping the link."
else
    NEW=$(mktemp -d "$EXTS/.desk-pet.XXXXXX")
    cp "$SRC"/*.js "$SRC"/*.py "$SRC"/*.css "$SRC"/metadata.json "$NEW/"
    chmod 755 "$NEW"
    # the old files step aside first, so that he is never half replaced
    if [ -L "$EXT" ]; then
        unlink "$EXT"
        mv "$NEW" "$EXT"
    elif [ -d "$EXT" ]; then
        OLD=$(mktemp -d "$EXTS/.desk-pet.XXXXXX")
        mv "$EXT" "$OLD/old"
        mv "$NEW" "$EXT" || { mv "$OLD/old" "$EXT"; die "could not put the new files in place"; }
        rm -r "${OLD:?}"
    else
        mv "$NEW" "$EXT"
    fi
fi

# ---------- his app: settings with their own name and icon ----------
APP=io.github.clowdyyy.DeskPet
mkdir -p "$DATA/applications" "$DATA/icons/hicolor/scalable/apps"
cp "$REPO/data/icon.svg" "$DATA/icons/hicolor/scalable/apps/$APP.svg"
# an icon cache older than its folder is ignored; otherwise the new icon would stay unseen behind it
touch "$DATA/icons/hicolor"
cat > "$DATA/applications/$APP.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Ghostling
Name[ru]=Призрачок
Comment=Dress up your desktop ghost and choose what he does
Comment[ru]=Наряди своего призрака и реши, что он будет делать
Exec=gjs -m "${EXT//%/%%}/app.js"
Icon=$APP
Categories=Utility;GTK;GNOME;
Keywords=desk-pet;ghost;pet;призрак;питомец;
StartupNotify=true
DESKTOP

# ---------- background helpers ----------
unit() { # name, description, script, every, description of the timer
    local dir=${EXT//%/%%} f
    mkdir -p "$UNITS"
    for f in "$UNITS/$1.service" "$UNITS/$1.timer"; do
        if [ -L "$f" ]; then unlink "$f"; fi # an older version put links here
    done
    printf '[Unit]\nDescription=%s\n\n[Service]\nType=oneshot\nExecStart=/usr/bin/env python3 -I "%s"\nNice=10\n' \
        "$2" "$dir/$3" > "$UNITS/$1.service"
    printf '[Unit]\nDescription=%s\n\n[Timer]\nOnBootSec=1min\nOnUnitActiveSec=%s\n\n[Install]\nWantedBy=timers.target\n' \
        "$5" "$4" > "$UNITS/$1.timer"
}
unit desk-pet-limits "desk-pet: Claude and Codex usage limits" desk_pet_limits.py 5min "desk-pet: refresh usage limits"
TIMERS=(desk-pet-limits)
if [ -n "$MAIL" ] || [ -e "$UNITS/desk-pet-mail.timer" ] || [ -L "$UNITS/desk-pet-mail.timer" ]; then
    unit desk-pet-mail "desk-pet: unread Gmail (read-only)" desk_pet_mail.py 2min "desk-pet: check Gmail"
    TIMERS+=(desk-pet-mail)
fi
systemctl --user daemon-reload
for t in "${TIMERS[@]}"; do
    systemctl --user enable --now "$t.timer" >/dev/null 2>&1 || say "Warning: could not start $t.timer"
    systemctl --user start --no-block "$t.service" || true
done

# ---------- voice ----------
model() { # language, archive, sha256
    local to="$DATA/desk-pet/speech-$1" tmp
    if [ -f "$to/tokens.txt" ]; then
        say "Voice model ($1) is already here."
        return
    fi
    tmp=$(mktemp -d) # in the system's temporary folder: cleaned by the system if something stops us
    say "Downloading the voice model ($1)…"
    curl -fL --retry 3 --progress-bar -o "$tmp/a.tar.bz2" "$MODELS/$2.tar.bz2" || die "the download failed, try again later"
    echo "$3  $tmp/a.tar.bz2" | sha256sum -c --quiet - || die "the voice model is damaged or was changed, not installing it"
    mkdir -p "$to"
    # tokens.txt comes last: without it the model counts as not installed
    tar -xjf "$tmp/a.tar.bz2" -C "$to" --strip-components=1 --no-same-owner --exclude='*/test_wavs*' --exclude='*/tokens.txt'
    tar -xjf "$tmp/a.tar.bz2" -C "$to" --strip-components=1 --no-same-owner --wildcards '*/tokens.txt'
    unlink "$tmp/a.tar.bz2"
    rmdir "$tmp"
}
# Uzbek: Vosk's small model, a zip (sherpa-onnx has no streaming Uzbek model)
vosk_model() { # archive name, sha256
    local to="$DATA/desk-pet/speech-uz" part="$DATA/desk-pet/.speech-uz.part" tmp
    if [ -f "$to/conf/model.conf" ]; then
        say "Voice model (uz) is already here."
        return
    fi
    tmp=$(mktemp -d)
    say "Downloading the voice model (uz)…"
    curl -fL --retry 3 --progress-bar -o "$tmp/a.zip" "$VOSK_MODELS/$1.zip" || die "the download failed, try again later"
    echo "$2  $tmp/a.zip" | sha256sum -c --quiet - || die "the voice model is damaged or was changed, not installing it"
    rm -rf "$part" "$to"
    python3 -I -m zipfile -e "$tmp/a.zip" "$part" || die "could not unpack the voice model"
    mv "$part/$1" "$to" # one step: a half-unpacked model never counts as installed
    rm -rf "$part" "$tmp"
}
if [ -n "$VOICE" ]; then
    need curl "sudo apt install curl"
    need bzip2 "sudo apt install bzip2"
    need pw-record "sudo apt install pipewire-bin"
    if [ "$VOICE" = auto ]; then
        # the language chosen in his settings, otherwise the language of the system
        VOICE=$(python3 -I -c 'import json, re, sys
try:
    s = json.load(open(sys.argv[1]))
    print(s["lang"] if s.get("lang") in ("ru", "en", "uz") else "ru" if re.search("[а-яё]", s.get("name", ""), re.I) else "")
except Exception:
    pass' "$CONF/desk-pet.json")
        case $VOICE in
            ru | en | uz) ;;
            *) case ${LC_ALL:-${LC_MESSAGES:-${LANG:-}}} in ru*) VOICE=ru ;; uz*) VOICE=uz ;; *) VOICE=en ;; esac ;;
        esac
    fi
    mkdir -p "$DATA/desk-pet"
    VENV="$DATA/desk-pet/venv"
    # also repairs an environment that was made without pip
    "$VENV/bin/python" -I -m pip --version >/dev/null 2>&1 || python3 -m venv "$VENV" || die "python venv is missing: sudo apt install python3-venv"
    say "Installing speech recognition…"
    [ "$VOICE" = uz ] || "$VENV/bin/python" -I -m pip install --quiet --disable-pip-version-check "sherpa-onnx==$SHERPA" || die "pip could not install sherpa-onnx"
    case $VOICE in ru | all) model ru sherpa-onnx-streaming-zipformer-small-ru-vosk-int8-2025-08-16 6ba68a01ff3c5445aaf2d61e9b97b026f1149dcc9049d11af3f44f55176341d8 ;; esac
    if [ "$VOICE" = uz ] || [ "$VOICE" = all ]; then
        "$VENV/bin/python" -I -m pip install --quiet --disable-pip-version-check "vosk==$VOSK" || die "pip could not install vosk"
        vosk_model vosk-model-small-uz-0.22 ffb77328df64f222a3fac6e368e0baff9dc1258f11b6b5ca5deaa82e5f688e6a
    fi
    case $VOICE in en | all) model en sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06 c8676e5ff9ac2a85296e53ee0fd4d5fb1db6770e7a7647166eeafe349ade6834 ;; esac
fi

# ---------- switch him on ----------
python3 -I - "$UUID" <<'PY'
import ast, subprocess, sys
get = lambda key: ast.literal_eval(subprocess.check_output(['gsettings', 'get', 'org.gnome.shell', key], text=True).strip().replace('@as ', ''))
put = lambda key, value: subprocess.check_call(['gsettings', 'set', 'org.gnome.shell', key, str(value)])
uuid = sys.argv[1]
on, off = get('enabled-extensions'), get('disabled-extensions')
if uuid not in on:
    put('enabled-extensions', on + [uuid])
if uuid in off:
    put('disabled-extensions', [x for x in off if x != uuid])
PY

say ""
say "desk-pet is installed. Log out and back in, and he will come to you."
say "Right-click him for the menu. Settings are also in your apps: Ghostling."
[ -z "$VOICE" ] || say "Voice: switch on 'Call by voice' in his menu, then 'Teach me my name'."
