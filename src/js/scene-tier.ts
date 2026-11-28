import { isNativeLayout } from './scroll.ts';

export interface SceneTier {
    pixelRatio: number;
    /** Whether the chair is drawn. Both tiers draw it: its shadow is in the lightmaps. */
    chair: boolean;
    /** Side of the lightmaps the room is drawn with. */
    lightmapSize: 1024 | 2048;
    /** Multiplies the baked light of the room. 1 is the lighting the bake was made with. */
    exposure: number;
}

const MAX_PIXEL_RATIO = 1.5;

/**
 * The phone's room is baked with the desktop lighting and reads darker than main's phone frame,
 * most at the Contact section (the chair's shadow is now in it). 1.3 keeps the darkest capture
 * within −15 % of main and the others within +3 % (scripts/bake/brightness.mjs; the numbers are
 * in docs/perf/bake-notes.md).
 */
export const PHONE_EXPOSURE = 1.3;

export function getSceneTier(): SceneTier {
    if (isNativeLayout()) {
        return { pixelRatio: 1, chair: true, lightmapSize: 1024, exposure: PHONE_EXPOSURE };
    }
    return {
        pixelRatio: Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO),
        chair: true,
        lightmapSize: 2048,
        exposure: 1,
    };
}
