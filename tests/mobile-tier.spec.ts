import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems } from './console-problems.ts';
import { waitForSceneRendered } from './scene-ready.ts';

// One pixel either side would do. Same height and nearly the same width keep the same objects in
// the camera, so a change in draw calls can only come from the tier.
const FULL = { width: 800, height: 800 };
const LIGHT = { width: 760, height: 800 };

const CANVAS = '#canvas-container canvas';

type SceneStats = { mainFrame: number; lastMainFrame: number; shadowDraws: number };

function readStats(page: Page): Promise<SceneStats> {
    return page.evaluate(() => ({
        ...(window as unknown as { sceneStats: SceneStats }).sceneStats,
    }));
}

// SwiftShader, the software GPU of this suite, is a low-tier renderer by design (quality.ts), and so
// is a machine with 4 cores or fewer (the CI runners have 4). The desktop tests name a real GPU and
// a desktop's cores, so they test the desktop tier.
async function namesRealGpu(page: Page): Promise<void> {
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'hardwareConcurrency', { value: 12, configurable: true });
        const UNMASKED_RENDERER_WEBGL = 0x9246;
        const { getParameter } = WebGL2RenderingContext.prototype;
        WebGL2RenderingContext.prototype.getParameter = function (pname) {
            if (pname === UNMASKED_RENDERER_WEBGL) return 'ANGLE (e2e test GPU)';
            return getParameter.call(this, pname);
        };
    });
}

// The pixel ratio moves within the tier's range while frames are slow (the quality controller).
async function expectRatioWithin(page: Page, min: number, max: number): Promise<void> {
    await expect
        .poll(async () => {
            const ratio = await canvasPixelRatio(page);
            return ratio >= min && ratio <= max;
        })
        .toBe(true);
}

// Replaces draw calls with counters. Whatever is drawn into a framebuffer is the shadow pass.
async function countDraws(page: Page): Promise<void> {
    await page.addInitScript(() => {
        const stats = { mainFrame: 0, lastMainFrame: 0, shadowDraws: 0 };
        Object.assign(window, { sceneStats: stats });
        let isOffscreen = false;

        const { bindFramebuffer } = WebGL2RenderingContext.prototype;
        WebGL2RenderingContext.prototype.bindFramebuffer = function (target, framebuffer) {
            isOffscreen = framebuffer !== null;
            bindFramebuffer.call(this, target, framebuffer);
        };

        const countDraw = () => {
            if (isOffscreen) stats.shadowDraws += 1;
            else stats.mainFrame += 1;
        };
        WebGL2RenderingContext.prototype.drawArrays = countDraw;
        WebGL2RenderingContext.prototype.drawElements = countDraw;

        const closeFrame = () => {
            if (stats.mainFrame > 0) stats.lastMainFrame = stats.mainFrame;
            stats.mainFrame = 0;
            requestAnimationFrame(closeFrame);
        };
        requestAnimationFrame(closeFrame);
    });
}

function canvasPixelRatio(page: Page): Promise<number> {
    return page.locator(CANVAS).evaluate(element => {
        const canvas = element as HTMLCanvasElement;
        return canvas.width / canvas.clientWidth;
    });
}

// The chair only enters the picture near the end of the camera path.
async function drawsAtTheBottom(page: Page): Promise<number> {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    let previous = -1;
    await expect(async () => {
        await page.mouse.move(400, 300 + Math.random() * 100);
        await page.waitForTimeout(300);
        const { lastMainFrame } = await readStats(page);
        const isStable = lastMainFrame === previous;
        previous = lastMainFrame;
        expect(isStable).toBe(true);
    }).toPass();
    return previous;
}

async function expectNoShadowPass(page: Page): Promise<void> {
    const before = (await readStats(page)).shadowDraws;
    await page.mouse.move(100, 100);
    await page.mouse.move(300, 200);
    await page.waitForTimeout(300);
    expect((await readStats(page)).shadowDraws).toBe(before);
}

test.describe('scene tier', () => {
    test.use({ deviceScaleFactor: 2 });

    let problems: string[];
    let requests: string[];

    test.beforeEach(async ({ page }) => {
        problems = collectConsoleProblems(page);
        requests = [];
        page.on('request', request => requests.push(request.url()));
        await countDraws(page);
    });

    test.afterEach(() => {
        expect(problems).toEqual([]);
    });

    const requested = (pattern: RegExp) => requests.filter(url => pattern.test(url)).length;
    const ROOM = /\/room\.[\w-]+\.glb/;
    const MAPS_1024 = /room-(base|monitor)-1024\.[\w-]+\.webp/;
    const MAPS_2048 = /room-(base|monitor)-2048\.[\w-]+\.webp/;

    test('a phone gets the light scene: 1x, lightmaps of 1024, no shadows', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('./');
        await waitForSceneRendered(page);
        await page.waitForLoadState('networkidle');

        expect(requested(ROOM)).toBe(1);
        expect(requested(MAPS_1024)).toBe(2);
        expect(requested(MAPS_2048)).toBe(0);
        expect(await canvasPixelRatio(page)).toBe(1);
        expect((await readStats(page)).shadowDraws).toBe(0);
    });

    test('a short desktop window counts as mobile', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 599 });
        await page.goto('./');
        await waitForSceneRendered(page);
        await page.waitForLoadState('networkidle');

        expect(requested(MAPS_1024)).toBe(2);
        expect(requested(MAPS_2048)).toBe(0);
    });

    async function openScene(page: Page, viewport: { width: number; height: number }) {
        await page.setViewportSize(viewport);
        await page.goto('./');
        await waitForSceneRendered(page);
        await page.waitForLoadState('networkidle');
    }

    test('a desktop gets lightmaps of 2048 and no shadow pass, ever', async ({ page }) => {
        await namesRealGpu(page);
        await openScene(page, FULL);

        expect(requested(MAPS_2048)).toBe(2);
        expect(requested(MAPS_1024)).toBe(0);
        await expectRatioWithin(page, 0.75, 1.5);
        await drawsAtTheBottom(page);
        await expectNoShadowPass(page);
        expect((await readStats(page)).shadowDraws).toBe(0);
    });

    test('crossing the breakpoint switches the pixel ratio without reloading', async ({
        page,
    }) => {
        await namesRealGpu(page);
        await openScene(page, LIGHT);
        await page.evaluate(() => Object.assign(window, { sameDocument: true }));

        const lightDraws = await drawsAtTheBottom(page);

        await page.setViewportSize(FULL);
        await expectRatioWithin(page, 0.75, 1.5);
        const fullDraws = await drawsAtTheBottom(page);
        // The chair is drawn on both tiers: its shadow is in the lightmaps, so the draws match.
        expect(fullDraws).toBe(lightDraws);

        await page.setViewportSize(LIGHT);
        await expectRatioWithin(page, 0.6, 1);
        expect(await drawsAtTheBottom(page)).toBe(lightDraws);

        await page.setViewportSize(FULL);
        await expectRatioWithin(page, 0.75, 1.5);
        expect(await drawsAtTheBottom(page)).toBe(fullDraws);

        // Nothing was asked for again: the room and its maps were loaded once.
        expect(requested(ROOM)).toBe(1);
        expect(requested(/room-.*\.webp/)).toBe(2);
        expect(await page.evaluate(() => 'sameDocument' in window)).toBe(true);
    });
});
