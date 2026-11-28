import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createBakedMaterial, patchLightmapShader } from './baked-room.ts';
import { monitorLightUniforms } from './monitor-light.ts';

function shaderOf(material: THREE.Material) {
    const shader = {
        uniforms: {} as Record<string, { value: unknown }>,
        fragmentShader: THREE.ShaderLib.basic.fragmentShader,
        vertexShader: '',
    };
    material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
    return shader;
}

describe('the baked room material', () => {
    const base = new THREE.Texture();
    const monitor = new THREE.Texture();
    const material = createBakedMaterial(base, monitor, { base: 0.5, monitor: 0.25 });

    it('is lit by its lightmap alone: a basic material, with vertex colors for the albedo', () => {
        expect(material.type).toBe('MeshBasicMaterial');
        expect(material.vertexColors).toBe(true);
        expect(material.lightMap).toBe(base);
    });

    it('adds the monitor lightmap, scaled by the color and the intensity of the screen', () => {
        const { fragmentShader, uniforms } = shaderOf(material);

        expect(fragmentShader).toContain('texture2D( monitorMap, vLightMapUv )');
        expect(fragmentShader).toContain('uMonitorColor * uMonitorIntensity');
        // MeshBasicMaterial's own lightmap line divides by π: the file's scale replaces that.
        expect(fragmentShader).not.toContain('RECIPROCAL_PI;\n\n\t#else');
        expect(fragmentShader).toContain('lightMapTexel.rgb * uBaseScale');
        expect(uniforms.monitorMap.value).toBe(monitor);
        expect(uniforms.uBaseScale.value).toBe(0.5);
        expect(uniforms.uMonitorScale.value).toBe(0.25);
    });

    it('shares the screen light with every material: setMonitorLight moves them all', () => {
        const { uniforms } = shaderOf(material);
        const other = shaderOf(createBakedMaterial(base, monitor, { base: 1, monitor: 1 })).uniforms;

        expect(uniforms.uMonitorColor).toBe(monitorLightUniforms.uMonitorColor);
        expect(uniforms.uMonitorIntensity).toBe(monitorLightUniforms.uMonitorIntensity);
        expect(other.uMonitorIntensity).toBe(uniforms.uMonitorIntensity);
    });

    it('says so when three.js no longer has the line it patches', () => {
        expect(() => patchLightmapShader({ uniforms: {}, fragmentShader: 'void main() {}' })).toThrow(
            /no longer has the lightmap line/
        );
    });
});
