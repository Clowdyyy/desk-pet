"""desk_pet_update.py: the signature, what counts as new, and a whole update in a throwaway home."""
import base64
import http.server
import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_install import FAKES  # noqa: E402
from update_tools import EXT, ROOT, Signer, feed, pack, update  # noqa: E402

KEY = Signer()


class Signature(unittest.TestCase):
    def test_known_vectors(self):  # RFC 8032, section 7.1
        for public, message, sig in [
            ('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a', '',
             'e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b'),
            ('3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c', '72',
             '92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00'),
        ]:
            p, m, s = map(bytes.fromhex, (public, message, sig))
            self.assertTrue(update.signed(p, m, s))
            self.assertFalse(update.signed(p, m + b'x', s))
            self.assertFalse(update.signed(p, m, s[:32] + (int.from_bytes(s[32:], 'little') + update.L).to_bytes(32, 'little')))
            self.assertFalse(update.signed(p, m, s[:-1]))

    def test_minisign(self):
        good = KEY.minisign(b'hello')
        update.verify(b'hello', good, KEY.key)
        other = Signer(b'a thief')
        lines = base64.b64decode(good).decode().splitlines()
        lines[2] = 'trusted comment: changed'
        for data, sig, key in [(b'hello!', good, KEY.key), (b'hello', good, other.key), (b'hello', other.minisign(b'hello'), KEY.key), (b'hello', '', KEY.key),
                               (b'hello', 'not base64', KEY.key), (b'hello', base64.b64encode('\n'.join(lines).encode()).decode(), KEY.key), (b'hello', good, None)]:
            with self.assertRaises(update.Refused):
                update.verify(data, sig, key)

    def test_same_key_as_the_app(self):
        conf = json.loads((ROOT / 'app/src-tauri/tauri.conf.json').read_text())['plugins']['updater']
        self.assertEqual(base64.b64decode(conf['pubkey']).decode().splitlines()[1], update.KEY)
        self.assertEqual(conf['endpoints'], [update.FEED])

    def test_versions(self):
        for a, b, yes in [('1.0.1', '1.0.0', 1), ('1.10.0', '1.9.9', 1), ('2.0.0', '1.9.9', 1), ('1.0.0', '1.0.0', 0), ('0.9.9', '1.0.0', 0), ('1.0.1', None, 0), ('x', '1.0.0', 0), (None, '1.0.0', 0)]:
            self.assertEqual(update.newer(a, b), bool(yes), (a, b))

    def test_one_version_everywhere(self):
        cargo = (ROOT / 'app/src-tauri/Cargo.toml').read_text().split('version = "', 1)[1].split('"', 1)[0]
        self.assertEqual(update.mine()['version-name'], cargo)
        self.assertTrue(update.number(cargo))


class WholeUpdate(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix='desk pet ')
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        fakes = self.home / 'bin'
        fakes.mkdir()
        for name, body in FAKES.items():
            (fakes / name).write_text(f'#!/bin/bash\n{body}\n')
            (fakes / name).chmod(0o755)
        self.env = {'HOME': str(self.home), 'PATH': f'{fakes}:{os.environ["PATH"]}', 'LANG': 'C.UTF-8'}
        self.files = files = {}

        class Server(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                data = files.get(self.path)
                self.send_response(200 if data else 404)
                self.send_header('Content-Length', str(len(data or b'')))
                self.end_headers()
                self.wfile.write(data or b'')

            def log_message(self, *a):
                pass
        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Server)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.base = f'http://127.0.0.1:{server.server_port}/'
        subprocess.run(['bash', str(ROOT / 'install.sh')], env=self.env, check=True, capture_output=True)
        self.ext = self.home / '.local/share/gnome-shell/extensions/desk-pet@clowdy'
        self.point(self.ext)

    def point(self, ext):  # the installed copy asks this server and trusts the key of the tests
        f = ext / 'desk_pet_update.py'
        f.write_text(f.read_text().replace(update.FEED, self.base + 'latest.json').replace(update.FILES, self.base + 'files/').replace(update.KEY, KEY.key))

    def offer(self, data, version='9.9.9', signer=KEY, url='files/new.tar.gz', **more):
        self.files['/' + url] = data
        self.files['/latest.json'] = feed(version, self.base + url, signer.minisign(data), **more)

    def run_it(self, what, script=None):
        r = subprocess.run([sys.executable, '-I', str(script or self.ext / 'desk_pet_update.py'), what], env=self.env, capture_output=True, text=True)
        self.assertEqual(r.stderr, '')
        return [json.loads(x) for x in r.stdout.splitlines()]

    def version(self):
        return json.loads((self.ext / 'metadata.json').read_text())['version-name']

    def test_update(self):
        self.offer(pack('9.9.9'))
        self.assertEqual(self.run_it('check'), [{'type': 'news', 'version': '9.9.9', 'notes': '## New\n- Learned to update'}])
        out = self.run_it('install')
        self.assertEqual(out[-1], {'type': 'done', 'version': '9.9.9'}, out)
        parts = [m['part'] for m in out[:-1]]
        self.assertEqual((parts, parts[-1]), (sorted(parts), 1))
        self.assertEqual(self.version(), '9.9.9')
        self.point(self.ext)
        self.assertEqual(self.run_it('check'), [{'type': 'none'}])

    def test_refused(self):
        before, good = self.version(), pack('9.9.9')
        self.offer(good)
        self.files['/files/new.tar.gz'] = good[:-1] + bytes([good[-1] ^ 1])
        tries = [('changed on the way', self.run_it('install'))]
        for name, data, more in [('another key', good, {'signer': Signer(b'a thief')}), ('an old one called new', pack('9.9.9', says='0.1.0'), {}),
                                 ('another place', good, {'url': 'elsewhere/new.tar.gz'}), ('not an archive', b'hello', {})]:
            self.offer(data, **more)
            tries.append((name, self.run_it('install')))
        for name, out in tries:
            self.assertEqual(out[-1]['type'], 'error', name)
            self.assertEqual(self.version(), before, name)

    def test_nothing_to_offer(self):
        self.assertEqual(self.run_it('check')[0]['type'], 'error')  # the server has no such file
        for version, more in [('0.0.1', {}), (self.version(), {}), ('9.9.9', {'shell': ['99']})]:
            self.offer(b'x', version, **more)
            self.assertEqual(self.run_it('check'), [{'type': 'none'}], version)

    def test_linked_folder_is_left_to_git(self):
        link = self.home / 'linked'
        link.symlink_to(self.ext)
        self.offer(pack('9.9.9'))
        self.assertEqual(self.run_it('install', link / 'desk_pet_update.py'), [{'type': 'linked'}])


if __name__ == '__main__':
    unittest.main()
