// The pages of the settings window, shown by the app (app.js) and by GNOME's Extensions (prefs.js): looks with a live preview, behaviour, flames, reminders, assistant.
// It writes ~/.config/desk-pet.json; the pet watches that file and changes at once.
import Adw from 'gi://Adw?version=1';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

import {LOOK, LOOK_KEY, BEHAVIOUR, FLAMES, SERVICES, KEY_URL, serviceName, serviceOfKey, OPACITY, GLOW_OPACITY, normalize, cleanName, randomLook, seasonalHat, label} from './options.js';
import {petSprite, glowSprite, glowColor, FRAMES} from './sprites.js';
import {pickLang, setLang, tr, lang} from './i18n.js';
import {watchFile} from './filewatch.js';
import {errorReply, looksLikeKey} from './asklogic.js';

const PATH = GLib.build_filenamev([GLib.get_user_config_dir(), 'desk-pet.json']);
const HERE = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
const keyPath = ai => GLib.build_filenamev([GLib.get_user_config_dir(), 'desk-pet', `${ai}.key`]);
const VERSION = JSON.parse(new TextDecoder().decode(GLib.file_get_contents(`${HERE}/metadata.json`)[1]))['version-name'];
const VENV = GLib.build_filenamev([GLib.get_user_data_dir(), 'desk-pet', 'venv', 'bin', 'python']);

function readRaw() {
    try {
        const raw = JSON.parse(new TextDecoder().decode(GLib.file_get_contents(PATH)[1]));
        return raw && typeof raw === 'object' ? raw : {};
    } catch (e) {
        return {};
    }
}

// only the changed keys are written over what is in the file now: the pet saves there too
function write(change) {
    GLib.file_set_contents(PATH, JSON.stringify({...readRaw(), ...change}, null, 1));
}

function textureOf(look, frame, withGlow = true) {
    const full = {...look, hat: look.hat === 'auto' ? seasonalHat(new Date()) : look.hat};
    const p = petSprite(full, frame), out = withGlow ? new Uint8Array(glowSprite(full.shape, full.tint).data) : new Uint8Array(p.data.length);
    const k = OPACITY[full.opacity] ?? 1;
    for (let i = 0; i < out.length; i += 4) {
        const a = p.data[i + 3] / 255 * k, b = out[i + 3] / 255 * GLOW_OPACITY / 255, t = a + b * (1 - a);
        for (let c = 0; c < 3; c++)
            out[i + c] = t ? Math.round((p.data[i + c] * a + out[i + c] * b * (1 - a)) / t) : 0;
        out[i + 3] = Math.round(t * 255);
    }
    const pb = GdkPixbuf.Pixbuf.new_from_bytes(new GLib.Bytes(out), GdkPixbuf.Colorspace.RGB, true, 8, p.w, p.h, p.w * 4);
    return pb;
}

// pixel art must stay sharp: scale by whole numbers before GTK sees it
function picture(pb, scale) {
    const big = pb.scale_simple(pb.width * scale, pb.height * scale, GdkPixbuf.InterpType.NEAREST);
    return Gdk.Texture.new_for_pixbuf(big);
}

export class SettingsPages {
    fill(window) {
        this._s = normalize(readRaw(), setup());
        this._refresh = [];
        window.set_default_size(780, 840);
        window.set_search_enabled(true);
        window.set_title(tr('Призрачок', 'Ghostling', 'Arvohcha'));
        const accent = Adw.StyleManager.get_default().get_accent_color_rgba().to_string(); // not every theme names it
        const css = new Gtk.CssProvider();
        css.load_from_string(`
            .pet-stage { background: linear-gradient(160deg, #23263a, #14161f); border-radius: 14px; }
            .pet-stage button.plain { background: alpha(white, 0.14); color: white; }
            .pet-tile { padding: 2px; border-radius: 10px; }
            .pet-tile.chosen { box-shadow: 0 0 0 2px ${accent}; background: alpha(${accent}, 0.15); }
            .pet-swatch { border-radius: 999px; min-width: 22px; min-height: 22px; }`);
        Gtk.StyleContext.add_provider_for_display(window.get_display(), css, Gtk.STYLE_PROVIDER_PRIORITY_USER + 1); // over the rules of custom themes

        window.add(this._lookPage());
        window.add(this._behaviourPage());
        window.add(this._flamesPage());
        window.add(this._assistantPage(window));

        // he may change by voice or from his menu while this window is open
        const mon = watchFile(PATH, () => {
            const fresh = normalize(readRaw(), lang());
            if (JSON.stringify(fresh) !== JSON.stringify(this._s)) {
                this._s = fresh;
                this._sync();
            }
        });
        this._blink = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1400, () => {
            const names = Object.keys(FRAMES).filter(n => !['stretch', 'squash'].includes(n));
            this._frame = Math.random() < 0.55 ? 'idle' : names[Math.floor(Math.random() * names.length)];
            this._drawPreview();
            return GLib.SOURCE_CONTINUE;
        });
        window.connect('close-request', () => {
            GLib.source_remove(this._blink);
            mon.cancel();
            return false;
        });
        this._sync();
    }

    _set(change) {
        Object.assign(this._s, change);
        write(change);
        this._sync();
    }

    _sync() {
        this._syncing = true;
        this._refresh.forEach(f => f());
        this._syncing = false;
        this._drawPreview();
    }

    _drawPreview() {
        this._preview?.set_paintable(picture(textureOf(this._s, this._frame ?? 'idle'), 8));
    }

    // ---------- rows ----------
    _switch(group, key, title, subtitle = '') {
        const row = new Adw.SwitchRow({title, subtitle});
        row.connect('notify::active', () => {
            if (!this._syncing)
                this._set({[key]: row.active});
        });
        this._refresh.push(() => {
            row.active = !!this._s[key];
        });
        group.add(row);
        return row;
    }

    _combo(group, key, list, title, subtitle = '') {
        const row = new Adw.ComboRow({title, subtitle, model: Gtk.StringList.new(list.map(([v]) => label(list, v, lang())))});
        row.connect('notify::selected', () => {
            if (!this._syncing && list[row.selected])
                this._set({[key]: list[row.selected][0]});
        });
        this._refresh.push(() => {
            row.selected = Math.max(0, list.findIndex(([v]) => v === this._s[key]));
        });
        group.add(row);
        return row;
    }

    _group(page, title, description = '') {
        const g = new Adw.PreferencesGroup({title, description});
        page.add(g);
        return g;
    }

    // ---------- look ----------
    _lookPage() {
        const page = new Adw.PreferencesPage({title: tr('Внешность', 'Look', "Ko'rinish"), icon_name: 'applications-graphics-symbolic', name: 'look'});
        const away = this._group(page, '');
        const back = new Adw.ActionRow({title: tr('Он спрятан до завтра', 'He is hidden until tomorrow', 'U ertagacha yashiringan')});
        const call = new Gtk.Button({label: tr('Вернуть', 'Bring back', 'Qaytarish'), valign: Gtk.Align.CENTER, css_classes: ['suggested-action']});
        call.connect('clicked', () => this._set({hiddenUntil: null}));
        back.add_suffix(call);
        away.add(back);
        this._refresh.push(() => {
            away.visible = Number.isFinite(this._s.hiddenUntil) && Date.now() < this._s.hiddenUntil;
        });
        const top = this._group(page, '');
        const stage = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 8, css_classes: ['pet-stage'], halign: Gtk.Align.FILL});
        this._preview = new Gtk.Picture({can_shrink: false, halign: Gtk.Align.CENTER, margin_top: 14, width_request: 192, height_request: 192});
        stage.append(this._preview);
        const buttons = new Gtk.Box({spacing: 8, halign: Gtk.Align.CENTER, margin_bottom: 16});
        const surprise = new Gtk.Button({label: tr('Удиви меня', 'Surprise me', 'Meni hayron qoldir'), css_classes: ['pill', 'suggested-action']});
        surprise.connect('clicked', () => this._set(randomLook()));
        const reset = new Gtk.Button({label: tr('Как был сначала', 'Back to the original', 'Boshidagidek'), css_classes: ['pill', 'plain']});
        reset.connect('clicked', () => {
            const d = normalize({}, lang());
            this._set(Object.fromEntries([...Object.values(LOOK_KEY), 'dayGlow'].map(k => [k, d[k]])));
        });
        buttons.append(surprise);
        buttons.append(reset);
        stage.append(buttons);
        top.add(stage);

        const tiles = [['shape', tr('Облик', 'Shape', 'Qiyofa')], ['skin', tr('Цвет тела', 'Body colour', 'Tana rangi')], ['glow', tr('Свечение', 'Glow', 'Nur')], ['eyes', tr('Глаза', 'Eyes', "Ko'zlar")],
            ['hat', tr('Шляпа', 'Hat', 'Bosh kiyim')], ['face', tr('На лицо', 'Face', 'Yuzga')], ['neck', tr('На шею', 'Neck', "Bo'yinga")]];
        for (const [part, title] of tiles)
            this._tiles(this._group(page, title), part);

        const more = this._group(page, tr('Ещё', 'More', 'Yana'));
        this._combo(more, 'size', LOOK.size, tr('Размер', 'Size', "O'lcham"));
        this._combo(more, 'opacity', LOOK.opacity, tr('Прозрачность', 'Opacity', 'Shaffoflik'));
        this._switch(more, 'dayGlow', tr('Свечение по времени суток', 'Glow follows the time of day', 'Nur kun vaqtiga qarab'), tr('Утром коралловое, днём бирюзовое, вечером золотое, ночью фиолетовое', 'Coral in the morning, cyan by day, gold in the evening, violet at night', 'Ertalab marjon rang, kunduzi feruza, kechqurun oltin, tunda binafsha'));
        return page;
    }

    // every option is a small picture of him wearing it
    _tiles(group, part) {
        const key = LOOK_KEY[part];
        const flow = new Gtk.FlowBox({selection_mode: Gtk.SelectionMode.NONE, max_children_per_line: 8, min_children_per_line: 4, column_spacing: 4, row_spacing: 4, homogeneous: true});
        const made = LOOK[part].map(([v]) => {
            const name = label(LOOK[part], v, lang());
            const b = new Gtk.Button({css_classes: ['flat', 'pet-tile'], tooltip_text: name});
            b.update_property([Gtk.AccessibleProperty.LABEL], [name]);
            const pic = new Gtk.Picture({can_shrink: false});
            const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL});
            if (part === 'glow') {
                const dot = new Gtk.Box({css_classes: ['pet-swatch'], halign: Gtk.Align.CENTER, margin_top: 6, margin_bottom: 4});
                const css = new Gtk.CssProvider();
                css.load_from_string(`.pet-swatch { background: #${glowColor(v).toString(16).padStart(6, '0')}; }`);
                dot.get_style_context().add_provider(css, Gtk.STYLE_PROVIDER_PRIORITY_USER + 2);
                box.append(dot);
            } else {
                box.append(pic);
            }
            box.append(new Gtk.Label({label: name, css_classes: ['caption'], ellipsize: 3, max_width_chars: 13}));
            b.set_child(box);
            b.connect('clicked', () => this._set({[key]: v}));
            flow.append(b);
            return {b, pic, v, shown: ''};
        });
        this._refresh.push(() => {
            for (const t of made) {
                if (this._s[key] === t.v)
                    t.b.add_css_class('chosen');
                else
                    t.b.remove_css_class('chosen');
                if (part === 'glow')
                    continue;
                const look = {...this._s, [key]: t.v, opacity: 'solid'}, id = JSON.stringify(Object.values(LOOK_KEY).map(k => look[k]));
                if (id !== t.shown) {
                    t.shown = id;
                    t.pic.set_paintable(picture(textureOf(look, 'idle', false), 2));
                }
            }
        });
        group.add(flow);
    }

    // ---------- behaviour ----------
    _behaviourPage() {
        const page = new Adw.PreferencesPage({title: tr('Поведение', 'Behaviour', 'Xulq-atvor'), icon_name: 'preferences-system-symbolic', name: 'behaviour'});
        const me = this._group(page, tr('Знакомство', 'About him', 'Tanishuv'));
        const name = new Adw.EntryRow({title: tr('Имя (им же его зовут голосом)', 'Name (also how you call him by voice)', 'Ism (ovoz bilan ham shunday chaqirasan)'), show_apply_button: true});
        name.connect('apply', () => {
            const n = cleanName(name.text);
            if (n)
                this._set({name: n, wakeVariants: n === this._s.name ? this._s.wakeVariants : []});
        });
        this._refresh.push(() => {
            if (name.text !== this._s.name)
                name.text = this._s.name;
        });
        me.add(name);
        this._combo(me, 'lang', BEHAVIOUR.lang, tr('Язык', 'Language', 'Til'), tr('Окно настроек сменит язык после повторного открытия', 'This window changes after you open it again', "Sozlamalar oynasi qayta ochilganda tili o'zgaradi"));

        const move = this._group(page, tr('Движение', 'Movement', 'Harakat'));
        this._switch(move, 'onTop', tr('Поверх окон', 'Above windows', 'Oynalar ustida'), tr('Иначе он живёт на рабочем столе, под окнами', 'Otherwise he lives on the desktop, under the windows', 'Aks holda u ish stolida, oynalar ostida yashaydi'));
        this._switch(move, 'wander', tr('Летать по экрану', 'Fly around', "Ekran bo'ylab uchish"), tr('Время от времени облетает экран и возвращается домой', 'From time to time he tours the screen and comes back home', 'Vaqti-vaqti bilan ekranni aylanib uchadi va uyiga qaytadi'));
        this._switch(move, 'wanderFar', tr('По всем мониторам', 'On all monitors', "Barcha monitorlar bo'ylab"), tr('В полётах заглядывает и на другие экраны', 'On his flights he looks in on the other screens too', 'Uchganda boshqa ekranlarga ham kirib chiqadi'));
        this._switch(move, 'trail', tr('Искры в полёте', 'Sparkles in flight', 'Uchganda uchqunlar'));
        this._switch(move, 'gaze', tr('Следить глазами за мышкой', 'Eyes follow the pointer', "Ko'zlari bilan sichqonchani kuzatish"));
        this._combo(move, 'liveliness', BEHAVIOUR.liveliness, tr('Характер', 'Temper', 'Tabiat'), tr('Как часто он потягивается, зевает и летает', 'How often he stretches, yawns and flies', 'U qanchalik tez-tez kerishadi, esnaydi va uchadi'));
        this._combo(move, 'bob', BEHAVIOUR.bob, tr('Парение', 'Hovering', 'Havoda suzish'), tr('Экономный режим почти не тратит батарею', 'Economical hardly uses the battery', 'Tejamkor rejim batareyani deyarli sarflamaydi'));

        const remind = this._group(page, tr('Забота', 'Care', "G'amxo'rlik"), tr('Не больше нескольких напоминаний в час', 'A few reminders an hour at most', 'Soatiga bir nechta eslatmadan oshmaydi'));
        this._combo(remind, 'talk', BEHAVIOUR.talk, tr('Разговорчивость', 'Talkativeness', 'Sergaplik'));
        for (const [key, ru, en, uz] of [['breakReminder', 'Перерыв после полутора часов', 'A break after an hour and a half', 'Bir yarim soatdan keyin tanaffus'], ['mealReminder', 'Обед и ужин', 'Lunch and dinner', 'Tushlik va kechki ovqat'],
            ['waterReminder', 'Попить воды', 'Drink water', 'Suv ichish'], ['eyesReminder', 'Отдых для глаз', 'Rest your eyes', "Ko'zlarga dam"], ['nightReminder', 'Пора спать', 'Time to sleep', 'Uxlash vaqti']])
            this._switch(remind, key, tr(ru, en, uz));

        const news = this._group(page, tr('Новости', 'News', 'Yangiliklar'));
        this._switch(news, 'appNotify', tr('Уведомления приложений', 'App notifications', 'Ilova bildirishnomalari'), tr('Говорит только название приложения', 'He says only the name of the app', 'Faqat ilova nomini aytadi'));
        this._switch(news, 'mailNotify', tr('Новые письма Gmail', 'New Gmail messages', 'Yangi Gmail xatlari'), tr('Нужен аккаунт Google в настройках GNOME и ./install.sh --mail', 'Needs a Google account in GNOME settings and ./install.sh --mail', 'GNOME sozlamalarida Google akkaunti va ./install.sh --mail kerak'));

        const up = this._group(page, tr('Обновления', 'Updates', 'Yangilanishlar'));
        const row = new Adw.ActionRow({title: tr('Версия ', 'Version ', 'Versiya ') + VERSION});
        const look = new Gtk.Button({label: tr('Проверить', 'Check', 'Tekshirish'), valign: Gtk.Align.CENTER});
        look.connect('clicked', () => this._checkUpdate(row, look));
        row.add_suffix(look);
        up.add(row);
        this._switch(up, 'updates', tr('Проверять самому', 'Check by himself', "O'zi tekshirsin"), tr('Он подлетит и спросит. Без твоего «Обновить» ничего не меняется', 'He flies up and asks. Nothing changes until you say “Update”', "U uchib kelib so'raydi. Sen «Yangilash» demaguningcha hech narsa o'zgarmaydi"));
        return page;
    }

    _checkUpdate(row, button) {
        button.sensitive = false;
        row.subtitle = tr('Смотрю…', 'Looking…', 'Qarayapman…');
        const proc = Gio.Subprocess.new(['python3', '-I', `${HERE}/desk_pet_update.py`, 'check'], Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        proc.communicate_utf8_async(null, null, (p, res) => {
            let a = {};
            try {
                a = JSON.parse(p.communicate_utf8_finish(res)[1]);
            } catch (e) {
                console.warn(`desk-pet: update: ${e.message}`);
            }
            button.sensitive = true;
            row.subtitle = {
                news: tr(`Вышла версия ${a.version}. Призрак сейчас предложит обновиться`, `Version ${a.version} is out. He will offer it now`, `${a.version} versiyasi chiqdi. Arvoh hozir yangilashni taklif qiladi`),
                none: tr('У тебя самая новая версия', 'You have the newest version', 'Senda eng yangi versiya'),
                linked: tr('Он запущен прямо из папки проекта, её обновляет git', 'He runs from the project folder; git updates it', "U to'g'ridan-to'g'ri loyiha papkasidan ishga tushgan, uni git yangilaydi"),
            }[a.type] ?? tr('Не получилось. Есть интернет?', 'That did not work. Is there internet?', "Bo'lmadi. Internet bormi?");
            if (a.type === 'news')
                this._set({updateAsked: Date.now()});
        });
    }

    // ---------- flames ----------
    _flamesPage() {
        const page = new Adw.PreferencesPage({title: tr('Огоньки', 'Flames', 'Olovchalar'), icon_name: 'weather-clear-night-symbolic', name: 'flames'});
        const g = this._group(page, tr('Два огонька рядом с ним', 'Two flames beside him', 'Uning yonida ikkita olovcha'),
            tr('Чем больше огонёк, тем больше осталось. «Авто»: лимиты Claude и Codex, если они есть на этом компьютере, иначе батарея и память.',
                'The bigger the flame, the more is left. “Auto”: Claude and Codex limits if they are on this computer, otherwise battery and memory.', "Olovcha qancha katta bo'lsa, shuncha ko'p qolgan. «Avto»: shu kompyuterda Claude va Codex bo'lsa, ularning limitlari, aks holda batareya va xotira."));
        this._switch(g, 'orbs', tr('Показывать огоньки', 'Show the flames', "Olovchalarni ko'rsatish"));
        this._combo(g, 'flameLeft', FLAMES, tr('Слева', 'Left', 'Chapda'));
        this._combo(g, 'flameRight', FLAMES, tr('Справа', 'Right', "O'ngda"));
        return page;
    }

    // ---------- assistant ----------
    // asks the chosen AI whether the key, the address and the model are right
    _checkService(window) {
        const ai = this._s.ai, say = title => window.add_toast(new Adw.Toast({title, timeout: 6}));
        const proc = Gio.Subprocess.new(['python3', '-I', `${HERE}/desk_pet_ask.py`, '--check', ai], Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        proc.communicate_utf8_async(null, null, (p, res) => {
            let out = null;
            try {
                out = JSON.parse(p.communicate_utf8_finish(res)[1]);
            } catch (e) {
                console.warn(`desk-pet: check: ${e.message}`);
            }
            say(out?.ok ? tr(`${serviceName(ai)} на связи`, `${serviceName(ai)} is ready`, `${serviceName(ai)} aloqada`) : errorReply(out?.error, ai).replace(/\n/g, ' '));
        });
    }

    _assistantPage(window) {
        const page = new Adw.PreferencesPage({title: tr('Помощник', 'Assistant', 'Yordamchi'), icon_name: 'user-available-symbolic', name: 'assistant'});
        const g = this._group(page, tr('Кто отвечает', 'Who answers', 'Kim javob beradi'), tr('Простые команды он делает сам и без интернета. Остальное спрашивает у этого ИИ.',
            'He does simple commands by himself, offline. Everything else he asks this AI.', "Oddiy buyruqlarni o'zi, internetsiz bajaradi. Qolganini shu sun'iy intellektdan so'raydi."));
        this._combo(g, 'ai', SERVICES, tr('ИИ', 'AI', 'AI'));
        const about = new Adw.ActionRow({css_classes: ['dim-label']});
        g.add(about);
        const address = new Adw.EntryRow({title: tr('Адрес, например https://…/v1', 'Address, for example https://…/v1', 'Manzil, masalan https://…/v1'), show_apply_button: true});
        address.connect('apply', () => {
            this._set({aiUrl: address.text.trim()});
            this._checkService(window);
        });
        g.add(address);
        const key = new Adw.PasswordEntryRow({show_apply_button: true});
        key.connect('apply', () => {
            const t = key.text.trim(), ai = this._s.ai, owner = serviceOfKey(t);
            const wrong = !looksLikeKey(t) ? tr('Это не похоже на ключ', 'This does not look like a key', "Bu kalitga o'xshamaydi")
                : owner !== 'gemini' && owner !== ai && ai !== 'custom' ? tr(`Это ключ ${serviceName(owner)}, а выбран ${serviceName(ai)}`, `This key is for ${serviceName(owner)}, but ${serviceName(ai)} is chosen`, `Bu ${serviceName(owner)} kaliti, lekin ${serviceName(ai)} tanlangan`) : null;
            if (wrong) {
                window.add_toast(new Adw.Toast({title: wrong}));
                return;
            }
            const path = keyPath(ai);
            GLib.mkdir_with_parents(GLib.path_get_dirname(path), 0o700);
            GLib.file_set_contents_full(path, `${t}\n`, GLib.FileSetContentsFlags.CONSISTENT, 0o600);
            key.text = '';
            this._sync();
            this._checkService(window);
        });
        g.add(key);
        const get = new Adw.ActionRow({activatable: true});
        get.add_suffix(new Gtk.Image({icon_name: 'adw-external-link-symbolic'}));
        get.connect('activated', () => Gio.AppInfo.launch_default_for_uri(KEY_URL[this._s.ai], null));
        g.add(get);
        const model = new Adw.EntryRow({title: tr('Модель (пусто: выберу сам)', 'Model (empty: I choose)', "Model (bo'sh: o'zim tanlayman)"), show_apply_button: true});
        model.connect('apply', () => {
            this._set({aiModels: {...this._s.aiModels, [this._s.ai]: model.text.trim()}});
            this._checkService(window);
        });
        g.add(model);
        const test = new Adw.ActionRow({title: tr('Проверить связь', 'Test the connection', 'Aloqani tekshirish'), activatable: true});
        test.add_suffix(new Gtk.Image({icon_name: 'go-next-symbolic'}));
        test.connect('activated', () => this._checkService(window));
        g.add(test);
        let shown = null;
        this._refresh.push(() => {
            const ai = this._s.ai, n = serviceName(ai), has = GLib.file_test(keyPath(ai), GLib.FileTest.EXISTS);
            about.title = ABOUT()[ai];
            address.visible = ai === 'custom';
            key.visible = ai !== 'ollama';
            key.title = has ? tr('Ключ сохранён. Вставь новый, чтобы заменить', 'The key is saved. Paste a new one to replace it', "Kalit saqlangan. Almashtirish uchun yangisini qo'y")
                : ai === 'custom' ? tr('Ключ, если нужен', 'Key, if it needs one', "Kalit, agar kerak bo'lsa") : tr(`Вставь сюда ключ ${n}`, `Paste the ${n} key here`, `${n} kalitini shu yerga qo'y`);
            get.visible = !!KEY_URL[ai];
            get.title = ai === 'ollama' ? tr('Какие модели бывают', 'Which models there are', 'Qanday modellar bor') : tr('Получить ключ', 'Get a key', 'Kalit olish');
            get.subtitle = (KEY_URL[ai] ?? '').replace('https://', '');
            model.visible = ai !== 'gemini';
            if (shown !== ai) { // not while somebody is typing
                shown = ai;
                key.text = '';
                model.text = String(this._s.aiModels[ai] ?? '');
                address.text = this._s.aiUrl;
            }
        });
        this._combo(g, 'brain', BEHAVIOUR.brain, tr('Что важнее', 'What matters more', 'Nima muhimroq'), tr('Быстрая модель отвечает около секунды, умная думает дольше', 'The fast model answers in about a second, the smart one thinks longer', "Tez model taxminan bir soniyada javob beradi, aqllisi uzoqroq o'ylaydi"));

        const ap = this._group(page, tr('Автопилот', 'Autopilot', 'Avtopilot'));
        this._switch(ap, 'autopilot', tr('Делать дела в программах', 'Do things in programs', 'Dasturlarda ish bajarish'),
            tr('«Напиши Азизу в телеграме, что встреча отменена»: он сам находит, нажимает и печатает. Остановить: Esc дважды, мышь или «стоп»',
                '“Message Aziz in Telegram that the meeting is cancelled”: he finds, clicks and types himself. To stop: Esc twice, the mouse or “stop”',
                "«Telegramda Azizga uchrashuv bekor qilindi deb yoz»: o'zi topadi, bosadi va yozadi. To'xtatish: Esc ikki marta, sichqoncha yoki «to'xtat»"));
        this._combo(ap, 'hands', BEHAVIOUR.hands, tr('Как помогать', 'How to help', 'Qanday yordam berish'),
            tr('Перед отправкой он считает до пяти, перед удалением и оплатой ждёт «да»', 'Before sending he counts to five, before deleting or paying he waits for a yes',
                "Yuborishdan oldin beshgacha sanaydi, o'chirish va to'lovdan oldin «ha»ni kutadi"));

        const v = this._group(page, tr('Голос', 'Voice', 'Ovoz'));
        const ready = GLib.file_test(VENV, GLib.FileTest.IS_EXECUTABLE);
        const wake = this._switch(v, 'wake', tr('Звать голосом', 'Call him by voice', 'Ovoz bilan chaqirish'), ready
            ? tr('«Привет» и его имя. Микрофон слушает только этот компьютер, без интернета', '“Hey” and his name. Only this computer listens to the microphone, offline', '«Salom» va uning ismi. Mikrofonni faqat shu kompyuter tinglaydi, internetsiz')
            : tr('Сначала установи голос: ./install.sh --voice', 'Install the voice first: ./install.sh --voice', "Avval ovozni o'rnat: ./install.sh --voice"));
        wake.sensitive = ready;
        const learned = new Adw.ActionRow({title: tr('Как он слышит своё имя', 'How he hears his name', "U o'z ismini qanday eshitadi")});
        const forget = new Gtk.Button({label: tr('Забыть', 'Forget', 'Unutish'), valign: Gtk.Align.CENTER});
        forget.connect('clicked', () => this._set({wakeVariants: []}));
        learned.add_suffix(forget);
        this._refresh.push(() => {
            const list = this._s.wakeVariants;
            learned.subtitle = list.length ? list.join(', ') : tr('Плохо откликается? Правый щелчок по нему, «Научить меня моему имени»', 'Does he miss your calls? Right-click him, “Teach me my name”', "Chaqirsang yomon javob beryaptimi? Ustiga o'ng tugma bilan bos, «Menga ismimni o'rgat»");
            forget.visible = list.length > 0;
        });
        v.add(learned);
        return page;
    }
}

// what to expect from each AI
const ABOUT = () => ({
    gemini: tr('Бесплатно. Слышит голос, видит экран, ищет музыку.', 'Free. Hears your voice, sees the screen, finds music.', "Bepul. Ovozni eshitadi, ekranni ko'radi, musiqa topadi."),
    claude: tr('Платный ключ, подписка на чат его не заменяет. Видит экран. Речь распознаёт сам компьютер.', 'A paid key; a chat subscription does not include it. Sees the screen. Speech is recognised on this computer.', "Pullik kalit, chat obunasi uni almashtirmaydi. Ekranni ko'radi. Nutqni kompyuterning o'zi taniydi."),
    openai: tr('Платный ключ, подписка на чат его не заменяет. Слышит голос и видит экран.', 'A paid key; a chat subscription does not include it. Hears your voice and sees the screen.', "Pullik kalit, chat obunasi uni almashtirmaydi. Ovozni eshitadi va ekranni ko'radi."),
    openrouter: tr('Много моделей с одним ключом, есть бесплатные. Речь распознаёт сам компьютер.', 'Many models with one key, some are free. Speech is recognised on this computer.', "Bitta kalit bilan ko'p model, bepullari ham bor. Nutqni kompyuterning o'zi taniydi."),
    groq: tr('Быстрый, есть бесплатные запросы. Слышит голос и видит экран.', 'Fast, with free requests. Hears your voice and sees the screen.', "Tez, bepul so'rovlari bor. Ovozni eshitadi va ekranni ko'radi."),
    ollama: tr('Всё остаётся на этом компьютере, ключ не нужен. Без видеокарты отвечает долго, экран видят не все модели.', 'Everything stays on this computer, no key. Slow without a graphics card; not every model sees the screen.', "Hammasi shu kompyuterda qoladi, kalit kerak emas. Videokartasiz sekin javob beradi, ekranni hamma modellar ham ko'rmaydi."),
    custom: tr('Любой сервер с таким же API, как у OpenAI. Речь распознаёт сам компьютер.', 'Any server with the same API as OpenAI. Speech is recognised on this computer.', "OpenAI bilan bir xil APIga ega istalgan server. Nutqni kompyuterning o'zi taniydi."),
});

function setup() {
    const raw = readRaw(), l = pickLang(raw.lang, GLib.get_language_names(), raw.name);
    setLang(l);
    return l;
}
