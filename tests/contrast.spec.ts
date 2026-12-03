import { expect, test } from '@playwright/test';
import { MIN_RATIO, measureContrast } from '../scripts/contrast-lib.mjs';
import { CAMERA_SECTIONS } from '../src/js/camera-poses.ts';
import { waitForSceneRendered } from './scene-ready.ts';

// Every text of every section reads at 4.5:1 or better over the scene as it is drawn behind it, with
// no panel to help. Software WebGL here; `npm run contrast:measure` is the same check on the real GPU.
const VIEWPORTS = [
    { name: '1440×900', width: 1440, height: 900, isMobile: false },
    { name: '390×844', width: 390, height: 844, isMobile: true },
];

for (const { name, width, height, isMobile } of VIEWPORTS) {
    test.describe(`contrast at ${name}`, () => {
        test.use({ viewport: { width, height }, isMobile, hasTouch: isMobile, deviceScaleFactor: 1 });

        test(`every section's text is at least ${MIN_RATIO}:1 over what is behind it`, async ({ page }) => {
            test.skip(test.info().project.name !== 'chromium', 'one engine is enough: the colors and the scene are the same');
            test.setTimeout(420_000);
            await page.goto('./?debug=perf');
            await waitForSceneRendered(page);
            await page.evaluate(() => document.fonts.ready);

            for (const section of CAMERA_SECTIONS) {
                await page.locator(`[data-nav="${section}"]`).click();
                await expect(page.locator(`[data-nav="${section}"]`)).toHaveAttribute('aria-current', 'page');
                // The scroll arrives, and the scene draws what the section asks of it.
                await page.waitForTimeout(1500);
                await expect
                    .poll(
                        () => page.evaluate(() => (window as unknown as { __perf: { scroll(): { settled: boolean } | null } }).__perf.scroll()?.settled ?? false),
                        { timeout: 90_000, intervals: [250] }
                    )
                    .toBe(true);

                // The helper is plain JavaScript: the shape of what it measures is stated here.
                const runs: Array<{ text: string; ratio: number }> = await measureContrast(page, `#${section}`);
                expect(runs.length, `${section}: texts in view`).toBeGreaterThan(1);
                const failing = runs
                    .filter(run => run.ratio < MIN_RATIO)
                    .map(run => `${run.text}: ${run.ratio.toFixed(2)}`);
                expect(failing, section).toEqual([]);
            }
        });
    });
}
