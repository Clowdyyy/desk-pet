import {limitView, PetGesture, ClickBurst, Nagger, breakDue, nightDue, mealDue, waterDue, eyesDue} from '../extension/desk-pet@clowdy/logic.js';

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
};
