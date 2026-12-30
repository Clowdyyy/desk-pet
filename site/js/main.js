// The page's entry: the pictures, tabs, copy buttons, the download button for the visitor's system,
// then the hero scene and the play area, each on its own so one failing leaves the rest working.
import {TEXTS} from './texts.js';
import {setLang} from '../pet/i18n.js';
import {paint} from './draw.js';
import {start as pictures} from './pics.js';
import {systemOf} from './system.js';

const lang = document.documentElement.lang;
const t = key => TEXTS[key]?.[lang] ?? '';
const $ = s => document.querySelector(s);
const all = s => document.querySelectorAll(s);
setLang(lang);

// the scene and the play area paint their pets again when they start
for (const c of all('#pet canvas, #toy canvas'))
    paint(c);
pictures(t);

// install: one pane per system
const system = b => {
    for (const x of all('#itabs button')) {
        x.classList.toggle('on', x === b);
        x.setAttribute('aria-pressed', String(x === b));
    }
    for (const p of all('.inst .pane'))
        p.classList.toggle('on', p.id === 'p-' + b.dataset.p);
};
for (const b of all('#itabs button'))
    b.addEventListener('click', () => system(b));
system($('#itabs button.on'));

// copy buttons; where the clipboard is not allowed the command is selected for Ctrl+C
for (const b of all('pre button')) {
    const code = b.parentElement.querySelector('code');
    const select = () => getSelection().selectAllChildren(code);
    let back = 0;
    b.addEventListener('click', () => {
        if (!navigator.clipboard)
            return select();
        navigator.clipboard.writeText(code.textContent).then(() => {
            b.textContent = t('copy.done');
            clearTimeout(back);
            back = setTimeout(() => { b.textContent = t('copy.do'); }, 1500);
        }, select);
    });
}

// a language chosen by hand wins over the browser's next time (a middle click opens it in a new tab: that counts too)
for (const a of all('a[data-lang]')) {
    const keep = () => {
        try {
            localStorage['ghostling-lang'] = a.dataset.lang;
        } catch {}
    };
    a.addEventListener('click', keep);
    a.addEventListener('auxclick', e => e.button === 1 && keep());
}

// the hero's download button: the file for Windows and macOS, the install steps for Linux,
// and on a phone or tablet just «Скачать» to the install steps
const dl = $('#dl');
const os = systemOf({
    platform: navigator.userAgentData?.platform || navigator.platform || '',
    ua: navigator.userAgent || '',
    touch: navigator.maxTouchPoints || 0,
});
if (os === 'win' || os === 'mac') {
    dl.href = dl.dataset[os];
    dl.textContent = t(`hero.dl.${os}`);
} else if (os === 'phone') {
    dl.textContent = t('nav.dl');
}

// the scene and the play area; a failure of one is reported (the smoke check fails on it) and the rest still runs
const parts = [
    ['./scene.js', m => m.start($('#scene'), lang)],
    ['./play.js', m => m.start($('#play'), lang)],
];
await Promise.all(parts.map(async ([path, run]) => {
    try {
        await run(await import(path));
    } catch (e) {
        console.error(e);
    }
}));

document.body.dataset.ready = '1';
// for the smoke check: is the page wider than the window?
const measure = () => { document.body.dataset.wide = document.documentElement.scrollWidth; };
document.readyState === 'complete' ? measure() : addEventListener('load', measure);
