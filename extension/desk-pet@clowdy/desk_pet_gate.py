#!/usr/bin/env python3
"""The autopilot's safety gate. Every step passes here before it is done, whatever the model says about it.

gate(cmd, target, request, state) -> (level, reason)
  level  'run'        harmless
         'countdown'  sending to the chat the user named, closing: done after a visible countdown unless stopped
         'yes'        deleting, paying, passwords, sending anywhere else, a site the user did not name: only after "да"
  reason 'send' | 'delete' | 'pay' | 'password' | 'close' | 'url' | 'risky' | ''
state: {'chat': the chat opened by clicking its row (None: not known), 'focus': the element the keyboard is at (None: not known),
       'last_text': text typed in this run, 'app': program name, 'password_on_screen': a password field is in the window}
Text on the screen cannot lower a level: it only ever comes from the user's own request. What is not known asks more, never less.
"""
import re

SEND = re.compile(r"отправ|send|yubor|\bpost\b|reply|ответить|publish|опубликов|share|поделиться", re.I)
DELETE = re.compile(r"удал|delete|remove|trash|корзин|o'?chir|ўчир|erase|стереть|очистить|wipe", re.I)
PAY = re.compile(r"оплат|купи|покуп|pay\b|pay |buy|checkout|purchase|order now|sotib|to'?la|заказать", re.I)
CLOSE = re.compile(r"^(закрыть|close|quit|exit|выйти|yopish|chiqish)\b", re.I)
SEARCH = re.compile(r"поиск|search|find|найти|qidir|filter|фильтр|адрес|address|url", re.I)
CLOSE_KEYS = {'ctrl+w', 'ctrl+shift+w', 'alt+f4', 'ctrl+q', 'ctrl+f4', 'ctrl+shift+q'}
TEXT = {'text', 'entry', 'search bar', 'combo box', 'spin button'}
PRESSABLE = {'push button', 'button', 'toggle button', 'link', 'menu item', 'check menu item', 'radio menu item', 'check box', 'radio button', 'switch'}
TERMINALS = re.compile(r'terminal|ptyxis|kitty|alacritty|konsole|tilix|wezterm|foot|xterm|ghostty|console|tty', re.I)
ALIASES = {'control': 'ctrl', 'ctl': 'ctrl', 'del': 'delete', 'enter': 'return', 'kp_enter': 'return', 'esc': 'escape', 'option': 'alt',
           'cmd': 'super', 'win': 'super', 'meta': 'super', 'backspace': 'backspace', 'bksp': 'backspace', 'ins': 'insert', 'pgdn': 'page_down', 'pgup': 'page_up'}
MODS = ('ctrl', 'alt', 'shift', 'super')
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


ENDINGS = ('', 'u', 'e', 'a', 'i', 'y', 'ya', 'yu', 'om', 'em', 'oy', 'ey', 'ym', 'im', 'ga', 'ka', 'qa', 'ni', 'ning', 'da', 'dan', 'ov', 'ovu', 'ovi')


def combo(keys):
    """A key combination the way the hands read it: aliases resolved, modifiers in one order ("Shift+Control+Del" -> "ctrl+shift+delete")."""
    parts = [ALIASES.get(p, p) for p in re.split(r'\s*\+\s*', (keys or '').strip().lower()) if p]
    if not parts:
        return ''
    mods = sorted({p for p in parts[:-1] if p in MODS}, key=MODS.index)
    return '+'.join(mods + [parts[-1]])


def named(name, request):
    """Did the user's own request name this chat / person / site? Any script; a whole word, with a case ending at most."""
    words = [key(w) for w in re.findall(r"[\w'ʻ’]+", request or '')]
    for part in re.findall(r"[\w'ʻ’]+", name or ''):
        k = key(part)
        if len(k) < 3:
            continue
        for w in words:
            for e in ENDINGS:
                if e and not w.endswith(e):
                    continue
                stem = w[:len(w) - len(e)] if e else w
                if stem == k or (len(k) >= 5 and _close(k, stem)):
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

    def press(el):  # clicking, or Enter / Space on it
        name, role = el.get('name') or '', el.get('role') or ''
        if role == 'password text':
            return  # putting the cursor there is harmless; typing is not
        if DELETE.search(name):
            at_least('yes', 'delete')
        elif PAY.search(name):
            at_least('yes', 'pay')
        elif SEND.search(name):
            at_least(*_sending(state, request))
        elif CLOSE.search(name):
            at_least('countdown', 'close')

    c = cmd['cmd']
    focus = state.get('focus')
    role = lambda el: (el or {}).get('role') or ''  # noqa: E731
    chat_field = lambda el: role(el) in TEXT and not SEARCH.search((el or {}).get('name') or '')  # noqa: E731
    terminal = bool(TERMINALS.search(state.get('app') or ''))
    typed = bool(state.get('last_text'))
    if c in ('click', 'dclick') and target:
        press(target)
    elif c == 'click_at':
        if typed:
            at_least('yes', 'blind')  # a point with no name after typing may well be Send
    elif c == 'type':
        into, text = target or focus, cmd.get('text') or ''
        if role(into) == 'password text' or (into is None and state.get('password_on_screen')):
            at_least('yes', 'password')
        elif '\n' in text:
            if terminal:
                at_least('yes', 'command')
            elif into is None or chat_field(into):
                at_least(*_sending(state, request))
    elif c == 'key':
        k = combo(cmd.get('keys'))
        last = k.rsplit('+', 1)[-1]
        if last == 'return':
            if terminal:
                at_least('yes', 'command')
            elif focus is None:
                at_least(*_sending(state, request)) if typed else at_least('countdown', 'risky')
            elif chat_field(focus):
                at_least(*_sending(state, request))
            elif role(focus) in PRESSABLE or role(focus) in ('list item', 'tree item', 'table cell'):
                press(focus)
        elif last == 'space' and role(focus) in PRESSABLE:
            press(focus)
        elif last == 'delete':
            if terminal or role(focus) in TEXT or role(focus) == 'password text':
                if 'shift' in k and not terminal and role(focus) not in TEXT:
                    at_least('yes', 'delete')
            else:
                at_least('yes', 'delete')
        elif k in CLOSE_KEYS:
            at_least('countdown', 'close')
    elif c == 'open':
        text = cmd.get('text') or ''
        if ('://' in text or re.search(r'\.[a-z]{2,}(/|$)', text)) and not named(_site(text), request):
            at_least('yes', 'url')
    if cmd.get('risky'):
        at_least('yes' if target is None and c in ('click_at', 'key', 'type') else 'countdown', 'risky')
    return out
