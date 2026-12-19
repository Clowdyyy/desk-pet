// Headless scenario for the mini Jarvis (install as wtest@clowdy/extension.js in the test HOME).
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const OUT = GLib.getenv('WTEST_OUT');
const PET_DIR = GLib.getenv('DESK_PET_TEST_DIR');
const log = m => console.log('wtest: ' + m);
const t = () => GLib.get_monotonic_time();
let kbd, ptr;
const steps = [];
const at = (ms, name, f) => steps.push([ms, name, f]);
function shot(name) {
    const s = Gio.File.new_for_path(`${OUT}/${name}`).replace(null, false, Gio.FileCreateFlags.NONE, null);
    new Shell.Screenshot().screenshot(false, s).then(() => s.close(null)).catch(e => log('shot ' + e));
}
const ext = () => Main.extensionManager.lookup('desk-pet@clowdy')?.stateObj;
const jar = () => ext()?._jarvis;
const key = (sym, down) => kbd.notify_keyval(t(), sym, down ? Clutter.KeyState.PRESSED : Clutter.KeyState.RELEASED);
const tap = sym => {
    key(sym, true);
    key(sym, false);
};
const bubbleText = () => Main.uiGroup.get_children().concat(global.window_group.get_children())
    .filter(a => a.style_class === 'desk-pet-bubble').map(a => a._label?.text ?? a.text).join(' | ');
const write = (name, obj) => GLib.file_set_contents(`${PET_DIR}/${name}`, JSON.stringify(obj));
const keyPath = `${GLib.get_user_config_dir()}/desk-pet/gemini.key`;
const typeAndSend = text => {
    jar()._entry.set_text(text);
    tap(Clutter.KEY_Return);
};

at(3000, 'init', () => Main.overview.hide());
function bodyCenter() {
    const b = ext()._pet.body;
    const [x, y] = b.get_transformed_position();
    return [x + b.width / 2, y + b.height / 2];
}
const click = () => {
    ptr.notify_button(t(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    ptr.notify_button(t(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
};
at(3500, 'petting (slow strokes by hand)', () => {
    const [x, y] = bodyCenter();
    const xs = [];
    for (let i = 0; i < 3; i++) // three slow strokes: left -> right -> left, 12 px steps
        for (let k = -2; k <= 2; k++)
            xs.push(x + (i % 2 ? -k : k) * 12);
    xs.forEach((px, i) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 40 + i * 110, () => {
        ptr.notify_absolute_motion(t(), px, y);
        return GLib.SOURCE_REMOVE;
    }));
});
at(5600, 'petting result', () => log(`after petting bubble=${bubbleText()} frame=${ext()._pet._temp}`));
at(6500, 'click opens box', () => {
    const [x, y] = bodyCenter();
    ptr.notify_absolute_motion(t(), x, y);
    click();
});
at(7000, 'double click does not open', () => log(`open 500ms after click=${jar().isOpen}`));
at(7500, 'box shown', () => {
    log(`open=${jar().isOpen} focus=${global.stage.key_focus === jar()._entry?.clutter_text}`);
    shot('j-box.png');
});
at(8000, 'escape closes', () => tap(Clutter.KEY_Escape));
at(8500, 'closed', () => log(`open after esc=${jar().isOpen} grab=${!!jar()._grab}`));
at(9000, 'ask without key', () => {
    jar().open();
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => {
        typeAndSend('расскажи сказку');
        return GLib.SOURCE_REMOVE;
    });
});
at(11500, 'nokey answer', () => {
    log(`bubble=${bubbleText()}`);
    shot('j-nokey.png');
});
at(12500, 'paste bad key', () => {
    St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, 'hello');
    jar().pasteKey((txt, ok) => log(`bad key: ${ok} ${txt}`));
});
at(13000, 'paste good key', () => {
    St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, 'AQ.FAKFAKEFAKEFAKE_FAKE-FAKEFAKEFAKEFAKE1');
    jar().pasteKey((txt, ok) => {
        log(`good key: ${ok} ${txt}`);
        if (ok === null)
            return;
        const mode = Gio.File.new_for_path(keyPath).query_info('unix::mode', 0, null).get_attribute_uint32('unix::mode') & 0o777;
        log(`key mode=${mode.toString(8)}`);
        St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD, (c, t2) => log(`clipboard after=${JSON.stringify(t2)}`));
    });
});
at(14000, 'ask with actions', () => {
    write('fake.json', {candidates: [{content: {parts: [
        {text: 'Готово, напомню про чай через минуту!'},
        {functionCall: {name: 'set_reminder', args: {minutes: 1, text: 'Попей чай'}}},
        {functionCall: {name: 'do_not_disturb', args: {on: true}}},
        {functionCall: {name: 'open_url', args: {url: 'file:///etc/passwd'}}},
    ]}}]});
    jar().open();
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => {
        typeAndSend('напомни через минуту попить чай и не беспокоить');
        return GLib.SOURCE_REMOVE;
    });
});
at(14800, 'thinking', () => {
    log(`thinking bubble=${bubbleText()} busy=${jar()._busy}`);
    shot('j-thinking.png');
});
at(17500, 'answer', () => {
    const s = ext()._settings;
    log(`bubble=${bubbleText()}`);
    log(`reminders=${JSON.stringify(s.reminders.map(r => r.text))} banners=${new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'}).get_boolean('show-banners')}`);
    log(`history=${jar()._hist.turns.length}`);
    shot('j-answer.png');
});
at(18500, 'long answer + covered pet', () => {
    write('fake.json', {candidates: [{content: {parts: [{text: 'Это длинный ответ. '.repeat(18).trim()}]}}]});
    GLib.spawn_command_line_async(`gjs ${GLib.getenv('COVER_JS')}`);
});
at(21500, 'ask while covered', () => {
    log(`covered=${ext()._covered}`);
    jar().open();
});
at(24000, 'box over windows', () => {
    log(`open=${jar().isOpen} petParent=${ext()._pet.actor.get_parent() === global.window_group ? 'window_group' : 'chrome'}`);
    typeAndSend('расскажи что-нибудь подлиннее');
});
at(27000, 'long answer shown', () => {
    const b = Main.uiGroup.get_children().concat(global.window_group.get_children()).find(a => a.style_class === 'desk-pet-bubble');
    log(`long bubble w=${b?.width} h=${b?.height}`);
    shot('j-long.png');
});
at(31500, 'click outside closes', () => {
    jar().open();
});
at(34000, 'click', () => {
    ptr.notify_absolute_motion(t(), 300, 300);
    ptr.notify_button(t(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    ptr.notify_button(t(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
});
at(34500, 'after click', () => log(`open after click=${jar().isOpen}`));
at(47500, 'home again', () => {
    const p = ext()._pet;
    log(`petParent=${p.actor.get_parent() === global.window_group ? 'window_group' : 'chrome'} pos=${p.actor.x},${p.actor.y} home=${p.homeXY()}`);
});
at(49000, 'commands about himself', () => {
    write('fake.json', {candidates: [{content: {parts: [
        {functionCall: {name: 'move_pet', args: {place: 'top_left'}}},
        {functionCall: {name: 'pet_setting', args: {name: 'wander', on: false}}},
        {functionCall: {name: 'set_look', args: {part: 'glow', value: 'pink'}}},
    ]}}]});
    jar().open();
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2200, () => { // he flies over the window first
        typeAndSend('переместись в левый верхний угол, не летай и стань розовым');
        return GLib.SOURCE_REMOVE;
    });
});
at(55500, 'moved', () => {
    const p = ext()._pet, s = ext()._settings;
    log(`bubble=${bubbleText()}`);
    log(`pos=${p.actor.x},${p.actor.y} home=${p.homeXY()} saved=${JSON.stringify(s.pos)} wander=${s.wander} tint=${s.tint}`);
    shot('j-moved.png');
});
at(75500, 'reminder fired', () => {
    log(`bubble=${bubbleText()} reminders left=${ext()._settings.reminders.length}`);
    shot('j-reminder.png');
});
at(77500, 'disable', () => Main.extensionManager.disableExtension('desk-pet@clowdy'));
at(79000, 'done', () => global.context.terminate());

export default class T extends Extension {
    enable() {
        if (global._wtestStarted) // the shell reloads later extensions when one is switched off
            return;
        global._wtestStarted = true;
        const seat = global.stage.context.get_backend().get_default_seat();
        kbd = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        ptr = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        for (const [ms, name, f] of steps) {
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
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
