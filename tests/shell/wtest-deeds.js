// Headless scenario: what he does without the internet, on real windows (run with FAKES=1, PET_LANG=ru, PART=1 and PART=2).
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const OUT = GLib.getenv('WTEST_OUT');
const log = m => console.log('wtest: ' + m);
const ext = () => Main.extensionManager.lookup('desk-pet@clowdy')?.stateObj;
const jar = () => ext()._jarvis;
const bubble = () => Main.uiGroup.get_children().concat(global.window_group.get_children())
    .filter(a => a.style_class === 'desk-pet-bubble').map(a => a._label?.text ?? a.text).join(' | ');
const wins = () => global.display.get_tab_list(Meta.TabList.NORMAL_ALL, null);
const cover = () => wins().filter(w => w.get_title() === 'cover');
const read = p => {
    try {
        return new TextDecoder().decode(GLib.file_get_contents(p)[1]);
    } catch (e) {
        return '';
    }
};
const calls = () => read(`${OUT}/calls.log`);
const wait = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => r() ?? GLib.SOURCE_REMOVE));
const until = async (ok, ms = 4000) => {
    for (let i = 0; i < ms / 100 && !ok(); i++)
        await wait(100);
    return !!ok();
};
const check = (name, good, more = '') => log(`${good ? 'PASS' : 'FAIL'} ${name}${more === '' ? '' : `: ${more}`}`);
function shot(name) {
    const s = Gio.File.new_for_path(`${OUT}/${name}`).replace(null, false, Gio.FileCreateFlags.NONE, null);
    return new Shell.Screenshot().screenshot(false, s).then(() => s.close(null)).catch(e => log('shot ' + e));
}
// asks in words and waits for the answer that fits
async function ask(text, want, ms = 4000) {
    jar()._ask(text);
    const good = await until(() => want.test(bubble()), ms);
    check(`«${text}»`, good, bubble().replace(/\n/g, ' / '));
    return good;
}

async function run() {
    await wait(3000);
    Main.overview.hide();
    for (let i = 0; i < 2; i++)
        GLib.spawn_command_line_async(`gjs ${GLib.getenv('COVER_JS')}`);
    check('two windows are open', await until(() => cover().length === 2, 10000));
    await wait(1200);
    await (GLib.getenv('PART') === '2' ? other() : windowsAndMusic());
    cover().forEach(w => w.delete(global.get_current_time()));
    log('all done');
    Main.extensionManager.disableExtension('desk-pet@clowdy');
    await wait(1500);
    global.context.terminate();
}

async function windowsAndMusic() {
    await ask('сверни все окна', /Свернул все окна/);
    check('they are really down', cover().every(w => w.minimized));
    await ask('сверни все окна', /и так нет/);
    await ask('верни окна', /Вернул окна/);
    check('they are really back', cover().every(w => !w.minimized));
    await ask('сверни окно', /Свернул/);
    check('only one is down', cover().filter(w => w.minimized).length === 1);
    await ask('верни окна', /Вернул окна/);
    await wait(500);
    await ask('окно влево', /Окно слева/);
    await wait(700);
    const r = global.display.focus_window?.get_frame_rect();
    check('half of the screen', r && r.x < 10 && Math.abs(r.width - 960) < 30, JSON.stringify([r?.x, r?.width]));

    // the request that was promised and not done
    check('Spotify is closed', !/spotify/.test(calls()));
    await ask('сверни все окна и включи музыку', /Свернул все окна[^]*Включаю музыку/);
    check('windows are down at once', cover().every(w => w.minimized));
    check('Spotify was opened and plays', await until(() => /Играет: The Ghosts — Boo/.test(bubble()), 20000), bubble());
    check('the player really plays', read(`${OUT}/../spotify.state`).trim() === 'Playing');
    await shot('d-music.png');
    await ask('что играет', /The Ghosts — Boo/);
    await ask('пауза', /Пауза/);
    await until(() => read(`${OUT}/../spotify.state`).trim() === 'Paused');
    check('the player is really paused', read(`${OUT}/../spotify.state`).trim() === 'Paused');
    await ask('пауза', /и так тихо/);
    await ask('сверни спотифай', /Свернул: Spotify/);
    await ask('переключись на спотифай', /Вот: Spotify/);
    await ask('закрой спотифай', /Закрываю: Spotify/);

}

async function other() {
    await ask('сколько будет 15 процентов от 3000', /^450$/);
    await ask('сколько памяти', /Памяти свободно [\d,]+ из [\d,]+ ГБ/);
    await ask('сколько места на диске', /свободно [\d\s,]+ из/);
    await ask('загрузка процессора', /Процессор занят на \d+%/);
    await ask('как там компьютер', /Процессор занят[^]*Памяти[^]*диске/);
    await shot('d-system.png');
    await ask('сколько работает компьютер', /Компьютер работает/);

    const dark = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    await ask('включи тёмную тему', /Тёмная тема/);
    check('dark', dark.get_string('color-scheme') === 'prefer-dark');
    await ask('светлая тема', /Светлая тема/);
    check('light', dark.get_string('color-scheme') === 'default');
    await ask('выключи микрофон', /Микрофон выключен/);
    check('microphone', await until(() => /wpctl set-mute @DEFAULT_AUDIO_SOURCE@ 1/.test(calls())));
    await ask('открой настройки блютуз', /Открываю настройки/);
    check('panel', await until(() => /gnome-control-center bluetooth/.test(calls())));
    await ask('звук на наушники', /Не вижу звуковых устройств|Не нашёл/);
    await ask('сделай скриншот', /Снимок сохранил/);
    const pics = `${OUT}/../Pictures/Снимки экрана`, en = Gio.File.new_for_path(pics).enumerate_children('standard::name,standard::size', 0, null);
    check('the picture is there', (en.next_file(null)?.get_size() ?? 0) > 5000);

    await ask('запиши: Купить молоко и хлеб', /Записал: Купить молоко и хлеб/);
    check('the note is there', /\d\d:\d\d {2}Купить молоко и хлеб\n$/.test(read(`${OUT}/../Documents/Заметки призрачка.txt`)));
    await ask('придумай пароль', /в буфере/);
    St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD, (c, text) => check('password', text?.length === 16 && !read(`${OUT}/../shell.log`).includes(text)));
    await ask('засеки время', /Время пошло/);
    await ask('сколько прошло', /Прошло \d+ с/);

    await ask('таймер на 3 секунды', /Засёк 3 с/);
    await ask('мои напоминания', /Таймер: 3 с прошло! · через \d с/);
    check('the timer rings', await until(() => /Таймер: 3 с прошло!$/.test(bubble()), 7000), bubble());
    check('it is gone', ext()._settings.reminders.length === 0);
    await ask('напомни в 18:00 позвонить', /Напомню в 18:00/);
    await ask('отмени напоминания', /отменил/);

    jar()._ask('очисти корзину');
    check('the trash asks first', await until(() => jar()._confirmCard), bubble());
    await shot('d-trash.png');
    jar()._confirmCard?.get_children()[2].get_children()[0].emit('clicked', 1);
    check('and is left alone', await until(() => /не трогаю/.test(bubble())) && !/gio trash/.test(calls()), bubble());
    await ask('выключи компьютер через час', /час|60|1 ч/);
    await ask('отмени выключение', /.+/);
    check('nothing was switched off', !/systemctl|gnome-session-quit/.test(calls()));
    await ask('покажи все окна', /смотри/);
    check('overview', await until(() => Main.overview.visible));
    Main.overview.hide();
    await wait(600);

    // one unclear part: nothing is done at all, the AI is asked
    cover().forEach(w => w.unminimize());
    await wait(400);
    jar()._ask('сверни все окна и закажи пиццу');
    await wait(300);
    check('an unclear request does nothing by halves', cover().every(w => !w.minimized));
    await until(() => !jar()._busy, 6000);
}

export default class T extends Extension {
    enable() {
        if (global._wtestStarted)
            return;
        global._wtestStarted = true;
        global._wtestPtr = global.stage.context.get_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        run().catch(e => log(`FAIL scenario: ${e}\n${e.stack}`));
    }

    disable() {}
}
