import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems } from './console-problems.ts';

// Accessibility (QA): axe on every route and on the states that matter, with no serious or critical violation;
// and the whole page reachable with the keyboard, with a visible focus at each stop.
const ROUTES = [
    { name: 'home es', path: './' },
    { name: 'home en', path: './en/' },
    { name: 'home es, projects', path: './#projects' },
    { name: 'home es, experience', path: './#experience' },
    { name: 'home es, about', path: './#about' },
    { name: 'home es, contact', path: './#contact' },
    { name: 'project voryn es', path: './trabajos/voryn/' },
    { name: 'project sofigior es', path: './trabajos/sofigior/' },
    { name: 'project voryn en', path: './en/work/voryn/' },
    { name: 'project sofigior en', path: './en/work/sofigior/' },
    { name: 'how it is made es', path: './como-esta-hecho/' },
    { name: 'how it is made en', path: './en/how-its-made/' },
    { name: 'not found', path: './ruta-que-no-existe/' },
    { name: 'styleguide', path: './styleguide/' },
];

// Serious and critical only, as the goal says. The site's own frame (SofiGior, a third-party site) is not ours.
async function expectNoSevereViolations(page: Page, label: string) {
    const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .exclude('.project-screen__frame')
        .analyze();
    const severe = results.violations.filter(v => v.impact === 'serious' || v.impact === 'critical');
    const report = severe.map(v => `${v.id} (${v.impact}): ${v.nodes.map(n => n.target.join(' ')).slice(0, 3).join(' | ')}`);
    expect(report, label).toEqual([]);
}

async function open(page: Page, path: string, width = 1440, height = 900) {
    await page.setViewportSize({ width, height });
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(800);
}

for (const route of ROUTES) {
    test(`axe: ${route.name} has no serious or critical violation`, async ({ page }) => {
        const problems = collectConsoleProblems(page);
        await open(page, route.path);
        await expectNoSevereViolations(page, route.name);
        // The not-found page is answered with a 404 status, and the browser logs that resource: it is the page's own answer.
        const expected = route.name === 'not found' ? problems.filter(problem => !/status of 404/.test(problem)) : problems;
        expect(expected).toEqual([]);
    });
}

test('axe: the phone pages and the open accordion have no serious or critical violation', async ({ page }) => {
    await open(page, './', 390, 844);
    await expectNoSevereViolations(page, 'home 390');
    await page.goto('./#experience');
    await page.waitForTimeout(800);
    await page.locator('[data-job-row="ignitix"]').click();
    await page.waitForTimeout(300);
    await expectNoSevereViolations(page, 'experience accordion open, 390');
});

test('axe: the project selected and the site being explored have no serious or critical violation', async ({ page }) => {
    await open(page, './#projects');
    await page.locator('.projects__list [data-project="sofigior"]').click();
    await page.locator('[data-project-detail="sofigior"] [data-explore]').click();
    await page.waitForTimeout(1200);
    await expectNoSevereViolations(page, 'sofigior explored');
});

test('keyboard only: every stop of the page has a visible focus, and the nav reaches each section', async ({ page }) => {
    await open(page, './');
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    const stops: Array<{ tag: string; label: string; visible: boolean }> = [];
    for (let i = 0; i < 70; i++) {
        await page.keyboard.press('Tab');
        const stop = await page.evaluate(() => {
            const el = document.activeElement as HTMLElement | null;
            if (!el || el === document.body) return null;
            const style = getComputedStyle(el);
            const outlined = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
            const shadowed = style.boxShadow !== 'none' && style.boxShadow !== '';
            const label = (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
            return { tag: el.tagName, label, visible: outlined || shadowed };
        });
        if (stop) stops.push(stop);
    }
    expect(stops.length).toBeGreaterThan(8);
    const withoutFocus = stops.filter(stop => !stop.visible).map(stop => `${stop.tag} ${stop.label}`);
    expect(withoutFocus, 'stops without a visible focus').toEqual([]);

    // The nav's sections are all reachable from the keyboard.
    const labels = stops.map(stop => stop.label.toLowerCase());
    for (const name of ['inicio', 'trabajos', 'experiencia', 'sobre mí', 'contacto']) {
        expect(labels.some(label => label.includes(name.toLowerCase())), `nav "${name}" reachable`).toBeTruthy();
    }
});
