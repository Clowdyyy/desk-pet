// Uzbek text, whatever script it came in: the ear and people may write Cyrillic, the commands are Latin.
// Pure: tests run it with gjs and node.

const LETTERS = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n',
    о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 's', ч: 'ch', ш: 'sh', щ: 'sh', ъ: "'", ь: '',
    ы: 'i', э: 'e', ю: 'yu', я: 'ya', ў: "o'", қ: 'q', ғ: "g'", ҳ: 'h',
};
const APOSTROPHES = /[‘’ʻʼ`´]/g;

// Cyrillic Uzbek -> Latin, every apostrophe kind -> ', lower case
export function toLatinUz(text) {
    const t = String(text ?? '').toLowerCase().replace(APOSTROPHES, "'");
    // е is "ye" at the start of a word and after a vowel or a hard sign
    return t.replace(/(^|[^а-яёўқғҳ]|[аеёиоуўэюяъ])е/g, '$1ye').replace(/[а-яёўқғҳ]/g, c => LETTERS[c] ?? c);
}

// words that are Uzbek and never Russian or English, in both scripts (after toLatinUz)
const WORDS = new Set(("och oching yop yoping yig' yig'ish qo'y qo'ying o'chir yoq yoqing qil ko'rsat ayt yoz eslat " +
    "va deb keyin uchun iltimos salom rahmat qancha necha nechi nima qanday qaysi qayerda bugun ertaga toj " +
    "musiqa ovoz ovozni ovozini oyna oynalar oynalarni daqiqa daqiqaga daqiqadan soat soniya foiz foizi hoy eshit").split(' '));
// borrowed words Russian shares: Uzbek only with an Uzbek ending ("ekranni", "telegramni")
const SHARED = new Set('ekran taymer kompyuter batareya telegram youtube brauzer fayl papka'.split(' '));

// is this Uzbek? Uzbek letters, an Uzbek word, or an Uzbek ending; Russian and English stay false
export function looksUzbek(text) {
    const raw = String(text ?? '').toLowerCase().replace(APOSTROPHES, "'");
    if (/[ўқғҳ]/.test(raw) || /\b[og]'[a-z]/.test(raw))
        return true;
    return toLatinUz(raw).split(/[^a-z']+/).some(w => WORDS.has(w) || /^[a-z]{2,}lar(ni|ga|da|dan)$/.test(w) ||
        /^[a-z]{3,}(ni|ga|da|dan)$/.test(w) && [WORDS, SHARED].some(set => set.has(w.replace(/(ni|ga|da|dan)$/, ''))));
}
