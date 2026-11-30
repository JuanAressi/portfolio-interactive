// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isSoftwareRenderer } from './real-gpu.mjs';

describe('isSoftwareRenderer', () => {
    it('flags the software rasterizers', () => {
        expect(isSoftwareRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))')).toBe(true);
        expect(isSoftwareRenderer('Mesa llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true);
        expect(isSoftwareRenderer('softpipe')).toBe(true);
    });

    it('accepts the hardware renderers', () => {
        expect(
            isSoftwareRenderer('ANGLE (AMD, AMD Radeon RX 5500 XT Direct3D11 vs_5_0 ps_5_0, D3D11)')
        ).toBe(false);
        expect(isSoftwareRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060/PCIe/SSE2, OpenGL 4.6)')).toBe(false);
    });
});
