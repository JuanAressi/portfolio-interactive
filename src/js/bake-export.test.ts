import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { installBakeExport, type BakeExport } from './bake-export.ts';
import { createHemisphereLight, createSpotLights, createWindowLight } from './lighting.ts';
import { MONITOR_BAKE_INTENSITY } from './monitor-light.ts';
import { createMonitor } from './monitor.js';
import { createRoom } from './room.ts';

async function exportScene(): Promise<BakeExport> {
    const scene = new THREE.Scene();
    scene.add(createRoom());
    const monitor = createMonitor(1.12, 0.988, -2.43);
    scene.add(monitor);

    const { spotLight, spotLight2, target, target2 } = createSpotLights({ shadows: false });
    scene.add(spotLight, spotLight2, target, target2, createHemisphereLight(), createWindowLight({ shadows: false }));

    const camera = new THREE.PerspectiveCamera(75, 1440 / 900, 0.1, 1000);
    installBakeExport({ scene, camera, ready: () => Promise.resolve() });
    return (window as unknown as { __bake: { export: () => Promise<BakeExport> } }).__bake.export();
}

describe('the bake export', () => {
    it('takes the static meshes, the faces nobody sees apart, and the monitor as an occluder', async () => {
        const { meshes, stats } = await exportScene();
        const byName = Object.fromEntries(meshes.map(mesh => [mesh.name, mesh]));

        expect(byName['room-walls']).toMatchObject({ bakeGroup: 'room', bakeOnly: false });
        expect(byName['room-floor']).toMatchObject({ bakeGroup: 'room', bakeOnly: false });
        for (const name of ['monitor-bezel', 'monitor-screen', 'monitor-stand', 'monitor-base']) {
            expect(byName[name]).toMatchObject({ bakeGroup: 'monitor', bakeOnly: true });
        }
        // Whatever the camera never sees only blocks light and takes no room in the lightmaps.
        const hidden = meshes.filter(mesh => mesh.name.endsWith('-hidden'));
        expect(hidden.length).toBeGreaterThan(0);
        expect(hidden.every(mesh => mesh.bakeOnly)).toBe(true);
        expect(stats.hiddenTriangles).toBeGreaterThan(0);
    }, 60_000);

    it('takes every light with its type and which lightmap it goes to, and leaves the bezel lights out', async () => {
        const { lights } = await exportScene();
        const byName = Object.fromEntries(lights.map(light => [light.name, light]));

        expect(byName['room-hemisphere-light']).toMatchObject({ type: 'HemisphereLight', lightmap: 'base' });
        expect(byName['room-window-light']).toMatchObject({ type: 'DirectionalLight', lightmap: 'base', intensity: 0.33 });
        expect(byName['room-spot-key']).toMatchObject({ type: 'SpotLight', lightmap: 'base', intensity: 1 });
        // The screen's light is baked at a fixed intensity, whatever the scene had it at.
        expect(byName['monitor-glow-light']).toMatchObject({
            type: 'SpotLight',
            lightmap: 'monitor',
            intensity: MONITOR_BAKE_INTENSITY,
        });
        expect(lights.some(light => light.name.startsWith('monitor-line-light'))).toBe(false);
    }, 60_000);

    it('writes a binary glb whose meshes carry userData.bakeOnly as extras', async () => {
        const { glb } = await exportScene();
        const binary = atob(glb);

        expect(binary.slice(0, 4)).toBe('glTF');
        expect(binary).toContain('"bakeOnly":true');
        expect(binary).toContain('"bakeOnly":false');
    }, 60_000);
});
