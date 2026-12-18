// The picture on top of the README: gjs -m tools/hero.js <out.png>
import GdkPixbuf from 'gi://GdkPixbuf';
import GLib from 'gi://GLib';
import {petSprite, glowSprite, flameSprite, flameGlow} from '../extension/desk-pet@clowdy/sprites.js';

const W = 1280, H = 420, px = new Uint8Array(W * H * 4);
const mix = (a, b, t) => Math.round(a + (b - a) * t);
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
        const t = Math.floor(y / 12) * 12 / H, i = (y * W + x) * 4;
        px.set([mix(0x23, 0x14, t), mix(0x28, 0x16, t), mix(0x48, 0x26, t), 255], i);
    }
}
function put(s, x, y, scale, k = 1) {
    for (let sy = 0; sy < s.h * scale; sy++) {
        for (let sx = 0; sx < s.w * scale; sx++) {
            const X = Math.round(x + sx), Y = Math.round(y + sy);
            if (X < 0 || Y < 0 || X >= W || Y >= H)
                continue;
            const f = (Math.floor(sy / scale) * s.w + Math.floor(sx / scale)) * 4, i = (Y * W + X) * 4, a = s.data[f + 3] / 255 * k;
            for (let c = 0; c < 3; c++)
                px[i + c] = mix(px[i + c], s.data[f + c], a);
        }
    }
}
const dot = (x, y, size, rgb, a) => put({w: 1, h: 1, data: [...rgb, a]}, x, y, size);
const base = {skin: 'classic', shape: 'ghost', eyes: 'classic', hat: 'none', face: 'none', neck: 'none'};
function pet(look, glow, frame, cx, cy, scale, k = 1) {
    const l = {...base, ...look}, g = glowSprite(l.shape, glow), p = petSprite(l, frame);
    put(g, cx - g.w * scale / 2, cy - g.h * scale / 2, scale, k);
    put(p, cx - p.w * scale / 2, cy - p.h * scale / 2, scale, 0.93 * k);
}
function flame(kind, level, cx, cy, scale) {
    const g = flameGlow(kind), f = flameSprite(kind, level);
    put(g, cx - g.w * scale / 2, cy - g.h * scale / 2, scale);
    put(f, cx - f.w * scale / 2, cy - f.h * scale / 2, scale);
}

for (let i = 0; i < 90; i++)
    dot(Math.floor(random() * W / 4) * 4, Math.floor(random() * H / 4) * 4, random() < 0.2 ? 8 : 4, [190, 205, 255], Math.round(25 + random() * 90));
pet({shape: 'cat', skin: 'midnight', neck: 'bell'}, 'gold', 'look_r', 130, 250, 6);
pet({shape: 'bunny', skin: 'rose'}, 'pink', 'happy', 310, 170, 5);
pet({hat: 'wizard', skin: 'lilac'}, 'lavender', 'idle', 440, 300, 5);
pet({}, 'blue', 'idle', 640, 205, 13);
flame('claude', 'full', 480, 190, 6);
flame('codex', 'mid', 800, 200, 6);
pet({shape: 'jelly', skin: 'sky'}, 'cyan', 'boo', 850, 310, 5);
pet({hat: 'crown', skin: 'cream', face: 'shades'}, 'gold', 'idle', 970, 165, 5);
pet({shape: 'drop', skin: 'slime', hat: 'party'}, 'lime', 'happy', 1150, 255, 6);

GdkPixbuf.Pixbuf.new_from_bytes(new GLib.Bytes(px), GdkPixbuf.Colorspace.RGB, true, 8, W, H, W * 4).savev(ARGV[0], 'png', [], []);
