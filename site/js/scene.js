// The hero scene: a drawn desktop where he does four requests in a loop (Telegram with the send card,
// music, scrolling a page, a guide frame), the dots under it jump to one, Esc Esc stops him as in the program.
// Node tests import escStop, so the DOM work and draw.js (which needs ../pet/) wait inside start().
import {TEXTS} from './texts.js';

// two Esc presses within a second stop him, but not while typing in a field or with the scene out of view
export function escStop(lastAt, now, inField, visible) {
    return !inField && visible && now - lastAt < 1000;
}

const typing = el => Boolean(el?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));
const STOP = Symbol('stop');

export async function start(root, lang) {
    const {paint, sprite, loop} = await import('./draw.js');
    const t = key => TEXTS[key]?.[lang] ?? '';
    const $ = s => root.querySelector(s);
    const el = (tag, cls, text) => {
        const e = document.createElement(tag);
        if (cls)
            e.className = cls;
        if (text !== undefined)
            e.textContent = text;
        return e;
    };
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const petEl = $('#pet'), petCv = petEl.querySelector('canvas');
    const aziz = $('#r-aziz'), field = $('#field'), msgs = $('#msgs'), doc = $('#doc'), darksw = $('#darksw');
    const steps = document.querySelector('#steps'), cap = steps.querySelector('.cap');

    // the pet: one animation loop bobs him and blinks; a change of frame or headphones is painted at once
    let frame = 'idle', extra = {};
    const sprites = new Map();
    const image = f => {
        const key = f + (extra.headphones ? '+headphones' : '');
        if (!sprites.has(key))
            sprites.set(key, sprite({}, f, extra));
        return sprites.get(key);
    };
    const pose = (f, e = extra) => {
        frame = f;
        extra = e;
        paint(petCv, {}, frame, extra);
    };
    pose('idle', {});
    loop(petCv, (g, ms) => {
        petCv.style.transform = `translateY(${Math.sin(ms / 500) * 3}px)`;
        g.drawImage(image(frame === 'idle' && ms % 2600 > 2460 ? 'blink' : frame), 0, 0);
    });

    // time that passes only while the scene is on screen and the tab is visible; drop() forgets every wait
    let seen = false, on = false;
    const waits = new Set();
    const arm = w => {
        w.from = performance.now();
        w.id = setTimeout(() => {
            waits.delete(w);
            w.done();
        }, w.left);
    };
    const wait = ms => new Promise(done => {
        const w = {left: ms, done};
        waits.add(w);
        if (on)
            arm(w);
    });
    const drop = () => {
        for (const w of waits)
            clearTimeout(w.id);
        waits.clear();
    };
    const visible = () => seen && !document.hidden;
    const update = () => {
        if (visible() === on)
            return;
        on = visible();
        for (const w of waits)
            if (on) {
                arm(w);
            } else {
                clearTimeout(w.id);
                w.left = Math.max(0, w.left - (performance.now() - w.from));
            }
    };
    new IntersectionObserver(entries => {
        seen = entries[entries.length - 1].isIntersecting;
        update();
    }).observe(root);
    document.addEventListener('visibilitychange', update);

    // where things are, in % of the scene
    const rel = e => {
        const a = root.getBoundingClientRect(), b = e.getBoundingClientRect();
        return {x: (b.left - a.left) / a.width * 100, y: (b.top - a.top) / a.height * 100, w: b.width / a.width * 100, h: b.height / a.height * 100};
    };
    let at = [80, 62];
    const place = (x, y) => {
        at = [x, y];
        petEl.style.left = `${x}%`;
        petEl.style.top = `${y}%`;
    };
    const home = () => place(80, 62);
    const flyTo = (e, dx = 2, dy = -16) => {
        const r = rel(e);
        place(r.x + r.w + dx, r.y + dy);
    };
    // his bubble stands right above where he is going (or beside him, off a window), kept inside the scene
    const say = (text, beside = false) => {
        const s = $('#say');
        if (!text)
            return s.classList.add('off');
        s.textContent = text;
        s.classList.remove('off');
        const w = root.clientWidth, h = root.clientHeight, x = at[0] / 100 * w, y = at[1] / 100 * h;
        const left = beside ? x - s.offsetWidth - 6 : x + petEl.offsetWidth - s.offsetWidth;
        const top = beside ? y + (petEl.offsetHeight - s.offsetHeight) / 2 : y - 44;
        s.style.left = `${Math.max(6, Math.min(left, w - s.offsetWidth - 6))}px`;
        s.style.top = `${Math.max(32, Math.min(top, h - s.offsetHeight - 6))}px`;
    };
    const pf = $('#pf'), pfCap = pf.querySelector('span');
    const frameOn = (e, caption = '') => {
        const r = rel(e);
        Object.assign(pf.style, {display: 'block', left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%`});
        pfCap.textContent = caption;
        pfCap.style.display = caption ? '' : 'none';
    };
    const frameOff = () => { pf.style.display = 'none'; };
    const ask = text => {
        $('#asktext').textContent = text;
        $('#ask').classList.toggle('off', !text);
    };
    const tag = shown => { $('#tag').style.display = shown ? 'block' : 'none'; };
    const show = id => {
        for (const w of ['chat', 'music', 'page', 'prefs'])
            $('#' + w).classList.toggle('off', w !== id);
    };
    const clear = () => {
        for (const c of root.querySelectorAll('.pcard'))
            c.remove();
        frameOff();
        ask('');
        tag(false);
    };

    // the send card: counts down and sends by itself, «Cancel» answers 'no', «Now» sends at once
    const card = (text, secs) => new Promise(answer => {
        const c = el('div', 'pcard'), n = el('span', 'n', String(secs)), b = el('div', 'b');
        const no = el('button', '', t('scene.no')), now = el('button', 'go', t('scene.now'));
        no.type = now.type = 'button';
        b.append(no, now);
        c.append(n, text, b);
        Object.assign(c.style, {left: 'min(38%, calc(100% - 242px))', top: '30%'});
        root.append(c);
        let over = false;
        const done = r => {
            if (over)
                return;
            over = true;
            c.remove();
            answer(r);
        };
        no.addEventListener('click', () => done('no'));
        now.addEventListener('click', () => done('ok'));
        (async () => {
            for (let left = secs - 1; left >= 0; left--) {
                await wait(1000);
                if (over)
                    return;
                n.textContent = String(left);
            }
            done('ok');
        })();
    });

    const msg = (text, mine = false) => el('div', mine ? 'msg me' : 'msg', text);
    for (let i = 1; i <= 9; i++)
        doc.append(el('h4', '', t('scene.doc.h').replace('{n}', i)), el('p', '', t('scene.doc.p')));

    // each scenario: how its window starts, the animated run, and the end state shown with reduced motion
    const SCENES = [
        {
            cap: 'scene.cap.tg', ask: 'scene.ask.tg',
            set() {
                show('chat');
                field.textContent = '';
                msgs.replaceChildren(msg(t('scene.incoming')));
                aziz.classList.remove('sel');
            },
            async run(w) {
                ask(t(this.ask));
                await w(1800);
                ask('');
                flyTo(aziz);
                frameOn(aziz);
                await w(900);
                aziz.classList.add('sel');
                frameOff();
                await w(300);
                flyTo(field, 1, -22);
                frameOn(field);
                await w(700);
                const text = t('scene.msg');
                for (let i = 1; i <= text.length; i++) {
                    field.textContent = text.slice(0, i);
                    await w(45);
                }
                frameOff();
                const r = await card(t('scene.card'), 5);
                if (r === 'no') {
                    say(t('scene.cancelled'));
                    await w(1800);
                    return;
                }
                this.sent();
                await w(2000);
                pose('idle');
            },
            sent() {
                field.textContent = '';
                msgs.append(msg(t('scene.msg'), true));
                pose('happy');
                say(t('scene.sent'));
            },
            end() {
                aziz.classList.add('sel');
                flyTo(field, 1, -22);
                this.sent();
            },
        },
        {
            cap: 'scene.cap.music', ask: 'scene.ask.music',
            set() {
                show('music');
                $('#mstate').textContent = t('scene.paused');
            },
            async run(w) {
                ask(t(this.ask));
                await w(1600);
                ask('');
                this.end();
                await w(2400);
                tag(false);
            },
            end() {
                pose('idle', {headphones: true});
                $('#mstate').textContent = t('scene.playing');
                tag(true);
                say(t('scene.music.on'), true);
            },
        },
        {
            cap: 'scene.cap.scroll', ask: 'scene.ask.scroll',
            set() {
                show('page');
                doc.style.transform = 'translateY(0)';
            },
            async run(w) {
                ask(t(this.ask));
                await w(1400);
                ask('');
                this.end();
                await w(1800);
                tag(false);
            },
            end() {
                tag(true);
                doc.style.transform = 'translateY(-46%)';
            },
        },
        {
            cap: 'scene.cap.guide', ask: 'scene.ask.guide',
            set() {
                show('prefs');
                darksw.classList.remove('on');
            },
            async run(w) {
                ask(t(this.ask));
                await w(1700);
                ask('');
                this.end();
                await w(2400);
                darksw.classList.add('on');
                frameOff();
                pose('happy');
                say(t('scene.did'));
                await w(1500);
                pose('idle');
            },
            end() {
                flyTo($('#dark'), -6, -18);
                frameOn(darksw, t('scene.here'));
                say(t('scene.this'));
            },
        },
    ];

    const dots = SCENES.map((s, i) => {
        const b = el('button');
        b.type = 'button';
        b.setAttribute('aria-label', t(s.cap));
        b.addEventListener('click', () => {
            speak();
            go(i);
        });
        return b;
    });
    cap.before(...dots);

    // the caption is read out only when the visitor changed it (a dot, Esc Esc), never as the loop goes on by itself
    let hush = 0;
    const speak = () => {
        clearTimeout(hush);
        cap.setAttribute('aria-live', 'polite');
        hush = setTimeout(() => cap.setAttribute('aria-live', 'off'), 1000);
    };

    // run: the current scenario's number; every wait of an older one throws, and drop() forgets them anyway
    let run = 0, cur = 0;
    const go = i => {
        const r = ++run;
        cur = i;
        drop();
        root.dataset.state = 'running';
        dots.forEach((b, k) => {
            b.classList.toggle('on', k === i);
            b.setAttribute('aria-pressed', String(k === i));
        });
        cap.textContent = t(SCENES[i].cap);
        clear();
        say('');
        home();
        pose('idle', {});
        const s = SCENES[i];
        s.set();
        if (still) {
            ask(t(s.ask));
            return s.end();
        }
        const w = ms => wait(ms).then(() => {
            if (r !== run)
                throw STOP;
        });
        (async () => {
            await w(700);
            await s.run(w);
            say('');
            home();
            await w(900);
            go((i + 1) % SCENES.length);
        })().catch(e => {
            if (e !== STOP)
                console.error(e);
        });
    };

    // Esc Esc: the step stops where it is, cards and frames go, he says so; after 2.5 s he goes on
    const stop = () => {
        const r = ++run;
        drop();
        clear();
        pose('idle');
        say(t('scene.stopped'));
        speak();
        cap.textContent = t('scene.stopped');
        root.dataset.state = 'stopped';
        wait(2500).then(() => {
            if (r === run)
                go(still ? cur : (cur + 1) % SCENES.length);
        });
    };
    let lastEsc = -Infinity;
    addEventListener('keydown', e => {
        if (e.key !== 'Escape' || e.repeat)
            return;
        const now = performance.now(), inField = typing(e.target), shown = visible();
        if (escStop(lastEsc, now, inField, shown)) {
            lastEsc = -Infinity;
            stop();
        } else {
            lastEsc = inField || !shown ? -Infinity : now;
        }
    });

    go(0);
}
