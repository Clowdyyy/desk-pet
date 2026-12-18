// Simple requests he understands by himself: no internet, no waiting ("громче", "открой загрузки", "pause").
// Only whole phrases count. Anything longer or unclear goes to Gemini, so he never half-understands.
// Pure: tested with gjs -m tests/run.js.
import {tr} from './i18n.js';

const CALL = '(?:эй|хей|привет|слушай|окей|ок|hey|hi|hello|okay|ok|listen)';
const POLITE = /^(?:(?:ну|а|пожалуйста|плиз|давай|можешь|можно|будь добр|please|can you|could you)\s+)+|\s+(?:пожалуйста|плиз|please|for me|быстро)$/g;

const ONES = ['ноль', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять', 'десять', 'одиннадцать', 'двенадцать', 'тринадцать',
    'четырнадцать', 'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать'];
const TENS = {двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90, сто: 100,
    twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, half: 50, половину: 50, максимум: 100, maximum: 100, max: 100};
const EN = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen',
    'sixteen', 'seventeen', 'eighteen', 'nineteen'];

// "30", "тридцать пять", "twenty" -> number or null
export function wordsToNumber(s) {
    let sum = 0, any = false;
    for (const w of String(s ?? '').trim().split(/[\s-]+/)) {
        const n = /^\d+$/.test(w) ? Number(w) : w in TENS ? TENS[w] : w === 'одну' || w === 'минуту' ? 1 : w === 'две' ? 2 : ONES.includes(w) ? ONES.indexOf(w) : EN.indexOf(w);
        if (n < 0)
            return null;
        sum += n;
        any = true;
    }
    return any ? sum : null;
}

export function clean(text, name = '') {
    let t = String(text ?? '').toLowerCase().replace(/ё/g, 'е').replace(/[!?.,;:«»"“”()…]+/g, ' ').replace(/(\d)\s*%/g, '$1').replace(/\s+/g, ' ').trim();
    const n = String(name).toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9 ]/g, '');
    if (n)
        t = t.replace(new RegExp(`^(?:${CALL}\\s+)?${n}(?:\\s+|$)`), '').replace(new RegExp(`\\s+${n}$`), '');
    for (let prev = null; prev !== t;) {
        prev = t;
        t = t.replace(POLITE, '').trim();
    }
    return t;
}

const act = (name, args = {}) => ({actions: [{name, args}]});
const num = '(\\d+|[а-яa-z]+(?:[ -][а-яa-z]+)?)';
const FOLDER_WORDS = [['downloads', /^(загрузки|скачанное|скачанные файлы|downloads)$/], ['documents', /^(документы|documents)$/], ['pictures', /^(картинки|изображения|фото|фотографии|pictures|photos)$/],
    ['music', /^(папку с музыкой|папка музыка|music folder)$/], ['videos', /^(видео|videos)$/], ['desktop', /^(рабочий стол|desktop)$/], ['trash', /^(корзину|trash)$/],
    ['home', /^(домашнюю папку|домашняя папка|home|home folder|файлы|files)$/]];
const SITES = [['https://www.youtube.com', /^(ютуб|ютюб|youtube|you tube)$/], ['https://mail.google.com', /^(почту|гмейл|джимейл|gmail|my mail|mail)$/], ['https://www.google.com', /^(гугл|google)$/],
    ['https://github.com', /^(гитхаб|гит хаб|github)$/], ['https://chatgpt.com', /^(чат ?гпт|chat ?gpt)$/], ['https://claude.ai', /^(клод|клауд|claude)$/],
    ['https://translate.google.com', /^(переводчик|translator|google translate)$/], ['https://maps.google.com', /^(карты|гугл карты|maps|google maps)$/],
    ['https://ru.wikipedia.org', /^(википедию)$/], ['https://en.wikipedia.org', /^(wikipedia)$/], ['https://www.instagram.com', /^(инстаграм|инсту|instagram)$/],
    ['https://www.twitch.tv', /^(твич|twitch)$/], ['https://web.telegram.org', /^(телеграм веб)$/]];
// said in Russian, installed under an English name
const APP_WORDS = {телеграм: 'Telegram', телегу: 'Telegram', хром: 'Chrome', фаерфокс: 'Firefox', файрфокс: 'Firefox', спотифай: 'Spotify', дискорд: 'Discord', стим: 'Steam',
    терминал: 'Terminal', калькулятор: 'Calculator', настройки: 'Settings', блокнот: 'Text Editor', обсидиан: 'Obsidian', блендер: 'Blender', фигму: 'Figma', зум: 'Zoom',
    'вс код': 'Visual Studio Code', 'vs code': 'Visual Studio Code', браузер: '@browser', browser: '@browser'};
const GLOW = [['blue', /^(голуб|син)|^blue$/], ['mint', /^мятн|^mint$/], ['lavender', /^лаванд|^lavender$/], ['pink', /^розов|^pink$/], ['gold', /^(золот|желт)|^(gold|golden|yellow)$/],
    ['coral', /^(коралл|красн|оранж)|^(coral|red|orange)$/], ['lime', /^(лайм|зелен|салат)|^(lime|green)$/], ['cyan', /^бирюз|^(cyan|turquoise)$/], ['white', /^бел|^white$/], ['violet', /^(фиолет|пурпур)|^(violet|purple)$/]];
const SHAPE = [['cat', /^(кот|кош)|^(a )?cat$/], ['bunny', /^(зай|крол)|^(a )?(bunny|rabbit)$/], ['jelly', /^медуз|^(a )?jelly(fish)?$/], ['drop', /^капл|^(a )?drop$/], ['ghost', /^(призрак|привиден|обычн)|^(a )?(ghost|normal)$/]];
const WEAR = [['hat', 'crown', /корон|crown/], ['hat', 'wizard', /волшебн|колдун|wizard/], ['hat', 'party', /праздничн|колпак|party/], ['hat', 'santa', /новогодн|санта|деда мороза|santa/], ['hat', 'beanie', /^шапк|beanie/],
    ['hat', 'tophat', /цилиндр|top ?hat/], ['hat', 'flower', /цвет(ок|очек)|flower/], ['hat', 'bow', /^бант|^(a )?bow$/], ['hat', 'halo', /нимб|halo/], ['hat', 'horns', /рож?к|рога|horns/], ['hat', 'cap', /кепк|^(a )?cap$/],
    ['hat', 'pumpkin', /тыкв|pumpkin/], ['face', 'shades', /темные очки|солнечные очки|shades|sunglasses/], ['face', 'glasses', /^очки|glasses/], ['face', 'monocle', /монокл|monocle/], ['face', 'mustache', /^ус(ы|ики)|m(o)?ustache/],
    ['face', 'mask', /^маск|mask/], ['neck', 'scarf', /шарф|scarf/], ['neck', 'bowtie', /бабочк|bow ?tie/], ['neck', 'medal', /медаль|medal/], ['neck', 'bell', /колокольчик|bell/]];
const find = (list, s) => list.find(row => row[row.length - 1].test(s));

const RULES = [
    [/^(?:сделай |поставь |звук |музыку |чуть |немного )*(?:по)?громче(?: звук| музыку| чуть)?$|^(?:прибавь|увеличь|добавь)(?: звук| громкость| звука| громкости)$|^(?:a bit )?louder$|^(?:turn )?(?:it |the )?(?:volume |sound )?up$|^turn up the (?:volume|sound|music)$/, () => act('volume', {action: 'up'})],
    [/^(?:сделай |поставь |звук |музыку |чуть |немного )*(?:по)?тише(?: звук| музыку| чуть)?$|^(?:убавь|уменьши)(?: звук| громкость| звука| громкости)$|^(?:a bit )?quieter$|^(?:turn )?(?:it |the )?(?:volume |sound )?down$|^turn down the (?:volume|sound|music)$/, () => act('volume', {action: 'down'})],
    [new RegExp(`^(?:поставь |сделай |установи |set |the )*(?:громкость|звук|volume|sound) (?:на |to |at )?${num}(?: процент[а-я]*| percent)?$`), m => percent('volume', m[1])],
    [new RegExp(`^(?:поставь |сделай |установи |set |the )*(?:яркость|brightness) (?:на |to |at )?${num}(?: процент[а-я]*| percent)?$`), m => percent('brightness', m[1])],
    [/^(?:выключи|отключи|убери|заглуши) (?:весь )?звук$|^(?:mute|тишина|без звука|mute (?:it|the sound))$/, () => act('volume', {action: 'mute'})],
    [/^(?:включи|верни) звук(?: обратно)?$|^unmute$/, () => act('volume', {action: 'unmute'})],
    [/^(?:сделай |экран |чуть |немного )*(?:по)?(?:ярче|светлее)(?: экран)?$|^(?:прибавь|увеличь) яркость$|^(?:make it |a bit )?brighter$/, () => act('brightness', {action: 'up'})],
    [/^(?:сделай |экран |чуть |немного )*(?:по)?темнее(?: экран)?$|^(?:убавь|уменьши) яркость$|^(?:make it |a bit )?(?:darker|dimmer)$/, () => act('brightness', {action: 'down'})],
    [/^(?:поставь на |нажми )?(?:пауза|паузу)$|^(?:останови|выключи|продолжи|включи) (?:музыку|трек|песню|видео)$|^(?:продолжи|продолжай|стоп музыка)$|^(?:pause|play|resume|stop)(?: the)?(?: music| song| video)?$/, () => act('media', {action: 'play_pause'})],
    [/^(?:включи |поставь |давай )?(?:следующ(?:ий|ая|ую|ее)|дальше)(?: трек| песня| песню| видео)?$|^(?:переключи|пропусти) (?:трек|песню)$|^(?:play )?(?:the )?(?:next|skip)(?: track| song| one| video)?$/, () => act('media', {action: 'next'})],
    [/^(?:включи |поставь |верни )?предыдущ(?:ий|ая|ую)(?: трек| песня| песню)?$|^(?:play )?(?:the )?previous(?: track| song| one)?$/, () => act('media', {action: 'previous'})],
    [/^(?:заблокируй|запри)(?: экран| компьютер| комп)?$|^lock(?: the| my)?(?: screen| computer| pc)?$/, () => act('lock_screen')],
    [/^(?:включи )?(?:режим )?не беспокоить$|^не беспокой(?: меня)?$|^(?:turn on )?do not disturb$/, () => act('do_not_disturb', {on: true})],
    [/^(?:выключи|отключи) (?:режим )?не беспокоить$|^turn off do not disturb$/, () => act('do_not_disturb', {on: false})],
    [/^(включи|выключи|отключи|turn on|turn off) (блютуз|bluetooth|вай ?фай|wi ?fi|wi-fi)$/, m => act(/б|bl/.test(m[2]) && !/вай|wi/.test(m[2]) ? 'bluetooth' : 'wifi', {on: /^(включи|turn on)$/.test(m[1])})],
    [new RegExp(`^напомни(?: мне)? через (?:${num} )?(минут[а-я]*|час[а-я]*|полчаса)(?: (?:что |про |о )?(.+))?$`), m => remind(m[1], m[2], m[3])],
    [new RegExp(`^remind me in (?:${num} )?(minutes?|hours?|half an hour)(?: (?:to |about |that )?(.+))?$`), m => remind(m[1], m[2], m[3])],
    [/^(?:отмени|удали|убери) (?:все )?напоминани[ея]$|^cancel (?:all |my )?reminders?$/, () => act('cancel_reminders')],
    [/^(?:лети|иди|подлети|давай|ко|come|fly)(?: сюда| ко мне| мне| here| to me| over here)+$/, () => act('move_pet', {place: 'here'})],
    [/^(?:полетай|полети|летай|покружи|fly around)(?: немного| по экрану)?$/, () => act('fly_around')],
    [/^(?:смени|поменяй) (?:образ|внешность|наряд|стиль)$|^(?:удиви меня|новый образ|переоденься|surprise me|new look|change your look)$/, () => act('set_look', {part: 'random'})],
    [/^(?:сними|убери|take off)(?: с себя)? (?:все|шляпу|шапку|корону|кепку|everything|the hat|your hat|your crown)$/, m => /все|everything/.test(m[0])
        ? {actions: ['hat', 'face', 'neck'].map(part => ({name: 'set_look', args: {part, value: 'none'}}))} : act('set_look', {part: 'hat', value: 'none'})],
    [/^(?:сними|убери|take off)(?: с себя)? (?:(?:темные )?очки|маску|усы|монокль|your glasses|the glasses|the mask)$/, () => act('set_look', {part: 'face', value: 'none'})],
    [/^(?:сними|убери|take off)(?: с себя)? (?:шарф|бабочку|медаль|колокольчик|the scarf|your scarf)$/, () => act('set_look', {part: 'neck', value: 'none'})],
    [/^(?:надень|примерь|нацепи|wear|put on)(?: the| a| some| your)? (.{2,30})$/, m => {
        const hit = find(WEAR, m[1]);
        return hit ? act('set_look', {part: hit[0], value: hit[1]}) : null;
    }],
    [/^(?:стань|будь|превратись в|become|be|turn into|turn) ([а-яa-z ]{3,20})$/, m => {
        const glow = find(GLOW, m[1]), shape = find(SHAPE, m[1]);
        return glow ? act('set_look', {part: 'glow', value: glow[0]}) : shape ? act('set_look', {part: 'shape', value: shape[0]}) : null;
    }],
    [/^(?:который час|сколько (?:сейчас )?времени|время|what time is it|whats the time|what's the time|time)$/, () => ({ask: 'time'})],
    [/^(?:какое (?:сегодня )?число|какой сегодня день|what day is it|what's the date|whats the date)$/, () => ({ask: 'date'})],
    [/^(?:сколько (?:осталось )?(?:заряда|батареи|процентов|зарядки)(?: осталось)?|(?:уровень )?заряда?|батарея|battery(?: level)?|how much battery(?: is left)?)$/, () => ({ask: 'battery'})],
    [/^(?:привет|приветик|здравствуй|здарова|хай|добрый день|доброе утро|добрый вечер|hi|hello|hey|good morning|good evening)(?: привет)?$|^$/, () => ({ask: 'hello'})],
    [/^(?:спасибо|спс|благодарю|спасибки|thanks|thank you|thx)(?: большое| тебе)?$/, () => ({ask: 'thanks'})],
    [/^(?:открой|запусти|включи|покажи|открывай|open|launch|start)(?: мне)?(?: приложение| сайт| the| my| папку)? (.{2,40})$/, m => open(m[1])],
];

function percent(name, s) {
    const n = wordsToNumber(s);
    return n === null || n > 100 ? null : act(name, {action: 'set', percent: n});
}

function remind(n, unit, text) {
    const half = /полчаса|half/.test(unit);
    const count = half ? 30 : n ? wordsToNumber(n) : 1;
    const minutes = count === null ? null : half ? 30 : /час|hour/.test(unit) ? count * 60 : count;
    if (!minutes || !text || minutes > 1440 || /\s(и|а|потом|затем|and|then)\s/.test(text))
        return null; // no text, or maybe a second request in it: let the model sort it out
    return act('set_reminder', {minutes, text: text[0].toUpperCase() + text.slice(1)});
}

function open(what) {
    if (/\s(и|а|потом|затем|and|then)\s/.test(` ${what} `) || /[а-яa-z]+ (в|на|с|от|for|in|with|on) /.test(what))
        return null; // more than one thing, or a place inside an app
    const folder = find(FOLDER_WORDS, what);
    if (folder)
        return act('open_folder', {folder: folder[0]});
    const site = find(SITES, what);
    const app = APP_WORDS[what] ?? what;
    // the shell opens the app only if it is really installed; otherwise the site, otherwise Gemini decides
    return {app, url: site?.[0] ?? null};
}

// -> {actions: [...]} | {app, url} | {ask: 'time'|'date'|'battery'|'hello'|'thanks'} | null (ask Gemini)
export function quickCommand(text, name = '') {
    const t = clean(text, name);
    if (!t && !String(text ?? '').trim() || t.length > 90)
        return null;
    for (const [re, make] of RULES) {
        const m = re.exec(t);
        if (m)
            return make(m);
    }
    return null;
}

export function quickSay(kind, {date = new Date(), battery = null, rnd = Math.random} = {}) {
    const pick = list => list[Math.floor(rnd() * list.length)];
    const two = n => String(n).padStart(2, '0');
    switch (kind) {
    case 'time':
        return tr('Сейчас ', 'It is ') + `${two(date.getHours())}:${two(date.getMinutes())}`;
    case 'date':
        return date.toLocaleDateString(tr('ru-RU', 'en-GB'), {weekday: 'long', day: 'numeric', month: 'long'}).replace(/^./, c => c.toUpperCase());
    case 'battery':
        return battery ? tr(`Батарея ${battery.level}%`, `Battery ${battery.level}%`) + (battery.charging ? tr(', заряжается', ', charging') : '')
            : tr('Батареи нет: мы от розетки', 'No battery: we are plugged in');
    case 'hello': {
        const h = date.getHours();
        const part = h < 5 ? tr('Не спится?', 'Cannot sleep?') : h < 12 ? tr('Доброе утро!', 'Good morning!') : h < 18 ? tr('Привет!', 'Hi!') : tr('Добрый вечер!', 'Good evening!');
        return `${part} ${pick([tr('Чем помочь?', 'What can I do?'), tr('Я тут', 'I am here'), tr('Слушаю тебя', 'I am listening')])}`;
    }
    case 'thanks':
        return pick([tr('Всегда пожалуйста!', 'Any time!'), tr('Обращайся!', 'You are welcome!'), '♥']);
    }
    return null;
}
