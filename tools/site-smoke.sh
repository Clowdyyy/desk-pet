#!/usr/bin/env bash
# Smoke check of a built site: bash tools/site-smoke.sh out/site/desk-pet
# Serves the build under its own folder name (as Pages does), opens each language page in headless Chrome
# and fails on a script error or console message, a page whose scripts did not all start,
# a headline in the wrong language, a hero scene that is not running, or a page wider than a 390 px phone.
set -euo pipefail
cd "$(dirname "$0")/.."

[ $# -eq 1 ] && [ -f "$1/index.html" ] || { echo "usage: bash tools/site-smoke.sh <built dir>" >&2; exit 1; }
built=$(realpath "$1")
base=$(basename "$built")
chrome=${CHROME:-$(command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser || true)}
[ -n "$chrome" ] || { echo "smoke: no Chrome found (set CHROME)" >&2; exit 1; }

# files under the build that may answer 404 for now: Task 5 adds it (and empties this list)
NOT_YET_BUILT="js/play.js"

work=$(mktemp -d)
server=
cleanup() {
    [ -n "$server" ] && kill "$server" 2>/dev/null || true
    rm -rf "$work"
}
trap cleanup EXIT

# headless Chrome makes no window narrower than 500 px, so the phone is a 390 px frame
# on a page of the smoke check's own, which copies out what the check reads
mkdir "$work/www"
ln -s "$built" "$work/www/$base"
cat >"$work/www/narrow.html" <<'HTML'
<!doctype html>
<iframe id="f" style="width:390px;height:844px;border:0"></iframe>
<script>
f.src = location.search.slice(1);
const copy = setInterval(() => {
    const body = f.contentDocument?.body;
    if (!body?.dataset.ready || !body.dataset.wide)
        return;
    clearInterval(copy);
    const scene = f.contentDocument.querySelector('#scene')?.dataset.state ?? '';
    Object.assign(document.body.dataset, {ready: body.dataset.ready, wide: body.dataset.wide, scene});
    document.body.append(f.contentDocument.querySelector('h1')?.cloneNode(true) ?? '');
}, 100);
</script>
HTML
port=$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
python3 -m http.server "$port" --bind 127.0.0.1 -d "$work/www" >"$work/server.log" 2>&1 &
server=$!
up=
for _ in $(seq 50); do
    curl -fs -o /dev/null "http://127.0.0.1:$port/$base/" && { up=1; break; }
    sleep 0.1
done
if [ -z "$up" ]; then
    echo "smoke: the local server did not start on port $port"
    cat "$work/server.log"
    exit 1
fi

# visit <name> <url path>: the dumped DOM goes to $work/<name>.html, Chrome's log to $work/<name>.log
# (a fresh profile each time, so no language is saved; the browser asks for English, so / stays English)
visit() {
    timeout 60 "$chrome" --headless=new --disable-gpu --no-first-run --user-data-dir="$work/profile-$1" \
        --accept-lang=en-US,en --window-size=1440,900 --hide-scrollbars \
        --enable-logging=stderr --v=0 --virtual-time-budget=6000 \
        --dump-dom "http://127.0.0.1:$port/$2" >"$work/$1.html" 2>"$work/$1.log"
}

fail=0
for lang in en ru uz; do
    path=$([ "$lang" = en ] && echo '' || echo "$lang/")
    for run in "$lang" "$lang-390"; do
        url=$([ "$run" = "$lang" ] && echo "$base/$path" || echo "narrow.html?$base/$path")
        code=0
        visit "$run" "$url" || code=$?
        if [ "$code" != 0 ]; then
            echo "smoke: Chrome $([ "$code" = 124 ] && echo 'timed out' || echo "exited with $code") on $url"
            tail -n 5 "$work/$run.log"
            fail=1
        fi
    done
    for run in "$lang" "$lang-390"; do
        # Chrome writes every console message as CONSOLE:<line> (older ones CONSOLE(<line>)) with no level, so the page logs nothing at all
        if grep -E 'Uncaught|CONSOLE[(:]' "$work/$run.log"; then
            echo "smoke: console output on $base/$path ($run)"
            fail=1
        fi
    done
    node --input-type=module - "$work/$lang.html" "$work/$lang-390.html" "$lang" "$base/$path" <<'JS' || fail=1
import {readFileSync} from 'node:fs';
import {TEXTS} from './site/js/texts.js';
const [wide, narrow, lang, where] = process.argv.slice(2);
const plain = html => html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, '\u00a0').trim();
let ok = true;
const no = text => { console.log(`smoke: ${text} on ${where}`); ok = false; };
for (const [file, size] of [[wide, ''], [narrow, ' at 390px']]) {
    const dom = readFileSync(file, 'utf8');
    if (!/<body[^>]*\sdata-ready="1"/.test(dom))
        no(`no data-ready${size}`);
    const scene = size ? /<body[^>]*\sdata-scene="(\w*)"/.exec(dom)?.[1] : /<div\b(?=[^>]*\sid="scene")[^>]*\sdata-state="(\w*)"/.exec(dom)?.[1];
    if (scene !== 'running')
        no(`the hero scene is ${JSON.stringify(scene ?? null)}, not "running"${size}`);
    const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(dom)?.[1];
    if (h1 === undefined || plain(h1) !== plain(TEXTS['hero.title'][lang]))
        no(`headline is ${JSON.stringify(h1 && plain(h1))}, not ${JSON.stringify(plain(TEXTS['hero.title'][lang]))}${size}`);
}
const width = Number(/<body[^>]*\sdata-wide="(\d+)"/.exec(readFileSync(narrow, 'utf8'))?.[1]);
if (!(width <= 390))
    no(`page is ${width || '?'} px wide at 390`);
process.exit(ok ? 0 : 1);
JS
done

# every file the pages asked for was there (a missing import of scene.js or play.js would otherwise go unnoticed)
while read -r file; do
    case " $NOT_YET_BUILT " in *" ${file#"$base"/} "*) continue ;; esac
    echo "smoke: 404 for /$file"
    fail=1
done < <(sed -nE 's#.*"GET /([^ ?"]*)[^"]*" 404 .*#\1#p' "$work/server.log" | grep -v 'favicon\.ico$' | sort -u)

[ "$fail" = 0 ] || exit 1
echo "smoke ok: en ru uz, 390px"
