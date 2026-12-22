// New versions: he flies up with the news, shows the progress and comes back as the new one, without logging out.
// Loading, the check of the signature and copying are in desk_pet_update.py.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {cardStyle, textStyle, cardY, follow, hideBubble, monitorAt} from './bubble.js';
import {summon, release} from './peek.js';
import {firstLines} from './logic.js';
import {dbg} from './pet.js';
import {lang, tr} from './i18n.js';

const WIDTH = 360; // the widest card
const FIRST_S = 60, EVERY_S = 6 * 3600, AGAIN_S = 30, DAY = 24 * 3600 * 1000, BAR = 78, CELL = 3; // the bar fills in whole pixels of the picture

export class Updates {
    // on: {ctx(), change({..}), say(text, ms), busy()}
    constructor(ext, on) {
        this._ext = ext;
        this._on = on;
        this._dir = ext.path;
        this.version = ext.metadata['version-name'];
        this.news = null;
        this._wait(FIRST_S);
    }

    get isOpen() {
        return !!this._card;
    }

    _wait(s) {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, s, () => {
            this._timer = 0;
            this._wait(EVERY_S);
            const set = this._on.ctx().settings;
            if (set.updates && Date.now() >= (Number(set.updateLater) || 0) && !this._proc)
                this.check(false);
            return GLib.SOURCE_REMOVE;
        });
    }

    // after an update the new version says hello once
    greet() {
        const {settings, pet} = this._on.ctx(), before = settings.lastVersion;
        if (!pet || before === this.version)
            return;
        this._on.change({lastVersion: this.version, updateLater: 0});
        if (!before)
            return; // just installed
        this._hello = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 900, () => {
            this._hello = 0;
            const p = this._on.ctx().pet;
            p?.spin(1, () => p.setFrame('happy', 2500));
            if (p)
                this._on.say(tr(`Я обновился до ${this.version}! Спасибо`, `I am updated to ${this.version}! Thank you`, `${this.version} versiyaga yangilandim! Rahmat`), 8000);
            return GLib.SOURCE_REMOVE;
        });
    }

    // from the menu or the settings window
    ask() {
        if (this._card || this._proc)
            return;
        if (this.news)
            this.offer();
        else
            this.check(true);
    }

    // onLine(message) for every line; exactly one last call with null
    _run(what, onLine) {
        let proc;
        try {
            proc = Gio.Subprocess.new(['python3', '-I', `${this._dir}/desk_pet_update.py`, what], Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        } catch (e) {
            console.warn(`desk-pet: update: ${e.message}`);
            onLine(null);
            return;
        }
        this._proc = proc;
        const out = Gio.DataInputStream.new(proc.get_stdout_pipe());
        const next = () => out.read_line_async(GLib.PRIORITY_DEFAULT, null, (o, res) => {
            let line = null, msg = null;
            try {
                line = o.read_line_finish_utf8(res)[0];
                msg = line === null ? null : JSON.parse(line);
            } catch (e) {
                console.warn(`desk-pet: update: ${e.message}`);
            }
            if (this._proc !== proc)
                return;
            if (line === null)
                this._proc = null;
            if (msg || line === null)
                onLine(msg);
            if (line !== null)
                next();
        });
        next();
    }

    check(asked) {
        let a = {type: 'error'};
        this._run('check', msg => {
            if (msg) {
                a = msg;
                return;
            }
            dbg(`update ${a.type} ${a.version ?? a.text ?? ''}`);
            this.news = a.type === 'news' ? a : null;
            if (this.news)
                this.offer(asked);
            else if (asked && this._on.ctx().pet)
                this._on.say({
                    none: tr(`У тебя самая новая версия, ${this.version}`, `You have the newest version, ${this.version}`, `Senda eng yangi versiya, ${this.version}`),
                    linked: tr('Я запущен прямо из папки проекта, её обновляет git', 'I run from the project folder; git updates it', "Men to'g'ridan-to'g'ri loyiha papkasidan ishlayapman, uni git yangilaydi"),
                }[a.type] ?? tr('Не получилось проверить обновления. Есть интернет?', 'Could not check for updates. Is there internet?', "Yangilanishlarni tekshirib bo'lmadi. Internet bormi?"), 6000);
        });
    }

    offer(now = true) {
        const ctx = this._on.ctx(), {pet} = ctx, mi = global.display.get_current_monitor();
        if (!pet || !now && (this._on.busy() || global.display.get_monitor_in_fullscreen(mi))) {
            if (this._again)
                GLib.source_remove(this._again);
            this._again = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, AGAIN_S, () => {
                this._again = 0;
                if (this.news && !this._card)
                    this.offer(false);
                return GLib.SOURCE_REMOVE;
            });
            return;
        }
        hideBubble(false);
        const sf = St.ThemeContext.get_for_stage(global.stage).scale_factor, [px, py] = global.get_pointer(), [ax, ay] = pet.anchorPoint();
        const far = Math.hypot(px - ax, py - ay) > 400 * sf;
        // flies up to you, his home stays where it was
        summon(ctx, () => this._showOffer(), far ? [px + 90 * sf, py - 20 * sf] : null);
    }

    // a card above him; it moves when he does
    _open(...children) {
        this.close();
        const {pet} = this._on.ctx();
        const card = new St.BoxLayout({style_class: 'desk-pet-confirm', orientation: Clutter.Orientation.VERTICAL, reactive: true, style: cardStyle()});
        children.filter(Boolean).forEach(c => card.add_child(c));
        Main.layoutManager.addTopChrome(card);
        const w = Math.min(card.get_preferred_width(-1)[1], WIDTH * St.ThemeContext.get_for_stage(global.stage).scale_factor);
        card.width = w; // a long line wraps instead of stretching the card over half of the screen
        const [, h] = card.get_preferred_height(w);
        follow(card, pet.actor, () => {
            const [x, y] = pet.anchorPoint(), m = monitorAt(x, y);
            card.set_position(Math.round(Math.min(Math.max(x - w / 2, m.x + 8), m.x + m.width - w - 8)), cardY(y, h, m, pet.actor.y + pet.size));
        });
        this._card = card;
        return card;
    }

    close() {
        this._card?.destroy();
        this._card = this._bar = null;
    }

    _showOffer() {
        const {pet} = this._on.ctx(), n = this.news;
        if (!pet || !n)
            return;
        pet.hop();
        pet.setFrame('happy', 2500);
        const button = (label, main, fn) => {
            const b = new St.Button({style_class: `desk-pet-btn${main ? ' desk-pet-btn-primary' : ''}`, label, can_focus: true, ...!main && {style: textStyle()}});
            b.connect('clicked', fn);
            return b;
        };
        const title = new St.Label({style_class: 'desk-pet-confirm-title', text: tr(`Вышла новая версия ${n.version}! Обновить меня?`, `Version ${n.version} is out! Update me?`, `Yangi versiya chiqdi: ${n.version}! Yangilanaymi?`), style: textStyle()});
        const text = firstLines(n.notes, lang()), notes = text && new St.Label({style_class: 'desk-pet-notes', text, style: textStyle(true)});
        if (notes)
            notes.clutter_text.set({line_wrap: true, line_wrap_mode: Pango.WrapMode.WORD_CHAR, ellipsize: Pango.EllipsizeMode.NONE});
        const row = new St.BoxLayout({style_class: 'desk-pet-confirm-row', x_align: Clutter.ActorAlign.END});
        row.add_child(button(tr('Позже', 'Later', 'Keyinroq'), false, () => {
            this._on.change({updateLater: Date.now() + DAY});
            this.close();
            release(300);
        }));
        row.add_child(button(tr('Обновить', 'Update', 'Yangilash'), true, () => this._install()));
        this._open(title, notes, row);
        dbg(`offer ${n.version}`);
    }

    _install() {
        const sf = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const label = new St.Label({style_class: 'desk-pet-confirm-title', text: tr('Обновляюсь…', 'Updating…', 'Yangilanyapman…'), style: textStyle()});
        const box = new St.Widget({style_class: 'desk-pet-bar', width: BAR * CELL * sf}), fill = new St.Widget({style_class: 'desk-pet-bar-fill', width: 0});
        box.add_child(fill);
        this._open(label, box);
        this._on.ctx().pet.setFrame('happy', 60000);
        let end = null;
        this._run('install', msg => {
            if (msg?.type === 'progress' && this._card) {
                fill.width = Math.floor(msg.part * BAR) * CELL * sf;
                label.text = msg.part >= 1 ? tr('Готово! Сейчас вернусь…', 'Done! Back in a moment…', 'Tayyor! Hozir qaytaman…') : tr(`Обновляюсь… ${Math.round(msg.part * 100)}%`, `Updating… ${Math.round(msg.part * 100)}%`, `Yangilanyapman… ${Math.round(msg.part * 100)}%`);
            } else if (msg) {
                end = msg;
            } else if (end?.type === 'done') {
                this._done = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => { // time to read it
                    this._done = 0;
                    become(this._ext, end.version);
                    return GLib.SOURCE_REMOVE;
                });
            } else {
                console.warn(`desk-pet: update: ${end?.text ?? 'stopped'}`);
                this.news = null;
                this.close();
                release(9000);
                this._on.ctx().pet?.setFrame('boo', 3000);
                if (this._on.ctx().pet)
                    this._on.say(tr('Обновиться не вышло, я остался прежним. Попробуй ещё раз позже', 'The update did not work, I stayed as I was. Try again later', "Yangilanib bo'lmadi, avvalgidek qoldim. Keyinroq yana urinib ko'r"), 9000);
            }
        });
    }

    destroy() {
        for (const id of ['_timer', '_again', '_hello', '_done']) {
            if (this[id])
                GLib.source_remove(this[id]);
            this[id] = 0;
        }
        this._proc = null; // a running update finishes by itself: half of it must not stay on the disk
        this.close();
    }
}

// The new files are already in place. GNOME reads the code of an extension once and remembers it by its address,
// so the new code is read through another address, a link, and takes the place of the old one.
async function become(old, version) {
    const ext = Main.extensionManager.lookup(old.uuid), theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
    const link = GLib.build_filenamev([GLib.get_user_runtime_dir(), `desk-pet-${version}-${GLib.get_monotonic_time()}`]);
    const css = ext.dir.get_child('stylesheet.css');
    const restyle = () => {
        if (ext.stylesheet)
            theme.unload_stylesheet(ext.stylesheet);
        theme.load_stylesheet(css);
        ext.stylesheet = css;
    };
    let fresh, metadata;
    try {
        Gio.File.new_for_path(link).make_symbolic_link(ext.dir.get_path(), null);
        const module = await import(`file://${link}/extension.js`);
        metadata = {...ext.metadata, ...JSON.parse(new TextDecoder().decode(GLib.file_get_contents(`${ext.dir.get_path()}/metadata.json`)[1]))};
        fresh = new module.default({...metadata, dir: ext.dir, path: ext.dir.get_path()});
    } catch (e) {
        console.warn(`desk-pet: the new version waits for the next login: ${e.message}\n${e.stack}`);
        fresh = null;
    }
    GLib.unlink(link);
    if (ext.stateObj !== old || !old._updates) // switched off meanwhile
        return;
    if (!fresh) {
        old._updates.news = null;
        old._updates.close();
        release(9000);
        old._updates._on.say(tr('Готово! Новая версия включится, когда ты снова войдёшь в систему', 'Done! The new version starts when you log in again', 'Tayyor! Yangi versiya tizimga qayta kirganingda ishga tushadi'), 9000);
        return;
    }
    const at = old._pet && [old._pet.actor.x, old._pet.actor.y];
    old.disable();
    try {
        restyle();
        fresh.enable();
        ext.stateObj = fresh;
        ext.metadata = metadata;
        console.log(`desk-pet: now ${version}${at ? ` (was at ${at.map(Math.round)})` : ''}`);
    } catch (e) {
        console.warn(`desk-pet: the new version did not start: ${e.message}\n${e.stack}`);
        try {
            fresh.disable();
        } catch (e2) {}
        old.enable();
    }
}
