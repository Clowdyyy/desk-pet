#!/usr/bin/env python3
"""What the autopilot sees: the buttons, fields and rows of the window in front of him, read through AT-SPI.

  desk_pet_sight.py                      stdin lines {"pid": n, "title": s} -> stdout {"elements": [...], "app", "title", "ms"}
  desk_pet_sight.py --once --title T     one look, for tests

An element: {"id", "role", "name", "value", "states", "box": [x, y, w, h] in the window's own pixels}.
The text of a password field is never read.
"""
import json
import sys
import time

ROLES = {'push button', 'button', 'toggle button', 'check box', 'radio button', 'menu item', 'check menu item', 'radio menu item',
         'link', 'list item', 'table cell', 'tree item', 'page tab', 'entry', 'text', 'password text', 'combo box', 'slider',
         'spin button', 'switch', 'search bar'}
NAMED_ONLY = {'heading', 'label', 'static', 'image', 'icon'}  # worth seeing only with a name
LEAF = ROLES - {'table cell', 'list item', 'tree item', 'page tab'}  # nothing inside them is worth a line of its own
SECRET = {'password text'}
SHORT = {'push button': 'button', 'toggle button': 'toggle', 'page tab': 'tab', 'password text': 'password', 'check box': 'checkbox'}
LIMIT = 150


def states(node):
    try:
        return {s.value_nick for s in node.get_state_set().get_states()}
    except Exception:
        return set()


def text_of(node):
    try:
        t = node.get_text_iface()
        if t is None:
            return None
        if 'gi.repository.Atspi' in sys.modules:  # the interface's own call: Accessible.get_text is deprecated
            from gi.repository import Atspi
            if isinstance(t, Atspi.Text):
                return Atspi.Text.get_text(t, 0, -1)
        return t.get_text(0, -1)
    except Exception:
        return None


def walk(node, limit=LIMIT):
    """The window's tree -> its elements worth acting on or reading, numbered in reading order."""
    found = []

    def visit(n, depth, above=''):
        if depth > 40 or len(found) > 5000:
            return
        try:
            role, name = n.get_role_name(), (n.get_name() or '').strip()
        except Exception:
            return
        st = states(n)
        if 'showing' not in st and depth:
            return
        if role in NAMED_ONLY and name == above:
            return  # the label of a row says what the row already says
        if role in ROLES or (role in NAMED_ONLY and name):
            try:
                e = n.get_extents(1)  # Atspi.CoordType.WINDOW
                box = [e.x, e.y, e.width, e.height]
            except Exception:
                box = [0, 0, 0, 0]
            value = None if role in SECRET or role not in {'entry', 'text', 'combo box', 'spin button', 'search bar'} else text_of(n)
            found.append({'role': role, 'name': name[:120], 'value': None if value is None else value[:200],
                          'states': sorted(st & {'focused', 'checked', 'selected', 'pressed', 'expanded'}) + ([] if 'enabled' in st or 'sensitive' in st else ['disabled']),
                          'box': box, '_order': len(found)})
            if role in LEAF:
                return
            above = name
        for i in range(min(n.get_child_count(), 500)):
            try:
                visit(n.get_child_at_index(i), depth + 1, above)
            except Exception:
                continue

    visit(node, 0)
    if len(found) > limit:  # the focused one first, then the large ones
        keep = sorted(found, key=lambda e: ('focused' not in e['states'], -e['box'][2] * e['box'][3]))[:limit]
        found = sorted(keep, key=lambda e: e['_order'])
    for i, e in enumerate(found, 1):
        e.pop('_order')
        e['id'] = i
    return [{k: e[k] for k in ('id', 'role', 'name', 'value', 'states', 'box')} for e in found]


def describe(elements):
    """One short line each, for the model: 1 button "Отправить" [focused]"""
    out = []
    for e in elements:
        line = f'{e["id"]} {SHORT.get(e["role"], e["role"])} {json.dumps(e["name"], ensure_ascii=False)}'
        if e.get('value'):
            line += f' = {json.dumps(e["value"], ensure_ascii=False)}'
        if e.get('states'):
            line += f' [{", ".join(e["states"])}]'
        out.append(line)
    return '\n'.join(out)


def pick(apps, pid, title):
    """apps: [(process id, app name, [(frame title, active), ...]), ...] -> (app index, frame index) or (None, None).
    That program's frame with that title, else its active (or first) frame; a program whose process id the bus hides
    (a Flatpak sandbox) only by the exact title."""
    best, by_title = (None, None), (None, None)
    for i, (apid, _name, frames) in enumerate(apps):
        mine = not pid or apid == pid
        for j, (name, active) in enumerate(frames):
            if title and name == title:
                if mine:
                    return i, j
                if by_title[0] is None:
                    by_title = (i, j)
            if not mine:
                continue
            on = active() if callable(active) else active  # asked only of that program's frames: each is a trip over the bus
            if (pid and (on or best[0] is None)) or (not pid and on):
                best = (i, j)
    return best if best[0] is not None else by_title


def window(pid=None, title=''):
    """The frame of that program (by process id) with that title, else its active frame -> (app name, frame) or (None, None)."""
    import gi
    gi.require_version('Atspi', '2.0')
    from gi.repository import Atspi
    desk = Atspi.get_desktop(0)
    apps, nodes = [], []
    for i in range(desk.get_child_count()):
        try:
            app = desk.get_child_at_index(i)
            frames = [app.get_child_at_index(j) for j in range(app.get_child_count())]
            apps.append((app.get_process_id(), app.get_name(), [(f.get_name() or '', lambda f=f: 'active' in states(f)) for f in frames]))
            nodes.append((app, frames))
        except Exception:
            continue
    i, j = pick(apps, pid, title)
    return (None, None) if i is None else (nodes[i][0].get_name(), nodes[i][1][j])


def look(pid=None, title=''):
    t = time.monotonic()
    app, frame = window(pid, title)
    els = walk(frame) if frame is not None else []
    size = None
    if frame is not None:
        try:
            e = frame.get_extents(1)
            size = [e.width, e.height]
        except Exception:
            pass
    return {'elements': els, 'app': app, 'title': frame.get_name() if frame is not None else None, 'size': size,
            'ms': round((time.monotonic() - t) * 1000)}


def main():
    if '--once' in sys.argv:
        title = sys.argv[sys.argv.index('--title') + 1] if '--title' in sys.argv else ''
        print(json.dumps(look(None, title), ensure_ascii=False))
        return
    for line in sys.stdin:
        try:
            req = json.loads(line)
        except ValueError:
            continue
        try:
            out = look(req.get('pid'), req.get('title') or '')
        except Exception as e:  # never die in the middle of a task
            out = {'elements': [], 'error': str(e)}
        sys.stdout.write(json.dumps(out, ensure_ascii=False) + '\n')
        sys.stdout.flush()


if __name__ == '__main__':
    main()
