// The pet's own sprites on the page's canvases, and one animation loop per canvas.
import {petSprite} from '../pet/sprites.js';

export const BASE = {skin: 'classic', shape: 'ghost', eyes: 'classic', hat: 'none', face: 'none', neck: 'none'};

const still = matchMedia('(prefers-reduced-motion: reduce)');

const image = raw => new ImageData(new Uint8ClampedArray(raw.data), raw.w, raw.h);

// a raw picture from sprites.js ({w, h, data}) as the whole of a canvas
export function put(canvas, raw) {
    canvas.width = raw.w;
    canvas.height = raw.h;
    canvas.getContext('2d').putImageData(image(raw), 0, 0);
}

export function paint(canvas, look = {}, frame = 'idle', extra = {}) {
    put(canvas, petSprite({...BASE, ...look}, frame, extra));
}

// the pet as an image to drawImage() into a bigger picture
export function sprite(look = {}, frame = 'idle', extra = {}) {
    const raw = petSprite({...BASE, ...look}, frame, extra);
    const c = typeof OffscreenCanvas === 'function'
        ? new OffscreenCanvas(raw.w, raw.h)
        : Object.assign(document.createElement('canvas'), {width: raw.w, height: raw.h});
    c.getContext('2d').putImageData(image(raw), 0, 0);
    return c;
}

// fn(g, t) draws one frame, t in ms; it runs only while the canvas is on screen and the tab is visible,
// and with reduced motion only once, at t = 0
export function loop(canvas, fn) {
    const g = canvas.getContext('2d');
    const draw = t => {
        g.imageSmoothingEnabled = false;
        g.clearRect(0, 0, canvas.width, canvas.height);
        fn(g, t);
    };
    draw(0);
    if (still.matches) {
        // words in the pictures are in Tiny5: the one still frame is drawn again once it is there
        document.fonts?.ready.then(() => draw(0));
        return;
    }
    let seen = false, id = 0, origin = null;
    const tick = now => {
        id = 0;
        origin ??= now;
        draw(now - origin);
        run();
    };
    const run = () => {
        if (seen && !document.hidden && !id)
            id = requestAnimationFrame(tick);
    };
    const pause = () => {
        cancelAnimationFrame(id);
        id = 0;
    };
    new IntersectionObserver(entries => {
        seen = entries[entries.length - 1].isIntersecting;
        seen ? run() : pause();
    }).observe(canvas);
    document.addEventListener('visibilitychange', () => document.hidden ? pause() : run());
}
