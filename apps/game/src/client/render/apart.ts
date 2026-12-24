// Keeping faces apart. Two faces lying in the same plane (a trim flush with its wall, a shelf's end flush with the
// case, two bricks side by side in one course) are at the same depth, and which of them is drawn flickers as the
// camera moves: "z-fighting". Two things here keep that from happening, each for its own kind of thing:
//
//   - A model built of simple pieces grows each piece by its own hair (`proud`, `standProud`): far too little to
//     see, but no two of its pieces are then the same size, so none of their faces can share a plane. A later piece
//     stands proud of an earlier one, which is the way trim is added to what it trims.
//   - The camera's near plane is kept as far out as the view allows (`nearFor`): how finely depth is told apart is in
//     proportion to it, and at the old fixed 0.1 a road's hair over the grass was lost from a high camera.

import * as THREE from "three";

/** Off only while the model lab (ModelLab.tsx) builds a model as it would be without, to show the two side by side. */
export const apart = { on: true };

/** The most a piece is ever grown, in the model's own units, and how many pieces in it has grown half of that. */
const MOST = 0.016;
const HALF_BY = 120;

/**
 * How far the `n`th piece of a model is grown on every side: always more than the one before, by about a ten
 * thousandth at first and by less and less, so a model of hundreds of pieces does not swell.
 */
export const proud = (n: number): number => (apart.on ? (MOST * n) / (n + HALF_BY) : 0);

const grown = new WeakSet<THREE.BufferGeometry>();
const middle = new THREE.Vector3();
const size = new THREE.Vector3();
const normal = new THREE.Vector3();

/**
 * Grow a piece's shape by `proud(n)` on every side, about its own middle; a flat one (a painted sheet) is moved that
 * far the way it faces instead. Changes `geometry` itself, once: a shape used for several pieces is grown for the first.
 */
export function standProud<T extends THREE.BufferGeometry>(geometry: T, n: number): T {
  const by = proud(n);
  if (by === 0 || grown.has(geometry) || !geometry.getAttribute("position")) return geometry;
  grown.add(geometry);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  box.getSize(size);
  box.getCenter(middle);
  const flat = (["x", "y", "z"] as const).find((a) => size[a] < 1e-6);
  if (flat) {
    normal.set(0, 0, 0);
    const n0 = geometry.getAttribute("normal");
    if (n0) normal[flat] = Math.sign(n0.getComponent(0, flat === "x" ? 0 : flat === "y" ? 1 : 2)) * by;
    geometry.translate(normal.x, normal.y, normal.z);
    return geometry;
  }
  const grow = (s: number) => (s + 2 * by) / s;
  const [sx, sy, sz] = [grow(size.x), grow(size.y), grow(size.z)];
  // (Moved about by hand rather than by `scale`, which would turn the normals of a sloping side: they stay as they were.)
  const at = geometry.getAttribute("position");
  for (let i = 0; i < at.count; i++) {
    at.setXYZ(i, middle.x + (at.getX(i) - middle.x) * sx, middle.y + (at.getY(i) - middle.y) * sy, middle.z + (at.getZ(i) - middle.z) * sz);
  }
  geometry.computeBoundingBox();
  if (geometry.boundingSphere) geometry.computeBoundingSphere();
  return geometry;
}

/** The camera's near plane as a share of how far it is from what it looks at, and the least and most it may be. */
const NEAR_SHARE = 0.08;
const NEAR_LEAST = 0.1;
const NEAR_MOST = 4;

/** Where to put the near plane of a camera `dist` from what it looks at. In steps, so a slow zoom does not move it every frame. */
export function nearFor(dist: number): number {
  const near = Math.min(NEAR_MOST, dist * NEAR_SHARE);
  return Math.max(NEAR_LEAST, Math.floor(near * 10) / 10);
}
