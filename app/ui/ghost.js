// His body: frames, hovering, small moves and flying. The same moves as in pet.js and bob.js of the GNOME version.
import {petSprite, glowSprite, glowColor, TURNS} from './shared/sprites.js';
import {bezier, flightEase, flightPath} from './shared/logic.js';
import {GLOW_OPACITY, OPACITY} from './shared/options.js';
import {call, log} from './bridge.js';
import {cellOf, lookOf, paint} from './draw.js';

// the window: 820 x 860 (PET_W and PET_H in main.rs), but Windows makes it smaller on a small screen
export let W = innerWidth || 820, H = innerHeight || 860;
addEventListener('resize', () => {
    W = innerWidth || W;
    H = innerHeight || H;
});
const STEP_MS = {smooth: 33, eco: 160};
export const rnd = (a, b) => a + Math.random() * (b - a);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const $ = id => document.getElementById(id);

export class Ghost {
    constructor(settings) {
        this.s = settings;
        this.x = 0; // the centre, in real screen pixels
        this.y = 0;
        this.screens = [];
        this._base = 'idle';
        this._temp = null;
        this._gaze = 0;
        this._timers = new Map();
        this._sparks = [];
        this.look();
    }

    // ---------- look ----------
    look() {
        const s = this.s, look = lookOf(s), cell = cellOf(s.size), id = JSON.stringify([look, cell, s.tint, s.opacity]);
        if (id === this._id)
            return false;
        const first = !this._id;
        this._id = id;
        this.cell = cell;
        this.size = 24 * cell;
        $('pet').style.setProperty('--cell', `${cell}px`);
        paint($('glow'), glowSprite(look.shape, s.tint));
        $('glow').style.opacity = GLOW_OPACITY / 255;
        this.fade(this._fade ?? 1);
        this._show(this._temp ?? this._resting());
        if (!first)
            this.pop();
        return true;
    }

    fade(f) {
        this._fade = f;
        $('art').style.opacity = OPACITY[this.s.opacity] * f;
    }

    _show(frame) {
        if (frame !== this._shown)
            log(`frame ${frame}`);
        this._shown = frame;
        paint($('art'), petSprite(lookOf(this.s), frame));
    }

    _resting() {
        return this._base === 'idle' && this._gaze && this.s.gaze ? this._gaze < 0 ? 'look_l' : 'look_r' : this._base;
    }

    base(frame) {
        this._base = frame;
        if (!this._temp)
            this._show(this._resting());
    }

    get resting() {
        return this._base === 'idle' && !this._temp && !this._flight && !this.held;
    }

    gaze(side) {
        this._gaze = side;
        if (!this._temp)
            this._show(this._resting());
    }

    frame(name, ms = 600) {
        this._temp = name;
        this._show(name);
        this.later('temp', ms, () => this.unframe());
    }

    unframe() {
        this.later('temp');
        this._temp = null;
        this._show(this._resting());
    }

    // one timer per name; without a function: only cancel it
    later(name, ms, fn) {
        clearTimeout(this._timers.get(name));
        this._timers.delete(name);
        if (fn) {
            this._timers.set(name, setTimeout(() => {
                this._timers.delete(name);
                fn();
            }, ms));
        }
    }

    waits(name) {
        return this._timers.has(name);
    }

    // ---------- hovering: 30 small steps a second, or whole pixels from the battery ----------
    bob(mode) {
        if (calm.matches)
            mode = 'off';
        if (mode === this._bob)
            return;
        this._bob = mode;
        clearInterval(this._clock);
        const all = [[$('rig'), 5, 1700], [$('flame0'), 7, 2100], [$('flame1'), 7, 2500]];
        if (mode === 'off') {
            all.forEach(([el]) => {
                el.style.transform = '';
            });
            return;
        }
        this._t0 ??= performance.now();
        const shown = new Map();
        this._clock = setInterval(() => {
            const t = performance.now() - this._t0;
            for (const [el, amp, half] of all) {
                let y = -amp * (1 - Math.cos(t / half * Math.PI)) / 2;
                if (mode === 'eco')
                    y = Math.round(y);
                if (Math.abs((shown.get(el) ?? 99) - y) < 0.08)
                    continue;
                shown.set(el, y);
                el.style.transform = `translateY(${y.toFixed(2)}px)`;
            }
        }, STEP_MS[mode]);
    }

    // ---------- short moves ----------
    _move(id, frames, duration, easing = 'ease-in-out') {
        $(id).getAnimations().forEach(a => a.cancel());
        if (!calm.matches)
            $(id).animate(frames, {duration, easing});
    }

    hop() {
        this._move('inner', [{translate: '0 0', easing: 'ease-out'}, {translate: '0 -10px', offset: 0.33, easing: 'ease-in'}, {translate: '0 0', offset: 0.62, easing: 'ease-out'},
            {translate: '0 -3px', offset: 0.78, easing: 'ease-in'}, {translate: '0 0'}], 480);
    }

    pop(k = 1) {
        this._move('inner', [{scale: `${1 + 0.1 * k} ${1 - 0.12 * k}`}, {scale: `${1 - 0.04 * k} ${1 + 0.05 * k}`, offset: 0.35}, {scale: `${1 + 0.02 * k} ${1 - 0.02 * k}`, offset: 0.65}, {scale: '1 1'}], 520);
    }

    sway() {
        this._move('tilt', [{rotate: '0deg'}, {rotate: '5deg', offset: 0.25}, {rotate: '-5deg', offset: 0.75}, {rotate: '0deg'}], 1200);
    }

    lean(deg, ms = 0) {
        const t = $('tilt');
        t.style.transition = ms ? `transform ${ms}ms cubic-bezier(.3,1.5,.6,1)` : '';
        t.style.transform = deg ? `rotate(${deg.toFixed(1)}deg)` : '';
    }

    spin(turns = 1, then = null) {
        if (calm.matches)
            return then?.();
        let n = 0;
        const step = () => {
            if (n && this._temp !== `turn${n % TURNS}`)
                return;
            if (++n >= TURNS * turns) {
                this.unframe();
                then?.();
                return;
            }
            this._temp = `turn${n % TURNS}`;
            this._show(this._temp);
            this.later('temp', 65, step);
        };
        step();
    }

    gesture(which = null) {
        const all = {
            stretch: () => {
                this.frame('stretch', 450);
                this.later('gesture2', 460, () => this.resting && this.pop());
            },
            yawn: () => this.frame('yawn', 1100),
            hop: () => {
                this.frame('happy', 900);
                this.hop();
            },
            spin: () => this.spin(),
            sway: () => this.sway(),
            boo: () => {
                this.frame('boo', 700);
                this.pop(0.7);
            },
        };
        const names = Object.keys(all);
        all[which ?? names[Math.floor(Math.random() * names.length)]]();
    }

    // blinks, looks around, stretches
    live() {
        const k = {calm: 1.8, normal: 1, lively: 0.45}[this.s.liveliness];
        this.later('blink', rnd(6000, 14000), () => {
            if (this.resting)
                this.frame('blink', 150);
            this.live();
        });
        const arm = (name, ms, fn) => this.waits(name) || this.later(name, ms, () => this.resting && !document.body.classList.contains('over') && fn());
        arm('glance', rnd(30000, 60000) * k, () => this.frame(Math.random() < 0.5 ? 'look_l' : 'look_r', 1200));
        if (this.s.liveliness !== 'calm')
            arm('gesture', rnd(100000, 220000) * k, () => this.gesture());
    }

    rest() {
        ['blink', 'glance', 'gesture', 'gesture2'].forEach(n => this.later(n));
    }

    // ---------- place ----------
    async readScreens() {
        this.screens = await call('monitors');
    }

    // the monitor he is on, or the nearest one
    screen(x = this.x, y = this.y) {
        const far = m => Math.hypot(Math.max(m.x - x, 0, x - m.x - m.w), Math.max(m.y - y, 0, y - m.y - m.h));
        return [...this.screens].sort((a, b) => far(a) - far(b))[0] ?? {name: '', x: 0, y: 0, w: 1280, h: 720, scale: 1, primary: true};
    }

    put(x, y) {
        this.x = x;
        this.y = y;
        this._trail();
        this.moved?.();
        return call('place', {x, y});
    }

    // the whole of him stays on the monitor
    inside(x, y, m = this.screen(x, y)) {
        const r = this.size / 2 * m.scale;
        return [Math.min(Math.max(x, m.x + r), Math.max(m.x + r, m.x + m.w - r)), Math.min(Math.max(y, m.y + r), Math.max(m.y + r, m.y + m.h - r))];
    }

    // saved as the distance to the right and bottom edge: survives another resolution
    home() {
        const p = this.s.pos, m = this.screens.find(n => n.name === p?.monitor) ?? this.screens.find(n => n.primary) ?? this.screen();
        const right = Number.isFinite(p?.right) ? p.right : 110, bottom = Number.isFinite(p?.bottom) ? p.bottom : 90;
        return this.inside(m.x + m.w - right * m.scale, m.y + m.h - bottom * m.scale, m);
    }

    homeHere() {
        const m = this.screen();
        return {monitor: m.name, right: Math.round((m.x + m.w - this.x) / m.scale), bottom: Math.round((m.y + m.h - this.y) / m.scale)};
    }

    // the monitor as seen from the window: where a bubble may go
    room() {
        const m = this.screen();
        return {left: (m.x - this.x) / m.scale + W / 2, top: (m.y - this.y) / m.scale + H / 2, right: (m.x + m.w - this.x) / m.scale + W / 2, bottom: (m.y + m.h - this.y) / m.scale + H / 2};
    }

    // ---------- flying ----------
    get flying() {
        return !!this._flight;
    }

    stop() {
        this.later('stay');
        if (!this._flight)
            return;
        cancelAnimationFrame(this._flight.raf);
        this._flight = null;
        this.lean(0, 250);
    }

    fly(x, y, then = null, fast = false) {
        this.stop();
        [x, y] = this.inside(x, y);
        const from = [this.x, this.y], sf = this.screen().scale, dist = Math.hypot(x - from[0], y - from[1]);
        if (dist < 4 || calm.matches) {
            this.put(x, y);
            then?.();
            return;
        }
        const ms = fast ? Math.min(1700, 650 + dist / sf * 0.55) : Math.min(9000, 2200 + dist / sf * 5.5);
        const path = flightPath(from, [x, y], Math.min(130 * sf, dist * 0.28), fast ? 0 : rnd(-0.18, 0.18) * dist);
        const f = this._flight = {raf: 0}, t0 = performance.now();
        let last = from, lastT = 0, lean = 0, sparkAt = 0, facing = 0;
        log(`fly ${Math.round(x)},${Math.round(y)} ${Math.round(ms)}ms`);
        const step = () => {
            if (this._flight !== f)
                return;
            const t = Math.min(ms, performance.now() - t0), p = bezier(...path, flightEase(t / ms));
            const dt = Math.max(1, t - lastT), vx = (p[0] - last[0]) / dt / sf;
            lean += (Math.max(-16, Math.min(16, vx * 13)) - lean) * Math.min(1, dt / 120);
            this.lean(lean);
            this.put(p[0], p[1]);
            const dir = Math.abs(vx) > 0.02 ? Math.sign(vx) : facing;
            if (dir !== facing) {
                facing = dir;
                this.frame(dir < 0 ? 'look_l' : 'look_r', ms - t + 60);
            }
            if ((this.s.trail || this.sparkle) && t - sparkAt > 55 && Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.8 * sf) {
                sparkAt = t;
                this._spark();
            }
            last = p;
            lastT = t;
            if (t < ms) {
                f.raf = requestAnimationFrame(step);
                return;
            }
            this._flight = null;
            this.put(x, y);
            this.lean(0, 420);
            this.pop(fast ? 1 : 0.6);
            log('landed');
            then?.();
        };
        f.raf = requestAnimationFrame(step);
    }

    goHome(then = null) {
        this.fly(...this.home(), then);
    }

    // this monitor, or with "all monitors" mostly another one
    _nextScreen() {
        const here = this.screen(), others = this.screens.filter(m => m !== here);
        return this.s.wanderFar && others.length && Math.random() >= 0.25 ? others[Math.floor(Math.random() * others.length)] : here;
    }

    wander(then = null, stops = 1 + Math.floor(Math.random() * 3)) {
        const m = this._nextScreen(), pad = (this.size / 2 + 40) * m.scale;
        this.fly(rnd(m.x + pad, m.x + m.w - pad), rnd(m.y + pad, m.y + m.h - pad), () => {
            this.later('gesture2', 1200, () => this.resting && this.gesture());
            this.later('stay', stops > 1 ? rnd(4000, 9000) : rnd(12000, 30000), () => stops > 1 ? this.wander(then, stops - 1) : this.goHome(then));
        });
    }

    // sparkles stay where they were left while his window flies on
    _spark() {
        if (this._sparks.length >= 24)
            return;
        const c = this.cell, el = document.createElement('i'), px = Math.random() < 0.3 ? 2 * c : c;
        el.className = 'spark';
        el.style.cssText = `width:${px}px;height:${px}px;background:#${glowColor(this.s.tint).toString(16).padStart(6, '0')}`;
        const spark = {el, x: this.x, y: this.y, dx: rnd(-5, 5) * c, dy: this.size * 0.2 + rnd(-3, 3) * c};
        document.body.prepend(el);
        this._sparks.push(spark);
        this._trail();
        el.animate([{opacity: 0.82}, {opacity: 0}], {duration: rnd(600, 1100), easing: 'ease-out', fill: 'forwards'}).finished.then(() => {
            el.remove();
            this._sparks.splice(this._sparks.indexOf(spark), 1);
        });
    }

    _trail() {
        if (!this._sparks.length)
            return;
        const sf = this.screen().scale;
        for (const p of this._sparks)
            p.el.style.transform = `translate(${W / 2 + (p.x - this.x) / sf + p.dx}px,${H / 2 + (p.y - this.y) / sf + p.dy}px)`;
    }
}
