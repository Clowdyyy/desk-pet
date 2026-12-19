#!/bin/bash
# The main scenarios in the GNOME Shell of this machine; for the containers of GitHub (.github/workflows/gnome.yml).
[ -n "${GITHUB_ACTIONS:-}" ] || { echo 'Only for the throw-away machines of GitHub.'; exit 1; }
cd "$(dirname "$0")/../.." || exit 1
mkdir -p /run/dbus; dbus-daemon --system --fork 2>/dev/null
# the shell asks logind about the session; here a stand-in answers
python3 -m dbusmock --system --template logind > /tmp/logind.log 2>&1 &
disown # "wait" below is only for the scenarios
for _ in $(seq 50); do busctl --system status org.freedesktop.login1 > /dev/null 2>&1 && break; sleep 0.2; done
useradd -m -d /srv/pet pet 2>/dev/null; chown -R pet . ; W=/srv/pet/w; install -d -o pet "$W"; failed=0
run() { # name of the run, scenario, settings
    local n=$1 s=$2; shift 2; install -d -o pet "$W/$n"
    runuser -u pet -- env HOME=/srv/pet "$@" tests/shell/run-headless.sh "tests/shell/wtest-$s.js" "$W/$n" > "$W/$n.log" 2>&1
    echo "ran $n"
}
run all all SHELL_SECS=80 & run deeds1 deeds PART=1 FAKES=1 PET_LANG=ru SHELL_SECS=70 & wait
run deeds2 deeds PART=2 FAKES=1 PET_LANG=ru SHELL_SECS=70 & run meet meet FRESH=1 DESK_PET_WAKE_PY=/nonexistent SHELL_SECS=65 & wait
run jarvis jarvis FAKES=1 PET_LANG=ru SHELL_SECS=80 & run update update PREPARE=tests/shell/update-server.py SHELL_SECS=60 & wait
for n in all deeds1 deeds2 meet jarvis update; do
    bad=$(grep -E 'FAIL|TypeError|ReferenceError|SyntaxError' "$W/$n.log"); ended=$(grep -cE 'step (disable|done)|all done' "$W/$n.log")
    # errors of the shell itself while it closes are not ours
    bad+=$(grep -A6 'JS ERROR' "$W/$n/shell.log" | grep 'desk-pet@clowdy')
    if [ -z "$bad" ] && [ "$ended" -gt 0 ]; then echo "PASS $n: $(grep -c PASS "$W/$n.log") checks"; else
        failed=1; echo "FAIL $n (ended: $ended)"; echo "$bad" | head -20; grep -hE 'JS ERROR|CRITICAL|ERROR' -A4 "$W/$n/shell.log" | head -30; tail -n 8 "$W/$n/shell.log"; tail -n 5 "$W/$n/session.log"; fi
done
[ $failed = 0 ] || tail -n 20 /tmp/logind.log
exit $failed
