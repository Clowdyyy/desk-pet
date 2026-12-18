// Pure helpers for the "mini Jarvis" (no GNOME imports, tested with gjs -m tests/run.js).

export function wantsClipboard(text) {
    return /буфер|скопирова|clipboard/i.test(text ?? '');
}

// typed questions about the screen get the screenshot right away (no extra round trip)
export function wantsScreen(text) {
    return /(на|с|этом|моём|моем) экран|что (тут|здесь|это)(?![а-яё])|скрин|посмотри|глянь|эт(у|а|о|ой) (ошибк|задач|окн|страниц|картинк|текст)/i.test(text ?? '');
}

// how long an answer stays on screen
export function bubbleMs(text) {
    const n = (text ?? '').length;
    return Math.min(22000, Math.max(4000, 3000 + n * 60));
}

const clampInt = (v, lo, hi) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null;
};

// validate one action from the model -> normalized {name, args} or null
export function normalizeAction(a) {
    const args = a?.args ?? {};
    switch (a?.name) {
    case 'open_app': {
        const name = String(args.name ?? '').trim().slice(0, 60);
        return name ? {name: 'open_app', args: {name}} : null;
    }
    case 'open_url': {
        const url = String(args.url ?? '').trim();
        return /^https?:\/\/[^\s]+$/i.test(url) ? {name: 'open_url', args: {url}} : null;
    }
    case 'play_music': {
        const query = String(args.query ?? '').trim().slice(0, 150);
        const kind = ['track', 'album', 'artist', 'playlist'].includes(args.kind) ? args.kind : 'track';
        return query ? {name: 'play_music', args: {query, kind}} : null;
    }
    case 'web_search': {
        const query = String(args.query ?? '').trim().slice(0, 300);
        return query ? {name: 'web_search', args: {query}} : null;
    }
    case 'set_reminder': {
        const minutes = clampInt(args.minutes, 1, 1440);
        const text = String(args.text ?? '').trim().slice(0, 120) || 'Напоминание';
        return minutes ? {name: 'set_reminder', args: {minutes, text}} : null;
    }
    case 'cancel_reminders':
    case 'lock_screen':
        return {name: a.name, args: {}};
    case 'media':
        return ['play_pause', 'next', 'previous'].includes(args.action) ? {name: 'media', args: {action: args.action}} : null;
    case 'volume': {
        if (!['up', 'down', 'set', 'mute', 'unmute'].includes(args.action))
            return null;
        if (args.action === 'set') {
            const percent = clampInt(args.percent, 0, 100);
            return percent === null ? null : {name: 'volume', args: {action: 'set', percent}};
        }
        return {name: 'volume', args: {action: args.action}};
    }
    case 'do_not_disturb':
        return {name: 'do_not_disturb', args: {on: !!args.on}};
    case 'look_at_screen':
        return {name: 'look_at_screen', args: {}};
    case 'brightness': {
        if (!['up', 'down', 'set'].includes(args.action))
            return null;
        if (args.action !== 'set')
            return {name: 'brightness', args: {action: args.action}};
        const percent = clampInt(args.percent, 5, 100);
        return percent === null ? null : {name: 'brightness', args: {action: 'set', percent}};
    }
    case 'wifi':
    case 'bluetooth':
        return {name: a.name, args: {on: !!args.on}};
    case 'power': {
        if (!['shutdown', 'reboot', 'suspend', 'cancel'].includes(args.action))
            return null;
        const minutes = args.action === 'cancel' ? 0 : clampInt(args.minutes ?? 0, 0, 1440) ?? 0;
        return {name: 'power', args: {action: args.action, minutes}};
    }
    case 'open_folder':
        return FOLDERS.includes(args.folder) ? {name: 'open_folder', args: {folder: args.folder}} : null;
    case 'find_file': {
        const query = String(args.query ?? '').trim().slice(0, 100);
        const kind = ['folder', 'document', 'image', 'video', 'audio'].includes(args.kind) ? args.kind : 'any';
        return query ? {name: 'find_file', args: {query, kind}} : null;
    }
    case 'move_pet':
        return PLACES.includes(args.place) ? {name: 'move_pet', args: {place: args.place}} : null;
    case 'fly_around':
    case 'hide_pet':
        return {name: a.name, args: {}};
    case 'pet_setting':
        return SETTING_KEYS[args.name] ? {name: 'pet_setting', args: {key: SETTING_KEYS[args.name], on: !!args.on}} : null;
    case 'set_color':
        return COLORS[args.color] ? {name: 'set_color', args: {color: args.color}} : null;
    default:
        return null;
    }
}

export const FOLDERS = ['home', 'downloads', 'documents', 'desktop', 'pictures', 'music', 'videos', 'trash'];
const POWER_WORDS = {shutdown: 'выключу компьютер', reboot: 'перезагружу компьютер', suspend: 'усыплю компьютер'};

export const PLACES = ['here', 'bottom_right', 'bottom_left', 'top_right', 'top_left', 'center', 'left', 'right', 'top', 'bottom', 'other_monitor'];
// model name -> key in ~/.config/desk-pet.json, and the word for the reply
export const SETTING_KEYS = {
    on_top: 'onTop', wander: 'wander', mail: 'mailNotify', app_notifications: 'appNotify', limit_flames: 'orbs',
    break: 'breakReminder', meals: 'mealReminder', water: 'waterReminder', eyes: 'eyesReminder', night: 'nightReminder',
};
const SETTING_WORDS = {
    onTop: 'Поверх окон', wander: 'Полёты по экрану', mailNotify: 'Новые письма', appNotify: 'Уведомления приложений',
    orbs: 'Огоньки лимитов', breakReminder: 'Перерывы', mealReminder: 'Обед и ужин', waterReminder: 'Вода',
    eyesReminder: 'Отдых для глаз', nightReminder: 'Ночное напоминание',
};
const COLORS = {blue: 'голубой', mint: 'мятный', lavender: 'лавандовый', pink: 'розовый', gold: 'золотой'};

// target top-left corner for move_pet inside a work area {x, y, width, height}; size = pet size, m = margin
export function placeXY(place, wa, size, m, pointer = null) {
    const L = wa.x + m, R = wa.x + wa.width - size - m, T = wa.y + m, B = wa.y + wa.height - size - m;
    const CX = Math.round(wa.x + (wa.width - size) / 2), CY = Math.round(wa.y + (wa.height - size) / 2);
    switch (place) {
    case 'here': return pointer ? [pointer[0] + m, pointer[1] - size / 2] : [CX, CY];
    case 'bottom_left': return [L, B];
    case 'top_right': return [R, T];
    case 'top_left': return [L, T];
    case 'center': return [CX, CY];
    case 'left': return [L, CY];
    case 'right': return [R, CY];
    case 'top': return [CX, T];
    case 'bottom': return [CX, B];
    default: return [R, B]; // bottom_right
    }
}

// what the pet says when the model only called a function
export function actionReply(a) {
    const g = a.args;
    switch (a.name) {
    case 'open_app': return `Открываю ${g.name}`;
    case 'open_url': return 'Открываю страницу';
    case 'play_music': return `Ищу в Spotify: ${g.query}`;
    case 'web_search': return `Ищу: ${g.query}`;
    case 'set_reminder': return `Напомню через ${fmtMinutes(g.minutes)}`;
    case 'cancel_reminders': return 'Напоминания отменил';
    case 'lock_screen': return 'Запираю экран';
    case 'media': return {play_pause: 'Готово', next: 'Следующий трек', previous: 'Предыдущий трек'}[g.action];
    case 'volume': return g.action === 'set' ? `Громкость ${g.percent}%` : {up: 'Громче', down: 'Тише', mute: 'Звук выключен', unmute: 'Звук включён'}[g.action];
    case 'do_not_disturb': return g.on ? 'Не беспокоить: включено' : 'Не беспокоить: выключено';
    case 'brightness': return g.action === 'set' ? `Яркость ${g.percent}%` : g.action === 'up' ? 'Ярче' : 'Темнее';
    case 'wifi': return g.on ? 'Wi-Fi включён' : 'Wi-Fi выключен. Пока его нет, я не смогу отвечать';
    case 'bluetooth': return g.on ? 'Bluetooth включён' : 'Bluetooth выключен';
    case 'power':
        if (g.action === 'cancel')
            return 'Отменил';
        return g.minutes ? `Через ${fmtMinutes(g.minutes)} ${POWER_WORDS[g.action]}` : g.action === 'suspend' ? 'Сплю…' : 'Подтверди в окошке';
    case 'open_folder': return 'Открываю папку';
    case 'find_file': return `Ищу «${g.query}»`;
    case 'move_pet': return g.place === 'here' ? 'Лечу к тебе!' : 'Переезжаю!';
    case 'fly_around': return 'Уиии!';
    case 'hide_pet': return 'Ладно, до завтра! Позовёшь — вернусь';
    case 'pet_setting': return `${SETTING_WORDS[g.key]}: ${g.on ? 'включено' : 'выключено'}`;
    case 'set_color': return `Теперь я ${COLORS[g.color]}`;
    }
    return 'Готово';
}

export function fmtMinutes(m) {
    if (m < 60)
        return `${m} мин`;
    const h = Math.floor(m / 60), r = m % 60;
    return r ? `${h} ч ${r} мин` : `${h} ч`;
}

export function errorReply(kind) {
    return {
        nokey: 'Мне нужен ключ Gemini.\nСкопируй его в aistudio.google.com и выбери в моём меню «Вставить ключ Gemini из буфера»',
        badkey: 'Ключ Gemini не подходит. Скопируй новый и вставь через моё меню',
        region: 'Gemini не работает из этой страны без VPN',
        quota: 'Бесплатные запросы Gemini на сегодня кончились, попробуй позже',
        net: 'Не могу достучаться до Gemini — есть интернет?',
        busy: 'Секунду, ещё думаю над прошлым',
    }[kind] ?? 'Gemini ответил ошибкой, попробуй ещё раз';
}

// Google keys used to start with "AIza"; newer AI Studio keys look different,
// so accept any single token of key characters and let Google decide (--check).
export function looksLikeKey(s) {
    return /^[0-9A-Za-z_.-]{30,200}$/.test((s ?? '').trim());
}

export function keyProblem(s) {
    const t = (s ?? '').trim();
    if (!t)
        return 'Буфер обмена пуст.\nСкопируй ключ в AI Studio ещё раз';
    return `В буфере не ключ, а текст из ${t.length} знаков.\nСкопируй ключ в AI Studio ещё раз`;
}

// split reminders into due and pending
export function splitReminders(list, nowMs) {
    const due = [], rest = [];
    for (const r of Array.isArray(list) ? list : []) {
        if (!Number.isFinite(r?.at))
            continue;
        (r.at <= nowMs ? due : rest).push(r);
    }
    return {due, rest};
}

// conversation memory: forget after 10 minutes of silence, keep the last 8 turns
export function pushHistory(hist, role, text, nowMs) {
    const fresh = hist.lastAt && nowMs - hist.lastAt > 10 * 60000 ? [] : hist.turns;
    return {turns: [...fresh, {role, text}].slice(-8), lastAt: nowMs};
}
