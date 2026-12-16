// Pure logic for desk-pet: no gi:// or resource:// imports (tested with plain gjs).

const NAMES = {claude: 'Claude', codex: 'Codex'};
const RANK = {unknown: 0, ok: 1, low: 2, out: 3};

export function fmtDuration(sec) {
    sec = Math.max(0, Math.round(sec));
    const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
    if (d > 0)
        return `${d} д ${h} ч`;
    if (h > 0)
        return `${h} ч ${m} мин`;
    return `${m} мин`;
}

function readWindow(w, nowSec) {
    if (!w || typeof w !== 'object' || !Number.isFinite(w.used))
        return null;
    const resetsAt = Number.isFinite(w.resets_at) ? w.resets_at : null;
    const used = resetsAt !== null && resetsAt <= nowSec ? 0 : Math.min(100, Math.max(0, w.used));
    return {used: Math.round(used), remaining: Math.round(100 - used), resetsAt};
}

function orbFor(key, d, nowSec) {
    const name = NAMES[key];
    const wins = [];
    if (d && typeof d === 'object') {
        for (const [wk, title] of [['five_hour', '5 ч'], ['seven_day', 'Неделя']]) {
            const w = readWindow(d[wk], nowSec);
            if (w)
                wins.push({...w, title});
        }
    }
    if (!wins.length)
        return {state: 'unknown', remaining: null, resetsAt: null, label: `${name}: нет данных`};
    wins.sort((a, b) => a.remaining - b.remaining);
    const w = wins[0];
    const state = w.remaining <= 0 ? 'out' : w.remaining < 20 ? 'low' : 'ok';
    const line = x => `использовано ${x.used}%` + (x.resetsAt && x.used > 0 ? ` · сброс через ${fmtDuration(x.resetsAt - nowSec)}` : '');
    const lines = [`${name}: ${line(w)}`];
    for (const x of wins.slice(1))
        lines.push(`${x.title}: ${line(x)}`);
    return {state, remaining: w.remaining, resetsAt: w.resetsAt, label: lines.join('\n')};
}

export function limitView(data, nowSec) {
    const src = data && typeof data === 'object' ? data : {};
    const claude = orbFor('claude', src.claude, nowSec);
    const codex = orbFor('codex', src.codex, nowSec);
    let worst = 'unknown', worstName = null;
    for (const [k, o] of [['claude', claude], ['codex', codex]]) {
        if (o.state === 'unknown')
            continue;
        const cur = worstName ? (worstName === 'claude' ? claude : codex) : null;
        if (!cur || RANK[o.state] > RANK[cur.state] ||
            (RANK[o.state] === RANK[cur.state] && o.remaining < cur.remaining)) {
            worst = o.state;
            worstName = k;
        }
    }
    return {claude, codex, worst, worstName};
}

// "Petting": the pointer sweeps back and forth over the pet.
export class PetGesture {
    constructor(windowMs = 1500, minStep = 4, reversals = 3) {
        this._win = windowMs;
        this._step = minStep;
        this._need = reversals;
        this._anchor = null;
        this._dir = 0;
        this._flips = [];
    }

    feed(x, tMs) {
        if (this._anchor === null) {
            this._anchor = x;
            return false;
        }
        const dx = x - this._anchor;
        if (Math.abs(dx) >= this._step) {
            const dir = Math.sign(dx);
            if (this._dir && dir !== this._dir)
                this._flips.push(tMs);
            this._dir = dir;
            this._anchor = x;
        }
        this._flips = this._flips.filter(t => tMs - t < this._win);
        if (this._flips.length >= this._need) {
            this._flips = [];
            return true;
        }
        return false;
    }
}

export class ClickBurst {
    constructor(windowMs = 3000) {
        this._win = windowMs;
        this._t = [];
    }

    add(tMs) {
        this._t = this._t.filter(t => tMs - t < this._win);
        this._t.push(tMs);
        return this._t.length;
    }
}

export class Nagger {
    constructor(maxPerHour = 2) {
        this._max = maxPerHour;
        this._t = [];
    }

    canSpeak(nowMs) {
        this._t = this._t.filter(t => nowMs - t < 3600000);
        return this._t.length < this._max;
    }

    spoke(nowMs) {
        this._t.push(nowMs);
    }
}

export function breakDue(activeSinceMs, nowMs, lastBreakNagMs) {
    if (activeSinceMs === null || activeSinceMs === undefined)
        return false;
    if (nowMs - activeSinceMs < 90 * 60000)
        return false;
    return lastBreakNagMs === null || lastBreakNagMs === undefined || nowMs - lastBreakNagMs >= 30 * 60000;
}

export function nightDue(now, lastNightNagKey) {
    const p = n => String(n).padStart(2, '0');
    const key = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
    const h = now.getHours();
    return {due: h >= 1 && h < 6 && key !== lastNightNagKey, key};
}

// lunch 13:00-13:59, dinner 19:00-19:59; once per meal per day
export function mealDue(now, lastMealKey) {
    const p = n => String(n).padStart(2, '0');
    const h = now.getHours();
    const which = h === 13 ? 'lunch' : h === 19 ? 'dinner' : null;
    if (!which)
        return {due: false, which: null, key: lastMealKey};
    const key = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}-${which}`;
    return {due: key !== lastMealKey, which, key};
}

// "drink water": every 2 h since the last reminder (or since work started)
export function waterDue(sinceMs, nowMs) {
    return sinceMs !== null && sinceMs !== undefined && nowMs - sinceMs >= 120 * 60000;
}

// 20-20-20 style eye break after 40 min of continuous activity
export function eyesDue(activeSinceMs, nowMs, lastEyesMs) {
    if (activeSinceMs === null || activeSinceMs === undefined)
        return false;
    const from = Math.max(activeSinceMs, lastEyesMs ?? 0);
    return nowMs - from >= 40 * 60000;
}
