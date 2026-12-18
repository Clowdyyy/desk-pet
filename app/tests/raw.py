"""Puts a phrase into his test microphone: raw.py <file> <wav or seconds of quiet>... (16 kHz, one channel)"""
import os
import sys
import wave

out, parts = sys.argv[1], []
for a in sys.argv[2:]:
    if a.endswith('.wav'):
        with wave.open(a) as w:
            assert (w.getframerate(), w.getnchannels(), w.getsampwidth()) == (16000, 1, 2), w.getparams()
            parts.append(w.readframes(w.getnframes()))
    else:
        parts.append(bytes(int(float(a) * 16000) * 2))
with open(out + '.new', 'wb') as f:
    f.write(b''.join(parts))
os.replace(out + '.new', out)
