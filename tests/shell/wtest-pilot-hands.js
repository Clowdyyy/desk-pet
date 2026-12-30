// Headless: the autopilot's hands on a real window: he reads it, clicks a row, types exact text, presses keys, takes a picture.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const log = m => console.log('wtest: ' + m);
const DIR = GLib.path_get_dirname(GLib.getenv('COVER_JS'));
const OUT = GLib.getenv('WTEST_OUT');
const PET = `${GLib.getenv('XDG_DATA_HOME')}/gnome-shell/extensions/desk-pet@clowdy`;
const TEXT = 'Uchrashuv bekor qilindi, o\'g\'il "Азиз" ʻ ок';
const sleep = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => r() ?? GLib.SOURCE_REMOVE));
const events = () => {
    try {
        return new TextDecoder().decode(GLib.file_get_contents(`${OUT}/pilot.log`)[1]).trim().split('\n').filter(Boolean).map(l => JSON.parse(l));
    } catch (e) {
        return [];
    }
};
let timer = 0;

async function main() {
    const w = global.display.list_all_windows().find(x => x.get_title() === 'Pilot test');
    if (!w)
        return log('FAIL hands: no window');
    Main.activateWindow(w);
    await sleep(500);
    const {Pilot} = await import(`file://${PET}/pilot.js`);
    const fakePet = {body: {reactive: true}, actor: {width: 64, height: 64}, flyTo: (x, y, done) => done?.()};
    const p = new Pilot({dir: PET, pet: () => fakePet, open: (t, d) => d('ok'), confirm: (k, t, s, d) => d('ok'), say: () => {}});
    const look = image => new Promise(r => p.look({image}, s => r(JSON.parse(s))));
    const act = (cmd, target) => new Promise(r => {
        const t0 = GLib.get_monotonic_time();
        p.act(cmd, target, res => r([res, Math.round((GLib.get_monotonic_time() - t0) / 1000)]));
    });
    let t0 = GLib.get_monotonic_time();
    let v = await look(false);
    log(`look ${Math.round((GLib.get_monotonic_time() - t0) / 1000)} ms, ${v.elements.length} elements, window ${v.window}, scale ${p._view.scale}`);
    const el = name => v.elements.find(e => e.name === name);
    const bobur = el('Bobur');
    let [res, ms] = await act({cmd: 'click', id: bobur.id}, bobur);
    await sleep(200);
    const clicked = events().some(e => e.event === 'click' && e.target === 'Bobur');
    log(`${clicked ? 'PASS' : 'FAIL'} click row (${res}, ${ms} ms)`);
    log(`${fakePet.body.reactive === false ? 'PASS' : 'FAIL'} clicks go through him while he works`);
    v = await look(false);
    const field = el('Message');
    [res, ms] = await act({cmd: 'type', id: field.id, text: TEXT}, field);
    await sleep(300);
    const typed = events().filter(e => e.event === 'text').pop()?.value;
    log(`${typed === TEXT ? 'PASS' : 'FAIL'} type exact (${res}, ${ms} ms) got ${JSON.stringify(typed)}`);
    [res] = await act({cmd: 'key', keys: 'ctrl+a'}, null);
    [res] = await act({cmd: 'key', keys: 'backspace'}, null);
    await sleep(200);
    const cleared = events().filter(e => e.event === 'text').pop()?.value;
    log(`${cleared === '' ? 'PASS' : 'FAIL'} keys (${res}) got ${JSON.stringify(cleared)}`);
    [res] = await act({cmd: 'key', keys: 'ctrl+nonsense'}, null);
    log(`${res.startsWith('unknown key') ? 'PASS' : 'FAIL'} unknown key does nothing (${res})`);
    const send = el('Отправить');
    [res] = await act({cmd: 'click', id: send.id}, send);
    await sleep(200);
    log(`${events().some(e => e.target === 'Отправить') ? 'PASS' : 'FAIL'} click button`);
    t0 = GLib.get_monotonic_time();
    v = await look(true);
    log(`${(v.image ?? '').length > 1000 ? 'PASS' : 'FAIL'} picture ${Math.round((GLib.get_monotonic_time() - t0) / 1000)} ms, ${(v.image ?? '').length} chars, ${p._view.img}`);
    { // from the line to the press in the window
        v = await look(false);
        const mum = el('Mum'), k = events().filter(e => e.event === 'press').length, t1 = GLib.get_monotonic_time();
        p.act({cmd: 'click', id: mum.id}, mum, () => {});
        while (events().filter(e => e.event === 'press').length === k && GLib.get_monotonic_time() - t1 < 2e6)
            await sleep(5);
        const ms = Math.round((GLib.get_monotonic_time() - t1) / 1000);
        log(`${ms < 100 ? 'PASS' : 'FAIL'} the press comes ${ms} ms after the line`);
        await sleep(400);
        const speed = Gio.Subprocess.new(['python3', '-I', `${DIR}/../../tools/pilot-speed.py`, '--look', 'Pilot test'], Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_MERGE);
        const out = await new Promise(r => speed.communicate_utf8_async(null, null, (pr, res) => r(pr.communicate_utf8_finish(res)[1] ?? '')));
        log(`speed ${out.trim()}`);
    }
    { // his own Esc reaches the program; two typings in a row give the user's clipboard back; an element outside the window is not clicked
        const k = events().length;
        await act({cmd: 'key', keys: 'Escape'}, null);
        await sleep(200);
        log(`${events().slice(k).some(e => e.event === 'key' && e.target === 'Escape') ? 'PASS' : 'FAIL'} his own Esc reaches the program`);
        const St = (await import('gi://St')).default;
        const cb = St.Clipboard.get_default();
        cb.set_text(St.ClipboardType.CLIPBOARD, 'the user\'s own');
        await sleep(100);
        v = await look(false);
        const f = el('Message');
        await act({cmd: 'type', id: f.id, text: 'один'}, f);
        await act({cmd: 'type', id: null, text: ' два'}, null);
        await sleep(2200);
        const clip = await new Promise(r => cb.get_text(St.ClipboardType.CLIPBOARD, (c, t) => r(t)));
        log(`${clip === 'the user\'s own' ? 'PASS' : 'FAIL'} the clipboard comes back after two typings (${JSON.stringify(clip)})`);
        v = await look(false);
        const far = {...el('Bobur'), box: [12, 900, 676, 22]}, n = events().filter(e => e.event === 'press').length;
        const [r2] = await act({cmd: 'click', id: far.id}, far);
        await sleep(200);
        log(`${events().filter(e => e.event === 'press').length === n && r2 !== 'ok' && r2 !== 'changed' ? 'PASS' : 'FAIL'} an element outside the window is not clicked (${r2})`);
    }
    const before = events().length;
    p.stop('user');
    [res] = await act({cmd: 'click', id: send.id}, send);
    await sleep(200);
    log(`${res === 'stopped' && events().length === before ? 'PASS' : 'FAIL'} nothing after stop (${res})`);
    p.destroy();
    log(`${fakePet.body.reactive === true ? 'PASS' : 'FAIL'} he catches clicks again after the task`);
    log(`events: ${JSON.stringify(events()).slice(0, 600)}`);
}

export default class extends Extension {
    enable() {
        GLib.setenv('PILOT_LOG', `${OUT}/pilot.log`, true);
        Gio.Subprocess.new(['python3', `${DIR}/pilot-window.py`], Gio.SubprocessFlags.NONE);
        timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 5000, () => {
            timer = 0;
            main().catch(e => log(`FAIL hands: ${e.message} ${e.stack}`)).finally(() => log('done'));
            return GLib.SOURCE_REMOVE;
        });
    }

    disable() {
        if (timer)
            GLib.source_remove(timer);
    }
}
