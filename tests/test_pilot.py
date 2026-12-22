"""The autopilot: commands read from the model's stream, and the loop that looks, thinks, checks and acts."""
import io
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'extension/desk-pet@clowdy'))
import desk_pet_ask as A  # noqa: E402
import desk_pet_pilot as P  # noqa: E402


class Parse(unittest.TestCase):
    def test_every_command_parses(self):
        p = P.parse
        self.assertEqual((p('click 12')['cmd'], p('click 12')['id']), ('click', 12))
        self.assertEqual(p('dclick 3')['cmd'], 'dclick')
        self.assertEqual(p('rclick 3')['cmd'], 'rclick')
        self.assertEqual((p('click_at 640 300')['x'], p('click_at 640 300')['y']), (640, 300))
        self.assertEqual((p('type 4 "привет"')['id'], p('type 4 "привет"')['text']), (4, 'привет'))
        self.assertEqual((p('type "hello"')['id'], p('type "hello"')['text']), (None, 'hello'))
        self.assertEqual(p('key ctrl+l')['keys'], 'ctrl+l')
        self.assertEqual((p('scroll down 3')['dir'], p('scroll down 3')['n']), ('down', 3))
        self.assertEqual((p('scroll up')['dir'], p('scroll up')['n']), ('up', 3))
        self.assertEqual(p('open telegram')['text'], 'telegram')
        self.assertEqual(p('open https://youtube.com/x?a=1')['text'], 'https://youtube.com/x?a=1')
        self.assertEqual(p('wait 1')['n'], 1)
        self.assertEqual(p('wait 9')['n'], 3)  # never longer than 3 s
        self.assertEqual(p('look')['cmd'], 'look')
        self.assertEqual((p('point 5 "сюда"')['id'], p('point 5 "сюда"')['text']), (5, 'сюда'))
        self.assertEqual(p('ask "Какому Азизу?"')['text'], 'Какому Азизу?')
        self.assertEqual(p('done "Отправил"')['text'], 'Отправил')
        self.assertFalse(p('click 1')['risky'])

    def test_type_keeps_the_text_exactly(self):
        line = 'type 4 "o\'g\'il ʻaka \\"Азиз\\"\\nok"'
        self.assertEqual(P.parse(line)['text'], 'o\'g\'il ʻaka "Азиз"\nok')
        self.assertEqual(P.parse('type 2 "Uchrashuv bekor qilindi"')['text'], 'Uchrashuv bekor qilindi')

    def test_garbage_is_none(self):
        for line in ('blah', 'click x', 'type 3', 'scroll left', 'type 3 "unclosed', '', '```', 'click 3 4 5'):
            self.assertIsNone(P.parse(line), line)

    def test_tolerant_of_list_marks_and_case(self):
        self.assertEqual(P.parse('1. Click 7')['id'], 7)
        self.assertEqual(P.parse('- click 7')['id'], 7)

    def test_risky_marker(self):
        self.assertTrue(P.parse('! click 3')['risky'])
        self.assertTrue(P.parse('!click 3')['risky'])


class Lines(unittest.TestCase):
    def test_lines_come_before_the_stream_ends(self):
        def chunks():
            yield 'click 1\nty'
            raise RuntimeError('the rest never came')
        got = P.lines(chunks())
        self.assertEqual(next(got), 'click 1')
        with self.assertRaises(RuntimeError):
            next(got)

    def test_split_lines_and_tail(self):
        self.assertEqual(list(P.lines(['cl', 'ick 1\ntype 2 "a"\n', 'done "x"'])), ['click 1', 'type 2 "a"', 'done "x"'])


class Stream(unittest.TestCase):
    def test_stream_reads_sse(self):
        events = [{'candidates': [{'content': {'parts': [{'text': 'click 1\n'}]}}]},
                  {'candidates': [{'content': {'parts': [{'thought': True, 'text': 'hm'}, {'text': 'done "ok"'}]}}]}]
        raw = ''.join(f'data: {json.dumps(e)}\r\n\r\n' for e in events).encode()

        class Resp(io.BytesIO):
            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False
        with mock.patch.object(A, 'SERVICE', A.S.Service()), mock.patch('urllib.request.urlopen', return_value=Resp(raw)) as op:
            self.assertEqual(list(A.stream('m', 'k', {'contents': []})), ['click 1\n', 'done "ok"'])
        self.assertIn(':streamGenerateContent?alt=sse', op.call_args[0][0].full_url)


if __name__ == '__main__':
    unittest.main()
