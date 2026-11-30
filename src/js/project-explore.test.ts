import { describe, expect, it } from 'vitest';
import { easeInOut, exploreDistance } from './project-explore.ts';

// The share of the viewport's width a flat screen covers at distance d, for a vertical fov and aspect.
const widthShare = (width: number, d: number, fovDeg: number, aspect: number) =>
    width / (2 * d * Math.tan((fovDeg * Math.PI) / 360) * aspect);
const heightShare = (height: number, d: number, fovDeg: number) =>
    height / (2 * d * Math.tan((fovDeg * Math.PI) / 360));

describe('exploreDistance', () => {
    it('puts the screen at the fill share of the window on its limiting axis', () => {
        // A 1.67:1 screen in a 16:9 window: the height is what fills first.
        const d = exploreDistance(1, 0.6, 75, 16 / 9, 0.9);
        expect(Math.max(widthShare(1, d, 75, 16 / 9), heightShare(0.6, d, 75))).toBeCloseTo(0.9, 10);
        expect(heightShare(0.6, d, 75)).toBeCloseTo(0.9, 10);
        expect(widthShare(1, d, 75, 16 / 9)).toBeLessThan(0.9);
    });

    it('fits the screen in both directions: the width fills first on a tall window', () => {
        const d = exploreDistance(1, 0.5, 75, 0.5, 0.9);
        expect(widthShare(1, d, 75, 0.5)).toBeCloseTo(0.9, 10);
        expect(heightShare(0.5, d, 75)).toBeLessThan(0.9);
    });

    it('is farther for a bigger screen, and nearer for a wider lens', () => {
        expect(exploreDistance(2, 1, 75, 1.6, 0.9)).toBeGreaterThan(exploreDistance(1, 0.5, 75, 1.6, 0.9));
        expect(exploreDistance(1, 0.5, 90, 1.6, 0.9)).toBeLessThan(exploreDistance(1, 0.5, 60, 1.6, 0.9));
    });
});

describe('easeInOut', () => {
    it('starts slow, passes the middle at the middle, and clamps outside 0..1', () => {
        expect(easeInOut(0)).toBe(0);
        expect(easeInOut(0.5)).toBe(0.5);
        expect(easeInOut(1)).toBe(1);
        expect(easeInOut(0.25)).toBeLessThan(0.25);
        expect(easeInOut(-1)).toBe(0);
        expect(easeInOut(2)).toBe(1);
    });
});
