import { expect, test, type Page } from '@playwright/test';
import { dictionaries } from '../src/i18n/index.ts';
import { collectConsoleProblems } from './console-problems.ts';

// The hero (T8): the buttons go to their sections, the nav answers at once, the entrance ends by
// 800 ms, and the monitor's screen at rest is a screen saver.
const VIEWPORTS = [
    { name: '1440×900', width: 1440, height: 900, isMobile: false },
    { name: '390×844', width: 390, height: 844, isMobile: true },
];

async function openHome(page: Page, route = './') {
    await page.goto(route);
    await page.waitForFunction(() => document.getElementById('canvas-container')?.classList.contains('is-rendered'), null, {
        timeout: 180_000,
    });
    await page.evaluate(() => document.fonts.ready);
}

for (const { name, width, height, isMobile } of VIEWPORTS) {
    test.describe(`hero at ${name}`, () => {
        test.use({ viewport: { width, height }, isMobile, hasTouch: isMobile });

        test('the buttons go to their sections, in each language', async ({ page }) => {
            const problems = collectConsoleProblems(page);
            for (const [route, locale] of [
                ['./', 'es'],
                ['./en/', 'en'],
            ] as const) {
                const t = dictionaries[locale];
                await openHome(page, route);

                await page.locator('.hero__actions a', { hasText: t.hero.work }).click();
                await expect(page.locator('[data-nav="projects"]')).toHaveAttribute('aria-current', 'page');
                await expect(page).toHaveURL(new RegExp(`${route.replace('./', '')}#projects$`));

                await openHome(page, route);
                await page.locator('.hero__actions a', { hasText: t.hero.contact }).click();
                await expect(page.locator('[data-nav="contact"]')).toHaveAttribute('aria-current', 'page');
                await expect(page).toHaveURL(new RegExp(`${route.replace('./', '')}#contact$`));
            }
            expect(problems).toEqual([]);
        });

        test('the nav answers a click less than 300 ms after the load, and is clickable from the first frame', async ({ page }) => {
            await page.addInitScript(() => {
                // Recorded before any script runs: the nav's pointer-events at the first frame.
                document.addEventListener('DOMContentLoaded', () => {
                    const nav = document.getElementById('bottom-nav');
                    (window as unknown as { navPointerEventsAtStart: string }).navPointerEventsAtStart = nav
                        ? getComputedStyle(nav).pointerEvents
                        : 'missing';
                });
                window.addEventListener('load', () => {
                    (window as unknown as { loadedAt: number }).loadedAt = performance.now();
                });
                // When the nav marks its section: the handler's own answer, not the test's clicking.
                new MutationObserver(() => {
                    const target = document.querySelector('[data-nav="projects"]');
                    if (target?.getAttribute('aria-current') === 'page') {
                        (window as unknown as { answeredAt?: number }).answeredAt ??= performance.now();
                    }
                }).observe(document, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
            });
            // Right after the load: the scene is not ready yet, and the nav is still entering.
            await page.goto('./');

            expect(await page.evaluate(() => (window as unknown as { navPointerEventsAtStart: string }).navPointerEventsAtStart)).not.toBe('none');

            await page.evaluate(() => document.querySelector<HTMLElement>('[data-nav="projects"]')!.click());
            await expect(page.locator('[data-nav="projects"]')).toHaveAttribute('aria-current', 'page');
            const latency = await page.evaluate(() => {
                const w = window as unknown as { loadedAt: number; answeredAt?: number };
                return (w.answeredAt ?? NaN) - w.loadedAt;
            });
            expect(latency).toBeGreaterThanOrEqual(0);
            expect(latency).toBeLessThan(300);
        });

        test('the entrance is done by 800 ms: every hero and nav animation ends before it', async ({ page }) => {
            await openHome(page);
            const ends = await page.evaluate(() =>
                document
                    .getAnimations()
                    .filter(animation => {
                        const target = (animation.effect as KeyframeEffect | null)?.target;
                        return target instanceof Element && Boolean(target.closest('.hero, #bottom-nav'));
                    })
                    .map(animation => {
                        const timing = animation.effect!.getComputedTiming();
                        return { name: (animation as CSSAnimation).animationName, end: timing.endTime, iterations: timing.iterations };
                    })
            );
            const finite = ends.filter(animation => animation.iterations !== Infinity);
            expect(finite.length).toBeGreaterThan(0);
            for (const animation of finite) {
                expect(animation.end, animation.name).toBeLessThanOrEqual(800);
            }
        });

        test('the role is in mono, in the meta color, and the name has its size', async ({ page }) => {
            await openHome(page);
            const style = await page.evaluate(() => {
                const role = getComputedStyle(document.querySelector('.hero__role')!);
                const name = getComputedStyle(document.querySelector('.hero__name')!);
                return { color: role.color, family: role.fontFamily, size: role.fontSize, name: name.fontSize };
            });
            expect(style.color).toBe('rgb(148, 163, 184)');
            expect(style.family).toContain('JetBrains Mono');
            expect(style.size).toBe('14px');
            expect(style.name).toBe(width < 768 ? '44px' : '80px');
        });

        test('the scroll cue goes with the first scroll', async ({ page }) => {
            await openHome(page);
            await expect(page.locator('.hero__scroll')).toHaveCSS('opacity', '1');
            await page.mouse.move(width / 2, height / 2);
            await page.mouse.wheel(0, 200);
            await expect(page.locator('.hero__scroll')).toHaveCSS('opacity', '0');
        });
    });
}

test.describe('the screen at rest', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('shows the screen saver: six rows, each lit after the one above, every 4 s', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await openHome(page);
        const saver = await page.evaluate(() => {
            const card = document.querySelector<HTMLElement>('[data-work-card="monitor"]')!;
            const items = [...card.querySelectorAll<HTMLElement>('.monitor-saver__row')].map(row => ({
                row: Number(getComputedStyle(row).getPropertyValue('--row')),
                items: row.children.length,
            }));
            const lit = document
                .getAnimations()
                .filter(animation => (animation as CSSAnimation).animationName === 'saver-lit')
                .map(animation => ({
                    delay: Number(animation.effect!.getTiming().delay ?? 0),
                    duration: Number(animation.effect!.getTiming().duration),
                }));
            return {
                idle: card.getAttribute('data-idle'),
                opacity: getComputedStyle(card).opacity,
                items,
                lit,
            };
        });
        expect(saver.idle).toBe('true');
        expect(saver.opacity).toBe('1');
        expect(saver.items.map(row => row.row)).toEqual([0, 1, 2, 3, 4, 5]);

        // One animation per item; the item's row sets its delay: the rows light one after the other, every 4 s.
        const totalItems = saver.items.reduce((sum, row) => sum + row.items, 0);
        expect(saver.lit).toHaveLength(totalItems);
        for (const animation of saver.lit) {
            expect(animation.duration).toBe(24_000);
            expect(animation.delay % 4000).toBe(0);
            expect(animation.delay).toBeLessThan(6 * 4000);
        }
    });

    test('with reduced motion the screen saver is still', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await openHome(page);
        const running = await page.evaluate(
            () => document.getAnimations().filter(animation => (animation as CSSAnimation).animationName === 'saver-lit').length
        );
        expect(running).toBe(0);
    });
});
