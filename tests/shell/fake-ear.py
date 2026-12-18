#!/usr/bin/env python3
# Stands in for the listener (desk_pet_wake.py): learns the name from three "voices" and one mumble.
import json, sys, time

def say(**m):
    print(json.dumps(m), flush=True)

say(type='ready', source='fake')
for line in sys.stdin:
    if line.startswith('train'):
        for left, variant in ((3, 'hey one'), (3, ''), (2, 'hey two'), (1, 'hey three'), (0, 'hey four')):
            time.sleep(0.3)
            say(type='learned', left=left, variant=variant)
