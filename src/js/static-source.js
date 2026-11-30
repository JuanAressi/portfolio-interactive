// The static part of the scene as it is made: the room, the desk, the models and the cube, with
// their own geometry. A visit never builds it: it loads what `npm run scene:bake` made out of it
// (static-baked.ts). Only ?debug=bake does, so the bake can export it with the lights.
import * as THREE from 'three';
import { addDoorHandles, createDesk } from './desk.js';
import { loadModel } from './load-model.ts';
import { createRoom } from './room.ts';
import { tagModel } from './geometry-parts.ts';
import { CUBE_GLOW_LIGHT_INTENSITY, CUBRAMA_ORANGE, createRubikCube } from './rubik-cube.ts';
import { cameraPoseAt } from './camera-movement.js';

const keyboard = new URL('../assets/models/keyboard.glb', import.meta.url).href;
const mouse = new URL('../assets/models/mouse.glb', import.meta.url).href;
const books = new URL('../assets/models/books.glb', import.meta.url).href;
const roundedChair = new URL('../assets/models/rounded_chair.glb', import.meta.url).href;

const ITEM_COLOR = 0xacbac1;
const TINTED_ITEM = { tint: ITEM_COLOR };
const MATTE_ITEM = { replace: { color: ITEM_COLOR, metalness: 0.1, roughness: 0.8 } };

// The cube stands on the books, with one of its vertical edges (the column under the orange
// corner piece) pointing at the camera of the About section (point 6 of 8 on the scroll).
const CUBE_EDGE = 0.055;
const CUBE_PROGRESS = 0.75;

/** The y of the highest point of `target` under the footprint of the cube, by shooting down. */
function topUnder(target, center, yaw) {
    const raycaster = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const half = CUBE_EDGE / 2;
    let top = -Infinity;
    for (const [dx, dz] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const offset = new THREE.Vector3(dx * half, 0, dz * half).applyAxisAngle(
            new THREE.Vector3(0, 1, 0),
            yaw
        );
        raycaster.set(new THREE.Vector3(center.x + offset.x, 5, center.z + offset.z), down);
        const [hit] = raycaster.intersectObject(target, true);
        if (hit) top = Math.max(top, hit.point.y);
    }
    return top;
}

function placeCube(scene, booksModel) {
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(booksModel);
    const center = box.getCenter(new THREE.Vector3());

    // Yaw that turns the cube's (+x, +z) vertical edge toward where the camera is at that progress.
    const camera = new THREE.Vector3();
    cameraPoseAt(CUBE_PROGRESS, 0, camera, new THREE.Vector3());
    const yaw = Math.atan2(camera.x - center.x, camera.z - center.z) - Math.PI / 4;

    const { group, glow } = createRubikCube(CUBE_EDGE);
    group.rotation.y = yaw;
    group.position.set(center.x, topUnder(booksModel, center, yaw) + CUBE_EDGE / 2, center.z);
    scene.add(group);
    scene.updateMatrixWorld(true);

    // An emissive face only shines up: this light, just over it, is what the books and the
    // cube's own sides get of its orange. It exists for the bake alone.
    const light = new THREE.PointLight(CUBRAMA_ORANGE, CUBE_GLOW_LIGHT_INTENSITY, 0, 2);
    light.name = 'cube-glow-light';
    light.position.copy(new THREE.Box3().setFromObject(glow).getCenter(new THREE.Vector3()));
    light.position.y += CUBE_EDGE / 4;
    scene.add(light);
    return group;
}

/**
 * Builds the room, the desk and the props into `scene`. `onChange` is called as pieces arrive;
 * the returned promise resolves once every model is in (a model that fails to load is left out).
 */
export function buildStaticSource({ scene, onChange }) {
    const room = createRoom(0, 0, 0);
    scene.add(room);

    const desk = createDesk(1.29, 0, -2.44);
    desk.scale.set(0.9, 0.9, 0.9);
    scene.add(desk);

    async function addModel(url, options) {
        try {
            const model = await loadModel(url, options);
            tagModel(model, options.name);
            scene.add(model);
            onChange();
            return model;
        } catch (error) {
            console.error('Error cargando GLB:', error);
            return null;
        }
    }

    const loaded = Promise.all([
        addDoorHandles(desk),
        addModel(keyboard, {
            name: 'keyboard',
            position: [1.12, 0.721, -2.095],
            scale: 1.25,
            material: TINTED_ITEM,
        }),
        addModel(mouse, {
            name: 'mouse',
            position: [1.4, 0.711, -2.095],
            scale: 0.04,
            rotation: [0, -1.25, 0],
            material: MATTE_ITEM,
        }),
        addModel(books, {
            name: 'books',
            position: [1.75, 0.698, -2.25],
            scale: 0.066,
            rotation: [0, 0.5, 0],
            material: TINTED_ITEM,
        }),
        addModel(roundedChair, {
            name: 'chair',
            position: [1.4, 0, -1.66],
            scale: 0.3,
            rotation: [0, -2.5, 0],
            material: MATTE_ITEM,
        }),
    ]).then(([, , , booksModel]) => {
        if (booksModel) placeCube(scene, booksModel);
        onChange();
    });

    return { room, desk, loaded };
}
