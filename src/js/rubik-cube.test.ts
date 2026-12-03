import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CUBRAMA_ORANGE, STICKER_COLOR, createRubikCube } from './rubik-cube.ts';

function trianglesOf(mesh: THREE.Mesh): number {
    return mesh.geometry.getAttribute('position').count / 3;
}

describe('rubik cube', () => {
    const { group, body, glow } = createRubikCube(0.06);

    it('is two static meshes, named for the bake', () => {
        const meshes: THREE.Mesh[] = [];
        group.traverse(child => {
            if ((child as THREE.Mesh).isMesh) meshes.push(child as THREE.Mesh);
        });

        expect(meshes.map(mesh => mesh.name)).toEqual(['cube-body', 'cube-glow']);
        for (const mesh of meshes) expect(mesh.userData).toMatchObject({ static: true, bakeGroup: 'props' });
    });

    it('is low poly: a 3×3 with its pieces chamfered once', () => {
        expect(trianglesOf(body) + trianglesOf(glow)).toBeLessThan(1200);
        expect(trianglesOf(body)).toBeGreaterThan(800);
    });

    it('has the size it is asked for', () => {
        new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3()).toArray().forEach(side => {
            expect(side).toBeCloseTo(0.06, 4);
        });
    });

    it('is grey everywhere but the one lit sticker', () => {
        const colors = body.geometry.getAttribute('color');
        for (let i = 0; i < colors.count; i++) {
            expect(colors.getX(i)).toBeCloseTo(colors.getY(i), 5);
            expect(colors.getY(i)).toBeCloseTo(colors.getZ(i), 5);
        }
    });

    it('lights only the top of the corner piece, in the brand orange, facing up', () => {
        const normal = glow.geometry.getAttribute('normal');
        const position = glow.geometry.getAttribute('position');
        const orange = new THREE.Color(CUBRAMA_ORANGE);
        const color = glow.geometry.getAttribute('color');

        expect(trianglesOf(glow)).toBe(2);
        expect(glow.userData.emissive).toBe(CUBRAMA_ORANGE);
        for (let i = 0; i < normal.count; i++) {
            expect(normal.getY(i)).toBe(1);
            expect(color.getX(i)).toBeCloseTo(orange.r, 5);
            // On the top layer, on the side of the corner (+x, +z).
            expect(position.getY(i)).toBeGreaterThan(0.01);
            expect(position.getX(i)).toBeGreaterThan(0.01);
            expect(position.getZ(i)).toBeGreaterThan(0.01);
        }
    });

    it('has its grooves in a dark grey, not black', () => {
        const colors = body.geometry.getAttribute('color');
        const normals = body.geometry.getAttribute('normal');
        // Chamfers point between two faces: their normal has two components.
        let checked = 0;
        for (let i = 0; i < colors.count; i++) {
            const nonZero = [normals.getX(i), normals.getY(i), normals.getZ(i)].filter(v => Math.abs(v) > 0.01);
            if (nonZero.length < 2) continue;
            checked++;
            expect(colors.getX(i)).toBeCloseTo(new THREE.Color(0x3a3a3a).r, 5);
        }
        expect(checked).toBeGreaterThan(0);
    });

    it('has every other sticker in one neutral medium grey: the shading is the room\'s light', () => {
        const colors = body.geometry.getAttribute('color');
        const normals = body.geometry.getAttribute('normal');
        const seen = new Map<string, string>();
        for (let i = 0; i < colors.count; i++) {
            const axis = ['x', 'y', 'z'].find((_, a) => Math.abs([normals.getX(i), normals.getY(i), normals.getZ(i)][a]) === 1);
            if (!axis) continue;
            const sign = [normals.getX(i), normals.getY(i), normals.getZ(i)].find(v => Math.abs(v) === 1)! > 0 ? '+' : '-';
            seen.set(sign + axis, `#${new THREE.Color().setRGB(colors.getX(i), colors.getY(i), colors.getZ(i)).getHexString()}`);
        }

        const grey = `#${new THREE.Color(STICKER_COLOR).getHexString()}`;
        expect([...seen.keys()].sort()).toEqual(['+x', '+y', '+z', '-x', '-y', '-z']);
        expect(new Set(seen.values())).toEqual(new Set([grey]));
    });
});
