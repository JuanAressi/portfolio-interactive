import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
    CAMERA_POSES,
    CAMERA_SECTIONS,
    FRAMING,
    TRANSITION_SHARE,
    cameraPathPose,
    sectionCameraPose,
    type CameraLayout,
    type Vec3,
} from './camera-poses.ts';
import { createMonitor } from './monitor.js';
import { screenInFrame } from './monitor-screen.ts';

// Five sections of 900 px, a 900 px viewport: the band before each next section is 315 px.
const ANCHORS = [0, 900, 1800, 2700, 3600];
const VIEWPORT = 900;

interface Pose {
    position: Vec3;
    lookAt: Vec3;
}

function poseAt(scrollY: number, layout: CameraLayout = 'desktop', reducedMotion = false): Pose {
    const position = { x: NaN, y: NaN, z: NaN };
    const lookAt = { x: NaN, y: NaN, z: NaN };
    sectionCameraPose(scrollY, ANCHORS, VIEWPORT, layout, reducedMotion, position, lookAt);
    return { position: { ...position }, lookAt: { ...lookAt } };
}

const flat = (pose: Pose) => [pose.position.x, pose.position.y, pose.position.z, pose.lookAt.x, pose.lookAt.y, pose.lookAt.z];
const flatPose = (pose: { position: Vec3; lookAt: Vec3 }) => flat(pose);

describe('sectionCameraPose', () => {
    it('holds each section’s pose while it is in view', () => {
        for (const [index, id] of CAMERA_SECTIONS.entries()) {
            const from = ANCHORS[index];
            const holdEnd =
                index < CAMERA_SECTIONS.length - 1
                    ? ANCHORS[index + 1] - TRANSITION_SHARE * VIEWPORT
                    : ANCHORS[index] + 500;
            for (const scrollY of [from, (from + holdEnd) / 2, holdEnd - 1]) {
                expect(flat(poseAt(scrollY)), `${id} at ${scrollY}`).toEqual(flatPose(CAMERA_POSES.desktop[id]));
            }
        }
    });

    it('does not move anywhere in the hold, however far the scroll goes inside it', () => {
        const first = flat(poseAt(100));
        for (let scrollY = 100; scrollY < 500; scrollY += 37) {
            expect(flat(poseAt(scrollY))).toEqual(first);
        }
    });

    it('starts the transition band a 35 % viewport before the next anchor, and ends on the next pose', () => {
        const bandStart = ANCHORS[1] - TRANSITION_SHARE * VIEWPORT;
        expect(bandStart).toBeCloseTo(585);
        expect(flat(poseAt(bandStart))).toEqual(flatPose(CAMERA_POSES.desktop.home));
        expect(flat(poseAt(ANCHORS[1]))).toEqual(flatPose(CAMERA_POSES.desktop.projects));
    });

    it('eases in-out through the band: the middle is the middle, the start is slow', () => {
        const home = CAMERA_POSES.desktop.home.position;
        const work = CAMERA_POSES.desktop.projects.position;
        const middle = (ANCHORS[1] - TRANSITION_SHARE * VIEWPORT + ANCHORS[1]) / 2;
        expect(poseAt(middle).position.z).toBeCloseTo((home.z + work.z) / 2, 10);

        // A quarter of the way: easeInOutCubic(0.25) = 0.0625, not 0.25.
        const quarter = ANCHORS[1] - TRANSITION_SHARE * VIEWPORT + TRANSITION_SHARE * VIEWPORT * 0.25;
        expect(poseAt(quarter).position.z).toBeCloseTo(home.z + 0.0625 * (work.z - home.z), 10);
    });

    it('moves monotonically through the band, between the two poses', () => {
        const home = CAMERA_POSES.desktop.home.position;
        const work = CAMERA_POSES.desktop.projects.position;
        let previous = home.z;
        for (let step = 0; step <= 20; step++) {
            const scrollY = ANCHORS[1] - TRANSITION_SHARE * VIEWPORT + (TRANSITION_SHARE * VIEWPORT * step) / 20;
            const { z } = poseAt(scrollY).position;
            // Home to Work on desktop moves the camera towards the monitor: z only goes down.
            expect(z).toBeLessThanOrEqual(previous + 1e-12);
            expect(z).toBeGreaterThanOrEqual(Math.min(home.z, work.z) - 1e-12);
            expect(z).toBeLessThanOrEqual(Math.max(home.z, work.z) + 1e-12);
            previous = z;
        }
    });

    it('is reversible: going back up the band gives the same pose as coming down', () => {
        const down = flat(poseAt(700));
        poseAt(880);
        expect(flat(poseAt(700))).toEqual(down);
    });

    it('with reduced motion, jumps from one pose to the next at the anchor', () => {
        expect(flat(poseAt(899, 'desktop', true))).toEqual(flatPose(CAMERA_POSES.desktop.home));
        expect(flat(poseAt(900, 'desktop', true))).toEqual(flatPose(CAMERA_POSES.desktop.projects));
        for (let scrollY = 600; scrollY < 900; scrollY += 30) {
            expect(flat(poseAt(scrollY, 'desktop', true))).toEqual(flatPose(CAMERA_POSES.desktop.home));
        }
    });

    it('stays on the last section past its anchor', () => {
        expect(flat(poseAt(10_000))).toEqual(flatPose(CAMERA_POSES.desktop.contact));
    });

    it('uses the native poses on the phone layout', () => {
        expect(flat(poseAt(0, 'native'))).toEqual(flatPose(CAMERA_POSES.native.home));
        expect(flat(poseAt(0, 'native'))).not.toEqual(flat(poseAt(0, 'desktop')));
    });

    it('the About and Contact poses are the points of the old camera path (progress 0.75 and 1)', () => {
        const about = CAMERA_POSES.desktop.about.position;
        expect(about.x).toBe(1.12);
        expect(about.y).toBeCloseTo(1.07696, 4);
        expect(about.z).toBeCloseTo(-1.60423, 4);
        expect(CAMERA_POSES.desktop.contact.position).toEqual({ x: 1.12, y: 1.2, z: -1.15 });
    });
});

describe('cameraPathPose', () => {
    it('goes from Home to Contact across the path, and samples every section', () => {
        const at = (progress: number) => {
            const position = { x: 0, y: 0, z: 0 };
            const lookAt = { x: 0, y: 0, z: 0 };
            cameraPathPose(progress, 'desktop', position, lookAt);
            return flat({ position, lookAt });
        };
        expect(at(0)).toEqual(flatPose(CAMERA_POSES.desktop.home));
        expect(at(1)).toEqual(flatPose(CAMERA_POSES.desktop.contact));
        expect(at(1 / 4)).toEqual(flatPose(CAMERA_POSES.desktop.projects));
    });
});

describe('framing of the monitor in each section', () => {
    // The scene's monitor, made as the scene makes it: at (1.12, 0.988, -2.43), scaled 1.15.
    const monitor = createMonitor(1.12, 0.988, -2.43);
    monitor.scale.setScalar(1.15);
    monitor.updateMatrixWorld(true);
    const screen = monitor.userData.screen as THREE.Mesh;

    // The window's aspect: the desktop frame and the phone's top window (364 × 319 px).
    const ASPECT: Record<CameraLayout, number> = { desktop: 1440 / 900, native: 364 / 319 };

    for (const layout of ['desktop', 'native'] as const) {
        for (const section of CAMERA_SECTIONS) {
            it(`${layout} ${section}: the screen is framed by its rules`, () => {
                const { position, lookAt } = poseAt(ANCHORS[CAMERA_SECTIONS.indexOf(section)] + 10, layout);
                const camera = new THREE.PerspectiveCamera(75, ASPECT[layout], 0.1, 1000);
                camera.position.set(position.x, position.y, position.z);
                camera.lookAt(lookAt.x, lookAt.y, lookAt.z);

                const frame = screenInFrame(camera, screen);
                const rules = FRAMING[layout][section];
                expect(frame.centerX).toBeGreaterThanOrEqual(rules.centerX[0]);
                expect(frame.centerX).toBeLessThanOrEqual(rules.centerX[1]);
                expect(frame.centerY).toBeGreaterThanOrEqual(rules.centerY[0]);
                expect(frame.centerY).toBeLessThanOrEqual(rules.centerY[1]);
                expect(frame.width).toBeLessThanOrEqual(rules.maxWidth);
                // Nothing may show the screen filling more than 70 % of the frame.
                expect(frame.width).toBeLessThanOrEqual(0.7);
            });
        }
    }

    it('keeps the screen whole in view in every section and layout (no section cuts it off)', () => {
        for (const layout of ['desktop', 'native'] as const) {
            for (const section of CAMERA_SECTIONS) {
                const { position, lookAt } = poseAt(ANCHORS[CAMERA_SECTIONS.indexOf(section)] + 10, layout);
                const camera = new THREE.PerspectiveCamera(75, ASPECT[layout], 0.1, 1000);
                camera.position.set(position.x, position.y, position.z);
                camera.lookAt(lookAt.x, lookAt.y, lookAt.z);
                const frame = screenInFrame(camera, screen);
                expect(frame.area, `${layout} ${section}`).toBeGreaterThan(0.005);
                expect(frame.centerX).toBeGreaterThan(0);
                expect(frame.centerX).toBeLessThan(1);
            }
        }
    });
});
