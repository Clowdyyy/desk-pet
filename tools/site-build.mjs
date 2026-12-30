// Builds the site: node tools/site-build.mjs <out dir> [--offline]
// One template becomes three pages (en at the top, ru/, uz/); the pet's own modules are copied into pet/.
import {cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {join, resolve, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {crc32, deflateSync} from 'node:zlib';
import {pickLang} from '../extension/desk-pet@clowdy/i18n.js';
import {glowSprite, petSprite} from '../extension/desk-pet@clowdy/sprites.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SITE = join(ROOT, 'site');
const EXT = join(ROOT, 'extension/desk-pet@clowdy');
const MARKER = '.site-build'; // in every out dir build() has made
const MODULES = ['sprites.js', 'quick.js', 'quickuz.js', 'answers.js', 'asklogic.js', 'i18n.js', 'options.js', 'uzbek.js'];
const LATEST = 'https://github.com/Clowdyyy/desk-pet/releases/latest';
const API = 'https://api.github.com/repos/Clowdyyy/desk-pet/releases/latest';
const SITE_URL = 'https://clowdy.is-a.dev/desk-pet/'; // where Pages serves the build; link previews need whole addresses
const BASE = {skin: 'classic', shape: 'ghost', eyes: 'classic', hat: 'none', face: 'none', neck: 'none'}; // his default look
const MIST = [0xee, 0xf1, 0xfb]; // --mist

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
        SITE_URL,
        URL: lang === 'en' ? SITE_URL : `${SITE_URL}${lang}/`,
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

// the site must still build when GitHub does not answer; the build's log says so (the page never does)
export async function fetchRelease(token) {
    const fallBack = why => {
        console.warn(`site-build: no release from GitHub (${why}), the buttons go to ${LATEST}`);
        return null;
    };
    try {
        const answer = await fetch(API, {
            headers: token ? {Authorization: `Bearer ${token}`} : {},
            signal: AbortSignal.timeout(10000),
        });
        return answer.ok ? await answer.json() : fallBack(`HTTP ${answer.status}`);
    } catch (e) {
        return fallBack(e?.message ?? String(e));
    }
}

// an 8-bit RGBA PNG of w x h pixels
export function png(w, h, rgba) {
    const chunk = (type, data) => {
        const head = Buffer.alloc(8), tail = Buffer.alloc(4);
        head.writeUInt32BE(data.length);
        head.write(type, 4, 'latin1');
        tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])));
        return Buffer.concat([head, data, tail]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w);
    ihdr.writeUInt32BE(h, 4);
    ihdr.set([8, 6, 0, 0, 0], 8);
    const rows = Buffer.alloc(h * (1 + w * 4)); // each row: filter 0, then its pixels
    for (let y = 0; y < h; y++)
        rows.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (1 + w * 4) + 1);
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows, {level: 9})), chunk('IEND', Buffer.alloc(0))]);
}

// raw sprite pictures ({w, h, data}) laid over each other, each pixel `scale` times as big, on a w x h picture
function picture(w, h, layers, {scale, x0, y0, bg = null}) {
    const out = new Uint8Array(w * h * 4);
    if (bg)
        for (let i = 0; i < w * h; i++)
            out.set([...bg, 255], i * 4);
    for (const raw of layers)
        for (let y = 0; y < raw.h * scale; y++)
            for (let x = 0; x < raw.w * scale; x++) {
                const from = (Math.floor(y / scale) * raw.w + Math.floor(x / scale)) * 4, to = ((y0 + y) * w + x0 + x) * 4;
                const a = raw.data[from + 3] / 255, under = out[to + 3] / 255, all = a + under * (1 - a);
                if (!a)
                    continue;
                for (let c = 0; c < 3; c++)
                    out[to + c] = Math.round((raw.data[from + c] * a + out[to + c] * under * (1 - a)) / all);
                out[to + 3] = Math.round(all * 255);
            }
    return out;
}

// the tab icon (the pet twice as big) and the link preview (the pet with his blue glow, 16 times as big, on the page's mist)
export function art() {
    const pet = petSprite(BASE, 'idle'), glow = glowSprite('ghost', 'blue'), S = 16;
    return {
        'icon.png': png(48, 48, picture(48, 48, [pet], {scale: 2, x0: 0, y0: 0})),
        'og.png': png(1200, 630, picture(1200, 630, [glow, pet], {scale: S, x0: (1200 - 24 * S) / 2, y0: (630 - 24 * S) / 2, bg: MIST})),
    };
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
    const json = offline ? null : await fetchRelease(process.env.GITHUB_TOKEN);
    const release = releaseLinks(json);
    if (json && !release)
        console.warn(`site-build: GitHub's answer names no release, the buttons go to ${LATEST}`);

    rmSync(out, {recursive: true, force: true});
    mkdirSync(out, {recursive: true});
    writeFileSync(join(out, MARKER), ''); // first, so a build that stops halfway can be run again
    cpSync(SITE, out, {recursive: true, filter: src => src !== join(SITE, 'template.html')});
    for (const [lang, dir] of [['en', ''], ['ru', 'ru'], ['uz', 'uz']]) {
        mkdirSync(join(out, dir), {recursive: true});
        writeFileSync(join(out, dir, 'index.html'), render(template, TEXTS, lang, release));
    }
    for (const [name, bytes] of Object.entries(art()))
        writeFileSync(join(out, name), bytes);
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
