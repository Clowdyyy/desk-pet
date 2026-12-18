// ~/.config/desk-pet.json: read, saved, and watched (the settings window writes the same file).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {DEFAULTS, normalize} from './options.js';
import {pickLang, setLang} from './i18n.js';

export const SETTINGS_PATH = GLib.build_filenamev([GLib.get_user_config_dir(), 'desk-pet.json']);

function readRaw() {
    try {
        const [ok, bytes] = GLib.file_get_contents(SETTINGS_PATH);
        if (ok)
            return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) {}
    return null;
}

function finish(raw) {
    const l = pickLang(raw?.lang, GLib.get_language_names());
    setLang(l);
    return normalize(raw, l);
}

export function load() {
    return finish(readRaw());
}

export function save(s) {
    try {
        const text = JSON.stringify(s, null, 1);
        s[LAST] = text;
        GLib.file_set_contents(SETTINGS_PATH, text);
    } catch (e) {
        console.warn(`desk-pet: cannot save settings: ${e.message}`);
    }
}
const LAST = Symbol('what we wrote ourselves');

// another program changed the file: update s in place, then onChange(list of changed keys)
export function watch(s, onChange) {
    const file = Gio.File.new_for_path(SETTINGS_PATH);
    const mon = file.get_parent().monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
    let timer = 0;
    const read = () => {
        timer = 0;
        const raw = readRaw();
        if (!raw || JSON.stringify(raw, null, 1) === s[LAST])
            return GLib.SOURCE_REMOVE;
        const fresh = finish(raw);
        const changed = [...new Set([...Object.keys(DEFAULTS), ...Object.keys(fresh)])].filter(k => JSON.stringify(fresh[k]) !== JSON.stringify(s[k]));
        Object.assign(s, fresh);
        if (changed.length)
            onChange(changed);
        return GLib.SOURCE_REMOVE;
    };
    mon.connect('changed', (m, f, other) => {
        if (![f, other].some(x => x?.get_basename() === file.get_basename()))
            return;
        if (timer)
            GLib.source_remove(timer);
        timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 120, read);
    });
    return () => {
        if (timer)
            GLib.source_remove(timer);
        timer = 0;
        mon.cancel();
    };
}
