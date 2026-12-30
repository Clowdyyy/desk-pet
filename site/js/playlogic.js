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

const what = (name, tr) => ({
    volume: tr('громкость', 'volume', 'ovoz balandligi'),
    window_action: tr('окна', 'windows', 'oynalar'),
    open_app: tr('открою программу', 'open the app', 'dasturni ochaman'),
    open_url: tr('открою сайт', 'open the site', 'saytni ochaman'),
    brightness: tr('яркость', 'brightness', 'yorqinlik'),
    media: tr('музыка', 'music', 'musiqa'),
    computer: tr('загляну в систему', 'check the system', 'tizimni tekshiraman'),
})[name] ?? name;

// one {actions}, {app}, {window} or {ask} result
function one(r, tr, talk, rnd) {
    const looks = [], away = [], says = [];
    let headphones = false;
    if (r.ask === 'say')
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
        says.push(tr('Это я сделаю у тебя на компьютере: ', "That I'll do on your computer: ", 'Buni kompyuteringizda qilaman: ') + away.map(n => what(n, tr)).join(', '));
    return {looks, headphones, says};
}

// -> {looks: [{part, value}], headphones?: true, frame?: 'happy', say}
export function answer(result, tr, talk = null, rnd = Math.random) {
    if (!result)
        return {looks: [], say: tr('Это я спрошу у ИИ, когда буду у тебя на компьютере.', "That one I'll ask the AI, once I'm on your computer.", "Buni kompyuteringizda bo'lganimda AIdan so'rayman.")};
    const parts = (result.all ?? [result]).map(r => one(r, tr, talk, rnd));
    const looks = parts.flatMap(p => p.looks), says = parts.flatMap(p => p.says).filter(Boolean);
    // lines joined into one: each but the last ends like a sentence
    const say = says.map((s, i) => i < says.length - 1 && !/[.!?…]$/.test(s) ? `${s}.` : s).join(' ');
    return {looks, ...parts.some(p => p.headphones) && {headphones: true}, ...looks.length && {frame: 'happy'}, say};
}
