// The icon of the app: the pet himself, laughing under the night sky, pixel for pixel.
//   gjs -m tools/icon.js data/icon.svg && (cd app && npx tauri icon ../data/icon.svg -o /tmp/icons)
import GLib from 'gi://GLib';
import {N, petSprite} from '../extension/desk-pet@clowdy/sprites.js';

const BODY = '#d6e1ec', EYE = '#2b3440', CHEEK = '#f4afc0', TONGUE = '#f27f9d', OUTLINE = '#2b3054';
const SKY = ['#2a2f5e', '#343a73', '#414789', '#5258a0'], CORNER = [4, 2, 1, 1];
const STARS = {'#ffd98a': [[3, 4], [2, 5], [4, 5], [3, 6]], '#ffffff': [[3, 5], [20, 3], [22, 14]], '#9ccbff': [[18, 1], [7, 2], [1, 12]], '#ffb3d1': [[21, 8]]};
// places inside the 16-pixel body
const FACE = [[EYE, [[3, 8], [4, 7], [5, 8], [10, 8], [11, 7], [12, 8]]], [CHEEK, [[1, 10], [2, 10], [13, 10], [14, 10]]],
    [EYE, [[6, 10], [7, 10], [8, 10], [9, 10], [6, 11], [9, 11], [7, 12], [8, 12]]], [TONGUE, [[7, 11], [8, 11]]]];

const pet = new Map(), all = new Map();
const p = petSprite({skin: 'classic', shape: 'ghost', eyes: 'classic', hat: 'none', face: 'none', neck: 'none'}, 'idle');
for (let i = 0; i < N * N; i++) {
    if (p.data[i * 4 + 3])
        pet.set(`${i % N},${Math.floor(i / N)}`, `#${[0, 1, 2].map(k => p.data[i * 4 + k].toString(16).padStart(2, '0')).join('')}`);
}
for (let y = 6; y < 13; y++) { // his everyday face goes, the laughing one comes
    for (let x = 2; x < 14; x++)
        pet.set(`${x + 4},${y + 4}`, BODY);
}
FACE.forEach(([c, dots]) => dots.forEach(([x, y]) => pet.set(`${x + 4},${y + 4}`, c)));

for (let y = 0; y < N; y++) {
    const cut = CORNER[Math.min(y, N - 1 - y)] ?? 0;
    for (let x = cut; x < N - cut; x++)
        all.set(`${x},${y}`, SKY[Math.floor(y / 6)]);
}
for (const [c, dots] of Object.entries(STARS))
    dots.forEach(([x, y]) => all.set(`${x},${y}`, c));
for (const key of pet.keys()) {
    const [x, y] = key.split(',').map(Number);
    for (const near of [`${x + 1},${y}`, `${x - 1},${y}`, `${x},${y + 1}`, `${x},${y - 1}`])
        all.set(near, OUTLINE);
}
pet.forEach((c, key) => all.set(key, c));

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
