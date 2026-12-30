import test from 'node:test';
import assert from 'node:assert/strict';
import {render, releaseLinks, chooseLang, build} from '../tools/site-build.mjs';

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
test('build writes three pages and the real pet modules', async () => {
  const {mkdtempSync, existsSync, readFileSync} = await import('node:fs');
  const out = mkdtempSync('/tmp/site-');
  await build(out, {offline: true});
  for (const p of ['index.html', 'ru/index.html', 'uz/index.html', 'pet/sprites.js', 'pet/quick.js', 'pet/i18n.js'])
    assert.ok(existsSync(`${out}/${p}`), p);
  assert.equal(readFileSync(`${out}/pet/quick.js`, 'utf8'), readFileSync('extension/desk-pet@clowdy/quick.js', 'utf8'));
  assert.ok(!existsSync(`${out}/template.html`));
});
