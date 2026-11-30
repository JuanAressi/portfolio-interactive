// window.__bake: what `npm run scene:bake` takes out of the scene to light it in Blender. Loaded by
// scene.js only when the URL has ?debug=bake, together with the scene's source (static-source.js).
//
// - The geometry of everything static, in world space, as a GLB: the meshes the camera sees
//   (they get a place in the lightmaps and go to the runtime file) and the faces it never sees
//   (`bakeOnly`: they only occlude light, as the walls and the desk did in the shadow maps).
//   The monitor goes along as an occluder too, though it stays dynamic.
// - The lights: position, color, intensity and type, in what three.js uses, and which lightmap
//   each belongs to.
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { cameraPathPose } from './camera-poses.ts';
import { plainGeometry } from './geometry-parts.ts';
import { INVENTORY_VIEWPORTS, isFaceLevel } from './inventory-config.ts';
import { MONITOR_BAKE_INTENSITY } from './monitor-light.ts';
import { buildInventory } from './scene-inventory.ts';

export type LightmapName = 'base' | 'monitor';

export interface ExportedMesh {
    name: string;
    bakeGroup: string;
    /** Never seen by the camera: only blocks light. */
    bakeOnly: boolean;
    /** It is lit, and shows, by itself: the orange of the cube. Linear rgb. */
    emissive?: [number, number, number];
}

export interface ExportedLight {
    name: string;
    type: 'SpotLight' | 'PointLight' | 'DirectionalLight' | 'HemisphereLight';
    /** The lightmap its light goes to. `none`: it only lights the monitor's own parts. */
    lightmap: LightmapName | 'none';
    color: [number, number, number];
    groundColor?: [number, number, number];
    intensity: number;
    position: [number, number, number];
    /** Where it points to (spot and directional lights). */
    target?: [number, number, number];
    angle?: number;
    penumbra?: number;
    decay?: number;
    distance?: number;
}

export interface BakeExport {
    /** The geometry, as a base64 GLB. */
    glb: string;
    meshes: ExportedMesh[];
    lights: ExportedLight[];
    stats: { hiddenTriangles: number; visibleTriangles: number; occluderTriangles: number };
}

const rgb = (color: THREE.Color): [number, number, number] => [color.r, color.g, color.b];
const vec = (vector: THREE.Vector3): [number, number, number] => [vector.x, vector.y, vector.z];

function worldGeometry(mesh: THREE.Mesh): THREE.BufferGeometry {
    const source = mesh.geometry;
    const geometry = plainGeometry(source);
    const color = source.getAttribute('color');
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
    const albedo = material.color ?? new THREE.Color(1, 1, 1);
    const count = geometry.getAttribute('position').count;

    // The albedo of each point, so one material can draw the whole room.
    const values = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        values[i * 3] = color ? color.getX(i) : albedo.r;
        values[i * 3 + 1] = color ? color.getY(i) : albedo.g;
        values[i * 3 + 2] = color ? color.getZ(i) : albedo.b;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(values, 3));
    return geometry.applyMatrix4(mesh.matrixWorld);
}

/** The triangles of `geometry` (indexed) at `indices`, or all but them, as their own geometry. */
function pickTriangles(geometry: THREE.BufferGeometry, indices: Set<number>, keep: boolean): THREE.BufferGeometry {
    const source = geometry.getIndex()!;
    const picked: number[] = [];
    for (let triangle = 0; triangle < source.count / 3; triangle++) {
        if (indices.has(triangle) !== keep) continue;
        picked.push(source.getX(triangle * 3), source.getX(triangle * 3 + 1), source.getX(triangle * 3 + 2));
    }
    const result = geometry.clone();
    result.setIndex(picked);
    return result;
}

function triangleCount(geometry: THREE.BufferGeometry): number {
    return (geometry.getIndex()?.count ?? geometry.getAttribute('position').count) / 3;
}

function exportLights(scene: THREE.Scene): ExportedLight[] {
    const lights: ExportedLight[] = [];
    scene.traverse(object => {
        const light = object as THREE.Light;
        if (!light.isLight) return;
        const base = {
            name: light.name || light.type,
            color: rgb(light.color),
            intensity: light.intensity,
            position: vec(light.getWorldPosition(new THREE.Vector3())),
        };

        if (light.name.startsWith('monitor-line-light')) {
            // Four thin area lights that draw the glowing edge of the bezel: they never reach
            // anything but the monitor, which is not baked.
            return;
        }
        if ((light as THREE.HemisphereLight).isHemisphereLight) {
            lights.push({
                ...base,
                type: 'HemisphereLight',
                lightmap: 'base',
                groundColor: rgb((light as THREE.HemisphereLight).groundColor),
            });
        } else if ((light as THREE.DirectionalLight).isDirectionalLight) {
            const { target } = light as THREE.DirectionalLight;
            lights.push({
                ...base,
                type: 'DirectionalLight',
                lightmap: 'base',
                target: vec(target.getWorldPosition(new THREE.Vector3())),
            });
        } else if ((light as THREE.PointLight).isPointLight) {
            lights.push({ ...base, type: 'PointLight', lightmap: 'base', decay: (light as THREE.PointLight).decay });
        } else if ((light as THREE.SpotLight).isSpotLight) {
            const spot = light as THREE.SpotLight;
            const isScreen = light.name === 'monitor-glow-light';
            lights.push({
                ...base,
                // The screen's light is baked at a fixed intensity: what is asked at run time
                // multiplies it.
                intensity: isScreen ? MONITOR_BAKE_INTENSITY : base.intensity,
                type: 'SpotLight',
                lightmap: isScreen ? 'monitor' : 'base',
                target: vec(spot.target.getWorldPosition(new THREE.Vector3())),
                angle: spot.angle,
                penumbra: spot.penumbra,
                decay: spot.decay,
                distance: spot.distance,
            });
        }
    });
    return lights;
}

function toBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
}

export interface BakeExportContext {
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    /** Resolves once everything the source builds is in the scene. */
    ready: () => Promise<unknown> | undefined;
}

export function installBakeExport({ scene, camera, ready }: BakeExportContext): void {
    async function run(): Promise<BakeExport> {
        // The source is made after this module loads.
        let loaded = ready();
        while (!loaded) {
            await new Promise(resolve => setTimeout(resolve, 100));
            loaded = ready();
        }
        await loaded;
        scene.updateMatrixWorld(true);

        // What no camera of the path ever sees, per mesh checked face by face.
        const hidden = new Map<THREE.Mesh, Set<number>>();
        buildInventory(scene, {
            poseAt: cameraPathPose,
            viewports: INVENTORY_VIEWPORTS,
            fov: camera.fov,
            near: camera.near,
            far: camera.far,
            faceLevel: isFaceLevel,
            originOf: () => '',
            onHiddenTriangles: (mesh, triangles) => hidden.set(mesh, new Set(triangles)),
        });

        const material = new THREE.MeshStandardMaterial({ vertexColors: true });
        const root = new THREE.Group();
        const meshes: ExportedMesh[] = [];
        const stats = { hiddenTriangles: 0, visibleTriangles: 0, occluderTriangles: 0 };

        function add(name: string, geometry: THREE.BufferGeometry, info: Omit<ExportedMesh, 'name'>) {
            if (triangleCount(geometry) === 0) return;
            const mesh = new THREE.Mesh(geometry, material);
            mesh.name = name;
            // Also in the glb itself (as extras), for whoever opens it.
            mesh.userData = { bakeGroup: info.bakeGroup, bakeOnly: info.bakeOnly };
            root.add(mesh);
            meshes.push({ name, ...info });
            if (info.bakeOnly) stats.occluderTriangles += triangleCount(geometry);
            else stats.visibleTriangles += triangleCount(geometry);
        }

        scene.traverse(object => {
            const mesh = object as THREE.Mesh;
            if (!mesh.isMesh || !mesh.visible) return;
            const bakeGroup = mesh.userData.bakeGroup as string | undefined;
            if (!bakeGroup) return;

            if (!mesh.userData.static) {
                // The monitor: it blocks light, and the screen's light comes from it.
                add(mesh.name, worldGeometry(mesh), { bakeGroup, bakeOnly: true });
                return;
            }

            const geometry = worldGeometry(mesh);
            const hiddenTriangles = hidden.get(mesh);
            const emissive = mesh.userData.emissive as number | undefined;

            if (hiddenTriangles?.size) {
                stats.hiddenTriangles += hiddenTriangles.size;
                add(mesh.name, pickTriangles(geometry, hiddenTriangles, false), { bakeGroup, bakeOnly: false });
                add(`${mesh.name}-hidden`, pickTriangles(geometry, hiddenTriangles, true), {
                    bakeGroup,
                    bakeOnly: true,
                });
            } else {
                add(mesh.name, geometry, {
                    bakeGroup,
                    bakeOnly: false,
                    emissive: emissive === undefined ? undefined : rgb(new THREE.Color(emissive)),
                });
            }
        });

        const glb = await new Promise<ArrayBuffer>((resolve, reject) => {
            new GLTFExporter().parse(root, result => resolve(result as ArrayBuffer), reject, {
                binary: true,
            });
        });

        return { glb: toBase64(glb), meshes, lights: exportLights(scene), stats };
    }

    Object.assign(window, { __bake: { export: run } });
}
