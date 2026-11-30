// The numbers of "How it's made" (T12b), read at build time: from the measurements committed in docs/perf,
// from the versions in package.json, from the quality tiers as the code defines them, and from the results of
// the test runs. Nothing here is typed in by hand, so the page cannot drift from the measurements.
// Runs only in Astro's build (node), never in the browser.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getTierSettings } from '../js/quality.ts';

// The build runs from the project root (npm scripts), so the files are read from the working directory.
const ROOT = process.cwd();

interface PerfResult {
    mode: string;
    viewport: string;
    section: string;
    calls: number;
    triangles: number;
    frameMs: { p95: number };
}

interface PerfFile {
    environment: { renderers: Record<string, string>; commit: string };
    results: PerfResult[];
}

const readJson = <T>(relative: string): T => JSON.parse(readFileSync(join(ROOT, relative), 'utf8')) as T;
const readPackageVersion = (name: string): string =>
    (readJson<{ version: string }>(`node_modules/${name}/package.json`)).version;

/** The scene's draw calls and triangles per section, before (847e1bc, Intel GPU) and after (AMD GPU, D3D11). */
function sceneCounts() {
    const before = readJson<PerfFile>('docs/perf/baseline.json');
    const after = readJson<PerfFile>('docs/perf/gpu-d3d11.json');
    const sections = ['home', 'work', 'about', 'contact'] as const;
    const pick = (file: PerfFile, section: string) =>
        file.results.find(r => r.mode !== 'swiftshader' && r.viewport === 'desktop' && r.section === section);
    return {
        beforeCommit: before.environment.commit,
        afterCommit: after.environment.commit,
        rows: sections.map(section => {
            const b = pick(before, section);
            const a = pick(after, section);
            if (!b || !a) throw new Error(`docs/perf is missing the desktop ${section} result`);
            return { section, beforeCalls: b.calls, afterCalls: a.calls, beforeTris: b.triangles, afterTris: a.triangles };
        }),
    };
}

/** The frame's p95 on the real GPU (D3D11): the worst section, desktop and phone (CPU 4× slower). */
function realGpuFrame() {
    const after = readJson<PerfFile>('docs/perf/gpu-d3d11.json');
    const worst = (viewport: string) =>
        Math.max(...after.results.filter(r => r.viewport === viewport).map(r => r.frameMs.p95));
    return {
        gpu: after.environment.renderers.d3d11 ?? Object.values(after.environment.renderers)[0],
        desktopP95: worst('desktop'),
        mobileP95: worst('mobile'),
    };
}

interface JsSize {
    before: { commit: string; entryGzip: number; totalGzip: number; lazyGzip: number; files: number };
    after: { commit: string; entryGzip: number; totalGzip: number; lazyGzip: number; files: number };
}

const jsSize = () => readJson<JsSize>('docs/perf/js-size.json');

/** The two quality tiers as the code sets them, at a 2× screen. */
const tiers = () => ({
    high: getTierSettings('high', 2),
    low: getTierSettings('low', 2),
});

export interface LighthouseRun {
    route: string;
    path: string;
    device: 'desktop' | 'mobile';
    scores: { performance: number; accessibility: number; 'best-practices': number; seo: number };
    metrics: { fcpMs: number; lcpMs: number; tbtMs: number; cls: number; siMs: number };
}

export interface Lighthouse {
    /** When the "after" runs were measured (docs/perf/lighthouse.json, `npm run lighthouse`). */
    measuredAt: string;
    after: { measuredAt: string; runs: LighthouseRun[] };
    before: { measuredAt: string; runs: LighthouseRun[] } | null;
}

const lighthouse = (): Lighthouse => readJson<Lighthouse>('docs/perf/lighthouse.json');

function runTests(command: string, args: string[]): string {
    return execFileSync(process.execPath, [command, ...args], {
        cwd: ROOT,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        maxBuffer: 64 * 1024 * 1024,
    });
}

interface TestCounts {
    unit: { total: number; passed: number };
    e2e: { total: number };
}

let counts: TestCounts | undefined;

/**
 * The results of the test runs, read at build time: the unit tests run with Vitest's JSON reporter and the
 * browser tests are listed with Playwright. A build run once per process (the pages share it).
 */
function testCounts(): TestCounts {
    if (counts) return counts;

    const dir = mkdtempSync(join(tmpdir(), 'pi-counts-'));
    try {
        const unitFile = join(dir, 'unit.json');
        try {
            runTests(join(ROOT, 'node_modules/vitest/vitest.mjs'), ['run', '--reporter=json', `--outputFile=${unitFile}`]);
        } catch {
            // Vitest exits non-zero when a test fails; the report still counts them.
        }
        const unit = JSON.parse(readFileSync(unitFile, 'utf8')) as { numTotalTests: number; numPassedTests: number };

        const listed = JSON.parse(
            runTests(join(ROOT, 'node_modules/@playwright/test/cli.js'), ['test', '--list', '--project=chromium', '--reporter=json'])
        ) as { suites: Array<{ specs?: Array<{ tests: unknown[] }>; suites?: unknown[] }> };
        let e2e = 0;
        const walk = (suite: { specs?: Array<{ tests: unknown[] }>; suites?: unknown[] }) => {
            for (const spec of suite.specs ?? []) e2e += spec.tests.length;
            for (const child of (suite.suites ?? []) as Array<typeof suite>) walk(child);
        };
        for (const suite of listed.suites) walk(suite);

        counts = {
            unit: { total: unit.numTotalTests, passed: unit.numPassedTests },
            e2e: { total: e2e },
        };
        return counts;
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

export interface BuildFacts {
    scene: ReturnType<typeof sceneCounts>;
    frame: ReturnType<typeof realGpuFrame>;
    js: JsSize;
    tiers: ReturnType<typeof tiers>;
    lighthouse: Lighthouse;
    tests: TestCounts;
    versions: { astro: string; three: string; wrangler: string; typescript: string };
}

let facts: BuildFacts | undefined;

export function getBuildFacts(): BuildFacts {
    if (facts) return facts;
    facts = {
        scene: sceneCounts(),
        frame: realGpuFrame(),
        js: jsSize(),
        tiers: tiers(),
        lighthouse: lighthouse(),
        tests: testCounts(),
        versions: {
            astro: readPackageVersion('astro'),
            three: readPackageVersion('three'),
            wrangler: readPackageVersion('wrangler'),
            typescript: readPackageVersion('typescript'),
        },
    };
    return facts;
}
