// Headless scenario: opens the real settings window, goes through its pages and clicks in it.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const OUT = GLib.getenv('WTEST_OUT');
const log = m => console.log('wtest: ' + m);
const ext = () => Main.extensionManager.lookup('desk-pet@clowdy')?.stateObj;
const win = () => global.get_window_actors().map(a => a.meta_window).find(w => /ghostling|призрачок|arvohcha/i.test(w.title ?? ''));
const t = () => GLib.get_monotonic_time();
let ptr;
function shot(name) {
    const w = win()?.get_frame_rect(), s = Gio.File.new_for_path(`${OUT}/${name}`).replace(null, false, Gio.FileCreateFlags.NONE, null);
    if (!w)
        return log(`FAIL no window for ${name}`);
    new Shell.Screenshot().screenshot_area(w.x, w.y, w.width, w.height, s).then(() => s.close(null)).catch(e => log('shot ' + e));
}
function click(fx, fy) { // place inside the window, pixels from its left top corner (negative: from the right, bottom)
    const w = win().get_frame_rect();
    ptr.notify_absolute_motion(t(), w.x + (fx < 0 ? w.width + fx : fx), w.y + (fy < 0 ? w.height + fy : fy));
    ptr.notify_button(t(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    ptr.notify_button(t(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
}
const later = (ms, f) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    try {
        f();
    } catch (e) {
        log(`FAIL ${e}\n${e.stack}`);
    }
    return GLib.SOURCE_REMOVE;
});
let tries = 0;
function waitForWindow() {
    if (!win() && ++tries < 40)
        return later(500, waitForWindow);
    const w = win()?.get_frame_rect(), before = JSON.stringify(ext()._settings);
    log(`${w ? 'PASS' : 'FAIL'} window ${w?.width}x${w?.height} of ${win()?.get_wm_class()}`);
    later(1500, () => shot('p-look.png'));
    later(2500, () => click(300, 300)); // "Surprise me"
    later(4000, () => {
        log(`${JSON.stringify(ext()._settings) !== before ? 'PASS' : 'FAIL'} the pet took the new look at once`);
        shot('p-surprise.png');
    });
    later(4600, () => click(592, 22)); // "Assistant"
    later(5600, () => shot('p-assistant.png'));
    later(6000, () => ext()._change({ai: 'claude'}));
    later(7200, () => shot('p-claude.png'));
    return later(8000, () => global.context.terminate());
}

export default class T extends Extension {
    enable() {
        if (global._wtestStarted) // the shell reloads later extensions when one is switched off
            return;
        global._wtestStarted = true;
        ptr = global.stage.context.get_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        later(2500, () => {
            Main.overview.hide();
            ext()._openSettings();
            waitForWindow();
        });
    }

    disable() {}
}
