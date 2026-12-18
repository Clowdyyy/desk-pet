// The only door between the pages and the app.
import {pickLang, setLang} from './shared/i18n.js';
import {normalize} from './shared/options.js';

const T = window.__TAURI__;
export const call = (name, args) => T.core.invoke(name, args);
export const on = (name, fn) => T.event.listen(name, e => fn(e.payload));
export const tellPet = (name, payload) => T.event.emitTo('pet', name, payload);
export const version = () => T.app.getVersion();
export const MAC = navigator.userAgent.includes('Mac');
export const log = line => void call('debug_log', {line: String(line)}).catch(() => {});

// on a desktop without layers he is easiest to find above the windows
const OWN = {onTop: true, updates: true, lastVersion: '', later: 0};

export function ready(raw) {
    const l = pickLang(raw?.lang, navigator.languages, raw?.name);
    setLang(l);
    const s = {...OWN, ...normalize({...OWN, ...raw}, l)};
    s.updates = !!s.updates;
    return s;
}
export const load = async () => ready(await call('settings_get'));
export const patch = change => call('settings_patch', {change}).catch(e => log(`settings: ${e}`));
