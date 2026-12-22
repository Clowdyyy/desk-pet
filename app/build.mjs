// Puts the window pages together in app/dist. The pictures, looks, flight and quick commands are the very
// same files the GNOME version uses: they are copied from there, never edited here.
import {cpSync, existsSync, mkdirSync, rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const here = p => fileURLToPath(new URL(p, import.meta.url));
export const SHARED = ['sprites.js', 'options.js', 'i18n.js', 'logic.js', 'asklogic.js', 'quick.js', 'answers.js', 'meeting.js', 'uzbek.js', 'quickuz.js'];
rmSync(here('dist'), {recursive: true, force: true});
mkdirSync(here('dist/shared'), {recursive: true});
cpSync(here('ui'), here('dist'), {recursive: true});
for (const f of SHARED) {
    const from = here(`../extension/desk-pet@clowdy/${f}`);
    if (!existsSync(from))
        throw new Error(`${f} is missing`);
    cpSync(from, here(`dist/shared/${f}`));
}
cpSync(here('../data/icon.svg'), here('dist/icon.svg'));
