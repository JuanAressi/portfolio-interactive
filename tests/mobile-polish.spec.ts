import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems } from './console-problems.ts';

// The phone layout polish (T7c): one line signature per section, everything reads from the left,
// and no decorative desktop element is seen on the phone.
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, contextOptions: { reducedMotion: 'reduce' } });

const SECTIONS = ['home', 'projects', 'experience', 'about', 'contact'];

async function openHome(page: Page) {
    await page.goto('./');
    await page.waitForFunction(() => document.getElementById('canvas-container')?.classList.contains('is-rendered'), null, {
        timeout: 180_000,
    });
    await page.evaluate(() => document.fonts.ready);
}

test('each section shows exactly one line signature row on the phone', async ({ page }) => {
    const problems = collectConsoleProblems(page);
    await openHome(page);

    const rows = await page.evaluate(ids =>
        ids.map(id => {
            const section = document.getElementById(id)!;
            const visible = (el: Element) => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
            // The Work cards' signature is the section's row on the phone: only the card in view shows its own.
            const signatures = [...section.querySelectorAll('.section-signature, .hero__signature, .project-card__lines, .experience__lines, .about__lines, .contact__lines')].filter(visible);
            return {
                id,
                signatures: signatures.length,
                // The hero's line signature is one row; a section's signature is its rows.
                rows: signatures.reduce(
                    (count, signature) =>
                        count +
                        (signature.classList.contains('hero__signature') || signature.classList.contains('project-card__lines') || signature.classList.contains('experience__lines') ||
                        signature.classList.contains('about__lines') ||
                        signature.classList.contains('contact__lines')
                            ? 1
                            : [...signature.children].filter(visible).length),
                    0
                ),
            };
        }), SECTIONS);

    for (const { id, signatures, rows: count } of rows) {
        expect(signatures, `${id}: visible signatures`).toBe(1);
        expect(count, `${id}: visible signature rows`).toBe(1);
    }
    expect(problems).toEqual([]);
});

test('no decorative desktop element is seen on the phone', async ({ page }) => {
    await openHome(page);
    const seen = await page.evaluate(() => {
        const selectors = ['.vertical-line-wrapper', '.vertical-line', '.little-dot', '#scroll-bar'];
        return selectors.flatMap(selector =>
            [...document.querySelectorAll(selector)]
                .filter(el => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0)
                .map(() => selector));
    });
    expect(seen).toEqual([]);
});

test('the headings and the lists read from the left edge of the content', async ({ page }) => {
    await openHome(page);
    const edges = await page.evaluate(() => {
        const paddingLeft = parseFloat(getComputedStyle(document.getElementById('content')!).paddingLeft);
        const items = [...document.querySelectorAll<HTMLElement>('#experience h2, #experience .experience__row, #about h2, #contact h2, #contact .contact__links li:first-child a')];
        return {
            paddingLeft,
            items: items.map(el => ({
                id: el.closest('section')?.id ?? '',
                text: el.textContent!.trim().slice(0, 20),
                left: el.getBoundingClientRect().left,
                align: getComputedStyle(el).textAlign,
            })),
        };
    });
    expect(edges.items.length).toBeGreaterThan(0);
    for (const item of edges.items) {
        expect(Math.abs(item.left - edges.paddingLeft), `${item.id} "${item.text}" starts at the left edge`).toBeLessThan(2);
        expect(['left', 'start'], `${item.id} "${item.text}" is aligned left`).toContain(item.align);
    }
});
