// Step 1 of `npm run scene:bake`: opens the built site with ?debug=bake and takes out of the scene
// the static geometry (source.glb) and what the bake needs to know about it and the lights
// (scene.json). Needs a fresh `npm run build`.
// Usage: node scripts/bake/export-scene.mjs --out .bake
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { serve } from '../static-server.mjs';

const READY_TIMEOUT_MS = 180_000;

function option(name, fallback) {
    const index = process.argv.indexOf(`--${name}`);
    return index === -1 ? fallback : process.argv[index + 1];
}

const outDir = resolve(option('out', '.bake'));
const distDir = resolve(option('dist', 'dist'));
if (!existsSync(join(distDir, 'index.html'))) throw new Error('dist/ not found: run `npm run build` first.');
await mkdir(outDir, { recursive: true });

const server = await serve(distDir);
const browser = await chromium.launch();

try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const problems = [];
    page.on('pageerror', error => problems.push(error.message));
    page.on('console', message => {
        if (message.type() === 'error') problems.push(message.text());
    });

    await page.goto(`http://127.0.0.1:${server.address().port}/?debug=bake`);
    await page.waitForFunction(() => Boolean(window.__bake), null, { timeout: READY_TIMEOUT_MS });
    const result = await page.evaluate(() => window.__bake.export());
    if (problems.length) throw new Error(`The page reported: ${problems.join('; ')}`);

    const { glb, ...scene } = result;
    await writeFile(join(outDir, 'source.glb'), Buffer.from(glb, 'base64'));
    await writeFile(join(outDir, 'scene.json'), JSON.stringify(scene, null, 2));
    console.log(
        `source.glb: ${scene.meshes.length} meshes, ${scene.stats.visibleTriangles} triangles that are seen, ` +
            `${scene.stats.occluderTriangles} that only occlude; ${scene.lights.length} lights`
    );
} finally {
    await browser.close();
    server.close();
}
