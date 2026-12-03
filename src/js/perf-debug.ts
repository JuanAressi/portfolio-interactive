// window.__perf: what the renderer is doing, read by `npm run scene:profile`. Loaded by
// scene.js only when the URL has ?debug=perf, so a normal visit never downloads or runs it.
import * as THREE from 'three';
import { cameraPathPose } from './camera-poses.ts';
import { objectInFrame, screenInFrame } from './monitor-screen.ts';
import { monitorLightUniforms, setMonitorLight } from './monitor-light.ts';
import { INVENTORY_VIEWPORTS, isFaceLevel } from './inventory-config.ts';
import { buildInventory, type Inventory } from './scene-inventory.ts';

export interface PerfDebugContext {
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    parts: { monitor: THREE.Object3D };
    /** The scroll controller's last frame: where the eased scroll is, and whether it has settled. */
    scrollFrame: () => { scrollY: number; settled: boolean; anchors?: number[]; stops?: number[] } | null;
}

export interface DrawStats {
    calls: number;
    triangles: number;
}

export interface FrameInfo extends DrawStats {
    /** The shadow maps' share of the totals. three.js resets its counters after them. */
    shadow: DrawStats;
    /** The picture on screen alone. */
    main: DrawStats;
    lines: number;
    points: number;
}

export interface PerfSnapshot {
    frame: FrameInfo;
    memory: { geometries: number; textures: number };
    programs: number;
    meshes: number;
    renderer: {
        width: number;
        height: number;
        pixelRatio: number;
        shadowMap: boolean;
    };
}

export interface PerfRecording {
    /** Time between animation frames, in ms. */
    frameMs: number[];
    /** Time of each renderer.render, with the GPU work waited for (gl.finish), in ms. */
    renderMs: number[];
    /** The renders made while recording (the loop skips frames once the picture is still). */
    frames: FrameInfo[];
}

// The baked room is one GLB (room.glb); the monitor is made in code.
function originOfMesh(mesh: THREE.Mesh, { monitor }: PerfDebugContext['parts']): string {
    for (let node: THREE.Object3D | null = mesh; node; node = node.parent) {
        if (node === monitor) return 'monitor.js';
        if (node.parent?.type === 'Scene' && node.name) return `${node.name}.glb`;
    }
    return 'unknown';
}

export function installPerfDebug({ renderer, scene, camera, parts, scrollFrame }: PerfDebugContext): void {
    const gl = renderer.getContext();
    let recording: PerfRecording | null = null;
    let lastFrame: FrameInfo = emptyFrame();
    // Filled by the shadow-map wrapper while the render that owns it is running.
    let shadowStats: DrawStats = { calls: 0, triangles: 0 };

    function emptyFrame(): FrameInfo {
        const none = { calls: 0, triangles: 0 };
        return { ...none, shadow: none, main: none, lines: 0, points: 0 };
    }

    const render = renderer.render.bind(renderer);
    const renderShadows = renderer.shadowMap.render.bind(renderer.shadowMap);

    renderer.shadowMap.render = (...args: Parameters<typeof renderShadows>) => {
        const { calls, triangles } = renderer.info.render;
        renderShadows(...args);
        // renderer.info resets right after this, so the shadow passes only live here.
        shadowStats = {
            calls: renderer.info.render.calls - calls,
            triangles: renderer.info.render.triangles - triangles,
        };
    };

    renderer.render = (...args: Parameters<typeof render>) => {
        shadowStats = { calls: 0, triangles: 0 };
        const start = performance.now();
        render(...args);
        // Waiting for the GPU makes the time the whole frame's, not just the submission's. Only
        // while recording: the rest of the time the page behaves as it does for anyone else.
        if (recording) gl.finish();
        const elapsed = performance.now() - start;

        const { calls, triangles, lines, points } = renderer.info.render;
        lastFrame = {
            calls: calls + shadowStats.calls,
            triangles: triangles + shadowStats.triangles,
            lines,
            points,
            shadow: shadowStats,
            main: { calls, triangles },
        };
        if (recording) {
            recording.renderMs.push(elapsed);
            recording.frames.push(lastFrame);
        }
    };

    let frameLoop = 0;
    let lastTimestamp = 0;

    function sampleFrames(timestamp: number): void {
        if (recording && lastTimestamp) recording.frameMs.push(timestamp - lastTimestamp);
        lastTimestamp = timestamp;
        frameLoop = requestAnimationFrame(sampleFrames);
    }

    function countMeshes(): number {
        let meshes = 0;
        scene.traverse(object => {
            if ((object as THREE.Mesh).isMesh) meshes += 1;
        });
        return meshes;
    }

    const api = {
        snapshot(): PerfSnapshot {
            const size = renderer.getSize(new THREE.Vector2());
            return {
                frame: lastFrame,
                memory: {
                    geometries: renderer.info.memory.geometries,
                    textures: renderer.info.memory.textures,
                },
                programs: renderer.info.programs?.length ?? 0,
                meshes: countMeshes(),
                renderer: {
                    width: size.x,
                    height: size.y,
                    pixelRatio: renderer.getPixelRatio(),
                    shadowMap: renderer.shadowMap.enabled,
                },
            };
        },
        start(): void {
            recording = { frameMs: [], renderMs: [], frames: [] };
            lastTimestamp = 0;
            cancelAnimationFrame(frameLoop);
            frameLoop = requestAnimationFrame(sampleFrames);
        },
        stop(): PerfRecording {
            cancelAnimationFrame(frameLoop);
            const result = recording ?? { frameMs: [], renderMs: [], frames: [] };
            recording = null;
            return result;
        },
        /** The eased scroll of the last frame, and whether it and the camera have settled (T7b). */
        scroll: () => scrollFrame(),
        /** Where the camera is and the direction it looks at, now (`npm run camera:measure`). */
        camera() {
            return {
                position: camera.position.toArray(),
                direction: camera.getWorldDirection(new THREE.Vector3()).toArray(),
            };
        },
        /** The light the screen gives the room now: its color and intensity (T9: the project's color). */
        monitorLight() {
            return {
                color: '#' + monitorLightUniforms.uMonitorColor.value.getHexString(),
                intensity: monitorLightUniforms.uMonitorIntensity.value,
            };
        },
        /** Where the monitor's screen lands in the frame now (T7b): the framing rules are checked on it. */
        monitorScreen() {
            return screenInFrame(camera, parts.monitor.userData.screen);
        },
        /** Where the cube on the desk lands in the frame now (T10: the Experience panel must not cover it). */
        cubeInFrame() {
            const cube = scene.getObjectByName('cube-body');
            return cube ? objectInFrame(camera, cube) : null;
        },
        inventory(progressSamples?: number): Inventory {
            return buildInventory(scene, {
                progressSamples,
                poseAt: cameraPathPose,
                viewports: INVENTORY_VIEWPORTS,
                fov: camera.fov,
                near: camera.near,
                far: camera.far,
                faceLevel: isFaceLevel,
                originOf: mesh => originOfMesh(mesh, parts),
            });
        },
    };

    // `__scene` is what a page can ask of the scene; the captures use it to light the room.
    Object.assign(window, { __perf: api, __scene: { setMonitorLight } });
}
