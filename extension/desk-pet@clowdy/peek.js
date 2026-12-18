// When the ghost is covered by windows or on another monitor, he flies over to where
// the user is looking, above the windows, says what he has to say and flies home.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {dbg} from './pet.js';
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
    const {pet} = ctx;
    if (!pet.actor.visible || ctx.busy)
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

function visit(ctx, mi, text, frame, at = null) {
    const {pet} = ctx;
    if (_visit) {
        _visit.frame = frame; // already visiting: just say the new thing
        _visit.text = text;
        if (_visit.arrived)
            arrive();
        return;
    }
    const wa = Main.layoutManager.getWorkAreaForMonitor(mi);
    const banner = Math.max(560, (Main.messageTray._bannerBin?.width ?? 0) + 40);
    const x = at ? Math.min(Math.max(at[0], wa.x + 20), wa.x + wa.width - pet.size - 20) : Math.max(wa.x + 20, wa.x + wa.width - banner - pet.size);
    const y = at ? Math.min(Math.max(at[1], wa.y + 20), wa.y + wa.height - pet.size - 16) : wa.y + wa.height - pet.size - 16;
    _visit = {text, frame, wasOnTop: !!pet.onTop, arrived: false, timer: 0, pet, hold: false, onReady: null};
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
    v.pet.hop();
    if (v.onReady) { // summoned: the caller talks
        const f = v.onReady;
        v.onReady = null;
        f();
    }
    if (v.text) {
        v.pet.setFrame(v.frame, 4500);
        showBubble(v.pet.actor.get_parent(), v.pet.actor, v.pet.anchorPoint(), v.text, 4500);
    }
    if (v.timer)
        GLib.source_remove(v.timer);
    v.timer = 0;
    if (v.hold)
        return;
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

// Called by the assistant: bring the pet to the monitor with the pointer and keep
// it there until release(). onReady runs once it is in place. at: fly to this very place, even on the same monitor
export function summon(ctx, onReady, at = null) {
    const {pet} = ctx;
    if (_visit) {
        _visit.hold = true;
        _visit.text = null;
        if (_visit.timer)
            GLib.source_remove(_visit.timer);
        _visit.timer = 0;
        if (_visit.arrived)
            onReady();
        else
            _visit.onReady = onReady;
        return;
    }
    const cur = global.display.get_current_monitor();
    if (!at && pet.actor.visible && !pet.flying && !isCovered(pet) && cur === pet.monitorIndex()) {
        pet.cancelWander();
        onReady();
        return;
    }
    visit(ctx, cur, null, 'boo', at);
    _visit.hold = true;
    _visit.onReady = onReady;
}

// conversation over: fly home after ms (no-op when the pet stayed at home)
export function release(ms) {
    const v = _visit;
    if (!v)
        return;
    v.hold = false;
    if (v.timer)
        GLib.source_remove(v.timer);
    v.timer = 0;
    if (!v.arrived)
        return; // arrive() schedules the flight home
    v.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        v.timer = 0;
        goHome(true);
        return GLib.SOURCE_REMOVE;
    });
}

// the layer the pet returns to after a visit (when on_top is changed mid-visit)
export function setHomeLayer(onTop) {
    if (_visit)
        _visit.wasOnTop = onTop;
}

export function visiting() {
    return !!_visit;
}

export function destroyPeek() {
    goHome(false);
}
