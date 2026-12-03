import { describe, expect, it } from 'vitest';
import { composite, contrastRatio, isGlyph, worstRatio } from './contrast-lib.mjs';

const image = pixels => ({ data: Buffer.from(pixels.flat()), width: pixels.length, height: 1, channels: 3 });
const MAGENTA = [255, 0, 255];
const BLACK = [0, 0, 0];

describe('contrast', () => {
    it('is the WCAG ratio: 21 between black and white, 1 between a color and itself', () => {
        expect(contrastRatio(BLACK, [255, 255, 255])).toBeCloseTo(21, 5);
        expect(contrastRatio([90, 90, 90], [90, 90, 90])).toBe(1);
        // The meta gray on the page's background.
        expect(contrastRatio([148, 163, 184], [7, 11, 16])).toBeCloseTo(7.7, 1);
    });

    it('blends a translucent text color with what is under it', () => {
        expect(composite([255, 255, 255, 0.5], BLACK)).toEqual([127.5, 127.5, 127.5]);
    });

    it('reads the glyph pixels from the magenta capture, over dark and light grounds', () => {
        expect(isGlyph(255, 0, 255)).toBe(true);
        expect(isGlyph(205, 40, 215)).toBe(true);
        expect(isGlyph(7, 11, 16)).toBe(false);
        expect(isGlyph(203, 213, 225)).toBe(false);
    });

    it('takes the worst pixel behind the glyphs, and ignores what no glyph covers', () => {
        // Four pixels: two under glyphs (dark, mid gray), one white with no glyph on it.
        const mask = image([MAGENTA, MAGENTA, BLACK, BLACK]);
        const behind = image([BLACK, [60, 60, 60], [255, 255, 255], BLACK]);
        const bare = image([BLACK, [90, 90, 90], [255, 255, 255], BLACK]);
        const result = worstRatio({ rects: [{ x: 0, y: 0, width: 4, height: 1 }], color: [255, 255, 255, 1] }, behind, bare, mask);

        expect(result.pixels).toBe(2);
        expect(result.ratio).toBeCloseTo(contrastRatio([255, 255, 255], [60, 60, 60]), 5);
        expect(result.bareRatio).toBeCloseTo(contrastRatio([255, 255, 255], [90, 90, 90]), 5);
    });

    it('answers null for text that cannot be seen', () => {
        const dark = image([BLACK]);
        expect(worstRatio({ rects: [{ x: 0, y: 0, width: 1, height: 1 }], color: [255, 255, 255, 1] }, dark, dark, dark)).toBeNull();
    });
});
