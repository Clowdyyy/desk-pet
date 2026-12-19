"""For the tests of updates: a made-up key, signing, and a newer version of the pet packed like a release."""
import base64
import hashlib
import importlib.util
import io
import json
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXT = 'extension/desk-pet@clowdy'
spec = importlib.util.spec_from_file_location('desk_pet_update', ROOT / EXT / 'desk_pet_update.py')
update = importlib.util.module_from_spec(spec)
spec.loader.exec_module(update)


def raw(p):
    z = pow(p[2], -1, update.P)
    x, y = p[0] * z % update.P, p[1] * z % update.P
    return (y | (x & 1) << 255).to_bytes(32, 'little')


class Signer:
    def __init__(self, seed=b'only for tests'):
        h = hashlib.sha512(hashlib.sha256(seed).digest()).digest()
        self.a = int.from_bytes(h[:32], 'little') & ((1 << 254) - 8) | 1 << 254
        self.prefix, self.id = h[32:], hashlib.sha256(seed).digest()[:8]
        self.public = raw(update._times(self.a, update.BASE))
        self.key = base64.b64encode(b'Ed' + self.id + self.public).decode()

    def sign(self, message):
        num = lambda *parts: int.from_bytes(hashlib.sha512(b''.join(parts)).digest(), 'little') % update.L
        r = num(self.prefix, message)
        point = raw(update._times(r, update.BASE))
        return point + ((r + num(point, self.public, message) * self.a) % update.L).to_bytes(32, 'little')

    def minisign(self, data, comment='file:new.tar.gz'):
        sig = self.sign(hashlib.blake2b(data).digest())
        b64 = lambda b: base64.b64encode(b).decode()
        text = f'untrusted comment: test\n{b64(b"ED" + self.id + sig)}\ntrusted comment: {comment}\n{b64(self.sign(sig + comment.encode()))}\n'
        return b64(text.encode())


def pack(version, says=None, change=None):
    """The files of this project as release `version`; says: what its metadata claims; change: {file: f(text)}"""
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode='w:gz') as tar:
        for p in [ROOT / 'install.sh', ROOT / 'uninstall.sh', ROOT / 'data/icon.svg', *sorted((ROOT / EXT).glob('*.*'))]:
            name = str(p.relative_to(ROOT))
            data = p.read_bytes()
            if p.name == 'metadata.json':
                data = json.dumps({**json.loads(data), 'version-name': says or version}).encode()
            if change and p.name in change:
                data = change[p.name](data.decode()).encode()
            info = tarfile.TarInfo(f'Ghostling-{version}/{name}')
            info.size, info.mode = len(data), 0o755 if p.suffix == '.sh' else 0o644
            tar.addfile(info, io.BytesIO(data))
    return out.getvalue()


def feed(version, url, signature, shell=('48', '49', '50', '51'), notes='## New\n- Learned to update'):
    return json.dumps({'version': version, 'notes': notes, 'platforms': {
        'windows-x86_64': {'url': 'https://example.com/x.exe', 'signature': 'x'},
        update.PLATFORM: {'url': url, 'signature': signature, 'shell': list(shell)}}}).encode()
