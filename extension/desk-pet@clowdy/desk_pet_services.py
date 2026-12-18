"""The AI services the pet can talk to. The conversation (desk_pet_agent.py) is written in Gemini's
format; here it is translated for Claude, OpenAI and everything that speaks OpenAI's chat format.

The choice is in ~/.config/desk-pet.json: "ai" (a name from SERVICES), "aiModels" ({name: model},
empty = the models below) and "aiUrl" (for "custom"). Keys: ~/.config/desk-pet/<name>.key, mode 600.
"""
import ipaddress
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

CONFIG = Path(os.environ.get('XDG_CONFIG_HOME') or Path.home() / '.config')
DATA = Path(os.environ.get('XDG_DATA_HOME') or Path.home() / '.local' / 'share') / 'desk-pet'
MAX_TOKENS = 16000

# fast/smart: models in the order they are tried. ears: the model that turns speech into text;
# without it speech is recognised on this computer. small: a laptop reads a long request for minutes,
# so it gets fewer functions and a beginning that never changes (Ollama does not read that part twice). vision: the model for pictures, when it is another one.
SERVICES = {
    'gemini': {},  # desk_pet_ask.py
    'claude': {'kind': 'claude', 'url': 'https://api.anthropic.com/v1',
               'fast': ['claude-haiku-5-5', 'claude-opus-5-5'], 'smart': ['claude-opus-5-5', 'claude-haiku-5-5']},
    'openai': {'kind': 'responses', 'url': 'https://api.openai.com/v1', 'ears': 'gpt-transcribe',
               'fast': ['gpt-6-luna', 'gpt-6.1-terra'], 'smart': ['gpt-6.1-terra', 'gpt-6-luna']},
    'openrouter': {'kind': 'chat', 'url': 'https://openrouter.ai/api/v1', 'check': '/key',
                   'fast': ['openrouter/free'], 'smart': ['openrouter/auto', 'openrouter/free']},
    'groq': {'kind': 'chat', 'url': 'https://api.groq.com/openai/v1', 'ears': 'whisper-large-v3-turbo', 'vision': 'qwen/qwen3.8-27b',
             'fast': ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'], 'smart': ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']},
    'ollama': {'kind': 'chat', 'url': 'http://localhost:11434/v1', 'keyless': True, 'timeout': 120, 'small': True},
    'custom': {'kind': 'chat', 'keyless': True, 'timeout': 60},
}


class ServiceError(Exception):
    """kind: one of the error names of desk_pet_ask.py"""

    def __init__(self, kind):
        super().__init__(kind)
        self.kind = kind


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """A redirect would carry the key to another address."""

    def redirect_request(self, *args):
        return None


OPENER = urllib.request.build_opener(NoRedirect)


def settings():
    try:
        s = json.loads((CONFIG / 'desk-pet.json').read_text())
        return s if isinstance(s, dict) else {}
    except (OSError, ValueError):
        return {}


def safe_url(url):
    """A key and questions go only over https, or over http inside the home network."""
    url = str(url or '').strip().rstrip('/')
    try:
        parts = urllib.parse.urlsplit(url)
        host = parts.hostname or ''
    except ValueError:
        host = ''
    if not host:
        raise ServiceError('badurl')
    if parts.scheme == 'http':
        try:
            near = ipaddress.ip_address(host).is_private
        except ValueError:
            near = host == 'localhost' or host.endswith('.local')
        if not near:
            raise ServiceError('badurl')
    elif parts.scheme != 'https':
        raise ServiceError('badurl')
    return url


class Service:
    def __init__(self, name='gemini', model='', url=''):
        self.name = name if name in SERVICES else 'gemini'
        info = SERVICES[self.name]
        self.kind = info.get('kind', 'gemini')
        self.url = info.get('url') or url
        self.ears = info.get('ears')
        self.vision = None if model else info.get('vision')
        self.keyless = info.get('keyless', False)
        self.timeout = info.get('timeout', 40)
        self.small = info.get('small', False)
        self.check_path = info.get('check', '/models')
        self.model = model
        self.fast = [model] if model else info.get('fast', [])
        self.smart = [model] if model else info.get('smart', [])

    @property
    def gemini(self):
        return self.name == 'gemini'

    def key(self):
        try:
            key = (CONFIG / 'desk-pet' / f'{self.name}.key').read_text().strip()
        except OSError:
            key = ''
        return key or ('-' if self.keyless else None)  # '-': there is no key and none is needed

    def headers(self, key):
        if self.kind == 'claude':
            return {'x-api-key': key, 'anthropic-version': '2026-10-21'}
        return {} if key == '-' else {'Authorization': f'Bearer {key}'}

    def open(self, path, key, data=None, headers=None, timeout=None):
        r = urllib.request.Request(safe_url(self.url) + path, data=data, headers={'User-Agent': 'desk-pet', **self.headers(key), **(headers or {})})
        with OPENER.open(r, timeout=timeout or self.timeout) as resp:
            out = json.load(resp)
        if not isinstance(out, dict):
            raise ValueError('not an object')
        return out

    def models(self, key):
        return [m['id'] for m in self.open(self.check_path + ('?limit=1000' if self.kind == 'claude' else ''), key, timeout=12).get('data') or []
                if isinstance(m, dict) and m.get('id')]

    def choose(self, smart, key):
        """The models to try. A server with its own models and no choice made: the first one it has."""
        if not self.fast:
            have = self.models(key)
            if not have:
                raise ServiceError('nomodel')
            self.fast = self.smart = have[:1]
        return self.smart if smart else self.fast

    def check(self, key):
        if self.check_path != '/models':  # the list of models is public there and proves nothing about the key
            self.open(self.check_path, key, timeout=12)
            return
        have = self.models(key)
        if self.model and self.model not in have and f'{self.model}:latest' not in have or self.name == 'ollama' and not have:
            raise ServiceError('nomodel')

    # ---------------------------------------------------------------- one question
    def post(self, model, key, body):
        """The same call as desk_pet_ask.post: Gemini's format in and out."""
        return {'claude': self._claude, 'responses': self._responses, 'chat': self._chat}[self.kind](model, key, body)

    def _send(self, path, key, body, headers=None):
        return self.open(path, key, json.dumps(body).encode(), {'Content-Type': 'application/json', **(headers or {})})

    def _claude(self, model, key, body):
        messages = []
        for c in body['contents']:
            if c.get('_raw'):
                messages.append({'role': 'assistant', 'content': c['_raw']['items']})
                continue
            blocks = []
            for p in c['parts']:
                if 'functionCall' in p:
                    fc = p['functionCall']
                    blocks.append({'type': 'tool_use', 'id': fc['id'], 'name': fc['name'], 'input': fc.get('args') or {}})
                elif 'functionResponse' in p:
                    fr = p['functionResponse']
                    blocks.append({'type': 'tool_result', 'tool_use_id': fr['id'], 'content': result_text(fr)})
                elif 'inline_data' in p:
                    d = p['inline_data']
                    blocks.append({'type': 'image', 'source': {'type': 'base64', 'media_type': d['mime_type'], 'data': d['data']}})
                elif p.get('text'):
                    blocks.append({'type': 'text', 'text': p['text']})
            if blocks:
                messages.append({'role': 'assistant' if c['role'] == 'model' else 'user', 'content': blocks})
        while messages and messages[0]['role'] != 'user':  # a cut history may begin with an answer
            messages.pop(0)
        out = {'model': model, 'max_tokens': MAX_TOKENS, 'messages': messages}
        if system_text(body):
            out['system'] = system_text(body)
        tools, mode = tools_of(body)
        if tools:
            out['tools'] = [{'name': t['name'], 'description': t['description'], 'input_schema': t['parameters']} for t in tools]
            if mode == 'NONE':
                out['tool_choice'] = {'type': 'none'}
            elif mode == 'ANY' and can_force(model):
                out['tool_choice'] = {'type': 'any'}
        if re.match(r'claude-\w+-5', model):
            out['output_config'] = {'effort': body.get('_effort', 'low')}
        headers = {}
        if re.match(r'claude-(opus-5|fable-5|sonnet-5-5)', model):  # a declined question goes to a model that may answer it
            headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'
            out['fallbacks'] = 'default'
        data = self._send('/messages', key, out, headers)
        items = data.get('content') or []
        parts = [{'text': b['text']} for b in items if b.get('type') == 'text' and b.get('text')]
        if data.get('stop_reason') == 'refusal':
            return answer([{'text': REFUSED}])
        if mode != 'NONE' and data.get('stop_reason') != 'max_tokens':  # a cut call has only half of its arguments
            parts += [call(b['name'], b.get('input'), b['id']) for b in items if b.get('type') == 'tool_use']
        return answer(parts, {'model': model, 'items': items})

    def _responses(self, model, key, body):
        items = []
        for c in body['contents']:
            raw = c.get('_raw')
            if raw and raw['model'] == model:  # with the model's own thoughts, which only it can read
                items += raw['items']
                continue
            content = []
            for p in c['parts']:
                if 'functionCall' in p:
                    fc = p['functionCall']
                    items.append({'type': 'function_call', 'call_id': fc['id'], 'name': fc['name'], 'arguments': json.dumps(fc.get('args') or {})})
                elif 'functionResponse' in p:
                    fr = p['functionResponse']
                    items.append({'type': 'function_call_output', 'call_id': fr['id'], 'output': result_text(fr)})
                elif 'inline_data' in p:
                    content.append({'type': 'input_image', 'image_url': data_url(p['inline_data'])})
                elif p.get('text'):
                    content.append({'type': 'output_text' if c['role'] == 'model' else 'input_text', 'text': p['text']})
            if content:
                items.append({'role': 'assistant' if c['role'] == 'model' else 'user', 'content': content})
        out = {'model': model, 'input': items, 'max_output_tokens': MAX_TOKENS, 'store': False,
               'include': ['reasoning.encrypted_content'], 'reasoning': {'effort': body.get('_effort', 'low')}}
        if system_text(body):
            out['instructions'] = system_text(body)
        tools, mode = tools_of(body)
        if tools:
            out['tools'] = [{'type': 'function', 'name': t['name'], 'description': t['description'], 'parameters': t['parameters'],
                             'strict': False} for t in tools]
            out['tool_choice'] = {'NONE': 'none', 'ANY': 'required'}.get(mode, 'auto')
        data = self._send('/responses', key, out)
        items, parts = data.get('output') or [], []
        for it in items:
            if it.get('type') == 'message':
                parts += [{'text': b.get('text') or b.get('refusal')} for b in it.get('content') or [] if b.get('text') or b.get('refusal')]
            elif it.get('type') == 'function_call' and mode != 'NONE' and data.get('status') != 'incomplete':
                parts.append(call(it['name'], it.get('arguments'), it['call_id']))
        return answer(parts, {'model': model, 'items': items})

    def _chat(self, model, key, body):
        messages, pictures = [], False
        if system_text(body):
            messages.append({'role': 'system', 'content': system_text(body)})
        for c in body['contents']:
            text, images, calls = [], [], []
            for p in c['parts']:
                if 'functionCall' in p:
                    fc = p['functionCall']
                    calls.append({'id': fc['id'], 'type': 'function', 'function': {'name': fc['name'], 'arguments': json.dumps(fc.get('args') or {})}})
                elif 'functionResponse' in p:
                    fr = p['functionResponse']
                    messages.append({'role': 'tool', 'tool_call_id': fr['id'], 'content': result_text(fr)})
                elif 'inline_data' in p:
                    images.append({'type': 'image_url', 'image_url': {'url': data_url(p['inline_data'])}})
                elif p.get('text'):
                    text.append(p['text'])
            text = '\n'.join(text)
            if c['role'] == 'model':
                extra = (c.get('_raw') or {}).get('items') or {}
                messages.append({'role': 'assistant', 'content': text, **({'tool_calls': calls} if calls else {}), **extra})
            elif images:
                pictures = True
                messages.append({'role': 'user', 'content': ([{'type': 'text', 'text': text}] if text else []) + images})
            elif text:
                messages.append({'role': 'user', 'content': text})
        out = {'model': self.vision if pictures and self.vision else model, 'messages': messages, 'max_tokens': 4096}
        tools, mode = tools_of(body)
        if tools and mode != 'NONE':
            out['tools'] = [{'type': 'function', 'function': t} for t in tools]
            if mode == 'ANY':
                out['tool_choice'] = 'required'
        try:
            data = self._send('/chat/completions', key, out)
        except urllib.error.HTTPError as e:
            text = e.read().decode(errors='replace')
            if 'tools' not in out or e.code not in (400, 404) or not re.search(r'support\w* (tool|function)|tool use', text, re.I):
                raise http_error(e, text) from None
            out.pop('tools')  # a small local model that can only talk
            out.pop('tool_choice', None)
            data = self._send('/chat/completions', key, out)
        choice = (data.get('choices') or [{}])[0]
        msg = choice.get('message') or {}
        text = msg.get('content') if isinstance(msg.get('content'), str) else ''
        text = re.sub(r'<think>.*?(</think>|$)', '', text, flags=re.S).strip()
        parts = [{'text': text}] if text else []
        if mode != 'NONE' and choice.get('finish_reason') != 'length':
            for tc in msg.get('tool_calls') or []:
                f = tc.get('function') or {}
                parts.append(call(f.get('name') or '', f.get('arguments'), tc.get('id')))
        # OpenRouter: some models refuse to go on without their thoughts
        extra = {'reasoning_details': msg['reasoning_details']} if self.name == 'openrouter' and msg.get('reasoning_details') else {}
        return answer(parts, {'model': model, 'items': extra} if extra else None)

    # ---------------------------------------------------------------- speech
    def transcribe(self, path, name, lang, key):
        """-> the words of a recording: by the service if it can, otherwise on this computer"""
        if not self.ears:
            return local_transcribe(path, name, lang)
        fields = {'model': self.ears, 'response_format': 'json'}
        if self.name == 'groq':
            fields['language'] = lang
        if name:
            fields['prompt'] = name
        edge = uuid.uuid4().hex
        data = b''.join(f'--{edge}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in fields.items())
        data += (f'--{edge}\r\nContent-Disposition: form-data; name="file"; filename="voice.wav"\r\n'
                 'Content-Type: audio/wav\r\n\r\n').encode() + Path(path).read_bytes() + f'\r\n--{edge}--\r\n'.encode()
        out = self.open('/audio/transcriptions', key, data, {'Content-Type': f'multipart/form-data; boundary={edge}'})
        return str(out.get('text') or '')


REFUSED = 'С этим я помочь не могу. / I cannot help with this one.'


def local_transcribe(path, name, lang):
    """The offline speech model of the wake word (./install.sh --voice)."""
    py = os.environ.get('DESK_PET_WAKE_PY') or str(DATA / 'venv' / 'bin' / 'python')
    if not os.access(py, os.X_OK):
        raise ServiceError('noears')
    try:
        p = subprocess.run([py, '-I', str(Path(__file__).resolve().parent / 'desk_pet_wake.py'), '--file', str(path), lang, name or ''],
                           capture_output=True, text=True, timeout=30)
        return str(json.loads(p.stdout)['text'])
    except (OSError, ValueError, KeyError, TypeError, subprocess.TimeoutExpired):
        raise ServiceError('noears') from None


# ---------------------------------------------------------------- small pieces
def can_force(model):
    """Newer Claude models refuse a forced function call; they make calls reliably by themselves."""
    return not model.startswith('claude') or 'haiku' in model


def http_error(e, text):
    import io
    return urllib.error.HTTPError(e.url, e.code, e.msg, e.headers, io.BytesIO(text.encode()))


def system_text(body):
    return '\n'.join(p.get('text', '') for p in (body.get('system_instruction') or {}).get('parts') or [])


def tools_of(body):
    """-> (functions, mode). After a screenshot the functions stay described but none may be called."""
    mode = ((body.get('toolConfig') or {}).get('functionCallingConfig') or {}).get('mode', 'AUTO')
    groups = body.get('tools')
    if groups is None:
        groups, mode = body.get('_past_tools') or [], 'NONE'
    return [t for g in groups for t in g.get('functionDeclarations') or []], mode


def result_text(fr):
    return str((fr.get('response') or {}).get('result', '')) or '-'


def data_url(d):
    return f"data:{d['mime_type']};base64,{d['data']}"


def call(name, args, call_id):
    if isinstance(args, str):
        try:
            args = json.loads(args or '{}')
        except ValueError:
            args = {}
    return {'functionCall': {'name': name, 'args': args if isinstance(args, dict) else {}, 'id': call_id or f'call_{uuid.uuid4().hex[:12]}'}}


def answer(parts, raw=None):
    content = {'role': 'model', 'parts': parts}
    if raw:
        content['_raw'] = raw
    return {'candidates': [{'content': content}]}


def chosen(name=None):
    s = settings()
    name = name or s.get('ai') or 'gemini'
    models = s.get('aiModels') if isinstance(s.get('aiModels'), dict) else {}
    model = models.get(name)
    return Service(name, model.strip() if isinstance(model, str) else '', s.get('aiUrl') if isinstance(s.get('aiUrl'), str) else '')


if __name__ == '__main__':
    sys.exit('use desk_pet_agent.py to ask')
