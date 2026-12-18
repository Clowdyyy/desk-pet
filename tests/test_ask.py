import io
import json
import os
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'extension' / 'desk-pet@clowdy'))
import desk_pet_ask as A  # noqa: E402


def http_error(code, body):
    return urllib.error.HTTPError('u', code, 'x', {}, io.BytesIO(body.encode()))


class AskTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.key = Path(self.tmp.name) / 'gemini.key'
        self.key.write_text('AIzaTESTKEY\n')
        A.KEY_FILE = self.key
        A.MODEL_CACHE = Path(self.tmp.name) / 'model'
        os.environ.pop('DESK_PET_GEMINI_MODEL', None)

    def tearDown(self):
        self.tmp.cleanup()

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
        self.assertEqual(A.ask({'text': 'hi'})['error'], 'nokey')

    def test_quota_falls_back_to_next_model_and_remembers(self):
        calls = []

        def poster(model, key, body):
            calls.append(model)
            self.assertEqual(key, 'AIzaTESTKEY')
            if model == A.MODELS[0]:
                raise http_error(429, '{"error":{"status":"RESOURCE_EXHAUSTED"}}')
            return {'candidates': [{'content': {'parts': [{'text': 'Привет!'}]}}]}

        out = A.ask({'text': 'hi'}, poster)
        self.assertTrue(out['ok'])
        self.assertEqual(out['model'], A.MODELS[1])
        self.assertEqual(calls, A.MODELS[:2])
        self.assertEqual(A.model_order()[0], A.MODELS[1])

    def test_bad_key_stops(self):
        def poster(model, key, body):
            raise http_error(400, '{"error":{"details":[{"reason":"API_KEY_INVALID"}]}}')
        out = A.ask({'text': 'hi'}, poster)
        self.assertEqual(out['error'], 'badkey')
        self.assertNotIn('AIza', json.dumps(out))

    def test_region(self):
        def poster(model, key, body):
            raise http_error(400, 'User location is not supported for the API use.')
        self.assertEqual(A.ask({'text': 'hi'}, poster)['error'], 'region')

    def test_network(self):
        def poster(model, key, body):
            raise urllib.error.URLError('down')
        self.assertEqual(A.ask({'text': 'hi'}, poster)['error'], 'net')

    def test_all_quota(self):
        def poster(model, key, body):
            raise http_error(429, 'RESOURCE_EXHAUSTED')
        self.assertEqual(A.ask({'text': 'hi'}, poster)['error'], 'quota')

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

    def test_split_heard(self):
        self.assertEqual(A.split_heard('🎤 «открой телеграм»\nОткрываю!'), ('открой телеграм', 'Открываю!'))
        self.assertEqual(A.split_heard('Просто ответ'), (None, 'Просто ответ'))

    def test_voice_is_transcribed_then_asked_as_text(self):
        wav = Path(self.tmp.name) / 'v.wav'
        wav.write_bytes(b'WAVDATA')
        bodies = []

        def poster(model, key, body):
            bodies.append(body)
            if len(bodies) == 1:  # transcription: audio, no tools, no persona
                self.assertNotIn('tools', body)
                self.assertEqual(body['contents'][0]['parts'][1]['inline_data']['mime_type'], 'audio/wav')
                return {'candidates': [{'content': {'parts': [{'text': 'открой спотифай и сделай громче'}]}}]}
            # second request: plain text with tools, no audio
            self.assertIn('tools', body)
            self.assertEqual(body['contents'][-1]['parts'], [{'text': 'открой спотифай и сделай громче'}])
            return {'candidates': [{'content': {'parts': [
                {'functionCall': {'name': 'open_app', 'args': {'name': 'Spotify'}}},
                {'functionCall': {'name': 'volume', 'args': {'action': 'up'}}}]}}]}
        out = A.ask({'text': '', 'audio_path': str(wav)}, poster)
        self.assertEqual(len(bodies), 2)
        self.assertEqual(out['heard'], 'открой спотифай и сделай громче')
        self.assertEqual([a['name'] for a in out['actions']], ['open_app', 'volume'])

    def test_voice_silence(self):
        wav = Path(self.tmp.name) / 'v.wav'
        wav.write_bytes(b'WAVDATA')
        out = A.ask({'audio_path': str(wav)}, lambda m, k, b: {'candidates': [{'content': {'parts': [{'text': '  '}]}}]})
        self.assertTrue(out['ok'])
        self.assertIn('Не расслышал', out['say'])
        self.assertEqual(A.ask({'audio_path': '/nope.wav'}, None)['say'], 'Ничего не записалось. Проверь микрофон')

    def test_command_without_call_is_retried_with_forced_call(self):
        bodies = []

        def poster(model, key, body):
            bodies.append(body)
            if 'toolConfig' not in body:
                return {'candidates': [{'content': {'parts': [{'text': 'Делаю темнее!'}]}}]}
            self.assertEqual(body['toolConfig']['functionCallingConfig']['mode'], 'ANY')
            return {'candidates': [{'content': {'parts': [{'functionCall': {'name': 'brightness', 'args': {'action': 'down'}}}]}}]}
        out = A.ask({'text': 'сделай темнее'}, poster)
        self.assertEqual(len(bodies), 2)
        self.assertEqual(out['actions'], [{'name': 'brightness', 'args': {'action': 'down'}}])

    def test_question_is_not_forced(self):
        bodies = []

        def poster(model, key, body):
            bodies.append(body)
            return {'candidates': [{'content': {'parts': [{'text': 'Сейчас 100%'}]}}]}
        out = A.ask({'text': 'какая сейчас яркость?'}, poster)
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
