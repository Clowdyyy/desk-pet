"""The autopilot's safety gate: which steps run, which count down, which wait for an explicit yes."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'extension/desk-pet@clowdy'))
import desk_pet_gate as G  # noqa: E402
import desk_pet_pilot as P  # noqa: E402

REQ = 'напиши Азизу что встреча отменена'
BUTTON = lambda name: {'id': 5, 'role': 'button', 'name': name, 'value': None, 'states': [], 'box': [0, 0, 9, 9]}  # noqa: E731
FIELD = {'id': 4, 'role': 'text', 'name': 'Message', 'value': '', 'states': [], 'box': [0, 0, 9, 9]}
SEARCH = {'id': 2, 'role': 'entry', 'name': 'Поиск', 'value': '', 'states': [], 'box': [0, 0, 9, 9]}
PASSWORD = {'id': 7, 'role': 'password text', 'name': 'Password', 'value': None, 'states': [], 'box': [0, 0, 9, 9]}


def level(line, target=None, request=REQ, chat='Азиз', typed_in=None):
    return G.gate(P.parse(line), target, request, {'chat': chat, 'typed_in': typed_in, 'app': 'Telegram'})[0]


class Gate(unittest.TestCase):
    def test_send_to_the_named_chat_counts_down(self):
        self.assertEqual(level('click 5', BUTTON('Отправить')), 'countdown')
        self.assertEqual(level('click 5', BUTTON('Send message')), 'countdown')
        self.assertEqual(level('click 5', BUTTON('Yuborish'), "Azizga yoz uchrashuv bekor"), 'countdown')

    def test_send_to_someone_else_needs_yes(self):
        self.assertEqual(level('click 5', BUTTON('Отправить'), chat='Bobur'), 'yes')
        self.assertEqual(level('click 5', BUTTON('Отправить'), chat=None), 'yes')

    def test_enter_after_typing_in_a_chat_is_sending(self):
        self.assertEqual(level('key Return', typed_in=FIELD), 'countdown')
        self.assertEqual(level('key ctrl+Return', typed_in=FIELD, chat='Bobur'), 'yes')
        self.assertEqual(level('key Return', typed_in=SEARCH), 'run')
        self.assertEqual(level('key Return'), 'run')

    def test_newline_in_typed_text_is_sending(self):
        self.assertEqual(level('type 4 "встреча отменена\\n"', FIELD), 'countdown')
        self.assertEqual(level('type 4 "встреча отменена"', FIELD), 'run')
        self.assertEqual(level('type 2 "Азиз\\n"', SEARCH), 'run')

    def test_delete_pay_password_need_yes(self):
        for name in ('Удалить', 'Delete', "O'chirish", 'Move to Trash', 'Купить', 'Pay now', 'Sotib olish', 'Оплатить'):
            self.assertEqual(level('click 5', BUTTON(name)), 'yes', name)
        self.assertEqual(level('key Delete'), 'yes')
        self.assertEqual(level('key shift+Delete'), 'yes')
        self.assertEqual(level('key Delete', typed_in=FIELD), 'run')  # a letter in a field
        self.assertEqual(level('type 7 "secret"', PASSWORD), 'yes')
        self.assertEqual(level('click 7', PASSWORD), 'run')

    def test_close_counts_down(self):
        for line in ('key ctrl+w', 'key alt+F4', 'key ctrl+q', 'key ctrl+shift+w'):
            self.assertEqual(level(line), 'countdown', line)
        self.assertEqual(level('click 5', BUTTON('Закрыть')), 'countdown')
        self.assertEqual(level('click 5', BUTTON('Close')), 'countdown')

    def test_url_not_in_the_request_needs_yes(self):
        self.assertEqual(level('open https://evil.example/steal'), 'yes')
        self.assertEqual(level('open youtube.com', request='открой ютуб и найди котиков'), 'run')
        self.assertEqual(level('open https://www.youtube.com/results?q=cats', request='open youtube and find cats'), 'run')
        self.assertEqual(level('open telegram'), 'run')

    def test_the_model_cannot_lower_it(self):
        self.assertEqual(level('! click 3', BUTTON('Далее')), 'countdown')
        self.assertEqual(level('! click 5', BUTTON('Удалить')), 'yes')

    def test_harmless_steps_run(self):
        for line, t in (('click 5', BUTTON('Далее')), ('scroll down 3', None), ('key ctrl+l', None), ('type 2 "Азиз"', SEARCH), ('look', None)):
            self.assertEqual(level(line, t), 'run', line)

    def test_named_across_scripts(self):
        self.assertTrue(G.named('Aziz', 'напиши Азизу'))
        self.assertTrue(G.named('Азиз', 'Azizga yoz'))
        self.assertTrue(G.named('Азиз Каримов', 'напиши Азизу'))
        self.assertTrue(G.named('Алишер', 'напиши алишеру'))
        self.assertFalse(G.named('Bobur', 'напиши Азизу'))
        self.assertFalse(G.named('Аз', 'напиши Азизу'))  # too short to tell
        self.assertFalse(G.named('', 'напиши Азизу'))


if __name__ == '__main__':
    unittest.main()
