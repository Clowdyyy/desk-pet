// One small speech bubble at a time.
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {bubbleColors} from './sprites.js';

let _bubble = null, _timer = 0, _skin = 'classic';

// speech, the input box and confirmations wear the colours of his skin
export function setBubbleSkin(skin) {
    _skin = skin;
}

export const cardStyle = () => {
    const c = bubbleColors(_skin);
    return `background-color: ${c.bg}; border-color: ${c.border};`;
};
export const textStyle = (dim = false) => `color: ${bubbleColors(_skin)[dim ? 'dim' : 'text']};`;

export const monitorAt = (x, y) => Main.layoutManager.monitors.find(m => x >= m.x && x < m.x + m.width && y >= m.y && y < m.y + m.height) ??
    Main.layoutManager.primaryMonitor;

// above his head (y); near the top of the monitor, where there is no room, below his feet: never over him
export function cardY(y, h, mon, feet, gap = 8) {
    const top = mon.y + Main.panel.height + 4;
    return Math.round(y - h - gap >= top ? y - h - gap : feet + h + gap <= mon.y + mon.height ? feet + gap : top);
}

// keeps a card where place() puts it while he moves: in flight, or when he is carried
export function follow(card, pet, place) {
    place();
    if (pet)
        pet.connectObject('notify::x', place, 'notify::y', place, card);
}

// parent: actor container (window_group for desktop, uiGroup for peek); above: sibling to sit over
// quote: optional small dim line above the text (what the user said)
export function showBubble(parent, above, anchor, text, ms = 4000, quote = null) {
    hideBubble(false);
    const sf = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const b = new St.BoxLayout({style_class: 'desk-pet-bubble', orientation: Clutter.Orientation.VERTICAL, reactive: true, opacity: 0, style: cardStyle()});
    if (quote) {
        const q = new St.Label({style_class: 'desk-pet-bubble-quote', text: quote, style: textStyle(true)});
        q.clutter_text.line_wrap = true;
        b.add_child(q);
    }
    const label = new St.Label({style_class: 'desk-pet-bubble-text', text, style: textStyle()});
    label.clutter_text.line_wrap = true;
    b.add_child(label);
    b._label = label;
    parent.add_child(b);
    if (above && above.get_parent() === parent)
        parent.set_child_above_sibling(b, above);
    let [, w] = b.get_preferred_width(-1);
    const maxW = 400 * sf;
    if (w > maxW) { // long answers wrap instead of stretching across the screen
        w = maxW;
        b.width = w;
    }
    const [, h] = b.get_preferred_height(w);
    const dx = anchor[0] - (above?.x ?? 0), dy = anchor[1] - (above?.y ?? 0);
    follow(b, above, () => {
        const ax = (above?.x ?? 0) + dx, ay = (above?.y ?? 0) + dy, mon = monitorAt(ax, ay);
        const x = Math.min(Math.max(ax - w / 2, mon.x + 4), mon.x + mon.width - w - 4);
        b.set_position(Math.round(x), cardY(ay, h, mon, above ? above.y + above.height : ay));
    });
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

// update the text of the bubble that is showing (thinking dots)
export function setBubbleText(text) {
    if (_bubble)
        _bubble._label.text = text;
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

// ---------- a card with one button, for taking something back ----------
let _undo = null, _undoTimer = 0;

export function showUndo([ax, ay], text, button, ms, onUndo) {
    hideUndo(false);
    const card = new St.BoxLayout({style_class: 'desk-pet-confirm desk-pet-undo', reactive: true, opacity: 0, style: cardStyle()});
    card.add_child(new St.Label({style_class: 'desk-pet-confirm-title', text, style: textStyle(), y_align: Clutter.ActorAlign.CENTER}));
    const b = new St.Button({style_class: 'desk-pet-btn desk-pet-btn-primary', label: button, can_focus: true});
    b.connect('clicked', () => {
        hideUndo();
        onUndo();
    });
    card.add_child(b);
    // he is gone and no longer asks for this himself: a window that fills the monitor would hide the card (see pet.js)
    global.compositor.disable_unredirect();
    card.connect('destroy', () => global.compositor.enable_unredirect());
    Main.layoutManager.addTopChrome(card);
    const [, w] = card.get_preferred_width(-1), [, h] = card.get_preferred_height(w);
    const mon = monitorAt(ax, ay);
    card.set_position(Math.round(Math.min(Math.max(ax - w / 2, mon.x + 4), mon.x + mon.width - w - 4)),
        Math.round(Math.min(Math.max(ay, mon.y + Main.panel.height + 4), mon.y + mon.height - h - 8)));
    card.ease({opacity: 255, duration: 200, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    _undo = card;
    _undoTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        _undoTimer = 0;
        hideUndo();
        return GLib.SOURCE_REMOVE;
    });
}

export function hideUndo(animate = true) {
    if (_undoTimer)
        GLib.source_remove(_undoTimer);
    _undoTimer = 0;
    const c = _undo;
    _undo = null;
    if (!c)
        return;
    c.reactive = false;
    if (animate)
        c.ease({opacity: 0, duration: 180, mode: Clutter.AnimationMode.EASE_OUT_QUAD, onComplete: () => c.destroy()});
    else
        c.destroy();
}
