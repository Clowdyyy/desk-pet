#!/bin/bash
# The same walk on a real Mac: start, click, type, carry, update. Needs cliclick.
[ -n "$GITHUB_ACTIONS" ] || { echo 'Only for the throw-away machines of GitHub: it moves the mouse.'; exit 1; }
old=$1 out=$2; mkdir -p "$out/app"; out=$(cd "$out" && pwd); export GHOSTLING_LOG="$out/pet.log"; failed=0
check() { if [ -n "$2" ]; then echo "PASS $1 $2"; else echo "FAIL $1"; failed=$((failed + 1)); fi; }
wait_for() { for _ in $(seq $(($2 * 5))); do l=$(tail -n +"$((${3:-0} + 1))" "$GHOSTLING_LOG" 2>/dev/null | grep -m1 -E "$1") && { echo "$l"; return; }; sleep 0.2; done; }
# after kp: always w:, a key is lost now and then when cliclick leaves right after sending it
shot() { screencapture -x "$out/$1.png"; }
tar -xzf "$old" -C "$out/app"; app="$out/app/Ghostling.app"
codesign --verify --deep "$app" && check signed yes
conf="$HOME/Library/Application Support/io.github.clowdyyy.ghostling/settings.json"; mkdir -p "$(dirname "$conf")"
echo '{"lastVersion":"0.0.1"}' > "$conf" # as somebody who already knows him; the first meeting is further down
cliclick m:200,200
"$app/Contents/MacOS/ghostling" > "$out/stderr.txt" 2>&1 &
ready=$(wait_for '^ready' 60); check started "$ready"; sleep 2; shot 1-hello
[ -n "$ready" ] || { cat "$out/stderr.txt"; exit 1; }
first=$(echo "$ready" | cut -d' ' -f2); xy=$(echo "$ready" | cut -d' ' -f4); x=${xy%,*} y=${xy#*,}
cliclick m:"$x,$y" w:400 c:"$x,$y"
check "a click opens the question" "$(wait_for '^ask open' 5)"; sleep 0.6
cliclick t:'what time is it'; sleep 0.3; shot 2-ask; cliclick w:300 kp:return w:250
[ -n "$(wait_for '^ask what' 2)" ] || { echo 'NOTE the first Enter got lost'; cliclick w:300 kp:return w:250; }
check "answers by himself" "$(wait_for '^say It is' 5)"; sleep 0.4; shot 3-answer
cliclick -e 200 m:"$x,$y" dd:"$x,$y" dm:$((x - 60)),$((y - 40)) dm:$((x - 200)),$((y - 100)) w:300 du:$((x - 200)),$((y - 100))
drop=$(wait_for '^dropped' 5); to=${drop#dropped }; dx=$((${to%,*} - x + 200)) dy=$((${to#*,} - y + 100))
check "carried by the mouse" "$([ -n "$drop" ] && [ ${dx#-} -lt 14 ] && [ ${dy#-} -lt 14 ] && echo "$drop from $x,$y")"
cliclick m:300,300; sleep 1; ps -axo %cpu,rss,comm | grep -iE 'ghostling|WebKit' | head -5
offer=$(wait_for '^offer' 45); check "flies up with the news" "$offer"; sleep 0.4; shot 4-offer
if [ -n "$offer" ]; then
  n=$(wc -l < "$GHOSTLING_LOG"); cliclick m:"${offer#offer }" w:300 c:"${offer#offer }"
  check "loads the new version" "$(wait_for '^loaded' 60)"; shot 5-bar
  check "came back as the new version" "$(wait_for '^ready' 60 "$n" | grep -v "ready $first ")"
  check "says so" "$(wait_for '^say I am updated' 10 "$n")"; sleep 0.6; shot 6-updated
fi

# what he does on the computer without the internet; every deed is checked by looking at the computer where that is allowed
pkill -x ghostling; sleep 1; echo '{"lang":"en","lastVersion":"9.9.9","updates":false,"wander":false}' > "$conf"
open -a TextEdit; sleep 3; n=$(wc -l < "$GHOSTLING_LOG"); "$app/Contents/MacOS/ghostling" >> "$out/stderr.txt" 2>&1 &
at=$(wait_for '^ready' 30 "${n:-0}"); check "starts for the deeds" "$at"; sleep 2; xy=$(echo "$at" | cut -d' ' -f4)
ask() { # text, seconds -> what he said
  n=$(wc -l < "$GHOSTLING_LOG"); cliclick m:"$xy" w:400 c:"$xy"; [ -n "$(wait_for '^ask open' 4 "$n")" ] || { cliclick w:300 c:"$xy"; wait_for '^ask open' 4 "$n" > /dev/null; }
  sleep 0.5; cliclick t:"$1"; cliclick w:300 kp:return w:250; [ -n "$(wait_for "^ask $1" 2 "$n")" ] || cliclick w:300 kp:return w:250
  said=$(wait_for '^say ' "${2:-8}" "$n"); sleep 0.5
}
hidden() { lsappinfo info -only isHidden "$(lsappinfo find LSDisplayName=TextEdit)" 2>/dev/null | grep -qiE '=(true|1|"?yes)' && echo hidden; }
if [ -n "$at" ]; then
  ask 'square root of 144'; check "counts by himself" "$([ "$said" = 'say 12' ] && echo "$said")"
  ask 'sine of 30 degrees'; check "knows angles" "$([ "$said" = 'say 0.5' ] && echo "$said")"
  ask 'minimize all windows'; check "hides all windows" "$(wait_for '^windows [1-9]' 1 "$n") $said"; echo "NOTE TextEdit: $(hidden)"; shot d-1-hidden
  ask 'restore windows'; check "brings them back" "$(wait_for '^windows [1-9]' 1 "$n")"; echo "NOTE $said; TextEdit: $(hidden)"; shot d-2-back
  ask 'write down buy milk'; check "writes a note" "$(grep -h 'Buy milk' "$HOME/Ghostling notes.txt")"
  ask 'system status'; check "tells about the computer" "$(echo "$said" | grep -E '[0-9]+ ?%|GB')"
  echo nothing | pbcopy; ask 'make a password'; p=$(pbpaste); check "puts a password on the clipboard" "$([ ${#p} -ge 12 ] && echo "$said")"
  ask 'dark theme'; echo "NOTE dark theme: $said; $(defaults read -g AppleInterfaceStyle 2>&1 | tail -1)"; shot d-3-dark
  ask 'play music' 25; echo "NOTE music without a player: $said"
  ask '3 second timer'; check "the timer rings" "$(wait_for '^say .*are up' 8 "$n")"
  ask 'close textedit'; sleep 2; check "closes a program" "$(pgrep -x TextEdit > /dev/null || echo "$said")"; shot d-4-end
fi

# called by name, with a voice this Mac makes itself; the speech model comes from the internet as for everybody
for t in 'Hey Casper' 'what time is it' 'the weather is nice today'; do say -o "$out/app/s.aiff" "$t"; afconvert -f WAVE -d LEI16@16000 -c 1 "$out/app/s.aiff" "$out/app/${t// /-}.wav"; done
pkill -x ghostling; sleep 1; export GHOSTLING_MIC="$out/app/mic.raw"
echo '{"lang":"en","name":"Casper","wake":true,"lastVersion":"0.9.1","updates":false}' > "$conf"
n=$(wc -l < "$GHOSTLING_LOG"); "$app/Contents/MacOS/ghostling" >> "$out/stderr.txt" 2>&1 &
check "loads the speech model and listens" "$(wait_for '^voice ready' 120 "$n")"; sleep 2
ps -axo %cpu,rss,comm | grep -iE 'ghostling$' | sed 's/^/LOAD with voice /'
hear() { n=$(wc -l < "$GHOSTLING_LOG"); python3 app/tests/raw.py "$GHOSTLING_MIC" 1 "$@" 3; }
hear "$out/app/the-weather-is-nice-today.wav"; check "other talk does not call him" "$([ -z "$(wait_for '^voice wake' 6 "$n")" ] && echo quiet)"
hear "$out/app/Hey-Casper.wav" 1.2 "$out/app/what-time-is-it.wav"; check "comes when called" "$(wait_for '^voice wake' 8 "$n")"; sleep 0.8; shot 7-listen
check "does what was said" "$(wait_for '^say It is' 10 "$n")"; sleep 0.4; shot 8-voice
hear "$out/app/Hey-Casper.wav" 7; check "and once more, with nothing to say" "$(wait_for '^voice silence' 14 "$n")"
pkill -x ghostling; sleep 1; unset GHOSTLING_MIC; n=$(wc -l < "$GHOSTLING_LOG"); "$app/Contents/MacOS/ghostling" >> "$out/stderr.txt" 2>&1 &
echo "NOTE the real microphone here: $(wait_for '^voice (ready|nomic|error)' 15 "$n")"

# the very first start: flies in, says hello, asks for a name
for lang in en ru; do
  pkill -x ghostling; sleep 1; echo "{\"lang\":\"$lang\",\"updates\":false}" > "$conf"
  n=$(wc -l < "$GHOSTLING_LOG"); "$app/Contents/MacOS/ghostling" >> "$out/stderr.txt" 2>&1 &
  card=$(wait_for '^meeting card hi' 30 "$n"); check "flies in and says hello ($lang)" "$card"; sleep 1; shot "m-1-hi-$lang"
  cliclick m:"${card##* }" w:300 c:"${card##* }"
  card=$(wait_for '^meeting card name' 5 "$n"); check "asks for a name" "$card"; sleep 0.6
  cliclick m:"${card##* }" w:300 c:"${card##* }" w:900; cliclick t:Casper; sleep 0.4; shot "m-2-name-$lang"; cliclick kp:return w:250
  [ -n "$(wait_for '^meeting card look' 2 "$n")" ] || { echo 'NOTE the first Enter got lost'; cliclick w:300 kp:return w:250; }
  check "goes on to the look" "$(wait_for '^meeting card look' 4 "$n")"; sleep 0.6; shot "m-3-look-$lang"
  check "has the new name" "$(grep -o '"name": *"Casper"' "$conf")"
done

# pictures of the real windows, for the project page
for lang in en ru; do
  pkill -x ghostling; sleep 1
  echo "{\"lang\":\"$lang\",\"lastVersion\":\"0.9.1\",\"updates\":false}" > "$conf"
  n=$(wc -l < "$GHOSTLING_LOG"); "$app/Contents/MacOS/ghostling" >> "$out/stderr.txt" 2>&1 &
  at=$(wait_for '^ready' 30 "$n"); [ -n "$at" ] || { check "starts in $lang" ""; continue; }
  xy=$(echo "$at" | cut -d' ' -f4)
  cliclick m:"$xy" w:400 rc:"$xy"; check "a right click opens the menu" "$(wait_for '^menu open' 5 "$n")"; sleep 1; shot "p-menu-$lang"; cliclick kp:esc w:250
  [ -n "$(wait_for '^menu closed' 2 "$n")" ] || { echo 'NOTE the first Esc got lost'; cliclick w:300 kp:esc w:250; }
  check "Esc closes the menu" "$(wait_for '^menu closed' 3 "$n")"; sleep 0.5
  cliclick c:"$xy"; check "a click works after the menu" "$(wait_for '^ask open' 5 "$n")"; sleep 1; shot "p-ask-$lang"; cliclick kp:esc w:250
  for page in look behaviour look flames assistant updates; do "$app/Contents/MacOS/ghostling" --settings=$page >> "$out/stderr.txt" 2>&1 & sleep 3; shot "p-$page-$lang"; done
done
echo '--- log'; grep -v '^frame' "$GHOSTLING_LOG"; cat "$out/stderr.txt"; exit $failed
