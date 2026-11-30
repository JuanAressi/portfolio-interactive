import { expect, test, type Page } from '@playwright/test';
import { CAMERA_SECTIONS, FRAMING, TRANSITION_SHARE, type CameraLayout } from '../src/js/camera-poses.ts';
import { collectConsoleProblems } from './console-problems.ts';

// The section camera (T7b): each section frames the monitor by its rules, the camera holds still
// inside a section, and it travels only in the transition band, tied to the scroll.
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

/** Opens the page with the perf diagnostics, which expose the monitor's screen in the frame. */
async function open(page: Page) {
    await page.goto('./?debug=perf');
    await page.waitForFunction(() => document.getElementById('canvas-container')?.classList.contains('is-rendered'), null, {
        timeout: 180_000,
    });
    await page.evaluate(() => document.fonts.ready);
}

/** The anchor of each section, as the scroll controller computes it for the layout. */
async function anchorsOf(page: Page, native: boolean): Promise<number[]> {
    return page.evaluate(isNative => {
        const line = isNative
            ? (document.getElementById('canvas-container')!.getBoundingClientRect().bottom + 12 + 32)
            : window.innerHeight * 0.5;
        return ['home', 'projects', 'experience', 'about', 'contact'].map(id => document.getElementById(id)!.offsetTop - line);
    }, native);
}

async function scrollTo(page: Page, y: number) {
    await page.evaluate(top => window.scrollTo({ top, behavior: 'instant' }), y);
}

/**
 * Reads the screen once the eased scroll has settled (the scroll controller's own flag). A frame is
 * waited for first, so the flag is not the one of the position before the jump.
 */
async function settledScreen(page: Page): Promise<Screen> {
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
    await expect
        .poll(
            () => page.evaluate(() => (window as unknown as { __perf: { scroll(): { settled: boolean } | null } }).__perf.scroll()?.settled ?? false),
            { timeout: 30_000, intervals: [100] }
        )
        .toBe(true);
    return page.evaluate(() => (window as unknown as { __perf: { monitorScreen(): Screen } }).__perf.monitorScreen());
}

async function screenAt(page: Page, y: number): Promise<Screen> {
    await scrollTo(page, y);
    return settledScreen(page);
}

for (const { layout, width, height, isMobile } of LAYOUTS) {
    test.describe(`section camera at ${width}×${height}`, () => {
        test.use({ viewport: { width, height }, isMobile, hasTouch: isMobile });

        test('each section frames the monitor by its rules', async ({ page }) => {
            const problems = collectConsoleProblems(page);
            await open(page);
            const anchors = await anchorsOf(page, layout === 'native');

            for (const [index, section] of CAMERA_SECTIONS.entries()) {
                const screen = await screenAt(page, anchors[index] + 10);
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

        test('the camera does not move while the scroll goes through a section', async ({ page }) => {
            await open(page);
            const anchors = await anchorsOf(page, layout === 'native');
            const viewport = height;
            // Work: from its anchor until the band that leads into About starts.
            const holdStart = anchors[1];
            const holdEnd = anchors[2] - TRANSITION_SHARE * viewport;
            expect(holdEnd).toBeGreaterThan(holdStart + 20);

            const positions = [holdStart + 10, (holdStart + holdEnd) / 2, holdEnd - 2];
            const screens: Screen[] = [];
            for (const y of positions) screens.push(await screenAt(page, y));
            for (const screen of screens.slice(1)) {
                expect(screen.centerX).toBeCloseTo(screens[0].centerX, 6);
                expect(screen.centerY).toBeCloseTo(screens[0].centerY, 6);
                expect(screen.width).toBeCloseTo(screens[0].width, 6);
            }
        });
    });
}

test.describe('section camera travels in the band', () => {
    test.use({
        viewport: { width: 1440, height: 900 },
        contextOptions: { reducedMotion: 'no-preference' },
    });

    test('from Experience to About the camera moves only inside the band, tied to the scroll', async ({ page }) => {
        await open(page);
        const anchors = await anchorsOf(page, false);
        const bandStart = anchors[3] - TRANSITION_SHARE * 900;

        const work = await screenAt(page, anchors[2] + 10);
        const about = await screenAt(page, anchors[3] + 10);
        const beforeBand = await screenAt(page, bandStart - 20);
        expect(beforeBand.centerX).toBeCloseTo(work.centerX, 6);
        expect(beforeBand.width).toBeCloseTo(work.width, 6);

        // Experience's and About's screens differ mostly in height in the frame (0.5 against 0.3).
        const middle = await screenAt(page, (bandStart + anchors[3]) / 2);
        expect(middle.centerY).toBeLessThan(work.centerY - 0.05);
        expect(middle.centerY).toBeGreaterThan(about.centerY + 0.05);

        const afterBand = await screenAt(page, anchors[3] + 2);
        expect(afterBand.width).toBeCloseTo(about.width, 6);
        expect(afterBand.centerY).toBeCloseTo(about.centerY, 6);
    });
});

test('the desktop progress bar has one segment per section', async ({ page }) => {
    await open(page);
    const anchors = await anchorsOf(page, false);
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
