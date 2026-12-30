// Tools the agent asks the shell for: windows, typing into the focused field, opening files.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {actionReply} from './asklogic.js';
import {tr} from './i18n.js';

const appOf = w => Shell.WindowTracker.get_default().get_window_app(w);

function windows() {
    return global.display.get_tab_list(Meta.TabList.NORMAL_ALL, null);
}

export function listWindows() {
    const list = windows().map(w => ({
        app: appOf(w)?.get_name() ?? w.get_wm_class() ?? '?',
        title: (w.get_title() ?? '').slice(0, 80),
        monitor: w.get_monitor(),
        focused: w.has_focus(),
        minimized: w.minimized,
    }));
    return list.length ? JSON.stringify(list) : tr('Открытых окон нет.', 'No open windows.', "Ochiq oyna yo'q.");
}

// windows whose app name/id or title contains target (case-insensitive)
// certain: only an app really called so, a page with this word in its title does not count
function matching(target, certain = false) {
    const t = String(target ?? '').toLowerCase().trim();
    if (!t)
        return [];
    return windows().filter(w => {
        const app = appOf(w), names = [app?.get_name(), app?.get_id(), w.get_wm_class()].map(s => (s ?? '').toLowerCase());
        return certain ? names.some(n => n === t || n.split(/[\s.\-_]+/).includes(t)) : [...names, (w.get_title() ?? '').toLowerCase()].some(n => n.includes(t));
    });
}

let _swept = []; // the windows he has put away together: "верни окна" brings back these

const onDesk = () => global.display.get_tab_list(Meta.TabList.NORMAL_ALL, global.workspace_manager.get_active_workspace());
const current = () => {
    const f = global.display.focus_window;
    return f && !f.minimized && f.get_window_type() === Meta.WindowType.NORMAL ? f : onDesk().find(w => !w.minimized) ?? null;
};
// an app that is certainly meant and has a window
export const hasWindow = target => matching(target, true).length > 0;

// target: an app, a part of a title, "all" (the windows of this desktop) or "" (the current window) -> {text, bad?}
export function windowAction(target, action) {
    const bad = text => ({text, bad: true}), all = target === 'all';
    let ws;
    if (all) {
        if (action === 'minimize') {
            ws = onDesk().filter(w => !w.minimized && w.can_minimize());
            if (ws.length)
                _swept = ws;
        } else if (action === 'restore') {
            const alive = new Set(windows());
            ws = _swept.filter(w => alive.has(w) && w.minimized);
            if (!ws.length)
                ws = onDesk().filter(w => w.minimized);
            _swept = [];
        } else {
            return bad(tr('Со всеми окнами сразу я умею только «сверни» и «верни»', 'With all windows at once I can only minimise and restore', "Hamma oynalar bilan birdaniga faqat «yig'» va «qaytar»ni qila olaman"));
        }
        if (!ws.length)
            return bad(action === 'minimize' ? tr('Открытых окон и так нет', 'There are no open windows', "Ochiq oyna o'zi yo'q") : tr('Свёрнутых окон нет', 'There are no minimised windows', "Yig'ilgan oyna yo'q"));
    } else if (target) {
        ws = matching(target);
        if (!ws.length)
            return bad(tr(`Не нашёл окно «${target}». Открытые: ${listWindows()}`, `No window “${target}”. Open ones: ${listWindows()}`, `«${target}» oynasini topmadim. Ochiqlari: ${listWindows()}`));
    } else {
        ws = [current()].filter(Boolean);
        if (!ws.length)
            return bad(tr('Не вижу открытого окна', 'I see no open window', "Ochiq oynani ko'rmayapman"));
    }
    const done = act(ws, action);
    if (done)
        return bad(done);
    const name = all ? '' : appOf(ws[0])?.get_name() ?? target;
    return {text: actionReply({name: 'window_action', args: {target, action}}) + (name ? `: ${name}` : '')};
}

// -> null or what went wrong
function act(ws, action) {
    const now = global.get_current_time();
    switch (action) {
    case 'focus':
        Main.activateWindow(ws[0]);
        return null;
    case 'quit': {
        const app = appOf(ws[0]);
        if (app)
            app.request_quit();
        else
            ws.forEach(w => w.delete(now));
        return null;
    }
    case 'close':
        ws.forEach(w => w.delete(now));
        return null;
    case 'minimize':
        ws.forEach(w => w.minimize());
        return null;
    case 'restore':
        [...ws].reverse().forEach(w => w.unminimize()); // the front one comes last
        Main.activateWindow(ws[0]);
        return null;
    case 'maximize':
    case 'unmaximize':
        for (const w of ws) {
            if (w.minimized)
                w.unminimize();
            resize(w, action === 'maximize');
        }
        Main.activateWindow(ws[0]);
        return null;
    case 'fullscreen':
        ws[0].is_fullscreen() ? ws[0].unmake_fullscreen() : ws[0].make_fullscreen();
        return null;
    case 'left':
    case 'right': {
        const w = ws[0], area = w.get_work_area_current_monitor(), half = Math.floor(area.width / 2);
        resize(w, false); // a maximised window says it cannot be resized
        if (!w.resizeable)
            return tr('Размер этого окна не меняется', 'This window cannot be resized', "Bu oynaning o'lchami o'zgarmaydi");
        w.move_resize_frame(true, area.x + (action === 'right' ? area.width - half : 0), area.y, half, area.height);
        Main.activateWindow(w);
        return null;
    }
    case 'other_monitor': {
        const n = global.display.get_n_monitors();
        if (n < 2)
            return tr('Монитор только один', 'There is only one monitor', 'Monitor faqat bitta');
        ws.forEach(w => w.move_to_monitor((w.get_monitor() + 1) % n));
        return null;
    }
    }
    return tr(`Не умею «${action}»`, `I cannot do “${action}”`, `«${action}»ni qila olmayman`);
}

function resize(w, full) {
    try {
        full ? w.maximize(Meta.MaximizeFlags.BOTH) : w.unmaximize(Meta.MaximizeFlags.BOTH);
    } catch (e) { // newer mutter: no flags
        full ? w.maximize() : w.unmaximize();
    }
}

// ---------- typing: put the text on the clipboard and paste it into the focused window ----------
let _kbd = null;
const TERMINALS = /terminal|ptyxis|kitty|alacritty|konsole|tilix|wezterm|foot|xterm|ghostty/i;

// the user's own clipboard while we paste, and the timer that gives it back: several typings in a row keep the first one's
let _clipBack = null;

// done(message, failed)
export function typeText(text, done, wait = 350) {
    // wait a moment: our input box has to give the keyboard back to the window first
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, wait, () => {
        const w = global.display.focus_window;
        if (!w) {
            done(tr('Не вижу, куда печатать: поставь курсор в поле и попроси ещё раз', 'I do not see where to type: click into a field and ask again', "Qayerga yozishni ko'rmayapman: kursorni maydonga qo'yib, yana so'ra"), true);
            return GLib.SOURCE_REMOVE;
        }
        const cb = St.Clipboard.get_default();
        cb.get_text(St.ClipboardType.CLIPBOARD, (c, current) => {
            const old = _clipBack ? _clipBack.old : current; // still ours from the last typing: the user's is the saved one
            if (_clipBack)
                GLib.source_remove(_clipBack.id);
            const terminal = TERMINALS.test(`${w.get_wm_class() ?? ''} ${appOf(w)?.get_id() ?? ''}`);
            // in a terminal a line break would run the text as a command: pressing Enter is up to the user
            cb.set_text(St.ClipboardType.CLIPBOARD, terminal ? text.replace(/[\x00-\x1f\x7f]+/g, ' ').trim() : text);
            _kbd ??= global.stage.context.get_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
            const keys = terminal ? [Clutter.KEY_Control_L, Clutter.KEY_Shift_L, Clutter.KEY_v] : [Clutter.KEY_Control_L, Clutter.KEY_v];
            const t = GLib.get_monotonic_time();
            keys.forEach(k => _kbd.notify_keyval(t, k, Clutter.KeyState.PRESSED));
            [...keys].reverse().forEach(k => _kbd.notify_keyval(t + 1000, k, Clutter.KeyState.RELEASED));
            // give the old clipboard back once the app has pasted
            _clipBack = {old, id: GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
                _clipBack = null;
                if (old !== null)
                    cb.set_text(St.ClipboardType.CLIPBOARD, old);
                return GLib.SOURCE_REMOVE;
            })};
            done(tr(`Напечатал в ${appOf(w)?.get_name() ?? 'окно'}`, `Typed into ${appOf(w)?.get_name() ?? 'the window'}`, `${appOf(w)?.get_name() ?? 'oyna'}ga yozdim`));
        });
        return GLib.SOURCE_REMOVE;
    });
}

// ---------- pointer: a double click somewhere, then the pointer goes back ----------
let _ptr = null;

// a virtual device that was just made loses its first events: the autopilot makes both before it needs them
export function warmInput() {
    const seat = global.stage.context.get_backend().get_default_seat();
    _ptr ??= seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    _kbd ??= seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
}

// clickAt(x, y) = a double click, as before; clickAt(x, y, {button: 'right'|'left', count: 1|2, stay, delay ms, done}) for the autopilot
export function clickAt(x, y, opts = true) {
    const o = typeof opts === 'object' ? opts : {count: opts ? 2 : 1};
    const button = o.button === 'right' ? Clutter.BUTTON_SECONDARY : Clutter.BUTTON_PRIMARY;
    _ptr ??= global.stage.context.get_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const [ox, oy] = global.get_pointer();
    _ptr.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    const press = () => {
        let t = GLib.get_monotonic_time();
        for (let i = 0; i < (o.count ?? 2); i++) {
            _ptr.notify_button(t += 20000, button, Clutter.ButtonState.PRESSED);
            _ptr.notify_button(t += 20000, button, Clutter.ButtonState.RELEASED);
        }
        o.done?.();
    };
    // the autopilot: real pauses between move, press and release, or an app can lose the press (it has not seen the pointer arrive)
    if (o.delay) {
        const steps = [];
        for (let i = 0; i < (o.count ?? 2); i++)
            steps.push(Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED);
        const next = () => {
            _ptr.notify_button(GLib.get_monotonic_time(), button, steps.shift());
            if (steps.length)
                GLib.timeout_add(GLib.PRIORITY_DEFAULT, 30, () => next() ?? GLib.SOURCE_REMOVE);
            else
                o.done?.();
        };
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, o.delay, () => next() ?? GLib.SOURCE_REMOVE);
    } else {
        press();
    }
    if (o.stay)
        return;
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
        _ptr.notify_absolute_motion(GLib.get_monotonic_time(), ox, oy);
        return GLib.SOURCE_REMOVE;
    });
}

// keyval names (from pilotlogic.parseCombo) pressed together, released in reverse -> false if one is unknown
export function pressKeys(names) {
    const keys = names.map(n => Clutter[`KEY_${n}`]);
    if (!keys.length || keys.some(k => k === undefined))
        return false;
    _kbd ??= global.stage.context.get_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    let t = GLib.get_monotonic_time();
    keys.forEach(k => _kbd.notify_keyval(t += 1000, k, Clutter.KeyState.PRESSED));
    [...keys].reverse().forEach(k => _kbd.notify_keyval(t += 1000, k, Clutter.KeyState.RELEASED));
    return true;
}

// n wheel clicks at a point, the pointer stays there
export function scrollAt(x, y, dir, n = 3) {
    _ptr ??= global.stage.context.get_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    let t = GLib.get_monotonic_time();
    _ptr.notify_absolute_motion(t, x, y);
    const d = dir === 'up' ? Clutter.ScrollDirection.UP : Clutter.ScrollDirection.DOWN;
    for (let i = 0; i < Math.min(n, 20); i++)
        _ptr.notify_discrete_scroll(t += 15000, d, Clutter.ScrollSource.WHEEL);
}

export function findAppWindow(re) {
    return windows().find(w => re.test(`${w.get_wm_class() ?? ''} ${appOf(w)?.get_id() ?? ''}`)) ?? null;
}

// ---------- files ----------
export function openPath(path, reveal) {
    let p = String(path ?? '').trim();
    if (p.startsWith('~'))
        p = GLib.get_home_dir() + p.slice(1);
    if (!GLib.path_is_absolute(p))
        p = GLib.build_filenamev([GLib.get_home_dir(), p]);
    const f = Gio.File.new_for_path(p);
    if (!f.query_exists(null))
        return tr(`Нет такого: ${p}`, `Not found: ${p}`, `Topilmadi: ${p}`);
    if (reveal) {
        showInFiles(p);
        return tr(`Показал ${f.get_basename()} в папке`, `Showed ${f.get_basename()} in its folder`, `Papkada ko'rsatdim: ${f.get_basename()}`);
    }
    Gio.AppInfo.launch_default_for_uri(f.get_uri(), global.create_app_launch_context(0, -1));
    return tr(`Открыл ${f.get_basename()}`, `Opened ${f.get_basename()}`, `Ochdim: ${f.get_basename()}`);
}

// open the file manager with the file selected (org.freedesktop.FileManager1)
export function showInFiles(path) {
    Gio.DBus.session.call('org.freedesktop.FileManager1', '/org/freedesktop/FileManager1', 'org.freedesktop.FileManager1',
        'ShowItems', new GLib.Variant('(ass)', [[Gio.File.new_for_path(path).get_uri()], '']),
        null, Gio.DBusCallFlags.NONE, 5000, null, (c, res) => {
            try {
                c.call_finish(res);
            } catch (e) {
                Gio.AppInfo.launch_default_for_uri(Gio.File.new_for_path(path).get_parent().get_uri(), null);
            }
        });
}
