// Builds the site: node tools/site-build.mjs <out dir> [--offline]
// One template becomes three pages (en at the top, ru/, uz/); the pet's own modules are copied into pet/.
import {cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {join, resolve, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {pickLang} from '../extension/desk-pet@clowdy/i18n.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SITE = join(ROOT, 'site');
const EXT = join(ROOT, 'extension/desk-pet@clowdy');
const MARKER = '.site-build'; // in every out dir build() has made
const MODULES = ['sprites.js', 'quick.js', 'quickuz.js', 'answers.js', 'asklogic.js', 'i18n.js', 'options.js', 'uzbek.js'];
const LATEST = 'https://github.com/Clowdyyy/desk-pet/releases/latest';
const API = 'https://api.github.com/repos/Clowdyyy/desk-pet/releases/latest';

// the visitor's saved choice, else what the program itself would pick for the browser's languages
export function chooseLang(saved, languages) {
    return saved === 'ru' || saved === 'en' || saved === 'uz' ? saved : pickLang('auto', languages);
}

// the English page only; the page gets the program's own functions as source text
function redirectScript() {
    return `<script>
try {
${pickLang}
${chooseLang}
const lang = chooseLang(localStorage['ghostling-lang'], navigator.languages);
if (lang !== 'en')
    location.replace(lang + '/' + location.search + location.hash);
} catch {}
</script>`;
}

export function render(template, texts, lang, release) {
    const text = key => {
        const value = texts[key]?.[lang];
        if (value === undefined)
            throw new Error(`no text: ${key}`);
        return value;
    };
    // only leaf elements carry data-t, so the first closing tag of the same name is theirs
    const page = template
        .replace(/(<([\w-]+)\b[^>]*\sdata-t="([^"]*)"[^>]*>)[\s\S]*?(<\/\2>)/g, (_, open, tag, key, close) => open + text(key) + close)
        // attributes (titles, labels, placeholders) say {{t:key}}
        .replace(/\{\{t:([\w.-]+)\}\}/g, (_, key) => text(key).replace(/&/g, '&amp;').replace(/"/g, '&quot;'));
    const values = {
        ROOT: lang === 'en' ? './' : '../',
        LANG: lang,
        REDIRECT: lang === 'en' ? redirectScript() : '',
        VERSION: release?.version ?? '',
        WIN_URL: release?.win ?? LATEST,
        MAC_URL: release?.mac ?? LATEST,
        LINUX_URL: release?.linux ?? LATEST,
        // the language switch: the link to this very page says so
        CUR_EN: lang === 'en' ? 'aria-current="page"' : '',
        CUR_RU: lang === 'ru' ? 'aria-current="page"' : '',
        CUR_UZ: lang === 'uz' ? 'aria-current="page"' : '',
    };
    return page.replace(/\{\{(\w+)\}\}/g, (all, name) => values[name] ?? all);
}

// from GitHub's releases/latest answer
export function releaseLinks(json) {
    if (typeof json?.tag_name !== 'string')
        return null;
    const url = end => json.assets?.find(a => a.name.endsWith(end))?.browser_download_url ?? LATEST;
    return {
        version: json.tag_name.replace(/^v/, ''),
        win: url('-windows-setup.exe'),
        mac: url('-macos.dmg'),
        linux: url('-linux-gnome.tar.gz'),
    };
}

// the site must still build when GitHub does not answer
export async function fetchRelease(token) {
    try {
        const answer = await fetch(API, {
            headers: token ? {Authorization: `Bearer ${token}`} : {},
            signal: AbortSignal.timeout(10000),
        });
        return answer.ok ? await answer.json() : null;
    } catch {
        return null;
    }
}

// build() empties its out dir, so only a new or empty folder, or an earlier build, may be one
export function safeToWipe(outDir) {
    const out = join(resolve(outDir), sep);
    // never the repository or a folder above it, never inside the sources
    if (ROOT.startsWith(out) || [SITE, join(ROOT, 'extension')].some(dir => out.startsWith(join(dir, sep))))
        return false;
    if (!existsSync(out.slice(0, -1)))
        return true;
    return statSync(out.slice(0, -1)).isDirectory() && (existsSync(join(out, MARKER)) || readdirSync(out).length === 0);
}

export async function build(outDir, {offline = false} = {}) {
    const out = resolve(outDir);
    if (!safeToWipe(out))
        throw new Error(`will not build into ${out}`);
    const {TEXTS} = await import(pathToFileURL(join(SITE, 'js/texts.js')));
    const template = readFileSync(join(SITE, 'template.html'), 'utf8');
    const release = offline ? null : releaseLinks(await fetchRelease(process.env.GITHUB_TOKEN));

    rmSync(out, {recursive: true, force: true});
    mkdirSync(out, {recursive: true});
    writeFileSync(join(out, MARKER), ''); // first, so a build that stops halfway can be run again
    cpSync(SITE, out, {recursive: true, filter: src => src !== join(SITE, 'template.html')});
    for (const [lang, dir] of [['en', ''], ['ru', 'ru'], ['uz', 'uz']]) {
        mkdirSync(join(out, dir), {recursive: true});
        writeFileSync(join(out, dir, 'index.html'), render(template, TEXTS, lang, release));
    }
    mkdirSync(join(out, 'pet'), {recursive: true});
    for (const name of MODULES)
        cpSync(join(EXT, name), join(out, 'pet', name));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
    const args = process.argv.slice(2);
    const out = args.find(a => !a.startsWith('--'));
    if (!out) {
        console.error('usage: node tools/site-build.mjs <out dir> [--offline]');
        process.exit(1);
    }
    await build(out, {offline: args.includes('--offline')});
}
