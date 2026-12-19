// Everything that can be customised, in one place: [value, Russian, English].
// Pure: shared by the shell, the settings window, the assistant and the tests.

export const LOOK = {
    glow: [['blue', 'Голубой', 'Blue'], ['mint', 'Мятный', 'Mint'], ['lavender', 'Лавандовый', 'Lavender'], ['pink', 'Розовый', 'Pink'],
        ['gold', 'Золотой', 'Gold'], ['coral', 'Коралловый', 'Coral'], ['lime', 'Лаймовый', 'Lime'], ['cyan', 'Бирюзовый', 'Cyan'],
        ['white', 'Белый', 'White'], ['violet', 'Фиолетовый', 'Violet']],
    skin: [['classic', 'Классический', 'Classic'], ['cream', 'Сливочный', 'Cream'], ['mint', 'Мятный', 'Mint'], ['rose', 'Розовый', 'Rose'],
        ['sky', 'Небесный', 'Sky'], ['lilac', 'Сиреневый', 'Lilac'], ['ember', 'Огненный', 'Ember'], ['midnight', 'Полночь', 'Midnight'],
        ['slime', 'Слайм', 'Slime'], ['mono', 'Чёрно-белый', 'Mono']],
    shape: [['ghost', 'Призрак', 'Ghost'], ['cat', 'Котик', 'Cat'], ['drop', 'Капля', 'Drop'], ['jelly', 'Медуза', 'Jelly'], ['bunny', 'Зайка', 'Bunny']],
    eyes: [['classic', 'Обычные', 'Classic'], ['big', 'Большие', 'Big'], ['dot', 'Точки', 'Dots'], ['star', 'Звёздочки', 'Stars'],
        ['sleepy', 'Сонные', 'Sleepy'], ['cool', 'Дерзкие', 'Cool']],
    hat: [['none', 'Без шляпы', 'None'], ['auto', 'По сезону', 'By season'], ['crown', 'Корона', 'Crown'], ['wizard', 'Волшебник', 'Wizard'],
        ['party', 'Колпак', 'Party hat'], ['santa', 'Новогодняя', 'Santa'], ['beanie', 'Шапка', 'Beanie'], ['tophat', 'Цилиндр', 'Top hat'],
        ['flower', 'Цветок', 'Flower'], ['bow', 'Бантик', 'Bow'], ['halo', 'Нимб', 'Halo'], ['horns', 'Рожки', 'Horns'],
        ['cap', 'Кепка', 'Cap'], ['pumpkin', 'Тыква', 'Pumpkin'],
        ['ushanka', 'Ушанка', 'Ushanka'], ['earmuffs', 'Меховые наушники', 'Earmuffs'], ['antlers', 'Оленьи рога', 'Antlers'], ['elf', 'Колпак эльфа', 'Elf hat'], ['tree', 'Ёлочка', 'Little tree']],
    face: [['none', 'Ничего', 'None'], ['glasses', 'Очки', 'Glasses'], ['shades', 'Тёмные очки', 'Shades'], ['monocle', 'Монокль', 'Monocle'],
        ['mustache', 'Усы', 'Mustache'], ['mask', 'Маска', 'Mask']],
    neck: [['none', 'Ничего', 'None'], ['scarf', 'Шарф', 'Scarf'], ['bowtie', 'Бабочка', 'Bow tie'], ['medal', 'Медаль', 'Medal'], ['bell', 'Колокольчик', 'Bell'],
        ['knitted', 'Вязаный шарф', 'Knitted scarf'], ['lights', 'Гирлянда', 'Fairy lights']],
    size: [['small', 'Маленький', 'Small'], ['normal', 'Обычный', 'Normal'], ['large', 'Большой', 'Large'], ['huge', 'Огромный', 'Huge']],
    opacity: [['ghostly', 'Призрачный', 'Ghostly'], ['normal', 'Обычный', 'Normal'], ['solid', 'Плотный', 'Solid']],
};

export const SIZE_PX = {small: 2, normal: 3, large: 4, huge: 6}; // screen pixels per sprite pixel
export const GLOW_OPACITY = 170; // of 255, the calm glow: on the desktop and in the preview
export const OPACITY = {ghostly: 0.6, normal: 0.82, solid: 1};

export const BEHAVIOUR = {
    bob: [['auto', 'Авто: экономно от батареи', 'Auto: saves battery'], ['smooth', 'Плавно', 'Smooth'], ['eco', 'Экономно', 'Economical'], ['off', 'Не парить', 'Off']],
    liveliness: [['calm', 'Спокойный', 'Calm'], ['normal', 'Обычный', 'Normal'], ['lively', 'Непоседа', 'Lively']],
    talk: [['quiet', 'Молчун', 'Quiet'], ['normal', 'Обычный', 'Normal'], ['chatty', 'Болтун', 'Chatty']],
    lang: [['auto', 'Как в системе', 'Same as the system'], ['ru', 'Русский', 'Русский'], ['en', 'English', 'English']],
    brain: [['auto', 'Сам решает', 'Decides by itself'], ['fast', 'Быстрее', 'Faster'], ['smart', 'Умнее', 'Smarter']],
};

// who answers the questions: [name, Russian, English]; the addresses and models are in desk_pet_services.py
export const SERVICES = [['gemini', 'Google Gemini', 'Google Gemini'], ['claude', 'Claude', 'Claude'], ['openai', 'OpenAI', 'OpenAI'],
    ['openrouter', 'OpenRouter', 'OpenRouter'], ['groq', 'Groq', 'Groq'], ['ollama', 'Ollama (на этом компьютере)', 'Ollama (on this computer)'],
    ['custom', 'Другой, как у OpenAI', 'Another, OpenAI-compatible']];

// where to get a key
export const KEY_URL = {gemini: 'https://aistudio.google.com/apikey', claude: 'https://platform.claude.com/settings/keys',
    openai: 'https://platform.openai.com/api-keys', openrouter: 'https://openrouter.ai/settings/keys', groq: 'https://console.groq.com/keys',
    ollama: 'https://ollama.com/library'};

export function serviceName(ai) {
    return {gemini: 'Gemini', claude: 'Claude', openai: 'OpenAI', openrouter: 'OpenRouter', groq: 'Groq', ollama: 'Ollama'}[ai] ?? 'AI';
}

// a pasted key usually tells whose it is
export function serviceOfKey(key) {
    const t = key.trim();
    return [['claude', /^sk-ant-/], ['openrouter', /^sk-or-/], ['openai', /^sk-/], ['groq', /^gsk_/]].find(([, re]) => re.test(t))?.[0] ?? 'gemini';
}

export const FLAMES = [['auto', 'Авто', 'Auto'], ['claude', 'Лимит Claude', 'Claude limit'], ['codex', 'Лимит Codex', 'Codex limit'], ['battery', 'Батарея', 'Battery'],
    ['cpu', 'Процессор', 'CPU'], ['memory', 'Память', 'Memory'], ['disk', 'Диск', 'Disk'], ['off', 'Нет', 'Off']];

// key in the settings file for each part of the look (glow was called tint in the first version)
export const LOOK_KEY = {glow: 'tint', skin: 'skin', shape: 'shape', eyes: 'eyes', hat: 'hat', face: 'face', neck: 'neck', size: 'size', opacity: 'opacity'};

export const DEFAULTS = {
    pos: null, name: '', lang: 'auto',
    tint: 'blue', skin: 'classic', shape: 'ghost', eyes: 'classic', hat: 'none', face: 'none', neck: 'none', size: 'normal', opacity: 'normal',
    dayGlow: false, trail: false, bob: 'auto', liveliness: 'normal', talk: 'normal', gaze: true,
    onTop: false, wander: true, wanderFar: false, orbs: true, flameLeft: 'auto', flameRight: 'auto',
    mailNotify: true, appNotify: true, breakReminder: true, mealReminder: true, waterReminder: true, eyesReminder: true, nightReminder: true,
    wake: false, wakeVariants: [], brain: 'auto', ai: 'gemini', aiModels: {}, aiUrl: '',
    updates: true, updateLater: 0, updateAsked: 0, lastVersion: '',
    lastMailUid: null, hiddenUntil: null, reminders: [],
};

const has = (list, v) => list.some(([k]) => k === v);

// anything read from the file -> a complete, valid settings object; unknown keys are kept
export function normalize(raw, language = 'ru') {
    const s = {...DEFAULTS, ...(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {})};
    for (const [part, key] of Object.entries(LOOK_KEY)) {
        if (!has(LOOK[part], s[key]))
            s[key] = DEFAULTS[key];
    }
    for (const key of Object.keys(BEHAVIOUR)) {
        if (!has(BEHAVIOUR[key], s[key]))
            s[key] = DEFAULTS[key];
    }
    if (!has(SERVICES, s.ai))
        s.ai = DEFAULTS.ai;
    s.aiModels = s.aiModels && typeof s.aiModels === 'object' && !Array.isArray(s.aiModels) ? s.aiModels : {};
    s.aiUrl = typeof s.aiUrl === 'string' ? s.aiUrl : '';
    for (const key of ['flameLeft', 'flameRight']) {
        if (!has(FLAMES, s[key]))
            s[key] = 'auto';
    }
    for (const [key, v] of Object.entries(DEFAULTS)) {
        if (typeof v === 'boolean')
            s[key] = !!s[key];
    }
    s.name = cleanName(s.name) || (language === 'en' ? 'Boo' : 'Бу');
    s.wakeVariants = Array.isArray(s.wakeVariants) ? s.wakeVariants.filter(v => typeof v === 'string').slice(0, 12) : [];
    s.reminders = Array.isArray(s.reminders) ? s.reminders : [];
    return s;
}

// a stray bracket or dot around the name ("Асми)") would break the wake word
export function cleanName(n) {
    return typeof n === 'string' ? n.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, '').slice(0, 24) : '';
}

export function label(list, value, language = 'ru') {
    const row = list.find(([k]) => k === value);
    return row ? row[language === 'en' ? 2 : 1] : String(value);
}

// hats that come by themselves with "by season"
export function seasonalHat(date) {
    const m = date.getMonth() + 1, d = date.getDate();
    if (m === 12 && d >= 15 || m === 1 && d <= 10)
        return 'santa';
    if (m === 10 && d >= 24 || m === 11 && d === 1)
        return 'pumpkin';
    if (m === 12 || m <= 2)
        return 'beanie';
    if (m >= 3 && m <= 5)
        return 'flower';
    return m <= 8 ? 'cap' : 'none';
}

// glow that follows the time of day
export function dayGlow(hour) {
    if (hour >= 5 && hour < 9)
        return 'coral';
    if (hour >= 9 && hour < 17)
        return 'cyan';
    if (hour >= 17 && hour < 21)
        return 'gold';
    return 'violet';
}

// a surprise: every part of the look except size and opacity; accessories not on everything at once
export function randomLook(rnd = Math.random) {
    const pick = list => list[Math.floor(rnd() * list.length)][0];
    const some = (list, p) => rnd() < p ? pick(list.filter(([k]) => k !== 'none' && k !== 'auto')) : 'none';
    return {tint: pick(LOOK.glow), skin: pick(LOOK.skin), shape: pick(LOOK.shape), eyes: pick(LOOK.eyes),
        hat: some(LOOK.hat, 0.7), face: some(LOOK.face, 0.35), neck: some(LOOK.neck, 0.4)};
}
