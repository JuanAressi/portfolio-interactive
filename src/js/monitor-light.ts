// What the screen of the monitor gives the room. The static scene is baked (`npm run scene:bake`)
// and the light the screen casts is its own lightmap, drawn with a white light of
// MONITOR_BAKE_INTENSITY; the material multiplies it by the color and the intensity set here, so
// the room can take the color of the project on screen without baking it again.
import * as THREE from 'three';

/** The intensity of the screen's light (candela) the monitor lightmap is baked with. */
export const MONITOR_BAKE_INTENSITY = 0.5;
/** The glow of the screen when a job is on it: what the old real light gave (0.12 cd). */
export const MONITOR_GLOW_INTENSITY = 0.12 / MONITOR_BAKE_INTENSITY;
/** The color of the screen when it is on. */
export const MONITOR_WHITE = new THREE.Color(0xf5f5f0);
/** The screen at rest (its screen saver, or another section): a low neutral light (T9). */
export const MONITOR_IDLE_INTENSITY = 0.15;
/** A project on the screen: its color, at the strength of the job glow (T9). */
export const MONITOR_PROJECT_INTENSITY = MONITOR_GLOW_INTENSITY;

export const DEFAULT_TRANSITION_MS = 400;

/** The values the baked material reads every frame. Shared by every material. */
export const monitorLightUniforms = {
    uMonitorColor: { value: MONITOR_WHITE.clone() },
    uMonitorIntensity: { value: 0 },
};

export interface MonitorLightOptions {
    /** Milliseconds the change takes. 0 or reduced motion: it is immediate. */
    duration?: number;
}

export interface MonitorLightEnvironment {
    now: () => number;
    /** Calls back on the next frame; returns a handle for `cancel`. */
    schedule: (callback: (now: number) => void) => number;
    cancel: (handle: number) => void;
    prefersReducedMotion: () => boolean;
    /** The picture changed: draw it. */
    onChange: () => void;
}

export function createMonitorLight(
    uniforms: typeof monitorLightUniforms,
    environment: MonitorLightEnvironment
) {
    let frame: number | null = null;

    function set(
        color: THREE.ColorRepresentation,
        intensity: number,
        { duration = DEFAULT_TRANSITION_MS }: MonitorLightOptions = {}
    ): void {
        if (frame !== null) environment.cancel(frame);
        frame = null;

        const fromColor = uniforms.uMonitorColor.value.clone();
        const fromIntensity = uniforms.uMonitorIntensity.value;
        const toColor = new THREE.Color(color);
        const toIntensity = Math.max(0, intensity);

        if (duration <= 0 || environment.prefersReducedMotion()) {
            uniforms.uMonitorColor.value.copy(toColor);
            uniforms.uMonitorIntensity.value = toIntensity;
            environment.onChange();
            return;
        }

        const start = environment.now();
        const tick = (now: number) => {
            const t = Math.min((now - start) / duration, 1);
            // Ease out: the room answers at once and settles.
            const eased = 1 - (1 - t) * (1 - t);
            uniforms.uMonitorColor.value.copy(fromColor).lerp(toColor, eased);
            uniforms.uMonitorIntensity.value = fromIntensity + (toIntensity - fromIntensity) * eased;
            environment.onChange();
            frame = t < 1 ? environment.schedule(tick) : null;
        };
        frame = environment.schedule(tick);
    }

    return { set };
}

// The one the scene uses. `onChange` is wired by the scene when it starts.
let requestRender: () => void = () => {};

export function onMonitorLightChange(callback: () => void): void {
    requestRender = callback;
}

const monitorLight = createMonitorLight(monitorLightUniforms, {
    now: () => performance.now(),
    schedule: callback => requestAnimationFrame(callback),
    cancel: handle => cancelAnimationFrame(handle),
    prefersReducedMotion: () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    onChange: () => requestRender(),
});

/**
 * Tints the room with the light of the screen. `intensity` 1 is the light the lightmap was baked
 * with; 0 is the screen off. Takes 400 ms, and none with prefers-reduced-motion.
 */
export function setMonitorLight(
    color: THREE.ColorRepresentation,
    intensity: number,
    options?: MonitorLightOptions
): void {
    monitorLight.set(color, intensity, options);
}
