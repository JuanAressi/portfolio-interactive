import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createMonitorLight, MONITOR_WHITE } from './monitor-light.ts';

function setup(reducedMotion = false) {
    let time = 0;
    let pending: ((now: number) => void) | null = null;
    let changes = 0;
    const uniforms = {
        uMonitorColor: { value: MONITOR_WHITE.clone() },
        uMonitorIntensity: { value: 0 },
    };
    const light = createMonitorLight(uniforms, {
        now: () => time,
        schedule: callback => {
            pending = callback;
            return 1;
        },
        cancel: () => {
            pending = null;
        },
        prefersReducedMotion: () => reducedMotion,
        onChange: () => {
            changes += 1;
        },
    });
    /** Moves the clock and runs the frame that was waiting. */
    const advance = (ms: number) => {
        time += ms;
        const callback = pending;
        pending = null;
        callback?.(time);
    };
    return { uniforms, light, advance, changes: () => changes, hasFrame: () => pending !== null };
}

describe('setMonitorLight', () => {
    it('takes 400 ms to get there, drawing every frame on the way', () => {
        const { uniforms, light, advance, changes, hasFrame } = setup();

        light.set(0x38bdf8, 1);
        expect(uniforms.uMonitorIntensity.value).toBe(0);

        advance(200);
        expect(uniforms.uMonitorIntensity.value).toBeGreaterThan(0.5);
        expect(uniforms.uMonitorIntensity.value).toBeLessThan(1);
        expect(hasFrame()).toBe(true);

        advance(200);
        expect(uniforms.uMonitorIntensity.value).toBe(1);
        expect(uniforms.uMonitorColor.value.getHex()).toBe(new THREE.Color(0x38bdf8).getHex());
        expect(hasFrame()).toBe(false);
        expect(changes()).toBe(2);
    });

    it('starts the next change from where the last one was', () => {
        const { uniforms, light, advance } = setup();

        light.set(0x38bdf8, 1);
        advance(100);
        const midway = uniforms.uMonitorIntensity.value;
        light.set(0xfb7185, 0);
        advance(100);

        expect(uniforms.uMonitorIntensity.value).toBeLessThan(midway);
        advance(300);
        expect(uniforms.uMonitorIntensity.value).toBe(0);
        expect(uniforms.uMonitorColor.value.getHex()).toBe(new THREE.Color(0xfb7185).getHex());
    });

    it('is immediate with prefers-reduced-motion', () => {
        const { uniforms, light, hasFrame, changes } = setup(true);

        light.set(0xfb7185, 2);

        expect(uniforms.uMonitorIntensity.value).toBe(2);
        expect(uniforms.uMonitorColor.value.getHex()).toBe(new THREE.Color(0xfb7185).getHex());
        expect(hasFrame()).toBe(false);
        expect(changes()).toBe(1);
    });

    it('takes the duration it is given, and none for 0', () => {
        const { uniforms, light, advance } = setup();

        light.set(0xffffff, 1, { duration: 350 });
        advance(350);
        expect(uniforms.uMonitorIntensity.value).toBe(1);

        light.set(0xffffff, 0, { duration: 0 });
        expect(uniforms.uMonitorIntensity.value).toBe(0);
    });

    it('never goes below zero', () => {
        const { uniforms, light } = setup(true);

        light.set(0xffffff, -3);

        expect(uniforms.uMonitorIntensity.value).toBe(0);
    });
});
