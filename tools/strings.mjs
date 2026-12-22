// Lists every tr(ru, en) without its Uzbek third argument: node tools/strings.mjs [files...]
// Also used by the tests (untranslated()).
import {readFileSync} from 'node:fs';

// the arguments of each tr( call, as source text
export function trCalls(src) {
    const out = [];
    const re = /(?<![\w$.])tr\(/g;
    for (let m; (m = re.exec(src));) {
        const args = [], open = ['('];       // what each open bracket is; 'tmpl' = inside ${ } of a template
        let i = m.index + 3, start = i, q = null;
        for (; i < src.length && open.length; i++) {
            const c = src[i];
            if (q) {
                if (c === '\\')
                    i++;
                else if (q === '`' && c === '$' && src[i + 1] === '{') {
                    open.push('tmpl');
                    q = null;
                    i++;
                } else if (c === q)
                    q = null;
                continue;
            }
            if (c === '"' || c === "'" || c === '`')
                q = c;
            else if ('([{'.includes(c))
                open.push(c);
            else if (')]}'.includes(c)) {
                if (open.pop() === 'tmpl')
                    q = '`';
            } else if (c === ',' && open.length === 1) {
                args.push(src.slice(start, i).trim());
                start = i + 1;
            }
        }
        args.push(src.slice(start, i - 1).trim());
        out.push({at: src.slice(0, m.index).split('\n').length, args: args.filter(a => a !== '')});
    }
    return out;
}

export function untranslated(files) {
    return files.flatMap(f => trCalls(readFileSync(f, 'utf8')).filter(c => c.args.length < 3).map(c => `${f}:${c.at}`));
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const missing = untranslated(process.argv.slice(2));
    console.log(missing.join('\n'));
    console.log(`${missing.length} without Uzbek`);
}
