// ~/.config/desk-pet.json
import GLib from 'gi://GLib';

export const SETTINGS_PATH = GLib.build_filenamev([GLib.get_user_config_dir(), 'desk-pet.json']);
export const TINTS = ['blue', 'mint', 'lavender', 'pink', 'gold'];
const DEFAULTS = {pos: null, tint: 'blue', name: 'Бу', orbs: true, breakReminder: true, nightReminder: true, onTop: false, wander: true, mailNotify: true, appNotify: true, lastMailUid: null, mealReminder: true, waterReminder: true, eyesReminder: true, hiddenUntil: null, reminders: [], wake: true};

export function load() {
    let s = {};
    try {
        const [ok, bytes] = GLib.file_get_contents(SETTINGS_PATH);
        if (ok)
            s = JSON.parse(new TextDecoder().decode(bytes)) ?? {};
    } catch (e) {}
    const out = {...DEFAULTS, ...(typeof s === 'object' ? s : {})};
    if (!TINTS.includes(out.tint))
        out.tint = 'blue';
    // a stray bracket or dot around the name ("Асми)") would break the wake word
    out.name = typeof out.name === 'string' ? out.name.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, '') : '';
    if (!out.name)
        out.name = 'Бу';
    return out;
}

export function save(s) {
    try {
        GLib.file_set_contents(SETTINGS_PATH, JSON.stringify(s, null, 1));
    } catch (e) {
        console.warn(`desk-pet: cannot save settings: ${e.message}`);
    }
}
