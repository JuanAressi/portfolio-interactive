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
