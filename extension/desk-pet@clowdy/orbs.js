// Two little limit wisps floating beside the ghost: Claude (orange, left) and
// Codex (blue-white, right). Flame size shows what is left: full / mid / embers / smoke.
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import {sprite, texture} from './pet.js';

function level(o) {
    if (o.state === 'unknown' || o.state === 'out')
        return 'out';
    if (o.remaining >= 50)
        return 'full';
    return o.remaining >= 20 ? 'mid' : 'low';
}

export class Orbs {
    // onHover(label|null, wispActor)
    constructor(dir, pet, onHover) {
        this._dir = dir;
        this._labels = {claude: '', codex: ''};
        this._bob = false;
        const px = 2 * pet._sf; // finer pixels than the ghost
        for (const [k, side] of [['claude', -1], ['codex', 1]]) {
            const w = new St.Widget({width: 11 * px, height: 14 * px, reactive: true, track_hover: true});
            const glow = sprite(dir, `flameglow_${k}`, 11 * px, 14 * px, false);
            const flame = sprite(dir, 'flame_out', 7 * px, 10 * px);
            flame.set_position(2 * px, 2 * px);
            w.add_child(glow);
            w.add_child(flame);
            w._glow = glow;
            w._flame = flame;
            w._period = k === 'claude' ? 2100 : 2500;
            const x = side < 0 ? -9 * px : pet.size - 2 * px;
            w.set_position(x, 9 * pet.cell);
            pet.actor.add_child(w);
            w.connect('notify::hover', () => onHover(w.hover ? this._labels[k] : null, w));
            this[k] = w;
        }
    }

    set visible(v) {
        this.claude.visible = this.codex.visible = v;
    }

    setBob(on) {
        if (on === this._bob)
            return;
        this._bob = on;
        for (const w of [this.claude, this.codex]) {
            w.remove_transition('translation-y');
            if (on) {
                w.translation_y = 0;
                w.ease({translation_y: -7 * St.ThemeContext.get_for_stage(global.stage).scale_factor,
                    duration: w._period, mode: Clutter.AnimationMode.EASE_IN_OUT_SINE, repeatCount: -1, autoReverse: true});
            } else {
                w.ease({translation_y: 0, duration: 400, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            }
        }
    }

    restartBob() {
        const b = this._bob;
        this._bob = null;
        if (b)
            this.setBob(true);
    }

    update(view) {
        for (const k of ['claude', 'codex']) {
            const o = view[k], w = this[k];
            this._labels[k] = o.label;
            const lvl = level(o);
            w._flame.set_content(texture(this._dir, lvl === 'out' ? 'flame_out' : `flame_${k}_${lvl}`));
            const glowOp = {full: 230, mid: 170, low: 110, out: 0}[lvl];
            w._glow.ease({opacity: glowOp, duration: 400, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            w._flame.ease({opacity: o.state === 'unknown' ? 110 : 255, duration: 400, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        }
    }
}
