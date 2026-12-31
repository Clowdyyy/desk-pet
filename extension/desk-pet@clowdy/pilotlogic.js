// The autopilot's arithmetic, free of the shell so the tests can run it.

// The centre of an element: box in the window's own pixels -> stage pixels.
// scale: physical / logical pixels of that app (1 for Wayland apps, may be 1.25… for an X11 app on a scaled screen).
export function toScreen(box, win, scale = 1) {
    const [bx, by, bw, bh] = box, s = scale || 1;
    return [Math.round(win[0] + (bx + bw / 2) / s), Math.round(win[1] + (by + bh / 2) / s)];
}

// How much bigger the app says its window is than the shell sees it: steps of 0.25, near 1 is 1.
export function scaleOf(appSize, winSize) {
    if (!appSize?.[0] || !winSize?.[0])
        return 1;
    const r = Math.round(appSize[0] / winSize[0] * 4) / 4;
    return r >= 1.25 && r <= 3 ? r : 1;
}

const KEYS = {
    ctrl: 'Control_L', control: 'Control_L', shift: 'Shift_L', alt: 'Alt_L', super: 'Super_L', win: 'Super_L', meta: 'Super_L', cmd: 'Super_L',
    enter: 'Return', return: 'Return', esc: 'Escape', escape: 'Escape', tab: 'Tab', space: 'space', backspace: 'BackSpace',
    delete: 'Delete', del: 'Delete', insert: 'Insert', up: 'Up', down: 'Down', left: 'Left', right: 'Right', home: 'Home', end: 'End',
    pageup: 'Page_Up', page_up: 'Page_Up', pagedown: 'Page_Down', page_down: 'Page_Down', menu: 'Menu', kp_enter: 'KP_Enter',
    plus: 'plus', minus: 'minus', comma: 'comma', period: 'period', slash: 'slash',
};

// "ctrl+shift+t" -> ['Control_L', 'Shift_L', 't']; anything it does not know -> [] (nothing is pressed)
export function parseCombo(text) {
    const parts = String(text ?? '').split('+').map(p => p.trim());
    const out = [];
    for (const p of parts) {
        const k = p.toLowerCase();
        if (KEYS[k])
            out.push(KEYS[k]);
        else if (/^f([1-9]|1[0-2])$/.test(k))
            out.push(k.toUpperCase());
        else if (/^[a-z0-9]$/.test(k))
            out.push(k);
        else
            return [];
    }
    return out;
}

// Where the pet hovers by a target (stage rect {x, y, w, h}) without hiding it: right, left, below, above, else a far corner.
export function beside(t, size, mon, gap = 12) {
    const [pw, ph] = size;
    const clamp = (x, y) => [Math.round(Math.max(mon.x, Math.min(x, mon.x + mon.width - pw))), Math.round(Math.max(mon.y, Math.min(y, mon.y + mon.height - ph)))];
    const free = p => !(p[0] < t.x + t.w && p[0] + pw > t.x && p[1] < t.y + t.h && p[1] + ph > t.y);
    const cy = t.y + t.h / 2 - ph / 2, cx = t.x + t.w / 2 - pw / 2;
    for (const p of [clamp(t.x + t.w + gap, cy), clamp(t.x - gap - pw, cy), clamp(cx, t.y + t.h + gap), clamp(cx, t.y - gap - ph)]) {
        if (free(p))
            return p;
    }
    const corners = [clamp(mon.x, mon.y), clamp(mon.x + mon.width, mon.y), clamp(mon.x, mon.y + mon.height), clamp(mon.x + mon.width, mon.y + mon.height)];
    return corners.find(free) ?? corners[0];
}

// The real mouse moved away from where we last put it: the user has taken over.
const BUTTONS = (1 << 8) | (1 << 9) | (1 << 10); // Clutter's BUTTON1..3_MASK

// One look at the user's hands (every 50 ms) -> null | 'click' | 'keys'. Moving the mouse is never a stop:
// the idle time restarts on motion too, so a restart only counts when the pointer stood still since the last look.
export function userTook({prev, now, idle, lastIdle, mods, mine}) {
    if (mine)
        return null;
    if (mods & BUTTONS)
        return 'click';
    const still = !prev || Math.hypot(now[0] - prev[0], now[1] - prev[1]) < 1;
    return idle < lastIdle && still ? 'keys' : null;
}

export function isTakeover(ours, now, tolerance = 8) {
    if (!ours)
        return false;
    return Math.hypot(now[0] - ours[0], now[1] - ours[1]) > tolerance;
}
