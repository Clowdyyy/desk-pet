// Sprites on canvases.
import {petSprite, glowSprite} from './shared/sprites.js';
import {seasonalHat, SIZE_PX, OPACITY, GLOW_OPACITY} from './shared/options.js';

export function paint(canvas, sprite) {
    canvas.width = sprite.w;
    canvas.height = sprite.h;
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(sprite.data), sprite.w, sprite.h), 0, 0);
}

export function lookOf(s) {
    const {skin, shape, eyes, hat, face, neck} = s;
    return {skin, shape, eyes, face, neck, hat: hat === 'auto' ? seasonalHat(new Date()) : hat};
}

// one sprite pixel in CSS pixels, always a whole number of real ones: otherwise some rows come out thicker
export const cellOf = size => Math.max(1, Math.round(SIZE_PX[size] * devicePixelRatio)) / devicePixelRatio;

export function paintPet(body, glow, s, frame) {
    paint(body, petSprite(lookOf(s), frame));
    body.style.opacity = OPACITY[s.opacity];
    if (glow) {
        paint(glow, glowSprite(s.shape, s.tint));
        glow.style.opacity = GLOW_OPACITY / 255;
    }
}
