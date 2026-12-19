// What he does on this computer by himself, without the internet: windows, music, screenshots, notes, looks of the system.
// run(action, tell) -> null (done), {say} (done, with an answer of its own), a text (what went wrong) or undefined (not his business). Things that take a moment
// (asklogic.ANSWERS_LATER) tell the result later: tell(text, ok).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {tr} from './i18n.js';
import {number, password} from './answers.js';
import {fmtSeconds} from './asklogic.js';
import {hideBubble} from './bubble.js';
import {openPath, windowAction} from './tools.js';

const later = (ms, fn) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    fn();
    return GLib.SOURCE_REMOVE;
});
const read = path => {
    try {
        return new TextDecoder().decode(GLib.file_get_contents(path)[1]).trim();
    } catch (e) {
        return null;
    }
};
const setting = (schema, key) => {
    const s = Gio.SettingsSchemaSource.get_default().lookup(schema, true);
    return s?.has_key(key) ? new Gio.Settings({schema_id: schema}) : null;
};
const gb = bytes => number(Math.round(bytes / 1e8) / 10);

// host: {confirm(command, why, reply), lines(argv, seconds, cb), spawn(argv), spotify(cb, fail) -> is there Spotify}
export class Deeds {
    constructor(host) {
        this._host = host;
        this._since = 0; // the stopwatch
        this._timers = new Set();
    }

    destroy() {
        this._timers.forEach(id => GLib.source_remove(id));
        this._timers.clear();
    }

    _after(ms, fn) {
        const id = later(ms, () => {
            this._timers.delete(id);
            fn();
        });
        this._timers.add(id);
    }

    run(a, tell) {
        const g = a.args;
        switch (a.name) {
        case 'window_action': {
            const r = windowAction(g.target, g.action);
            return r.bad ? r.text : {say: r.text};
        }
        case 'desktop': return this._desktop(g.action);
        case 'media': return this._media(g.action, tell);
        case 'now_playing': return this._nowPlaying(tell);
        case 'theme': {
            const s = setting('org.gnome.desktop.interface', 'color-scheme');
            if (!s)
                return tr('Здесь нет тёмной темы', 'There is no dark theme here');
            Main.layoutManager.screenTransition?.run();
            s.set_string('color-scheme', g.dark ? 'prefer-dark' : 'default');
            return null;
        }
        case 'night_light': {
            const s = setting('org.gnome.settings-daemon.plugins.color', 'night-light-enabled');
            if (!s)
                return tr('Ночного света здесь нет', 'There is no night light here');
            s.set_boolean('night-light-enabled', g.on);
            return null;
        }
        case 'microphone':
            this._host.spawn(['wpctl', 'set-mute', '@DEFAULT_AUDIO_SOURCE@', g.on ? '0' : '1']);
            return null;
        case 'settings_panel':
            this._host.spawn(['gnome-control-center', g.panel]);
            return null;
        case 'screenshot': return this._screenshot(tell);
        case 'empty_trash':
            this._host.confirm('gio trash --empty', tr('Очистить корзину насовсем?', 'Empty the trash for good?'), ok => {
                if (ok)
                    this._host.spawn(['gio', 'trash', '--empty']);
                tell(ok ? tr('Корзина пуста', 'The trash is empty') : tr('Ладно, не трогаю', 'All right, I leave it'), true);
            });
            return null;
        case 'note': return this._note(g.text);
        case 'open_notes':
            if (!GLib.file_test(this.notesPath, GLib.FileTest.EXISTS))
                return tr('Заметок пока нет. Скажи: «запиши…»', 'No notes yet. Say “write down…”');
            openPath(this.notesPath, false);
            return null;
        case 'stopwatch': return this._stopwatch(g.action);
        case 'password': {
            const f = Gio.File.new_for_path('/dev/urandom').read(null), bytes = f.read_bytes(64, null).toArray();
            f.close(null);
            St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, password(bytes));
            return null;
        }
        }
        return undefined;
    }

    _desktop(action) {
        if (action === 'overview') {
            Main.overview.show();
        } else if (action === 'apps') {
            Main.overview.showApps();
        } else {
            const ws = global.workspace_manager.get_active_workspace();
            const next = ws.get_neighbor(action === 'next' ? Meta.MotionDirection.RIGHT : Meta.MotionDirection.LEFT);
            if (next === ws)
                return tr('Дальше столов нет', 'There are no more workspaces');
            next.activate(global.get_current_time());
        }
        return null;
    }

    // ---------- music: the answer comes after a look at what really plays ----------
    _players(cb) {
        this._host.lines(['playerctl', '-a', 'metadata', '--format', '{{playerName}}\t{{status}}\t{{artist}}\t{{title}}'], 4, lines =>
            cb(lines.map(l => l.split('\t')).map(([name, status, artist, title]) => ({name, status, song: [artist, title].filter(Boolean).join(' — ')}))));
    }

    _media(action, tell) {
        const say = (t, ok = true) => tell(t, ok), control = (...args) => this._host.spawn(['playerctl', ...args]);
        if (action === 'music') {
            this._music(say);
            return null;
        }
        this._players(list => {
            const on = list.filter(p => p.status === 'Playing'), off = list.filter(p => p.status === 'Paused');
            if (action === 'play_pause')
                action = on.length ? 'pause' : 'play';
            if (action === 'pause') {
                on.forEach(p => control('-p', p.name, 'pause'));
                say(on.length ? tr('Пауза', 'Paused') : tr('Сейчас и так тихо', 'Nothing is playing'));
            } else if (action === 'play') {
                const p = off.find(x => x.name === 'spotify') ?? off[0];
                if (p)
                    control('-p', p.name, 'play');
                else if (!on.length)
                    return this._music(say);
                say(tr('Играет', 'Playing') + ((p ?? on[0]).song ? `: ${(p ?? on[0]).song}` : ''));
            } else {
                const p = on[0] ?? off.find(x => x.name === 'spotify') ?? off[0];
                if (!p)
                    return say(tr('Ничего не играет', 'Nothing is playing'), false);
                control('-p', p.name, action);
                this._after(900, () => this._players(now => say((action === 'next' ? tr('Следующий трек', 'Next track') : tr('Предыдущий трек', 'Previous track')) +
                    (now.find(x => x.name === p.name)?.song ? `:\n${now.find(x => x.name === p.name).song}` : ''))));
            }
        });
        return null;
    }

    // "включи музыку": Spotify goes on from where it stopped, it is started if need be
    _music(say) {
        const check = tries => this._after(1500, () => this._players(list => {
            const p = list.find(x => x.name === 'spotify');
            if (p?.status === 'Playing')
                return say(p.song ? tr(`Играет: ${p.song}`, `Now playing: ${p.song}`) : tr('Включил музыку', 'The music is on'));
            if (tries > 0) {
                this._host.spawn(['playerctl', '-p', 'spotify', 'play']);
                return check(tries - 1);
            }
            say(tr('Spotify открыт, но молчит. Выбери в нём, что играть', 'Spotify is open but silent. Choose something in it'), false);
        }));
        const started = this._host.spotify(() => {
            this._host.spawn(['playerctl', '-p', 'spotify', 'play']);
            check(2);
        }, () => say(tr('Spotify не отзывается', 'Spotify does not answer'), false));
        if (started)
            return;
        this._players(list => { // no Spotify here: whatever there is
            if (!list.length)
                return say(tr('Не нашёл, чем включить музыку', 'I found nothing to play music with'), false);
            this._host.spawn(['playerctl', '-p', list[0].name, 'play']);
            say(tr('Играет', 'Playing') + (list[0].song ? `: ${list[0].song}` : ''));
        });
    }

    _nowPlaying(tell) {
        this._players(list => {
            const p = list.find(x => x.status === 'Playing') ?? list.find(x => x.status === 'Paused');
            tell(!p ? tr('Сейчас ничего не играет', 'Nothing is playing now') : `${p.song || p.name}${p.status === 'Paused' ? tr(' (на паузе)', ' (paused)') : ''}`, true);
        });
        return null;
    }

    // ---------- a picture of the screen he is on: into Pictures and onto the clipboard ----------
    _screenshot(tell) {
        hideBubble(false);
        this._after(200, async () => {
            try {
                const pictures = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_PICTURES) ?? GLib.get_home_dir();
                const dir = GLib.build_filenamev([pictures, tr('Снимки экрана', 'Screenshots')]);
                GLib.mkdir_with_parents(dir, 0o755);
                const path = `${dir}/${GLib.DateTime.new_now_local().format('%Y-%m-%d %H-%M-%S')}.png`;
                const r = global.display.get_monitor_geometry(global.display.get_current_monitor());
                const stream = Gio.MemoryOutputStream.new_resizable();
                await new Shell.Screenshot().screenshot_area(r.x, r.y, r.width, r.height, stream);
                stream.close(null);
                const bytes = stream.steal_as_bytes();
                Gio.File.new_for_path(path).replace_contents(bytes.toArray(), null, false, Gio.FileCreateFlags.NONE, null);
                St.Clipboard.get_default().set_content(St.ClipboardType.CLIPBOARD, 'image/png', bytes);
                tell(tr('Снимок сохранил в «Изображения» и в буфер', 'Saved to Pictures and copied'), true);
            } catch (e) {
                console.warn(`desk-pet: screenshot failed: ${e.message}`);
                tell(tr('Снимок не получился', 'The screenshot did not work'), false);
            }
        });
        return null;
    }

    // ---------- notes: one plain text file in Documents ----------
    get notesPath() {
        const dir = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOCUMENTS) ?? GLib.get_home_dir();
        return GLib.build_filenamev([dir, tr('Заметки призрачка.txt', 'Ghostling notes.txt')]);
    }

    _note(text) {
        const file = Gio.File.new_for_path(this.notesPath), out = file.append_to(Gio.FileCreateFlags.NONE, null);
        out.write_all(new TextEncoder().encode(`${GLib.DateTime.new_now_local().format('%Y-%m-%d %H:%M')}  ${text.replace(/\s*\n\s*/g, ' ')}\n`), null);
        out.close(null);
        return null;
    }

    _stopwatch(action) {
        if (action === 'start') {
            this._since = Date.now();
            return null;
        }
        if (!this._since)
            return tr('Секундомер не запущен. Скажи «засеки время»', 'The stopwatch is off. Say “start the stopwatch”');
        const passed = Date.now() - this._since;
        if (action === 'stop')
            this._since = 0;
        return {say: tr('Прошло ', 'It has been ') + fmtSeconds(Math.round(passed / 1000))};
    }
}

// ---------- how the computer is ----------
let _cpu = null;
const cpuTimes = () => {
    const n = (read('/proc/stat') ?? '').split('\n')[0].split(/\s+/).slice(1).map(Number);
    return {all: n.reduce((a, b) => a + b, 0), idle: (n[3] ?? 0) + (n[4] ?? 0)};
};
// the processor's own sensors only. The ACPI ones (acpitz) are asked through the firmware: when that hangs, so does whoever reads them
const TEMP_CHIPS = /^(coretemp|k10temp|zenpower|cpu_thermal)$/;

function temperature() {
    for (let i = 0; i < 16; i++) {
        if (!TEMP_CHIPS.test(read(`/sys/class/hwmon/hwmon${i}/name`) ?? ''))
            continue;
        const t = Number(read(`/sys/class/hwmon/hwmon${i}/temp1_input`)) / 1000;
        if (t > 0)
            return t;
    }
    return null;
}

// kind: memory, disk, cpu, temperature, uptime, online, system -> cb(text)
export function computer(kind, cb) {
    const mem = () => {
        const info = read('/proc/meminfo') ?? '', kb = k => Number(new RegExp(`^${k}:\\s+(\\d+)`, 'm').exec(info)?.[1] ?? 0) * 1024;
        const all = kb('MemTotal'), free = kb('MemAvailable');
        return tr(`Памяти свободно ${gb(free)} из ${gb(all)} ГБ`, `Memory: ${gb(free)} of ${gb(all)} GB free`);
    };
    const disk = () => {
        const fs = Gio.File.new_for_path(GLib.get_home_dir()).query_filesystem_info('filesystem::free,filesystem::size', null);
        return tr('На диске свободно ', 'Disk: ') + `${gb(fs.get_attribute_uint64('filesystem::free'))} ${tr('из', 'of')} ${gb(fs.get_attribute_uint64('filesystem::size'))} ${tr('ГБ', 'GB free')}`;
    };
    const cpu = done => {
        _cpu = cpuTimes();
        later(400, () => {
            const now = cpuTimes(), all = now.all - _cpu.all;
            done(tr('Процессор занят на ', 'The processor is ') + `${all > 0 ? Math.round((1 - (now.idle - _cpu.idle) / all) * 100) : 0}%${tr('', ' busy')}`);
        });
    };
    const temp = () => {
        const t = temperature();
        return t === null ? tr('Температуру здесь не узнать', 'I cannot read the temperature here') : tr(`Процессор ${Math.round(t)}°`, `The processor is at ${Math.round(t)}°`);
    };
    const up = () => tr('Компьютер работает ', 'The computer has been on for ') + fmtSeconds(Math.round(Number((read('/proc/uptime') ?? '0').split(' ')[0]) / 60) * 60);
    switch (kind) {
    case 'memory': return cb(mem());
    case 'disk': return cb(disk());
    case 'cpu': return cpu(cb);
    case 'temperature': return cb(temp());
    case 'uptime': return cb(up());
    case 'online': return cb(Gio.NetworkMonitor.get_default().get_connectivity() === Gio.NetworkConnectivity.FULL ? tr('Да, интернет есть', 'Yes, we are online') : tr('Нет, интернета нет', 'No, there is no internet'));
    case 'system': return cpu(c => cb([c, temperature() === null ? null : temp(), mem(), disk()].filter(Boolean).join('\n')));
    }
    cb(null);
}

// a timer or an alarm is heard, not only seen
export function ring(times = 3) {
    for (let i = 0; i < times; i++)
        later(i * 1600, () => global.display.get_sound_player().play_from_theme('alarm-clock-elapsed', 'Ghostling', null));
}
