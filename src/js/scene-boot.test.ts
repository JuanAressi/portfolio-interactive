import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { afterFirstPaint, readRendererName, supportsWebGL2, wantsSaveData } from './scene-boot.ts';

describe('afterFirstPaint', () => {
    let paint: () => void;
    let disconnect: ReturnType<typeof vi.fn>;
    let observe: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        disconnect = vi.fn();
        observe = vi.fn();
        vi.stubGlobal(
            'PerformanceObserver',
            class {
                observe = observe;
                disconnect = disconnect;
                constructor(callback: (entries: unknown, observer: unknown) => void) {
                    paint = () => callback([], this);
                }
            }
        );
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it('waits for an idle period that starts after the paint', () => {
        const idle = vi.fn();
        vi.stubGlobal('requestIdleCallback', idle);
        const callback = vi.fn();

        afterFirstPaint(callback);
        expect(observe).toHaveBeenCalledWith({ type: 'paint', buffered: true });
        expect(idle).not.toHaveBeenCalled();

        paint();
        expect(idle).toHaveBeenCalledWith(callback, { timeout: 1500 });
        expect(callback).not.toHaveBeenCalled();
    });

    it('stops listening after the first paint', () => {
        vi.stubGlobal('requestIdleCallback', vi.fn());

        afterFirstPaint(vi.fn());
        paint();

        expect(disconnect).toHaveBeenCalledOnce();
    });

    it('falls back to a timer where requestIdleCallback does not exist', () => {
        vi.useFakeTimers();
        expect('requestIdleCallback' in window).toBe(false);
        const callback = vi.fn();

        afterFirstPaint(callback);
        paint();
        expect(callback).not.toHaveBeenCalled();

        vi.runAllTimers();
        expect(callback).toHaveBeenCalledOnce();
    });
});

describe('supportsWebGL2', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('is false when the browser gives no webgl2 context', () => {
        const getContext = vi
            .spyOn(HTMLCanvasElement.prototype, 'getContext')
            .mockReturnValue(null);

        expect(supportsWebGL2()).toBe(false);
        expect(getContext).toHaveBeenCalledWith('webgl2');
    });

    it('is true when it does', () => {
        // A context with no lose extension: the probe still answers yes, and releases nothing.
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ getExtension: () => null } as never);

        expect(supportsWebGL2()).toBe(true);
    });
});

describe('wantsSaveData', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('is true only when the browser reports saveData', () => {
        vi.stubGlobal('navigator', { connection: { saveData: true } });
        expect(wantsSaveData()).toBe(true);
    });

    it('is false without a connection or without the flag', () => {
        vi.stubGlobal('navigator', {});
        expect(wantsSaveData()).toBe(false);
        vi.stubGlobal('navigator', { connection: { saveData: false } });
        expect(wantsSaveData()).toBe(false);
    });
});

describe('readRendererName', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('is undefined when there is no webgl2 context', () => {
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
        expect(readRendererName()).toBeUndefined();
    });

    it('reads the unmasked renderer and releases the probe context', () => {
        const loseContext = vi.fn();
        const gl = {
            UNMASKED_RENDERER_WEBGL: 0x9246,
            getExtension: vi.fn((name: string) => {
                if (name === 'WEBGL_debug_renderer_info') return { UNMASKED_RENDERER_WEBGL: 0x9246 };
                if (name === 'WEBGL_lose_context') return { loseContext };
                return null;
            }),
            getParameter: vi.fn(() => 'ANGLE (NVIDIA GeForce RTX 3060)'),
        };
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(gl as never);

        expect(readRendererName()).toBe('ANGLE (NVIDIA GeForce RTX 3060)');
        expect(loseContext).toHaveBeenCalled();
    });
});
