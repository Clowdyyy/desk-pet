// Headless scenario with two monitors: above windows on the second one he must stay drawn.
// MONITOR='1920x1080 --virtual-monitor 1280x1024' SHELL_SECS=36 tests/shell/run-headless.sh tests/shell/wtest-monitors.js /tmp/pet
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const log = m => console.log('wtest: ' + m);
const check = (name, ok, more = '') => log(`${ok ? 'PASS' : 'FAIL'} ${name} ${more}`);
const ext = () => Main.extensionManager.lookup('desk-pet@clowdy')?.stateObj;
const pet = () => ext()?._pet;
let started = false, held = 0; // how many times the shell was asked to draw everything itself, after it has started
const proto = Meta.Compositor.prototype, {disable_unredirect: off, enable_unredirect: on} = proto;
proto.disable_unredirect = function () {
    held++;
    off.call(this);
};
proto.enable_unredirect = function () {
    held--;
    on.call(this);
};
const card = () => Main.uiGroup.get_children().find(a => a.style_class?.includes('desk-pet-undo'));
const go = i => {
    const m = Main.layoutManager.monitors[i];
    pet().moveHome(m.x + 300, m.y + 400);
};
const second = () => Main.layoutManager.monitors.findIndex((m, i) => i !== Main.layoutManager.primaryIndex);
const steps = [
    [2500, () => {
        Main.overview.hide();
        held = 0;
        check('two monitors', Main.layoutManager.monitors.length === 2);
        ext()._change({wander: false, onTop: true});
    }],
    [4000, () => {
        check('main monitor: nothing to ask', held === 0, held);
        go(second());
    }],
    [7000, () => {
        check('second monitor: asks once', pet().monitorIndex() === second() && held === 1, held);
        pet().actor.visible = false;
    }],
    [7300, () => {
        check('hidden: gives it back', held === 0, held);
        pet().actor.visible = true;
    }],
    [7600, () => {
        check('visible again', held === 1, held);
        ext()._change({onTop: false});
    }],
    [8000, () => {
        check('below the windows: not needed', held === 0, held);
        ext()._change({onTop: true});
    }],
    [8400, () => {
        check('above again', held === 1, held);
        go(Main.layoutManager.primaryIndex);
    }],
    [11500, () => {
        check('back on the main monitor', held === 0, held);
        go(second());
    }],
    [14500, () => {
        check('and there once more', held === 1, held);
        const at = new Set(), p = pet(), home = p.monitorIndex();
        for (let i = 0; i < 60; i++)
            at.add(Main.layoutManager.monitors.indexOf(p._nextMonitor()));
        check('flies only where he lives', at.size === 1 && at.has(home), [...at].join());
        ext()._change({wanderFar: true});
        for (let i = 0; i < 60; i++)
            at.add(Main.layoutManager.monitors.indexOf(p._nextMonitor()));
        check('with "all monitors" on both', at.size === 2, [...at].join());
        Math.random = () => 0.5; // surely to the other one
        p.wander(null, 1);
    }],
    [23000, () => {
        check('looks in on the other monitor', pet().monitorIndex() === Main.layoutManager.primaryIndex && held === 0, `${pet().monitorIndex()} ${held}`);
        check('and remembers his home', ext()._settings.pos.connector !== null && pet().homeXY()[0] >= Main.layoutManager.monitors[second()].x, pet().homeXY().join());
        go(second());
    }],
    [26000, () => {
        ext()._hideUntilTomorrow();
    }],
    [27500, () => {
        check('"Bring back" stays drawn when he is gone', !pet() && !!card() && held === 1, `${!!card()} ${held}`);
        card()?.get_last_child().emit('clicked', 1);
    }],
    [29500, () => {
        check('he is back, the card is gone', !!pet() && !card() && held === 1, `${!!card()} ${held}`);
        Main.extensionManager.disableExtension('desk-pet@clowdy');
    }],
    [31000, () => {
        check('switched off: leaves nothing behind', held === 0, held);
        log('step done');
    }],
];
export default class extends Extension {
    enable() {
        if (started)
            return; // switching the pet off starts the extensions after it again
        started = true;
        for (const [ms, f] of steps) {
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
                try {
                    f();
                } catch (e) {
                    log(`FAIL ${e}\n${e.stack}`);
                }
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    disable() {}
}
