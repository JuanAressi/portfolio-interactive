// The quality of the scene: which tier a device starts in, and how its resolution follows what it
// can draw. Pure: it reads nothing from the page and draws nothing, so it can be tested with
// numbers. (Not wired into the scene yet.)

export type QualityTier = 'high' | 'low';

/** What the page knows about the device. Missing values (Safari has no deviceMemory) are not low. */
export interface QualitySignals {
    /** The mobile layout of scroll.ts: a phone, or a window as short as one. */
    isNativeLayout: boolean;
    hardwareConcurrency?: number;
    /** Gigabytes, rounded down to a power of two by the browser. */
    deviceMemory?: number;
    /** WEBGL_debug_renderer_info's unmasked renderer. */
    renderer?: string;
}

export interface TierSettings {
    tier: QualityTier;
    /** Side of the lightmaps. */
    lightmapSize: 1024 | 2048;
    /** The pixel ratio the scene starts at and never goes above. */
    maxPixelRatio: number;
    /** The pixel ratio it never goes below. */
    minPixelRatio: number;
    /** A frame that takes longer than this is a missed one (p90 over a second). */
    frameBudgetMs: number;
    antialias: boolean;
}

const LOW_CORES = 4;
const LOW_MEMORY_GB = 4;
const HIGH_MAX_PIXEL_RATIO = 1.5;

const SOFTWARE_RENDERERS = /swiftshader|llvmpipe|softpipe|software|basic render/i;

export function isSoftwareRenderer(renderer: string | undefined): boolean {
    return renderer !== undefined && SOFTWARE_RENDERERS.test(renderer);
}

/** Low on a phone layout, on 4 cores or fewer, on 4 GB or less, or on a software renderer. */
export function getInitialTier(signals: QualitySignals): QualityTier {
    const isLow =
        signals.isNativeLayout ||
        (signals.hardwareConcurrency !== undefined && signals.hardwareConcurrency <= LOW_CORES) ||
        (signals.deviceMemory !== undefined && signals.deviceMemory <= LOW_MEMORY_GB) ||
        isSoftwareRenderer(signals.renderer);
    return isLow ? 'low' : 'high';
}

export function getTierSettings(tier: QualityTier, devicePixelRatio: number): TierSettings {
    if (tier === 'low') {
        return {
            tier,
            lightmapSize: 1024,
            maxPixelRatio: 1,
            minPixelRatio: 0.6,
            frameBudgetMs: 34,
            antialias: false,
        };
    }
    return {
        tier,
        lightmapSize: 2048,
        maxPixelRatio: Math.max(Math.min(devicePixelRatio, HIGH_MAX_PIXEL_RATIO), 0.75),
        minPixelRatio: 0.75,
        frameBudgetMs: 17,
        antialias: true,
    };
}

export interface QualityControllerOptions {
    /** How much the pixel ratio changes at a time. */
    step?: number;
    /** The window the p90 of the frame time is read over before going down. */
    lowerAfterMs?: number;
    /** How long there has to be room, continuously, before going up. */
    raiseAfterMs?: number;
    /** Room: p90 under this share of the budget. Between it and the budget nothing changes. */
    headroom?: number;
    /** A drop this soon after a rise is a rise that did not hold. */
    failedRaiseMs?: number;
    /** How long the level of a rise that did not hold is off limits; it doubles each time it fails. */
    banMs?: number;
    /** The longest a level stays off limits. */
    maxBanMs?: number;
}

const DEFAULTS: Required<QualityControllerOptions> = {
    step: 0.25,
    lowerAfterMs: 1000,
    raiseAfterMs: 2000,
    headroom: 0.7,
    failedRaiseMs: 8000,
    banMs: 30_000,
    maxBanMs: 480_000,
};

export function percentile(values: number[], share: number): number {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.ceil(share * sorted.length) - 1)];
}

interface Sample {
    at: number;
    ms: number;
}

/**
 * Follows the pixel ratio to what the device can draw. Feed it every frame's duration with the
 * time it ended at; it answers with the new pixel ratio when it changes, and `null` otherwise.
 *
 * - Down: the p90 of the last `lowerAfterMs` is over the budget → one step down (to the minimum).
 * - Up: the p90 has been under `headroom` × budget for `raiseAfterMs` straight → one step up (to the
 *   maximum). Between the two there is a band where it stays put, so it does not hover on the edge.
 * - A rise that is dropped again within `failedRaiseMs` put the level it rose to off limits for
 *   `banMs` (doubling every time it fails again): a device whose limit is between two steps settles
 *   on the lower one and tries the upper one again later, not every few seconds.
 */
export function createQualityController(settings: TierSettings, options: QualityControllerOptions = {}) {
    const config = { ...DEFAULTS, ...options };
    const { maxPixelRatio, minPixelRatio, frameBudgetMs } = settings;

    let pixelRatio = maxPixelRatio;
    let samples: Sample[] = [];
    // The first frame since the last change: what was drawn before says nothing about this resolution.
    let windowStart: number | null = null;
    let lastChangeAt = Number.NEGATIVE_INFINITY;
    let lastChangeWasRise = false;
    const bannedUntil = new Map<number, number>();
    const failures = new Map<number, number>();

    const round = (value: number) => Math.round(value * 1000) / 1000;

    function change(next: number, now: number, isRise: boolean): number {
        pixelRatio = round(next);
        lastChangeAt = now;
        lastChangeWasRise = isRise;
        samples = [];
        windowStart = null;
        return pixelRatio;
    }

    return {
        get pixelRatio(): number {
            return pixelRatio;
        },

        sample(frameMs: number, now: number): number | null {
            windowStart ??= now;
            samples.push({ at: now, ms: frameMs });
            samples = samples.filter(sample => sample.at > now - Math.max(config.lowerAfterMs, config.raiseAfterMs));

            const p90Over = (ms: number) =>
                percentile(
                    samples.filter(sample => sample.at > now - ms).map(sample => sample.ms),
                    0.9
                );

            // Down: a whole second at this resolution, and the p90 of it over the budget.
            if (now - windowStart >= config.lowerAfterMs && p90Over(config.lowerAfterMs) > frameBudgetMs) {
                if (pixelRatio <= minPixelRatio) return null;
                if (lastChangeWasRise && now - lastChangeAt < config.failedRaiseMs) {
                    const count = (failures.get(pixelRatio) ?? 0) + 1;
                    failures.set(pixelRatio, count);
                    bannedUntil.set(pixelRatio, now + Math.min(config.banMs * 2 ** (count - 1), config.maxBanMs));
                }
                return change(Math.max(pixelRatio - config.step, minPixelRatio), now, false);
            }

            // Up: two whole seconds with room, the p90 of them under the band's lower edge.
            const next = round(Math.min(pixelRatio + config.step, maxPixelRatio));
            if (
                next > pixelRatio &&
                now - windowStart >= config.raiseAfterMs &&
                p90Over(config.raiseAfterMs) <= frameBudgetMs * config.headroom &&
                (bannedUntil.get(next) ?? 0) <= now
            ) {
                return change(next, now, true);
            }
            return null;
        },
    };
}
