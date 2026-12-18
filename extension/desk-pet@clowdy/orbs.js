// Two little flames beside the ghost. What they show adapts to the computer: limits of the AI agents
// that are installed, otherwise battery / CPU / memory / disk. Flame size = what is left.
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import {sprite, texture} from './pet.js';
import {flameSprite, flameGlow} from './sprites.js';
import {Bob} from './bob.js';

function level(o) {
    if (!o || o.state === 'unknown' || o.state === 'out')
        return 'out';
    if (o.remaining >= 50)
        return 'full';
    return o.remaining >= 20 ? 'mid' : 'low';
}

const glowTex = k => texture(`flameglow ${k}`, () => flameGlow(k));
const flameTex = (k, lvl) => texture(`flame ${lvl === 'out' ? '' : k} ${lvl}`, () => flameSprite(k, lvl));

export class Orbs {
    // onHover(label|null, flameActor)
    constructor(pet, onHover) {
        const sf = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const px = Math.max(1, Math.round(pet.cell * 2 / 3)); // finer pixels than the ghost
        this._visible = true;
        this._flames = [-1, 1].map((side, i) => {
            const w = new St.Widget({width: 11 * px, height: 14 * px, reactive: true, track_hover: true, visible: false});
            w._glow = sprite(glowTex('claude'), 11 * px, 14 * px, false);
            w._flame = sprite(flameTex('claude', 'out'), 7 * px, 10 * px);
            w._flame.set_position(2 * px, 2 * px);
            w.add_child(w._glow);
            w.add_child(w._flame);
            w._bob = new Bob(w, 7 * sf, i ? 2500 : 2100);
            w._kind = null;
            w._label = '';
            w.set_position(side < 0 ? -9 * px : pet.size - 2 * px, 9 * pet.cell);
            w.connect('notify::hover', () => onHover(w.hover ? w._label : null, w));
            w.connect('destroy', () => w._bob.destroy());
            pet.actor.add_child(w);
            return w;
        });
    }

    get actors() {
        return this._flames;
    }

    set visible(v) {
        this._visible = v;
        this._flames.forEach(w => {
            w.visible = v && !!w._kind;
        });
    }

    setBob(mode) {
        this._flames.forEach(w => w._bob.set(mode));
    }

    restartBob() {
        this._flames.forEach(w => w._bob.restart());
    }

    // slots: [{kind, view}|null, ...] for the left and the right flame
    update(slots) {
        this._flames.forEach((w, i) => {
            const s = slots[i];
            w._kind = s?.kind ?? null;
            w.visible = this._visible && !!s;
            if (!s)
                return;
            w._label = s.view.label;
            const lvl = level(s.view), look = `${s.kind} ${lvl} ${s.view.state === 'unknown'}`;
            if (w._look === look)
                return;
            w._look = look;
            w._glow.set_content(glowTex(s.kind));
            w._flame.set_content(flameTex(s.kind, lvl));
            w._glow.ease({opacity: {full: 230, mid: 170, low: 110, out: 0}[lvl], duration: 400, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            w._flame.ease({opacity: s.view.state === 'unknown' ? 110 : 255, duration: 400, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        });
    }
}
