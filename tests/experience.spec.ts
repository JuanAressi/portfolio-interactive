import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems } from './console-problems.ts';
import { waitForSceneRendered } from './scene-ready.ts';

// The Experience section (T10): the list of jobs, the monitor that shows the active one, the phone's
// accordion, and the panel that must leave the cube on the desk uncovered.
const ROUTES = { es: './', en: './en/' } as const;
const LANGUAGES = Object.keys(ROUTES) as Array<keyof typeof ROUTES>;
const CARD = '[data-work-card="monitor"]';
const JOB_IDS = ['persiscal', 'ignitix', 'capgemini', 'secco', 'sacsi'] as const;

// This suite reads the DOM. Under software WebGL a frame takes seconds, so draws are skipped (as in
// hud-polish.spec.ts). The panel-versus-cube test renders the real scene and does not skip them.
async function skipWebGLDraws(page: Page): Promise<void> {
    // Chromium only: Firefox and WebKit draw the scene for real (replacing the draw calls breaks their WebGL).
    if (test.info().project.name !== 'chromium') return;
    await page.addInitScript(() => {
        for (const context of [WebGLRenderingContext, WebGL2RenderingContext]) {
            context.prototype.drawArrays = () => {};
            context.prototype.drawElements = () => {};
        }
    });
}

// The monitor's card is the scene's: the tests that read the monitor wait for it; the DOM-only tests do not need the
// scene, so they only wait for the section (a Firefox scene under the suite's load is not what they check).
async function openExperience(page: Page, route: string, width: number, height: number, { card = true } = {}): Promise<void> {
    await page.setViewportSize({ width, height });
    await page.goto(`${route}#experience`);
    if (card) await page.locator(CARD).waitFor({ state: 'attached' });
    else await page.locator('#experience').waitFor({ state: 'attached' });
    await page.evaluate(() => document.fonts.ready);
}

const row = (page: Page, id: string) => page.locator(`[data-job-row="${id}"]`);
const detail = (page: Page, id: string) => page.locator(`#job-${id}`);

test.describe('Experience at 1440×900', () => {
    for (const language of LANGUAGES) {
        test(`${language}: the first job is active when the section is in view, and the monitor shows it`, async ({
            page,
        }) => {
            test.fixme(test.info().project.name === 'firefox', "the monitor's card is the scene's: in Firefox, after several scene boots in one run, the card does not appear within the timeout (the same test passes alone in about 4 s)");
            await skipWebGLDraws(page);
            await openExperience(page, ROUTES[language], 1440, 900);

            await expect(row(page, 'persiscal')).toHaveAttribute('aria-expanded', 'true');
            await expect(row(page, 'persiscal')).toHaveClass(/is-active/);
            await expect(row(page, 'ignitix')).toHaveAttribute('aria-expanded', 'false');
            await expect(page.locator(CARD)).toHaveAttribute('data-active-job', 'persiscal');
        });

        test(`${language}: Tab moves to the next job and changes the monitor; Enter activates the focused one`, async ({
            page,
        }) => {
            test.fixme(test.info().project.name === 'firefox', "the monitor's card is the scene's: in Firefox, after several scene boots in one run, the card does not appear within the timeout (the same test passes alone in about 4 s)");
            await skipWebGLDraws(page);
            await openExperience(page, ROUTES[language], 1440, 900);

            await row(page, 'persiscal').focus();
            await page.keyboard.press('Tab');
            await expect(row(page, 'ignitix')).toBeFocused();
            await expect(row(page, 'ignitix')).toHaveAttribute('aria-expanded', 'true');
            await expect(page.locator(CARD)).toHaveAttribute('data-active-job', 'ignitix');

            await page.keyboard.press('Tab');
            await expect(row(page, 'capgemini')).toBeFocused();
            await page.keyboard.press('Enter');
            await expect(row(page, 'capgemini')).toHaveAttribute('aria-expanded', 'true');
            await expect(page.locator(CARD)).toHaveAttribute('data-active-job', 'capgemini');

            await page.keyboard.press('Shift+Tab');
            await page.keyboard.press('Shift+Tab');
            await expect(row(page, 'persiscal')).toBeFocused();
            await expect(page.locator(CARD)).toHaveAttribute('data-active-job', 'persiscal');
        });

        test(`${language}: hovering a job puts its card on the monitor`, async ({ page }) => {
            test.fixme(test.info().project.name === 'firefox', "the monitor's card is the scene's: in Firefox, after several scene boots in one run, the card does not appear within the timeout (the same test passes alone in about 4 s)");
            await skipWebGLDraws(page);
            await openExperience(page, ROUTES[language], 1440, 900);

            await row(page, 'secco').hover();
            await expect(page.locator(CARD)).toHaveAttribute('data-active-job', 'secco');
            await expect(row(page, 'secco')).toHaveClass(/is-active/);
        });

        test(`${language}: every job has its years, and Persiscal's are the ones it worked`, async ({ page }) => {
            await skipWebGLDraws(page);
            await openExperience(page, ROUTES[language], 1440, 900, { card: false });

            await expect(row(page, 'persiscal').locator('.experience__years')).toHaveText('Feb 2025 — Nov 2026');
            for (const id of JOB_IDS) {
                await expect(row(page, id).locator('.experience__years')).not.toHaveText(/Present|Actualidad/i);
            }
            const section = await page.locator('#experience').innerText();
            expect(section).not.toMatch(/Present|Actualidad/i);
        });

        test(`${language}: the CV link sits under the list`, async ({ page }) => {
            await skipWebGLDraws(page);
            await openExperience(page, ROUTES[language], 1440, 900, { card: false });

            const cv = page.locator('#experience .experience__cv');
            await expect(cv).toHaveAttribute('href', /Juan-Aressi-CV\.pdf$/);
            const last = await page.locator('#experience .experience__item').last().boundingBox();
            const link = await cv.boundingBox();
            expect(link!.y).toBeGreaterThan(last!.y + last!.height - 1);
        });
    }

    test('the panel never covers the cube on the desk, and the console stays clean', async ({ page }) => {
        test.fixme(test.info().project.name === 'firefox', "the monitor's card is the scene's: in Firefox, after several scene boots in one run, the card does not appear within the timeout (the same test passes alone in about 4 s)");
        const problems = collectConsoleProblems(page);
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto('./?debug=perf#experience');
        await waitForSceneRendered(page);
        await page.evaluate(() => document.fonts.ready);
        await expect
            .poll(
                () =>
                    page.evaluate(
                        () => (window as unknown as { __perf: { scroll(): { settled: boolean } | null } }).__perf.scroll()?.settled ?? false
                    ),
                { timeout: 60_000, intervals: [100] }
            )
            .toBe(true);

        const cube = await page.evaluate(() =>
            (window as unknown as { __perf: { cubeInFrame(): { left: number; top: number; right: number; bottom: number } | null } }).__perf.cubeInFrame()
        );
        expect(cube, 'the cube is in the scene').not.toBeNull();
        // The cube is in the frame, so the test is about something visible.
        expect(cube!.left).toBeGreaterThan(0);
        expect(cube!.right).toBeLessThan(1);

        const panel = await page.locator('#experience .experience__panel').boundingBox();
        expect(panel).not.toBeNull();
        const cubeBox = {
            left: cube!.left * 1440,
            right: cube!.right * 1440,
            top: cube!.top * 900,
            bottom: cube!.bottom * 900,
        };
        const overlaps =
            panel!.x < cubeBox.right &&
            panel!.x + panel!.width > cubeBox.left &&
            panel!.y < cubeBox.bottom &&
            panel!.y + panel!.height > cubeBox.top;
        expect(overlaps, `panel ${JSON.stringify(panel)} over cube ${JSON.stringify(cubeBox)}`).toBe(false);

        expect(problems).toEqual([]);
    });
});

test.describe('Experience on the phone', () => {
    for (const language of LANGUAGES) {
        test(`${language}: the active row opens its own detail, the others close (accordion)`, async ({ page }) => {
            await skipWebGLDraws(page);
            await openExperience(page, ROUTES[language], 390, 844, { card: false });

            await expect(detail(page, 'persiscal')).toBeVisible();
            await expect(detail(page, 'ignitix')).toBeHidden();
            await expect(row(page, 'persiscal')).toHaveAttribute('aria-expanded', 'true');
            await expect(row(page, 'ignitix')).toHaveAttribute('aria-expanded', 'false');

            await row(page, 'ignitix').click();
            await expect(detail(page, 'ignitix')).toBeVisible();
            await expect(detail(page, 'persiscal')).toBeHidden();
            await expect(row(page, 'ignitix')).toHaveAttribute('aria-expanded', 'true');
            await expect(row(page, 'persiscal')).toHaveAttribute('aria-expanded', 'false');
            // The row's control points at the detail it opens.
            await expect(row(page, 'ignitix')).toHaveAttribute('aria-controls', 'job-ignitix');
        });

        test(`${language}: an open detail shows the role, the outcome and the technologies`, async ({ page }) => {
            await skipWebGLDraws(page);
            await openExperience(page, ROUTES[language], 390, 844, { card: false });

            const open = detail(page, 'persiscal');
            await expect(open.locator('.experience__role')).not.toBeEmpty();
            await expect(open.locator('.experience__outcome')).not.toBeEmpty();
            await expect(open.locator('.experience__techs li')).toHaveCount(2);
        });
    }

    test('the phone reads from the left edge, and the console stays clean', async ({ page }) => {
        const problems = collectConsoleProblems(page);
        await skipWebGLDraws(page);
        await openExperience(page, './', 390, 844, { card: false });

        const edges = await page.evaluate(() => {
            const paddingLeft = parseFloat(getComputedStyle(document.getElementById('content')!).paddingLeft);
            const title = document.querySelector<HTMLElement>('#experience h2')!.getBoundingClientRect().left;
            const rows = [...document.querySelectorAll<HTMLElement>('#experience .experience__row')].map(
                element => element.getBoundingClientRect().left
            );
            return { paddingLeft, title, rows };
        });
        expect(Math.abs(edges.title - edges.paddingLeft)).toBeLessThan(2);
        for (const left of edges.rows) {
            expect(Math.abs(left - edges.paddingLeft)).toBeLessThan(2);
        }

        expect(problems).toEqual([]);
    });
});
