// Headless: switching on the reading of buttons for real (gsettings, the a11y bus, environment.d) and putting it back.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const log = m => console.log('wtest: ' + m);
const PET = `${GLib.getenv('XDG_DATA_HOME')}/gnome-shell/extensions/desk-pet@clowdy`;
const CONF = GLib.getenv('XDG_CONFIG_HOME');
const sh = argv => new Promise(r => {
    const p = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_MERGE);
    p.communicate_utf8_async(null, null, (pr, res) => r((pr.communicate_utf8_finish(res)[1] ?? '').trim()));
});
const a11y = async cmd => JSON.parse((await sh(['python3', '-I', `${PET}/desk_pet_a11y.py`, cmd])).split('\n').pop());
const check = (name, good, more = '') => log(`${good ? 'PASS' : 'FAIL'} ${name}${more ? ` (${more})` : ''}`);
let timer = 0;

async function main() {
    const before = await sh(['gsettings', 'get', 'org.gnome.desktop.interface', 'toolkit-accessibility']);
    const st0 = await a11y('status');
    const on = await a11y('on');
    const tk = await sh(['gsettings', 'get', 'org.gnome.desktop.interface', 'toolkit-accessibility']);
    const bus = await sh(['gdbus', 'call', '--session', '--dest', 'org.a11y.Bus', '--object-path', '/org/a11y/bus', '--method',
        'org.freedesktop.DBus.Properties.Get', 'org.a11y.Status', 'IsEnabled']);
    const envFile = `${CONF}/environment.d/50-desk-pet-a11y.conf`;
    check('on switches reading on', on.reading && tk === 'true' && bus.includes('true'), `before ${before} ${JSON.stringify(st0)}, toolkit ${tk}, bus ${bus}`);
    const qt = GLib.getenv('QT_ACCESSIBILITY') === '1'; // Ubuntu sets it already: then nothing is written
    check(qt ? 'Qt already on: no file written' : 'Qt line written for the next login', GLib.file_test(envFile, GLib.FileTest.EXISTS) !== qt);
    const off = await a11y('off');
    const tk2 = await sh(['gsettings', 'get', 'org.gnome.desktop.interface', 'toolkit-accessibility']);
    check('off puts back what it changed', !off.reading && tk2 === before && !GLib.file_test(envFile, GLib.FileTest.EXISTS), `toolkit ${tk2}`);
}

export default class extends Extension {
    enable() {
        timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 3000, () => {
            timer = 0;
            main().catch(e => log(`FAIL a11y: ${e.message}`)).finally(() => log('done'));
            return GLib.SOURCE_REMOVE;
        });
    }

    disable() {
        if (timer)
            GLib.source_remove(timer);
    }
}
