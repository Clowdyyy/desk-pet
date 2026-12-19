// Headless scenario with two monitors: called by voice while the pointer is on the other one, he flies there and the bubble comes along.
// MONITOR='1920x1080 --virtual-monitor 1280x1024' SHELL_SECS=22 tests/shell/run-headless.sh tests/shell/wtest-call.js /tmp/pet
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const check = (name, ok, more = '') => console.log(`wtest: ${ok ? 'PASS' : 'FAIL'} ${name} ${more}`);
const ext = () => Main.extensionManager.lookup('desk-pet@clowdy')?.stateObj;
const pet = () => ext()._pet;
const bubble = () => [...Main.uiGroup.get_children(), ...global.window_group.get_children()].find(a => a.style_class === 'desk-pet-bubble');
const on = a => {
    const x = a.x + a.width / 2, y = a.y + a.height / 2;
    return Main.layoutManager.monitors.findIndex(m => x >= m.x && x < m.x + m.width && y >= m.y && y < m.y + m.height);
};
const other = () => Main.layoutManager.monitors.findIndex((m, i) => i !== Main.layoutManager.primaryIndex);
let ptr, near = 0, seen = 0;
const gap = () => Math.hypot(bubble().x + bubble().width / 2 - pet().anchorPoint()[0], bubble().y + bubble().height - pet().anchorPoint()[1]);
const steps = [
    [2500, () => {
        Main.overview.hide();
        ext()._change({wander: false});
        const m = Main.layoutManager.primaryMonitor;
        pet().moveHome(m.x + 600, m.y + 500);
    }],
    [5000, () => {
        const m = Main.layoutManager.monitors[other()];
        ptr = global.stage.context.get_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        ptr.notify_absolute_motion(GLib.get_monotonic_time(), m.x + 500, m.y + 400);
    }],
    [5600, () => {
        ext()._jarvis._onWake({type: 'wake'});
        check('listens at once', !!bubble());
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
            if (!bubble() || !pet()?.flying)
                return GLib.SOURCE_REMOVE;
            seen++;
            near += gap() < 150;
            return GLib.SOURCE_CONTINUE;
        });
    }],
    [8200, () => {
        check('he is on the monitor with the pointer', on(pet().actor) === other(), on(pet().actor));
        check('the bubble is there too', !!bubble() && on(bubble()) === other(), bubble() ? on(bubble()) : 'none');
        check('right above him', !!bubble() && gap() < 60, bubble() ? Math.round(gap()) : '');
        check('it flew with him', seen > 5 && near === seen, `${near}/${seen}`);
        ext()._jarvis._onWake({type: 'silence'});
    }],
    [15500, () => {
        check('he is back home', on(pet().actor) === Main.layoutManager.primaryIndex);
        check('nothing is left behind', !bubble());
        console.log('wtest: done');
    }],
];
export default class T extends Extension {
    enable() {
        for (const [ms, f] of steps) {
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
                try {
                    f();
                } catch (e) {
                    console.log(`wtest: FAIL ${e}\n${e.stack}`);
                }
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    disable() {}
}
