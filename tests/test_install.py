"""install.sh / uninstall.sh in a throwaway home; systemctl, gsettings and friends are fakes."""
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UUID = 'desk-pet@clowdy'
FAKES = {
    'systemctl': 'echo "systemctl $*" >> "$HOME/log"',
    'gnome-extensions': 'echo "gnome-extensions $*" >> "$HOME/log"',
    'gnome-shell': 'echo "GNOME Shell 50.1"',
    'gsettings': '''f="$HOME/gs-$3"
if [ "$1" = get ]; then cat "$f" 2>/dev/null || echo "@as []"; else printf '%s\\n' "$4" > "$f"; fi''',
}


class Install(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix='desk pet ')  # a space in the path on purpose
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        fakes = self.home / 'bin'
        fakes.mkdir()
        for name, body in FAKES.items():
            (fakes / name).write_text(f'#!/bin/bash\n{body}\n')
            (fakes / name).chmod(0o755)
        self.env = {'HOME': str(self.home), 'PATH': f'{fakes}:{os.environ["PATH"]}', 'LANG': 'C.UTF-8'}
        self.ext = self.home / '.local/share/gnome-shell/extensions' / UUID
        self.units = self.home / '.config/systemd/user'

    def run_sh(self, script, *args, ok=True):
        r = subprocess.run(['bash', str(ROOT / script), *args], env=self.env, capture_output=True, text=True)
        self.assertEqual(r.returncode == 0, ok, r.stdout + r.stderr)
        return r.stdout + r.stderr

    def test_copy_then_update_then_remove(self):
        (self.home / 'gs-disabled-extensions').write_text(f"['{UUID}', 'other@x']\n")
        (self.home / 'gs-enabled-extensions').write_text("['mine@x']\n")
        cache = self.home / '.local/share/icons/hicolor/icon-theme.cache'  # left by some other program
        cache.parent.mkdir(parents=True)
        cache.write_text('')
        self.run_sh('install.sh')
        self.assertFalse(self.ext.is_symlink())
        for f in ('extension.js', 'prefs.js', 'metadata.json', 'stylesheet.css', 'desk_pet_limits.py'):
            self.assertTrue((self.ext / f).is_file(), f)
        app = self.home / '.local/share/applications/io.github.clowdyyy.DeskPet.desktop'
        icon = self.home / '.local/share/icons/hicolor/scalable/apps/io.github.clowdyyy.DeskPet.svg'
        self.assertIn(f'Exec=gjs -m "{self.ext}/app.js"', app.read_text())
        self.assertTrue(icon.is_file())
        self.assertGreater((self.home / '.local/share/icons/hicolor').stat().st_mtime, cache.stat().st_mtime)
        unit = (self.units / 'desk-pet-limits.service').read_text()
        self.assertIn(f'python3 -I "{self.ext}/desk_pet_limits.py"', unit)
        self.assertFalse((self.units / 'desk-pet-mail.timer').exists())
        self.assertEqual((self.home / 'gs-enabled-extensions').read_text(), f"['mine@x', '{UUID}']\n")
        self.assertEqual((self.home / 'gs-disabled-extensions').read_text(), "['other@x']\n")

        (self.ext / 'old-file.js').write_text('')
        self.run_sh('install.sh', '--mail')
        self.assertFalse((self.ext / 'old-file.js').exists())
        self.assertTrue((self.units / 'desk-pet-mail.timer').exists())
        self.assertEqual([p.name for p in self.ext.parent.iterdir()], [UUID])

        settings = self.home / '.config/desk-pet.json'
        settings.write_text('{}')
        self.assertIn(str(settings), self.run_sh('uninstall.sh'))
        self.assertFalse(self.ext.exists() or app.exists() or icon.exists())
        self.assertEqual(list(self.units.iterdir()), [])
        self.assertTrue(settings.exists())

    def test_uninstall_restores_reading(self):
        self.run_sh('install.sh')
        (self.home / 'bin/python3').write_text('#!/bin/bash\necho "python3 $*" >> "$HOME/log"\n')
        (self.home / 'bin/python3').chmod(0o755)
        self.run_sh('uninstall.sh')
        log = (self.home / 'log').read_text()
        self.assertIn('desk_pet_a11y.py off', log)
        self.assertLess(log.index('desk_pet_a11y.py off'), len(log))
        self.assertFalse(self.ext.exists())

    def test_links_never_touch_the_repository(self):
        before = sorted(p.name for p in (ROOT / 'extension' / UUID).iterdir())
        self.run_sh('install.sh', '--link')
        self.assertTrue(self.ext.is_symlink())
        self.run_sh('install.sh')  # an existing link to this folder is kept
        self.assertTrue(self.ext.is_symlink())
        # units of the old version were links into a repository
        old = self.home / 'old.service'
        old.write_text('old')
        unit = self.units / 'desk-pet-limits.service'
        unit.unlink()
        unit.symlink_to(old)
        self.run_sh('install.sh')
        self.assertEqual(old.read_text(), 'old')
        self.assertFalse(unit.is_symlink())
        self.run_sh('uninstall.sh')
        self.assertEqual(sorted(p.name for p in (ROOT / 'extension' / UUID).iterdir()), before)

    def test_voice_follows_an_uzbek_system(self):
        fakes = self.home / 'bin'
        for name, body in {'curl': 'echo "curl $*" >> "$HOME/log"; exit 22', 'pw-record': 'exit 0', 'bzip2': 'exit 0'}.items():
            (fakes / name).write_text(f'#!/bin/bash\n{body}\n')
            (fakes / name).chmod(0o755)
        venv = self.home / '.local/share/desk-pet/venv/bin'
        venv.mkdir(parents=True)
        (venv / 'python').write_text('#!/bin/bash\necho "pip $*" >> "$HOME/log"\n')
        (venv / 'python').chmod(0o755)
        self.env['LANG'] = 'uz_UZ.UTF-8'
        self.run_sh('install.sh', '--voice', ok=False)
        log = (self.home / 'log').read_text()
        self.assertIn('vosk-model-small-uz-0.22.zip', log)
        self.assertIn('vosk==', log)
        self.assertNotIn('zipformer-en', log)

    def test_bad_option(self):
        self.assertIn('unknown option', self.run_sh('install.sh', '--nope', ok=False))
        self.assertFalse(self.ext.exists())


if __name__ == '__main__':
    unittest.main()
