#!/usr/bin/env python3
"""How fast the autopilot is.

  tools/pilot-speed.py --look "Pilot test" [-n 10]   one look at that window (the sight process): ms, median and worst
  tools/pilot-speed.py --model [-n 3]                 a real fast model: ms to its first whole command line and to the end
                                                      (the key: DESK_PET_KEY, else the one the pet has saved; never printed)
The time from a line to the press in the window is measured by tests/shell/wtest-pilot-hands.js.
"""
import argparse
import json
import statistics
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PET = ROOT / 'extension/desk-pet@clowdy'
sys.path.insert(0, str(PET))

TASK = 'напиши Азизу что встреча отменена'
# the test window (tests/shell/pilot-window.py) as the sight sees it in the headless shell
VIEW = {'app': 'Telegram', 'title': 'Pilot test', 'window': [610, 306, 700, 500], 'elements': [
    {'id': 1, 'role': 'list item', 'name': 'Азиз', 'value': None, 'states': ['selected'], 'box': [12, 49, 676, 22]},
    {'id': 2, 'role': 'list item', 'name': 'Bobur', 'value': None, 'states': [], 'box': [12, 71, 676, 22]},
    {'id': 3, 'role': 'list item', 'name': 'Mum', 'value': None, 'states': [], 'box': [12, 93, 676, 22]},
    {'id': 4, 'role': 'text', 'name': 'Message', 'value': '', 'states': [], 'box': [12, 123, 676, 34]},
    {'id': 5, 'role': 'button', 'name': 'Отправить', 'value': None, 'states': [], 'box': [12, 165, 676, 34]},
    {'id': 6, 'role': 'button', 'name': 'Удалить', 'value': None, 'states': [], 'box': [12, 207, 676, 34]},
    {'id': 7, 'role': 'password text', 'name': 'Password', 'value': None, 'states': [], 'box': [12, 249, 676, 34]}]}


def look(title, n):
    p = subprocess.Popen([sys.executable, '-I', str(PET / 'desk_pet_sight.py')], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    trips, own, count = [], [], 0
    for _ in range(n):
        t = time.monotonic()
        p.stdin.write(json.dumps({'title': title}) + '\n')
        p.stdin.flush()
        out = json.loads(p.stdout.readline())
        trips.append((time.monotonic() - t) * 1000)
        own.append(out.get('ms', 0))
        count = len(out.get('elements') or [])
    p.stdin.close()
    p.wait(5)
    trips = trips[1:] or trips  # the first one also starts Python and AT-SPI
    print(f'look: {round(statistics.median(trips))} ms median, {round(max(trips))} ms worst ({count} elements; the sight itself {round(statistics.median(own))} ms)')


def model(n):
    import os
    import desk_pet_ask as A
    import desk_pet_pilot as P
    key = os.environ.get('DESK_PET_KEY') or A.read_key()
    if not key:
        sys.exit('no key')
    body = P.body_for(TASK, 'autopilot', VIEW, [], '')
    name = A.model_order(A.FAST)[0]
    firsts, ends, line = [], [], ''
    for _ in range(n):
        t, first, text = time.monotonic(), None, ''
        for piece in A.stream(name, key, body):
            text += piece
            if first is None and '\n' in text:
                first = (time.monotonic() - t) * 1000
        ends.append((time.monotonic() - t) * 1000)
        firsts.append(first if first is not None else ends[-1])
        line = text.strip().split('\n')[0]
    print(f'model {name}: first line {round(statistics.median(firsts))} ms median, whole answer {round(statistics.median(ends))} ms; it said «{line}» first')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--look', metavar='TITLE')
    ap.add_argument('--model', action='store_true')
    ap.add_argument('-n', type=int, default=0)
    a = ap.parse_args()
    if a.look:
        look(a.look, a.n or 10)
    if a.model:
        model(a.n or 3)
