// The pet's own words in three languages, written side by side: tr('Привет', 'Hi', 'Salom').
// Uzbek is in Latin script; a phrase not translated yet falls back to English.
// Pure (no GNOME imports): used by the shell, the settings window and the tests.

let LANG = 'ru';

// setting: 'auto' | 'ru' | 'en' | 'uz'; locales: e.g. ['ru_RU.UTF-8', 'ru', 'C']
// not chosen: a pet with a Russian name speaks Russian, even when the system is in English
export function pickLang(setting, locales = [], name = '') {
    if (setting === 'ru' || setting === 'en' || setting === 'uz')
        return setting;
    if (/[а-яё]/i.test(String(name ?? '')))
        return 'ru';
    const first = String(locales.find(l => l && !/^(c|posix)\b/i.test(l)) ?? 'en').toLowerCase();
    if (/^uz/.test(first))
        return 'uz';
    return /^(ru|be|uk|kk|ky|tg)/.test(first) ? 'ru' : 'en'; // where Russian is likelier to be read than English
}

export function setLang(l) {
    LANG = l === 'en' || l === 'uz' ? l : 'ru';
}

export function lang() {
    return LANG;
}

export function tr(ru, en, uz) {
    return LANG === 'en' ? en : LANG === 'uz' ? uz ?? en : ru;
}
