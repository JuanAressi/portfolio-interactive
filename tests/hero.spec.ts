import { expect, test, type Page } from '@playwright/test';
import { dictionaries } from '../src/i18n/index.ts';
import { collectConsoleProblems } from './console-problems.ts';

// The hero (T8): the buttons go to their sections, the nav answers at once, the entrance plays in
// sequence (none with reduced motion), and the monitor's screen at rest is a screen saver.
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

/** The CSS animations on the hero and the nav that have not finished. */
function entranceAnimations(page: Page) {
    return page.evaluate(() =>
        document
            .getAnimations()
            .filter(animation => 'animationName' in animation)
            .flatMap(animation => {
                const target = (animation.effect as KeyframeEffect | null)?.target;
                if (!(target instanceof Element) || !target.closest('.hero, #bottom-nav')) return [];
                const timing = animation.effect!.getComputedTiming();
                return [
                    {
                        target: `${target.className} ${target.parentElement?.className ?? ''}`,
                        delay: Number(timing.delay),
                        end: Number(timing.endTime),
                        iterations: Number(timing.iterations),
                        state: animation.playState,
                    },
                ];
            })
    );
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

        test('the nav answers a real click within 300 ms, measured from the input event, and is clickable from the first frame', async ({ page }) => {
            await page.addInitScript(() => {
                const w = window as unknown as {
                    navPointerEventsAtStart: string;
                    clickStamp?: number;
                    answeredAt?: number;
                    longTasks: number[];
                };
                w.longTasks = [];
                // Recorded before any script runs: the nav's pointer-events at the first frame.
                document.addEventListener('DOMContentLoaded', () => {
                    const nav = document.getElementById('bottom-nav');
                    w.navPointerEventsAtStart = nav ? getComputedStyle(nav).pointerEvents : 'missing';
                });
                // The input's own timestamp (when the browser received the click), not when a script called it.
                document.addEventListener(
                    'click',
                    event => {
                        if ((event.target as Element).closest('[data-nav="projects"]')) {
                            w.clickStamp ??= event.timeStamp;
                        }
                    },
                    true
                );
                // When the nav marks its section: the handler's own answer.
                new MutationObserver(() => {
                    const target = document.querySelector('[data-nav="projects"]');
                    if (target?.getAttribute('aria-current') === 'page') {
                        w.answeredAt ??= performance.now();
                    }
                }).observe(document, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
                // The main thread's long tasks: what a click can wait behind.
                if (PerformanceObserver.supportedEntryTypes?.includes('longtask')) {
                    new PerformanceObserver(list => {
                        for (const entry of list.getEntries()) w.longTasks.push(entry.duration);
                    }).observe({ type: 'longtask', buffered: true });
                }
            });
            // On the phone the CPU is four times slower, as in the profile (scene:profile); the test does not depend on it otherwise.
            // The CPU throttling is a Chromium protocol (CDP); the other browsers run the same test unthrottled.
            if ((page.viewportSize()?.width ?? 1440) < 768 && test.info().project.name === 'chromium') {
                const cdp = await page.context().newCDPSession(page);
                await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
            }
            await page.goto('./');
            // The interactive signal: the document is parsed and the first paint is done (the scene is not in yet).
            await page.waitForFunction(() => document.readyState === 'complete');

            expect(await page.evaluate(() => (window as unknown as { navPointerEventsAtStart: string }).navPointerEventsAtStart)).not.toBe('none');

            await page.locator('[data-nav="projects"]').click();
            await expect(page.locator('[data-nav="projects"]')).toHaveAttribute('aria-current', 'page');
            const { latency, longest } = await page.evaluate(() => {
                const w = window as unknown as { clickStamp?: number; answeredAt?: number; longTasks: number[] };
                return {
                    latency: (w.answeredAt ?? NaN) - (w.clickStamp ?? NaN),
                    longest: Math.max(0, ...w.longTasks),
                };
            });
            console.log(`nav click latency ${latency.toFixed(1)} ms, longest main-thread task ${longest.toFixed(1)} ms`);
            expect(latency).toBeGreaterThanOrEqual(0);
            expect(latency).toBeLessThan(300);
        });

        test('with reduced motion nothing in the hero or the nav is animated', async ({ page }) => {
            await page.goto('./');
            await expect(page.locator('.hero__name')).toHaveCSS('opacity', '1');
            expect(await entranceAnimations(page)).toEqual([]);
        });

        test.describe('with motion allowed', () => {
            test.use({ contextOptions: { reducedMotion: 'no-preference' } });

            test('the entrance plays in sequence: the marks, the name, the texts, the buttons and the nav', async ({ page }) => {
                await page.goto('./', { waitUntil: 'domcontentloaded' });
                const animations = (await entranceAnimations(page)).filter(animation => animation.iterations !== Infinity);
                const startOf = (className: string) =>
                    Math.min(...animations.filter(animation => animation.target.includes(className)).map(animation => animation.delay));

                const order = ['line-signature__item', 'hero__name', 'hero__role', 'hero__pitch', 'hero__actions', 'hero__scroll', 'bottom-nav'];
                const starts = order.map(name => (name === 'bottom-nav' ? startOf('glass') : startOf(name)));
                for (const [index, start] of starts.entries()) {
                    expect(Number.isFinite(start), `${order[index]} is animated`).toBe(true);
                }
                const texts = starts.slice(0, 5);
                expect(texts).toEqual([...texts].sort((a, b) => a - b));
                expect(starts.at(-1)).toBe(1300);
                for (const animation of animations) {
                    expect(animation.end, animation.target).toBeLessThanOrEqual(2000);
                }
            });

            test('the nav takes a click from the first frame, while its entrance has not started', async ({ page }) => {
                await page.goto('./', { waitUntil: 'domcontentloaded' });
                const first = await page.evaluate(() => {
                    const button = document.querySelector<HTMLElement>('[data-nav="contact"]')!;
                    const box = button.getBoundingClientRect();
                    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
                    return {
                        pointerEvents: getComputedStyle(button).pointerEvents,
                        hit: Boolean(hit && button.contains(hit)),
                    };
                });
                expect(first).toEqual({ pointerEvents: 'auto', hit: true });
                await page.locator('[data-nav="contact"]').click({ force: true });
                await expect(page.locator('[data-nav="contact"]')).toHaveAttribute('aria-current', 'page');
            });

            test('once the entrance is over, the hero is plain: fully visible and in place', async ({ page }) => {
                await page.goto('./');
                for (const selector of ['.hero__name', '.hero__role', '.hero__pitch', '.hero__actions']) {
                    await expect(page.locator(selector)).toHaveCSS('opacity', '1');
                    await expect(page.locator(selector)).toHaveCSS('transform', 'none');
                }
                await expect
                    .poll(async () => (await entranceAnimations(page)).filter(a => a.iterations !== Infinity && a.state !== 'finished').length)
                    .toBe(0);
            });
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
            // A scroll of the page (the wheel is not on every phone browser; the scroll event is the same).
            await page.evaluate(() => window.scrollTo(0, 200));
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
