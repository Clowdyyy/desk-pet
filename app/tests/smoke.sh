#!/bin/bash
# The same walk on a real Mac: start, click, type, carry, update. Needs cliclick.
[ -n "$GITHUB_ACTIONS" ] || { echo 'Only for the throw-away machines of GitHub: it moves the mouse.'; exit 1; }
old=$1 out=$2; mkdir -p "$out/app"; out=$(cd "$out" && pwd); export GHOSTLING_LOG="$out/pet.log"; failed=0
check() { if [ -n "$2" ]; then echo "PASS $1 $2"; else echo "FAIL $1"; failed=$((failed + 1)); fi; }
wait_for() { for _ in $(seq $(($2 * 5))); do l=$(tail -n +"$((${3:-0} + 1))" "$GHOSTLING_LOG" 2>/dev/null | grep -m1 -E "$1") && { echo "$l"; return; }; sleep 0.2; done; }
shot() { screencapture -x "$out/$1.png"; }
tar -xzf "$old" -C "$out/app"; app="$out/app/Ghostling.app"
codesign --verify --deep "$app" && check signed yes
cliclick m:200,200
"$app/Contents/MacOS/ghostling" > "$out/stderr.txt" 2>&1 &
ready=$(wait_for '^ready' 60); check started "$ready"; sleep 2; shot 1-hello
[ -n "$ready" ] || { cat "$out/stderr.txt"; exit 1; }
first=$(echo "$ready" | cut -d' ' -f2); xy=$(echo "$ready" | cut -d' ' -f4); x=${xy%,*} y=${xy#*,}
cliclick m:"$x,$y" w:400 c:"$x,$y"
check "a click opens the question" "$(wait_for '^ask open' 5)"; sleep 0.6
cliclick t:'what time is it'; sleep 0.3; shot 2-ask; cliclick w:300 kp:return
[ -n "$(wait_for '^ask what' 2)" ] || { echo 'NOTE the first Enter got lost'; cliclick w:300 kp:return; }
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

# pictures of the real windows, for the project page
conf="$HOME/Library/Application Support/io.github.clowdyyy.ghostling/settings.json"
for lang in en ru; do
  pkill -x ghostling; sleep 1
  echo "{\"lang\":\"$lang\",\"lastVersion\":\"0.9.1\",\"updates\":false}" > "$conf"
  n=$(wc -l < "$GHOSTLING_LOG"); "$app/Contents/MacOS/ghostling" >> "$out/stderr.txt" 2>&1 &
  at=$(wait_for '^ready' 30 "$n"); [ -n "$at" ] || { check "starts in $lang" ""; continue; }
  xy=$(echo "$at" | cut -d' ' -f4)
  cliclick m:"$xy" w:400 rc:"$xy"; check "a right click opens the menu" "$(wait_for '^menu open' 5 "$n")"; sleep 1; shot "p-menu-$lang"; cliclick kp:esc
  [ -n "$(wait_for '^menu closed' 2 "$n")" ] || { echo 'NOTE the first Esc got lost'; cliclick w:300 kp:esc; }
  check "Esc closes the menu" "$(wait_for '^menu closed' 3 "$n")"; sleep 0.5
  cliclick c:"$xy"; check "a click works after the menu" "$(wait_for '^ask open' 5 "$n")"; sleep 1; shot "p-ask-$lang"; cliclick kp:esc
  for page in look behaviour look flames assistant updates; do "$app/Contents/MacOS/ghostling" --settings=$page >> "$out/stderr.txt" 2>&1 & sleep 3; shot "p-$page-$lang"; done
done
echo '--- log'; grep -v '^frame' "$GHOSTLING_LOG"; cat "$out/stderr.txt"; exit $failed
