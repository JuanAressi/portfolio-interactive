import { expect, test, type Page } from '@playwright/test';
import { CAMERA_SECTIONS } from '../src/js/camera-poses.ts';
import { collectConsoleProblems } from './console-problems.ts';

// The texts of each section fade in as they come into view and out as they leave (reveal.ts). With
// reduced motion they are simply always there.
const VIEWPORTS = [
    { name: '1440×900', width: 1440, height: 900, isMobile: false },
    { name: '390×844', width: 390, height: 844, isMobile: true },
];

async function open(page: Page, route = './') {
    // The DOM is what is checked: the scene's draws are skipped (Chromium only, as in the other specs).
    if (test.info().project.name === 'chromium') {
        await page.addInitScript(() => {
            for (const context of [WebGLRenderingContext, WebGL2RenderingContext]) {
                context.prototype.drawArrays = () => {};
                context.prototype.drawElements = () => {};
            }
        });
    }
    await page.goto(route);
    await page.evaluate(() => document.fonts.ready);
}

/** The reveal texts of a section that are inside what can be read now, and how they look. */
function readable(page: Page, section: string) {
    return page.evaluate(id => {
        const native = innerWidth < 768 || innerHeight < 600;
        const top = native ? document.getElementById('canvas-container')!.getBoundingClientRect().bottom + 12 : 0;
        const bottom = native ? innerHeight - document.querySelector('.native-band--bottom')!.getBoundingClientRect().height : innerHeight;
        // Clear of the entry lines by a margin: what sits on a line is allowed either state.
        const margin = (bottom - top) * 0.05 + 40;
        return [...document.querySelectorAll<HTMLElement>(`#${id} [data-reveal]`)]
            .filter(element => element.checkVisibility())
            .map(element => ({ element, box: element.getBoundingClientRect() }))
            .filter(({ box }) => box.bottom > top + margin && box.top < bottom - 2)
            .map(({ element }) => ({ text: element.textContent!.trim().slice(0, 30), opacity: getComputedStyle(element).opacity }));
    }, section);
}

for (const { name, width, height, isMobile } of VIEWPORTS) {
    test.describe(`reveal at ${name}`, () => {
        test.use({ viewport: { width, height }, isMobile, hasTouch: isMobile });

        test.describe('with motion allowed', () => {
            test.use({ contextOptions: { reducedMotion: 'no-preference' } });

            test('every section’s texts are there when the nav takes the page to it', async ({ page }) => {
                const problems = collectConsoleProblems(page);
                await open(page);
                for (const section of CAMERA_SECTIONS) {
                    await page.locator(`[data-nav="${section}"]`).click();
                    // Texts of the section are in view once the scroll arrives, and none of them stays faded.
                    await expect
                        .poll(
                            async () => {
                                const items = await readable(page, section);
                                return items.length === 0 ? 'nothing in view' : items.filter(item => item.opacity !== '1');
                            },
                            { message: section }
                        )
                        .toEqual([]);
                }
                expect(problems).toEqual([]);
            });

            test('texts out of view are faded out, and fade out again once left behind', async ({ page }) => {
                await open(page);
                const about = page.locator('#about h2');
                await expect(about).toHaveCSS('opacity', '0');

                await page.locator('[data-nav="about"]').click();
                await expect(about).toHaveCSS('opacity', '1');
                await expect(about).toHaveCSS('translate', 'none');

                await page.locator('[data-nav="home"]').click();
                await expect(about).toHaveCSS('opacity', '0');
                await expect(about).toHaveCSS('translate', '0px 14px');
                await expect(page.locator('.hero__name')).toHaveCSS('opacity', '1');
            });

            test('texts that arrive together are staggered', async ({ page }) => {
                await open(page);
                await page.locator('[data-nav="contact"]').click();
                await expect(page.locator('#contact h2')).toHaveCSS('opacity', '1');
                const delays = await page
                    .locator('#contact [data-reveal]')
                    .evaluateAll(elements => elements.map(element => parseInt((element as HTMLElement).style.getPropertyValue('--reveal-delay') || '0', 10)));
                expect(new Set(delays).size).toBeGreaterThan(1);
            });
        });

        test('with reduced motion every text is always visible', async ({ page }) => {
            await open(page);
            await page.locator('[data-nav="about"]').click();
            const hidden = await page
                .locator('[data-reveal]')
                .evaluateAll(elements => elements.filter(element => getComputedStyle(element).opacity !== '1').length);
            expect(hidden).toBe(0);
        });
    });
}
