// Puts him together: mouse, words, reminders, flames, questions, the menu and updates.
import {flameGlow, flameSprite, icon} from './shared/sprites.js';
import {lang, tr} from './shared/i18n.js';
import {LOOK, LOOK_KEY, dayGlow, label, randomLook, serviceName, serviceOfKey} from './shared/options.js';
import {ClickBurst, Nagger, PetGesture, breakDue, detectedAgents, eyesDue, limitView, mealDue, metricView, nightDue, pickFlames, waterDue, firstLines} from './shared/logic.js';
import {actionReply, bubbleMs, errorReply, fmtMinutes, keyProblem, looksLikeKey, normalizeAction, placeXY, pushHistory, splitReminders, wantsClipboard} from './shared/asklogic.js';
import {quickCommand, quickSay} from './shared/quick.js';
import {MAC, call, load, log, on, patch, ready, version} from './bridge.js';
import {CAN, ask as askAI} from './brain.js';
import {W, H, Ghost, rnd} from './ghost.js';
import {buttons, cardKind, close, colours, el, position, show} from './card.js';
import {paint} from './draw.js';
import {Meeting} from './meet.js';
import {MENU, isNew} from './shared/meeting.js';
import {check} from './brain.js';

const $ = id => document.getElementById(id);
const MIN = 60000, AWAY_MS = 5 * MIN;
let s = await load();
const ghost = new Ghost(s), me = await version();
let status = {idle: 0}, limits = null, asleep = false, full = false, hidden = false, busy = false, views = [null, null];
let history = {turns: [], lastAt: 0};
const meeting = new Meeting(ghost, {s, change, say, pasteKey: tell => pasteKey(tell), keys: () => takeKeys(), listening: () => !!voice, train: () => train(),
    stopTraining: () => {
        ghost.later('lesson');
        if (training)
            order('resume');
        training = null;
    },
    home: ms => ghost.later('leave', ms, () => ghost.held || ghost.goHome())});

// ---------- saying things ----------
function say(text, {quote = '', ms = bubbleMs(text), frame = null} = {}) {
    if (frame)
        ghost.frame(frame, Math.min(ms, 2500));
    log(`say ${text.replace(/\n/g, ' | ')}`);
    show(ghost, 'say', [quote && el('p', 'dim', quote), el('p', '', text)], {ms});
}
$('card').addEventListener('click', e => {
    if (['say', 'hint', 'listen'].includes(cardKind()) && !getSelection().toString())
        close();
});

// the parts of the window that take clicks; everywhere else they go to the desktop below
let sent = '';
function syncHits() {
    const rects = [$('body'), $('card'), ...document.querySelectorAll('.flame')].filter(e => !e.hidden && !e.closest('[hidden]')).map(e => {
        const r = e.getBoundingClientRect();
        return [r.x, r.y, r.width, r.height].map(Math.round);
    }).filter(r => r[2] && r[3]);
    if (JSON.stringify(rects) !== sent) {
        sent = JSON.stringify(rects);
        call('set_hits', {rects});
    }
}
ghost.changed = syncHits;
ghost.moved = () => position(ghost);
new MutationObserver(syncHits).observe($('card'), {attributes: true, childList: true, subtree: true});

// ---------- settings ----------
async function change(c) {
    const before = {...s};
    Object.assign(s, c);
    apply(before);
    await patch(c);
}

function apply(before = {}) {
    colours(s);
    if (ghost.look()) {
        syncHits();
        position(ghost);
        drawFlames();
    }
    if (before.onTop !== s.onTop)
        call('set_layer', {top: s.onTop});
    if (before.hiddenUntil !== s.hiddenUntil)
        visible();
    if (['orbs', 'flameLeft', 'flameRight', 'lang'].some(k => before[k] !== s[k]))
        drawFlames();
    if (before.liveliness !== s.liveliness) {
        ghost.later('gesture');
        ghost.later('glance');
    }
    mood();
    trayMenu();
    syncVoice(before);
}

on('settings', raw => {
    const before = {...s}, fresh = ready(raw);
    if (JSON.stringify(fresh) !== JSON.stringify(s)) {
        Object.assign(s, fresh);
        apply(before);
    }
});

// ---------- here, asleep or away ----------
function visible() {
    const away = Number.isFinite(s.hiddenUntil) && Date.now() < s.hiddenUntil, hide = away || full;
    if (hide === hidden)
        return;
    hidden = hide;
    log(hide ? 'hidden' : 'shown');
    if (hide) {
        meeting.close();
        close();
    }
    call('show_pet', {on: !hide});
    mood();
    trayMenu();
    syncVoice();
}

function mood() {
    const battery = status.battery && !status.battery.charging;
    asleep = status.idle > AWAY_MS;
    ghost.bob(hidden || asleep || s.bob === 'off' ? 'off' : s.bob === 'auto' ? battery ? 'eco' : 'smooth' : s.bob);
    $('zzz').hidden = !asleep;
    $('clock').hidden = !s.reminders.length;
    if (asleep || hidden) {
        ghost.rest();
        ghost.base(asleep ? 'sleep' : 'idle');
    } else {
        if (ghost._base === 'sleep') {
            ghost.base('idle');
            ghost.gesture('yawn');
            log('awake');
            if (ghost.waits('offer'))
                ghost.later('offer', 3000, () => offer(false));
        }
        if (!ghost.waits('blink'))
            ghost.live();
    }
}

on('away', () => readStatus()); // went away or came back
addEventListener('resize', () => {
    position(ghost);
    syncHits();
});
on('gaze', side => ghost.gaze(side));
on('fullscreen', f => {
    full = f;
    visible();
});

// ---------- flames ----------
const level = v => v.state === 'unknown' || v.state === 'out' ? 'out' : v.remaining >= 50 ? 'full' : v.remaining >= 20 ? 'mid' : 'low';
function drawFlames() {
    const now = Date.now() / 1000, agents = detectedAgents(limits), kinds = s.orbs ? pickFlames(s.flameLeft, s.flameRight, agents, !!status.battery) : [null, null];
    const seen = limitView(limits, now, kinds.filter(Boolean));
    views = kinds.map((k, i) => {
        const box = $(`flame${i}`), [glow, flame] = box.children;
        box.hidden = !k;
        if (!k)
            return null;
        const v = seen[k] && k !== 'worst' && ['claude', 'codex'].includes(k) ? seen[k] : metricView(k, k === 'battery' ? status.battery?.level : status[k], status.battery ?? {});
        const lvl = level(v);
        paint(glow, flameGlow(k));
        paint(flame, flameSprite(k, lvl));
        glow.style.opacity = {full: 0.9, mid: 0.67, low: 0.43, out: 0}[lvl];
        flame.style.opacity = v.state === 'unknown' ? 0.43 : 1;
        return v;
    });
    syncHits();
}
[0, 1].forEach(i => {
    $(`flame${i}`).onpointerenter = () => views[i] && !['ask', 'update', 'think', 'menu'].includes(cardKind()) && show(ghost, 'hint', [el('p', '', views[i].label)]);
    $(`flame${i}`).onpointerleave = () => cardKind() === 'hint' && close();
});

async function readStatus() {
    status = await call('status').catch(() => status) ?? status;
    mood();
    drawFlames();
}
async function readLimits() {
    if (!hidden)
        limits = await call('limits').catch(() => limits);
    drawFlames();
}

// ---------- mouse ----------
const body = $('body'), petting = new PetGesture(2500, 3, 2), burst = new ClickBurst();
let press = null, lastClick = 0, swing = 0;
on('over', over => document.body.classList.toggle('over', over));
// plain mouse events: a system menu swallows the release of the right button, and after that
// a page may get no "pointerdown" for the next press
body.onmousedown = e => {
    if (e.button !== 0 || e.ctrlKey && MAC)
        return;
    press = [e.clientX, e.clientY];
};
addEventListener('mousemove', e => {
    if (press && !(e.buttons & 1))
        return void release(false); // let go where the page could not see it
    if (press && !ghost.held && Math.hypot(e.clientX - press[0], e.clientY - press[1]) >= 6) {
        ghost.stop();
        ghost.held = true;
        close();
        ghost._temp = 'stretch';
        ghost._show('stretch');
        ghost.later('temp');
        call('drag_start', {dx: press[0] - W / 2, dy: press[1] - H / 2}); // where the hand holds him
        log('drag');
    }
    if (!press && !asleep && e.target === body && petting.feed(e.clientX, Date.now())) {
        ghost.hop();
        ghost.frame('happy', 2000);
        $('glow').style.opacity = 1;
        ghost.later('petglow', 2000, () => {
            $('glow').style.opacity = 170 / 255;
        });
        log('petted');
    }
});
on('dragged', ([x, y, dx]) => {
    ghost.x = x;
    ghost.y = y;
    if (!ghost.held)
        return;
    swing = swing * 0.8 + dx * 0.35;
    ghost.lean(Math.max(-18, Math.min(18, swing)));
    ghost.later('swing', 90, () => ghost.lean(0, 350));
});
async function release(click) {
    const held = ghost.held, pressed = press;
    press = null;
    if (held) {
        ghost.held = false;
        const [x, y] = await call('drag_end');
        await ghost.readScreens();
        await ghost.put(...ghost.inside(x, y));
        ghost.frame('squash', 250);
        ghost.lean(0, 400);
        ghost.pop();
        swing = 0;
        log(`dropped ${Math.round(ghost.x)},${Math.round(ghost.y)}`);
        change({pos: ghost.homeHere()});
        return;
    }
    if (!pressed || !click)
        return;
    const now = Date.now(), n = burst.add(now);
    if (n >= 5) {
        close();
        ghost.spin(2, () => {
            ghost.frame('dizzy', 2000);
            ghost.sway();
        });
        return;
    }
    if (now - lastClick < 400) {
        lastClick = 0;
        info();
        return;
    }
    lastClick = now;
    ghost.hop();
    ghost.frame('boo', 600);
    ghost.later('click', 420, () => ['ask', 'menu'].includes(cardKind()) ? close() : n < 4 && openAsk());
}
addEventListener('mouseup', e => e.button === 0 && press && release(true));
addEventListener('contextmenu', e => {
    e.preventDefault();
    if (e.target === body)
        cardKind() === 'menu' ? close() : openMenu();
});

function info() {
    ghost.later('click');
    const lines = views.filter(Boolean).map(v => v.label.split('\n')[0]);
    s.reminders.forEach(r => lines.push(`⏰ ${fmtMinutes(Math.max(1, Math.round((r.at - Date.now()) / MIN)))}: ${r.text}`));
    say(lines.join('\n') || tr('Всё спокойно', 'All is calm'), {frame: 'happy'});
}

// ---------- asking ----------
function openAsk() {
    if (!meeting.interrupt())
        return;
    if (busy)
        return say(errorReply('busy'));
    called = false;
    const input = el('input');
    input.placeholder = tr(`Спроси меня, я ${s.name}`, `Ask me, I am ${s.name}`);
    input.maxLength = 2000;
    input.spellcheck = false;
    for (const a of ['autocomplete', 'autocorrect', 'autocapitalize'])
        input.setAttribute(a, 'off');
    input.setAttribute('writingsuggestions', 'false'); // macOS would finish the sentence, and Enter would only accept it
    input.onkeydown = e => {
        if (e.key === 'Escape')
            close();
        if (e.key === 'Enter' && input.value.trim() && !e.isComposing) {
            const text = input.value.trim();
            close();
            ask(text);
        }
    };
    show(ghost, 'ask', [input], {closed: () => call('keyboard', {on: false})});
    takeKeys().then(() => setTimeout(() => input.focus(), 30));
    log('ask open');
}
const typing = () => ['ask', 'menu'].includes(cardKind()) || meeting.typing; // while these are open he has the keyboard
// a Mac does not always hand over the keyboard at once, least of all after a right click: asks again
async function takeKeys(tries = 8) {
    await call('keyboard', {on: true});
    ghost.later('keys', 200, () => {
        if (!typing() || document.hasFocus())
            return;
        log('keyboard: once more');
        if (tries > 1)
            takeKeys(tries - 1);
    });
}
addEventListener('blur', () => typing() && setTimeout(() => !document.hasFocus() && typing() && close(), 200));

const context = () => ({
    [tr('Время', 'Time')]: new Date().toLocaleString(tr('ru-RU', 'en-GB'), {weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit'}),
    [tr('Батарея', 'Battery')]: status.battery ? `${status.battery.level}%` : null,
    [tr('Огоньки', 'Flames')]: views.filter(Boolean).map(v => v.label.replace(/\n/g, '; ')).join('; '),
    [tr('Твой вид', 'Your look')]: Object.entries(LOOK_KEY).map(([p, k]) => `${p}=${s[k]}`).join(' '),
    [tr('Напоминания', 'Reminders')]: s.reminders.map(r => r.text).join(', '),
});

async function ask(text, sound = '') {
    log(`ask ${text}`);
    const q = text && quickCommand(text, s.name);
    if (q) {
        const done = await quick(q);
        if (done)
            return say(done, {quote: text});
    }
    busy = true;
    const dots = el('p', '', '.');
    let n = 1;
    ghost.base('look_l');
    const wait = setInterval(() => {
        dots.textContent = '.'.repeat(n = n % 3 + 1);
        ghost.base(n === 1 ? 'look_r' : 'look_l');
    }, 450);
    show(ghost, 'think', [el('p', 'dim', text || '…'), dots]);
    try {
        const port = (path, body, beta) => call('ai_send', {ai: s.ai, path, body, beta});
        const clipboard = wantsClipboard(text) ? await call('clipboard') : null, fresh = Date.now() - history.lastAt < 10 * MIN ? history.turns : [];
        const a = await askAI({port, ai: s.ai, model: s.aiModels[s.ai] ?? '', brain: s.brain, name: s.name, os: MAC ? 'macOS' : 'Windows', context: context(), history: fresh, text, sound, clipboard});
        const replies = [];
        for (const act of a.actions)
            replies.push(await run(act));
        const failed = replies.filter(r => r.bad).map(r => r.text), answer = failed.join('\n') || a.say || replies.map(r => r.text).join('\n') || tr('Хм, не знаю', 'Hm, I do not know');
        history = pushHistory(pushHistory(history, 'user', text || tr('(сказано голосом)', '(said aloud)'), Date.now()), 'model', answer, Date.now());
        log(`answer ${a.model}: ${a.actions.map(x => x.name).join() || 'no actions'}`);
        done();
        say(answer, {quote: text, frame: failed.length ? 'boo' : 'happy'});
    } catch (e) {
        log(`answer failed: ${e?.kind ?? e}`);
        done();
        say(errorReply(e?.kind ?? 'http', s.ai), {frame: 'boo', ms: 9000});
    }
    function done() {
        clearInterval(wait);
        busy = false;
        ghost.base('idle');
        close();
    }
}

async function quick(q) {
    if (q.ask)
        return quickSay(q.ask, {battery: status.battery});
    if ('app' in q) {
        const browser = q.app === '@browser';
        if (!browser && await call('open_app', {name: q.app}).catch(() => false))
            return actionReply({name: 'open_app', args: {name: q.app}});
        if (browser || q.url)
            return call('open_web', {url: q.url ?? 'https://www.google.com'}).then(() => actionReply({name: 'open_url', args: {}}), () => null);
        return null; // maybe the AI understands what is meant
    }
    const acts = q.actions.map(normalizeAction).filter(Boolean), out = [];
    for (const a of acts)
        out.push((await run(a)).text);
    return [...new Set(out)].join('\n') || null;
}

const CANNOT = () => tr('Этого на этом компьютере я пока не умею', 'I cannot do that on this computer yet');
// -> {text, bad}
async function run(a) {
    const g = a.args, ok = () => ({text: actionReply(a)}), bad = text => ({text, bad: true});
    log(`do ${a.name} ${JSON.stringify(g)}`);
    if (!CAN.has(a.name))
        return bad(CANNOT());
    try {
        switch (a.name) {
        case 'open_app': return await call('open_app', g) ? ok() : bad(tr(`Не нашёл программу «${g.name}»`, `I could not find “${g.name}”`));
        case 'open_url': await call('open_web', {url: g.url}); return ok();
        case 'web_search': await call('open_web', {url: `https://www.google.com/search?q=${encodeURIComponent(g.query)}`}); return ok();
        case 'open_folder': await call('open_folder', g); return ok();
        case 'media': case 'volume': case 'lock_screen': return await call(a.name, g) ? ok() : bad(CANNOT());
        case 'set_reminder': await change({reminders: [...s.reminders, {at: Date.now() + g.minutes * MIN, text: g.text}]}); return ok();
        case 'cancel_reminders': await change({reminders: []}); return ok();
        case 'pet_setting': await change({[g.key]: g.on}); return ok();
        case 'set_look': await change(g.part === 'random' ? randomLook() : {[LOOK_KEY[g.part]]: g.value, ...g.part === 'glow' && {dayGlow: false}}); return ok();
        case 'fly_around': ghost.wander(null, 2); return ok();
        case 'hide_pet': setTimeout(hide, 2500); return ok();
        case 'move_pet': await move(g.place); return ok();
        }
    } catch (e) {
        log(`failed ${a.name}: ${e}`);
    }
    return bad(tr('Не получилось', 'That did not work'));
}

async function move(place) {
    await ghost.readScreens();
    let m = ghost.screen();
    const p = ghost.homeHere();
    if (place === 'other_monitor') {
        m = ghost.screens.find(x => x.name !== m.name) ?? m;
        fly([m.x + m.w - p.right * m.scale, m.y + m.h - p.bottom * m.scale]);
        return;
    }
    const cursor = place === 'here' ? await call('cursor') : null;
    if (cursor)
        m = ghost.screen(...cursor);
    const size = ghost.size * m.scale, [x, y] = placeXY(place, {x: m.x, y: m.y, width: m.w, height: m.h}, size, 24 * m.scale, cursor);
    fly([x + size / 2, y + size / 2]);
    function fly([fx, fy]) {
        ghost.fly(fx, fy, () => change({pos: ghost.homeHere()}), true);
    }
}

// ---------- the menu ----------
const PARTS = [['glow', 'Свечение', 'Glow'], ['skin', 'Цвет тела', 'Body colour'], ['shape', 'Облик', 'Shape'], ['eyes', 'Глаза', 'Eyes'], ['hat', 'Шляпа', 'Hat'], ['face', 'На лицо', 'Face'],
    ['neck', 'На шею', 'Neck'], ['size', 'Размер', 'Size']];
const SWITCHES = [['onTop', 'Поверх окон', 'Above windows'], ['wander', 'Летать по экрану', 'Fly around'], ['orbs', 'Огоньки', 'Flames'], ['wake', 'Звать голосом', 'Call by voice']];
function menuItems() {
    const away = Number.isFinite(s.hiddenUntil) && Date.now() < s.hiddenUntil, line = {};
    return [
        away ? {id: 'back', text: tr('Вернуть', 'Bring back')} : {id: 'ask', text: tr('Спросить…', 'Ask…')}, line,
        {text: tr('Внешность', 'Look'), items: [{id: 'random', text: tr('Удиви меня!', 'Surprise me!')}, line, ...PARTS.map(([part, ru, en]) => ({
            text: tr(ru, en), items: LOOK[part].map(([v]) => ({id: `look ${LOOK_KEY[part]} ${v}`, text: label(LOOK[part], v, lang()), checked: s[LOOK_KEY[part]] === v}))}))]},
        ...SWITCHES.map(([k, ru, en]) => ({id: `toggle ${k}`, text: tr(ru, en), checked: !!s[k]})), ...s.wake && !away ? [{id: 'train', text: tr('Научить меня моему имени', 'Teach me my name')}] : [], line,
        {id: 'key', text: tr('Вставить ключ ИИ из буфера', 'Paste the AI key')},
        {id: 'settings', text: tr('Настройки…', 'Settings…')},
        ...away ? [] : [{id: 'meet', text: MENU()}],
        {id: 'update', text: news ? tr(`Обновить до ${news.version}`, `Update to ${news.version}`) : tr('Проверить обновления', 'Check for updates')}, line,
        ...away ? [] : [{id: 'hide', text: tr('Спрятать до завтра', 'Hide until tomorrow')}],
        {id: 'quit', text: tr('Выйти', 'Quit')},
    ];
}
let trayShown = '';
function trayMenu() {
    const items = menuItems(), id = JSON.stringify(items);
    if (id !== trayShown) {
        trayShown = id;
        call('tray_menu', {items, tooltip: `${s.name} · ${tr('Призрачок', 'Ghostling')}`}).catch(e => log(`tray: ${e}`));
    }
}
function pick(id) {
    log(`menu ${id}`);
    const [what, key, value] = id.split(' ');
    ({
        ask: openAsk, back: () => change({hiddenUntil: null}), random: () => change(randomLook()), hide, quit: () => call('quit'), key: () => pasteKey(), train, meet: () => meeting.start(),
        look: () => change({[key]: value, ...key === 'tint' && {dayGlow: false}}), toggle: () => change({[key]: !s[key]}),
        settings: () => call('open_settings', {page: id.split(' ')[1], title: tr('Призрачок', 'Ghostling')}), update: () => news ? offer() : checkUpdate(true),
    })[what]?.();
}
on('menu', pick); // from the tray

// the same menu beside him, drawn like the one on Linux: switches and looks change without closing it
function openMenu() {
    const refresh = [], arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(arrow.namespaceURI, 'path');
    arrow.setAttribute('viewBox', '0 0 16 16');
    path.setAttribute('d', 'M6 3.5 10.5 8 6 12.5');
    arrow.append(path);
    const item = (text, fn, role = 'menuitem') => {
        const b = el('button', 'item');
        b.setAttribute('role', role);
        b.append(el('span', '', text));
        b.onclick = fn;
        return b;
    };
    const leave = id => () => {
        close();
        pick(id);
    };
    const stay = id => () => {
        pick(id);
        refresh.forEach(f => f());
    };
    const look = item(tr('Внешность', 'Look'), () => {
        sub.hidden = !sub.hidden;
        look.setAttribute('aria-expanded', !sub.hidden);
        position(ghost);
    });
    look.setAttribute('aria-expanded', false);
    look.append(arrow);
    const sub = el('div', 'sub');
    sub.hidden = true;
    sub.append(item(tr('Удиви меня!', 'Surprise me!'), stay('random')), ...PARTS.map(([part, ru, en]) => {
        const list = LOOK[part], key = LOOK_KEY[part];
        const b = item(' ', () => stay(`look ${key} ${list[(list.findIndex(([v]) => v === s[key]) + 1) % list.length][0]}`)()); // every click tries the next one
        refresh.push(() => {
            b.firstChild.textContent = `${tr(ru, en)}: ${label(list, s[key], lang()).toLowerCase()}`;
        });
        return b;
    }));
    const rows = menuItems().flatMap(i => {
        if (!i.text)
            return el('hr');
        if (i.items)
            return [look, sub];
        if (i.checked === undefined)
            return item(i.id === 'ask' ? tr('Спросить…  (или просто щёлкни по мне)', 'Ask…  (or just click me)') : i.text, leave(i.id));
        const b = item(i.text, stay(i.id), 'menuitemcheckbox'), key = i.id.split(' ')[1];
        b.append(el('i'));
        refresh.push(() => b.setAttribute('aria-checked', !!s[key]));
        return b;
    });
    refresh.forEach(f => f());
    show(ghost, 'menu', rows, {closed: () => {
        call('keyboard', {on: false});
        log('menu closed');
    }});
    takeKeys();
    log('menu open');
}
addEventListener('keydown', e => ['Enter', 'Escape'].includes(e.key) && log(`key ${e.key}${e.isComposing ? ' composing' : ''}`), true); // for the robots
addEventListener('keydown', e => {
    if (cardKind() !== 'menu')
        return;
    if (e.key === 'Escape')
        close();
    const step = {ArrowDown: 1, ArrowUp: -1}[e.key];
    if (step) {
        e.preventDefault();
        const all = [...document.querySelectorAll('.item')].filter(b => b.offsetParent), i = all.indexOf(document.activeElement);
        all[i < 0 ? step > 0 ? 0 : all.length - 1 : (i + step + all.length) % all.length].focus();
    }
});
on('call', () => { // the app was started a second time
    if (hidden)
        change({hiddenUntil: null});
    ghost.hop();
    say(tr('Я тут!', 'I am here!'), {frame: 'happy'});
});

function hide() {
    const t = new Date();
    t.setHours(t.getHours() < 5 ? 6 : 30, 0, 0, 0);
    change({hiddenUntil: t.getTime()});
}

// tell: how to say what came of it
async function pasteKey(tell = say) {
    const text = (await call('clipboard')).trim();
    if (!looksLikeKey(text))
        return tell(keyProblem(text), {frame: 'boo'});
    const found = serviceOfKey(text), ai = found === 'gemini' && !text.startsWith('AIza') && s.ai !== 'ollama' || s.ai === 'custom' ? s.ai : found;
    await call('key_set', {ai, key: text});
    await change({ai});
    const n = serviceName(ai);
    tell(tr('Проверяю ключ…', 'Checking the key…'), {frame: 'look_l', ms: 20000});
    try {
        await check((path, body, beta) => call('ai_send', {ai, path, body, beta}), ai, s.aiModels[ai] ?? '');
        tell(tr(`Ключ ${n} работает! Щёлкни по мне и спрашивай`, `The ${n} key works! Click me and ask`), {frame: 'happy'});
    } catch (e) {
        log(`key check: ${e?.kind ?? e}`);
        if (e?.kind === 'badkey') {
            await call('key_set', {ai, key: ''});
            tell(tr(`${n} не принял этот ключ. Скопируй его ещё раз целиком`, `${n} did not accept this key. Copy the whole key again`), {frame: 'boo'});
        } else {
            tell(tr('Ключ сохранил, но: ', 'The key is saved, but: ') + errorReply(e?.kind, ai), {frame: 'boo'});
        }
    }
}

// ---------- updates: he brings the news himself ----------
let news = null;
async function checkUpdate(asked = false) {
    if (!asked && (!s.updates || Date.now() < s.later))
        return;
    try {
        news = await call('update_check');
        log(`update ${news?.version ?? 'none'}`);
        trayMenu();
        if (news)
            offer(asked);
        else if (asked)
            say(tr(`У тебя самая новая версия, ${me}`, `You have the newest version, ${me}`), {frame: 'happy'});
    } catch (e) {
        log(`update check failed: ${e}`);
        if (asked)
            say(tr('Не получилось проверить обновления. Есть интернет?', 'Could not check for updates. Is there internet?'), {frame: 'boo'});
    }
}

async function offer(now = true) {
    if (now)
        meeting.close();
    if (!now && (hidden || asleep || busy || ghost.held || meeting.isOpen || cardKind()))
        return ghost.later('offer', MIN / 2, () => offer(false)); // not a good moment
    const tell = () => {
        ghost.hop();
        ghost.frame('happy', 2500);
        const notes = firstLines(news.notes, lang());
        show(ghost, 'update', [el('p', '', tr(`Вышла новая версия ${news.version}! Обновить меня?`, `Version ${news.version} is out! Update me?`)), notes && el('p', 'small', notes), buttons(
            [tr('Обновить', 'Update'), install, true],
            [tr('Позже', 'Later'), () => {
                change({later: Date.now() + 24 * 60 * MIN});
                close();
                ghost.goHome();
            }])]);
        const b = document.querySelector('.btn.main').getBoundingClientRect(), k = ghost.screen().scale;
        log(`offer ${Math.round(ghost.x + (b.x + b.width / 2 - W / 2) * k)},${Math.round(ghost.y + (b.y + b.height / 2 - H / 2) * k)}`);
    };
    close();
    come(tell);
}

// flies up to you, his home stays
async function come(then = null) {
    const cursor = await call('cursor').catch(() => null);
    await ghost.readScreens();
    if (!cursor || Math.hypot(cursor[0] - ghost.x, cursor[1] - ghost.y) < 400)
        return then?.();
    const m = ghost.screen(...cursor);
    visiting = true;
    ghost.fly(cursor[0] + 130 * m.scale, cursor[1] - 60 * m.scale, then, true);
}
let visiting = false;
function leave(ms) { // when all is said
    ghost.later('leave', ms, () => {
        if (busy || called || cardKind() || ghost.held || ghost.flying || ghost.waits('stay'))
            return leave(2000);
        if (visiting)
            ghost.goHome();
        visiting = false;
    });
}

// ---------- called by name: voice.rs listens, here is what he does about it ----------
let voice = '', called = false, training = null, justOn = false, fetching = Promise.resolve();
const order = (what, names = null) => call('voice_order', {order: what, names}).catch(e => log(`voice: ${e}`));

async function syncVoice(before = s) {
    justOn = s.wake && (justOn || !before.wake);
    const want = s.wake && !hidden ? `${lang()} ${s.name}` : '', l = lang();
    if (want && want === voice && JSON.stringify(before.wakeVariants) !== JSON.stringify(s.wakeVariants))
        order('names', s.wakeVariants);
    if (want === voice)
        return;
    voice = want;
    called = false;
    training = null;
    if (!want)
        return call('voice_stop');
    fetching = fetching.then(() => voice !== want || fetchVoice(l));
    if (await fetching && voice === want)
        call('voice_start', {name: s.name, lang: l, variants: s.wakeVariants});
}

// -> is the speech model here? The first time it comes from the internet
let earBar = null;
async function fetchVoice(l) {
    if (await call('voice_ready', {lang: l}).catch(() => false))
        return true;
    const fill = el('i'), text = el('p', '', tr('Учусь слышать…', 'Learning to hear…')), box = el('div', 'bar wait');
    box.append(fill);
    show(ghost, 'load', [text, box]);
    earBar = {fill, text, box};
    log('voice load');
    const error = await call('voice_load', {lang: l}).then(() => '', e => String(e) || 'error');
    if (cardKind() === 'load')
        close();
    if (!error)
        return true;
    log(`voice load failed: ${error}`);
    voice = '';
    await change({wake: false});
    meeting.voice('over');
    say(tr('Не получилось скачать голос. Проверь интернет и включи ещё раз', 'Could not download the voice. Check the internet and switch it on again'), {frame: 'boo', ms: 9000});
    return false;
}
on('voice-load', part => {
    if (cardKind() !== 'load')
        return;
    earBar.box.classList.remove('wait');
    earBar.fill.style.width = `${Math.floor(part * 78) * 3}px`;
    earBar.text.textContent = tr(`Учусь слышать… ${Math.round(part * 100)}%`, `Learning to hear… ${Math.round(part * 100)}%`);
});

const LESSONS = 4;
function train() {
    if (busy || !voice)
        return;
    training = {misses: 0};
    called = false;
    order('train');
    if (!meeting.isOpen) // then he is in front of everybody already
        come();
    lesson(tr(`Скажи «Привет, ${s.name}» ${LESSONS} раза, с паузами`, `Say “Hey, ${s.name}” ${LESSONS} times, with pauses`));
}
function lesson(text) {
    show(ghost, 'listen', [el('p', '', text)]);
    ghost.later('lesson', 40000, () => endLesson(tr('Ладно, потом доучимся', 'All right, we will finish later'), 'blink'));
}
function endLesson(text, frame) {
    ghost.later('lesson');
    training = null;
    order('resume');
    say(text, {frame});
    if (!meeting.voice('over'))
        leave(4000);
}
async function learned(m) {
    if (!training)
        return;
    if (m.variant && !s.wakeVariants.includes(m.variant))
        await change({wakeVariants: [...s.wakeVariants, m.variant].slice(-12)});
    if (m.left <= 0)
        endLesson(tr('Запомнил! Теперь зови меня', 'Got it! Now you can call me'), 'happy');
    else if (!m.variant && ++training.misses >= 6)
        endLesson(tr('Не разбираю. Попробуй поближе к микрофону', 'I cannot make it out. Try closer to the microphone'), 'boo');
    else
        lesson(m.variant ? tr(`Слышу! Ещё ${m.left}`, `I hear you! ${m.left} more`) : tr('Не разобрал, ещё раз', 'Did not catch it, once more'));
}

function missed() {
    if (called) {
        called = false;
        ghost.base('idle');
        say(tr('Не расслышал. Позови ещё раз', 'I did not catch that. Call me again'), {frame: 'blink', ms: 3000});
        leave(3500);
    }
    ghost.later('listen');
    order('resume');
}

on('voice', async m => {
    log(`voice ${m.type} ${m.variant ?? m.mic ?? m.text ?? ''}`);
    switch (m.type) {
    case 'ready':
        if (!meeting.voice('ready') && justOn && !busy && !typing() && !meeting.isOpen)
            say(tr(`Слушаю! Скажи «Привет, ${s.name}», и я прилечу`, `I am listening! Say “Hey, ${s.name}” and I will come`), {frame: 'happy', ms: 8000});
        justOn = false;
        return;
    case 'nomic': {
        const silent = m.text === 'only silence';
        if (meeting.voice('over'))
            training = null;
        if ((silent || justOn) && (!meeting.isOpen || meeting.lesson)) {
            say(!silent ? tr('Не нашёл микрофон. Микрофон блютус-наушников я не беру: от него портится звук', 'I found no microphone. I leave the one in Bluetooth headphones alone: it spoils their sound')
                : MAC ? tr('Я ничего не слышу. Разреши мне микрофон: Системные настройки → Конфиденциальность и безопасность → Микрофон', 'I hear nothing. Allow me the microphone: System Settings → Privacy & Security → Microphone')
                    : tr('Я ничего не слышу. Разреши микрофон: Параметры → Конфиденциальность и защита → Микрофон', 'I hear nothing. Allow the microphone: Settings → Privacy & security → Microphone'), {frame: 'boo', ms: 14000});
        }
        justOn = false;
        return;
    }
    case 'error':
        meeting.voice('over');
        if (justOn)
            say(tr('Голос не запустился', 'The voice did not start'), {frame: 'boo'});
        justOn = false;
        return;
    case 'learned':
        return learned(m);
    case 'wake':
        if (busy || hidden || training || ghost.held || ['ask', 'menu', 'update', 'load'].includes(cardKind()) || !meeting.interrupt())
            return; // busy with something else: the request is dropped below
        called = true;
        ghost.base('look_r');
        ghost.hop();
        show(ghost, 'listen', [el('p', '', tr('● Слушаю…', '● Listening…'))]);
        ghost.later('listen', 20000, missed); // the microphone went away
        come();
        return;
    case 'silence':
        return missed();
    case 'request':
        if (called && !m.text && s.ai !== 'gemini')
            return missed();
        ghost.later('listen');
        if (called && !busy) {
            called = false;
            ghost.base('idle');
            close();
            await ask(m.text, m.sound);
            leave(4000);
        }
        order('resume');
    }
});

on('news', n => {
    news = n;
    trayMenu();
});

let bar = null;
async function install() {
    const fill = el('i'), text = el('p', '', tr('Обновляюсь…', 'Updating…')), box = el('div', 'bar wait');
    box.append(fill);
    show(ghost, 'update', [text, box]);
    bar = {fill, text, box};
    ghost.base('happy');
    log('install');
    try {
        await call('update_install');
    } catch (e) {
        bar = null;
        log(`update failed: ${e}`);
        ghost.base('idle');
        news = null;
        trayMenu();
        say(tr('Обновиться не вышло, я остался прежним. Попробуй ещё раз позже', 'The update did not work, I stayed as I was. Try again later'), {frame: 'boo', ms: 9000});
    }
}
on('progress', part => {
    if (!bar || part === null)
        return;
    bar.box.classList.remove('wait');
    bar.fill.style.width = `${Math.floor(part * 78) * 3}px`; // in whole pixels of the picture
    bar.text.textContent = part >= 1 ? tr('Готово! Сейчас вернусь…', 'Done! Back in a moment…') : tr(`Обновляюсь… ${Math.round(part * 100)}%`, `Updating… ${Math.round(part * 100)}%`);
    if (part >= 1)
        log('loaded');
});

// ---------- once a minute: rest, water, meals, flying around ----------
const nag = new Nagger(2), since = {active: Date.now(), water: Date.now(), break: null, eyes: null, meal: null, night: null, chat: Date.now(), wander: Date.now() + rnd(20, 50) * MIN};
async function minute() {
    visible();
    await readStatus();
    if (s.dayGlow)
        Object.assign(s, {tint: dayGlow(new Date().getHours())});
    ghost.look();
    const now = Date.now();
    if (status.idle > AWAY_MS)
        since.active = null;
    else
        since.active ??= now;
    if (hidden || asleep || busy || cardKind() || meeting.isOpen || ghost.held || ghost.flying)
        return;
    if (s.wander && now > since.wander && ghost.resting) {
        since.wander = now + rnd(25, 60) * MIN;
        ghost.wander();
        return;
    }
    nag.max = {quiet: 1, normal: 3, chatty: 5}[s.talk];
    if (!nag.canSpeak(now))
        return;
    const tell = (text, frame) => {
        nag.spoke(now);
        say(text, {frame});
    };
    const d = new Date(now), meal = mealDue(d, since.meal), night = nightDue(d, since.night);
    if (s.mealReminder && meal.due) {
        since.meal = meal.key;
        tell(meal.which === 'lunch' ? tr('Пора пообедать!', 'Time for lunch!') : tr('Пора поужинать!', 'Time for dinner!'), 'boo');
    } else if (s.breakReminder && breakDue(since.active, now, since.break)) {
        since.break = now;
        tell(tr('Перерыв?', 'A break?'), 'stretch');
    } else if (s.waterReminder && waterDue(since.water, now)) {
        since.water = now;
        tell(tr('Попей воды', 'Drink some water'), 'happy');
    } else if (s.eyesReminder && eyesDue(since.active, now, since.eyes)) {
        since.eyes = now;
        tell(tr('Посмотри вдаль 20 секунд', 'Look into the distance for 20 seconds'), 'look_l');
    } else if (s.nightReminder && night.due) {
        since.night = night.key;
        tell(tr('Может, спать?', 'Maybe go to sleep?'), 'yawn');
    } else if (s.talk === 'chatty' && now - since.chat > 45 * MIN) {
        since.chat = now;
        const lines = [tr('Я тут, если что', 'I am here if you need me'), tr('Как дела?', 'How is it going?'), tr('У тебя отлично получается', 'You are doing great'), tr('Бу! Просто проверяю', 'Boo! Just checking')];
        tell(lines[Math.floor(Math.random() * lines.length)], 'happy');
    }
}

setInterval(() => { // reminders, to the second
    const {due, rest} = splitReminders(s.reminders, Date.now());
    if (!due.length || busy || meeting.isOpen || cardKind() === 'update')
        return;
    if (hidden && !full)
        change({hiddenUntil: null});
    change({reminders: rest});
    ghost.hop();
    say(due.map(r => `⏰ ${r.text}`).join('\n'), {frame: 'boo', ms: 20000});
}, 5000);
setInterval(minute, MIN);
setInterval(readLimits, 5 * MIN);
setInterval(checkUpdate, 6 * 60 * MIN);
setInterval(async () => { // a monitor was unplugged, or the resolution changed
    const before = JSON.stringify(ghost.screens);
    await ghost.readScreens();
    if (JSON.stringify(ghost.screens) !== before && !ghost.held && !ghost.flying && !meeting.isOpen) {
        ghost.look();
        ghost.put(...ghost.home());
        position(ghost);
        syncHits();
    }
}, 4000);

// ---------- hello ----------
const fresh = isNew(s);
paint($('zzz'), icon('zzz'));
paint($('clock'), icon('clock'));
colours(s);
await ghost.readScreens();
await ghost.put(...fresh ? meeting.away() : ghost.home());
await readStatus();
call('set_layer', {top: s.onTop});
trayMenu();
syncHits();
hidden = true;
visible();
document.body.animate([{opacity: 0}, {opacity: 1}], 500);
log(`ready ${me} at ${Math.round(ghost.x)},${Math.round(ghost.y)} size ${ghost.size}`);
if (s.lastVersion !== me) {
    const first = !s.lastVersion;
    await change({lastVersion: me, later: 0, ...first && {name: s.name}});
    setTimeout(() => {
        if (fresh) {
            meeting.start();
        } else if (!first) {
            ghost.spin(1, () => ghost.frame('happy', 2500));
            say(tr(`Я обновился до ${me}! Спасибо`, `I am updated to ${me}! Thank you`), {ms: 8000});
        }
    }, 900);
}
syncVoice();
readLimits();
setTimeout(checkUpdate, 20000);
