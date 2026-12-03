import { expect, test, type Page } from '@playwright/test';
import { dictionaries } from '../src/i18n/index.ts';

const ROUTES = [
    { locale: 'es', route: './', other: 'en', otherPath: 'en/' },
    { locale: 'en', route: './en/', other: 'es', otherPath: '' },
] as const;

const VIEWPORTS = [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
];

const JOB_CARD = {
    es: { role: 'Desarrollador Backend', techs: 'Tecnologías utilizadas' },
    en: { role: 'Backend Developer', techs: 'Technologies used' },
};

const CARD = '[data-work-card="monitor"]';

// Under software WebGL a frame takes seconds, enough to starve the main thread.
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

for (const { locale, route, other, otherPath } of ROUTES) {
    const t = dictionaries[locale];

    test.describe(`${locale} route`, () => {
        test.describe('without running JS', () => {
            test.use({ javaScriptEnabled: false });

            test('the HTML has every text in its language', async ({ page }) => {
                await page.goto(route);

                await expect(page.locator('html')).toHaveAttribute('lang', locale);
                await expect(page.locator('h1')).toHaveText('Juan Aressi');
                await expect(page.locator('#experience h2')).toHaveText(t.experience.title);
                await expect(page.locator('#about h2')).toHaveText(t.about.title);
                await expect(page.locator('#contact h2')).toHaveText(t.contact.title);
                await expect(page.locator('[data-about-copy]')).toHaveText(t.about.text);
                await expect(page.locator('.hero__role')).toHaveText(t.hero.role);
                for (const text of [t.contact.email, t.contact.github, t.contact.linkedin, t.contact.cv, t.footer.how]) {
                    await expect(page.locator('#contact a', { hasText: text })).toHaveCount(1);
                }
                await expect(page.locator('#bottom-nav .nav-label')).toHaveText([
                    t.navbar.home,
                    t.navbar.projects,
                    t.navbar.experience,
                    t.navbar.about,
                    t.navbar.contact,
                    t.navbar.translate,
                ]);
                await expect(page.locator('[data-nav="experience"]')).toHaveAttribute(
                    'aria-label',
                    t.navbar.experience
                );
            });

            test('the headings go from h1 to h2', async ({ page }) => {
                await page.goto(route);

                await expect(page.locator('h1')).toHaveCount(1);
                // Four sections; the two project names are h3 under Work, with their h4 'What I did'.
                await expect(page.locator('h2')).toHaveCount(4);
                await expect(page.locator('h3')).toHaveCount(2);
                await expect(page.locator('h4')).toHaveCount(2);
            });

            test('the language menu is made of links to both routes', async ({ page, baseURL }) => {
                await page.goto(route);

                const toOther = page.locator(`a[data-language="${other}"]`);
                await expect(toOther).toHaveAttribute(
                    'href',
                    `${new URL(baseURL!).pathname}${otherPath}`
                );
                await expect(page.locator(`a[data-language="${locale}"]`)).toHaveClass(/selected/);
                await expect(toOther).not.toHaveClass(/selected/);
            });
        });

        test('the monitor shows the card in the language of the route', async ({ page }) => {
            test.fixme(test.info().project.name === 'firefox', "passes alone in Firefox, but in the full Firefox run it waits for the scene (2 min timeout) after earlier scene boots in the same run: the same effect as in the Experience spec (fixme, see the QA report)");
            await skipWebGLDraws(page);
            await page.setViewportSize({ width: 1440, height: 900 });
            await page.goto(`${route}#experience`);
            await page.locator(CARD).waitFor({ state: 'attached' });

            await page.locator('[data-job-row="capgemini"]').hover();

            const card = page.locator(CARD);
            await expect(card.locator('[data-work-field="role"]')).toHaveText(
                JOB_CARD[locale].role
            );
            await expect(card.locator('[data-work-field="techs-label"]')).toHaveText(
                JOB_CARD[locale].techs
            );
        });

        for (const viewport of VIEWPORTS) {
            test(`switching language from Work starts the other route at Work (${viewport.width}×${viewport.height})`, async ({
                page,
                baseURL,
            }) => {
                await skipWebGLDraws(page);
                // Module scripts have run by DOMContentLoaded, and nothing has been painted.
                await page.addInitScript(() => {
                    document.addEventListener('DOMContentLoaded', () => {
                        const work = document.getElementById("experience")!;
                        Object.assign(window, {
                            workTopAtStart: work.getBoundingClientRect().top,
                            workTransformAtStart: getComputedStyle(work).transform,
                        });
                    });
                });
                await page.setViewportSize(viewport);
                await page.goto(route);

                await page.locator('[data-nav="experience"]').click();
                await expect(page.locator('[data-nav="experience"]')).toHaveAttribute(
                    'aria-current',
                    'page'
                );
                // On the phone the languages are the pill in the window; elsewhere, the nav's menu.
                if (viewport.width < 768 || viewport.height < 600) {
                    await page.locator(`.native-lang a[hreflang="${other}"]`).click();
                } else {
                    await page.locator('.dropdown-trigger').click();
                    await page.locator(`a[data-language="${other}"]`).click();
                }

                await expect(page).toHaveURL(`${baseURL}${otherPath}#experience`);
                await expect(page.locator('html')).toHaveAttribute('lang', other);
                await expect(page.locator('[data-nav="experience"]')).toHaveAttribute(
                    'aria-current',
                    'page'
                );
                // At the section before the first frame: nothing eases in from the top.
                await page.waitForLoadState('domcontentloaded');
                const workTopAtStart = await page.evaluate(
                    () => (window as unknown as { workTopAtStart: number }).workTopAtStart
                );
                if (viewport.width < 768 || viewport.height < 600) {
                    // On the phone the section sits lower in the page: what must not be there is a transform.
                    const workTransformAtStart = await page.evaluate(
                        () => (window as unknown as { workTransformAtStart: string }).workTransformAtStart
                    );
                    expect(workTransformAtStart).toBe('none');
                } else {
                    expect(Math.abs(workTopAtStart)).toBeLessThan(1);
                }
                expect(await page.evaluate(() => localStorage.length)).toBe(0);
            });
        }
    });
}

for (const viewport of VIEWPORTS) {
    test(`the hash follows the scroll and a reload keeps the section (${viewport.width}×${viewport.height})`, async ({
        page,
        baseURL,
    }) => {
        await skipWebGLDraws(page);
        await page.setViewportSize(viewport);
        await page.goto('./en/');
        const historyLength = await page.evaluate(() => history.length);

        await page.mouse.move(viewport.width / 2, viewport.height / 2);
        // To where About is read: the top of the page, or on the phone 16 px under the band (T7). About is
        // short there, so scrolling its top to the top of the viewport would already be past it.
        await page.evaluate(() => {
            const about = document.getElementById('about')!;
            const phone = getComputedStyle(document.querySelector('.native-band')!).display !== 'none';
            const covered = phone ? document.getElementById('canvas-container')!.getBoundingClientRect().bottom + 28 : 0;
            window.scrollTo(0, about.getBoundingClientRect().top + window.scrollY - covered);
        });
        await expect(page).toHaveURL(`${baseURL}en/#about`);
        expect(await page.evaluate(() => history.length)).toBe(historyLength);

        await page.reload();

        await expect(page).toHaveURL(`${baseURL}en/#about`);
        await expect(page.locator('[data-nav="about"]')).toHaveAttribute('aria-current', 'page');
        // The section lands at the top of the page's visible part: on the phone, 16 px under the band
        // that hides the window's edge (T7).
        const native = viewport.width < 768 || viewport.height < 600;
        await expect
            .poll(() =>
                page.evaluate(() => {
                    const windowBottom = document.getElementById('canvas-container')!.getBoundingClientRect().bottom;
                    const band = getComputedStyle(document.querySelector('.native-band')!).display === 'none' ? 0 : windowBottom + 12;
                    return document.getElementById('about')!.getBoundingClientRect().top - band;
                })
            )
            .toBeCloseTo(native ? 16 : 0, 0);

        await page.evaluate(() => window.scrollTo(0, 0));
        await expect(page).toHaveURL(`${baseURL}en/`);
    });
}

test('Home adds no hash when switching language', async ({ page, baseURL }) => {
    await skipWebGLDraws(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./');

    await page.locator('.dropdown-trigger').click();
    await page.locator('a[data-language="en"]').click();

    await expect(page).toHaveURL(`${baseURL}en/`);
    await expect(page.locator('[data-nav="home"]')).toHaveAttribute('aria-current', 'page');
});

test('the language in use only closes the menu', async ({ page, baseURL }) => {
    await skipWebGLDraws(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('./en/');

    await page.locator('.dropdown-trigger').click();
    await page.locator('a[data-language="en"]').click();

    await expect(page.locator('.dropdown-trigger')).toHaveAttribute('aria-expanded', 'false');
    await expect(page).toHaveURL(`${baseURL}en/`);
});
