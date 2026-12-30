// Desk Pet: a glowing pixel ghost that lives on the desktop. This file ties the parts together:
// events (sources.js) -> mood, reminders and flames -> the actor (pet.js), speech (bubble.js), assistant (jarvis.js).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {limitView, detectedAgents, pickFlames, metricView, Nagger, breakDue, nightDue, sleepFade, mealDue, waterDue, eyesDue, fmtDuration} from './logic.js';
import {load, save, watch} from './settings.js';
import {PetActor, clearTextures, dbg} from './pet.js';
import {Sources, PATHS, readJson, readMetric} from './sources.js';
import {Orbs} from './orbs.js';
import {showBubble, hideBubble, bubbleActor, setBubbleSkin, showUndo, hideUndo} from './bubble.js';
import {peekOrLocal, destroyPeek, isCovered, visiting, setHomeLayer} from './peek.js';
import {PetMenu} from './menu.js';
import {Jarvis} from './jarvis.js';
import {placeXY} from './asklogic.js';
import {LOOK_KEY, randomLook, dayGlow} from './options.js';
import {Updates} from './updates.js';
import {Meeting} from './meet.js';
import {isNew} from './meeting.js';
import {tr} from './i18n.js';

const NAMES = {claude: 'Claude', codex: 'Codex'};

export default class DeskPet extends Extension {
    enable() {
        this._settings = load();
        this._state = {idle: false, music: false, timer: false, battery: null, limits: null, locked: false};
        this._nagger = new Nagger(3);
        this._lastMealKey = null;
        this._lastWater = Date.now();
        this._lastEyes = null;
        this._lastBreakNag = null;
        this._lastNightKey = null;
        this._prevLimit = {};
        this._infoIdx = 0;
        this._unwatch = watch(this._settings, keys => this._onSettings(keys));
        this._tick = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 60, () => {
            this._onTick();
            return GLib.SOURCE_CONTINUE;
        });
        this._jarvis = new Jarvis(this.path, {
            pet: () => this._pet,
            settings: this._settings,
            save: () => save(this._settings),
            change: c => this._change(c),
            ctx: () => this._ctx(),
            context: () => this._askContext(),
            battery: () => this._state.battery,
            petAction: a => this._petAction(a),
            hide: () => this._hideUntilTomorrow(),
            free: () => !this._updates?.isOpen && (this._meeting?.interrupt() ?? true),
        });
        this._updates = new Updates(this, {
            ctx: () => this._ctx(),
            change: c => this._change(c),
            say: (text, ms) => this._say(text, ms),
            // not a good moment for news
            busy: () => !this._pet || this._state.idle || this._state.locked || this._pet._dragging || this._pet.flying || visiting() || this._meeting?.isOpen ||
                this._menu?.menu.isOpen || this._jarvis?.isOpen || !!bubbleActor(),
        });
        this._meeting = new Meeting({
            ctx: () => this._ctx(),
            change: c => this._change(c),
            say: (text, ms) => this._say(text, ms),
            begun: () => this._updates.greet(), // from now on he is no longer new here
            locked: () => this._state.locked,
            hasKey: () => this._jarvis.hasKey,
            canHear: () => this._jarvis.canHear,
            pasteKey: cb => this._jarvis.pasteKey(cb),
            train: cb => this._jarvis.train(cb),
            stopTraining: () => this._jarvis?.stopTraining(),
        });
        if (this._isHidden())
            return;
        this._create();
        this._jarvis?.setWake(!!this._settings.wake);
        if (isNew(this._settings))
            this._meeting.wait();
        else
            this._updates.greet();
    }

    _isHidden() {
        return Number.isFinite(this._settings.hiddenUntil) && Date.now() < this._settings.hiddenUntil;
    }

    _create() {
        hideUndo();
        const s = this._settings;
        setBubbleSkin(s.skin);
        this._pet = new PetActor(s, {
            // one click: talk to him (waits a moment in case it becomes a double click)
            click: n => {
                this._cancelClickAsk();
                if (n === 1) {
                    this._clickAskId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 420, () => {
                        this._clickAskId = 0;
                        this._jarvis?.open();
                        return GLib.SOURCE_REMOVE;
                    });
                } else if (n < 5) {
                    this._say(tr('бу!', 'boo!', 'bu!'), 1200);
                }
            },
            doubleClick: () => {
                this._cancelClickAsk();
                this._info();
            },
            petted: () => this._onPetted(),
            holdStart: () => {
                this._cancelClickAsk();
                this._jarvis?.startListening();
            },
            holdEnd: () => this._jarvis?.stopListening(),
            contextMenu: () => this._menu.open(),
            save: () => save(s),
            restacked: () => {
                if (!this._pet)
                    return;
                this._checkCovered();
                const b = bubbleActor();
                if (b && b.get_parent() === global.window_group)
                    global.window_group.set_child_above_sibling(b, this._pet.actor);
            },
        });
        this._orbs = new Orbs(this._pet, (label, orb) => {
            if (label)
                showBubble(this._pet.actor.get_parent(), this._pet.actor, [orbAnchor(orb)[0], this._pet.anchorPoint()[1]], label, 6000);
            else
                hideBubble();
        });
        this._orbs.visible = s.orbs;
        if (s.onTop)
            this._pet.setOnTop(true);
        this._menu = new PetMenu(this._pet.body, s, {
            look: change => this._change(change),
            random: () => this._change(randomLook()),
            toggle: (key, v) => this._change({[key]: v}),
            train: () => this._jarvis?.train(),
            settings: () => this._openSettings(),
            ask: () => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {
                this._jarvis?.open();
                return GLib.SOURCE_REMOVE;
            }),
            pasteKey: () => this._jarvis?.pasteKey((text, ok) => {
                if (!this._pet)
                    return;
                this._pet.setFrame(ok ? 'happy' : ok === null ? 'look_l' : 'sleepy', 1500);
                this._say(text, ok === null ? 20000 : 7000);
            }),
            hide: () => this._hideUntilTomorrow(),
            update: () => this._updates.ask(),
            news: () => this._updates?.news,
            meet: () => {
                this._updates.close();
                this._meeting.start();
            },
        });
        this._sources = new Sources({
            idle: v => {
                this._state.idle = v;
                this._recompute();
            },
            music: v => {
                this._state.music = v;
                this._pet.setHeadphones(v);
                this._recompute();
            },
            timer: t => {
                this._state.timer = t.running;
                this._recompute();
            },
            timerDone: () => {
                this._pet.hop();
                GLib.timeout_add(GLib.PRIORITY_DEFAULT, 520, () => {
                    this._pet?.hop();
                    return GLib.SOURCE_REMOVE;
                });
                peekOrLocal(this._ctx(), tr('Таймер вышел!', 'Time is up!', "Taymer tugadi!"), 'happy');
            },
            battery: b => {
                const first = !this._state.battery;
                this._state.battery = b;
                if (first || this._flames?.includes('battery'))
                    this._updateLimits(false);
                else
                    this._recompute();
            },
            mail: d => this._onMail(d),
            limits: d => {
                this._state.limits = d;
                this._updateLimits(false);
            },
            locked: v => {
                this._state.locked = v;
                this._jarvis?.setLocked(v);
                if (v) {
                    this._pet.stopIdle();
                    hideBubble(false);
                    destroyPeek();
                } else {
                    this._pet.startIdle();
                }
                this._recompute();
            },
        });
        this._scheduleWander();
        // safety net: never stay invisible if a transition got cut short
        this._showId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 3, () => {
            this._showId = 0;
            const a = this._pet?.actor;
            if (a && a.opacity < 255 && !a.get_transition('opacity')) {
                a.opacity = 255;
                console.warn('desk-pet: pet was left transparent, fixed');
            }
            return GLib.SOURCE_REMOVE;
        });
        // hidden-behind-windows check (pauses the hover); cheap, every 5 s
        this._coverId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 5, () => {
            if (!this._pet?.onTop && !this._state.locked)
                this._checkCovered();
            return GLib.SOURCE_CONTINUE;
        });
        this._metricId = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 15, () => {
            if (!this._state.locked && !this._covered && this._flames?.some(k => ['cpu', 'memory', 'disk'].includes(k)))
                this._updateFlames();
            return GLib.SOURCE_CONTINUE;
        });
        this._updateLimits(false);
        // notifications from other apps
        this._traySourceId = Main.messageTray.connect('source-added', (t, src) => this._watchSource(src));
        Main.messageTray.getSources().forEach(src => this._watchSource(src));
        this._recompute();
    }

    _cancelClickAsk() {
        if (this._clickAskId)
            GLib.source_remove(this._clickAskId);
        this._clickAskId = 0;
    }

    _onPetted() {
        const now = Date.now();
        if (this._lastPetSay && now - this._lastPetSay < 8000)
            return;
        this._lastPetSay = now;
        const lines = [tr('Мрр… приятно', 'Purr… nice', "Mrr… yoqimli"), tr('Ещё! Ещё!', 'More! More!', "Yana! Yana!"), tr('Хи-хи, щекотно', 'Hee-hee, that tickles', "Hi-hi, qitig'im keldi"), tr('Ты лучший', 'You are the best', "Sen eng zo'risan"), '♥'];
        this._say(lines[Math.floor(Math.random() * lines.length)], 2500);
    }

    // his own app; without it (installed by hand) the window of GNOME's Extensions
    _openSettings() {
        const app = Shell.AppSystem.get_default().lookup_app('io.github.clowdyyy.DeskPet.desktop');
        if (app)
            app.activate();
        else
            this.openPreferences();
    }

    _hideUntilTomorrow() {
        const s = this._settings, d = new Date();
        s.hiddenUntil = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
        save(s);
        const at = this._pet?.anchorPoint();
        this._destroyPet();
        if (at) // one wrong click must not cost a whole day
            showUndo(at, tr('Спрятался до завтра', 'Hidden until tomorrow', "Ertagacha yashirindim"), tr('Вернуть', 'Bring back', "Qaytarish"), 12000, () => this._change({hiddenUntil: null}));
    }

    // every change of settings goes through here, whoever made it: menu, assistant...
    _change(change) {
        const keys = Object.keys(change).filter(k => this._settings[k] !== change[k]);
        if (!keys.length)
            return;
        Object.assign(this._settings, change);
        save(this._settings);
        this._onSettings(keys);
    }

    // ...or the settings window (through the file)
    _onSettings(keys) {
        const s = this._settings, has = (...list) => list.some(k => keys.includes(k));
        dbg(`settings changed: ${keys.join()}`);
        setBubbleSkin(s.skin);
        if (has('updateAsked'))
            this._updates?.ask();
        if (has('hiddenUntil') && !!this._pet === this._isHidden()) {
            if (this._pet)
                this._destroyPet();
            else
                this._create();
        }
        if (has('autopilot'))
            this._jarvis?.setAutopilot(!!s.autopilot);
        if (has('wake', 'name', 'lang', 'hiddenUntil')) // after he is hidden or back: he listens only when he is here
            this._jarvis?.setWake(!!s.wake && !!this._pet);
        const p = this._pet;
        if (!p)
            return;
        if (has('size')) { // everything is measured in his pixels: a new body
            this._destroyPet();
            this._create();
            this._jarvis?.setWake(!!s.wake);
            return;
        }
        if (has('lang'))
            hideBubble(false);
        this._menu?.sync();
        p.applyLook();
        if (has('gaze')) {
            p.setGaze(false);
            p.setGaze(true);
        }
        if (has('liveliness') && !this._state.locked)
            p.startIdle();
        if (has('pos') && !visiting())
            p.applyPos();
        if (has('orbs'))
            this._orbs.visible = s.orbs;
        if (has('wander') && !s.wander && !visiting())
            p.flyTo(...p.homeXY());
        if (has('onTop')) {
            if (visiting()) {
                setHomeLayer(s.onTop); // he is above the windows for the visit; this is where he goes after
            } else {
                p.setOnTop(s.onTop);
                this._checkCovered();
            }
        }
        this._updateLimits(false);
    }

    // commands from the assistant that are about the pet himself; returns an error text or null
    _petAction(a) {
        const p = this._pet, s = this._settings, g = a.args;
        if (!p)
            return null;
        switch (a.name) {
        case 'move_pet': {
            const mons = Main.layoutManager.monitors;
            let mi = a.args.place === 'here' ? global.display.get_current_monitor() : p.monitorIndex();
            if (g.place === 'other_monitor') {
                if (mons.length < 2)
                    return tr('У тебя только один экран', 'You have only one screen', "Senda faqat bitta ekran bor");
                mi = (p.monitorIndex() + 1) % mons.length;
                const mon = mons[mi], pos = s.pos ?? {};
                const right = Number.isFinite(pos.right) ? pos.right : 140;
                const top = Number.isFinite(pos.top) ? pos.top : mon.height - 170 - p.size;
                p.moveHome(mon.x + mon.width - p.size - right, mon.y + top);
                return null;
            }
            const wa = Main.layoutManager.getWorkAreaForMonitor(mi);
            const [px, py] = global.get_pointer();
            const sf = St.ThemeContext.get_for_stage(global.stage).scale_factor;
            const [x, y] = placeXY(g.place, wa, p.size, 40 * sf, [px, py]);
            p.moveHome(x, y);
            return null;
        }
        case 'fly_around':
            if (!visiting())
                p.wander();
            return null;
        case 'pet_setting':
            this._change({[g.key]: g.on});
            return null;
        case 'set_look':
            this._change(g.part === 'random' ? randomLook() : {[LOOK_KEY[g.part]]: g.value});
            return null;
        }
        return null;
    }

    // what the assistant may know: numbers and states only, no names or message text
    _askContext() {
        const st = this._state, out = {};
        if (st.battery)
            out['Батарея'] = `${st.battery.level}%${st.battery.charging ? ', заряжается' : ''}`;
        const v = st.limitView;
        for (const k of ['claude', 'codex']) {
            if (v?.[k] && v[k].state !== 'unknown')
                out[`Лимит ${NAMES[k]}`] = v[k].label.replace(/\n/g, '; ');
        }
        if (st.mail?.ok)
            out['Непрочитанных писем за сутки'] = st.mail.unread_today;
        const w = readJson(PATHS.weather);
        if (Number.isFinite(w?.t))
            out['Температура на улице (виджет погоды)'] = `${w.t}°`;
        const tasks = readJson(PATHS.tasks);
        if (Array.isArray(tasks))
            out['Задач в списке не сделано'] = tasks.filter(t => !t.done).length;
        if (st.music)
            out['Играет музыка'] = 'да';
        try {
            const fs = Gio.File.new_for_path(GLib.get_home_dir()).query_filesystem_info('filesystem::free,filesystem::size', null);
            const gb = k => Math.round(fs.get_attribute_uint64(k) / 1e9);
            out['Диск'] = `свободно ${gb('filesystem::free')} ГБ из ${gb('filesystem::size')} ГБ`;
        } catch (e) {}
        const sc = Main.brightnessManager?.globalScale;
        if (sc)
            out['Яркость экрана'] = `${Math.round(sc.value * 100)}%`;
        if (this._sources?.activeSince)
            out['За компьютером без перерыва'] = fmtDuration(Math.round((Date.now() - this._sources.activeSince) / 1000));
        return out;
    }

    _watchSource(src) {
        src.connectObject('notification-added', (s, n) => this._onNotification(s, n), this);
    }

    _onNotification(src, n) {
        const s = this._settings;
        if (!this._pet || !s.appNotify || this._state.locked)
            return;
        const app = src.title || n.title || '';
        if (!app || app === s.name || n.title === s.name)
            return; // our own notifications (Main.notify uses the "System" source)
        const now = Date.now();
        if (this._lastNotifSay && now - this._lastNotifSay < 15000)
            return;
        this._lastNotifSay = now;
        this._pet.hop();
        peekOrLocal(this._ctx(), tr(`Новое в ${app}`, `New in ${app}`, `${app} da yangilik`), 'boo');
    }

    // new Gmail messages (from the desk-pet-mail service)
    _onMail(d) {
        if (!d?.ok || !this._pet)
            return;
        this._state.mail = d;
        const s = this._settings;
        const last = s.lastMailUid;
        if (!Number.isFinite(last) || d.latest_uid < last) {
            s.lastMailUid = d.latest_uid; // first run: baseline, no announcement
            save(s);
            return;
        }
        if (d.latest_uid === last)
            return;
        const fresh = (d.latest ?? []).filter(m => m.uid > last);
        s.lastMailUid = d.latest_uid;
        save(s);
        if (!s.mailNotify || !fresh.length || this._state.locked)
            return;
        const who = fresh[fresh.length - 1].from;
        const text = fresh.length === 1 ? tr(`Новое письмо от ${who}`, `New mail from ${who}`, `${who} dan yangi xat`)
            : tr(`Новых писем: ${fresh.length}\nпоследнее от ${who}`, `New messages: ${fresh.length}\nthe latest from ${who}`, `Yangi xatlar: ${fresh.length}\noxirgisi ${who} dan`);
        this._lastNotifSay = Date.now();
        this._pet.hop();
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 520, () => {
            this._pet?.hop();
            return GLib.SOURCE_REMOVE;
        });
        peekOrLocal(this._ctx(), text, 'happy');
    }

    // every 3-7 minutes (calm: rarer, lively: more often) he flies around the monitor and comes back
    _scheduleWander() {
        if (this._wanderId)
            GLib.source_remove(this._wanderId);
        this._wanderId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, Math.round((180 + Math.random() * 240) * {calm: 2, normal: 1, lively: 0.4}[this._settings.liveliness]), () => {
            this._wanderId = 0;
            const st = this._state, p = this._pet;
            if (p && this._settings.wander && !st.idle && !st.locked && !st.timer && !this._covered &&
                !p.flying && !visiting() && !p._dragging && !this._menu?.menu.isOpen && !this._jarvis?.isOpen && !this._updates?.isOpen && !this._meeting?.isOpen)
                p.wander();
            if (this._pet)
                this._scheduleWander();
            return GLib.SOURCE_REMOVE;
        });
    }

    _checkCovered() {
        if (!this._pet)
            return;
        const c = isCovered(this._pet);
        if (c !== this._covered) {
            this._covered = c;
            this._recompute();
        }
    }

    _ctx() {
        return {pet: this._pet, dir: this.path, settings: this._settings, busy: !!(this._updates?.isOpen || this._meeting?.isOpen)};
    }

    _say(text, ms = 4000) {
        showBubble(this._pet.actor.get_parent(), this._pet.actor, this._pet.anchorPoint(), text, ms);
    }

    // ---------- mood ----------
    _recompute() {
        const p = this._pet;
        if (!p)
            return;
        const st = this._state, s = this._settings;
        const lim = st.limitView?.worst ?? 'unknown';
        let base = 'idle', zzz = false, glow = 1;
        const tint = s.dayGlow ? dayGlow(new Date().getHours()) : s.tint; // always the chosen colour: being tired shows on his face
        if (st.idle) {
            base = 'sleep';
            zzz = true;
        } else if (lim === 'out') {
            base = 'sleep';
        } else if (st.timer) {
            base = 'shh';
        } else if (lim === 'low') {
            base = 'sleepy';
        }
        if (st.battery && !st.battery.charging && st.battery.level < 20)
            glow = 0.45;
        else if (st.battery?.charging)
            glow = 1.25;
        if (p.baseFrame !== base)
            p.setBaseFrame(base);
        p.setZzz(zzz);
        p.setClock(lim === 'out' && !st.idle);
        p.setBodyOpacity(sleepFade(st.idle, new Date()));
        if (tint !== this._tint || glow !== this._glow) {
            p.setGlow(glow, tint !== this._tint ? tint : null);
            this._tint = tint;
            this._glow = glow;
        }
        const still = st.idle || st.locked || this._covered;
        const bob = still ? 'off' : s.bob === 'auto' ? (st.battery && !st.battery.charging ? 'eco' : 'smooth') : s.bob;
        p.setBob(bob);
        p.setGaze(!still);
        this._orbs?.setBob(bob);
        this._syncSway(st.music && !st.idle && !st.locked);
    }

    _syncSway(on) {
        if (on && !this._swayId) {
            this._swayId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 8, () => {
                this._pet?.sway();
                return GLib.SOURCE_CONTINUE;
            });
        } else if (!on && this._swayId) {
            GLib.source_remove(this._swayId);
            this._swayId = 0;
        }
    }

    // ---------- limits ----------
    _updateLimits(fromTick) {
        if (!this._pet)
            return;
        const s = this._settings;
        this._flames = pickFlames(s.flameLeft, s.flameRight, detectedAgents(this._state.limits), !!this._state.battery);
        const view = limitView(this._state.limits, Date.now() / 1000, s.orbs ? this._flames : []);
        this._state.limitView = view;
        this._updateFlames();
        for (const k of ['claude', 'codex']) {
            const now = view[k].state, prev = this._prevLimit[k];
            if (this._flames.includes(k) && (prev === 'low' || prev === 'out') && now === 'ok') {
                const text = tr(`${NAMES[k]} снова доступен`, `${NAMES[k]} is available again`, `${NAMES[k]} yana tayyor`);
                Main.notify(this._settings.name, text);
                this._pet.hop();
                peekOrLocal(this._ctx(), text, 'happy');
            }
            this._prevLimit[k] = now;
        }
        dbg(`limits worst=${view.worst}${fromTick ? ' (tick)' : ''}`);
        this._recompute();
    }

    _updateFlames() {
        const b = this._state.battery;
        this._orbs?.update(this._flames.map(kind => kind && {kind, view: this._state.limitView?.[kind] ??
            (kind === 'battery' ? metricView(kind, b?.level, {charging: b?.charging}) : metricView(kind, readMetric(kind)))}));
    }

    // ---------- every minute ----------
    _onTick() {
        const s = this._settings;
        if (!this._pet) {
            if (!this._isHidden()) {
                s.hiddenUntil = null;
                save(s);
                this._create();
                this._jarvis?.setWake(!!s.wake);
            }
            return;
        }
        if (this._state.locked)
            return;
        this._updateLimits(true);
        this._pet.applyLook(); // the seasonal hat and the glow of the day may have changed
        const now = Date.now();
        this._nagger.max = {quiet: 1, normal: 3, chatty: 5}[s.talk];
        if (this._state.idle || !this._nagger.canSpeak(now))
            return;
        const active = this._sources.activeSince;
        const say = (text, frame) => {
            this._nagger.spoke(now);
            peekOrLocal(this._ctx(), text, frame);
        };
        const meal = mealDue(new Date(now), this._lastMealKey);
        if (s.mealReminder && meal.due) {
            this._lastMealKey = meal.key;
            return say(meal.which === 'lunch' ? tr('Пора пообедать!', 'Time for lunch!', "Tushlik vaqti bo'ldi!") : tr('Пора поужинать!', 'Time for dinner!', "Kechki ovqat vaqti bo'ldi!"), 'boo');
        }
        if (s.breakReminder && breakDue(active, now, this._lastBreakNag)) {
            this._lastBreakNag = now;
            return say(tr('Перерыв?', 'A break?', "Tanaffus qilamizmi?"), 'stretch');
        }
        if (s.waterReminder && waterDue(this._lastWater, now)) {
            this._lastWater = now;
            return say(tr('Попей воды', 'Drink some water', "Suv ich"), 'happy');
        }
        if (s.eyesReminder && eyesDue(active, now, this._lastEyes)) {
            this._lastEyes = now;
            return say(tr('Посмотри вдаль 20 секунд', 'Look into the distance for 20 seconds', "20 soniya uzoqqa qara"), 'look_l');
        }
        const n = nightDue(new Date(now), this._lastNightKey);
        if (s.nightReminder && n.due) {
            this._lastNightKey = n.key;
            return say(tr('Может, спать?', 'Maybe go to sleep?', "Balki uxlarsan?"), 'yawn');
        }
        if (s.talk === 'chatty' && now - (this._lastChat ?? active ?? now) > 45 * 60000) {
            this._lastChat = now;
            const lines = [tr('Я тут, если что', 'I am here if you need me', "Kerak bo'lsam, shu yerdaman"), tr('Как дела?', 'How is it going?', "Ishlar qalay?"), tr('У тебя отлично получается', 'You are doing great', "Juda zo'r chiqyapti"), tr('Бу! Просто проверяю', 'Boo! Just checking', "Bu! Shunchaki tekshiryapman")];
            return say(lines[Math.floor(Math.random() * lines.length)], 'happy');
        }
    }

    // ---------- double click: one useful thing at a time ----------
    async _info() {
        const lines = [];
        const tasks = readJson(PATHS.tasks);
        if (Array.isArray(tasks))
            lines.push(tr('Задач осталось: ', 'Tasks left: ', "Qolgan vazifalar: ") + `${tasks.filter(t => !t.done).length}`);
        const w = readJson(PATHS.weather);
        if (Number.isFinite(w?.t))
            lines.push(tr('Сейчас ', 'Outside: ', "Hozir ") + `${w.t < 0 ? '−' : ''}${Math.abs(w.t)}°`);
        const mail = this._state.mail;
        if (mail?.ok)
            lines.push(tr(`Непрочитанных писем сегодня: ${mail.unread_today}`, `Unread mail today: ${mail.unread_today}`, `Bugun o'qilmagan xatlar: ${mail.unread_today}`));
        const secs = await screenToday();
        if (secs !== null)
            lines.push(tr(`Экран сегодня: ${fmtDuration(secs)}`, `Screen time today: ${fmtDuration(secs)}`, `Bugun ekran oldida: ${fmtDuration(secs)}`));
        const b = this._state.battery;
        if (b)
            lines.push(metricView('battery', b.level, {charging: b.charging}).label);
        lines.push(metricView('memory', readMetric('memory')).label, metricView('disk', readMetric('disk')).label);
        if (this._sources?.activeSince)
            lines.push(tr('Без перерыва: ', 'Without a break: ', "Tanaffussiz: ") + fmtDuration((Date.now() - this._sources.activeSince) / 1000));
        if (!lines.length || !this._pet)
            return;
        this._say(lines[this._infoIdx++ % lines.length]);
    }

    _destroyPet() {
        this._jarvis?.setWake(false);
        this._cancelClickAsk();
        if (this._traySourceId)
            Main.messageTray.disconnect(this._traySourceId);
        this._traySourceId = 0;
        Main.messageTray.getSources?.().forEach(src => src.disconnectObject(this));
        if (this._showId)
            GLib.source_remove(this._showId);
        this._showId = 0;
        if (this._wanderId)
            GLib.source_remove(this._wanderId);
        this._wanderId = 0;
        if (this._coverId)
            GLib.source_remove(this._coverId);
        this._coverId = 0;
        if (this._metricId)
            GLib.source_remove(this._metricId);
        this._metricId = 0;
        hideBubble(false);
        this._updates?.close();
        this._meeting?.close();
        destroyPeek();
        this._syncSway(false);
        this._sources?.destroy();
        this._sources = null;
        this._menu?.destroy();
        this._menu = null;
        this._pet?.destroy();
        this._pet = null;
        this._orbs = null;
        this._tint = this._glow = undefined;
    }

    disable() {
        this._unwatch?.();
        this._unwatch = null;
        this._jarvis?.destroy();
        this._jarvis = null;
        if (this._tick)
            GLib.source_remove(this._tick);
        this._tick = 0;
        this._destroyPet();
        this._updates?.destroy();
        this._updates = null;
        this._meeting = null;
        hideUndo(false);
        clearTextures();
        this._settings = null;
    }
}

function orbAnchor(orb) {
    const [x, y] = orb.get_transformed_position();
    return [x + orb.width / 2, y];
}

let _stLib = null;
async function screenToday() {
    try {
        _stLib ??= await import(`file://${GLib.get_home_dir()}/.local/share/gnome-shell/extensions/screentime-desktop@clowdy/lib/screenTime.js`);
        const hist = readJson(PATHS.history);
        if (!Array.isArray(hist))
            return null;
        const now = new Date();
        const secs = _stLib.calculateDayScreenTime(hist, new Date(now.getFullYear(), now.getMonth(), now.getDate()),
            {currentTime: Math.floor(Date.now() / 1000), cutoffs: []});
        return Number.isFinite(secs) ? secs : null;
    } catch (e) {
        return null;
    }
}
