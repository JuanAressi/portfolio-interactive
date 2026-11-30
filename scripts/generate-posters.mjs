// Posters of the scene for `public/posters/`: the first frame of the scene (Home, no text), one per
// viewport. Shown by the page until the scene renders, and alone when WebGL is missing or
// Save-Data is on. Committed; rerun when the scene, the lights or the Home camera change.
// Usage: npm run poster:generate   (needs a fresh build: reads dist/)
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { serve } from './static-server.mjs';
import { launchRealGpu } from './real-gpu.mjs';

const VIEWPORTS = [
    { name: 'desktop', viewport: { width: 1440, height: 900 }, file: 'poster-desktop.webp' },
    { name: 'mobile', viewport: { width: 390, height: 844 }, isMobile: true, file: 'poster-mobile.webp' },
];
const READY_TIMEOUT_MS = 180_000;
const STABLE_POLLS = 3;
const SETTLE_MS = 2000;

// The scene adds models as they arrive: it is ready when the mesh count stops changing.
async function waitForScene(page) {
    await page.waitForFunction(() => Boolean(window.__perf), null, { timeout: READY_TIMEOUT_MS });
    let previous = -1;
    let stable = 0;
    while (stable < STABLE_POLLS) {
        await page.waitForTimeout(1000);
        const { meshes } = await page.evaluate(() => window.__perf.snapshot());
        stable = meshes === previous ? stable + 1 : 0;
        previous = meshes;
    }
}

const root = resolve('public/posters');
const distDir = resolve('dist');
await mkdir(root, { recursive: true });

// Refuses to run on software WebGL: the poster must be the scene as the GPU draws it.
const server = await serve(distDir);
const baseUrl = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
    ({ browser } = await launchRealGpu(chromium));
} catch (error) {
    server.close();
    throw error;
}

try {
    for (const { name, viewport, isMobile, file } of VIEWPORTS) {
        const context = await browser.newContext({
            viewport,
            isMobile,
            hasTouch: isMobile,
            reducedMotion: 'reduce',
            deviceScaleFactor: 1,
        });
        const page = await context.newPage();
        await page.goto(`${baseUrl}/?debug=perf`);
        await waitForScene(page);
        await page.waitForFunction(() => document.getElementById('canvas-container')?.classList.contains('is-rendered'));
        // The still is the scene alone: the text and the job card would be in another language per page.
        await page.addStyleTag({
            content:
                '#scroll-wrapper, #css3d-root, .scene-poster, .native-lang { visibility: hidden !important; }',
        });
        await page.waitForTimeout(SETTLE_MS);
        // On the phone the scene is the top window (T7): the still is that window, as the page shows it.
        const clip = isMobile ? await page.locator('#canvas-container').boundingBox() : undefined;
        const png = await page.screenshot(clip ? { clip } : undefined);
        await sharp(png).webp({ quality: 82 }).toFile(join(root, file));
        await context.close();
        console.log(`${name}: ${join('public/posters', file)}`);
    }
} finally {
    await browser.close();
    server.close();
}
