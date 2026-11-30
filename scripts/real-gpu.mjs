// Launches Chromium on the machine's real GPU, for the scripts that capture images of the scene
// (`og:generate`, `poster:generate`). Software WebGL (SwiftShader, llvmpipe) draws the same picture
// but with other lighting precision and far slower, so an image made with it is not the site's:
// these scripts refuse to run on it. `scene:profile` follows the same rule.
// The real backend is D3D11 on Windows and GL/EGL elsewhere.

export const REAL_GPU_ARGS =
    process.platform === 'win32'
        ? ['--use-angle=d3d11', '--ignore-gpu-blocklist']
        : ['--use-angle=gl-egl', '--ignore-gpu-blocklist'];

const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe/i;

/** True when the WebGL renderer string names a software rasterizer. */
export function isSoftwareRenderer(renderer) {
    return SOFTWARE_RENDERER.test(renderer);
}

/** The unmasked WebGL renderer of a page, or null when the page has no WebGL. */
export function readRenderer(page) {
    return page.evaluate(() => {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
        if (!gl) return null;
        const info = gl.getExtension('WEBGL_debug_renderer_info');
        return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    });
}

/**
 * Launches Chromium with REAL_GPU_ARGS and checks that WebGL is on the real GPU. Throws (and closes
 * the browser) when there is no WebGL or it is a software renderer.
 * @returns {Promise<{ browser: import('@playwright/test').Browser, renderer: string }>}
 */
export async function launchRealGpu(chromium) {
    const browser = await chromium.launch({ args: REAL_GPU_ARGS });
    try {
        const page = await browser.newPage();
        const renderer = await readRenderer(page);
        await page.close();
        if (!renderer) throw new Error('WebGL is not available in this Chromium.');
        if (isSoftwareRenderer(renderer)) {
            throw new Error(
                `WebGL fell back to a software renderer ("${renderer}"). Run this on a machine with a real GPU.`
            );
        }
        return { browser, renderer };
    } catch (error) {
        await browser.close();
        throw error;
    }
}
