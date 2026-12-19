// Headless scenario: looks, flames, instant commands, live settings, flying, English.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const OUT = GLib.getenv('WTEST_OUT'), PET_DIR = GLib.getenv('DESK_PET_TEST_DIR');
const CFG = `${GLib.get_user_config_dir()}/desk-pet.json`;
const log = m => console.log('wtest: ' + m);
let failed = 0;
const check = (name, ok, more = '') => {
    if (!ok)
        failed++;
    log(`${ok ? 'PASS' : 'FAIL'} ${name} ${more}`);
};
const steps = [];
const at = (ms, name, f) => steps.push([ms, name, f]);
const ext = () => Main.extensionManager.lookup('desk-pet@clowdy')?.stateObj;
const pet = () => ext()?._pet;
const jar = () => ext()?._jarvis;
const saved = () => JSON.parse(new TextDecoder().decode(GLib.file_get_contents(CFG)[1]));
const edit = change => GLib.file_set_contents(CFG, JSON.stringify({...saved(), ...change}));
const bubble = () => Main.uiGroup.get_children().concat(global.window_group.get_children())
    .filter(a => a.style_class === 'desk-pet-bubble').map(a => a._label.text).join(' | ');
const flames = () => ext()._orbs.actors.map(w => w.visible ? w._kind : null);
function shot(name) {
    const s = Gio.File.new_for_path(`${OUT}/${name}`).replace(null, false, Gio.FileCreateFlags.NONE, null);
    new Shell.Screenshot().screenshot(false, s).then(() => s.close(null)).catch(e => log('shot ' + e));
}

let ptr, baseline;
at(2500, 'default look', () => {
    Main.overview.hide();
    const s = ext()._settings;
    check('starts as the original ghost', [s.tint, s.skin, s.shape, s.hat].join() === 'blue,classic,ghost,none');
    check('size', pet().size === 72, pet().size);
    check('hovering', pet()._bob.mode !== 'off', pet()._bob.mode);
});
at(3500, 'flames without AI agents', () => {
    const f = flames();
    check('fallback flames', ['battery', 'cpu'].includes(f[0]) && f[1] === 'memory', f.join());
    check('memory label', /%/.test(ext()._orbs.actors[1]._label), ext()._orbs.actors[1]._label);
    shot('l-default.png');
    const now = Math.floor(Date.now() / 1000);
    GLib.file_set_contents(`${PET_DIR}/limits.json`, JSON.stringify({updated: now, detected: {claude: true, codex: false}, claude: {five_hour: {used: 30, resets_at: now + 6000}}}));
});
at(4500, 'only Claude is installed', () => check('one flame', flames().join() === 'claude,', flames().join()));
at(4700, 'instant commands', () => {
    const run = text => {
        jar()._ask(text);
        return bubble();
    };
    check('no key is needed', !GLib.file_test(`${GLib.get_user_config_dir()}/desk-pet/gemini.key`, GLib.FileTest.EXISTS));
    check('time', /\d\d:\d\d/.test(run('который час?')), bubble());
    run('надень корону');
    check('crown', ext()._settings.hat === 'crown' && pet()._look.hat === 'crown' && saved().hat === 'crown', bubble());
    run('стань розовым');
    check('pink', ext()._settings.tint === 'pink' && !jar()._busy);
    run('напомни через 10 минут выпить чай');
    check('reminder', ext()._settings.reminders[0]?.text === 'Выпить чай');
    run('отмени напоминания');
    check('reminder cancelled', ext()._settings.reminders.length === 0);
});
const limits = used => {
    const now = Math.floor(Date.now() / 1000);
    GLib.file_set_contents(`${PET_DIR}/limits.json`, JSON.stringify({updated: now, detected: {claude: true, codex: false}, claude: {five_hour: {used, resets_at: now + 6000}}}));
};
at(5000, 'the limit is almost over', () => limits(95));
at(5700, 'tired, but in his own colour', () => {
    check('tired face', pet().baseFrame === 'sleepy', pet().baseFrame);
    check('keeps the chosen glow', ext()._tint === 'pink' && pet()._tint === 'pink', pet()._tint);
    limits(30);
});
at(6300, 'shot', () => shot('l-crown.png'));
at(6500, 'settings window writes the file', () => edit({shape: 'cat', skin: 'midnight', hat: 'none', neck: 'bell', flameLeft: 'disk', flameRight: 'cpu', bob: 'eco', talk: 'chatty'}));
at(7500, 'applied live', () => {
    check('look', pet()._look.shape === 'cat' && pet()._look.skin === 'midnight' && pet()._look.neck === 'bell');
    check('flames', flames().join() === 'disk,cpu', flames().join());
    check('economical hover', pet()._bob.mode === 'eco', pet()._bob.mode);
    ext()._say('Мяу! Проверяю цвета пузыря', 3000);
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => shot('l-cat.png') ?? GLib.SOURCE_REMOVE);
});
at(9000, 'eco moves', () => {
    const seen = new Set();
    let n = 0;
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
        seen.add(pet().rig.translation_y);
        if (++n < 40)
            return GLib.SOURCE_CONTINUE;
        check('eco hover moves by whole pixels', seen.size > 2 && [...seen].every(Number.isInteger), [...seen].join());
        return GLib.SOURCE_REMOVE;
    });
});
at(11500, 'size', () => edit({size: 'huge'}));
at(12500, 'bigger', () => {
    check('rebuilt bigger', pet().size === 144, pet().size);
    check('still on screen', pet().actor.y + pet().size <= global.stage.height);
    shot('l-huge.png');
    edit({size: 'normal', trail: true, shape: 'ghost', skin: 'classic', neck: 'none', tint: 'mint', bob: 'smooth'});
});
at(13500, 'flight', () => {
    const p = pet();
    baseline = p.homeXY();
    const t0 = GLib.get_monotonic_time();
    let maxTilt = 0, minY = 1e9, sparks = 0, jump = 0, last = null;
    const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
        maxTilt = Math.max(maxTilt, Math.abs(p.rig.rotation_angle_z));
        minY = Math.min(minY, p.actor.y);
        sparks = Math.max(sparks, p._sparks ?? 0);
        if (last)
            jump = Math.max(jump, Math.hypot(p.actor.x - last[0], p.actor.y - last[1]));
        last = [p.actor.x, p.actor.y];
        return GLib.SOURCE_CONTINUE;
    });
    p.flyTo(300, 700, () => {
        GLib.source_remove(id);
        const ms = (GLib.get_monotonic_time() - t0) / 1000;
        check('arrived', p.actor.x === 300 && p.actor.y === 700 && !p.flying, `${Math.round(ms)} ms`);
        check('leans and arcs', maxTilt > 4 && minY < 690, `tilt ${maxTilt.toFixed(1)} top ${minY}`);
        check('sparkles', sparks > 2, sparks);
        check('no jumps', jump < 160, Math.round(jump));
    }, true);
});
at(14100, 'in flight', () => shot('l-flight.png'));
at(17000, 'settled', () => {
    const p = pet();
    check('upright again', Math.abs(p.rig.rotation_angle_z) < 0.5 && Math.abs(p.inner.scale_x - 1) < 0.02, `${p.rig.rotation_angle_z} ${p.inner.scale_x}`);
    check('sparkles are gone', !p._sparks, p._sparks);
    for (const g of ['stretch', 'yawn', 'hop', 'spin', 'sway', 'boo'])
        p.gesture(g);
});
at(18500, 'gaze', () => {
    const p = pet();
    ptr.notify_absolute_motion(GLib.get_monotonic_time(), p.actor.x - 80, p.actor.y + 30);
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
        check('looks at the pointer', p._gaze === -1, p._gaze);
        ptr.notify_absolute_motion(GLib.get_monotonic_time(), p.actor.x + 160, p.actor.y + 30);
        return GLib.SOURCE_REMOVE;
    });
});
at(21500, 'gaze right', () => {
    check('follows it', pet()._gaze === 1, pet()._gaze);
    check('spin ended', !pet()._temp?.startsWith('turn') && pet().inner.rotation_angle_y === 0, pet()._temp);
    pet().flyTo(800, 300);
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
        ext()._change({onTop: true}); // another layer in the middle of a flight
        return GLib.SOURCE_REMOVE;
    });
});
at(28500, 'layer changed in flight', () => {
    check('flight survived', !pet().flying && pet().actor.x === 800, `${pet().flying} ${pet().actor.x}`);
    edit({lang: 'en', hat: 'auto'});
});
at(29500, 'English', () => {
    jar()._ask('make it brighter');
    check('speaks English', !/[а-яё]/i.test(bubble()) && bubble().length > 2, bubble());
    check('menu', !/[а-яё]/i.test(ext()._menu._key.label.text), ext()._menu._key.label.text);
    ext()._menu.open();
});
at(30800, 'menu', () => {
    shot('l-menu.png');
    const before = ext()._settings.skin;
    ext()._menu._choices.skin.it.activate(Clutter.get_current_event());
    check('menu changes the skin and stays open', ext()._settings.skin !== before && ext()._menu.menu.isOpen, ext()._settings.skin);
    ext()._menu.menu.close();
});
at(31500, 'random look x20', () => {
    for (let i = 0; i < 20; i++)
        jar()._run({name: 'set_look', args: {part: 'random', value: null}});
    check('random look', pet().actor.visible);
});
at(32500, 'hide and bring back', () => {
    edit({wake: true});
    ext()._menu._choices.size.it.activate(Clutter.get_current_event()); // the menu is replaced while it is used
    ext()._change({size: 'normal', wake: true});
    ext()._hideUntilTomorrow();
    check('hidden', !pet());
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => {
        shot('l-undo.png');
        const card = Main.uiGroup.get_children().find(a => /desk-pet-undo/.test(a.style_class ?? ''));
        check('offers to come back', !!card && card.x >= 0 && card.y + card.height <= global.stage.height);
        card?.get_children()[1].emit('clicked', 1);
        return GLib.SOURCE_REMOVE;
    });
});
at(33500, 'back', () => {
    check('came back', !!pet());
    check('listens again', jar()._wakeOn === true);
    check('the card is gone', !Main.uiGroup.get_children().some(a => /desk-pet-undo/.test(a.style_class ?? '')));
    ext()._hideUntilTomorrow();
    edit({hiddenUntil: null}); // the other way back: through the file
});
at(34500, 'off', () => {
    Main.extensionManager.disableExtension('desk-pet@clowdy');
    check('nothing left behind', !Main.uiGroup.get_children().concat(global.window_group.get_children()).some(a => /desk-pet/.test(a.style_class ?? '')));
});
at(35200, 'on', () => Main.extensionManager.enableExtension('desk-pet@clowdy'));
at(36500, 'on again', () => {
    check('works after off and on', !!pet());
    Main.extensionManager.disableExtension('desk-pet@clowdy');
    log(`RESULT failed=${failed}`);
});
at(37300, 'done', () => global.context.terminate());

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
                    check(name, false, `${e}\n${e.stack}`);
                }
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    disable() {}
}
