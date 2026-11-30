import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems } from './console-problems.ts';

// A project's own page (T9b): both languages, the links back and across, the next project, the metadata
// (title, description, canonical, hreflang, share image), the sitemap, and a clean console.

// The projects of src/data/projects.ts. Not imported: the tests run outside Vite, which reads its import.meta.
const PROJECT_SLUGS = ['voryn', 'sofigior'];

const SITE_STUB = '<!doctype html><html><body><h1>SofiGior stub</h1></body></html>';
const SANDBOX_WARNING = /allow-scripts and allow-same-origin/;
const PAGES = [
    { locale: 'es', slug: 'voryn', path: '/trabajos/voryn/', name: 'Voryn', other: '/en/work/voryn/' },
    { locale: 'es', slug: 'sofigior', path: '/trabajos/sofigior/', name: 'SofiGior', other: '/en/work/sofigior/' },
    { locale: 'en', slug: 'voryn', path: '/en/work/voryn/', name: 'Voryn', other: '/trabajos/voryn/' },
    { locale: 'en', slug: 'sofigior', path: '/en/work/sofigior/', name: 'SofiGior', other: '/trabajos/sofigior/' },
] as const;

// The descriptions, as in the data (the page's meta description).
const DESCRIPTIONS: Record<string, Record<'es' | 'en', string>> = {
    voryn: {
        es: 'Landing y tienda para una aspiradora antiácaros.',
        en: 'Landing page and store for an anti-mite vacuum.',
    },
    sofigior: {
        es: 'Sitio para una DJ de melodic techno, pensado para bookings.',
        en: 'Website for a melodic techno DJ, built for bookings.',
    },
};

const PATHS = {
    es: (slug: string) => `/trabajos/${slug}/`,
    en: (slug: string) => `/en/work/${slug}/`,
};

async function open(page: Page, path: string) {
    await page.route('https://sofigior.com/**', route =>
        route.fulfill({ status: 200, contentType: 'text/html', body: SITE_STUB })
    );
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await page.evaluate(() => document.fonts.ready);
}

test.describe('project pages at 1440×900', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    for (const { locale, slug, path, name, other } of PAGES) {
        test(`${path} (${locale}): the metadata names the project in its language`, async ({ page }) => {
            await open(page, path);
            await expect(page.locator('h1')).toHaveText(name);
            await expect(page).toHaveTitle(`${name} — Juan Aressi`);
            await expect(page.locator('meta[name="description"]')).toHaveAttribute(
                'content',
                DESCRIPTIONS[slug][locale]
            );

            const canonical = page.locator('link[rel="canonical"]');
            await expect(canonical).toHaveAttribute('href', new RegExp(`${path.replace(/\//g, '\\/')}$`));
            await expect(page.locator('link[hreflang="es"]')).toHaveAttribute('href', new RegExp(PATHS.es(slug).replace(/\//g, '\\/') + '$'));
            await expect(page.locator('link[hreflang="en"]')).toHaveAttribute('href', new RegExp(PATHS.en(slug).replace(/\//g, '\\/') + '$'));
            await expect(page.locator('link[hreflang="x-default"]')).toHaveAttribute('href', new RegExp(PATHS.es(slug).replace(/\//g, '\\/') + '$'));

            await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', new RegExp(`og-projects/${slug}-${locale}\\.png$`));
            await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'article');
            // The tag names the site's own address; the file is read from the server the test runs against.
            const share = new URL((await page.locator('meta[property="og:image"]').getAttribute('content'))!).pathname;
            expect((await page.request.get(share)).status()).toBe(200);

            await expect(page.locator('html')).toHaveAttribute('lang', locale);
            await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
        });

        test(`${path} (${locale}): the page has no 3D scene and the language link goes to the other route`, async ({ page }) => {
            const problems = collectConsoleProblems(page);
            await open(page, path);
            await expect(page.locator('#canvas-container')).toHaveCount(0);
            await expect(page.locator('script[src*="scene"]')).toHaveCount(0);

            await page.locator('.project-page__languages a', { hasText: locale === 'es' ? 'EN' : 'ES' }).click();
            await expect(page).toHaveURL(new RegExp(`${other.replace(/\//g, '\\/')}$`));
            await expect(page.locator('h1')).toHaveText(name);
            expect(problems.filter(problem => !SANDBOX_WARNING.test(problem))).toEqual([]);
        });
    }

    test('the back link goes to the Work section of the home, and the home opens on it', async ({ page }) => {
        const problems = collectConsoleProblems(page);
        await open(page, PATHS.es('voryn'));
        await page.locator('.project-page__back').click();
        await expect(page).toHaveURL(/\/#projects$/);
        await expect(page.locator('[data-nav="projects"]')).toHaveAttribute('aria-current', 'page');
        expect(problems.filter(problem => !SANDBOX_WARNING.test(problem))).toEqual([]);
    });

    test('the English page goes back to the English home, Work section', async ({ page }) => {
        await open(page, PATHS.en('sofigior'));
        await page.locator('.project-page__back').click();
        await expect(page).toHaveURL(/\/en\/#projects$/);
        await expect(page.locator('[data-nav="projects"]')).toHaveAttribute('aria-current', 'page');
    });

    // The link is far down the page, under a lazy capture. Playwright's "stable" check did not settle on a
    // page reached by a view-transition navigation under the parallel workers, so these clicks are made once
    // the link is visible; the URL that follows is what proves the navigation.
    test('the next project leads to the other one', async ({ page }) => {
        await open(page, PATHS.es('voryn'));
        await page.waitForLoadState('load');
        const next = page.locator('.project-page__next-link');
        await next.scrollIntoViewIfNeeded();
        await expect(next).toBeVisible();
        await next.click({ force: true });
        await expect(page).toHaveURL(/\/trabajos\/sofigior\/$/);
    });

    test('the last project leads back to the first', async ({ page }) => {
        await open(page, PATHS.es('sofigior'));
        await page.waitForLoadState('load');
        const next = page.locator('.project-page__next-link');
        await next.scrollIntoViewIfNeeded();
        await next.click();
        await expect(page).toHaveURL(/\/trabajos\/voryn\/$/);
    });

    test('the case link from the Work section opens the project page', async ({ page }) => {
        await open(page, '/?debug=perf');
        await page.locator('[data-nav="projects"]').click();
        await page.locator('.projects__list [data-project="sofigior"]').click();
        await page.locator('[data-project-detail="sofigior"] .project-detail__case').click();
        await expect(page).toHaveURL(/\/trabajos\/sofigior\/$/);
        await expect(page.locator('h1')).toHaveText('SofiGior');
    });

    test('the hero is the monitor\'s capture in the view transition (the same name as the screen)', async ({ page }) => {
        await open(page, PATHS.es('sofigior'));
        await expect(page.locator('.project-page__hero-image')).toHaveCSS('view-transition-name', 'project-capture');
    });
});

test.describe('project pages at 390×844', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test('the page reads in one column, and its long capture is the phone one', async ({ page }) => {
        const problems = collectConsoleProblems(page);
        await open(page, PATHS.en('voryn'));
        await expect(page.locator('h1')).toHaveText('Voryn');
        const source = await page.locator('.project-page__full picture source').getAttribute('srcset');
        expect(source).toMatch(/long/);
        // Nothing is wider than the phone.
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow).toBeLessThanOrEqual(0);
        expect(problems.filter(problem => !SANDBOX_WARNING.test(problem))).toEqual([]);
    });
});

test.describe('project pages in the sitemap and the share images', () => {
    test('the sitemap lists the four pages and no share page', async ({ page }) => {
        const index = await page.request.get('/sitemap-index.xml');
        expect(index.status()).toBe(200);
        // The index names the site's own address: the sitemap is read from the server the test runs against.
        const sitemapLoc = (await index.text()).match(/<loc>([^<]+sitemap-0\.xml)<\/loc>/)?.[1];
        expect(sitemapLoc).toBeTruthy();
        const xml = await (await page.request.get(new URL(sitemapLoc!).pathname)).text();
        for (const path of [PATHS.es('voryn'), PATHS.es('sofigior'), PATHS.en('voryn'), PATHS.en('sofigior')]) {
            expect(xml).toContain(path);
        }
        expect(xml).not.toContain('/og/');
    });

    test('every project has its share image in both languages', async ({ page }) => {
        for (const slug of PROJECT_SLUGS) {
            for (const locale of ['es', 'en'] as const) {
                const response = await page.request.get(`/og-projects/${slug}-${locale}.png`);
                expect(response.status(), `${slug} ${locale}`).toBe(200);
            }
        }
    });
});
