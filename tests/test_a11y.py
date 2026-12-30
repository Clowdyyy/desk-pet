"""Reading the buttons of programs: switched on only with a yes, and exactly what was changed is put back."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'extension/desk-pet@clowdy'))
import desk_pet_a11y as Y  # noqa: E402


class FakeSystem:
    """gsettings and the accessibility bus, as the commands see them."""
    def __init__(self, toolkit=False, bus=False, reader=False, broken=False):
        self.toolkit, self.bus, self.reader, self.broken, self.calls = toolkit, bus, reader, broken, []

    def __call__(self, argv, **kw):
        self.calls.append(argv)
        out = ''
        if self.broken and argv[:2] == ['gsettings', 'get']:
            return type('R', (), {'returncode': 1, 'stdout': '', 'stderr': 'no dconf'})()
        if argv[:2] == ['gsettings', 'get'] and argv[2] == 'org.gnome.desktop.a11y.applications':
            out = 'true' if self.reader else 'false'
        elif argv[:2] == ['gsettings', 'get']:
            out = 'true' if self.toolkit else 'false'
        elif argv[:2] == ['gsettings', 'set']:
            self.toolkit = argv[-1] == 'true'
        elif argv[0] == 'gdbus' and 'org.freedesktop.DBus.Properties.Get' in argv:
            out = f'(<{"true" if self.bus else "false"}>,)'
        elif argv[0] == 'gdbus' and 'org.freedesktop.DBus.Properties.Set' in argv:
            self.bus = argv[-1] == '<true>'
        return type('R', (), {'returncode': 0, 'stdout': out + '\n', 'stderr': ''})()

    def changes(self):
        return [c for c in self.calls if c[:2] == ['gsettings', 'set'] or 'org.freedesktop.DBus.Properties.Set' in c]


class A11y(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.env_file = self.home / '.config/environment.d/50-desk-pet-a11y.conf'
        self.record = self.home / '.local/share/desk-pet/a11y.json'

    def test_a_failed_reading_is_not_taken_for_off(self):
        sys_ = FakeSystem(toolkit=True, broken=True)
        Y.on(run=sys_, home=self.home, environ={})
        self.assertNotIn('toolkit', json.loads(self.record.read_text()))  # it may have been the user's: never ours to switch off

    def test_off_leaves_it_on_for_a_screen_reader_or_keyboard_in_use(self):
        sys_ = FakeSystem()
        Y.on(run=sys_, home=self.home, environ={})
        sys_.reader = True  # the user started Orca or the screen keyboard since
        Y.off(run=sys_, home=self.home, environ={})
        self.assertTrue(sys_.toolkit and sys_.bus)
        self.assertFalse(self.record.exists())

    def test_on_changes_and_records_only_what_was_off(self):
        sys_ = FakeSystem(toolkit=True, bus=False)
        out = Y.on(run=sys_, home=self.home, environ={})
        self.assertTrue(sys_.toolkit and sys_.bus)
        self.assertEqual(len(sys_.changes()), 1)  # the toolkit switch was on already: not touched
        self.assertEqual(self.env_file.read_text(), 'QT_ACCESSIBILITY=1\n')
        rec = json.loads(self.record.read_text())
        self.assertEqual(rec, {'bus': True, 'env': True})
        self.assertTrue(out['reading'])
        self.assertTrue(out['needs_login'])  # Qt programs see it after the next login

    def test_on_twice_keeps_the_first_record(self):
        sys_ = FakeSystem()
        Y.on(run=sys_, home=self.home, environ={})
        Y.on(run=sys_, home=self.home, environ={})
        self.assertEqual(json.loads(self.record.read_text()), {'toolkit': True, 'bus': True, 'env': True})

    def test_qt_already_on_writes_no_file(self):
        Y.on(run=FakeSystem(), home=self.home, environ={'QT_ACCESSIBILITY': '1'})
        self.assertFalse(self.env_file.exists())

    def test_off_restores_only_the_record(self):
        sys_ = FakeSystem(toolkit=True, bus=False)
        Y.on(run=sys_, home=self.home, environ={})
        Y.off(run=sys_, home=self.home, environ={})
        self.assertTrue(sys_.toolkit)  # it was on before: it stays on
        self.assertFalse(sys_.bus)
        self.assertFalse(self.env_file.exists())
        self.assertFalse(self.record.exists())

    def test_no_record_off_changes_nothing(self):
        sys_ = FakeSystem(toolkit=True, bus=True)
        self.env_file.parent.mkdir(parents=True)
        self.env_file.write_text('QT_ACCESSIBILITY=1\n')  # somebody else's
        Y.off(run=sys_, home=self.home, environ={})
        self.assertEqual(sys_.changes(), [])
        self.assertTrue(self.env_file.exists())

    def test_off_leaves_a_file_the_user_changed(self):
        sys_ = FakeSystem()
        Y.on(run=sys_, home=self.home, environ={})
        self.env_file.write_text('QT_ACCESSIBILITY=1\nMY_OWN=1\n')
        Y.off(run=sys_, home=self.home, environ={})
        self.assertTrue(self.env_file.exists())

    def test_status(self):
        self.assertEqual(Y.status(run=FakeSystem(), home=self.home, environ={}), {'reading': False, 'needs_login': False})
        self.assertTrue(Y.status(run=FakeSystem(bus=True), home=self.home, environ={})['reading'])
        sys_ = FakeSystem()
        Y.on(run=sys_, home=self.home, environ={})
        self.assertEqual(Y.status(run=sys_, home=self.home, environ={}), {'reading': True, 'needs_login': True})
        self.assertFalse(Y.status(run=sys_, home=self.home, environ={'QT_ACCESSIBILITY': '1'})['needs_login'])

    def test_xdg_folders_are_respected(self):
        env = {'XDG_CONFIG_HOME': str(self.home / 'cfg'), 'XDG_DATA_HOME': str(self.home / 'dat')}
        sys_ = FakeSystem()
        Y.on(run=sys_, home=self.home, environ=env)
        self.assertTrue((self.home / 'cfg/environment.d/50-desk-pet-a11y.conf').exists())
        self.assertTrue((self.home / 'dat/desk-pet/a11y.json').exists())
        self.assertFalse(self.env_file.exists())
        Y.off(run=sys_, home=self.home, environ=env)
        self.assertFalse((self.home / 'cfg/environment.d/50-desk-pet-a11y.conf').exists())

    def test_a_screen_reader_is_never_switched_on(self):
        sys_ = FakeSystem()
        Y.on(run=sys_, home=self.home, environ={})
        self.assertFalse(any('screen-reader' in ' '.join(c) for c in sys_.calls))


if __name__ == '__main__':
    unittest.main()
