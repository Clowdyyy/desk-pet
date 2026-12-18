#!/usr/bin/env python3
"""Wake word for the pet: listens to the microphone offline (Vosk) for "эй, <name>".

Nothing leaves the computer here. After the wake phrase the request is recorded
until the user goes quiet and saved as a WAV for the shell to send on.

Run with the venv's python: desk_pet_wake.py <name> <wav path>
stdout, one JSON per line:
  {"type": "ready"}                      model loaded, listening
  {"type": "wake"}                       the phrase was heard: the pet flies over
  {"type": "utterance", "path": ...}     the request, as 16 kHz mono WAV
  {"type": "silence"}                    woken, but nothing was said
  {"type": "error", "text": ...}
stdin: "pause" / "resume" lines (the shell is busy answering), EOF = quit.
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

RATE = 16000
CHUNK = RATE // 10 * 2          # 100 ms of s16 mono
MODEL = Path(os.environ.get('DESK_PET_VOSK_MODEL') or Path.home() / '.local/share/desk-pet/vosk-model-ru')
END_SILENCE_S = 1.1             # this much quiet after speech ends the request
NO_SPEECH_S = 4.0               # woken but nothing said
MAX_S = 15.0


def say(**msg):
    sys.stdout.write(json.dumps(msg, ensure_ascii=False) + '\n')
    sys.stdout.flush()


def rms(chunk):
    a = array.array('h', chunk)
    return math.sqrt(sum(x * x for x in a) / len(a)) if a else 0.0


CALLS = ('эй', 'привет', 'слушай', 'хей')


def norm(word):
    return re.sub(r'[^а-яa-z]', '', word.lower().replace('ё', 'е'))


def close(a, b):
    """Equal, or one letter off for names of 4+ letters (Vosk may hear "асми" as "осми")."""
    if a == b:
        return True
    if len(b) < 4 or abs(len(a) - len(b)) > 1:
        return False
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1] <= 1


def find_wake(words, name):
    """words: [(word, conf)] of one phrase -> index after the wake phrase, or None.
    Whole words only: "эй, будь добр" is not "эй, бу". A name Vosk does not know comes
    out in pieces ("асми" -> "а сми"), so up to 3 words after the call are joined."""
    name = norm(name or 'бу') or 'бу'
    for i in range(-1, len(words)):
        # i = -1: the name opens the phrase ("Асми!", "Асми, открой ютуб"); else after a call word
        if i >= 0 and norm(words[i][0]) not in CALLS:
            continue
        joined, confs = '', []
        for j in range(i + 1, min(i + 4, len(words))):
            joined += norm(words[j][0])
            confs.append(words[j][1])
            if len(joined) > len(name) + 1:
                break
            if close(joined, name) and min(confs) >= 0.6:
                return j + 1
    return None


def pw_nodes():
    """-> (default source name or None, [(node name, description)] of real microphones)"""
    try:
        dump = json.loads(subprocess.run(['pw-dump'], capture_output=True, text=True, timeout=5).stdout)
    except (OSError, ValueError, subprocess.SubprocessError):
        return None, []
    default, sources = None, []
    for obj in dump:
        props = (obj.get('info') or {}).get('props') or {}
        if props.get('media.class') == 'Audio/Source':
            sources.append((props.get('node.name'), props.get('node.description', '')))
        for item in obj.get('metadata') or []:
            if item.get('key') == 'default.audio.source':
                try:
                    default = json.loads(item['value']).get('name') if isinstance(item['value'], str) else item['value'].get('name')
                except (ValueError, AttributeError):
                    pass
    return default, [x for x in sources if x[0]]


def pick_source():
    """The microphone to listen to. The system default is used when it is a real microphone;
    sometimes it is not (it pointed at Bluetooth earbuds' output), then the live one wins."""
    default, sources = pw_nodes()
    names = [n for n, _ in sources]
    if default in names:
        return default
    if not sources:
        return None
    levels = {}
    for n, _ in sources:
        p = subprocess.Popen(['pw-record', '--target', n, '--rate', str(RATE), '--channels', '1', '--format', 's16', '-'],
                             stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        time.sleep(0.8)
        p.terminate()
        raw = p.stdout.read()
        p.wait()
        levels[n] = rms(raw[len(raw) // 2 // 2 * 2:]) if len(raw) > 3200 else 0.0
    best = max(levels, key=levels.get)
    return best if levels[best] > 20 else None


LOG = Path(os.environ.get('XDG_RUNTIME_DIR') or '/tmp') / 'desk-pet' / 'wake.log'


def note(words, woke=False):
    """Short phrases go to a small private log in RAM (cleared on reboot) to see why a call was missed.
    Long talk is not written down."""
    if not words or (len(words) > 5 and not woke):
        return
    try:
        old = LOG.read_text().splitlines()[-40:] if LOG.exists() else []
        line = time.strftime('%H:%M:%S ') + ('WAKE ' if woke else '') + ' '.join(f'{w}({c:.2f})' for w, c in words[:8])
        LOG.write_text('\n'.join(old + [line]) + '\n')
        os.chmod(LOG, 0o600)
    except OSError:
        pass


def record_request(read, noise, out_path):
    """Read chunks until the user stops talking -> path or None."""
    threshold = max(noise * 2.5, 350)
    frames, spoke, quiet, start = [], False, 0.0, time.monotonic()
    while time.monotonic() - start < MAX_S:
        chunk = read()
        if not chunk:
            break
        frames.append(chunk)
        if rms(chunk) > threshold:
            spoke, quiet = True, 0.0
        else:
            quiet += 0.1
        if spoke and quiet >= END_SILENCE_S:
            break
        if not spoke and time.monotonic() - start > NO_SPEECH_S:
            return None
    if not spoke:
        return None
    return save_wav(out_path, b''.join(frames))


def save_wav(out_path, audio):
    with wave.open(str(out_path), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(audio)
    os.chmod(out_path, 0o600)
    return str(out_path)


def main():
    name = sys.argv[1] if len(sys.argv) > 1 else 'бу'
    out_path = Path(sys.argv[2] if len(sys.argv) > 2 else '/tmp/desk-pet-voice.wav')
    try:
        from vosk import KaldiRecognizer, Model, SetLogLevel
        SetLogLevel(-1)
        model = Model(str(MODEL))
    except Exception as e:  # noqa: BLE001 - any failure means: no wake word
        say(type='error', text=f'vosk: {e}')
        return
    rec = KaldiRecognizer(model, RATE)  # free speech: a short grammar hears "бу" in every "будь"
    rec.SetWords(True)
    src = os.environ.get('DESK_PET_WAKE_SOURCE')  # tests: raw 16 kHz s16 audio instead of the microphone
    target = None if src else pick_source()
    mic = subprocess.Popen(['cat', src] if src else ['pw-record', *(['--target', target] if target else []),
                                                     '--rate', str(RATE), '--channels', '1', '--format', 's16', '-'],
                           stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    read = lambda: (time.sleep(0.1) if src else None) or mic.stdout.read(CHUNK)  # tests: real time
    levels = deque(maxlen=30)  # the last 3 s: background noise level
    phrase = []  # audio of the phrase Vosk is hearing now
    paused = False
    say(type='ready', source=target)
    try:
        while True:
            if select.select([sys.stdin], [], [], 0)[0]:
                line = sys.stdin.readline()
                if not line:
                    break
                paused = line.strip() == 'pause'
                rec.Reset()
                phrase = []
            chunk = read()
            if not chunk:
                say(type='error', text='microphone closed')
                break
            if paused:
                continue
            levels.append(rms(chunk))
            phrase.append(chunk)
            if not rec.AcceptWaveform(chunk):
                continue
            words = [(w['word'], w.get('conf', 1.0)) for w in json.loads(rec.Result()).get('result', [])]
            audio, phrase = b''.join(phrase), []
            after = find_wake(words, name)
            if after is None:
                note(words)
                continue
            note(words, woke=True)
            say(type='wake')
            if after < len(words):  # "эй, бу, включи музыку" in one breath: that phrase is the request
                path = save_wav(out_path, audio)
            else:  # "эй, бу" ... then the request
                noise = sorted(levels)[len(levels) // 3] if levels else 300
                path = record_request(read, noise, out_path)
            say(type='utterance', path=path) if path else say(type='silence')
            rec.Reset()
            paused = True  # the shell says "resume" when the answer is done
    finally:
        mic.terminate()


if __name__ == '__main__':
    main()
