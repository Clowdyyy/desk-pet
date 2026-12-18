// The settings window, the same as on Linux: tabs on top, every change is seen on the pet at once.
import {FRAMES, glowColor} from './shared/sprites.js';
import {lang, tr} from './shared/i18n.js';
import {BEHAVIOUR, FLAMES, KEY_URL, LOOK, LOOK_KEY, SERVICES, cleanName, label, normalize, randomLook, serviceName} from './shared/options.js';
import {errorReply} from './shared/asklogic.js';
import {check} from './brain.js';
import {MAC, call, load, on, patch, ready, tellPet, version} from './bridge.js';
import {paintPet} from './draw.js';

const root = document.documentElement.classList;
root.add(MAC ? 'mac' : 'own'); // a Mac draws the frame and its three buttons itself
const fit = () => root.toggle('full', innerWidth >= screen.availWidth && innerHeight >= screen.availHeight);
addEventListener('resize', fit);
fit();

let s = await load(), redraw = [], frame = 'idle', face = null; // face: draws the big preview
const $ = id => document.getElementById(id), main = $('main');

function el(tag, props = {}, ...children) {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...children.filter(c => c !== null && c !== undefined)); // text stays text
    return e;
}
const button = (text, onclick, cls = 'btn') => el('button', {className: cls, textContent: text, onclick});
const title = (text, about) => [el('h2', {textContent: text}), about && el('p', {className: 'about', textContent: about})];
const ICONS = {
    look: 'M2.5 3h11v10h-11zM3 11l3-3.5 2.5 2.5L11 7.500l2.500 3M6 5.500h.01', behaviour: 'M8 5.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 1 0 0-5M8 1.500v2M8 12.500v2M1.500 8h2M12.500 8h2M3.400 3.400l1.400 1.400M11.200 11.200l1.400 1.400M3.400 12.600l1.400-1.400M11.200 4.800l1.400-1.400',
    flames: 'M8 1.500c.5 3 4 4.500 4 8a4 4 0 0 1-8 0c0-1.800 1-2.800 1.800-3.700c.4 1.200 1 1.700 1.700 1.900C7.200 5.500 7 3.500 8 1.500z', assistant: 'M2 3h12v8H8l-3 2.800V11H2zM5 6h6M5 8.300h4', updates: 'M13.500 8a5.500 5.500 0 1 1-1.800-4.100M13.500 1.800v3h-3',
    down: 'M4 6l4 4 4-4', next: 'M6 3.500l4.500 4.500L6 12.500', out: 'M7 3H3v10h10V9M9.500 2.500h4v4M13.500 2.500L8 8', pen: 'M3 13l.6-2.800L10.800 3l2.200 2.200-7.200 7.200z', eye: 'M1.500 8C4.500 3.500 11.500 3.500 14.500 8C11.500 12.500 4.500 12.500 1.500 8zM8 6.300a1.700 1.700 0 1 0 0 3.400a1.700 1.700 0 1 0 0-3.400', close: 'M4 4l8 8M12 4l-8 8'};
function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(svg.namespaceURI, 'path');
    svg.setAttribute('viewBox', name === 'close' ? '3 3 10 10' : '0 0 16 16');
    path.setAttribute('d', ICONS[name]);
    svg.append(path);
    return svg;
}
let toasting = 0;
function toast(text) {
    clearTimeout(toasting);
    $('toast').textContent = text;
    toasting = setTimeout(() => $('toast').replaceChildren(), 6000);
}
const group = (...rows) => el('div', {className: 'group'}, ...rows);
function line(text, small, control) {
    const name = el('span', {textContent: text}, small ? el('small', {textContent: small}) : null);
    const row = el(control.matches('input,select') ? 'label' : 'div', {className: 'line'}, name, control);
    return row;
}
// a line that is a button itself
const action = (text, small, pic, onclick) => el('button', {className: 'line', onclick}, el('span', {textContent: text}, small ? el('small', {textContent: small}) : null), icon(pic));
function entry(text, input) {
    Object.assign(input, {placeholder: text, spellcheck: false});
    input.addEventListener('keydown', e => e.key === 'Enter' && input.blur());
    const secret = input.type === 'password', eye = secret && el('button', {className: 'icon', title: tr('Показать', 'Show'), onclick: () => {
        input.type = input.type === 'password' ? 'text' : 'password';
    }}, icon('eye'));
    return el('label', {className: 'line entry'}, el('span', {}, input, el('small', {textContent: text})), icon('pen'), eye || null);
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
    const row = line(text, small, box);
    row.classList.add('pick');
    row.append(icon('down'));
    return row;
}

function tiles(part) {
    const key = LOOK_KEY[part], made = LOOK[part].map(([v]) => {
        const glow = part === 'glow', pic = glow ? el('i') : el('canvas');
        if (glow)
            pic.style.background = `#${glowColor(v).toString(16).padStart(6, '0')}`;
        const b = el('button', {className: glow ? 'tile dot' : 'tile', onclick: () => set({[key]: v, ...glow && {dayGlow: false}})}, pic, label(LOOK[part], v, lang()));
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
    look: [tr('Внешность', 'Look'), () => {
        const glow = el('canvas'), art = el('canvas');
        face = () => paintPet(art, glow, s, frame);
        redraw.push(face);
        const first = () => {
            const d = normalize({}, lang());
            set(Object.fromEntries([...Object.values(LOOK_KEY), 'dayGlow'].map(k => [k, d[k]])));
        };
        const parts = [['shape', tr('Облик', 'Shape')], ['skin', tr('Цвет тела', 'Body colour')], ['glow', tr('Свечение', 'Glow')], ['eyes', tr('Глаза', 'Eyes')], ['hat', tr('Шляпа', 'Hat')],
            ['face', tr('На лицо', 'Face')], ['neck', tr('На шею', 'Neck')]];
        return [
            el('div', {className: 'stage'}, el('div', {className: 'him'}, glow, art), el('div', {}, button(tr('Удиви меня', 'Surprise me'), () => set(randomLook()), 'pill main'), button(tr('Как был сначала', 'Back to the original'), first, 'pill'))),
            ...parts.flatMap(([p, text]) => [...title(text), tiles(p)]),
            title(tr('Ещё', 'More')),
            group(choose('size', LOOK.size, tr('Размер', 'Size')), choose('opacity', LOOK.opacity, tr('Прозрачность', 'Opacity')),
                toggle('dayGlow', tr('Свечение по времени суток', 'Glow follows the time of day'), tr('Утром коралловое, днём бирюзовое, вечером золотое, ночью фиолетовое', 'Coral in the morning, cyan by day, gold in the evening, violet at night'))),
        ];
    }],
    behaviour: [tr('Поведение', 'Behaviour'), () => {
        const name = el('input', {type: 'text', maxLength: 24, onchange: () => {
            const n = cleanName(name.value);
            if (n && n !== s.name)
                set({name: n, wakeVariants: []}); // he learned to hear the old one
        }});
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
            group(entry(tr('Имя (им же его зовут голосом)', 'Name (also how you call him by voice)'), name), choose('lang', BEHAVIOUR.lang, tr('Язык', 'Language'), '', () => location.reload()), line(tr('Запускать вместе с компьютером', 'Start with the computer'), '', auto)),
            title(tr('Движение', 'Movement')),
            group(toggle('onTop', tr('Поверх окон', 'Above windows'), tr('Иначе он живёт на рабочем столе, под окнами', 'Otherwise he lives on the desktop, under the windows')),
                toggle('wander', tr('Летать по экрану', 'Fly around'), tr('Время от времени облетает экран и возвращается домой', 'From time to time he tours the screen and comes back home')),
                toggle('wanderFar', tr('По всем мониторам', 'On all monitors'), tr('В полётах заглядывает и на другие экраны', 'On his flights he looks in on the other screens too')),
                toggle('trail', tr('Искры в полёте', 'Sparkles in flight')), toggle('gaze', tr('Следить глазами за мышкой', 'Eyes follow the pointer')),
                choose('liveliness', BEHAVIOUR.liveliness, tr('Характер', 'Temper'), tr('Как часто он потягивается, зевает и летает', 'How often he stretches, yawns and flies')),
                choose('bob', BEHAVIOUR.bob, tr('Парение', 'Hovering'), tr('Экономный режим почти не тратит батарею', 'Economical hardly uses the battery'))),
            title(tr('Забота', 'Care'), tr('Не больше нескольких напоминаний в час', 'A few reminders an hour at most')),
            group(choose('talk', BEHAVIOUR.talk, tr('Разговорчивость', 'Talkativeness')), toggle('breakReminder', tr('Перерыв после полутора часов', 'A break after an hour and a half')),
                toggle('mealReminder', tr('Обед и ужин', 'Lunch and dinner')), toggle('waterReminder', tr('Попить воды', 'Drink water')),
                toggle('eyesReminder', tr('Отдых для глаз', 'Rest your eyes')), toggle('nightReminder', tr('Пора спать', 'Time to sleep'))),
        ];
    }],
    flames: [tr('Огоньки', 'Flames'), () => [
        title(tr('Два огонька рядом с ним', 'Two flames beside him'),
            tr('Чем больше огонёк, тем больше осталось. «Авто»: лимиты Claude и Codex, если они есть на этом компьютере, иначе батарея и память. Наведи мышку на огонёк, чтобы увидеть цифры.',
                'The bigger the flame, the more is left. “Auto”: Claude and Codex limits if they are on this computer, otherwise battery and memory. Point at a flame to see the numbers.')),
        group(toggle('orbs', tr('Показывать огоньки', 'Show the flames')), choose('flameLeft', FLAMES, tr('Слева', 'Left')), choose('flameRight', FLAMES, tr('Справа', 'Right'))),
    ]],
    assistant: [tr('Помощник', 'Assistant'), assistant],
    updates: [tr('Обновления', 'Updates'), () => {
        const said = el('small');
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
        return [
            title(tr('Новые версии', 'New versions')),
            group(v, toggle('updates', tr('Проверять самому', 'Check by himself'), tr('Он подлетит и спросит. Без твоего «Обновить» ничего не меняется', 'He flies up and asks. Nothing changes until you say “Update”')),
                action(tr('Страница проекта', 'Project page'), 'github.com/Clowdyyy/desk-pet', 'out', () => call('open_web', {url: 'https://github.com/Clowdyyy/desk-pet'}))),
        ];
    }],
};

// what to expect from each AI
const ABOUT = {
    gemini: tr('Бесплатный ключ, хватает на каждый день.', 'The key is free and enough for every day.'),
    claude: tr('Платный ключ, подписка на чат его не заменяет.', 'A paid key; a chat subscription does not include it.'),
    openai: tr('Платный ключ, подписка на чат его не заменяет.', 'A paid key; a chat subscription does not include it.'),
    openrouter: tr('Много моделей с одним ключом, есть бесплатные.', 'Many models with one key, some are free.'),
    groq: tr('Быстрый, есть бесплатные запросы.', 'Fast, with free requests.'),
    ollama: tr('Всё остаётся на этом компьютере, ключ не нужен. Без видеокарты отвечает долго.', 'Everything stays on this computer, no key. Slow without a graphics card.'),
    custom: tr('Любой сервер с таким же API, как у OpenAI.', 'Any server with the same API as OpenAI.'),
};

function assistant() {
    const ai = s.ai, n = serviceName(ai), get = KEY_URL[ai];
    async function test() {
        toast(tr('Проверяю…', 'Checking…'));
        const port = (path, body, beta) => call('ai_send', {ai, path, body, beta});
        toast(await check(port, ai, s.aiModels[ai] ?? '').then(() => tr(`${n} на связи`, `${n} is ready`), e => errorReply(e.kind, ai)));
    }
    const key = el('input', {type: 'password', autocomplete: 'off', onchange: async () => {
        const had = key.value.trim();
        await call('key_set', {ai, key: key.value}).catch(() => {});
        key.value = '';
        key.type = 'password';
        await shown();
        if (had)
            test();
    }});
    const shown = async () => {
        key.placeholder = await call('key_has', {ai}) ? tr('Ключ сохранён. Вставь новый, чтобы заменить', 'The key is saved. Paste a new one to replace it')
            : ai === 'custom' ? tr('Ключ, если нужен', 'Key, if it needs one') : tr(`Вставь сюда ключ ${n}`, `Paste the ${n} key here`);
    };
    const model = el('input', {type: 'text', value: s.aiModels[ai] ?? '', onchange: () => set({aiModels: {...s.aiModels, [ai]: model.value.trim()}})});
    const url = el('input', {type: 'text', value: s.aiUrl, onchange: () => set({aiUrl: url.value.trim()})});
    const keyLine = entry(tr('Ключ', 'Key'), key);
    const forget = button(tr('Забыть', 'Forget'), () => set({wakeVariants: []})), names = line(tr('Как он слышит своё имя', 'How he hears his name'), ' ', forget);
    const teach = action(tr('Научить его имени', 'Teach him his name'), tr('Плохо откликается? Скажи «Привет» и имя четыре раза', 'Does he miss your calls? Say “Hey” and his name four times'), 'next', () => tellPet('menu', 'train'));
    redraw.push(() => {
        names.hidden = !s.wakeVariants.length;
        names.querySelector('small').textContent = s.wakeVariants.join(', ');
        teach.hidden = !s.wake;
    });
    shown();
    return [
        title(tr('Кто отвечает', 'Who answers'), tr('Простые команды он делает сам и без интернета. Остальное спрашивает у этого ИИ.', 'He does simple commands by himself, offline. Everything else he asks this AI.')),
        group(...[choose('ai', SERVICES, tr('ИИ', 'AI'), '', () => open('assistant')), el('div', {className: 'line plain', textContent: ABOUT[ai]}),
            ai === 'custom' && entry(tr('Адрес, например https://…/v1', 'Address, for example https://…/v1'), url), ai !== 'ollama' && keyLine,
            get && action(ai === 'ollama' ? tr('Какие модели бывают', 'Which models there are') : tr('Получить ключ', 'Get a key'), get.replace('https://', ''), 'out', () => call('open_web', {url: get})),
            ai !== 'gemini' && entry(tr('Модель (пусто: выберу сам)', 'Model (empty: I choose)'), model), action(tr('Проверить связь', 'Test the connection'), '', 'next', test),
            choose('brain', BEHAVIOUR.brain, tr('Что важнее', 'What matters more'), tr('Быстрая модель отвечает около секунды, умная думает дольше', 'The fast model answers in about a second, the smart one thinks longer'))].filter(Boolean)),
        title(tr('Голос', 'Voice')),
        group(toggle('wake', tr('Звать голосом', 'Call him by voice'), tr('«Привет» и его имя. Слушает только этот компьютер, без интернета. В первый раз скачает 25 МБ', '“Hey” and his name. Only this computer listens, offline. Downloads 60 MB the first time')), teach, names),
        el('p', {className: 'note', textContent: tr('Ключ хранится только на этом компьютере. К ИИ уходит то, что ты написал, и то, что он знает о себе: время, заряд, огоньки, наряд и напоминания. Буфер обмена уходит, только если ты его упомянул. Просьбу голосом Gemini получает записью, остальные ИИ текстом; всё, что сказано до имени, остаётся здесь.',
            'The key stays on this computer. The AI gets what you wrote and what he knows about himself: time, battery, flames, look and reminders. The clipboard is sent only when you mention it. Gemini gets a spoken request as a recording, the others as text; nothing said before his name leaves this computer.')}),
    ];
}

function open(page) {
    page = PAGES[page] ? page : 'look';
    redraw = [];
    face = null;
    main.replaceChildren(...PAGES[page][1]().flat().filter(Boolean));
    main.scrollTop = 0;
    for (const b of $('nav').children)
        b.name === page ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
    history.replaceState(null, '', `#${page}`);
    sync();
}

document.title = tr('Призрачок', 'Ghostling');
document.documentElement.lang = lang();
$('close').append(icon('close'));
$('close').title = tr('Закрыть', 'Close');
$('close').onclick = () => call('close_settings');
for (const [id, [text]] of Object.entries(PAGES))
    $('nav').append(el('button', {name: id, onclick: () => open(id)}, icon(id), text));
on('settings', raw => {
    const fresh = ready(raw);
    if (JSON.stringify(fresh) !== JSON.stringify(s)) {
        s = fresh;
        sync();
    }
});
setInterval(() => { // he makes faces in the preview
    const names = Object.keys(FRAMES).filter(n => !['stretch', 'squash'].includes(n));
    frame = Math.random() < 0.55 ? 'idle' : names[Math.floor(Math.random() * names.length)];
    if (!document.hidden)
        face?.();
}, 1400);
on('page', p => p && open(p));
open(location.hash.slice(1));
