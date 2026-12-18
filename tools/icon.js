// The icon of the app is the pet himself, pixel for pixel, with a dark outline: gjs -m tools/icon.js data/icon.svg
import GLib from 'gi://GLib';
import {N, petSprite} from '../extension/desk-pet@clowdy/sprites.js';

const OUTLINE = '#2b3054';
const p = petSprite({skin: 'classic', shape: 'ghost', eyes: 'classic', hat: 'none', face: 'none', neck: 'none'}, 'idle');
const body = [];
for (let i = 0; i < p.w * p.h; i++) {
    if (p.data[i * 4 + 3])
        body.push([i % p.w, Math.floor(i / p.w), `#${[0, 1, 2].map(k => p.data[i * 4 + k].toString(16).padStart(2, '0')).join('')}`]);
}
const span = k => [Math.min(...body.map(b => b[k])), Math.max(...body.map(b => b[k]))];
const [dx, dy] = [0, 1].map(k => Math.floor((N - span(k)[1] - span(k)[0]) / 2)); // into the middle of the same 24x24 grid
const cells = new Map(body.map(([x, y, c]) => [`${x + dx},${y + dy}`, c])), all = new Map(cells);
for (const key of cells.keys()) {
    const [x, y] = key.split(',').map(Number);
    for (const near of [`${x + 1},${y}`, `${x - 1},${y}`, `${x},${y + 1}`, `${x},${y - 1}`]) {
        if (!cells.has(near))
            all.set(near, OUTLINE);
    }
}
const rows = [];
for (let y = 0; y < N; y++) {
    for (let x = 0; x < N;) { // pixels of one colour in a row become one rectangle
        const c = all.get(`${x},${y}`);
        let n = 1;
        while (x + n < N && all.get(`${x + n},${y}`) === c)
            n++;
        if (c)
            rows.push(`<rect x="${x}" y="${y}" width="${n}" height="1" fill="${c}"/>`);
        x += n;
    }
}
GLib.file_set_contents(ARGV[0], `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 ${N} ${N}" shape-rendering="crispEdges">\n${rows.join('\n')}\n</svg>\n`);
