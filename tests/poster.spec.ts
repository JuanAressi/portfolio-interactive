import { expect, test } from '@playwright/test';
import { collectConsoleProblems } from './console-problems.ts';

const VIEWPORTS = [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
];

for (const viewport of VIEWPORTS) {
    const size = `${viewport.width}×${viewport.height}`;

    test(`with Save-Data the poster stays and the scene is not downloaded at ${size}`, async ({ page }) => {
        const problems = collectConsoleProblems(page);
        const requests: string[] = [];
        page.on('request', request => requests.push(request.url()));

        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'connection', {
                value: { saveData: true },
                configurable: true,
            });
        });
        await page.setViewportSize(viewport);
        await page.goto('./');

        // Longer than the idle period that would start the scene (scene-boot.ts: 1.5 s at most).
        await page.waitForTimeout(2500);
        await expect(page.locator('.scene-poster')).toBeVisible();
        await expect(page.locator('canvas')).toHaveCount(0);
        expect(requests.filter(url => /\/_astro\/(scene|three)\./.test(url))).toEqual([]);
        expect(requests.filter(url => url.endsWith('.glb'))).toEqual([]);
        expect(problems).toEqual([]);
    });

    test(`without WebGL the poster is what stays on screen at ${size}`, async ({ page }) => {
        const problems = collectConsoleProblems(page);

        await page.addInitScript(() => {
            const original = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function (
                this: HTMLCanvasElement,
                type: string,
                ...options: unknown[]
            ) {
                if (type === 'webgl' || type === 'webgl2') return null;
                return Reflect.apply(original, this, [type, ...options]);
            } as typeof original;
        });
        await page.setViewportSize(viewport);
        await page.goto('./');

        await expect(page.locator('.scene-poster')).toBeVisible();
        await expect(page.locator('#canvas-container')).not.toHaveClass(/is-rendered/);
        await expect(page.locator('canvas')).toHaveCount(0);
        expect(problems).toEqual([]);
    });

    test(`with WebGL the poster leaves once the scene renders at ${size}`, async ({ page }) => {
        const problems = collectConsoleProblems(page);
        await page.setViewportSize(viewport);
        await page.goto('./');

        await expect(page.locator('#canvas-container')).toHaveClass(/is-rendered/, { timeout: 60_000 });
        await expect
            .poll(() => page.locator('.scene-poster').evaluate(element => getComputedStyle(element).opacity))
            .toBe('0');
        expect(problems).toEqual([]);
    });
}
