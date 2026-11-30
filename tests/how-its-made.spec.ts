import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { HOW_TEXT } from '../src/data/how-its-made.ts';
import { collectConsoleProblems } from './console-problems.ts';

// "How it's made" (T12b): both routes, the numbers on the page against the measurements and the test runs,
// the share image, and the console. The numbers are read at build time, so the test checks them against
// the files they come from, not against a copy of them.
const ROOT = process.cwd();
const PAGES = {
    es: { route: '/como-esta-hecho/', canonical: '/como-esta-hecho/', og: 'og-how-es.png' },
    en: { route: '/en/how-its-made/', canonical: '/en/how-its-made/', og: 'og-how-en.png' },
} as const;

const readJson = <T>(relative: string): T => JSON.parse(readFileSync(join(ROOT, relative), 'utf8')) as T;
const nf = (locale: 'es' | 'en', value: number) => value.toLocaleString(locale === 'es' ? 'es-AR' : 'en-US');
const kb = (locale: 'es' | 'en', bytes: number) =>
    (bytes / 1024).toLocaleString(locale === 'es' ? 'es-AR' : 'en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

async function open(page: Page, route: string) {
    const problems = collectConsoleProblems(page);
    await page.goto(route);
    await page.evaluate(() => document.fonts.ready);
    return problems;
}

for (const locale of ['es', 'en'] as const) {
    const { route, canonical, og } = PAGES[locale];
    const text = HOW_TEXT[locale];

    test(`${locale}: the page reads in its language, with no 3D scene`, async ({ page }) => {
        const problems = await open(page, route);

        await expect(page.locator('html')).toHaveAttribute('lang', locale);
        await expect(page.locator('h1')).toHaveText(text.title);
        for (const heading of [text.stackTitle, text.sceneTitle, text.perfTitle, text.qualityTitle, text.imagesTitle]) {
            await expect(page.locator('h2', { hasText: heading })).toHaveCount(1);
        }
        await expect(page.locator('#content, canvas')).toHaveCount(0);
        expect(problems).toEqual([]);
    });

    test(`${locale}: the stack lists the five tools with their versions`, async ({ page }) => {
        await open(page, route);
        const items = await page.locator('.how__list li').allTextContents();
        expect(items).toHaveLength(5);
        const pkg = (name: string) => readJson<{ version: string }>(`node_modules/${name}/package.json`).version;
        expect(items[0]).toContain(pkg('astro'));
        expect(items[1]).toContain(pkg('three'));
        expect(items[2]).toContain(pkg('typescript'));
        expect(items[3]).toContain(pkg('wrangler'));
        expect(items[4]).toContain('Blender');
    });

    test(`${locale}: the scene table has the counts of docs/perf, before and after`, async ({ page }) => {
        await open(page, route);
        const baseline = readJson<{ results: Array<{ mode: string; viewport: string; section: string; calls: number; triangles: number }> }>(
            'docs/perf/baseline.json'
        );
        const after = readJson<{ results: Array<{ mode: string; viewport: string; section: string; calls: number; triangles: number }> }>(
            'docs/perf/gpu-d3d11.json'
        );
        const rows = page.locator('.how__table').first().locator('tbody tr');
        await expect(rows).toHaveCount(4);
        for (const section of ['home', 'work', 'about', 'contact'] as const) {
            const b = baseline.results.find(r => r.mode === 'gl-egl' && r.viewport === 'desktop' && r.section === section)!;
            const a = after.results.find(r => r.mode === 'd3d11' && r.viewport === 'desktop' && r.section === section)!;
            const row = page.locator('.how__table').first().locator('tbody tr', {
                has: page.locator('th', { hasText: text.sceneSections[section] }),
            });
            await expect(row.locator('td').nth(0)).toHaveText(`${nf(locale, b.calls)} → ${nf(locale, a.calls)}`);
            await expect(row.locator('td').nth(1)).toHaveText(`${nf(locale, b.triangles)} → ${nf(locale, a.triangles)}`);
        }
    });

    test(`${locale}: the JavaScript numbers are the ones measured on the built site`, async ({ page }) => {
        await open(page, route);
        const measured = readJson<{ before: { entryGzip: number; totalGzip: number }; after: { entryGzip: number; totalGzip: number } }>(
            'docs/perf/js-size.json'
        );
        const perf = await page.locator('.how__block', { has: page.locator('h2', { hasText: HOW_TEXT[locale].perfTitle }) }).innerText();
        expect(perf).toContain(`${kb(locale, measured.before.entryGzip)} → ${kb(locale, measured.after.entryGzip)} KB`);
        expect(perf).toContain(`${kb(locale, measured.before.totalGzip)} → ${kb(locale, measured.after.totalGzip)} KB`);
    });

    test(`${locale}: the quality numbers are the results of the test runs`, async ({ page }) => {
        await open(page, route);
        const block = page.locator('.how__block', { has: page.locator('h2', { hasText: text.qualityTitle }) });
        const list = execFileSync(
            process.execPath,
            [join(ROOT, 'node_modules/@playwright/test/cli.js'), 'test', '--list', '--project=chromium', '--reporter=json'],
            { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
        );
        const e2e = countListed(JSON.parse(list));
        await expect(block).toContainText(nf(locale, e2e));
        // The unit total is read from Vitest's own report, the same one the build reads.
        const dir = mkdtempSync(join(tmpdir(), 'how-unit-'));
        const report = join(dir, 'unit.json');
        try {
            execFileSync(process.execPath, [join(ROOT, 'node_modules/vitest/vitest.mjs'), 'run', '--reporter=json', `--outputFile=${report}`], {
                cwd: ROOT,
                stdio: 'ignore',
            });
        } catch {
            // A failing test exits non-zero; the report still counts the tests.
        }
        const unit = JSON.parse(readFileSync(report, 'utf8')) as { numTotalTests: number };
        await expect(block).toContainText(nf(locale, unit.numTotalTests));
    });

    test(`${locale}: the share image is the 1200×630 file the page points to`, async ({ page, request }) => {
        await open(page, route);
        await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`${canonical}$`));
        await expect(page.locator(`meta[property="og:image"]`)).toHaveAttribute('content', new RegExp(`${og}$`));
        const response = await request.get(`/${og}`);
        expect(response.status()).toBe(200);
        const bytes = await response.body();
        // A PNG keeps its width and height in the header (IHDR, bytes 16 to 23).
        expect(bytes.readUInt32BE(16)).toBe(1200);
        expect(bytes.readUInt32BE(20)).toBe(630);
    });

    test(`${locale}: the sitemap lists the page`, async ({ request }) => {
        const xml = await (await request.get('/sitemap-index.xml')).text();
        const sitemapUrl = xml.match(/<loc>([^<]*sitemap-0\.xml)<\/loc>/)?.[1] ?? '';
        const sitemap = await (await request.get(new URL(sitemapUrl).pathname)).text();
        expect(sitemap).toContain(route);
    });
}

test('the home links to the page and the page links back home', async ({ page }) => {
    // The page scrolls with its own layout on the desktop, so the visitor gets to Contact by its anchor first.
    await page.goto('./#contact');
    const link = page.locator('#contact .contact__how');
    await expect(link).toHaveAttribute('href', /como-esta-hecho\/$/);
    await link.click();
    await expect(page).toHaveURL(/\/como-esta-hecho\/$/);
    await expect(page.locator('.how__home')).toBeVisible();
});

test('the page measures the JavaScript of the build it is served from', async () => {
    // The committed numbers are the ones of this build: a change to the JavaScript fails here until they are measured again.
    const out = join(mkdtempSync(join(tmpdir(), 'how-js-')), 'js.json');
    execFileSync(process.execPath, [join(ROOT, 'scripts/measure-js.mjs'), 'dist', '--out', out], { cwd: ROOT, stdio: 'ignore' });
    const now = JSON.parse(readFileSync(out, 'utf8')) as { entryGzip: number; totalGzip: number };
    const committed = readJson<{ after: { entryGzip: number; totalGzip: number } }>('docs/perf/js-size.json');
    expect(now.entryGzip).toBe(committed.after.entryGzip);
    expect(now.totalGzip).toBe(committed.after.totalGzip);
});

function countListed(listed: { suites: Array<{ specs?: Array<{ tests: unknown[] }>; suites?: unknown[] }> }): number {
    let total = 0;
    const walk = (suite: { specs?: Array<{ tests: unknown[] }>; suites?: unknown[] }) => {
        for (const spec of suite.specs ?? []) total += spec.tests.length;
        for (const child of (suite.suites ?? []) as Array<typeof suite>) walk(child);
    };
    for (const suite of listed.suites) walk(suite);
    return total;
}
