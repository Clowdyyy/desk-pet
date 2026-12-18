#!/usr/bin/env python3
"""New versions of the pet, from the releases on GitHub.

  desk_pet_update.py check     -> {"type": "news", "version", "notes"} | {"type": "none"} | {"type": "linked"} | {"type": "error", "text"}
  desk_pet_update.py install   -> {"type": "progress", "part": 0..1} ... then {"type": "done", "version"} | {"type": "error", "text"}

An update is installed only if it is signed with the key whose public half is below (the same one the
Windows and macOS versions use) and really is the newer version it says it is. Nothing here needs root.
"""
import base64
import hashlib
import json
import re
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request
from pathlib import Path

FEED = 'https://github.com/Clowdyyy/desk-pet/releases/latest/download/latest.json'
FILES = 'https://github.com/Clowdyyy/desk-pet/releases/download/'
KEY = 'RWSTvrYJvTjnZ1Wzytf9yzkGNcIKSAjhNmHmg8y/hyjYR9AJurlfgNrQ'
PLATFORM = 'linux-gnome'
HERE = Path(__file__).resolve().parent
MAX_FEED, MAX_FILE = 1 << 20, 64 << 20


def say(**msg):
    sys.stdout.write(json.dumps(msg, ensure_ascii=False) + '\n')
    sys.stdout.flush()


class Refused(Exception):
    """The update is not what it should be."""


# ---------------------------------------------------------------- the signature: Ed25519 (RFC 8032), checking only
P = 2 ** 255 - 19
L = 2 ** 252 + 27742317777372353535851937790883648493
D = -121665 * pow(121666, -1, P) % P
I = pow(2, (P - 1) // 4, P)


def _point(raw):
    y = int.from_bytes(raw, 'little')
    sign, y = y >> 255, y & ((1 << 255) - 1)
    if y >= P:
        raise Refused('bad point')
    xx = (y * y - 1) * pow(D * y * y + 1, -1, P) % P
    x = pow(xx, (P + 3) // 8, P)
    if (x * x - xx) % P:
        x = x * I % P
    if (x * x - xx) % P or (x == 0 and sign):
        raise Refused('bad point')
    if x & 1 != sign:
        x = P - x
    return x, y, 1, x * y % P


def _add(p, q):
    a, b = (p[1] - p[0]) * (q[1] - q[0]) % P, (p[1] + p[0]) * (q[1] + q[0]) % P
    c, d = 2 * p[3] * q[3] * D % P, 2 * p[2] * q[2] % P
    e, f, g, h = b - a, d - c, d + c, b + a
    return e * f % P, g * h % P, f * g % P, e * h % P


def _times(n, p):
    q = (0, 1, 1, 0)
    while n:
        if n & 1:
            q = _add(q, p)
        p = _add(p, p)
        n >>= 1
    return q


BASE = _point((4 * pow(5, -1, P) % P).to_bytes(32, 'little'))


def signed(public, message, signature):
    """Whether this signature of the message was made with the other half of the key."""
    if len(public) != 32 or len(signature) != 64:
        return False
    s = int.from_bytes(signature[32:], 'little')
    if s >= L:
        return False
    try:
        a, r = _point(public), _point(signature[:32])
    except Refused:
        return False
    h = int.from_bytes(hashlib.sha512(signature[:32] + public + message).digest(), 'little') % L
    left, right = _times(s, BASE), _add(r, _times(h, a))
    return not ((left[0] * right[2] - right[0] * left[2]) % P or (left[1] * right[2] - right[1] * left[2]) % P)


def verify(data, signature, key=None):
    """signature: the text of a minisign file in base64, as in latest.json. Raises Refused when anything is wrong."""
    try:
        pub = base64.b64decode(key or KEY, validate=True)
        lines = base64.b64decode(signature, validate=True).decode().splitlines()
        sig, whole = base64.b64decode(lines[1], validate=True), base64.b64decode(lines[3], validate=True)
        comment = lines[2].removeprefix('trusted comment: ').encode()
    except (ValueError, IndexError) as e:
        raise Refused('the signature cannot be read') from e
    if sig[:2] != b'ED' or sig[2:10] != pub[2:10]:
        raise Refused('signed with another key')
    if not signed(pub[10:], hashlib.blake2b(data).digest(), sig[10:]) or not signed(pub[10:], sig[10:] + comment, whole):
        raise Refused('the signature is wrong')


# ---------------------------------------------------------------- what is new
def number(version):
    m = re.fullmatch(r'v?(\d+)\.(\d+)\.(\d+)', str(version))
    return tuple(map(int, m.groups())) if m else None


def newer(a, b):
    a, b = number(a), number(b)
    return bool(a and b and a > b)


def mine(folder=HERE):
    return json.loads((folder / 'metadata.json').read_text())


def shell_version():
    try:
        out = subprocess.run(['gnome-shell', '--version'], capture_output=True, text=True, timeout=10).stdout
    except (OSError, subprocess.TimeoutExpired):
        return None
    m = re.search(r'\d+', out)
    return m.group() if m else None


def load(url, limit, progress=None):
    req = urllib.request.Request(url, headers={'User-Agent': 'desk-pet', 'Cache-Control': 'no-cache'})
    with urllib.request.urlopen(req, timeout=30) as r:
        total, parts, have = int(r.headers.get('Content-Length') or 0), [], 0
        while chunk := r.read(1 << 14):
            parts.append(chunk)
            have += len(chunk)
            if have > limit:
                raise Refused('the file is too big')
            if progress and total:
                progress(min(1.0, have / total))
    return b''.join(parts)


def look():
    """-> {version, notes, url, signature} of a newer version that works here, or None"""
    feed = json.loads(load(FEED, MAX_FEED))
    item = (feed.get('platforms') or {}).get(PLATFORM)
    if not item or not newer(feed.get('version'), mine().get('version-name')):
        return None
    shell = shell_version()
    if shell and item.get('shell') and shell not in item['shell']:
        return None  # it would not start on this GNOME
    return {'version': feed['version'], 'notes': str(feed.get('notes') or '')[:4000], 'url': str(item.get('url')), 'signature': str(item.get('signature'))}


# ---------------------------------------------------------------- putting it in
def install(new):
    if not new['url'].startswith(FILES):
        raise Refused('the file is in a strange place')
    last = [0.0]

    def progress(part):
        if part >= 1 or time.monotonic() - last[0] > 0.06:
            last[0] = time.monotonic()
            say(type='progress', part=round(part * 0.95, 3))  # the rest is for checking and copying

    data = load(new['url'], MAX_FILE, progress)
    verify(data, new['signature'])
    with tempfile.TemporaryDirectory(prefix='desk-pet-') as tmp:
        file = Path(tmp, 'new.tar.gz')
        file.write_bytes(data)
        with tarfile.open(file) as tar:
            tar.extractall(Path(tmp, 'new'), filter='data')
        root = Path(tmp, 'new', f"Ghostling-{new['version']}")
        inside = mine(root / 'extension' / HERE.name) if root.is_dir() else {}
        if inside.get('version-name') != new['version']:
            raise Refused('it is another version inside')  # an old signed file must not pass for a new one
        r = subprocess.run(['bash', str(root / 'install.sh')], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=180)
        if r.returncode:
            raise OSError((r.stderr.strip() or r.stdout.strip()).splitlines()[-1:] or 'install.sh failed')
    say(type='progress', part=1)
    say(type='done', version=new['version'])


def main(what):
    if what not in ('check', 'install'):
        sys.exit(__doc__)
    if Path(__file__).absolute().parent.is_symlink():
        return say(type='linked')  # the files of somebody who works on him: git updates those
    try:
        new = look()
        if not new:
            say(type='none')
        elif what == 'check':
            say(type='news', version=new['version'], notes=new['notes'])
        else:
            install(new)
    except Exception as e:  # no internet, a broken file, no room on the disk: he stays as he was
        say(type='error', text=f'{type(e).__name__}: {e}'[:300])


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else '')
