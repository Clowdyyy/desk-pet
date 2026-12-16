// Two tiny limit orbs above the ghost: orange Claude (left), white Codex (right).
import Clutter from 'gi://Clutter';
import {sprite, texture} from './pet.js';

export class Orbs {
    // onHover(label|null, orbActor)
    constructor(dir, pet, onHover) {
        this._dir = dir;
        this._pet = pet;
        const c = pet.cell;
        this.claude = sprite(dir, 'orb_none', 5 * c, 5 * c, true, true);
        this.codex = sprite(dir, 'orb_none', 5 * c, 5 * c, true, true);
        this.claude.set_position(0, 3 * c);
        this.codex.set_position(19 * c, 3 * c);
        this._labels = {claude: '', codex: ''};
        for (const [k, a] of [['claude', this.claude], ['codex', this.codex]]) {
            pet.actor.add_child(a);
            a.connect('notify::hover', () => onHover(a.hover ? this._labels[k] : null, a));
        }
    }

    set visible(v) {
        this.claude.visible = this.codex.visible = v;
    }

    update(view) {
        for (const k of ['claude', 'codex']) {
            const o = view[k], a = this[k];
            this._labels[k] = o.label;
            if (o.state === 'unknown') {
                a.set_content(texture(this._dir, 'orb_none'));
                a.ease({opacity: 45, duration: 400, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            } else {
                a.set_content(texture(this._dir, `orb_${k}`));
                a.ease({opacity: Math.round(60 + 195 * o.remaining / 100), duration: 400, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            }
        }
    }
}
