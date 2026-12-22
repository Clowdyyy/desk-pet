// Headless: an Uzbek pet. With DESK_PET_SPEECH_MODEL missing he must say how to install the Uzbek voice;
// with the model and DESK_PET_WAKE_SOURCE ("hoy Asmi, oynalarini yig'") he must wake and minimize the windows himself.
// Seed: lang uz, name Асми, wake on, wakeVariants as the ear hears the name.
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const log = m => console.log('wtest: ' + m);
const jar = () => Main.extensionManager.lookup('desk-pet@clowdy')?.stateObj?._jarvis;
const bubbles = () => Main.uiGroup.get_children().concat(global.window_group.get_children())
    .filter(a => a.style_class === 'desk-pet-bubble').map(a => (a._label?.text ?? a.text).replace(/\n/g, ' / ')).join(' | ');
let seen = '', timer = 0;

export default class extends Extension {
    enable() {
        Main.overview.hide();
        let ms = 0;
        timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
            ms += 250;
            const b = bubbles();
            if (b && b !== seen)
                log(`t=${ms} bubble=${b}`);
            seen = b;
            if (ms === 2000)
                log(`wake running=${!!jar()?._wake}`);
            if (ms >= 20000) {
                log('done');
                timer = 0;
                return GLib.SOURCE_REMOVE;
            }
            return GLib.SOURCE_CONTINUE;
        });
    }

    disable() {
        if (timer)
            GLib.source_remove(timer);
    }
}
