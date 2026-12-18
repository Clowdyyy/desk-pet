// Everything he says: bubbles, questions with buttons, the line to type in, the progress bar.
import {bubbleColors, glowColor} from './shared/sprites.js';
import {W, H} from './ghost.js';

const card = document.getElementById('card');
let timer = 0, onClose = null, kind = '', beside = null; // beside: decided once, when the menu opens

export const cardKind = () => kind;

export function colours(s) {
    const c = bubbleColors(s.skin), root = document.documentElement.style;
    const n = glowColor(s.tint), [r, g, b] = [n >> 16, n >> 8 & 255, n & 255], mix = k => `rgb(${[r, g, b].map(v => Math.round(v * k)).join()})`;
    for (const [k, v] of Object.entries({bg: c.bg, border: c.border, text: c.text, dim: c.dim, hover: c.hover, fill: mix(0.72), fill2: mix(0.6)}))
        root.setProperty(`--${k}`, v);
}

export function el(tag, cls = '', text = '') {
    const e = document.createElement(tag);
    if (cls)
        e.className = cls;
    if (text)
        e.textContent = text; // never HTML: answers and release notes are somebody else's text
    return e;
}

// above him, or below when there is no room; the menu is tall, so it may also stand beside him; always on the monitor
export function position(ghost) {
    if (card.hidden)
        return;
    const r = ghost.room(), top = H / 2 - ghost.size / 2 + (ghost.s.hat === 'none' ? 2 * ghost.cell : 0);
    const under = H / 2 + ghost.size / 2, above = top - 8 - Math.max(r.top, 0), below = Math.min(r.bottom, H) - under - 4;
    const left = Math.max(r.left, 0) + 4, right = Math.min(r.right, W) - 4;
    if (kind === 'menu') {
        card.style.setProperty('--max', 'none');
        const h = card.offsetHeight, w = card.offsetWidth, reach = ghost.size / 2 + 30; // past the flames
        beside ??= h > Math.max(above, below);
        if (beside) {
            const lo = Math.max(r.top, 0) + 4, hi = Math.min(r.bottom, H) - 4, x = W / 2 - reach - w >= left ? W / 2 - reach - w : Math.min(W / 2 + reach, right - w);
            card.style.setProperty('--max', `${hi - lo}px`);
            card.style.transform = `translate(${Math.round(x)}px,${Math.round(Math.max(lo, Math.min(H / 2 - h / 2, hi - h)))}px)`;
            return;
        }
    }
    const most = kind === 'menu' ? 600 : 330;
    card.style.setProperty('--max', `${most}px`);
    const up = card.offsetHeight <= above || above >= below;
    card.style.setProperty('--max', `${Math.max(60, Math.min(most, up ? above : below))}px`); // a long answer scrolls
    const w = card.offsetWidth, y = up ? top - 8 - card.offsetHeight : under;
    const x = Math.min(Math.max(W / 2 - w / 2, left), right - w);
    card.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
}

export function show(ghost, name, parts, {ms = 0, closed = null} = {}) {
    close();
    kind = name;
    onClose = closed;
    beside = null;
    card.classList.toggle('menu', name === 'menu');
    const box = el('div');
    box.append(...parts.filter(Boolean));
    card.replaceChildren(box);
    card.hidden = false;
    position(ghost);
    card.animate([{opacity: 0}, {opacity: 1}], 160);
    if (ms)
        timer = setTimeout(() => close(), ms);
    ghost.changed?.();
}

export function close() {
    clearTimeout(timer);
    const f = onClose;
    onClose = null;
    kind = '';
    card.hidden = true;
    card.replaceChildren();
    f?.();
}

export function buttons(...list) {
    const row = el('div', 'row');
    for (const [text, fn, main] of list) {
        const b = el('button', main ? 'btn main' : 'btn', text);
        b.onclick = e => {
            e.stopPropagation();
            fn();
        };
        row.append(b);
    }
    return row;
}
