#!/bin/bash
# Makes a DRAFT release with the files for Linux, Windows and macOS. Nobody sees it until it is published on GitHub.
#   tools/release.sh notes.md
# The programs are built by GitHub; the signing key never leaves this computer.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
REPO=Clowdyyy/desk-pet
KEY=${GHOSTLING_KEY:-$HOME/.config/desk-pet-release/update.key}
NOTES=${1:?"give me a file with the notes"}
[ -f "$KEY" ] || { echo "No signing key at $KEY"; exit 1; }
[ -f "$NOTES" ] || { echo "No file $NOTES"; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "Commit your changes first"; exit 1; }
V=$(sed -n 's/^version = "\(.*\)"/\1/p' app/src-tauri/Cargo.toml | head -1)
grep -q "\"version-name\": \"$V\"" extension/desk-pet@clowdy/metadata.json || { echo "metadata.json has another version-name than $V"; exit 1; }
SHA=$(git rev-parse HEAD)
git fetch -q origin main
[ "$(git rev-parse origin/main)" = "$SHA" ] || { echo "Push to main first"; exit 1; }
if gh release view "v$V" -R $REPO >/dev/null 2>&1; then echo "Release v$V already exists. Raise the version in app/src-tauri/Cargo.toml"; exit 1; fi

run() { gh run list -R $REPO -w release.yml -c "$SHA" -L 1 --json databaseId --jq '.[0].databaseId // empty'; }
id=$(run)
if [ -z "$id" ]; then
    gh workflow run release.yml -R $REPO --ref main
    for _ in $(seq 30); do sleep 2; id=$(run); [ -z "$id" ] || break; done
fi
echo "Building: https://github.com/$REPO/actions/runs/$id"
gh run watch "$id" -R $REPO --interval 30 --exit-status >/dev/null

OUT=$(mktemp -d)
gh run download "$id" -R $REPO -D "$OUT/in"
mv "$OUT"/in/*/* "$OUT/"; rm -r "$OUT/in"
git archive --prefix="Ghostling-$V/" -o "$OUT/Ghostling-$V-linux-gnome.tar.gz" HEAD install.sh uninstall.sh extension data README.md README.ru.md README.uz.md LICENSE

win="Ghostling-$V-windows-setup.exe" mac="Ghostling-$V-macos-update.tar.gz" linux="Ghostling-$V-linux-gnome.tar.gz"
for f in "$win" "$mac" "$linux"; do
    (cd app && npx tauri signer sign -f "$KEY" -p "" "$OUT/$f" >/dev/null)
done
python3 -I - "$OUT" "$V" "$NOTES" "https://github.com/$REPO/releases/download/v$V" "$win" "$mac" "$linux" <<'PY'
import datetime, json, pathlib, sys
out, v, notes, url, win, mac, linux = sys.argv[1:]
one = lambda f: {'signature': pathlib.Path(out, f + '.sig').read_text().strip(), 'url': f'{url}/{f}'}
pathlib.Path(out, 'latest.json').write_text(json.dumps({
    'version': v, 'notes': pathlib.Path(notes).read_text().split('\n|')[0].strip(), # he shows the beginning in his card: no tables there
    'pub_date': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
    'platforms': {'windows-x86_64': one(win), 'darwin-aarch64': one(mac), 'darwin-x86_64': one(mac),
                  'linux-gnome': {**one(linux), 'shell': json.load(open('extension/desk-pet@clowdy/metadata.json'))['shell-version']}},
}, ensure_ascii=False, indent=1))
PY
rm "$OUT"/*.sig
ls -lh "$OUT"
gh release create "v$V" -R $REPO --draft --target "$SHA" --title "Ghostling $V" --notes-file "$NOTES" "$OUT"/*
echo "The draft is ready. Look at it and press Publish: https://github.com/$REPO/releases"
