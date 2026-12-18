// The settings window: pages on the left, every change is seen on the pet at once.
import {glowColor} from './shared/sprites.js';
import {lang, tr} from './shared/i18n.js';
import {BEHAVIOUR, FLAMES, KEY_URL, LOOK, LOOK_KEY, SERVICES, cleanName, label, normalize, randomLook, serviceName} from './shared/options.js';
import {errorReply} from './shared/asklogic.js';
import {MODELS, check} from './brain.js';
import {call, load, on, patch, ready, tellPet, version} from './bridge.js';
import {paintPet} from './draw.js';

let s = await load(), redraw = [];
const $ = id => document.getElementById(id), main = $('main');

function el(tag, props = {}, ...children) {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...children.filter(c => c !== null && c !== undefined)); // text stays text
    return e;
}
const button = (text, onclick, cls = 'btn') => el('button', {className: cls, textContent: text, onclick});
const title = text => el('h2', {textContent: text});
const group = (...rows) => el('div', {className: 'group'}, ...rows);
function line(text, small, control) {
    const name = el('span', {textContent: text}, small ? el('small', {textContent: small}) : null);
    const row = el(control.matches('input,select') ? 'label' : 'div', {className: 'line'}, name, control);
    row.small = name.querySelector('small');
    return row;
}
function set(change) {
    Object.assign(s, change);
    sync();
    return patch(change);
}
function sync() {
    redraw.forEach(f => f());
}
function toggle(key, text, small = '') {
    const box = el('input', {type: 'checkbox', onchange: () => set({[key]: box.checked})});
    redraw.push(() => {
        box.checked = !!s[key];
    });
    return line(text, small, box);
}
function choose(key, list, text, small = '', then = null) {
    const box = el('select', {onchange: () => Promise.resolve(set({[key]: box.value})).then(then)}, ...list.map(([v]) => el('option', {value: v, textContent: label(list, v, lang())})));
    redraw.push(() => {
        box.value = s[key];
    });
    return line(text, small, box);
}

function tiles(part) {
    const key = LOOK_KEY[part], made = LOOK[part].map(([v]) => {
        const glow = part === 'glow', pic = glow ? el('i') : el('canvas');
        if (glow)
            pic.style.background = `#${glowColor(v).toString(16).padStart(6, '0')}`;
        const b = el('button', {className: 'tile', onclick: () => set({[key]: v, ...glow && {dayGlow: false}})}, pic, label(LOOK[part], v, lang()));
        return {b, pic, v, shown: ''};
    });
    redraw.push(() => {
        for (const t of made) {
            t.b.setAttribute('aria-pressed', s[key] === t.v);
            const look = {...s, [key]: t.v, opacity: 'solid'}, id = Object.values(LOOK_KEY).map(k => look[k]).join();
            if (part !== 'glow' && id !== t.shown) {
                t.shown = id;
                paintPet(t.pic, null, look, 'idle');
            }
        }
    });
    return el('div', {className: 'tiles'}, ...made.map(t => t.b));
}

// ---------- pages ----------
const PAGES = {
    look: [tr('Внешность', 'Look'), {}, () => {
        const glow = el('canvas'), art = el('canvas');
        redraw.push(() => paintPet(art, glow, s, 'idle'));
        const first = () => {
            const d = normalize({}, lang());
            set(Object.fromEntries([...Object.values(LOOK_KEY), 'dayGlow'].map(k => [k, d[k]])));
        };
        const parts = [['shape', tr('Облик', 'Shape')], ['skin', tr('Цвет тела', 'Body colour')], ['glow', tr('Свечение', 'Glow')], ['eyes', tr('Глаза', 'Eyes')], ['hat', tr('Шляпа', 'Hat')],
            ['face', tr('На лицо', 'Face')], ['neck', tr('На шею', 'Neck')]];
        return [
            el('div', {className: 'stage'}, el('div', {className: 'him'}, glow, art), el('div', {}, button(tr('Удиви меня', 'Surprise me'), () => set(randomLook()), 'btn main'), button(tr('Как был сначала', 'Back to the original'), first))),
            ...parts.flatMap(([p, text]) => [title(text), tiles(p)]),
            title(tr('Ещё', 'More')),
            group(choose('size', LOOK.size, tr('Размер', 'Size')), choose('opacity', LOOK.opacity, tr('Прозрачность', 'Opacity')),
                toggle('dayGlow', tr('Свечение по времени суток', 'Glow follows the time of day'), tr('Утром коралловое, днём бирюзовое, вечером золотое, ночью фиолетовое', 'Coral in the morning, cyan by day, gold in the evening, violet at night'))),
        ];
    }],
    behaviour: [tr('Поведение', 'Behaviour'), {shape: 'cat', face: 'glasses'}, () => {
        const name = el('input', {type: 'text', maxLength: 24, onchange: () => cleanName(name.value) && set({name: cleanName(name.value)})});
        const auto = el('input', {type: 'checkbox', onchange: async () => {
            auto.checked = await call('autostart', {on: auto.checked}).catch(() => false);
        }});
        call('autostart').then(v => {
            auto.checked = v;
        }, () => {});
        redraw.push(() => {
            if (document.activeElement !== name)
                name.value = s.name;
        });
        return [
            title(tr('Знакомство', 'About him')),
            group(line(tr('Имя', 'Name'), '', name), choose('lang', BEHAVIOUR.lang, tr('Язык', 'Language'), '', () => location.reload()), line(tr('Запускать вместе с компьютером', 'Start with the computer'), '', auto)),
            title(tr('Движение', 'Movement')),
            group(toggle('onTop', tr('Поверх окон', 'Above windows'), tr('Иначе он живёт под окнами, на рабочем столе', 'Otherwise he lives below the windows, on the desktop')),
                toggle('wander', tr('Летать по экрану', 'Fly around'), tr('Иногда улетает погулять и возвращается', 'Goes for a flight now and then and comes back')),
                toggle('wanderFar', tr('По всем мониторам', 'On all monitors'), tr('В полётах заглядывает и на другие экраны', 'On his flights he looks in on the other screens too')),
                toggle('trail', tr('Искры в полёте', 'Sparkles in flight')), toggle('gaze', tr('Следить глазами за мышкой', 'Follow the mouse with his eyes')),
                choose('bob', BEHAVIOUR.bob, tr('Парение', 'Hovering')), choose('liveliness', BEHAVIOUR.liveliness, tr('Характер', 'Temper'))),
            title(tr('Напоминания', 'Reminders')),
            group(choose('talk', BEHAVIOUR.talk, tr('Разговорчивость', 'Talkativeness')), toggle('breakReminder', tr('Перерыв', 'Breaks'), tr('После полутора часов работы', 'After an hour and a half of work')),
                toggle('waterReminder', tr('Попить воды', 'Water')), toggle('eyesReminder', tr('Отдых для глаз', 'Eye rest')), toggle('mealReminder', tr('Обед и ужин', 'Lunch and dinner')), toggle('nightReminder', tr('Пора спать', 'Bedtime'))),
        ];
    }],
    flames: [tr('Огоньки', 'Flames'), {skin: 'ember'}, () => [
        title(tr('Два огонька рядом с ним', 'Two flames beside him')),
        group(toggle('orbs', tr('Показывать', 'Show them')), choose('flameLeft', FLAMES, tr('Левый', 'Left')), choose('flameRight', FLAMES, tr('Правый', 'Right'))),
        el('p', {className: 'note', textContent: tr('Чем больше огонёк, тем больше осталось. «Авто» показывает лимиты Claude Code и Codex, если они есть на этом компьютере, иначе батарею и память. Наведи мышку на огонёк, чтобы увидеть цифры.',
            'The bigger the flame, the more is left. “Auto” shows the limits of Claude Code and Codex if this computer has them, otherwise battery and memory. Point at a flame to see the numbers.')}),
    ]],
    assistant: [tr('Помощник', 'Assistant'), {hat: 'wizard'}, assistant],
    updates: [tr('Обновления', 'Updates'), {hat: 'party'}, () => {
        const said = el('span', {textContent: ' '});
        let found = false;
        const b = button(tr('Проверить', 'Check'), async () => {
            b.disabled = true;
            said.textContent = tr('Смотрю…', 'Looking…');
            const n = found ? tellPet('menu', 'update') : await call('update_check').catch(() => 'error');
            if (found)
                return;
            said.textContent = n === 'error' ? tr('Не получилось. Есть интернет?', 'That did not work. Is there internet?')
                : n ? tr(`Вышла версия ${n.version}`, `Version ${n.version} is out`) : tr('У тебя самая новая версия', 'You have the newest version');
            b.disabled = false;
            if (n?.version) { // he shows it himself, with the progress
                found = true;
                b.textContent = tr('Обновить', 'Update');
            }
        }, 'btn main');
        const v = line('', '', b);
        version().then(n => v.firstChild.replaceChildren(tr(`Версия ${n}`, `Version ${n}`), said));
        said.className = 'note';
        return [
            title(tr('Новые версии', 'New versions')),
            group(v, toggle('updates', tr('Проверять самому', 'Check by himself'), tr('Он подлетит и спросит. Без твоего «Обновить» ничего не меняется', 'He flies up and asks. Nothing changes until you say “Update”'))),
            el('p', {className: 'note'}, button(tr('Страница проекта', 'Project page'), () => call('open_web', {url: 'https://github.com/Clowdyyy/desk-pet'}))),
        ];
    }],
};

function assistant() {
    const ai = s.ai, free = ai === 'gemini', about = {
        gemini: tr('Бесплатный ключ, хватает на каждый день.', 'The key is free and enough for every day.'), claude: tr('Платный, по расходу.', 'Paid by use.'), openai: tr('Платный, по расходу.', 'Paid by use.'),
        openrouter: tr('Много моделей с одним ключом, есть бесплатные.', 'Many models with one key, some are free.'), groq: tr('Очень быстрый, есть бесплатный лимит.', 'Very fast, with a free allowance.'),
        ollama: tr('Работает на этом компьютере, ключ не нужен. Без видеокарты отвечает долго.', 'Runs on this computer, needs no key. Slow without a graphics card.'), custom: tr('Любой сервер, который понимает запросы OpenAI.', 'Any server that understands OpenAI requests.')}[ai];
    const said = el('p', {className: 'note said', textContent: ''});
    const key = el('input', {type: 'password', autocomplete: 'off', onchange: async () => {
        await call('key_set', {ai, key: key.value}).catch(() => {});
        const had = key.value.trim();
        key.value = '';
        await shown();
        if (had)
            test();
    }});
    const shown = async () => {
        key.placeholder = await call('key_has', {ai}) ? tr('Сохранён. Вставь новый, чтобы заменить', 'Saved. Paste a new one to replace it') : tr('Вставь ключ сюда', 'Paste the key here');
    };
    shown();
    const model = el('input', {type: 'text', value: s.aiModels[ai] ?? '', placeholder: MODELS[ai].fast[0] ?? tr('первая, что есть на сервере', 'the first one on the server'),
        onchange: () => set({aiModels: {...s.aiModels, [ai]: model.value.trim()}})});
    const url = el('input', {type: 'text', value: s.aiUrl, placeholder: 'https://…/v1', onchange: () => set({aiUrl: url.value.trim()})});
    async function test() {
        b.disabled = true;
        said.textContent = tr('Проверяю…', 'Checking…');
        const port = (path, body, beta) => call('ai_send', {ai, path, body, beta});
        said.textContent = await check(port, ai, s.aiModels[ai] ?? '').then(() => tr(`${serviceName(ai)} на связи`, `${serviceName(ai)} answers`), e => errorReply(e.kind, ai));
        b.disabled = false;
    }
    const b = button(tr('Проверить связь', 'Test the connection'), test, 'btn main'), get = KEY_URL[ai];
    return [
        title(tr('Кто отвечает на вопросы', 'Who answers the questions')),
        group(choose('ai', SERVICES, tr('ИИ', 'AI'), about, () => open('assistant')), ai === 'custom' ? line(tr('Адрес', 'Address'), '', url) : null,
            ai === 'ollama' ? null : line(tr('Ключ', 'Key'), tr('Хранится только на этом компьютере', 'Stays on this computer'), key),
            line(tr('Модель', 'Model'), tr('Пусто: он выберет сам', 'Empty: he chooses'), model), choose('brain', BEHAVIOUR.brain, tr('Как думать', 'How to think'))),
        el('p', {className: 'note'}, b, ' ', get ? button(ai === 'ollama' ? tr('Модели Ollama', 'Ollama models') : free ? tr('Получить бесплатный ключ', 'Get a free key') : tr('Получить ключ', 'Get a key'), () => call('open_web', {url: get})) : null), said,
        el('p', {className: 'note', textContent: tr('Простые просьбы («громче», «напомни через 10 минут…», «надень корону») он понимает сам, без интернета. К ИИ уходит только то, что ты написал, и то, что он знает о себе: время, заряд, огоньки, наряд и напоминания. Буфер обмена уходит, только если ты его упомянул.',
            'Simple requests (“louder”, “remind me in 10 minutes to…”, “wear a crown”) he understands by himself, offline. The AI gets only what you wrote and what he knows about himself: time, battery, flames, look and reminders. The clipboard is sent only when you mention it.')}),
    ];
}

function open(page) {
    page = PAGES[page] ? page : 'look';
    redraw = [];
    main.replaceChildren(...PAGES[page][2]().filter(Boolean));
    main.scrollTop = 0;
    for (const b of $('nav').children)
        b.id === page ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
    history.replaceState(null, '', `#${page}`);
    sync();
}

document.title = tr('Призрачок', 'Ghostling');
document.documentElement.lang = lang();
for (const [id, [text, look]] of Object.entries(PAGES)) {
    const pic = el('canvas');
    paintPet(pic, null, {...normalize({}), ...look, opacity: 'solid'}, 'idle');
    $('nav').append(el('button', {id, onclick: () => open(id)}, pic, text));
}
on('settings', raw => {
    const fresh = ready(raw);
    if (JSON.stringify(fresh) !== JSON.stringify(s)) {
        s = fresh;
        sync();
    }
});
on('page', p => p && open(p));
open(location.hash.slice(1));
