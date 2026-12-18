// Gentle hovering. The pet and his flames share one clock, so they are redrawn together.
// "smooth": 30 small steps a second. He moves a fraction of a pixel at a time, so it looks the same as
// the 60-75 steps of a usual animation for half the work. "eco": whole pixels, about 5 redraws a second.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';

const STEP_MS = {smooth: 33, eco: 160};
const active = new Set();
let clock = 0, clockMs = 0;

function tick() {
    const now = GLib.get_monotonic_time() / 1000;
    active.forEach(b => b._step(now));
    return GLib.SOURCE_CONTINUE;
}

// runs only while somebody hovers, as slowly as they allow
function adjustClock() {
    const ms = active.size ? Math.min(...[...active].map(b => STEP_MS[b.mode])) : 0;
    if (ms === clockMs)
        return;
    if (clock)
        GLib.source_remove(clock);
    clockMs = ms;
    clock = ms ? GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, tick) : 0;
}

export class Bob {
    constructor(actor, amplitude, halfPeriodMs) {
        this._a = actor;
        this._amp = amplitude;
        this._ms = halfPeriodMs;
        this._mode = 'off';
    }

    get mode() {
        return this._mode;
    }

    set(mode) {
        if (mode === this._mode)
            return;
        const wasOff = this._mode === 'off', a = this._a;
        this._mode = mode;
        a.remove_transition('translation-y');
        if (mode === 'off') {
            active.delete(this);
            a.ease({translation_y: 0, duration: 450, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        } else {
            if (wasOff) {
                a.translation_y = 0;
                this._t0 = GLib.get_monotonic_time() / 1000;
            }
            active.add(this);
        }
        adjustClock();
    }

    _step(now) {
        let y = -this._amp * (1 - Math.cos((now - this._t0) / this._ms * Math.PI)) / 2;
        if (this._mode === 'eco')
            y = Math.round(y);
        // almost still at the top and at the bottom: nothing to redraw
        if (Math.abs(this._a.translation_y - y) >= 0.08)
            this._a.translation_y = y;
    }

    destroy() {
        active.delete(this);
        adjustClock();
    }
}
