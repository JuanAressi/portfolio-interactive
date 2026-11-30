// Measures the JavaScript of a built site (T12b): what the home page loads before the scene starts, and
// everything the build ships, both gzipped. It reads the built files only, so the same method measures any
// two builds. Usage: node scripts/measure-js.mjs <dist> [--out <file.json>]
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, relative, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const args = process.argv.slice(2);
const dist = resolve(args[0] ?? 'dist');
const outIndex = args.indexOf('--out');
const out = outIndex >= 0 ? resolve(args[outIndex + 1]) : null;

function gzipSize(path) {
    return gzipSync(readFileSync(path), { level: 9 }).length;
}

function walk(dir) {
    return readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? walk(path) : [path];
    });
}

// The scripts the home page asks for at load: module scripts and modulepreload links.
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const entries = [...html.matchAll(/<script[^>]*\ssrc="([^"]+\.js)"/g), ...html.matchAll(/<link[^>]*rel="modulepreload"[^>]*href="([^"]+\.js)"/g)]
    .map(match => match[1])
    .map(href => normalize(join(dist, href.replace(/^\//, ''))));

// Static imports only: a dynamic import() is loaded later, not before the page starts.
const staticImport = /(?:^|[;\n}])\s*(?:import|export)\s[^"']*?from\s*"(\.[^"]+)"|(?:^|[;\n}])\s*import\s*"(\.[^"]+)"/g;
const loaded = new Set();
function follow(file) {
    if (loaded.has(file)) return;
    loaded.add(file);
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(staticImport)) {
        const spec = match[1] ?? match[2];
        follow(normalize(join(dirname(file), spec)));
    }
}
for (const entry of entries) follow(entry);

const all = walk(dist).filter(path => path.endsWith('.js'));
const sum = files => files.reduce((total, file) => total + gzipSize(file), 0);
const before = [...loaded];
const result = {
    entryFiles: before.map(file => relative(dist, file).split(sep).join('/')).sort(),
    // What the page loads before the scene starts (the entry and its static imports), gzipped.
    entryGzip: sum(before),
    // Every script the build ships, gzipped. The scene is the part the page loads later.
    totalGzip: sum(all),
    lazyGzip: sum(all.filter(file => !loaded.has(file))),
    files: all.length,
};

const json = JSON.stringify(result, null, 2);
if (out) writeFileSync(out, json + '\n');
console.log(json);
