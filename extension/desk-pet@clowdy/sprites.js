// All pictures of the pet, drawn from letters: no image files, every part can be recoloured and combined.
// Pure: returns {w, h, data: RGBA bytes}. Canvas 24x24, the body stands on rows 4..19, columns 4..19.

export const N = 24;
const OX = 4, OY = 4;

// B body, S edge, H highlight, I inner ear; "top" = canvas row where a hat sits
const FEET = ['SBBS.SBBBBS.SBBS', '.SS...SSSS...SS.'];
const WIDE = 'SBBBBBBBBBBBBBBS';
const rep = (row, n) => Array(n).fill(row);
const SHAPES = {
    ghost: {top: 4, rows: ['.....SSSSSS.....', '...SSBBBBBBSS...', '..SBBHHBBBBBBS..', '.SBBHBBBBBBBBBS.', '.SBBBBBBBBBBBBS.', ...rep(WIDE, 9), ...FEET]},
    cat: {top: 6, rows: ['.SS..........SS.', 'SBBS........SBBS', 'SBIBSSSSSSSSBIBS', 'SBIBBBBBBBBBBIBS', 'SBBHHBBBBBBBBBBS', 'SBBHBBBBBBBBBBBS', ...rep(WIDE, 8), ...FEET]},
    bunny: {top: 7, rows: ['...SS......SS...', '..SBBS....SBBS..', '..SBIS....SIBS..', '..SBIS....SIBS..', '..SBIS....SIBS..', '..SBIS....SIBS..',
        '..SBBSSSSSSBBS..', '.SBBHHBBBBBBBBS.', '.SBBHBBBBBBBBBS.', ...rep(WIDE, 9), ...FEET]},
    drop: {top: 6, rows: ['.......SS.......', '......SBBS......', '.....SBBBBS.....', '....SBHBBBBS....', '...SBHBBBBBBS...', '..SBBBBBBBBBBS..', '.SBBBBBBBBBBBBS.',
        ...rep(WIDE, 6), '.SBBBBBBBBBBBBS.', '..SSBBBBBBBBSS..', '....SSSSSSSS....']},
    jelly: {top: 4, rows: ['....SSSSSSSS....', '..SSBBBBBBBBSS..', '.SBBHHBBBBBBBBS.', '.SBHBBBBBBBBBBS.', ...rep(WIDE, 8), 'SSBSSBBSSBBSSBSS', '.S.SBS.SBS.SBS..', '.S..S..SB..SB...', '....S...S...S...']},
};

// body, edge, highlight, inner ear / cheeks, eyes, mouth
const SKINS = {
    classic: [0xD6E1EC, 0xA7B8CB, 0xF3F7FB, 0xF4AFC0, 0x2B3440, 0x6B7A8C],
    cream: [0xFBEBD0, 0xD9BC92, 0xFFF9EC, 0xF6A98F, 0x4A3326, 0x94735A],
    mint: [0xC3EEDB, 0x85C4AB, 0xEBFBF4, 0xF7B3B8, 0x1F4038, 0x4F8473],
    rose: [0xFBD0DC, 0xDE98AD, 0xFFEEF3, 0xF27F9D, 0x4B2433, 0xA55E76],
    sky: [0xB5DCFB, 0x77ADDD, 0xE7F5FF, 0xF6AFC6, 0x1E3350, 0x4C7BA8],
    lilac: [0xDCCFFA, 0xA893DB, 0xF5F0FF, 0xF5A9CF, 0x32274F, 0x7A66AB],
    ember: [0xFFC188, 0xE07B45, 0xFFE7C7, 0xEE5E4D, 0x4A1D14, 0xA5482A],
    midnight: [0x3A4566, 0x222A42, 0x5E6C96, 0x8A5C8E, 0xF4F0C8, 0xAEB9DA],
    slime: [0xA6E36A, 0x62A83A, 0xDDF8B8, 0xF2C14B, 0x1E3A12, 0x4A7F2B],
    mono: [0xF2F2F2, 0x8C8C8C, 0xFFFFFF, 0xCFCFCF, 0x151515, 0x5C5C5C],
};

const GLOWS = {blue: 0x9CCBFF, mint: 0x9FF0D2, lavender: 0xC8B6FF, pink: 0xFFB3D1, gold: 0xFFD98A,
    coral: 0xFFA491, lime: 0xCDF58A, cyan: 0x8DEBF5, white: 0xF4F7FF, violet: 0xA58BFF};

// [rows, x, y above/below the hat line (the last row touches top + dy)]; colours below
const HATS = {
    crown: {rows: ['Y...YY...Y', 'YY.YYYY.YY', 'YYYYYYYYYY', 'YrYYbbYYrY', 'yyyyyyyyyy'], dy: 2},
    wizard: {rows: ['......vv....', '.....vvv....', '....vvYv....', '....vvvvv...', '...vvYvvv...', 'uuuuuuuuuuuu'], dy: 2},
    party: {rows: ['.....YY.....', '.....pp.....', '....ptpp....', '....pppt....', '...pptppp...', '...tppppt...'], dy: 2},
    santa: {rows: ['......rrrr..', '....rrrrrrr.', '...rrrrrr.ww', '..rrrrrrrrww', '.wwwwwwwwww.', '.wwwwwwwwww.'], dy: 3},
    beanie: {rows: ['.....ww.....', '...tttttt...', '..tTtTtTtT..', '..tTtTtTtT..', '.gggggggggg.'], dy: 3},
    tophat: {rows: ['..kkkkkkkk..', '..kkkkkkkk..', '..kkkkkkkk..', '..rrrrrrrr..', 'kkkkkkkkkkkk'], dy: 2},
    flower: {rows: ['.pp.....', 'ppYpp...', '.pYp.e..', '..p.ee..'], dy: 2, dx: 3},
    bow: {rows: ['rr...rr', 'rrrRrrr', 'rrrRrrr', 'rr...rr'], dy: 2, dx: 3},
    halo: {rows: ['..YYYYYY..', '.Y......Y.', '..yyyyyy..'], dy: -1},
    horns: {rows: ['r..........r', 'rr........rr', '.rr......rr.', '..rr....rr..'], dy: 2},
    cap: {rows: ['....bbbbbb....', '...bbbbbbbb...', '..bbbbwwbbbb..', 'BBBBBBBBBBBB..'], dy: 2, dx: -1},
    pumpkin: {rows: ['.....ee.....', '...ooeeoo...', '..oOooooOo..', '..oOooooOo..', '...oooooo...'], dy: 2},
    ushanka: {rows: ['....hhhhhhhh....', '...hhhhhhhhhh...', '..ffffffffffff..', '..fFfFfRRfFfFf..', '.ffffffffffffff.', '.ff..........ff.', '.fF..........Ff.', '.ff..........ff.', '..f..........f..'], dy: 7},
    earmuffs: {rows: ['.....rrrrrrrr.....', '...rr........rr...', '..r............r..', '..r............r..', '.ww............ww.', 'wgww..........wwgw', 'wggw..........wggw', '.ww............ww.'], dy: 8},
    antlers: {rows: ['h..h......h..h', 'h..h......h..h', 'hhhh......hhhh', '..hh......hh..', '...hh....hh...'], dy: 2},
    elf: {rows: ['..YY........', '..eeee......', '...eeeee....', '...eeeeee...', '..eeeeeeee..', '.rwrwrwrwrw.', '.wrwrwrwrwr.'], dy: 3},
    tree: {rows: ['.....YY.....', '.....ee.....', '....eree....', '...eeeeYe...', '....eeee....', '...ebeeee...', '..eeeereeee.', '.....hh.....'], dy: 2},
};
const PAINT = {Y: 0xFFD75E, y: 0xD9A534, r: 0xE5484D, R: 0xA82C35, b: 0x4C86F0, B: 0x2F5CB8, v: 0x6B4FD8, u: 0x4A35A0, p: 0xFF7FB2, t: 0x3CC7B4, T: 0x2BA394,
    w: 0xFFFFFF, g: 0xE9F3F2, k: 0x474C60, e: 0x58A845, o: 0xF28A2E, O: 0xC9661A, G: 0x9AA4B2, a: 0x20242E, A: 0x59657C, n: 0x5B3A28, c: 0xCFEFFF, m: 0xA9D8EF, M: 0x74AFCF,
    h: 0x8A5A3B, f: 0xC9A27E, F: 0xAD8560};

// placed relative to the body (column, row inside the 16-pixel body)
const FACES = {
    glasses: {rows: ['AAAAA..AAAAA', 'A...AAAA...A', 'A...A..A...A', 'A...A..A...A', 'AAAAA..AAAAA'], x: 2, y: 6},
    shades: {rows: ['aaaaaaaaaaaa', '.aAaaaaAaaa.', '.aaaa..aaaa.', '..aa....aa..'], x: 2, y: 7},
    monocle: {rows: ['.YYYY', 'Y....Y', 'Y....Y', 'Y....Y', '.YYYY', '.....y', '.....y', '....y'], x: 8, y: 6},
    mustache: {rows: ['.nnn.nnn.', 'nnnnnnnnn', 'n..n.n..n'], x: 3, y: 10},
    mask: {rows: ['MmmmmmmmM', 'mmmmmmmmm', 'mMMMMMMMm', '.mmmmmmm.'], x: 3, y: 10},
};
const NECKS = {
    scarf: {rows: ['rrrrrrrrrrrrrr', 'RrRrRrRrRrRrRr', '.........rrr..', '.........RrR..'], x: 1, y: 12},
    bowtie: {rows: ['bb..bb', 'bbBBbb', 'bb..bb'], x: 5, y: 12},
    medal: {rows: ['b....b', '.b..b.', '..YY..', '..YY..'], x: 5, y: 12},
    bell: {rows: ['rrrrrrrrrrrrrr', '......YY......', '.....YYYY.....', '......yy......'], x: 1, y: 12},
    knitted: {rows: ['bbwwbbwwbbwwbb', 'bbwwbbwwbbwwbb', '..bww.........', '..bww.........', '..w.w.........'], x: 1, y: 12},
    lights: {rows: ['Ge..........eG', '.rGe......eGb.', '...YGeeeeGp...', '.....t..r.....'], x: 1, y: 11},
};

const EYES = [4, 10], EYE_Y = 7, STAR = 0xE8A013;

// ---------- canvas ----------
function canvas(w = N, h = N) {
    return {w, h, data: new Uint8Array(w * h * 4)};
}

function put(c, x, y, rgb, alpha = 255) {
    if (x < 0 || y < 0 || x >= c.w || y >= c.h)
        return;
    const i = (y * c.w + x) * 4;
    c.data[i] = rgb >> 16;
    c.data[i + 1] = rgb >> 8 & 255;
    c.data[i + 2] = rgb & 255;
    c.data[i + 3] = alpha;
}

// inside: paint only over what is already drawn (a scarf does not stick out of a narrow body)
function stamp(c, rows, x0, y0, paint, inside = false) {
    rows.forEach((row, y) => [...row].forEach((ch, x) => {
        if (ch !== '.' && paint[ch] !== undefined && (!inside || c.data[((y0 + y) * c.w + x0 + x) * 4 + 3]))
            put(c, x0 + x, y0 + y, paint[ch]);
    }));
}

// ---------- the face ----------
// state of the eyes (what he does) x style of the eyes (how he looks)
function drawEyes(px, state, style, dx, white) {
    EYES.forEach((ex, i) => {
        const x = ex + dx, y = EYE_Y, left = i === 0;
        const dots = (...list) => list.forEach(([a, b]) => px(x + a, y + b));
        if (state === 'line')
            return dots([0, 2], [1, 2]);
        if (state === 'mid')
            return dots([0, 1], [1, 1]);
        if (state === 'happy')
            return left ? dots([-1, 2], [0, 1], [1, 1], [1, 2]) : dots([0, 2], [0, 1], [1, 1], [2, 2]);
        if (state === 'dizzy')
            return dots([0, 0], [1, 1], [0, 2]);
        if (state === 'half')
            return dots([0, 1], [1, 1], [0, 2], [1, 2]);
        switch (style) {
        case 'big': {
            const a = left ? -1 : 0;
            for (let yy = -1; yy < 3; yy++)
                dots([a, yy], [a + 1, yy], [a + 2, yy]);
            px(x + a, y - 1, white);
            px(x + a + 1, y - 1, white);
            px(x + a, y, white);
            px(x + a + 2, y + 2, white);
            return;
        }
        case 'dot':
            return dots([0, 1], [1, 1], [0, 2], [1, 2]);
        case 'star': {
            const a = left ? -1 : 0;
            [[1, 0], [0, 1], [2, 1], [1, 2]].forEach(([i2, j]) => px(x + a + i2, y + j, STAR));
            px(x + a + 1, y + 1, white);
            return;
        }
        case 'sleepy':
            return dots([-1, 1], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2]);
        case 'cool':
            return left ? dots([-1, -1], [0, 0], [1, 0], [2, 1], [0, 1], [1, 1], [0, 2], [1, 2])
                : dots([2, -1], [1, 0], [0, 0], [-1, 1], [0, 1], [1, 1], [0, 2], [1, 2]);
        default:
            dots([0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]);
            px(x, y, white);
        }
    });
}

function drawMouth(px, kind, eye, mouth, cheek) {
    const x = 7, y = 10, at = (a, b, c) => px(x + a, y + b, c);
    switch (kind) {
    case 'smile': at(0, 0, mouth); at(1, 0, mouth); break;
    case 'dot': at(0, 1, mouth); break;
    case 'happy': at(0, 0, mouth); at(1, 0, mouth); at(0, 1, cheek); at(1, 1, cheek); break;
    case 'open': [0, 1].forEach(b => { at(0, b, eye); at(1, b, eye); }); break;
    case 'yawn': [0, 1, 2].forEach(b => { at(0, b, eye); at(1, b, eye); }); break;
    case 'wavy': at(-1, 0, mouth); at(0, 1, mouth); at(1, 0, mouth); at(2, 1, mouth); break;
    }
}

// what each frame looks like: [eyes, mouth, glance]
export const FRAMES = {
    idle: ['open', 'smile', 0], blink: ['mid', 'smile', 0], look_l: ['open', 'smile', -1], look_r: ['open', 'smile', 1],
    sleepy: ['half', 'dot', 0], sleep: ['line', 'dot', 0], happy: ['happy', 'happy', 0], boo: ['open', 'open', 0],
    dizzy: ['dizzy', 'wavy', 0], shh: ['open', 'dot', 0], yawn: ['mid', 'yawn', 0], stretch: ['open', 'smile', 0], squash: ['open', 'smile', 0],
};

export const TURNS = 12; // frames of one turn around himself: 'turn0' (facing you) ... 'turn11'

// body size, and how far the face and the things on the head move with it (the feet stay on the ground)
const SQUEEZE = {stretch: {w: 14, h: 17, face: -1, top: -1}, squash: {w: 18, h: 14, face: 1, top: 2}};

// the whole pet in one frame; look: {skin, shape, eyes, hat, face, neck}; extra: {headphones}
export function petSprite(look, frame = 'idle', extra = {}) {
    const shape = SHAPES[look.shape] ?? SHAPES.ghost;
    const [B, S, H, P, E, M] = SKINS[look.skin] ?? SKINS.classic;
    const squeeze = SQUEEZE[frame], up = squeeze?.top ?? 0, turn = /^turn(\d+)$/.exec(frame);
    let c = canvas();
    stamp(c, shape.rows, OX, OY + 16 - shape.rows.length, {B, S, H, I: P});
    if (squeeze)
        c = rescale(c, squeeze.w, squeeze.h);

    // the face is a layer of its own: it slides around the round body when he turns
    const front = canvas(), dy = squeeze?.face ?? 0;
    const [eyes, mouth, dx] = FRAMES[frame] ?? FRAMES.idle;
    const px = (x, y, rgb = E) => put(front, OX + x, OY + y + dy, rgb);
    for (const x of [2, 12]) {
        px(x, 10, P);
        px(x + 1, 10, P);
    }
    drawEyes(px, eyes, look.eyes, dx, look.skin === 'midnight' ? 0x8F8A55 : 0xFFFFFF);
    drawMouth(px, mouth, E, M, P);
    const face = FACES[look.face];
    const wear = () => face && stamp(front, face.rows, OX + face.x, OY + face.y + dy, PAINT);
    const neck = NECKS[look.neck];
    if (turn) {
        wear();
        lay(c, around(front, Number(turn[1]) / TURNS * 2 * Math.PI));
        if (neck)
            stamp(c, neck.rows, OX + neck.x, OY + neck.y, PAINT, true);
    } else {
        lay(c, front);
        if (neck)
            stamp(c, neck.rows, OX + neck.x, OY + neck.y, PAINT, true);
        front.data.fill(0);
        wear();
        lay(c, front);
    }
    if (extra.headphones)
        stamp(c, HEADPHONES, 0, 2 + up, {K: 0x39404F, L: 0x8C97B0, C: 0x39404F, R: 0xFF8FAB, Q: 0xFFC7D6});
    const hat = HATS[look.hat];
    if (hat) {
        const w = Math.max(...hat.rows.map(r => r.length));
        stamp(c, hat.rows, Math.round((N - w) / 2) + (hat.dx ?? 0), Math.max(0, shape.top + hat.dy - hat.rows.length + up), PAINT);
    }
    return c;
}

function lay(c, layer) {
    for (let i = 0; i < layer.data.length; i += 4) {
        if (layer.data[i + 3])
            c.data.set(layer.data.subarray(i, i + 4), i);
    }
}

// a layer painted on a round body that has turned by this angle; what is behind is not seen
function around(src, angle) {
    const c = canvas(), mid = (N - 1) / 2, r = 8;
    for (let x = OX + 1; x < OX + 15; x++) {
        let a = Math.asin((x - mid) / r) - angle;
        a = Math.atan2(Math.sin(a), Math.cos(a));
        if (Math.abs(a) >= Math.PI / 2)
            continue;
        const from = Math.round(mid + r * Math.sin(a));
        for (let y = 0; y < N; y++)
            c.data.set(src.data.subarray((y * N + from) * 4, (y * N + from) * 4 + 4), (y * N + x) * 4);
    }
    return c;
}

// the 16x16 body squeezed to w x h, feet stay on the ground
function rescale(src, w, h) {
    const c = canvas(), x0 = OX + (16 - w) / 2, y0 = OY + 16 - h;
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
            const sx = OX + Math.floor((x - x0 + 0.4999) * 16 / w), sy = OY + Math.floor((y - y0 + 0.5) * 16 / h);
            if (sx >= 0 && sy >= 0 && sx < N && sy < N)
                c.data.set(src.data.subarray((sy * N + sx) * 4, (sy * N + sx) * 4 + 4), (y * N + x) * 4);
        }
    }
    return c;
}

const HEADPHONES = ['........KKKKKKKK........', '......KKLLLLLLLLKK......', '.....KLK........KLK.....', '....KLK..........KLK....', '...KLK............KLK...', '...KK..............KK...',
    '..CCCC............CCCC..', '.CQRRC............CRRQC.', '.CRRRC............CRRRC.', '.CRRRC............CRRRC.', '.CRRRC............CRRRC.', '..CCCC............CCCC..'];

// ---------- soft light: the blurred outline ----------
function blurAlpha(a, w, h, sigma) {
    const r = Math.ceil(sigma * 3), k = [];
    for (let i = -r; i <= r; i++)
        k.push(Math.exp(-i * i / (2 * sigma * sigma)));
    const sum = k.reduce((x, y) => x + y, 0);
    const pass = (src, dx, dy) => {
        const out = new Float32Array(w * h);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                let v = 0;
                for (let i = -r; i <= r; i++) {
                    const xx = x + i * dx, yy = y + i * dy;
                    if (xx >= 0 && yy >= 0 && xx < w && yy < h)
                        v += src[yy * w + xx] * k[i + r];
                }
                out[y * w + x] = v / sum;
            }
        }
        return out;
    };
    return pass(pass(a, 1, 0), 0, 1);
}

// soften: fade out towards the border, for shapes that touch it
function halo(src, rgb, sigma, strength, soften = false) {
    const a = new Float32Array(src.w * src.h);
    for (let i = 0; i < a.length; i++)
        a[i] = src.data[i * 4 + 3];
    const b = blurAlpha(a, src.w, src.h, sigma), c = canvas(src.w, src.h);
    const edge = (x, y) => Math.min(x, y, src.w - 1 - x, src.h - 1 - y);
    for (let i = 0; i < b.length; i++) {
        const fade = soften ? Math.min(1, edge(i % src.w, Math.floor(i / src.w)) / 2) : 1;
        const v = b[i] * strength * fade;
        put(c, i % src.w, Math.floor(i / src.w), rgb, v < 4 ? 0 : Math.round(v));
    }
    return c;
}

export function glowSprite(shape, glow) {
    return halo(petSprite({shape}, 'idle'), GLOWS[glow] ?? GLOWS.blue, 2.2, 0.75, shape === 'bunny');
}

// ---------- flames: size shows what is left ----------
const FLAME = {
    full: ['...O...', '...O...', '..OMO..', '..OMO.O', '.OMMMOO', '.OMCMO.', 'OMMCCMO', 'OMCCCMO', 'OMMCMMO', '.OOOOO.'],
    mid: ['...O...', '..OMO..', '..OMMO.', '.OMCMO.', 'OMMCCMO', 'OMCCCMO', 'OMMCMMO', '.OOOOO.'],
    low: ['...O...', '..OMO..', '.OMCMO.', '.OMCMO.', '..OOO..'],
    out: ['..G....', '...G...', '..G.G..', '...G...', '..GGG..', '.GHHHG.'],
};
const FLAME_PAINT = {claude: [0xE8833A, 0xFFA15C, 0xFFE0B8], codex: [0x6FA8FF, 0xB8D6FF, 0xFFFFFF], battery: [0x3FB765, 0x7FE39B, 0xE4FFE9],
    cpu: [0xE5526A, 0xFF8B9A, 0xFFE1E5], memory: [0x8E6BEA, 0xB9A0FF, 0xEFE8FF], disk: [0xD9A534, 0xFFD75E, 0xFFF6D6]};

export function flameSprite(kind, level) {
    const c = canvas(7, 10), rows = FLAME[level] ?? FLAME.out, [O, M, C] = FLAME_PAINT[kind] ?? FLAME_PAINT.codex;
    stamp(c, rows, 0, 10 - rows.length, {O, M, C, G: 0x8A93A0, H: 0xB5BCC6});
    return c;
}

export function flameGlow(kind) {
    const c = canvas(11, 14);
    stamp(c, FLAME.full, 2, 2, {O: 0, M: 0, C: 0});
    return halo(c, (FLAME_PAINT[kind] ?? FLAME_PAINT.codex)[0], 1.6, 0.7);
}

// ---------- small things ----------
export function icon(name) {
    const rows = {clock: ['.WWW.', 'WWEWW', 'WWEEW', 'WWWWW', '.WWW.'], zzz: ['ZZZZ.', '..Z..', '.Z...', 'ZZZZ.', '.....']}[name];
    const c = canvas(5, 5);
    stamp(c, rows, 0, 0, {W: 0xFFFFFF, E: 0x2B3440, Z: 0x8FA3B8});
    return c;
}

export function glowColor(glow) {
    return GLOWS[glow] ?? GLOWS.blue;
}

// speech bubbles in the colours of the skin
export function bubbleColors(skin) {
    const [B, S, H, , E, M] = SKINS[skin] ?? SKINS.classic;
    const hex = v => `#${v.toString(16).padStart(6, '0')}`;
    return {bg: hex(B), border: hex(S), hover: hex(skin === 'midnight' ? S : H), text: hex(E), dim: hex(M)};
}

export const SHAPE_NAMES = Object.keys(SHAPES), SKIN_NAMES = Object.keys(SKINS), GLOW_NAMES = Object.keys(GLOWS),
    HAT_NAMES = Object.keys(HATS), FACE_NAMES = Object.keys(FACES), NECK_NAMES = Object.keys(NECKS), FLAME_NAMES = Object.keys(FLAME_PAINT);
