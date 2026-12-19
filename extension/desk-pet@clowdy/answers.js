// What he can work out in his own head, without the internet: sums, units, dates, coins, jokes.
// Pure and shared with Windows and macOS; tested with gjs -m tests/run.js.
import {tr} from './i18n.js';

const ONES = {ноль: 0, один: 1, одна: 1, одну: 1, одного: 1, два: 2, две: 2, двух: 2, три: 3, трех: 3, четыре: 4, четырех: 4, пять: 5, пяти: 5, шесть: 6, шести: 6, семь: 7, семи: 7, восемь: 8, восьми: 8,
    девять: 9, девяти: 9, десять: 10, десяти: 10, одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14, пятнадцать: 15, пятнадцати: 15, шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19,
    двадцать: 20, двадцати: 20, тридцать: 30, тридцати: 30, сорок: 40, сорока: 40, пятьдесят: 50, пятидесяти: 50, шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90, сто: 100, ста: 100, двести: 200, триста: 300,
    четыреста: 400, пятьсот: 500, шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900,
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
    nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90};
const BIG = [[/^hundred$/, 100], [/^(тысяч[аиуе]?|thousand)$/, 1000], [/^(миллион(а|ов)?|million)$/, 1e6], [/^(миллиард(а|ов)?|billion)$/, 1e9]];

// "двести сорок пять умножить на 3" -> "245 умножить на 3"
export function digits(text) {
    const out = [];
    let sum = null, part = 0, last = 0;
    const flush = () => {
        if (sum !== null)
            out.push(String(sum + part));
        sum = null;
        part = 0;
        last = 0;
    };
    for (const w of text.split(/\s+/).filter(Boolean)) {
        const n = Object.hasOwn(ONES, w) ? ONES[w] : null, big = BIG.find(([re]) => re.test(w))?.[1];
        if (n !== null) {
            // "двадцать пять" is one number, "пять семь" are two
            if (sum !== null && last && !(last >= 1000 && n < 1000 || last >= 100 && n < 100 || last >= 20 && n < 10 && n > 0))
                flush();
            sum ??= 0;
            part += n;
            last = n;
        } else if (big && (sum !== null || /^\d+([.,]\d+)?$/.test(out.at(-1) ?? '') || big > 100)) {
            if (sum === null) {
                sum = 0;
                part = /^\d/.test(out.at(-1) ?? '') ? Number(out.pop().replace(',', '.')) : 0;
            }
            if (big === 100) {
                part = (part || 1) * 100;
            } else {
                sum += (part || 1) * big;
                part = 0;
            }
            last = big;
        } else {
            flush();
            out.push(w);
        }
    }
    flush();
    return out.join(' ');
}

// ---------- sums: a tiny parser, nothing is ever run as code ----------
function evaluate(src) {
    const tokens = src.match(/\d+(?:\.\d+)?|[-+*/^()√%]/g) ?? [];
    if (tokens.join('') !== src.replace(/\s+/g, ''))
        return null;
    let i = 0;
    const need = t => {
        if (tokens[i++] !== t)
            throw new Error('syntax');
    };
    const atom = () => {
        const t = tokens[i++];
        if (t === '(') {
            const v = add();
            need(')');
            return v;
        }
        if (t === '√')
            return Math.sqrt(unary());
        if (!/^\d/.test(t ?? ''))
            throw new Error('syntax');
        return Number(t);
    };
    const power = () => {
        let v = atom();
        while (tokens[i] === '%') {
            i++;
            v /= 100;
        }
        if (tokens[i] !== '^')
            return v;
        i++;
        return v ** unary();
    };
    const unary = () => {
        if (tokens[i] !== '-')
            return power();
        i++;
        return -unary();
    };
    const mul = () => {
        let v = unary();
        while (tokens[i] === '*' || tokens[i] === '/')
            v = tokens[i++] === '*' ? v * unary() : v / unary();
        return v;
    };
    const add = () => {
        let v = mul();
        while (tokens[i] === '+' || tokens[i] === '-')
            v = tokens[i++] === '+' ? v + mul() : v - mul();
        return v;
    };
    try {
        const v = add();
        return i === tokens.length && !Number.isNaN(v) ? v : null;
    } catch (e) {
        return null;
    }
}

export function number(v) {
    if (!Number.isFinite(v))
        return null;
    if (Math.abs(v) >= 1e15 || v && Math.abs(v) < 1e-6)
        return v.toExponential(4).replace('.', tr(',', '.'));
    const [whole, rest] = String(Number(v.toFixed(Math.abs(v) < 1 ? 6 : 4))).split('.');
    return whole.replace(/\B(?=(\d{3})+$)/g, whole.replace('-', '').length > 4 ? tr(' ', ',') : '') + (rest ? tr(',', '.') + rest : '');
}

const WORDS = [
    [/(умнож\S*|помнож\S*|множ\S*)( на)?|multiplied by|times|[×хx](?=\s*\d)/g, '*'], [/(раздел\S*|подел\S*|дел[а-я]*)( на)?|divided by|over|[÷:]/g, '/'],
    [/дважды/g, '2 *'], [/трижды/g, '3 *'], [/плюс|прибав\S*|plus/g, '+'], [/минус|отн(?:ять|ими)|вычесть|minus|[−–—]/g, '-'],
    [/в квадрате|squared/g, '^2'], [/в кубе|cubed/g, '^3'], [/в степени|to the power of/g, '^'], [/(квадратный )?корень( квадратный)?( из)?|(the )?square root of/g, '√'],
    [/процент(а|ов)? (от|из)|percent of|% ?(от|из|of)/g, '%*'], [/процент(а|ов)?|percent/g, '%'],
];
const ASKS = /^(?:(?:а |ну )?(?:сколько (?:это )?будет|сколько|посчитай|подсчитай|вычисли|реши|чему равн[оаы]?|what is|whats|what's|how much is|calculate|compute|count)\s+)/;

// "сколько будет 15 процентов от 3000" -> "15 % от 3000 = 450"
export function calc(text) {
    let t = text.replace(/[?!=]+$|\s(равно|equals)\s*$/g, '').trim();
    const asked = ASKS.test(t);
    t = digits(t.replace(ASKS, '').replace(/([×хx*/:÷+()^%])/g, ' $1 ').replace(/\s+/g, ' ').trim());
    let e = ` ${t} `;
    for (const [re, to] of WORDS)
        e = e.replace(re, ` ${to} `);
    e = e.replace(/(\d)\s+на\s+(?=\d)/g, '$1 * ').replace(/(\d),(?=\d)/g, '$1.').replace(/(\d)[\s ](?=\d{3}(\D|$))/g, '$1').trim();
    if (!/\d/.test(e) || !/[-+*/^√%]/.test(e) || /[a-zа-я]/.test(e) || !asked && !/[-+*/^√%].*\d|√/.test(e) || !asked && /^\d+([-/]\d+)+$/.test(text.trim()))
        return null;
    // "200 + 10 %" means ten percent of these 200
    e = e.replace(/^([\d.\s+*/()-]*[\d)])\s*([+-])\s*(\d+(?:\.\d+)?)\s*%$/, '($1) * (1 $2 $3 / 100)');
    const v = evaluate(e);
    if (v === null)
        return null;
    return number(v) ?? tr('На ноль делить нельзя', 'You cannot divide by zero');
}

// ---------- units ----------
// [kind, size in the base unit, how it is said, short name]
const UNITS = [
    ['len', 0.001, /^(миллиметр\S*|мм|millimet(?:er|re)s?|mm)$/, 'мм', 'mm'], ['len', 0.01, /^(сантиметр\S*|см|centimet(?:er|re)s?|cm)$/, 'см', 'cm'], ['len', 1, /^(метр\S*|м|met(?:er|re)s?|m)$/, 'м', 'm'],
    ['len', 1000, /^(километр\S*|км|kilomet(?:er|re)s?|km)$/, 'км', 'km'], ['len', 1609.344, /^(мил[а-я]+|miles?)$/, 'миля|мили|миль', 'mile|miles'], ['len', 0.0254, /^(дюйм\S*|inch(?:es)?)$/, 'дюйм|дюйма|дюймов', 'inch|inches'],
    ['len', 0.3048, /^(фут(?:а|ов|ах|ы)?|feet|foot|ft)$/, 'фут|фута|футов', 'foot|feet'],
    ['mass', 0.001, /^(грамм\S*|г|grams?|g)$/, 'г', 'g'], ['mass', 1, /^(килограмм\S*|кило|кг|kilograms?|kilos?|kg)$/, 'кг', 'kg'], ['mass', 1000, /^(тонн\S*|tons?|tonnes?)$/, 'т', 't'],
    ['mass', 0.45359237, /^(фунт\S*|pounds?|lbs?)$/, 'фунт|фунта|фунтов', 'lb'], ['mass', 0.028349523, /^(унци\S*|ounces?|oz)$/, 'унция|унции|унций', 'oz'],
    ['data', 1, /^(мегабайт\S*|мб|megabytes?|mb)$/, 'МБ', 'MB'], ['data', 1024, /^(гигабайт\S*|гб|гиг(?:а|ов)?|gigabytes?|gb)$/, 'ГБ', 'GB'], ['data', 1048576, /^(терабайт\S*|тб|terabytes?|tb)$/, 'ТБ', 'TB'],
    ['time', 1, /^(секунд\S*|seconds?)$/, 'с', 's'], ['time', 60, /^(минут\S*|minutes?)$/, 'мин', 'min'], ['time', 3600, /^(час\S*|hours?)$/, 'ч', 'h'], ['time', 86400, /^(дн(?:ей|я|ях|и)|день|сут\S*|days?)$/, 'день|дня|дней', 'day|days'],
    ['time', 604800, /^(недел\S*|weeks?)$/, 'неделя|недели|недель', 'week|weeks'],
    ['vol', 0.001, /^(миллилитр\S*|мл|millilit(?:er|re)s?|ml)$/, 'мл', 'ml'], ['vol', 1, /^(литр\S*|л|lit(?:er|re)s?|l)$/, 'л', 'l'], ['vol', 3.785411784, /^(галлон\S*|gallons?)$/, 'галлон|галлона|галлонов', 'gallon|gallons'],
    ['temp', 'c', /^((?:градус\S* )?(?:цельси\S*|по цельсию)|(?:degrees )?celsius)$/, '°C', '°C'], ['temp', 'f', /^((?:градус\S* )?(?:фаренгейт\S*|по фаренгейту)|(?:degrees )?fahrenheit)$/, '°F', '°F'],
];
const unit = s => UNITS.find(u => u[2].test(s.trim()));
const N = '(\\d+(?:[.,]\\d+)?)';
const CONVERT = [
    new RegExp(`^(?:(?:сколько(?: это)?(?: будет)?|переведи|convert|what is|how much is) )?${N} (.+?) (?:в|to|into|in) (.+)$`),
    new RegExp(`^${N} (.+?) (?:это|равно) сколько (.+)$`),
];
const HOW_MANY = new RegExp(`^(?:сколько|how many) (.+?) (?:в|во|in|are in|are there in) (?:${N} |a |an )?(.+)$`);

// "5 миль в километрах", "сколько минут в 3 часах"
export function convert(text) {
    const t = digits(text.replace(/[?!]+$/, '').trim());
    let n, from, to, m = null;
    for (const re of CONVERT)
        m ??= re.exec(t);
    if (m) {
        [, n, from, to] = m;
    } else {
        m = HOW_MANY.exec(t);
        if (!m)
            return null;
        [, to, n, from] = m;
        n ??= '1';
    }
    const a = unit(from), b = unit(to);
    if (!a || !b || a[0] !== b[0] || a === b)
        return null;
    const v = Number(n.replace(',', '.'));
    const out = a[0] === 'temp' ? a[1] === 'f' ? (v - 32) / 1.8 : v * 1.8 + 32 : v * a[1] / b[1];
    const said = (x, u) => {
        const ru = u[3].split('|'), en = u[4].split('|');
        return `${number(x)} ${tr(ru[1] ? Number.isInteger(x) ? plural(x, ...ru) : ru[1] : ru[0], en[1] && x !== 1 ? en[1] : en[0])}`;
    };
    return `${said(v, a)} = ${said(Number(out.toPrecision(6)), b)}`;
}

// ---------- dates ----------
const MONTHS = [/^(январ|jan)/, /^(феврал|feb)/, /^(март|mar)/, /^(апрел|apr)/, /^(ма[йя]|may)/, /^(июн|jun)/, /^(июл|jul)/, /^(август|aug)/, /^(сентябр|sep)/, /^(октябр|oct)/, /^(ноябр|nov)/, /^(декабр|dec)/];
const FEASTS = [[/^(нового года|новый год|new year)/, 1, 0], [/^(рождества|рождество)$/, 7, 0], [/^christmas$/, 25, 11], [/^(дня святого валентина|valentine)/, 14, 1], [/^(хэллоуина|хеллоуина|halloween)$/, 31, 9],
    [/^(лета|лето|summer)$/, 1, 5], [/^(осени|осень|autumn|fall)$/, 1, 8], [/^(зимы|зима|winter)$/, 1, 11], [/^(весны|весна|spring)$/, 1, 2]];

const ORDINALS = ['перв', 'втор', 'трет', 'четверт', 'пят', 'шест', 'седьм', 'восьм', 'девят', 'десят', 'одиннадцат', 'двенадцат', 'тринадцат', 'четырнадцат', 'пятнадцат', 'шестнадцат', 'семнадцат', 'восемнадцат', 'девятнадцат', 'двадцат']
    .map(s => new RegExp(`^${s}(ого|ое|ьего|ье)$`));
const ORDINAL = /[а-я]+(?:ого|ое|ьего|ье)(?= )/;

// "8 марта", "march 8", "нового года" -> the next such day
export function dayOf(text, now) {
    const t = digits(text.trim()).replace(ORDINAL, w => {
        const i = ORDINALS.findIndex(re => re.test(w));
        return i < 0 ? w === 'тридцатого' ? '30' : w : String(i + 1);
    }).replace(/\b(20|30) (\d)\b/, (_, a, b) => String(Number(a) + Number(b))), feast = FEASTS.find(([re]) => re.test(t));
    let d, m;
    if (feast) {
        [, d, m] = feast;
    } else {
        const q = /^(?:the )?(\d{1,2})(?:st|nd|rd|th|го|е)? (?:of )?([a-zа-я]+)$/.exec(t) ?? /^([a-zа-я]+) (\d{1,2})(?:st|nd|rd|th)?$/.exec(t);
        if (!q)
            return null;
        const [num, word] = /^\d/.test(q[1]) ? [q[1], q[2]] : [q[2], q[1]];
        d = Number(num);
        m = MONTHS.findIndex(re => re.test(word));
    }
    if (m < 0 || d < 1)
        return null;
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    for (let y = now.getFullYear(); y < now.getFullYear() + 9; y++) { // the 29th of February may be far away
        const day = new Date(y, m, d);
        if (day.getMonth() === m && day >= today)
            return day;
    }
    return null;
}
const plural = (n, one, few, many) => n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;
const longDay = d => d.toLocaleDateString(tr('ru-RU', 'en-GB'), {weekday: 'long', day: 'numeric', month: 'long'}).replace(/^./, c => c.toUpperCase());

export function daysUntil(text, now = new Date()) {
    const day = dayOf(text, now);
    if (!day)
        return null;
    const n = Math.round((day - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
    return n ? `${n} ${tr(plural(n, 'день', 'дня', 'дней'), n === 1 ? 'day' : 'days')}. ${longDay(day)}` : tr('Это сегодня!', 'It is today!');
}
export function weekdayOf(text, now = new Date()) {
    const day = dayOf(text, now);
    return day && longDay(day);
}
export const dayFromNow = (n, now = new Date()) => longDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));

// ---------- a clock time -> how many minutes from now (never more than a day) ----------
// part: утра, дня, вечера, ночи, am, pm; alarm: "разбуди в 7" is always the morning
export function minutesUntil({h, m = 0, part = '', tomorrow = false, alarm = false}, now = new Date()) {
    if (h > 24 || m > 59)
        return null;
    h %= 24;
    if (/^(дня|вечера|pm|afternoon|evening)/.test(part) && h < 12)
        h += 12;
    else if (/^(ночи|am)/.test(part) && h === 12)
        h = 0;
    const at = (hour, add = 0) => {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + add, hour, m);
        return Math.ceil((d - now) / 60000);
    };
    if (tomorrow) {
        const n = at(h, 1);
        return n <= 1440 ? n : null;
    }
    // "в 7" said at three in the afternoon is seven in the evening
    const hours = !part && !alarm && h >= 1 && h < 12 ? [h, h + 12] : [h];
    const list = hours.flatMap(x => [at(x), at(x, 1)]).filter(n => n > 0);
    return Math.min(...list);
}

// ---------- small talk and chance ----------
const JOKES = [
    ['Почему призраки плохо врут? Их видно насквозь', 'Why are ghosts bad liars? You can see right through them'],
    ['Программист ставит на ночь два стакана: с водой, если захочет пить, и пустой, если не захочет', 'A programmer takes two glasses to bed: a full one in case he gets thirsty, and an empty one in case he does not'],
    ['В мире 10 типов людей: те, кто понимает двоичный код, и те, кто нет', 'There are 10 kinds of people: those who understand binary and those who do not'],
    ['Мой любимый день недели? Жутница', 'My favourite day of the week? Fright-day'],
    ['Я бы рассказал шутку про UDP, но не уверен, что она дойдёт', 'I would tell you a UDP joke, but you might not get it'],
    ['Что призрак ест на завтрак? Бу-терброд', 'What does a ghost have for breakfast? Boo-berries'],
    ['Компьютер опять завис. Обычно это моя работа: висеть', 'The computer is hanging again. That is usually my job'],
    ['У меня отличная фигура: целых шестнадцать пикселей в ширину', 'I am in great shape: a whole sixteen pixels wide'],
    ['Почему я не хожу в спортзал? Я и так лёгкий', 'Why do I skip the gym? I am light enough already'],
    ['Оптимист видит стакан наполовину полным, а программист видит, что стакан вдвое больше, чем нужно', 'The optimist sees the glass half full. The programmer sees a glass twice as big as needed'],
];

export const SKILLS = () => tr('Без интернета: громкость, яркость, окна, музыка, таймер и будильник, счёт, заметки, скриншот, программы и папки.\nС ключом ИИ отвечу на любой вопрос',
    'Without the internet: volume, brightness, windows, music, timers and alarms, sums, notes, screenshots, programs and folders.\nWith an AI key I answer any question');

export function chat(kind, {arg = null, rnd = Math.random, now = new Date(), name = ''} = {}) {
    const pick = list => list[Math.floor(rnd() * list.length)];
    switch (kind) {
    case 'joke': return tr(...pick(JOKES));
    case 'coin': return pick([tr('Орёл!', 'Heads!'), tr('Решка!', 'Tails!')]);
    case 'dice': return tr(`Выпало ${1 + Math.floor(rnd() * 6)}`, `You rolled a ${1 + Math.floor(rnd() * 6)}`);
    case 'random': return String(arg[0] + Math.floor(rnd() * (arg[1] - arg[0] + 1)));
    case 'choose': return pick([tr(`Я за «${pick(arg)}»`, `I say “${pick(arg)}”`)]);
    case 'mood': return pick([tr('Отлично, парю! А у тебя?', 'Great, just floating! And you?'), tr('Светюсь потихоньку. Чем помочь?', 'Glowing along. What can I do?'), tr('Хорошо, когда ты рядом', 'Good, now that you are here')]);
    case 'who': return tr(`Я ${name || 'призрачок'}, твой маленький призрак. Живу на рабочем столе и помогаю`, `I am ${name || 'Ghostling'}, your little ghost. I live on the desktop and help`);
    case 'skills': return SKILLS();
    case 'night': return pick([tr('Спокойной ночи!', 'Good night!'), tr('Сладких снов! Я посторожу', 'Sweet dreams! I will keep watch')]);
    case 'bye': return tr('Пока! Я рядом', 'Bye! I am around');
    case 'love': return pick(['♥', tr('И я тебя!', 'Love you too!'), tr('Ой, я сейчас засвечусь', 'Oh, you make me glow')]);
    case 'praise': return pick([tr('Стараюсь!', 'I do my best!'), tr('Спасибо, приятно!', 'Thank you!')]);
    case 'tomorrow': return dayFromNow(1, now);
    }
    return null;
}

// 16 letters and digits without the ones that look alike; bytes: random numbers 0..255 from the system
export function password(bytes) {
    const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789-_+=!?@#%';
    return [...bytes].filter(b => b < 256 - 256 % abc.length).slice(0, 16).map(b => abc[b % abc.length]).join('');
}
