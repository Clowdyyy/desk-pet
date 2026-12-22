#!/usr/bin/env python3
"""The autopilot: the model writes one command per line, each line is checked and done as soon as it is complete.

Commands (a leading "!" = the model itself thinks the step is risky):
  click N | dclick N | rclick N | click_at X Y | type N "text" | type "text" | key ctrl+l | scroll down 3 |
  open NAME-or-URL | wait 1 | look | point N "words" | ask "question" | done "summary"
Quoted text uses JSON escapes.
"""
import json
import re

ID = {'click', 'dclick', 'rclick'}
_LINE = re.compile(r'^\s*(?:[-*•]|\d+[.)])?\s*(!)?\s*([a-z_]+)\b\s*(.*?)\s*$', re.I)


def _quoted(rest):
    """'"text" tail' -> (text, tail) or None; JSON string rules."""
    if not rest.startswith('"'):
        return None
    try:
        text, end = json.JSONDecoder().raw_decode(rest)
    except ValueError:
        return None
    return (text, rest[end:].strip()) if isinstance(text, str) else None


def parse(line):
    """One line of the model's answer -> a command dict, or None when it is not a command."""
    m = _LINE.match(line or '')
    if not m:
        return None
    risky, cmd, rest = bool(m.group(1)), m.group(2).lower(), m.group(3)
    out = {'cmd': cmd, 'id': None, 'x': None, 'y': None, 'text': None, 'keys': None, 'dir': None, 'n': 1, 'risky': risky}
    if cmd in ID:
        if not re.fullmatch(r'\d+', rest):
            return None
        out['id'] = int(rest)
    elif cmd == 'click_at':
        xy = re.fullmatch(r'(\d+)\s+(\d+)', rest)
        if not xy:
            return None
        out['x'], out['y'] = int(xy.group(1)), int(xy.group(2))
    elif cmd in ('type', 'point'):
        n = re.match(r'(\d+)\s+', rest)
        if n:
            out['id'], rest = int(n.group(1)), rest[n.end():]
        q = _quoted(rest)
        if not q or q[1] or (cmd == 'point' and out['id'] is None):
            return None
        out['text'] = q[0]
    elif cmd in ('ask', 'done'):
        q = _quoted(rest)
        if rest and (not q or q[1]):
            return None
        out['text'] = q[0] if q else ''
    elif cmd == 'key':
        if not re.fullmatch(r'[A-Za-z0-9_+\-]+', rest):
            return None
        out['keys'] = rest
    elif cmd == 'scroll':
        s = re.fullmatch(r'(up|down)(?:\s+(\d+))?', rest, re.I)
        if not s:
            return None
        out['dir'], out['n'] = s.group(1).lower(), min(int(s.group(2) or 3), 20)
    elif cmd == 'open':
        if not rest or ' ' in rest.strip() and '://' in rest:
            return None
        out['text'] = rest.strip().strip('"')
    elif cmd == 'wait':
        if rest and not re.fullmatch(r'\d+(?:\.\d+)?', rest):
            return None
        out['n'] = min(float(rest or 1), 3)
        out['n'] = int(out['n']) if out['n'] == int(out['n']) else out['n']
    elif cmd == 'look':
        if rest:
            return None
    else:
        return None
    return out


def lines(chunks):
    """Text pieces as they arrive -> whole lines, each one as soon as its end has come."""
    buf = ''
    for piece in chunks:
        buf += piece
        while '\n' in buf:
            line, buf = buf.split('\n', 1)
            if line.strip():
                yield line.strip()
    if buf.strip():
        yield buf.strip()
