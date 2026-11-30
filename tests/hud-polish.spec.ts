import { expect, test, type Page } from '@playwright/test';

const CARD_SELECTOR = '[data-work-card="monitor"]';
const DENSE_JOB_IDS = ['ignitix', 'capgemini', 'secco', 'persiscal', 'sacsi'] as const;
const ROUTES = { en: './en/', es: './' } as const;
const LANGUAGES = Object.keys(ROUTES) as Array<keyof typeof ROUTES>;

// This suite only reads the DOM. Under software WebGL a frame takes seconds, enough to starve
// the main thread and time tests out, so draw calls are skipped. The render loop still runs.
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

async function openPortfolio(page: Page, route: string = ROUTES.es): Promise<void> {
    await skipWebGLDraws(page);
    await page.goto(route);
    await page.locator(CARD_SELECTOR).waitFor({ state: 'attached' });
    await page.addStyleTag({
        content: `
            *, *::before, *::after {
                animation-delay: 0s !important;
                animation-duration: 0s !important;
                transition-duration: 0s !important;
            }
        `,
    });
    await page.evaluate(() => document.fonts.ready);
}

async function expectActiveCardFits(page: Page, jobId: (typeof DENSE_JOB_IDS)[number]) {
    const result = await page.evaluate(
        ({ activeJob, cardSelector }) => {
            const item = document.querySelector<HTMLElement>(
                `[data-job-row="${activeJob}"]`
            );
            item?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

            const root = document.querySelector<HTMLElement>(cardSelector);
            if (!root) throw new Error('Monitor card not found');
            const tolerance = 1;
            const clampedSelectors = [
                '[data-work-field="outcome"]',
                '[data-work-field="bullets"] li',
            ];

            const truncated = clampedSelectors.flatMap(selector =>
                Array.from(root.querySelectorAll<HTMLElement>(selector))
                    .filter(element => element.scrollHeight > element.clientHeight + tolerance)
                    .map(element => element.textContent?.trim() || element.tagName)
            );

            const metrics = {
                activeJob: root.dataset.activeJob,
                truncated,
                cardOverflows:
                    root.scrollHeight > root.clientHeight + tolerance ||
                    root.scrollWidth > root.clientWidth + tolerance,
            };
            return metrics;
        },
        { activeJob: jobId, cardSelector: CARD_SELECTOR }
    );

    expect(result.activeJob).toBe(jobId);
    expect(result.truncated, `${jobId}: clamped text was truncated`).toEqual([]);
    expect(result.cardOverflows, `${jobId}: card content exceeds 960×508`).toBe(false);
}

test.describe('HUD polish', () => {
    for (const language of LANGUAGES) {
        test(`all dense job cards fit in ${language}`, async ({ page }) => {
            test.fixme(test.info().project.name === 'firefox', "passes alone in Firefox, but in the full Firefox run it waits for the scene (2 min timeout) after earlier scene boots in the same run: the same effect as in the Experience spec (fixme, see the QA report)");
            await page.setViewportSize({ width: 1280, height: 800 });
            await openPortfolio(page, `${ROUTES[language]}#experience`);

            for (const jobId of DENSE_JOB_IDS) {
                await expectActiveCardFits(page, jobId);
            }
        });
    }

    test('mouseenter wiring still activates the monitor preview', async ({ page }) => {
        test.fixme(test.info().project.name === 'firefox', "passes alone in Firefox, but in the full Firefox run it waits for the scene (2 min timeout) after earlier scene boots in the same run: the same effect as in the Experience spec (fixme, see the QA report)");
        await page.setViewportSize({ width: 1280, height: 800 });
        await openPortfolio(page, `${ROUTES.es}#experience`);

        const activeJob = await page.evaluate(cardSelector => {
            document
                .querySelector('[data-job-row="ignitix"]')
                ?.dispatchEvent(new MouseEvent('mouseenter'));
            const card = document.querySelector<HTMLElement>(cardSelector);
            const result = card?.dataset.activeJob;
            return result;
        }, CARD_SELECTOR);
        expect(activeJob).toBe('ignitix');
    });

    test('monitor card uses the lit palette and primary icon color', async ({ page }) => {
        test.fixme(test.info().project.name === 'firefox', "passes alone in Firefox, but in the full Firefox run it waits for the scene (2 min timeout) after earlier scene boots in the same run: the same effect as in the Experience spec (fixme, see the QA report)");
        await page.setViewportSize({ width: 1280, height: 800 });
        await openPortfolio(page, `${ROUTES.es}#experience`);

        const palette = await page.evaluate(cardSelector => {
            const card = document.querySelector<HTMLElement>(cardSelector);
            if (!card) throw new Error('Monitor card not found');
            const idleOpacity = getComputedStyle(card).opacity;

            document
                .querySelector('[data-job-row="ignitix"]')
                ?.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
            const techIcon = card.querySelector<SVGElement>('[data-work-field="techs"] svg');
            if (!techIcon) throw new Error('Active monitor card not found');

            const result = {
                idleOpacity,
                activeOpacity: getComputedStyle(card).opacity,
                background: getComputedStyle(card).backgroundColor,
                foreground: getComputedStyle(card).color,
                techColor: getComputedStyle(techIcon).color,
            };
            return result;
        }, CARD_SELECTOR);

        // At rest the card shows its screen saver, so it is visible too (T8).
        expect(palette.idleOpacity).toBe('1');
        expect(palette.activeOpacity).toBe('1');
        expect(palette.background).toBe('rgb(245, 245, 240)');
        expect(palette.foreground).toBe('rgb(17, 24, 39)');
        expect(palette.techColor).not.toBe(palette.foreground);
    });

    test('Work content occupies the reserved right lane on desktop', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await openPortfolio(page);

        const panel = await page.locator('#experience .experience__panel').boundingBox();
        expect(panel).not.toBeNull();
        expect(panel!.x).toBeGreaterThan(1280 * 0.65);
        expect(panel!.x + panel!.width).toBeLessThanOrEqual(1280);
    });

    test('scroll position updates the active section and aria-current (incl. Contact)', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await openPortfolio(page);

        const home = page.locator('[data-nav="home"]');
        const work = page.locator('[data-nav="experience"]');
        const about = page.locator('[data-nav="about"]');
        const contact = page.locator('[data-nav="contact"]');

        await expect(home).toHaveAttribute('aria-current', 'page');

        await page.evaluate(() => {
            window.scrollTo(0, document.getElementById("experience")!.offsetTop);
        });
        await expect(work).toHaveAttribute('aria-current', 'page');
        const activeWorkColor = await work
            .locator('svg')
            .evaluate(element => getComputedStyle(element).color);
        expect(activeWorkColor).not.toBe('rgb(226, 232, 240)');

        await page.evaluate(() => {
            window.scrollTo(0, document.getElementById('about')!.offsetTop);
        });
        await expect(about).toHaveAttribute('aria-current', 'page');
        await expect(page.locator('#bottom-nav [aria-current="page"]')).toHaveCount(1);

        // Regression: NAV_SECTION_IDS single-source refactor (scroll.ts) — Contact
        // must scroll+activate exactly like Home/Work/About did before the refactor.
        await page.evaluate(() => {
            window.scrollTo(0, document.getElementById('contact')!.offsetTop);
        });
        await expect(contact).toHaveAttribute('aria-current', 'page');
        await expect(page.locator('#bottom-nav [aria-current="page"]')).toHaveCount(1);
    });

    test('regression: bottom nav fits without overlap at mobile width (4 icons, not 6)', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 390, height: 700 });
        await openPortfolio(page);

        const navButtons = page.locator(
            '[data-nav="home"], [data-nav="experience"], [data-nav="about"], [data-nav="contact"]'
        );
        const boxes = await navButtons.evaluateAll(elements =>
            elements.map(element => element.getBoundingClientRect())
        );

        expect(boxes.length).toBe(4);

        for (let i = 1; i < boxes.length; i++) {
            const prev = boxes[i - 1];
            const curr = boxes[i];
            // No horizontal overlap between adjacent nav icon boxes.
            expect(curr.left).toBeGreaterThanOrEqual(prev.right - 1);
        }

        const nav = page.locator('#bottom-nav');
        const navBox = await nav.boundingBox();
        expect(navBox).not.toBeNull();
        expect(navBox!.x).toBeGreaterThanOrEqual(0);
        expect(navBox!.x + navBox!.width).toBeLessThanOrEqual(391);
    });

    for (const width of [1280, 1024]) {
        // About is a solid panel on the left, clear of the monitor (T11): its reading column stays narrow.
        test(`About reads in a narrow panel on the left at ${width}px`, async ({ page }) => {
            await page.setViewportSize({ width, height: 800 });
            await openPortfolio(page);

            const box = await page.locator('#about .about__panel').boundingBox();
            expect(box).not.toBeNull();
            expect(box!.width).toBeGreaterThan(260);
            expect(box!.width).toBeLessThanOrEqual(420);
            expect(box!.x).toBeLessThan(width * 0.4);
        });
    }

    for (const language of LANGUAGES) {
        test(`About stays inside its container on a narrow viewport in ${language}`, async ({
            page,
        }) => {
            await page.setViewportSize({ width: 390, height: 700 });
            await openPortfolio(page, ROUTES[language]);

            const metrics = await page.locator('[data-about-copy]').evaluate(element => {
                const rect = element.getBoundingClientRect();
                const parentRect = element.parentElement!.getBoundingClientRect();
                return {
                    left: rect.left,
                    right: rect.right,
                    width: rect.width,
                    parentWidth: parentRect.width,
                    contentOverflows: element.scrollWidth > element.clientWidth + 1,
                };
            });

            expect(metrics.left).toBeGreaterThanOrEqual(0);
            expect(metrics.right).toBeLessThanOrEqual(391);
            expect(metrics.width).toBeLessThanOrEqual(metrics.parentWidth + 1);
            expect(metrics.contentOverflows).toBe(false);
        });
    }

    test('language trigger and menu share the dock alignment', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await openPortfolio(page);

        const workIcon = page.locator('[data-nav="experience"] svg');
        const translateIcon = page.locator('[data-nav="translate"] svg');
        const trigger = page.locator('.dropdown-trigger');
        const menu = page.locator('.dropdown-menu');

        const workBox = await workIcon.boundingBox();
        const translateBox = await translateIcon.boundingBox();
        expect(workBox).not.toBeNull();
        expect(translateBox).not.toBeNull();
        expect(Math.abs(workBox!.y - translateBox!.y)).toBeLessThanOrEqual(1);

        await trigger.click();
        await expect(trigger).toHaveAttribute('aria-expanded', 'true');

        const triggerBox = await trigger.boundingBox();
        const menuBox = await menu.boundingBox();
        expect(triggerBox).not.toBeNull();
        expect(menuBox).not.toBeNull();
        const triggerCenter = triggerBox!.x + triggerBox!.width / 2;
        const menuCenter = menuBox!.x + menuBox!.width / 2;
        expect(Math.abs(triggerCenter - menuCenter)).toBeLessThanOrEqual(2);

        await page.locator('body').click({ position: { x: 10, y: 10 } });
        await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });
});
