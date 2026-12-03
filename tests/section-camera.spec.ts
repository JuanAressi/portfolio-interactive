import { expect, test, type Page } from '@playwright/test';
import { CAMERA_DAMPING } from '../src/js/camera-damping.ts';
import { CAMERA_SECTIONS, FRAMING, type CameraLayout } from '../src/js/camera-poses.ts';
import { collectConsoleProblems } from './console-problems.ts';

// The section camera: each section frames the monitor by its rules where it rests, and between two of
// them the camera follows the scroll in one damped move, with no jump (reduced motion jumps instead).
const LAYOUTS: Array<{ layout: CameraLayout; width: number; height: number; isMobile: boolean }> = [
    { layout: 'desktop', width: 1440, height: 900, isMobile: false },
    { layout: 'native', width: 390, height: 844, isMobile: true },
];

interface Screen {
    centerX: number;
    centerY: number;
    width: number;
    area: number;
}

interface ScrollState {
    scrollY: number;
    settled: boolean;
    stops: number[];
}

type PerfWindow = Window & {
    __perf: { scroll(): ScrollState | null; monitorScreen(): Screen; camera(): { position: number[] } };
};

/** Opens the page with the perf diagnostics. The camera is read, not the pixels: draws are skipped. */
async function open(page: Page) {
    // Chromium only: Firefox and WebKit draw the scene for real (replacing the draw calls breaks their WebGL).
    if (test.info().project.name === 'chromium') {
        await page.addInitScript(() => {
            for (const context of [WebGLRenderingContext, WebGL2RenderingContext]) {
                context.prototype.drawArrays = () => {};
                context.prototype.drawElements = () => {};
            }
        });
    }
    await page.goto('./?debug=perf');
    await page.waitForFunction(() => document.getElementById('canvas-container')?.classList.contains('is-rendered'), null, {
        timeout: 180_000,
    });
    await page.evaluate(() => document.fonts.ready);
}

const nextFrame = (page: Page) => page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
const scrollState = (page: Page) => page.evaluate(() => (window as unknown as PerfWindow).__perf.scroll()!);
const screenNow = (page: Page) => page.evaluate(() => (window as unknown as PerfWindow).__perf.monitorScreen());

/**
 * Scrolls and reads the screen once the eased scroll and the camera have settled. A frame is waited
 * for first, so the flag is not the one of the position before the jump.
 */
async function screenAt(page: Page, y: number): Promise<Screen> {
    await page.evaluate(top => window.scrollTo({ top, behavior: 'instant' }), y);
    await nextFrame(page);
    await nextFrame(page);
    await expect.poll(async () => (await scrollState(page)).settled, { timeout: 60_000, intervals: [100] }).toBe(true);
    return screenNow(page);
}

/** Where each section rests, as the scroll controller reports it. */
async function stopsOf(page: Page): Promise<number[]> {
    await nextFrame(page);
    await nextFrame(page);
    return (await scrollState(page)).stops;
}

for (const { layout, width, height, isMobile } of LAYOUTS) {
    test.describe(`section camera at ${width}×${height}`, () => {
        test.use({ viewport: { width, height }, isMobile, hasTouch: isMobile });

        test('each section frames the monitor by its rules where it rests', async ({ page }) => {
            const problems = collectConsoleProblems(page);
            await open(page);
            const stops = await stopsOf(page);

            for (const [index, section] of CAMERA_SECTIONS.entries()) {
                const screen = await screenAt(page, stops[index]);
                const rules = FRAMING[layout][section];
                expect(screen.centerX, `${section}: centre x`).toBeGreaterThanOrEqual(rules.centerX[0]);
                expect(screen.centerX, `${section}: centre x`).toBeLessThanOrEqual(rules.centerX[1]);
                expect(screen.centerY, `${section}: centre y`).toBeGreaterThanOrEqual(rules.centerY[0]);
                expect(screen.centerY, `${section}: centre y`).toBeLessThanOrEqual(rules.centerY[1]);
                expect(screen.width, `${section}: width`).toBeLessThanOrEqual(rules.maxWidth);
                expect(screen.width, `${section}: never more than 70 % of the frame`).toBeLessThanOrEqual(0.7);
            }
            expect(problems).toEqual([]);
        });
    });
}

test.describe('section camera with motion', () => {
    test.use({
        viewport: { width: 1440, height: 900 },
        contextOptions: { reducedMotion: 'no-preference' },
    });

    test('moves all the way between two sections, tied to the scroll, and back', async ({ page }) => {
        await open(page);
        const stops = await stopsOf(page);
        // Experience's and About's screens differ mostly in height in the frame (0.5 against 0.3).
        const [from, to] = [stops[2], stops[3]];
        const at = (share: number) => from + (to - from) * share;

        const heights: number[] = [];
        for (const share of [0, 0.3, 0.5, 0.7, 1]) heights.push((await screenAt(page, at(share))).centerY);
        for (let i = 1; i < heights.length; i++) expect(heights[i], `step ${i}`).toBeLessThan(heights[i - 1] - 0.005);

        const back = await screenAt(page, at(0.5));
        expect(back.centerY).toBeCloseTo(heights[2], 3);
    });

    test('a nav jump across the page is a steady move: no frame moves the camera far', async ({ page }) => {
        await open(page);
        await screenAt(page, 0);

        const steps = await page.evaluate(
            () =>
                new Promise<number[]>(resolve => {
                    const perf = (window as unknown as PerfWindow).__perf;
                    const moved: number[] = [];
                    let previous = perf.camera().position;
                    let still = 0;
                    document.querySelector<HTMLElement>('[data-nav="contact"]')!.click();
                    function frame() {
                        const position = perf.camera().position;
                        const step = Math.hypot(...position.map((value, i) => value - previous[i]));
                        previous = position;
                        moved.push(step);
                        still = perf.scroll()!.settled ? still + 1 : 0;
                        if (still < 5) requestAnimationFrame(frame);
                        else resolve(moved);
                    }
                    requestAnimationFrame(frame);
                })
        );

        // The longest step a frame may take (camera-damping.ts): its top speed for a twentieth of a second.
        const top = CAMERA_DAMPING.maxPositionSpeed / 20;
        expect(Math.max(...steps)).toBeLessThanOrEqual(top * 1.01);
        expect(steps.filter(step => step > 0).length, 'the move takes many frames').toBeGreaterThan(10);
    });
});

test('the desktop progress bar has one segment per section', async ({ page }) => {
    await open(page);
    const anchors = (await page.evaluate(() => ['home', 'projects'].map(id => document.getElementById(id)!.offsetTop - window.innerHeight * 0.5)));
    await screenAt(page, anchors[1] + 10);

    await expect
        .poll(async () =>
            page.locator('#scroll-bar .scroll-segment__fill').evaluateAll(fills => fills.map(fill => (fill as HTMLElement).style.transform))
        )
        .toMatchObject([
            expect.stringMatching(/^scaleY\(1\)$/),
            expect.stringMatching(/^scaleY\(0\.\d+\)$/),
            'scaleY(0)',
            'scaleY(0)',
            'scaleY(0)',
        ]);
});
