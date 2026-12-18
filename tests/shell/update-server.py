#!/usr/bin/env python3
"""For wtest-update.js: gives the pet in the test folder a newer version. The first file is damaged on purpose.
Started by run-headless.sh with PREPARE=tests/shell/update-server.py"""
import http.server
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from update_tools import Signer, feed, pack, update  # noqa: E402

root, port = Path(sys.argv[1]), 8124
base, key = f'http://127.0.0.1:{port}/', Signer()
trust = lambda text: text.replace(update.FEED, base + 'latest.json').replace(update.FILES, base + 'files/').replace(update.KEY, key.key)
mine = root / 'data/gnome-shell/extensions/desk-pet@clowdy/desk_pet_update.py'
mine.write_text(trust(mine.read_text()))
# the new one differs in a part that the main file only imports: that must be read anew too
data = pack('9.9.9', change={'desk_pet_update.py': trust, 'logic.js': lambda t: t + "\nglobalThis.deskPetNew = '9.9.9';\n",
                             'stylesheet.css': lambda t: t.replace('border-radius: 3px', 'border-radius: 9px')})
signature, asked = key.minisign(data), []


class Server(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/latest.json':
            out = feed('9.9.9', base + 'files/new.tar.gz', signature, notes='## New\n- Comes to you on the other monitor\n- A happier face')
        else:
            asked.append(self.path)
            out = data if len(asked) > 1 else data[:-1] + b'?'
        self.send_response(200)
        self.send_header('Content-Length', str(len(out)))
        self.end_headers()
        self.wfile.write(out)


http.server.ThreadingHTTPServer(('127.0.0.1', port), Server).serve_forever()
