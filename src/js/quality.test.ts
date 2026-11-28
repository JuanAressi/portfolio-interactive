import { describe, expect, it } from 'vitest';
import {
    createQualityController,
    getInitialTier,
    getTierSettings,
    isSoftwareRenderer,
    percentile,
    type QualitySignals,
} from './quality.ts';

const DESKTOP: QualitySignals = {
    isNativeLayout: false,
    hardwareConcurrency: 12,
    deviceMemory: 8,
    renderer: 'ANGLE (Intel, Mesa Intel(R) Iris(R) Xe Graphics (ADL GT2), OpenGL ES 3.2)',
};

describe('getInitialTier', () => {
    it('is high on a desktop with cores, memory and a GPU', () => {
        expect(getInitialTier(DESKTOP)).toBe('high');
    });

    it.each([
        ['a phone layout', { isNativeLayout: true }],
        ['4 cores', { hardwareConcurrency: 4 }],
        ['2 cores', { hardwareConcurrency: 2 }],
        ['4 GB of memory', { deviceMemory: 4 }],
        ['2 GB of memory', { deviceMemory: 2 }],
        ['SwiftShader', { renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)' }],
        ['llvmpipe', { renderer: 'llvmpipe (LLVM 15.0.7, 256 bits)' }],
    ] satisfies Array<[string, Partial<QualitySignals>]>)('is low with %s', (_name, signal) => {
        expect(getInitialTier({ ...DESKTOP, ...signal })).toBe('low');
    });

    it('is high with 5 cores and 8 GB: the limits are inclusive', () => {
        expect(getInitialTier({ ...DESKTOP, hardwareConcurrency: 5, deviceMemory: 8 })).toBe('high');
    });

    it('does not take what the browser does not tell for a weak device (Safari has no deviceMemory)', () => {
        expect(getInitialTier({ isNativeLayout: false })).toBe('high');
        expect(getInitialTier({ isNativeLayout: false, hardwareConcurrency: 8 })).toBe('high');
    });
});

describe('isSoftwareRenderer', () => {
    it('knows the software ones and not the GPUs', () => {
        expect(isSoftwareRenderer('Google SwiftShader')).toBe(true);
        expect(isSoftwareRenderer('Microsoft Basic Render Driver')).toBe(true);
        expect(isSoftwareRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)')).toBe(false);
        expect(isSoftwareRenderer('Apple GPU')).toBe(false);
        expect(isSoftwareRenderer(undefined)).toBe(false);
    });
});

describe('getTierSettings', () => {
    it('low: lightmaps of 1024, 1x at most, no antialias, 34 ms and down to 0.6', () => {
        expect(getTierSettings('low', 3)).toEqual({
            tier: 'low',
            lightmapSize: 1024,
            maxPixelRatio: 1,
            minPixelRatio: 0.6,
            frameBudgetMs: 34,
            antialias: false,
        });
    });

    it('high: lightmaps of 2048, the device ratio up to 1.5, antialias, 17 ms and down to 0.75', () => {
        expect(getTierSettings('high', 1)).toMatchObject({ lightmapSize: 2048, maxPixelRatio: 1, antialias: true });
        expect(getTierSettings('high', 3)).toMatchObject({ maxPixelRatio: 1.5, minPixelRatio: 0.75, frameBudgetMs: 17 });
    });
});

describe('percentile', () => {
    it('is the value that share of the samples is at or under', () => {
        const values = Array.from({ length: 10 }, (_, i) => (i + 1) * 10);

        expect(percentile(values, 0.9)).toBe(90);
        expect(percentile([5], 0.9)).toBe(5);
        expect(percentile([], 0.9)).toBe(0);
    });
});

const FRAME = 16;

/** Feeds frames of `cost(pixelRatio)` ms, one every FRAME ms, for `seconds`; returns the changes. */
function run(
    controller: ReturnType<typeof createQualityController>,
    clock: { now: number },
    seconds: number,
    cost: (pixelRatio: number) => number
): Array<{ at: number; pixelRatio: number }> {
    const changes: Array<{ at: number; pixelRatio: number }> = [];
    const end = clock.now + seconds * 1000;
    while (clock.now < end) {
        clock.now += FRAME;
        const next = controller.sample(cost(controller.pixelRatio), clock.now);
        if (next !== null) changes.push({ at: clock.now, pixelRatio: next });
    }
    return changes;
}

describe('createQualityController', () => {
    const high = getTierSettings('high', 2);
    const low = getTierSettings('low', 2);

    it('starts at the highest ratio of the tier', () => {
        expect(createQualityController(high).pixelRatio).toBe(1.5);
        expect(createQualityController(low).pixelRatio).toBe(1);
    });

    it('goes down a step each second the p90 is over the budget, and stops at the minimum', () => {
        const controller = createQualityController(high);
        const clock = { now: 0 };

        const changes = run(controller, clock, 8, () => 25);

        expect(changes.map(change => change.pixelRatio)).toEqual([1.25, 1, 0.75]);
        // About a second apart: each step is judged on frames drawn at its own resolution.
        expect(changes[0].at).toBeGreaterThanOrEqual(1000);
        expect(changes[0].at).toBeLessThan(1500);
        expect(changes[1].at - changes[0].at).toBeGreaterThanOrEqual(800);
        expect(controller.pixelRatio).toBe(0.75);
    });

    it('is 34 ms on low: 30 ms is fine, 40 ms goes down to 0.6 and no further', () => {
        const controller = createQualityController(low);
        const clock = { now: 0 };

        expect(run(controller, clock, 5, () => 30)).toEqual([]);
        const changes = run(controller, clock, 8, () => 40);

        expect(changes.map(change => change.pixelRatio)).toEqual([0.75, 0.6]);
    });

    it('does not go down for a spike: one slow frame in a second is not the p90', () => {
        const controller = createQualityController(high);
        const clock = { now: 0 };
        let frame = 0;

        const changes = run(controller, clock, 10, () => (++frame % 40 === 0 ? 120 : 12));

        expect(changes).toEqual([]);
    });

    it('goes up one step after two seconds of room, and not before', () => {
        const controller = createQualityController(high);
        const clock = { now: 0 };
        run(controller, clock, 4, () => 25);
        expect(controller.pixelRatio).toBe(0.75);

        // 8 ms is under 70% of 17 ms. The p90 of the last two seconds still has the slow frames in
        // it for the first 1.8 s (a tenth of the window may be slow).
        const early = run(controller, clock, 1.5, () => 8);
        expect(early).toEqual([]);

        const changes = run(controller, clock, 1, () => 8);
        expect(changes.map(change => change.pixelRatio)).toEqual([1]);
    });

    it('climbs back to the top, a step every two seconds, and stops there', () => {
        const controller = createQualityController(high);
        const clock = { now: 0 };
        run(controller, clock, 4, () => 25);

        const changes = run(controller, clock, 20, () => 8);

        expect(changes.map(change => change.pixelRatio)).toEqual([1, 1.25, 1.5]);
        expect(changes[1].at - changes[0].at).toBeGreaterThanOrEqual(2000);
        expect(controller.pixelRatio).toBe(1.5);
    });

    it('stays put in the band between the room and the budget', () => {
        const controller = createQualityController(high);
        const clock = { now: 0 };
        run(controller, clock, 4, () => 25);

        // 15 ms: over the room (11.9) and under the budget (17).
        expect(run(controller, clock, 30, () => 15)).toEqual([]);
        expect(controller.pixelRatio).toBe(0.75);
    });

    it('restarts the two seconds when a frame costs more than the room allows', () => {
        const controller = createQualityController(high);
        const clock = { now: 0 };
        run(controller, clock, 4, () => 25);

        run(controller, clock, 1.5, () => 8);
        run(controller, clock, 1.5, () => 15);
        const changes = run(controller, clock, 1.5, () => 8);

        expect(changes).toEqual([]);
    });

    it('does not oscillate on a device whose limit is between two steps', () => {
        // Cost grows with the pixels: 0.75 draws in 10 ms, 1 in 17.8 ms (over the budget).
        const cost = (pixelRatio: number) => 10 * (pixelRatio / 0.75) ** 2;
        const controller = createQualityController(high);
        const clock = { now: 0 };

        const settling = run(controller, clock, 15, cost);
        expect(controller.pixelRatio).toBe(0.75);
        // One try at 1, which did not hold, and then it stays: nothing for the next half minute.
        expect(settling.filter(change => change.pixelRatio === 1).length).toBeLessThanOrEqual(2);

        const later = run(controller, clock, 20, cost);
        expect(later).toEqual([]);
        expect(controller.pixelRatio).toBe(0.75);
    });

    it('tries the level again once the veto is over, and waits twice as long after failing again', () => {
        const cost = (pixelRatio: number) => 10 * (pixelRatio / 0.75) ** 2;
        const controller = createQualityController(high);
        const clock = { now: 0 };

        const changes = run(controller, clock, 240, cost);
        const triesAt1 = changes.filter(change => change.pixelRatio === 1).map(change => change.at);

        expect(triesAt1.length).toBeGreaterThanOrEqual(3);
        const gaps = triesAt1.slice(1).map((at, i) => at - triesAt1[i]);
        expect(gaps[1]).toBeGreaterThan(gaps[0]);
        // Over four minutes, a handful of changes and not one every few seconds.
        expect(changes.length).toBeLessThanOrEqual(12);
    });

    it('settles where it holds: a device that gets better is given its resolution back', () => {
        let loaded = true;
        const cost = (pixelRatio: number) => (loaded ? 30 : 8 * pixelRatio);
        const controller = createQualityController(high);
        const clock = { now: 0 };

        run(controller, clock, 5, cost);
        expect(controller.pixelRatio).toBe(0.75);
        loaded = false;
        run(controller, clock, 20, cost);

        expect(controller.pixelRatio).toBe(1.5);
    });
});
