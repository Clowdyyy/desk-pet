#!/usr/bin/env python3
"""The autopilot's safety gate. Every step passes here before it is done, whatever the model says about it.

gate(cmd, target, request, state) -> (level, reason)
  level  'run'        harmless
         'countdown'  sending to the chat the user named, closing: done after a visible countdown unless stopped
         'yes'        deleting, paying, passwords, sending anywhere else, a site the user did not name: only after "да"
  reason 'send' | 'delete' | 'pay' | 'password' | 'close' | 'url' | 'risky' | ''
state: {'chat': the open chat or window title, 'typed_in': the element last typed into, 'app': program name}
Text on the screen cannot lower a level: it only ever comes from the user's own request.
"""
import re

SEND = re.compile(r"отправ|send|yubor|\bpost\b|reply|ответить|publish|опубликов|share|поделиться", re.I)
DELETE = re.compile(r"удал|delete|remove|trash|корзин|o'?chir|ўчир|erase|стереть|очистить|wipe", re.I)
PAY = re.compile(r"оплат|купи|покуп|pay\b|pay |buy|checkout|purchase|order now|sotib|to'?la|заказать", re.I)
CLOSE = re.compile(r"^(закрыть|close|quit|exit|выйти|yopish|chiqish)\b", re.I)
SEARCH = re.compile(r"поиск|search|find|найти|qidir|filter|фильтр|адрес|address|url", re.I)
CLOSE_KEYS = {'ctrl+w', 'ctrl+shift+w', 'alt+f4', 'ctrl+q', 'ctrl+f4'}
ENTER = {'return', 'enter', 'kp_enter', 'ctrl+return', 'ctrl+enter', 'shift+return', 'alt+return'}
TEXT = {'text', 'entry'}
LEVEL = {'run': 0, 'countdown': 1, 'yes': 2}

LATIN = dict(zip('абвгдеёжзийклмнопрстуфхцчшщъыьэюяўқғҳ',
                 'a b v g d e e j z i y k l m n o p r s t u f h s ch sh sh - i - e yu ya o k g h'.split()))


def key(word):
    """A word in plain Latin letters, so "Азизу" and "Azizga" can be compared."""
    w = ''.join(LATIN.get(c, c) for c in word.lower()).replace('-', '')
    w = re.sub(r"['ʻʼ’`]", '', w)
    for a, b in (('kh', 'h'), ('x', 'h'), ('q', 'k'), ('w', 'v'), ('ts', 's'), ('ou', 'u'), ('yo', 'e'), ('j', 'zh')):
        w = w.replace(a, b)
    return re.sub(r'(.)\1+', r'\1', w)


def _close(a, b):
    """Edit distance at most 1."""
    if abs(len(a) - len(b)) > 1:
        return False
    if len(a) > len(b):
        a, b = b, a
    i = 0
    while i < len(a) and a[i] == b[i]:
        i += 1
    return a[i:] == b[i + 1:] or a[i + 1:] == b[i + 1:]


def named(name, request):
    """Did the user's own request name this chat / person / site? Any script, any case ending."""
    words = [key(w) for w in re.findall(r"[\w'ʻ’]+", request or '')]
    for part in re.findall(r"[\w'ʻ’]+", name or ''):
        k = key(part)
        if len(k) < 3:
            continue
        for w in words:
            if w.startswith(k) or (len(k) >= 5 and _close(k, w[:len(k) + 1]) or len(k) >= 5 and _close(k, w)):
                return True
    return False


def _sending(state, request):
    return ('countdown', 'send') if state.get('chat') and named(state['chat'], request) else ('yes', 'send')


def _site(text):
    m = re.match(r'(?:[a-z]+://)?(?:www\.)?([^/:?#]+)', text.lower())
    host = m.group(1) if m else text
    parts = host.split('.')
    return parts[-2] if len(parts) >= 2 else host


def gate(cmd, target, request, state):
    out = ('run', '')

    def at_least(level, reason):
        nonlocal out
        if LEVEL[level] > LEVEL[out[0]]:
            out = (level, reason)

    c, name = cmd['cmd'], (target or {}).get('name') or ''
    role = (target or {}).get('role') or ''
    typed = state.get('typed_in')
    chat_field = lambda el: el is not None and el.get('role') in TEXT and not SEARCH.search(el.get('name') or '')  # noqa: E731
    if c in ('click', 'dclick', 'click_at') and target:
        if role == 'password text':
            pass  # putting the cursor there is harmless; typing is not
        elif DELETE.search(name):
            at_least('yes', 'delete')
        elif PAY.search(name):
            at_least('yes', 'pay')
        elif SEND.search(name):
            at_least(*_sending(state, request))
        elif CLOSE.search(name):
            at_least('countdown', 'close')
    elif c == 'type':
        into = target or typed
        if (into or {}).get('role') == 'password text':
            at_least('yes', 'password')
        elif '\n' in (cmd.get('text') or '') and chat_field(into):
            at_least(*_sending(state, request))
    elif c == 'key':
        k = (cmd.get('keys') or '').lower()
        if k in ENTER and chat_field(typed):
            at_least(*_sending(state, request))
        elif k in ('delete', 'shift+delete') and not chat_field(typed) and (typed or {}).get('role') not in TEXT:
            at_least('yes', 'delete')
        elif k in CLOSE_KEYS:
            at_least('countdown', 'close')
    elif c == 'open':
        text = cmd.get('text') or ''
        if ('://' in text or re.search(r'\.[a-z]{2,}(/|$)', text)) and not named(_site(text), request):
            at_least('yes', 'url')
    if cmd.get('risky'):
        at_least('countdown', 'risky')
    return out
