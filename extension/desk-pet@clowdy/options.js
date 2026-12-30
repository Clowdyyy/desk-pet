// Everything that can be customised, in one place: [value, Russian, English, Uzbek].
// Pure: shared by the shell, the settings window, the assistant and the tests.

export const LOOK = {
    glow: [['blue', 'Голубой', 'Blue', 'Havorang'], ['mint', 'Мятный', 'Mint', 'Yalpizrang'], ['lavender', 'Лавандовый', 'Lavender', 'Lavanda'], ['pink', 'Розовый', 'Pink', 'Pushti'],
        ['gold', 'Золотой', 'Gold', 'Oltin'], ['coral', 'Коралловый', 'Coral', 'Marjon'], ['lime', 'Лаймовый', 'Lime', 'Laym'], ['cyan', 'Бирюзовый', 'Cyan', 'Feruza'],
        ['white', 'Белый', 'White', 'Oq'], ['violet', 'Фиолетовый', 'Violet', 'Binafsha']],
    skin: [['classic', 'Классический', 'Classic', 'Klassik'], ['cream', 'Сливочный', 'Cream', 'Qaymoq'], ['mint', 'Мятный', 'Mint', 'Yalpiz'], ['rose', 'Розовый', 'Rose', 'Atirgul'],
        ['sky', 'Небесный', 'Sky', 'Osmon'], ['lilac', 'Сиреневый', 'Lilac', 'Sirenrang'], ['ember', 'Огненный', 'Ember', 'Olov'], ['midnight', 'Полночь', 'Midnight', 'Yarim tun'],
        ['slime', 'Слайм', 'Slime', 'Slaym'], ['mono', 'Чёрно-белый', 'Mono', 'Oq-qora']],
    shape: [['ghost', 'Призрак', 'Ghost', 'Arvoh'], ['cat', 'Котик', 'Cat', 'Mushuk'], ['drop', 'Капля', 'Drop', 'Tomchi'], ['jelly', 'Медуза', 'Jelly', 'Meduza'], ['bunny', 'Зайка', 'Bunny', 'Quyoncha']],
    eyes: [['classic', 'Обычные', 'Classic', 'Oddiy'], ['big', 'Большие', 'Big', 'Katta'], ['dot', 'Точки', 'Dots', 'Nuqtalar'], ['star', 'Звёздочки', 'Stars', 'Yulduzchalar'],
        ['sleepy', 'Сонные', 'Sleepy', 'Uyquchan'], ['cool', 'Дерзкие', 'Cool', 'Dadil']],
    hat: [['none', 'Без шляпы', 'None', 'Bosh kiyimsiz'], ['auto', 'По сезону', 'By season', 'Faslga qarab'], ['crown', 'Корона', 'Crown', 'Toj'], ['wizard', 'Волшебник', 'Wizard', 'Sehrgar'],
        ['party', 'Колпак', 'Party hat', 'Bayram qalpog\'i'], ['santa', 'Новогодняя', 'Santa', 'Yangi yil'], ['beanie', 'Шапка', 'Beanie', 'To\'qima shapka'], ['tophat', 'Цилиндр', 'Top hat', 'Silindr'],
        ['flower', 'Цветок', 'Flower', 'Gul'], ['bow', 'Бантик', 'Bow', 'Bant'], ['halo', 'Нимб', 'Halo', 'Nur halqa'], ['horns', 'Рожки', 'Horns', 'Shoxchalar'],
        ['cap', 'Кепка', 'Cap', 'Kepka'], ['pumpkin', 'Тыква', 'Pumpkin', 'Qovoq'],
        ['ushanka', 'Ушанка', 'Ushanka', 'Quloqchinli telpak'], ['earmuffs', 'Меховые наушники', 'Earmuffs', 'Mo\'ynali quloqchin'], ['antlers', 'Оленьи рога', 'Antlers', 'Bug\'u shoxlari'], ['elf', 'Колпак эльфа', 'Elf hat', 'Elf qalpog\'i'], ['tree', 'Ёлочка', 'Little tree', 'Archacha']],
    face: [['none', 'Ничего', 'None', 'Hech narsa'], ['glasses', 'Очки', 'Glasses', 'Ko\'zoynak'], ['shades', 'Тёмные очки', 'Shades', 'Qora ko\'zoynak'], ['monocle', 'Монокль', 'Monocle', 'Monokl'],
        ['mustache', 'Усы', 'Mustache', 'Mo\'ylov'], ['mask', 'Маска', 'Mask', 'Niqob']],
    neck: [['none', 'Ничего', 'None', 'Hech narsa'], ['scarf', 'Шарф', 'Scarf', 'Sharf'], ['bowtie', 'Бабочка', 'Bow tie', 'Babochka'], ['medal', 'Медаль', 'Medal', 'Medal'], ['bell', 'Колокольчик', 'Bell', 'Qo\'ng\'iroqcha'],
        ['knitted', 'Вязаный шарф', 'Knitted scarf', 'To\'qima sharf'], ['lights', 'Гирлянда', 'Fairy lights', 'Girlyanda']],
    size: [['small', 'Маленький', 'Small', 'Kichik'], ['normal', 'Обычный', 'Normal', 'Oddiy'], ['large', 'Большой', 'Large', 'Katta'], ['huge', 'Огромный', 'Huge', 'Juda katta']],
    opacity: [['ghostly', 'Призрачный', 'Ghostly', 'Shaffof'], ['normal', 'Обычный', 'Normal', 'Oddiy'], ['solid', 'Плотный', 'Solid', 'Zich']],
};

export const SIZE_PX = {small: 2, normal: 3, large: 4, huge: 6}; // screen pixels per sprite pixel
export const GLOW_OPACITY = 170; // of 255, the calm glow: on the desktop and in the preview
export const OPACITY = {ghostly: 0.6, normal: 0.82, solid: 1};

export const BEHAVIOUR = {
    bob: [['auto', 'Авто: экономно от батареи', 'Auto: saves battery', 'Avto: batareyani tejaydi'], ['smooth', 'Плавно', 'Smooth', 'Ravon'], ['eco', 'Экономно', 'Economical', 'Tejamkor'], ['off', 'Не парить', 'Off', 'Suzmasin']],
    liveliness: [['calm', 'Спокойный', 'Calm', 'Xotirjam'], ['normal', 'Обычный', 'Normal', 'Oddiy'], ['lively', 'Непоседа', 'Lively', 'Tinib-tinchimas']],
    talk: [['quiet', 'Молчун', 'Quiet', 'Kamgap'], ['normal', 'Обычный', 'Normal', 'Oddiy'], ['chatty', 'Болтун', 'Chatty', 'Sergap']],
    lang: [['auto', 'Как в системе', 'Same as the system', 'Tizimdagidek'], ['ru', 'Русский', 'Русский', 'Русский'], ['en', 'English', 'English', 'English'], ['uz', "O'zbekcha", "O'zbekcha", 'O\'zbekcha']],
    brain: [['auto', 'Сам решает', 'Decides by itself', 'O\'zi hal qiladi'], ['fast', 'Быстрее', 'Faster', 'Tezroq'], ['smart', 'Умнее', 'Smarter', 'Aqlliroq']],
    hands: [['autopilot', 'Делает сам', 'Does it himself', "O'zi qiladi"], ['guide', 'Показывает, куда нажать', 'Shows where to click', "Qayerni bosishni ko'rsatadi"],
        ['preview', 'Сначала показывает план', 'Shows the plan first', "Avval rejani ko'rsatadi"]],
};

// who answers the questions: [name, Russian, English, Uzbek]; the addresses and models are in desk_pet_services.py
export const SERVICES = [['gemini', 'Google Gemini', 'Google Gemini', 'Google Gemini'], ['claude', 'Claude', 'Claude', 'Claude'], ['openai', 'OpenAI', 'OpenAI', 'OpenAI'],
    ['openrouter', 'OpenRouter', 'OpenRouter', 'OpenRouter'], ['groq', 'Groq', 'Groq', 'Groq'], ['ollama', 'Ollama (на этом компьютере)', 'Ollama (on this computer)', 'Ollama (shu kompyuterda)'],
    ['custom', 'Другой, как у OpenAI', 'Another, OpenAI-compatible', 'Boshqa, OpenAI kabi']];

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

export const FLAMES = [['auto', 'Авто', 'Auto', 'Avto'], ['claude', 'Лимит Claude', 'Claude limit', 'Claude limiti'], ['codex', 'Лимит Codex', 'Codex limit', 'Codex limiti'], ['battery', 'Батарея', 'Battery', 'Batareya'],
    ['cpu', 'Процессор', 'CPU', 'Protsessor'], ['memory', 'Память', 'Memory', 'Xotira'], ['disk', 'Диск', 'Disk', 'Disk'], ['off', 'Нет', 'Off', 'Yo\'q']];

// key in the settings file for each part of the look (glow was called tint in the first version)
export const LOOK_KEY = {glow: 'tint', skin: 'skin', shape: 'shape', eyes: 'eyes', hat: 'hat', face: 'face', neck: 'neck', size: 'size', opacity: 'opacity'};

export const DEFAULTS = {
    pos: null, name: '', lang: 'auto',
    tint: 'blue', skin: 'classic', shape: 'ghost', eyes: 'classic', hat: 'none', face: 'none', neck: 'none', size: 'normal', opacity: 'normal',
    dayGlow: false, trail: false, bob: 'auto', liveliness: 'normal', talk: 'normal', gaze: true,
    onTop: false, wander: true, wanderFar: false, orbs: true, flameLeft: 'auto', flameRight: 'auto',
    mailNotify: true, appNotify: true, breakReminder: true, mealReminder: true, waterReminder: true, eyesReminder: true, nightReminder: true,
    wake: false, wakeVariants: [], brain: 'auto', ai: 'gemini', aiModels: {}, aiUrl: '', autopilot: false, hands: 'autopilot',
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
    s.name = cleanName(s.name) || (language === 'ru' ? 'Бу' : 'Boo');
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
    return row ? row[{en: 2, uz: 3}[language] ?? 1] ?? row[2] : String(value);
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
