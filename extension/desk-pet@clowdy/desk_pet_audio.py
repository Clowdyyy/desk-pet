"""Sound devices through PipeWire (pw-dump, wpctl): real microphones, outputs, headset modes."""
import json
import re
import subprocess
import sys


def dump():
    try:
        return json.loads(subprocess.run(['pw-dump'], capture_output=True, text=True, timeout=5).stdout)
    except (OSError, ValueError, subprocess.SubprocessError):
        return []


def props(obj):
    return (obj.get('info') or {}).get('props') or {}


def default_name(objs, key):
    """key: default.audio.sink / default.audio.source -> node name or None"""
    for obj in objs:
        for item in obj.get('metadata') or []:
            if item.get('key') == key:
                v = item.get('value')
                try:
                    v = json.loads(v) if isinstance(v, str) else v
                    return v.get('name')
                except (ValueError, AttributeError):
                    return None
    return None


def is_bluetooth(p):
    return str(p.get('node.name', '')).startswith('bluez') or p.get('device.api') == 'bluez5'


def microphones(objs):
    """Real microphones as [(node name, description)]. Never Bluetooth ones: recording from a
    headset switches it to handsfree mode and its sound turns muffled. Never monitors of an output."""
    out = []
    for o in objs:
        p = props(o)
        if p.get('media.class') == 'Audio/Source' and p.get('node.name') and not is_bluetooth(p) \
                and '.monitor' not in p['node.name']:
            out.append((p['node.name'], p.get('node.description', '')))
    return out


def outputs(objs):
    """-> [{id, name, title, default, bluetooth, device}]"""
    cur = default_name(objs, 'default.audio.sink')
    return [{'id': o['id'], 'name': p['node.name'], 'title': p.get('node.description') or p['node.name'],
             'default': p['node.name'] == cur, 'bluetooth': is_bluetooth(p), 'device': p.get('device.id')}
            for o in objs for p in [props(o)] if p.get('media.class') == 'Audio/Sink' and p.get('node.name')]


def recorder_source(objs, pid):
    """What a running pw-record really listens to: set of node names (a stream can be moved behind our back)."""
    by_id = {o['id']: o for o in objs if 'id' in o}
    clients = {i for i, o in by_id.items() if str(props(o).get('application.process.id') or props(o).get('pipewire.sec.pid')) == str(pid)}
    mine = {i for i, o in by_id.items() if props(o).get('client.id') in clients and props(o).get('media.class') == 'Stream/Input/Audio'}
    got = set()
    for o in objs:
        if str(o.get('type', '')).endswith(':Link'):
            i = o.get('info') or {}
            if i.get('input-node-id') in mine and i.get('output-node-id') in by_id:
                got.add(props(by_id[i['output-node-id']]).get('node.name'))
    return got


# ---------------------------------------------------------------- names said by a human
def _flat(s):
    return re.sub(r'[^a-zа-я0-9]', '', str(s).lower())


WORDS = {'наушник': ('headphone', 'headset', 'bluez', 'buds', 'tws'), 'колонк': ('speaker',), 'динамик': ('speaker',),
         'монитор': ('hdmi', 'displayport'), 'телевизор': ('hdmi',), 'headphone': ('bluez', 'buds', 'tws', 'headset'),
         'earbuds': ('bluez', 'buds', 'tws'), 'monitor': ('hdmi', 'displayport'), 'laptop': ('speaker',), 'ноутбук': ('speaker',)}


def _similar(a, b):
    """0..1 by shared letter pairs: 'gltws34' ~ 'gltws4'"""
    pairs = lambda s: {s[i:i + 2] for i in range(len(s) - 1)}
    x, y = pairs(a), pairs(b)
    return 2 * len(x & y) / (len(x) + len(y)) if x and y else 0.0


def find_output(wanted, outs):
    w = _flat(wanted)
    best, score = None, 0.0
    for o in outs:
        hay = _flat(o['title'] + o['name'])
        s = 1.0 if w and w in hay else _similar(w, _flat(o['title']))
        for k, marks in WORDS.items():
            if k in str(wanted).lower() and (any(m in hay for m in marks) or k.startswith(('наушник', 'headphone', 'earbuds')) and o['bluetooth']):
                s = max(s, 0.8)
        words = [_flat(x) for x in re.split(r'\s+', str(wanted)) if len(_flat(x)) >= 3]
        s = max([s] + [0.9 * _similar(x, _flat(o['title'])) for x in words])
        if s > score:
            best, score = o, s
    return best if score >= 0.45 else None


def profiles(device):
    """-> [{index, name, available}] and the active profile name of a pw-dump Device"""
    par = (device.get('info') or {}).get('params') or {}
    act = (par.get('Profile') or [{}])[0].get('name')
    return par.get('EnumProfile') or [], act


def pick_profile(profs, quality):
    """music = best A2DP, call = headset-head-unit (mSBC first: 'handsfree' but clearer)"""
    want = 'a2dp' if quality == 'music' else 'headset-head-unit'
    ok = [p for p in profs if str(p.get('name', '')).startswith(want) and p.get('available') != 'no']
    return max(ok, key=lambda p: p.get('priority', 0)) if ok else None


def _run(*argv):
    try:
        return subprocess.run(argv, capture_output=True, text=True, timeout=8).returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def audio_output(args, tr, objs=None, run=_run):
    """The tool: list, or switch by name and/or headset quality -> text for the model and the user."""
    objs = dump() if objs is None else objs
    outs = outputs(objs)
    if not outs:
        return tr('Не вижу звуковых устройств.', 'I see no sound devices.', "Ovoz qurilmalarini ko'rmayapman.")
    devices = {o['id']: o for o in objs if str(o.get('type', '')).endswith(':Device')}

    def mode(o):
        act = profiles(devices[o['device']])[1] if o['device'] in devices else None
        if not o['bluetooth'] or not act:
            return ''
        return tr(', режим звонка (handsfree, звук глухой)', ', call mode (handsfree, muffled)', ", qo'ng'iroq rejimi (handsfree, ovoz bo'g'iq)") if 'head' in act \
            else tr(', режим музыки (стерео)', ', music mode (stereo)', ', musiqa rejimi (stereo)')
    names = '; '.join(o['title'] + (tr(' — сейчас звук здесь', ' — in use', ' — hozir ovoz shu yerda') if o['default'] else '') + mode(o) for o in outs)
    if args.get('action') != 'set':
        return names
    want = str(args.get('device') or '').strip()
    target = find_output(want, outs) if want else \
        next((o for o in outs if o['default'] and o['bluetooth']), None) or next((o for o in outs if o['bluetooth']), None)
    if not target:
        return tr(f'Не нашёл «{want}». Есть: {names}', f'No device like "{want}". There are: {names}', f"«{want}» topilmadi. Bor: {names}")
    said = []
    if args.get('quality') in ('music', 'call') and target['device'] in devices:
        prof = pick_profile(profiles(devices[target['device']])[0], args['quality'])
        if prof and run('wpctl', 'set-profile', str(target['device']), str(prof['index'])):
            said.append(tr('режим музыки' if args['quality'] == 'music' else 'режим звонка',
                           'music mode' if args['quality'] == 'music' else 'call mode', 'musiqa rejimi' if args['quality'] == 'music' else "qo'ng'iroq rejimi"))
    if not target['default']:
        if not run('wpctl', 'set-default', str(target['id'])):
            return tr('Не получилось переключить звук.', 'Could not switch the sound.', "Ovozni almashtira olmadim.")
    return tr('Звук: ', 'Sound: ', 'Ovoz: ') + ', '.join([target['title']] + said)


# the shell switches by itself ("звук на наушники"): python3 desk_pet_audio.py <ru|en|uz> <device> -> "ok" or "bad", then the text
if __name__ == '__main__' and len(sys.argv) == 3:
    text = audio_output({'action': 'set', 'device': sys.argv[2]},
                        lambda ru, en, uz=None: en if sys.argv[1] == 'en' else (uz or en) if sys.argv[1] == 'uz' else ru)
    print('ok' if text.startswith(('Звук: ', 'Sound: ', 'Ovoz: ')) else 'bad')
    print(text)
