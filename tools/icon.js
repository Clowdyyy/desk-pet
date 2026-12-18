// The icon of the app, from the same pixels as the pet: gjs -m tools/icon.js data/icon.svg
import GLib from 'gi://GLib';
import {petSprite} from '../extension/desk-pet@clowdy/sprites.js';

const p = petSprite({skin: 'classic', shape: 'ghost', eyes: 'classic', hat: 'none', face: 'none', neck: 'none'}, 'idle');
let x0 = p.w, y0 = p.h, x1 = 0, y1 = 0;
for (let i = 0; i < p.w * p.h; i++) {
    if (p.data[i * 4 + 3]) {
        x0 = Math.min(x0, i % p.w);
        x1 = Math.max(x1, i % p.w + 1);
        y0 = Math.min(y0, Math.floor(i / p.w));
        y1 = Math.max(y1, Math.floor(i / p.w) + 1);
    }
}
const px = 5, ox = 64 - (x1 - x0) * px / 2, oy = 64 - (y1 - y0) * px / 2, rows = [];
for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1;) { // pixels of one colour in a row become one rectangle
        const at = a => [...p.data.subarray((y * p.w + a) * 4, (y * p.w + a) * 4 + 4)].join();
        let n = 1;
        while (x + n < x1 && at(x + n) === at(x))
            n++;
        const [r, g, b, a] = at(x).split(',').map(Number);
        if (a)
            rows.push(`<rect x="${ox + (x - x0) * px}" y="${oy + (y - y0) * px}" width="${n * px}" height="${px}" fill="#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}"/>`);
        x += n;
    }
}
GLib.file_set_contents(ARGV[0], `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
<defs>
<linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b4275"/><stop offset="1" stop-color="#1a1d33"/></linearGradient>
<radialGradient id="g"><stop offset="0.45" stop-color="#9ccaff" stop-opacity="0.75"/><stop offset="1" stop-color="#9ccaff" stop-opacity="0"/></radialGradient>
</defs>
<rect x="8" y="8" width="112" height="112" rx="26" fill="url(#b)"/>
<circle cx="64" cy="64" r="56" fill="url(#g)"/>
<g shape-rendering="crispEdges">
${rows.join('\n')}
</g>
</svg>
`);
