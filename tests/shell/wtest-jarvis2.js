// Headless scenario 2 for the mini Jarvis: screen, voice (hold), system commands.
// Never asks for suspend/shutdown "now": those would reach the real machine's system bus.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const OUT = GLib.getenv('WTEST_OUT');
const PET_DIR = GLib.getenv('DESK_PET_TEST_DIR');
const FAKE = GLib.getenv('DESK_PET_GEMINI_FAKE');
const log = m => console.log('wtest: ' + m);
const t = () => GLib.get_monotonic_time();
let ptr, kbd;
const steps = [];
const at = (ms, name, f) => steps.push([ms, name, f]);
function shot(name) {
    const s = Gio.File.new_for_path(`${OUT}/${name}`).replace(null, false, Gio.FileCreateFlags.NONE, null);
    new Shell.Screenshot().screenshot(false, s).then(() => s.close(null)).catch(e => log('shot ' + e));
}
const ext = () => Main.extensionManager.lookup('desk-pet@clowdy')?.stateObj;
const jar = () => ext()?._jarvis;
const bubbleText = () => Main.uiGroup.get_children().concat(global.window_group.get_children())
    .filter(a => a.style_class === 'desk-pet-bubble').map(a => (a._label?.text ?? a.text).replace(/\n/g, ' / ')).join(' | ');
const fake = obj => {
    GLib.file_set_contents(FAKE, JSON.stringify(obj));
    GLib.unlink(`${FAKE}.n`);
};
const reqLog = () => {
    try {
        return new TextDecoder().decode(GLib.file_get_contents(`${FAKE}.log`)[1]).trim().split('\n').slice(-3).join(' ;; ');
    } catch (e) {
        return '';
    }
};
const say = (text, wait = 400) => {
    jar().open();
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, wait, () => {
        jar()._entry.set_text(text);
        kbd.notify_keyval(t(), Clutter.KEY_Return, Clutter.KeyState.PRESSED);
        kbd.notify_keyval(t(), Clutter.KEY_Return, Clutter.KeyState.RELEASED);
        return GLib.SOURCE_REMOVE;
    });
};
const text = s => ({candidates: [{content: {parts: [{text: s}]}}]});
const call = (name, args = {}) => ({functionCall: {name, args}});
function bodyCenter() {
    const b = ext()._pet.body;
    const [x, y] = b.get_transformed_position();
    return [x + b.width / 2, y + b.height / 2];
}

at(2500, 'init', () => {
    Main.overview.hide();
    const dir = `${GLib.get_user_config_dir()}/desk-pet`;
    GLib.mkdir_with_parents(dir, 0o700);
    GLib.file_set_contents(`${dir}/gemini.key`, 'AQ.FAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE\n');
});
// 1. typed question about the screen: screenshot goes with the first request, no tools
at(3500, 'typed screen question', () => {
    fake(text('На экране рабочий стол и я, призрак.'));
    say('что на экране?');
});
at(4300, 'looking', () => log(`thinking=${bubbleText()}`));
at(7000, 'screen answer', () => {
    log(`bubble=${bubbleText()}`);
    log(`requests=${reqLog()}`);
    const gone = !GLib.file_test(`${GLib.get_user_runtime_dir()}/desk-pet/screen.png`, GLib.FileTest.EXISTS);
    log(`screenshot deleted=${gone}`);
});
// 2. the model itself asks to look (voice-style wording the regex does not catch)
at(8500, 'model asks for the screen', () => {
    fake({sequence: [{candidates: [{content: {parts: [call('look_at_screen')]}}]}, text('Вижу задачу про мяч, ответ: 4 с.')]});
    say('реши-ка вот это');
});
at(13500, 'second answer', () => {
    log(`bubble=${bubbleText()}`);
    log(`requests=${reqLog()}`);
});
// 3. hold the ghost = voice
at(15000, 'hold to talk', () => {
    fake({candidates: [{content: {parts: [{text: '🎤 «сделай потемнее»\nГотово, глазам легче'}, call('brightness', {action: 'down'})]}}]});
    const [x, y] = bodyCenter();
    ptr.notify_absolute_motion(t(), x, y);
    ptr.notify_button(t(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
});
at(16200, 'listening', () => {
    log(`listening=${jar().listening} bubble=${bubbleText()}`);
    shot('v-listening.png');
});
at(17000, 'release', () => ptr.notify_button(t(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED));
at(21000, 'voice answer', () => {
    log(`listening=${jar().listening} bubble=${bubbleText()}`);
    log(`requests=${reqLog()} history=${JSON.stringify(jar()._hist.turns.slice(-2).map(x => x.text))}`);
    shot('v-answer.png');
});
// 4. short hold = hint, no request
at(23000, 'short tap-hold', () => {
    const [x, y] = bodyCenter();
    ptr.notify_absolute_motion(t(), x, y);
    ptr.notify_button(t(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 600, () => {
        ptr.notify_button(t(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        return GLib.SOURCE_REMOVE;
    });
});
at(24500, 'short hold result', () => log(`bubble=${bubbleText()} busy=${jar()._busy} box=${jar().isOpen}`));
// 5. system commands (safe ones) + a delayed shutdown that gets cancelled
at(26000, 'system commands', () => {
    fake({candidates: [{content: {parts: [
        call('power', {action: 'shutdown', minutes: 30}),
        call('find_file', {query: 'desk_pet_ask', kind: 'any'}),
    ]}}]});
    say('выключи комп через полчаса и найди desk_pet_ask');
});
at(29000, 'planned', () => log(`bubble=${bubbleText()} powerTimer=${!!jar()._powerId}`));
at(33000, 'found', () => {
    log(`bubble=${bubbleText()}`);
    shot('s-found.png');
});
at(35000, 'cancel shutdown', () => {
    fake({candidates: [{content: {parts: [call('power', {action: 'cancel'})]}}]});
    say('отмени выключение');
});
at(38000, 'cancelled', () => log(`bubble=${bubbleText()} powerTimer=${!!jar()._powerId}`));
// 6. agent: a changing command waits for the button; a read-only one runs at once
const M = `${GLib.getenv('XDG_RUNTIME_DIR')}/desk-pet-wtest-mark`;
at(38500, 'agent confirm', () => {
    GLib.unlink(M);
    fake({sequence: [
        {candidates: [{content: {parts: [call('run_command', {command: `touch ${M}`, why: 'Создам файл-метку'})]}}]},
        {candidates: [{content: {parts: [call('list_windows', {})]}}]},
        {candidates: [{content: {parts: [{text: 'Сделал метку и посмотрел окна.'}]}}]},
    ]});
    say('создай метку');
});
at(41500, 'card shown', () => {
    const card = jar()._confirmCard;
    log(`card=${!!card} text=${card ? card.get_children().map(c => c.text ?? '').join(' / ') : ''} mark=${GLib.file_test(M, GLib.FileTest.EXISTS)}`);
    shot('s-confirm.png');
    card?.get_children()[2].get_children()[1].emit('clicked', 1);
});
at(44500, 'agent answer', () => {
    log(`bubble=${bubbleText()} mark=${GLib.file_test(M, GLib.FileTest.EXISTS)} busy=${jar()._busy}`);
    GLib.unlink(M);
});
at(45000, 'ask box', () => {
    jar().open();
});
at(46500, 'box shown', () => {
    shot('s-askbox.png');
    jar()._closeBox(true);
});
at(47500, 'context', () => log(`context=${JSON.stringify(jar()._context())}`));
at(48500, 'disable', () => Main.extensionManager.disableExtension('desk-pet@clowdy'));
at(50000, 'done', () => global.context.terminate());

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
