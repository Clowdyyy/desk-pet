// Headless scenario: the very first start. He waits for the desktop, flies in, asks his four questions and goes home.
// FRESH=1 SHELL_SECS=60 tests/shell/run-headless.sh tests/shell/wtest-meet.js /tmp/pet
// The same with the voice: DESK_PET_WAKE_PY=$PWD/tests/shell/fake-ear.py in front of it
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const OUT = GLib.getenv('WTEST_OUT');
const check = (name, ok, more = '') => console.log(`wtest: ${ok ? 'PASS' : 'FAIL'} ${name} ${more}`);
const ext = () => Main.extensionManager.lookup('desk-pet@clowdy')?.stateObj;
const meet = () => ext()._meeting;
const at = () => meet()._at;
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
    await wait(350);
    const s = Gio.File.new_for_path(`${OUT}/${name}.png`).replace(null, false, Gio.FileCreateFlags.NONE, null);
    const p = ext()._pet.actor, x = Math.max(0, p.x - 220), y = Math.max(0, p.y - 230);
    await new Shell.Screenshot().screenshot_area(x, y, 520, 330, s);
    s.close(null);
}
const all = (a, f, out = []) => {
    if (a && f(a))
        out.push(a);
    a?.get_children().forEach(c => all(c, f, out));
    return out;
};
const button = text => all(meet()._card, a => a instanceof St.Button && a.label === text)[0];
const texts = () => all(meet()._card, a => a instanceof St.Label).map(a => a.text).join(' | ');
const inside = () => {
    const c = meet()._card, m = Main.layoutManager.primaryMonitor;
    return all(c, a => a instanceof St.Button || a instanceof St.Label).every(a => {
        const [x, y] = a.get_transformed_position();
        return x >= c.x && x + a.width <= c.x + c.width + 1 && y + a.height <= c.y + c.height + 1 && c.x >= m.x && c.y >= 0;
    });
};
const now = () => GLib.get_monotonic_time();
let ptr, kbd, started = false;
async function clickAt(x, y) {
    ptr.notify_absolute_motion(now(), x, y);
    await wait(80);
    ptr.notify_button(now(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    ptr.notify_button(now(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    await wait(80);
}
async function click(a) {
    await wait(120); // a new card finds its place
    if (!a)
        return check('the button is there', false, texts());
    const [x, y] = a.get_transformed_position();
    ptr.notify_absolute_motion(now(), x + a.width / 2, y + a.height / 2);
    await until(() => !a.track_hover || a.hover, 2000); // a slow computer sees the pointer later
    await clickAt(x + a.width / 2, y + a.height / 2);
}
async function type(...keys) {
    for (const k of keys) {
        kbd.notify_keyval(now(), k, Clutter.KeyState.PRESSED);
        kbd.notify_keyval(now(), k, Clutter.KeyState.RELEASED);
        await wait(40);
    }
}
const atHome = () => {
    const [x, y] = ext()._pet.homeXY(), p = ext()._pet.actor;
    return Math.hypot(p.x - x, p.y - y) < 3;
};

async function go() {
    const seat = global.stage.context.get_backend().get_default_seat();
    ptr = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    kbd = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    await until(() => ext()?._meeting, 5000);
    await until(() => {
        Main.overview.show(); // as GNOME does after a login
        return Main.overview.visible;
    }, 5000);
    await wait(3500);
    check('waits while the overview is open', at() === 'wait' && !ext()._pet.actor.visible && !ext()._settings.lastVersion, `${at()}`);
    Main.overview.hide();
    check('then flies in from the edge', await until(() => at() === 'fly' && ext()._pet.actor.x < 100, 6000), `${ext()._pet.actor.x}`);
    check('with sparks', await until(() => ext()._pet._sparks > 0, 1500));
    check('says hello in the middle', await until(() => at() === 'hi', 7000) && Math.abs(ext()._pet.actor.x + ext()._pet.size / 2 - 960) < 3, texts());
    const held = Main.modalCount; // the overview of a slow computer may still hold the keyboard itself
    console.log(`wtest: modal before him ${held} by ${global.stage.get_grab_actor()}, overview ${Main.overview.visible} ${Main.overview.animationInProgress}`);
    check('once only', !!ext()._settings.lastVersion);
    await wait(120);
    check('it fits', inside());
    await shot('m1-hi');

    ext()._onNotification({title: 'Chat'}, {});
    check('the news waits', !bubble());
    ext()._jarvis.open();
    check('a click does not cover the card', !ext()._jarvis._box && at() === 'hi');

    await click(button('Let’s go'));
    check('1: the name', at() === 'name' && /1\/4/.test(texts()), texts());
    check('the keyboard is left alone', !meet()._grab);
    await shot('m2-name');
    await click(meet()._entry);
    check('a click on the line brings it', !!meet()._grab);
    await clickAt(100, 900);
    check('a click elsewhere gives it back', !meet()._grab && at() === 'name');
    await click(meet()._entry);
    await type(Clutter.KEY_C, Clutter.KEY_a, Clutter.KEY_s, Clutter.KEY_p, Clutter.KEY_Return);
    check('a new name', await until(() => ext()._settings.name.toLowerCase() === 'casp' && Main.modalCount <= held && !meet()._grab, 3000), `${ext()._settings.name} ${Main.modalCount} ${global.stage.get_grab_actor()}`);

    check('2: the look', at() === 'look', texts());
    const was = JSON.stringify(ext()._pet._look);
    await click(button('Surprise me'));
    await click(button('Surprise me'));
    check('a surprise', JSON.stringify(ext()._pet._look) !== was && at() === 'look');
    await wait(120);
    check('it fits', inside());
    await shot('m3-look');
    await click(button('As before'));
    check('as before', JSON.stringify(ext()._pet._look) === was);
    await click(button('Next'));

    check('3: the key', at() === 'mind', texts());
    await shot('m4-mind');
    St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, 'hello');
    await wait(100);
    await click(button('Paste the key'));
    check('not a key: says so and stays', await until(() => !/Google Gemini page/.test(texts()), 2000) && at() === 'mind' && inside(), texts());
    await shot('m5-nokey');
    await click(button('Skip'));

    if (ext()._jarvis.canHear) {
        check('4: the voice', at() === 'voice' && /Hey, /.test(texts()) && !ext()._settings.wake, texts());
        await shot('m6-voice');
        await click(button('Switch on'));
        check('switches it on and teaches the name', ext()._settings.wake && await until(() => /4 times/.test(bubble()?._label.text), 1500), bubble()?._label.text);
        check('learned', await until(() => /Got it/.test(bubble()?._label.text), 4000) && ext()._settings.wakeVariants.length === 4, ext()._settings.wakeVariants.join());
        check('then the last card', await until(() => at() === 'tips', 4000) && !bubble());
    } else {
        check('4: the voice, how to install it', at() === 'voice' && /install\.sh --voice/.test(texts()) && inside(), texts());
        await shot('m6-voice');
        await click(button('Next'));
    }
    check('the end', at() === 'tips', texts());
    await shot('m7-tips');
    await click(button('Got it'));
    check('goes home', !meet().isOpen && await until(atHome, 6000));
    check('nothing is left', await until(() => !all(Main.uiGroup, a => a.style_class === 'desk-pet-close').length && Main.modalCount <= held && !ext()._pet.sparkle, 3000), `${Main.modalCount}`);

    ext()._menu._on.meet();
    check('again from the menu', await until(() => at() === 'hi', 9000) && ext()._settings.name.toLowerCase() === 'casp');
    await click(button('Later'));
    check('"Later" ends it', !meet().isOpen && /right-click/.test(bubble()?._label.text), bubble()?._label.text);
    check('and he goes home', await until(atHome, 12000));
    ext()._menu._on.meet();
    await wait(400);
    ext()._change({size: 'large'}); // a new body in the middle of it
    await wait(400);
    check('a new size ends it cleanly', !meet().isOpen && ext()._pet.actor.visible);
    ext()._menu._on.meet();
    await until(() => at() === 'hi', 9000);
    ext()._hideUntilTomorrow();
    check('hiding him too', !meet().isOpen && !ext()._pet);
    ext()._change({hiddenUntil: null});
    await wait(600);
    check('back without a second hello', !!ext()._pet && !meet().isOpen);
    console.log('wtest: done');
    global.context.terminate();
}
export default class T extends Extension {
    enable() {
        if (started)
            return;
        started = true;
        go().catch(e => console.log(`wtest: FAIL ${e}\n${e.stack}`));
    }

    disable() {}
}
