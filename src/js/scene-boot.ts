// When and whether the 3D scene loads. Has to stay free of three.js: it decides if it gets
// downloaded at all.

const IDLE_TIMEOUT_MS = 1500;

export function afterFirstPaint(callback: () => void): void {
    // An animation frame isn't enough: it runs before the paint it belongs to is on screen, and
    // the idle period that follows starts right there.
    new PerformanceObserver((_entries, observer) => {
        observer.disconnect();
        if ('requestIdleCallback' in window) {
            requestIdleCallback(callback, { timeout: IDLE_TIMEOUT_MS });
        } else {
            setTimeout(callback, 0);
        }
    }).observe({ type: 'paint', buffered: true });
}

/** Whether the visitor asked to save data (the Save-Data request header, as navigator.connection). */
export function wantsSaveData(): boolean {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    return connection?.saveData === true;
}

/** The unmasked GPU name, read before three.js starts: the quality tier depends on it. */
export function readRendererName(): string | undefined {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return undefined;
    // Firefox deprecates WEBGL_debug_renderer_info (it warns when it is asked for) and says to use RENDERER;
    // the other browsers keep the unmasked name the tiers were tuned with.
    const info = isFirefox() ? null : gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    releaseProbe(gl);
    return name;
}

function isFirefox(): boolean {
    return /Firefox\//.test(navigator.userAgent);
}

// A probe's context is released at once where the browser allows it. Firefox logs a warning for every context
// lost on purpose, and a probe left alive costs nothing there (its limit is far above the two or three we make).
function releaseProbe(gl: WebGL2RenderingContext): void {
    if (isFirefox()) return;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
}

// THREE.WebGLRenderer logs a console.error before throwing when it gets no context, so this has
// to be known beforehand. webgl2 only: it's the one context three.js can render on. The probe's
// context is released at once (outside Firefox, see releaseProbe), so it does not count against the limit.
export function supportsWebGL2(): boolean {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    releaseProbe(gl);
    return true;
}
