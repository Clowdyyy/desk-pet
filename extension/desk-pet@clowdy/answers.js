// What he can work out in his own head, without the internet: sums, units, dates, coins, jokes.
// Pure and shared with Windows and macOS; tested with gjs -m tests/run.js.
import {tr} from './i18n.js';
import {fmtSeconds} from './asklogic.js';

const ONES = {ноль: 0, один: 1, одна: 1, одну: 1, одного: 1, два: 2, две: 2, двух: 2, три: 3, трех: 3, четыре: 4, четырех: 4, пять: 5, пяти: 5, шесть: 6, шести: 6, семь: 7, семи: 7, восемь: 8, восьми: 8,
    девять: 9, девяти: 9, десять: 10, десяти: 10, одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14, пятнадцать: 15, пятнадцати: 15, шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19,
    двадцать: 20, двадцати: 20, тридцать: 30, тридцати: 30, сорок: 40, сорока: 40, пятьдесят: 50, пятидесяти: 50, шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90, сто: 100, ста: 100, двести: 200, триста: 300,
    четыреста: 400, пятьсот: 500, шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900,
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
    nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90};
for (const w of ['десять', 'одиннадцать', 'двенадцать', 'тринадцать', 'четырнадцать', 'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать', 'двадцать', 'тридцать'])
    ONES[w.replace(/ь$/, 'и')] = ONES[w];
['шестидесяти', 'семидесяти', 'восьмидесяти', 'девяноста'].forEach((w, i) => (ONES[w] = 60 + i * 10));
['двухсот', 'трехсот', 'четырехсот', 'пятисот', 'шестисот', 'семисот', 'восьмисот', 'девятисот'].forEach((w, i) => (ONES[w] = 200 + i * 100));
ONES['нуля'] = ONES['нуль'] = 0;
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
// What it reads: numbers, π ℯ, + - * / ^ % ! ( ), the functions below, "~ n x" (a root of the degree n), "_ b x" (a logarithm to the base b).
const TOKEN = /\d+(?:\.\d+)?|a?(?:sin|cos|tan|cot)|ln|lg|abs|sq|cu|fact|[-+*/^()√%!°πℯ~_]/g;
const STARTS = /^(?:[a-z]+|[(√πℯ~_])$/; // "2π", "3 sin 30", "2(3 + 4)": multiplied without a sign
const RAD = Math.PI / 180;

class Refusal extends Error {} // the sum is clear, but has no answer; the message is what he says
const refuse = (ru, en, uz) => {
    throw new Refusal(tr(ru, en, uz));
};
const byZero = () => refuse('На ноль делить нельзя', 'You cannot divide by zero', "Nolga bo'lib bo'lmaydi");
const tidy = v => Math.abs(v) < 1e-12 ? 0 : Number(v.toPrecision(14)); // sin 180° is 0, not 0.00000000000000012

function factorial(n) {
    if (n < 0 || !Number.isInteger(n))
        refuse('Факториал бывает только у целых чисел от нуля', 'Only whole numbers from zero up have a factorial', "Faktorial faqat noldan boshlab butun sonlarda bo'ladi");
    let v = 1;
    for (let i = 2; i <= n && v !== Infinity; i++)
        v *= i;
    return v;
}

function root(n, x) {
    if (!n)
        byZero();
    if (x < 0 && n % 2 === 0)
        refuse('Из отрицательного числа такой корень не извлечь', 'A negative number has no such root', 'Manfiy sondan bunday ildiz chiqmaydi');
    const v = n === 2 ? Math.sqrt(x) : n === 3 ? Math.cbrt(x) : Math.sign(x) * Math.abs(x) ** (1 / n), near = Math.round(v);
    return near ** n === x ? near : v;
}

function log(x, base) {
    if (x <= 0 || base <= 0 || base === 1)
        refuse('Такого логарифма не бывает', 'There is no such logarithm', "Bunday logarifm bo'lmaydi");
    return tidy(base === 10 ? Math.log10(x) : base === 2 ? Math.log2(x) : Math.log(x) / Math.log(base));
}

// -> null (not a sum) | {v, unsure: the angle came without its unit, angle: the answer is an angle}
function evaluate(src, radians) {
    const tokens = src.match(TOKEN) ?? [];
    if (tokens.join('') !== src.replace(/\s+/g, ''))
        return null;
    let i = 0, pis = 0, degrees = 0, found = 0, unsure = false;
    const need = t => {
        if (tokens[i++] !== t)
            throw new Error('syntax');
    };
    const over = (a, b) => b === 0 ? byZero() : a / b;
    // what a function is taken of: "30", "30 °", "2π/3", "(…)"
    const operand = () => {
        const bare = tokens[i] !== '(', was = pis;
        let v = unary();
        while (bare && /^[πℯ]$/.test(tokens[i] ?? ''))
            v *= unary();
        while (bare && pis > was && tokens[i] === '/' && /^\d/.test(tokens[i + 1] ?? ''))
            v = over(v, Number(tokens[(i += 2) - 1]));
        return v;
    };
    const trig = name => {
        const turns = pis, marks = degrees, angles = found;
        let x = operand();
        if (name[0] === 'a') {
            if (/sin|cos/.test(name) && Math.abs(x) > 1)
                refuse('Такого угла нет: синус и косинус бывают только от −1 до 1', 'There is no such angle: a sine and a cosine are only from −1 to 1', "Bunday burchak yo'q: sinus va kosinus faqat −1 dan 1 gacha bo'ladi");
            found++;
            const v = name === 'asin' ? Math.asin(x) : name === 'acos' ? Math.acos(x) : name === 'atan' ? Math.atan(x) : Math.PI / 2 - Math.atan(x);
            return radians ? v : tidy(v / RAD);
        }
        if (degrees > marks || !radians && pis === turns) {
            unsure ||= degrees === marks && found === angles && x !== 0;
            x = x % 360 * RAD;
        }
        const s = tidy(Math.sin(x)), c = tidy(Math.cos(x));
        if (name === 'tan' && !c || name === 'cot' && !s)
            refuse(`У этого угла нет ${name === 'tan' ? 'тангенса' : 'котангенса'}`, `This angle has no ${name === 'tan' ? 'tangent' : 'cotangent'}`, `Bu burchakning ${name === 'tan' ? 'tangensi' : 'kotangensi'} yo'q`);
        return name === 'sin' ? s : name === 'cos' ? c : tidy(name === 'tan' ? Math.tan(x) : c / s);
    };
    const call = name => {
        if (/sin|cos|tan|cot/.test(name))
            return trig(name);
        const x = operand();
        return name === 'ln' ? log(x, Math.E) : name === 'lg' ? log(x, 10) : name === 'abs' ? Math.abs(x) : name === 'fact' ? factorial(x) : x ** (name === 'sq' ? 2 : 3);
    };
    const atom = () => {
        const t = tokens[i++] ?? '';
        if (t === '(') {
            const v = add();
            need(')');
            return v;
        }
        if (t === 'π')
            return pis++, Math.PI;
        if (t === 'ℯ')
            return Math.E;
        if (t === '√')
            return root(2, operand());
        if (t === '~' || t === '_') {
            const n = signed(atom);
            return t === '~' ? root(n, operand()) : log(operand(), n);
        }
        if (/^[a-z]/.test(t)) {
            if (tokens[i] !== '^')
                return call(t);
            i++; // "sin ^ 2 30 °"
            const n = signed(atom);
            return call(t) ** n;
        }
        if (!/^\d/.test(t))
            throw new Error('syntax');
        return Number(t);
    };
    const signed = f => {
        if (tokens[i] !== '-')
            return f();
        i++;
        return -signed(f);
    };
    const power = () => {
        let v = atom();
        const marks = degrees;
        for (; /^[%!°]$/.test(tokens[i] ?? ''); i++) {
            if (tokens[i] === '°')
                degrees++;
            else
                v = tokens[i] === '%' ? v / 100 : factorial(v);
        }
        if (tokens[i] !== '^' || degrees > marks) // "синус 45 градусов в квадрате" squares the sine, not the angle
            return v;
        i++;
        const n = unary();
        if (v === 0 && n < 0)
            byZero();
        if (v < 0 && !Number.isInteger(n))
            refuse('Отрицательное число в дробную степень не возвести', 'A negative number has no fractional power', "Manfiy sonni kasr darajaga ko'tarib bo'lmaydi");
        return v ** n;
    };
    const unary = () => signed(power);
    const mul = () => {
        let v = unary();
        for (;;) {
            const t = tokens[i] ?? '';
            if (t === '*' || t === '/') {
                i++;
                v = t === '*' ? v * unary() : over(v, unary());
            } else if (STARTS.test(t)) {
                v *= unary();
            } else {
                return v;
            }
        }
    };
    const add = () => {
        let v = mul();
        while (tokens[i] === '+' || tokens[i] === '-')
            v = tokens[i++] === '+' ? v + mul() : v - mul();
        return v;
    };
    const v = add();
    if (i !== tokens.length || Number.isNaN(v))
        return null;
    return {v, unsure, angle: /^a(sin|cos|tan|cot)$/.test(tokens[0]) && !tokens.slice(1).some(t => /^([a-z]+|[+*/^])$/.test(t))};
}

export function number(v) {
    if (!Number.isFinite(v))
        return null;
    if (Math.abs(v) >= 1e15 || v && Math.abs(v) < 1e-6)
        return v.toExponential(4).replace(/\.?0*e/, 'e').replace('.', tr(',', '.', ',')).replace(/e\+?(-?)(\d+)$/, (_, m, n) => ` × 10${m && '⁻'}${[...n].map(d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]).join('')}`);
    const [whole, rest] = String(Number(v.toFixed(Math.abs(v) < 1 ? 6 : 4))).split('.');
    return whole.replace(/\B(?=(\d{3})+$)/g, whole.replace('-', '').length > 4 ? tr(' ', ',', ' ') : '') + (rest ? tr(',', '.', ',') + rest : '');
}

const NTH = [/^(перв|1st|first)/, /^(втор|second|2nd)/, /^(трет|third|3rd)/, /^(четверт|fourth)/, /^(пят|fifth)/, /^(шест|sixth)/, /^(седьм|seventh)/, /^(восьм|eighth)/, /^(девят|ninth)/, /^(десят|tenth)/];
// "третьей", "4-й", "4", "10th" -> 3, 4, 4, 10
const nth = w => parseInt(w, 10) || NTH.findIndex(re => re.test(w)) + 1;
const OF = '(?: (?:от|из|of|угла|числа|an?|the|angle|number))*';
const DEGREE = '(\\d+(?:-?[а-я]{1,2}|st|nd|rd|th)?|[а-я]+(?:ой|ей)|[a-z]+(?:th|rd|nd|st))';
// whole words only; the order matters: "арксинус" before "синус"
const WORDS = [
    [`(?:корень|корня|корню) ${DEGREE} степени${OF}`, (_, n) => `~ ${nth(n)}`], [`${DEGREE} root${OF}`, (_, n) => `~ ${nth(n)}`],
    [`(?:кубическ[а-я]+ кор(?:ень|ня)|кор(?:ень|ня) кубическ[а-я]+|cub(?:e|ic) root|cbrt|∛)${OF}`, '~ 3'],
    [`(?:(?:квадратн[а-я]+ )?(?:корень|корня|корнем)(?: квадратн[а-я]+)?|square root|root|sqrt)${OF}`, '√'],
    [`в (минус |- ?)?${DEGREE} степен[ьи]`, (_, m, n) => `^ ${m ? '-' : ''}${nth(n)}`], [`(?:raised )?to the (minus |- ?)?${DEGREE}(?: power)?`, (_, m, n) => `^ ${m ? '-' : ''}${nth(n)}`],
    ['в квадрате?|squared|²', '^ 2'], ['в кубе?|cubed|³', '^ 3'], ['в степен[ьи]|(?:raised )?to the power(?: of)?|\\*\\s*\\*', '^'],
    [`квадрат${OF}|square${OF}`, 'sq'], [`куб${OF}|cube${OF}`, 'cu'], [`модул[ья]${OF}|absolute value${OF}|abs`, 'abs'],
    ['(?<=[\\d)] ?)(?:факториал|factorial)(?! ?[\\d(])', '!'], [`факториал[а]?${OF}|factorial${OF}`, 'fact'],
    [`(?:арк|arc ?|inverse |a)(?:синус[а]?|sine?)${OF}`, 'asin'], [`(?:арк|arc ?|inverse |a)(?:косинус[а]?|cos(?:ine)?)${OF}`, 'acos'],
    [`(?:арк|arc ?|inverse |a)(?:котангенс[а]?|ctg|cot(?:an(?:gent)?)?)${OF}`, 'acot'], [`(?:арк|arc ?|inverse |a)(?:тангенс[а]?|tg|tan(?:gent)?)${OF}`, 'atan'],
    [`(?:косинус[а]?|cos(?:ine)?)${OF}`, 'cos'], [`(?:синус[а]?|sine?)${OF}`, 'sin'], [`(?:котангенс[а]?|ctg|cot(?:an(?:gent)?)?)${OF}`, 'cot'], [`(?:тангенс[а]?|tg|tan(?:gent)?)${OF}`, 'tan'],
    [`(?:логарифм[а]?|log(?:arithm)?) (?:по основанию|(?:to the )?base) (\\S+)${OF}`, '_ $1'], [`(?:логарифм[а]?|log(?:arithm)?)${OF} (.+?) (?:по основанию|(?:to the )?base) (\\S+)`, '_ $2 ($1)'],
    [`(?:натуральн[а-я]+ логарифм[а]?|natural log(?:arithm)?|ln)${OF}`, 'ln'], [`(?:двоичн[а-я]+ логарифм[а]?|binary log(?:arithm)?)${OF}`, '_ 2'], [`log ?_ ?(\\d+)${OF}`, '_ $1'], [`log(2|10)(?= )${OF}`, '_ $1'],
    [`(?:(?:десятичн[а-я]+ )?логарифм[а]?|(?:common )?log(?:arithm)?|lg)${OF}`, 'lg'],
    ['(?:число |the number )?(?:пи|pi|π)', 'π'], ['(?:экспонент[аы]|exp)', 'ℯ ^'], ['(?:число |the number )?(?:e|е(?= ?\\^)|(?<=число )е)(?!\\d)', 'ℯ'], ['пополам', '/ 2'],
    ['(?:умнож|помнож|множ)[а-я]*(?: на)?|multiplied by|times|[×·хx](?=\\s*[\\d(√πℯ])', '*'], ['(?:раздел|подел|дел)[а-я]*(?: на)?|divided by|over|[÷:]', '/'],
    ['дважды', '2 *'], ['трижды', '3 *'], ['плюс|прибав[а-я]*|plus', '+'], ['минус|отн(?:ять|ими)|вычесть|minus|[−–—]', '-'],
    ['процент(?:а|ов)? (?:от|из)|percent of|% ?(?:от|из|of)', '% *'], ['процент(?:а|ов)?|percent', '%'], ['градус(?:а|ов)?|degrees?|deg|°', '°'],
].map(([re, to]) => [new RegExp(`(?<![a-zа-я])(?:${re})(?![a-zа-я])`, 'g'), typeof to === 'string' ? ` ${to} ` : (...a) => ` ${to(...a)} `]);
// "раздели 100 на 4", "прибавь 5 к 10", "сумма 5 и 7"
const TELLS = [
    [/^(?:раздели|подели|разделить|поделить|divide) (.+) (?:на|by) (.+)$/, '($1) / ($2)'], [/^(?:умножь|умножить|помножь|multiply) (.+) (?:на|by) (.+)$/, '($1) * ($2)'],
    [/^(?:прибавь|прибавить|добавь|add) (.+) (?:к|to) (.+)$/, '($2) + ($1)'], [/^(?:вычти|вычесть|отними|отнять|subtract) (.+) (?:из|от|from) (.+)$/, '($2) - ($1)'],
    [/^(?:сложи|сложить|сумма|add|(?:the )?sum of) (.+) (?:и|с|and) (.+)$/, '($1) + ($2)'], [/^(?:произведение|(?:the )?product of) (.+) (?:и|на|and) (.+)$/, '($1) * ($2)'],
    [/^(?:разность|(?:the )?difference (?:between|of)) (.+) (?:и|and) (.+)$/, '($1) - ($2)'], [/^частное (.+) и (.+)$/, '($1) / ($2)'],
];
const ASKS = /^(?:(?:а |ну )?(?:сколько (?:это )?будет|сколько|посчитай|подсчитай|вычисли|реши|чему (?:равн[оаы]?|равен|равняется)|what is|whats|what's|how much is|calculate|compute|count)(?: мне)?\s+)/;
const ASIDE = /^(?:(?:а|ну|скажи|подскажи|найди|найти|извлеки|извлечь|выведи|возведи|возвести|какой|мне|пожалуйста|tell me|find|the|значение|value of)[\s,]+|из[ -]под (?=корня))+/;
const SHARE = /^(?:сколько процентов|какой процент|what percent(?:age)?(?: is)?)(?: составля[а-я]+)? (\d+(?:[.,]\d+)?) (?:от|из|of) (\d+(?:[.,]\d+)?)$/;
const ANGLE = / (?:a?(?:sin|cos|tan|cot)) /;

// "ноль целых пять десятых", "3 point 1 4", "полтора" -> 0.5, 3.14, 1.5
const fractions = t => t.replace(/(\d+) цел(?:ая|ых|ые)(?: и)? (\d+) (десят|сот|тысячн)(?:ая|ых|ые)/g, (_, a, b, k) => `${a}.${b.padStart(k === 'десят' ? 1 : k === 'сот' ? 2 : 3, '0')}`)
    .replace(/(\d+) (десят|сот|тысячн)(?:ая|ых|ые)/g, (_, b, k) => `0.${b.padStart(k === 'десят' ? 1 : k === 'сот' ? 2 : 3, '0')}`)
    .replace(/(\d+) point (\d(?: \d)*)/g, (_, a, b) => `${a}.${b.replaceAll(' ', '')}`).replace(/полтора|полторы/g, '1.5');

// "сколько будет 15 процентов от 3000" -> "450", "синус 30 градусов" -> "0,5", "корень третьей степени из 27" -> "3"
export function calc(text) {
    let t = text.replace(/(\s(равно|equals)\s*|[?=\s])+$/g, '').trim();
    // "5!" is a factorial, "сколько будет 2 + 2!" is a loud voice
    const loud = /^\D*\d+!$/.test(t) && !/[-+*/^]/.test(t);
    t = t.replace(loud ? /^$/ : /[?!=\s]+$/, '').replace(ASIDE, '');
    const asked = ASKS.test(t);
    const share = SHARE.exec(digits(t));
    if (share) {
        const [a, b] = share.slice(1).map(x => Number(x.replace(',', '.')));
        return b ? `${number(a / b * 100)}%` : tr('На ноль делить нельзя', 'You cannot divide by zero', "Nolga bo'lib bo'lmaydi");
    }
    t = t.replace(ASKS, '').replace(ASIDE, '').replace(/([*/:÷+()^%!°²³√∛π]|(?<![a-zа-я])[×·хx](?![a-zа-я]))/g, ' $1 ').replace(/([a-zа-я])(?=\d)(?<!log)/g, '$1 ').replace(/\s+/g, ' ').trim();
    t = fractions(digits(t)).replace(/(\d),(?=\d)/g, '$1.');
    for (const [re, to] of TELLS)
        t = t.replace(re, to);
    const radians = /(?<![a-zа-я])(?:рад|радиан[а-я]*|rad|radians?)(?![a-zа-я])/.test(t);
    let e = ` ${t} `.replace(/ (?:(?:в|in) )?(?:рад|радиан[а-я]*|rad|radians?)(?= )/g, ' ');
    for (const [re, to] of WORDS)
        e = e.replace(re, to);
    e = e.replace(/\s+/g, ' ').replace(/π на (?=\d)/g, 'π / ').replace(/(\d) на (?=\d)/g, '$1 * ').replace(/(\d) (?=\d{3}(\D|$))/g, '$1');
    const angles = ANGLE.test(e), works = /[-+*/^√%!~_]|\d ?[πℯ]|[a-z]{2}/.test(e);
    if (/[πℯ]/.test(e.trim()) && e.trim().length === 1)
        return asked ? (e.trim() === 'π' ? Math.PI : Math.E).toFixed(8).replace('.', tr(',', '.', ',')) : null;
    if (!/[\dπℯ]/.test(e) || !works || !angles && (radians || e.includes('°')) || !asked && !/[-+*/^√%~_].*[\dπℯ]|[√!]|\d ?[πℯ]|[a-z]{2}/.test(e) || !asked && /^\d+([-/]\d+)+$/.test(text.trim()))
        return null;
    // "200 + 10 %" means ten percent of these 200
    e = e.trim().replace(/^([\d.\s+*/()-]*[\d)])\s*([+-])\s*(\d+(?:\.\d+)?)\s*%$/, '($1) * (1 $2 $3 / 100)');
    let got;
    try {
        got = evaluate(e, radians);
    } catch (err) {
        return err instanceof Refusal ? err.message : null;
    }
    if (!got)
        return null;
    const v = number(got.v);
    if (v === null)
        return tr('Это число слишком большое даже для меня', 'This number is too big even for me', 'Bu son hatto men uchun ham juda katta');
    if (got.angle)
        return radians ? `${v} ${tr('рад', 'rad', 'rad')}` : `${v}°`;
    return got.unsure ? `${v} ${tr('(угол в градусах)', '(the angle is in degrees)', '(burchak gradusda)')}` : v;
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
    ['angle', 1, /^(градус(?:а|ов|ы|ах)?|degrees?)$/, '°', '°'], ['angle', 180 / Math.PI, /^(радиан\S*|рад|radians?|rad)$/, 'рад', 'rad'],
    ['temp', 'c', /^((?:градус\S* )?(?:цельси\S*|по цельсию)|(?:degrees )?celsius)$/, '°C', '°C'], ['temp', 'f', /^((?:градус\S* )?(?:фаренгейт\S*|по фаренгейту)|(?:degrees )?fahrenheit)$/, '°F', '°F'],
];
// in Uzbek a noun after a number has one form
const UZ_UNITS = {cm: 'sm', mile: 'mil', inch: 'dyuym', foot: 'fut', lb: 'funt', oz: 'unsiya', s: 'son', min: 'daq', h: 'soat', day: 'kun', week: 'hafta'};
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
        return `${number(x)} ${tr(ru[1] ? Number.isInteger(x) ? plural(x, ...ru) : ru[1] : ru[0], en[1] && x !== 1 ? en[1] : en[0], UZ_UNITS[en[0]] ?? en[0])}`;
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
const longDay = d => d.toLocaleDateString(tr('ru-RU', 'en-GB', 'uz-Latn-UZ'), {weekday: 'long', day: 'numeric', month: 'long'}).replace(/^./, c => c.toUpperCase());

export function daysUntil(text, now = new Date()) {
    const day = dayOf(text, now);
    if (!day)
        return null;
    const n = Math.round((day - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
    return n ? `${n} ${tr(plural(n, 'день', 'дня', 'дней'), n === 1 ? 'day' : 'days', 'kun')}. ${longDay(day)}` : tr('Это сегодня!', 'It is today!', 'Bu bugun!');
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
    ['Почему призраки плохо врут? Их видно насквозь', 'Why are ghosts bad liars? You can see right through them', "Nega arvohlar yolg'on gapira olmaydi? Ularning ichi ko'rinib turadi"],
    ['Программист ставит на ночь два стакана: с водой, если захочет пить, и пустой, если не захочет', 'A programmer takes two glasses to bed: a full one in case he gets thirsty, and an empty one in case he does not', "Dasturchi kechasi yoniga ikkita stakan qo'yadi: suvlisini, agar chanqasa, bo'shini, agar chanqamasa"],
    ['В мире 10 типов людей: те, кто понимает двоичный код, и те, кто нет', 'There are 10 kinds of people: those who understand binary and those who do not', 'Dunyoda 10 xil odam bor: ikkilik kodni tushunadiganlar va tushunmaydiganlar'],
    ['Мой любимый день недели? Жутница', 'My favourite day of the week? Fright-day', "Hafta kunlaridan qaysi biri eng yoqadi? Bu-shanba!"],
    ['Я бы рассказал шутку про UDP, но не уверен, что она дойдёт', 'I would tell you a UDP joke, but you might not get it', "UDP haqida hazil aytardim-u, yetib borishiga ishonchim yo'q"],
    ['Что призрак ест на завтрак? Бу-терброд', 'What does a ghost have for breakfast? Boo-berries', "Arvoh nonushtaga nima yeydi? Bu-g'irsoq"],
    ['Компьютер опять завис. Обычно это моя работа: висеть', 'The computer is hanging again. That is usually my job', "Kompyuter yana qotib qoldi. Rostini aytsam, uni men qo'rqitdim"],
    ['У меня отличная фигура: целых шестнадцать пикселей в ширину', 'I am in great shape: a whole sixteen pixels wide', "Qomatim zo'r: eni naq o'n olti piksel"],
    ['Почему я не хожу в спортзал? Я и так лёгкий', 'Why do I skip the gym? I am light enough already', 'Nega sport zaliga bormayman? Shundoq ham yengilman'],
    ['Оптимист видит стакан наполовину полным, а программист видит, что стакан вдвое больше, чем нужно', 'The optimist sees the glass half full. The programmer sees a glass twice as big as needed', "Optimist stakanni yarmigacha to'la deb biladi, dasturchi esa stakan keragidan ikki baravar katta deb biladi"],
];

export const SKILLS = () => tr('Без интернета: громкость, яркость, окна, музыка, таймер и будильник, счёт, заметки, скриншот, программы и папки.\nС ключом ИИ отвечу на любой вопрос',
    'Without the internet: volume, brightness, windows, music, timers and alarms, sums, notes, screenshots, programs and folders.\nWith an AI key I answer any question', "Internetsiz: ovoz, yorqinlik, oynalar, musiqa, taymer va budilnik, hisob-kitob, qaydlar, skrinshot, dasturlar va papkalar.\nAI kaliti bilan istalgan savolga javob beraman");

export function chat(kind, {arg = null, rnd = Math.random, now = new Date(), name = ''} = {}) {
    const pick = list => list[Math.floor(rnd() * list.length)];
    switch (kind) {
    case 'joke': {
        const [ru, en, uz] = pick(JOKES);
        return tr(ru, en, uz);
    }
    case 'coin': return pick([tr('Орёл!', 'Heads!', 'Gerb!'), tr('Решка!', 'Tails!', 'Raqam!')]);
    case 'dice': return tr(`Выпало ${1 + Math.floor(rnd() * 6)}`, `You rolled a ${1 + Math.floor(rnd() * 6)}`, `${1 + Math.floor(rnd() * 6)} tushdi`);
    case 'random': return String(arg[0] + Math.floor(rnd() * (arg[1] - arg[0] + 1)));
    case 'choose': return pick([tr(`Я за «${pick(arg)}»`, `I say “${pick(arg)}”`, `Men «${pick(arg)}»ni tanlayman`)]);
    case 'mood': return pick([tr('Отлично, парю! А у тебя?', 'Great, just floating! And you?', "Zo'r, suzib yuribman! O'zingchi?"), tr('Светюсь потихоньку. Чем помочь?', 'Glowing along. What can I do?', 'Sekin-asta nur sochib turibman. Nima yordam kerak?'), tr('Хорошо, когда ты рядом', 'Good, now that you are here', "Sen yonimda bo'lsang, yaxshi")]);
    case 'who': return tr(`Я ${name || 'призрачок'}, твой маленький призрак. Живу на рабочем столе и помогаю`, `I am ${name || 'Ghostling'}, your little ghost. I live on the desktop and help`, `Men ${name || 'Arvohcha'}, sening kichkina arvohingman. Ish stolida yashayman va yordam beraman`);
    case 'skills': return SKILLS();
    case 'night': return pick([tr('Спокойной ночи!', 'Good night!', 'Xayrli tun!'), tr('Сладких снов! Я посторожу', 'Sweet dreams! I will keep watch', "Shirin tushlar! Men qo'riqlab turaman")]);
    case 'bye': return tr('Пока! Я рядом', 'Bye! I am around', 'Xayr! Men shu yerdaman');
    case 'love': return pick(['♥', tr('И я тебя!', 'Love you too!', 'Men ham seni!'), tr('Ой, я сейчас засвечусь', 'Oh, you make me glow', 'Voy, hozir porlab ketaman')]);
    case 'praise': return pick([tr('Стараюсь!', 'I do my best!', 'Harakat qilyapman!'), tr('Спасибо, приятно!', 'Thank you!', 'Rahmat, yoqimli!')]);
    case 'tomorrow': return dayFromNow(1, now);
    }
    return null;
}

// 16 letters and digits without the ones that look alike; bytes: random numbers 0..255 from the system
// what is known about the computer -> words. d: {memory: {free, all}, disk: {free, all}, cpu, temperature, uptime, online}; bytes, percent, seconds
export function computerText(kind, d) {
    const gb = v => number(Math.round(v / 1e8) / 10), room = v => `${gb(v.free)} ${tr('из', 'of', '/')} ${gb(v.all)}`;
    switch (kind) {
    case 'memory': return tr(`Памяти свободно ${room(d.memory)} ГБ`, `Memory: ${room(d.memory)} GB free`, `Xotirada bo'sh joy: ${room(d.memory)} GB`);
    case 'disk': return d.disk ? tr(`На диске свободно ${room(d.disk)} ГБ`, `Disk: ${room(d.disk)} GB free`, `Diskda bo'sh joy: ${room(d.disk)} GB`) : tr('Диск посмотреть не вышло', 'I cannot see the disk', "Diskni ko'ra olmadim");
    case 'cpu': return tr(`Процессор занят на ${Math.round(d.cpu)}%`, `The processor is ${Math.round(d.cpu)}% busy`, `Protsessor ${Math.round(d.cpu)}% band`);
    case 'temperature': return Number.isFinite(d.temperature) ? tr(`Процессор ${Math.round(d.temperature)}°`, `The processor is at ${Math.round(d.temperature)}°`, `Protsessor ${Math.round(d.temperature)}°`)
        : tr('Температуру здесь не узнать', 'I cannot read the temperature here', "Bu yerda haroratni bilib bo'lmaydi");
    case 'uptime': return tr('Компьютер работает ', 'The computer has been on for ', 'Kompyuter ishlab turibdi: ') + fmtSeconds(Math.round(d.uptime / 60) * 60);
    case 'online': return d.online ? tr('Да, интернет есть', 'Yes, we are online', 'Ha, internet bor') : tr('Нет, интернета нет', 'No, there is no internet', "Yo'q, internet yo'q");
    case 'system': return ['cpu', ...Number.isFinite(d.temperature) ? ['temperature'] : [], 'memory', ...d.disk ? ['disk'] : []].map(k => computerText(k, d)).join('\n');
    }
    return null;
}

export function password(bytes) {
    const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789-_+=!?@#%';
    return [...bytes].filter(b => b < 256 - 256 % abc.length).slice(0, 16).map(b => abc[b % abc.length]).join('');
}
