"""Reading the window in front of him: which elements the model sees, and what is never read."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'extension/desk-pet@clowdy'))
import desk_pet_sight as S  # noqa: E402


class State:
    def __init__(self, nick):
        self.value_nick = nick


class Box:
    def __init__(self, x, y, w, h):
        self.x, self.y, self.width, self.height = x, y, w, h


class Node:
    """An accessible object as AT-SPI gives it, enough for walk()."""
    def __init__(self, role, name='', kids=(), states=('showing', 'visible', 'enabled'), box=(0, 0, 10, 10), text=None):
        self.role, self.name, self.kids, self.states, self.box, self.text = role, name, list(kids), states, box, text

    def get_role_name(self):
        return self.role

    def get_name(self):
        return self.name

    def get_child_count(self):
        return len(self.kids)

    def get_child_at_index(self, i):
        return self.kids[i]

    def get_state_set(self):
        states = self.states
        return type('Set', (), {'get_states': lambda _s: [State(n) for n in states]})()

    def get_extents(self, _coord):
        return Box(*self.box)

    def get_text_iface(self):
        if self.role == 'password text':
            raise AssertionError('a password was read')
        text = self.text
        return None if text is None else type('Text', (), {'get_text': lambda _s, a, b: text})()


class Sight(unittest.TestCase):
    def test_actionable_and_text_elements_only(self):
        frame = Node('frame', 'Pilot test', [Node('panel', '', [
            Node('filler', '', [Node('push button', 'Отправить', box=(10, 300, 90, 30))]),
            Node('push button', 'Скрытая', states=('enabled',)),
            Node('entry', 'Message', text='привет', box=(10, 250, 400, 30)),
            Node('list item', 'Азиз', [Node('label', 'Азиз')]),
        ])])
        els = S.walk(frame)
        self.assertEqual([(e['id'], e['role'], e['name']) for e in els],
                         [(1, 'push button', 'Отправить'), (2, 'entry', 'Message'), (3, 'list item', 'Азиз')])
        self.assertEqual(els[0]['box'], [10, 300, 90, 30])
        self.assertEqual(els[1]['value'], 'привет')

    def test_password_value_is_never_read(self):
        els = S.walk(Node('frame', 'w', [Node('password text', 'Password')]))
        self.assertEqual(els[0]['value'], None)
        self.assertEqual(els[0]['role'], 'password text')

    def test_cap_keeps_focused_and_large_first(self):
        kids = [Node('push button', f'b{i}', box=(0, i, 10, 10)) for i in range(300)]
        kids[250] = Node('push button', 'focus', states=('showing', 'visible', 'enabled', 'focused'))
        kids[260] = Node('push button', 'big', box=(0, 0, 500, 300))
        els = S.walk(Node('frame', 'w', kids), limit=150)
        names = [e['name'] for e in els]
        self.assertEqual(len(els), 150)
        self.assertIn('focus', names)
        self.assertIn('big', names)
        self.assertEqual([e['id'] for e in els], list(range(1, 151)))  # numbered in reading order after the cut
        self.assertLess(names.index('focus'), names.index('big'))

    def test_describe_line(self):
        els = [{'id': 1, 'role': 'push button', 'name': 'Отправить', 'value': None, 'states': ['focused'], 'box': [0, 0, 1, 1]},
               {'id': 2, 'role': 'entry', 'name': 'Message', 'value': 'привет', 'states': [], 'box': [0, 0, 1, 1]}]
        self.assertEqual(S.describe(els), '1 button "Отправить" [focused]\n2 entry "Message" = "привет"')



class Pick(unittest.TestCase):
    """Which program's frame is the focused window (final review I11)."""
    APPS = [(10, 'Files', [('Home', True)]), (77, 'telegram-desktop', [('Telegram', False)]), (55, 'Text Editor', [('notes', False)])]

    def test_by_process_id_and_title(self):
        self.assertEqual(S.pick(self.APPS, 77, 'Telegram'), (1, 0))

    def test_a_sandboxed_program_is_found_by_its_exact_title(self):
        self.assertEqual(S.pick(self.APPS, 4242, 'Telegram'), (1, 0))  # behind Flatpak the bus shows another process id

    def test_nothing_that_only_looks_alike(self):
        self.assertEqual(S.pick(self.APPS, 4242, 'Telegra'), (None, None))
        self.assertEqual(S.pick(self.APPS, 4242, ''), (None, None))


if __name__ == '__main__':
    unittest.main()
