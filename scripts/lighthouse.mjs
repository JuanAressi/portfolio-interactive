// Lighthouse on the built site (T-QA), on the machine's real GPU: the four categories for the home (es, en),
// a project page and "How it's made", on desktop and on the phone. Serves dist/ with `astro preview`, runs the
// audits against a Chromium of Playwright that uses the real GPU (scripts/real-gpu.mjs), and writes
// docs/perf/lighthouse.json. A "before" run can be kept with --keep-before (the previous "after" becomes "before").
// Usage: node scripts/lighthouse.mjs [--keep-before] [--out docs/perf/lighthouse.json]
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import lighthouse from 'lighthouse';
import desktopConfig from 'lighthouse/core/config/desktop-config.js';
import { REAL_GPU_ARGS, readRenderer } from './real-gpu.mjs';

const PORT = 4174;
const DEBUG_PORT = 9333;
const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'];
const ROUTES = [
    { name: 'home-es', path: '/' },
    { name: 'home-en', path: '/en/' },
    { name: 'project-voryn-es', path: '/trabajos/voryn/' },
    { name: 'how-it-is-made-es', path: '/como-esta-hecho/' },
];
const args = process.argv.slice(2);
const keepBefore = args.includes('--keep-before');
const outIndex = args.indexOf('--out');
const outFile = outIndex >= 0 ? args[outIndex + 1] : 'docs/perf/lighthouse.json';

const previous = (() => {
    try {
        return JSON.parse(readFileSync(outFile, 'utf8'));
    } catch {
        return null;
    }
})();

// The preview server is ours: started here, stopped here by its PID.
const server = spawn(process.execPath, ['node_modules/astro/bin/astro.mjs', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--ignore-lock'], {
    stdio: 'ignore',
});
const base = `http://127.0.0.1:${PORT}`;
for (let attempt = 0; ; attempt++) {
    try {
        if ((await fetch(base + '/')).ok) break;
    } catch {}
    if (attempt > 120) throw new Error('the preview server did not start');
    await new Promise(resolve => setTimeout(resolve, 500));
}

let browser;
const runs = [];
try {
    // One Chromium with the real-GPU flags and a debugging port for Lighthouse; checked before any audit.
    browser = await chromium.launch({ args: [...REAL_GPU_ARGS, `--remote-debugging-port=${DEBUG_PORT}`] });
    const probe = await browser.newPage();
    const renderer = await readRenderer(probe);
    await probe.close();
    if (!renderer || /swiftshader|llvmpipe|softpipe/i.test(renderer)) {
        throw new Error(`Lighthouse needs the real GPU; WebGL says "${renderer}"`);
    }

    for (const route of ROUTES) {
        for (const device of ['desktop', 'mobile']) {
            const config = device === 'desktop' ? desktopConfig : undefined;
            const result = await lighthouse(
                base + route.path,
                { port: DEBUG_PORT, output: 'json', logLevel: 'error', onlyCategories: CATEGORIES },
                config
            );
            const lhr = result.lhr;
            const scores = Object.fromEntries(CATEGORIES.map(id => [id, Math.round((lhr.categories[id].score ?? 0) * 100)]));
            const audits = lhr.audits;
            runs.push({
                route: route.name,
                path: route.path,
                device,
                scores,
                metrics: {
                    fcpMs: Math.round(audits['first-contentful-paint'].numericValue),
                    lcpMs: Math.round(audits['largest-contentful-paint'].numericValue),
                    tbtMs: Math.round(audits['total-blocking-time'].numericValue),
                    cls: Number(audits['cumulative-layout-shift'].numericValue.toFixed(3)),
                    siMs: Math.round(audits['speed-index'].numericValue),
                },
            });
            console.log(route.name, device, JSON.stringify(scores));
        }
    }
} finally {
    if (browser) await browser.close();
    server.kill();
}

const measuredAt = new Date().toISOString();
const out = {
    measuredAt,
    lighthouse: '13.6.0',
    gpu: 'AMD Radeon RX 5500 XT (Direct3D 11), real GPU',
    note: 'Lighthouse 13 on the built site (astro preview), desktop preset and the default mobile preset (simulated throttling, 4x CPU).',
    targets: { accessibility: 95, 'best-practices': 95, seo: 95, performanceDesktop: 90, performanceMobile: 80 },
    after: { measuredAt, runs },
    before: keepBefore && previous ? previous.after : previous?.before ?? null,
};
writeFileSync(outFile, JSON.stringify(out, null, 2) + '\n');
console.log('written', outFile);
