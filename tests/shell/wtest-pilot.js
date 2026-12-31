// Headless: the autopilot's frame and cards. Parts: frame, countdown (cancel, now, silence), yes-card (yes, no, silence), stop.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const log = m => console.log('wtest: ' + m);
const PET = `${GLib.getenv('XDG_DATA_HOME')}/gnome-shell/extensions/desk-pet@clowdy`;
const sleep = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => r() ?? GLib.SOURCE_REMOVE));
const check = (name, good, more = '') => log(`${good ? 'PASS' : 'FAIL'} ${name}${more ? ` (${more})` : ''}`);
let timer = 0;

async function main() {
    const {Pilot} = await import(`file://${PET}/pilot.js`);
    const UI = await import(`file://${PET}/pilotui.js`);
    const p = new Pilot({dir: PET, pet: () => null, open: (t, d) => d('ok'), say: () => {}, color: () => '#7ec8ff'});
    p._view = {elements: [], window: [100, 100, 800, 600], scale: 1, win: null, names: ''};
    const target = {id: 3, role: 'button', name: 'Отправить', box: [10, 20, 100, 40]};

    // frame: around the element, caption under it, clicks pass through
    await new Promise(r => p.point(target, 'Нажми «Отправить»', 'guide', r));
    await sleep(150); // one frame drawn: the allocation is real
    const f = UI.currentFrame();
    const [x, y] = f?.get_transformed_position() ?? [], [w, h] = f?.get_transformed_size() ?? [];
    const pad = UI.FRAME_PAD;
    check('frame on the target', f && x === 110 - pad && y === 120 - pad && w === 100 + 2 * pad && h === 40 + 2 * pad, `${x},${y} ${w}x${h}`);
    check('frame lets clicks through', f && !f.reactive);
    check('frame caption', UI.currentCaption()?.text === 'Нажми «Отправить»');

    const ask = (kind, seconds) => new Promise(r => p.confirm(kind, 'Отправлю Азизу: «встреча отменена»', seconds, r));
    const press = async (which, after = 300) => {
        await sleep(after);
        const b = UI.currentCard()?.buttons?.[which];
        b?.emit('clicked', 1);
        return !!b;
    };
    let t0 = GLib.get_monotonic_time(), pr = ask('countdown', 2);
    check('countdown untouched goes on', await pr === 'ok', `${Math.round((GLib.get_monotonic_time() - t0) / 1e5) / 10} s`);
    check('countdown card closed', !UI.currentCard());
    pr = ask('countdown', 5);
    const counts = UI.currentCard()?.counter?.text;
    await press('cancel');
    check('countdown cancel', await pr === 'no', `shown «${counts}»`);
    pr = ask('countdown', 5);
    t0 = GLib.get_monotonic_time();
    await press('now');
    check('countdown now', await pr === 'ok' && GLib.get_monotonic_time() - t0 < 1e6);
    pr = ask('yes', 0);
    const labels = Object.values(UI.currentCard()?.buttons ?? {}).map(b => b.label).join('/');
    await press('yes');
    check('yes-card yes', await pr === 'ok', labels);
    pr = ask('yes', 0);
    await press('no');
    check('yes-card no', await pr === 'no');
    pr = new Promise(r => UI.showCard({kind: 'yes', text: 'x', wait: 600}, r));
    check('yes-card silence is no', await pr === 'no');
    pr = ask('countdown', 5);
    await sleep(300);
    p.stop('user');
    check('stop closes the card', await pr === 'stopped' && !UI.currentCard());
    p.destroy();
    check('frame gone after the task', !UI.currentFrame());
    await stops(Pilot, UI);
}

// the user's own mouse and keyboard: devices of their own, not the pilot's
const seat = () => global.stage.context.get_backend().get_default_seat();
let userPtr = null, userKbd = null;
function userMove(x, y) {
    userPtr.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
}
function userKey(keyval) {
    const t = GLib.get_monotonic_time();
    userKbd.notify_keyval(t, keyval, Clutter.KeyState.PRESSED);
    userKbd.notify_keyval(t + 1000, keyval, Clutter.KeyState.RELEASED);
}

async function stops(Pilot, UI) {
    userPtr = seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    userKbd = seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    await sleep(300); // new devices lose their first events
    userMove(500, 500);
    let heard = null;
    const make = () => new Pilot({dir: PET, pet: () => null, open: (t, d) => d('ok'), say: () => {}, stopped: r => heard ??= r});
    const startsAt = async () => {
        userMove(500, 500);
        await sleep(100);
        const p = make();
        await sleep(150);
        return p;
    };

    let p = await startsAt();
    check('he starts not stopped', !p.stopped);
    for (let i = 1; i <= 10; i++) { // the user's hand wanders on the mouse
        userMove(500 + i * 30, 500 + i * 7);
        await sleep(60);
    }
    await sleep(300);
    check('moving the mouse does not stop him', !p.stopped, `${p.stopped}`);
    userMove(840, 580);
    userPtr.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    const t0 = GLib.get_monotonic_time();
    while (!p.stopped && GLib.get_monotonic_time() - t0 < 1e6)
        await sleep(10);
    userPtr.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    check('a click while moving stops him', p.stopped === 'click', `${p.stopped}, ${Math.round((GLib.get_monotonic_time() - t0) / 1000)} ms`);
    check('the stop is told at once, not at his next step', heard === 'click', `${heard}`);
    const after = await new Promise(r => p.act({cmd: 'key', keys: 'ctrl+a'}, null, r));
    check('nothing after the click', after === 'stopped');
    p.destroy();

    p = await startsAt();
    userKey(Clutter.KEY_Escape);
    await sleep(300);
    check('one Esc of the user stops him too: it is the keyboard taken', p.stopped === 'keys', `${p.stopped}`);
    p.destroy();

    p = await startsAt();
    p._idle = null; // where the system's idle time cannot be read, Esc twice is what stops him
    userKey(Clutter.KEY_Escape);
    await sleep(300);
    check('one Esc does not stop', !p.stopped);
    await sleep(1200);
    userKey(Clutter.KEY_Escape);
    await sleep(300);
    check('two Esc far apart do not stop', !p.stopped);
    userKey(Clutter.KEY_Escape);
    await sleep(150);
    check('two Esc within a second stop', p.stopped === 'esc');
    p.destroy();

    p = await startsAt();
    await new Promise(r => p.act({cmd: 'key', keys: 'Escape'}, null, r));
    await new Promise(r => p.act({cmd: 'key', keys: 'Escape'}, null, r));
    await sleep(200);
    check('his own Esc does not stop him', !p.stopped);
    p.destroy();

    // a countdown: touching the mouse holds it, nothing is sent by itself
    p = await startsAt();
    let answer = null;
    p.confirm('countdown', 'Отправлю Азизу: «встреча отменена»', 2, r => answer = r);
    await sleep(400);
    userMove(900, 300);
    await sleep(2600);
    check('countdown is cancelled by the mouse', answer === null && !!UI.currentCard(), `answer ${answer}, shown «${UI.currentCard()?.counter?.text}»`);
    check('the mouse on a card does not stop him', !p.stopped);
    UI.currentCard()?.buttons?.cancel?.emit('clicked', 1);
    await sleep(200);
    check('held countdown answers with its buttons', answer === 'no');
    p.destroy();

    // one Esc on a card means no; the user's keyboard or a click without moving stops him; a hint with no element waits for the user's hand
    p = await startsAt();
    answer = null;
    p.confirm('countdown', 'Отправлю Азизу: «встреча отменена»', 5, r => answer = r);
    await sleep(400);
    userKey(Clutter.KEY_Escape);
    await sleep(200);
    check('one Esc on a countdown is no', answer === 'no' && !UI.currentCard(), `${answer}`);
    p.destroy();
    p = await startsAt();
    await sleep(300);
    userKey(Clutter.KEY_a);
    await sleep(200);
    check('the user typing stops him', p.stopped === 'keys', `${p.stopped}`);
    p.destroy();
    p = await startsAt();
    await sleep(300);
    userPtr.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    userPtr.notify_button(GLib.get_monotonic_time() + 1000, Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
    await sleep(200);
    check('a click without moving stops him', p.stopped === 'keys', `${p.stopped}`);
    p.destroy();
    p = await startsAt();
    await new Promise(r => p.point(null, 'Открой Телеграм', 'guide', r));
    userMove(800, 300);
    await sleep(300);
    check('a hint with no element: the user\'s hand does not stop him', !p.stopped, `${p.stopped}`);
    p.destroy();
}

export default class extends Extension {
    enable() {
        timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 4000, () => {
            timer = 0;
            main().catch(e => log(`FAIL pilot ui: ${e.message} ${e.stack}`)).finally(() => log('done'));
            return GLib.SOURCE_REMOVE;
        });
    }

    disable() {
        if (timer)
            GLib.source_remove(timer);
    }
}
