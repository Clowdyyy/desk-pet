// Pure helpers for the "mini Jarvis" (no GNOME imports, tested with gjs -m tests/run.js).
import {serviceName} from './options.js';
import {tr, lang} from './i18n.js';
import {LOOK, label} from './options.js';

export function wantsClipboard(text) {
    return /буфер|скопирова|clipboard/i.test(text ?? '');
}

// Typed questions about the screen get the screenshot right away (no extra round trip). With a screenshot
// attached he can only answer, not act, so this must not catch "посмотри погоду" or "что это за фильм ...".
export function wantsScreen(text) {
    const t = text ?? '';
    return /((на|с) (моем |моём |этом |моего )?экран|на этом скрин|скриншот)/i.test(t) && !/(яркост|заблок|громк|ярче|темнее|полный экран|весь экран)/i.test(t) ||
        /^(а |ну |слушай,? )?(посмотри|глянь|взгляни)([ ,]+(сюда|что (тут|здесь|это|за )|на это)|[.!]?$)/i.test(t) ||
        /^(а |ну )?что (тут|здесь|это)( такое| написано| за ошибка| значит| не так)?[?!. ]*$/i.test(t) ||
        /(реши|объясни|переведи|исправь|разбер)[а-я]*( мне)? эт(у|о|от|и)( (задач|ошибк|окн|страниц|картинк|текст|пример|тест)[а-я]*)?[?!. ]*$/i.test(t) ||
        /\b(on (my|the|this) screen|this (error|window|page|picture|screenshot)|look at (this|the screen)|what('s| is) this\??$)/i.test(t);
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
        const text = String(args.text ?? '').trim().slice(0, 120) || tr('Напоминание', 'Reminder', 'Eslatma');
        const at = /^\d\d:\d\d$/.test(args.at ?? '') ? {at: args.at} : {};
        return minutes ? {name: 'set_reminder', args: {minutes, text, ...at, ...args.alarm && {alarm: true}}} : null;
    }
    case 'timer': {
        const seconds = clampInt(args.seconds, 1, 86400);
        return seconds ? {name: 'timer', args: {seconds}} : null;
    }
    case 'window_action': {
        const target = String(args.target ?? '').trim().slice(0, 80);
        return WINDOW_ACTIONS.includes(args.action) ? {name: 'window_action', args: {target, action: args.action}} : null;
    }
    case 'desktop':
        return ['overview', 'apps', 'next', 'previous'].includes(args.action) ? {name: 'desktop', args: {action: args.action}} : null;
    case 'theme':
        return {name: 'theme', args: {dark: !!args.dark}};
    case 'night_light':
    case 'microphone':
        return {name: a.name, args: {on: !!args.on}};
    case 'audio_output': {
        const device = String(args.device ?? '').trim().slice(0, 60);
        return device ? {name: 'audio_output', args: {action: 'set', device}} : null;
    }
    case 'settings_panel':
        return PANELS.includes(args.panel) ? {name: 'settings_panel', args: {panel: args.panel}} : null;
    case 'stopwatch':
        return ['start', 'read', 'stop'].includes(args.action) ? {name: 'stopwatch', args: {action: args.action}} : null;
    case 'note': {
        const text = String(args.text ?? '').trim().slice(0, 500);
        return text ? {name: 'note', args: {text}} : null;
    }
    case 'cancel_reminders':
    case 'lock_screen':
    case 'now_playing':
    case 'screenshot':
    case 'empty_trash':
    case 'open_notes':
    case 'password':
        return {name: a.name, args: {}};
    case 'media':
        return ['play_pause', 'play', 'pause', 'music', 'next', 'previous'].includes(args.action) ? {name: 'media', args: {action: args.action}} : null;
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
    case 'set_look': {
        if (args.part === 'random')
            return {name: 'set_look', args: {part: 'random', value: null}};
        const value = String(args.value ?? '').toLowerCase();
        return LOOK[args.part]?.some(([v]) => v === value) ? {name: 'set_look', args: {part: args.part, value}} : null;
    }
    default:
        return null;
    }
}

export const WINDOW_ACTIONS = ['focus', 'close', 'minimize', 'restore', 'maximize', 'unmaximize', 'fullscreen', 'left', 'right', 'other_monitor', 'quit'];
export const PANELS = ['wifi', 'bluetooth', 'sound', 'display', 'power', 'keyboard', 'mouse', 'notifications', 'background'];
// these answer by themselves a moment later, when the result is known
export const ANSWERS_LATER = ['media', 'now_playing', 'screenshot', 'empty_trash', 'audio_output', 'find_file', 'play_music'];
export const FOLDERS = ['home', 'downloads', 'documents', 'desktop', 'pictures', 'music', 'videos', 'trash'];
const POWER_WORDS = {shutdown: ['выключу компьютер', 'I will shut down', "kompyuterni o'chiraman"], reboot: ['перезагружу компьютер', 'I will reboot', 'kompyuterni qayta ishga tushiraman'], suspend: ['усыплю компьютер', 'I will go to sleep', "kompyuterni uyqu rejimiga o'tkazaman"]};

export const PLACES = ['here', 'bottom_right', 'bottom_left', 'top_right', 'top_left', 'center', 'left', 'right', 'top', 'bottom', 'other_monitor'];
// model name -> key in ~/.config/desk-pet.json, and the word for the reply
export const SETTING_KEYS = {
    on_top: 'onTop', wander: 'wander', all_monitors: 'wanderFar', mail: 'mailNotify', app_notifications: 'appNotify', limit_flames: 'orbs', trail: 'trail',
    break: 'breakReminder', meals: 'mealReminder', water: 'waterReminder', eyes: 'eyesReminder', night: 'nightReminder',
};
export const SETTING_WORDS = {
    onTop: ['Поверх окон', 'Above windows', 'Oynalar ustida'], wander: ['Полёты по экрану', 'Flying around', "Ekran bo'ylab uchish"], wanderFar: ['Полёты по всем мониторам', 'Flying to all monitors', "Hamma monitorlar bo'ylab uchish"],
    trail: ['Искры в полёте', 'Sparkles in flight', 'Uchishdagi uchqunlar'],
    mailNotify: ['Новые письма', 'New mail', 'Yangi xatlar'], appNotify: ['Уведомления приложений', 'App notifications', 'Ilova bildirishnomalari'],
    orbs: ['Огоньки', 'Flames', 'Olovchalar'], breakReminder: ['Перерывы', 'Breaks', 'Tanaffuslar'], mealReminder: ['Обед и ужин', 'Lunch and dinner', 'Tushlik va kechki ovqat'], waterReminder: ['Вода', 'Water', 'Suv'],
    eyesReminder: ['Отдых для глаз', 'Eye rest', "Ko'zlarga dam"], nightReminder: ['Ночное напоминание', 'Night reminder', 'Tungi eslatma'],
};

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
    case 'open_app': return tr(`Открываю ${g.name}`, `Opening ${g.name}`, `Ochyapman: ${g.name}`);
    case 'open_url': return tr('Открываю страницу', 'Opening the page', 'Sahifani ochyapman');
    case 'play_music': return tr(`Ищу в Spotify: ${g.query}`, `Looking in Spotify: ${g.query}`, `Spotifydan qidiryapman: ${g.query}`);
    case 'web_search': return tr(`Ищу: ${g.query}`, `Searching: ${g.query}`, `Qidiryapman: ${g.query}`);
    case 'set_reminder': return g.at ? g.alarm ? tr(`Разбужу в ${g.at}`, `I will wake you at ${g.at}`, `Soat ${g.at}da uyg'otaman`) : tr(`Напомню в ${g.at}`, `I will remind you at ${g.at}`, `Soat ${g.at}da eslataman`) : tr(`Напомню через ${fmtMinutes(g.minutes)}`, `I will remind you in ${fmtMinutes(g.minutes)}`, `${fmtMinutes(g.minutes)} o'tgach eslataman`);
    case 'cancel_reminders': return tr('Напоминания отменил', 'Reminders cancelled', 'Eslatmalarni bekor qildim');
    case 'timer': return tr(`Засёк ${fmtSeconds(g.seconds)}`, `Timer set: ${fmtSeconds(g.seconds)}`, `Taymer qo'ydim: ${fmtSeconds(g.seconds)}`);
    case 'window_action': return WINDOW_WORDS(g);
    case 'scroll': return g.dir === 'up' ? tr('Листаю вверх', 'Scrolling up', 'Yuqoriga aylantiryapman') : tr('Листаю вниз', 'Scrolling down', 'Pastga aylantiryapman');
    case 'press_keys': return {'ctrl+Tab': tr('Следующая вкладка', 'Next tab', 'Keyingi vkladka'), 'ctrl+shift+Tab': tr('Предыдущая вкладка', 'Previous tab', 'Oldingi vkladka'),
        'ctrl+t': tr('Новая вкладка', 'New tab', 'Yangi vkladka'), 'alt+Left': tr('Назад', 'Back', 'Orqaga'), 'alt+Right': tr('Вперёд', 'Forward', 'Oldinga')}[g.keys] ?? tr('Нажал', 'Pressed', 'Bosdim');
    case 'desktop': return g.action === 'next' ? tr('Следующий стол', 'Next workspace', 'Keyingi ish stoli') : g.action === 'previous' ? tr('Предыдущий стол', 'Previous workspace', 'Oldingi ish stoli') : tr('Вот, смотри', 'Here you go', 'Mana, qara');
    case 'theme': return g.dark ? tr('Тёмная тема', 'Dark theme', "Qorong'i mavzu") : tr('Светлая тема', 'Light theme', "Yorug' mavzu");
    case 'night_light': return g.on ? tr('Ночной свет включён', 'Night light is on', "Tungi yorug'lik yoqildi") : tr('Ночной свет выключен', 'Night light is off', "Tungi yorug'lik o'chirildi");
    case 'microphone': return g.on ? tr('Микрофон включён', 'The microphone is on', 'Mikrofon yoqildi') : tr('Микрофон выключен. Голосом меня теперь не позвать', 'The microphone is off. You cannot call me by voice now', "Mikrofon o'chirildi. Endi meni ovoz bilan chaqirib bo'lmaydi");
    case 'settings_panel': return tr('Открываю настройки', 'Opening the settings', 'Sozlamalarni ochyapman');
    case 'stopwatch': return g.action === 'start' ? tr('Время пошло!', 'The clock is ticking!', 'Vaqt ketdi!') : tr('Стоп', 'Stopped', "To'xtatdim");
    case 'note': return tr(`Записал: ${g.text}`, `Noted: ${g.text}`, `Yozib qo'ydim: ${g.text}`);
    case 'open_notes': return tr('Твои заметки', 'Your notes', 'Sening qaydlaring');
    case 'password': return tr('Новый пароль уже в буфере обмена. Вставь и сохрани', 'A new password is on the clipboard. Paste it and keep it', "Yangi parol allaqachon buferda. Joylashtir va saqlab qo'y");
    case 'screenshot': return tr('Делаю снимок экрана', 'Taking a screenshot', 'Skrinshot olyapman');
    case 'now_playing': return tr('Сейчас посмотрю', 'Let me see', 'Hozir qarayman');
    case 'audio_output': return tr(`Переключаю звук: ${g.device}`, `Switching the sound: ${g.device}`, `Ovozni almashtiryapman: ${g.device}`);
    case 'empty_trash': return tr('Подтверди, и очищу', 'Confirm and I will empty it', 'Tasdiqla, tozalayman');
    case 'lock_screen': return tr('Запираю экран', 'Locking the screen', 'Ekranni qulflayapman');
    case 'media': return {play: tr('Играет', 'Playing', 'Chalinyapti'), pause: tr('Пауза', 'Paused', 'Pauza'), music: tr('Включаю музыку', 'Starting the music', 'Musiqani yoqyapman'), play_pause: tr('Готово', 'Done', 'Tayyor'), next: tr('Следующий трек', 'Next track', 'Keyingi trek'), previous: tr('Предыдущий трек', 'Previous track', 'Oldingi trek')}[g.action];
    case 'volume': return g.action === 'set' ? tr(`Громкость ${g.percent}%`, `Volume ${g.percent}%`, `Ovoz ${g.percent}%`)
        : {up: tr('Громче', 'Louder', 'Balandroq'), down: tr('Тише', 'Quieter', 'Pastroq'), mute: tr('Звук выключен', 'Muted', "Ovoz o'chirildi"), unmute: tr('Звук включён', 'Sound is on', 'Ovoz yoqildi')}[g.action];
    case 'do_not_disturb': return g.on ? tr('Не беспокоить: включено', 'Do not disturb: on', 'Bezovta qilmaslik: yoqildi') : tr('Не беспокоить: выключено', 'Do not disturb: off', "Bezovta qilmaslik: o'chirildi");
    case 'brightness': return g.action === 'set' ? tr(`Яркость ${g.percent}%`, `Brightness ${g.percent}%`, `Yorqinlik ${g.percent}%`) : g.action === 'up' ? tr('Ярче', 'Brighter', 'Yorqinroq') : tr('Темнее', 'Darker', "Qorong'iroq");
    case 'wifi': return g.on ? tr('Wi-Fi включён', 'Wi-Fi is on', 'Wi-Fi yoqildi') : tr('Wi-Fi выключен. Пока его нет, я не смогу отвечать', 'Wi-Fi is off. Without it I cannot answer', "Wi-Fi o'chirildi. Usiz javob bera olmayman");
    case 'bluetooth': return g.on ? tr('Bluetooth включён', 'Bluetooth is on', 'Bluetooth yoqildi') : tr('Bluetooth выключен', 'Bluetooth is off', "Bluetooth o'chirildi");
    case 'power':
        if (g.action === 'cancel')
            return tr('Отменил', 'Cancelled', 'Bekor qildim');
        return g.minutes ? tr(`Через ${fmtMinutes(g.minutes)} ${POWER_WORDS[g.action][0]}`, `${POWER_WORDS[g.action][1]} in ${fmtMinutes(g.minutes)}`, `${fmtMinutes(g.minutes)} o'tgach ${POWER_WORDS[g.action][2]}`)
            : g.action === 'suspend' ? tr('Сплю…', 'Going to sleep…', 'Uxlayapman…') : tr('Подтверди в окошке', 'Confirm in the dialog', 'Oynachada tasdiqla');
    case 'open_folder': return tr('Открываю папку', 'Opening the folder', 'Papkani ochyapman');
    case 'find_file': return tr(`Ищу «${g.query}»`, `Looking for “${g.query}”`, `«${g.query}»ni qidiryapman`);
    case 'move_pet': return g.place === 'here' ? tr('Лечу к тебе!', 'Coming to you!', 'Yoningga uchyapman!') : tr('Переезжаю!', 'Moving!', "Ko'chyapman!");
    case 'fly_around': return tr('Уиии!', 'Wheee!', 'Uiii!');
    case 'hide_pet': return tr('Ладно, до завтра!', 'See you tomorrow!', 'Mayli, ertagacha!');
    case 'pet_setting': {
        const [ru, en, uz] = SETTING_WORDS[g.key];
        return `${tr(ru, en, uz)}: ${g.on ? tr('включено', 'on', 'yoqilgan') : tr('выключено', 'off', "o'chirilgan")}`;
    }
    case 'set_look': return g.part === 'random' ? tr('Как тебе?', 'How do I look?', 'Qalay, yarashibdimi?') : g.value === 'none' ? tr('Снял', 'Took it off', 'Yechdim')
        : tr(`Теперь так: ${label(LOOK[g.part], g.value, lang()).toLowerCase()}`, `Now: ${label(LOOK[g.part], g.value, lang()).toLowerCase()}`, `Endi shunday: ${label(LOOK[g.part], g.value, lang()).toLowerCase()}`);
    }
    return tr('Готово', 'Done', 'Tayyor');
}

function WINDOW_WORDS({target, action}) {
    const all = target === 'all';
    return {
        minimize: all ? tr('Свернул все окна', 'All windows are down', "Hamma oynalarni yig'dim") : tr('Свернул', 'Minimised', "Yig'dim"), restore: all ? tr('Вернул окна', 'The windows are back', 'Oynalarni qaytardim') : tr('Вернул окно', 'The window is back', 'Oynani qaytardim'),
        maximize: tr('Развернул', 'Maximised', 'Kattalashtirdim'), unmaximize: tr('Вернул обычный размер', 'Normal size again', "Odatiy o'lchamga qaytardim"), close: tr('Закрываю', 'Closing', 'Yopyapman'), quit: tr('Закрываю', 'Closing', 'Yopyapman'), focus: tr('Вот', 'Here it is', 'Mana'),
        fullscreen: tr('Полный экран', 'Full screen', "To'liq ekran"), left: tr('Окно слева', 'On the left', 'Oyna chapda'), right: tr('Окно справа', 'On the right', "Oyna o'ngda"), other_monitor: tr('Перенёс на другой экран', 'Moved to the other screen', "Boshqa ekranga o'tkazdim"),
    }[action];
}

export function fmtSeconds(s) {
    const m = Math.floor(s / 60), r = s % 60;
    return s < 60 ? `${s} ${tr('с', 's', 'son')}` : r && m < 60 ? `${m} ${tr('мин', 'min', 'daq')} ${r} ${tr('с', 's', 'son')}` : fmtMinutes(m);
}

export function fmtMinutes(m) {
    const H = tr('ч', 'h', 'soat'), M = tr('мин', 'min', 'daq');
    if (m < 60)
        return `${m} ${M}`;
    const h = Math.floor(m / 60), r = m % 60;
    return r ? `${h} ${H} ${r} ${M}` : `${h} ${H}`;
}

// ai: the name of the service from options.js
export function errorReply(kind, ai = 'gemini') {
    const n = serviceName(ai), free = ai === 'gemini';
    if (ai === 'ollama' && kind === 'net')
        return tr('Ollama не отвечает. Запусти её: ollama serve', 'Ollama does not answer. Start it: ollama serve', 'Ollama javob bermayapti. Uni ishga tushir: ollama serve');
    if (ai === 'ollama' && kind === 'nomodel')
        return tr('В Ollama нет такой модели. Скачай её: ollama pull <модель>', 'Ollama does not have this model. Get it: ollama pull <model>', "Ollamada bunday model yo'q. Yuklab ol: ollama pull <model>");
    return {
        nokey: free ? tr('Мне нужен ключ Gemini (он бесплатный).\nСкопируй его в aistudio.google.com и выбери в моём меню «Вставить ключ ИИ из буфера»',
            'I need a Gemini key (it is free).\nCopy one at aistudio.google.com and choose “Paste the AI key” in my menu', "Menga Gemini kaliti kerak (u bepul).\nUni aistudio.google.com saytidan nusxala va menyumda «AI kalitini buferdan qo'yish»ni tanla")
            : tr(`Мне нужен ключ ${n}.\nСкопируй его и выбери в моём меню «Вставить ключ ИИ из буфера»`, `I need a key for ${n}.\nCopy it and choose “Paste the AI key” in my menu`, `Menga ${n} kaliti kerak.\nUni nusxala va menyumda «AI kalitini buferdan qo'yish»ni tanla`),
        badkey: tr(`Ключ ${n} не подходит. Скопируй новый и вставь через моё меню`, `The ${n} key does not work. Copy a new one and paste it from my menu`, `${n} kaliti to'g'ri kelmadi. Yangisini nusxalab, menyum orqali qo'y`),
        region: tr(`${n} не работает из этой страны без VPN`, `${n} is not available in this country without a VPN`, `${n} bu davlatda VPNsiz ishlamaydi`),
        quota: free ? tr('Бесплатные запросы Gemini на сегодня кончились, попробуй позже', 'The free Gemini requests are used up for today, try later', "Bugungi bepul Gemini so'rovlari tugadi, keyinroq urinib ko'r")
            : tr(`${n} просит подождать: слишком много запросов`, `${n} asks to wait: too many requests`, `${n} kutib turishni so'rayapti: so'rovlar juda ko'p`),
        nocredit: tr(`На счёте ${n} кончились деньги. Пополни его или выбери другой ИИ в настройках`, `The ${n} account is out of credit. Top it up or choose another AI in the settings`, `${n} hisobida pul tugadi. Hisobni to'ldir yoki sozlamalarda boshqa AI tanla`),
        nomodel: tr(`У ${n} нет такой модели. Проверь её имя в настройках`, `${n} does not have this model. Check its name in the settings`, `${n} bunday modelni bilmaydi. Sozlamalarda uning nomini tekshir`),
        badurl: tr('Адрес ИИ в настройках не подходит. Нужен https://… или адрес в домашней сети', 'The AI address in the settings does not work. It must be https://… or inside your home network', "Sozlamalardagi AI manzili to'g'ri kelmaydi. https://… yoki uy tarmog'idagi manzil kerak"),
        noears: tr(`${n} не умеет слушать. Установи голос: ./install.sh --voice, или напиши мне`, `${n} cannot listen. Install the voice: ./install.sh --voice, or type to me`, `${n} tinglay olmaydi. Ovozni o'rnat: ./install.sh --voice, yoki menga yozib yubor`),
        net: tr(`Не могу достучаться до ${n}. Есть интернет?\nОкна, музыка, таймер, счёт и заметки работают и без него`, `I cannot reach ${n}. Is there internet?\nWindows, music, timers, sums and notes work without it`, `${n} bilan bog'lana olmayapman. Internet bormi?\nOynalar, musiqa, taymer, hisob-kitob va qaydlar usiz ham ishlaydi`),
        slow: tr(`${n} сейчас перегружен и молчит. Попробуй ещё раз чуть позже`, `${n} is overloaded and silent right now. Try again in a bit`, `${n} hozir juda band va jim. Birozdan keyin yana urinib ko'r`),
        busy: tr('Секунду, ещё думаю над прошлым', 'One second, still thinking about the last one', "Bir soniya, hali oldingisi ustida o'ylayapman"),
    }[kind] ?? tr(`${n} ответил ошибкой, попробуй ещё раз`, `${n} answered with an error, try again`, `${n} xato bilan javob berdi, yana urinib ko'r`);
}

// Google keys used to start with "AIza"; newer AI Studio keys look different,
// so accept any single token of key characters and let the service decide (--check).
export function looksLikeKey(s) {
    return /^[0-9A-Za-z_.-]{20,300}$/.test((s ?? '').trim());
}

export function keyProblem(s) {
    const t = (s ?? '').trim();
    if (!t)
        return tr('Буфер обмена пуст.\nСкопируй ключ ещё раз', 'The clipboard is empty.\nCopy the key again', "Bufer bo'sh.\nKalitni yana nusxala");
    return tr(`В буфере не ключ, а текст из ${t.length} знаков.\nСкопируй ключ ещё раз`,
        `The clipboard holds ${t.length} characters that are not a key.\nCopy the key again`, `Buferda kalit emas, ${t.length} belgili matn bor.\nKalitni yana nusxala`);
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

// "мои напоминания" -> one line for each, the nearest first
export function remindersText(list, nowMs) {
    return [...Array.isArray(list) ? list : []].sort((a, b) => a.at - b.at).slice(0, 6).map(r => {
        const left = Math.max(1, Math.round((r.at - nowMs) / 1000));
        return `${r.text} · ${tr('через', 'in', 'yana')} ${fmtSeconds(left < 3600 ? left : Math.round(left / 60) * 60)}`;
    }).join('\n') || tr('Напоминаний нет', 'No reminders', "Eslatmalar yo'q");
}

// conversation memory: forget after 10 minutes of silence, keep the last 8 turns
export function pushHistory(hist, role, text, nowMs) {
    const fresh = hist.lastAt && nowMs - hist.lastAt > 10 * 60000 ? [] : hist.turns;
    return {turns: [...fresh, {role, text}].slice(-8), lastAt: nowMs};
}
