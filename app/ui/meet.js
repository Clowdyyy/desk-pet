// The first meeting on Windows and macOS: the flight in and the cards above him. The words are in shared/meeting.js.
import {KEY_URL, LOOK_KEY, cleanName, randomLook} from './shared/options.js';
import {STEPS, words} from './shared/meeting.js';
import {call, log} from './bridge.js';
import {W, H} from './ghost.js';
import {buttons, cardKind, close, el, show} from './card.js';

const SILENT_MS = 60000;

export class Meeting {
    // on: {s, change({..}), say(text, o), keys(), pasteKey(tell), train(), stopTraining(), listening(), home()}
    constructor(ghost, on) {
        this._ghost = ghost;
        this._on = on;
        this._at = null;
    }

    get isOpen() {
        return !!this._at;
    }

    get lesson() {
        return this._at === 'lesson';
    }

    get typing() {
        return this._at === 'name' && this._keys;
    }

    // a click on him or a call by name: at the last card it is what the card asks for, before that it is too early
    interrupt() {
        if (this._at === 'tips')
            this.close();
        return !this._at;
    }

    // where a new one waits: beyond the left edge of his monitor
    away() {
        const g = this._ghost, m = g.screen(...g.home());
        return [m.x - g.size * m.scale, m.y + m.h * 0.25];
    }

    start() {
        const g = this._ghost;
        if (this._at)
            return;
        this._at = 'fly';
        close();
        log('meeting starts');
        g.sparkle = true;
        const m = g.screen(...g.home()), at = (x, y) => [m.x + m.w * x, m.y + m.h * y], still = fn => () => this._at === 'fly' && fn();
        g.later('late', 9000, still(() => this._show('hi'))); // somebody caught him on the way
        g.fly(...at(0.72, 0.3), still(() => g.fly(...at(0.5, 0.6), still(() => {
            g.sparkle = false;
            g.spin(2);
            g.later('hi', 850, still(() => {
                g.frame('boo', 1400);
                g.hop();
                this._show('hi');
            }));
        }), true)), true);
    }

    // note: what came of the last press, instead of the usual line
    async _show(step, note = '') {
        const g = this._ghost, {s} = this._on;
        g.later('late');
        this._at = step;
        const has = step === 'mind' ? ['ollama', 'custom'].includes(s.ai) || await call('key_has', {ai: s.ai}) : s.wake;
        if (this._at !== step)
            return;
        log(`meeting ${step}${note ? ` ${note.replace(/\n/g, ' | ')}` : ''}`);
        const w = words(step, {name: s.name, has}), n = STEPS.indexOf(step) + 1, top = el('div', 'top');
        top.append(el('p', '', w.title));
        if (n)
            top.append(el('span', 'dim', `${n}/${STEPS.length}`));
        if (step !== 'hi' && step !== 'tips') {
            const x = el('button', 'close', '×');
            x.onclick = e => {
                e.stopPropagation();
                this._putOff();
            };
            top.append(x);
        }
        show(g, 'meet', [top, (note || w.text) && el('p', 'small', note || w.text), step === 'name' && this._nameInput(s.name),
            buttons(...['no', 'more', 'yes'].filter(k => w[k]).map(k => [w[k], () => this._press(step, k), k === 'yes']))],
        {closed: () => {
            if (this._keys)
                call('keyboard', {on: false});
            this._keys = false;
        }});
        const spot = e => { // for the robots that try him on real computers
            const b = e.getBoundingClientRect(), m = g.screen();
            return [g.x + (b.x + b.width / 2 - W / 2) * m.scale, g.y + (b.y + b.height / 2 - H / 2) * m.scale].map(Math.round).join();
        };
        log(`meeting card ${step} ${spot(document.querySelector('#card .btn.main'))}${step === 'name' ? ` ${spot(this._input)}` : ''}`);
    }

    // a click on the line brings the keyboard: nobody's typing is interrupted
    _nameInput(name) {
        const input = this._input = el('input', 'name');
        Object.assign(input, {placeholder: name, maxLength: 24, spellcheck: false});
        for (const a of ['autocomplete', 'autocorrect', 'autocapitalize'])
            input.setAttribute(a, 'off');
        input.onpointerdown = e => {
            if (this._keys)
                return;
            e.preventDefault();
            this._keys = true;
            this._on.keys().then(() => setTimeout(() => input.focus(), 30));
        };
        input.onkeydown = e => {
            if (e.key === 'Enter' && !e.isComposing)
                this._press('name', 'yes');
            if (e.key === 'Escape') {
                input.blur();
                this._keys = false;
                call('keyboard', {on: false});
            }
        };
        return input;
    }

    async _press(step, kind) {
        const g = this._ghost, {s} = this._on;
        if (this._at !== step)
            return;
        log(`meeting press ${step} ${kind}`);
        switch (`${step} ${kind}`) {
        case 'hi no':
            return this._putOff();
        case 'name yes': {
            const name = cleanName(this._input.value.trim());
            if (name && name !== s.name) {
                this._on.change({name});
                g.frame('happy', 1500);
                g.hop();
            }
            break;
        }
        case 'look more':
            this._before ??= Object.fromEntries(Object.values(LOOK_KEY).map(k => [k, s[k]]));
            return void this._on.change(randomLook());
        case 'look no':
            return void (this._before && this._on.change(this._before));
        case 'mind more':
            return call('open_web', {url: KEY_URL.gemini}).catch(() => this._show('mind', KEY_URL.gemini));
        case 'mind yes':
            if (['ollama', 'custom'].includes(s.ai) || await call('key_has', {ai: s.ai}))
                break;
            return this._on.pasteKey((text, o) => this._at === 'mind' ? (g.frame(o.frame, 1500), this._show('mind', text)) : this._on.say(text, o));
        case 'voice yes':
            return this._lesson();
        case 'tips yes':
            g.frame('happy', 1500);
            return this.close();
        }
        if (this._at === step)
            this._show(STEPS[STEPS.indexOf(step) + 1] ?? 'tips');
    }

    // first the model comes from the internet, then he listens; everything is said in the usual cards
    _lesson() {
        this._at = 'lesson';
        close();
        if (this._on.s.wake && this._on.listening())
            this._on.train();
        else
            this._on.change({wake: true});
    }

    // news about the voice -> true: it was meant for the lesson. ready: he listens now; over: learned, or it did not work
    voice(what) {
        if (this._at !== 'lesson')
            return false;
        if (what === 'ready')
            this._on.train();
        this._ghost.later('lesson-end', what === 'over' ? 4500 : SILENT_MS, () => {
            this._on.stopTraining();
            this._show('tips');
        });
        return true;
    }

    _putOff() {
        this.close();
        this._on.say(words('later').title, {ms: 6000});
    }

    // at any moment; he flies home
    close() {
        if (!this._at)
            return;
        const was = this._at, g = this._ghost;
        this._at = this._before = null;
        ['late', 'hi', 'lesson-end'].forEach(t => g.later(t));
        g.sparkle = false;
        if (was === 'lesson')
            this._on.stopTraining();
        if (cardKind() === 'meet')
            close();
        this._on.home(was === 'tips' ? 400 : 6300);
        log('meeting over');
    }
}
