// The small pictures: logo pets, how it works, the modes view, states with their props, flames, audience pets.
// Everything is the pet's own sprites and a few drawn pixels; t(key) gives the page's words.
import {flameSprite} from '../pet/sprites.js';
import {loop, paint, put, sprite} from './draw.js';

const INK = '#1c1638', FRAME = '#3f78e0', CARD = '#fff0a8';
const $ = s => document.querySelector(s);
const rr = (g, x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
};
const write = (g, text, x, y, size, color = INK) => {
    g.font = `${size}px Tiny5`;
    g.fillStyle = color;
    g.fillText(text, x, y);
};
const width = (g, text, size) => {
    g.font = `${size}px Tiny5`;
    return Math.ceil(g.measureText(text).width);
};
const bob = (t, k = 0) => Math.sin(t / 400 + k) * 2;

function how(t) {
    const S = {idle: sprite(), boo: sprite({}, 'boo'), look_l: sprite({}, 'look_l')};
    const hi = t('pic.hi'), names = [t('scene.contact'), t('scene.c2'), t('pic.field')];
    const typed = t('pic.typed'), sending = t('pic.sending'), no = t('scene.no'), now = t('scene.now');

    // he hears his name
    loop($('#h1'), (g, tm) => {
        const w = Math.min(84, width(g, hi, 10) + 12);
        g.drawImage(S.boo, 100, 26 + bob(tm), 40, 40);
        rr(g, 12, 18, w, 26, '#fff');
        rr(g, 12, 44, 6, 6, '#fff');
        write(g, hi, 18, 35, 10);
        for (let i = 0; i < 3; i++)
            rr(g, 90 - i * 6, 52, 3, 3 + ((tm / 150 + i) % 3) * 3, FRAME);
    });
    // he reads the window's buttons one by one
    loop($('#h2'), (g, tm) => {
        rr(g, 10, 10, 96, 60, INK);
        rr(g, 11, 11, 94, 58, '#fff');
        rr(g, 11, 11, 94, 8, INK);
        names.forEach((name, i) => {
            rr(g, 16, 24 + i * 14, 50, 10, i === Math.floor(tm / 800) % 3 ? '#cfe0ff' : '#eef1fb');
            write(g, name, 19, 32 + i * 14, 8);
        });
        g.drawImage(S.look_l, 112, 24 + bob(tm), 36, 36);
    });
    // he types (the still picture, at t = 0, shows the words typed)
    loop($('#h3'), (g, tm) => {
        rr(g, 10, 44, 100, 16, '#c9d3e6');
        rr(g, 11, 45, 98, 14, '#fff');
        write(g, typed.slice(0, (Math.floor(tm / 120) + typed.length) % (typed.length + 8)), 14, 55, 9);
        g.drawImage(S.idle, 108, 14 + bob(tm), 36, 36);
    });
    // the card counts down before he sends; it grows to fit the words of each language
    loop($('#h4'), (g, tm) => {
        const b1 = width(g, no, 8) + 6, b2 = width(g, now, 8) + 6;
        const w = Math.max(88, b1 + b2 + 14, width(g, sending, 9) + 26);
        rr(g, 10, 16, w + 4, 46, INK);
        rr(g, 12, 18, w, 42, CARD);
        write(g, sending, 16, 30, 9);
        write(g, String(5 - Math.floor(tm / 1000) % 6), 12 + w - 14, 32, 18);
        rr(g, 16, 42, b1, 12, '#fff');
        rr(g, 22 + b1, 42, b2, 12, INK);
        write(g, no, 19, 51, 8);
        write(g, now, 25 + b1, 51, 8, '#fff');
        g.drawImage(S.idle, Math.min(124, w + 22), 22 + bob(tm), 36, 36);
    });
}

function modes(t) {
    const win = inner => `<div class="win" style="left:6%;top:8%;width:62%;height:82%"><div class="tb">${t('scene.app.tg')}</div>${inner}</div>`;
    const row = sel => `<div class="row${sel ? ' sel' : ''}"><div class="ava" style="background:#3f78e0">${t('scene.contact.ava')}</div>${t('scene.contact')}</div>`;
    const buttons = (a, b) => `<div class="b"><button tabindex="-1">${a}</button><button class="go" tabindex="-1">${b}</button></div>`;
    const VIEW = {
        auto: win(`<div style="padding:10px">${row(true)}<div style="margin-top:120px;border:1px solid #dde1ec;border-radius:9px;padding:8px">${t('scene.msg')}</div></div>`)
            + `<div class="pcard" style="left:52%;top:52%;max-width:46%">${t('pic.sendto')}<span class="n">3</span>${buttons(t('scene.no'), t('scene.now'))}</div>`,
        guide: win(`<div style="padding:10px">${row(false)}</div>`)
            + `<div class="pframe" style="display:block;left:7.6%;top:21%;width:58%;height:12%"><b></b><i></i><i></i><i></i><i></i><span>${t('pic.click')}</span></div>`,
        plan: win('')
            + `<div class="pcard" style="left:44%;top:22%;width:280px;max-width:54%;background:#fff">${t('pic.plan')}<br>${t('pic.plan1')}<br>${t('pic.plan2')}<br>${t('pic.plan3')}${buttons(t('pic.no'), t('pic.yes'))}</div>`,
    };
    const view = $('#mview'), tabs = document.querySelectorAll('#mtabs button');
    // a picture of the mode: the tab's own words say what it shows
    view.setAttribute('aria-hidden', 'true');
    const show = m => {
        view.innerHTML = VIEW[m] + '<div style="position:absolute;right:6%;bottom:10%;width:90px;height:90px"><canvas class="px" width="24" height="24" style="width:100%;height:100%"></canvas></div>';
        paint(view.querySelector('canvas'), {}, m === 'plan' ? 'look_l' : 'idle');
        tabs.forEach(b => {
            b.classList.toggle('on', b.dataset.m === m);
            b.setAttribute('aria-pressed', String(b.dataset.m === m));
        });
    };
    tabs.forEach(b => b.addEventListener('click', () => show(b.dataset.m)));
    show('auto');
}

// what each state holds next to him, in the order of the cards
const PROPS = [
    () => {},
    // listening: a sound wave
    (g, t) => {
        for (let i = 0; i < 3; i++) {
            const h = 2 + ((Math.floor(t / 160) + i) % 3) * 2;
            rr(g, 30 + i * 3, 14 - h / 2, 2, h, FRAME);
        }
    },
    // thinking: a speech bubble filling with dots
    (g, t) => {
        rr(g, 27, 2, 12, 7, '#fff');
        rr(g, 27, 2, 12, 1, INK);
        rr(g, 27, 8, 12, 1, INK);
        rr(g, 27, 2, 1, 7, INK);
        rr(g, 38, 2, 1, 7, INK);
        for (let i = 0; i < 3; i++)
            if (Math.floor(t / 300) % 4 > i)
                rr(g, 29 + i * 3, 5, 2, 2, INK);
        rr(g, 26, 10, 2, 2, '#fff');
    },
    // doing: the corners of his frame around a button
    (g, t) => {
        for (const [x, y] of [[28, 18], [37, 18], [28, 25], [37, 25]])
            rr(g, x, y, 2, 2, FRAME);
        if (Math.floor(t / 300) % 2) {
            rr(g, 30, 18, 7, 1, FRAME);
            rr(g, 30, 26, 7, 1, FRAME);
        }
    },
    // waiting for yes: a risky step's card asks and waits, it counts nothing down (silence means no)
    g => {
        rr(g, 27, 3, 12, 10, INK);
        rr(g, 28, 4, 10, 8, CARD);
        g.textBaseline = 'top';
        write(g, '?', 31, 3, 8);
    },
    // stopped: the Esc key
    g => {
        rr(g, 26, 4, 14, 9, INK);
        rr(g, 27, 5, 12, 6, '#fff');
        g.textBaseline = 'top';
        write(g, 'Esc', 28, 4, 6);
    },
    // headphones on: a note
    (g, t) => {
        const y = 4 + Math.sin(t / 300) * 2;
        rr(g, 32, y, 1, 5, INK);
        rr(g, 30, y + 4, 3, 2, INK);
        rr(g, 32, y, 3, 1, INK);
    },
    // asleep: a z drifting up
    (g, t) => {
        const k = (t / 900) % 1;
        g.textBaseline = 'top';
        g.globalAlpha = 1 - k;
        write(g, 'z', 30 + k * 4, 10 - k * 8, 7, '#4a4470');
        g.globalAlpha = 1;
    },
];

function states() {
    document.querySelectorAll('#statesgrid canvas').forEach((c, i) => {
        const pet = sprite({}, c.dataset.frame, JSON.parse(c.dataset.extra ?? '{}'));
        const prop = PROPS[i] ?? PROPS[0];
        loop(c, (g, t) => {
            g.textBaseline = 'alphabetic';
            g.drawImage(pet, 0, 6 + Math.round(Math.sin(t / 500 + i)));
            prop(g, t);
        });
    });
    document.querySelectorAll('#flames canvas').forEach(c => put(c, flameSprite(c.dataset.k, c.dataset.l)));
}

export function start(t) {
    paint($('#logo'));
    paint($('#logo2'));
    how(t);
    modes(t);
    states();
    document.querySelectorAll('#who canvas').forEach(c => paint(c, JSON.parse(c.dataset.look)));
}
