#!/usr/bin/env python3
"""Gmail unread watcher for desk-pet -> ~/.cache/desk-pet/mail.json

Uses the Google account from GNOME Online Accounts (OAuth token over D-Bus,
IMAP XOAUTH2). Read-only: the mailbox is selected read-only and headers are
fetched with BODY.PEEK, so nothing gets marked as read. No subjects or bodies
are stored, only sender display names. Tokens are never written or logged.
"""
import email.header
import email.utils
import imaplib
import json
import os
import re
import subprocess
import time
from pathlib import Path

sys_path = Path(__file__).resolve().parent
import sys  # noqa: E402
sys.path.insert(0, str(sys_path))
from desk_pet_limits import write_atomic  # noqa: E402

OUT = Path.home() / '.cache' / 'desk-pet' / 'mail.json'
SETTINGS = Path(os.environ.get('XDG_CONFIG_HOME') or Path.home() / '.config') / 'desk-pet.json'
QUERY = 'category:primary is:unread newer_than:1d'


def wanted(path=SETTINGS):
    """Switched off in the settings window -> the mailbox is not touched at all."""
    try:
        return json.loads(Path(path).read_text()).get('mailNotify', True) is not False
    except (OSError, ValueError, AttributeError):
        return True


def sender_name(raw_from):
    """'"Sam K." <a@b.c>' -> 'Sam K.'; bare address -> local part."""
    parts = []
    for text, enc in email.header.decode_header(raw_from or ''):
        parts.append(text.decode(enc or 'utf-8', errors='replace') if isinstance(text, bytes) else text)
    name, addr = email.utils.parseaddr(''.join(parts))
    name = name.strip().strip('"')
    if name:
        return name[:40]
    return (addr.split('@')[0] if addr else 'неизвестно')[:40]


def goa_google():
    """-> (email, access_token) of the first Google account with mail, or None."""
    out = subprocess.run(['gdbus', 'call', '--session', '--dest', 'org.gnome.OnlineAccounts',
                          '--object-path', '/org/gnome/OnlineAccounts',
                          '--method', 'org.freedesktop.DBus.ObjectManager.GetManagedObjects'],
                         capture_output=True, text=True, timeout=15).stdout
    if "'google'" not in out:
        return None
    m = re.search(r"'EmailAddress': <'([^']+)'>", out)
    for path in sorted(set(re.findall(r"'(/org/gnome/OnlineAccounts/Accounts/account_[^']+)'", out))):
        r = subprocess.run(['gdbus', 'call', '--session', '--dest', 'org.gnome.OnlineAccounts',
                            '--object-path', path, '--method',
                            'org.gnome.OnlineAccounts.OAuth2Based.GetAccessToken'],
                           capture_output=True, text=True, timeout=30)
        t = re.search(r"\('([^']+)'", r.stdout)
        if r.returncode == 0 and t and m:
            return m.group(1), t.group(1)
    return None


def read_mail(client):
    """client: logged-in IMAP4 object. -> {'unread_today', 'latest_uid', 'latest': [{uid, from}]}"""
    client.select('INBOX', readonly=True)
    typ, data = client.uid('SEARCH', 'X-GM-RAW', f'"{QUERY}"')
    uids = [int(u) for u in (data[0] or b'').split()] if typ == 'OK' else []
    uids.sort()
    latest = []
    tail = uids[-5:]
    if tail:
        typ, rows = client.uid('FETCH', ','.join(map(str, tail)), '(BODY.PEEK[HEADER.FIELDS (FROM)])')
        for row in rows or []:
            if not isinstance(row, tuple):
                continue
            mu = re.search(rb'UID (\d+)', row[0])
            hdr = row[1].decode('utf-8', errors='replace')
            raw = hdr.split(':', 1)[1].strip() if ':' in hdr else hdr
            if mu:
                latest.append({'uid': int(mu.group(1)), 'from': sender_name(' '.join(raw.split()))})
    latest.sort(key=lambda x: x['uid'])
    return {'unread_today': len(uids), 'latest_uid': uids[-1] if uids else 0, 'latest': latest}


def main(out_path=OUT, account=goa_google, connect=None):
    data = {'updated': int(time.time()), 'ok': False}
    try:
        acc = account()
        if acc:
            addr, tok = acc
            im = connect() if connect else imaplib.IMAP4_SSL('imap.gmail.com', timeout=20)
            try:
                im.authenticate('XOAUTH2', lambda _: f'user={addr}\x01auth=Bearer {tok}\x01\x01'.encode())
                data.update(read_mail(im))
                data['ok'] = True
            finally:
                try:
                    im.logout()
                except Exception:
                    pass
    except Exception:
        pass
    try:
        write_atomic(out_path, data)
    except OSError:
        pass
    return 0


if __name__ == '__main__':
    raise SystemExit(main() if wanted() else 0)
