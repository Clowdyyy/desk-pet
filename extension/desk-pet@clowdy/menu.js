// Right-click menu: tint, name, toggles, hide until tomorrow.
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {TINTS} from './settings.js';

const TINT_NAMES = {blue: 'Голубой', mint: 'Мятный', lavender: 'Лавандовый', pink: 'Розовый', gold: 'Золотой'};

// on: {tint(t), name(n), toggle(key, val), ask(), pasteKey(), hide()}
export class PetMenu {
    constructor(sourceActor, settings, on) {
        this._s = settings;
        this._on = on;
        this.menu = new PopupMenu.PopupMenu(sourceActor, 0.5, St.Side.BOTTOM);
        Main.uiGroup.add_child(this.menu.actor);
        this.menu.actor.hide();
        this._mgr = new PopupMenu.PopupMenuManager(sourceActor);
        this._mgr.addMenu(this.menu);

        const sub = new PopupMenu.PopupSubMenuMenuItem('Оттенок свечения');
        this._tintItems = {};
        for (const t of TINTS) {
            const it = new PopupMenu.PopupMenuItem(TINT_NAMES[t]);
            it.connect('activate', () => {
                this._s.tint = t;
                this._syncTint();
                on.tint(t);
            });
            sub.menu.addMenuItem(it);
            this._tintItems[t] = it;
        }
        this.menu.addMenuItem(sub);
        this._syncTint();

        const nameItem = new PopupMenu.PopupBaseMenuItem({reactive: false});
        nameItem.add_child(new St.Label({text: 'Имя', y_align: Clutter.ActorAlign.CENTER}));
        this._entry = new St.Entry({text: settings.name, style_class: 'desk-pet-name-entry', can_focus: true, x_expand: true});
        this._entry.clutter_text.connect('activate', () => this._commitName());
        this._entry.clutter_text.connect('key-focus-out', () => this._commitName());
        nameItem.add_child(this._entry);
        this.menu.addMenuItem(nameItem);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._switches = {};
        for (const [key, label] of [['onTop', 'Поверх окон'], ['wander', 'Летать по экрану'], ['mailNotify', 'Новые письма'], ['appNotify', 'Уведомления приложений'], ['wake', 'Звать голосом («Эй, …» и имя)'], ['orbs', 'Огоньки лимитов'], ['breakReminder', 'Перерыв'], ['mealReminder', 'Обед и ужин'], ['waterReminder', 'Вода'], ['eyesReminder', 'Отдых для глаз'], ['nightReminder', 'Ночное напоминание']]) {
            const sw = new PopupMenu.PopupSwitchMenuItem(label, !!settings[key]);
            this._switches[key] = sw;
            sw.connect('toggled', (i, v) => {
                this._s[key] = v;
                on.toggle(key, v);
            });
            this.menu.addMenuItem(sw);
        }
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const ask = new PopupMenu.PopupMenuItem('Спросить…  (или просто щёлкни по мне)');
        ask.connect('activate', () => on.ask());
        this.menu.addMenuItem(ask);
        const key = new PopupMenu.PopupMenuItem('Вставить ключ Gemini из буфера');
        key.connect('activate', () => on.pasteKey());
        this.menu.addMenuItem(key);
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const hide = new PopupMenu.PopupMenuItem('Спрятать до завтра');
        hide.connect('activate', () => on.hide());
        this.menu.addMenuItem(hide);
    }

    _syncTint() {
        for (const [t, it] of Object.entries(this._tintItems))
            it.setOrnament(t === this._s.tint ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
    }

    _commitName() {
        const n = this._entry.get_text().trim().replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, '');
        if (n !== this._entry.get_text())
            this._entry.set_text(n || this._s.name);
        if (n && n !== this._s.name) {
            this._s.name = n;
            this._on.name(n);
        }
    }

    // settings can change by voice too: show the current state
    sync() {
        this._syncTint();
        for (const [key, sw] of Object.entries(this._switches))
            sw.setToggleState(!!this._s[key]);
    }

    open() {
        this._entry.set_text(this._s.name);
        this.sync();
        this.menu.toggle();
    }

    destroy() {
        this.menu.destroy();
    }
}
