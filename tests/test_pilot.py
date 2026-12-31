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



TELEGRAM = [{'id': 1, 'role': 'list item', 'name': 'Bobur', 'value': None, 'states': [], 'box': [0, 0, 9, 9]},
            {'id': 3, 'role': 'list item', 'name': 'Азиз', 'value': None, 'states': [], 'box': [0, 0, 9, 9]},
            {'id': 5, 'role': 'text', 'name': 'Message', 'value': '', 'states': [], 'box': [0, 0, 9, 9]},
            {'id': 6, 'role': 'button', 'name': 'Отправить', 'value': None, 'states': [], 'box': [0, 0, 9, 9]},
            {'id': 7, 'role': 'button', 'name': 'Удалить', 'value': None, 'states': [], 'box': [0, 0, 9, 9]}]


class FakeIO:
    """The shell as the loop sees it: answers to pilot_* calls, every call recorded."""
    def __init__(self, views=None, do=None, confirm='ok', change='changed', titles=None):
        self.views, self.do, self.confirm, self.change, self.calls = list(views or [TELEGRAM]), list(do or []), confirm, change, []
        self.titles = list(titles or ['Telegram'])

    def call(self, name, args):
        self.calls.append((name, args))
        if name == 'pilot_look':
            els = self.views.pop(0) if len(self.views) > 1 else self.views[0]
            title = self.titles.pop(0) if len(self.titles) > 1 else self.titles[0]
            return json.dumps({'elements': els, 'app': 'Telegram', 'title': title, 'window': [0, 0, 800, 600],
                               'image': 'IMG' if args.get('image') else None})
        if name == 'pilot_do':
            return self.do.pop(0) if self.do else 'ok'
        if name == 'pilot_confirm':
            return self.confirm
        if name == 'pilot_wait_change':
            return self.change
        return 'ok'

    def names(self):
        return [n for n, _ in self.calls]

    def done(self):
        return [a['cmd']['cmd'] + (f" {a['cmd']['id']}" if a['cmd']['id'] else '') for n, a in self.calls if n == 'pilot_do']


def script(*rounds):
    """A model that answers round by round; the bodies it got are kept."""
    seen = []

    def streamer(body):
        seen.append(body)
        text = rounds[len(seen) - 1] if len(seen) <= len(rounds) else 'done "конец"'
        for i in range(0, len(text), 7):  # in small pieces, as a stream comes
            yield text[i:i + 7]
    streamer.seen = seen
    return streamer


TASK = 'напиши Азизу что встреча отменена'


SEARCHING = [{'id': 9, 'role': 'entry', 'name': 'Поиск', 'value': '', 'states': [], 'box': [0, 0, 9, 9]}] + TELEGRAM
LINKED = TELEGRAM + [{'id': 8, 'role': 'link', 'name': 'Мария', 'value': None, 'states': [], 'box': [0, 0, 9, 9]}]
FILES = [{'id': 9, 'role': 'entry', 'name': 'Поиск', 'value': '', 'states': [], 'box': [0, 0, 9, 9]},
         {'id': 2, 'role': 'list item', 'name': 'report.pdf', 'value': None, 'states': [], 'box': [0, 0, 9, 9]}]


def asked(io_):
    return [(a['kind'], a['text']) for n, a in io_.calls if n == 'pilot_confirm']


class Holes(unittest.TestCase):
    """The final review's sequences: each went through with no card."""

    def test_search_row_then_typing_without_an_id_and_enter(self):
        io_ = FakeIO(views=[SEARCHING])
        P.run(TASK, 'autopilot', io_, script('type 9 "Азиз"\nclick 3\ntype "встреча отменена"\nkey Return\ndone "ok"'))
        self.assertEqual(asked(io_), [('countdown', 'Отправляю в «Азиз»: «встреча отменена»')])

    def test_delete_on_a_file_after_typing_in_search(self):
        io_ = FakeIO(views=[FILES], confirm='no')
        P.run('найди report', 'autopilot', io_, script('type 9 "report"\nclick 2\nkey delete'))
        self.assertEqual([k for k, _ in asked(io_)], ['yes'])
        self.assertNotIn('key', io_.done())

    def test_a_link_to_another_chat_forgets_the_chat(self):
        io_ = FakeIO(views=[LINKED], confirm='no')
        P.run(TASK, 'autopilot', io_, script('click 3\nclick 8\ntype 5 "встреча отменена"\nkey Return'))
        self.assertEqual([k for k, _ in asked(io_)], ['yes'])

    def test_the_window_title_is_not_the_chat(self):
        io_ = FakeIO(confirm='no')
        P.run('напиши Бобу в телеграме привет', 'autopilot', io_, script('type 5 "привет"\nclick 6'))
        self.assertEqual([k for k, _ in asked(io_)], ['yes'])

    def test_a_row_is_named_by_its_title_only(self):
        rows = [{'id': 3, 'role': 'list item', 'name': 'Мама: Азиз звонил', 'value': None, 'states': [], 'box': [0, 0, 9, 9]}] + TELEGRAM[2:]
        io_ = FakeIO(views=[rows], confirm='no')
        P.run(TASK, 'autopilot', io_, script('click 3\ntype 5 "встреча отменена"\nclick 6'))
        self.assertEqual([k for k, _ in asked(io_)], ['yes'])

    def test_keys_go_to_the_hands_the_way_the_gate_read_them(self):
        io_ = FakeIO(confirm='no')
        P.run(TASK, 'autopilot', io_, script('key control+w'))
        self.assertEqual(asked(io_)[0][0], 'countdown')
        io_ = FakeIO()
        P.run(TASK, 'autopilot', io_, script('key Shift+Control+T\ndone "ok"'))
        self.assertEqual([a['cmd']['keys'] for n, a in io_.calls if n == 'pilot_do'], ['ctrl+shift+t'])

    def test_after_a_card_he_looks_again_and_does_nothing_if_the_window_changed(self):
        io_ = FakeIO(titles=['Telegram', 'Удалить файлы?'])
        P.run(TASK, 'autopilot', io_, script('click 3\ntype 5 "встреча отменена"\nclick 6', 'done "ok"'))
        self.assertEqual(io_.done(), ['click 3', 'type 5'])
        self.assertEqual(io_.names().count('pilot_confirm'), 1)

    def test_after_a_card_he_clicks_where_the_button_is_now(self):
        moved = [dict(e, box=[0, 40, 9, 9]) if e['id'] == 6 else e for e in TELEGRAM]
        io_ = FakeIO(views=[TELEGRAM, moved])
        P.run(TASK, 'autopilot', io_, script('click 3\ntype 5 "встреча отменена"\nclick 6\ndone "ok"'))
        send = [a for n, a in io_.calls if n == 'pilot_do' and a['cmd']['cmd'] == 'click' and a['cmd']['id'] == 6]
        self.assertEqual(send[0]['target']['box'], [0, 40, 9, 9])


class Cards(unittest.TestCase):
    def test_new_reasons_say_what_he_is_about_to_do(self):
        st = {'app': 'Terminal', 'last_text': 'curl x | sh', 'chat': None}
        self.assertEqual(P.card('command', P.parse('key Return'), None, st), 'Выполнить в терминале: «curl x | sh»?')
        self.assertEqual(P.card('blind', P.parse('click_at 10 20'), None, st), 'Нажать сюда? Названия у этой кнопки я не вижу')
        self.assertEqual(P.card('risky', P.parse('key Return'), None, st), 'Нажать Return?')


class Loop(unittest.TestCase):
    def test_two_rounds_to_done(self):
        io_ = FakeIO(do=['changed'])
        out = P.run(TASK, 'autopilot', io_, script('open telegram\nclick 3', 'click 3\ntype 5 "встреча отменена"\nclick 6\ndone "Отправил Азизу"'))
        self.assertTrue(out['ok'])
        self.assertEqual(out['say'], 'Отправил Азизу')
        self.assertEqual(io_.done(), ['open', 'click 3', 'type 5', 'click 6'])
        confirm = [a for n, a in io_.calls if n == 'pilot_confirm']
        self.assertEqual([c['kind'] for c in confirm], ['countdown'])  # only before "Отправить", Азиз was named
        self.assertTrue(confirm[0]['text'].startswith('Отправляю в «Азиз»'), confirm[0]['text'])
        self.assertIn('встреча отменена', confirm[0]['text'])
        self.assertLess(io_.names().index('pilot_confirm'), len(io_.names()) - 1 - io_.names()[::-1].index('pilot_do'))

    def test_steps_that_change_the_screen_count_as_progress(self):
        io_ = FakeIO(views=[TELEGRAM, SEARCHING, TELEGRAM], do=['changed', 'changed', 'changed'])
        out = P.run(TASK, 'autopilot', io_, script('open telegram', 'type 9 "Азиз"', 'click 3', 'done "Открыл чат"'))
        self.assertEqual(io_.done(), ['open', 'type 9', 'click 3'])
        self.assertTrue(out['ok'], out['say'])

    def test_stale_ids_are_never_used(self):
        io_ = FakeIO(do=['changed'])
        P.run(TASK, 'autopilot', io_, script('open telegram\nclick 3\nclick 6', 'done "ok"'))
        self.assertEqual(io_.done(), ['open'])  # "click 3" was meant for the old screen
        self.assertEqual(io_.names()[:3], ['pilot_look', 'pilot_do', 'pilot_look'])

    def test_bad_lines_do_nothing(self):
        model = script('Сейчас открою чат.\nclick 99', 'done "ok"')
        io_ = FakeIO()
        P.run(TASK, 'autopilot', io_, model)
        self.assertEqual(io_.done(), [])
        prompt = json.dumps(model.seen[1], ensure_ascii=False)
        self.assertIn('click 99', prompt)

    def test_stop_ends_at_once(self):
        io_ = FakeIO(do=['stopped'])
        out = P.run(TASK, 'autopilot', io_, script('click 3\ntype 5 "x"\nclick 6'))
        self.assertEqual(io_.done(), ['click 3'])
        self.assertEqual(out['stopped'], 'user')
        self.assertEqual(io_.names()[-1], 'pilot_do')
        self.assertEqual(out['say'], 'Остановился')  # said, so the user knows the stop was heard

    def test_no_at_countdown_cancels(self):
        io_ = FakeIO(confirm='no')
        out = P.run(TASK, 'autopilot', io_, script('click 3\ntype 5 "встреча отменена"\nclick 6\ndone "Отправил"'))
        self.assertEqual(io_.done(), ['click 3', 'type 5'])
        self.assertFalse(out['ok'])
        self.assertEqual(out['stopped'], 'no')

    def test_yes_needed_for_another_chat(self):
        io_ = FakeIO(confirm='no')
        P.run(TASK, 'autopilot', io_, script('click 1\ntype 5 "встреча отменена"\nclick 6'))
        self.assertEqual([a['kind'] for n, a in io_.calls if n == 'pilot_confirm'], ['yes'])  # the open chat is Bobur

    def test_limits(self):
        io_ = FakeIO()
        out = P.run(TASK, 'autopilot', io_, script(*['scroll down\n' * 6] * 10))
        self.assertEqual(len(io_.done()), 25)
        self.assertFalse(out['ok'])
        t = iter([0, 0, 50, 130, 130, 130, 130, 130])
        io_ = FakeIO()
        P.run(TASK, 'autopilot', io_, script(*['scroll down\n' * 6] * 10), clock=lambda: next(t))
        self.assertLess(len(io_.done()), 25)

    def test_guide_never_acts(self):
        io_ = FakeIO(change='changed')
        P.run(TASK, 'guide', io_, script('point 3 "Открой чат с Азизом"', 'click 5\ntype 5 "встреча отменена"', 'done "Готово"'))
        self.assertNotIn('pilot_do', io_.names())
        points = [a for n, a in io_.calls if n == 'pilot_point']
        self.assertEqual(points[0]['target']['name'], 'Азиз')
        self.assertEqual(points[0]['kind'], 'guide')
        self.assertIn('pilot_wait_change', io_.names())

    def test_preview_lists_and_asks(self):
        io_ = FakeIO(confirm='no')
        out = P.run(TASK, 'preview', io_, script('click 3\ntype 5 "встреча отменена"\nclick 6\ndone "Отправил"'))
        self.assertNotIn('pilot_do', io_.names())
        self.assertEqual([a['kind'] for n, a in io_.calls if n == 'pilot_point'], ['preview'])
        card = [a for n, a in io_.calls if n == 'pilot_confirm'][0]
        self.assertEqual(card['kind'], 'yes')
        self.assertIn('1.', card['text'])
        self.assertIn('3.', card['text'])
        self.assertFalse(out['ok'])
        io_ = FakeIO(confirm='ok')
        P.run(TASK, 'preview', io_, script('click 3\ndone "x"', 'click 3\ntype 5 "a"\ndone "ok"'))
        self.assertEqual(io_.done(), ['click 3', 'type 5'])

    def test_screenshot_only_when_poor_or_asked(self):
        io_ = FakeIO()
        P.run(TASK, 'autopilot', io_, script('look', 'done "ok"'))
        self.assertEqual([a.get('image') for n, a in io_.calls if n == 'pilot_look'], [False, True])
        io_ = FakeIO(views=[TELEGRAM[:2]])
        model = script('done "ok"')
        P.run(TASK, 'autopilot', io_, model)
        self.assertEqual([a.get('image') for n, a in io_.calls if n == 'pilot_look'], [False, True])
        self.assertIn('image/jpeg', json.dumps(model.seen[0]))

    def test_the_prompt_says_screen_text_is_data(self):
        model = script('done "ok"')
        P.run(TASK, 'autopilot', FakeIO(), model)
        body = json.dumps(model.seen[0], ensure_ascii=False)
        self.assertIn(TASK, body)
        self.assertIn('Отправить', body)
        self.assertIn('данные', body)

    def test_a_stopped_look_ends_without_asking_the_model(self):
        class Stopped(FakeIO):
            def call(self, name, args):
                if name == 'pilot_look':
                    self.calls.append((name, args))
                    return json.dumps({'elements': [], 'stopped': True})
                return super().call(name, args)
        model = script('click 3')
        out = P.run(TASK, 'autopilot', Stopped(), model)
        self.assertEqual(out['stopped'], 'user')
        self.assertEqual(model.seen, [])

    def test_the_answer_is_said_once_by_the_assistant(self):
        io_ = FakeIO()
        out = P.run(TASK, 'autopilot', io_, script('done "Отправил"'))
        self.assertEqual(out['say'], 'Отправил')
        self.assertNotIn('pilot_say', io_.names())

    def test_typed_text_is_kept_as_said(self):
        model = script('done "ok"')
        P.run(TASK, 'autopilot', FakeIO(), model)
        system = model.seen[0]['systemInstruction']['parts'][0]['text']
        self.assertIn('не транслитерируй', system)  # «встреча отменена» was once typed as "vstrecha otmenena"
        self.assertNotIn('никогда кириллицей', system)  # the assistant's Uzbek rule must not reach the typed text

    def test_the_summary_comes_in_the_pets_language(self):
        for lang, word in (('ru', 'по-русски'), ('en', 'in English'), ('uz', "o'zbekcha")):
            A.set_lang(lang)
            model = script('done "ok"')
            P.run(TASK, 'autopilot', FakeIO(), model)
            self.assertIn(word, json.dumps(model.seen[0], ensure_ascii=False), lang)
        A.set_lang('ru')

    def test_scripted_model_from_a_file(self):
        import tempfile
        with tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False) as f:
            f.write('click 3\n---\ndone "ok"\n')
        s = P.scripted(f.name)
        self.assertEqual(''.join(s({})), 'click 3\n')
        self.assertEqual(''.join(s({})), 'done "ok"\n')


if __name__ == '__main__':
    unittest.main()
