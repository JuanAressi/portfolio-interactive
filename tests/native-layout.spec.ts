import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems } from './console-problems.ts';

// The native layout (T7): a phone, or a short window. The scene is a window at the top, the content
// scrolls below it, the nav is a pill at the bottom.
const VIEWPORTS = [
    { name: '390×844', width: 390, height: 844, isMobile: true },
    { name: '360×740', width: 360, height: 740, isMobile: true },
];

/** The text element lowest in a section: its last line, the one the reader gets to last. */
const LOWEST_TEXT = `
    function lowestText(sectionId) {
        const leaves = [...document.querySelectorAll('#' + sectionId + ' p, #' + sectionId + ' li, #' + sectionId + ' a, #' + sectionId + ' span, #' + sectionId + ' h2')]
            .filter(el => [...el.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim()))
            .filter(el => el.getBoundingClientRect().height > 0);
        let best = null;
        for (const el of leaves) {
            const rect = el.getBoundingClientRect();
            if (!best || rect.bottom > best.rect.bottom) best = { element: el, rect };
        }
        return best;
    }
`;

// Defined in the page by LOWEST_TEXT.
declare function lowestText(sectionId: string): { element: HTMLElement; rect: DOMRect };

async function openHome(page: Page, route = './') {
    await page.goto(route);
    await page.waitForFunction(() => document.getElementById('canvas-container')?.classList.contains('is-rendered'), null, {
        timeout: 180_000,
    });
    await page.evaluate(() => document.fonts.ready);
}

/**
 * Text that is seen on top of the window or the nav. A text element is hidden where something else
 * is on top of it; here it is an overlap when the element at a point of the overlap is the text.
 */
async function visibleTextOverNavOrWindow(page: Page): Promise<string[]> {
    return page.evaluate(() => {
        const window_ = document.getElementById('canvas-container')!.getBoundingClientRect();
        const nav = document.getElementById('bottom-nav')!.getBoundingClientRect();
        const regions = [window_, nav];
        const leaves = [...document.querySelectorAll<HTMLElement>('#content h1, #content h2, #content p, #content li, #content a, #content span')]
            .filter(el => [...el.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent!.trim()));
        const problems: string[] = [];
        for (const el of leaves) {
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) continue;
            for (const region of regions) {
                const left = Math.max(r.left, region.left);
                const right = Math.min(r.right, region.right);
                const top = Math.max(r.top, region.top);
                const bottom = Math.min(r.bottom, region.bottom);
                if (right - left < 2 || bottom - top < 2) continue;
                for (const [x, y] of [
                    [left + 1, top + 1],
                    [right - 1, bottom - 1],
                    [(left + right) / 2, (top + bottom) / 2],
                ]) {
                    const topmost = document.elementFromPoint(x, y);
                    if (topmost && el.contains(topmost)) {
                        problems.push(`${el.tagName.toLowerCase()} "${el.textContent!.trim().slice(0, 30)}" at ${Math.round(y)}px`);
                        break;
                    }
                }
            }
        }
        return problems;
    });
}

for (const { name, width, height, isMobile } of VIEWPORTS) {
    test.describe(`native layout at ${name}`, () => {
        test.use({ viewport: { width, height }, isMobile, hasTouch: isMobile, contextOptions: { reducedMotion: 'reduce' } });

        test('no text is seen over the window or the nav at any scroll step', async ({ page }) => {
            const problems = collectConsoleProblems(page);
            await openHome(page);
            const max = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
            const steps = 14;
            const seen: string[] = [];
            for (let step = 0; step <= steps; step++) {
                await page.evaluate(y => window.scrollTo(0, y), (max * step) / steps);
                await page.waitForTimeout(120);
                seen.push(...(await visibleTextOverNavOrWindow(page)));
            }
            expect(seen).toEqual([]);
            expect(problems).toEqual([]);
        });

        test('the last paragraph of each section is fully above the nav', async ({ page }) => {
            await openHome(page);
            await page.addScriptTag({ content: LOWEST_TEXT });
            for (const id of ['experience', 'about', 'contact']) {
                const bottom = await page.evaluate(sectionId => lowestText(sectionId).rect.bottom + window.scrollY, id);
                const navTop = await page.evaluate(() => document.getElementById('bottom-nav')!.getBoundingClientRect().top);
                await page.evaluate(([target, navY]) => window.scrollTo(0, target - navY + 16), [bottom, navTop] as const);
                await page.waitForTimeout(120);
                const result = await page.evaluate(sectionId => {
                    const { element, rect: r } = lowestText(sectionId);
                    const nav = document.getElementById('bottom-nav')!.getBoundingClientRect();
                    const center = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
                    return { bottomAboveNav: r.bottom <= nav.top, visible: Boolean(center && element.contains(center)) };
                }, id);
                expect(result.bottomAboveNav, `${id}: last paragraph bottom above nav`).toBe(true);
                expect(result.visible, `${id}: last paragraph is what is on screen`).toBe(true);
            }
        });

        test('the canvas and the CSS3D layer follow the window, across the breakpoint, without a reload', async ({ page }) => {
            await openHome(page);
            const sizes = () =>
                page.evaluate(() => {
                    const box = document.getElementById('canvas-container')!;
                    const canvas = box.querySelector('canvas')!;
                    const css = document.getElementById('css3d-root')!;
                    return {
                        box: [box.clientWidth, box.clientHeight],
                        canvas: [canvas.style.width, canvas.style.height],
                        css: [css.style.width, css.style.height],
                    };
                });
            const expectedFor = (box: number[]) => ({
                box,
                canvas: [`${box[0]}px`, `${box[1]}px`],
                css: [`${box[0]}px`, `${box[1]}px`],
            });

            // The observer follows the container a frame later: wait until all three agree.
            const agrees = async () => {
                const now = await sizes();
                const want = expectedFor(now.box);
                return JSON.stringify({ canvas: now.canvas, css: now.css }) === JSON.stringify({ canvas: want.canvas, css: want.css });
            };

            await expect.poll(agrees).toBe(true);

            // Desktop: the window is the whole screen.
            await page.setViewportSize({ width: 1024, height: 768 });
            await expect.poll(async () => (await sizes()).box[0]).toBe(1024);
            await expect.poll(agrees).toBe(true);

            // Back to the phone: the window is the top one again (1 px border on each side).
            await page.setViewportSize({ width: width, height });
            await expect.poll(async () => (await sizes()).box[0]).toBe(width - 26);
            await expect.poll(agrees).toBe(true);
        });
    });
}
