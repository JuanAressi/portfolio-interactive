// What the scene inventory checks the camera path with. Shared by the ?debug=perf diagnostics and
// by the bake, which uses what no camera ever sees to leave it out of the lightmaps.
import type * as THREE from 'three';
import type { CameraLayout } from './camera-poses.ts';

// Viewports the camera path is checked from. The phone uses the native layout's poses. The
// ultrawide one has the widest frustum a visitor is likely to have: anything the narrower
// viewports see is inside it, so it is what makes a face safe to delete.
export const INVENTORY_VIEWPORTS: Array<{ name: string; aspect: number; layout: CameraLayout }> = [
    { name: 'desktop', aspect: 1440 / 900, layout: 'desktop' },
    { name: 'ultrawide', aspect: 2560 / 1080, layout: 'desktop' },
    { name: 'mobile', aspect: 390 / 844, layout: 'native' },
];

// Meshes with fewer indices than this are checked triangle by triangle.
const FACE_LEVEL_MAX_INDICES = 1500;

// What is built in code is a few hundred triangles; the models are checked per mesh.
export function isFaceLevel(mesh: THREE.Mesh): boolean {
    return (
        mesh.userData.bakeGroup !== 'props' &&
        (mesh.geometry.getIndex()?.count ?? mesh.geometry.getAttribute('position').count) <
            FACE_LEVEL_MAX_INDICES
    );
}
