// What the autopilot shows: a frame around the place (Guide, Preview, before a risky step) and the cards that ask —
// a countdown before sending or closing, a yes-card before deleting, paying or a password. One of each at a time.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {cardStyle, textStyle, monitorAt} from './bubble.js';
import {tr} from './i18n.js';

export const FRAME_PAD = 4;   // the frame stands this far outside the element
const CORNER = 6;             // the pixel corners
export const YES_WAIT_MS = 30000; // a yes-card nobody answers is a no

let _frame = null, _caption = null, _card = null;

export const currentFrame = () => _frame;
export const currentCaption = () => _caption;
export const currentCard = () => _card;

// a frame around rect {x, y, w, h} (stage pixels) in the pet's glow colour, the caption under it; clicks go through it
export function showFrame(rect, caption, color = '#7ec8ff') {
    hideFrame();
    const sf = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const x = Math.round(rect.x - FRAME_PAD), y = Math.round(rect.y - FRAME_PAD);
    const w = Math.round(rect.w + 2 * FRAME_PAD), h = Math.round(rect.h + 2 * FRAME_PAD);
    const f = new St.Widget({style_class: 'desk-pet-frame', reactive: false, x, y, width: w, height: h,
        style: `border-color: ${color};`});
    const c = CORNER * sf;
    for (const [cx, cy] of [[0, 0], [w - c, 0], [0, h - c], [w - c, h - c]])
        f.add_child(new St.Widget({x: cx, y: cy, width: c, height: c, style: `background-color: ${color};`}));
    Main.layoutManager.uiGroup.add_child(f); // not chrome: chrome would take the clicks meant for the window
    _frame = f;
    if (caption) {
        const l = new St.Label({style_class: 'desk-pet-confirm desk-pet-frame-caption', text: caption, reactive: false,
            style: `${cardStyle()} ${textStyle()}`});
        l.clutter_text.line_wrap = true;
        Main.layoutManager.uiGroup.add_child(l);
        const mon = monitorAt(rect.x + rect.w / 2, rect.y + rect.h / 2);
        const [, lw] = l.get_preferred_width(-1), width = Math.min(lw, 360 * sf);
        l.width = width;
        const [, lh] = l.get_preferred_height(width);
        const below = y + h + 6, above = y - lh - 6;
        l.set_position(Math.round(Math.min(Math.max(x, mon.x + 4), mon.x + mon.width - width - 4)),
            Math.round(below + lh <= mon.y + mon.height - 4 ? below : Math.max(above, mon.y + Main.panel.height + 4)));
        _caption = l;
    }
}

export function hideFrame() {
    _frame?.destroy();
    _caption?.destroy();
    _frame = _caption = null;
}

// kind 'countdown': "Cancel" / "Now · 5", goes on by itself after `seconds`; kind 'yes': "No" / "Yes", silence = no after `wait` ms.
// near: [x, y] of the pet's head (the card stands above it), else the middle of the screen. done('ok' | 'no'), once.
export function showCard({kind, text, seconds = 5, wait = YES_WAIT_MS, near = null}, done) {
    hideCard();
    const sf = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    const card = new St.BoxLayout({style_class: 'desk-pet-confirm desk-pet-pilot-card', orientation: Clutter.Orientation.VERTICAL,
        reactive: true, opacity: 0, style: cardStyle()});
    const title = new St.Label({style_class: 'desk-pet-confirm-title', text, style: textStyle()});
    title.clutter_text.line_wrap = true;
    card.add_child(title);
    const row = new St.BoxLayout({style_class: 'desk-pet-confirm-row', x_align: Clutter.ActorAlign.END});
    const countdown = kind === 'countdown';
    const no = new St.Button({style_class: 'desk-pet-btn', can_focus: true, style: textStyle(),
        label: countdown ? tr('Отмена', 'Cancel', 'Bekor qilish') : tr('Нет', 'No', "Yo'q")});
    const yes = new St.Button({style_class: 'desk-pet-btn desk-pet-btn-primary', can_focus: true,
        label: countdown ? tr('Сейчас', 'Now', 'Hozir') : tr('Да', 'Yes', 'Ha')});
    row.add_child(no);
    row.add_child(yes);
    let counter = null;
    if (countdown) {
        counter = new St.Label({style_class: 'desk-pet-pilot-count', text: String(seconds), y_align: Clutter.ActorAlign.CENTER, style: textStyle(true)});
        row.insert_child_at_index(counter, 0);
    }
    card.add_child(row);

    let left = seconds, tick = 0, timeout = 0, over = false;
    const finish = answer => {
        if (over)
            return;
        over = true;
        if (tick)
            GLib.source_remove(tick);
        if (timeout)
            GLib.source_remove(timeout);
        tick = timeout = 0;
        if (_card?.actor === card)
            _card = null;
        card.reactive = false;
        card.ease({opacity: 0, duration: 150, mode: Clutter.AnimationMode.EASE_OUT_QUAD, onComplete: () => card.destroy()});
        done(answer);
    };
    no.connect('clicked', () => finish('no'));
    yes.connect('clicked', () => finish('ok'));
    if (countdown) {
        tick = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
            left -= 1;
            counter.text = String(Math.max(left, 0));
            if (left > 0)
                return GLib.SOURCE_CONTINUE;
            tick = 0;
            finish('ok');
            return GLib.SOURCE_REMOVE;
        });
    } else {
        timeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, wait, () => {
            timeout = 0;
            finish('no');
            return GLib.SOURCE_REMOVE;
        });
    }

    // a full-screen window would hide it (see showUndo)
    global.compositor.disable_unredirect();
    card.connect('destroy', () => global.compositor.enable_unredirect());
    Main.layoutManager.addTopChrome(card);
    card.width = 380 * sf;
    const [, h] = card.get_preferred_height(card.width);
    const mon = near ? monitorAt(...near) : Main.layoutManager.primaryMonitor;
    const [ax, ay] = near ?? [mon.x + mon.width / 2, mon.y + mon.height / 2 + h / 2];
    card.set_position(Math.round(Math.min(Math.max(ax - card.width / 2, mon.x + 8), mon.x + mon.width - card.width - 8)),
        Math.round(Math.min(Math.max(ay - h - 8, mon.y + Main.panel.height + 4), mon.y + mon.height - h - 8)));
    card.ease({opacity: 255, duration: 150, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    // the user touched the mouse: the countdown stops and waits for a button; silence is a no
    const hold = () => {
        if (!tick || over)
            return;
        GLib.source_remove(tick);
        tick = 0;
        counter.text = tr('жду', 'waiting', 'kutyapman');
        timeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, wait, () => {
            timeout = 0;
            finish('no');
            return GLib.SOURCE_REMOVE;
        });
    };
    _card = {actor: card, buttons: countdown ? {cancel: no, now: yes} : {no, yes}, counter, hold, close: () => finish('no')};
    return _card;
}

// closes the card: whoever waits gets "no" (the Pilot turns it into "stopped" when it was a stop)
export function hideCard() {
    const c = _card;
    _card = null;
    c?.close();
}
