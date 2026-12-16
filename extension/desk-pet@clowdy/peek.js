// When the ghost is covered by windows, a copy peeks out of the bottom-right corner
// above the windows for a moment. The copy is not reactive: clicks go to the windows.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {sprite, dbg} from './pet.js';
import {showBubble} from './bubble.js';

export function isCovered(pet) {
    if (pet.onTop)
        return false;
    const [x, y] = pet.actor.get_transformed_position();
    const r = {x: x + 4 * pet.cell, y: y + 4 * pet.cell, w: 16 * pet.cell, h: 16 * pet.cell};
    const mon = pet.monitorIndex();
    for (const w of global.display.get_tab_list(Meta.TabList.NORMAL_ALL, null)) {
        if (w.minimized || w.get_monitor() !== mon)
            continue;
        const f = w.get_frame_rect();
        if (f.x < r.x + r.w && f.x + f.width > r.x && f.y < r.y + r.h && f.y + f.height > r.y)
            return true;
    }
    return false;
}

let _peek = null;

export function peekOrLocal(ctx, text, frame) {
    const {pet, dir, settings} = ctx;
    if (!pet.actor.visible)
        return;
    const cur = global.display.get_current_monitor();
    if (!isCovered(pet) && cur === pet.monitorIndex()) {
        pet.setFrame(frame, 4000);
        showBubble(pet.actor.get_parent(), pet.actor, pet.anchorPoint(), text);
        dbg(`local=${frame}`);
        return;
    }
    const mi = cur;
    if (global.display.get_monitor_in_fullscreen(mi)) {
        dbg('peek=skipped-fullscreen');
        return;
    }
    visit(ctx, mi, text, frame);
}

// The pet itself flies over (above the windows) to the monitor the user is
// looking at, lands left of the notification banners, speaks and flies home.
let _visit = null;

function visit(ctx, mi, text, frame) {
    const {pet} = ctx;
    if (_visit) { // already visiting: just say the new thing
        _visit.text = text;
        if (_visit.arrived)
            arrive();
        return;
    }
    const wa = Main.layoutManager.getWorkAreaForMonitor(mi);
    const banner = Math.max(560, (Main.messageTray._bannerBin?.width ?? 0) + 40);
    const x = Math.max(wa.x + 20, wa.x + wa.width - banner - pet.size);
    const y = wa.y + wa.height - pet.size - 16;
    _visit = {text, frame, wasOnTop: !!pet.onTop, arrived: false, timer: 0, pet};
    pet.stopIdle();
    pet.cancelWander();
    if (!pet.onTop)
        pet.setOnTop(true);
    dbg(`peek=${frame} visit monitor ${mi}`);
    pet.flyTo(x, y, () => {
        if (!_visit)
            return;
        _visit.arrived = true;
        arrive();
    }, true);
}

function arrive() {
    const v = _visit;
    dbg('visit arrived');
    v.pet.setFrame(v.frame, 4500);
    v.pet.hop();
    showBubble(v.pet.actor.get_parent(), v.pet.actor, v.pet.anchorPoint(), v.text, 4500);
    if (v.timer)
        GLib.source_remove(v.timer);
    v.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 5200, () => {
        v.timer = 0;
        goHome(true);
        return GLib.SOURCE_REMOVE;
    });
}

function goHome(animate) {
    const v = _visit;
    if (!v)
        return;
    if (v.timer)
        GLib.source_remove(v.timer);
    const pet = v.pet;
    dbg(`visit going home animate=${animate}`);
    const done = () => {
        dbg('visit home');
        if (_visit !== v)
            return;
        _visit = null;
        if (!v.wasOnTop)
            pet.setOnTop(false);
        pet.startIdle();
    };
    const [hx, hy] = pet.homeXY();
    if (animate) {
        pet.flyTo(hx, hy, done, true);
    } else {
        pet.cancelFlight();
        pet.actor.set_position(hx, hy);
        done();
    }
}

export function visiting() {
    return !!_visit;
}

export function destroyPeek() {
    goHome(false);
}
