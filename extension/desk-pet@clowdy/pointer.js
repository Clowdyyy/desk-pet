// Follows the pointer while somebody moves it. GNOME Shell had this in pointerWatcher.js up to version 50.
import GLib from 'gi://GLib';

const REST_MS = 1000; // nobody touches the computer: nothing to ask for

// cb(x, y) at most once every ms, only when the pointer has moved -> {remove}
export function watchPointer(ms, cb) {
    const idle = global.backend.get_core_idle_monitor();
    let [x, y] = global.get_pointer(), timer = 0, active = 0;
    const look = () => {
        const [nx, ny] = global.get_pointer();
        if (nx !== x || ny !== y) {
            [x, y] = [nx, ny];
            cb(x, y);
        }
        return GLib.SOURCE_CONTINUE;
    };
    const stop = () => {
        if (timer)
            GLib.source_remove(timer);
        if (active)
            idle.remove_watch(active);
        timer = active = 0;
    };
    const start = () => {
        active = 0; // such a watch works once
        timer ||= GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, look);
    };
    const rest = () => {
        stop();
        active = idle.add_user_active_watch(() => {
            start();
            look();
        });
    };
    const resting = idle.add_idle_watch(REST_MS, rest);
    idle.get_idletime() > REST_MS ? rest() : start();
    return {remove() {
        stop();
        idle.remove_watch(resting);
    }};
}
