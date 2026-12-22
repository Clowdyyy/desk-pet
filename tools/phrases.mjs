// Every phrase side by side for a native speaker to check: node tools/phrases.mjs > out/uz-phrases.tsv
import {readdirSync, readFileSync} from 'node:fs';
import {trCalls} from './strings.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const files = ['extension/desk-pet@clowdy', 'app/ui'].flatMap(d => readdirSync(ROOT + d).filter(f => /\.(js|py)$/.test(f)).map(f => `${d}/${f}`));
const text = a => a.replace(/^[`'"]|[`'"]$/g, '').replace(/\\'/g, "'").replace(/\t|\n/g, ' ');
const seen = new Set();
console.log('file:line\tRussian\tEnglish\tO\'zbekcha');
for (const f of files)
    for (const c of trCalls(readFileSync(ROOT + f, 'utf8')).filter(c => c.args.length >= 3)) {
        const row = c.args.slice(0, 3).map(text);
        if (!seen.has(row.join('\t'))) {
            seen.add(row.join('\t'));
            console.log(`${f.split('/').pop()}:${c.at}\t${row.join('\t')}`);
        }
    }
