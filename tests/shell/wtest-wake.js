// Headless: the wake word. DESK_PET_WAKE_SOURCE plays a recording instead of the microphone:
// quiet, words that sound alike (must not wake him), a simple request, then one for the assistant.
// Needs DESK_PET_WAKE_PY and DESK_PET_SPEECH_MODEL (see install.sh --voice) and a seed with wake on.
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const FAKE = GLib.getenv('DESK_PET_GEMINI_FAKE');
const log = m => console.log('wtest: ' + m);
const ext = () => Main.extensionManager.lookup('desk-pet@clowdy')?.stateObj;
const jar = () => ext()?._jarvis;
const bubbleText = () => Main.uiGroup.get_children().concat(global.window_group.get_children())
    .filter(a => a.style_class === 'desk-pet-bubble').map(a => (a._label?.text ?? a.text).replace(/\n/g, ' / ')).join(' | ');
const steps = [];
const at = (ms, name, f) => steps.push([ms, name, f]);

at(1500, 'init', () => {
    Main.overview.hide();
    const dir = `${GLib.get_user_config_dir()}/desk-pet`;
    GLib.mkdir_with_parents(dir, 0o700);
    GLib.file_set_contents(`${dir}/gemini.key`, 'AQ.FAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE\n');
    GLib.file_set_contents(FAKE, JSON.stringify({sequence: [
        {candidates: [{content: {parts: [{text: 'Расскажи короткую сказку'}]}}]},
        {candidates: [{content: {parts: [{text: 'Жил-был призрак.'}]}}]},
    ]}));
    log(`wake running=${!!jar()._wake}`);
});
for (let ms = 4000; ms <= 34000; ms += 1000)
    at(ms, 'poll', () => {
        const b = bubbleText();
        if (b)
            log(`t=${ms} bubble=${b} busy=${jar()._busy} active=${!!jar()._wakeActive}`);
    });
at(36000, 'requests', () => {
    try {
        log(new TextDecoder().decode(GLib.file_get_contents(`${FAKE}.log`)[1]).trim().replace(/\n/g, ' ;; '));
    } catch (e) {
        log('no requests');
    }
});
at(37000, 'disable', () => {
    Main.extensionManager.disableExtension('desk-pet@clowdy');
    log(`after disable wake=${!!jar()}`);
});
at(38500, 'done', () => global.context.terminate());

export default class T extends Extension {
    enable() {
        if (global._wtestStarted) // the shell reloads later extensions when one is switched off
            return;
        global._wtestStarted = true;
        for (const [ms, name, f] of steps) {
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
                if (name !== 'poll')
                    log('step ' + name);
                try {
                    f();
                } catch (e) {
                    log(`ERR in ${name}: ${e}\n${e.stack}`);
                }
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    disable() {}
}
