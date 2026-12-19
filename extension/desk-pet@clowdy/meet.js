// The first meeting on GNOME: the flight in and the cards above him. The words are in meeting.js.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {cardStyle, textStyle, cardY, follow, hideBubble, monitorAt} from './bubble.js';
import {summon, release} from './peek.js';
import {KEY_URL, LOOK_KEY, cleanName, randomLook} from './options.js';
import {STEPS, words} from './meeting.js';
import {dbg} from './pet.js';

const WIDTH = 340, SILENT_MS = 45000;

export class Meeting {
    // on: {ctx(), change({..}), say(text, ms), begun(), locked(), hasKey(), canHear(), pasteKey(cb), train(cb), stopTraining()}
    constructor(on) {
        this._on = on;
        this._at = null;
        this._timers = new Map();
    }

    get isOpen() {
        return !!this._at;
    }

    // a click on him or a call by name: at the last card it is what the card asks for, before that it is too early
    interrupt() {
        if (this._at === 'tips')
            this.close();
        return !this._at;
    }

    _later(name, ms, fn = null) {
        if (this._timers.has(name))
            GLib.source_remove(this._timers.get(name));
        this._timers.delete(name);
        if (fn) {
            this._timers.set(name, GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
                this._timers.delete(name);
                fn();
                return GLib.SOURCE_REMOVE;
            }));
        }
    }

    // the first login: he stays away until the desktop is there to be seen
    wait() {
        this._at = 'wait';
        this._on.ctx().pet.actor.hide();
        let calm = 0; // the desktop has to be there for two looks in a row: GNOME may be just about to open the overview
        const look = () => {
            if (Main.overview.visible || Main.layoutManager._startingUp || this._on.locked() || global.display.get_monitor_in_fullscreen(global.display.get_current_monitor()))
                calm = 0;
            else if (++calm > 1)
                return this.start(true);
            this._later('wait', 900, look);
        };
        look();
    }

    // fresh: comes from beyond the edge; otherwise from where he is now
    start(fresh = false) {
        const {pet} = this._on.ctx();
        if (!pet || this._at && this._at !== 'wait')
            return;
        this._at = 'fly';
        hideBubble(false);
        const wa = Main.layoutManager.getWorkAreaForMonitor(global.display.get_current_monitor()), at = (x, y) => [Math.round(wa.x + wa.width * x - pet.size / 2), Math.round(wa.y + wa.height * y - pet.size / 2)];
        if (fresh) {
            pet.actor.set_position(wa.x - pet.size, at(0, 0.25)[1]);
            pet.actor.opacity = 255;
            pet.actor.show();
            this._on.begun();
        }
        dbg(`meeting starts fresh=${fresh}`);
        pet.sparkle = true;
        const still = fn => () => this._at === 'fly' && fn();
        this._later('late', 8000, still(() => this._show('hi'))); // somebody caught him on the way, or locked the screen
        summon({...this._on.ctx(), busy: false}, still(() => pet.flyTo(...at(0.5, 0.6), still(() => {
            pet.sparkle = false;
            pet.spin(2);
            this._later('hi', 850, still(() => {
                pet.setFrame('boo', 1400);
                pet.hop();
                this._show('hi');
            }));
        }), true)), at(0.72, 0.28));
    }

    // a card above him; note: what came of the last press, instead of the usual line
    _show(step, note = '') {
        const {pet, settings} = this._on.ctx();
        this._drop();
        if (!pet)
            return;
        this._at = step;
        dbg(`meeting ${step}${note ? ` ${note.replace(/\n/g, ' | ')}` : ''}`);
        const w = words(step, {name: settings.name, has: step === 'mind' ? this._on.hasKey() : settings.wake, can: this._on.canHear()});
        const sf = St.ThemeContext.get_for_stage(global.stage).scale_factor, n = STEPS.indexOf(step) + 1;
        const label = (text, dim, style_class) => {
            const l = new St.Label({style_class, text, style: textStyle(dim), x_expand: true});
            l.clutter_text.line_wrap = true;
            return l;
        };
        const card = new St.BoxLayout({style_class: 'desk-pet-confirm', orientation: Clutter.Orientation.VERTICAL, reactive: true, style: cardStyle(), width: WIDTH * sf});
        const top = new St.BoxLayout({style_class: 'desk-pet-confirm-row'});
        top.add_child(label(w.title, false, 'desk-pet-confirm-title'));
        if (n)
            top.add_child(new St.Label({style_class: 'desk-pet-notes', text: `${n}/${STEPS.length}`, style: textStyle(true)}));
        if (step !== 'hi' && step !== 'tips') {
            const x = new St.Button({style_class: 'desk-pet-close', label: '×', style: textStyle(true), can_focus: true, y_align: Clutter.ActorAlign.START});
            x.connect('clicked', () => this._putOff());
            top.add_child(x);
        }
        card.add_child(top);
        if (note || w.text)
            card.add_child(label(note || w.text, true, 'desk-pet-notes'));
        if (step === 'name')
            card.add_child(this._nameEntry(settings.name));
        const row = new St.BoxLayout({style_class: 'desk-pet-confirm-row', x_align: Clutter.ActorAlign.END});
        for (const kind of ['no', 'more', 'yes']) {
            if (!w[kind])
                continue;
            const b = new St.Button({style_class: `desk-pet-btn${kind === 'yes' ? ' desk-pet-btn-primary' : ''}`, label: w[kind], can_focus: true, ...kind !== 'yes' && {style: textStyle()}});
            b.connect('clicked', () => this._press(step, kind));
            row.add_child(b);
        }
        card.add_child(row);

        // the card lies in a layer as big as the screen: it takes clicks only while he has the keyboard
        const layer = this._layer = new St.Widget({reactive: false, x: 0, y: 0, width: global.stage.width, height: global.stage.height});
        layer.add_child(card);
        layer.connect('button-press-event', (a, e) => {
            if (global.stage.get_event_actor(e) !== layer) // stopping it here would take the click from the buttons too
                return Clutter.EVENT_PROPAGATE;
            this._ungrab();
            return Clutter.EVENT_STOP;
        });
        Main.layoutManager.addTopChrome(layer);
        this._card = card;
        const [, h] = card.get_preferred_height(WIDTH * sf);
        follow(card, pet.actor, () => {
            const [x, y] = pet.anchorPoint(), m = monitorAt(x, y), cw = WIDTH * sf;
            card.set_position(Math.round(Math.min(Math.max(x - cw / 2, m.x + 8), m.x + m.width - cw - 8)), cardY(y, h, m, pet.actor.y + pet.size));
        });
    }

    // a click on the line brings the keyboard, Enter or a click elsewhere gives it back: nobody's typing is interrupted
    _nameEntry(name) {
        const box = new St.BoxLayout({style_class: 'desk-pet-ask', style: cardStyle()});
        const entry = this._entry = new St.Entry({style_class: 'desk-pet-ask-entry', hint_text: name, can_focus: true, x_expand: true, style: textStyle()});
        entry.clutter_text.max_length = 24;
        entry.clutter_text.connect('key-focus-in', () => this._later('keys', 0, () => this._grabKeys())); // the line takes the click itself
        entry.clutter_text.connect('activate', () => this._press('name', 'yes'));
        entry.clutter_text.connect('key-press-event', (a, e) => {
            if (e.get_key_symbol() !== Clutter.KEY_Escape)
                return Clutter.EVENT_PROPAGATE;
            this._ungrab();
            return Clutter.EVENT_STOP;
        });
        box.add_child(entry);
        return box;
    }

    _grabKeys() {
        if (this._grab || !this._entry)
            return;
        this._layer.reactive = true;
        this._grab = Main.pushModal(this._layer, {actionMode: Shell.ActionMode.POPUP});
        this._entry.grab_key_focus();
    }

    _ungrab() {
        if (!this._grab)
            return;
        Main.popModal(this._grab);
        this._grab = null;
        this._layer.reactive = false;
    }

    _drop() {
        this._ungrab();
        this._layer?.destroy();
        this._layer = this._card = this._entry = null;
    }

    _press(step, kind) {
        const {pet, settings} = this._on.ctx();
        if (!pet || this._at !== step)
            return;
        dbg(`meeting press ${step} ${kind}`);
        const next = () => this._show(STEPS[STEPS.indexOf(step) + 1] ?? 'tips');
        switch (`${step} ${kind}`) {
        case 'hi no':
            return this._putOff();
        case 'name yes': {
            const name = cleanName(this._entry.get_text().trim());
            if (name && name !== settings.name) {
                this._on.change({name});
                pet.setFrame('happy', 1500);
                pet.hop();
            }
            break;
        }
        case 'look more':
            this._before ??= Object.fromEntries(Object.values(LOOK_KEY).map(k => [k, settings[k]]));
            this._on.change(randomLook());
            return this._show('look'); // the card wears his colours
        case 'look no':
            if (this._before)
                this._on.change(this._before);
            return this._show('look');
        case 'mind more':
            try {
                Gio.AppInfo.launch_default_for_uri(KEY_URL.gemini, global.create_app_launch_context(0, -1));
            } catch (e) {
                return this._show('mind', KEY_URL.gemini);
            }
            return;
        case 'mind yes':
            if (this._on.hasKey())
                break;
            this._on.pasteKey((text, ok) => {
                if (this._at !== 'mind') // closed meanwhile
                    return this._on.ctx().pet && this._on.say(text, 7000);
                pet.setFrame(ok ? 'happy' : ok === null ? 'look_l' : 'sleepy', 1500);
                this._show('mind', text);
            });
            return;
        case 'voice yes':
            if (!this._on.canHear())
                break;
            return this._lesson();
        case 'tips yes':
            pet.setFrame('happy', 1500);
            return this.close();
        }
        next();
    }

    // he says everything himself here, in bubbles; in the end, or when it stays quiet, the last card comes
    _lesson() {
        this._drop();
        this._at = 'lesson';
        if (!this._on.ctx().settings.wake)
            this._on.change({wake: true});
        const end = ms => this._later('lesson', ms, () => {
            this._on.stopTraining();
            hideBubble(false);
            this._hold(() => this._show('tips'));
        });
        end(SILENT_MS);
        this._on.train(done => end(done ? 2600 : SILENT_MS));
    }

    _hold(then) {
        const ctx = this._on.ctx();
        if (ctx.pet)
            summon({...ctx, busy: false}, then);
    }

    _putOff() {
        this.close();
        this._on.say(words('later').title, 6000);
    }

    // at any moment; he flies home
    close() {
        if (!this._at)
            return;
        const was = this._at;
        for (const name of [...this._timers.keys()])
            this._later(name);
        this._drop();
        this._at = this._before = null;
        if (was === 'lesson')
            this._on.stopTraining();
        const {pet} = this._on.ctx();
        if (pet) {
            pet.sparkle = false;
            pet.actor.show();
        }
        release(was === 'tips' ? 400 : 6300);
        dbg('meeting over');
    }
}
