// The Rubik's cube that sits on the books: Cubrama's logo, in three dimensions. 3×3, low poly
// (every piece is a box with its edges chamfered once), every sticker a grey of the brand and
// the one lit part is the top of the corner piece, in the brand's orange. It is static: the bake
// (npm run scene:bake) lights the room with it, so the orange shows on the books around it.
//
// Colors and layout come from the brand's own rules (Cubrama's `docs/design-system/cubo.md`): the
// cube is solved and grey, one sticker per face of the six, and the corner the logo looks at has
// the orange one on top, `#C9C9C9` on its left and `#6B6B6B` on its right.
import * as THREE from 'three';
import { tagMesh } from './geometry-parts.ts';

/** Cubrama's `accent` (design-system/tokens.json). */
export const CUBRAMA_ORANGE = 0xff5a1f;

/** What the orange face gives the room, in candela (baked: `npm run scene:bake`). */
export const CUBE_GLOW_LIGHT_INTENSITY = 0.0007;

// Where the logo's corner is, in the cube's own frame, and which way its faces look from outside:
// +y up, +z on the left, +x on the right when the corner (+x, +y, +z) points at the viewer.
const CORNER = [1, 1, 1] as const;

// Greys of the logo, not the colors of a real cube, raised so the stickers read as medium and light
// greys in the room's light: the top is lighter than the two visible sides (+z is the logo's left,
// +x its right), so the three faces read as three planes. The top sticker of the corner piece is the
// orange one; every other sticker keeps its grey.
const STICKER_COLORS = {
    '+y': 0xe9e9e9,
    '+z': 0xd0d0d0,
    '+x': 0xa8a8a8,
    '-z': 0xededed,
    '-x': 0x595959,
    '-y': 0x888888,
} as const;
// The grooves between pieces: a dark grey, not black, so the cube reads as grey from every side.
const BODY_COLOR = 0x3a3a3a;

type Axis = 0 | 1 | 2;
type Face = keyof typeof STICKER_COLORS;

const FACES: Array<{ face: Face; axis: Axis; sign: 1 | -1 }> = [
    { face: '+x', axis: 0, sign: 1 },
    { face: '-x', axis: 0, sign: -1 },
    { face: '+y', axis: 1, sign: 1 },
    { face: '-y', axis: 1, sign: -1 },
    { face: '+z', axis: 2, sign: 1 },
    { face: '-z', axis: 2, sign: -1 },
];

/** Share of a piece's edge that is chamfered. */
const BEVEL = 0.14;

interface Builder {
    positions: number[];
    normals: number[];
    colors: number[];
}

function newBuilder(): Builder {
    return { positions: [], normals: [], colors: [] };
}

function toGeometry(builder: Builder): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(builder.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(builder.normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(builder.colors, 3));
    return geometry;
}

/** A flat polygon (3 or 4 corners), wound counter-clockwise seen from outside. */
function addPolygon(builder: Builder, corners: THREE.Vector3[], normal: THREE.Vector3, color: THREE.Color) {
    const [a, b, c] = corners;
    const winding = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    const ordered = winding.dot(normal) >= 0 ? corners : [...corners].reverse();

    const triangles = ordered.length === 4 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 2]];
    for (const triangle of triangles) {
        for (const index of triangle) {
            const corner = ordered[index];
            builder.positions.push(corner.x, corner.y, corner.z);
            builder.normals.push(normal.x, normal.y, normal.z);
            builder.colors.push(color.r, color.g, color.b);
        }
    }
}

function unit(axis: Axis, sign: number): THREE.Vector3 {
    return new THREE.Vector3().setComponent(axis, sign);
}

export interface RubikCube {
    group: THREE.Group;
    /** The 26 pieces, stickers and edges, in the brand's greys. */
    body: THREE.Mesh;
    /** The top of the corner piece: the one part that is lit. */
    glow: THREE.Mesh;
}

/** The cube, centered on the origin, `edge` long, with the logo's corner at (+, +, +). */
export function createRubikCube(edge = 0.055): RubikCube {
    const piece = edge / 3;
    const half = piece / 2;
    const bevel = piece * BEVEL;
    const inner = half - bevel;

    const body = newBuilder();
    const glow = newBuilder();
    const bodyColor = new THREE.Color(BODY_COLOR);
    const orange = new THREE.Color(CUBRAMA_ORANGE);

    for (const x of [-1, 0, 1]) {
        for (const y of [-1, 0, 1]) {
            for (const z of [-1, 0, 1]) {
                if (x === 0 && y === 0 && z === 0) continue;
                const cell = [x, y, z];
                const center = new THREE.Vector3(x * piece, y * piece, z * piece);
                const isCorner = cell.every((value, axis) => value === CORNER[axis]);

                // The six faces: a sticker where the piece is on the surface of the cube. Inside
                // there is nothing to see, and no face is built.
                for (const { face, axis, sign } of FACES) {
                    if (Math.abs(cell[axis] + sign) > 1) {
                        const [u, v] = ([0, 1, 2] as Axis[]).filter(other => other !== axis);
                        const corners = [
                            [-1, -1],
                            [1, -1],
                            [1, 1],
                            [-1, 1],
                        ].map(([du, dv]) => {
                            const point = center.clone();
                            point.setComponent(axis, center.getComponent(axis) + sign * half);
                            point.setComponent(u, center.getComponent(u) + du * inner);
                            point.setComponent(v, center.getComponent(v) + dv * inner);
                            return point;
                        });
                        const lit = isCorner && face === '+y';
                        addPolygon(
                            lit ? glow : body,
                            corners,
                            unit(axis, sign),
                            lit ? orange : new THREE.Color(STICKER_COLORS[face])
                        );
                    }
                }

                // The chamfers: twelve edges and eight corners, in the color of the body.
                for (const [axisA, axisB] of [
                    [0, 1],
                    [0, 2],
                    [1, 2],
                ] as Array<[Axis, Axis]>) {
                    const free = ([0, 1, 2] as Axis[]).find(other => other !== axisA && other !== axisB)!;
                    for (const signA of [-1, 1] as const) {
                        for (const signB of [-1, 1] as const) {
                            const corners = [-1, 1].map(sideFree => {
                                const a = center.clone();
                                a.setComponent(axisA, center.getComponent(axisA) + signA * half);
                                a.setComponent(axisB, center.getComponent(axisB) + signB * inner);
                                a.setComponent(free, center.getComponent(free) + sideFree * inner);
                                const b = center.clone();
                                b.setComponent(axisA, center.getComponent(axisA) + signA * inner);
                                b.setComponent(axisB, center.getComponent(axisB) + signB * half);
                                b.setComponent(free, center.getComponent(free) + sideFree * inner);
                                return [a, b];
                            });
                            const normal = unit(axisA, signA).add(unit(axisB, signB)).normalize();
                            addPolygon(
                                body,
                                [corners[0][0], corners[0][1], corners[1][1], corners[1][0]],
                                normal,
                                bodyColor
                            );
                        }
                    }
                }
                for (const signX of [-1, 1]) {
                    for (const signY of [-1, 1]) {
                        for (const signZ of [-1, 1]) {
                            const corner = (axis: Axis) =>
                                center
                                    .clone()
                                    .add(
                                        new THREE.Vector3(
                                            signX * (axis === 0 ? half : inner),
                                            signY * (axis === 1 ? half : inner),
                                            signZ * (axis === 2 ? half : inner)
                                        )
                                    );
                            addPolygon(
                                body,
                                [corner(0), corner(1), corner(2)],
                                new THREE.Vector3(signX, signY, signZ).normalize(),
                                bodyColor
                            );
                        }
                    }
                }
            }
        }
    }

    const group = new THREE.Group();
    group.name = 'cube';

    const bodyMesh = new THREE.Mesh(
        toGeometry(body),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 })
    );
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    group.add(tagMesh(bodyMesh, 'cube-body', { bakeGroup: 'props', isStatic: true }));

    // Unlit: its orange is the color on screen, whatever the bake says. The bake takes the same
    // color as light (`emissive`), so the books around it pick it up.
    const glowMesh = new THREE.Mesh(
        toGeometry(glow),
        new THREE.MeshBasicMaterial({ color: CUBRAMA_ORANGE })
    );
    glowMesh.userData.emissive = CUBRAMA_ORANGE;
    group.add(tagMesh(glowMesh, 'cube-glow', { bakeGroup: 'props', isStatic: true }));

    return { group, body: bodyMesh, glow: glowMesh };
}
