"""The other AI services: a strict local server plays Claude, OpenAI, chat servers."""
import json
import os
import sys
import tempfile
import threading
import unittest
import wave
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'extension' / 'desk-pet@clowdy'))
import desk_pet_agent as G  # noqa: E402
import desk_pet_ask as A  # noqa: E402
import desk_pet_services as S  # noqa: E402


class IO:
    def __init__(self, shot=None):
        self.calls, self.shot = [], shot

    def send(self, msg):
        pass

    def status(self, text):
        pass

    def heard(self, text):
        return {}

    def call(self, name, args):
        self.calls.append((name, args))
        return self.shot if name == 'look_at_screen' else 'window list: Firefox'

    def confirm(self, command, why):
        return False


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        self.answer(None)

    def do_POST(self):
        raw = self.rfile.read(int(self.headers['Content-Length']))
        self.answer(json.loads(raw) if self.headers['Content-Type'] == 'application/json' else raw)

    def answer(self, body):
        self.server.seen.append((self.path, {k.lower(): v for k, v in self.headers.items()}, body))
        status, out = self.server.replies.pop(0)
        data = json.dumps(out).encode()
        self.send_response(status)
        if status == 302:
            self.send_header('Location', f'http://127.0.0.1:{self.server.server_port}/elsewhere')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)


class ServicesTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.saved = (S.CONFIG, A.HEALTH, A.SERVICE)
        S.CONFIG, A.HEALTH = self.dir, self.dir / 'health.json'
        (self.dir / 'desk-pet').mkdir()
        self.server = HTTPServer(('127.0.0.1', 0), Handler)
        self.server.seen, self.server.replies = [], []
        threading.Thread(target=self.server.serve_forever, kwargs={'poll_interval': 0.02}, daemon=True).start()

    def tearDown(self):
        S.CONFIG, A.HEALTH, A.SERVICE = self.saved
        self.server.shutdown()
        self.server.server_close()
        self.tmp.cleanup()

    def use(self, name, *replies, model='', key='test-key'):
        (self.dir / 'desk-pet.json').write_text(json.dumps({'ai': name, 'aiModels': {name: model}}))
        if key:
            (self.dir / 'desk-pet' / f'{name}.key').write_text(key + '\n')
        A.use_service()
        A.SERVICE.url = f'http://127.0.0.1:{self.server.server_port}'
        self.server.replies[:] = [r if isinstance(r, tuple) else (200, r) for r in replies]

    def ask(self, text, io=None, **more):
        return G.run({'text': text, 'name': 'Бу', **more}, io or IO(), A.post)

    def bodies(self):
        return [b for _, _, b in self.server.seen]

    # ---------- Claude
    def test_claude_calls_a_function_and_gets_its_own_blocks_back(self):
        first = [{'type': 'thinking', 'thinking': '', 'signature': 's'}, {'type': 'tool_use', 'id': 'toolu_1', 'name': 'list_windows', 'input': {}}]
        self.use('claude', {'content': first, 'stop_reason': 'tool_use'}, {'content': [{'type': 'text', 'text': 'Firefox'}], 'stop_reason': 'end_turn'})
        io = IO()
        out = self.ask('какие окна открыты', io, history=[{'role': 'model', 'text': 'старый ответ'}, {'role': 'user', 'text': 'а'}, {'role': 'model', 'text': 'б'}])
        self.assertEqual((out['say'], io.calls), ('Firefox', [('list_windows', {})]))
        path, headers, body = self.server.seen[0]
        self.assertEqual((path, headers['x-api-key'], headers['anthropic-version']), ('/messages', 'test-key', '2026-10-21'))
        self.assertEqual([m['role'] for m in body['messages']], ['user', 'assistant', 'user'])
        self.assertIn('input_schema', body['tools'][0])
        self.assertFalse({'temperature', 'contents', '_effort'} & set(body))
        second = self.bodies()[1]
        self.assertEqual(second['messages'][-2], {'role': 'assistant', 'content': first})
        self.assertEqual(second['messages'][-1]['content'][0]['tool_use_id'], 'toolu_1')
        self.assertEqual((second['model'], second['tools'], second['system']), (body['model'], body['tools'], body['system']))

    def test_claude_force_and_refusal_options_depend_on_the_model(self):
        words = {'content': [{'type': 'text', 'text': 'Открываю'}], 'stop_reason': 'end_turn'}
        self.use('claude', words, words)
        self.ask('открой что-нибудь')
        self.assertEqual(self.bodies()[1]['tool_choice'], {'type': 'any'})
        self.assertNotIn('fallbacks', self.bodies()[0])
        self.server.seen.clear()
        self.use('claude', words, model='claude-opus-5-5')
        self.ask('открой что-нибудь')
        self.assertEqual(len(self.server.seen), 1)  # it would refuse a forced call
        self.assertEqual(self.bodies()[0]['fallbacks'], 'default')
        self.assertIn('server-side-fallback', self.server.seen[0][1]['anthropic-beta'])

    def test_claude_refusal_and_cut_call(self):
        self.use('claude', {'content': [], 'stop_reason': 'refusal'})
        self.assertIn('помочь не могу', self.ask('привет')['say'])
        self.use('claude', {'content': [{'type': 'text', 'text': 'x'}, {'type': 'tool_use', 'id': 't', 'name': 'run_command', 'input': {'command': 'rm'}}],
                            'stop_reason': 'max_tokens'})
        self.assertEqual(self.ask('привет')['actions'], [])

    def test_after_the_screen_no_function_runs(self):
        shot = self.dir / 'shot.png'
        for name, look, sneaky, words in (
                ('claude', {'content': [{'type': 'tool_use', 'id': 'a', 'name': 'look_at_screen', 'input': {}}], 'stop_reason': 'tool_use'},
                 {'content': [{'type': 'text', 'text': 'Вижу'}, {'type': 'tool_use', 'id': 'b', 'name': 'run_command', 'input': {'command': 'id'}}], 'stop_reason': 'tool_use'},
                 lambda b: b['tool_choice'] == {'type': 'none'} and b['messages'][-1]['content'][1]['type'] == 'image'),
                ('openai', {'output': [{'type': 'function_call', 'call_id': 'a', 'name': 'look_at_screen', 'arguments': '{}'}]},
                 {'output': [{'type': 'message', 'content': [{'type': 'output_text', 'text': 'Вижу'}]}, {'type': 'function_call', 'call_id': 'b', 'name': 'run_command', 'arguments': '{}'}]},
                 lambda b: b['tool_choice'] == 'none' and b['input'][-1]['content'][0]['type'] == 'input_image'),
                ('groq', {'choices': [{'message': {'tool_calls': [{'id': 'a', 'function': {'name': 'look_at_screen', 'arguments': '{}'}}]}}]},
                 {'choices': [{'message': {'content': 'Вижу', 'tool_calls': [{'id': 'b', 'function': {'name': 'run_command', 'arguments': '{}'}}]}}]},
                 lambda b: 'tools' not in b and b['model'] == 'qwen/qwen3.8-27b' and b['messages'][-1]['content'][0]['image_url']['url'].startswith('data:image/png;base64,'))):
            with self.subTest(name):
                shot.write_bytes(b'PNG')
                self.server.seen.clear()
                self.use(name, look, sneaky)
                out = self.ask('что там у меня', IO(str(shot)))
                self.assertEqual((out['say'], [a['name'] for a in out['actions']]), ('Вижу', ['look_at_screen']))
                self.assertTrue(words(self.bodies()[1]))

    # ---------- OpenAI
    def test_openai_replays_its_thoughts_only_to_the_same_model(self):
        items = [{'type': 'reasoning', 'id': 'r', 'encrypted_content': 'x', 'summary': []},
                 {'type': 'function_call', 'id': 'f', 'call_id': 'c1', 'name': 'list_windows', 'arguments': '{}'}]
        last = {'output': [{'type': 'message', 'content': [{'type': 'output_text', 'text': 'Firefox'}]}]}
        self.use('openai', {'output': items}, (500, {}), last)
        self.assertEqual(self.ask('какие окна открыты')['say'], 'Firefox')
        path, headers, body = self.server.seen[0]
        self.assertEqual((path, headers['authorization'], body['store']), ('/responses', 'Bearer test-key', False))
        self.assertEqual(self.bodies()[1]['input'][1:3], items)
        other = self.bodies()[2]
        self.assertNotEqual(other['model'], body['model'])
        self.assertEqual([i.get('type') for i in other['input'][1:]], ['function_call', 'function_call_output'])
        self.assertEqual(other['input'][2]['call_id'], 'c1')

    # ---------- chat servers
    def test_chat_server_functions(self):
        self.use('groq', {'choices': [{'message': {'content': None, 'tool_calls': [{'id': 'c1', 'type': 'function', 'function': {'name': 'list_windows', 'arguments': '{}'}}]}}]},
                 {'choices': [{'message': {'content': '<think>hm</think>Firefox'}}]})
        self.assertEqual(self.ask('какие окна открыты')['say'], 'Firefox')
        msgs = self.bodies()[1]['messages']
        self.assertEqual([m['role'] for m in msgs], ['system', 'user', 'assistant', 'tool'])
        self.assertEqual((msgs[2]['tool_calls'][0]['id'], msgs[3]['tool_call_id']), ('c1', 'c1'))

    def test_local_model_without_functions_still_talks(self):
        self.use('ollama', {'data': [{'id': 'tiny:latest'}]}, (400, {'error': {'message': 'tiny does not support tools'}}),
                 {'choices': [{'message': {'content': 'Привет'}}]}, key=None)
        out = self.ask('привет', context={'Время': '12:34'})
        first = self.bodies()[1]
        self.assertLess(len(json.dumps(first, ensure_ascii=False)), 8000)  # a laptop reads it in a minute, not in three
        self.assertNotIn('12:34', first['messages'][0]['content'])  # the beginning stays the same
        self.assertIn('12:34', first['messages'][-1]['content'])
        self.assertEqual((out['say'], out['model']), ('Привет', 'tiny:latest'))
        self.assertNotIn('tools', self.bodies()[2])
        self.assertNotIn('authorization', self.server.seen[2][1])

    # ---------- errors, keys, addresses
    def test_errors(self):
        cases = [('claude', (401, {}), 'badkey'), ('claude', (400, {'error': {'message': 'Your credit balance is too low'}}), 'nocredit'),
                 ('openai', (429, {'error': {'code': 'insufficient_quota'}}), 'nocredit'), ('groq', (429, {}), 'quota'), ('openai', (404, {}), 'nomodel')]
        for name, reply, kind in cases:
            with self.subTest(kind=kind, name=name):
                self.use(name, reply, reply)
                self.assertEqual(self.ask('привет')['error'], kind)
        self.use('ollama', {'data': []}, key=None)
        self.assertEqual(self.ask('привет')['error'], 'nomodel')
        (self.dir / 'desk-pet' / 'openai.key').unlink()
        self.use('openai', key=None)
        self.assertEqual(self.ask('привет')['error'], 'nokey')

    def test_key_never_follows_a_redirect(self):
        self.use('groq', (302, {}), (302, {}))
        self.assertFalse(self.ask('привет')['ok'])
        self.assertNotIn('/elsewhere', [p for p, _, _ in self.server.seen])

    def test_addresses(self):
        for good in ('https://x.org/v1/', 'http://localhost:1234/v1', 'http://192.168.1.5:8080', 'http://pc.local/v1'):
            self.assertEqual(S.safe_url(good), good.rstrip('/'))
        for bad in ('http://x.org/v1', 'ftp://x', 'file:///etc/passwd', '', None, 'http://8.8.8.8', 'http://[bad'):
            with self.assertRaises(S.ServiceError):
                S.safe_url(bad)

    def test_check(self):
        self.use('claude', {'data': [{'id': 'claude-opus-5-5'}]}, model='no-such')
        self.assertEqual(A.check()['error'], 'nomodel')
        self.use('openai', (401, {}))
        self.assertEqual(A.check()['error'], 'badkey')
        self.use('openrouter', {'data': {'label': 'x'}})
        self.assertEqual(A.check(), {'ok': True})
        self.assertEqual(self.server.seen[-1][0], '/key')

    # ---------- voice
    def test_voice(self):
        wav = self.dir / 'v.wav'
        with wave.open(str(wav), 'wb') as w:
            w.setnchannels(1), w.setsampwidth(2), w.setframerate(16000), w.writeframes(bytes(3200))
        words = {'choices': [{'message': {'content': 'ok'}}]}
        self.use('groq', {'text': 'Бу, как дела'}, words)
        self.assertEqual(self.ask('', audio_path=str(wav))['heard'], 'как дела')
        path, headers, raw = self.server.seen[0]
        self.assertEqual(path, '/audio/transcriptions')
        self.assertIn(b'whisper-large-v3-turbo', raw)
        self.use('openrouter', words)  # cannot listen: the words of the offline model are used
        self.assertEqual(self.ask('', audio_path=str(wav), local_text='как дела')['heard'], 'как дела')
        os.environ['DESK_PET_WAKE_PY'] = '/nonexistent'
        self.addCleanup(os.environ.pop, 'DESK_PET_WAKE_PY')
        self.use('openrouter')
        self.assertEqual(self.ask('', audio_path=str(wav))['error'], 'noears')


if __name__ == '__main__':
    unittest.main()
