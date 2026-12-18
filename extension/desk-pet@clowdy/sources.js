// Event sources: idle, battery, music (MPRIS), limits and mail files, lock, and computer metrics.
// flip / tasks / weather / history belong to other desktop widgets: used only when they exist.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {memoryLeft, cpuTimes, cpuLeft} from './logic.js';

const TEST = GLib.getenv('DESK_PET_TEST_DIR');
const home = (...p) => GLib.build_filenamev([GLib.get_home_dir(), ...p]);
export const PATHS = {
    flip: TEST ? `${TEST}/desk-widgets-state.json` : home('.config', 'desk-widgets-state.json'),
    tasks: TEST ? `${TEST}/tasks.json` : home('.local', 'share', 'desk-widgets', 'tasks.json'),
    weather: TEST ? `${TEST}/weather-panel.json` : home('.cache', 'weather-panel.json'),
    limits: TEST ? `${TEST}/limits.json` : home('.cache', 'desk-pet', 'limits.json'),
    mail: TEST ? `${TEST}/mail.json` : home('.cache', 'desk-pet', 'mail.json'),
    history: home('.local', 'share', 'gnome-shell', 'session-active-history.json'),
};
const IDLE_MS = 5 * 60 * 1000;

export function readJson(path) {
    try {
        const [ok, bytes] = GLib.file_get_contents(path);
        if (ok)
            return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) {}
    return null;
}

const readText = path => {
    try {
        return new TextDecoder().decode(GLib.file_get_contents(path)[1]);
    } catch (e) {
        return '';
    }
};
let _cpuLast = null, _cpuValue = null;

// percent left of a resource, read on demand
export function readMetric(kind) {
    switch (kind) {
    case 'memory':
        return memoryLeft(readText('/proc/meminfo'));
    case 'cpu': {
        const now = cpuTimes(readText('/proc/stat'));
        _cpuValue = cpuLeft(_cpuLast, now) ?? _cpuValue;
        _cpuLast = now;
        return _cpuValue;
    }
    case 'disk':
        try {
            const fs = Gio.File.new_for_path(GLib.get_home_dir()).query_filesystem_info('filesystem::free,filesystem::size', null);
            return fs.get_attribute_uint64('filesystem::free') / fs.get_attribute_uint64('filesystem::size') * 100;
        } catch (e) {
            return null;
        }
    }
    return null;
}

// h: {idle(bool), music(bool), timer({running, endAt}), timerDone(), battery({level, charging}), limits(obj|null), locked(bool)}
export class Sources {
    constructor(h) {
        this._h = h;
        this._ids = [];
        this.activeSince = Date.now();
        this.idle = false;
        this._initIdle();
        this._initBattery();
        this._initMpris();
        GLib.mkdir_with_parents(GLib.path_get_dirname(PATHS.limits), 0o755);
        this._watch(PATHS.flip, () => this._readFlip());
        this._watch(PATHS.limits, () => this._h.limits?.(readJson(PATHS.limits)));
        this._watch(PATHS.mail, () => this._h.mail?.(readJson(PATHS.mail)));
        if (Main.screenShield) {
            this._lockId = Main.screenShield.connect('locked-changed', () => this._h.locked?.(Main.screenShield.locked));
        }
        this._firstId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._firstId = 0;
            this._readFlip();
            this._h.limits?.(readJson(PATHS.limits));
            this._h.mail?.(readJson(PATHS.mail));
            return GLib.SOURCE_REMOVE;
        });
    }

    // ----- idle -----
    _initIdle() {
        this._idleMon = global.backend.get_core_idle_monitor();
        this._idleWatch = this._idleMon.add_idle_watch(IDLE_MS, () => {
            this.idle = true;
            this.activeSince = null;
            this._h.idle?.(true);
            this._activeWatch = this._idleMon.add_user_active_watch(() => {
                this._activeWatch = 0;
                this.idle = false;
                this.activeSince = Date.now();
                this._h.idle?.(false);
            });
        });
    }

    // ----- battery (UPower display device) -----
    _initBattery() {
        this._upCancel = new Gio.Cancellable();
        Gio.DBusProxy.new_for_bus(Gio.BusType.SYSTEM, Gio.DBusProxyFlags.NONE, null,
            'org.freedesktop.UPower', '/org/freedesktop/UPower/devices/DisplayDevice',
            'org.freedesktop.UPower.Device', this._upCancel, (o, res) => {
                try {
                    this._up = Gio.DBusProxy.new_for_bus_finish(res);
                } catch (e) {
                    return;
                }
                this._upId = this._up.connect('g-properties-changed', () => this._emitBattery());
                this._emitBattery();
            });
    }

    _emitBattery() {
        const lvl = this._up?.get_cached_property('Percentage')?.unpack();
        const st = this._up?.get_cached_property('State')?.unpack();
        const present = this._up?.get_cached_property('IsPresent')?.unpack();
        if (!present || !Number.isFinite(lvl))
            return;
        this.battery = {level: lvl, charging: st === 1 || st === 4 || st === 5};
        this._h.battery?.(this.battery);
    }

    // ----- music (any MPRIS player Playing) -----
    _initMpris() {
        const bus = Gio.DBus.session;
        this._players = new Map(); // unique name -> status
        this._propsSub = bus.signal_subscribe(null, 'org.freedesktop.DBus.Properties', 'PropertiesChanged',
            '/org/mpris/MediaPlayer2', 'org.mpris.MediaPlayer2.Player', Gio.DBusSignalFlags.NONE,
            (c, sender, path, iface, sig, params) => {
                const [, changed] = params.deep_unpack();
                if (changed.PlaybackStatus) {
                    this._players.set(sender, changed.PlaybackStatus.deep_unpack());
                    this._emitMusic();
                }
            });
        this._ownerSub = bus.signal_subscribe('org.freedesktop.DBus', 'org.freedesktop.DBus', 'NameOwnerChanged',
            '/org/freedesktop/DBus', null, Gio.DBusSignalFlags.NONE, (c, s, p, i, sig, params) => {
                const [name, oldOwner, newOwner] = params.deep_unpack();
                if (!name.startsWith('org.mpris.MediaPlayer2.'))
                    return;
                if (oldOwner)
                    this._players.delete(oldOwner);
                if (newOwner)
                    this._queryPlayer(name);
                this._emitMusic();
            });
        bus.call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'ListNames',
            null, null, Gio.DBusCallFlags.NONE, -1, null, (o, res) => {
                try {
                    const [names] = bus.call_finish(res).deep_unpack();
                    names.filter(n => n.startsWith('org.mpris.MediaPlayer2.')).forEach(n => this._queryPlayer(n));
                } catch (e) {}
            });
    }

    _queryPlayer(name) {
        const bus = Gio.DBus.session;
        bus.call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'GetNameOwner',
            new GLib.Variant('(s)', [name]), null, Gio.DBusCallFlags.NONE, -1, null, (o, r1) => {
                let owner;
                try {
                    [owner] = bus.call_finish(r1).deep_unpack();
                } catch (e) {
                    return;
                }
                bus.call(name, '/org/mpris/MediaPlayer2', 'org.freedesktop.DBus.Properties', 'Get',
                    new GLib.Variant('(ss)', ['org.mpris.MediaPlayer2.Player', 'PlaybackStatus']), null,
                    Gio.DBusCallFlags.NONE, 2000, null, (o2, r2) => {
                        try {
                            const [v] = bus.call_finish(r2).deep_unpack();
                            this._players.set(owner, v.deep_unpack());
                            this._emitMusic();
                        } catch (e) {}
                    });
            });
    }

    _emitMusic() {
        const playing = [...this._players.values()].includes('Playing');
        if (playing !== this.music) {
            this.music = playing;
            this._h.music?.(playing);
        }
    }

    // ----- flip timer -----
    _readFlip() {
        const endAt = readJson(PATHS.flip)?.flip?.endAt;
        const running = Number.isFinite(endAt) && endAt > Date.now();
        if (this._doneId) {
            GLib.source_remove(this._doneId);
            this._doneId = 0;
        }
        if (running) {
            this._doneId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, endAt - Date.now() + 50, () => {
                this._doneId = 0;
                const again = readJson(PATHS.flip)?.flip?.endAt;
                if (again === endAt)
                    this._h.timerDone?.();
                this._h.timer?.({running: false, endAt: null});
                return GLib.SOURCE_REMOVE;
            });
        }
        this._h.timer?.({running, endAt: running ? endAt : null});
    }

    // ----- file watching -----
    _watch(path, cb) {
        try {
            const f = Gio.File.new_for_path(path);
            if (!f.get_parent().query_exists(null))
                return; // a widget that is not installed here
            const m = f.get_parent().monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
            m.connect('changed', (mon, file, other) => {
                const n = f.get_basename();
                if (file?.get_basename() === n || other?.get_basename() === n)
                    cb();
            });
            this._ids.push(m);
        } catch (e) {
            console.warn(`desk-pet: cannot watch ${path}: ${e.message}`);
        }
    }

    destroy() {
        if (this._firstId)
            GLib.source_remove(this._firstId);
        this._ids.forEach(m => m.cancel());
        this._ids = [];
        if (this._idleWatch)
            this._idleMon.remove_watch(this._idleWatch);
        if (this._activeWatch)
            this._idleMon.remove_watch(this._activeWatch);
        this._upCancel?.cancel();
        if (this._upId)
            this._up.disconnect(this._upId);
        const bus = Gio.DBus.session;
        bus.signal_unsubscribe(this._propsSub);
        bus.signal_unsubscribe(this._ownerSub);
        if (this._doneId)
            GLib.source_remove(this._doneId);
        if (this._lockId)
            Main.screenShield.disconnect(this._lockId);
        this._h = {};
    }
}
