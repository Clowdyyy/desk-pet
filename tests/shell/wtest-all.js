// Headless scenario for desk-pet (install as wtest@clowdy/extension.js in the test HOME).
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const OUT = GLib.getenv('WTEST_OUT');
const PET_DIR = GLib.getenv('DESK_PET_TEST_DIR');
const log = m => console.log('wtest: ' + m);
const t = () => GLib.get_monotonic_time();
let ptr;
const steps = [];
const at = (ms, name, f) => steps.push([ms, name, f]);
function shot(name) {
    const s = Gio.File.new_for_path(`${OUT}/${name}`).replace(null, false, Gio.FileCreateFlags.NONE, null);
    new Shell.Screenshot().screenshot(false, s).then(() => s.close(null)).catch(e => log('shot ' + e));
}
const ext = () => Main.extensionManager.lookup('desk-pet@clowdy')?.stateObj;
const pet = () => ext()?._pet;
function bodyCenter() {
    const b = pet().body;
    const [x, y] = b.get_transformed_position();
    return [x + b.width / 2, y + b.height / 2];
}
const move = (x, y) => ptr.notify_absolute_motion(t(), x, y);
const btn = (down, b = Clutter.BUTTON_PRIMARY) => ptr.notify_button(t(), b, down ? Clutter.ButtonState.PRESSED : Clutter.ButtonState.RELEASED);
const write = (name, obj) => GLib.file_set_contents(`${PET_DIR}/${name}`, typeof obj === 'string' ? obj : JSON.stringify(obj));
const nowS = () => Math.floor(Date.now() / 1000);

at(3000, 'init', () => {
    Main.overview.hide();
    write('tasks.json', [{text: 'a', done: false}, {text: 'b', done: true}, {text: 'c', done: false}]);
    write('weather-panel.json', {t: -2, at: Date.now()});
});
at(5000, 'idle shot', () => {
    log(`pet pos=${pet().actor.x},${pet().actor.y} size=${pet().size}`);
    shot('pet-idle.png');
});
at(6000, 'hover left', () => {
    const [x, y] = bodyCenter();
    move(x - 30, y + 60);
    move(x - 20, y);
});
at(6600, 'click', () => {
    const [x, y] = bodyCenter();
    move(x, y);
    btn(true);
    btn(false);
});
at(8500, 'five clicks', () => {
    for (let i = 0; i < 5; i++) {
        btn(true);
        btn(false);
    }
});
at(11000, 'petting', () => {
    const [x, y] = bodyCenter();
    let i = 0;
    const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 90, () => {
        move(x + (i % 2 ? 14 : -14), y);
        return ++i < 10;
    });
});
at(14000, 'drag', () => {
    const [x, y] = bodyCenter();
    move(x, y);
    btn(true);
    let i = 0;
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 30, () => {
        move(x - i * 30, y - i * 10);
        if (++i <= 10)
            return true;
        btn(false);
        return false;
    });
});
at(15500, 'drag result', () => {
    const [ok, b] = GLib.file_get_contents(`${GLib.get_user_config_dir()}/desk-pet.json`);
    log('settings after drag: ' + new TextDecoder().decode(b).replace(/\s+/g, ''));
    shot('pet-dragged.png');
});
at(15800, 'wander', () => {
    const p = pet();
    const home = p.homeXY();
    log('home=' + home + ' now=' + p.actor.x + ',' + p.actor.y);
    p.wander(() => log('wander back at ' + p.actor.x + ',' + p.actor.y));
});
at(16200, 'wander drag-cancel check', () => log('flying=' + pet().flying));
at(16500, 'double click 1', () => {
    const [x, y] = bodyCenter();
    move(x, y);
    btn(true); btn(false); btn(true); btn(false);
});
at(17200, 'single click after double', () => { btn(true); btn(false); });
at(18500, 'double click 2', () => { btn(true); btn(false); btn(true); btn(false); });
at(20500, 'double click 3', () => { btn(true); btn(false); btn(true); btn(false); });
at(21000, 'bubble shot', () => shot('bubble.png'));
at(22000, 'timer', () => {
    move(200, 500);
    write('desk-widgets-state.json', {flip: {mode: 'timer', durMin: 5, endAt: Date.now() + 3000, leftMs: null}});
});
at(27000, 'limits', () => write('limits.json', {updated: nowS(), claude: {five_hour: {used: 62, resets_at: nowS() + 6000}},
    codex: {five_hour: {used: 3, resets_at: nowS() + 6000}}}));
at(28500, 'orbs shot', () => shot('orbs.png'));
at(29000, 'codex low', () => write('limits.json', {updated: nowS(), codex: {five_hour: {used: 90, resets_at: nowS() + 6000}}}));
at(30500, 'codex out', () => write('limits.json', {updated: nowS(), codex: {five_hour: {used: 100, resets_at: nowS() + 3}}}));
at(32000, 'out shot', () => shot('limits-out.png'));
at(35000, 'reset by clock', () => ext()._updateLimits(true));
at(36000, 'notif check', () => {
    const q = Main.messageTray.getSources?.() ?? [];
    log('tray sources=' + q.map(s => s.title + ':' + s.notifications?.map(n => n.body).join('/')).join(';'));
});
at(36500, 'garbage limits', () => write('limits.json', '{oops'));
at(37000, 'music+limits', () => {
    ext()._sources._h.music(true);
    write('limits.json', {updated: nowS(), claude: {five_hour: {used: 30, resets_at: nowS() + 6000}, seven_day: {used: 70, resets_at: nowS() + 90000}},
        codex: {five_hour: {used: 85, resets_at: nowS() + 6000}}});
});
at(37800, 'headphones shot', () => shot('headphones.png'));
at(37300, 'mail baseline', () => write('mail.json', {ok: true, unread_today: 1, latest_uid: 100, latest: [{uid: 100, from: 'Old'}]}));
at(37500, 'mail new', () => write('mail.json', {ok: true, unread_today: 2, latest_uid: 101, latest: [{uid: 100, from: 'Old'}, {uid: 101, from: 'Sam'}]}));
at(37700, 'app notification', () => { Main.notify('Telegram', 'hi'); });
at(38000, 'battery', () => ext()._sources._h.battery({level: 15, charging: false}));
at(39000, 'menu', () => {
    ext()._menu.open();
});
at(40000, 'menu shot + mint', () => {
    shot('menu.png');
    ext()._menu._choices.glow.it.activate(Clutter.get_current_event());
});
at(41500, 'menu closed', () => {
    ext()._menu.menu.close();
    const [, b] = GLib.file_get_contents(`${GLib.get_user_config_dir()}/desk-pet.json`);
    log('tint now: ' + JSON.parse(new TextDecoder().decode(b)).tint);
});
at(42000, 'open window', () => {
    Shell.AppSystem.get_default();
    GLib.spawn_command_line_async(`gjs ${GLib.getenv('COVER_JS')}`);
});
at(46000, 'maximize + break', () => {
    const ws = global.display.get_tab_list(Meta.TabList.NORMAL_ALL, null);
    log('windows=' + ws.length);
    for (const w of ws) {
        w.move_to_monitor(Main.layoutManager.primaryIndex);
        try { w.maximize(); } catch (e) { w.maximize(3); } // before GNOME 49 it wanted to know which way
    }
});
at(48000, 'peek', () => {
    const e = ext();
    e._sources.activeSince = Date.now() - 91 * 60000;
    e._nagger = new (e._nagger.constructor)(2);
    e._lastBreakNag = null;
    e._onTick();
});
at(50200, 'peek shot', () => { shot('peek.png'); log('visit pos=' + pet().actor.x + ',' + pet().actor.y + ' onTop=' + pet().onTop); });
at(56500, 'visit back', () => log('after visit pos=' + pet().actor.x + ',' + pet().actor.y + ' onTop=' + pet().onTop + ' home=' + pet().homeXY()));
at(53300, 'on top', () => {
    ext()._pet.setOnTop(true);
    ext()._checkCovered();
    log('parent=' + pet().actor.get_parent().name + ' covered=' + ext()._covered);
});
at(53200, 'on top shot', () => { shot('ontop.png'); log('bob1 ty=' + pet().rig.translation_y.toFixed(2)); });
at(53450, 'bob check', () => log('bob2 ty=' + pet().rig.translation_y.toFixed(2) + ' transition=' + !!pet().rig.get_transition('translation-y')));
at(53700, 'on top off', () => { ext()._pet.setOnTop(false); log('parent=' + (pet().actor.get_parent() === global.window_group ? 'window_group' : 'other')); });
at(54000, 'peek gone', () => log('uiGroup peek children=' + Main.layoutManager.uiGroup.get_children().filter(c => c.constructor.name === 'St_Widget' && c.width === pet().size).length));
at(54500, 'fullscreen', () => {
    for (const w of global.display.get_tab_list(Meta.TabList.NORMAL_ALL, null))
        w.make_fullscreen();
});
at(56000, 'peek fullscreen', () => {
    const e = ext();
    e._lastBreakNag = null;
    e._nagger = new (e._nagger.constructor)(2);
    e._onTick();
});
at(57000, 'lock', () => {
    Main.screenShield.lock(false);
});
at(60000, 'disable', () => {
    Main.extensionManager.disableExtension('desk-pet@clowdy');
});
at(61500, 'done', () => global.context.terminate());

export default class T extends Extension {
    enable() {
        if (global._wtestStarted) // the shell reloads later extensions when one is switched off
            return;
        global._wtestStarted = true;
        ptr = global.stage.context.get_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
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
