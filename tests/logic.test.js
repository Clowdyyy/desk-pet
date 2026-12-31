import GLib from 'gi://GLib';
import {limitView, detectedAgents, pickFlames, metricView, memoryLeft, cpuTimes, cpuLeft, flightPath, flightEase, bezier, PetGesture, ClickBurst, Nagger, breakDue, nightDue, mealDue, waterDue, eyesDue} from '../extension/desk-pet@clowdy/logic.js';
import {wantsClipboard, bubbleMs, normalizeAction, actionReply, errorReply, looksLikeKey, keyProblem, splitReminders, pushHistory, fmtMinutes, placeXY, wantsScreen} from '../extension/desk-pet@clowdy/asklogic.js';
import {clean, quickCommand, quickNow, quickSay, quickSteps, wordsToNumber} from '../extension/desk-pet@clowdy/quick.js';
import * as A from '../extension/desk-pet@clowdy/answers.js';
import {toLatinUz, looksUzbek} from '../extension/desk-pet@clowdy/uzbek.js';
import {tr, setLang, pickLang} from '../extension/desk-pet@clowdy/i18n.js';
import {watchFile} from '../extension/desk-pet@clowdy/filewatch.js';
import {STEPS, isNew, words} from '../extension/desk-pet@clowdy/meeting.js';
import * as L from '../extension/desk-pet@clowdy/logic.js';
import * as O from '../extension/desk-pet@clowdy/options.js';
import * as S from '../extension/desk-pet@clowdy/sprites.js';
import * as PL from '../extension/desk-pet@clowdy/pilotlogic.js';

function eq(a, b, msg = '') {
    if (a !== b)
        throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
}
function ok(c, msg = '') {
    if (!c)
        throw new Error(`assertion failed ${msg}`);
}
const NOW = 1797420000;
const MIN = 60000;
const win = (used, resets) => ({used, resets_at: resets});

export const tests = {
    limitView_basic() {
        const v = limitView({claude: {five_hour: win(62, NOW + 6000), seven_day: win(31, NOW + 99999)}}, NOW);
        eq(v.claude.state, 'ok');
        eq(v.claude.remaining, 38);
        ok(v.claude.label.includes('62%'), v.claude.label);
        ok(v.claude.label.includes('1 ч 40 мин'), v.claude.label);
    },
    limitView_low_and_worst() {
        const v = limitView({claude: {five_hour: win(10, NOW + 100)}, codex: {five_hour: win(85, NOW + 100)}}, NOW);
        eq(v.codex.state, 'low');
        eq(v.worst, 'low');
        eq(v.worstName, 'codex');
    },
    limitView_out() {
        eq(limitView({codex: {five_hour: win(100, NOW + 100)}}, NOW).codex.state, 'out');
    },
    limitView_expired_window() {
        const v = limitView({codex: {five_hour: win(95, NOW - 1)}}, NOW);
        eq(v.codex.remaining, 100);
        eq(v.codex.state, 'ok');
    },
    limitView_garbage() {
        for (const d of [null, {}, {claude: 'x'}, {codex: {five_hour: {}}}, 'junk', 5]) {
            const v = limitView(d, NOW);
            eq(v.claude.state, 'unknown');
            eq(v.codex.state, 'unknown');
            eq(v.worst, 'unknown');
            ok(v.claude.label.includes('нет данных'));
        }
        const v = limitView({codex: {five_hour: win(5, NOW + 10)}}, NOW);
        eq(v.worst, 'ok');
        eq(v.worstName, 'codex');
    },
    petGesture() {
        let g = new PetGesture(), r = false;
        [100, 110, 100, 110, 100].forEach((x, i) => { r = g.feed(x, i * 200); });
        eq(r, true, 'fast');
        g = new PetGesture(); r = false;
        [100, 110, 100, 110, 100].forEach((x, i) => { r = g.feed(x, i * 800); });
        eq(r, false, 'slow');
        g = new PetGesture(); r = false;
        [100, 102, 100, 102, 100, 102].forEach((x, i) => { r = g.feed(x, i * 100); });
        eq(r, false, 'tiny');
    },
    clickBurst() {
        const b = new ClickBurst();
        let n = 0;
        for (let i = 0; i < 5; i++)
            n = b.add(i * 400);
        eq(n, 5);
        eq(b.add(3500), 4); // click at 0 is older than 3000 ms
    },
    nagger() {
        const n = new Nagger();
        n.spoke(0);
        n.spoke(10 * MIN);
        eq(n.canSpeak(11 * MIN), false);
        eq(n.canSpeak(61 * MIN), true);
    },
    breakDue_() {
        const now = 1000 * MIN;
        eq(breakDue(now - 89 * MIN, now, null), false);
        eq(breakDue(now - 90 * MIN, now, null), true);
        eq(breakDue(now - 120 * MIN, now, now - 10 * MIN), false);
        eq(breakDue(now - 120 * MIN, now, now - 31 * MIN), true);
        eq(breakDue(null, now, null), false);
    },
    nightDue_() {
        eq(nightDue(new Date(2026, 11, 16, 0, 59), null).due, false);
        const a = nightDue(new Date(2026, 11, 16, 1, 30), null);
        eq(a.due, true);
        eq(a.key, '2026-12-16');
        eq(nightDue(new Date(2026, 11, 16, 3, 0), a.key).due, false);
        const b = nightDue(new Date(2026, 11, 17, 5, 59), a.key);
        eq(b.due, true);
        eq(b.key, '2026-12-17');
    },
    mealDue_() {
        eq(mealDue(new Date(2026, 11, 16, 12, 59), null).due, false);
        const a = mealDue(new Date(2026, 11, 16, 13, 10), null);
        eq(a.due, true);
        eq(a.which, 'lunch');
        eq(a.key, '2026-12-16-lunch');
        eq(mealDue(new Date(2026, 11, 16, 13, 40), a.key).due, false);
        const b = mealDue(new Date(2026, 11, 16, 19, 5), a.key);
        eq(b.which, 'dinner');
        eq(b.due, true);
        eq(mealDue(new Date(2026, 11, 16, 20, 0), null).due, false);
    },
    waterDue_() {
        const now = 1000 * MIN;
        eq(waterDue(now - 119 * MIN, now), false);
        eq(waterDue(now - 120 * MIN, now), true);
        eq(waterDue(null, now), false);
    },
    eyesDue_() {
        const now = 1000 * MIN;
        eq(eyesDue(now - 39 * MIN, now, null), false);
        eq(eyesDue(now - 40 * MIN, now, null), true);
        eq(eyesDue(now - 90 * MIN, now, now - 10 * MIN), false);
        eq(eyesDue(now - 90 * MIN, now, now - 41 * MIN), true);
        eq(eyesDue(null, now, null), false);
    },

    ask_clipboard() {
        ok(wantsClipboard('переведи что в буфере'));
        ok(wantsClipboard('перескажи скопированный текст'));
        ok(!wantsClipboard('открой телеграм'));
    },
    ask_bubbleMs() {
        eq(bubbleMs('ок'), 4000);
        eq(bubbleMs('x'.repeat(1000)), 22000);
    },
    ask_normalize() {
        eq(normalizeAction({name: 'open_url', args: {url: 'javascript:alert(1)'}}), null);
        eq(normalizeAction({name: 'open_url', args: {url: 'file:///etc/passwd'}}), null);
        eq(normalizeAction({name: 'open_url', args: {url: 'https://ya.ru'}}).args.url, 'https://ya.ru');
        eq(normalizeAction({name: 'set_reminder', args: {minutes: 99999, text: 'чай'}}).args.minutes, 1440);
        eq(normalizeAction({name: 'set_reminder', args: {minutes: 'abc'}}), null);
        eq(normalizeAction({name: 'volume', args: {action: 'set', percent: 250}}).args.percent, 100);
        eq(normalizeAction({name: 'volume', args: {action: 'boom'}}), null);
        eq(normalizeAction({name: 'run_shell', args: {}}), null);
        eq(normalizeAction({name: 'open_app', args: {name: '  '}}), null);
    },
    ask_pet_actions() {
        eq(normalizeAction({name: 'move_pet', args: {place: 'top_left'}}).args.place, 'top_left');
        eq(normalizeAction({name: 'move_pet', args: {place: 'moon'}}), null);
        const st = normalizeAction({name: 'pet_setting', args: {name: 'on_top', on: true}});
        eq(st.args.key, 'onTop');
        eq(st.args.on, true);
        eq(normalizeAction({name: 'pet_setting', args: {name: 'hiddenUntil', on: true}}), null);
        eq(normalizeAction({name: 'set_look', args: {part: 'glow', value: 'pink'}}).args.value, 'pink');
        eq(normalizeAction({name: 'set_look', args: {part: 'hat', value: 'helmet'}}), null);
        eq(normalizeAction({name: 'set_look', args: {part: 'pos', value: 'x'}}), null);
        eq(normalizeAction({name: 'set_look', args: {part: 'random'}}).args.part, 'random');
        eq(actionReply(normalizeAction({name: 'set_look', args: {part: 'hat', value: 'crown'}})), 'Теперь так: корона');
        eq(actionReply(st), 'Поверх окон: включено');
    },
    ask_screen_and_system() {
        ok(wantsScreen('что на экране?'));
        ok(wantsScreen('реши эту задачу'));
        ok(wantsScreen('глянь, что за ошибка'));
        ok(wantsScreen('что тут написано'));
        ok(!wantsScreen('открой телеграм'));
        for (const t of ['какая погода', 'посмотри погоду на завтра', 'что это за фильм с Киану Ривзом', 'сделай ярче на экране', 'найди скрипт', 'открой это окно', 'переведи на английский привет'])
            ok(!wantsScreen(t), t);
        for (const t of ['глянь', 'что это?', 'переведи этот текст', 'what is this?', 'explain this error'])
            ok(wantsScreen(t), t);
        eq(normalizeAction({name: 'brightness', args: {action: 'set', percent: 0}}).args.percent, 5);
        eq(normalizeAction({name: 'power', args: {action: 'shutdown', minutes: 30}}).args.minutes, 30);
        eq(normalizeAction({name: 'power', args: {action: 'format_disk'}}), null);
        eq(actionReply(normalizeAction({name: 'power', args: {action: 'shutdown', minutes: 90}})), 'Через 1 ч 30 мин выключу компьютер');
        eq(normalizeAction({name: 'open_folder', args: {folder: '/etc'}}), null);
        eq(normalizeAction({name: 'find_file', args: {query: 'отчёт', kind: 'zzz'}}).args.kind, 'any');
    },
    ask_placeXY() {
        const wa = {x: 100, y: 30, width: 1000, height: 600};
        eq(placeXY('top_left', wa, 72, 40).join(), '140,70');
        eq(placeXY('bottom_right', wa, 72, 40).join(), '988,518');
        eq(placeXY('center', wa, 72, 40).join(), '564,294');
        eq(placeXY('here', wa, 72, 40, [500, 300]).join(), '540,264');
    },
    ask_replies() {
        eq(actionReply({name: 'set_reminder', args: {minutes: 90, text: 'x'}}), 'Напомню через 1 ч 30 мин');
        eq(fmtMinutes(120), '2 ч');
        ok(errorReply('nokey').includes('ключ'));
        ok(errorReply('???').length > 0);
    },
    ask_key() {
        ok(looksLikeKey('AIzaSyA1234567890abcdefghijklmnopqrstu'));
        ok(looksLikeKey('  AQ.FAKEFAKE_P9F5Jn-FO5lWwgbwQ1234567890  '));
        ok(!looksLikeKey('hello'));
        ok(!looksLikeKey('/bin/bash -c something with spaces in it ok'));
eq([O.serviceOfKey('sk-ant-x'), O.serviceOfKey('sk-or-v1-x'), O.serviceOfKey('sk-proj-x'), O.serviceOfKey(' gsk_x'), O.serviceOfKey('AIza')].join(), 'claude,openrouter,openai,groq,gemini');
        for (const [ai] of O.SERVICES) {
            for (const kind of ['nokey', 'badkey', 'quota', 'nocredit', 'nomodel', 'noears', 'net', '???'])
                ok(ai === 'gemini' || !errorReply(kind, ai).includes('Gemini'), `${ai} ${kind}`);
        }
        eq(O.normalize({ai: 'nope', aiModels: [], aiUrl: 5}).ai, 'gemini');
        ok(keyProblem('').includes('пуст'));
        ok(keyProblem('abc').includes('3 знаков'));
    },
    ask_reminders() {
        const {due, rest} = splitReminders([{at: 5, text: 'a'}, {at: 50, text: 'b'}, {text: 'bad'}], 10);
        eq(due.length, 1);
        eq(rest[0].text, 'b');
        eq(splitReminders(null, 1).due.length, 0);
    },
    ask_history() {
        let h = {turns: [], lastAt: 0};
        for (let i = 0; i < 10; i++)
            h = pushHistory(h, 'user', `m${i}`, 1000 + i);
        eq(h.turns.length, 8);
        eq(h.turns[0].text, 'm2');
        h = pushHistory(h, 'user', 'late', 1009 + 11 * MIN);
        eq(h.turns.length, 1);
    },

    flames_adapt_to_the_computer() {
        const p = (...a) => JSON.stringify(pickFlames(...a));
        eq(p('auto', 'auto', ['claude', 'codex'], true), '["claude","codex"]');
        eq(p('auto', 'auto', ['claude'], true), '["claude",null]');
        eq(p('auto', 'auto', ['codex'], true), '["codex",null]');
        eq(p('auto', 'auto', [], true), '["battery","memory"]');
        eq(p('auto', 'auto', [], false), '["cpu","memory"]');
        eq(p('disk', 'auto', ['claude', 'codex'], true), '["disk","codex"]');
        eq(p('codex', 'auto', ['claude', 'codex'], true), '["codex","claude"]');
        eq(p('off', 'off', ['claude'], true), '[null,null]');
        eq(detectedAgents({detected: {claude: true, codex: false}, codex: {}}).join(), 'claude');
        eq(detectedAgents({claude: {five_hour: {}}}).join(), 'claude');
        eq(detectedAgents(null).length, 0);
    },
    only_shown_limits_change_the_mood() {
        const d = {claude: {five_hour: win(100, NOW + 10)}, codex: {five_hour: win(10, NOW + 10)}};
        eq(limitView(d, NOW).worst, 'out');
        eq(limitView(d, NOW, ['codex']).worst, 'ok');
        eq(limitView(d, NOW, []).worst, 'unknown');
    },
    metrics() {
        eq(Math.round(memoryLeft('MemTotal:  1000 kB\nMemFree: 1 kB\nMemAvailable:   250 kB\n')), 25);
        eq(memoryLeft('junk'), null);
        const a = cpuTimes('cpu  10 0 10 80 0 0 0 0 0 0\ncpu0 1 1 1 1'), b = cpuTimes('cpu  40 0 10 130 20 0 0 0 0 0\n');
        eq(Math.round(cpuLeft(a, b)), 70);
        eq(cpuLeft(a, a), null);
        eq(metricView('battery', 80, {charging: true}).label, 'Батарея: 80%, заряжается');
        eq(metricView('cpu', 5).state, 'low');
        eq(metricView('memory', null).state, 'unknown');
    },
    flight() {
        const p = flightPath([0, 0], [300, 0], 40);
        eq(bezier(...p, 0).join(), '0,0');
        eq(bezier(...p, 1).join(), '300,0');
        ok(bezier(...p, 0.5)[1] < 0, 'arcs upwards');
        let prev = -1;
        for (let t = 0; t <= 1.0001; t += 0.05) {
            const v = flightEase(Math.min(1, t));
            ok(v >= prev && v <= 1, `ease ${t} ${v}`);
            prev = v;
        }
        eq(flightEase(0), 0);
        eq(flightEase(1), 1);
        ok(Math.abs(flightEase(0.3999) - flightEase(0.4001)) < 0.01, 'no jump');
    },
    quick_commands() {
        const is = (text, name, args) => {
            const q = quickCommand(text, 'Асми');
            eq(q?.actions?.[0]?.name, name, text);
            for (const [k, v] of Object.entries(args ?? {}))
                eq(q.actions[0].args[k], v, text);
            ok(normalizeAction(q.actions[0]), `valid: ${text}`);
        };
        is('Громче!', 'volume', {action: 'up'});
        is('Привет, Асми, сделай потише, пожалуйста', 'volume', {action: 'down'});
        is('громкость на 30%', 'volume', {action: 'set', percent: 30});
        is('поставь громкость на тридцать пять процентов', 'volume', {percent: 35});
        is('set volume to twenty', 'volume', {percent: 20});
        is('яркость 70', 'brightness', {percent: 70});
        is('Сделай темнее', 'brightness', {action: 'down'});
        is('пауза', 'media', {action: 'pause'});
        is('включи музыку', 'media', {action: 'music'});
        is('можешь включить музыку?', 'media', {action: 'music'});
        is('продолжи музыку', 'media', {action: 'play'});
        is('что играет', 'now_playing');
        is('сверни все окна', 'window_action', {action: 'minimize', target: 'all'});
        is('Асми, свернуть все окна', 'window_action', {action: 'minimize', target: 'all'});
        is('сверни все окно', 'window_action', {action: 'minimize', target: 'all'});
        is('покажи рабочий стол', 'window_action', {action: 'minimize', target: 'all'});
        is('верни окна обратно', 'window_action', {action: 'restore', target: 'all'});
        is('minimize all windows', 'window_action', {action: 'minimize', target: 'all'});
        is('закрой это окно', 'window_action', {action: 'close', target: ''});
        is('окно вправо', 'window_action', {action: 'right'});
        is('перенеси окно на другой экран', 'window_action', {action: 'other_monitor'});
        is('следующий рабочий стол', 'desktop', {action: 'next'});
        is('поставь таймер на пять минут', 'timer', {seconds: 300});
        is('таймер на полторы минуты', 'timer', {seconds: 90});
        is('set a timer for 30 seconds', 'timer', {seconds: 30});
        is('сделай скриншот', 'screenshot');
        is('включи тёмную тему', 'theme', {dark: true});
        is('light mode', 'theme', {dark: false});
        is('ночной свет', 'night_light', {on: true});
        is('выключи микрофон', 'microphone', {on: false});
        is('переключи звук на наушники', 'audio_output', {device: 'наушники'});
        is('открой настройки блютуз', 'settings_panel', {panel: 'bluetooth'});
        is('выключи компьютер через полчаса', 'power', {action: 'shutdown', minutes: 30});
        is('перезагрузи компьютер', 'power', {action: 'reboot', minutes: 0});
        is('отмени выключение', 'power', {action: 'cancel'});
        is('очисти корзину', 'empty_trash');
        is('Асми, запиши: Купить молоко, и Хлеб', 'note', {text: 'Купить молоко, и Хлеб'});
        is('покажи заметки', 'open_notes');
        is('засеки время', 'stopwatch', {action: 'start'});
        is('сколько прошло', 'stopwatch', {action: 'read'});
        is('придумай пароль', 'password');
        is('загугли рецепт борща', 'web_search', {query: 'рецепт борща'});
        is('найди файл отчет', 'find_file', {query: 'отчет', kind: 'any'});
        is('лети в левый верхний угол', 'move_pet', {place: 'top_left'});
        is('не летай', 'pet_setting', {name: 'wander', on: false});
        is('спрячься', 'hide_pet');
        is('напомни позвонить маме через 10 минут', 'set_reminder', {minutes: 10, text: 'Позвонить маме'});
        is('разбуди меня в 7 утра', 'set_reminder', {at: '07:00', alarm: true});
        is('напомни в 18:30 забрать посылку', 'set_reminder', {at: '18:30', text: 'Забрать посылку'});
        is('next song', 'media', {action: 'next'});
        is('следующий трек', 'media', {action: 'next'});
        is('Заблокируй экран', 'lock_screen');
        is('открой загрузки', 'open_folder', {folder: 'downloads'});
        is('напомни через 20 минут выпить чай', 'set_reminder', {minutes: 20, text: 'Выпить чай'});
        is('напомни мне через час позвонить', 'set_reminder', {minutes: 60});
        is('remind me in five minutes to stretch', 'set_reminder', {minutes: 5, text: 'Stretch'});
        is('надень корону', 'set_look', {part: 'hat', value: 'crown'});
        is('стань розовым', 'set_look', {part: 'glow', value: 'pink'});
        is('превратись в котика', 'set_look', {part: 'shape', value: 'cat'});
        is('сними шляпу', 'set_look', {part: 'hat', value: 'none'});
        is('выключи блютуз', 'bluetooth', {on: false});
        is('включи вай фай', 'wifi', {on: true});
        is('лети сюда', 'move_pet', {place: 'here'});
        eq(quickCommand('сними всё').actions.length, 3);
        eq(quickCommand('открой ютуб').url, 'https://www.youtube.com');
        eq(quickCommand('открой телеграм').app, 'Telegram');
        eq(quickCommand('Эй, Асми, привет', 'Асми').ask, 'hello');
        eq(quickCommand('Привет, Асми!', 'Асми').ask, 'hello');
        eq(quickCommand('который час?').ask, 'time');
    },
    quick_leaves_the_rest_to_gemini() {
        for (const t of ['открой чат с мамой в телеграме', 'почему стало тише', 'сделай громче и потом выключи свет', 'как сделать экран ярче',
            'включи imagine dragons believer в спотифай', 'напомни через 20 минут', 'напомни через минуту попить чай и не беспокоить', 'напомни завтра позвонить', 'громкость побольше чем была', 'поставь громкость на 300', 'закрой все окна', 'закрой дверь', 'удали все файлы',
            'выключи', 'перезагрузи роутер', 'выключи компьютер брата', 'напомни через час купить хлеб и молоко', 'убери со стола', 'найди мне хороший фильм', 'расскажи сказку',
            'сколько стоит хлеб', 'сколько будет стоить билет', 'почему не открываются окна', 'как поставить таймер на плите', 'что сделать со скриншотом', 'переведи окно на английский',
            'что такое пауза в музыке', 'стань моим другом', 'время летит', ''])
            eq(quickCommand(t, 'Асми'), null, t);
    },
    quick_does_several_things_in_a_row() {
        const names = t => quickSteps(quickCommand(t, 'Асми')).map(q => q.actions?.[0].name ?? q.app ?? q.window ?? q.ask).join(' ');
        eq(names('сверни все окна и включи музыку'), 'window_action media'); // the request that was promised and not done
        eq(names('Асми, сверни все окна и включи музыку, пожалуйста'), 'window_action media');
        eq(names('сверни окна включи музыку'), 'window_action media');
        eq(names('minimize all windows and play music'), 'window_action media');
        eq(names('открой телеграм и спотифай'), 'Telegram Spotify');
        eq(names('сделай громче, потом открой загрузки и поставь таймер на 10 минут'), 'volume open_folder timer');
        eq(names('Привет, Асми, сделай скриншот'), 'screenshot');
        eq(names('привет, как дела?'), 'mood');
        eq(names('сверни телеграм'), 'Telegram');
        eq(names('корень из 144 и включи музыку'), 'say media');
        eq(names('сделай громче и посчитай 12 * 7'), 'volume say');
    },
    he_is_pale_only_asleep_at_night() {
        const at = h => new Date(2026, 11, 19, h, 30);
        eq([23, 2, 6].map(h => L.sleepFade(true, at(h))).join(), '0.6,0.6,0.6');
        eq([7, 14, 22].map(h => L.sleepFade(true, at(h))).join(), '1,1,1');
        eq(L.sleepFade(false, at(2)), 1);
    },
    he_dresses_for_the_winter() {
        const worn = t => quickCommand(t)?.actions?.[0].args.value;
        for (const [t, v] of [['надень ушанку', 'ushanka'], ['надень меховые наушники', 'earmuffs'], ['надень оленьи рога', 'antlers'], ['надень рожки', 'horns'], ['надень колпак эльфа', 'elf'], ['надень праздничный колпак', 'party'],
            ['надень ёлочку', 'tree'], ['надень вязаный шарф', 'knitted'], ['надень шарф', 'scarf'], ['надень гирлянду', 'lights'], ['сними гирлянду', 'none']])
            eq(worn(t), v, t);
    },
    he_counts_by_himself() {
        const is = (t, v) => eq(A.calc(t), v, t);
        is('сколько будет семь на восемь', '56');
        is('сколько будет 15 процентов от 3000', '450');
        is('двести сорок пять умножить на три', '735');
        is('2+2*2', '6');
        is('(2+3)*4', '20');
        is('-2^2', '-4');
        is('корень из 144', '12');
        is('200 + 10%', '220');
        is('1,5 * 4', '6');
        is('0.1+0.2', '0,3');
        is('100 000 / 7', '14\u00a0285,7143'.replace('\u00a0', A.number(10000)[2]));
        is('две тысячи двадцать шесть минус тысяча девятьсот девяносто', '36');
        is('дважды два', '4');
        is('сколько будет 10 разделить на 0', 'На ноль делить нельзя');
        for (const t of ['24/7', 'пять семь', 'сколько стоит хлеб', '2026-12-19', '8-800', 'alert(1)', '2+', '1/2/', 'сколько будет', 'на', ''])
            is(t, null);
        eq(A.convert('5 миль в километрах'), '5 миль = 8,0467 км');
        eq(A.convert('сколько минут в 3 часах'), '3 ч = 180 мин');
        eq(A.convert('100 градусов фаренгейта в градусы цельсия'), '100 °F = 37,7778 °C');
        eq(A.convert('5 рублей в долларах'), null);
        eq(A.convert('5 километров в килограммах'), null);
    },
    he_knows_roots_powers_and_angles() {
        const is = (t, v) => eq(A.calc(t), v, t);
        const all = list => list.trim().split('\n').forEach(l => is(...l.trim().split(' => ')));
        all(`корень из 144 => 12
            извлеки корень из ста сорока четырех => 12
            из-под корня 81 => 9
            квадратный корень из восьмидесяти одного => 9
            чему равен корень из 2 => 1,4142
            √(9+16) => 5
            sqrt(16) + 1 => 5
            what is the square root of 49 => 7
            корень третьей степени из 27 => 3
            кубический корень из -8 => -2
            корень 4-й степени из 16 => 2
            корень 5 степени из 32 => 2
            cube root of 64 => 4
            fourth root of 81 => 3
            корень из -4 => Из отрицательного числа такой корень не извлечь
            два в десятой степени => 1024
            2 в степени 10 => 1024
            2 в 10 степени => 1024
            2 в минус первой степени => 0,5
            возведи 5 в квадрат => 25
            3 в кубе => 27
            квадрат числа 12 => 144
            2 to the power of 8 => 256
            2 to the 5th power => 32
            2**3 => 8
            5² + 1 => 26
            10^20 => 1 × 10²⁰
            10^400 => Это число слишком большое даже для меня
            0^-1 => На ноль делить нельзя
            5/(3-3) => На ноль делить нельзя
            5! => 120
            факториал 6 => 720
            5 факториал => 120
            4! / 2 => 12
            сколько будет 2+2! => 4
            факториал 2,5 => Факториал бывает только у целых чисел от нуля`);
        all(`синус 30 градусов => 0,5
            sin 30 => 0,5 (угол в градусах)
            sin30° => 0,5
            найди косинус угла 60 градусов => 0,5
            cos(90°) => 0
            синус 180 градусов => 0
            тангенс 45 градусов => 1
            tg 45° => 1
            ctg 45° => 1
            тангенс 90 градусов => У этого угла нет тангенса
            котангенс 0 градусов => У этого угла нет котангенса
            синус пи на 6 => 0,5
            sin(pi/2) => 1
            cos 2π => 1
            cos 2π/3 => -0,5
            синус 1 радиана => 0,841471
            sin 1 в радианах => 0,841471
            2 sin 30° => 1
            sin 30° + cos 60° => 1
            sin^2 30° + cos^2 30° => 1
            синус в квадрате 30 градусов => 0,25
            sin(-30°) => -0,5
            sin -30° => -0,5
            sine of 30 degrees => 0,5
            арксинус 0,5 => 30°
            арккосинус ноль целых пять десятых => 60°
            arctg 1 => 45°
            arcctg 1 => 45°
            арктангенс 1 в радианах => 0,785398 рад
            арксинус 2 => Такого угла нет: синус и косинус бывают только от −1 до 1
            sin(arcsin 0.5) => 0,5
            tan 60° * 2 => 3,4641`);
        all(`логарифм 8 по основанию 2 => 3
            логарифм по основанию 3 от 81 => 4
            log2 8 => 3
            log base 2 of 32 => 5
            lg 1000 => 3
            ln e => 1
            натуральный логарифм 10 => 2,3026
            e^2 => 7,3891
            log 0 => Такого логарифма не бывает
            сколько будет число пи => 3,14159265
            2 пи => 6,2832
            пи * 3^2 => 28,2743
            2(3+4) => 14
            полтора умножить на 4 => 6
            модуль -5 => 5
            сколько процентов составляет 30 от 200 => 15%
            what percent is 5 of 20 => 25%
            раздели 100 на 4 => 25
            умножь двенадцать на пять => 60
            прибавь 5 к 10 => 15
            вычти 3 из 10 => 7
            сумма 5 и 7 => 12
            раздели корень из 144 на 3 => 4
            divide 100 by 0 => На ноль делить нельзя
            синус 45 градусов в квадрате => 0,5
            косинус 30 градусов умножить на 2 => 1,7321
            пять умножить на трех => 15
            (1+2)*3-4/2 => 7
            5x5 => 25
            5 х 5 => 25`);
        for (const t of ['синус', 'корень', 'корень зла', 'квадрат', 'куб', 'sin city', 'пи', 'логарифм', 'открой tan', '30 градусов', '20 градусов', 'сколько градусов', 'корень проблемы 5', 'е', 'log 5 файлов', '2 square meters', '3 куба', 'рад 5', 'добавь молоко к списку', 'раздели пиццу на 4', 'сложи вещи и 2 книги', 'отними 5 минут от таймера'])
            is(t, null);
        eq(A.convert('180 градусов в радианах'), '180 ° = 3,1416 рад');
        eq(quickCommand('Асми, синус 30 градусов', 'Асми').arg, '0,5');
        eq(quickCommand('чему равен синус 30 градусов?', 'Асми') !== null, true);
    },
    he_knows_the_calendar() {
        const now = new Date(2026, 11, 18, 23, 20);
        eq(A.daysUntil('нового года', now), '14 дней. Пятница, 1 января');
        eq(A.daysUntil('восьмого марта', now), '80 дней. Понедельник, 8 марта');
        eq(A.daysUntil('18 декабря', now), 'Это сегодня!');
        eq(A.daysUntil('31 февраля', now), null);
        eq(A.daysUntil('зарплаты', now), null);
        const at = (q, d = now) => A.minutesUntil(q, d);
        eq(at({h: 7, alarm: true}), 460);
        eq(at({h: 7}, new Date(2026, 11, 18, 15, 0)), 240); // "в 7" in the afternoon is the evening
        eq(at({h: 7, alarm: true}, new Date(2026, 11, 18, 15, 0)), 960);
        eq(at({h: 12, part: 'ночи'}), 40);
        eq(at({h: 23, m: 20}), 1440);
        eq(at({h: 25}), null);
        eq(at({h: 23, m: 50, tomorrow: true}), null); // more than a day away: the AI explains
    },
    he_talks_by_himself() {
        for (const k of ['joke', 'coin', 'dice', 'mood', 'who', 'skills', 'night', 'bye', 'love', 'praise', 'tomorrow'])
            for (const l of ['ru', 'en']) {
                setLang(l);
                for (const r of [0, 0.5, 0.999])
                    ok(quickSay(k, {rnd: () => r}), `${k} ${l}`);
            }
        setLang('ru');
        eq(quickSay('random', {arg: [5, 10], rnd: () => 0.999}), '10');
        ok(quickSay('choose', {arg: ['чай', 'кофе'], rnd: () => 0}).includes('чай'));
        const pass = A.password(Array.from({length: 64}, (_, i) => i * 4));
        eq(pass.length, 16);
        ok(!/[0O1lI]/.test(pass));
    },
    every_simple_deed_has_words() {
        for (const a of [{name: 'window_action', args: {target: 'all', action: 'minimize'}}, {name: 'desktop', args: {action: 'overview'}}, {name: 'theme', args: {dark: true}}, {name: 'night_light', args: {on: true}},
            {name: 'microphone', args: {on: false}}, {name: 'settings_panel', args: {panel: 'wifi'}}, {name: 'stopwatch', args: {action: 'start'}}, {name: 'note', args: {text: 'а'}}, {name: 'timer', args: {seconds: 90}},
            {name: 'audio_output', args: {device: 'колонки'}}, {name: 'screenshot'}, {name: 'now_playing'}, {name: 'empty_trash'}, {name: 'open_notes'}, {name: 'password'}, {name: 'media', args: {action: 'music'}}]) {
            const n = normalizeAction(a);
            ok(n, a.name);
            ok(actionReply(n) && actionReply(n) !== 'Готово', a.name);
        }
        eq(normalizeAction({name: 'window_action', args: {target: 'all', action: 'explode'}}), null);
        eq(normalizeAction({name: 'settings_panel', args: {panel: '--version'}}), null);
        eq(actionReply(normalizeAction({name: 'timer', args: {seconds: 90}})), 'Засёк 1 мин 30 с');
    },
    quick_answers() {
        eq(wordsToNumber('сорок два'), 42);
        eq(wordsToNumber('много'), null);
        const date = new Date(2026, 11, 18, 9, 5);
        eq(quickSay('time', {date}), 'Сейчас 09:05');
        ok(quickSay('hello', {date, rnd: () => 0}).startsWith('Доброе утро'));
        eq(quickSay('battery', {battery: {level: 50, charging: false}}), 'Батарея 50%');
    },
    // done at the first short pause only when nothing said after it could change it
    // the Uzbek phrase does exactly what its Russian twin does
    uzbek_like_russian() {
        setLang('uz');
        for (const [uz, ru] of [["iltimos, musiqa qo'y", 'включи музыку'], ["musiqa qo'y iltimos", 'включи музыку'], ["musiqani o'chir", 'пауза'],
            ["qo'shiqni o'chir", 'пауза'], ["qorong'i mavzu", 'тёмная тема'], ["qorong'i mavzuni yoq", 'тёмная тема'], ["yorug' mavzu", 'светлая тема'],
            ['kompyuterni uxlat', 'усыпи компьютер'], ["o'chirishni bekor qil", 'отмени выключение'], ['protsessor yuklamasi', 'загрузка процессора'],
            ['protsessor harorati', 'температура процессора'], ['kompyuter qalay', 'как там компьютер'],
            ['kompyuter qancha vaqtdan beri ishlayapti', 'сколько работает компьютер'], ['eslatmalarim', 'мои напоминания'],
            ["eslatmalarni ko'rsat", 'мои напоминания'], ["soat 7 ga budilnik qo'y", 'будильник на 7'], ['budilnik 7:30 ga', 'будильник на 7:30'],
            ["soat 15:00 da onamga qo'ng'iroq qilishni eslat", "напомни в 15:00 onamga qo'ng'iroq qilish"], ['tojni yech', 'сними корону']])
            eq(JSON.stringify(quickCommand(uz, 'Асми')), JSON.stringify(quickCommand(ru, 'Асми')), uz);
        eq(quickCommand("musiqani o'chir").actions[0].name, 'media');
        setLang('ru');
    },
    uzbek_open_does_not_swallow_other_commands() {
        setLang('uz');
        const apps = t => quickSteps(quickCommand(t, 'Асми')).map(q => (q.url ?? q.app ?? q.actions?.[0].name ?? q.ask).toLowerCase());
        eq(apps("musiqa qo'y telegramni och").join(), 'media,telegram');
        eq(apps("telegramni och, youtubeni och").join(), 'telegram,https://www.youtube.com');
        eq(apps("salom, telegramni och").join(), 'telegram');
        eq(apps("telegramni och").join(), 'telegram');
        setLang('ru');
    },
    english_song_is_not_uzbek_then() {
        setLang('en');
        eq(quickSteps(quickCommand('stop the song and lock the screen')).map(q => q.actions[0].name).join(), 'media,lock_screen');
        eq(quickCommand('play song hello'), null);
        eq(quickCommand('open spotify and play song hello'), null);
        eq(quickSteps(quickCommand("oynalarni yig' so'ng musiqa qo'y")).length, 2); // the Uzbek "then" still works
        setLang('ru');
    },
    done_at_a_pause() {
        setLang('ru');
        for (const t of ['сверни все окна', 'громче', 'громкость 30', 'пауза', 'следующая песня', 'который час', 'сколько осталось батареи',
            'тёмная тема', 'сверни окна и сделай громче', 'minimize all windows', "oynalarni yig'", 'soat necha'])
            eq(quickNow(quickCommand(t, 'Асми')), true, t);
        // each of these can go on: "...через час", "...хлеб и яйца", "...и открой телеграм"
        for (const t of ['выключи компьютер', 'усыпи компьютер', 'запиши молоко', 'напомни через 5 минут позвонить', 'привет',
            'открой телеграм', 'таймер на 5 минут', 'найди котиков', 'надень корону', 'заблокируй экран', '2 плюс 2', 'очисти корзину',
            "kompyuterni o'chir", "yozib qo'y sut", 'shut down the computer', 'сверни окна и выключи компьютер'])
            eq(quickNow(quickCommand(t, 'Асми')), false, t);
        eq(quickNow(null), false);
    },
    uzbek_quick_commands() {
        // [what was said, what he does]: action name + args, an app, a window, a reply kind, or 'say: <answer>'
        const UZ_CASES = [
            ["Asmi, oynalarni yig'", 'window_action', {action: 'minimize', target: 'all'}],
            ['hoy asmi oynalarini yig', 'window_action', {action: 'minimize', target: 'all'}], // as the ear writes it
            ['Асми, ойналарни йиғ', 'window_action', {action: 'minimize', target: 'all'}],
            ['oynalarni qaytar', 'window_action', {action: 'restore', target: 'all'}],
            ['oynani yop', 'window_action', {action: 'close'}],
            ['ovozni balandlat', 'volume', {action: 'up'}],
            ['ovozini balandlatib', 'volume', {action: 'up'}],
            ['ovozini balandlatdi', 'volume', {action: 'up'}], // the ear likes the past tense
            ['besh daqiqada taymer', 'timer', {seconds: 300}],
            ['soat nechi', {ask: 'time'}],
            ['ovozni pasaytir', 'volume', {action: 'down'}],
            ["ovozni 30 ga qo'y", 'volume', {action: 'set', percent: 30}],
            ["ovozni o'ttizga qo'y", 'volume', {action: 'set', percent: 30}],
            ["овозни ўттизга қўй", 'volume', {action: 'set', percent: 30}],
            ["ovozni o'chir", 'volume', {action: 'mute'}],
            ["yorqinlikni pasaytir", 'brightness', {action: 'down'}],
            ["yorqinlikni 70 ga qo'y", 'brightness', {action: 'set', percent: 70}],
            ["musiqa qo'y", 'media', {action: 'music'}],
            ['musiqa qoy', 'media', {action: 'music'}],
            ["мусиқа қўй", 'media', {action: 'music'}],
            ["pauza", 'media', {action: 'pause'}],
            ["keyingi qo'shiq", 'media', {action: 'next'}],
            ['5 daqiqaga taymer', 'timer', {seconds: 300}],
            ["besh daqiqaga taymer qo'y", 'timer', {seconds: 300}],
            ["беш дақиқага таймер қўй", 'timer', {seconds: 300}],
            ["10 daqiqadan keyin choy deb eslat", 'set_reminder', {minutes: 10, text: 'Choy'}],
            ["bir soatdan keyin onamga qo'ng'iroq qilishni eslat", 'set_reminder', {minutes: 60, text: "Onamga qo'ng'iroq qilish"}],
            ['skrinshot ol', 'screenshot'],
            ['ekranni suratga ol', 'screenshot'],
            ['kompyuterni qulfla', 'lock_screen'],
            ['компьютерни қулфла', 'lock_screen'],
            ['kompyuterni o\'chir', 'power', {action: 'shutdown', minutes: 0}],
            ['sekundomerni yoq', 'stopwatch', {action: 'start'}],
            ['toj kiy', 'set_look', {part: 'hat', value: 'crown'}],
            ["ko'zoynak tak", 'set_look', {part: 'face', value: 'glasses'}],
            ['bu yerga uch', 'move_pet', {place: 'here'}],
            ['telegramni och', {app: 'Telegram'}],
            ['телеграмни оч', {app: 'Telegram'}],
            ['youtubeni och', {url: 'https://www.youtube.com'}],
            ["YouTube'ni och", {url: 'https://www.youtube.com'}], // the apostrophe before an ending, as people write it
            ["Wi-Fi'ni o'chir", 'wifi', {on: false}],
            ['yuklanmalarni och', 'open_folder', {folder: 'downloads'}],
            ['soat necha', {ask: 'time'}],
            ['batareya qancha', {ask: 'battery'}],
            ['salom', {ask: 'hello'}],
            ['rahmat', {ask: 'thanks'}],
            ['qalaysan', {ask: 'mood'}],
            ['250 ning 18 foizi', 'say: 45'],
            ['ikki yuz ellikning o\'n sakkiz foizi qancha', 'say: 45'],
            ["2 ga 3 ni qo'sh", 'say: 5'],
            ["12 ni 7 ga ko'paytir", 'say: 84'],
            ["yozib qo'y: non olish", 'note', {text: 'Non olish'}],
            ["musiqa qo'y на youtube", null], // mixed languages: the AI
            ["telegramda azizga yoz uchrashuv bekor", null], // a task, not a command
        ];
        for (const [text, want, args] of UZ_CASES) {
            const q = quickCommand(text, 'Асми');
            if (want === null)
                eq(q, null, text);
            else if (typeof want === 'string' && want.startsWith('say: '))
                eq(q?.ask === 'say' && String(q.arg), want.slice(5), text);
            else if (typeof want === 'string') {
                eq(q?.actions?.[0]?.name, want, text);
                for (const [k, v] of Object.entries(args ?? {}))
                    eq(q.actions[0].args[k], v, text);
                ok(normalizeAction(q.actions[0]), `valid: ${text}`);
            } else
                for (const [k, v] of Object.entries(want))
                    eq(q?.[k], v, text);
        }
        const names = t => quickSteps(quickCommand(t, 'Асми')).map(q => q.actions?.[0].name ?? q.app ?? q.window ?? q.ask).join(' ');
        eq(names("oynalarni yig' va musiqa qo'y"), 'window_action media');
        eq(names("oynalarni yig' musiqa qo'y"), 'window_action media');
        eq(names("ovozni balandlat keyin telegramni och"), 'volume Telegram');
        try {
            setLang('uz');
            ok(/Salom|Xayrli/.test(quickSay('hello', {name: 'Asmi'})), 'an Uzbek hello');
        } finally {
            setLang('ru');
        }
    },
    uzbek_text() {
        eq(toLatinUz('Ойналарни йиғ'), "oynalarni yig'");
        eq(toLatinUz('ўн беш'), "o'n besh");
        eq(toLatinUz("og‘ir"), "og'ir");
        eq(toLatinUz('Ёпиш ва ечиш'), 'yopish va yechish');
        eq(toLatinUz('қўшиқ ҳам'), "qo'shiq ham");
        eq(toLatinUz('маъно'), "ma'no");
        ok(!looksUzbek('сверни окна'));
        ok(!looksUzbek('напомни позвонить маме через 10 минут'));
        ok(!looksUzbek('minimize all windows'));
        ok(!looksUzbek('перенеси окно на другой экран'));
        ok(!looksUzbek('поставь таймер на 10 минут'));
        ok(!looksUzbek('открой телеграм'));
        ok(looksUzbek('экранни суратга ол'));
        ok(looksUzbek('ойналарни йиғ'));
        ok(looksUzbek('телеграмни оч'));
        ok(looksUzbek("oynalarni yig'"));
        eq(clean('Асми, ойналарни йиғ', 'Асми'), "oynalarni yig'");
        eq(clean('Asmi, oynalarni yig‘', 'Асми'), "oynalarni yig'");
        eq(clean('Асми, сверни окна', 'Асми'), 'сверни окна');
    },
    three_languages() {
        eq(pickLang('auto', ['uz_UZ.UTF-8', 'C']), 'uz');
        eq(pickLang('uz', ['ru_RU']), 'uz');
        eq(pickLang('auto', ['uz_UZ'], 'Асми'), 'ru'); // a Russian name still means Russian
        eq(pickLang('auto', ['kk_KZ']), 'ru');
        try {
            setLang('uz');
            eq(tr('да', 'yes', 'ha'), 'ha');
            eq(tr('да', 'yes'), 'yes'); // not translated yet: English, never empty
            setLang('en');
            eq(tr('да', 'yes', 'ha'), 'yes');
            setLang('ru');
            eq(tr('да', 'yes', 'ha'), 'да');
        } finally {
            setLang('ru');
        }
        for (const lists of [O.LOOK, O.BEHAVIOUR])
            for (const [key, rows] of Object.entries(lists))
                for (const row of rows)
                    eq(row.length, 4, `${key}.${row[0]}`);
        for (const row of [...O.SERVICES, ...O.FLAMES])
            eq(row.length, 4, row[0]);
        eq(O.label(O.BEHAVIOUR.lang, 'uz', 'uz'), "O'zbekcha");
        eq(O.normalize({}, 'uz').name, 'Boo'); // Latin, as the rest of his Uzbek
        eq(O.label(O.LOOK.hat, 'crown', 'uz'), 'Toj');
        eq(O.label(O.LOOK.hat, 'crown', 'en'), 'Crown');
    },
    language() {
        eq(pickLang('auto', ['ru_RU.UTF-8', 'C']), 'ru');
        eq(pickLang('auto', ['de_DE.UTF-8']), 'en');
        eq(pickLang('auto', ['C']), 'en');
        eq(pickLang('en', ['ru_RU']), 'en');
        eq(pickLang('auto', ['en_US'], 'Асми'), 'ru');
        eq(pickLang(undefined, ['en_US'], 'Boo'), 'en');
        eq(pickLang('en', ['en_US'], 'Бу'), 'en');
        setLang('en');
        try {
            eq(tr('да', 'yes'), 'yes');
            const cyr = /[а-яё]/i;
            const acts = [['open_app', {name: 'X'}], ['volume', {action: 'up'}], ['set_reminder', {minutes: 90, text: 'x'}], ['power', {action: 'reboot', minutes: 5}], ['pet_setting', {name: 'trail', on: true}],
                ['set_look', {part: 'hat', value: 'crown'}], ['brightness', {action: 'set', percent: 40}], ['find_file', {query: 'x'}], ['hide_pet', {}], ['wifi', {on: false}]];
            for (const [name, args] of acts)
                ok(!cyr.test(actionReply(normalizeAction({name, args}))), name);
            for (const k of ['nokey', 'badkey', 'region', 'quota', 'net', 'slow', 'busy', '?'])
                ok(!cyr.test(errorReply(k)), k);
            ok(!cyr.test(limitView({claude: {five_hour: win(62, NOW + 6000)}}, NOW).claude.label));
            for (const k of ['time', 'date', 'battery', 'hello', 'thanks'])
                ok(!cyr.test(quickSay(k)), k);
        } finally {
            setLang('ru');
        }
    },
    settings_are_repaired() {
        const s = O.normalize({tint: 'zzz', hat: 5, name: ' «Асми») ', wake: 1, extra: 7, flameLeft: 'gpu', reminders: 'x', wakeVariants: [1, 'асме']});
        eq(s.tint, 'blue');
        eq(s.hat, 'none');
        eq(s.name, 'Асми');
        eq(s.wake, true);
        eq(s.extra, 7);
        eq(s.flameLeft, 'auto');
        eq(s.reminders.length, 0);
        eq(s.wakeVariants.join(), 'асме');
        eq(O.normalize(null).name, 'Бу');
        eq(O.normalize(null, 'en').name, 'Boo');
    },
    default_look_is_the_original_ghost() {
        const d = O.normalize({});
        eq([d.tint, d.skin, d.shape, d.eyes, d.hat, d.face, d.neck, d.size, d.opacity].join(), 'blue,classic,ghost,classic,none,none,none,normal,normal');
        eq(d.trail || d.dayGlow, false);
        // the body in idle, as letters: exactly the ghost of the first version
        const p = S.petSprite(d), ch = {D6E1EC: 'B', A7B8CB: 'S', F3F7FB: 'H', '2B3440': 'E', FFFFFF: 'W', F4AFC0: 'P', '6B7A8C': 'M'};
        const rows = [];
        for (let y = 4; y < 20; y++) {
            let r = '';
            for (let x = 4; x < 20; x++) {
                const i = (y * 24 + x) * 4, hex = [0, 1, 2].map(k => p.data[i + k].toString(16).padStart(2, '0')).join('').toUpperCase();
                r += p.data[i + 3] ? ch[hex] ?? '?' : '.';
            }
            rows.push(r);
        }
        eq(rows.join('/'), '.....SSSSSS...../...SSBBBBBBSS.../..SBBHHBBBBBBS../.SBBHBBBBBBBBBS./.SBBBBBBBBBBBBS./SBBBBBBBBBBBBBBS/SBBBBBBBBBBBBBBS/SBBBWEBBBBWEBBBS/SBBBEEBBBBEEBBBS/SBBBEEBBBBEEBBBS/SBPPBBBMMBBBPPBS/SBBBBBBBBBBBBBBS/SBBBBBBBBBBBBBBS/SBBBBBBBBBBBBBBS/SBBS.SBBBBS.SBBS/.SS...SSSS...SS.');
    },
    every_option_has_a_picture() {
        const opaque = s => s.data.filter((v, i) => i % 4 === 3 && v).length;
        const plain = O.normalize({}), n = opaque(S.petSprite(plain));
        const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
        for (const [part, names] of [['skin', S.SKIN_NAMES], ['shape', S.SHAPE_NAMES], ['hat', S.HAT_NAMES], ['face', S.FACE_NAMES], ['neck', S.NECK_NAMES]]) {
            for (const [v] of O.LOOK[part]) {
                if (v === 'none' || v === 'auto')
                    continue;
                ok(names.includes(v), `${part} ${v}`);
                if (v !== plain[part])
                    ok(!same(S.petSprite({...plain, [part]: v}).data, S.petSprite(plain).data), `${part} ${v} changes the picture`);
            }
            eq(names.length, O.LOOK[part].filter(([v]) => v !== 'none' && v !== 'auto').length, part);
        }
        eq(O.LOOK.glow.map(([v]) => v).sort().join(), [...S.GLOW_NAMES].sort().join());
        ok(n > 150);
        for (const [v] of O.LOOK.eyes) {
            if (v !== 'classic')
                ok(!same(S.petSprite({...plain, eyes: v}).data, S.petSprite(plain).data), v);
        }
        for (const shape of S.SHAPE_NAMES) { // the light is soft and not cut off at the corners
            const g = S.glowSprite(shape, 'mint');
            for (const i of [0, 23, 23 * 24, 575])
                ok(g.data[i * 4 + 3] < 20, shape);
        }
        ok(Object.keys(O.SIZE_PX).join() === O.LOOK.size.map(([v]) => v).join());
        ok(Object.keys(O.OPACITY).join() === O.LOOK.opacity.map(([v]) => v).join());
    },
    he_turns_without_changing_shape() {
        const outline = s => s.data.filter((v, i) => i % 4 === 3).join(), look = O.normalize({});
        const at = f => S.petSprite(look, f), dark = s => { // the eyes
            let n = 0;
            for (let i = 0; i < s.data.length; i += 4)
                n += s.data[i + 3] && s.data[i] < 0x50 ? 1 : 0;
            return n;
        };
        eq(at('turn0').data.join(), at('idle').data.join());
        for (let i = 0; i < S.TURNS; i++)
            eq(outline(at(`turn${i}`)), outline(at('idle')), `turn${i}`);
        eq(dark(at(`turn${S.TURNS / 2}`)), 0, 'no face on the back');
        for (const f of ['stretch', 'squash'])
            eq(dark(at(f)), dark(at('idle')), `${f}: the eyes keep their size`);
    },
    the_assistant_knows_every_option() {
        const dir = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
        const py = new TextDecoder().decode(GLib.file_get_contents(`${dir}/../extension/desk-pet@clowdy/desk_pet_ask.py`)[1]);
        const doc = py.slice(py.indexOf("'name': 'set_look'"), py.indexOf("'name': 'look_at_screen'"));
        for (const [part, list] of Object.entries(O.LOOK))
            for (const [v] of list)
                ok(new RegExp(`\\b${v}\\b`).test(doc), `${part} ${v} in the tool description`);
    },
    random_and_seasons() {
        for (let i = 0; i < 50; i++) {
            const s = O.normalize({...O.randomLook()});
            const raw = O.randomLook();
            for (const [k, v] of Object.entries(raw))
                eq(O.normalize(raw)[k], v, k);
            ok(s.hat !== 'auto');
        }
        eq(O.seasonalHat(new Date(2026, 11, 31)), 'santa');
        eq(O.seasonalHat(new Date(2026, 9, 31)), 'pumpkin');
        eq(O.seasonalHat(new Date(2026, 3, 5)), 'flower');
        eq(O.dayGlow(23), 'violet');
    },
    quick_mute_phrases() {
        for (const t of ['без звука', 'выключи звук', 'mute'])
            eq(quickCommand(t, 'Бу')?.actions[0].args.action, 'mute', t);
    },
    watchFile_works_without_file_watchers() {
        const path = GLib.build_filenamev([GLib.get_tmp_dir(), `desk-pet-watch-${GLib.uuid_string_random()}`]);
        const none = () => {
            throw new Error('Unable to find default local file monitor type');
        };
        for (const opts of [{}, {monitor: none, every: 20}]) {
            const loop = new GLib.MainLoop(null, false);
            let calls = 0;
            const w = watchFile(path, () => {
                calls++;
                loop.quit();
            }, opts);
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
                GLib.file_set_contents(path, 'new');
                return GLib.SOURCE_REMOVE;
            });
            const end = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 3000, () => {
                loop.quit();
                return GLib.SOURCE_CONTINUE;
            });
            loop.run();
            GLib.source_remove(end);
            w.cancel();
            w.cancel();
            GLib.unlink(path);
            ok(calls > 0, JSON.stringify(Object.keys(opts)));
        }
    },
    release_notes_in_his_card() {
        const notes = '## First release: hello\nПервый **выпуск**: [привет](https://a.b)\n\n| | File | |\n|---|---|---|\n| a | b | c |';
        eq(L.firstLines(notes, 'ru'), 'Первый выпуск: привет');
        eq(L.firstLines(notes, 'en'), 'First release: hello');
        eq(L.firstLines('- only English', 'ru'), 'only English');
        eq(L.firstLines(null), '');
    },
    the_first_meeting_is_for_new_people_only() {
        const fresh = O.normalize(null, 'en');
        ok(isNew(fresh), 'no settings');
        ok(isNew(O.normalize({skin: 'mint', wake: true}, 'en')), 'dressed up before the first login');
        for (const old of [{lastVersion: '1.0.0'}, {pos: {right: 1, top: 1}}, {wakeVariants: ['x']}, {lastMailUid: 5}])
            ok(!isNew(O.normalize(old, 'en')), JSON.stringify(old));
    },
    the_first_meeting_has_words_for_every_step() {
        for (const l of ['ru', 'en']) {
            setLang(l);
            for (const step of ['hi', ...STEPS, 'tips', 'later']) {
                for (const o of [{}, {has: true}, {can: false}]) {
                    const w = words(step, {name: 'Boo', ...o});
                    ok(w.title && (w.yes || step === 'later'), `${l} ${step}`);
                    ok(l === 'ru' || !/[а-яё]/i.test(Object.values(w).join()), `${step} in English`);
                }
            }
        }
        setLang('ru');
        ok(words('voice', {can: false}).text.includes('./install.sh --voice'));
    },
    pilot_points_on_scaled_and_second_monitor() {
        const p = PL.toScreen([10, 20, 100, 40], [1920, 0, 800, 600], 1);
        eq(p.join(), '1980,40');
        const q = PL.toScreen([10, 20, 100, 40], [1920, 0, 800, 600], 1.25); // the app reports physical pixels
        eq(q.join(), '1968,32');
        eq(PL.toScreen([0, 0, 0, 0], [100, 50, 10, 10], 1).join(), '100,50');
        eq(PL.scaleOf([1000, 750], [800, 600]), 1.25);
        eq(PL.scaleOf([801, 599], [800, 600]), 1);
        eq(PL.scaleOf(null, [800, 600]), 1);
        eq(PL.scaleOf([0, 0], [800, 600]), 1);
    },
    combos_parse() {
        eq(PL.parseCombo('ctrl+shift+t').join(), 'Control_L,Shift_L,t');
        eq(PL.parseCombo('Return').join(), 'Return');
        eq(PL.parseCombo('enter').join(), 'Return');
        eq(PL.parseCombo('esc').join(), 'Escape');
        eq(PL.parseCombo('alt+F4').join(), 'Alt_L,F4');
        eq(PL.parseCombo('super').join(), 'Super_L');
        eq(PL.parseCombo('ctrl+L').join(), 'Control_L,l');
        eq(PL.parseCombo('pagedown').join(), 'Page_Down');
        eq(PL.parseCombo('ctrl+ ').join(), '');
        eq(PL.parseCombo('ctrl+nonsense').join(), '');
    },
    the_pet_never_covers_the_target() {
        const mon = {x: 0, y: 0, width: 1920, height: 1080};
        const overlap = (p, s, t) => p[0] < t.x + t.w && p[0] + s[0] > t.x && p[1] < t.y + t.h && p[1] + s[1] > t.y;
        for (const t of [{x: 900, y: 500, w: 100, h: 30}, {x: 1880, y: 500, w: 40, h: 30}, {x: 0, y: 0, w: 1920, h: 40},
            {x: 0, y: 1040, w: 200, h: 40}, {x: 1700, y: 1000, w: 220, h: 80}, {x: 2000, y: 300, w: 100, h: 30}]) {
            const m = t.x >= 1920 ? {x: 1920, y: 0, width: 1280, height: 1024} : mon;
            const p = PL.beside(t, [120, 120], m);
            ok(!overlap(p, [120, 120], t), JSON.stringify(t));
            ok(p[0] >= m.x && p[1] >= m.y && p[0] + 120 <= m.x + m.width && p[1] + 120 <= m.y + m.height, `inside ${JSON.stringify(t)}`);
        }
    },
    takeover_ignores_our_own_moves() {
        ok(!PL.isTakeover([500, 300], [500, 300]));
        ok(!PL.isTakeover([500, 300], [505, 304]));
        ok(PL.isTakeover([500, 300], [540, 300]));
        ok(!PL.isTakeover(null, [540, 300]));
        ok(PL.isTakeover([500, 300], [509, 300], 8));
    },
    moving_the_mouse_never_stops_him() {
        const B1 = 1 << 8, B3 = 1 << 10;
        const t = o => PL.userTook({prev: [500, 300], now: [500, 300], idle: 900, lastIdle: 850, mods: 0, mine: false, ...o});
        eq(t({}), null);                                        // nobody touched anything
        eq(t({now: [700, 420], idle: 3, lastIdle: 850}), null); // the mouse moved: the idle time restarted, still not a stop
        eq(t({idle: 3}), 'keys');                               // the idle time restarted, the mouse stood still: a key or a still click
        eq(t({mods: B1}), 'click');                             // a held button, even while moving
        eq(t({now: [700, 420], mods: B3, idle: 3}), 'click');
        eq(t({mods: B1, idle: 3, mine: true}), null);           // his own hands
        eq(t({mods: 1}), null);                                 // Shift alone held is not a click
    },
    screen_quick_commands() {
        const a = t => {
            const q = quickCommand(t);
            const x = q?.actions?.[0];
            return x ? `${x.name} ${x.args.keys ?? `${x.args.dir} ${x.args.n}`}` : String(q && JSON.stringify(q));
        };
        setLang('ru');
        eq(a('прокрути вниз'), 'scroll down 5');
        eq(a('листай вверх'), 'scroll up 5');
        eq(a('прокрути страницу вниз'), 'scroll down 5');
        eq(a('пролистай ниже'), 'scroll down 5');
        eq(a('следующая вкладка'), 'press_keys ctrl+Tab');
        eq(a('предыдущая вкладка'), 'press_keys ctrl+shift+Tab');
        eq(a('новая вкладка'), 'press_keys ctrl+t');
        eq(a('открой новую вкладку'), 'press_keys ctrl+t');
        eq(a('назад'), 'press_keys alt+Left');
        eq(a('вернись назад'), 'press_keys alt+Left');
        eq(a('вперёд'), 'press_keys alt+Right');
        eq(a('scroll down'), 'scroll down 5');
        eq(a('scroll up'), 'scroll up 5');
        eq(a('next tab'), 'press_keys ctrl+Tab');
        eq(a('previous tab'), 'press_keys ctrl+shift+Tab');
        eq(a('new tab'), 'press_keys ctrl+t');
        eq(a('go back'), 'press_keys alt+Left');
        eq(a('go forward'), 'press_keys alt+Right');
        eq(a('pastga tushir'), 'scroll down 5');
        eq(a('yuqoriga chiq'), 'scroll up 5');
        eq(a('keyingi vkladka'), 'press_keys ctrl+Tab');
        eq(a('oldingi vkladka'), 'press_keys ctrl+shift+Tab');
        eq(a('yangi vkladka'), 'press_keys ctrl+t');
        eq(a('orqaga'), 'press_keys alt+Left');
        eq(a('oldinga'), 'press_keys alt+Right');
        ok(!quickCommand('закрой вкладку'), 'closing a tab is not instant: the autopilot counts it down');
        ok(!quickCommand('close the tab'), 'close the tab');
        ok(!quickCommand('назад в будущее'), 'a film is not a key');
        ok(quickNow(quickCommand('прокрути вниз')), 'scrolling is done at the first pause');
        ok(quickNow(quickCommand('следующая вкладка')), 'a tab too');
        ok(!quickNow(quickCommand('назад')), '"назад" may go on ("назад в папку загрузки"): it waits for the end');
    },
    autopilot_settings_default_off() {
        eq(O.DEFAULTS.autopilot, false);
        eq(O.DEFAULTS.hands, 'autopilot');
        eq(O.BEHAVIOUR.hands.map(([v]) => v).join(), 'autopilot,guide,preview');
        ok(O.BEHAVIOUR.hands.every(r => r.length === 4 && r.slice(1).every(Boolean)), 'every mode in ru, en and uz');
    },
};
