// The play area: the same pet as in the program, dressed and answered by its real quick commands.
// A click pokes him, a drag carries him around the stage (pointer events, so touch too), chips and the box talk to him.
// The sprite wears the looks; his glow and size are put on #toy, as the program puts them on its window.
import {quickCommand, quickSay} from '../pet/quick.js';
import {setLang, tr} from '../pet/i18n.js';
import {glowColor} from '../pet/sprites.js';
import {SIZE_PX} from '../pet/options.js';
import {paint, sprite, loop} from './draw.js';
import {TEXTS, CHIPS} from './texts.js';
import {answer} from './playlogic.js';

const MAX = 300; // longer text is cut before it reaches quickCommand
const STEP = 4;  // px a pointer must move before a press counts as a drag
const ON_TOY = ['glow', 'size']; // look parts the sprite does not draw

// the glow as #toy's drop shadow, the same as the stylesheet's for blue (0x9ccbff)
const shadow = c => `drop-shadow(0 0 16px rgba(${c >> 16 & 255}, ${c >> 8 & 255}, ${c & 255}, .95))`;

export function start(root, lang) {
    const t = key => TEXTS[key]?.[lang] ?? '';
    const $ = s => root.querySelector(s);
    const stage = $('#stage'), toy = $('#toy'), cv = toy.querySelector('canvas'), bubble = $('#toysay'), input = $('#toyin');
    bubble.setAttribute('aria-live', 'polite');

    // the pet: one loop bobs him and blinks; every change is painted at once too (with reduced motion the loop draws only once)
    let look = {}, frame = 'idle', extra = {}, open = null, shut = null, back = 0;
    const pose = (f = frame) => {
        frame = f;
        open = sprite(look, frame, extra);
        shut = frame === 'idle' ? sprite(look, 'blink', extra) : open;
        paint(cv, look, frame, extra);
    };
    pose();
    loop(cv, (g, ms) => {
        cv.style.transform = `translateY(${Math.sin(ms / 500) * 3}px)`;
        g.drawImage(ms % 2600 > 2460 ? shut : open, 0, 0);
    });
    const say = text => { bubble.textContent = text; };
    // a happy face for a moment, then idle again
    const glad = text => {
        clearTimeout(back);
        pose('happy');
        say(text);
        back = setTimeout(() => pose('idle'), 1200);
    };

    const ask = (text, reset = false) => {
        setLang(lang);
        const a = answer(quickCommand(String(text).slice(0, MAX)), tr, (kind, arg) => quickSay(kind, {arg}));
        if (reset) {
            look = {};
            extra = {};
            body = {glow: 'blue', size: 'normal'};
        }
        for (const {part, value} of a.looks)
            ON_TOY.includes(part) ? body = {...body, [part]: value} : look = {...look, [part]: value};
        dress();
        if (a.headphones)
            extra = {headphones: true};
        if (a.frame)
            return glad(a.say);
        clearTimeout(back);
        pose('idle');
        say(a.say);
    };

    // the chips; the last one takes everything off, so he is back in his default look
    const chips = CHIPS[lang] ?? [];
    $('#chips').append(...chips.map((text, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = text;
        b.addEventListener('click', () => ask(text, i === chips.length - 1));
        return b;
    }));

    const send = () => {
        const text = input.value.slice(0, MAX);
        input.value = '';
        input.focus();
        if (text.trim())
            ask(text);
    };
    $('#toygo').addEventListener('click', send);
    input.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.isComposing)
            send();
    });

    // dragging inside the stage; a press that does not move is a poke
    toy.style.touchAction = 'none';
    const clamp = (v, hi) => Math.max(0, Math.min(v, Math.max(0, hi)));
    const place = (left, top) => {
        toy.style.left = `${clamp(left, stage.clientWidth - toy.offsetWidth)}px`;
        toy.style.top = `${clamp(top, stage.clientHeight - toy.offsetHeight)}px`;
    };
    let grab = null;
    toy.addEventListener('pointerdown', e => {
        if (grab || e.button !== 0)
            return;
        e.preventDefault();
        grab = {id: e.pointerId, x: e.clientX, y: e.clientY, left: toy.offsetLeft, top: toy.offsetTop, moved: false};
        toy.setPointerCapture(e.pointerId);
        toy.style.cursor = 'grabbing';
    });
    toy.addEventListener('pointermove', e => {
        if (grab?.id !== e.pointerId)
            return;
        const dx = e.clientX - grab.x, dy = e.clientY - grab.y;
        if (grab.moved || Math.hypot(dx, dy) >= STEP) {
            grab.moved = true;
            place(grab.left + dx, grab.top + dy);
        }
    });
    const drop = e => {
        if (grab?.id !== e.pointerId)
            return;
        const poke = !grab.moved && e.type === 'pointerup';
        grab = null;
        toy.style.cursor = '';
        if (poke)
            glad(t('play.poke'));
    };
    toy.addEventListener('pointerup', drop);
    toy.addEventListener('pointercancel', drop);
    // glow and size: the stylesheet's 144 px is the program's normal size; a new size keeps his middle where it was
    const normal = toy.offsetWidth || 144;
    let body = {glow: 'blue', size: 'normal'};
    const dress = () => {
        toy.style.filter = body.glow === 'blue' ? '' : shadow(glowColor(body.glow));
        const px = Math.round(normal * (SIZE_PX[body.size] ?? SIZE_PX.normal) / SIZE_PX.normal);
        if (px === toy.offsetWidth)
            return;
        const x = toy.offsetLeft + toy.offsetWidth / 2, y = toy.offsetTop + toy.offsetHeight / 2;
        toy.style.width = toy.style.height = `${px}px`;
        place(x - px / 2, y - px / 2);
    };

    // a narrower window keeps a carried pet inside the stage
    addEventListener('resize', () => {
        if (toy.style.left)
            place(toy.offsetLeft, toy.offsetTop);
    });
}
