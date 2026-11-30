// The static scene as `npm run scene:bake` leaves it: the room, the desk and what is on it in one
// mesh (and the chair, the one piece the light tier can leave out) with two lightmaps instead of
// lights and shadows. Draws albedo × (base lightmap + monitor lightmap × the color and intensity of
// the screen), no lights involved.
import * as THREE from 'three';
import { loadGltf } from './load-model.ts';
import { monitorLightUniforms } from './monitor-light.ts';
import { CUBRAMA_ORANGE } from './rubik-cube.ts';

const roomUrl = new URL('../assets/models/room.glb', import.meta.url).href;

export type LightmapSize = 1024 | 2048;

const LIGHTMAPS: Record<LightmapSize, { base: string; monitor: string }> = {
    2048: {
        base: new URL('../assets/lightmaps/room-base-2048.webp', import.meta.url).href,
        monitor: new URL('../assets/lightmaps/room-monitor-2048.webp', import.meta.url).href,
    },
    1024: {
        base: new URL('../assets/lightmaps/room-base-1024.webp', import.meta.url).href,
        monitor: new URL('../assets/lightmaps/room-monitor-1024.webp', import.meta.url).href,
    },
};

/** The lightmap is the file's second uv set (uv1): the first is for albedo textures. */
const LIGHTMAP_CHANNEL = 1;

export interface LightmapScales {
    /** What a value of 1 in the texture is worth in radiance: the file holds 8 bits. */
    base: number;
    monitor: number;
}

/**
 * MeshBasicMaterial only knows one lightmap and divides it by π. This is its lightmap line, with
 * the second one added, so the material gets the rest of the pipeline (vertex colors, tone
 * mapping, color space) for free.
 */
export function patchLightmapShader(shader: { uniforms: Record<string, unknown>; fragmentShader: string }) {
    const line = 'reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity * RECIPROCAL_PI;';
    if (!shader.fragmentShader.includes(line)) {
        throw new Error('MeshBasicMaterial no longer has the lightmap line the baked room patches.');
    }
    shader.fragmentShader = shader.fragmentShader
        .replace(
            'uniform float opacity;',
            `uniform float opacity;
uniform sampler2D monitorMap;
uniform float uBaseScale;
uniform float uMonitorScale;
uniform vec3 uMonitorColor;
uniform float uMonitorIntensity;
uniform float uExposure;
uniform float uOwnLight;`
        )
        .replace(
            line,
            `reflectedLight.indirectDiffuse += (lightMapTexel.rgb * uBaseScale
    + texture2D( monitorMap, vLightMapUv ).rgb * uMonitorScale * uMonitorColor * uMonitorIntensity) * uExposure
    + uOwnLight;`
        );
}

/**
 * The cube's own floor of light, in the lightmap's units, added to what the room gives its pieces.
 * Tuned on the About capture (`docs/perf/bake-cube-crop.png`): the stickers' sRGB luminance.
 */
export const CUBE_OWN_LIGHT = 0.138;

/** Shared by every baked material: the tier sets it (scene-tier.ts). */
const roomExposure = { value: 1 };

export function setRoomExposure(value: number): void {
    roomExposure.value = value;
}

/**
 * `ownLight` is a floor of light that the mesh gives itself, the same for every texel, in the
 * lightmap's units (it is multiplied by the albedo like the lightmap is). The room has none; the
 * cube has a little, so its greys read in a room that is dark where the cube sits.
 */
export function createBakedMaterial(
    base: THREE.Texture,
    monitor: THREE.Texture,
    scales: LightmapScales,
    ownLight = 0
): THREE.MeshBasicMaterial {
    // The room is a box seen from inside and the floor a single plane: no culling to get wrong.
    const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    material.lightMap = base;

    material.onBeforeCompile = shader => {
        shader.uniforms.monitorMap = { value: monitor };
        shader.uniforms.uBaseScale = { value: scales.base };
        shader.uniforms.uMonitorScale = { value: scales.monitor };
        shader.uniforms.uMonitorColor = monitorLightUniforms.uMonitorColor;
        shader.uniforms.uMonitorIntensity = monitorLightUniforms.uMonitorIntensity;
        shader.uniforms.uExposure = roomExposure;
        shader.uniforms.uOwnLight = { value: ownLight };
        patchLightmapShader(shader);
    };
    return material;
}

function loadLightmap(url: string): Promise<THREE.Texture> {
    return new Promise((resolve, reject) => {
        new THREE.TextureLoader().load(
            url,
            texture => {
                texture.colorSpace = THREE.SRGBColorSpace;
                // uvs come from a glTF: v = 0 is the top of the image.
                texture.flipY = false;
                texture.channel = LIGHTMAP_CHANNEL;
                resolve(texture);
            },
            undefined,
            reject
        );
    });
}

export interface BakedRoom {
    group: THREE.Group;
    /** Hidden by the light tier: the camera of a phone never sees it. */
    chair: THREE.Object3D | null;
}

export async function loadBakedRoom(size: LightmapSize): Promise<BakedRoom> {
    const [gltf, base, monitor] = await Promise.all([
        loadGltf(roomUrl),
        loadLightmap(LIGHTMAPS[size].base),
        loadLightmap(LIGHTMAPS[size].monitor),
    ]);

    const scales = gltf.scene.userData.lightmaps as { base: { scale: number }; monitor: { scale: number } };
    const baked = createBakedMaterial(base, monitor, {
        base: scales.base.scale,
        monitor: scales.monitor.scale,
    });
    // The cube's pieces get the same lightmaps and their own floor of light (see CUBE_OWN_LIGHT).
    const cubeBody = createBakedMaterial(base, monitor, { base: scales.base.scale, monitor: scales.monitor.scale }, CUBE_OWN_LIGHT);
    // Its orange is the brand's, as it is: no lightmap and no tone mapping on it.
    const glow = new THREE.MeshBasicMaterial({ color: CUBRAMA_ORANGE, toneMapped: false });

    let chair: THREE.Object3D | null = null;
    gltf.scene.traverse(object => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.material = mesh.name === 'cube-glow' ? glow : mesh.name === 'cube-body' ? cubeBody : baked;
        // What is lit is in the texture: nothing here casts or receives anything.
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        if (mesh.name === 'chair') chair = mesh;
    });

    const group = new THREE.Group();
    group.name = 'room';
    group.add(...gltf.scene.children);
    return { group, chair };
}
