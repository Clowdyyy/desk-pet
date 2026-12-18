"""Nothing personal in the repository: keys, tokens, mail addresses, home folders."""
import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BAD = {
    'Google API key': r'AIza[0-9A-Za-z_-]{30,}|\bAQ\.[0-9A-Za-z_-]{30,}',
    'other token': r'\bsk-[A-Za-z0-9_-]{20,}|\bgh[pousr]_[A-Za-z0-9]{30,}|\bya29\.[\w-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY',
    'mail address': r'[\w.+-]+@(?:gmail|googlemail|outlook|hotmail|yahoo|icloud|proton|mail|yandex)\.\w+',
    'home folder': r'/home/(?!u/)[a-z][\w-]*/',
}
MADE_UP = re.compile(r'FAKE|1234567890')


class Privacy(unittest.TestCase):
    def test_tracked_files(self):
        files = subprocess.run(['git', '-C', str(ROOT), 'ls-files', '-z'], capture_output=True, check=True).stdout
        found = []
        for name in files.decode().split('\0'):
            p = ROOT / name
            if not name or not p.is_file():
                continue
            text = p.read_bytes().decode('utf-8', errors='replace')
            for what, rx in BAD.items():
                found += [f'{name}: {what}' for m in re.finditer(rx, text) if not MADE_UP.search(m.group())]
        self.assertEqual(found, [])


if __name__ == '__main__':
    unittest.main()
