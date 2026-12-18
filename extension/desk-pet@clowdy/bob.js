// Gentle hovering. "smooth" is animated every frame; "eco" moves by whole pixels a few times
// a second: ten redraws per swing instead of two hundred (for battery).
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';

const STEP_MS = 160;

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
        this._mode = mode;
        const a = this._a;
        a.remove_transition('translation-y');
        this._stopTimer();
        if (mode === 'smooth') {
            a.translation_y = 0;
            a.ease({translation_y: -this._amp, duration: this._ms, mode: Clutter.AnimationMode.EASE_IN_OUT_SINE, repeatCount: -1, autoReverse: true});
        } else if (mode === 'eco') {
            const t0 = GLib.get_monotonic_time() / 1000;
            this._timer = GLib.timeout_add(GLib.PRIORITY_LOW, STEP_MS, () => {
                const phase = (GLib.get_monotonic_time() / 1000 - t0) / this._ms * Math.PI;
                const y = -Math.round(this._amp * (1 - Math.cos(phase)) / 2);
                if (a.translation_y !== y)
                    a.translation_y = y;
                return GLib.SOURCE_CONTINUE;
            });
        } else {
            a.ease({translation_y: 0, duration: 450, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        }
    }

    // moving an actor to another parent stops its transitions
    restart() {
        const m = this._mode;
        if (m === 'smooth') {
            this._mode = 'off';
            this.set(m);
        }
    }

    _stopTimer() {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
    }

    destroy() {
        this._stopTimer();
    }
}
