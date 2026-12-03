import { describe, expect, it } from 'vitest';
import { CAMERA_DAMPING, createCameraDamper } from './camera-damping.ts';
import type { Vec3 } from './camera-poses.ts';

const v = (x: number, y = 0, z = 0): Vec3 => ({ x, y, z });
const FRAME = 1 / 60;

/** Runs the damper towards a still target and returns the x of each frame, until it arrives. */
function travel(target: number, seconds = FRAME, frames = 2000) {
    const damper = createCameraDamper();
    damper.snap(v(0), v(0));
    const path = [0];
    for (let i = 0; i < frames; i++) {
        const arrived = damper.step(v(target), v(0), seconds);
        path.push(damper.position.x);
        if (arrived) return { damper, path, arrived: true };
    }
    return { damper, path, arrived: false };
}

const speeds = (path: number[]) => path.slice(1).map((x, i) => x - path[i]);

describe('camera damper', () => {
    it('starts on the first pose it is given, without a move', () => {
        const damper = createCameraDamper();
        expect(damper.step(v(1, 2, 3), v(4, 5, 6), FRAME)).toBe(true);
        expect(damper.position).toEqual(v(1, 2, 3));
        expect(damper.lookAt).toEqual(v(4, 5, 6));
    });

    it('arrives exactly on the target, without overshooting it', () => {
        const { damper, path, arrived } = travel(1);
        expect(arrived).toBe(true);
        expect(damper.position.x).toBe(1);
        for (const x of path) expect(x).toBeLessThanOrEqual(1 + 1e-9);
    });

    it('never moves faster than its top speed, however far the target jumps', () => {
        const { path } = travel(20);
        const top = CAMERA_DAMPING.maxPositionSpeed * FRAME;
        expect(Math.max(...speeds(path))).toBeLessThanOrEqual(top * 1.001);
        // A long way is covered at that speed, not crawled.
        expect(Math.max(...speeds(path))).toBeGreaterThan(top * 0.95);
    });

    it('starts and stops softly: no step of speed between two frames is large', () => {
        const { path } = travel(1);
        const steps = speeds(path);
        const top = CAMERA_DAMPING.maxPositionSpeed * FRAME;
        // From rest to top speed takes several frames, and so does coming to a stop.
        expect(steps[0]).toBeLessThan(top * 0.2);
        for (let i = 1; i < steps.length; i++) expect(Math.abs(steps[i] - steps[i - 1])).toBeLessThan(top * 0.2);
    });

    it('does not leap after a long frame: a hitch moves it no further than a twentieth of a second', () => {
        const damper = createCameraDamper();
        damper.snap(v(0), v(0));
        for (let i = 0; i < 60; i++) damper.step(v(50), v(0), FRAME);
        const before = damper.position.x;
        damper.step(v(50), v(0), 5);
        expect(damper.position.x - before).toBeLessThanOrEqual((CAMERA_DAMPING.maxPositionSpeed / 20) * 1.001);
    });

    it('turns round smoothly when the target goes back', () => {
        const damper = createCameraDamper();
        damper.snap(v(0), v(0));
        const path = [0];
        for (let i = 0; i < 120; i++) {
            damper.step(v(i < 40 ? 1 : 0), v(0), FRAME);
            path.push(damper.position.x);
        }
        const steps = speeds(path);
        const top = CAMERA_DAMPING.maxPositionSpeed * FRAME;
        for (let i = 1; i < steps.length; i++) expect(Math.abs(steps[i] - steps[i - 1])).toBeLessThan(top * 0.35);
        expect(path.at(-1)!).toBeLessThan(0.05);
    });

    it('takes the point it looks at along, with its own top speed', () => {
        const damper = createCameraDamper();
        damper.snap(v(0), v(0));
        let previous = 0;
        for (let i = 0; i < 200; i++) {
            damper.step(v(0), v(0, 10), FRAME);
            expect(damper.lookAt.y - previous).toBeLessThanOrEqual(CAMERA_DAMPING.maxLookAtSpeed * FRAME * 1.001);
            previous = damper.lookAt.y;
        }
        expect(previous).toBeGreaterThan(1);
    });
});
