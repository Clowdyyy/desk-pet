#!/usr/bin/env python3
"""Wake word for the pet: listens to the microphone offline for "эй, <name>" / "hey, <name>" / "hoy, <name>"
(sherpa-onnx for Russian and English, Vosk for Uzbek).

Nothing leaves the computer here. After the wake phrase the request is recorded
until the user goes quiet and saved as a WAV for the shell to send on.

Run with the venv's python: desk_pet_wake.py <name> <wav path> [options as JSON: {"lang", "variants"}]
stdout, one JSON per line:
  {"type": "ready", "source": mic}       model loaded, listening
  {"type": "wake"}                       the phrase was heard: the pet flies over
  {"type": "utterance", "path", "text"}  the request as 16 kHz mono WAV; text = what the local model made of it
  {"type": "partial", "text"}            a short pause in the request: the words so far (the shell may say "pause" and act)
  {"type": "silence"}                    woken, but nothing was said
  {"type": "learned", "variant", "left"} training: how this voice says the name ("variant": null = too different)
  {"type": "error", "text"}
stdin lines: pause, resume, train <times>, names <JSON list>; EOF = quit.
"""
import array
import json
import math
import os
import re
import select
import subprocess
import sys
import time
import wave
from collections import deque
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import desk_pet_audio as audio  # noqa: E402

RATE = 16000
STEP_S = 0.1
CHUNK = int(RATE * STEP_S) * 2  # s16 mono
END_SILENCE_S = 0.8             # this much quiet after speech ends the request
EARLY_S = 0.45                  # after this much the words so far go to the shell: a whole quick command is done at once
STEADY_S = 0.2                  # ...if the model has not changed them for this long (no half-heard last word)
NO_SPEECH_S = 5.0               # woken but nothing said
MAX_S = 12.0
CHECK_MIC_S = 20                # how often to check that we still hear the microphone
DATA = Path(os.environ.get('XDG_DATA_HOME') or Path.home() / '.local/share') / 'desk-pet'


def say(**msg):
    sys.stdout.write(json.dumps(msg, ensure_ascii=False) + '\n')
    sys.stdout.flush()


def rms(chunk):
    a = array.array('h', chunk)
    return math.sqrt(sum(x * x for x in a) / len(a)) if a else 0.0


# ---------------------------------------------------------------- recognising the name
CALLS = {'эй', 'хей', 'привет', 'слушай', 'окей', 'ок', 'hey', 'hi', 'hello', 'okay', 'ok', 'listen', 'hoy', 'salom', 'eshit', 'qara', 'assalomu', 'хой', 'салом'}
SOFT = {'и', 'э', 'ей', 'хэй', 'кей', 'ты', 'ай', 'a', 'he', 'they', 'oy', 'xoy', 'ой'}  # how a quick "эй" / "hey" can come out: the name must be clearer then
RU_EN = dict(zip('абвгдеёжзийклмнопрстуфхцчшщъыьэюя',
                 'a b v g d e e zh z i y k l m n o p r s t u f h ts ch sh sh _ i _ e yu ya'.replace('_', '-').split()))
EN_RU = {'sh': 'ш', 'ch': 'ч', 'zh': 'ж', 'th': 'т', 'ph': 'ф', 'ck': 'к', 'oo': 'у', 'ee': 'и', 'ya': 'я', 'yu': 'ю',
         **dict(zip('abcdefghijklmnopqrstuvwxyz', 'абкдефгхижклмнопкрстувв*из')), 'x': 'кс'}
VOWELS = 'аояеиэыйуюёaeiouy'
NEAR = [set(x) for x in ('аоя', 'еиэый', 'ую', 'сз', 'тд', 'пб', 'кг', 'фв', 'шжщ', 'мн', 'ae', 'iey', 'ou', 'sz', 'td', 'pb', 'kgc', 'fv', 'mn')]


UZ_LATIN = {**dict(zip('абвгдежзийклмнопрстуфхцчшщъыьэюя', 'a b v g d e j z i y k l m n o p r s t u f x s ch sh sh _ i _ e yu ya'.split())),
            'ё': 'yo', 'ў': "o'", 'қ': 'q', 'ғ': "g'", 'ҳ': 'h', 'ъ': "'", 'ь': ''}


def to_latin_uz(text):
    """Uzbek in Cyrillic -> Latin, every apostrophe kind -> ' (as uzbek.js does)"""
    t = re.sub('[‘’ʻʼ`´]', "'", str(text).lower())
    t = re.sub('(^|[^а-яёўқғҳ]|[аеёиоуўэюяъ])е', r'\1ye', t)
    return ''.join(UZ_LATIN.get(c, c) for c in t)


def norm(word):
    return re.sub(r'[^а-яa-z]', '', str(word).lower().replace('ё', 'е').replace('ь', '').replace('ъ', ''))


# while the autopilot works: any of these, alone or in a phrase, stops him (norm() spelling: apostrophes gone)
STOP_WORDS = {'стоп', 'хватит', 'отмена', 'отмени', 'остановись', 'прекрати', 'stop', 'enough', 'cancel', 'toxtat', 'toxta', 'тохтат',
              'тохта', 'тухтат', 'bekor', 'бекор', 'yetadi',
              'нет', 'no', 'yoq', 'йук'}  # a no while he works: on a countdown it is the answer, otherwise it stops him too


def is_stop(words):
    return any(norm(w) in STOP_WORDS for w in words)


def in_script(name, lang):
    """The name in the letters of the recogniser's language: "Casper" for a Russian model -> "каспер"."""
    if lang == 'uz':  # the Uzbek model writes Latin, the Uzbek way: "Boo" is "bu"
        n = norm(''.join(RU_EN.get(c, c) for c in to_latin_uz(name))).replace('-', '')
        return n.replace('oo', 'u').replace('ee', 'i').replace('w', 'v')
    n = norm(name)
    if lang == 'ru' and re.search('[a-z]', n):
        return re.sub('sh|ch|zh|th|ph|ck|oo|ee|ya|yu|[a-z]', lambda m: EN_RU.get(m.group(0), ''), n)
    if lang == 'en' and re.search('[а-я]', n):
        return ''.join(RU_EN.get(c, c) for c in n).replace('-', '')
    return n


def _swap(a, b):
    if a == b:
        return 0.0
    if any(a in g and b in g for g in NEAR):
        return 0.3 if a in VOWELS else 0.4
    return 0.7 if a in VOWELS and b in VOWELS else 1.0


def _extra(c):
    return 0.5 if c in 'тдtd' else 0.6 if c in VOWELS else 1.0


def distance(a, b):
    """How differently two words sound: an edit distance where close sounds are cheap
    (an unknown "асми" comes out as "асме", "астме", "а сми")."""
    prev = [0.0]
    for cb in b:
        prev.append(prev[-1] + _extra(cb))
    for ca in a:
        cur = [prev[0] + _extra(ca)]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + _extra(ca), cur[j - 1] + _extra(cb), prev[j - 1] + _swap(ca, cb)))
        prev = cur
    return prev[-1]


def find_wake(words, name, variants=(), strict=False, lang='ru'):
    """words of one phrase -> index after the wake phrase, or None.
    Whole words only: "эй, будь добр" is not "эй, бу". A name the model does not know comes out in
    pieces ("асми" -> "а сми"), so up to 3 words are joined. variants: how this user's voice
    comes out (learned in training). strict: for guesses that are not final yet."""
    name = in_script(name or 'бу', lang) or 'бу'
    if lang == 'uz':
        words = [to_latin_uz(w) for w in words]
    sure = {v for v in map(norm, variants) if len(v) >= 3}
    short = {v for v in map(norm, variants) if len(v) == 2}
    for i in range(-1, len(words)):
        # i = -1: the name opens the phrase ("Асми!", "Асми, открой ютуб"); else after a call word
        call = norm(words[i]) if i >= 0 else ''
        called = call in CALLS
        if i >= 0 and not called and call not in SOFT:
            continue
        if i < 0 and lang == 'uz' and len(name) < 4:
            continue  # a short name is often a word ("bu" = "this"): only after a call word
        # a short way the voice came out ("bo") is trusted after a real call word only
        known = sure | short if called else sure
        limit = 0.0 if len(name) < 4 else (0.95 + 0.2 * max(0, len(name) - 5) if called and not strict else 0.35 if not call or strict else 0.55)
        joined, best = '', None
        for j in range(i + 1, min(i + 4, len(words))):
            joined += norm(words[j])
            if called and j == i + 1 and len(name) >= 4 and any(joined.startswith(x) and len(joined) > len(x) + 2 for x in known | {name}):
                return j  # the name ran into the next word: "асмесделай громче"
            if len(joined) > max([len(name)] + [len(v) for v in known]) + 2:
                break
            if joined in known:
                cost = 0.0
            else:
                cost = distance(joined, name)
                if cost > limit:
                    continue
            if best is None or cost < best[0]:
                best = (cost, j + 1)
        if best:
            return best[1]
    return None


def learn(words, name, lang='ru'):
    """A training phrase -> how the name came out, or None when it sounds like something else."""
    ws = [norm(w) for w in words]
    while len(ws) > 1 and ws[0] in CALLS | SOFT:
        ws.pop(0)
    joined = ''.join(ws)
    target = in_script(name, lang)
    if not 2 <= len(joined) <= len(target) + 3 or len(ws) > 3:
        return None
    return joined if distance(joined, target) <= max(1.5, 0.5 * len(target)) else None


# ---------------------------------------------------------------- the recogniser
def split_word(word, pieces):
    """A word in the model's own pieces, longest first: "привет" -> ["▁при", "ве", "т"]; [] if it has no such letters."""
    left, out = '\u2581' + word, []
    while left:
        n = next((n for n in range(len(left), 0, -1) if left[:n] in pieces), 0)
        if not n:
            return []
        out.append(left[:n])
        left = left[n:]
    return out


def name_hints(name, lang, pieces):
    """Lines for the recogniser's hint file: the name alone and after the usual call words."""
    if len(name) < 3:
        return []
    out = []

    def pieces_of(word): # the English model writes names and the first word with a capital; lower-case hints do nothing there
        return lang == 'en' and split_word(word.capitalize(), pieces) or split_word(word, pieces)
    for call in ('',) + (('hey', 'hello', 'okay') if lang == 'en' else ('привет', 'эй', 'слушай')):
        parts = [pieces_of(w) for w in (call, name) if w]
        if all(parts):
            out.append(' '.join(x for p in parts for x in p))
    return out


class Recogniser:
    """A small streaming speech model (sherpa-onnx zipformer), one thread, on the CPU."""

    def __init__(self, model_dir, name='', lang='ru', hints_file=None):
        """name: the model is told to expect it after a call word; unknown names are heard far better so"""
        import sherpa_onnx
        one = lambda pattern: str(next(iter(sorted(Path(model_dir).glob(pattern)))))
        hints = {}
        pieces = {line.split()[0] for line in Path(one('tokens.txt')).read_text().splitlines() if line.strip()}
        lines = name_hints(in_script(name, lang), lang, pieces)
        if lines and hints_file:
            Path(hints_file).write_text('\n'.join(lines) + '\n')
            hints = {'decoding_method': 'modified_beam_search', 'max_active_paths': 4,
                     'hotwords_file': str(hints_file), 'hotwords_score': 1.5}
        self.asr = sherpa_onnx.OnlineRecognizer.from_transducer(
            tokens=one('tokens.txt'), encoder=one('encoder*.onnx'), decoder=one('decoder*.onnx'), joiner=one('joiner*.onnx'),
            num_threads=1, enable_endpoint_detection=True, rule1_min_trailing_silence=1.2, rule2_min_trailing_silence=0.7,
            rule3_min_utterance_length=12, **hints)
        self.reset()

    def reset(self):
        self.stream = self.asr.create_stream()

    def feed(self, chunk):
        """-> True at the end of a phrase"""
        self.stream.accept_waveform(RATE, [x / 32768 for x in array.array('h', chunk)])
        while self.asr.is_ready(self.stream):
            self.asr.decode_stream(self.stream)
        return self.asr.is_endpoint(self.stream)

    def words(self):
        return self.asr.get_result(self.stream).lower().split()

    def finish(self):
        """The words including the last moment of sound; starts anew."""
        self.feed(bytes(2 * RATE))  # a second of quiet pushes the last word out; the English model needs more than half
        words = self.words()
        self.reset()
        return words

    def replay(self, chunks):
        for c in chunks:
            self.feed(c)


class VoskRecogniser:
    """The Uzbek ear: Vosk's small Uzbek model (sherpa-onnx has none that streams). Same face as Recogniser."""

    def __init__(self, model_dir, name='', lang='uz', hints_file=None):
        import vosk
        vosk.SetLogLevel(-1)
        self.vosk, self.model = vosk, vosk.Model(str(model_dir))
        self.reset()

    def reset(self):
        self.k, self.done = self.vosk.KaldiRecognizer(self.model, RATE), []

    def feed(self, chunk):
        """-> True at the end of a phrase"""
        if self.k.AcceptWaveform(bytes(chunk)):
            self.done += json.loads(self.k.Result()).get('text', '').split()
            return True
        return False

    def words(self):
        return self.done + json.loads(self.k.PartialResult()).get('partial', '').split()

    def finish(self):
        words = self.done + json.loads(self.k.FinalResult()).get('text', '').split()
        self.reset()
        return words

    def replay(self, chunks):
        for c in chunks:
            self.feed(c)


def recogniser(model_dir, name, lang, hints_file=None):
    if not Path(model_dir).is_dir():
        raise FileNotFoundError(f'no {lang} model')
    return (VoskRecogniser if lang == 'uz' else Recogniser)(model_dir, name, lang, hints_file)


def language(value):
    return value if value in ('en', 'uz') else 'ru'


# ---------------------------------------------------------------- the listener
class Listener:
    """Audio in (feed), events out. No clock and no devices inside, so recordings can test it."""

    def __init__(self, rec, name, out_path, variants=(), lang='ru'):
        self.rec, self.name, self.out_path, self.lang = rec, name, out_path, lang
        self.variants = list(variants)
        self.levels = deque(maxlen=50)      # 5 s: how loud the room is
        self.before = deque(maxlen=6)       # sound just before speech starts
        self.train_left = 0
        self.called = 99.0                  # seconds since a lone call word ("эй" ... "Асми" with a pause)
        self.since_stop = 99.0              # one "стоп" is told once, not again when its phrase ends
        self.set_state('idle')

    def set_state(self, state):
        self.state = state
        self.rec.reset()
        self.phrase, self.hits, self.asleep, self.quiet = [], 0, True, 0.0

    def noise(self):
        s = sorted(self.levels)
        return s[len(s) // 5] if s else 0.0

    def find(self, words, strict=False):
        return find_wake(words, self.name, self.variants, strict, self.lang)

    def calling(self):
        return self.call if self.called < 2.0 else []

    def feed(self, chunk):
        """-> list of events"""
        level = rms(chunk)
        self.levels.append(level)
        if self.state == 'paused':
            return []
        if self.state == 'request':
            return self._request(chunk, level)
        # an almost silent room costs nothing: the recogniser only works while there is sound
        if level > max(60.0, self.noise() * 1.5):
            self.quiet = 0.0
            if self.asleep:
                self.asleep = False
                for c in self.before:
                    self.rec.feed(c)
                    self.phrase.append((c, 0.0))
        else:
            self.quiet += STEP_S
        self.before.append(chunk)
        self.called += STEP_S
        self.since_stop += STEP_S
        if self.asleep:
            return []
        self.phrase.append((chunk, level))
        if self.rec.feed(chunk) or self.quiet >= 1.0:
            out = self._phrase(self.rec.finish())
            if not self.asleep or self.state == 'request':
                self.rec.replay(self.before)  # somebody may have begun to speak in this very moment
            return out
        if self.state == 'guard':
            return self._stop(self.rec.words())
        if self.state == 'idle':
            words = self.calling() + self.rec.words()
            after = self.find(words, True) if len(words) > len(self.calling()) else None
            self.hits = self.hits + 1 if after is not None else 0
            if self.hits >= 2:  # two guesses in a row: no need to wait for the end of the phrase
                return self._wake([], len(words) - after)
        return []

    def _phrase(self, words):
        """A finished phrase: is it for us?"""
        phrase, self.phrase, self.hits, self.asleep = self.phrase, [], 0, self.quiet >= 1.0
        if not words:
            return []
        if self.state == 'guard':
            return self._stop(words)
        words = self.calling() + words
        if all(norm(w) in CALLS | SOFT for w in words):
            self.called, self.call = 0.0, words[-1:]
            return []
        self.called = 99.0
        if self.state == 'train':
            v = learn(words, self.name, self.lang)
            if v:
                self.train_left -= 1
                if v not in self.variants:
                    self.variants.append(v)
            if self.train_left <= 0:
                self.set_state('paused')
            return [{'type': 'learned', 'variant': v, 'left': self.train_left}]
        after = self.find(words)
        if after is None:
            return []
        self.phrase = phrase
        return self._wake(words, len(words) - after)

    def _stop(self, words):
        if not is_stop(words) or self.since_stop < 1.5:
            return []
        self.since_stop = 0.0
        return [{'type': 'stop'}]

    def _wake(self, heard, rest):
        """heard: the finished phrase, or [] while it still goes on; rest: words after the name so far"""
        loud = sorted(v for _, v in self.phrase)
        voice = loud[int(len(loud) * 0.8)] if loud else 0.0  # how loud the caller is
        # speech = clearly above the room and not much quieter than the voice that called
        self.gate = max(150.0, min(max(self.noise() * 1.8, voice * 0.3), voice * 0.6))
        self.frames = [c for c, _ in self.phrase][-60:]
        self.heard = list(heard)
        self.state = 'request'
        self.time, self.speech, self.quiet = 0.0, 0.5 if rest else 0.0, 0.5 if heard else 0.0
        self.told, self.last_words, self.steady = False, None, 0.0
        return [{'type': 'wake'}]

    def _request(self, chunk, level):
        self.frames.append(chunk)
        self.time += STEP_S
        if level > self.gate:
            self.speech += STEP_S
            self.quiet = 0.0
            self.told = False
        else:
            self.quiet += STEP_S
        self.rec.feed(chunk)  # in one piece: a new start at a pause would swallow the first words after it
        so_far = self.heard + self.rec.words()
        self.steady = self.steady + STEP_S if so_far == self.last_words else 0.0
        self.last_words = so_far
        if not self.told and EARLY_S <= self.quiet < END_SILENCE_S and self.steady >= STEADY_S - 1e-9:
            text = ' '.join(so_far[self.find(so_far) or 0:])
            if text:
                self.told = True
                return [{'type': 'partial', 'text': text}]
        if self.quiet >= END_SILENCE_S or self.time >= MAX_S:
            so_far = self.heard + self.rec.words()
            spoke = self.speech >= 0.6 or len(so_far) > (self.find(so_far) or len(so_far))
            if spoke or self.time >= NO_SPEECH_S:
                return self._finish(spoke)
        return []

    def _finish(self, spoke):
        self.heard += self.rec.finish()
        after = self.find(self.heard) or 0
        text = ' '.join(self.heard[after:])
        frames, self.frames = b''.join(self.frames), []
        self.set_state('paused')  # the shell says "resume" when the answer is done
        if not spoke:
            return [{'type': 'silence'}]
        return [{'type': 'utterance', 'path': save_wav(self.out_path, frames), 'text': text or None}]

    def command(self, line):
        cmd, _, arg = line.strip().partition(' ')
        if cmd == 'pause':
            self.set_state('paused')
        elif cmd == 'resume':
            self.set_state('idle')
        elif cmd == 'guard':  # the autopilot is at work: only "stop" counts now
            self.set_state('guard')
        elif cmd == 'train':
            self.train_left = int(arg) if arg.isdigit() else 4
            self.set_state('train')
        elif cmd == 'names':
            try:
                self.variants = [str(v) for v in json.loads(arg)]
            except (ValueError, TypeError):
                pass


def save_wav(out_path, data):
    with wave.open(str(out_path), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(data)
    os.chmod(out_path, 0o600)
    return str(out_path)


# ---------------------------------------------------------------- the microphone
def record(source):
    """pw-record that stays on this microphone instead of following the system default around."""
    return subprocess.Popen(['pw-record', '--target', source, '--rate', str(RATE), '--channels', '1', '--format', 's16', '-P',
                             '{ node.name = "desk-pet-mic" node.dont-reconnect = true node.dont-move = true node.dont-fallback = true }', '-'],
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)


def pick_source():
    """The system's default microphone when it is a real one, otherwise the liveliest built-in or USB one.
    Bluetooth is left alone (see desk_pet_audio.microphones)."""
    objs = audio.dump()
    names = [n for n, _ in audio.microphones(objs)]
    default = audio.default_name(objs, 'default.audio.source')
    if default in names:
        return default
    if len(names) < 2:
        return names[0] if names else None
    levels = {}
    for n in names:
        p = record(n)
        time.sleep(0.8)
        p.terminate()
        raw = p.stdout.read()
        p.wait()
        levels[n] = rms(raw[len(raw) // 4 * 2:]) if len(raw) > 3200 else 0.0
    return max(levels, key=levels.get)


class Mic:
    def __init__(self):
        self.source, self.proc, self.next_check = None, None, 0.0

    def open(self):
        self.close()
        self.source = pick_source()
        if self.source:
            self.proc = record(self.source)
            self.next_check = time.monotonic() + 2
        return self.source

    def wrong(self):
        """The sound server may move our recording elsewhere (it once went to the headphones' output,
        so the pet listened to the music instead of the user). True = open again."""
        if time.monotonic() < self.next_check:
            return False
        self.next_check = time.monotonic() + CHECK_MIC_S
        got = audio.recorder_source(audio.dump(), self.proc.pid)
        return bool(got) and got != {self.source}

    def close(self):
        if self.proc:
            self.proc.terminate()
            self.proc.stdout.close()
            self.proc.wait()
        self.proc = None


def read_file(path, lang, name):
    """--file: the words of a finished recording, for AI services that cannot listen."""
    rec = recogniser(os.environ.get('DESK_PET_SPEECH_MODEL') or DATA / f'speech-{lang}', name, lang)
    with wave.open(path, 'rb') as w:
        data = w.readframes(w.getnframes())
    words = []
    for i in range(0, len(data), RATE // 5):
        if rec.feed(data[i:i + RATE // 5]):
            words += rec.words()
            rec.reset()
    say(text=' '.join(words + rec.finish()))


def main():
    if sys.argv[1:2] == ['--file']:
        read_file(sys.argv[2], language(sys.argv[3]), sys.argv[4])
        return
    name = sys.argv[1] if len(sys.argv) > 1 else 'бу'
    out_path = Path(sys.argv[2] if len(sys.argv) > 2 else '/tmp/desk-pet-voice.wav')
    try:
        opts = json.loads(sys.argv[3]) if len(sys.argv) > 3 else {}
    except ValueError:
        opts = {}
    lang = language(opts.get('lang'))
    model_dir = Path(os.environ.get('DESK_PET_SPEECH_MODEL') or DATA / f'speech-{lang}')
    try:
        rec = recogniser(model_dir, name, lang, out_path.with_suffix('.hints'))
    except FileNotFoundError as e:  # the shell tells how to install it
        say(type='error', text=str(e))
        return
    except Exception as e:  # noqa: BLE001 - any failure means: no wake word
        say(type='error', text=f'speech model: {type(e).__name__}: {e}')
        return
    ear = Listener(rec, name, out_path, opts.get('variants') or (), lang)
    test = os.environ.get('DESK_PET_WAKE_SOURCE')  # tests: raw 16 kHz s16 audio in real time instead of the microphone
    mic = Mic()
    stream = open(test, 'rb') if test else None
    if not test and not mic.open():
        say(type='error', text='no microphone')
        while not mic.open():  # one may be plugged in later
            if select.select([sys.stdin], [], [], 15)[0] and not os.read(0, 4096):
                return
    say(type='ready', source=mic.source)
    pending = b''
    try:
        while True:
            if select.select([sys.stdin], [], [], STEP_S if test else 0)[0]:
                got = os.read(0, 4096)
                if not got:
                    break
                pending += got
                *lines, pending = pending.split(b'\n')
                for line in lines:
                    ear.command(line.decode(errors='replace'))
            chunk = (stream or mic.proc.stdout).read(CHUNK)
            if len(chunk) < CHUNK or not test and mic.wrong():
                if test or not mic.open():
                    say(type='error', text='microphone closed')
                    break
                ear.command('resume' if ear.state == 'idle' else '')
                say(type='ready', source=mic.source)
                continue
            for event in ear.feed(chunk):
                say(**event)
    finally:
        mic.close()


if __name__ == '__main__':
    main()
