// Headless, end to end: «напиши Азизу что встреча отменена» typed to him -> the assistant (a fake AI answers do_on_screen)
// -> desk_pet_pilot.py with a scripted model (DESK_PET_PILOT_SCRIPT) -> his hands on a real GTK window.
// Then the same task in Guide mode (frames, nothing pressed, stopped by Esc twice) and in Preview (the plan, "no" -> nothing).
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const log = m => console.log('wtest: ' + m);
const DIR = GLib.path_get_dirname(GLib.getenv('COVER_JS'));
const OUT = GLib.getenv('WTEST_OUT');
const FAKE = GLib.getenv('DESK_PET_GEMINI_FAKE');
const PET = `${GLib.getenv('XDG_DATA_HOME')}/gnome-shell/extensions/desk-pet@clowdy`;
const TASK = 'напиши Азизу что встреча отменена';
const SCRIPT = 'click 1\ntype 4 "встреча отменена"\nclick 5\ndone "Отправил Азизу"\n';
const sleep = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => r() ?? GLib.SOURCE_REMOVE));
const check = (name, good, more = '') => log(`${good ? 'PASS' : 'FAIL'} ${name}${more ? ` (${more})` : ''}`);
const ext = () => Main.extensionManager.lookup('desk-pet@clowdy')?.stateObj;
const jar = () => ext()?._jarvis;
const events = () => {
    try {
        return new TextDecoder().decode(GLib.file_get_contents(`${OUT}/pilot.log`)[1]).trim().split('\n').filter(Boolean).map(l => JSON.parse(l));
    } catch (e) {
        return [];
    }
};
const bubbleText = () => Main.uiGroup.get_children().concat(global.window_group.get_children())
    .filter(a => a.style_class === 'desk-pet-bubble').map(a => (a._label?.text ?? a.text).replace(/\n/g, ' / ')).join(' | ');
let kbd = null, timer = 0;
const key = k => {
    const t = GLib.get_monotonic_time();
    kbd.notify_keyval(t, k, Clutter.KeyState.PRESSED);
    kbd.notify_keyval(t + 1000, k, Clutter.KeyState.RELEASED);
};
async function until(cond, ms) {
    const end = GLib.get_monotonic_time() + ms * 1000;
    while (!cond() && GLib.get_monotonic_time() < end)
        await sleep(50);
    return cond();
}

async function ask(win, hands) {
    const s = ext()._settings;
    s.autopilot = true; // straight into the object: the switch's own question about reading is not this test
    s.hands = hands;
    GLib.file_set_contents(`${OUT}/script.txt`, SCRIPT);
    GLib.setenv('DESK_PET_PILOT_SCRIPT', `${OUT}/script.txt`, true);
    GLib.file_set_contents(FAKE, JSON.stringify({candidates: [{content: {parts: [{functionCall: {name: 'do_on_screen', args: {task: TASK}}}]}}]}));
    GLib.unlink(`${FAKE}.n`);
    Main.activateWindow(win);
    await sleep(300);
    jar().open();
    await sleep(400);
    jar()._entry.set_text(TASK);
    const t0 = GLib.get_monotonic_time();
    key(Clutter.KEY_Return);
    return t0;
}

async function main() {
    const UI = await import(`file://${PET}/pilotui.js`);
    const win = global.display.list_all_windows().find(w => w.get_title() === 'Pilot test');
    if (!win)
        return log('FAIL run: no test window');
    const conf = `${GLib.get_user_config_dir()}/desk-pet`;
    GLib.mkdir_with_parents(conf, 0o700);
    GLib.file_set_contents(`${conf}/gemini.key`, 'AQ.FAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE\n');
    kbd = global.stage.context.get_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    await sleep(300);

    // 1. Autopilot: the row, the exact text, a countdown, then "Отправить"
    const n0 = events().length;
    const t0 = await ask(win, 'autopilot');
    const firstAt = await until(() => events().slice(n0).some(e => e.target === 'Азиз' && e.event === 'click'), 15000) ? GLib.get_monotonic_time() : 0;
    check('he opens the chat of Азиз', !!firstAt, `${Math.round((firstAt - t0) / 1000)} ms after Enter`);
    const carded = await until(() => !!UI.currentCard(), 8000);
    const card = UI.currentCard()?.actor?.get_children()?.[0]?.text ?? '';
    const before = events().slice(n0);
    check('a countdown before sending, nothing sent yet', carded && !before.some(e => e.target === 'Отправить'), card);
    check('the card says to whom and what', card.includes('Азиз') && card.includes('встреча отменена'));
    check('the exact text is in the field', before.filter(e => e.event === 'text').pop()?.value === 'встреча отменена');
    const sent = await until(() => events().slice(n0).some(e => e.target === 'Отправить'), 9000);
    check('sent after the countdown', sent);
    await until(() => bubbleText().includes('Отправил'), 5000);
    check('he says what he did', bubbleText().includes('Отправил Азизу'), bubbleText());
    await sleep(1500);

    // 2. Guide: a frame and a caption, nothing pressed; Esc twice stops him
    const n1 = events().length;
    await ask(win, 'guide');
    const framed = await until(() => !!UI.currentFrame(), 15000);
    check('guide frames the place', framed, UI.currentCaption()?.text ?? '');
    await sleep(800);
    check('guide presses nothing', events().slice(n1).filter(e => !['press', 'focus', 'key'].includes(e.event)).length === 0, JSON.stringify(events().slice(n1)));
    key(Clutter.KEY_Escape);
    await sleep(200);
    key(Clutter.KEY_Escape);
    check('Esc twice stops the guide', await until(() => !UI.currentFrame(), 3000));
    const saysStopped = () => /Остановился|Stopped|To'xtadim/.test(bubbleText()); // in the shell's language
    await until(saysStopped, 5000);
    check('he says he stopped', saysStopped(), bubbleText());
    await sleep(1500);

    // 3. Preview: the plan on a yes-card, "no" -> nothing done
    const n2 = events().length;
    await ask(win, 'preview');
    const planned = await until(() => !!UI.currentCard(), 15000);
    const plan = UI.currentCard()?.actor?.get_children()?.[0]?.text ?? '';
    check('preview shows the plan', planned && plan.includes('1.') && plan.includes('3.'), plan.replace(/\n/g, ' / '));
    UI.currentCard()?.buttons?.no?.emit('clicked', 1);
    await sleep(1500);
    check('preview "no" does nothing', events().slice(n2).filter(e => !['press', 'focus', 'key'].includes(e.event)).length === 0);
    log(`requests to the AI: ${GLib.file_test(`${FAKE}.log`, GLib.FileTest.EXISTS) ? new TextDecoder().decode(GLib.file_get_contents(`${FAKE}.log`)[1]).trim().split('\n').length : 0}`);
}

export default class extends Extension {
    enable() {
        GLib.setenv('PILOT_LOG', `${OUT}/pilot.log`, true);
        Gio.Subprocess.new(['python3', `${DIR}/pilot-window.py`], Gio.SubprocessFlags.NONE);
        timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 6000, () => {
            timer = 0;
            Main.overview.hide();
            main().catch(e => log(`FAIL run: ${e.message} ${e.stack}`)).finally(() => log('done'));
            return GLib.SOURCE_REMOVE;
        });
    }

    disable() {
        if (timer)
            GLib.source_remove(timer);
    }
}
