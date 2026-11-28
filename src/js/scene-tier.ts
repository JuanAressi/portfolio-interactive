import { isNativeLayout } from './scroll.ts';
import { getInitialTier, getTierSettings, type QualityTier, type TierSettings } from './quality.ts';

export interface SceneTier {
    tier: QualityTier;
    /** What the quality controller starts from: the pixel ratio range, the lightmaps, antialias. */
    settings: TierSettings;
    /** Whether the chair is drawn. Both tiers draw it: its shadow is in the lightmaps. */
    chair: boolean;
    /** Multiplies the baked light of the room. 1 is the lighting the bake was made with. */
    exposure: number;
}

/**
 * The native layout (phones and short windows) is baked with the desktop lighting and reads darker
 * than main's phone frame, most at the Contact section (the chair's shadow is now in it). 1.3 keeps
 * the darkest capture within −15 % of main and the others within +3 % (scripts/bake/brightness.mjs;
 * the numbers are in docs/perf/bake-notes.md). It is for the layout, not the tier: the desktop
 * frame was measured without it.
 */
export const PHONE_EXPOSURE = 1.3;

/**
 * Picks the tier from what the page knows: the layout, the cores, the memory and the GPU's name
 * (read before the renderer exists, because antialias is fixed when it is created).
 */
export function getSceneTier(rendererName?: string): SceneTier {
    const tier = getInitialTier({
        isNativeLayout: isNativeLayout(),
        hardwareConcurrency: navigator.hardwareConcurrency,
        deviceMemory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
        renderer: rendererName,
    });
    return {
        tier,
        settings: getTierSettings(tier, window.devicePixelRatio),
        chair: true,
        exposure: isNativeLayout() ? PHONE_EXPOSURE : 1,
    };
}
