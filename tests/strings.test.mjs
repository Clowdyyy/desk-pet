// Every phrase the user reads has its Uzbek: node --test tests/strings.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {untranslated, trCalls} from '../tools/strings.mjs';

const dir = (d, ext) => readdirSync(new URL(`../${d}`, import.meta.url)).filter(f => f.endsWith(ext)).map(f => `${d}/${f}`);
const ROOT = new URL('..', import.meta.url).pathname;
const files = [...dir('extension/desk-pet@clowdy', '.js'), ...dir('extension/desk-pet@clowdy', '.py'), ...dir('app/ui', '.js')]
    .filter(f => !f.includes('/shared/')).map(f => ROOT + f);

test('the checker reads calls with templates and nested brackets', () => {
    const c = trCalls("x = tr(`a ${f(1, 2)} b`, `c ${g({x: 1})}`, 'd, e') + tr('y', 'z');");
    assert.deepEqual(c.map(x => x.args.length), [3, 2]);
});

test('every tr() has its Uzbek', () => {
    assert.deepEqual(untranslated(files), []);
});
