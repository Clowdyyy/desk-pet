import {limitView, PetGesture, ClickBurst, Nagger, breakDue, nightDue, mealDue, waterDue, eyesDue} from '../extension/desk-pet@clowdy/logic.js';
import {wantsClipboard, bubbleMs, normalizeAction, actionReply, errorReply, looksLikeKey, keyProblem, splitReminders, pushHistory, fmtMinutes, placeXY, wantsScreen} from '../extension/desk-pet@clowdy/asklogic.js';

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
        eq(normalizeAction({name: 'set_color', args: {color: 'pink'}}).args.color, 'pink');
        eq(normalizeAction({name: 'set_color', args: {color: 'red'}}), null);
        eq(actionReply(st), 'Поверх окон: включено');
    },
    ask_screen_and_system() {
        ok(wantsScreen('что на экране?'));
        ok(wantsScreen('реши эту задачу'));
        ok(wantsScreen('глянь, что за ошибка'));
        ok(wantsScreen('что тут написано'));
        ok(!wantsScreen('открой телеграм'));
        ok(!wantsScreen('какая погода'));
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
};
