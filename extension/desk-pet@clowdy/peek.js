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
    destroyPeek();
    const mon = Main.layoutManager.monitors[mi] ?? Main.layoutManager.primaryMonitor;
    const wa = Main.layoutManager.getWorkAreaForMonitor(mi);
    const c = pet.cell;
    const box = new St.Widget({width: 24 * c, height: 24 * c, reactive: false});
    const glow = sprite(dir, `glow_${settings.tint}`, 24 * c, 24 * c, false);
    const body = sprite(dir, `body_${frame}`, 16 * c, 16 * c);
    body.set_position(4 * c, 4 * c);
    body.opacity = 209;
    box.add_child(glow);
    box.add_child(body);
    Main.layoutManager.uiGroup.add_child(box);
    const x = wa.x + wa.width - 24 * c - 24;
    const yIn = wa.y + wa.height - 24 * c - 12;
    box.set_position(x, mon.y + mon.height + 4);
    _peek = box;
    dbg(`peek=${frame}`);
    box.ease({
        y: yIn, duration: 400, mode: Clutter.AnimationMode.EASE_OUT_BACK,
        onComplete: () => {
            if (_peek !== box)
                return;
            showBubble(Main.layoutManager.uiGroup, box, [x + 12 * c, yIn + 2 * c], text);
            box._t = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 4000, () => {
                box._t = 0;
                box.ease({
                    y: mon.y + mon.height + 4, duration: 400, mode: Clutter.AnimationMode.EASE_IN_QUAD,
                    onComplete: () => destroyPeek(box),
                });
                return GLib.SOURCE_REMOVE;
            });
        },
    });
}

export function destroyPeek(only = null) {
    if (!_peek || (only && only !== _peek))
        return;
    if (_peek._t)
        GLib.source_remove(_peek._t);
    _peek.destroy();
    _peek = null;
}

export function peekActor() {
    return _peek;
}
