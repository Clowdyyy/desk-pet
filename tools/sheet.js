// Draw contact sheets of the pet's looks: gjs -m tools/sheet.js <out dir>
import GLib from 'gi://GLib';
import GdkPixbuf from 'gi://GdkPixbuf';
import * as S from '../extension/desk-pet@clowdy/sprites.js';
import {OPACITY} from '../extension/desk-pet@clowdy/options.js';

const base = {skin: 'classic', shape: 'ghost', eyes: 'classic', hat: 'none', face: 'none', neck: 'none', glow: 'blue'};

export function tile(look, frame = 'idle', extra = {}) {
    const g = S.glowSprite(look.shape, look.glow), p = S.petSprite(look, frame, extra), out = new Uint8Array(g.data);
    const over = (src, k) => {
        for (let i = 0; i < out.length; i += 4) {
            const a = src[i + 3] / 255 * k, b = out[i + 3] / 255, t = a + b * (1 - a);
            for (let c = 0; c < 3; c++)
                out[i + c] = t ? Math.round((src[i + c] * a + out[i + c] * b * (1 - a)) / t) : 0;
            out[i + 3] = Math.round(t * 255);
        }
    };
    over(p.data, OPACITY.normal + 0.1);
    return {w: S.N, h: S.N, data: out};
}

function pixbuf(s) {
    return GdkPixbuf.Pixbuf.new_from_bytes(new GLib.Bytes(s.data), GdkPixbuf.Colorspace.RGB, true, 8, s.w, s.h, s.w * 4);
}

export function sheet(path, looks, cols, scale = 5, bg = 0x1B1E2BFF) {
    const rows = Math.ceil(looks.length / cols), cell = S.N * scale;
    const out = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, true, 8, cols * cell, rows * cell);
    out.fill(bg);
    looks.forEach(([look, frame, extra], i) => {
        const x = i % cols * cell, y = Math.floor(i / cols) * cell;
        pixbuf(tile({...base, ...look}, frame, extra)).composite(out, x, y, cell, cell, x, y, scale, scale, GdkPixbuf.InterpType.NEAREST, 255);
    });
    out.savev(path, 'png', [], []);
}

const dir = ARGV[0];
if (dir) {
    GLib.mkdir_with_parents(dir, 0o755);
    const all = [
        ...S.SHAPE_NAMES.map(shape => [{shape}]), ...['big', 'dot', 'star', 'sleepy', 'cool'].map(eyes => [{eyes}]),
        ...S.SKIN_NAMES.map((skin, i) => [{skin, glow: S.GLOW_NAMES[i]}]),
        ...S.HAT_NAMES.map(hat => [{hat}]), ...S.FACE_NAMES.map(face => [{face}]), ...S.NECK_NAMES.map(neck => [{neck}]),
        ...Object.keys(S.FRAMES).map(f => [{}, f]), [{}, 'happy', {headphones: true}], [{hat: 'santa'}, 'idle', {headphones: true}],
        ...['cat', 'bunny', 'drop', 'jelly'].flatMap(shape => ['crown', 'santa', 'halo'].map(hat => [{shape, hat, neck: 'scarf'}])),
    ];
    sheet(`${dir}/all.png`, all, 10);
}
