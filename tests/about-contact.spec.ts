import { expect, test, type Page } from '@playwright/test';
import { GITHUB_URL, LINKEDIN_URL } from '../src/data/profile.ts';
import { dictionaries } from '../src/i18n/index.ts';
import { collectConsoleProblems, collectConsoleSignature } from './console-problems.ts';
import { waitForSceneRendered } from './scene-ready.ts';

// About and Contact (T11): the copy in both languages, the links, the redirect of the old #work hash, the
// line signature that turns on in view, the console (only the signature), no solid block behind About's
// text, and the cube left uncovered.
const ROUTES = { es: './', en: './en/' } as const;
const LANGUAGES = Object.keys(ROUTES) as Array<keyof typeof ROUTES>;
const HOW_PATH = { es: '/como-esta-hecho/', en: '/en/how-its-made/' } as const;

// The DOM tests do not need the scene's pixels: draws are skipped as in hud-polish.spec.ts.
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

async function open(page: Page, route: string, width = 1440, height = 900): Promise<void> {
    await page.setViewportSize({ width, height });
    await page.goto(route);
    await page.locator('#about').waitFor({ state: 'attached' });
    await page.evaluate(() => document.fonts.ready);
}

test.describe('About and Contact at 1440×900', () => {
    for (const language of LANGUAGES) {
        const t = dictionaries[language];

        test(`${language}: About has its title and its text, with no technology chips`, async ({ page }) => {
            await skipWebGLDraws(page);
            await open(page, ROUTES[language]);

            await expect(page.locator('#about h2')).toHaveText(t.about.title);
            await expect(page.locator('#about [data-about-copy]')).toHaveText(t.about.text);
            await expect(page.locator('#about li')).toHaveCount(0);
            await expect(page.locator('#about .about__lines')).toHaveCount(1);
        });

        test(`${language}: Contact has the message, the two buttons, the links and the credits`, async ({ page }) => {
            await skipWebGLDraws(page);
            await open(page, ROUTES[language]);

            await expect(page.locator('#contact h2')).toHaveText(t.contact.title);
            await expect(page.locator('#contact .contact__text')).toHaveText(t.contact.text);

            const primary = page.locator('#contact a.button--primary');
            await expect(primary).toHaveText(t.contact.email);
            await expect(primary).toHaveAttribute('href', 'mailto:Juan.Aressi@hotmail.com');

            const secondary = page.locator('#contact a.button--secondary');
            await expect(secondary).toHaveText(t.contact.linkedin);
            await expect(secondary).toHaveAttribute('href', LINKEDIN_URL);

            await expect(page.locator('#contact .contact__links a', { hasText: t.contact.github })).toHaveAttribute(
                'href',
                GITHUB_URL
            );
            await expect(page.locator('#contact .contact__links a', { hasText: t.contact.cv })).toHaveAttribute(
                'href',
                /Juan-Aressi-CV\.pdf$/
            );

            const credit = page.locator('#contact .contact__credit');
            await expect(credit).toContainText(t.footer.rights);
            await expect(credit).toContainText(t.footer.cubrama);
            await expect(credit.locator('a')).toHaveAttribute('href', 'https://cubrama.com');
            await expect(credit.locator('a')).toHaveAttribute('target', '_blank');

            await expect(page.locator('#contact .contact__how')).toHaveText(t.footer.how);
            await expect(page.locator('#contact .contact__how')).toHaveAttribute('href', new RegExp(`${HOW_PATH[language]}$`));
        });

        test(`${language}: the line signature of the section in view is the orange one`, async ({ page }) => {
            await skipWebGLDraws(page);
            await open(page, `${ROUTES[language]}#about`);

            await expect(page.locator('#about .line-signature')).toHaveClass(/is-active/);
            await expect(page.locator('#contact .line-signature')).not.toHaveClass(/is-active/);
        });
    }

    test('no solid block behind the text of Work, Experience or About: it sits on the scene', async ({ page }) => {
        await skipWebGLDraws(page);
        await open(page, './');

        for (const selector of ['.project-detail', '.projects__list .project-card.is-active', '.experience__panel', '.experience__row.is-active', '.about__panel']) {
            const element = page.locator(selector).first();
            await expect(element, selector).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
            await expect(element, selector).toHaveCSS('background-image', 'none');
        }
    });

    test('the old #work hash lands on Projects and the address shows #projects', async ({ page }) => {
        await skipWebGLDraws(page);
        await open(page, './#work');

        await expect(page).toHaveURL(/\/#projects$/);
        await expect(page.locator('[data-nav="projects"]')).toHaveAttribute('aria-current', 'page');
    });

    test('the console has no problems, and only the technical signature as information', async ({ page }) => {
        const problems = collectConsoleProblems(page);
        const signature = collectConsoleSignature(page);
        await page.goto('./');
        await page.waitForLoadState('load');
        await page.waitForTimeout(500);

        expect(problems).toEqual([]);
        expect(signature).toHaveLength(1);
        expect(signature[0]).toMatch(/^Juan Aressi ·/);
        expect(signature[0]).not.toMatch(/\p{Extended_Pictographic}/u);
    });

    test('the cube on the books stays uncovered by About and by Contact, with the scene rendered', async ({ page }) => {
        test.fixme(test.info().project.name === 'firefox', "passes alone in Firefox, but in the full Firefox run it waits for the scene (2 min timeout) after earlier scene boots in the same run: the same effect as in the Experience spec (fixme, see the QA report)");
        const problems = collectConsoleProblems(page);
        await page.setViewportSize({ width: 1440, height: 900 });

        for (const section of ['about', 'contact'] as const) {
            await page.goto(`./?debug=perf#${section}`);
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
            expect(cube, `${section}: the cube is in the scene`).not.toBeNull();
            expect(cube!.left).toBeGreaterThan(0);
            expect(cube!.right).toBeLessThan(1);
            const cubeBox = { left: cube!.left * 1440, right: cube!.right * 1440, top: cube!.top * 900, bottom: cube!.bottom * 900 };

            const panel = await page.locator(`#${section} ${section === 'about' ? '.about__panel' : '.contact__panel'}`).boundingBox();
            expect(panel).not.toBeNull();
            const overlaps =
                panel!.x < cubeBox.right &&
                panel!.x + panel!.width > cubeBox.left &&
                panel!.y < cubeBox.bottom &&
                panel!.y + panel!.height > cubeBox.top;
            expect(overlaps, `${section}: panel ${JSON.stringify(panel)} over cube ${JSON.stringify(cubeBox)}`).toBe(false);

            if (section === 'about') {
                // The About text panel stays clear of the monitor's screen as well.
                const screen = await page.evaluate(() =>
                    (window as unknown as { __perf: { monitorScreen(): { centerX: number; width: number } } }).__perf.monitorScreen()
                );
                const screenLeft = (screen.centerX - screen.width / 2) * 1440;
                expect(panel!.x + panel!.width, 'about panel right edge before the screen').toBeLessThan(screenLeft);
            }
        }

        expect(problems).toEqual([]);
    });
});

test.describe('About and Contact on the phone', () => {
    for (const language of LANGUAGES) {
        test(`${language}: both sections read from the left edge, in one column`, async ({ page }) => {
            await skipWebGLDraws(page);
            await open(page, ROUTES[language], 390, 844);

            const edges = await page.evaluate(() => {
                const paddingLeft = parseFloat(getComputedStyle(document.getElementById('content')!).paddingLeft);
                const pick = (selector: string) => document.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
                return {
                    paddingLeft,
                    aboutTitle: pick('#about h2').left,
                    aboutText: pick('#about [data-about-copy]').left,
                    contactTitle: pick('#contact h2').left,
                    contactText: pick('#contact .contact__text').left,
                    contactRight: pick('#contact .contact__actions').right,
                    width: window.innerWidth,
                };
            });
            for (const left of [edges.aboutTitle, edges.aboutText, edges.contactTitle, edges.contactText]) {
                expect(Math.abs(left - edges.paddingLeft)).toBeLessThan(2);
            }
            expect(edges.contactRight).toBeLessThanOrEqual(edges.width);
        });
    }
});
