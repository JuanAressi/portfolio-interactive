import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSceneTier, PHONE_EXPOSURE } from './scene-tier.ts';

function setViewport(innerWidth: number, innerHeight: number, devicePixelRatio = 1): void {
    vi.stubGlobal('innerWidth', innerWidth);
    vi.stubGlobal('innerHeight', innerHeight);
    vi.stubGlobal('devicePixelRatio', devicePixelRatio);
}

// A desktop with enough cores and memory, so the layout is the only thing that decides the tier.
function setCapableDevice(): void {
    vi.stubGlobal('navigator', { hardwareConcurrency: 8, deviceMemory: 8 });
}

describe('getSceneTier', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it.each([
        ['narrow', 767, 900],
        ['short', 1280, 599],
    ])('uses the low tier on a %s viewport', (_name, width, height) => {
        setCapableDevice();
        setViewport(width, height, 3);

        const tier = getSceneTier();
        expect(tier.tier).toBe('low');
        expect(tier.settings).toMatchObject({ lightmapSize: 1024, maxPixelRatio: 1, antialias: false });
        expect(tier.chair).toBe(true);
        expect(tier.exposure).toBe(PHONE_EXPOSURE);
    });

    it.each([
        [768, 600, 1, 1],
        [1440, 900, 2, 1.5],
    ])('uses the high tier at %i×%i', (width, height, devicePixelRatio, pixelRatio) => {
        setCapableDevice();
        setViewport(width, height, devicePixelRatio);

        const tier = getSceneTier();
        expect(tier.tier).toBe('high');
        expect(tier.settings).toMatchObject({ lightmapSize: 2048, maxPixelRatio: pixelRatio, antialias: true });
        expect(tier.chair).toBe(true);
        expect(tier.exposure).toBe(1);
    });

    it('drops a desktop to the low tier on a software renderer, without the phone exposure', () => {
        setCapableDevice();
        setViewport(1440, 900, 1);

        const software = getSceneTier('Google SwiftShader');
        expect(software.tier).toBe('low');
        expect(software.exposure).toBe(1);
        expect(getSceneTier('ANGLE (NVIDIA)').tier).toBe('high');
    });
});
