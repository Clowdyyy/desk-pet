// Pictures for the README: run with tools/pictures.sh. Everything on them is made up.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const OUT = GLib.getenv('WTEST_OUT'), PET_DIR = GLib.getenv('DESK_PET_TEST_DIR'), FAKE = GLib.getenv('DESK_PET_GEMINI_FAKE');
const log = m => console.log('wtest: ' + m);
const ext = () => Main.extensionManager.lookup('desk-pet@clowdy')?.stateObj;
const pet = () => ext()._pet, jar = () => ext()._jarvis;
const ru = () => ext()._settings.lang === 'ru';
const t = () => GLib.get_monotonic_time();
const later = (ms, f) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    f();
    return GLib.SOURCE_REMOVE;
});
const fake = obj => {
    GLib.file_set_contents(FAKE, JSON.stringify(obj));
    GLib.unlink(`${FAKE}.n`);
};
const text = s => ({candidates: [{content: {parts: [{text: s}]}}]});
const call = (name, args) => ({candidates: [{content: {parts: [{functionCall: {name, args}}]}}]});
let ptr, filming = false, frame = 0;
async function shot(name, w, h, dy = 0) { // a part of the screen around him
    const p = pet().actor, x = Math.round(p.x + p.width / 2 - w / 2), y = Math.round(p.y + p.height / 2 - h / 2 + dy);
    const s = Gio.File.new_for_path(`${OUT}/${name}.png`).replace(null, false, Gio.FileCreateFlags.NONE, null);
    await new Shell.Screenshot().screenshot_area(Math.max(0, x), Math.max(0, y), w, h, s);
    s.close(null);
}
async function film() {
    filming = true;
    const t0 = t();
    while (filming) {
        const next = t0 + frame * 40000; // 25 pictures a second are enough
        if (next > t())
            await new Promise(ok => later((next - t()) / 1000, ok));
        const s = Gio.File.new_for_path(`${OUT}/f${String(frame++).padStart(4, '0')}.png`).replace(null, false, Gio.FileCreateFlags.NONE, null);
        await new Shell.Screenshot().screenshot_area(240, 180, 800, 360, s);
        s.close(null);
    }
    GLib.file_set_contents(`${OUT}/fps`, String(frame / ((t() - t0) / 1e6)));
    log(`PASS film ${frame} frames`);
}
const steps = [
    [1500, 'stage', () => {
        Main.overview.hide();
        const bg = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
        bg.set_string('picture-options', 'none');
        bg.set_string('color-shading-type', 'vertical');
        bg.set_string('primary-color', '#2b3050');
        bg.set_string('secondary-color', '#171a2b');
        const dir = `${GLib.get_user_config_dir()}/desk-pet`, now = Math.floor(Date.now() / 1000);
        GLib.mkdir_with_parents(dir, 0o700);
        GLib.file_set_contents(`${dir}/gemini.key`, 'AQ.FAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE\n');
        GLib.file_set_contents(`${PET_DIR}/limits.json`, JSON.stringify({updated: now, detected: {claude: true, codex: true},
            claude: {five_hour: {used: 25, resets_at: now + 7800}, seven_day: {used: 40, resets_at: now + 200000}},
            codex: {five_hour: {used: 62, resets_at: now + 4200}, seven_day: {used: 30, resets_at: now + 300000}}}));
        ext()._change({wander: false, onTop: true, pos: {connector: 'Meta-0', right: 604, top: 420}});
    }],
    [6000, 'ask box', () => {
        jar().open();
        later(700, () => jar()._entry.set_text(ru() ? 'почему небо голубое?' : 'why is the sky blue?'));
        later(1400, () => shot('ask', 520, 260, -30));
    }],
    [8000, 'answer', () => {
        jar()._closeBox(true);
        fake(text(ru() ? 'Воздух рассеивает синий свет сильнее красного, поэтому он летит к нам со всех сторон.'
            : 'Air scatters blue light much more than red, so blue comes to us from every side.'));
        jar()._ask(ru() ? 'почему небо голубое?' : 'why is the sky blue?');
        later(2500, () => shot('answer', 520, 260, -30));
    }],
    [12000, 'confirm', () => {
        const why = ru() ? 'Освобожу место: очищу корзину' : 'I will free some space: empty the trash';
        fake({sequence: [call('run_command', {command: 'gio trash --empty', why}), text('Ok')]});
        jar()._ask(ru() ? 'освободи место на диске' : 'free some disk space');
        later(2500, () => shot('confirm', 520, 300, -50));
    }],
    [15500, 'flame', () => {
        jar()._confirmCard?.get_children()[2].get_children()[0].emit('clicked', 1);
        later(1500, () => {
            const o = ext()._orbs.actors[0], [x, y] = o.get_transformed_position();
            ptr.notify_absolute_motion(t(), x + o.width / 2, y + o.height / 2);
        });
        later(2600, () => shot('flames', 520, 260, -30));
    }],
    [19500, 'menu', () => {
        ptr.notify_absolute_motion(t(), 20, 700);
        later(300, () => ext()._menu.open());
        later(1700, () => shot('menu', 520, 530, -190));
    }],
    [22500, 'film', () => {
        ext()._menu.menu.close();
        pet().flyTo(300, 400, () => {
            ext()._change({trail: true});
            film().catch(e => log('FAIL film ' + e));
            const p = pet();
            later(500, () => ext()._say(ru() ? 'Привет! Я живу на рабочем столе' : 'Hi! I live on your desktop', 1900));
            later(2600, () => p.flyTo(880, 330));
            later(5200, () => ext()._change({hat: 'wizard', tint: 'lavender'}));
            later(6000, () => p.gesture('spin'));
            later(7200, () => ext()._change({shape: 'cat', skin: 'midnight', hat: 'none', neck: 'bell', tint: 'gold'}));
            later(8000, () => ext()._say(ru() ? 'Мяу!' : 'Meow!', 1300));
            later(9600, () => {
                ext()._change({shape: 'ghost', skin: 'classic', neck: 'none', tint: 'blue'});
                p.flyTo(300, 400, () => later(500, () => {
                    filming = false;
                }));
            });
        });
    }],
    [48000, 'done', () => global.context.terminate()],
];

export default class T extends Extension {
    enable() {
        if (global._wtestStarted) // the shell reloads later extensions when one is switched off
            return;
        global._wtestStarted = true;
        ptr = global.stage.context.get_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        for (const [ms, name, f] of steps) {
            later(ms, () => {
                try {
                    f();
                } catch (e) {
                    log(`FAIL ${name}: ${e}\n${e.stack}`);
                }
            });
        }
    }

    disable() {}
}
