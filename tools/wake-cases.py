#!/usr/bin/env python3
"""Writes app/tests/wake-cases.json: phrases and what desk_pet_wake.py makes of them. The app's own code (hear.rs) must agree."""
import ast
import itertools
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'extension/desk-pet@clowdy'))
import desk_pet_wake as W  # noqa: E402


def cases():
    test = ast.parse((ROOT / 'tests/test_wake.py').read_text())
    texts = sorted({n.value for n in ast.walk(test) if isinstance(n, ast.Constant) and isinstance(n.value, str)
                    and 1 < len(n.value) < 60 and n.value == n.value.lower() and n.value.replace(' ', '').isalpha()})
    texts += ['hey casper', 'okay casper what time is it', 'hey cas per', 'they casper open firefox', 'casper', 'hey boo', 'he boo', 'hey asmi', 'hello azmy play', 'эй каспир', 'привет касперсделай тише', '']
    for text, name, lang, strict in itertools.product(texts, ['Бу', 'Асми', 'Casper', 'Boo'], ['ru', 'en'], [False, True]):
        variants = ['властны', 'асне'] if name == 'Асми' else []
        words = text.split()
        yield {'words': text, 'name': name, 'lang': lang, 'strict': strict, 'variants': variants, 'after': W.find_wake(words, name, variants, strict, lang),
               'learned': W.learn(words, name, lang), 'script': W.in_script(name, lang)}


out = '[\n' + ',\n'.join(json.dumps(c, ensure_ascii=False) for c in cases()) + '\n]\n'
target = ROOT / 'app/tests/wake-cases.json'
if '--check' in sys.argv:
    sys.exit(None if target.read_text() == out else 'run tools/wake-cases.py: the cases are old')
target.write_text(out)
print(out.count('"words"'), 'cases')
