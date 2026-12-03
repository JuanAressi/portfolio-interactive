import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
    CAMERA_POSES,
    CAMERA_SECTIONS,
    FRAMING,
    HOLD_SHARE,
    cameraPathPose,
    sectionCameraPose,
    type CameraLayout,
    type Vec3,
} from './camera-poses.ts';
import { createMonitor } from './monitor.js';
import { screenInFrame } from './monitor-screen.ts';

// Five sections of 900 px, a 900 px viewport: each rests at its top and is active half a viewport early.
const STOPS = [0, 900, 1800, 2700, 3600];
const ANCHORS = STOPS.map(stop => stop - 450);

interface Pose {
    position: Vec3;
    lookAt: Vec3;
}

function poseAt(scrollY: number, layout: CameraLayout = 'desktop', reducedMotion = false): Pose {
    const position = { x: NaN, y: NaN, z: NaN };
    const lookAt = { x: NaN, y: NaN, z: NaN };
    sectionCameraPose(scrollY, { anchors: ANCHORS, stops: STOPS }, layout, reducedMotion, position, lookAt);
    return { position: { ...position }, lookAt: { ...lookAt } };
}

const flat = (pose: Pose) => [pose.position.x, pose.position.y, pose.position.z, pose.lookAt.x, pose.lookAt.y, pose.lookAt.z];
const flatPose = (pose: { position: Vec3; lookAt: Vec3 }) => flat(pose);

describe('sectionCameraPose', () => {
    it('is on each section’s pose where the section rests', () => {
        for (const [index, id] of CAMERA_SECTIONS.entries()) {
            expect(flat(poseAt(STOPS[index])), id).toEqual(flatPose(CAMERA_POSES.desktop[id]));
        }
    });

    it('travels over almost all the way between two sections: the holds at the ends are short', () => {
        expect(HOLD_SHARE).toBeLessThanOrEqual(0.1);
        const home = flatPose(CAMERA_POSES.desktop.home);
        const projects = flatPose(CAMERA_POSES.desktop.projects);
        const close = (actual: number[], expected: number[]) => actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 9));
        close(flat(poseAt(900 * HOLD_SHARE)), home);
        close(flat(poseAt(900 * (1 - HOLD_SHARE))), projects);
        // Inside those, it is on the way.
        for (const scrollY of [200, 450, 700]) {
            expect(flat(poseAt(scrollY))).not.toEqual(home);
            expect(flat(poseAt(scrollY))).not.toEqual(projects);
        }
    });

    it('eases softly at both ends: halfway is halfway, and it barely moves next to a section', () => {
        const home = CAMERA_POSES.desktop.home.position;
        const projects = CAMERA_POSES.desktop.projects.position;
        expect(poseAt(450).position.z).toBeCloseTo((home.z + projects.z) / 2, 10);

        const band = 900 * (1 - 2 * HOLD_SHARE);
        const moved = (share: number) => (poseAt(900 * HOLD_SHARE + band * share).position.z - home.z) / (projects.z - home.z);
        // Smootherstep: 10 % of the way in, less than 1 % of the move; the same at the other end.
        expect(moved(0.1)).toBeLessThan(0.01);
        expect(moved(0.9)).toBeGreaterThan(0.99);
    });

    it('never moves faster than twice the even pace between two sections, with no step anywhere', () => {
        const home = CAMERA_POSES.desktop.home.position;
        const projects = CAMERA_POSES.desktop.projects.position;
        const even = Math.abs(projects.z - home.z) / 900;
        for (let scrollY = 0; scrollY < 900; scrollY++) {
            const step = Math.abs(poseAt(scrollY + 1).position.z - poseAt(scrollY).position.z);
            expect(step, `at ${scrollY}`).toBeLessThan(even * 2.2);
        }
    });

    it('moves monotonically from one pose to the next', () => {
        const home = CAMERA_POSES.desktop.home.position;
        const projects = CAMERA_POSES.desktop.projects.position;
        let previous = home.z;
        for (let scrollY = 0; scrollY <= 900; scrollY += 15) {
            const { z } = poseAt(scrollY).position;
            // Home to Work on desktop moves the camera towards the monitor: z only goes down.
            expect(z).toBeLessThanOrEqual(previous + 1e-12);
            expect(z).toBeGreaterThanOrEqual(Math.min(home.z, projects.z) - 1e-12);
            previous = z;
        }
    });

    it('is reversible: going back up the band gives the same pose as coming down', () => {
        const down = flat(poseAt(700));
        poseAt(880);
        expect(flat(poseAt(700))).toEqual(down);
    });

    it('with reduced motion, jumps from one pose to the next at the anchor', () => {
        expect(flat(poseAt(449, 'desktop', true))).toEqual(flatPose(CAMERA_POSES.desktop.home));
        expect(flat(poseAt(450, 'desktop', true))).toEqual(flatPose(CAMERA_POSES.desktop.projects));
        for (let scrollY = 0; scrollY < 450; scrollY += 30) {
            expect(flat(poseAt(scrollY, 'desktop', true))).toEqual(flatPose(CAMERA_POSES.desktop.home));
        }
    });

    it('holds a pose when two sections rest at the same scroll (a page that ends early)', () => {
        const position = { x: 0, y: 0, z: 0 };
        const lookAt = { x: 0, y: 0, z: 0 };
        const stops = [0, 900, 1800, 2700, 2700];
        sectionCameraPose(2700, { anchors: stops, stops }, 'desktop', false, position, lookAt);
        expect(flat({ position, lookAt })).toEqual(flatPose(CAMERA_POSES.desktop.contact));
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
                const { position, lookAt } = poseAt(STOPS[CAMERA_SECTIONS.indexOf(section)], layout);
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
                const { position, lookAt } = poseAt(STOPS[CAMERA_SECTIONS.indexOf(section)], layout);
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
