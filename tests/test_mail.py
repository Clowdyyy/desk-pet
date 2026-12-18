import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'extension' / 'desk-pet@clowdy'))
import desk_pet_mail as M  # noqa: E402


class FakeImap:
    def __init__(self, uids=b'101 105 103', fail=False):
        self.uids, self.fail, self.calls = uids, fail, []

    def authenticate(self, mech, cb):
        self.calls.append(('auth', mech, cb(None)))
        if self.fail:
            raise OSError('nope')

    def select(self, box, readonly=False):
        self.calls.append(('select', box, readonly))
        return 'OK', [b'1']

    def uid(self, cmd, *args):
        self.calls.append(('uid', cmd) + args)
        if cmd == 'SEARCH':
            return 'OK', [self.uids]
        return 'OK', [
            (b'1 (UID 103 BODY[HEADER.FIELDS (FROM)] {30}', b'From: "Sam K." <sam@example.com>\r\n\r\n'),
            b')',
            (b'2 (UID 105 BODY[HEADER.FIELDS (FROM)] {40}', b'From: =?UTF-8?B?0JDQvdC90LA=?= <anna@example.com>\r\n\r\n'),
            b')',
            (b'3 (UID 101 BODY[HEADER.FIELDS (FROM)] {20}', b'From: noreply@shop.example\r\n\r\n'),
            b')',
        ]

    def logout(self):
        self.calls.append(('logout',))


class MailTests(unittest.TestCase):
    def test_sender_name(self):
        self.assertEqual(M.sender_name('"Sam K." <sam@example.com>'), 'Sam K.')
        self.assertEqual(M.sender_name('=?UTF-8?B?0JDQvdC90LA=?= <anna@example.com>'), 'Анна')
        self.assertEqual(M.sender_name('noreply@shop.example'), 'noreply')

    def test_read_mail_is_read_only_and_sorted(self):
        im = FakeImap()
        r = M.read_mail(im)
        self.assertIn(('select', 'INBOX', True), im.calls)
        fetch = [c for c in im.calls if c[:2] == ('uid', 'FETCH')][0]
        self.assertIn('BODY.PEEK', fetch[3])
        self.assertEqual(r['unread_today'], 3)
        self.assertEqual(r['latest_uid'], 105)
        self.assertEqual([x['uid'] for x in r['latest']], [101, 103, 105])
        self.assertEqual(r['latest'][-1]['from'], 'Анна')

    def test_main_writes_without_token(self):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / 'mail.json'
            M.main(out_path=out, account=lambda: ('me@example.com', 'TOKEN-SECRET'), connect=lambda: FakeImap())
            text = out.read_text()
            data = json.loads(text)
            self.assertTrue(data['ok'])
            self.assertEqual(data['latest_uid'], 105)
            self.assertNotIn('TOKEN-SECRET', text)

    def test_main_no_account_or_failure(self):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / 'mail.json'
            self.assertEqual(M.main(out_path=out, account=lambda: None), 0)
            self.assertFalse(json.loads(out.read_text())['ok'])
            M.main(out_path=out, account=lambda: ('a@b.c', 't'), connect=lambda: FakeImap(fail=True))
            self.assertFalse(json.loads(out.read_text())['ok'])

    def test_switched_off(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 's.json'
            self.assertTrue(M.wanted(p))
            p.write_text('{"mailNotify": false}')
            self.assertFalse(M.wanted(p))
            p.write_text('[]')
            self.assertTrue(M.wanted(p))


if __name__ == '__main__':
    unittest.main()
