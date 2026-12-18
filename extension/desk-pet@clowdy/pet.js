// The ghost actor: sprite layers, desktop placement (as desk-widgets' DeskCard),
// dragging and mouse reactions. Movement only on events — no endless animation.
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Cogl from 'gi://Cogl';
import GdkPixbuf from 'gi://GdkPixbuf';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {PetGesture, ClickBurst} from './logic.js';

const DEBUG = !!GLib.getenv('DESK_PET_DEBUG');
export const dbg = m => DEBUG && console.log(`desk-pet ${m}`);
const BODY_OPACITY = 209; // 0.82

// ---------- textures ----------
const _cache = new Map();
export function texture(dir, name) {
    if (_cache.has(name))
        return _cache.get(name);
    const pb = GdkPixbuf.Pixbuf.new_from_file(GLib.build_filenamev([dir, 'assets', `${name}.png`]));
    const content = St.ImageContent.new_with_preferred_size(pb.width, pb.height);
    content.set_bytes(global.stage.context.get_backend().get_cogl_context(), pb.read_pixel_bytes(),
        pb.has_alpha ? Cogl.PixelFormat.RGBA_8888 : Cogl.PixelFormat.RGB_888, pb.width, pb.height, pb.rowstride);
    _cache.set(name, content);
    return content;
}
export function clearTextures() {
    _cache.clear();
}

export function sprite(dir, name, w, h, nearest = true, reactive = false) {
    const f = nearest ? Clutter.ScalingFilter.NEAREST : Clutter.ScalingFilter.LINEAR;
    const a = new St.Widget({width: w, height: h, reactive, track_hover: reactive});
    a.set_content_scaling_filters(f, f);
    a.set_content(texture(dir, name));
    return a;
}

// ---------- monitors (same rules as desk-widgets) ----------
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
    // hooks: {click(n), doubleClick(), contextMenu(), moved()}
    constructor(dir, settings, hooks) {
        this._dir = dir;
        this._settings = settings;
        this._hooks = hooks;
        this._sf = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        this.cell = 3 * this._sf;
        const c = this.cell;
        this.size = 24 * c;

        this.actor = new St.Widget({width: this.size, height: this.size, opacity: 0});
        this.actor.set_pivot_point(0.5, 1);
        this.glow = sprite(dir, `glow_${settings.tint}`, 24 * c, 24 * c, false);
        this.body = sprite(dir, 'body_idle', 16 * c, 16 * c, true, true);
        this.body.set_position(4 * c, 4 * c);
        this.body.opacity = BODY_OPACITY;
        this.body.set_pivot_point(0.5, 1);
        this.acc = sprite(dir, 'acc_headphones', 24 * c, 24 * c);
        this.acc.visible = false;
        this.zzz = sprite(dir, 'zzz', 5 * c, 5 * c);
        this.zzz.set_position(19 * c, 0);
        this.zzz.visible = false;
        this.clock = sprite(dir, 'icon_clock', 5 * c, 5 * c);
        this.clock.set_position(19 * c, 16 * c);
        this.clock.visible = false;
        // rig: gentle hover + sway; inner: hops, squash, dizzy spin
        this.rig = new St.Widget({width: this.size, height: this.size});
        this.rig.set_pivot_point(0.5, 0.85);
        this.inner = new St.Widget({width: this.size, height: this.size});
        this.inner.set_pivot_point(0.5, 0.83);
        for (const a of [this.glow, this.body, this.acc])
            this.inner.add_child(a);
        this.rig.add_child(this.inner);
        this.actor.add_child(this.rig);
        for (const a of [this.zzz, this.clock])
            this.actor.add_child(a);

        this._base = 'idle';
        this._temp = null;
        this._glowLevel = 1;
        // petting: two back-and-forth turns within 2.5 s (was 3 in 1.5 s: too strict by hand)
        this._gesture = new PetGesture(2500, 3, 2);
        this._burst = new ClickBurst();
        this._timers = new Set();
        this.idleEnabled = true;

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
        });
        this._monitorsId = Main.layoutManager.connect('monitors-changed', () => this.applyPos());
        this._scheduleIdle();
    }

    // ---------- frames ----------
    _show(name) {
        this.body.set_content(texture(this._dir, `body_${name}`));
        dbg(`frame=${name}`);
    }

    setBaseFrame(name) {
        this._base = name;
        if (!this._temp)
            this._show(name);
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
                this._show(this._base);
            }
        }, 'temp');
    }

    setAccessory(name, on) {
        if (name === 'headphones')
            this.acc.visible = on;
    }

    setZzz(on) {
        this.zzz.visible = on;
    }

    setClock(on) {
        this.clock.visible = on;
    }

    setGlow(level, tint = null) {
        if (tint)
            this.glow.set_content(texture(this._dir, `glow_${tint}`));
        this._glowLevel = level;
        this.glow.ease({opacity: Math.round(Math.min(255, 170 * level)), duration: 400, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        dbg(`glow=${level}${tint ? ` tint=${tint}` : ''}`);
    }

    setBodyOpacity(f) {
        this.body.opacity = Math.round(BODY_OPACITY * f);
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

    // continuous gentle hover (the user asked for it); paused when asleep,
    // locked or hidden behind windows
    setBob(on) {
        if (on === this._bobbing)
            return;
        this._bobbing = on;
        this.rig.remove_transition('translation-y');
        if (on) {
            this.rig.translation_y = 0;
            this.rig.ease({
                translation_y: -5 * this._sf, duration: 1700, mode: Clutter.AnimationMode.EASE_IN_OUT_SINE,
                repeatCount: -1, autoReverse: true,
            });
        } else {
            this.rig.ease({translation_y: 0, duration: 500, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        }
        dbg(`bob=${on}`);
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
        const [x, y] = this.actor.get_transformed_position();
        return [x + this.size / 2, y + 2 * this.cell];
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
        this._later(rnd(6000, 14000), () => {
            if (this._canIdle())
                this.setFrame('blink', 150);
            this._scheduleIdle();
        }, 'blink');
        this._later(rnd(30000, 60000), () => {
            if (this._canIdle() && !this.body.hover)
                this.setFrame(Math.random() < 0.5 ? 'look_l' : 'look_r', 1200);
        }, 'glance');
    }

    _canIdle() {
        return this.idleEnabled && !this._dragging && !this._temp && this._base === 'idle' && this.actor.visible;
    }

    stopIdle() {
        for (const k of ['blink', 'glance']) {
            if (this[`_t_${k}`]) {
                GLib.source_remove(this[`_t_${k}`]);
                this._timers.delete(this[`_t_${k}`]);
                this[`_t_${k}`] = 0;
            }
        }
    }

    startIdle() {
        this.stopIdle();
        this._scheduleIdle();
    }

    // ---------- mouse ----------
    _onHover() {
        if (this._dragging)
            return;
        if (this.body.hover) {
            this._hoverGlow = this._glowLevel;
            this.glow.ease({opacity: Math.round(Math.min(255, 170 * this._glowLevel * 1.15)), duration: 250, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        } else {
            this.glow.ease({opacity: Math.round(Math.min(255, 170 * this._glowLevel)), duration: 400, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            if (this._temp === 'look_l' || this._temp === 'look_r') {
                this._temp = null;
                this._show(this._base);
            }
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
                if (this._t_wanderStay) {
                    GLib.source_remove(this._t_wanderStay);
                    this._timers.delete(this._t_wanderStay);
                    this._t_wanderStay = 0;
                }
                this._grab = global.stage.grab(this.body);
                this._temp = null;
                this._show('stretch');
            }
        }
        if (this._dragging) {
            this.actor.set_position(Math.round(x - this._dragOff[0]), Math.round(y - this._dragOff[1]));
            return Clutter.EVENT_STOP;
        }
        if (this._base === 'idle' || this._base === 'shh' || this._base === 'sleepy') {
            if (this._gesture.feed(x, Date.now())) {
                this.hop();
                this.setFrame('happy', 2000);
                const prev = this._glowLevel;
                this.setGlow(1.4);
                this._later(2000, () => this.setGlow(prev), 'petglow');
                this._hooks.petted?.();
            } else if (!this._temp || this._temp === 'look_l' || this._temp === 'look_r') {
                const [cx] = this.body.get_transformed_position();
                const mid = cx + this.body.width / 2;
                const want = x < mid - 6 * this._sf ? 'look_l' : x > mid + 6 * this._sf ? 'look_r' : null;
                if (want && this._temp !== want)
                    this.setFrame(want, 1500);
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
            this.inner.set_scale(1.08, 0.9);
            this.inner.ease({scale_x: 1, scale_y: 1, duration: 420, mode: Clutter.AnimationMode.EASE_OUT_ELASTIC});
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
                this.setFrame('dizzy', 2000);
                this.inner.ease({rotation_angle_z: 360, duration: 700, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                    onComplete: () => this.inner.set_rotation_angle(Clutter.RotateAxis.Z_AXIS, 0)});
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

    // smooth flight along a gentle arc (two eased halves through a lifted midpoint)
    flyTo(x, y, onDone = null, fast = false) {
        this.cancelFlight();
        const [x0, y0] = [this.actor.x, this.actor.y];
        const dist = Math.hypot(x - x0, y - y0);
        if (dist < 4) {
            onDone?.();
            return;
        }
        const ms = fast ? Math.min(1800, 700 + dist * 0.6) : Math.min(9000, 2500 + dist * 6);
        const lift = Math.min(120, dist * 0.25) * this._sf;
        const mx = (x0 + x) / 2, my = Math.min(y0, y) - lift;
        const f = this._flight = {};
        this.setFrame(x < x0 ? 'look_l' : 'look_r', ms);
        this.actor.ease({
            x: mx, y: my, duration: ms / 2, mode: Clutter.AnimationMode.EASE_IN_SINE,
            onComplete: () => {
                if (this._flight !== f)
                    return;
                this.actor.ease({
                    x, y, duration: ms / 2, mode: Clutter.AnimationMode.EASE_OUT_SINE,
                    onComplete: () => {
                        if (this._flight !== f)
                            return;
                        this._flight = null;
                        this._queueRestack();
                        onDone?.();
                    },
                });
            },
        });
        dbg(`fly to ${Math.round(x)},${Math.round(y)} in ${Math.round(ms)}ms`);
    }

    cancelWander() {
        if (this._t_wanderStay) {
            GLib.source_remove(this._t_wanderStay);
            this._timers.delete(this._t_wanderStay);
            this._t_wanderStay = 0;
        }
    }

    cancelFlight() {
        if (!this._flight)
            return;
        dbg('flight cancelled');
        this._flight = null;
        this.actor.remove_transition('x');
        this.actor.remove_transition('y');
    }

    wander(onBack = null) {
        const mon = Main.layoutManager.monitors[this.monitorIndex()] ?? homeMonitor();
        const wa = Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.monitors.indexOf(mon));
        const m = 40 * this._sf;
        const x = wa.x + m + Math.random() * Math.max(1, wa.width - this.size - 2 * m);
        const y = wa.y + m + Math.random() * Math.max(1, wa.height - this.size - 2 * m);
        this.flyTo(x, y, () => {
            this._later(rnd(20000, 45000), () => {
                const [hx, hy] = this.homeXY();
                this.flyTo(hx, hy, onBack);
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
        // reparenting stops running transitions (e.g. the fade-in at startup):
        // settle opacities, then restart the hover
        this.actor.remove_transition('opacity');
        this.actor.opacity = 255;
        this.glow.remove_transition('opacity');
        this.glow.opacity = Math.round(Math.min(255, 170 * this._glowLevel));
        const bob = this._bobbing;
        this._bobbing = null;
        if (bob)
            this.setBob(true);
        dbg(`onTop=${on}`);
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
