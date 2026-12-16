// One small speech bubble at a time.
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

let _bubble = null, _timer = 0;

// parent: actor container (window_group for desktop, uiGroup for peek); above: sibling to sit over
export function showBubble(parent, above, anchor, text, ms = 4000) {
    hideBubble(false);
    const b = new St.Label({style_class: 'desk-pet-bubble', text, reactive: true, opacity: 0});
    b.clutter_text.line_wrap = true;
    parent.add_child(b);
    if (above && above.get_parent() === parent)
        parent.set_child_above_sibling(b, above);
    const [, w] = b.get_preferred_width(-1);
    const [, h] = b.get_preferred_height(w);
    const mon = Main.layoutManager.monitors.find(m => anchor[0] >= m.x && anchor[0] < m.x + m.width &&
        anchor[1] >= m.y && anchor[1] < m.y + m.height) ?? Main.layoutManager.primaryMonitor;
    const x = Math.min(Math.max(anchor[0] - w / 2, mon.x + 4), mon.x + mon.width - w - 4);
    const y = Math.max(anchor[1] - h - 6, mon.y + Main.panel.height + 4);
    b.set_position(Math.round(x), Math.round(y));
    b.translation_y = 6;
    b.ease({opacity: 255, translation_y: 0, duration: 200, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    b.connect('button-press-event', () => {
        hideBubble();
        return Clutter.EVENT_STOP;
    });
    _bubble = b;
    _timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        _timer = 0;
        hideBubble();
        return GLib.SOURCE_REMOVE;
    });
    if (GLib.getenv('DESK_PET_DEBUG'))
        console.log(`desk-pet bubble=${text.replace(/\n/g, ' | ')}`);
    return b;
}

export function bubbleActor() {
    return _bubble;
}

export function hideBubble(animate = true) {
    if (_timer) {
        GLib.source_remove(_timer);
        _timer = 0;
    }
    const b = _bubble;
    _bubble = null;
    if (!b)
        return;
    if (!animate) {
        b.destroy();
        return;
    }
    b.ease({opacity: 0, duration: 180, mode: Clutter.AnimationMode.EASE_OUT_QUAD, onComplete: () => b.destroy()});
}
