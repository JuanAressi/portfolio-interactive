// The camera of each section (T7b), as data: one pose per section and layout. The poses are the
// waypoints of one continuous move tied to the scroll: the camera is on a section's pose where that
// section rests on screen, and travels between two of them over almost all the scroll that separates
// them, easing at both ends. The damping on top is camera-damping.ts. Pure functions, no three.js:
// the scene copies the numbers into its camera.

export type CameraLayout = 'desktop' | 'native';
export const CAMERA_SECTIONS = ['home', 'projects', 'experience', 'about', 'contact'] as const;
export type CameraSection = (typeof CAMERA_SECTIONS)[number];

export interface Vec3 {
    x: number;
    y: number;
    z: number;
}

interface CameraPose {
    position: Vec3;
    lookAt: Vec3;
}

const pose = (position: [number, number, number], lookAt: [number, number, number]): CameraPose => ({
    position: { x: position[0], y: position[1], z: position[2] },
    lookAt: { x: lookAt[0], y: lookAt[1], z: lookAt[2] },
});

// The monitor's screen centre is about (1.12, 0.971, -2.382). Its frame, as a share of the window:
// home on desktop is 21 % wide and sits at x 0.66; on the phone every pose is centred.
//
// About and Contact keep the points of the camera path the site had (progress 0.75 and 1): About
// is where the cube sits on the books, Contact is the wide view of the room.
const ABOUT = pose([1.12, 1.0769599812640918, -1.604229741406078], [1.12, 0.7095625, -2.43]);
const CONTACT = pose([1.12, 1.2, -1.15], [1.12, 0.328, -2.43]);

export const CAMERA_POSES: Record<CameraLayout, Record<CameraSection, CameraPose>> = {
    desktop: {
        home: pose([1.12, 1.05, -0.98], [0.587, 0.966, -2.382]),
        projects: pose([1.12, 0.99, -1.64], [1.12, 0.97, -2.382]),
        experience: pose([1.12, 0.99, -1.68], [1.12, 0.97, -2.382]),
        about: ABOUT,
        contact: CONTACT,
    },
    native: {
        home: pose([1.12, 1.05, -1.13], [1.12, 0.97, -2.382]),
        projects: pose([1.12, 0.99, -1.45], [1.12, 0.97, -2.382]),
        experience: pose([1.12, 0.99, -1.63], [1.12, 0.97, -2.382]),
        about: ABOUT,
        contact: CONTACT,
    },
};

/** Framing rules per section and layout, as shares of the window (0..1). Checked by the unit tests and e2e. */
export interface Framing {
    centerX: [number, number];
    centerY: [number, number];
    /** The screen's width as a share of the window's width. */
    maxWidth: number;
}

const ANY: [number, number] = [0, 1];

export const FRAMING: Record<CameraLayout, Record<CameraSection, Framing>> = {
    desktop: {
        home: { centerX: [0.6, 0.85], centerY: ANY, maxWidth: 0.3 },
        projects: { centerX: [0.45, 0.55], centerY: [0.4, 0.6], maxWidth: 0.4 },
        experience: { centerX: [0.4, 0.6], centerY: [0.4, 0.6], maxWidth: 0.7 },
        about: { centerX: [0.2, 0.8], centerY: ANY, maxWidth: 0.7 },
        contact: { centerX: [0.2, 0.8], centerY: ANY, maxWidth: 0.4 },
    },
    native: {
        home: { centerX: [0.4, 0.6], centerY: ANY, maxWidth: 0.7 },
        projects: { centerX: [0.4, 0.6], centerY: ANY, maxWidth: 0.6 },
        experience: { centerX: [0.4, 0.6], centerY: ANY, maxWidth: 0.6 },
        about: { centerX: [0.2, 0.8], centerY: ANY, maxWidth: 0.7 },
        contact: { centerX: [0.2, 0.8], centerY: ANY, maxWidth: 0.4 },
    },
};

/**
 * The share of the scroll between two sections' rest positions where the camera stays on a pose, at
 * each end. Small on purpose: the move takes almost the whole way, and there are no long plateaus.
 */
export const HOLD_SHARE = 0.06;

/** Zero speed and zero acceleration at both ends (smootherstep). */
function ease(t: number): number {
    return t * t * t * (t * (t * 6 - 15) + 10);
}

function copyPose(from: CameraPose, position: Vec3, lookAt: Vec3): void {
    position.x = from.position.x;
    position.y = from.position.y;
    position.z = from.position.z;
    lookAt.x = from.lookAt.x;
    lookAt.y = from.lookAt.y;
    lookAt.z = from.lookAt.z;
}

/** Where the sections are along the scroll, each list in CAMERA_SECTIONS order. */
export interface SectionScroll {
    /** The scroll position at which each section becomes the active one. */
    anchors: readonly number[];
    /** The scroll position at which each section rests on screen: where the nav takes the page. */
    stops: readonly number[];
}

/** The last index whose position the scroll has reached. */
function indexAt(scrollY: number, positions: readonly number[]): number {
    let index = 0;
    while (index < positions.length - 1 && scrollY >= positions[index + 1]) index++;
    return index;
}

/**
 * Writes the camera for a scroll position: a section's pose at its stop, and in between a move from
 * one pose to the next that starts HOLD_SHARE of the way after a stop and ends the same share before
 * the next one. With reduced motion there is no move: the camera jumps at the section's anchor.
 */
export function sectionCameraPose(
    scrollY: number,
    { anchors, stops }: SectionScroll,
    layout: CameraLayout,
    reducedMotion: boolean,
    position: Vec3,
    lookAt: Vec3
): void {
    const poses = CAMERA_POSES[layout];
    if (reducedMotion) {
        copyPose(poses[CAMERA_SECTIONS[indexAt(scrollY, anchors)]], position, lookAt);
        return;
    }

    const index = indexAt(scrollY, stops);
    const from = poses[CAMERA_SECTIONS[index]];
    const span = index < stops.length - 1 ? stops[index + 1] - stops[index] : 0;
    if (span <= 0) {
        copyPose(from, position, lookAt);
        return;
    }

    const travel = (scrollY - stops[index]) / span;
    const t = ease(Math.min(Math.max((travel - HOLD_SHARE) / (1 - 2 * HOLD_SHARE), 0), 1));
    const to = poses[CAMERA_SECTIONS[index + 1]];
    const mix = (a: number, b: number) => a * (1 - t) + b * t;
    position.x = mix(from.position.x, to.position.x);
    position.y = mix(from.position.y, to.position.y);
    position.z = mix(from.position.z, to.position.z);
    lookAt.x = mix(from.lookAt.x, to.lookAt.x);
    lookAt.y = mix(from.lookAt.y, to.lookAt.y);
    lookAt.z = mix(from.lookAt.z, to.lookAt.z);
}

// The camera path the bake and the scene inventory sample: 0..1 across the five sections, as on the
// page at a 900 px viewport (a section is 900 px of scroll, and is active half a viewport early).
const PATH_STOPS = [0, 900, 1800, 2700, 3600];
const PATH_ANCHORS = PATH_STOPS.map(stop => stop - 450);

/** The camera at `progress` (0..1) along the path of the five sections. */
export function cameraPathPose(progress: number, layout: CameraLayout, position: Vec3, lookAt: Vec3): void {
    sectionCameraPose(
        progress * PATH_STOPS[PATH_STOPS.length - 1],
        { anchors: PATH_ANCHORS, stops: PATH_STOPS },
        layout,
        false,
        position,
        lookAt
    );
}
