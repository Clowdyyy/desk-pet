// Pure logic for desk-pet: no gi:// or resource:// imports (tested with plain gjs).
import {tr} from './i18n.js';

const NAMES = {claude: 'Claude', codex: 'Codex'};
const RANK = {unknown: 0, ok: 1, low: 2, out: 3};

export function fmtDuration(sec) {
    sec = Math.max(0, Math.round(sec));
    const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
    if (d > 0)
        return tr(`${d} д ${h} ч`, `${d} d ${h} h`, `${d} kun ${h} soat`);
    if (h > 0)
        return tr(`${h} ч ${m} мин`, `${h} h ${m} min`, `${h} soat ${m} daq`);
    return tr(`${m} мин`, `${m} min`, `${m} daq`);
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
        for (const [wk, title] of [['five_hour', tr('5 ч', '5 h', '5 soat')], ['seven_day', tr('Неделя', 'Week', 'Hafta')]]) {
            const w = readWindow(d[wk], nowSec);
            if (w)
                wins.push({...w, title});
        }
    }
    if (!wins.length)
        return {state: 'unknown', remaining: null, resetsAt: null, label: tr(`${name}: нет данных`, `${name}: no data`, `${name}: ma'lumot yo'q`)};
    wins.sort((a, b) => a.remaining - b.remaining);
    const w = wins[0];
    const state = w.remaining <= 0 ? 'out' : w.remaining < 20 ? 'low' : 'ok';
    const line = x => tr(`использовано ${x.used}%`, `${x.used}% used`, `${x.used}% ishlatildi`) +
        (x.resetsAt && x.used > 0 ? tr(` · сброс через ${fmtDuration(x.resetsAt - nowSec)}`, ` · resets in ${fmtDuration(x.resetsAt - nowSec)}`, ` · ${fmtDuration(x.resetsAt - nowSec)} o'tib yangilanadi`) : '');
    const lines = [`${name}: ${line(w)}`];
    for (const x of wins.slice(1))
        lines.push(`${x.title}: ${line(x)}`);
    return {state, remaining: w.remaining, resetsAt: w.resetsAt, label: lines.join('\n')};
}

// shown: which limits have a flame; only those may change his mood
export function limitView(data, nowSec, shown = ['claude', 'codex']) {
    const src = data && typeof data === 'object' ? data : {};
    const out = {claude: orbFor('claude', src.claude, nowSec), codex: orbFor('codex', src.codex, nowSec), worst: 'unknown', worstName: null};
    for (const k of ['claude', 'codex']) {
        const o = out[k], cur = out[out.worstName];
        if (o.state === 'unknown' || !shown.includes(k))
            continue;
        if (!cur || RANK[o.state] > RANK[cur.state] || (RANK[o.state] === RANK[cur.state] && o.remaining < cur.remaining)) {
            out.worst = o.state;
            out.worstName = k;
        }
    }
    return out;
}

// ---------- the two flames beside him ----------
// which AI agents this computer has (older limits files do not say: go by the data)
export function detectedAgents(data) {
    const d = data && typeof data === 'object' ? data : {};
    return ['claude', 'codex'].filter(k => d.detected ? !!d.detected[k] : !!d[k]);
}

// settings ('auto', a metric or 'off') -> what the left and the right flame show (null = no flame).
// auto: the AI agents that were found; without any, the battery (or CPU) and the memory.
export function pickFlames(left, right, agents, hasBattery) {
    const fallback = [hasBattery ? 'battery' : 'cpu', 'memory'];
    const own = agents.length ? agents : fallback;
    const fixed = [left, right].map(v => v === 'off' ? null : v);
    const free = own.filter(k => !fixed.includes(k));
    const auto = side => {
        const want = own[side];
        if (free.includes(want))
            return free.splice(free.indexOf(want), 1)[0];
        return free.shift() ?? null;
    };
    return fixed.map((v, i) => v === 'auto' ? auto(i) : v);
}

// percent left of something -> the same shape as a limit
export function metricView(kind, left, extra = {}) {
    if (!Number.isFinite(left))
        return {state: 'unknown', remaining: null, label: tr('нет данных', 'no data', "ma'lumot yo'q")};
    const remaining = Math.round(Math.min(100, Math.max(0, left)));
    const used = 100 - remaining;
    const text = {
        battery: () => tr(`Батарея: ${remaining}%`, `Battery: ${remaining}%`, `Batareya: ${remaining}%`) + (extra.charging ? tr(', заряжается', ', charging', ', quvvatlanmoqda') : ''),
        cpu: () => tr(`Процессор занят на ${used}%`, `CPU: ${used}% busy`, `Protsessor ${used}% band`),
        memory: () => tr(`Память занята на ${used}%`, `Memory: ${used}% used`, `Xotira ${used}% band`),
        disk: () => tr(`На диске свободно ${remaining}%`, `Disk: ${remaining}% free`, `Diskda ${remaining}% bo'sh`),
    }[kind]?.() ?? '';
    return {state: remaining <= 3 ? 'out' : remaining < 20 ? 'low' : 'ok', remaining, label: text};
}

// /proc/meminfo -> percent of memory still available
export function memoryLeft(text) {
    const n = k => Number(new RegExp(`^${k}:\\s+(\\d+)`, 'm').exec(text ?? '')?.[1]);
    const left = n('MemAvailable') / n('MemTotal') * 100;
    return Number.isFinite(left) ? left : null;
}

// two readings of the first line of /proc/stat -> percent of time idle between them
export function cpuTimes(text) {
    const f = (/^cpu\s+(.+)$/m.exec(text ?? '')?.[1] ?? '').trim().split(/\s+/).map(Number);
    return f.length >= 5 && f.every(Number.isFinite) ? {idle: f[3] + f[4], total: f.slice(0, 8).reduce((a, b) => a + b, 0)} : null;
}
export function cpuLeft(a, b) {
    return a && b && b.total > a.total ? (b.idle - a.idle) / (b.total - a.total) * 100 : null;
}

// how he flies: a point on a curve at time t (0..1), p = [x, y]
export function bezier(p0, p1, p2, p3, t) {
    const u = 1 - t;
    return [0, 1].map(i => u * u * u * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t * t * t * p3[i]);
}

// control points of a curved way from a to b: lifts off upwards, bends to one side, comes down softly
export function flightPath(a, b, lift, bend = 0) {
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
    const nx = -dy / d * bend, ny = dx / d * bend;
    return [a, [a[0] + dx * 0.25 + nx, a[1] + dy * 0.1 - lift + ny], [a[0] + dx * 0.8 + nx, b[1] - lift * 0.7 + ny], b];
}

// slow start, fast middle, long soft landing
export function flightEase(t) {
    return t < 0.4 ? 2.5 * t * t * 0.8 : 1 - Math.pow((1 - t) / 0.6, 2.2) * 0.68;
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
        this.max = maxPerHour;
        this._t = [];
    }

    canSpeak(nowMs) {
        this._t = this._t.filter(t => nowMs - t < 3600000);
        return this._t.length < this.max;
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

// he turns see-through only when he sleeps at night; limits that ran out show in his closed eyes and the clock
export function sleepFade(asleep, now) {
    const h = now.getHours();
    return asleep && (h >= 23 || h < 7) ? 0.6 : 1;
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

// the beginning of the release notes in his language, without tables and the marks of their layout
export function firstLines(text, language = 'ru') {
    const all = String(text ?? '').split('\n').map(l => l.replace(/^[#*\s-]+/, '').replace(/\*\*|`/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim()).filter(l => l && !l.startsWith('|'));
    const ru = language === 'ru'; // the notes are English and Russian only: Uzbek reads the English lines
    const own = all.filter(l => /[а-яё]/i.test(l) === ru);
    return (own.length ? own : all).slice(0, 4).join('\n');
}
