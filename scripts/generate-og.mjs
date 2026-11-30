// Screenshots the internal share pages into public/: /og/<locale>/ -> og-<locale>.png (the home), and
// /og/project/<locale>/<slug>/ -> og-projects/<slug>-<locale>.png (one per project, T9b). Both on the real GPU.
import { dev } from 'astro';
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';
import { launchRealGpu } from './real-gpu.mjs';

const SIZE = { width: 1200, height: 630 };
// The scene has no antialiasing: capturing at 2x and scaling down takes the moiré off the wall.
const SUPERSAMPLING = 2;
const LOCALES = ['es', 'en'];
// The projects of src/data/projects.ts (the share pages are generated from that list; the e2e checks they exist).
const PROJECT_SLUGS = ['voryn', 'sofigior'];
const PORT = 4399;
const STABLE_POLL_MS = 1500;
const STABLE_TIMEOUT_MS = 180_000;

// The scene adds models as they arrive and software WebGL is slow, so there is no one moment that
// says it's done: the picture is complete when two captures in a row are the same.
async function captureWhenStable(page) {
    const deadline = Date.now() + STABLE_TIMEOUT_MS;
    let previous = await page.screenshot();

    while (Date.now() < deadline) {
        await page.waitForTimeout(STABLE_POLL_MS);
        const current = await page.screenshot();
        if (current.equals(previous)) return current;
        previous = current;
    }
    throw new Error(`${page.url()} never settled`);
}

// The share pages, each to its image. A project's page is shown at rest: its capture, still, not scrolling.
const TARGETS = [
    ...LOCALES.map(locale => ({ name: 'home', path: `/og/${locale}/`, file: `public/og-${locale}.png`, reducedMotion: 'no-preference' })),
    // "How it's made" (T12b): the About pose with its title.
    ...LOCALES.map(locale => ({ name: 'how', path: `/og/how/${locale}/`, file: `public/og-how-${locale}.png`, reducedMotion: 'no-preference' })),
    ...PROJECT_SLUGS.flatMap(slug =>
        LOCALES.map(locale => ({
            name: 'project',
            path: `/og/project/${locale}/${slug}/`,
            file: `public/og-projects/${slug}-${locale}.png`,
            reducedMotion: 'reduce',
        }))
    ),
];

// `--only=how` regenerates one group; the home and the projects keep their images (their framing is checked in T8).
const only = process.argv.find(arg => arg.startsWith('--only='))?.slice('--only='.length);
const SELECTED = only ? TARGETS.filter(target => target.name === only) : TARGETS;
if (only && SELECTED.length === 0) throw new Error(`no share image group named ${only}`);

// Refuses to run on software WebGL: the share image must be the scene as the GPU draws it.
const server = await dev({ base: '/', server: { port: PORT }, logLevel: 'warn' });
let browser;
try {
    ({ browser } = await launchRealGpu(chromium));
} catch (error) {
    await server.stop();
    throw error;
}

try {
    for (const { path, file, reducedMotion } of SELECTED) {
        const context = await browser.newContext({
            viewport: SIZE,
            deviceScaleFactor: SUPERSAMPLING,
            reducedMotion,
        });
        const page = await context.newPage();
        await page.goto(`http://localhost:${server.address.port}${path}`);
        await page.locator('#canvas-container canvas.is-rendered').waitFor({ state: 'attached' });
        await page.waitForLoadState('networkidle');
        await page.evaluate(() => document.fonts.ready);

        const screenshot = await captureWhenStable(page);
        const target = new URL(`../${file}`, import.meta.url);
        await mkdir(fileURLToPath(new URL('.', target)), { recursive: true });
        await sharp(screenshot)
            .resize(SIZE.width, SIZE.height)
            .removeAlpha()
            .png({ compressionLevel: 9 })
            .toFile(fileURLToPath(target));
        console.log(file);
        await context.close();
    }
} finally {
    await browser.close();
    await server.stop();
}
