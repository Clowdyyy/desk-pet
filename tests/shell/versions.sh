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
run all all SHELL_SECS=80 & run deeds1 deeds PART=1 FAKES=1 PET_LANG=ru SHELL_SECS=60 & wait
run deeds2 deeds PART=2 FAKES=1 PET_LANG=ru SHELL_SECS=60 & run jarvis jarvis FAKES=1 PET_LANG=ru SHELL_SECS=80 & wait
# these two click at the right moment, so they have the computer for themselves
run meet meet FRESH=1 DESK_PET_WAKE_PY=/nonexistent SHELL_SECS=70
run update update PREPARE=tests/shell/update-server.py SHELL_SECS=65
# the autopilot: its frame, cards and stops; its hands on a real window; the whole task through the assistant
run pilot pilot SHELL_SECS=90
run pilot-hands pilot-hands SHELL_SECS=80
run pilot-run pilot-run FAKES=1 PET_LANG=ru SHELL_SECS=100
for e in all:0 deeds1:23 deeds2:38 meet:29 jarvis:0 update:20 pilot:22 pilot-hands:11 pilot-run:12; do n=${e%:*} least=${e#*:} # checks that must pass; the others only have to reach the end
    # there is no login screen in a container, so nothing to lock with
    bad=$(grep -E 'wtest: (FAIL|ERR)|Extension (desk-pet|wtest)@clowdy' "$W/$n.log" "$W/$n/shell.log" -h | grep -v 'Main.screenShield is null' | sort -u); ended=$(grep -cE 'step (disable|done)|all done' "$W/$n.log") passed=$(grep -c 'wtest: PASS' "$W/$n.log")
    # errors of the shell itself while it closes are not ours
    bad+=$(grep -A6 'JS ERROR' "$W/$n/shell.log" | grep 'desk-pet@clowdy')
    if [ -z "$bad" ] && { [ "$least" = 0 ] && [ "$ended" -gt 0 ] || [ "$least" -gt 0 ] && [ "$passed" -ge "$least" ]; }; then echo "PASS $n: $passed checks $(grep -oh 'modal before.*' "$W/$n.log")"; else
        failed=1; grep -h 'wtest: modal' "$W/$n.log"; echo "FAIL $n (ended: $ended, passed: $passed)"; echo "$bad" | head -20; grep -h 'desk-pet@clowdy' "$W/$n/shell.log" | head -8; tail -n 5 "$W/$n/shell.log"; fi
done
exit $failed
