import array
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'extension' / 'desk-pet@clowdy'))
import desk_pet_wake as W  # noqa: E402

w = str.split


class WakeTest(unittest.TestCase):
    def test_wake_alone_and_with_request(self):
        self.assertEqual(W.find_wake(w('эй бу'), 'Бу'), 2)
        self.assertEqual(W.find_wake(w('эй бу включи музыку'), 'Бу'), 2)
        self.assertEqual(W.find_wake(w('ну привет бу'), 'Бу'), 3)

    def test_whole_words_only(self):
        for text in ['эй будь добр', 'будильник поставь', 'привет боря', 'слушай бухгалтер звонил']:
            self.assertIsNone(W.find_wake(w(text), 'Бу'), text)

    def test_other_name(self):
        self.assertEqual(W.find_wake(w('эй каспер'), 'Каспер'), 2)
        self.assertIsNone(W.find_wake(w('эй бу'), 'Каспер'))

    def test_name_in_pieces(self):
        self.assertEqual(W.find_wake(w('привет а сми какая погода'), 'Асми'), 3)
        self.assertEqual(W.find_wake(w('слушай а сми открой терминал'), 'Асми)'), 3)
        self.assertEqual(W.find_wake(w('эй осми'), 'Асми'), 2)
        self.assertIsNone(W.find_wake(w('эй а самый главный'), 'Асми'))
        self.assertIsNone(W.find_wake(w('привет асмик'), 'Бу'))

    def test_name_alone_or_first(self):
        self.assertEqual(W.find_wake(w('асми'), 'Асми'), 1)
        self.assertEqual(W.find_wake(w('а сми открой ютуб'), 'Асми'), 2)
        self.assertEqual(W.find_wake(w('бу'), 'Бу'), 1)
        self.assertIsNone(W.find_wake(w('открой ютуб асми'), 'Асми'))
        self.assertIsNone(W.find_wake(w('а самое главное'), 'Асми'))

    def test_how_the_model_really_hears_an_unknown_name(self):
        for text in ['привет асме', 'привет астме', 'привет асами', 'эй астме', 'слушай а сме', 'привет а сми']:
            self.assertEqual(W.find_wake(w(text), 'Асми'), len(text.split()), text)
        for text in ['привет а сам ты как', 'а с ними все хорошо', 'привет как дела', 'привет ася', 'эй осень', 'слушай а самолет']:
            self.assertIsNone(W.find_wake(w(text), 'Асми'), text)

    def test_unclear_call_word_needs_a_clearer_name(self):
        for text in ['и асме', 'ты тасми сделай громче', 'эй асмисделай громче']:
            self.assertIsNotNone(W.find_wake(w(text), 'Асми'), text)
        for text in ['и сами', 'ты там', 'и астма', 'ты сама', 'и осень', 'а сам ты']:
            self.assertIsNone(W.find_wake(w(text), 'Асми'), text)

    def test_learned_variants(self):
        self.assertIsNone(W.find_wake(w('привет властны'), 'Асми'))
        self.assertEqual(W.find_wake(w('привет властны открой ютуб'), 'Асми', ['властны']), 2)
        self.assertEqual(W.learn(w('привет астме'), 'Асми'), 'астме')
        self.assertEqual(W.learn(w('эй а сне'), 'Асми'), 'асне')
        self.assertIsNone(W.learn(w('какая сегодня погода на улице'), 'Асми'))
        self.assertIsNone(W.learn(w('привет'), 'Асми'))

    def test_name_in_other_letters(self):
        self.assertEqual(W.in_script('Casper', 'ru'), 'каспер')
        self.assertEqual(W.in_script('Асми', 'en'), 'asmi')
        self.assertEqual(W.find_wake(w('hey boo open firefox'), 'Boo', lang='en'), 2)


class UzbekTest(unittest.TestCase):
    def test_uzbek_calls_and_letters(self):
        for words in (['hoy', 'asmi'], ['salom', 'asmi', 'oynalarni', "yig'"], ['ҳой', 'асми'], ['eshit', 'asmi'], ['asmi', 'musiqa', "qo'y"]):
            self.assertIsNotNone(W.find_wake(words, 'Асми', lang='uz'), words)
        self.assertEqual(W.find_wake(['salom', 'asmi', 'oynalarni', "yig'"], 'Асми', lang='uz'), 2)
        self.assertIsNone(W.find_wake(['salomat', "bo'l"], 'Асми', lang='uz'))
        self.assertIsNone(W.find_wake(['salom', 'qalaysan'], 'Асми', lang='uz'))

    def test_uzbek_calls_through_the_russian_model(self):  # Windows and macOS wake an Uzbek pet with the Russian model
        self.assertEqual(W.find_wake(['хой', 'асми', 'ойналарни'], 'Асми', lang='ru'), 2)
        self.assertEqual(W.find_wake(['салом', 'асми'], 'Асми', lang='ru'), 2)

    def test_name_in_uzbek_latin(self):
        self.assertEqual(W.in_script('Асми', 'uz'), 'asmi')
        self.assertEqual(W.in_script('Ҳуршид', 'uz'), 'hurshid')
        self.assertEqual(W.in_script('Хуршид', 'uz'), 'xurshid')
        self.assertEqual(W.in_script("G'ulom", 'uz'), 'gulom')
        self.assertEqual(W.to_latin_uz('Ойналарни йиғ'), "oynalarni yig'")

    def test_the_default_name_in_uzbek(self):
        # "Boo" is said "Bu", and the Uzbek model can only write it so
        self.assertEqual(W.in_script('Boo', 'uz'), 'bu')
        for words in (['salom', 'bu'], ['hoy', 'bu', 'musiqa', "qo'y"], ['salom', 'bo']):
            self.assertIsNotNone(W.find_wake(words, 'Boo', ['bo'], lang='uz'), words)
        # but "bu" also means "this": a phrase that only starts with it does not call him
        for words in (['bu', 'nima'], ['bu', 'kompyuter', 'sekin'], ['bo', 'ldi']):
            self.assertIsNone(W.find_wake(words, 'Boo', ['bo'], lang='uz'), words)
        self.assertEqual(W.learn(['salom', 'bo'], 'Boo', 'uz'), 'bo')

    def test_no_model_says_so(self):
        with tempfile.TemporaryDirectory() as d:
            env = {'XDG_DATA_HOME': d, 'PATH': '/usr/bin:/bin'}
            out = subprocess.run([sys.executable, '-I', str(W.__file__), 'Асми', f'{d}/w.wav', json.dumps({'lang': 'uz'})],
                                 env=env, capture_output=True, text=True, timeout=30).stdout
        self.assertEqual(json.loads(out.splitlines()[0]), {'type': 'error', 'text': 'no uz model'})


class HintsTest(unittest.TestCase):
    def test_pieces(self):
        pieces = {'\u2581', '\u2581при', 'ве', 'т', 'в', 'е', '\u2581а', 'с', 'ми', '\u2581э', 'й'}
        self.assertEqual(W.split_word('привет', pieces), ['\u2581при', 'ве', 'т'])
        self.assertEqual(W.split_word('щука', pieces), [])
        self.assertEqual(W.name_hints('асми', 'ru', pieces), ['\u2581а с ми', '\u2581при ве т \u2581а с ми', '\u2581э й \u2581а с ми'])
        self.assertEqual(W.name_hints('бу', 'ru', pieces), [])
        english = {'\u2581C', 'as', 'per', '\u2581c', '\u2581He', 'y', '\u2581h', 'e'}
        self.assertEqual(W.name_hints('casper', 'en', english), ['\u2581C as per', '\u2581He y \u2581C as per'])
        self.assertEqual(W.name_hints('casper', 'en', english - {'\u2581C'}), ['\u2581c as per', '\u2581He y \u2581c as per'])


class FakeRec:
    """Speech model stand-in: a phrase ends with these words when the sound reaches that chunk."""
    def __init__(self, finals):
        self.finals, self.n, self.last = finals, 0, []

    def feed(self, chunk):
        self.n += 1
        self.last = self.finals.get(self.n, '').split()
        return bool(self.last)

    def words(self):
        return []

    def finish(self):
        return self.last

    def replay(self, chunks):
        pass

    def reset(self):
        self.last = []


class TalkRec(FakeRec):
    """Also shows its words while they are said: partials = {chunk of the recording: words so far}."""
    def __init__(self, finals, partials):
        super().__init__(finals)
        self.partials, self.clock = partials, 0

    def words(self):
        return max(((n, w) for n, w in self.partials.items() if n <= self.clock), default=(0, ''))[1].split()

    def finish(self):
        return self.last or self.words()


def tone(level, seconds):
    return [array.array('h', [level, -level] * 800).tobytes()] * round(seconds * 10)


class ListenerTest(unittest.TestCase):
    def run_audio(self, chunks, finals, **kw):
        with tempfile.TemporaryDirectory() as d:
            ear = W.Listener(FakeRec(finals), 'Бу', Path(d) / 'x.wav', **kw)
            out = []
            for i, c in enumerate(chunks):
                out += [(round(i / 10, 1), e) for e in ear.feed(c)]
        return out

    def test_request_ends_soon_after_speech_even_in_a_loud_room(self):
        for room in (20, 700):
            # 2 s room, 1 s "эй бу" + 0.6 s pause (the phrase ends), 2 s request, then only the room
            audio = tone(room, 2) + tone(4000, 1) + tone(room, .6) + tone(4000, 2) + tone(room, 8)
            ev = self.run_audio(audio, {22: 'эй бу'})
            self.assertEqual([e['type'] for _, e in ev], ['wake', 'utterance'], room)
            self.assertLessEqual(ev[1][0], 6.6, room)  # speech ended at 5.6 s

    def run_talk(self, chunks, finals, partials):
        with tempfile.TemporaryDirectory() as d:
            rec = TalkRec(finals, partials)
            ear, out = W.Listener(rec, 'Бу', Path(d) / 'x.wav'), []
            for i, c in enumerate(chunks):
                rec.clock = i
                out += [(round(i / 10, 1), e) for e in ear.feed(c)]
            return out

    def test_the_words_come_early_for_a_quick_command(self):
        # "эй бу" ends at 3.6 s, then "сверни окна" from 3.6 to 5.1 s, then the room
        audio = tone(20, 2) + tone(4000, 1) + tone(20, .6) + tone(4000, 1.5) + tone(20, 8)
        ev = self.run_talk(audio, {22: 'эй бу'}, {40: 'сверни', 48: 'сверни окна'})
        self.assertEqual([e['type'] for _, e in ev], ['wake', 'partial', 'utterance'])
        at, partial = ev[1]
        self.assertEqual(partial['text'], 'сверни окна')
        self.assertLessEqual(at, 5.1 + 0.55)  # the shell can act on it before the usual 0.8 s
        self.assertGreaterEqual(at, 5.1 + 0.4)
        self.assertGreaterEqual(ev[2][0], 5.1 + W.END_SILENCE_S)  # without the shell nothing else changes

    def test_a_pause_inside_a_request_does_not_end_it(self):
        # "напомни мне" (0.6 s pause) "через пять минут выпить воды"
        audio = tone(20, 2) + tone(4000, 1) + tone(20, .6) + tone(4000, 1) + tone(20, .6) + tone(4000, 1.5) + tone(20, 8)
        ev = self.run_talk(audio, {22: 'эй бу'}, {40: 'напомни мне', 55: 'напомни мне через пять минут выпить воды'})
        self.assertEqual([e['type'] for _, e in ev], ['wake', 'partial', 'partial', 'utterance'])
        self.assertEqual(ev[1][1]['text'], 'напомни мне')
        self.assertEqual(ev[3][1]['text'], 'напомни мне через пять минут выпить воды')

    def test_silence_after_wake(self):
        ev = self.run_audio(tone(20, 1) + tone(4000, 1) + tone(20, 9), {15: 'эй бу'})
        self.assertEqual([e['type'] for _, e in ev], ['wake', 'silence'])

    def test_pause_between_call_and_name(self):
        with tempfile.TemporaryDirectory() as d:
            ear = W.Listener(FakeRec({10: 'эй', 20: 'асме', 60: 'эй', 90: 'асму'}), 'Асми', Path(d) / 'x')
            ev = [e['type'] for c in tone(20, 2) + tone(4000, 2.5) for e in ear.feed(c)]
        self.assertEqual(ev, ['wake'])

    def test_quiet_room_does_not_run_the_recogniser(self):
        rec = FakeRec({})
        ear = W.Listener(rec, 'Бу', 'x')
        for c in tone(20, 30):
            ear.feed(c)
        self.assertEqual(rec.n, 0)

    def test_commands(self):
        ear = W.Listener(FakeRec({}), 'Асми', 'x')
        ear.command('names ["астме"]')
        self.assertEqual(ear.variants, ['астме'])
        ear.command('train 3')
        self.assertEqual((ear.state, ear.train_left), ('train', 3))
        ear.command('pause')
        self.assertEqual(ear.state, 'paused')


class GuardTest(unittest.TestCase):
    """While the autopilot works the ear listens only for "stop", in any of the three languages, name or not."""
    def hear(self, finals, partials=None, state='guard'):
        with tempfile.TemporaryDirectory() as d:
            rec = TalkRec(finals, partials or {})
            ear, out = W.Listener(rec, 'Асми', Path(d) / 'x.wav'), []
            ear.command(state)
            for i, c in enumerate(tone(20, 2) + tone(4000, 1.5) + tone(20, 3)):
                rec.clock = i
                out += [(round(i / 10, 1), e['type']) for e in ear.feed(c)]
            return out, ear

    def test_stop_words_stop(self):
        for words in ('стоп', 'хватит', 'отмена', 'stop', "to'xtat", 'тохтат', 'асми стоп', 'stop it', 'всё хватит', 'бекор',
                      'нет', 'нет не надо', 'no', "yo'q", 'йук'):  # "нет" on a countdown is no; a no while he works stops it all
            out, ear = self.hear({30: words})
            self.assertEqual([t for _, t in out], ['stop'], words)
            self.assertEqual(ear.state, 'guard', words)  # it goes on guarding until the shell says otherwise

    def test_stop_comes_before_the_phrase_ends(self):
        out, _ = self.hear({34: 'стоп'}, {24: 'стоп'})
        self.assertEqual(out[0][1], 'stop')
        self.assertLessEqual(out[0][0], 2.6)

    def test_other_words_and_the_name_do_nothing(self):
        for words in ('асми', 'эй асми', 'отправь', 'стопка книг', 'остановка'):
            out, _ = self.hear({30: words})
            self.assertEqual(out, [], words)

    def test_guard_ends_with_resume(self):
        ear = W.Listener(FakeRec({}), 'Асми', 'x')
        ear.command('guard')
        self.assertEqual(ear.state, 'guard')
        ear.command('resume')
        self.assertEqual(ear.state, 'idle')


class AppCases(unittest.TestCase):
    def test_the_app_is_tested_with_our_answers(self):
        tool = Path(__file__).resolve().parent.parent / 'tools/wake-cases.py'
        self.assertEqual(subprocess.run([sys.executable, str(tool), '--check']).returncode, 0)


if __name__ == '__main__':
    unittest.main()
