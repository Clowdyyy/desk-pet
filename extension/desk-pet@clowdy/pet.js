// The ghost actor: sprite layers, placement on the desktop or above the windows,
// dragging, mouse reactions, flying and small signs of life.
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Cogl from 'gi://Cogl';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {getPointerWatcher} from 'resource:///org/gnome/shell/ui/pointerWatcher.js';
import {PetGesture, ClickBurst, flightPath, flightEase, bezier} from './logic.js';
import {Bob} from './bob.js';
import {SIZE_PX, OPACITY, GLOW_OPACITY, seasonalHat} from './options.js';
import {TURNS, petSprite, glowSprite, glowColor, icon} from './sprites.js';

const DEBUG = !!GLib.getenv('DESK_PET_DEBUG');
export const dbg = m => DEBUG && console.log(`desk-pet ${m}`);

// ---------- textures: drawn once per look and frame ----------
const _cache = new Map();
export function texture(key, draw) {
    if (_cache.has(key))
        return _cache.get(key);
    const {w, h, data} = draw();
    const content = St.ImageContent.new_with_preferred_size(w, h);
    content.set_bytes(global.stage.context.get_backend().get_cogl_context(), new GLib.Bytes(data), Cogl.PixelFormat.RGBA_8888, w, h, w * 4);
    _cache.set(key, content);
    return content;
}
export function clearTextures() {
    _cache.clear();
}

export function sprite(content, w, h, nearest = true) {
    const f = nearest ? Clutter.ScalingFilter.NEAREST : Clutter.ScalingFilter.LINEAR;
    const a = new St.Widget({width: w, height: h});
    a.set_content_scaling_filters(f, f);
    a.set_content(content);
    return a;
}

// ---------- monitors ----------
export function monitorInfos() {
    try {
        return global.backend.get_monitor_manager().get_logical_monitors().map(lm => {
            const ms = lm.get_monitors();
            return {index: lm.get_number(), connector: ms[0]?.get_connector() ?? null, builtin: ms.some(m => m.is_builtin())};
        });
    } catch (e) {
        return [];
    }
}
export function homeMonitor() {
    const b = monitorInfos().find(i => i.builtin);
    return (b && Main.layoutManager.monitors[b.index]) || Main.layoutManager.primaryMonitor;
}

const rnd = (a, b) => a + Math.random() * (b - a);

export class PetActor {
    // hooks: {click(n), doubleClick(), contextMenu(), petted(), holdStart(), holdEnd(), save(), restacked()}
    constructor(settings, hooks) {
        this._settings = settings;
        this._hooks = hooks;
        this._sf = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        this.cell = SIZE_PX[settings.size] * this._sf;
        const c = this.cell;
        this.size = 24 * c;

        this.actor = new St.Widget({width: this.size, height: this.size, opacity: 0});
        this.actor.set_pivot_point(0.5, 1);
        this._look = this._readLook();
        this._tint = settings.tint;
        this.glow = sprite(this._glowTexture(), 24 * c, 24 * c, false);
        this.art = sprite(this._bodyTexture('idle'), 24 * c, 24 * c);
        this.art.set_pivot_point(0.5, 0.83);
        this.art.opacity = this._bodyOpacity();
        // what the mouse touches: the body itself, without the glow around it
        this.body = new St.Widget({width: 16 * c, height: 16 * c, reactive: true, track_hover: true});
        this.body.set_position(4 * c, 4 * c);
        this.zzz = sprite(texture('zzz', () => icon('zzz')), 5 * c, 5 * c);
        this.zzz.set_position(19 * c, 0);
        this.zzz.visible = false;
        this.clock = sprite(texture('clock', () => icon('clock')), 5 * c, 5 * c);
        this.clock.set_position(19 * c, 16 * c);
        this.clock.visible = false;
        // rig: gentle hover + sway; inner: hops, squash
        this.rig = new St.Widget({width: this.size, height: this.size});
        this.rig.set_pivot_point(0.5, 0.85);
        this.inner = new St.Widget({width: this.size, height: this.size});
        this.inner.set_pivot_point(0.5, 0.83);
        for (const a of [this.glow, this.art, this.body])
            this.inner.add_child(a);
        this.rig.add_child(this.inner);
        this.actor.add_child(this.rig);
        for (const a of [this.zzz, this.clock])
            this.actor.add_child(a);

        this._bob = new Bob(this.rig, 5 * this._sf, 1700);
        this._gaze = 0;             // -1 left, 1 right: where the pointer is
        this._base = 'idle';
        this._temp = null;
        this._glowLevel = 1;
        // petting: two back-and-forth turns within 2.5 s (was 3 in 1.5 s: too strict by hand)
        this._gesture = new PetGesture(2500, 3, 2);
        this._burst = new ClickBurst();
        this._timers = new Set();

        this.body.connect('notify::hover', () => this._onHover());
        this.body.connect('button-press-event', (a, e) => this._onPress(e));
        this.body.connect('motion-event', (a, e) => this._onMotion(e));
        this.body.connect('button-release-event', (a, e) => this._onRelease(e));

        global.window_group.add_child(this.actor);
        this._queueRestack();
        this.applyPos();
        this.actor.ease({opacity: 255, duration: 500, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        this._restackId = global.display.connect('restacked', () => this._queueRestack());
        // at logout the actor can be destroyed from C before our destroy(): stop listening then
        this.actor.connect('destroy', () => {
            if (this._restackId)
                global.display.disconnect(this._restackId);
            this._restackId = 0;
            this._watch?.remove();
            this._watch = null;
            this._bob.destroy();
            this._keepComposited(false);
        });
        for (const what of ['visible', 'allocation'])
            this.actor.connect(`notify::${what}`, () => this._keepComposited());
        this._monitorsId = Main.layoutManager.connect('monitors-changed', () => {
            this.applyPos();
            this._keepComposited();
        });
        this._scheduleIdle();
        this.setGaze(true);
    }

    // ---------- look ----------
    _readLook() {
        const {skin, shape, eyes, hat, face, neck} = this._settings;
        return {skin, shape, eyes, face, neck, hat: hat === 'auto' ? seasonalHat(new Date()) : hat};
    }

    _bodyTexture(frame) {
        const look = this._look, headphones = !!this._headphones;
        return texture(`${Object.values(look).join()}|${headphones}|${frame}`, () => petSprite(look, frame, {headphones}));
    }

    _glowTexture() {
        return texture(`glow ${this._look.shape} ${this._tint}`, () => glowSprite(this._look.shape, this._tint));
    }

    _bodyOpacity() {
        return Math.round(255 * OPACITY[this._settings.opacity] * (this._fade ?? 1));
    }

    // settings changed (menu, settings window, assistant): draw him anew; size needs a new actor
    applyLook() {
        const before = JSON.stringify(this._look);
        this._look = this._readLook();
        this.art.opacity = this._bodyOpacity();
        if (JSON.stringify(this._look) === before)
            return;
        clearTextures();
        this.glow.set_content(this._glowTexture());
        this._show(this._temp ?? this._resting());
        this.pop();
    }

    // ---------- frames ----------
    _show(name) {
        this.art.set_content(this._bodyTexture(name));
        dbg(`frame=${name}`);
    }

    // the frame he returns to: at rest his eyes follow the pointer
    _resting() {
        return this._base === 'idle' && this._gaze ? (this._gaze < 0 ? 'look_l' : 'look_r') : this._base;
    }

    setBaseFrame(name) {
        this._base = name;
        if (!this._temp)
            this._show(this._resting());
    }

    get baseFrame() {
        return this._base;
    }

    setFrame(name, ms = 600) {
        this._temp = name;
        this._show(name);
        this._later(ms, () => {
            if (this._temp === name) {
                this._temp = null;
                this._show(this._resting());
            }
        }, 'temp');
    }

    setHeadphones(on) {
        if (!!on === !!this._headphones)
            return;
        this._headphones = !!on;
        this._show(this._temp ?? this._resting());
    }

    setZzz(on) {
        this.zzz.visible = on;
    }

    setClock(on) {
        this.clock.visible = on;
    }

    setGlow(level, tint = null) {
        if (tint) {
            this._tint = tint;
            this.glow.set_content(this._glowTexture());
        }
        this._glowLevel = level;
        this.glow.ease({opacity: Math.round(Math.min(255, GLOW_OPACITY * level)), duration: 400, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        dbg(`glow=${level}${tint ? ` tint=${tint}` : ''}`);
    }

    setBodyOpacity(f) {
        this._fade = f;
        this.art.opacity = this._bodyOpacity();
    }

    // ---------- short moves ----------
    hop() {
        const s = this._sf;
        const a = this.inner;
        a.remove_transition('translation-y');
        a.ease({
            translation_y: -10 * s, duration: 160, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => a.ease({translation_y: 0, duration: 320, mode: Clutter.AnimationMode.EASE_OUT_BOUNCE}),
        });
    }

    // gentle hover: 'smooth' | 'eco' | 'off' (asleep, locked, hidden behind windows)
    setBob(mode) {
        this._bob.set(mode);
        dbg(`bob=${mode}`);
    }

    // a quick springy squeeze: new look, landing
    pop(strength = 1) {
        const a = this.inner;
        a.remove_transition('scale-x');
        a.remove_transition('scale-y');
        a.set_scale(1 + 0.1 * strength, 1 - 0.12 * strength);
        a.ease({scale_x: 1, scale_y: 1, duration: 520, mode: Clutter.AnimationMode.EASE_OUT_ELASTIC});
    }

    // turns around himself in drawn frames: tilting the flat picture in 3D pulled him out of shape
    spin(turns = 1, then = null) {
        if (!St.Settings.get().enable_animations) { // "reduce animation" in the system settings
            then?.();
            return;
        }
        let n = 0;
        const step = () => {
            if (n && this._temp !== `turn${n % TURNS}`) // something else took over: a drag, a click
                return;
            if (++n >= TURNS * turns) {
                this._temp = null;
                this._show(this._resting());
                then?.();
                return;
            }
            this._temp = `turn${n % TURNS}`;
            this._show(this._temp);
            this._later(65, step, 'temp');
        };
        step();
    }

    _tilt(deg, ms = 0) {
        const r = this.rig;
        r.remove_transition('rotation-angle-z');
        if (ms)
            r.ease({rotation_angle_z: deg, duration: ms, mode: Clutter.AnimationMode.EASE_OUT_BACK});
        else
            r.rotation_angle_z = deg;
    }

    sway() {
        const r = this.rig;
        r.remove_transition('rotation-angle-z');
        r.ease({
            rotation_angle_z: 5, duration: 300, mode: Clutter.AnimationMode.EASE_IN_OUT_SINE,
            onComplete: () => r.ease({
                rotation_angle_z: -5, duration: 600, mode: Clutter.AnimationMode.EASE_IN_OUT_SINE,
                onComplete: () => r.ease({rotation_angle_z: 0, duration: 300, mode: Clutter.AnimationMode.EASE_IN_OUT_SINE}),
            }),
        });
    }

    anchorPoint() {
        let [x, y] = this.actor.get_transformed_position();
        if (!Number.isFinite(x) || !Number.isFinite(y)) // just made, not on the screen yet
            ({x, y} = this.actor);
        return [x + this.size / 2, y + (this._look.hat === 'none' && this._look.shape !== 'bunny' ? 2 * this.cell : 0)];
    }

    // ---------- idle life ----------
    _later(ms, fn, key = null) {
        if (key && this[`_t_${key}`]) {
            GLib.source_remove(this[`_t_${key}`]);
            this._timers.delete(this[`_t_${key}`]);
        }
        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.round(ms), () => {
            this._timers.delete(id);
            if (key)
                this[`_t_${key}`] = 0;
            fn();
            return GLib.SOURCE_REMOVE;
        });
        this._timers.add(id);
        if (key)
            this[`_t_${key}`] = id;
        return id;
    }

    _cancelLater(key) {
        const id = this[`_t_${key}`];
        if (id) {
            GLib.source_remove(id);
            this._timers.delete(id);
            this[`_t_${key}`] = 0;
        }
    }

    _scheduleIdle() {
        const k = {calm: 1.8, normal: 1, lively: 0.45}[this._settings.liveliness];
        this._later(rnd(6000, 14000), () => {
            if (this._canIdle())
                this.setFrame('blink', 150);
            this._scheduleIdle();
        }, 'blink');
        this._arm('glance', rnd(30000, 60000) * k, () => this.setFrame(Math.random() < 0.5 ? 'look_l' : 'look_r', 1200));
        if (this._settings.liveliness !== 'calm')
            this._arm('gesture', rnd(100000, 220000) * k, () => this.gesture());
    }

    // once per waiting time, not started anew with every blink
    _arm(key, ms, fn) {
        if (!this[`_t_${key}`])
            this._later(ms, () => this._canIdle() && !this.body.hover && fn(), key);
    }

    // something small to do when nothing happens
    gesture(which = null) {
        const all = {
            stretch: () => {
                this.setFrame('stretch', 450);
                this._later(460, () => this._canIdle() && this.pop(), 'gesture2');
            },
            yawn: () => this.setFrame('yawn', 1100),
            hop: () => {
                this.setFrame('happy', 900);
                this.hop();
            },
            spin: () => this.spin(),
            sway: () => this.sway(),
            boo: () => {
                this.setFrame('boo', 700);
                this.pop(0.7);
            },
        };
        const names = Object.keys(all);
        all[which ?? names[Math.floor(Math.random() * names.length)]]();
    }

    _canIdle() {
        return !this._asleep && !this._dragging && !this._temp && !this._flight && this._base === 'idle' && this.actor.visible;
    }

    stopIdle() {
        this._asleep = true;
        ['blink', 'glance', 'gesture', 'gesture2'].forEach(k => this._cancelLater(k));
    }

    startIdle() {
        this.stopIdle();
        this._asleep = false;
        this._scheduleIdle();
    }

    // eyes follow the pointer when it is near (the shell's watcher rests while the user does)
    setGaze(on) {
        on = on && this._settings.gaze;
        if (on && !this._watch) {
            this._watch = getPointerWatcher().addWatch(200, (x, y) => this._lookAt(x, y));
        } else if (!on && this._watch) {
            this._watch.remove();
            this._watch = null;
            this._lookAt(null);
        }
    }

    _lookAt(x, y) {
        let dir = 0;
        if (x !== null && x !== undefined) {
            const dx = x - this.actor.x - this.size / 2, dy = y - this.actor.y - this.size / 2;
            if (Math.hypot(dx, dy) < 5 * this.size && Math.abs(dx) > 5 * this.cell)
                dir = Math.sign(dx);
        }
        if (dir === this._gaze)
            return;
        this._gaze = dir;
        if (!this._temp && this._base === 'idle')
            this._show(this._resting());
    }

    // ---------- mouse ----------
    _onHover() {
        if (this._dragging)
            return;
        if (this.body.hover) {
            this.glow.ease({opacity: Math.round(Math.min(255, 170 * this._glowLevel * 1.15)), duration: 250, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        } else {
            this.glow.ease({opacity: Math.round(Math.min(255, 170 * this._glowLevel)), duration: 400, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        }
    }

    _onPress(e) {
        const b = e.get_button();
        if (b === Clutter.BUTTON_SECONDARY) {
            this._hooks.contextMenu?.();
            return Clutter.EVENT_STOP;
        }
        if (b !== Clutter.BUTTON_PRIMARY)
            return Clutter.EVENT_PROPAGATE;
        const [x, y] = e.get_coords();
        this._pressAt = [x, y];
        this._dragOff = [x - this.actor.x, y - this.actor.y];
        // press and hold without moving = talk to him (voice)
        this._later(450, () => {
            if (this._pressAt && !this._dragging && !this._holding) {
                this._holding = true;
                this._hooks.holdStart?.();
            }
        }, 'hold');
        return Clutter.EVENT_STOP;
    }

    _onMotion(e) {
        const [x, y] = e.get_coords();
        if (!this._dragging && !this._holding && this._pressAt && (e.get_state() & Clutter.ModifierType.BUTTON1_MASK)) {
            if (Math.hypot(x - this._pressAt[0], y - this._pressAt[1]) >= 6 * this._sf) {
                this._dragging = true;
                this.cancelFlight();
                this.cancelWander();
                this._grab = global.stage.grab(this.body);
                this._temp = null;
                this._show('stretch');
            }
        }
        if (this._dragging) {
            const dx = x - this._dragOff[0] - this.actor.x;
            this.actor.set_position(Math.round(x - this._dragOff[0]), Math.round(y - this._dragOff[1]));
            this._swing = (this._swing ?? 0) * 0.8 + dx * 0.35; // he dangles behind the hand
            this._tilt(Math.max(-18, Math.min(18, this._swing)));
            this._later(90, () => this._dragging && this._tilt(0, 350), 'swing');
            return Clutter.EVENT_STOP;
        }
        if (this._base === 'idle' || this._base === 'shh' || this._base === 'sleepy') {
            if (this._gesture.feed(x, Date.now())) {
                this.hop();
                this.setFrame('happy', 2000);
                this._calmGlow ??= this._glowLevel;
                this.setGlow(1.4);
                this._later(2000, () => {
                    this.setGlow(this._calmGlow);
                    this._calmGlow = null;
                }, 'petglow');
                this._hooks.petted?.();
            }
        }
        return Clutter.EVENT_PROPAGATE;
    }

    _onRelease(e) {
        if (e.get_button() !== Clutter.BUTTON_PRIMARY)
            return Clutter.EVENT_PROPAGATE;
        const wasPress = !!this._pressAt;
        this._pressAt = null;
        this._cancelLater('hold');
        if (this._holding) {
            this._holding = false;
            this._hooks.holdEnd?.();
            return Clutter.EVENT_STOP;
        }
        if (this._dragging) {
            this._dragging = false;
            this._grab?.dismiss();
            this._grab = null;
            this._clampPosition();
            this.setFrame('squash', 250);
            this._swing = 0;
            this._tilt(0, 400);
            this.pop();
            this._savePos();
            this._hooks.moved?.();
            return Clutter.EVENT_STOP;
        }
        if (wasPress) {
            const now = Date.now();
            const n = this._burst.add(now);
            // our own double-click: two clicks within 400 ms (Clutter click counts
            // are not reliable for every input device)
            if (n < 5 && this._lastClick && now - this._lastClick < 400) {
                this._lastClick = 0;
                this._hooks.doubleClick?.();
                return Clutter.EVENT_STOP;
            }
            this._lastClick = now;
            if (n >= 5) {
                this.spin(2, () => {
                    this.setFrame('dizzy', 2000);
                    this.sway();
                });
            } else {
                this.hop();
                this.setFrame('boo', 600);
            }
            this._hooks.click?.(n);
        }
        return Clutter.EVENT_STOP;
    }

    // ---------- position ----------
    applyPos() {
        this.cancelFlight();
        const p = this._settings.pos;
        const info = p?.connector ? monitorInfos().find(i => i.connector === p.connector) : null;
        const mon = (info && Main.layoutManager.monitors[info.index]) || homeMonitor();
        if (!mon)
            return;
        const right = Number.isFinite(p?.right) && info ? p.right : 140;
        const top = Number.isFinite(p?.top) && info ? p.top : mon.height - 170 - this.size;
        this.actor.set_position(mon.x + mon.width - this.size - right, mon.y + top);
        this._clampPosition(mon);
    }

    _clampPosition(mon = null) {
        mon ??= Main.layoutManager.findMonitorForActor(this.actor) ?? homeMonitor();
        if (!mon)
            return;
        const x = Math.min(Math.max(this.actor.x, mon.x), mon.x + mon.width - this.size);
        const y = Math.min(Math.max(this.actor.y, mon.y + Main.panel.height), mon.y + mon.height - this.size);
        this.actor.set_position(Math.round(x), Math.round(y));
    }

    // fly somewhere and make it the new home (like dragging him there)
    moveHome(x, y, onDone = null) {
        this.cancelWander();
        const mon = Main.layoutManager.monitors.find(m => x + this.size / 2 >= m.x && x + this.size / 2 < m.x + m.width &&
            y + this.size / 2 >= m.y && y + this.size / 2 < m.y + m.height) ?? homeMonitor();
        x = Math.min(Math.max(x, mon.x), mon.x + mon.width - this.size);
        y = Math.min(Math.max(y, mon.y + Main.panel.height), mon.y + mon.height - this.size);
        // the new home is saved right away, so a "fly home" that starts mid-flight goes there too
        this._savePos(Math.round(x), Math.round(y), Main.layoutManager.monitors.indexOf(mon));
        this.flyTo(Math.round(x), Math.round(y), onDone, true);
    }

    _savePos(x = this.actor.x, y = this.actor.y, idx = Main.layoutManager.findIndexForActor(this.actor)) {
        const mon = Main.layoutManager.monitors[idx];
        if (!mon)
            return;
        this._settings.pos = {
            connector: monitorInfos().find(i => i.index === idx)?.connector ?? null,
            right: Math.round(mon.x + mon.width - x - this.size),
            top: Math.round(y - mon.y),
        };
        this._hooks.save?.();
    }

    // ---------- wandering: fly somewhere on this monitor, hang out, fly home ----------
    homeXY() {
        const p = this._settings.pos;
        const info = p?.connector ? monitorInfos().find(i => i.connector === p.connector) : null;
        const mon = (info && Main.layoutManager.monitors[info.index]) || homeMonitor();
        const right = Number.isFinite(p?.right) && info ? p.right : 140;
        const top = Number.isFinite(p?.top) && info ? p.top : mon.height - 170 - this.size;
        const x = Math.min(Math.max(mon.x + mon.width - this.size - right, mon.x), mon.x + mon.width - this.size);
        const y = Math.min(Math.max(mon.y + top, mon.y + Main.panel.height), mon.y + mon.height - this.size);
        return [Math.round(x), Math.round(y)];
    }

    get flying() {
        return !!this._flight;
    }

    // along a curve: lifts off, leans into the way, lands softly with a little squeeze
    flyTo(x, y, onDone = null, fast = false) {
        this.cancelFlight();
        const from = [this.actor.x, this.actor.y], sf = this._sf;
        const dist = Math.hypot(x - from[0], y - from[1]);
        if (dist < 4) {
            onDone?.();
            return;
        }
        if (!St.Settings.get().enable_animations) { // "reduce animation" in the system settings
            this.actor.set_position(Math.round(x), Math.round(y));
            this._queueRestack();
            onDone?.();
            return;
        }
        const ms = Math.round(fast ? Math.min(1700, 650 + dist / sf * 0.55) : Math.min(9000, 2200 + dist / sf * 5.5));
        const lift = Math.min(130 * sf, dist * 0.28), bend = fast ? 0 : rnd(-0.18, 0.18) * dist;
        const path = flightPath(from, [x, y], lift, bend);
        const tl = Clutter.Timeline.new_for_actor(this.actor, ms);
        const f = this._flight = {tl};
        let last = from, lastT = 0, lean = 0, sparkAt = 0, facing = 0;
        tl.connect('new-frame', (t, elapsed) => {
            const p = bezier(...path, flightEase(Math.min(1, elapsed / ms)));
            const dt = Math.max(1, elapsed - lastT), vx = (p[0] - last[0]) / dt / sf; // px per ms
            lean += (Math.max(-16, Math.min(16, vx * 13)) - lean) * Math.min(1, dt / 120);
            this.rig.rotation_angle_z = lean;
            this.actor.set_position(Math.round(p[0]), Math.round(p[1]));
            const dir = Math.abs(vx) > 0.02 ? Math.sign(vx) : facing;
            if (dir !== facing) {
                facing = dir;
                this.setFrame(dir < 0 ? 'look_l' : 'look_r', ms - elapsed + 60);
            }
            if ((this._settings.trail || this.sparkle) && elapsed - sparkAt > 55 && Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.8 * sf) {
                sparkAt = elapsed;
                this._spark();
            }
            last = p;
            lastT = elapsed;
        });
        tl.connect('completed', () => {
            if (this._flight !== f)
                return;
            this._flight = null;
            this.actor.set_position(Math.round(x), Math.round(y));
            this._tilt(0, 420);
            this.pop(fast ? 1 : 0.6);
            this._queueRestack();
            onDone?.();
        });
        tl.start();
        dbg(`fly to ${Math.round(x)},${Math.round(y)} in ${ms}ms`);
    }

    // one pixel of light that falls behind and goes out
    _spark() {
        const parent = this.actor.get_parent(), c = this.cell;
        if (!parent || (this._sparks ?? 0) >= 24)
            return;
        const px = Math.random() < 0.3 ? 2 * c : c;
        const color = `#${glowColor(this._tint).toString(16).padStart(6, '0')}`;
        const a = new St.Widget({width: px, height: px, opacity: 210, style: `background-color: ${color};`,
            x: Math.round(this.actor.x + this.size / 2 + rnd(-5, 5) * c), y: Math.round(this.actor.y + this.size * 0.7 + rnd(-3, 3) * c)});
        this._sparks = (this._sparks ?? 0) + 1;
        parent.insert_child_below(a, this.actor);
        a.ease({opacity: 0, translation_y: rnd(6, 16) * c / 2, duration: rnd(600, 1100), mode: Clutter.AnimationMode.EASE_OUT_QUAD, onStopped: () => {
            this._sparks--;
            a.destroy();
        }});
    }

    cancelWander() {
        this._cancelLater('wanderStay');
    }

    cancelFlight() {
        const f = this._flight;
        if (!f)
            return;
        dbg('flight cancelled');
        this._flight = null;
        f.tl.stop();
        this._tilt(0, 250);
    }

    // where to fly next: this monitor, or with "all monitors" mostly another one. Not over a film or a game.
    _nextMonitor() {
        const all = Main.layoutManager.monitors, here = all[this.monitorIndex()] ?? homeMonitor();
        if (!this._settings.wanderFar || Math.random() < 0.25)
            return here;
        const others = all.filter((m, i) => m !== here && !global.display.get_monitor_in_fullscreen(i));
        return others[Math.floor(Math.random() * others.length)] ?? here;
    }

    // a walk: one to three stops with a look around, then home
    wander(onBack = null, stops = 1 + Math.floor(Math.random() * 3)) {
        const wa = Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.monitors.indexOf(this._nextMonitor()));
        const m = 40 * this._sf;
        const x = wa.x + m + Math.random() * Math.max(1, wa.width - this.size - 2 * m);
        const y = wa.y + m + Math.random() * Math.max(1, wa.height - this.size - 2 * m);
        this.flyTo(x, y, () => {
            this._later(1200, () => this._canIdle() && this.gesture(), 'gesture2');
            this._later(stops > 1 ? rnd(4000, 9000) : rnd(12000, 30000), () => {
                if (stops > 1) {
                    this.wander(onBack, stops - 1);
                } else {
                    const [hx, hy] = this.homeXY();
                    this.flyTo(hx, hy, onBack);
                }
            }, 'wanderStay');
        });
    }

    // above windows (chrome layer, hidden for fullscreen) or on the desktop layer
    setOnTop(on) {
        const p = this.actor.get_parent();
        if (on && p === global.window_group) {
            p.remove_child(this.actor);
            Main.layoutManager.addChrome(this.actor, {trackFullscreen: true});
        } else if (!on && p !== global.window_group) {
            Main.layoutManager.removeChrome(this.actor);
            global.window_group.add_child(this.actor);
            this._queueRestack();
        }
        this.onTop = on;
        this._keepComposited();
        // reparenting stops running transitions (e.g. the fade-in at startup):
        // settle opacities, then restart the hover
        this.actor.remove_transition('opacity');
        this.actor.opacity = 255;
        this.glow.remove_transition('opacity');
        this.glow.opacity = Math.round(Math.min(255, 170 * this._glowLevel));
        this._hooks.restacked?.();
        dbg(`onTop=${on}`);
    }

    // A window that fills a whole monitor may be sent straight to it, past everything drawn above: he would
    // flicker. Asks the shell not to do that while he is above the windows, anywhere but on the main
    // monitor: there the top bar keeps windows from filling it.
    _keepComposited(allowed = true) {
        const a = this.actor, m = Main.layoutManager.primaryMonitor;
        const on = allowed && !!this.onTop && a.visible && !(m && Main.layoutManager.panelBox.visible &&
            a.x >= m.x && a.y >= m.y && a.x + this.size <= m.x + m.width && a.y + this.size <= m.y + m.height);
        if (on === !!this._composited)
            return;
        this._composited = on;
        if (on)
            global.compositor.disable_unredirect();
        else
            global.compositor.enable_unredirect();
        dbg(`composited=${on}`);
    }

    monitorIndex() {
        return Main.layoutManager.findIndexForActor(this.actor);
    }

    // ---------- stacking: above DING's icon windows, below app windows ----------
    _queueRestack() {
        this._restack();
        if (this._laterId)
            return;
        this._laterId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._laterId = 0;
            this._restack();
            return GLib.SOURCE_REMOVE;
        });
    }

    _restack() {
        const wg = global.window_group;
        if (this.actor.get_parent() !== wg)
            return;
        let lastDesktop = null;
        for (const a of wg.get_children()) {
            if (!(a instanceof Meta.WindowActor))
                continue;
            const w = a.get_meta_window();
            const t = w?.get_title() ?? '';
            if (w && (w.get_window_type() === Meta.WindowType.DESKTOP ||
                t.startsWith('@!') || t.startsWith('Desktop Icons ') || t.endsWith('  ') ||
                (w.get_gtk_application_id?.() ?? '').includes('rastersoft.ding') ||
                (w.get_wm_class() ?? '').toLowerCase().includes('ding')))
                lastDesktop = a;
        }
        // keep our own bubble (if any) right above us
        const bg = Main.layoutManager._backgroundGroup;
        if (lastDesktop)
            wg.set_child_above_sibling(this.actor, lastDesktop);
        else if (bg && bg.get_parent() === wg)
            wg.set_child_above_sibling(this.actor, bg);
        else
            wg.set_child_below_sibling(this.actor, null);
        this._hooks.restacked?.();
    }

    destroy() {
        this.cancelFlight();
        this.setGaze(false);
        this._bob.destroy();
        for (const id of this._timers)
            GLib.source_remove(id);
        this._timers.clear();
        if (this._restackId)
            global.display.disconnect(this._restackId);
        this._restackId = 0;
        Main.layoutManager.disconnect(this._monitorsId);
        if (this._laterId)
            global.compositor.get_laters().remove(this._laterId);
        this._grab?.dismiss();
        if (this.onTop)
            Main.layoutManager.removeChrome(this.actor);
        this.actor.destroy();
    }
}
