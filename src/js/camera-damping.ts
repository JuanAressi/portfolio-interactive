// The camera follows the pose the scroll asks for (camera-poses.ts) as if on a critically damped
// spring with a top speed: it never jumps, starts and stops smoothly, and a flick or a nav jump
// across the whole page is a steady move instead of a whip. Pure, no three.js.
import type { Vec3 } from './camera-poses.ts';

export interface DampingSettings {
    /** Seconds the camera trails a steady move by: the spring's softness. */
    smoothTime: number;
    /** Top speed of the camera and of the point it looks at, in scene units per second. */
    maxPositionSpeed: number;
    maxLookAtSpeed: number;
}

export const CAMERA_DAMPING: DampingSettings = { smoothTime: 0.4, maxPositionSpeed: 0.9, maxLookAtSpeed: 0.8 };

/** A longer frame than this moves the camera no further: after a hitch it carries on, it does not leap. */
const MAX_STEP_SECONDS = 1 / 20;
const SETTLED_DISTANCE = 1e-4;
const SETTLED_SPEED = 1e-3;

interface Spring {
    value: Vec3;
    velocity: Vec3;
}

const spring = (): Spring => ({ value: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } });
const AXES = ['x', 'y', 'z'] as const;

function snapSpring(state: Spring, target: Vec3): void {
    for (const axis of AXES) {
        state.value[axis] = target[axis];
        state.velocity[axis] = 0;
    }
}

/** One step of the exact critically damped spring towards `target`. Returns true when it has arrived. */
function stepSpring(state: Spring, target: Vec3, dt: number, smoothTime: number, maxSpeed: number): boolean {
    const omega = 2 / smoothTime;
    const decay = Math.exp(-omega * dt);
    const offset = AXES.map(axis => state.value[axis] - target[axis]);
    // A far target counts as one no further than this: the spring then cruises at maxSpeed.
    const reach = maxSpeed * smoothTime;
    const distance = Math.hypot(...offset);
    const scale = distance > reach ? reach / distance : 1;

    AXES.forEach((axis, i) => {
        const y = offset[i] * scale;
        const goal = state.value[axis] - y;
        const pull = state.velocity[axis] + omega * y;
        state.value[axis] = goal + (y + pull * dt) * decay;
        state.velocity[axis] = (state.velocity[axis] - omega * pull * dt) * decay;
    });

    const left = Math.hypot(...AXES.map(axis => state.value[axis] - target[axis]));
    const speed = Math.hypot(...AXES.map(axis => state.velocity[axis]));
    if (left > SETTLED_DISTANCE || speed > SETTLED_SPEED) return false;
    snapSpring(state, target);
    return true;
}

export function createCameraDamper(settings: DampingSettings = CAMERA_DAMPING) {
    const position = spring();
    const lookAt = spring();
    let started = false;

    return {
        /** Where the damped camera is and what it looks at. */
        position: position.value,
        lookAt: lookAt.value,
        /** Puts the camera on the pose at once: the first frame, a change of layout, reduced motion. */
        snap(targetPosition: Vec3, targetLookAt: Vec3): void {
            started = true;
            snapSpring(position, targetPosition);
            snapSpring(lookAt, targetLookAt);
        },
        /** Moves towards the pose for a frame of `seconds`. Returns true once the camera is on it. */
        step(targetPosition: Vec3, targetLookAt: Vec3, seconds: number): boolean {
            if (!started) {
                this.snap(targetPosition, targetLookAt);
                return true;
            }
            const dt = Math.min(Math.max(seconds, 0), MAX_STEP_SECONDS);
            const there = stepSpring(position, targetPosition, dt, settings.smoothTime, settings.maxPositionSpeed);
            const looking = stepSpring(lookAt, targetLookAt, dt, settings.smoothTime, settings.maxLookAtSpeed);
            return there && looking;
        },
    };
}
