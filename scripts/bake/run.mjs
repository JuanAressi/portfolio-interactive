// `npm run scene:bake`: lights the static scene in Blender and writes what the site loads.
//   1. astro build, so the site has ?debug=bake (skipped with --skip-build)
//   2. export-scene.mjs: the geometry and the lights out of the scene → .bake/
//   3. bake.py in Blender (headless): lightmaps A (everything but the screen) and B (the screen)
//   4. finalize.mjs: src/assets/models/room.glb and src/assets/lightmaps/*.webp
// Blender: --blender <path>, $BLENDER, ~/.local/opt/blender/blender or `blender`.
// Run it, and commit the result, whenever the static geometry or the lights change.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

function option(name, fallback) {
    const index = process.argv.indexOf(`--${name}`);
    return index === -1 ? fallback : process.argv[index + 1];
}

function run(label, command, args) {
    console.log(`\n== ${label}`);
    const { status } = spawnSync(command, args, { stdio: 'inherit' });
    if (status !== 0) throw new Error(`${label} failed (${command} exited with ${status}).`);
}

function findBlender() {
    const candidates = [option('blender'), process.env.BLENDER, join(homedir(), '.local/opt/blender/blender')];
    for (const candidate of candidates) if (candidate && existsSync(candidate)) return candidate;
    const { status } = spawnSync('blender', ['--version'], { stdio: 'ignore' });
    if (status === 0) return 'blender';
    throw new Error('Blender not found. Pass --blender <path> or set $BLENDER (Blender 5.2 LTS or newer).');
}

const work = resolve(option('work', '.bake'));
const out = join(work, 'out');
const extra = ['samples', 'resolution'].flatMap(name => (option(name) ? [`--${name}`, option(name)] : []));
const blender = findBlender();

if (!process.argv.includes('--skip-build')) run('astro build', 'node_modules/.bin/astro', ['build']);
run('export the scene', 'node', ['scripts/bake/export-scene.mjs', '--out', work]);
run('bake in Blender', blender, [
    '-b',
    '--factory-startup',
    '-P',
    'scripts/bake/bake.py',
    '--',
    '--source',
    join(work, 'source.glb'),
    '--scene',
    join(work, 'scene.json'),
    '--out',
    out,
    ...extra,
]);
run('write the site assets', 'node', [
    'scripts/bake/finalize.mjs',
    '--in',
    out,
    ...(option('resolution') ? ['--size', option('resolution')] : []),
]);
console.log('\nDone: commit src/assets/models/room.glb and src/assets/lightmaps/.');
