// Tools the agent asks the shell for: windows, typing into the focused field, opening files.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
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
    return list.length ? JSON.stringify(list) : tr('Открытых окон нет.', 'No open windows.');
}

// windows whose app name/id or title contains target (case-insensitive)
function matching(target) {
    const t = String(target ?? '').toLowerCase().trim();
    if (!t)
        return [];
    return windows().filter(w => {
        const app = appOf(w);
        return [app?.get_name(), app?.get_id(), w.get_wm_class(), w.get_title()]
            .some(s => (s ?? '').toLowerCase().includes(t));
    });
}

export function windowAction(target, action) {
    const ws = matching(target);
    if (!ws.length)
        return tr(`Не нашёл окно «${target}». Открытые: ${listWindows()}`, `No window “${target}”. Open ones: ${listWindows()}`);
    const name = appOf(ws[0])?.get_name() ?? target;
    const now = global.get_current_time();
    switch (action) {
    case 'focus':
        Main.activateWindow(ws[0]);
        return tr(`Переключил на ${name}`, `Switched to ${name}`);
    case 'quit': {
        const app = appOf(ws[0]);
        if (app)
            app.request_quit();
        else
            ws.forEach(w => w.delete(now));
        return tr(`Закрываю ${name}`, `Closing ${name}`);
    }
    case 'close':
        ws.forEach(w => w.delete(now));
        return tr(`Закрыл окон: ${ws.length} (${name})`, `Closed windows: ${ws.length} (${name})`);
    case 'minimize':
        ws.forEach(w => w.minimize());
        return tr(`Свернул ${name}`, `Minimised ${name}`);
    case 'maximize':
    case 'unmaximize':
        for (const w of ws) {
            try {
                action === 'maximize' ? w.maximize(Meta.MaximizeFlags.BOTH) : w.unmaximize(Meta.MaximizeFlags.BOTH);
            } catch (e) { // newer mutter: no flags
                action === 'maximize' ? w.maximize() : w.unmaximize();
            }
        }
        return action === 'maximize' ? tr(`Развернул ${name}`, `Maximised ${name}`) : tr(`Вернул обычный размер ${name}`, `Restored ${name}`);
    case 'fullscreen':
        ws[0].is_fullscreen() ? ws[0].unmake_fullscreen() : ws[0].make_fullscreen();
        return tr(`Полный экран: ${name}`, `Full screen: ${name}`);
    case 'other_monitor': {
        const n = global.display.get_n_monitors();
        if (n < 2)
            return tr('Монитор только один', 'There is only one monitor');
        ws.forEach(w => w.move_to_monitor((w.get_monitor() + 1) % n));
        return tr(`Перенёс ${name} на другой экран`, `Moved ${name} to the other screen`);
    }
    }
    return tr(`Не умею «${action}»`, `I cannot do “${action}”`);
}

// ---------- typing: put the text on the clipboard and paste it into the focused window ----------
let _kbd = null;
const TERMINALS = /terminal|ptyxis|kitty|alacritty|konsole|tilix|wezterm|foot|xterm|ghostty/i;

export function typeText(text, done) {
    // wait a moment: our input box has to give the keyboard back to the window first
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 350, () => {
        const w = global.display.focus_window;
        if (!w) {
            done(tr('Не вижу, куда печатать: поставь курсор в поле и попроси ещё раз', 'I do not see where to type: click into a field and ask again'));
            return GLib.SOURCE_REMOVE;
        }
        const cb = St.Clipboard.get_default();
        cb.get_text(St.ClipboardType.CLIPBOARD, (c, old) => {
            const terminal = TERMINALS.test(`${w.get_wm_class() ?? ''} ${appOf(w)?.get_id() ?? ''}`);
            // in a terminal a line break would run the text as a command: pressing Enter is up to the user
            cb.set_text(St.ClipboardType.CLIPBOARD, terminal ? text.replace(/[\x00-\x1f\x7f]+/g, ' ').trim() : text);
            _kbd ??= Clutter.get_default_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
            const keys = terminal ? [Clutter.KEY_Control_L, Clutter.KEY_Shift_L, Clutter.KEY_v] : [Clutter.KEY_Control_L, Clutter.KEY_v];
            const t = GLib.get_monotonic_time();
            keys.forEach(k => _kbd.notify_keyval(t, k, Clutter.KeyState.PRESSED));
            [...keys].reverse().forEach(k => _kbd.notify_keyval(t + 1000, k, Clutter.KeyState.RELEASED));
            // give the old clipboard back once the app has pasted
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
                if (old !== null)
                    cb.set_text(St.ClipboardType.CLIPBOARD, old);
                return GLib.SOURCE_REMOVE;
            });
            done(tr(`Напечатал в ${appOf(w)?.get_name() ?? 'окно'}`, `Typed into ${appOf(w)?.get_name() ?? 'the window'}`));
        });
        return GLib.SOURCE_REMOVE;
    });
}

// ---------- pointer: a double click somewhere, then the pointer goes back ----------
let _ptr = null;

export function clickAt(x, y, double = true) {
    _ptr ??= Clutter.get_default_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const [ox, oy] = global.get_pointer();
    let t = GLib.get_monotonic_time();
    _ptr.notify_absolute_motion(t, x, y);
    for (let i = 0; i < (double ? 2 : 1); i++) {
        _ptr.notify_button(t += 20000, Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        _ptr.notify_button(t += 20000, Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    }
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
        _ptr.notify_absolute_motion(GLib.get_monotonic_time(), ox, oy);
        return GLib.SOURCE_REMOVE;
    });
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
        return tr(`Нет такого: ${p}`, `Not found: ${p}`);
    if (reveal) {
        showInFiles(p);
        return tr(`Показал ${f.get_basename()} в папке`, `Showed ${f.get_basename()} in its folder`);
    }
    Gio.AppInfo.launch_default_for_uri(f.get_uri(), global.create_app_launch_context(0, -1));
    return tr(`Открыл ${f.get_basename()}`, `Opened ${f.get_basename()}`);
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
