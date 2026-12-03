// Step 3 of `npm run scene:bake`: what Blender wrote (--in) becomes what the site loads:
//   src/assets/models/room.glb                    four meshes (static, chair, cube-body, cube-glow), meshopt, the lightmap's
//                                                 uv set as TEXCOORD_1 (uv1), albedo as COLOR_0, the lightmaps'
//                                                 scales in the scene's extras
//   src/assets/lightmaps/room-<map>-<size>.webp   8-bit sRGB irradiance, 2048 and 1024 (desktop and mobile)
// Usage: node scripts/bake/finalize.mjs [--in .bake/out] [--size 2048]
import { mkdir, readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { flatten, join as joinMeshes, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

function option(name, fallback) {
    const index = process.argv.indexOf(`--${name}`);
    return index === -1 ? fallback : process.argv[index + 1];
}

const inDir = resolve(option('in', '.bake/out'));
const size = Number(option('size', 2048));
const modelsDir = resolve('src/assets/models');
const lightmapsDir = resolve('src/assets/lightmaps');
const SIZES = [size, size / 2];
const MAPS = ['base', 'monitor'];
// The mesh that is drawn apart from the rest, and why.
const CHAIR = 'chair-00'; // the light tier leaves it out
const GLOW = 'cube-glow'; // drawn unlit, in the brand's orange
const CUBE_BODY = 'cube-body'; // its own mesh, so the diagnostics can tell where the cube is in the frame

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.encoder': MeshoptEncoder,
    'meshopt.decoder': MeshoptDecoder,
});

// --- the model ----------------------------------------------------------------------------------
const document = await io.read(join(inDir, 'room.glb'));
const root = document.getRoot();
const groups = new Map(['static', 'chair', 'cube-body', 'cube-glow'].map(name => [name, document.createMaterial(name)]));

// Blender names the meshes by their data and the nodes by the objects: the nodes are the ones that tell.
for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const name = node.getName().replace(/\.\d+$/, '');
    const material = groups.get(
        name === CHAIR ? 'chair' : name === GLOW ? 'cube-glow' : name === CUBE_BODY ? 'cube-body' : 'static'
    );
    for (const primitive of mesh.listPrimitives()) {
        // The lightmap's uvs are the second set: the first is for albedo textures, of which there is none.
        const uv = primitive.getAttribute('TEXCOORD_0');
        if (uv) {
            primitive.setAttribute('TEXCOORD_1', uv);
            primitive.setAttribute('TEXCOORD_0', null);
        }
        primitive.setMaterial(material);
    }
}

await document.transform(
    flatten(),
    joinMeshes({ keepNamed: false }),
    // The lightmap's uvs are used by no material: they are the point.
    prune({ keepAttributes: true }),
    meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 16, quantizeTexcoord: 16 })
);

for (const mesh of root.listMeshes()) {
    const [primitive] = mesh.listPrimitives();
    const name = primitive.getMaterial().getName();
    mesh.setName(name);
    for (const node of root.listNodes()) if (node.getMesh() === mesh) node.setName(name);
    // The scene sets the materials: only the geometry is the file's.
    primitive.setMaterial(null);
}
for (const material of groups.values()) material.dispose();

const scales = JSON.parse(await readFile(join(inDir, 'scales.json'), 'utf8'));
root.listScenes()[0].setExtras({ lightmaps: scales });

await mkdir(modelsDir, { recursive: true });
await io.write(join(modelsDir, 'room.glb'), document);
const meshes = root.listMeshes().map(mesh => {
    const triangles = mesh.listPrimitives().reduce((sum, p) => sum + p.getIndices().getCount() / 3, 0);
    return `${mesh.getName()} ${triangles}`;
});
console.log(`room.glb: ${meshes.join(', ')} triangles, ${(await stat(join(modelsDir, 'room.glb'))).size} bytes`);

// --- the lightmaps ------------------------------------------------------------------------------
await mkdir(lightmapsDir, { recursive: true });
for (const map of MAPS) {
    const source = join(inDir, `${map}-${size}.png`);
    for (const side of SIZES) {
        const output = join(lightmapsDir, `room-${map}-${side}.webp`);
        let image = sharp(source);
        if (side !== size) image = image.resize(side, side, { kernel: 'lanczos3' });
        // Smooth gradients in 8 bits: the chroma stays at full resolution so a colored light does not bleed.
        await image.webp({ quality: 92, effort: 6, smartSubsample: true }).toFile(output);
        console.log(`room-${map}-${side}.webp: ${(await stat(output)).size} bytes`);
    }
}
