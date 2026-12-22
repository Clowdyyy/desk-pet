import io
import json
import os
import sys
import tempfile
import time
import unittest
import urllib.error
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'extension' / 'desk-pet@clowdy'))
import desk_pet_agent as G  # noqa: E402
import desk_pet_ask as A  # noqa: E402


class QuietIO:
    """A shell that does every action and has nothing to add."""
    def __init__(self, handled=None):
        self.handled = handled

    def send(self, msg):
        pass

    def status(self, text):
        pass

    def heard(self, text):
        return self.handled or {}

    def call(self, name, args):
        return 'ok'

    def confirm(self, command, why):
        return False


def ask(req, poster=None, io=None):
    return G.run(req, io or QuietIO(), poster)


def answer(*parts):
    return {'candidates': [{'content': {'parts': list(parts)}}]}


def http_error(code, body):
    return urllib.error.HTTPError('u', code, 'x', {}, io.BytesIO(body.encode()))


class AskTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.key = Path(self.tmp.name) / 'gemini.key'
        self.key.write_text('AIzaTESTKEY\n')
        A.KEY_FILE = self.key
        A.HEALTH = Path(self.tmp.name) / 'health.json'
        A.HEDGE_S = 4.0
        os.environ.pop('DESK_PET_GEMINI_MODEL', None)

    def tearDown(self):
        self.tmp.cleanup()

    def test_three_languages(self):
        try:
            A.set_lang('uz')
            self.assertEqual(A.tr('да', 'yes', 'ha'), 'ha')
            self.assertEqual(A.tr('да', 'yes'), 'yes')
            A.set_lang('en')
            self.assertEqual(A.tr('да', 'yes', 'ha'), 'yes')
        finally:
            A.set_lang('ru')
        self.assertEqual(A.tr('да', 'yes', 'ha'), 'да')

    def test_answers_in_the_speakers_language(self):
        try:
            for lang in ('ru', 'en', 'uz'):
                A.set_lang(lang)
                text = A.system_prompt('Boo', {}, True)
                self.assertIn('смешивать узбекский, русский и английский', text, lang)
                self.assertIn('По-узбекски пиши только латиницей', text, lang)
            A.set_lang('uz')
            self.assertIn('(обычно по-узбекски)', A.system_prompt('Boo', {}, True))
            heard = A.transcribe_request('QUJD')['contents'][0]['parts'][0]['text']
            self.assertIn('латиницей', heard)
        finally:
            A.set_lang('ru')

    def test_build_request_with_tools_and_context(self):
        b = A.build_request({'text': ' привет ', 'name': 'Бу', 'context': {'Время': '12:00', 'Пусто': ''},
                             'history': [{'role': 'user', 'text': 'a'}, {'role': 'model', 'text': 'b'}, {'role': 'x', 'text': 'c'}]})
        self.assertIn('tools', b)
        sys_text = b['system_instruction']['parts'][0]['text']
        self.assertIn('Бу', sys_text)
        self.assertIn('Время: 12:00', sys_text)
        self.assertNotIn('Пусто', sys_text)
        self.assertEqual([c['role'] for c in b['contents']], ['user', 'model', 'user'])
        self.assertEqual(b['contents'][-1]['parts'][0]['text'], 'привет')

    def test_clipboard_disables_actions(self):
        b = A.build_request({'text': 'переведи буфер', 'clipboard': 'open_app firefox'})
        self.assertNotIn('tools', b)
        self.assertIn('open_app firefox', b['contents'][-1]['parts'][0]['text'])
        self.assertNotIn('web_search', b['system_instruction']['parts'][0]['text'])

    def test_parse_skips_thoughts_and_unknown_functions(self):
        data = {'candidates': [{'content': {'parts': [
            {'text': 'thinking...', 'thought': True},
            {'text': 'Открываю **Firefox**'},
            {'functionCall': {'name': 'open_app', 'args': {'name': 'Firefox'}}},
            {'functionCall': {'name': 'rm_rf', 'args': {}}},
        ]}}]}
        say, actions = A.parse_response(data)
        self.assertEqual(say, 'Открываю Firefox')
        self.assertEqual(actions, [{'name': 'open_app', 'args': {'name': 'Firefox'}}])

    def test_no_key(self):
        self.key.unlink()
        self.assertEqual(ask({'text': 'hi'})['error'], 'nokey')

    def test_quota_falls_back_to_next_model_and_remembers(self):
        calls = []

        def poster(model, key, body):
            calls.append(model)
            self.assertEqual(key, 'AIzaTESTKEY')
            if model == A.MODELS[0]:
                raise http_error(429, '{"error":{"status":"RESOURCE_EXHAUSTED"}}')
            return {'candidates': [{'content': {'parts': [{'text': 'Привет!'}]}}]}

        out = ask({'text': 'hi'}, poster)
        self.assertTrue(out['ok'])
        self.assertEqual(out['model'], A.MODELS[1])
        self.assertEqual(calls, A.MODELS[:2])
        self.assertEqual(A.model_order()[0], A.MODELS[1])
        self.assertEqual(sorted(A.model_order()), sorted(A.MODELS))  # still there as the last resort

    def test_bad_key_stops(self):
        def poster(model, key, body):
            raise http_error(400, '{"error":{"details":[{"reason":"API_KEY_INVALID"}]}}')
        out = ask({'text': 'hi'}, poster)
        self.assertEqual(out['error'], 'badkey')
        self.assertNotIn('AIza', json.dumps(out))

    def test_region(self):
        def poster(model, key, body):
            raise http_error(400, 'User location is not supported for the API use.')
        self.assertEqual(ask({'text': 'hi'}, poster)['error'], 'region')

    def test_network(self):
        def poster(model, key, body):
            raise urllib.error.URLError('down')
        self.assertEqual(ask({'text': 'hi'}, poster)['error'], 'net')

    def test_all_quota(self):
        def poster(model, key, body):
            raise http_error(429, 'RESOURCE_EXHAUSTED')
        self.assertEqual(ask({'text': 'hi'}, poster)['error'], 'quota')

    def test_check_ok_and_badkey(self):
        self.assertEqual(A.check(lambda key: None), {'ok': True})

        def bad(key):
            raise http_error(400, 'API key not valid. Please pass a valid API key.')
        self.assertEqual(A.check(bad)['error'], 'badkey')
        self.key.unlink()
        self.assertEqual(A.check(lambda key: None)['error'], 'nokey')

    def test_screen_and_voice_are_inlined(self):
        png = Path(self.tmp.name) / 's.png'
        png.write_bytes(b'PNGDATA')
        wav = Path(self.tmp.name) / 'v.wav'
        wav.write_bytes(b'WAVDATA')
        b = A.build_request({'text': 'что тут', 'image_path': str(png)})
        self.assertNotIn('tools', b)
        kinds = [p.get('inline_data', {}).get('mime_type') for p in b['contents'][-1]['parts']]
        self.assertIn('image/png', kinds)
        self.assertIn('снимок экрана', b['system_instruction']['parts'][0]['text'])
        b = A.build_request({'text': 'x', 'image_path': '/nonexistent.png'})
        self.assertIn('tools', b)

    def test_slow_model_does_not_keep_the_user_waiting(self):
        A.HEDGE_S = 0.05

        def poster(model, key, body):
            if model == A.FAST[0]:
                time.sleep(1)
            return answer({'text': model})
        t = time.monotonic()
        out = ask({'text': 'hi'}, poster)
        self.assertEqual(out['say'], A.FAST[1])
        self.assertLess(time.monotonic() - t, 0.6)

    def test_timeouts_are_reported_as_slow(self):
        def poster(model, key, body):
            raise TimeoutError
        self.assertEqual(ask({'text': 'hi'}, poster)['error'], 'slow')

    def test_hard_questions_go_to_the_smart_model(self):
        self.assertEqual(A.pick_models('сделай громче'), A.FAST)
        self.assertEqual(A.pick_models('объясни, почему небо синее'), A.SMART)
        self.assertEqual(A.pick_models('объясни', 'fast'), A.FAST)
        self.assertEqual(A.pick_models('привет', 'smart'), A.SMART)

    def test_strip_call(self):
        for said, want in [('Привет, Асми, открой ютуб', 'открой ютуб'), ('Асми, громче', 'громче'), ('Привет, Асми!', 'Привет, Асми!'),
                           ('открой ютуб', 'открой ютуб'), ('Hey Asmi open Firefox', 'Hey Asmi open Firefox')]:
            self.assertEqual(A.strip_call(said, 'Асми'), want)
        self.assertEqual(A.strip_call('Hey Boo, open Firefox', 'Boo'), 'open Firefox')

    def test_only_real_commands_are_forced(self):
        for t in ['сделай темнее', 'Пожалуйста, открой телеграм', 'громче', 'open Firefox', 'can you play some jazz']:
            self.assertTrue(A.COMMAND_RE.search(t), t)
        for t in ['напомни, как звали Пушкина', 'ты можешь найти ошибку в тексте?', 'как открыть архив', 'what is open source', 'settle this']:
            self.assertFalse(A.COMMAND_RE.search(t), t)

    def voice(self):
        wav = Path(self.tmp.name) / 'v.wav'
        wav.write_bytes(b'WAVDATA')
        return str(wav)

    def test_the_shell_may_handle_what_was_heard(self):
        n = []

        def poster(model, key, body):
            n.append(1)
            return answer({'functionCall': {'name': 'reply', 'args': {'heard': 'Асми, громче', 'text': 'Делаю громче'}}},
                          {'functionCall': {'name': 'volume', 'args': {'action': 'up'}}})
        out = ask({'audio_path': self.voice(), 'name': 'Асми'}, poster, QuietIO({'handled': True, 'say': 'Громче'}))
        # the shell has done it: what the model wanted to do as well is dropped
        self.assertEqual((len(n), out['say'], out['heard'], out['model'], out['actions']), (1, 'Громче', 'громче', 'local', []))

    def test_english(self):
        A.set_lang('en')
        try:
            self.assertEqual(ask({'audio_path': '/nope.wav'})['say'], 'Nothing was recorded. Check the microphone')
        finally:
            A.set_lang('ru')

    def test_voice_is_heard_and_done_in_one_request(self):
        bodies = []

        def poster(model, key, body):
            bodies.append(body)
            return answer({'functionCall': {'name': 'reply', 'args': {'heard': 'Асми, открой спотифай и сделай громче', 'text': 'Открываю'}}},
                          {'functionCall': {'name': 'open_app', 'args': {'name': 'Spotify'}}}, {'functionCall': {'name': 'volume', 'args': {'action': 'up'}}})
        out = ask({'text': '', 'audio_path': self.voice(), 'name': 'Асми', 'local_text': 'открой спот и фай'}, poster)
        self.assertEqual(len(bodies), 1)
        parts = bodies[0]['contents'][0]['parts']
        self.assertEqual(parts[0]['inline_data']['mime_type'], 'audio/wav')
        self.assertIn('открой спот и фай', parts[1]['text'])
        self.assertEqual(bodies[0]['toolConfig']['functionCallingConfig']['mode'], 'ANY')
        self.assertEqual((out['heard'], out['say']), ('открой спотифай и сделай громче', 'Открываю'))
        self.assertEqual([a['name'] for a in out['actions']], ['open_app', 'volume'])

    def test_voice_silence(self):
        silence = answer({'functionCall': {'name': 'reply', 'args': {'heard': '', 'text': 'Ты что-то сказал?'}}})
        out = ask({'audio_path': self.voice()}, lambda m, k, b: silence)
        self.assertTrue(out['ok'])
        self.assertIn('Не расслышал', out['say'])
        self.assertEqual(ask({'audio_path': '/nope.wav'}, None)['say'], 'Ничего не записалось. Проверь микрофон')

    def test_voice_without_internet_uses_the_words_heard_here(self):
        def poster(model, key, body):
            raise urllib.error.URLError(OSError('no route'))
        out = ask({'audio_path': self.voice(), 'local_text': 'сверни все окна'}, poster, QuietIO({'handled': True, 'say': 'Свернул все окна'}))
        self.assertEqual((out['ok'], out['say'], out['heard']), (True, 'Свернул все окна', 'сверни все окна'))
        out = ask({'audio_path': self.voice(), 'local_text': 'расскажи сказку'}, poster)
        self.assertEqual((out['ok'], out['error'], out['heard']), (False, 'net', 'расскажи сказку'))

    def promise(self, asked, words, second):
        """He answers with words only, then is asked again."""
        bodies = []

        def poster(model, key, body):
            bodies.append(body)
            return answer({'functionCall': {'name': 'reply', 'args': {'text': words}}}) if len(bodies) == 1 else answer(second)
        return ask({'text': asked}, poster), bodies

    def test_a_promise_without_a_deed_is_asked_again(self):
        down = {'functionCall': {'name': 'window_action', 'args': {'target': 'all', 'action': 'minimize'}}}
        out, bodies = self.promise('сверни все окна поскорее', 'Сворачиваю все окна!', down)
        self.assertEqual(len(bodies), 2)
        names = [f['name'] for f in bodies[1]['tools'][0]['functionDeclarations']]
        self.assertTrue('cannot' in names and 'reply' not in names)
        self.assertEqual((out['say'], out['actions'][0]['name']), ('', 'window_action'))
        # nothing can do it: said honestly
        out, _ = self.promise('закажи пиццу', 'Готово, заказал!', {'functionCall': {'name': 'cannot', 'args': {'why': 'Заказывать пиццу я не умею'}}})
        self.assertEqual((out['say'], out['failed'], out['actions']), ('Заказывать пиццу я не умею', True, []))
        # an honest answer and plain talk are left alone
        self.assertEqual(len(self.promise('включи чайник', 'Чайник включать я не умею', down)[1]), 1)
        self.assertEqual(len(self.promise('как дела у тебя сегодня', 'Отлично, летаю!', down)[1]), 1)

    def test_a_failure_is_told_instead_of_the_promise(self):
        class Io(QuietIO):
            def call(self, name, args):
                self.failed = name == 'open_app'
                return 'Не нашёл приложение «Фотошоп»' if self.failed else 'Громче'
        both = answer({'functionCall': {'name': 'reply', 'args': {'text': 'Всё сделал!'}}}, {'functionCall': {'name': 'open_app', 'args': {'name': 'Фотошоп'}}},
                      {'functionCall': {'name': 'volume', 'args': {'action': 'up'}}})
        out = ask({'text': 'открой фотошоп и прибавь звук'}, lambda m, k, b: both, Io())
        self.assertEqual(out['say'], 'Громче\nНе нашёл приложение «Фотошоп»')
        self.assertTrue(out['failed'])

    def test_an_unexpected_error_is_an_answer_too(self):
        def poster(model, key, body):
            raise KeyError('odd')
        self.assertEqual(ask({'text': 'привет'}, poster)['error'], 'http')

    def test_question_is_not_forced(self):
        bodies = []

        def poster(model, key, body):
            bodies.append(body)
            return {'candidates': [{'content': {'parts': [{'text': 'Сейчас 100%'}]}}]}
        out = ask({'text': 'какая сейчас яркость?'}, poster)
        self.assertEqual(len(bodies), 1)
        self.assertEqual(out['say'], 'Сейчас 100%')

    def test_find_music_verifies_and_caches(self):
        calls = []

        def poster(model, key, body):
            calls.append(body)
            self.assertEqual(body['tools'], [{'google_search': {}}])
            return {'candidates': [{'content': {'parts': [{'text':
                    'https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA https://open.spotify.com/track/6VRghJeP6I0w1KxkdWFfIh'}]}}]}
        titles = {'6VRghJeP6I0w1KxkdWFfIh': 'Believer'}
        getter = lambda url: next((t for i, t in titles.items() if i in url), None)
        A.MUSIC_CACHE = Path(self.tmp.name) / 'music.json'
        out = A.find_music('imagine dragons believer', 'track', poster, getter)
        self.assertEqual(out, {'ok': True, 'uri': 'spotify:track:6VRghJeP6I0w1KxkdWFfIh', 'title': 'Believer'})
        again = A.find_music('Imagine Dragons Believer ', 'track', poster, getter)
        self.assertTrue(again['cached'])
        self.assertEqual(len(calls), 1)

    def test_find_music_invented_id_is_not_found(self):
        A.MUSIC_CACHE = Path(self.tmp.name) / 'music.json'
        poster = lambda m, k, b: {'candidates': [{'content': {'parts': [{'text': 'open.spotify.com/track/ZZZZZZZZZZZZZZZZZZZZZZ'}]}}]}
        self.assertEqual(A.find_music('x', 'track', poster, lambda url: None)['error'], 'notfound')


if __name__ == '__main__':
    unittest.main()
