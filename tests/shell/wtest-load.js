// How much work the pet gives the shell: processor time and drawn frames, 7 seconds for each way of hovering.
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const ext = () => Main.extensionManager.lookup('desk-pet@clowdy')?.stateObj;
const cpu = () => {
    const f = new TextDecoder().decode(GLib.file_get_contents('/proc/self/stat')[1]).split(') ')[1].split(' ');
    return (Number(f[11]) + Number(f[12])) * 10; // ms
};
let frames = 0;
const later = (ms, f) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    f();
    return GLib.SOURCE_REMOVE;
});
function measure(list) {
    if (!list.length)
        return global.context.terminate();
    const [name, set] = list[0];
    set();
    return later(1000, () => {
        const c = cpu(), f = frames;
        later(7000, () => {
            console.log(`wtest: LOAD ${name}: ${((cpu() - c) / 70).toFixed(1)}% of a core, ${((frames - f) / 7).toFixed(0)} frames/s`);
            measure(list.slice(1));
        });
    });
}

export default class T extends Extension {
    enable() {
        if (global._wtestStarted) // the shell reloads later extensions when one is switched off
            return;
        global._wtestStarted = true;
        global.stage.connect('after-paint', () => frames++);
        const bob = v => () => ext()._change({bob: v, wander: false, liveliness: 'calm'});
        later(4000, () => {
            Main.overview.hide();
            later(1000, () => measure([['off', bob('off')], ['smooth', bob('smooth')], ['eco', bob('eco')],
                ['without the pet', () => Main.extensionManager.disableExtension('desk-pet@clowdy')]]));
        });
    }

    disable() {}
}
