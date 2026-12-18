// Desk Pet: a glowing pixel ghost on the desktop (2026-12-16, for clowdy).
// Design: ~/Projects/desk-pet/docs/design.md
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {limitView, Nagger, breakDue, nightDue, mealDue, waterDue, eyesDue, fmtDuration} from './logic.js';
import {load, save} from './settings.js';
import {PetActor, clearTextures, dbg} from './pet.js';
import {Sources, PATHS, readJson} from './sources.js';
import {Orbs} from './orbs.js';
import {showBubble, hideBubble, bubbleActor} from './bubble.js';
import {peekOrLocal, destroyPeek, isCovered, visiting, setHomeLayer} from './peek.js';
import {PetMenu} from './menu.js';
import {Jarvis} from './jarvis.js';
import {placeXY} from './asklogic.js';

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
        this._tick = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 60, () => {
            this._onTick();
            return GLib.SOURCE_CONTINUE;
        });
        this._jarvis = new Jarvis(this.path, {
            pet: () => this._pet,
            settings: this._settings,
            save: () => save(this._settings),
            ctx: () => this._ctx(),
            context: () => this._askContext(),
            petAction: a => this._petAction(a),
            hide: () => this._hideUntilTomorrow(),
        });
        if (this._isHidden())
            return;
        this._create();
        this._jarvis?.setWake(!!this._settings.wake);
    }

    _isHidden() {
        return Number.isFinite(this._settings.hiddenUntil) && Date.now() < this._settings.hiddenUntil;
    }

    _create() {
        const s = this._settings;
        this._pet = new PetActor(this.path, s, {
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
                    this._say('бу!', 1200);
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
                this._checkCovered();
                const b = bubbleActor();
                if (b && b.get_parent() === global.window_group)
                    global.window_group.set_child_above_sibling(b, this._pet.actor);
            },
        });
        this._orbs = new Orbs(this.path, this._pet, (label, orb) => {
            if (label)
                showBubble(this._pet.actor.get_parent(), this._pet.actor, orbAnchor(orb), label, 6000);
            else
                hideBubble();
        });
        this._orbs.visible = s.orbs;
        if (s.onTop) {
            this._pet.setOnTop(true);
            this._orbs.restartBob();
        }
        this._menu = new PetMenu(this._pet.body, s, {
            tint: () => {
                save(s);
                this._recompute();
            },
            name: () => {
                save(s);
                this._jarvis?.setWake(!!s.wake); // the wake word is the name
            },
            toggle: (key, v) => this._applyToggle(key, v),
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
        });
        this._sources = new Sources({
            idle: v => {
                this._state.idle = v;
                this._recompute();
            },
            music: v => {
                this._state.music = v;
                this._pet.setAccessory('headphones', v);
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
                peekOrLocal(this._ctx(), 'Таймер вышел!', 'happy');
            },
            battery: b => {
                this._state.battery = b;
                this._recompute();
            },
            mail: d => this._onMail(d),
            limits: d => {
                this._state.limits = d;
                this._updateLimits(false);
            },
            locked: v => {
                this._state.locked = v;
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
            this._checkCovered();
            return GLib.SOURCE_CONTINUE;
        });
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
        const lines = ['Мрр… приятно', 'Ещё! Ещё!', 'Хи-хи, щекотно', 'Ты лучший', '♥'];
        this._say(lines[Math.floor(Math.random() * lines.length)], 2500);
    }

    _hideUntilTomorrow() {
        const s = this._settings, d = new Date();
        s.hiddenUntil = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
        save(s);
        this._destroyPet();
    }

    _applyToggle(key, v) {
        const s = this._settings;
        s[key] = v;
        save(s);
        this._menu?.sync();
        if (!this._pet)
            return;
        if (key === 'wake')
            this._jarvis?.setWake(v);
        if (key === 'orbs')
            this._orbs.visible = v;
        if (key === 'wander' && !v && !visiting()) {
            const [hx, hy] = this._pet.homeXY();
            this._pet.flyTo(hx, hy);
        }
        if (key === 'onTop') {
            if (visiting()) {
                setHomeLayer(v); // he is above the windows for the visit; this is where he goes after
            } else {
                this._pet.setOnTop(v);
                this._orbs.restartBob();
                this._checkCovered();
            }
        }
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
                    return 'У тебя только один экран';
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
            this._applyToggle(g.key, g.on);
            return null;
        case 'set_color':
            s.tint = g.color;
            save(s);
            this._menu?.sync();
            this._recompute();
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
        peekOrLocal(this._ctx(), `Новое в ${app}`, 'boo');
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
        const text = fresh.length === 1 ? `Новое письмо от ${who}` : `Новых писем: ${fresh.length}\nпоследнее от ${who}`;
        this._lastNotifSay = Date.now();
        this._pet.hop();
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 520, () => {
            this._pet?.hop();
            return GLib.SOURCE_REMOVE;
        });
        peekOrLocal(this._ctx(), text, 'happy');
    }

    // every 3-7 minutes he takes a slow flight around the monitor and comes back
    _scheduleWander() {
        if (this._wanderId)
            GLib.source_remove(this._wanderId);
        this._wanderId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 180 + Math.floor(Math.random() * 240), () => {
            this._wanderId = 0;
            const st = this._state, p = this._pet;
            if (p && this._settings.wander && !st.idle && !st.locked && !st.timer && !this._covered &&
                !p.flying && !visiting() && !p._dragging && !this._menu?.menu.isOpen && !this._jarvis?.isOpen)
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
        return {pet: this._pet, dir: this.path, settings: this._settings};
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
        let base = 'idle', zzz = false, tint = s.tint, glow = 1, opacity = 1;
        if (st.idle) {
            base = 'sleep';
            zzz = true;
        } else if (lim === 'out') {
            base = 'sleep';
            opacity = 0.6;
        } else if (st.timer) {
            base = 'shh';
        } else if (lim === 'low') {
            base = 'sleepy';
        }
        if (lim === 'low' || lim === 'out')
            tint = 'lavender';
        if (st.battery && !st.battery.charging && st.battery.level < 20)
            glow = 0.45;
        else if (st.battery?.charging)
            glow = 1.25;
        if (p.baseFrame !== base)
            p.setBaseFrame(base);
        p.setZzz(zzz);
        p.setClock(lim === 'out' && !st.idle);
        p.setBodyOpacity(opacity);
        if (tint !== this._tint || glow !== this._glow) {
            p.setGlow(glow, tint !== this._tint ? tint : null);
            this._tint = tint;
            this._glow = glow;
        }
        const bob = !st.idle && !st.locked && !this._covered;
        p.setBob(bob);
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
        const view = limitView(this._state.limits, Date.now() / 1000);
        this._state.limitView = view;
        this._orbs.update(view);
        for (const k of ['claude', 'codex']) {
            const now = view[k].state, prev = this._prevLimit[k];
            if ((prev === 'low' || prev === 'out') && now === 'ok') {
                const text = `${NAMES[k]} снова доступен`;
                Main.notify(this._settings.name, text);
                this._pet.hop();
                peekOrLocal(this._ctx(), text, 'happy');
            }
            this._prevLimit[k] = now;
        }
        dbg(`limits worst=${view.worst}${fromTick ? ' (tick)' : ''}`);
        this._recompute();
    }

    // ---------- every minute ----------
    _onTick() {
        const s = this._settings;
        if (!this._pet) {
            if (!this._isHidden()) {
                s.hiddenUntil = null;
                save(s);
                this._create();
                this._jarvis?.setWake(!!this._settings.wake);
            }
            return;
        }
        if (this._state.locked)
            return;
        this._updateLimits(true);
        const now = Date.now();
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
            return say(meal.which === 'lunch' ? 'Пора пообедать!' : 'Пора поужинать!', 'boo');
        }
        if (s.breakReminder && breakDue(active, now, this._lastBreakNag)) {
            this._lastBreakNag = now;
            return say('Перерыв?', 'stretch');
        }
        if (s.waterReminder && waterDue(this._lastWater, now)) {
            this._lastWater = now;
            return say('Попей воды', 'happy');
        }
        if (s.eyesReminder && eyesDue(active, now, this._lastEyes)) {
            this._lastEyes = now;
            return say('Посмотри вдаль 20 секунд', 'look_l');
        }
        const n = nightDue(new Date(now), this._lastNightKey);
        if (s.nightReminder && n.due) {
            this._lastNightKey = n.key;
            return say('Может, спать?', 'yawn');
        }
    }

    // ---------- double click: one useful thing at a time ----------
    async _info() {
        const lines = [];
        const tasks = readJson(PATHS.tasks);
        if (Array.isArray(tasks))
            lines.push(`Задач осталось: ${tasks.filter(t => !t.done).length}`);
        const w = readJson(PATHS.weather);
        if (Number.isFinite(w?.t))
            lines.push(`Сейчас ${w.t < 0 ? '−' : ''}${Math.abs(w.t)}°`);
        const mail = this._state.mail;
        if (mail?.ok)
            lines.push(`Непрочитанных писем сегодня: ${mail.unread_today}`);
        const secs = await screenToday();
        if (secs !== null)
            lines.push(`Экран сегодня: ${fmtDuration(secs)}`);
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
        hideBubble(false);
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
        this._jarvis?.destroy();
        this._jarvis = null;
        if (this._tick)
            GLib.source_remove(this._tick);
        this._tick = 0;
        this._destroyPet();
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
