// Uzbek quick commands: each Uzbek phrase is retold as the Russian command it means, and quick.js does that one.
// So both languages do exactly the same things. Input is clean() output: lower case Latin; the ear often
// drops the apostrophe (qoy for qo'y) and slips an "i" in (ovozini for ovozni), so both are allowed.
// Pure: tested with gjs -m tests/run.js.

// "o'ttizga" -> "30 ga", "ikki yuz ellikning" -> "250 ning"
const NUMBERS = {nol: 0, bir: 1, ikki: 2, uch: 3, tort: 4, besh: 5, olti: 6, yetti: 7, sakkiz: 8, toqqiz: 9, on: 10, yigirma: 20, ottiz: 30,
    qirq: 40, ellik: 50, oltmish: 60, yetmish: 70, sakson: 80, toqson: 90, yuz: 100, ming: 1000};
const NUMBER = new RegExp(`^(${Object.keys(NUMBERS).join('|')})(ga|da|dan|ni|ning|ta|tasi|inchi|nchi)?$`);
const DIGITS = /^(\d+)(ga|da|dan|ni|ning|ta)$/;

export function uzDigits(text) {
    const words = text.split(' '), out = [];
    let sum = null, part = 0, last = 0;
    const flush = () => {
        if (sum !== null)
            out.push(String(sum + part));
        sum = null;
        part = last = 0;
    };
    words.forEach((w, i) => {
        const d = DIGITS.exec(w);
        if (d) {
            flush();
            out.push(d[1], d[2]);
            return;
        }
        const m = NUMBER.exec(w.replace(/'/g, ''));
        // "uch" is also "fly": a number only before more words
        if (!m || m[1] === 'uch' && !m[2] && i === words.length - 1) {
            flush();
            out.push(w);
            return;
        }
        const n = NUMBERS[m[1]];
        if (sum !== null && n < 100 && last && last < 100 && !(last >= 10 && n < 10))
            flush(); // "besh olti" are two numbers
        sum ??= 0;
        if (n === 100)
            part = (part || 1) * 100;
        else if (n === 1000) {
            sum += (part || 1) * 1000;
            part = 0;
        } else
            part += n;
        last = n;
        if (m[2]) {
            flush();
            out.push(m[2]);
        }
    });
    flush();
    return out.join(' ');
}

const APPS = {telegram: 'телеграм', telegramm: 'телеграм', xrom: 'хром', chrome: 'хром', firefox: 'фаерфокс', spotify: 'спотифай', discord: 'дискорд', steam: 'стим',
    terminal: 'терминал', kalkulyator: 'калькулятор', sozlamalar: 'настройки', kalendar: 'календарь', kamera: 'камеру', brauzer: 'браузер', whatsapp: 'ватсап', vatsap: 'ватсап'};
const FOLDERS = {yuklanmalar: 'загрузки', yuklamalar: 'загрузки', hujjatlar: 'документы', rasmlar: 'картинки', suratlar: 'картинки', videolar: 'видео', 'ish stoli': 'рабочий стол', savat: 'корзину', fayllar: 'файлы'};
const WEAR = {toj: 'корону', "sehrgar qalpog'i": 'шляпу волшебника', "bayram qalpog'i": 'праздничный колпак', shapka: 'шапку', "to'qima shapka": 'шапку', silindr: 'цилиндр', gul: 'цветок', bant: 'бант',
    'nur halqa': 'нимб', shoxlar: 'рожки', kepka: 'кепку', qovoq: 'тыкву', "ko'zoynak": 'очки', "qora ko'zoynak": 'темные очки', monokl: 'монокль', "mo'ylov": 'усы', niqob: 'маску', sharf: 'шарф',
    babochka: 'бабочку', medal: 'медаль', "qo'ng'iroqcha": 'колокольчик', girlyanda: 'гирлянду'};
const UNITS = {daqiqa: 'минут', soniya: 'секунд', sekund: 'секунд', soat: 'часов'};
const noun = s => s.replace(/'?(lar)?i?(ni|ga)$/, '$1'); // "telegramni" -> "telegram", "yuklanmalarni" -> "yuklanmalar"
const plainKey = s => s.replace(/'/g, '');
const lookup = (map, s) => Object.entries(map).find(([k]) => plainKey(k) === plainKey(s))?.[1];

// a pattern with every ' optional, matched against the whole phrase
// and the ear's usual slips: yig' heard as "yeik", musiqa as "musika", a verb with an "-ib" or "-di" ending
const R = src => new RegExp(`^(?:${src.replace(/'/g, "'?").replace(/yig'\?/g, "(?:yig'?|yeik|yik|yiq)").replace(/musiqa/g, 'musi[qk]a')
    .replace(/qulfla/g, 'qulflab?').replace(/eslat/g, '(?:eslat|eslab|esladi)')})$`);
const RULES = [
    // windows
    [R("(?:hamma |barcha |butun )?oynalari?ni (?:yig'|yashir|kichraytir)(?:ib qo'y|ing)?|ish stoli?ni ko'rsat"), 'сверни все окна'],
    [R('(?:hamma |barcha )?oynalari?ni (?:qaytar|tikla|qayta och)(?:ing)?'), 'верни окна'],
    [R("(?:bu |shu )?oynani (?:yig'|yashir|kichraytir)"), 'сверни окно'],
    [R('(?:bu |shu )?oynani yop'), 'закрой окно'],
    [R('(?:bu |shu )?oynani kattalashtir'), 'разверни окно'],
    [R("to'liq ekran(?: qil)?"), 'полный экран'],
    [R("oynani (chap|o'ng)ga(?: o'tkaz| sur)?"), m => /^o/.test(m[1]) ? 'окно вправо' : 'окно влево'],
    [R("oynani (?:boshqa|ikkinchi) (?:ekran|monitor)ga(?: o'tkaz| ko'chir)?"), 'перенеси окно на другой экран'],
    [R("(?:barcha |hamma )?oynalarni ko'rsat"), 'покажи все окна'],
    [R('keyingi ish stoli'), 'следующий рабочий стол'],
    [R("(?:skrinshot|ekran surati)(?: ol| qil)?|ekranni suratga ol"), 'скриншот'],
    // sound and screen
    [R("(?:ovozi?ni |musiqani )?(?:balandlat|ko'tar|oshir|balandroq qil)(?:ib)?(?:ing)?|balandroq"), 'громче'],
    [R("(?:ovozi?ni |musiqani )?(?:pasaytir|kamaytir|pastroq qil)(?:ib)?(?:ing)?|pastroq"), 'тише'],
    [R("ovozi?ni (\\d+)(?: foiz)?(?: ga|ga)? qo'y(?:ing)?"), m => `громкость на ${m[1]}`],
    [R("ovozi?ni o'chir(?:ing)?|ovozsiz qil"), 'выключи звук'],
    [R('ovozi?ni (?:yoq|qaytar)(?:ing)?'), 'включи звук'],
    [R("mikrofonni o'chir"), 'выключи микрофон'],
    [R('mikrofonni yoq'), 'включи микрофон'],
    [R("yorqinlikni (?:oshir|ko'tar)|yorqinroq qil"), 'ярче'],
    [R('yorqinli(?:k|gi)ni (?:pasaytir|pasaydi|kamaytir)'), 'темнее'],
    [R("yorqinlikni (\\d+)(?: foiz)?(?: ga|ga)? qo'y"), m => `яркость на ${m[1]}`],
    [R("(?:pastga|quyiga) (?:tushir|tush|aylantir|sur)"), 'прокрути вниз'],
    [R("(?:yuqoriga|tepaga) (?:chiq|ko'tar|aylantir|sur)"), 'прокрути вверх'],
    [R("keyingi (?:vkladka|tab|varaq)(?:ga o't)?"), 'следующая вкладка'],
    [R("oldingi (?:vkladka|tab|varaq)(?:ga o't)?"), 'предыдущая вкладка'],
    [R("yangi (?:vkladka|tab|varaq)(?: och)?"), 'новая вкладка'],
    [R("orqaga(?: qayt)?"), 'назад'],
    [R('oldinga'), 'вперед'],
    [R("(qorong'i|tungi|yorug'|kunduzgi) (?:mavzu|tema)(?:ni yoq| qil)?"), m => /^(?:qorong|tungi)/.test(m[1]) ? 'темная тема' : 'светлая тема'],
    [R("tungi (?:yorug'lik|rejim)ni (yoq|o'chir)"), m => m[1] === 'yoq' ? 'включи ночной свет' : 'выключи ночной свет'],
    // music
    [R("(?:musiqa|musiqani|qo'shiq) (?:qo'y|yoq|qo'yib ber|chal)(?:ing)?"), 'включи музыку'],
    [R("pauza(?: qil)?|(?:musiqani |qo'shiqni )?to'xtat|(?:musiqa|qo'shiq)ni o'chir"), 'пауза'],
    [R("(?:musiqani )?davom ettir"), 'продолжи музыку'],
    [R("keyingi(?: qo'shiq| trek)?(?:ni qo'y)?"), 'следующий трек'],
    [R("oldingi(?: qo'shiq| trek)?(?:ni qo'y)?"), 'предыдущий трек'],
    [R("nima chalinyapti|bu qanday qo'shiq"), 'что играет'],
    // the computer
    [R('(?:kompyuter|ekran)ni qulfla|qulfla'), 'заблокируй компьютер'],
    [R("kompyuterni o'chir"), 'выключи компьютер'],
    [R("kompyuterni (\\d+) (daqiqa|soat)dan (?:keyin|so'ng) o'chir"), m => `выключи компьютер через ${m[1]} ${UNITS[m[2]]}`],
    [R('kompyuterni qayta (?:ishga tushir|yukla)'), 'перезагрузи компьютер'],
    [R("kompyuterni (?:uxlat|uyqu rejimiga o'tkaz)"), 'усыпи компьютер'],
    [R("o'chirishni bekor qil"), 'отмени выключение'],
    [R('protsessor (?:yuklamasi|qancha yuklangan|band)'), 'загрузка процессора'],
    [R('(?:protsessor|kompyuter) harorati(?: qancha)?'), 'температура процессора'],
    [R('kompyuter qalay|kompyuter holati'), 'как там компьютер'],
    [R('kompyuter qancha (?:vaqtdan beri|vaqt) ishlayapti'), 'сколько работает компьютер'],
    [R('bezovta qilma'), 'не беспокоить'],
    [R("(wi[ -]?fi|vay ?fay|bluetooth|blyutuz)(?: ?'?ni)? (yoq|o'chir)"), m => `${m[2] === 'yoq' ? 'включи' : 'выключи'} ${/^b/.test(m[1]) ? 'bluetooth' : 'wifi'}`],
    [R('savatni tozala'), 'очисти корзину'],
    [R('xotira qancha(?: qoldi)?'), 'сколько памяти'],
    [R("diskda qancha joy (?:bor|qoldi)"), 'сколько места'],
    [R('internet bormi|internet ishlayaptimi'), 'есть интернет'],
    // time
    [R("(?:taymer(?:ni)? )?(\\d+|yarim) (daqiqa|soniya|sekund|soat)(?: ga|ga|da)?(?: taymer(?:ni)?)?(?: qo'y| yoq)?"), (m, t) => /taymer/.test(t) ? (m[1] === 'yarim' ? 'таймер на полчаса' : `таймер на ${m[1]} ${UNITS[m[2]]}`) : null],
    [R("(\\d+) (daqiqa|soat)dan (?:keyin|so'ng) (.+?)(?: deb)? eslat(?:ib qo'y)?"), m => `напомни через ${m[1]} ${UNITS[m[2]]} ${m[3].replace(/(ish)ni$/, '$1')}`],
    [R("sekundomer(?:ni)? (?:yoq|ishga tushir)|vaqtni o'lcha"), 'запусти секундомер'],
    [R("sekundomerni to'xtat"), 'останови секундомер'],
    [R("eslatmalarim|eslatmalarni ko'rsat|qanday eslatmalar bor"), 'мои напоминания'],
    // a clock time: the cleaner has turned "7:30" into "7 30"
    [R("(?:soat )?(\\d{1,2}(?:[: ]\\d\\d)?) ?ga budilnik(?: qo'y)?|budilnik(?:ni)? (?:soat )?(\\d{1,2}(?:[: ]\\d\\d)?) ?ga(?: qo'y)?"), m => `будильник на ${m[1] ?? m[2]}`],
    [R("soat (\\d{1,2}(?:[: ]\\d\\d)?) ?da (.+?)(?: deb)? eslat(?:ib qo'y)?"), m => `напомни в ${m[1]} ${m[2].replace(/(ish)ni$/, '$1')}`],
    [R("(?:barcha |hamma )?(?:eslatmalar|taymerlar)ni (?:o'chir|bekor qil)"), 'отмени напоминания'],
    [R("soat nechi?a?(?: bo'ldi)?|vaqt qancha"), 'который час'],
    [R("bugun (?:sana|nechanchi|qaysi kun)(?: necha)?|bugun necha"), 'какое сегодня число'],
    // himself
    [R("(?:bu yerga|menga|yonimga) (?:uch|kel)"), 'лети сюда'],
    [R('aylanib uch|ucha qol'), 'полетай'],
    [R("ertagacha yashirin|yo'qol"), 'спрячься до завтра'],
    [R("qiyofangni o'zgartir|meni hayron qoldir"), 'удиви меня'],
    [R('hammasini yech'), 'сними все'],
    [R('(.+?)ni yech(?:ib ol)?'), m => lookup(WEAR, m[1]) ? `сними ${lookup(WEAR, m[1])}` : null],
    [R('(.+?)(?:ni)? (?:kiy|tak|taq)(?:ib ol)?'), m => lookup(WEAR, m[1]) ? `надень ${lookup(WEAR, m[1])}` : null],
    // talk
    [R("salom|assalomu? alaykum|xayrli (?:tong|kun|kech)"), 'привет'],
    [R('(?:katta )?rahmat|tashakkur'), 'спасибо'],
    [R("qalaysan|qalesan|ishlar qalay|yaxshimisan|nima gap"), 'как дела'],
    [R('sen kimsan|isming nima'), 'кто ты'],
    [R('nima qila olasan|yordam'), 'что ты умеешь'],
    [R("xayrli tun"), 'спокойной ночи'],
    [R("xayr|ko'rishguncha"), 'пока'],
    [R("barakalla|zo'r|qoyil"), 'молодец'],
    [R('(?:hazil|latifa) (?:ayt|qil)'), 'расскажи шутку'],
    [R('tanga tashla'), 'подбрось монетку'],
    [R('kubik tashla'), 'брось кубик'],
    [R("batareya(?: qancha| necha foiz)?|zaryad qancha"), 'сколько заряда'],
    [R("parol (?:o'ylab top|yarat)"), 'придумай пароль'],
    // sums
    [R("(\\d+) ning (\\d+) foizi(?: qancha)?"), m => `${m[2]} процентов от ${m[1]}`],
    [R("(\\d+) ga (\\d+) ni qo'sh"), m => `${m[1]} + ${m[2]}`],
    [R("(\\d+) dan (\\d+) ni ayir"), m => `${m[1]} - ${m[2]}`],
    [R("(\\d+) ni (\\d+) ga ko'paytir"), m => `${m[1]} * ${m[2]}`],
    [R("(\\d+) ni (\\d+) ga bo'l"), m => `${m[1]} / ${m[2]}`],
    [R("(\\d+) (qo'shuv|plyus|minus|ayiruv|ko'paytiruv|karra|bo'luv) (\\d+)(?: qancha)?"), m => `${m[1]} ${{minus: '-', ayiruv: '-', "ko'paytiruv": '*', karra: '*', "bo'luv": '/'}[m[2]] ?? '+'} ${m[3]}`],
    // search, open, close: last, they take any name
    [R('youtubeda (.{2,80}) (?:qidir|top)'), m => `найди на youtube ${m[1]}`],
    [R('internetda (.{2,80}) (?:qidir|top)'), m => `загугли ${m[1]}`],
    [R("([a-z0-9' .-]{2,30}?) (?:och|ishga tushir)(?:ing)?"), m => {
        const what = noun(m[1]), folder = lookup(FOLDERS, what) ?? lookup(FOLDERS, m[1]);
        return / (?:va|ham)( |$)/.test(` ${what} `) || mixed(m[1]) ? null : `открой ${folder ?? APPS[plainKey(what)] ?? what}`;
    }],
    [R("([a-z0-9' .-]{2,30}?)ni yop(?:ing)?"), m => mixed(m[1]) ? null : `закрой ${APPS[plainKey(m[1])] ?? m[1]}`],
];

// Uzbek verbs end a request: "oynalarni yig' musiqa qo'y" is two
const VERB = /^(yig'?|yop|och|qo'?y|yoq|o'?chir|qil|kiy|tak|balandlat|pasaytir|qaytar|qulfla|tashla|ayt|ko'?rsat|ol|eslat|to'?xtat|tozala)(ing)?$/;

// the ear often writes a past or "-ib" form of the last verb: "balandlatdi" for "balandlat"
const plainVerb = t => t.replace(/(\S+?)(?:di|dik|ib)$/, (w, stem) => VERB.test(stem) ? stem : w);

// a name that holds another request or a greeting ("musiqa qo'y telegram", "salom telegram"): not one app
const GREET = /^(salom|hoy|assalomu|alaykum|eshit|qara|iltimos)$/;
const mixed = name => name.split(/[ ,]+/).some(w => VERB.test(w) || GREET.test(w));

// the Russian command an Uzbek phrase means, or null
export function fromUzbek(text) {
    const t = plainVerb(uzDigits(String(text ?? '').trim()));
    for (const [re, to] of RULES) {
        const m = re.exec(t), said = m && (typeof to === 'function' ? to(m, t) : to);
        if (said)
            return said;
    }
    return null;
}

export const uzParts = text => {
    const words = text.split(' '), parts = [];
    let from = 0;
    words.forEach((w, i) => {
        if (VERB.test(w) && i < words.length - 1) {
            parts.push(words.slice(from, i + 1).join(' '));
            from = i + 1;
        }
    });
    return parts.length ? [...parts, words.slice(from).join(' ')] : [];
};
