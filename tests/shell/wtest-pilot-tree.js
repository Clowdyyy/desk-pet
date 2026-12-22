// Headless: the autopilot's test window is on the accessibility bus and its buttons can be read.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const log = m => console.log('wtest: ' + m);
const DIR = GLib.path_get_dirname(GLib.getenv('COVER_JS'));
const OUT = GLib.getenv('WTEST_OUT');
const PET = `${GLib.getenv('XDG_DATA_HOME')}/gnome-shell/extensions/desk-pet@clowdy`;
let timer = 0;

function run(argv, done) {
    const p = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_MERGE);
    p.communicate_utf8_async(null, null, (pr, res) => done(pr.communicate_utf8_finish(res)[1] ?? ''));
}

export default class extends Extension {
    enable() {
        GLib.setenv('PILOT_LOG', `${OUT}/pilot.log`, true);
        Gio.Subprocess.new(['python3', `${DIR}/pilot-window.py`], Gio.SubprocessFlags.NONE);
        timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 5000, () => {
            timer = 0;
            const probe = "import gi; gi.require_version('Atspi','2.0'); from gi.repository import Atspi; d=Atspi.get_desktop(0); print([d.get_child_at_index(i).get_name() for i in range(d.get_child_count())])";
            run(['python3', '-c', probe], out => {
                log(`bus apps: ${out.trim()}`);
                const sight = `${PET}/desk_pet_sight.py`;
                if (!GLib.file_test(sight, GLib.FileTest.EXISTS)) {
                    log('done (no sight yet)');
                    return;
                }
                run(['python3', '-I', sight, '--once', '--title', 'Pilot test'], o => {
                    log(`sight: ${o.trim().slice(0, 1500)}`);
                    try {
                        const r = JSON.parse(o.trim().split('\n').pop());
                        const send = r.elements.find(e => e.name === 'Отправить');
                        const [x, y, w, h] = send?.box ?? [];
                        log(send && x >= 0 && y >= 0 && x + w <= 700 && y + h <= 600 ? `PASS tree (${r.ms} ms, ${r.elements.length} elements)` : 'FAIL tree');
                    } catch (e) {
                        log(`FAIL tree: ${e.message}`);
                    }
                    log('done');
                });
            });
            return GLib.SOURCE_REMOVE;
        });
    }

    disable() {
        if (timer)
            GLib.source_remove(timer);
    }
}
