// What the play area shows for a quickCommand() result: the looks to put on, headphones, a frame and one line.
// No imports, so node tests load it as is: tr(ru, en, uz) comes in, and so does talk(kind, arg),
// the program's own quickSay for the small talk the page can answer by itself (without it, only sums are said).

// asks a page in the browser can answer truly: no battery, memory or reminders of the visitor's computer
const TALK = ['time', 'date', 'tomorrow', 'hello', 'thanks', 'mood', 'who', 'skills', 'night', 'bye', 'love', 'praise', 'joke', 'coin', 'dice', 'random', 'choose'];

// "Surprise me": a few of the program's looks
const SURPRISE = {
    skin: ['classic', 'cream', 'mint', 'rose', 'sky', 'lilac', 'ember'],
    shape: ['ghost', 'cat', 'bunny', 'drop', 'jelly'],
    hat: ['none', 'crown', 'wizard', 'beanie', 'cap', 'flower', 'tophat'],
};

// every action quickCommand can return besides set_look and music, in the visitor's words
// (open_app stands for {app}, window_action also for {window}, computer for asks about the visitor's computer)
const what = (name, tr) => ({
    volume: tr('громкость', 'the volume', 'ovoz balandligi'),
    brightness: tr('яркость', 'the brightness', 'yorqinlik'),
    window_action: tr('окна', 'the windows', 'oynalar'),
    desktop: tr('рабочий стол', 'the desktop', 'ish stoli'),
    press_keys: tr('нажму клавиши', 'press the keys', 'tugmalarni bosaman'),
    scroll: tr('прокручу страницу', 'scroll the page', 'sahifani aylantiraman'),
    open_app: tr('открою программу', 'open the app', 'dasturni ochaman'),
    open_url: tr('открою сайт', 'open the site', 'saytni ochaman'),
    open_folder: tr('открою папку', 'open the folder', 'papkani ochaman'),
    find_file: tr('найду файл', 'find the file', 'faylni topaman'),
    web_search: tr('поищу в интернете', 'search the web', 'internetda qidiraman'),
    settings_panel: tr('открою настройки', 'open the settings', 'sozlamalarni ochaman'),
    media: tr('музыка', 'the music', 'musiqa'),
    now_playing: tr('скажу, что играет', "tell you what's playing", 'nima chalinayotganini aytaman'),
    audio_output: tr('вывод звука', 'the sound output', 'ovoz chiqishi'),
    microphone: tr('микрофон', 'the microphone', 'mikrofon'),
    night_light: tr('ночной свет', 'the night light', "tungi yorug'lik"),
    theme: tr('тема оформления', 'the theme', 'mavzu'),
    do_not_disturb: tr('режим «не беспокоить»', 'do not disturb', 'bezovta qilmaslik rejimi'),
    lock_screen: tr('заблокирую экран', 'lock the screen', 'ekranni qulflayman'),
    power: tr('выключение и перезагрузка', 'shutting down and restarting', "o'chirish va qayta yuklash"),
    screenshot: tr('скриншот', 'a screenshot', 'skrinshot'),
    empty_trash: tr('очищу корзину', 'empty the trash', 'savatni tozalayman'),
    timer: tr('таймер', 'the timer', 'taymer'),
    stopwatch: tr('секундомер', 'the stopwatch', 'sekundomer'),
    set_reminder: tr('напоминание', 'the reminder', 'eslatma'),
    cancel_reminders: tr('отменю напоминания', 'cancel the reminders', 'eslatmalarni bekor qilaman'),
    note: tr('запишу заметку', 'write the note down', "qaydni yozib qo'yaman"),
    open_notes: tr('открою заметки', 'open the notes', 'qaydlarni ochaman'),
    password: tr('придумаю пароль', 'make up a password', "parol o'ylab topaman"),
    move_pet: tr('прилечу к тебе', 'fly over to you', 'yoningga uchib kelaman'),
    fly_around: tr('полетаю по экрану', 'fly around the screen', 'ekranda uchib yuraman'),
    hide_pet: tr('спрячусь до завтра', 'hide until tomorrow', 'ertagacha yashirinaman'),
    pet_setting: tr('мои настройки', 'my settings', 'sozlamalarim'),
    computer: tr('загляну в систему', 'check the system', 'tizimni tekshiraman'),
})[name];

// «Это я сделаю у тебя на компьютере: громкость», or without the colon part when no name is known
const computer = (names, tr) => tr('Это я сделаю у тебя на компьютере', "That I'll do on your computer", 'Buni kompyuteringda qilaman') + (names.length ? `: ${names.join(', ')}` : '.');
// what is no quick command goes to the AI in the program
const toAI = tr => tr('Это я спрошу у ИИ, когда буду у тебя на компьютере.', "That one I'll ask the AI, once I'm on your computer.", "Buni kompyuteringda bo'lganimda AIdan so'rayman.");
// «покажи, где включить тёмную тему» comes back as {app: 'где включить…'}: no app by that name, a question for the AI
const QUESTION = /^(где|куда|как|qayerda|qayerga|qanday|where|how)(\s|$)/i;

// one {actions}, {app}, {window} or {ask} result
function one(r, tr, talk, rnd) {
    const looks = [], away = [], says = [];
    let headphones = false;
    if (r.app && !r.url && QUESTION.test(r.app))
        says.push(toAI(tr));
    else if (r.ask === 'say')
        says.push(String(r.arg ?? ''));
    else if (r.ask)
        TALK.includes(r.ask) && talk ? says.push(String(talk(r.ask, r.arg) ?? '')) : away.push('computer');
    else if (r.app || r.url)
        away.push('open_app');
    else if (r.window)
        away.push('window_action');
    for (const {name, args = {}} of r.actions ?? []) {
        if (name === 'set_look' && args.part === 'random')
            looks.push(...Object.entries(SURPRISE).map(([part, list]) => ({part, value: list[Math.floor(rnd() * list.length)]})));
        else if (name === 'set_look')
            looks.push({part: args.part, value: args.value});
        else if (name === 'media' && ['music', 'play'].includes(args.action))
            headphones = true;
        else if (!away.includes(name))
            away.push(name);
    }
    if (looks.length)
        says.push(looks.every(l => l.value === 'none') ? tr('Снял', 'Off it goes', 'Yechdim') : tr('Как тебе?', 'How do I look?', 'Qalay?'));
    if (headphones)
        says.push(tr('Включил музыку', "Music's on", "Musiqa qo'ydim"));
    if (away.length)
        says.push(computer(away.map(n => what(n, tr)).filter(Boolean), tr));
    return {looks, headphones, says};
}

// -> {looks: [{part, value}], headphones?: true, frame?: 'happy', say}
// parts of looks: hat, face, neck, shape, skin, eyes go into the sprite; glow and size the page puts on the pet itself
export function answer(result, tr, talk = null, rnd = Math.random) {
    if (!result)
        return {looks: [], say: toAI(tr)};
    const parts = (result.all ?? [result]).map(r => one(r, tr, talk, rnd));
    const looks = parts.flatMap(p => p.looks), says = parts.flatMap(p => p.says).filter(Boolean);
    // lines joined into one: each but the last ends like a sentence
    const say = says.map((s, i) => i < says.length - 1 && !/[.!?…]$/.test(s) ? `${s}.` : s).join(' ');
    return {looks, ...parts.some(p => p.headphones) && {headphones: true}, ...looks.length && {frame: 'happy'}, say};
}
