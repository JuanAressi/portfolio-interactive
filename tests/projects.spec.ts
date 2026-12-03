import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems } from './console-problems.ts';

// The Work section (T9): the cards choose the project on the monitor, the light takes its color, the
// live site is browsed from the desktop only, and the phone shows the project in view.
// Opened with ?debug=perf, which exposes the monitor's light (window.__perf.monitorLight()).

// Chrome warns about allow-scripts with allow-same-origin in any sandboxed frame: the site needs both
// (see project-screen.ts), so the warning is expected and only it is filtered.
const SANDBOX_WARNING = /allow-scripts and allow-same-origin/;

const SITE_STUB = '<!doctype html><html><body><h1>SofiGior stub</h1></body></html>';

async function open(page: Page, route = './?debug=perf') {
    // The live site is not fetched: the frame gets a stub, so the test does not depend on the network.
    await page.route('https://sofigior.com/**', route =>
        route.fulfill({ status: 200, contentType: 'text/html', body: SITE_STUB })
    );
    await page.goto(route);
    await page.waitForFunction(() => document.getElementById('canvas-container')?.classList.contains('is-rendered'), null, {
        timeout: 180_000,
    });
    await page.evaluate(() => document.fonts.ready);
}

const lightOf = (page: Page) =>
    page.evaluate(() => (window as unknown as { __perf: { monitorLight(): { color: string; intensity: number } } }).__perf.monitorLight());

const screenOf = (page: Page) =>
    page.evaluate(() =>
        (window as unknown as { __perf: { monitorScreen(): { centerX: number; width: number } } }).__perf.monitorScreen()
    );

test.describe('Work section at 1440×900', () => {
    test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, contextOptions: { reducedMotion: 'reduce' } });

    test('the detail ends above the cube on the desk, whichever the project', async ({ page }) => {
        test.fixme(test.info().project.name === 'firefox', 'waits for the scene after several boots in one run, as in the Experience spec');
        await open(page, './?debug=perf#projects');
        const cube = await page.evaluate(() =>
            (window as unknown as { __perf: { cubeInFrame(): { left: number; top: number } } }).__perf.cubeInFrame()
        );
        for (const slug of ['voryn', 'sofigior']) {
            await page.locator(`button[data-project="${slug}"]`).click();
            const bottom = await page
                .locator(`[data-project-detail="${slug}"] > *`)
                .evaluateAll(elements => Math.max(...elements.map(element => element.getBoundingClientRect().bottom)));
            expect(bottom, `${slug}: bottom of the detail`).toBeLessThan(cube.top * 900);
        }
    });

    test('the nav has the five sections, and the hero button goes to Work', async ({ page }) => {
        await open(page, './');
        const nav = page.locator('#bottom-nav [data-nav]:not([data-nav="translate"])');
        await expect(nav.evaluateAll(buttons => buttons.map(button => button.getAttribute('data-nav')))).resolves.toEqual([
            'home',
            'projects',
            'experience',
            'about',
            'contact',
        ]);
        await page.locator('.hero__actions a', { hasText: 'Ver trabajos' }).click();
        await expect(page.locator('[data-nav="projects"]')).toHaveAttribute('aria-current', 'page');
        await expect(page).toHaveURL(/#projects$/);
    });

    test('a card selects its project: the detail, the monitor and the light change', async ({ page }) => {
        const problems = collectConsoleProblems(page);
        await open(page);
        await page.locator('[data-nav="projects"]').click();
        await expect(page.locator('[data-nav="projects"]')).toHaveAttribute('aria-current', 'page');

        // Voryn is first: its detail and its blue light.
        await expect(page.locator('[data-project="voryn"][aria-pressed="true"]')).toHaveCount(1);
        await expect(page.locator('[data-project-detail="voryn"]')).toBeVisible();
        await expect.poll(() => lightOf(page)).toEqual({ color: '#38bdf8', intensity: expect.any(Number) });

        await page.locator('.projects__list [data-project="sofigior"]').click();
        await expect(page.locator('[data-project-detail="sofigior"]')).toBeVisible();
        await expect(page.locator('[data-project-detail="voryn"]')).toBeHidden();
        await expect.poll(async () => (await lightOf(page)).color).toBe('#fb7185');

        // Leaving the section: the Experience section shows its job card on the monitor (T10), so the
        // light is the card's glow (MONITOR_GLOW_INTENSITY = 0.12 / 0.5), not the neutral one at rest.
        await page.locator('[data-nav="experience"]').click();
        await expect(page.locator('[data-nav="experience"]')).toHaveAttribute('aria-current', 'page');
        await expect.poll(async () => (await lightOf(page)).color).toBe('#f5f5f0');
        await expect.poll(async () => (await lightOf(page)).intensity).toBeCloseTo(0.24, 2);

        expect(problems.filter(problem => !SANDBOX_WARNING.test(problem))).toEqual([]);
    });

    test('the live site is browsed with the keyboard: Explorar, Volver, Escape', async ({ page }) => {
        const problems = collectConsoleProblems(page);
        await open(page);
        await page.locator('[data-nav="projects"]').click();
        await page.locator('.projects__list [data-project="sofigior"]').click();

        const frame = page.locator('.project-screen__frame');
        await expect(frame).toHaveAttribute('src', 'https://sofigior.com');
        await expect(frame).toHaveAttribute('inert', '');

        const explore = page.locator('[data-project-detail="sofigior"] [data-explore]');
        await explore.focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('html')).toHaveClass(/is-exploring/);
        await expect(frame).not.toHaveAttribute('inert', '');
        // The focus goes to Volver, which the keyboard can reach.
        const back = page.locator('[data-project-detail="sofigior"] [data-back]');
        await expect(back).toBeFocused();
        // The monitor fills most of the window while browsing (the camera went to the screen).
        await expect.poll(async () => (await screenOf(page)).width).toBeGreaterThan(0.6);
        expect(Math.abs((await screenOf(page)).centerX - 0.5)).toBeLessThan(0.02);

        await page.keyboard.press('Escape');
        await expect(page.locator('html')).not.toHaveClass(/is-exploring/);
        await expect(frame).toHaveAttribute('inert', '');
        await expect(explore).toBeFocused();
        await expect.poll(async () => (await screenOf(page)).width).toBeLessThan(0.5);

        await explore.press('Enter');
        await expect(back).toBeFocused();
        await back.press('Enter');
        await expect(page.locator('html')).not.toHaveClass(/is-exploring/);

        expect(problems.filter(problem => !SANDBOX_WARNING.test(problem))).toEqual([]);
    });

    test('Voryn is not embedded: a capture scrolls on the monitor, and there is no explore button', async ({ page }) => {
        await open(page);
        await page.locator('[data-nav="projects"]').click();
        await page.locator('.projects__list [data-project="voryn"]').click();

        await expect(page.locator('[data-project-detail="voryn"] [data-explore]')).toBeHidden();
        await expect(page.locator('[data-project-detail="voryn"] a[target="_blank"]')).toHaveAttribute('href', 'https://voryn.com.ar');
        await expect(page.locator('.project-screen__frame')).toHaveCount(0);
        // Reduced motion: the static hero, not the scrolling page.
        await expect(page.locator('.project-screen__image')).toHaveAttribute('src', /hero/);
        await expect(page.locator('.project-screen__image')).toHaveAttribute('data-motion', 'none');
    });

    test('the case link goes to the project page in each language', async ({ page }) => {
        await open(page);
        await page.locator('[data-nav="projects"]').click();
        await expect(page.locator('[data-project-detail="voryn"] .project-detail__case')).toHaveAttribute(
            'href',
            /\/trabajos\/voryn\/$/
        );
    });
});

test.describe('Work section at 390×844', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, contextOptions: { reducedMotion: 'no-preference' } });

    test('the cards are links; the one in view picks the project; the window has no site', async ({ page }) => {
        const problems = collectConsoleProblems(page);
        await open(page);
        const sofigiorCard = page.locator('.projects__phone-list [data-project="sofigior"]');
        await expect(sofigiorCard).toHaveAttribute('href', /\/trabajos\/sofigior\/$/);
        await expect(page.locator('.projects__list')).toBeHidden();

        await sofigiorCard.evaluate(card => card.scrollIntoView({ block: 'center' }));
        await expect(sofigiorCard).toHaveAttribute('aria-current', 'true');
        await expect.poll(async () => (await lightOf(page)).color).toBe('#fb7185');
        // Back to Voryn's card: the one in view picks it, and the light turns blue.
        const vorynCard = page.locator('.projects__phone-list [data-project="voryn"]');
        await vorynCard.evaluate(card => card.scrollIntoView({ block: 'center' }));
        await expect(vorynCard).toHaveAttribute('aria-current', 'true');
        await expect.poll(async () => (await lightOf(page)).color).toBe('#38bdf8');
        // The phone never loads the live site: the window shows the capture scrolling.
        await expect(page.locator('.project-screen__frame')).toHaveCount(0);
        await expect(page.locator('.project-screen__image')).toHaveAttribute('data-motion', 'scroll');

        expect(problems.filter(problem => !SANDBOX_WARNING.test(problem))).toEqual([]);
    });
});
