#!/usr/bin/env python3
"""How long he makes you wait, measured on recordings with the real ear (desk_pet_wake.py) and the real models.

Usage: python3 -I tools/speed.py <clips dir> [out.json]   (the venv's python: it needs sherpa-onnx and vosk)
Models: SPEECH_RU, SPEECH_EN, SPEECH_UZ (folders); a language without its model is skipped.
Clips: <lang>-call.raw ("hey, Asmi"), <lang>-name.raw ("Asmi", may be missing), <lang>-req*.raw (quick commands), 16 kHz s16 mono, no silence around.

Times are on the recording's clock, so a busy computer does not change them, plus the computer's own work
at the end (the last second of quiet pushed through the model) measured on the wall clock.
  name_to_arrive_ms   end of "hey, Asmi" -> he wakes (negative: he knew before the name ended)
  end_to_text_ms      end of the request -> the text is ready for the quick command
"""
import json
import os
import statistics
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'extension/desk-pet@clowdy'))
import desk_pet_wake as W  # noqa: E402

NAME = 'Асми'
SILENCE = bytes(2 * W.RATE)  # one second


def events(rec, clips, variants, lang, tmp):
    """-> [(seconds on the recording, wall ms of that step, event)]"""
    ear = W.Listener(rec, NAME, Path(tmp) / 'w.wav', variants, lang)
    audio = b''.join(clips)
    out = []
    for i in range(0, len(audio) - W.CHUNK + 1, W.CHUNK):
        t0 = time.perf_counter()
        got = ear.feed(audio[i:i + W.CHUNK])
        wall = (time.perf_counter() - t0) * 1000
        out += [((i + W.CHUNK) / (2 * W.RATE), wall, e) for e in got]
    return out


def measure(lang, model, clips_dir):
    clip = lambda n: (clips_dir / f'{lang}-{n}.raw').read_bytes()
    with tempfile.TemporaryDirectory() as tmp:
        rec = W.recogniser(model, NAME, lang, Path(tmp) / 'h.hints')
        variants = []
        for n in ('call', 'name'):  # as "teach me my name" would: "hey, Asmi", then the name alone
            if (clips_dir / f'{lang}-{n}.raw').exists():
                rec.replay([clip(n)[i:i + W.CHUNK] for i in range(0, len(clip(n)), W.CHUNK)])
                v = W.learn(rec.finish(), NAME, lang)
                variants += [v] if v and v not in variants else []
        # training is said several times; the name also comes out differently when a request follows it
        first = sorted(clips_dir.glob(f'{lang}-req*.raw'))[0].read_bytes()
        whole = SILENCE + clip('call') + SILENCE[:len(SILENCE) // 4] + first + SILENCE
        rec.replay([whole[i:i + W.CHUNK] for i in range(0, len(whole), W.CHUNK)])
        words = rec.finish()
        v = len(words) > 1 and (W.learn(words[:3], NAME, lang) or W.learn(words[:2], NAME, lang))
        variants += [v] if v and v not in variants else []
        arrive, text, missed = [], [], 0
        for path in sorted(clips_dir.glob(f'{lang}-req*.raw')):
            call, req = clip('call'), path.read_bytes()
            start = len(SILENCE)
            call_end = (start + len(call)) / (2 * W.RATE)
            req_end = (start + len(call) + len(SILENCE) // 4 + len(req)) / (2 * W.RATE)
            got = events(rec, [SILENCE, call, SILENCE[:len(SILENCE) // 4], req, SILENCE * 3], variants, lang, tmp)
            wake = next((t for t, _, e in got if e['type'] == 'wake'), None)
            said = next(((t, wall, e) for t, wall, e in got if e['type'] == 'utterance'), None)
            if wake is None or said is None:
                missed += 1
                continue
            arrive.append((wake - call_end) * 1000)
            text.append((said[0] - req_end) * 1000 + said[1])
    med = lambda xs: round(statistics.median(xs)) if xs else None
    return {'name_to_arrive_ms': med(arrive), 'end_to_text_ms': med(text), 'missed': missed, 'variants': variants}


def main():
    clips_dir = Path(sys.argv[1])
    out = {}
    for lang in ('ru', 'en', 'uz'):
        model = os.environ.get(f'SPEECH_{lang.upper()}')
        if model and (clips_dir / f'{lang}-call.raw').exists():
            out[lang] = measure(lang, model, clips_dir)
            print(lang, out[lang], flush=True)
    if len(sys.argv) > 2:
        Path(sys.argv[2]).write_text(json.dumps(out, ensure_ascii=False, indent=1) + '\n')


if __name__ == '__main__':
    main()
