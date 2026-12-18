// Tell when one file changes. The system gives each user a limited number of file watchers
// (inotify); when an IDE has eaten them all, look at the file every few seconds instead.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const monitorFolder = f => f.get_parent().monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);

function stamp(f) {
    try {
        const i = f.query_info('time::modified,time::modified-usec,standard::size,unix::inode', Gio.FileQueryInfoFlags.NONE, null);
        return ['time::modified', 'time::modified-usec', 'standard::size', 'unix::inode'].map(a => i.get_attribute_as_string(a)).join();
    } catch (e) {
        return '';
    }
}

// -> {cancel(), polling}
export function watchFile(path, onChange, {monitor = monitorFolder, every = 3000} = {}) {
    const file = Gio.File.new_for_path(path), name = file.get_basename();
    try {
        const m = monitor(file);
        m.connect('changed', (mon, a, b) => {
            if (a?.get_basename() === name || b?.get_basename() === name)
                onChange();
        });
        return {cancel: () => m.cancel(), polling: false};
    } catch (e) {
        console.warn(`desk-pet: no file watchers left, checking ${name} every ${every / 1000} s (${e.message})`);
    }
    let last = stamp(file);
    let id = GLib.timeout_add(GLib.PRIORITY_LOW, every, () => {
        const now = stamp(file);
        if (now !== last) {
            last = now;
            onChange();
        }
        return GLib.SOURCE_CONTINUE;
    });
    return {
        polling: true,
        cancel() {
            if (id)
                GLib.source_remove(id);
            id = 0;
        },
    };
}
