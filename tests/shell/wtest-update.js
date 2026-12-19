// Headless scenario: he flies up with the news; the first try is refused (a damaged file), the second one works without logging out.
// PREPARE=tests/shell/update-server.py SHELL_SECS=45 tests/shell/run-headless.sh tests/shell/wtest-update.js /tmp/pet
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const OUT = GLib.getenv('WTEST_OUT');
const check = (name, ok, more = '') => console.log(`wtest: ${ok ? 'PASS' : 'FAIL'} ${name} ${more}`);
const rec = () => Main.extensionManager.lookup('desk-pet@clowdy');
const ext = () => rec()?.stateObj;
const card = () => ext()._updates?._card;
const bubble = () => [...Main.uiGroup.get_children(), ...global.window_group.get_children()].find(a => a.style_class === 'desk-pet-bubble');
const wait = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    r();
    return GLib.SOURCE_REMOVE;
}));
async function until(f, ms) {
    for (let t = 0; t < ms; t += 50) {
        if (f())
            return true;
        await wait(50);
    }
    return false;
}
async function shot(name) {
    const s = Gio.File.new_for_path(`${OUT}/${name}.png`).replace(null, false, Gio.FileCreateFlags.NONE, null);
    const p = ext()._pet.actor, x = Math.max(0, p.x - 260), y = Math.max(0, p.y - 260);
    await new Shell.Screenshot().screenshot_area(x, y, 600, 420, s);
    s.close(null);
}
const all = (a, f, out = []) => {
    if (f(a))
        out.push(a);
    a.get_children().forEach(c => all(c, f, out));
    return out;
};
const button = text => all(card(), a => a.label === text)[0];
let ptr, started = false;
const now = () => GLib.get_monotonic_time();
async function click(a) {
    const [x, y] = a.get_transformed_position();
    ptr.notify_absolute_motion(now(), x + a.width / 2, y + a.height / 2);
    await wait(100);
    await until(() => a.hover, 2000); // a slow computer sees the pointer later
    ptr.notify_button(now(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    ptr.notify_button(now(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
}

async function go() {
    await wait(2500);
    Main.overview.hide();
    await until(() => !Main.overview.visible && !Main.layoutManager._startingUp, 15000);
    ptr = global.stage.context.get_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    ptr.notify_absolute_motion(now(), 400, 500);
    ext()._change({wander: false});
    await wait(1500);
    const old = ext(), home = old._pet.homeXY();
    await until(() => !old._updates._on.busy(), 15000); // otherwise he rightly waits with the news
    check('has nothing else to do', !old._updates._on.busy(), bubble()?._label?.text);
    old._updates.check(false); // as by itself, after a minute
    check('offers the new version', await until(card, 8000));
    const [ax, ay] = old._pet.anchorPoint();
    check('close to the pointer', Math.hypot(ax - 400, ay - 500) < 300, `${Math.round(ax)},${Math.round(ay)} the pointer ${global.get_pointer().slice(0, 2)}`);
    await wait(600);
    await shot('u-offer');

    ptr.notify_absolute_motion(now(), 800, 40);
    old._updates.close();
    old._pet.flyTo(700, 40, null, true);
    await wait(2500);
    old._updates._showOffer();
    await wait(600);
    const c = card(), feet = old._pet.actor.y + old._pet.size;
    check('near the top the card is below him', c.y >= feet - 2 && c.y < feet + 40, `${c.y} ${feet}`);
    await shot('u-top');
    const news = old._updates.news;
    old._updates.news = {...news, notes: 'New: at the first start he flies in, says hello and helps you set him up: a name, a look, a key for the AI, the voice.'};
    old._updates._showOffer();
    await wait(600);
    check('long notes wrap, the card stays narrow', card().width <= 360 && card().height > c.height - 60, `${card().width}x${card().height}`);
    await shot('u-long');
    old._updates.news = news;
    old._updates._showOffer();
    await wait(400);

    await click(button('Later'));
    check('"Later" closes it for a day', await until(() => !card(), 1000) && ext()._settings.updateLater > Date.now() + 23 * 3600e3);
    check('and he goes home', await until(() => Math.hypot(ext()._pet.actor.x - home[0], ext()._pet.actor.y - home[1]) < 3, 5000));

    ext()._updates.ask(); // from the menu
    check('the menu brings it back', await until(card, 5000));
    await wait(500);
    await click(button('Update'));
    check('a damaged file is refused', await until(() => bubble(), 8000) && !card() && ext() === old && rec().metadata['version-name'] !== '9.9.9', bubble()?._label.text);

    await wait(500);
    ext()._updates.ask();
    check('asks again', await until(card, 8000));
    await wait(500);
    await click(button('Update'));
    await until(() => all(card() ?? Main.uiGroup, a => a.style_class === 'desk-pet-bar-fill' && a.width > 100).length, 5000);
    await shot('u-bar');
    check('becomes the new one without logging out', await until(() => ext() !== old, 10000));
    check('the new code runs', globalThis.deskPetNew === '9.9.9' && rec().metadata['version-name'] === '9.9.9' && ext()._updates.version === '9.9.9');
    check('the old one is gone', !old._pet && !old._settings && all(global.stage, a => a === ext()._pet.actor).length === 1);
    check('says so', await until(() => /9\.9\.9/.test(bubble()?._label.text), 4000), bubble()?._label.text);
    check('with the new style', bubble()?.get_theme_node().get_border_radius(0) === 9);
    await wait(300);
    await shot('u-new');
    check('keeps the settings', ext()._settings.wander === false && ext()._settings.lastVersion === '9.9.9');
    check('no links are left', !new TextDecoder().decode(GLib.spawn_command_line_sync(`ls ${GLib.get_user_runtime_dir()}`)[1]).includes('desk-pet-'));
    ext()._updates.ask();
    check('nothing newer now', await until(() => /newest/.test(bubble()?._label.text), 5000));
    Main.extensionManager.disableExtension('desk-pet@clowdy');
    check('can be switched off', await until(() => !ext()._pet, 3000));
    Main.extensionManager.enableExtension('desk-pet@clowdy');
    check('and on', await until(() => ext()._pet, 3000) && globalThis.deskPetNew === '9.9.9');
    console.log('wtest: done');
}
export default class T extends Extension {
    enable() {
        if (started) // switching the pet off and on does the same to this one
            return;
        started = true;
        go().catch(e => console.log(`wtest: FAIL ${e}\n${e.stack}`));
    }

    disable() {}
}
