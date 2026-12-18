"""What the pet may do without asking: read-only commands, and paths that are never read.

The rule is "prove it is harmless or ask": only listed programs with listed flags pass.
Anything the shell could rewrite (variables, braces, substitution, backslashes) always asks.
"""
import re
import shlex

SECRET_RE = re.compile(r'(\.ssh|\.gnupg|id_rsa|id_ed25519|\.pem\b|\.key\b|\.netrc|\.env\b|credential|token|passw|secret|'
                       r'keyring|\.mozilla|\.thunderbird|google-chrome|chromium|\.config/desk-pet|/etc/shadow|\.password-store|'
                       r'\.aws|\.kube|\.docker/config|wallet|\.kdbx|_history\b|/proc/[^/]+/environ)', re.I)

ANY = None  # every flag of this program is harmless
# programs that only show names and sizes: hidden folders are fine for them
META = {'ls', 'du', 'stat', 'df', 'file', 'realpath', 'basename', 'dirname', 'tree'}
# program -> regex every flag must match in full (ANY = no flag can write or run anything)
FLAGS = {
    'ls': ANY, 'cat': ANY, 'head': ANY, 'tail': r'-[nc]?[0-9+]+|-[nqv]|--lines=\S+', 'wc': ANY, 'df': ANY, 'du': ANY, 'free': ANY,
    'uptime': ANY, 'ps': ANY, 'pgrep': ANY, 'pidof': ANY, 'lsblk': ANY, 'lscpu': ANY, 'lsusb': ANY, 'lspci': ANY,
    'uname': ANY, 'whoami': ANY, 'id': ANY, 'cal': ANY, 'which': ANY, 'stat': ANY, 'nproc': ANY, 'cut': ANY, 'tr': ANY,
    'column': ANY, 'echo': ANY, 'numfmt': ANY, 'md5sum': ANY, 'sha256sum': ANY, 'realpath': ANY, 'basename': ANY,
    'dirname': ANY, 'xdg-user-dir': ANY, 'vmstat': ANY,
    'file': r'-[bihLkz]+|--mime\S*|--brief',
    'sort': r'-[bdfghinrRuVMzck0-9,.]+|-t.|--(reverse|human-numeric-sort|numeric-sort|unique|key=\S+)',
    'grep': r'-[ivnclowxEFqsheABC0-9m]+|--(color\S*|ignore-case|count|line-number|invert-match|include=\S+)',
    'tree': r'-[adfhLs0-9]+|--du|--dirsfirst',
    'journalctl': r'-[bnupkerxfg0-9]+|--(user|system|no-pager|boot\S*|lines=\S+|unit=\S+|priority=\S+|since=\S+|until=\S+|reverse|grep=\S+|disk-usage)',
    'top': r'-[bn0-9]+|-o', 'fastfetch': r'(?!)', 'neofetch': r'(?!)',
    'find': r'-(name|iname|path|ipath|type|size|mtime|mmin|atime|newer|maxdepth|mindepth|empty|not|o|a|print|printf|ls|user|regex|iregex|prune)',
}
# program -> (allowed first words, flag regex)
SUB = {
    'systemctl': ({'status', 'is-active', 'is-enabled', 'is-failed', 'list-units', 'list-timers', 'list-unit-files'},
                  r'--(user|system|failed|all|no-pager|type=\S+|state=\S+)|-[aln0-9]+'),
    'flatpak': ({'list', 'info'}, r'--\S+'), 'apt': ({'list', 'show', 'search'}, r'--(installed|upgradable)'),
    'snap': ({'list', 'info'}, r'(?!)'),
    'gsettings': ({'get', 'list-keys', 'list-schemas', 'list-recursively', 'range'}, r'(?!)'),
    'wpctl': ({'status', 'get-volume', 'inspect'}, r'-[nk]'), 'playerctl': ({'status', 'metadata'}, r'-[lp]|--format|--player=\S+'),
    'localsearch': ({'search', 'info', 'status'}, r'-[fimlvtd0-9]+|--(folders|files|documents|images|videos|audio|music|limit=\S+)'),
    'git': ({'status', 'log', 'diff', 'show'}, r'-[0-9npsb]+|--(oneline|stat|graph|all|short|cached|name-only)'),
}


def is_secret(path):
    return bool(SECRET_RE.search(str(path)))


def _segment_ok(words):
    cmd, args = words[0], words[1:]  # a path (/tmp/ls) is not the program it looks like
    flags = [a for a in args if a.startswith('-') and a != '-']
    rest = [a for a in args if not a.startswith('-') or a == '-']
    if cmd not in META and cmd not in ('echo', 'find') and any(re.search(r'(^|/)\.[^./]', a) for a in rest):
        return False  # the contents of hidden files
    if cmd == 'ps' and any(a not in ('aux', 'ax', 'auxf') and not (i and re.fullmatch(r'-\w*o', args[i - 1]))
                           for i, a in enumerate(args) if not a.startswith('-')):
        return False  # "ps e" prints environment variables
    if cmd in FLAGS:
        rule = FLAGS[cmd]
        return rule is ANY or all(re.fullmatch(rule, f) for f in flags)
    if cmd == 'date':
        return all(a.startswith('+') for a in args)
    if cmd == 'hostname':
        return not args
    if cmd == 'uniq':
        return not rest and all(re.fullmatch(r'-[cdui]+', f) for f in flags)
    if cmd == 'dpkg':
        return bool(args) and args[0] in ('-l', '-L', '-s')
    if cmd == 'ip':
        return bool(rest) and set(rest) <= {'a', 'addr', 'address', 'r', 'route', 'link', 'show', 'neigh'}
    if cmd == 'ss':
        return all(re.fullmatch(r'-[tulpnas46]+', f) for f in flags) and not rest
    if cmd == 'nmcli':
        return bool(rest) and rest[0] in ('general', 'device', 'connection', 'radio') and set(rest[1:]) <= {'status', 'show', 'wifi', 'list'} \
            and all(re.fullmatch(r'-t|-f|--terse', f) for f in flags)
    if cmd == 'upower':
        return bool(args) and args[0] in ('-i', '-e', '-d')
    if cmd == 'pactl':
        return bool(args) and args[0] in ('list', 'info', 'get-sink-volume', 'get-default-sink')
    if cmd in SUB:
        verbs, rule = SUB[cmd]
        if not all(re.fullmatch(rule, f) for f in flags):
            return False
        if not rest:
            return cmd == 'systemctl' and '--failed' in flags or cmd == 'playerctl' and flags == ['-l']
        return rest[0] in verbs
    return False


def is_read_only(command):
    """True only if every part is a known program used in a way that cannot change anything."""
    c = re.sub(r'\s2>\s*/dev/null(?=\s|$|[;|&])|\s2>&1(?=\s|$|[;|&])', ' ', str(command).strip())
    if not c or re.search(r'[`$<>{}()\\\n\r\0!]|(?<!&)&(?!&)', c) or SECRET_RE.search(c):
        return False
    if re.search(r'(^|[/\s\'"])\.[^/\s]*[*?\[]', c):  # a glob into hidden files (~/.s*/id*)
        return False
    # split outside quotes, so that a quoted "a|b" stays one word
    try:
        lex = shlex.shlex(c, posix=True, punctuation_chars='|&;')
        lex.whitespace_split = True
        lex.commenters = ''
        tokens = list(lex)
    except ValueError:
        return False
    part, seen = [], False
    for tok in tokens + [';']:
        if re.fullmatch(r'[|&;]+', tok):
            if tok not in ('|', '||', '&&', ';'):
                return False
            if part:
                if SECRET_RE.search(' '.join(part)) or not _segment_ok(part):
                    return False
            elif tok != ';':
                return False
            seen = seen or bool(part)
            part = []
        else:
            part.append(tok)
    return seen
