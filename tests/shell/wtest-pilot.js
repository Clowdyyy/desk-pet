// Headless: the autopilot's frame and cards. Parts: frame, countdown (cancel, now, silence), yes-card (yes, no, silence), stop.
import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const log = m => console.log('wtest: ' + m);
const PET = `${GLib.getenv('XDG_DATA_HOME')}/gnome-shell/extensions/desk-pet@clowdy`;
const sleep = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => r() ?? GLib.SOURCE_REMOVE));
const check = (name, good, more = '') => log(`${good ? 'PASS' : 'FAIL'} ${name}${more ? ` (${more})` : ''}`);
let timer = 0;

async function main() {
    const {Pilot} = await import(`file://${PET}/pilot.js`);
    const UI = await import(`file://${PET}/pilotui.js`);
    const p = new Pilot({dir: PET, pet: () => null, open: (t, d) => d('ok'), say: () => {}, color: () => '#7ec8ff'});
    p._view = {elements: [], window: [100, 100, 800, 600], scale: 1, win: null, names: ''};
    const target = {id: 3, role: 'button', name: 'Отправить', box: [10, 20, 100, 40]};

    // frame: around the element, caption under it, clicks pass through
    await new Promise(r => p.point(target, 'Нажми «Отправить»', 'guide', r));
    await sleep(150); // one frame drawn: the allocation is real
    const f = UI.currentFrame();
    const [x, y] = f?.get_transformed_position() ?? [], [w, h] = f?.get_transformed_size() ?? [];
    const pad = UI.FRAME_PAD;
    check('frame on the target', f && x === 110 - pad && y === 120 - pad && w === 100 + 2 * pad && h === 40 + 2 * pad, `${x},${y} ${w}x${h}`);
    check('frame lets clicks through', f && !f.reactive);
    check('frame caption', UI.currentCaption()?.text === 'Нажми «Отправить»');

    const ask = (kind, seconds) => new Promise(r => p.confirm(kind, 'Отправлю Азизу: «встреча отменена»', seconds, r));
    const press = async (which, after = 300) => {
        await sleep(after);
        const b = UI.currentCard()?.buttons?.[which];
        b?.emit('clicked', 1);
        return !!b;
    };
    let t0 = GLib.get_monotonic_time(), pr = ask('countdown', 2);
    check('countdown untouched goes on', await pr === 'ok', `${Math.round((GLib.get_monotonic_time() - t0) / 1e5) / 10} s`);
    check('countdown card closed', !UI.currentCard());
    pr = ask('countdown', 5);
    const counts = UI.currentCard()?.counter?.text;
    await press('cancel');
    check('countdown cancel', await pr === 'no', `shown «${counts}»`);
    pr = ask('countdown', 5);
    t0 = GLib.get_monotonic_time();
    await press('now');
    check('countdown now', await pr === 'ok' && GLib.get_monotonic_time() - t0 < 1e6);
    pr = ask('yes', 0);
    const labels = Object.values(UI.currentCard()?.buttons ?? {}).map(b => b.label).join('/');
    await press('yes');
    check('yes-card yes', await pr === 'ok', labels);
    pr = ask('yes', 0);
    await press('no');
    check('yes-card no', await pr === 'no');
    pr = new Promise(r => UI.showCard({kind: 'yes', text: 'x', wait: 600}, r));
    check('yes-card silence is no', await pr === 'no');
    pr = ask('countdown', 5);
    await sleep(300);
    p.stop('user');
    check('stop closes the card', await pr === 'stopped' && !UI.currentCard());
    p.destroy();
    check('frame gone after the task', !UI.currentFrame());
}

export default class extends Extension {
    enable() {
        timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 4000, () => {
            timer = 0;
            main().catch(e => log(`FAIL pilot ui: ${e.message} ${e.stack}`)).finally(() => log('done'));
            return GLib.SOURCE_REMOVE;
        });
    }

    disable() {
        if (timer)
            GLib.source_remove(timer);
    }
}
