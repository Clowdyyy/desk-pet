import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {render, releaseLinks, chooseLang, build, safeToWipe} from '../tools/site-build.mjs';

const T = {'a': {ru: 'Привет', en: 'Hi', uz: 'Salom'}};
const TPL = '<html lang="{{LANG}}"><head>{{REDIRECT}}<link href="{{ROOT}}site.css"></head><b data-t="a">x</b><a href="{{WIN_URL}}">{{VERSION}}</a>';
const REL = {version: '1.5.0', win: 'https://w', mac: 'https://m', linux: 'https://l'};
const LATEST = 'https://github.com/Clowdyyy/desk-pet/releases/latest';

test('render puts each language in its page', () => {
  assert.match(render(TPL, T, 'uz', REL), /<b data-t="a">Salom<\/b>/);
  assert.match(render(TPL, T, 'ru', REL), /lang="ru"/);
});
test('root paths: en at the top, ru and uz one folder down', () => {
  assert.match(render(TPL, T, 'en', REL), /href="\.\/site\.css"/);
  assert.match(render(TPL, T, 'ru', REL), /href="\.\.\/site\.css"/);
});
test('only the English page redirects', () => {
  assert.match(render(TPL, T, 'en', REL), /location\.replace/);
  assert.doesNotMatch(render(TPL, T, 'ru', REL), /location\.replace/);
  assert.doesNotMatch(render(TPL, T, 'uz', REL), /location\.replace/);
});
test('without a release the buttons go to the releases page and no placeholder is left', () => {
  const html = render(TPL, T, 'en', null);
  assert.ok(html.includes(`href="${LATEST}"`));
  // the redirect script may use any words
  assert.doesNotMatch(html.replace(/<script>[\s\S]*?<\/script>/g, ''), /\{\{|undefined|null/);
});
test('a missing text is an error, not an empty heading', () => {
  assert.throws(() => render(TPL, {a: {ru: 'x', en: 'y'}}, 'uz', REL), /no text: a/);
  assert.throws(() => render('<i data-t="b"></i>', T, 'en', REL), /no text: b/);
});
test('releaseLinks reads the real file names', () => {
  const r = releaseLinks({tag_name: 'v1.5.0', assets: [
    {name: 'Ghostling-1.5.0-windows-setup.exe', browser_download_url: 'https://e'},
    {name: 'Ghostling-1.5.0-macos.dmg', browser_download_url: 'https://d'},
    {name: 'Ghostling-1.5.0-linux-gnome.tar.gz', browser_download_url: 'https://t'},
    {name: 'latest.json', browser_download_url: 'https://j'}]});
  assert.deepEqual(r, {version: '1.5.0', win: 'https://e', mac: 'https://d', linux: 'https://t'});
});
test('releaseLinks: a missing file falls back to the releases page; junk is null', () => {
  assert.equal(releaseLinks({tag_name: 'v2.0.0', assets: []}).mac, LATEST);
  assert.equal(releaseLinks(null), null);
  assert.equal(releaseLinks({message: 'Not Found'}), null);
});
test('chooseLang: a saved choice wins, then the browser', () => {
  assert.equal(chooseLang('en', ['uz-UZ']), 'en');
  assert.equal(chooseLang(null, ['uz-UZ', 'ru']), 'uz');
  assert.equal(chooseLang(null, ['ru-RU']), 'ru');
  assert.equal(chooseLang(null, ['de-DE']), 'en');
  assert.equal(chooseLang('xx', []), 'en');
});
// build() wipes its out dir, so the tests only ever give it folders made here
async function inTemp(run) {
  const dir = mkdtempSync(join(tmpdir(), 'site-'));
  try {
    await run(dir);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
}
test('build writes three pages and the real pet modules', () => inTemp(async out => {
  await build(out, {offline: true});
  for (const p of ['index.html', 'ru/index.html', 'uz/index.html', 'pet/sprites.js', 'pet/quick.js', 'pet/i18n.js'])
    assert.ok(existsSync(`${out}/${p}`), p);
  assert.equal(readFileSync(`${out}/pet/quick.js`, 'utf8'), readFileSync('extension/desk-pet@clowdy/quick.js', 'utf8'));
  assert.ok(!existsSync(`${out}/template.html`));
}));
test('build leaves a folder that is not an earlier build alone', () => inTemp(async dir => {
  writeFileSync(join(dir, 'mine.txt'), 'keep');
  await assert.rejects(build(dir, {offline: true}), {message: `will not build into ${dir}`});
  assert.equal(readFileSync(join(dir, 'mine.txt'), 'utf8'), 'keep');
  assert.ok(!existsSync(join(dir, 'index.html')));
}));
test('build wipes and rebuilds its own earlier output', () => inTemp(async out => {
  await build(out, {offline: true});
  writeFileSync(join(out, 'old.txt'), 'stale');
  await build(out, {offline: true});
  assert.ok(!existsSync(join(out, 'old.txt')));
  assert.ok(existsSync(join(out, 'index.html')));
}));
test('safeToWipe: a new or empty folder is fine, a file is not', () => inTemp(dir => {
  assert.equal(safeToWipe(join(dir, 'new')), true);
  assert.equal(safeToWipe(dir), true);
  writeFileSync(join(dir, 'f'), '');
  assert.equal(safeToWipe(join(dir, 'f')), false);
  mkdirSync(join(dir, 'other'));
  assert.equal(safeToWipe(dir), false);
}));
test('safeToWipe: never the repository, a folder above it, or its folders', () => {
  for (const p of ['.', '..', '/', 'site', 'site/js', 'site/new', 'extension', 'extension/new',
    'extension/desk-pet@clowdy', 'tools', 'tests', 'docs', '.git'])
    assert.equal(safeToWipe(p), false, p);
});
test('render puts texts into attributes too, quoted safely', () => {
  const t = {d: {ru: 'Он "сам" & быстро', en: 'He "does" it & fast', uz: 'U "o\'zi" qiladi'}};
  assert.equal(render('<meta content="{{t:d}}">', t, 'en', null), '<meta content="He &quot;does&quot; it &amp; fast">');
  assert.throws(() => render('<i aria-label="{{t:nope}}"></i>', t, 'en', null), /no text: nope/);
});

import {TEXTS, CHIPS} from '../site/js/texts.js';
const TEMPLATE = readFileSync('site/template.html', 'utf8');

test('every text has Russian, English and Uzbek', () => {
  const bad = Object.entries(TEXTS).filter(([, v]) => !['ru', 'en', 'uz'].every(l => typeof v[l] === 'string' && v[l].trim())).map(([k]) => k);
  assert.deepEqual(bad, []);
});
test('every key in the page has a text, and every page renders', () => {
  for (const lang of ['en', 'ru', 'uz']) assert.doesNotThrow(() => render(TEMPLATE, TEXTS, lang, null));
});
test('the page asks nothing from other sites', () => {
  const html = render(TEMPLATE, TEXTS, 'en', null), css = readFileSync('site/site.css', 'utf8');
  // links to github.com and to the site's own address (its languages, for search engines) fetch nothing
  assert.doesNotMatch(html, /<(script|link|img|iframe)[^>]+(src|href)="https?:\/\/(?!github\.com|clowdy\.is-a\.dev\/desk-pet\/)/);
  assert.doesNotMatch(html, /<(script|img|iframe)[^>]+src="https?:/);
  assert.doesNotMatch(html, /<link(?![^>]*rel="alternate")[^>]+href="https?:/);
  assert.doesNotMatch(css, /url\(\s*["']?https?:/);
});
test('the page is light', () => inTemp(async out => {
  const {readdirSync, statSync} = await import('node:fs');
  await build(out, {offline: true});
  const size = d => readdirSync(d, {recursive: true}).map(f => `${d}/${f}`).filter(f => statSync(f).isFile()).reduce((s, f) => s + statSync(f).size, 0);
  const fonts = size(`${out}/fonts`);
  assert.ok(fonts < 80 * 1024, `fonts ${fonts}`);
  const {gzipSync} = await import('node:zlib');
  const gz = d => readdirSync(d, {recursive: true}).map(f => `${d}/${f}`).filter(f => statSync(f).isFile() && !f.includes('/fonts/') && !/\/(ru|uz)\//.test(f.slice(out.length)))
    .reduce((s, f) => s + gzipSync(readFileSync(f)).length, 0);
  assert.ok(gz(out) < 150 * 1024, `page ${gz(out)}`);
}));
test('the language switch marks the page it is on', () => {
  const tpl = '<a data-lang="en" {{CUR_EN}}></a><a data-lang="ru" {{CUR_RU}}></a><a data-lang="uz" {{CUR_UZ}}></a>';
  for (const lang of ['en', 'ru', 'uz']) {
    const html = render(tpl, {}, lang, null);
    assert.deepEqual([...html.matchAll(/data-lang="(\w+)" aria-current="page"/g)].map(m => m[1]), [lang]);
    assert.doesNotMatch(html, /\{\{/);
  }
});

import {escStop} from '../site/js/scene.js';
test('double Esc stops him only when it should', () => {
  assert.equal(escStop(1000, 1800, false, true), true);
  assert.equal(escStop(1000, 2100, false, true), false);
  assert.equal(escStop(1000, 1800, true, true), false);   // typing in the play box
  assert.equal(escStop(1000, 1800, false, false), false); // scene off screen
});

import {answer} from '../site/js/playlogic.js';
import {quickCommand} from '../extension/desk-pet@clowdy/quick.js';
import {setLang, tr} from '../extension/desk-pet@clowdy/i18n.js';

test('every chip is a command he really knows, in its language', () => {
  for (const lang of ['ru', 'en', 'uz']) {
    setLang(lang);
    for (const chip of CHIPS[lang]) {
      const r = quickCommand(chip);
      assert.ok(r, `${lang}: ${chip} is not a quick command`);
      assert.doesNotMatch(answer(r, tr).say, /ИИ|AI\b|AIdan|у тебя на компьютере|on your computer|kompyutering(iz)?da/, `${lang}: ${chip}`);
    }
  }
});
test('a crown goes on his head', () => {
  setLang('ru');
  assert.deepEqual(answer(quickCommand('надень корону'), tr).looks, [{part: 'hat', value: 'crown'}]);
  assert.equal(answer(quickCommand('сними всё'), tr).looks.length, 3);
});
test('math comes back as he says it', () => {
  setLang('ru');
  assert.equal(answer(quickCommand('корень из 144'), tr).say, '12');
});
test('two things in one phrase are both done', () => {
  setLang('ru');
  const a = answer(quickCommand('включи музыку и надень корону'), tr);
  assert.equal(a.headphones, true);
  assert.deepEqual(a.looks, [{part: 'hat', value: 'crown'}]);
});
test('odd text never breaks him', () => {
  setLang('en');
  for (const s of ['', '   ', '<img src=x onerror=alert(1)>', 'a'.repeat(2000)])
    assert.equal(typeof answer(quickCommand(s.slice(0, 300)), tr).say, 'string');
});
test('a new glow or size really comes back as one', () => {
  setLang('ru');
  assert.deepEqual(answer(quickCommand('стань красным'), tr).looks, [{part: 'glow', value: 'coral'}]);
  assert.deepEqual(answer(quickCommand('стань больше'), tr).looks, [{part: 'size', value: 'large'}]);
});
test('what he does on the computer is named in words, never by its id', () => {
  const names = [...new Set([...readFileSync('extension/desk-pet@clowdy/quick.js', 'utf8').matchAll(/\bact\('([a-z_]+)'/g)].map(m => m[1]))]
    .filter(n => n !== 'set_look');
  assert.ok(names.length > 30, names.join());
  const sample = ['поставь таймер на 5 минут', 'напомни через час попить воды', 'запиши молоко', 'не летай', 'сверни все окна', 'открой телеграм', 'сколько заряда'];
  for (const lang of ['ru', 'en', 'uz']) {
    setLang(lang);
    const says = [...names.map(name => [name, answer({actions: [{name, args: {}}]}, tr).say]), ...sample.map(s => [s, answer(quickCommand(s), tr).say])];
    for (const [name, say] of says) {
      assert.doesNotMatch(say, /_/, `${lang}: ${name} -> ${say}`);
      assert.ok(!names.some(id => say.endsWith(`: ${id}`)), `${lang}: ${name} -> ${say}`);
    }
  }
});

// ---- the final review's fixes ----
import {systemOf} from '../site/js/system.js';
import {fetchRelease} from '../tools/site-build.mjs';
import {inflateSync} from 'node:zlib';

const AI_LINE = lang => { setLang(lang); return answer(null, tr).say; };
test('a "show me where" request that is no app gets the AI line, not "open the app"', () => {
  for (const s of ['Покажи, где включить тёмную тему', 'покажи как поменять обои', 'покажи куда нажать']) {
    setLang('ru');
    assert.equal(answer(quickCommand(s), tr).say, AI_LINE('ru'), s);
  }
  setLang('ru');
  assert.match(answer(quickCommand('открой телеграм'), tr).say, /открою программу/);
});
test('Uzbek speaks to the visitor as "sen", never "siz"', () => {
  const uz = [...Object.values(TEXTS).map(v => v.uz), ...CHIPS.uz, readFileSync('site/js/playlogic.js', 'utf8')];
  for (const text of uz)
    assert.doesNotMatch(text, /[a-z'](ingiz|ngiz)\b|ingizda|ingizni|ingizga/i, text.slice(0, 80));
});
test('the download button: Windows, a Mac, phones and iPads, the rest', () => {
  assert.equal(systemOf({platform: 'Win32', ua: '', touch: 0}), 'win');
  assert.equal(systemOf({platform: 'Windows', ua: '', touch: 0}), 'win');
  assert.equal(systemOf({platform: 'MacIntel', ua: 'Macintosh', touch: 0}), 'mac');
  assert.equal(systemOf({platform: 'macOS', ua: '', touch: 0}), 'mac');
  assert.equal(systemOf({platform: 'MacIntel', ua: 'Macintosh', touch: 5}), 'phone'); // iPadOS asks for a desktop page
  assert.equal(systemOf({platform: 'iPhone', ua: 'iPhone', touch: 5}), 'phone');
  assert.equal(systemOf({platform: 'Linux armv8l', ua: 'Mozilla/5.0 (Linux; Android 14)', touch: 5}), 'phone');
  assert.equal(systemOf({platform: 'Android', ua: '', touch: 5}), 'phone');
  assert.equal(systemOf({platform: 'Linux x86_64', ua: 'X11; Linux x86_64', touch: 0}), 'linux');
  assert.equal(systemOf({platform: '', ua: '', touch: 0}), 'linux');
});
test('a build that could not ask GitHub says so in its log', async () => {
  const {fetch: realFetch} = globalThis, {warn} = console, said = [];
  console.warn = (...a) => said.push(a.join(' '));
  try {
    globalThis.fetch = async () => ({ok: false, status: 403, json: async () => ({})});
    assert.equal(await fetchRelease(), null);
    globalThis.fetch = async () => { throw new Error('offline'); };
    assert.equal(await fetchRelease(), null);
  } finally {
    globalThis.fetch = realFetch;
    console.warn = warn;
  }
  assert.equal(said.length, 2, said.join('\n'));
  assert.match(said[0], /403/);
  assert.match(said[1], /offline/);
});
test('the caption is quiet unless a dot is clicked, and the content sits in <main>', () => {
  const html = render(TEMPLATE, TEXTS, 'ru', null);
  assert.match(html, /<span class="cap" aria-live="off">/);
  assert.match(html, /<\/nav>\s*<main>[\s\S]*<\/main>\s*<footer>/);
});
test('every page links its other languages and has a preview and an icon', () => {
  const urls = {en: 'https://clowdy.is-a.dev/desk-pet/', ru: 'https://clowdy.is-a.dev/desk-pet/ru/', uz: 'https://clowdy.is-a.dev/desk-pet/uz/'};
  for (const lang of ['en', 'ru', 'uz']) {
    const html = render(TEMPLATE, TEXTS, lang, null);
    for (const [l, u] of Object.entries(urls))
      assert.ok(html.includes(`<link rel="alternate" hreflang="${l}" href="${u}">`), `${lang}: ${l}`);
    assert.ok(html.includes(`<link rel="alternate" hreflang="x-default" href="${urls.en}">`), lang);
    assert.ok(html.includes(`<meta property="og:url" content="${urls[lang]}">`), lang);
    assert.ok(html.includes('<meta property="og:type" content="website">'), lang);
    assert.ok(html.includes('<meta property="og:image" content="https://clowdy.is-a.dev/desk-pet/og.png">'), lang);
    const attr = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    assert.ok(html.includes(`<meta property="og:title" content="${attr(TEXTS['meta.title'][lang])}">`), lang);
    assert.ok(html.includes(`<meta property="og:description" content="${attr(TEXTS['meta.desc'][lang])}">`), lang);
    assert.match(html, new RegExp(`<link rel="icon" type="image/png" href="${lang === 'en' ? '\\./' : '\\.\\./'}icon\\.png">`), lang);
  }
});
// a PNG's size and its pixels, read back (8-bit RGBA, no interlace, as the build writes them)
function readPng(buf) {
  assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  let at = 8, w, h, idat = [];
  while (at < buf.length) {
    const len = buf.readUInt32BE(at), type = buf.toString('latin1', at + 4, at + 8), data = buf.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); assert.deepEqual([...data.subarray(8)], [8, 6, 0, 0, 0]); }
    if (type === 'IDAT') idat.push(data);
    at += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  assert.equal(raw.length, h * (1 + w * 4));
  const px = (x, y) => [...raw.subarray(y * (1 + w * 4) + 1 + x * 4, y * (1 + w * 4) + 5 + x * 4)];
  return {w, h, px};
}
test('build draws the icon and the link preview from the pet\'s own sprite', () => inTemp(async out => {
  await build(out, {offline: true});
  const icon = readPng(readFileSync(`${out}/icon.png`)), og = readPng(readFileSync(`${out}/og.png`));
  assert.deepEqual([icon.w, icon.h], [48, 48]);
  assert.deepEqual([og.w, og.h], [1200, 630]);
  assert.deepEqual(og.px(0, 0), [0xee, 0xf1, 0xfb, 255]); // --mist
  assert.deepEqual(icon.px(0, 0)[3], 0);                  // a clear corner
  const {petSprite} = await import('../extension/desk-pet@clowdy/sprites.js');
  const pet = petSprite({skin: 'classic', shape: 'ghost', eyes: 'classic', hat: 'none', face: 'none', neck: 'none'}, 'idle');
  // the icon is the sprite twice as big, pixel for pixel
  for (let y = 0; y < 24; y++)
    for (let x = 0; x < 24; x++)
      if (pet.data[(y * 24 + x) * 4 + 3] === 255)
        assert.deepEqual(icon.px(x * 2 + 1, y * 2 + 1), [...pet.data.subarray((y * 24 + x) * 4, (y * 24 + x) * 4 + 4)], `${x},${y}`);
}));
