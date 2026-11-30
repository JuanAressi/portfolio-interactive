// Where the monitor's screen lands in the camera's frame (T7b): the framing rules of camera-poses.ts
// are checked on this, from the real screen mesh, by the unit tests and by the e2e through
// window.__perf.monitorScreen().
import * as THREE from 'three';

export interface ScreenInFrame {
    /** Centre of the screen, as a share of the window: 0 is the left or top edge, 1 the right or bottom. */
    centerX: number;
    centerY: number;
    /** Width of the screen as a share of the window's width. */
    width: number;
    /** Area of the screen's projection as a share of the window's area (not clipped to the window). */
    area: number;
}

/** The screen's corners in the camera's frame, then the share of the window they cover. */
export function screenInFrame(camera: THREE.Camera, screen: THREE.Mesh): ScreenInFrame {
    camera.updateMatrixWorld(true);
    screen.updateMatrixWorld(true);
    const { width, height } = (screen.geometry as THREE.PlaneGeometry).parameters;
    const corners = [
        [-width / 2, -height / 2],
        [width / 2, -height / 2],
        [width / 2, height / 2],
        [-width / 2, height / 2],
    ].map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(screen.matrixWorld).project(camera));

    const xs = corners.map(corner => corner.x);
    const ys = corners.map(corner => corner.y);
    // The projection is in normalized device coordinates, from -1 to 1 on both axes.
    const area = Math.abs(
        corners.reduce((sum, corner, index) => {
            const next = corners[(index + 1) % corners.length];
            return sum + corner.x * next.y - next.x * corner.y;
        }, 0)
    ) / 2;

    return {
        centerX: (xs.reduce((a, b) => a + b, 0) / 4 + 1) / 2,
        centerY: (1 - ys.reduce((a, b) => a + b, 0) / 4) / 2,
        width: (Math.max(...xs) - Math.min(...xs)) / 2,
        area: area / 4,
    };
}

/** An object's box on the screen, as shares of the window (0..1, y down). */
export interface RectInFrame {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

/**
 * The box of an object in the frame (T10: the Experience panel must not cover the cube on the desk).
 * It projects the eight corners of the object's bounding box, so it is a box around the object.
 */
export function objectInFrame(camera: THREE.Camera, object: THREE.Object3D): RectInFrame {
    camera.updateMatrixWorld(true);
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object);
    const corners: THREE.Vector3[] = [];
    for (const x of [box.min.x, box.max.x]) {
        for (const y of [box.min.y, box.max.y]) {
            for (const z of [box.min.z, box.max.z]) {
                corners.push(new THREE.Vector3(x, y, z).project(camera));
            }
        }
    }
    const xs = corners.map(corner => corner.x);
    const ys = corners.map(corner => corner.y);
    return {
        left: (Math.min(...xs) + 1) / 2,
        right: (Math.max(...xs) + 1) / 2,
        top: (1 - Math.max(...ys)) / 2,
        bottom: (1 - Math.min(...ys)) / 2,
    };
}
