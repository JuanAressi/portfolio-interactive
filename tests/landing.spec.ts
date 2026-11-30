import { expect, test } from '@playwright/test';
import { collectConsoleProblems } from './console-problems.ts';

// A page opened on a section's hash (T-QA): on the phone the section's title must be under the window's band,
// not behind it. The browser's own fragment jump uses scroll-margin-top (global.css), which matches the nav.
const ROUTES = { es: './', en: './en/' } as const;
const SECTIONS = ['projects', 'experience', 'about', 'contact'] as const;

test.use({ viewport: { width: 390, height: 844 }, contextOptions: { reducedMotion: 'reduce' } });

for (const [language, route] of Object.entries(ROUTES)) {
    for (const section of SECTIONS) {
        test(`${language}: #${section} lands with its title under the window, not behind it`, async ({ page }) => {
            const problems = collectConsoleProblems(page);
            await page.goto(`${route}#${section}`);
            await page.waitForFunction(() => document.readyState === 'complete');
            // The scroll controller settles on the target (its own easing), so the position is read after it.
            await page.waitForTimeout(1200);

            const { bandBottom, titleTop, viewport } = await page.evaluate(id => {
                const band = document.getElementById('canvas-container')!.getBoundingClientRect().bottom;
                const title = document.querySelector<HTMLElement>(`#${id} h2`)!.getBoundingClientRect().top;
                return { bandBottom: band, titleTop: title, viewport: window.innerHeight };
            }, section);

            expect(titleTop, `#${section} title is under the window's band`).toBeGreaterThanOrEqual(bandBottom + 8);
            expect(titleTop, `#${section} title is inside the viewport`).toBeLessThan(viewport);
            expect(problems).toEqual([]);
        });
    }
}

test('the old #work hash lands on Projects under the window too', async ({ page }) => {
    await page.goto('./#work');
    await page.waitForFunction(() => document.readyState === 'complete');
    await page.waitForTimeout(1200);
    const titleTop = await page.evaluate(() => document.querySelector<HTMLElement>('#projects h2')!.getBoundingClientRect().top);
    const bandBottom = await page.evaluate(() => document.getElementById('canvas-container')!.getBoundingClientRect().bottom);
    expect(titleTop).toBeGreaterThanOrEqual(bandBottom + 8);
});
