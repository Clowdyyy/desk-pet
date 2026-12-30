// Mini Jarvis: a click on the ghost (or the menu) -> a small input above it -> simple requests are done
// at once (quick.js), the rest goes to the chosen AI (desk_pet_agent.py) -> the answer in the bubble.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {showBubble, hideBubble, setBubbleText, cardStyle, cardY, textStyle} from './bubble.js';
import {summon, release, peekOrLocal} from './peek.js';
import {dbg} from './pet.js';
import {serviceName, serviceOfKey} from './options.js';
import {wantsClipboard, wantsScreen, bubbleMs, normalizeAction, actionReply, errorReply, looksLikeKey, keyProblem,
    splitReminders, pushHistory, remindersText, fmtMinutes, fmtSeconds, ANSWERS_LATER} from './asklogic.js';
import {AgentSession} from './agent.js';
import {Deeds, computer, ring} from './deeds.js';
import {quickCommand, quickNow, quickSay, quickSteps} from './quick.js';
import {tr, lang} from './i18n.js';
import {hasWindow, listWindows, typeText, openPath, showInFiles, clickAt, findAppWindow} from './tools.js';
import {Pilot} from './pilot.js';
import {showCard} from './pilotui.js';
import {glowColor} from './sprites.js';

const keyPath = ai => GLib.build_filenamev([GLib.get_user_config_dir(), 'desk-pet', `${ai}.key`]);
const ASK_TIMEOUT_S = 45;
const RUN_DIR = GLib.build_filenamev([GLib.get_user_runtime_dir(), 'desk-pet']); // tmpfs, private
const SCREEN_PATH = `${RUN_DIR}/screen.png`;
const VOICE_PATH = `${RUN_DIR}/voice.wav`;
const VOICE_MAX_S = 30;
const VOICE_DIR = GLib.build_filenamev([GLib.get_user_data_dir(), 'desk-pet']);
const WAKE_PY = GLib.getenv('DESK_PET_WAKE_PY') ?? `${VOICE_DIR}/venv/bin/python`;
const TRAIN_TIMES = 4;
const WAKE_PATH = `${RUN_DIR}/wake.wav`;
const POWER_CMD = {
    shutdown: ['gnome-session-quit', '--power-off'], // the system dialog asks for confirmation
    reboot: ['gnome-session-quit', '--reboot'],
    suspend: ['systemctl', 'suspend'],
};
const WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];

// host: {pet(), settings, save(), ctx(), context() -> {label: value}, battery(), petAction(a), hide(), free()}
export class Jarvis {
    constructor(dir, host) {
        this._dir = dir;
        this._host = host;
        this._hist = {turns: [], lastAt: 0};
        this._busy = false;
        this._remId = 0;
        this._deeds = new Deeds({
            confirm: (command, why, reply) => this._confirm(command, why, reply, false),
            lines: runLines, spawn, spotify: withSpotify,
        });
        this._scheduleReminders();
    }

    get isOpen() {
        return !!this._box;
    }

    open() {
        const pet = this._host.pet();
        if (!pet || this._box || !this._host.free())
            return;
        if (this._busy) {
            this._say(errorReply('busy'), 'blink', 2500);
            return;
        }
        hideBubble(false);
        this._pending = true;
        summon(this._host.ctx(), () => {
            if (this._pending)
                this._showBox();
        });
    }

    _showBox() {
        this._pending = false;
        const pet = this._host.pet();
        if (!pet)
            return;
        const sf = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const card = new St.BoxLayout({style_class: 'desk-pet-ask', orientation: Clutter.Orientation.VERTICAL, reactive: true, opacity: 0, style: cardStyle()});
        const entry = new St.Entry({
            style_class: 'desk-pet-ask-entry', can_focus: true, x_expand: true, style: textStyle(),
        });
        card.add_child(entry);
        // transparent backdrop over everything: a click outside the box closes it
        const back = new St.Widget({reactive: true, x: 0, y: 0, width: global.stage.width, height: global.stage.height});
        back.add_child(card);
        Main.uiGroup.add_child(back);
        card.width = 320 * sf;
        const [ax, ay] = pet.anchorPoint();
        const mon = Main.layoutManager.monitors[pet.monitorIndex()] ?? Main.layoutManager.primaryMonitor;
        const [, h] = card.get_preferred_height(card.width);
        card.set_position(
            Math.round(Math.min(Math.max(ax - card.width / 2, mon.x + 8), mon.x + mon.width - card.width - 8)),
            cardY(ay, h, mon, pet.actor.y + pet.size));
        card.translation_y = 8;
        card.ease({opacity: 255, translation_y: 0, duration: 160, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        this._box = back;
        this._entry = entry;
        this._grab = Main.pushModal(back, {actionMode: Shell.ActionMode.POPUP});
        entry.grab_key_focus();
        pet.setFrame('look_r', 1500);
        entry.clutter_text.connect('activate', () => {
            const text = entry.get_text().trim();
            this._closeBox(!text);
            if (text) {
                this._lastAsked = text;
                this._ask(text);
            }
        });
        entry.clutter_text.connect('key-press-event', (a, e) => {
            const key = e.get_key_symbol();
            if (key === Clutter.KEY_Escape) {
                this._closeBox(true);
                return Clutter.EVENT_STOP;
            }
            if (key === Clutter.KEY_Up && this._lastAsked && !entry.get_text()) {
                entry.set_text(this._lastAsked);
                entry.clutter_text.set_cursor_position(-1);
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });
        back.connect('button-press-event', () => {
            this._closeBox(true);
            return Clutter.EVENT_STOP;
        });
        card.connect('button-press-event', () => Clutter.EVENT_STOP);
    }

    _closeBox(goHome) {
        this._pending = false;
        if (this._grab)
            Main.popModal(this._grab);
        this._grab = null;
        this._box?.destroy();
        this._box = this._entry = null;
        if (goHome)
            release(800);
    }

    // ---------- talking to Gemini ----------
    _request(extra) {
        const s = this._host.settings;
        return {name: s.name, lang: lang(), brain: s.brain, local: true, history: this._hist.turns, context: this._context(),
            autopilot: !!s.autopilot, hands: s.hands ?? 'autopilot', ...extra};
    }

    _ask(text) {
        const quick = this._quick(text);
        if (quick) {
            this._quickAnswer(quick, text);
            return;
        }
        this._busy = true;
        const req = this._request({text});
        if (wantsScreen(text)) {
            this._withScreen(req, () => this._send(req, text));
        } else if (wantsClipboard(text)) {
            St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD, (c, clip) => {
                req.clipboard = clip?.trim() ? clip : null;
                if (!req.clipboard) {
                    this._busy = false;
                    this._answer(tr('В буфере обмена нет текста', 'There is no text on the clipboard', "Buferda matn yo'q"), 'blink');
                    return;
                }
                this._send(req, text);
            });
        } else {
            this._send(req, text);
        }
    }

    // Things he knows how to do himself, one or several in a row -> {say, bad} or null (then the AI is asked).
    // Nothing is done until every part is clear. say is empty when the result itself comes in a moment.
    _quick(text, quote = null) {
        const todo = [];
        this._laterSaid = false;
        for (const step of quickSteps(quickCommand(text, this._host.settings.name))) {
            const s = this._step(step);
            if (!s)
                return null;
            todo.push(...s);
        }
        if (!todo.length)
            return null;
        const said = [], tell = (t, ok = true) => this._later(t, ok, quote);
        let bad = false;
        for (const s of todo) {
            if (typeof s === 'function') { // an answer, not a deed
                const answer = s(tell);
                if (answer)
                    said.push(answer);
                continue;
            }
            const r = this._run(s, tell);
            bad ||= typeof r === 'string';
            if (r !== null || !ANSWERS_LATER.includes(s.name) || s.args.action === 'music') // Spotify may have to start first
                said.push(r?.say ?? r ?? actionReply(s));
            if (s.name === 'lock_screen' || s.name === 'hide_pet')
                this._after(s.name);
        }
        const deeds = todo.filter(s => typeof s !== 'function');
        if (deeds.length) {
            console.log(`desk-pet: done without Gemini: ${deeds.map(a => a.name).join(', ')}${bad ? ' (with trouble)' : ''}`);
            this._recent(deeds);
        }
        return {say: [...new Set(said)].join('\n'), bad};
    }

    // one step of a simple request -> [actions or functions that answer] or null when it is not certain
    _step(q) {
        if (q.ask) {
            if (q.ask === 'reminders')
                return [() => remindersText(this._host.settings.reminders, Date.now())];
            if (['memory', 'disk', 'cpu', 'temperature', 'uptime', 'online', 'system'].includes(q.ask))
                return [tell => void computer(q.ask, tell)];
            return [() => quickSay(q.ask, {battery: this._host.battery?.() ?? null, arg: q.arg, name: this._host.settings.name})];
        }
        let actions = q.actions;
        if (q.window) { // "сверни телеграм": an app with a window, not a word from somebody's title
            if (hasWindow(q.window))
                actions = [{name: 'window_action', args: {target: q.window, action: q.action}}];
            else if (!findApp(q.window, true))
                return null;
            else if (q.action === 'focus')
                actions = [{name: 'open_app', args: {name: q.window}}];
            else
                return [() => tr(`У ${q.window} нет открытых окон`, `${q.window} has no open windows`, `${q.window} da ochiq oyna yo'q`)];
        } else if (q.app) { // "open X": only when X is certain
            if (q.app === '@browser')
                return [() => openBrowser() ? tr('Открываю браузер', 'Opening the browser', "Brauzerni ochyapman") : tr('Браузер не нашёл', 'I found no browser', "Brauzer topilmadi")];
            if (findApp(q.app, true))
                actions = [{name: 'open_app', args: {name: q.app}}];
            else if (q.url)
                actions = [{name: 'open_url', args: {url: q.url}}];
            else
                return null;
        }
        const ready = actions.map(normalizeAction);
        return ready.every(Boolean) ? ready : null;
    }

    _quickAnswer(quick, asked, quote = null) {
        if (quick.say) {
            this._remember(asked, quick.say);
            this._answer(quick.say, quick.bad ? 'sleepy' : 'happy', quote);
        } else if (!this._confirmCard && !this._laterSaid) {
            this._thinking(null);
        }
        this._laterSaid = false;
    }

    // the result of something that took a moment
    _later(text, ok, quote = null) {
        if (this._session) { // told together with the answer
            this._held = text;
            return;
        }
        if (this._busy || this._rec || this._wakeActive) // he is already listening to the next request
            return;
        this._laterSaid = true;
        this._stopThinking();
        this._answer(text, ok ? 'happy' : 'sleepy', quote);
    }

    // locking and hiding wait until the answer has been read
    _after(name) {
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, name === 'hide_pet' ? 2500 : 1200, () => {
            if (name === 'hide_pet')
                this._host.hide?.();
            else
                Main.screenShield?.lock(true);
            return GLib.SOURCE_REMOVE;
        });
    }

    // "close it", "open it again" need to know what was done a moment ago
    _recent(actions) {
        const now = Date.now();
        this._done10 = [...(this._done10 ?? []), ...actions.map(a => ({at: now, text: `${a.name} ${JSON.stringify(a.args ?? {}).slice(0, 80)}`}))]
            .filter(x => now - x.at < 600000).slice(-6);
    }

    _remember(asked, say) {
        const now = Date.now();
        this._hist = pushHistory(this._hist, 'user', asked, now);
        this._hist = pushHistory(this._hist, 'model', say, now);
    }

    _send(req, text) {
        if (text !== null)
            this._heard = null;
        this._deferred = {lock: false, hide: false};
        this._sentAt = Date.now();
        this._thinking(req.image_path ? tr('Смотрю на экран', 'Looking at the screen', "Ekranga qarayapman") : null);
        this._session = new AgentSession(this._dir, req, {
            status: t => this._thinking(t),
            heard: (t, reply) => {
                this._heard = t;
                const quick = this._quick(t, `«${t}»`);
                this._quickDone = quick;
                reply(quick ? {handled: true, say: quick.say} : {handled: false});
                if (!quick)
                    this._thinking(null);
            },
            call: (name, args, reply) => this._toolCall(name, args, reply),
            confirm: (command, why, reply) => this._confirm(command, why, reply),
            done: out => {
                this._session = null;
                this._pilot?.destroy();
                this._pilot = null;
                this._done(out, text, req);
            },
        });
    }

    // the agent wants something only the shell can do -> reply(result text)
    _toolCall(name, args, reply) {
        if (name.startsWith('pilot_'))
            return this._pilotCall(name, args, reply);
        try {
            switch (name) {
            case 'list_windows':
                reply(listWindows());
                return;
            case 'open_path':
                reply(openPath(args.path, !!args.reveal));
                return;
            case 'type_text':
                hideBubble(false);
                typeText(String(args.text ?? '').slice(0, 4000), reply);
                return;
            case 'look_at_screen':
                hideBubble(false);
                GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => {
                    this._captureScreen().then(path => reply(path ?? tr('нет снимка', 'no screenshot', "skrinshot yo'q")));
                    return GLib.SOURCE_REMOVE;
                });
                return;
            }
            const a = normalizeAction({name, args});
            if (!a) {
                reply(tr(`Не понял параметры для ${name}`, `Bad parameters for ${name}`, `${name} uchun parametrlarni tushunmadim`), true);
                return;
            }
            if (a.name === 'find_file') {
                this._findFile(a.args, reply);
                return;
            }
            if (a.name === 'lock_screen' || a.name === 'hide_pet') {
                this._deferred[a.name === 'lock_screen' ? 'lock' : 'hide'] = true;
                reply(tr('сделаю сразу после ответа', 'will do right after the answer', "javobdan keyin darhol qilaman"));
                return;
            }
            const later = ANSWERS_LATER.includes(a.name);
            let told = false;
            const tell = (text, ok = true) => {
                if (told) // the AI has its answer: what comes later is for the human
                    return this._later(text, ok);
                told = true;
                reply(text, !ok);
            };
            const r = this._run(a, tell), problem = typeof r === 'string' ? r : null;
            if (problem)
                console.warn(`desk-pet: command ${a.name} ${JSON.stringify(a.args)} failed: ${problem}`);
            if (problem || !later)
                tell(problem ?? r?.say ?? actionReply(a), !problem);
            else if (a.name === 'media' || a.name === 'play_music') // a closed player needs time: the answer does not wait for it
                GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2500, () => {
                    if (!told)
                        tell(actionReply(a));
                    return GLib.SOURCE_REMOVE;
                });
        } catch (e) {
            console.warn(`desk-pet: tool ${name} failed: ${e.message}`);
            reply(tr(`Ошибка: ${e.message}`, `Error: ${e.message}`, `Xato: ${e.message}`), true);
        }
    }

    // ---------- confirmation: the command and two buttons above the ghost ----------
    // ---------- the autopilot: one Pilot per task, its calls come from desk_pet_pilot.py through the agent ----------
    _pilotCall(name, args, reply) {
        if (!this._pilot)
            this._wakeSend('guard'); // while he works the ear waits only for "стоп"; _done() gives it back
        this._pilot ??= new Pilot({
            dir: this._dir,
            pet: () => this._host.pet(),
            open: (t, done) => this._toolCall(/^[a-z]+:\/\/|^[\w-]+(\.[\w-]+)+(\/|$)/i.test(t) ? 'open_url' : 'open_app', {name: t, url: t}, done),
            color: () => `#${glowColor(this._host.settings.tint).toString(16).padStart(6, '0')}`,
            stopped: () => this._session?.stopNow({ok: true, say: tr('Остановился', 'Stopped', "To'xtadim")}),
            say: t => {
                const pet = this._host.pet();
                if (pet && t)
                    showBubble(pet.actor.get_parent(), pet.actor, pet.anchorPoint(), t, Math.max(bubbleMs(t), 8000));
            },
        });
        const p = this._pilot, str = r => reply(String(r));
        if (name === 'pilot_do')
            hideBubble(false);
        try {
            switch (name) {
            case 'pilot_look': return p.look(args, str);
            case 'pilot_do': return p.act(args.cmd ?? {}, args.target ?? null, str);
            case 'pilot_point': return p.point(args.target ?? null, String(args.text ?? ''), args.kind, str);
            case 'pilot_confirm': return p.confirm(args.kind, String(args.text ?? ''), Number(args.seconds) || 5, str, args.target ?? null);
            case 'pilot_wait_change': return p.waitChange(Math.min(Number(args.seconds) || 1, 60), str);
            case 'pilot_say': this._pilot._host.say(String(args.text ?? '')); return str('ok');
            }
        } catch (e) {
            console.warn(`desk-pet: ${name} failed: ${e.message}`);
            return reply(`error: ${e.message}`, true);
        }
        return reply(`unknown ${name}`, true);
    }

    _confirm(command, why, reply, thinks = true) {
        const pet = this._host.pet();
        if (!pet) {
            reply(false);
            return;
        }
        this._stopThinking();
        hideBubble(false);
        this._closeConfirm();
        const sf = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const card = new St.BoxLayout({style_class: 'desk-pet-confirm', orientation: Clutter.Orientation.VERTICAL, reactive: true, opacity: 0, style: cardStyle()});
        card.add_child(new St.Label({style_class: 'desk-pet-confirm-title', text: why || tr('Можно выполнить?', 'May I run this?', "Bajarsam bo'ladimi?"), style: textStyle()}));
        const code = new St.Label({style_class: 'desk-pet-confirm-code', text: command});
        code.clutter_text.line_wrap = true;
        code.clutter_text.line_wrap_mode = 2; // word-char
        card.add_child(code);
        const row = new St.BoxLayout({style_class: 'desk-pet-confirm-row', x_align: Clutter.ActorAlign.END});
        const no = new St.Button({style_class: 'desk-pet-btn', label: tr('Отмена', 'Cancel', "Bekor qilish"), can_focus: true, style: textStyle()});
        const yes = new St.Button({style_class: 'desk-pet-btn desk-pet-btn-primary', label: tr('Выполнить', 'Run', "Bajarish"), can_focus: true});
        row.add_child(no);
        row.add_child(yes);
        card.add_child(row);
        Main.layoutManager.addTopChrome(card);
        card.width = 400 * sf;
        const [ax, ay] = pet.anchorPoint();
        const mon = Main.layoutManager.monitors[pet.monitorIndex()] ?? Main.layoutManager.primaryMonitor;
        const [, h] = card.get_preferred_height(card.width);
        card.set_position(
            Math.round(Math.min(Math.max(ax - card.width / 2, mon.x + 8), mon.x + mon.width - card.width - 8)),
            cardY(ay, h, mon, pet.actor.y + pet.size));
        card.translation_y = 8;
        card.ease({opacity: 255, translation_y: 0, duration: 180, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        pet.setFrame('blink', 1500);
        const finish = ok => {
            if (this._confirmCard !== card)
                return;
            this._closeConfirm();
            console.log(`desk-pet: command ${ok ? 'allowed' : 'refused'}: ${command.slice(0, 200)}`);
            if (thinks)
                this._thinking(ok ? tr('Выполняю', 'Working', "Bajaryapman") : null);
            reply(ok);
        };
        yes.connect('clicked', () => finish(true));
        no.connect('clicked', () => finish(false));
        this._confirmCard = card;
        this._confirmTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 90, () => {
            this._confirmTimer = 0;
            finish(false);
            return GLib.SOURCE_REMOVE;
        });
    }

    _closeConfirm() {
        if (this._confirmTimer)
            GLib.source_remove(this._confirmTimer);
        this._confirmTimer = 0;
        this._confirmCard?.destroy();
        this._confirmCard = null;
    }

    // screenshot of the monitor the user is looking at -> req.image_path, then go()
    _withScreen(req, go) {
        hideBubble(false);
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => { // let the input box disappear first
            this._captureScreen().then(path => {
                req.image_path = path;
                if (!path)
                    dbg('screenshot failed, asking without it');
                go();
            });
            return GLib.SOURCE_REMOVE;
        });
    }

    async _captureScreen() {
        try {
            GLib.mkdir_with_parents(RUN_DIR, 0o700);
            const r = global.display.get_monitor_geometry(global.display.get_current_monitor());
            const file = Gio.File.new_for_path(SCREEN_PATH);
            const stream = file.replace(null, false, Gio.FileCreateFlags.PRIVATE, null);
            await new Shell.Screenshot().screenshot_area(r.x, r.y, r.width, r.height, stream);
            stream.close(null);
            return SCREEN_PATH;
        } catch (e) {
            console.warn(`desk-pet: screenshot failed: ${e.message}`);
            return null;
        }
    }

    // ---------- wake word: "эй, Бу" / "hey, Boo" -> he flies over and listens (desk_pet_wake.py, offline) ----------
    setWake(on) {
        this._stopWake();
        this._wakeOn = on;
        this._wakeFails = 0;
        if (on)
            this._startWake();
    }

    _startWake() {
        if (!this._wakeOn || this._wake)
            return;
        if (!GLib.file_test(WAKE_PY, GLib.FileTest.IS_EXECUTABLE)) {
            console.warn('desk-pet: the wake word is not installed: run ./install.sh --voice');
            return;
        }
        GLib.mkdir_with_parents(RUN_DIR, 0o700);
        let proc;
        try {
            proc = Gio.Subprocess.new([WAKE_PY, '-I', `${this._dir}/desk_pet_wake.py`, this._host.settings.name, WAKE_PATH,
                JSON.stringify({lang: lang(), variants: this._host.settings.wakeVariants})],
                Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        } catch (e) {
            console.warn(`desk-pet: wake word failed to start: ${e.message}`);
            return;
        }
        const w = {proc, cancel: new Gio.Cancellable(), stdin: proc.get_stdin_pipe(),
            out: new Gio.DataInputStream({base_stream: proc.get_stdout_pipe()})};
        this._wake = w;
        const next = () => w.out.read_line_async(GLib.PRIORITY_DEFAULT, w.cancel, (s, res) => {
            let line = null;
            try {
                [line] = s.read_line_finish_utf8(res);
            } catch (e) {}
            if (this._wake !== w)
                return;
            if (line === null) { // it died: try again a few times, slower each time
                this._wake = null;
                if (this._wakeOn && ++this._wakeFails <= 5) {
                    this._wakeRetry = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 10 * this._wakeFails, () => {
                        this._wakeRetry = 0;
                        this._startWake();
                        return GLib.SOURCE_REMOVE;
                    });
                }
                return;
            }
            try {
                this._onWake(JSON.parse(line));
            } catch (e) {
                console.warn(`desk-pet: wake: ${e.message}`);
            }
            next();
        });
        next();
    }

    _stopWake() {
        if (this._wakeRetry)
            GLib.source_remove(this._wakeRetry);
        this._wakeRetry = 0;
        const w = this._wake;
        this._wake = null;
        if (!w)
            return;
        w.cancel.cancel();
        w.proc.force_exit();
    }

    _wakeSend(cmd) {
        try {
            this._wake?.stdin.write_all(new TextEncoder().encode(`${cmd}\n`), null);
        } catch (e) {}
    }

    // the listener pauses itself after each request; this lets it listen again
    _wakeResume() {
        if (this._wake && !this._locked)
            this._wakeSend('resume');
    }

    // the autopilot switched on: reading the buttons of programs is asked for once, with a yes; switched off: put back
    setAutopilot(on) {
        const a11y = cmd => new Promise(r => runLines(['python3', '-I', `${this._dir}/desk_pet_a11y.py`, cmd], 10, lines => {
            try {
                r(JSON.parse(lines.at(-1) ?? '{}'));
            } catch (e) {
                r({});
            }
        }));
        if (!on) {
            a11y('off');
            return;
        }
        a11y('status').then(st => {
            if (st.reading)
                return;
            const pet = this._host.pet();
            if (pet)
                summon(this._host.ctx(), () => {});
            showCard({kind: 'yes', near: pet?.anchorPoint() ?? null,
                text: tr('Чтобы видеть кнопки и поля программ, мне нужно включить для них специальные возможности. Экранный диктор не включится. Включить?',
                    'To see the buttons and fields of programs I need to switch on accessibility for them. No screen reader will start. Switch it on?',
                    "Dasturlarning tugma va maydonlarini ko'rish uchun ular uchun maxsus imkoniyatlarni yoqishim kerak. Ekran o'quvchisi yoqilmaydi. Yoqaymi?")}, answer => {
                if (answer !== 'ok')
                    return this._say(tr('Хорошо. Тогда я буду смотреть по снимку экрана: это медленнее', 'All right. Then I will look at screenshots: it is slower',
                        "Mayli. Unda ekran rasmiga qarab ishlayman: bu sekinroq"), 'blink', 6000);
                a11y('on').then(done => this._say(tr('Включил. Программы, открытые сейчас, увидят это после перезапуска', 'Done. Programs that are open now will see it after a restart',
                    "Yoqdim. Hozir ochiq dasturlar buni qayta ishga tushgandan keyin ko'radi") + (done.needs_login
                    ? tr(', а Telegram и похожие на него — после нового входа в систему', ', and Telegram and the like after you log in again', ", Telegram va shunga o'xshashlar esa tizimga qayta kirgandan keyin") : ''), 'happy', 9000));
            });
        });
    }

    // nobody is called while the screen is locked
    setLocked(v) {
        this._locked = v;
        if (v)
            this._wakeSend('pause');
        else if (!this._busy)
            this._wakeSend('resume');
    }

    // ---------- his name in this voice: said a few times, remembered ----------
    // onStep(done): after every thing he heard; done: the lesson is over
    train(onStep = null) {
        const pet = this._host.pet();
        if (!pet || this._busy)
            return;
        if (!this._wake) {
            this._say(tr('Голос не установлен.\nЗапусти ./install.sh --voice', 'Voice is not installed.\nRun ./install.sh --voice', "Ovoz o'rnatilmagan.\n./install.sh --voice ni ishga tushir"), 'sleepy', 6000);
            return;
        }
        this._training = {left: TRAIN_TIMES, misses: 0, onStep};
        this._wakeSend(`train ${TRAIN_TIMES}`);
        const name = this._host.settings.name;
        summon(this._host.ctx(), () => this._say(tr(`Скажи «Привет, ${name}» ${TRAIN_TIMES} раза, с паузами`, `Say “Hey, ${name}” ${TRAIN_TIMES} times, with pauses`, `«Salom, ${name}» deb ${TRAIN_TIMES} marta ayt, to'xtab-to'xtab`), 'look_r', 30000));
    }

    _onLearned(msg) {
        const t = this._training, s = this._host.settings;
        if (!t)
            return;
        if (msg.variant && !s.wakeVariants.includes(msg.variant)) {
            s.wakeVariants = [...s.wakeVariants, msg.variant].slice(-12);
            this._host.save();
        }
        if (msg.left <= 0) {
            this._training = null;
            this._answer(tr('Запомнил! Теперь зови меня', 'Got it! Now you can call me', "Esladim! Endi meni chaqiraver"), 'happy');
            this._wakeSend(`names ${JSON.stringify(s.wakeVariants)}`);
            this._wakeResume();
        } else if (!msg.variant && ++t.misses >= 6) {
            this._training = null;
            this._answer(tr('Не разбираю. Попробуй поближе к микрофону', 'I cannot make it out. Try closer to the microphone', "Tushunolmayapman. Mikrofonga yaqinroq kelib ko'r"), 'sleepy');
            this._wakeResume();
        } else {
            this._say(msg.variant ? tr(`Слышу! Ещё ${msg.left}`, `I hear you! ${msg.left} more`, `Eshityapman! Yana ${msg.left} marta`) : tr('Не разобрал, ещё раз', 'Did not catch it, once more', "Tushunmadim, yana bir marta"), msg.variant ? 'happy' : 'blink', 20000);
        }
        t.onStep?.(!this._training);
    }

    stopTraining() {
        if (!this._training)
            return;
        this._training = null;
        this._wakeResume();
    }

    get canHear() {
        return GLib.file_test(WAKE_PY, GLib.FileTest.IS_EXECUTABLE);
    }

    // can he ask anybody? Some services work without a key
    get hasKey() {
        const {ai} = this._host.settings;
        return ai === 'ollama' || ai === 'custom' || GLib.file_test(keyPath(ai), GLib.FileTest.EXISTS);
    }

    _onWake(msg) {
        const pet = this._host.pet();
        switch (msg.type) {
        case 'ready':
            this._wakeFails = 0;
            this._micTarget = msg.source ?? null; // hold-to-talk records from the same microphone
            console.log(`desk-pet: wake word listening (microphone: ${msg.source ?? 'system default'})`);
            return;
        case 'error': {
            console.warn(`desk-pet: wake word: ${msg.text}`);
            const l = /^no (\w+) model$/.exec(msg.text)?.[1];
            if (l) { // the voice of this language is not installed: say how, once, and stop trying
                this._wakeFails = 99;
                this._say(tr(`Голос для этого языка не установлен.\nЗапусти ./install.sh --voice=${l}`, `The voice for this language is not installed.\nRun ./install.sh --voice=${l}`,
                    `Bu til uchun ovoz o'rnatilmagan.\n./install.sh --voice=${l} ni ishga tushir`), 'sleepy', 8000);
            }
            return;
        }
        case 'learned':
            this._onLearned(msg);
            return;
        case 'stop': // "стоп" / "stop" / "to'xtat" while the autopilot works
            console.log('desk-pet: autopilot stopped by voice');
            this._pilot?.stop('voice');
            return;
        case 'wake':
            if (!pet || this._busy || this._box || this._rec || !this._host.free())
                return; // busy with something else: the request is dropped below
            this._wakeActive = true;
            console.log('desk-pet: wake word heard');
            summon(this._host.ctx(), () => {});
            pet.setFrame('look_r', 15000);
            if (!pet.flying)
                pet.hop();
            showBubble(pet.actor.get_parent(), pet.actor, pet.anchorPoint(), tr('● Слушаю…', '● Listening…', "● Tinglayapman…"), 16000);
            return;
        case 'silence':
            if (this._wakeActive) {
                this._wakeActive = false;
                this._say(tr('Не расслышал. Позови ещё раз', 'I did not catch that. Call me again', "Eshitmadim. Yana bir chaqir"), 'blink', 3000);
                release(3500);
            }
            this._wakeResume();
            return;
        case 'partial': { // a short pause: if the words so far are a whole request nothing could add to, do it now
            if (!this._wakeActive || !pet || this._busy || !quickNow(quickCommand(msg.text, this._host.settings.name)))
                return; // not whole yet, or more may follow ("выключи компьютер… через час"): he goes on listening
            const quick = this._quick(msg.text, `«${msg.text}»`);
            if (!quick)
                return;
            this._wakeActive = false;
            this._wakeSend('pause'); // the rest of the recording is not needed
            console.log('desk-pet: wake word: done at the short pause');
            this._quickAnswer(quick, msg.text, `«${msg.text}»`);
            this._wakeResume();
            return;
        }
        case 'utterance': {
            if (!this._wakeActive || !pet || this._busy) {
                if (msg.path)
                    GLib.unlink(msg.path);
                if (!this._busy)
                    this._wakeResume();
                return;
            }
            this._wakeActive = false;
            // the offline model already understood a simple request: done before Gemini would even answer
            const quick = msg.text ? this._quick(msg.text, `«${msg.text}»`) : null;
            if (quick) {
                GLib.unlink(msg.path);
                this._quickAnswer(quick, msg.text, `«${msg.text}»`);
                this._wakeResume();
                return;
            }
            this._busy = true;
            this._heard = msg.text ?? null;
            this._send(this._request({text: '', audio_path: msg.path, local_text: msg.text ?? null}), null);
        }
        }
    }

    // ---------- voice: hold the ghost and talk ----------
    get listening() {
        return !!this._rec;
    }

    startListening() {
        const pet = this._host.pet();
        if (!pet || this._busy || this._box || this._rec || !this._host.free())
            return;
        try {
            GLib.mkdir_with_parents(RUN_DIR, 0o700);
            GLib.unlink(VOICE_PATH);
            const target = this._micTarget ? ['--target', this._micTarget] : [];
            const proc = Gio.Subprocess.new(['pw-record', ...target, '--rate', '16000', '--channels', '1', '--format', 's16', VOICE_PATH],
                Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE);
            this._rec = {proc, start: Date.now(), timer: 0};
        } catch (e) {
            console.warn(`desk-pet: cannot record: ${e.message}`);
            this._say(tr('Не могу включить микрофон', 'I cannot turn on the microphone', "Mikrofonni yoqolmayapman"), 'sleepy', 3000);
            return;
        }
        hideBubble(false);
        pet.setFrame('look_r', VOICE_MAX_S * 1000);
        showBubble(pet.actor.get_parent(), pet.actor, pet.anchorPoint(), tr('● Слушаю… отпусти, когда договоришь', '● Listening… let go when you are done', "● Tinglayapman… gapirib bo'lgach, qo'yib yubor"), VOICE_MAX_S * 1000);
        this._rec.timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, VOICE_MAX_S, () => {
            this._rec.timer = 0;
            this.stopListening();
            return GLib.SOURCE_REMOVE;
        });
        dbg('voice: recording');
    }

    stopListening() {
        const rec = this._rec;
        if (!rec)
            return;
        this._rec = null;
        if (rec.timer)
            GLib.source_remove(rec.timer);
        const ms = Date.now() - rec.start;
        rec.proc.send_signal(2); // SIGINT: pw-record finishes the WAV header
        rec.proc.wait_async(null, () => {
            dbg(`voice: ${ms} ms recorded`);
            if (ms < 700) {
                GLib.unlink(VOICE_PATH);
                this._say(tr('Держи меня и говори, потом отпусти', 'Hold me while you speak, then let go', "Meni ushlab turib gapir, keyin qo'yib yubor"), 'blink', 3500);
                return;
            }
            this._busy = true;
            this._heard = null;
            this._send(this._request({text: '', audio_path: VOICE_PATH}), null);
        });
    }

    _thinking(label = null) {
        const pet = this._host.pet();
        if (!pet)
            return;
        this._stopThinking();
        pet.setFrame('look_l', 30000);
        const text = n => (label ? `${label} ` : '') + '·'.repeat(n);
        showBubble(pet.actor.get_parent(), pet.actor, pet.anchorPoint(), text(3), 140000, this._heard ? `«${this._heard}»` : null);
        let n = 1;
        setBubbleText(text(1));
        this._dotsId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 350, () => {
            n = n % 3 + 1;
            setBubbleText(text(n));
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopThinking() {
        if (this._dotsId)
            GLib.source_remove(this._dotsId);
        this._dotsId = 0;
    }

    _done(out, text, req = {}) {
        const held = this._held ?? null;
        this._held = null;
        this._stopThinking();
        this._closeConfirm();
        this._busy = false;
        this._wakeResume();
        for (const p of [req.image_path, req.audio_path])
            if (p)
                GLib.unlink(p);
        if (!this._host.pet())
            return;
        const heard = out?.heard ?? this._heard;
        if (!out?.ok) {
            dbg(`ask error=${out?.error} ${out?.detail ?? ''}`);
            this._answer(errorReply(out?.error, this._host.settings.ai), 'sleepy', heard ? `«${heard}»` : null);
            return;
        }
        // always logged (journalctl --user -b | grep desk-pet): which tools the agent used
        const used = (out.actions ?? []).map(a => `${a.name}${Object.keys(a.args ?? {}).length ? JSON.stringify(a.args).slice(0, 160) : ''}`);
        console.log(`desk-pet: answer via ${out.model}${heard ? ' (voice)' : ''}, ${Date.now() - this._sentAt} ms, tools: ${used.join(', ') || 'none'}`);
        dbg(`question: ${text ?? heard ?? ''}`);
        this._recent(out.actions ?? []);
        const notes = out.say ? [] : (out.actions ?? []).map(a => String(a.result ?? '')).filter(r => r && r.length < 120);
        const quick = this._quickDone; // he did it himself as soon as the words were known
        this._quickDone = null;
        if (quick) {
            this._quickAnswer({...quick, say: [quick.say, held].filter(Boolean).join('\n')}, heard, `«${heard}»`);
            return;
        }
        const say = [out.say, ...notes, held].filter(Boolean).join('\n') || tr('Готово', 'Done', "Tayyor");
        this._remember(text ?? heard ?? tr('(голосовое сообщение)', '(voice message)', "(ovozli xabar)"), say);
        this._answer(say, out.failed ? 'sleepy' : 'happy', text === null && heard ? `«${heard}»` : null);
        if (this._deferred?.hide)
            this._after('hide_pet');
        if (this._deferred?.lock)
            this._after('lock_screen');
    }

    _answer(text, frame, quote = null) {
        const pet = this._host.pet();
        if (!pet)
            return;
        const ms = bubbleMs(text);
        pet.setFrame(frame, 1500);
        pet.hop();
        showBubble(pet.actor.get_parent(), pet.actor, pet.anchorPoint(), text, ms, quote);
        release(ms + 600);
    }

    _say(text, frame, ms) {
        const pet = this._host.pet();
        if (!pet)
            return;
        pet.setFrame(frame, 1500);
        showBubble(pet.actor.get_parent(), pet.actor, pet.anchorPoint(), text, ms);
    }

    // ---------- actions: returns an error text, {say} or null; tell(text, ok) gets results that take a moment ----------
    _run(a, tell = (t, ok) => this._later(t, ok)) {
        const g = a.args;
        try {
            switch (a.name) {
            case 'open_app':
                return openApp(g.name) ? null : tr(`Не нашёл приложение «${g.name}»`, `No app called “${g.name}”`, `«${g.name}» degan ilova topilmadi`);
            case 'open_url':
                openUri(g.url);
                return null;
            case 'web_search':
                openUri(`https://www.google.com/search?q=${encodeURIComponent(g.query)}`);
                return null;
            case 'set_reminder':
                this.addReminder(g.minutes * 60, g.text, g.alarm);
                return null;
            case 'timer':
                this.addReminder(g.seconds, tr(`Таймер: ${fmtSeconds(g.seconds)} прошло!`, `Timer: ${fmtSeconds(g.seconds)} are up!`, `Taymer: ${fmtSeconds(g.seconds)} o'tdi!`), true);
                return null;
            case 'cancel_reminders':
                if (!this._host.settings.reminders?.length)
                    return {say: tr('Напоминаний и так нет', 'There are no reminders', "Eslatmalar baribir yo'q")};
                this._host.settings.reminders = [];
                this._host.save();
                this._scheduleReminders();
                return null;
            case 'volume': {
                const sink = '@DEFAULT_AUDIO_SINK@';
                if (g.action === 'mute' || g.action === 'unmute')
                    spawn(['wpctl', 'set-mute', sink, g.action === 'mute' ? '1' : '0']);
                else
                    spawn(['wpctl', 'set-volume', '-l', '1.0', sink,
                        g.action === 'set' ? `${g.percent}%` : g.action === 'up' ? '10%+' : '10%-']);
                return null;
            }
            case 'do_not_disturb':
                new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'}).set_boolean('show-banners', !g.on);
                return null;
            case 'brightness': {
                const sc = Main.brightnessManager?.globalScale;
                if (!sc)
                    return tr('Яркость этого экрана я менять не умею', 'I cannot change the brightness of this screen', "Bu ekranning yorqinligini o'zgartira olmayman");
                // the shell's own step is 5%: hardly visible, so "brighter"/"darker" move by 20%
                const v = g.action === 'set' ? g.percent / 100 : sc.value + (g.action === 'up' ? 0.2 : -0.2);
                sc.value = Math.min(1, Math.max(0.05, v));
                console.log(`desk-pet: brightness ${Math.round(v * 100)}%`);
                return null;
            }
            case 'wifi':
                spawn(['nmcli', 'radio', 'wifi', g.on ? 'on' : 'off']);
                return null;
            case 'bluetooth':
                if (g.on)
                    spawnChain([['rfkill', 'unblock', 'bluetooth'], ['bluetoothctl', 'power', 'on']]);
                else
                    spawn(['bluetoothctl', 'power', 'off']);
                return null;
            case 'power':
                return this._power(g);
            case 'open_folder':
                openUri(folderUri(g.folder));
                return null;
            case 'find_file':
                this._findFile(g, null, tell);
                return null;
            case 'play_music':
                this._playMusic(g, tell);
                return null;
            case 'audio_output':
                runLines(['python3', '-I', `${this._dir}/desk_pet_audio.py`, lang(), g.device], 10, lines =>
                    tell(lines.slice(1).join('\n') || tr('Не получилось переключить звук', 'Could not switch the sound', "Ovozni almashtira olmadim"), lines[0] === 'ok'));
                return null;
            case 'look_at_screen':
                return null;
            case 'lock_screen':
            case 'hide_pet':
                return null; // done after the answer is shown
            default: {
                const r = this._deeds.run(a, tell);
                return r === undefined ? this._host.petAction?.(a) ?? null : r;
            }
            }
        } catch (e) {
            console.warn(`desk-pet: action ${a.name} failed: ${e.message}`);
            return tr('Не получилось, извини', 'That did not work, sorry', "Bo'lmadi, kechirasan");
        }
        return null;
    }

    // ---------- power: now (with the system dialog) or after a delay ----------
    _power(g) {
        if (this._powerId)
            GLib.source_remove(this._powerId);
        this._powerId = 0;
        if (g.action === 'cancel')
            return null;
        const go = () => {
            const s = this._host.settings;
            if (g.action === 'suspend') {
                Main.notify(s.name, tr('Усыпляю компьютер', 'Putting the computer to sleep', "Kompyuterni uyqu rejimiga o'tkazyapman"));
                GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2000, () => {
                    spawn(POWER_CMD.suspend);
                    return GLib.SOURCE_REMOVE;
                });
            } else {
                spawn(POWER_CMD[g.action]);
            }
        };
        if (!g.minutes) {
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
                go();
                return GLib.SOURCE_REMOVE;
            });
            return null;
        }
        this._powerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, g.minutes * 60, () => {
            this._powerId = 0;
            go();
            return GLib.SOURCE_REMOVE;
        });
        return null;
    }

    // ---------- music: find the item, then Spotify plays it (MPRIS OpenUri) ----------
    _playMusic(g, tell) {
        const fail = () => tell(tr('Spotify не отзывается', 'Spotify does not answer', "Spotify javob bermayapti"), false);
        if (!findApp('Spotify', true)) {
            tell(tr('Для музыки мне нужен Spotify, а его здесь нет', 'I play music with Spotify, and it is not installed', "Musiqa uchun menga Spotify kerak, u esa bu yerda yo'q"), false);
            return;
        }
        this._runHelper(['--music', g.kind, g.query], '', out => {
            console.log(`desk-pet: music «${g.query}» -> ${JSON.stringify(out)}`);
            if (out?.ok) {
                withSpotify(() => {
                    mprisOpen(out.uri);
                    tell(tr(`Включаю: ${out.title ?? g.query}`, `Playing: ${out.title ?? g.query}`, `Qo'yyapman: ${out.title ?? g.query}`), true);
                }, fail);
                return;
            }
            // no exact link: Spotify's own search, then the first song there gets a double click
            Gio.AppInfo.launch_default_for_uri(`spotify:search:${encodeURIComponent(g.query)}`, global.create_app_launch_context(0, -1));
            withSpotify(() => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2500, () => {
                this._playFirstSong(g, tell);
                return GLib.SOURCE_REMOVE;
            }), fail);
        });
    }

    async _playFirstSong(g, tell) {
        const fail = why => {
            console.log(`desk-pet: music autoplay skipped: ${why}`);
            tell(tr('Открыл поиск в Spotify.\nНажми ▶ на нужном', 'Opened the Spotify search.\nPress ▶ on the right one', "Spotify'da qidiruvni ochdim.\nKeraklisida ▶ ni bos"), false);
        };
        const w = findAppWindow(/spotify/i);
        if (!w)
            return fail('no Spotify window');
        Main.activateWindow(w);
        hideBubble(false);
        await new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => r() ?? GLib.SOURCE_REMOVE));
        const rect = w.get_frame_rect();
        const path = await this._captureArea(rect, `${RUN_DIR}/spotify.png`);
        if (!path)
            return fail('no screenshot');
        const what = `the Spotify search results for "${g.query}": the title text of the first song in the "Songs" list ` +
            '(if there is no Songs list, the title of the top result card)';
        this._runHelper(['--locate'], JSON.stringify({image_path: path, what}), pt => {
            GLib.unlink(path);
            if (!pt?.ok)
                return fail(`not located (${pt?.error ?? '?'} ${pt?.detail ?? ''})`);
            if (global.display.focus_window !== w)
                return fail('Spotify lost focus');
            clickAt(rect.x + pt.x / 1000 * rect.width, rect.y + pt.y / 1000 * rect.height);
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1800, () => {
                runLines(['playerctl', '-p', 'spotify', 'metadata', '--format', '{{status}}\t{{artist}} — {{title}}'], 5, lines => {
                    const [status, song] = (lines[0] ?? '').split('\t');
                    console.log(`desk-pet: music autoplay -> ${status} ${song ?? ''}`);
                    if (status === 'Playing')
                        tell(tr(`Играет: ${song}`, `Now playing: ${song}`, `Hozir chalinyapti: ${song}`), true);
                    else
                        fail('not playing after the click');
                });
                return GLib.SOURCE_REMOVE;
            });
        });
    }

    async _captureArea(r, file) {
        try {
            GLib.mkdir_with_parents(RUN_DIR, 0o700);
            const stream = Gio.File.new_for_path(file).replace(null, false, Gio.FileCreateFlags.PRIVATE, null);
            await new Shell.Screenshot().screenshot_area(r.x, r.y, r.width, r.height, stream);
            stream.close(null);
            return file;
        } catch (e) {
            console.warn(`desk-pet: screenshot failed: ${e.message}`);
            return null;
        }
    }

    // ---------- find a file or folder: localsearch (GNOME's index), then a plain name search ----------
    _findFile(g, reply, tell = null) {
        const flag = {folder: '--folders', document: '--documents', image: '--images', video: '--videos', audio: '--audio'}[g.kind] ?? '--files';
        const home = GLib.get_home_dir();
        const byName = () => {
            const type = g.kind === 'folder' ? ['-type', 'd'] : [];
            runLines(['find', home, '-maxdepth', '7', '-not', '-path', '*/.*', '-not', '-path', '*/__pycache__/*',
                '-not', '-path', '*/node_modules/*', ...type, '-iname', `*${g.query}*`], 10, more => {
                this._showFound(sortFound(more.filter(usefulPath), g.query).slice(0, 8), g, reply, tell);
            });
        };
        const index = g.kind === 'folder' ? ['--folders'] : g.kind === 'any' ? [] : [flag];
        runLines(['localsearch', 'search', ...index, '-l', '10', g.query], 8, lines => {
            const found = lines.filter(l => l.startsWith('file://')).map(l => Gio.File.new_for_uri(l).get_path()).filter(usefulPath);
            if (found.length)
                this._showFound(sortFound(found, g.query), g, reply, tell);
            else
                byName();
        });
    }

    // open the best match: a folder itself, a file selected in its folder
    _showFound(paths, g, reply, tell) {
        const tilde = p => p.replace(GLib.get_home_dir(), '~');
        if (!paths.length) {
            if (reply)
                reply(tr(`Ничего не нашлось по «${g.query}». Можно поискать по-другому через run_command (find).`, `Nothing found for “${g.query}”. Try another way with run_command (find).`, `«${g.query}» bo'yicha hech narsa topilmadi. run_command (find) orqali boshqacha qidirib ko'rsa bo'ladi.`));
            else
                tell(tr(`Не нашёл «${g.query}»`, `No “${g.query}” found`, `«${g.query}» topilmadi`), false);
            return;
        }
        const best = paths[0];
        const isDir = GLib.file_test(best, GLib.FileTest.IS_DIR);
        if (isDir)
            openUri(Gio.File.new_for_path(best).get_uri());
        else
            showInFiles(best);
        const list = paths.slice(0, 8).map(tilde).join('\n');
        if (reply) {
            reply(tr(`${isDir ? 'Открыл папку' : 'Открыл папку с файлом'} ${tilde(best)}. Все совпадения:\n${list}`,
                `${isDir ? 'Opened the folder' : 'Opened the folder of'} ${tilde(best)}. All matches:\n${list}`, `${isDir ? 'Papkani ochdim:' : 'Fayl turgan papkani ochdim:'} ${tilde(best)}. Barcha mosliklar:\n${list}`));
            return;
        }
        const names = paths.slice(0, 3).map(p => GLib.path_get_basename(p));
        const more = paths.length > 3 ? tr(`\n…и ещё ${paths.length - 3}`, `\n…and ${paths.length - 3} more`, `\n…yana ${paths.length - 3} ta`) : '';
        tell(tr('Нашёл:', 'Found:', "Topdim:") + `\n${names.join('\n')}${more}`, true);
    }

    // ---------- reminders (kept in settings, survive a re-login) ----------
    addReminder(seconds, text, alarm = false) {
        const s = this._host.settings;
        s.reminders = [...(Array.isArray(s.reminders) ? s.reminders : []), {at: Date.now() + seconds * 1000, text, ...alarm && {alarm: true}}];
        this._host.save();
        this._scheduleReminders();
    }

    _scheduleReminders() {
        if (this._remId)
            GLib.source_remove(this._remId);
        this._remId = 0;
        const list = this._host.settings.reminders;
        if (!Array.isArray(list) || !list.length)
            return;
        const next = Math.min(...list.map(r => r.at).filter(Number.isFinite));
        if (!Number.isFinite(next))
            return;
        const ms = Math.max(1000, Math.min(next - Date.now(), 3600000));
        this._remId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._remId = 0;
            this._fireReminders();
            return GLib.SOURCE_REMOVE;
        });
    }

    _fireReminders() {
        const s = this._host.settings;
        const {due, rest} = splitReminders(s.reminders, Date.now());
        if (due.length) {
            s.reminders = rest;
            this._host.save();
            const text = due.map(r => r.text).join('\n');
            Main.notify(s.name, text);
            if (due.some(r => r.alarm))
                ring();
            const pet = this._host.pet();
            if (pet) {
                pet.hop();
                peekOrLocal(this._host.ctx(), text, 'boo');
            }
        }
        this._scheduleReminders();
    }

    pendingText() {
        const list = this._host.settings.reminders;
        if (!Array.isArray(list) || !list.length)
            return '';
        const now = Date.now();
        return list.map(r => `«${r.text}» через ${fmtMinutes(Math.max(1, Math.round((r.at - now) / 60000)))}`).join('; ');
    }

    // ---------- context the model may use (no names, no message text) ----------
    _context() {
        const d = new Date();
        const ctx = {
            'Сейчас': `${WEEKDAYS[d.getDay()]}, ${d.toLocaleDateString('ru-RU')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
            ...this._host.context(),
        };
        const rem = this.pendingText();
        if (rem)
            ctx['Напоминания'] = rem;
        const done = (this._done10 ?? []).filter(x => Date.now() - x.at < 600000).map(x => x.text);
        if (done.length)
            ctx['Что ты недавно сделал (для «закрой его», «ещё раз»)'] = done.join('; ');
        return ctx;
    }

    // ---------- key: save from the clipboard, then ask the service whether it works ----------
    // onDone(text, ok) gets what the pet should say
    pasteKey(onDone) {
        St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD, (c, text) => {
            const key = (text ?? '').trim();
            if (!looksLikeKey(key)) {
                dbg(`key rejected: length ${key.length}`);
                onDone(keyProblem(key), false);
                return;
            }
            // a key without a known beginning belongs to the chosen service
            const found = serviceOfKey(key), now = this._host.settings.ai;
            const ai = found === 'gemini' && !key.startsWith('AIza') && now !== 'ollama' || now === 'custom' ? now : found;
            const path = keyPath(ai);
            try {
                GLib.mkdir_with_parents(GLib.path_get_dirname(path), 0o700);
                GLib.file_set_contents_full(path, `${key}\n`, GLib.FileSetContentsFlags.CONSISTENT, 0o600);
            } catch (e) {
                console.warn(`desk-pet: cannot save key: ${e.message}`);
                onDone(tr('Не смог сохранить ключ', 'Could not save the key', "Kalitni saqlay olmadim"), false);
                return;
            }
            onDone(tr('Проверяю ключ…', 'Checking the key…', "Kalitni tekshiryapman…"), null);
            this._host.change({ai});
            this._runHelper(['--check', ai], '', out => {
                dbg(`key check: ${JSON.stringify(out)}`);
                if (out?.ok) {
                    St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, '');
                    onDone(tr(`Ключ ${serviceName(ai)} работает! Щёлкни по мне и спрашивай`, `The ${serviceName(ai)} key works! Click me and ask`, `${serviceName(ai)} kaliti ishlayapti! Ustimga bos va so'rayver`), true);
                } else if (out?.error === 'badkey') {
                    GLib.unlink(path);
                    onDone(tr(`${serviceName(ai)} не принял этот ключ.\nСкопируй его ещё раз целиком`, `${serviceName(ai)} did not accept this key.\nCopy the whole key again`, `${serviceName(ai)} bu kalitni qabul qilmadi.\nUni yana bir bor to'liq nusxala`), false);
                } else {
                    onDone(tr('Ключ сохранил, но: ', 'The key is saved, but: ', "Kalitni saqladim, lekin: ") + errorReply(out?.error, ai), false);
                }
            });
        });
    }

    // run desk_pet_ask.py with args, feed input, cb(parsed JSON or {ok:false, error:'net'})
    _runHelper(args, input, cb) {
        const cancel = new Gio.Cancellable();
        const killId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, ASK_TIMEOUT_S, () => {
            cancel.cancel();
            return GLib.SOURCE_REMOVE;
        });
        let proc;
        try {
            proc = Gio.Subprocess.new(['python3', '-I', `${this._dir}/desk_pet_ask.py`, ...args],
                Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        } catch (e) {
            GLib.source_remove(killId);
            cb({ok: false, error: 'http'});
            return;
        }
        this._proc = proc;
        proc.communicate_utf8_async(input, cancel, (p, res) => {
            GLib.source_remove(killId);
            let out = {ok: false, error: 'net'};
            try {
                const [, stdout] = p.communicate_utf8_finish(res);
                out = JSON.parse(stdout);
            } catch (e) {
                if (cancel.is_cancelled())
                    p.force_exit();
                dbg(`helper failed: ${e.message}`);
            }
            if (this._proc === p)
                this._proc = null;
            cb(out);
        });
    }

    destroy() {
        if (this._rec) {
            if (this._rec.timer)
                GLib.source_remove(this._rec.timer);
            this._rec.proc.force_exit();
            this._rec = null;
        }
        if (this._powerId)
            GLib.source_remove(this._powerId);
        this._powerId = 0;
        this._deeds.destroy();
        this._wakeOn = false;
        this._stopWake();
        this._closeBox(false);
        this._closeConfirm();
        this._session?.cancel();
        this._session = null;
        this._pilot?.destroy(); // the Esc grab and the mouse watch go with him
        this._pilot = null;
        this._stopThinking();
        this._proc?.force_exit();
        this._proc = null;
        if (this._remId)
            GLib.source_remove(this._remId);
        this._remId = 0;
    }
}

function spawn(argv) {
    Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE);
}

function spawnChain(cmds) {
    if (!cmds.length)
        return;
    const p = Gio.Subprocess.new(cmds[0], Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE);
    p.wait_async(null, () => spawnChain(cmds.slice(1)));
}

// run argv, cb(stdout lines) — gives up after timeoutS
function runLines(argv, timeoutS, cb) {
    const cancel = new Gio.Cancellable();
    const id = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, timeoutS, () => {
        cancel.cancel();
        return GLib.SOURCE_REMOVE;
    });
    let proc;
    try {
        proc = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
    } catch (e) {
        GLib.source_remove(id);
        cb([]);
        return;
    }
    proc.communicate_utf8_async(null, cancel, (p, res) => {
        let out = '';
        try {
            [, out] = p.communicate_utf8_finish(res);
            GLib.source_remove(id);
        } catch (e) {
            p.force_exit();
        }
        cb((out ?? '').split('\n').map(l => l.trim()).filter(Boolean));
    });
}

// skip caches and build junk in search results
function usefulPath(p) {
    return !!p && !/\/(\.[^/]+|__pycache__|node_modules|\.cache)\//.test(p) && !p.endsWith('.pyc');
}

// best match first: exact name, then name starts with the query, then shorter paths
function sortFound(paths, query) {
    const q = query.toLowerCase();
    const rank = p => {
        const base = GLib.path_get_basename(p).toLowerCase();
        const stem = base.replace(/\.[^.]+$/, '');
        return (stem === q || base === q ? 0 : base.startsWith(q) ? 1 : 2) * 1000 + p.split('/').length;
    };
    return [...new Set(paths)].sort((a, b) => rank(a) - rank(b));
}

const SPOTIFY_BUS = 'org.mpris.MediaPlayer2.spotify';

// run cb once Spotify's MPRIS service is there; start Spotify if it is not running -> is there Spotify at all
function withSpotify(cb, fail = () => {}) {
    if (!findApp('Spotify', true))
        return false;
    let started = false, done = false, id = 0;
    const giveUp = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 25, () => {
        done = true;
        Gio.bus_unwatch_name(id);
        fail();
        return GLib.SOURCE_REMOVE;
    });
    id = Gio.bus_watch_name(Gio.BusType.SESSION, SPOTIFY_BUS, Gio.BusNameWatcherFlags.NONE, () => {
        if (done)
            return;
        done = true;
        GLib.source_remove(giveUp);
        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            Gio.bus_unwatch_name(id);
            return GLib.SOURCE_REMOVE;
        });
        // a freshly started Spotify needs a moment before it accepts what to play
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, started ? 3000 : 0, () => {
            cb();
            return GLib.SOURCE_REMOVE;
        });
    }, () => {
        if (!started && !done) {
            started = true;
            openApp('Spotify');
        }
    });
    return true;
}

function mprisOpen(uri) {
    Gio.DBus.session.call(SPOTIFY_BUS, '/org/mpris/MediaPlayer2', 'org.mpris.MediaPlayer2.Player', 'OpenUri',
        new GLib.Variant('(s)', [uri]), null, Gio.DBusCallFlags.NONE, 5000, null, (c, res) => {
            try {
                c.call_finish(res);
            } catch (e) {
                console.warn(`desk-pet: Spotify OpenUri failed (${e.message}), opening the link instead`);
                Gio.AppInfo.launch_default_for_uri(uri, null);
            }
        });
}

function folderUri(folder) {
    if (folder === 'trash')
        return 'trash:///';
    const dirs = {
        downloads: GLib.UserDirectory.DIRECTORY_DOWNLOAD, documents: GLib.UserDirectory.DIRECTORY_DOCUMENTS,
        desktop: GLib.UserDirectory.DIRECTORY_DESKTOP, pictures: GLib.UserDirectory.DIRECTORY_PICTURES,
        music: GLib.UserDirectory.DIRECTORY_MUSIC, videos: GLib.UserDirectory.DIRECTORY_VIDEOS,
    };
    const path = folder in dirs ? GLib.get_user_special_dir(dirs[folder]) : null;
    return Gio.File.new_for_path(path ?? GLib.get_home_dir()).get_uri();
}

// certain: only an app that is really called so ("open X" without asking Gemini)
function findApp(name, certain = false) {
    const sys = Shell.AppSystem.get_default();
    const want = name.toLowerCase();
    const names = i => [i.get_name(), i.get_display_name?.(), i.get_string?.('Name')].map(n => (n ?? '').toLowerCase());
    const shown = sys.get_installed().filter(i => i.should_show());
    const exact = shown.find(i => names(i).includes(want)) ??
        shown.find(i => names(i).some(n => n.split(/[\s-]+/).includes(want)) || i.get_id().toLowerCase().split(/[.\-_]/).includes(want));
    if (exact || certain)
        return exact ? sys.lookup_app(exact.get_id()) : null;
    for (const group of Shell.AppSystem.search(name) ?? []) {
        for (const id of group) {
            const app = sys.lookup_app(id);
            if (app)
                return app;
        }
    }
    const info = shown.find(i => [...names(i), i.get_id().toLowerCase()].some(n => n.includes(want)));
    return info ? sys.lookup_app(info.get_id()) : null;
}

function openApp(name) {
    const app = findApp(name);
    if (app)
        bringUp(app);
    return !!app;
}

function openBrowser() {
    const info = Gio.AppInfo.get_default_for_uri_scheme('https');
    const app = info ? Shell.AppSystem.get_default().lookup_app(info.get_id()) : null;
    if (app)
        bringUp(app);
    return !!app;
}

// show the app in front: its window if it has one; started again if it is running without
// a window (Telegram in the tray) - a single-instance app then shows its window
function bringUp(app) {
    const wins = app.get_windows();
    if (wins.length) {
        Main.activateWindow(wins[0]);
        return;
    }
    if (app.state === Shell.AppState.RUNNING)
        app.open_new_window(-1);
    else
        app.activate();
}

// a link opens in the browser's existing window, often behind others: bring it up when it changes
function openUri(uri) {
    Gio.AppInfo.launch_default_for_uri(uri, global.create_app_launch_context(global.get_current_time(), -1));
    let info = null;
    try {
        info = uri.startsWith('file:') ? Gio.File.new_for_uri(uri).query_default_handler(null)
            : Gio.AppInfo.get_default_for_uri_scheme(uri.split(':')[0]);
    } catch (e) {}
    const app = info ? Shell.AppSystem.get_default().lookup_app(info.get_id()) : null;
    if (!app)
        return;
    let tries = 0;
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 700, () => {
        // the newest window of the app is the one that just opened (or got the new tab)
        const w = app.get_windows().sort((a, b) => b.get_user_time() - a.get_user_time())[0];
        if (w) {
            Main.activateWindow(w);
            return GLib.SOURCE_REMOVE;
        }
        return ++tries < 10 ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE;
    });
}
