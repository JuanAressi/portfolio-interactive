// How fast the camera moves, frame by frame, while the page scrolls: linear (units) and angular
// (degrees) speed, on the real GPU, at 1440×900 and 390×844.
// Usage: npm run camera:measure -- --out <file.json> [--dist dist]
//        npm run camera:measure -- --report <before.json> <after.json> --out <file.md>
//   (the report also writes <file>.png: the speed over time of both, per scenario and viewport)
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { cameraStats, speedChartSvg } from './camera-lib.mjs';
import { launchRealGpu } from './real-gpu.mjs';
import { serve } from './static-server.mjs';

const VIEWPORTS = [
    { name: 'desktop', viewport: { width: 1440, height: 900 } },
    { name: 'mobile', viewport: { width: 390, height: 844 }, isMobile: true },
];
// The whole page, top to bottom: read slowly, flicked through, and jumped with the nav's last button.
const SCENARIOS = [
    { name: 'slow', label: 'Slow scroll (300 px/s)', pixelsPerSecond: 300 },
    { name: 'fast', label: 'Fast scroll (whole page in 0.6 s)', durationMs: 600 },
    { name: 'jump', label: 'Nav jump Home → Contact' },
];
const TAIL_MS = 3000;
const READY_TIMEOUT_MS = 180_000;

function option(name, fallback) {
    const index = process.argv.indexOf(`--${name}`);
    return index === -1 ? fallback : process.argv[index + 1];
}

async function waitForScene(page) {
    await page.waitForFunction(() => Boolean(window.__perf), null, { timeout: READY_TIMEOUT_MS });
    await page.waitForFunction(() => document.getElementById('canvas-container')?.classList.contains('is-rendered'), null, {
        timeout: READY_TIMEOUT_MS,
    });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(3000);
}

/** Scrolls as the scenario says and records the camera on every animation frame. */
function record(page, scenario) {
    return page.evaluate(
        ({ scenario, tailMs }) =>
            new Promise(resolve => {
                const native = window.innerWidth < 768 || window.innerHeight < 600;
                const max =
                    (native ? document.documentElement.scrollHeight : document.querySelector('.FakeScroll').offsetHeight) -
                    window.innerHeight;
                const duration = scenario.durationMs ?? (scenario.pixelsPerSecond ? (max / scenario.pixelsPerSecond) * 1000 : 0);
                const frames = [];
                let start = null;
                if (scenario.name === 'jump') document.querySelector('[data-nav="contact"]').click();

                function frame(now) {
                    start ??= now;
                    const elapsed = now - start;
                    if (duration > 0) window.scrollTo(0, Math.min(1, elapsed / duration) * max);
                    frames.push({ time: now, ...window.__perf.camera() });
                    if (elapsed < duration + tailMs) requestAnimationFrame(frame);
                    else resolve(frames);
                }
                requestAnimationFrame(frame);
            }),
        { scenario, tailMs: TAIL_MS }
    );
}

async function measure(distDir, outFile) {
    if (!existsSync(join(distDir, 'index.html'))) throw new Error(`${distDir} has no build.`);
    const server = await serve(distDir);
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    let browser;
    let renderer;
    try {
        ({ browser, renderer } = await launchRealGpu(chromium));
        const runs = [];
        for (const { name, viewport, isMobile } of VIEWPORTS) {
            for (const scenario of SCENARIOS) {
                const context = await browser.newContext({ viewport, isMobile, hasTouch: isMobile, reducedMotion: 'no-preference' });
                const page = await context.newPage();
                await page.goto(`${baseUrl}/?debug=perf`);
                await waitForScene(page);
                const stats = cameraStats(await record(page, scenario));
                runs.push({ viewport: name, scenario: scenario.name, label: scenario.label, ...stats });
                console.log(
                    `${name} ${scenario.name}: linear max ${stats.linear.max.toFixed(4)} u/frame, ` +
                        `angular max ${stats.angular.max.toFixed(2)} °/frame (${stats.frames} frames)`
                );
                await context.close();
            }
        }
        await mkdir(dirname(outFile), { recursive: true });
        await writeFile(outFile, JSON.stringify({ renderer, runs }));
    } finally {
        await browser?.close();
        server.close();
    }
}

async function report(beforeFile, afterFile, outFile) {
    const before = JSON.parse(await readFile(beforeFile, 'utf8'));
    const after = JSON.parse(await readFile(afterFile, 'utf8'));
    const lines = [
        '# Camera speed, before and after',
        '',
        `Real GPU: ${after.renderer}. Measured per animation frame (\`npm run camera:measure\`).`,
        '"Peak change" is the largest difference between the speeds of two consecutive frames: what reads as a jolt.',
        '',
        '| Viewport | Scenario | Measure | Before | After | Change |',
        '| --- | --- | --- | --- | --- | --- |',
    ];
    const rows = [
        ['linear', 'max', 'Linear speed, max (units/frame)', 4],
        ['linear', 'p95', 'Linear speed, p95 (units/frame)', 4],
        ['linear', 'peakChange', 'Linear peak change (units/frame²)', 4],
        ['angular', 'max', 'Angular speed, max (°/frame)', 3],
        ['angular', 'p95', 'Angular speed, p95 (°/frame)', 3],
        ['angular', 'peakChange', 'Angular peak change (°/frame²)', 3],
    ];
    const charts = [];
    for (const run of after.runs) {
        const old = before.runs.find(other => other.viewport === run.viewport && other.scenario === run.scenario);
        for (const [kind, key, label, digits] of rows) {
            const a = old[kind][key];
            const b = run[kind][key];
            const change = a === 0 ? '' : `${Math.round((b / a - 1) * 100)} %`;
            lines.push(`| ${run.viewport} | ${run.label} | ${label} | ${a.toFixed(digits)} | ${b.toFixed(digits)} | ${change} |`);
        }
        charts.push({ title: `${run.viewport} · ${run.label}`, before: old, after: run });
    }
    const chartFile = outFile.replace(/\.md$/, '.png');
    await sharp(Buffer.from(speedChartSvg(charts))).png().toFile(chartFile);
    lines.push('', `![Speed over time](${chartFile.split(/[\\/]/).pop()})`, '');
    await writeFile(outFile, lines.join('\n'));
    console.log(outFile);
}

const out = option('out', '');
if (!out) throw new Error('Pass --out <file>.');
const reportAt = process.argv.indexOf('--report');
if (reportAt !== -1) await report(process.argv[reportAt + 1], process.argv[reportAt + 2], resolve(out));
else await measure(resolve(option('dist', 'dist')), resolve(out));
