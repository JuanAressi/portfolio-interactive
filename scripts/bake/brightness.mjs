// Mean luma per capture, main vs baked: prints the ratio baked/main per image (±10% is flagged).
// Usage: node scripts/bake/brightness.mjs <dirMain> <dirBaked>
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

const [dirA, dirB] = process.argv.slice(2);

async function meanLuma(path) {
    const { data, info } = await sharp(path).removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true });
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i];
    return sum / data.length;
}

const files = (await readdir(dirA)).filter(f => f.endsWith('.png')).sort();
for (const file of files) {
    const a = await meanLuma(join(dirA, file));
    const b = await meanLuma(join(dirB, file));
    const ratio = b / a;
    const flag = Math.abs(ratio - 1) > 0.1 ? '  <-- beyond ±10%' : '';
    console.log(`${file.padEnd(16)} main ${a.toFixed(1).padStart(6)}  baked ${b.toFixed(1).padStart(6)}  ratio ${ratio.toFixed(3)}${flag}`);
}
