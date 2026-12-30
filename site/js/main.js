// The page's entry: the pictures, tabs, copy buttons, the download button for the visitor's system,
// then the hero scene and the play area, each on its own so one failing leaves the rest working.
import {TEXTS} from './texts.js';
import {setLang} from '../pet/i18n.js';
import {paint} from './draw.js';
import {start as pictures} from './pics.js';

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

// a language chosen by hand wins over the browser's next time
for (const a of all('a[data-lang]'))
    a.addEventListener('click', () => {
        try {
            localStorage['ghostling-lang'] = a.dataset.lang;
        } catch {}
    });

// the hero's download button: the file for Windows and macOS, the install steps for Linux and the rest
const dl = $('#dl');
const platform = navigator.userAgentData?.platform || navigator.platform || '';
for (const [re, os] of [[/win/i, 'win'], [/mac/i, 'mac']])
    if (re.test(platform)) {
        dl.href = dl.dataset[os];
        dl.textContent = t(`hero.dl.${os}`);
        break;
    }

// Tasks 4 and 5 add these (then this guard goes): a module that is not there yet is skipped quietly,
// every other failure says so. A missing import of theirs reads the same, so the smoke check also fails on 404s.
const parts = [
    ['./scene.js', m => m.start($('#scene'), lang)],
    ['./play.js', m => m.start($('#play'), lang)],
];
const notThere = e => /dynamically imported module|Importing a module script failed/.test(e?.message);
await Promise.all(parts.map(async ([path, run]) => {
    try {
        await run(await import(path));
    } catch (e) {
        if (!notThere(e))
            console.error(e);
    }
}));

document.body.dataset.ready = '1';
// for the smoke check: is the page wider than the window?
const measure = () => { document.body.dataset.wide = document.documentElement.scrollWidth; };
document.readyState === 'complete' ? measure() : addEventListener('load', measure);
