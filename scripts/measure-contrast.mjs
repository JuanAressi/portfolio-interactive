// Contrast of every text of every section over the real scene, on the real GPU, at 1440×900 and
// 390×844 (method in contrast-lib.mjs). Fails when any text is under 4.5:1.
// Usage: npm run contrast:measure [-- --dist dist] [--out docs/perf/contrast]   (needs a fresh build)
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { MIN_RATIO, measureContrast } from './contrast-lib.mjs';
import { launchRealGpu } from './real-gpu.mjs';
import { serve } from './static-server.mjs';

const VIEWPORTS = [
    { name: '1440×900', viewport: { width: 1440, height: 900 } },
    { name: '390×844', viewport: { width: 390, height: 844 }, isMobile: true },
];
// Every section at rest, in both languages. Work has one state per project: each lights the room in its color.
const STATES = [
    { name: 'home', section: 'home' },
    { name: 'projects (Voryn)', section: 'projects', project: 'voryn' },
    { name: 'projects (SofiGior)', section: 'projects', project: 'sofigior' },
    { name: 'experience', section: 'experience' },
    { name: 'about', section: 'about' },
    { name: 'contact', section: 'contact' },
];
const ROUTES = { es: '/', en: '/en/' };
const READY_TIMEOUT_MS = 180_000;

function option(name, fallback) {
    const index = process.argv.indexOf(`--${name}`);
    return index === -1 ? fallback : process.argv[index + 1];
}

const distDir = resolve(option('dist', 'dist'));
const outBase = resolve(option('out', 'docs/perf/contrast'));
if (!existsSync(join(distDir, 'index.html'))) throw new Error(`${distDir} has no build.`);

const server = await serve(distDir);
const baseUrl = `http://127.0.0.1:${server.address().port}`;
let browser;
let renderer;
const results = [];
try {
    ({ browser, renderer } = await launchRealGpu(chromium));
    for (const { name: size, viewport, isMobile } of VIEWPORTS) {
        for (const [language, route] of Object.entries(ROUTES)) {
            for (const state of STATES) {
                // The phone picks the project from the scroll and shows no detail: one state is enough there.
                if (isMobile && state.project === 'sofigior') continue;
                const context = await browser.newContext({ viewport, isMobile, hasTouch: isMobile, reducedMotion: 'reduce' });
                const page = await context.newPage();
                await page.goto(`${baseUrl}${route}?debug=perf${state.section === 'home' ? '' : `#${state.section}`}`);
                await page.waitForFunction(() => document.getElementById('canvas-container')?.classList.contains('is-rendered'), null, {
                    timeout: READY_TIMEOUT_MS,
                });
                await page.evaluate(() => document.fonts.ready);
                if (state.project && !isMobile) await page.locator(`button[data-project="${state.project}"]`).click();
                await page.waitForTimeout(3500);
                const selector = state.section === 'home' ? '#home' : `#${state.section}`;
                const runs = await measureContrast(page, selector);
                const worst = runs.reduce((low, run) => (run.ratio < low.ratio ? run : low));
                results.push({ size, language, state: state.name, runs });
                console.log(`${size} ${language} ${state.name}: worst ${worst.ratio.toFixed(2)} ("${worst.text}"), ${runs.length} runs`);
                await context.close();
            }
        }
    }
} finally {
    await browser?.close();
    server.close();
}

const lines = [
    '# Text contrast over the real scene',
    '',
    `Real GPU: ${renderer} (\`npm run contrast:measure\`). WCAG ratio between each text's color and the worst`,
    'pixel behind its glyphs, with the section at rest. "Scene alone" leaves the soft text shadow out.',
    `Minimum asked for: ${MIN_RATIO}:1.`,
    '',
    '| Viewport | Language | Section | Texts | Worst ratio | Worst text | Scene alone |',
    '| --- | --- | --- | --- | --- | --- | --- |',
];
for (const { size, language, state, runs } of results) {
    const worst = runs.reduce((low, run) => (run.ratio < low.ratio ? run : low));
    const bare = Math.min(...runs.map(run => run.bareRatio));
    lines.push(`| ${size} | ${language} | ${state} | ${runs.length} | ${worst.ratio.toFixed(2)} | ${worst.text.replace(/\|/g, '\\|')} | ${bare.toFixed(2)} |`);
}
await mkdir(dirname(outBase), { recursive: true });
await writeFile(`${outBase}.md`, `${lines.join('\n')}\n`);
await writeFile(`${outBase}.json`, `${JSON.stringify({ renderer, results }, null, 1)}\n`);

const failing = results.flatMap(r => r.runs.filter(run => run.ratio < MIN_RATIO).map(run => ({ ...r, run })));
for (const { size, language, state, run } of failing) {
    console.log(`UNDER ${MIN_RATIO}: ${size} ${language} ${state} "${run.text}" ${run.ratio.toFixed(2)} (scene ${run.bareRatio.toFixed(2)})`);
}
if (failing.length) process.exitCode = 1;
