// Simple requests he understands by himself: no internet, no waiting ("громче", "сверни все окна", "таймер на 5 минут").
// Only whole phrases count, or several of them in a row ("сверни окна и включи музыку"). Anything longer or unclear
// goes to the AI, so he never half-understands. Pure: tested with gjs -m tests/run.js.
import {tr} from './i18n.js';
import {looksUzbek, toLatinUz} from './uzbek.js';
import {fromUzbek, uzParts} from './quickuz.js';
import {calc, chat, convert, daysUntil, digits, minutesUntil, weekdayOf} from './answers.js';

const CALL = '(?:эй|хей|привет|слушай|окей|ок|hey|hi|hello|okay|ok|listen|hoy|salom|eshit|qara)';
const POLITE = /^(?:(?:ну|а|пожалуйста|плиз|давай|можешь|можно|сможешь|будь добр|будь добра|прошу|слушай|хочу|нужно|надо|быстро|быстренько|сейчас|ты|мне|еще|please|can you|could you|would you|just|now|iltimos)\s+)+|\s+(?:пожалуйста|плиз|please|for me|быстро|сейчас|now|iltimos)$/g;

// "включить", "включите", "включишь" -> "включи"
const VERBS = {сверни: 'свернуть свернешь сворачивай', разверни: 'развернуть развернешь', открой: 'открыть откроешь открывай', закрой: 'закрыть закроешь закрывай', включи: 'включить включишь включай вруби',
    выключи: 'выключить выключишь выключай выруби', отключи: 'отключить отключишь', запусти: 'запустить запустишь запускай', поставь: 'поставить поставишь ставь', сделай: 'сделать сделаешь', покажи: 'показать покажешь',
    убери: 'убрать уберешь', найди: 'найти найдешь', переключи: 'переключить переключишь', переключись: 'переключиться', заблокируй: 'заблокировать', останови: 'остановить остановишь', прибавь: 'прибавить', убавь: 'убавить', увеличь: 'увеличить',
    уменьши: 'уменьшить', посчитай: 'посчитать посчитаешь', запиши: 'записать запишешь', напомни: 'напомнить напомнишь', верни: 'вернуть вернешь', перезагрузи: 'перезагрузить', спрячь: 'спрятать спрячешь', надень: 'надеть', сними: 'снять',
    переведи: 'перевести', очисти: 'очистить', отмени: 'отменить', разбуди: 'разбудить разбудишь', засеки: 'засечь', восстанови: 'восстановить', перенеси: 'перенести', усыпи: 'усыпить', подбрось: 'подбросить', брось: 'бросить кинь', выбери: 'выбрать',
    придумай: 'придумать', расскажи: 'рассказать', проверь: 'проверить', лети: 'лететь', стань: 'стать', заглуши: 'заглушить', продолжи: 'продолжить', загугли: 'загуглить погугли', поищи: 'поискать'};
const FORMS = new Map(Object.entries(VERBS).flatMap(([v, more]) => [[v, v], [`${v}те`, v], ...more.split(' ').map(x => [x, v])]));
const EN_VERBS = ['open', 'close', 'launch', 'start', 'play', 'pause', 'stop', 'set', 'turn', 'make', 'take', 'show', 'minimize', 'minimise', 'maximize', 'maximise', 'restore', 'lock', 'mute', 'unmute', 'remind', 'find', 'search', 'switch', 'wear', 'put', 'fly'];
const isVerb = w => FORMS.has(w) || EN_VERBS.includes(w);

const SMALL = ['ноль', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять', 'десять'];
const ROUND = {half: 50, половину: 50, максимум: 100, maximum: 100, max: 100, минимум: 10, minimum: 10, полную: 100, full: 100, одну: 1, минуту: 1};

// "30", "тридцать пять", "twenty" -> number or null
export function wordsToNumber(s) {
    const t = String(s ?? '').trim().toLowerCase();
    if (t in ROUND)
        return ROUND[t];
    const d = digits(t.replace(/-/g, ' '));
    return /^\d+$/.test(d) ? Number(d) : SMALL.includes(t) ? SMALL.indexOf(t) : null;
}

const plain = text => String(text ?? '').toLowerCase().replace(/ё/g, 'е');
const bare = name => plain(name).replace(/[^a-zа-я0-9 ]/g, '');

// one request without its call, politeness and punctuation
export function clean(text, name = '') {
    const uz = looksUzbek(text); // Uzbek goes Latin whatever script it came in; Russian stays Cyrillic
    let t = plain(uz ? toLatinUz(text) : text).replace(/[!?.,;:«»"“”()…|]+/g, ' ').replace(/(\d)\s*%/g, '$1').replace(/\s+/g, ' ').trim();
    for (const n of new Set([bare(name), bare(toLatinUz(name))].filter(Boolean))) // Асми is also Asmi
        t = t.replace(new RegExp(`^(?:${CALL}\\s+)?${n}(?:\\s+|$)`), '').replace(new RegExp(`\\s+${n}$`), '');
    for (let prev = null; prev !== t;) {
        prev = t;
        t = t.replace(POLITE, '').trim();
    }
    const [first, ...rest] = t.split(' ');
    return [FORMS.get(first) ?? first, ...rest].join(' ');
}

const act = (name, args = {}) => ({actions: [{name, args}]});
const ask = (kind, arg = null) => ({ask: kind, arg});
const num = '(\\d+|[а-яa-z]+(?:[ -][а-яa-z]+)?)';
const FOLDER_WORDS = [['downloads', /^(загрузки|скачанное|скачанные файлы|downloads)$/], ['documents', /^(документы|documents)$/], ['pictures', /^(картинки|изображения|фото|фотографии|pictures|photos)$/],
    ['music', /^(папку с музыкой|папка музыка|music folder)$/], ['videos', /^(видео|videos)$/], ['desktop', /^(рабочий стол|desktop)$/], ['trash', /^(корзину|trash)$/],
    ['home', /^(домашнюю папку|домашняя папка|home|home folder|файлы|files)$/]];
const SITES = [['https://www.youtube.com', /^(ютуб|ютюб|youtube|you tube)$/], ['https://mail.google.com', /^(почту|гмейл|джимейл|gmail|my mail|mail)$/], ['https://www.google.com', /^(гугл|google)$/],
    ['https://github.com', /^(гитхаб|гит хаб|github)$/], ['https://chatgpt.com', /^(чат ?гпт|chat ?gpt)$/], ['https://claude.ai', /^(клод|клауд|claude)$/],
    ['https://translate.google.com', /^(переводчик|translator|google translate)$/], ['https://maps.google.com', /^(карты|гугл карты|maps|google maps)$/],
    ['https://ru.wikipedia.org', /^(википедию)$/], ['https://en.wikipedia.org', /^(wikipedia)$/], ['https://www.instagram.com', /^(инстаграм|инсту|instagram)$/],
    ['https://www.twitch.tv', /^(твич|twitch)$/], ['https://web.telegram.org', /^(телеграм веб)$/], ['https://calendar.google.com', /^(гугл календарь|google calendar)$/], ['https://www.netflix.com', /^(нетфликс|netflix)$/],
    ['https://vk.com', /^(вк|вконтакте|vk)$/], ['https://www.reddit.com', /^(реддит|reddit)$/], ['https://www.kinopoisk.ru', /^кинопоиск$/]];
// said in Russian, installed under an English name
const APP_WORDS = {телеграм: 'Telegram', телеграмм: 'Telegram', телегу: 'Telegram', хром: 'Chrome', фаерфокс: 'Firefox', файрфокс: 'Firefox', спотифай: 'Spotify', спотик: 'Spotify', дискорд: 'Discord', стим: 'Steam',
    терминал: 'Terminal', калькулятор: 'Calculator', настройки: 'Settings', блокнот: 'Text Editor', обсидиан: 'Obsidian', блендер: 'Blender', фигму: 'Figma', зум: 'Zoom', слак: 'Slack', ватсап: 'WhatsApp', вотсап: 'WhatsApp',
    календарь: 'Calendar', камеру: 'Camera', часы: 'Clocks', 'вс код': 'Visual Studio Code', 'vs code': 'Visual Studio Code', браузер: '@browser', browser: '@browser'};
const PANELS = [['wifi', /^(вай ?фая?|wi ?fi|сети|интернета|network)$/], ['bluetooth', /^(блютуза?|bluetooth)$/], ['sound', /^(звука?|громкости|sound|audio)$/], ['display', /^(экранов?|экрана|монитор(а|ов)|дисплея|displays?|screen)$/],
    ['power', /^(питания|батареи|энергии|power|battery)$/], ['keyboard', /^(клавиатуры|языка|раскладки|keyboard|language)$/], ['mouse', /^(мыши|мышки|тачпада|mouse|touchpad)$/], ['notifications', /^(уведомлений|notifications?)$/],
    ['background', /^(обоев|фона|внешнего вида|темы|background|wallpaper|appearance)$/]];
const GLOW = [['blue', /^(голуб|син)|^blue$/], ['mint', /^мятн|^mint$/], ['lavender', /^лаванд|^lavender$/], ['pink', /^розов|^pink$/], ['gold', /^(золот|желт)|^(gold|golden|yellow)$/],
    ['coral', /^(коралл|красн|оранж)|^(coral|red|orange)$/], ['lime', /^(лайм|зелен|салат)|^(lime|green)$/], ['cyan', /^бирюз|^(cyan|turquoise)$/], ['white', /^бел|^white$/], ['violet', /^(фиолет|пурпур)|^(violet|purple)$/]];
const SHAPE = [['cat', /^(кот|кош)|^(a )?cat$/], ['bunny', /^(зай|крол)|^(a )?(bunny|rabbit)$/], ['jelly', /^медуз|^(a )?jelly(fish)?$/], ['drop', /^капл|^(a )?drop$/], ['ghost', /^(призрак|привиден)|^(a )?ghost$/]];
const SIZE = [['huge', /^(огромн|гигантск)|^huge$/], ['large', /^(больш|побольше)|^(big|large|bigger)$/], ['small', /^(маленьк|поменьше|меньше|крошечн)|^(small|smaller|tiny)$/], ['normal', /^обычн|^normal$/]];
const WEAR = [['hat', 'ushanka', /ушанк|ushanka/], ['hat', 'earmuffs', /мехов\S* наушник|earmuffs/], ['hat', 'antlers', /олен|antlers|reindeer/], ['hat', 'elf', /эльф|(^| )elf/], ['hat', 'tree', /^(новогодн\S+ )?елк|^елочк|^(a )?(christmas |little )?tree$/],
    ['neck', 'knitted', /вязан\S* шарф|knitted/], ['neck', 'lights', /гирлянд|fairy lights|christmas lights/],
    ['hat', 'crown', /корон|crown/], ['hat', 'wizard', /волшебн|колдун|wizard/], ['hat', 'party', /праздничн|колпак|party/], ['hat', 'santa', /новогодн|санта|деда мороза|santa/], ['hat', 'beanie', /^шапк|beanie/],
    ['hat', 'tophat', /цилиндр|top ?hat/], ['hat', 'flower', /цвет(ок|очек)|flower/], ['hat', 'bow', /^бант|^(a )?bow$/], ['hat', 'halo', /нимб|halo/], ['hat', 'horns', /рож?к|рога|horns/], ['hat', 'cap', /кепк|^(a )?cap$/],
    ['hat', 'pumpkin', /тыкв|pumpkin/], ['face', 'shades', /темные очки|солнечные очки|shades|sunglasses/], ['face', 'glasses', /^очки|glasses/], ['face', 'monocle', /монокл|monocle/], ['face', 'mustache', /^ус(ы|ики)|m(o)?ustache/],
    ['face', 'mask', /^маск|mask/], ['neck', 'scarf', /шарф|scarf/], ['neck', 'bowtie', /бабочк|bow ?tie/], ['neck', 'medal', /медаль|medal/], ['neck', 'bell', /колокольчик|bell/]];
const PET_SETTINGS = [['limit_flames', /^(огоньки|огни|flames|the flames)$/], ['water', /^(напоминания? (?:о|про) вод[еу])$/], ['break', /^(напоминания? (?:о|про) перерыв[а-я]*)$/], ['trail', /^(искры|sparkles)$/]];
const find = (list, s) => list.find(row => row[row.length - 1].test(s));

const win = (action, target = '') => act('window_action', {action, target});
const APP = '([а-яa-z0-9][а-яa-z0-9 .+-]{1,30})';
const COMPUTER = '(?: мой| этот| my| the)?(?: компьютер| комп| пк| ноутбук| ноут| систему| computer| pc| laptop)';

const SCROLL = '(?:прокрути|пролистай|листай|полистай|промотай|скролль|scroll)(?: страницу| страница| page| the page)?';
const TAB = '(?:вкладк[ауи]|tab)';

const RULES = [
    // ---------- the page in front of him: done at once, no AI (closing a tab is not here: the autopilot counts it down) ----------
    [new RegExp(`^${SCROLL} (?:вниз|ниже|down)$`), () => act('scroll', {dir: 'down', n: 5})],
    [new RegExp(`^${SCROLL} (?:вверх|наверх|выше|up)$`), () => act('scroll', {dir: 'up', n: 5})],
    [new RegExp(`^(?:перейди на |открой |go to (?:the )?|switch to (?:the )?)?(?:следующ(?:ая|ую) ${TAB}|next ${TAB})$`), () => act('press_keys', {keys: 'ctrl+Tab'})],
    [new RegExp(`^(?:перейди на |открой |go to (?:the )?|switch to (?:the )?)?(?:(?:предыдущ|прошл)(?:ая|ую) ${TAB}|previous ${TAB}|prev ${TAB})$`), () => act('press_keys', {keys: 'ctrl+shift+Tab'})],
    [new RegExp(`^(?:открой |создай |open (?:a )?)?(?:нов(?:ая|ую) ${TAB}|new ${TAB})$`), () => act('press_keys', {keys: 'ctrl+t'})],
    [/^(?:вернись |иди |шаг |go |step )?(?:назад|back)$/, () => act('press_keys', {keys: 'alt+Left'})],
    [/^(?:иди |шаг |go |step )?(?:вперед|forward)$/, () => act('press_keys', {keys: 'alt+Right'})],
    // ---------- sound and screen ----------
    [/^(?:сделай |поставь |звук |музыку |чуть |немного )*(?:по)?громче(?: звук| музыку| чуть)?$|^(?:прибавь|увеличь|добавь)(?: звук| громкость| звука| громкости)$|^(?:make it |a bit )?louder$|^(?:turn )?(?:it |the )?(?:volume |sound )?up$|^turn up the (?:volume|sound|music)$/, () => act('volume', {action: 'up'})],
    [/^(?:сделай |поставь |звук |музыку |чуть |немного )*(?:по)?тише(?: звук| музыку| чуть)?$|^(?:убавь|уменьши)(?: звук| громкость| звука| громкости)$|^(?:make it |a bit )?quieter$|^(?:turn )?(?:it |the )?(?:volume |sound )?down$|^turn down the (?:volume|sound|music)$/, () => act('volume', {action: 'down'})],
    [new RegExp(`^(?:поставь |сделай |включи |установи |set |the )*(?:громкость|звук|volume|sound) (?:на |to |at )?${num}(?: процент[а-я]*| percent)?$`), m => percent('volume', m[1])],
    [new RegExp(`^(?:поставь |сделай |установи |set |the )*(?:яркость|brightness) (?:на |to |at )?${num}(?: процент[а-я]*| percent)?$`), m => percent('brightness', m[1])],
    [/^(?:выключи|отключи|убери|заглуши) (?:весь )?звук$|^(?:mute|тишина|без звука|mute (?:it|the sound))$/, () => act('volume', {action: 'mute'})],
    [/^(?:включи|верни) звук(?: обратно)?$|^unmute$/, () => act('volume', {action: 'unmute'})],
    [/^(?:выключи|отключи|заглуши) микрофон$|^(?:mute|turn off)(?: the| my)? (?:mic|microphone)$/, () => act('microphone', {on: false})],
    [/^включи микрофон$|^(?:unmute|turn on)(?: the| my)? (?:mic|microphone)$/, () => act('microphone', {on: true})],
    [/^(?:переключи |переведи |выведи |включи |перенеси )*(?:звук|музыку) (?:на|в|через) (.{3,30})$|^(?:switch |play )?(?:the )?sound (?:to|on|through)(?: the| my)? (.{3,30})$/, m => wordsToNumber(m[1] ?? m[2]) === null ? act('audio_output', {action: 'set', device: m[1] ?? m[2]}) : null],
    [/^(?:сделай |экран |чуть |немного )*(?:по)?(?:ярче|светлее)(?: экран)?$|^(?:прибавь|увеличь) яркость$|^(?:make it |a bit )?brighter$/, () => act('brightness', {action: 'up'})],
    [/^(?:сделай |экран |чуть |немного )*(?:по)?темнее(?: экран)?$|^(?:убавь|уменьши) яркость$|^(?:make it |a bit )?(?:darker|dimmer)$/, () => act('brightness', {action: 'down'})],
    [/^(?:включи |поставь |сделай )?(темн[а-я]+|светл[а-я]+|ночн[а-я]+) (?:тем[а-я]*|режим|оформление)$|^(?:turn on |switch to |set )?(dark|light) (?:mode|theme)$/, m => /^ночн/.test(m[1] ?? '') ? act('night_light', {on: true}) : act('theme', {dark: /^(темн|dark)/.test(m[1] ?? m[2])})],
    [/^выключи темн[а-я]+ (?:тему|режим)$|^turn off dark (?:mode|theme)$/, () => act('theme', {dark: false})],
    [/^(включи |выключи |отключи |turn on |turn off )?(?:the )?(?:ночной (?:свет|режим)|теплый свет|night light)$/, m => act('night_light', {on: !/^(вык|отк|turn off)/.test(m[1] ?? '')})],
    [/^выключи экран$|^turn off the screen$/, () => act('lock_screen')],

    // ---------- music ----------
    [/^(?:поставь на |нажми )?(?:пауза|паузу)$|^(?:останови|выключи|отключи)(?: музыку| трек| песню| видео)$|^(?:стоп|стоп музыка|хватит музыки)$|^(?:pause|stop)(?: the| this)?(?: music| song| video)?$/, () => act('media', {action: 'pause'})],
    [/^(?:продолжи|продолжай)(?: музыку| трек| песню| видео)?$|^(?:включи|верни) (?:трек|песню|видео)(?: обратно)?$|^сними с паузы$|^(?:resume|continue)(?: the)?(?: music| song| video)?$/, () => act('media', {action: 'play'})],
    [/^(?:включи|поставь|запусти|сыграй)(?: какую нибудь| любую| мою| свою| что нибудь из)? (?:музыку|музычку|музон|музыки)$|^(?:давай )?музыку$|^play(?: some| the| my)?(?: music)?$/, () => act('media', {action: 'music'})],
    [/^(?:включи |поставь |давай )?(?:следующ(?:ий|ая|ую|ее)|дальше)(?: трек| песня| песню| видео)?$|^(?:переключи|пропусти) (?:трек|песню|музыку)$|^(?:play )?(?:the )?(?:next|skip)(?: track| song| one| video)?$/, () => act('media', {action: 'next'})],
    [/^(?:включи |поставь |верни )?предыдущ(?:ий|ая|ую)(?: трек| песня| песню)?$|^(?:play )?(?:the )?previous(?: track| song| one)?$/, () => act('media', {action: 'previous'})],
    [/^(?:что (?:это )?(?:сейчас )?(?:играет|за (?:песня|трек|музыка))|как (?:называется|зовется) (?:эта )?(?:песня|трек)|what(?:'s| is|s) (?:playing|this song)|what song is this)$/, () => act('now_playing')],

    // ---------- windows ----------
    [/^(?:сверни|убери|спрячь|скрой)(?: все)?(?: открытые| мои| эти)? (?:окна|окошки|программы|приложения)$|^(?:сверни|убери|спрячь) (?:все|все окно|все окон)$|^(?:покажи|освободи) (?:рабочий стол|стол)$|^(?:minimi[sz]e|hide)(?: all)?(?: the| my)? (?:windows|everything|all)$|^show(?: me)?(?: the| my)? desktop$/, () => win('minimize', 'all')],
    [/^(?:верни|разверни|восстанови|подними)(?: все)?(?: мои| эти)? (?:окна|окошки)(?: обратно| назад| на место)?$|^верни(?: все)? как было$|^restore(?: all)?(?: the| my)? windows$|^bring(?: back)?(?: the| my)? windows(?: back)?$/, () => win('restore', 'all')],
    [/^(?:сверни|скрой|спрячь)(?: это| текущее)? окно$|^minimi[sz]e(?: this| the)?(?: window)?$/, () => win('minimize')],
    [/^разверни(?: это| текущее)?(?: окно)?(?: на весь экран)?$|^(?:окно )?на весь экран$|^maximi[sz]e(?: this| the)?(?: window)?$/, () => win('maximize')],
    [/^(?:сделай |включи )?(?:полный экран|полноэкранный режим)$|^full ?screen$/, () => win('fullscreen')],
    [/^закрой(?: это| текущее)? окно$|^close (?:this|the) window$/, () => win('close')],
    [/^(?:перенеси |передвинь |поставь |сдвинь |move )?(?:это |the |this )?(?:окно|window) (?:(?:на|to) )?(?:the )?(влево|лев[а-я]+(?: половин[а-я]+| сторон[а-я]+)?|вправо|направо|налево|прав[а-я]+(?: половин[а-я]+| сторон[а-я]+)?|left|right)$/, m => win(/лев|left/.test(m[1]) ? 'left' : 'right')],
    [/^(?:перенеси |перекинь |передвинь |move )?(?:это |the |this )?(?:окно|window) (?:на|to) (?:the )?(?:другой|второй|соседний|other) (?:экран|монитор|screen|monitor)$/, () => win('other_monitor')],
    [new RegExp(`^(сверни|спрячь|разверни|закрой|переключись на|переключи на|перейди в|minimi[sz]e|hide|maximi[sz]e|close|quit|switch to)(?: мне)?(?: окно| программу| приложение| the| my)? ${APP}$`), m => windowOf(m[1], m[2])],
    [/^покажи(?: мне)? (?:все|обзор) ?(?:окон|окна)?$|^обзор$|^show(?: me)? all(?: the| my)? windows$/, () => act('desktop', {action: 'overview'})],
    [/^(?:покажи|открой)(?: все| мои)? (?:приложения|программы)$|^show(?: me)?(?: all)?(?: the| my)? apps$/, () => act('desktop', {action: 'apps'})],
    [/^(?:переключи |перейди на |открой |покажи )?(следующий|предыдущий|другой) (?:рабочий стол|стол)$|^(?:switch to |go to )?(?:the )?(next|previous) (?:desktop|workspace)$/, m => act('desktop', {action: /^(пред|prev)/.test(m[1] ?? m[2]) ? 'previous' : 'next'})],
    [/^(?:сделай |сними )?(?:скриншот|скрин|снимок экрана|снимок)(?: экрана)?$|^(?:take |make )?(?:a )?screen ?shot$/, () => act('screenshot')],

    // ---------- the computer ----------
    [/^(?:заблокируй|запри)(?: экран| компьютер| комп)?$|^lock(?: the| my)?(?: screen| computer| pc)?$/, () => act('lock_screen')],
    [/^(?:включи )?(?:режим )?не беспокоить$|^не беспокой(?: меня)?$|^(?:выключи|отключи|убери) уведомления$|^(?:turn on )?do not disturb$/, () => act('do_not_disturb', {on: true})],
    [/^(?:выключи|отключи) (?:режим )?не беспокоить$|^(?:включи|верни) уведомления$|^turn off do not disturb$/, () => act('do_not_disturb', {on: false})],
    [/^(включи|выключи|отключи|turn on|turn off) (блютуз|bluetooth|вай ?фай|wi ?fi|wi-fi)$/, m => act(/б|bl/.test(m[2]) && !/вай|wi/.test(m[2]) ? 'bluetooth' : 'wifi', {on: /^(включи|turn on)$/.test(m[1])})],
    [new RegExp(`^(выключи|перезагрузи|усыпи|shut down|turn off|restart|reboot)${COMPUTER}(?: через (?:${num} )?(минут[а-я]*|час[а-я]*|полчаса)| in (?:${num} )?(minutes?|hours?))?$`), m => power(m[1], m[2] ?? m[4], m[3] ?? m[5])],
    [/^(?:спящий режим|перейди в сон|отправь компьютер в сон|go to sleep|sleep mode)$/, () => act('power', {action: 'suspend', minutes: 0})],
    [/^отмени (?:выключение|перезагрузку|сон)$|^cancel (?:the )?(?:shutdown|restart)$/, () => act('power', {action: 'cancel'})],
    [/^открой настройки ([а-я -]{3,20})$|^open ([a-z -]{3,20}) settings$/, m => {
        const p = find(PANELS, m[1] ?? m[2]);
        return p ? act('settings_panel', {panel: p[0]}) : null;
    }],
    [/^очисти корзину$|^empty (?:the )?trash$/, () => act('empty_trash')],
    [/^сколько (?:осталось |сейчас |у меня )?(?:свободно |свободной |занято )?(?:оперативной )?(?:памяти|оперативки|озу)(?: занято| свободно| осталось)?$|^(?:memory|how much memory(?: is)?(?: free| left| used)?)$/, () => ask('memory')],
    [/^сколько (?:осталось |у меня )?(?:свободного |свободно )?места(?: осталось| свободно)?(?: на (?:диске|компьютере))?$|^(?:free space|disk space|how much (?:disk |free )?space(?: is)?(?: left| free)?)$/, () => ask('disk')],
    [/^(?:какая |покажи )?(?:загрузка|нагрузка)(?: процессора| компьютера| системы)?$|^(?:насколько )?(?:загружен|нагружен) (?:процессор|компьютер|комп)$|^cpu(?: load| usage)?$/, () => ask('cpu')],
    [/^(?:какая )?температура (?:процессора|компьютера|ноутбука|компа)$|^cpu temperature$/, () => ask('temperature')],
    [/^(?:сколько (?:времени |часов )?(?:уже )?работает (?:компьютер|комп|ноутбук|система)|аптайм|uptime)$/, () => ask('uptime')],
    [/^(?:как (?:там |дела у )?(?:компьютер|комп|система)(?: поживает)?|(?:покажи )?состояние (?:компьютера|системы)|system status|how is (?:the|my) computer)$/, () => ask('system')],
    [/^(?:(?:а )?есть (?:ли )?(?:у нас )?интернет|интернет (?:есть|работает)|проверь интернет|is there internet|am i online|check the internet)$/, () => ask('online')],

    // ---------- time ----------
    [new RegExp(`^(?:поставь |запусти |заведи |включи |засеки |set (?:a )?|start (?:a )?)?(?:таймер |timer )?(?:на |for )?(?:${num} )?(секунд[а-я]*|минут[а-я]*|час[а-я]*|полчаса|полторы минуты|полтора часа|seconds?|minutes?|hours?|half an hour)(?: timer)?$`), (m, t) => /таймер|засеки|timer/.test(t) ? timer(m[1], m[2]) : null],
    [new RegExp(`^напомни(?: мне)? через (?:${num} )?(минут[а-я]*|час[а-я]*|полчаса|полтора часа)(?: (?:что |про |о )?(.+))?$`), m => remind(m[1], m[2], m[3])],
    [new RegExp(`^напомни(?: мне)? (.+?) через (?:${num} )?(минут[а-я]*|час[а-я]*|полчаса|полтора часа)$`), m => remind(m[2], m[3], m[1].replace(/^(?:что |про |о )/, ''))],
    [new RegExp(`^remind me in (?:${num} )?(minutes?|hours?|half an hour)(?: (?:to |about |that )?(.+))?$`), m => remind(m[1], m[2], m[3])],
    [new RegExp(`^remind me to (.+?) in (?:${num} )?(minutes?|hours?|half an hour)$`), m => remind(m[2], m[3], m[1])],
    [/^(?:разбуди|поставь будильник|заведи будильник|будильник|wake me(?: up)?|set (?:an )?alarm)(?: меня)?( завтра| tomorrow)?(?: на| в| for| at)? (.+?)( завтра| tomorrow)?$/, m => clock(m[2], '', {alarm: true, tomorrow: !!(m[1] || m[3])})],
    [/^(?:напомни(?: мне)?|remind me)( завтра| сегодня| tomorrow| today)?(?: в| во| at) (\S+(?: (?:час[а-я]*|\d\d|тридцать|пятнадцать|сорок пять|утра|дня|вечера|ночи|am|pm|thirty|fifteen))*) (?:что |про |о |to |about |that )?(.+)$/, m => clock(m[2], m[3], {tomorrow: /завтра|tomorrow/.test(m[1] ?? '')})],
    [/^(?:отмени|удали|убери|выключи) (?:все )?(?:напоминани[ея]|таймеры?|будильники?)$|^cancel (?:all |my |the )?(?:reminders?|timers?|alarms?)$/, () => act('cancel_reminders')],
    [/^(?:какие (?:у меня )?(?:есть )?напоминания|(?:покажи )?(?:мои )?напоминания|сколько (?:осталось )?(?:на таймере|до таймера|времени осталось)|(?:show )?my reminders|how much time is left)$/, () => ask('reminders')],
    [/^(?:засеки время|запусти секундомер|(?:включи )?секундомер|start (?:the |a )?stopwatch|stopwatch)$/, () => act('stopwatch', {action: 'start'})],
    [/^(?:сколько прошло(?: времени)?|останови секундомер|стоп секундомер|stop (?:the )?stopwatch|how much time has passed)$/, (m, t) => act('stopwatch', {action: /стоп|останови|stop /.test(t) ? 'stop' : 'read'})],
    [/^(?:который (?:сейчас )?час|сколько (?:сейчас )?времени|(?:какое )?(?:сейчас )?время|what time is it|whats the time|what's the time|time)$/, () => ask('time')],
    [/^(?:какое (?:сегодня )?число|какой сегодня день(?: недели)?|какое сегодня число|какая (?:сегодня )?дата|дата|what day is it|what's the date|whats the date)$/, () => ask('date')],
    [/^(?:какое завтра число|какой завтра день|какое число завтра|what day is tomorrow)$/, () => ask('tomorrow')],
    [/^сколько (?:дней )?(?:осталось )?(?:дней )?до (.+)$|^(?:how many )?days (?:until|till|to) (.+)$/, m => said(daysUntil(m[1] ?? m[2]))],
    [/^какой (?:будет )?день недели (?:будет )?(.+)$|^what day is (?:the )?(.+)$/, m => said(weekdayOf(m[1] ?? m[2]))],

    // ---------- notes, search, files ----------
    [/^(?:открой|покажи)(?: мне)?(?: мои| мне)? заметки$|^(?:open|show)(?: me)?(?: my)? notes$/, () => act('open_notes')],
    [/^(?:загугли|поищи в (?:интернете|гугле|сети)|найди в (?:интернете|гугле|сети)|google|search (?:the web |the internet |google )?for) (.{2,120})$/, m => act('web_search', {query: m[1]})],
    [/^(?:найди|поищи|открой|включи)(?: мне)? (?:на|в) (?:ютубе|ютюбе|youtube) (.{2,120})$|^(?:search|find) (.{2,120}) on youtube$/, m => act('open_url', {url: `https://www.youtube.com/results?search_query=${encodeURIComponent(m[1] ?? m[2])}`})],
    [/^(?:найди|поищи|find)(?: мне| me)? (?:the |my )?(файл|папку|документ|картинку|фото|видео|file|folder|document|picture|photo|video) (?:с названием |под названием |named |called )?(.{2,60})$/, m => act('find_file', {query: m[2], kind: KINDS.find(([re]) => re.test(m[1]))[1]})],

    // ---------- himself ----------
    [/^(?:лети|иди|подлети|давай|ко|come|fly)(?: сюда| ко мне| мне| here| to me| over here)+$/, () => act('move_pet', {place: 'here'})],
    [/^(?:полетай|полети|летай|покружи|покрутись|покружись|fly around)(?: немного| по экрану)?$/, () => act('fly_around')],
    [/^(?:лети|иди|перелети|переместись|встань|go|fly|move) (?:в |на |to )?(?:the )?(.{4,40})$/, m => place(m[1])],
    [/^(?:не летай|перестань летать|сиди на месте|замри|stop flying|stay still)$/, () => act('pet_setting', {name: 'wander', on: false})],
    [/^(?:летай (?:сам|сама|иногда)|гуляй по экрану|можешь летать)$/, () => act('pet_setting', {name: 'wander', on: true})],
    [/^(включи|выключи|убери|спрячь|покажи|верни|turn on|turn off|show|hide) (.{4,30})$/, m => {
        const s = find(PET_SETTINGS, m[2]);
        return s ? act('pet_setting', {name: s[0], on: /^(включи|покажи|верни|turn on|show)$/.test(m[1])}) : null;
    }],
    [/^(?:спрячься|исчезни)(?: до завтра)?$|^hide(?: yourself)? until tomorrow$/, () => act('hide_pet')],
    [/^(?:смени|поменяй) (?:образ|внешность|наряд|стиль)$|^(?:удиви меня|новый образ|переоденься|surprise me|new look|change your look)$/, () => act('set_look', {part: 'random'})],
    [/^(?:сними|убери|take off)(?: с себя)? (?:все|шляпу|шапку|корону|кепку|everything|the hat|your hat|your crown)$/, m => /все|everything/.test(m[0])
        ? {actions: ['hat', 'face', 'neck'].map(part => ({name: 'set_look', args: {part, value: 'none'}}))} : act('set_look', {part: 'hat', value: 'none'})],
    [/^(?:сними|убери|take off)(?: с себя)? (?:(?:темные )?очки|маску|усы|монокль|your glasses|the glasses|the mask)$/, () => act('set_look', {part: 'face', value: 'none'})],
    [/^(?:сними|убери|take off)(?: с себя)? (?:(?:вязаный )?шарф|бабочку|медаль|колокольчик|гирлянду|the scarf|your scarf|the lights)$/, () => act('set_look', {part: 'neck', value: 'none'})],
    [/^(?:надень|примерь|нацепи|wear|put on)(?: the| a| some| your)? (.{2,30})$/, m => {
        const hit = find(WEAR, m[1]);
        return hit ? act('set_look', {part: hit[0], value: hit[1]}) : null;
    }],
    [/^(?:стань|будь|превратись в|become|be|turn into|turn) ([а-яa-z ]{3,20})$/, m => {
        const glow = find(GLOW, m[1]), shape = find(SHAPE, m[1]), size = find(SIZE, m[1]);
        return glow ? act('set_look', {part: 'glow', value: glow[0]}) : shape ? act('set_look', {part: 'shape', value: shape[0]}) : size ? act('set_look', {part: 'size', value: size[0]}) : null;
    }],

    // ---------- talk ----------
    [/^(?:сколько (?:осталось )?(?:заряда|батареи|процентов|зарядки)(?: осталось)?|(?:уровень )?заряда?|батарея|battery(?: level)?|how much battery(?: is left)?)$/, () => ask('battery')],
    [/^(?:привет|приветик|здравствуй|здарова|хай|добрый день|доброе утро|добрый вечер|hi|hello|hey|good morning|good evening)(?: привет)?$|^$/, () => ask('hello')],
    [/^(?:спасибо|спс|благодарю|спасибки|thanks|thank you|thx)(?: большое| тебе)?$/, () => ask('thanks')],
    [/^(?:привет )?(?:как (?:ты|дела|твои дела|поживаешь|настроение)|how are you)(?: сегодня| today)?$/, () => ask('mood')],
    [/^(?:кто ты|ты кто|как тебя зовут|who are you|what's your name|what is your name)$/, () => ask('who')],
    [/^(?:что ты (?:умеешь|можешь)(?: делать)?|помощь|help|what can you do)$/, () => ask('skills')],
    [/^(?:спокойной ночи|доброй ночи|good night)$/, () => ask('night')],
    [/^(?:пока|до свидания|до завтра|bye|goodbye)$/, () => ask('bye')],
    [/^(?:я тебя люблю|люблю тебя|ты (?:милый|милая|классный|классная|лучший|лучшая)|i love you)$/, () => ask('love')],
    [/^(?:молодец|умница|красавчик|круто|отлично|супер|хорошо|good job|well done|good boy)$/, () => ask('praise')],
    [/^(?:расскажи |давай |еще )?(?:шутку|анекдот|шутка)$|^пошути$|^(?:tell me )?(?:a )?joke$/, () => ask('joke')],
    [/^(?:подбрось|брось|кинь)(?: мне)? монет(?:ку|у)$|^ор[её]л или решка$|^(?:flip|toss) a coin$/, () => ask('coin')],
    [/^(?:брось|кинь|подбрось) (?:кубик|кости|кость)$|^roll (?:a |the )?dice?$/, () => ask('dice')],
    [new RegExp(`^(?:назови |скажи |выбери |дай )?(?:случайное |любое )число(?: от ${num} до ${num})?$|^(?:pick )?(?:a )?random number(?: (?:from|between) ${num} (?:to|and) ${num})?$`), m => random(m[1] ?? m[3], m[2] ?? m[4])],
    [/^(?:выбери|что выбрать|pick|choose)(?: between)? (.{2,40}) (?:или|or) (.{2,40})$/, m => ask('choose', [m[1], m[2]])],
    [/^(?:придумай|сгенерируй|создай|сделай)(?: мне)?(?: новый| надежный| сложный)? пароль$|^(?:generate|make)(?: me)? a(?: new| strong)? password$/, () => act('password')],

    [/^(?:открой|запусти|включи|покажи|открывай|open|launch|start)(?: мне)?(?: приложение| программу| сайт| the| my| папку)? (.{2,40})$/, m => open(m[1])],
];
const KINDS = [[/^(папку|folder)/, 'folder'], [/^(документ|document)/, 'document'], [/^(картинку|фото|picture|photo)/, 'image'], [/^(видео|video)/, 'video'], [/./, 'any']];

const said = text => text ? {ask: 'say', arg: text} : null;

function percent(name, s) {
    const n = wordsToNumber(s);
    return n === null || n > 100 ? null : act(name, {action: 'set', percent: n});
}

// -> seconds or null
function seconds(n, unit) {
    if (/полторы/.test(unit))
        return 90;
    if (/полтора/.test(unit))
        return 5400;
    if (/полчаса|half/.test(unit))
        return n ? null : 1800;
    const count = /^полтор[аы]$/.test(n ?? '') ? 1.5 : n ? wordsToNumber(n) : 1;
    return count ? count * (/^(сек|sec)/.test(unit) ? 1 : /^(час|hour)/.test(unit) ? 3600 : 60) : null;
}

function timer(n, unit) {
    const s = seconds(n, unit);
    return s && s <= 86400 ? act('timer', {seconds: s}) : null;
}

const SECOND = /\s(и|а|потом|затем|and|then)\s/; // maybe a second request in it: let the AI sort it out
const big = text => text[0].toUpperCase() + text.slice(1);

function remind(n, unit, text) {
    const s = seconds(n, unit), minutes = s && Math.round(s / 60);
    return !minutes || !text || minutes > 1440 || SECOND.test(text) ? null : act('set_reminder', {minutes, text: big(text)});
}

// "7", "7 30", "семь утра", "9 вечера", "half past" is left to the AI
function clock(when, text, how) {
    const m = /^(\d{1,2})(?: час[а-я]*)?(?: (\d{1,2}))?(?: минут[а-я]*)?(?: (утра|дня|вечера|ночи|am|pm))?(?: (\d{1,2}))?$/.exec(digits(when.replace(/^час /, '1 ').replace(/^(полдень|noon)$/, '12').replace(/^(полночь|midnight)$/, '0')).replace(/(\d)(am|pm)$/, '$1 $2')) ??
        /^(\d\d?)(\d\d)$/.exec(when);
    if (!m || text && SECOND.test(text))
        return null;
    const h = Number(m[1]), min = Number(m[2] ?? m[4] ?? 0), now = new Date();
    const minutes = minutesUntil({h, m: min, part: m[3] ?? '', ...how}, now);
    if (!minutes)
        return null;
    const at = new Date(now.getTime() + minutes * 60000), two = n => String(n).padStart(2, '0');
    return act('set_reminder', {minutes, text: text ? big(text) : how.alarm ? tr('Пора вставать!', 'Time to get up!', "Turish vaqti bo'ldi!") : tr('Напоминание', 'Reminder', 'Eslatma'), at: `${two(at.getHours())}:${two(at.getMinutes())}`, ...how.alarm && {alarm: true}});
}

function power(verb, n, unit) {
    const s = unit ? seconds(n, unit) : 0;
    if (s === null || s > 86400)
        return null;
    return act('power', {action: /^(пере|re)/.test(verb) ? 'reboot' : /^усып/.test(verb) ? 'suspend' : 'shutdown', minutes: Math.round(s / 60)});
}

function random(a, b) {
    const lo = a ? wordsToNumber(a) : 1, hi = b ? wordsToNumber(b) : 100;
    return lo === null || hi === null || hi <= lo ? null : ask('random', [lo, hi]);
}

function place(s) {
    const left = /лев|left/.test(s), right = /прав|right/.test(s), top = /верх|вверх|top|up/.test(s), bottom = /ниж|вниз|низ|bottom|down/.test(s);
    if (!/^((лев|прав|верхн|нижн|верх|низ|вверх|вниз|центр|середин|налево|направо|наверх|друг|втор|соседн|top|bottom|left|right|up|down|center|centre|middle|other|угол|corner|экран|монитор|screen|monitor)[а-яa-z]*\s*)+$/.test(s))
        return null;
    const where = /друг|втор|соседн|other/.test(s) ? 'other_monitor' : top && left ? 'top_left' : top && right ? 'top_right' : bottom && left ? 'bottom_left' : bottom && right ? 'bottom_right'
        : left ? 'left' : right ? 'right' : top ? 'top' : bottom ? 'bottom' : /центр|середин|cent|middle/.test(s) ? 'center' : null;
    return where && act('move_pet', {place: where});
}

// "закрой телеграм": only for an app whose window is really open, the shell checks it
function windowOf(verb, app) {
    if (SECOND.test(` ${app} `) || /^(все|всё|это|вкладк|tab|файл|дверь|окна|windows|all|it)/.test(app))
        return null;
    const action = /^(сверни|спрячь|mini|hide)/.test(verb) ? 'minimize' : /^(разверни|maxi)/.test(verb) ? 'maximize' : /^(закрой|close|quit)/.test(verb) ? 'close' : 'focus';
    return {window: APP_WORDS[app] ?? app, action};
}

function open(what) {
    if (SECOND.test(` ${what} `) || /[а-яa-z]+ (в|на|с|от|for|in|with|on) /.test(what))
        return null; // more than one thing, or a place inside an app
    const folder = find(FOLDER_WORDS, what);
    if (folder)
        return act('open_folder', {folder: folder[0]});
    const site = find(SITES, what);
    const app = APP_WORDS[what] ?? what;
    // the shell opens the app only if it is really installed; otherwise the site, otherwise the AI decides
    return {app, url: site?.[0] ?? null};
}

function rules(t) {
    for (const [re, make] of RULES) {
        const m = re.exec(t), q = m && make(m, t);
        if (q)
            return q;
    }
    return null;
}

// an Uzbek phrase is done as the Russian command it means
function one(t) {
    const q = rules(t);
    if (q || /[а-я]/.test(t))
        return q;
    const r = fromUzbek(t);
    return r ? said(calc(r)) ?? rules(r) : null;
}

const JOIN = /\s*[,;.!]+\s+(?:(?:и|а|потом|затем|and|then|va)\s+)*|\s+(?:(?:и|а|and)\s+)?(?:потом|затем|then)\s+|\s+(?:и|and|va)\s+/;
// Uzbek "then", only in Uzbek: "so'ng" without its apostrophe is the English "song"
const UZ_JOIN = new RegExp(`${JOIN.source}|\\s+(?:so'?ng|(?<!dan )keyin)\\s+`);
const TALK = ['hello', 'thanks', 'mood', 'praise'];
const steps = q => q.all ?? [q];

// "сверни окна и включи музыку", "открой телеграм и спотифай" -> every part must be clear, or nothing is done
function several(text, name) {
    const uz = looksUzbek(text);
    const parts = plain(uz ? toLatinUz(text) : text).replace(/^\s+|[\s.!?]+$/g, '').split(uz ? UZ_JOIN : JOIN).map(p => clean(p, name)).filter(p => p && !/^(пожалуйста|плиз|please)$/.test(p));
    let list = parts.length > 1 ? parts : null;
    if (!list) { // heard without commas: "сверни окна включи музыку"
        const words = clean(text, name).split(' '), starts = words.flatMap((w, i) => i && isVerb(w) ? [i] : []);
        list = starts.length ? [0, ...starts].map((s, i, all) => clean(words.slice(s, all[i + 1]).join(' '))) : uzParts(words.join(' '));
    }
    if (list.length < 2 || list.length > 6)
        return null;
    const out = [];
    let verb = '';
    for (const p of list) {
        const first = p.split(' ')[0], q = one(p) ?? said(calc(p)) ?? (verb && !isVerb(first) ? one(`${verb} ${p}`) : null);
        // "напомни через час выпить чай и не беспокоить": the tail may belong to the reminder
        if (!q || !isVerb(first) && out.at(-1)?.actions?.[0].name === 'set_reminder')
            return null;
        if (isVerb(first))
            verb = first;
        out.push(q);
    }
    const work = out.filter(q => !TALK.includes(q.ask));
    return work.length > 1 ? {all: work} : work[0] ?? out[0];
}

// a note keeps the words as they were said
const NOTE = /^(?:запиши|запомни|сделай заметку|добавь (?:в )?заметк[уи]|новая заметка|заметка|note|take a note|make a note|write down|yozib qo['‘’ʻ]?y|yozib ol|eslab qol|qayd qil)(?: мне| себе| that)?[\s:,.-]+(.{2,500})$/is;
function note(text, name) {
    const n = bare(name);
    let t = String(text ?? '').trim();
    if (n)
        t = t.replace(new RegExp(`^(?:${CALL}[\\s,!.]+)?${n}[\\s,!.:]+`, 'i'), '');
    const m = NOTE.exec(t.replace(/^(?:пожалуйста|please)[\s,]+/i, ''));
    return m ? act('note', {text: big(m[1].trim())}) : null;
}

// -> {actions: [...]} | {app, url} | {window, action} | {ask: kind, arg} | {all: [several of these]} | null (ask the AI)
export function quickCommand(text, name = '') {
    const whole = String(text ?? '').trim(), t = clean(text, name);
    if (!whole)
        return null;
    const written = note(whole, name);
    if (written || t.length > 120)
        return written;
    const n = bare(name), raw = plain(whole).replace(n ? new RegExp(`^(?:${CALL}[\\s,!.]+)?${n}[\\s,!.:]+`) : /^$/, '').replace(/^(?:пожалуйста|please)[\s,]+/, '');
    return said(calc(raw) ?? convert(raw)) ?? one(t) ?? several(whole, name);
}

// the steps of a request, one by one
export const quickSteps = q => q ? steps(q) : [];

// Can it be done at the first short pause of speech? Only when nothing said after it could change it and it is
// undone at once: not "выключи компьютер" (…через час), "запиши молоко" (…и хлеб), "открой телеграм" (…и напиши Азизу)
const CLOSED = ['volume', 'media', 'brightness', 'window_action', 'night_light', 'do_not_disturb', 'theme', 'microphone', 'audio_output', 'desktop', 'now_playing', 'scroll'];
const CLOSED_ASK = ['time', 'date', 'battery', 'memory', 'disk', 'cpu', 'temperature', 'uptime', 'online', 'system', 'reminders'];
// a tab is closed too; "назад" is not: "назад в папку загрузки" may follow
const shut = a => CLOSED.includes(a.name) || a.name === 'press_keys' && /Tab$|^ctrl\+t$/.test(a.args.keys);
const closed = q => q.window ? true : q.actions ? q.actions.every(shut) : CLOSED_ASK.includes(q.ask);
export const quickNow = q => !!q && steps(q).every(closed);

export function quickSay(kind, {date = new Date(), battery = null, rnd = Math.random, arg = null, name = ''} = {}) {
    const pick = list => list[Math.floor(rnd() * list.length)];
    const two = n => String(n).padStart(2, '0');
    switch (kind) {
    case 'say':
        return arg;
    case 'time':
        return tr('Сейчас ', 'It is ', 'Soat ') + `${two(date.getHours())}:${two(date.getMinutes())}`;
    case 'date':
        return date.toLocaleDateString(tr('ru-RU', 'en-GB', 'uz-Latn-UZ'), {weekday: 'long', day: 'numeric', month: 'long'}).replace(/^./, c => c.toUpperCase());
    case 'battery':
        return battery ? tr(`Батарея ${battery.level}%`, `Battery ${battery.level}%`, `Batareya ${battery.level}%`) + (battery.charging ? tr(', заряжается', ', charging', ', quvvatlanmoqda') : '')
            : tr('Батареи нет: мы от розетки', 'No battery: we are plugged in', "Batareya yo'q: rozetkadan ishlayapmiz");
    case 'hello': {
        const h = date.getHours();
        const part = h < 5 ? tr('Не спится?', 'Cannot sleep?', 'Uxlolmayapsanmi?') : h < 12 ? tr('Доброе утро!', 'Good morning!', 'Xayrli tong!') : h < 18 ? tr('Привет!', 'Hi!', 'Salom!') : tr('Добрый вечер!', 'Good evening!', 'Xayrli kech!');
        return `${part} ${pick([tr('Чем помочь?', 'What can I do?', 'Nima yordam kerak?'), tr('Я тут', 'I am here', 'Shu yerdaman'), tr('Слушаю тебя', 'I am listening', 'Seni tinglayapman')])}`;
    }
    case 'thanks':
        return pick([tr('Всегда пожалуйста!', 'Any time!', 'Arzimaydi!'), tr('Обращайся!', 'You are welcome!', "Bemalol so'rayver!"), '♥']);
    }
    return chat(kind, {arg, rnd, now: date, name});
}
