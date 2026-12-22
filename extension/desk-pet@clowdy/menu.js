// Right-click menu: the things wanted often. Everything else lives in the settings window.
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {LOOK, LOOK_KEY, label} from './options.js';
import {tr, lang} from './i18n.js';
import {MENU} from './meeting.js';

const PARTS = [['glow', 'Свечение', 'Glow', 'Nur'], ['skin', 'Цвет тела', 'Body colour', 'Tana rangi'], ['shape', 'Облик', 'Shape', 'Shakl'], ['hat', 'Шляпа', 'Hat', 'Bosh kiyim'],
    ['face', 'На лицо', 'Face', 'Yuzga'], ['neck', 'На шею', 'Neck', "Bo'yinga"], ['size', 'Размер', 'Size', "O'lcham"]];

// on: {look({key: value}), random(), toggle(key, val), ask(), train(), pasteKey(), settings(), hide(), update(), news(), meet()}
export class PetMenu {
    constructor(sourceActor, settings, on) {
        this._s = settings;
        this._on = on;
        this.menu = new PopupMenu.PopupMenu(sourceActor, 0.5, St.Side.BOTTOM);
        Main.uiGroup.add_child(this.menu.actor);
        this.menu.actor.hide();
        this._mgr = new PopupMenu.PopupMenuManager(sourceActor);
        this._mgr.addMenu(this.menu);
        this._fill();
    }

    _item(text, fn, menu = this.menu) {
        const it = new PopupMenu.PopupMenuItem(text);
        it.connect('activate', fn);
        menu.addMenuItem(it);
        return it;
    }

    _fill() {
        const on = this._on, s = this._s;
        this._lang = lang();
        this.menu.removeAll();
        this._item(tr('Спросить…  (или просто щёлкни по мне)', 'Ask…  (or just click me)', "So'rash…  (yoki shunchaki ustimga bos)"), () => on.ask());
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        this._choices = {};
        const look = new PopupMenu.PopupSubMenuMenuItem(tr('Внешность', 'Look', "Ko'rinish"));
        this.menu.addMenuItem(look);
        this._item(tr('Удиви меня!', 'Surprise me!', 'Meni hayron qoldir!'), () => on.random(), look.menu);
        for (const [part, ru, en, uz] of PARTS) {
            // one line per part: every click tries the next one, the name shows what is on now
            const it = new PopupMenu.PopupMenuItem('');
            it.activate = () => { // stays open while choosing
                const list = LOOK[part], key = LOOK_KEY[part];
                const i = list.findIndex(([v]) => v === this._s[key]);
                on.look({[key]: list[(i + 1) % list.length][0]});
                this.sync();
            };
            look.menu.addMenuItem(it);
            this._choices[part] = {it, title: tr(ru, en, uz)};
        }

        this._switches = {};
        for (const [key, ru, en, uz] of [['onTop', 'Поверх окон', 'Above windows', 'Oynalar ustida'], ['wander', 'Летать по экрану', 'Fly around', "Ekran bo'ylab uchish"],
            ['orbs', 'Огоньки', 'Flames', 'Olovchalar'], ['wake', 'Звать голосом', 'Call by voice', 'Ovoz bilan chaqirish']]) {
            const sw = new PopupMenu.PopupSwitchMenuItem(tr(ru, en, uz), !!s[key]);
            this._switches[key] = sw;
            sw.connect('toggled', (i, v) => on.toggle(key, v));
            this.menu.addMenuItem(sw);
        }
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._train = this._item(tr('Научить меня моему имени', 'Teach me my name', "Menga ismimni o'rgat"), () => on.train());
        this._key = this._item(tr('Вставить ключ ИИ из буфера', 'Paste the AI key', "AI kalitini buferdan qo'yish"), () => on.pasteKey());
        this._item(tr('Настройки…', 'Settings…', 'Sozlamalar…'), () => on.settings());
        this._update = this._item('', () => on.update());
        this._item(MENU(), () => on.meet());
        this._item(tr('Спрятать до завтра', 'Hide until tomorrow', 'Ertagacha yashirish'), () => on.hide());
        this.sync();
    }

    // settings can change by voice and in the settings window too: show the current state
    sync() {
        if (this._destroyed) // a new size makes a new pet with a new menu
            return;
        if (this._lang !== lang()) {
            this._fill();
            return;
        }
        for (const [part, {it, title}] of Object.entries(this._choices))
            it.label.text = `${title}: ${label(LOOK[part], this._s[LOOK_KEY[part]], lang()).toLowerCase()}`;
        for (const [key, sw] of Object.entries(this._switches))
            sw.setToggleState(!!this._s[key]);
        this._train.visible = !!this._s.wake;
        const news = this._on.news();
        this._update.label.text = news ? tr(`Обновить до ${news.version}`, `Update to ${news.version}`, `${news.version} versiyaga yangilash`) : tr('Проверить обновления', 'Check for updates', 'Yangilanishlarni tekshirish');
    }

    open() {
        this.sync();
        this.menu.toggle();
    }

    destroy() {
        this._destroyed = true;
        this.menu.destroy();
    }
}
