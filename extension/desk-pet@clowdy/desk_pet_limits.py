#!/usr/bin/env python3
"""Collect Claude / Codex usage limits into ~/.cache/desk-pet/limits.json.

Read-only: no model requests, no quota spent. Tokens are never written or logged.

Claude: GET api/oauth/usage with the token Claude Code keeps in ~/.claude; an expired token means
"no data" (Claude Code refreshes it itself). Codex: the last rate_limits line in ~/.codex/sessions.
Without either of them nothing is read and nothing goes to the network.
"""
import json
import os
import tempfile
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

HOME = Path.home()
OUT = HOME / '.cache' / 'desk-pet' / 'limits.json'
CODEX_SESSIONS = HOME / '.codex' / 'sessions'
CLAUDE_CREDS = HOME / '.claude' / '.credentials.json'
USAGE_URL = 'https://api.anthropic.com/api/oauth/usage'


def _win(used, resets_at):
    return {'used': float(used), 'resets_at': int(resets_at)}


def read_codex(sessions_dir=CODEX_SESSIONS):
    try:
        files = sorted(Path(sessions_dir).rglob('*.jsonl'), key=lambda p: p.stat().st_mtime)
    except OSError:
        return None
    for f in reversed(files[-5:]):
        try:
            lines = f.read_text(errors='replace').splitlines()
        except OSError:
            continue
        for line in reversed(lines):
            if '"rate_limits"' not in line:
                continue
            try:
                rl = json.loads(line)['payload']['rate_limits']
                out = {}
                for src, dst in (('primary', 'five_hour'), ('secondary', 'seven_day')):
                    w = rl.get(src)
                    if w and w.get('used_percent') is not None and w.get('resets_at'):
                        out[dst] = _win(w['used_percent'], w['resets_at'])
                if out:
                    return out
            except (ValueError, KeyError, TypeError):
                continue
    return None


def urlopen_json(url, headers):
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.load(r)


def _iso_to_unix(s):
    dt = datetime.fromisoformat(s)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return int(dt.timestamp())


def read_claude(creds_path=CLAUDE_CREDS, fetch=urlopen_json, now=None):
    now = time.time() if now is None else now
    try:
        c = json.loads(Path(creds_path).read_text())['claudeAiOauth']
        if c['expiresAt'] / 1000 <= now:
            return None
        d = fetch(USAGE_URL, {'Authorization': 'Bearer ' + c['accessToken'],
                              'anthropic-beta': 'oauth-2025-04-20',
                              'User-Agent': 'desk-pet-limits/1.0',
                              'Accept': 'application/json'})
        out = {}
        for key in ('five_hour', 'seven_day'):
            w = d.get(key)
            if w and w.get('utilization') is not None and w.get('resets_at'):
                out[key] = _win(w['utilization'], _iso_to_unix(w['resets_at']))
        return out or None
    except Exception:  # offline, bad creds, unexpected shape: just "no data"
        return None


def write_atomic(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, suffix='.tmp')
    try:
        with os.fdopen(fd, 'w') as f:
            json.dump(data, f)
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


def _load(path):
    try:
        return json.loads(Path(path).read_text())
    except (OSError, ValueError):
        return {}


def detect():
    return {'claude': CLAUDE_CREDS.is_file(), 'codex': CODEX_SESSIONS.is_dir()}


def main(out_path=OUT, retry_delay=3, found=None):
    now = int(time.time())
    found = detect() if found is None else found
    data = {'updated': now, 'detected': found, 'claude': None, 'claude_at': None, 'codex': None}
    if found['codex']:
        try:
            data['codex'] = read_codex()
        except Exception:
            pass
    claude = None
    for attempt in range(2 if found['claude'] else 0):
        try:
            claude = read_claude()
        except Exception:
            claude = None
        if claude or attempt:
            break
        time.sleep(retry_delay)
    if not found['claude']:
        pass
    elif claude:
        data['claude'], data['claude_at'] = claude, now
    else:
        # the usage endpoint is rate limited: keep the last good reading for 30 min
        prev = _load(out_path)
        at = prev.get('claude_at')
        if prev.get('claude') and isinstance(at, (int, float)) and now - at < 1800:
            data['claude'], data['claude_at'] = prev['claude'], at
    try:
        write_atomic(out_path, data)
    except OSError:
        pass
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
