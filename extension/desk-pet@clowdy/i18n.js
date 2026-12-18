// The pet's own words in two languages, written side by side: tr('Привет', 'Hi').
// Pure (no GNOME imports): used by the shell, the settings window and the tests.

let LANG = 'ru';

// setting: 'auto' | 'ru' | 'en'; locales: e.g. ['ru_RU.UTF-8', 'ru', 'C']
// not chosen: a pet with a Russian name speaks Russian, even when the system is in English
export function pickLang(setting, locales = [], name = '') {
    if (setting === 'ru' || setting === 'en')
        return setting;
    if (/[а-яё]/i.test(String(name ?? '')))
        return 'ru';
    const first = String(locales.find(l => l && !/^(c|posix)\b/i.test(l)) ?? 'en').toLowerCase();
    return /^(ru|be|uk|kk|ky|uz|tg)/.test(first) ? 'ru' : 'en'; // where Russian is likelier to be read than English
}

export function setLang(l) {
    LANG = l === 'en' ? 'en' : 'ru';
}

export function lang() {
    return LANG;
}

export function tr(ru, en) {
    return LANG === 'en' ? en : ru;
}
