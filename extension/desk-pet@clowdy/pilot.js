// The autopilot's hands and eyes in the shell: it reads the window in front of him (desk_pet_sight.py), flies there and
// clicks, types, presses keys, scrolls. One Pilot lives for one task; desk_pet_pilot.py decides, this only does.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GdkPixbuf from 'gi://GdkPixbuf';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {toScreen, scaleOf, parseCombo, beside, isTakeover, userTook} from './pilotlogic.js';
import {clickAt, typeText, pressKeys, scrollAt, warmInput} from './tools.js';
import {showFrame, hideFrame, showCard, hideCard} from './pilotui.js';

const RUN_DIR = GLib.build_filenamev([GLib.get_user_runtime_dir(), 'desk-pet']);
const SETTLE_MS = 150;     // after an action, before asking "did the screen change?"
const OPEN_WAIT_MS = 5000; // a program opening: how long to wait for its window
const SHOT_SIDE = 1024;    // the screenshot's long side for the model
const PRESS_MS = 40;       // between moving the pointer and pressing
const WATCH_MS = 50;       // how often the real mouse is checked
const ESC_PAIR_MS = 1000;  // two Esc within this stop him
const OWN_KEY_MS = 300;    // an Esc he pressed himself comes back through the grab: not the user's
const OWN_INPUT_MS = 400;  // the input after his own presses is still his

const later = (ms, fn) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    fn();
    return GLib.SOURCE_REMOVE;
});
const names = els => (els ?? []).map(e => `${e.role}\u0001${e.name}`).join('\u0002');
// Guide waits for the user's own step: a typed value or a ticked box counts too
const fullNames = els => (els ?? []).map(e => `${e.role}\u0001${e.name}\u0001${e.value ?? ''}\u0001${(e.states ?? []).join()}`).join('\u0002');
const idleMonitor = () => {
    try {
        return global.backend.get_core_idle_monitor();
    } catch (e) {
        return null;
    }
};

export class Pilot {
    // host: {dir, pet() -> Pet|null, open(text, reply(msg, failed)), say(text), color(), stopped(reason): told at once when he is stopped}
    constructor(host) {
        this._host = host;
        this._stopped = null;
        this._view = null;   // the last look: {elements, window, scale, img, win, names}
        this._fresh = null;  // a look taken while checking for a change, good for the next look
        this._queue = [];
        this._proc = null;
        this._card = null;
        warmInput();
        this._watchStart();
        this._escStart();
    }

    // ---------- stops: the user's clicks or keys, Esc twice (moving the mouse alone is fine); the voice ("стоп") comes from the shell ----------
    // The user's keys and still clicks are seen as the system's idle time starting again while his own hands rest.
    _watchStart() {
        this.ours = global.get_pointer().slice(0, 2);
        this._prevPtr = this.ours;
        this._idle = idleMonitor();
        this._lastIdle = this._idle?.get_idletime() ?? 0;
        this._ownAt = 0;
        this._watchId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, WATCH_MS, () => {
            const [x, y, mods] = global.get_pointer(), now = [x, y], t = GLib.get_monotonic_time();
            const idle = this._idle?.get_idletime() ?? Infinity, lastIdle = this._lastIdle, prev = this._prevPtr; // no idle time: never a restart
            this._lastIdle = idle;
            this._prevPtr = now;
            if (this._watchOff) // Guide: the user's own hand is the point
                return GLib.SOURCE_CONTINUE;
            const mine = this._busy || t - this._ownAt < OWN_INPUT_MS * 1000;
            const took = userTook({prev, now, idle, lastIdle, mods, mine});
            if (this._card) { // on a card the hand is for its buttons: the countdown waits for them
                if (took || isTakeover(this.ours, now))
                    this._card.hold?.();
                this.ours = now;
                return GLib.SOURCE_CONTINUE;
            }
            if (!took) // moving the mouse is fine: only a click, a key or Esc twice takes over
                return GLib.SOURCE_CONTINUE;
            console.log(`desk-pet: autopilot stopped by the user: ${took}`);
            this.stop(took);
            return GLib.SOURCE_CONTINUE;
        });
    }

    _escStart() {
        if (this._esc || this._stopped)
            return;
        try {
            this._esc = global.display.grab_accelerator('Escape', Meta.KeyBindingFlags.NONE);
        } catch (e) {
            this._esc = 0;
        }
        if (!this._esc)
            return console.warn('desk-pet: Esc could not be taken: the mouse and "стоп" still stop him');
        this._escName = Meta.external_binding_name_for_action(this._esc);
        Main.wm.allowKeybinding(this._escName, Shell.ActionMode.ALL);
        this._escSig = global.display.connect('accelerator-activated', (d, action) => {
            if (action !== this._esc)
                return;
            const t = GLib.get_monotonic_time();
            if (t - (this._ownKeyAt ?? 0) < OWN_KEY_MS * 1000)
                return;
            if (this._card) // one Esc on a card is "no"
                return this._card.close();
            if (t - (this._lastEsc ?? 0) < ESC_PAIR_MS * 1000)
                this.stop('esc');
            this._lastEsc = t;
        });
    }

    _stopsEnd() {
        if (this._watchId)
            GLib.source_remove(this._watchId);
        this._watchId = 0;
        this._escEnd();
    }

    _escEnd() {
        if (this._escSig)
            global.display.disconnect(this._escSig);
        this._escSig = 0;
        if (this._esc) {
            global.display.ungrab_accelerator(this._esc);
            Main.wm.allowKeybinding(this._escName, Shell.ActionMode.NONE);
        }
        this._esc = 0;
    }

    get stopped() {
        return this._stopped;
    }

    // ---------- eyes ----------
    _sight(req, done) {
        this._queue.push(done);
        if (!this._proc) {
            try {
                this._proc = Gio.Subprocess.new(['python3', '-I', `${this._host.dir}/desk_pet_sight.py`],
                    Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
                this._in = this._proc.get_stdin_pipe();
                this._out = Gio.DataInputStream.new(this._proc.get_stdout_pipe());
            } catch (e) {
                console.warn(`desk-pet: sight did not start: ${e.message}`);
                this._queue.splice(0).forEach(d => d({elements: []}));
                return;
            }
        }
        try {
            this._in.write_all(new TextEncoder().encode(`${JSON.stringify(req)}\n`), null);
        } catch (e) {
            this._queue.splice(0).forEach(d => d({elements: [], error: e.message}));
            return;
        }
        this._out.read_line_async(GLib.PRIORITY_DEFAULT, null, (s, res) => {
            let out = {elements: []};
            try {
                const [line] = s.read_line_finish_utf8(res);
                out = JSON.parse(line ?? '{}');
            } catch (e) {
                console.warn(`desk-pet: sight answer: ${e.message}`);
            }
            this._queue.shift()?.(out);
        });
    }

    _focus() {
        return global.display.focus_window ?? null;
    }

    _rect(w) {
        const r = w.get_frame_rect();
        if (w.get_client_type() === Meta.WindowClientType.WAYLAND) // its elements count from the visible frame, without shadows
            return [r.x, r.y, r.width, r.height];
        try { // X11: from the client window (a title bar drawn by the shell is not part of it)
            const c = w.frame_rect_to_client_rect(r);
            return [c.x, c.y, c.width, c.height];
        } catch (e) {
            return [r.x, r.y, r.width, r.height];
        }
    }

    look(args, reply) {
        if (this._stopped)
            return reply(JSON.stringify({elements: [], stopped: true}));
        const w = this._focus();
        if (!w) {
            this._view = null;
            return reply(JSON.stringify({elements: [], app: null, title: null, window: null}));
        }
        const rect = this._rect(w);
        const use = out => {
            const view = {elements: out.elements ?? [], app: out.app ?? w.get_wm_class(), title: out.title ?? w.get_title(), window: rect,
                ms: out.ms};
            this._view = {...view, scale: scaleOf(out.size, [rect[2], rect[3]]), img: null, win: w, names: names(view.elements)};
            if (!args?.image)
                return reply(JSON.stringify(view));
            this._shot(rect, img => {
                view.image = img?.data ?? null;
                this._view.img = img ? [img.w, img.h] : null;
                reply(JSON.stringify(view));
            });
        };
        const f = this._fresh;
        this._fresh = null;
        if (f && !args?.fresh && f.win === w && GLib.get_monotonic_time() - f.at < 400000)
            return use(f.out);
        this._sight({pid: w.get_pid(), title: w.get_title()}, use);
    }

    async _shot(rect, done) {
        const file = `${RUN_DIR}/pilot-${GLib.get_monotonic_time()}.png`;
        try {
            GLib.mkdir_with_parents(RUN_DIR, 0o700);
            const stream = Gio.File.new_for_path(file).replace(null, false, Gio.FileCreateFlags.PRIVATE, null);
            await new Shell.Screenshot().screenshot_area(rect[0], rect[1], rect[2], rect[3], stream);
            stream.close(null);
            const src = GdkPixbuf.Pixbuf.new_from_file_at_scale(file, SHOT_SIDE, SHOT_SIDE, true);
            const pb = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, false, 8, src.get_width(), src.get_height()); // JPEG has no alpha
            pb.fill(0xffffffff);
            src.composite(pb, 0, 0, src.get_width(), src.get_height(), 0, 0, 1, 1, GdkPixbuf.InterpType.NEAREST, 255);
            const [, buf] = pb.save_to_bufferv('jpeg', ['quality'], ['75']);
            done({data: GLib.base64_encode(buf), w: pb.get_width(), h: pb.get_height()});
        } catch (e) {
            console.warn(`desk-pet: pilot screenshot: ${e.message}`);
            done(null);
        } finally {
            GLib.unlink(file);
        }
    }

    // ---------- hands ----------
    _box(target) { // the element in stage pixels {x, y, w, h}
        const v = this._view, s = v.scale || 1, [bx, by, bw, bh] = target.box;
        return {x: v.window[0] + bx / s, y: v.window[1] + by / s, w: bw / s, h: bh / s};
    }

    _fly(t, onDone = null) {
        const pet = this._host.pet();
        if (!pet) {
            onDone?.();
            return;
        }
        const cx = t.x + t.w / 2, cy = t.y + t.h / 2;
        const mon = Main.layoutManager.monitors.find(m => cx >= m.x && cx < m.x + m.width && cy >= m.y && cy < m.y + m.height) ??
            Main.layoutManager.primaryMonitor;
        const [x, y] = beside(t, [pet.actor.width, pet.actor.height], mon);
        pet.flyTo(x, y, onDone, true);
    }

    _signature(full = false) {
        const w = this._focus();
        return {w, title: w?.get_title() ?? null, names: full ? fullNames(this._view?.elements) : this._view?.names ?? '', full};
    }

    // did the screen change since `before`? a new window or title at once; else the window's elements
    _changed(before, done) {
        const w = this._focus();
        if (w !== before.w || (w?.get_title() ?? null) !== before.title)
            return done(true);
        if (!w)
            return done(false);
        this._sight({pid: w.get_pid(), title: w.get_title()}, out => {
            this._fresh = {out, win: w, at: GLib.get_monotonic_time()};
            done((before.full ? fullNames : names)(out.elements) !== before.names);
        });
    }

    // a point in stage pixels for the element, or null when it is not inside the window (an empty or stale box)
    _point(target) {
        const v = this._view, [bx, by, bw, bh] = target?.box ?? [0, 0, 0, 0];
        if (!(bw > 0 && bh > 0))
            return null;
        const [x, y] = toScreen(target.box, v.window, v.scale), [wx, wy, ww, wh] = v.window;
        return x >= wx && y >= wy && x <= wx + ww && y <= wy + wh ? [x, y] : null;
    }

    // while he works the clicks go through him: in flight he may be just where the click lands
    _ghost(on) {
        const body = this._host.pet()?.body;
        if (!body)
            return;
        if (on && this._reactive === undefined) {
            this._reactive = body.reactive;
            body.reactive = false;
        } else if (!on && this._reactive !== undefined) {
            body.reactive = this._reactive;
            this._reactive = undefined;
        }
    }

    act(cmd, target, reply) {
        if (this._stopped)
            return reply('stopped');
        this._ghost(true);
        hideFrame();
        this._watchOff = false;
        this._fresh = null;
        const v = this._view, before = this._signature();
        const done = r => {
            this._busy = false;
            this._ownAt = GLib.get_monotonic_time();
            reply(r);
        };
        const finish = (problem = null, settle = SETTLE_MS) => {
            this._ownAt = GLib.get_monotonic_time();
            later(settle, () => {
                if (this._stopped)
                    return done('stopped');
                this._changed(before, changed => done(this._stopped ? 'stopped' : problem ?? (changed ? 'changed' : 'ok')));
            });
        };
        const needView = ['click', 'dclick', 'rclick', 'click_at', 'type', 'scroll', 'key'].includes(cmd.cmd);
        if (needView && (!v?.window || v.win !== this._focus()))
            return reply('the window changed: look again');
        const at = target && cmd.cmd !== 'click_at' ? this._point(target) : null;
        if (target && cmd.cmd !== 'click_at' && !at)
            return reply('that element is not inside the window: look again');
        this._busy = true;
        switch (cmd.cmd) {
        case 'click': case 'dclick': case 'rclick': {
            const t = this._box(target), [x, y] = at;
            this._fly(t); // the flight is for the eyes: the click does not wait for it
            this.ours = [x, y];
            return clickAt(x, y, {count: cmd.cmd === 'dclick' ? 2 : 1, button: cmd.cmd === 'rclick' ? 'right' : 'left', stay: true, delay: PRESS_MS,
                done: () => finish()});
        }
        case 'click_at': {
            const [wx, wy, ww, wh] = v.window;
            const x = Math.round(wx + (v.img ? cmd.x * ww / v.img[0] : cmd.x / (v.scale || 1)));
            const y = Math.round(wy + (v.img ? cmd.y * wh / v.img[1] : cmd.y / (v.scale || 1)));
            if (x < wx || y < wy || x > wx + ww || y > wy + wh)
                return done('that point is outside the window');
            this._fly({x: x - 4, y: y - 4, w: 8, h: 8});
            this.ours = [x, y];
            return clickAt(x, y, {count: 1, stay: true, delay: PRESS_MS, done: () => finish()});
        }
        case 'type': {
            // right before the paste: still not stopped, still the same window
            const go = () => this._stopped ? done('stopped') : this._focus() !== v.win ? done('the window changed: look again')
                : typeText(cmd.text, (msg, failed) => finish(failed ? msg : null), 60);
            if (!target)
                return go();
            const [x, y] = at;
            this._fly(this._box(target));
            this.ours = [x, y];
            return clickAt(x, y, {count: 1, stay: true, delay: PRESS_MS, done: () => later(80, go)});
        }
        case 'key': {
            const keys = parseCombo(cmd.keys);
            if (!keys.length)
                return done(`unknown key ${cmd.keys}`);
            const esc = keys.includes('Escape') && this._esc;
            if (esc) // his own Esc is for the program: let go of it for the press
                this._escEnd();
            this._ownKeyAt = GLib.get_monotonic_time();
            const ok = pressKeys(keys);
            if (esc)
                later(OWN_KEY_MS, () => this._escStart());
            if (!ok)
                return done(`unknown key ${cmd.keys}`);
            return finish();
        }
        case 'scroll': {
            const [x, y] = at ?? [Math.round(v.window[0] + v.window[2] / 2), Math.round(v.window[1] + v.window[3] / 2)];
            scrollAt(x, y, cmd.dir, cmd.n);
            this.ours = [x, y];
            return finish(null, 250);
        }
        case 'open':
            return this._host.open(cmd.text, (msg, failed) => {
                if (failed)
                    return done(msg);
                const start = GLib.get_monotonic_time();
                const wait = () => {
                    if (this._stopped)
                        return done('stopped');
                    const w = this._focus();
                    if (w && (w !== before.w || w.get_title() !== before.title))
                        return later(400, () => done(this._stopped ? 'stopped' : 'changed')); // let it draw its first frame
                    if (GLib.get_monotonic_time() - start > OPEN_WAIT_MS * 1000)
                        return done('changed'); // maybe it was open already: look again anyway
                    later(100, wait);
                };
                wait();
            });
        default:
            return done(`unknown command ${cmd.cmd}`);
        }
    }

    _color() {
        return this._host.color?.() ?? '#7ec8ff';
    }

    // Guide and Preview: a frame around the element with what to do there, and he hovers beside it
    point(target, text, kind, reply) {
        if (this._stopped)
            return reply('stopped');
        this._watchOff = kind === 'guide'; // now it is the user's hand that moves
        if (!target?.box || !this._view?.window) {
            hideFrame();
            this._host.say(text);
            return reply('ok');
        }
        const t = this._box(target);
        showFrame(t, text, this._color());
        this._fly(t);
        reply('ok');
    }

    // countdown or yes-card above his head; the element it is about gets a frame meanwhile
    confirm(kind, text, seconds, reply, target = null) {
        if (this._stopped)
            return reply('stopped');
        if (target?.box && this._view?.window)
            showFrame(this._box(target), '', this._color());
        const pet = this._host.pet();
        this._card = showCard({kind, text, seconds, near: pet ? pet.anchorPoint() : null}, r => {
            this._card = null;
            this.ours = global.get_pointer().slice(0, 2); // the hand that pressed a button is not a takeover
            hideFrame();
            reply(this._stopped ? 'stopped' : r);
        });
    }

    // the user does the step (Guide) or a page loads: wait until the window, its title or its elements change
    waitChange(seconds, reply) {
        const before = this._signature(this._watchOff), end = GLib.get_monotonic_time() + seconds * 1e6;
        let polls = 0;
        const tick = () => {
            if (this._stopped)
                return reply('stopped');
            const w = this._focus();
            if (w !== before.w || (w?.get_title() ?? null) !== before.title)
                return reply('changed');
            if (GLib.get_monotonic_time() > end)
                return reply('same');
            if (++polls % 4 || !w) // the elements every second, the window four times a second
                return later(250, tick);
            this._changed(before, changed => changed ? reply('changed') : later(250, tick));
        };
        later(250, tick);
    }

    stop(reason = 'user') {
        const first = !this._stopped;
        this._stopped ??= reason;
        hideCard();
        hideFrame();
        if (first && reason !== 'done')
            this._host.stopped?.(reason); // said and let go now, not at his next step
    }

    destroy() {
        this.stop('done');
        this._stopsEnd();
        this._ghost(false);
        try {
            this._in?.close(null);
            this._proc?.force_exit();
        } catch (e) {}
        this._proc = null;
        this._queue.splice(0).forEach(d => d({elements: []}));
    }
}
