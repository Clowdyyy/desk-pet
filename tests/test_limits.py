import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'extension' / 'desk-pet@clowdy'))
import desk_pet_limits as L  # noqa: E402

BOTH = {'claude': True, 'codex': True}

FIX = ROOT / 'tests' / 'fixtures'


def creds(tmp, expires_in_s):
    p = Path(tmp) / 'creds.json'
    p.write_text(json.dumps({'claudeAiOauth': {'accessToken': 'tok-SECRET',
                                               'expiresAt': int((time.time() + expires_in_s) * 1000)}}))
    return p


class LimitsTests(unittest.TestCase):
    def test_codex_latest_rate_limits(self):
        with tempfile.TemporaryDirectory() as d:
            sub = Path(d) / '2026' / '12' / '16'
            sub.mkdir(parents=True)
            (sub / 'rollout-a.jsonl').write_text((FIX / 'codex_session.jsonl').read_text())
            r = L.read_codex(Path(d))
        self.assertEqual(r, {'five_hour': {'used': 3.0, 'resets_at': 1796939145},
                             'seven_day': {'used': 0.0, 'resets_at': 1797525945}})

    def test_codex_no_sessions(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertIsNone(L.read_codex(Path(d)))
            self.assertIsNone(L.read_codex(Path(d) / 'missing'))

    def test_claude_parse(self):
        with tempfile.TemporaryDirectory() as d:
            fixture = json.loads((FIX / 'claude_usage.json').read_text())
            seen = {}

            def fetch(url, headers):
                seen.update(headers)
                return fixture
            r = L.read_claude(creds(d, 3600), fetch=fetch, now=time.time())
        self.assertEqual(r['five_hour'], {'used': 53.0, 'resets_at': 1797424800})
        self.assertEqual(r['seven_day'], {'used': 92.0, 'resets_at': 1797447600})
        self.assertEqual(seen['Authorization'], 'Bearer tok-SECRET')

    def test_claude_expired_token(self):
        with tempfile.TemporaryDirectory() as d:
            def fetch(url, headers):
                raise AssertionError('must not fetch')
            self.assertIsNone(L.read_claude(creds(d, -10), fetch=fetch, now=time.time()))

    def test_claude_network_error(self):
        with tempfile.TemporaryDirectory() as d:
            def fetch(url, headers):
                raise OSError('offline')
            self.assertIsNone(L.read_claude(creds(d, 3600), fetch=fetch, now=time.time()))

    def test_write_atomic(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'sub' / 'limits.json'
            L.write_atomic(p, {'a': 1})
            self.assertEqual(json.loads(p.read_text()), {'a': 1})
            self.assertEqual([x for x in os.listdir(p.parent) if x.endswith('.tmp')], [])

    def test_main_never_fails(self):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / 'limits.json'
            orig = (L.read_codex, L.read_claude)
            try:
                L.read_codex = lambda *a, **k: (_ for _ in ()).throw(RuntimeError('x'))
                L.read_claude = lambda *a, **k: (_ for _ in ()).throw(RuntimeError('y'))
                self.assertEqual(L.main(out_path=out, retry_delay=0, found=BOTH), 0)
            finally:
                L.read_codex, L.read_claude = orig
            data = json.loads(out.read_text())
            self.assertIsNone(data['claude'])
            self.assertIsNone(data['codex'])
            self.assertNotIn('SECRET', out.read_text())

    def test_main_keeps_recent_claude_on_failure(self):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / 'limits.json'
            prev = {'five_hour': {'used': 40.0, 'resets_at': 1}}
            out.write_text(json.dumps({'updated': int(time.time()) - 60, 'claude': prev,
                                       'claude_at': int(time.time()) - 600, 'codex': None}))
            orig = (L.read_codex, L.read_claude)
            try:
                L.read_codex = lambda *a, **k: None
                L.read_claude = lambda *a, **k: None
                L.main(out_path=out, retry_delay=0, found=BOTH)
                self.assertEqual(json.loads(out.read_text())['claude'], prev)
                # too old (> 30 min): dropped
                data = json.loads(out.read_text())
                data['claude_at'] = int(time.time()) - 3600
                out.write_text(json.dumps(data))
                L.main(out_path=out, retry_delay=0, found=BOTH)
                self.assertIsNone(json.loads(out.read_text())['claude'])
            finally:
                L.read_codex, L.read_claude = orig

    def test_without_agents_nothing_is_touched(self):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / 'limits.json'
            orig = (L.read_codex, L.read_claude)
            try:
                L.read_codex = L.read_claude = lambda *a, **k: self.fail('nothing to read here')
                L.main(out_path=out, found={'claude': False, 'codex': False})
            finally:
                L.read_codex, L.read_claude = orig
            data = json.loads(out.read_text())
            self.assertEqual(data['detected'], {'claude': False, 'codex': False})
            self.assertIsNone(data['claude'])


if __name__ == '__main__':
    unittest.main()
