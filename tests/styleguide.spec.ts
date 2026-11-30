import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { collectConsoleProblems } from './console-problems.ts';

test.describe('/styleguide/', () => {
    test('loads with a clean console and is noindex', async ({ page }) => {
        const problems = collectConsoleProblems(page);
        await page.goto('./styleguide/');
        await page.evaluate(() => document.fonts.ready);

        await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
        await expect(page.getByRole('heading', { level: 1, name: 'Styleguide' })).toBeVisible();
        expect(problems).toEqual([]);
    });

    test('is not in the sitemap', () => {
        const sitemaps = readdirSync('dist').filter(name => /^sitemap.*\.xml$/.test(name));
        expect(sitemaps.length).toBeGreaterThan(0);
        for (const name of sitemaps) {
            expect(readFileSync(join('dist', name), 'utf8')).not.toContain('styleguide');
        }
    });

    test('the toggle switches the active line signature and its aria-pressed', async ({ page }) => {
        await page.goto('./styleguide/');
        const toggle = page.getByRole('button', { name: 'Toggle active' });
        const line = page.locator('.js-active-line');

        // The active line starts active, and the button says so.
        await expect(toggle).toHaveAttribute('aria-pressed', 'true');
        await expect(line).toHaveClass(/is-active/);

        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-pressed', 'false');
        await expect(line).not.toHaveClass(/is-active/);
    });

    test('the line signature is hidden from assistive technology', async ({ page }) => {
        await page.goto('./styleguide/');
        await expect(page.locator('.line-signature').first()).toHaveAttribute('aria-hidden', 'true');
    });
});
