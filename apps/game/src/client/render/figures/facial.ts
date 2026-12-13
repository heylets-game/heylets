// Nose, face patches, and facial hair.

import * as THREE from "three";
import { Pt, Ring, sym } from "./geometry";
import { faceAt, lowWizardBeard, ringAt } from "./head";
import { section } from "./ink";
import { darker, tone } from "./palette";
import { Part } from "./part";

/** Where a straight line out from the middle of a loft of `rings` (8-sided) at height `y`, `a` from +z toward +x, meets its side. */
export function surfaceAt(rings: readonly Ring[], y: number, a: number): [number, number] {
  const pts = section(rings, 8, y);
  const [dx, dz] = [Math.sin(a), Math.cos(a)];
  let best = 0;
  for (let k = 0; k < pts.length; k++) {
    const [ax, az] = pts[k];
    const [bx, bz] = pts[(k + 1) % pts.length];
    const [ex, ez] = [bx - ax, bz - az];
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = (ax * ez - az * ex) / den;
    const u = (ax * dz - az * dx) / den;
    if (u >= 0 && u <= 1 && t > best) best = t;
  }
  return [dx * best, dz * best];
}
/**
 * A rounded nose: the smallest solid round a run of little rounded lumps, each `[y, z, rx, ry, rz]` (where it is,
 * and how far it reaches across, up and down, and back and forth), from the bridge down to the tip, with a soft
 * nostril wing either side at its base (`wing`: where the right one is, and how big). Many faces, so it reads as
 * a nose, not a beak.
 */
function roundNose(head: Part, c: string, lumps: readonly (readonly [number, number, number, number, number])[], wing: readonly [x: number, y: number, z: number, r: number]) {
  const pts: Pt[] = [];
  for (const [y, z, rx, ry, rz] of lumps) {
    for (const up of [-0.7, 0, 0.7]) {
      const ring = Math.cos(up * (Math.PI / 2));
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        pts.push([Math.cos(a) * rx * ring, y + Math.sin(up * (Math.PI / 2)) * ry, z + Math.sin(a) * rz * ring]);
      }
    }
  }
  head.shape(c, pts);
  const [wx, wy, wz, wr] = wing;
  for (const s of [-1, 1]) head.ball(c, wr, s * wx, wy, wz, 1, [1, 0.8, 0.9]);
}
/** A nose of each kind, its bridge between the eyes, on a face whose front is at `z`. */
export function lowNose(head: Part, c: string, kind: string, z: number) {
  switch (kind) {
    case "button":
      head.ball(c, 0.5, 0, 2.2, z + 0.15, 0, [1.1, 0.85, 0.9]);
      return;
    case "broad":
      head.shape(c, sym([[0.75, 1.9, z - 0.2], [0.5, 2.6, z - 0.15], [0.3, 3, z - 0.1], [0.62, 1.95, z + 0.35], [0, 1.95, z + 0.5], [0, 2.6, z + 0.3]]));
      return;
    case "long":
      // Long and straight, well out from the face, a rounded tip.
      roundNose(head, c, [[3.05, z - 0.1, 0.13, 0.1, 0.1], [2.45, z + 0.38, 0.21, 0.14, 0.14], [1.84, z + 0.78, 0.2, 0.17, 0.17], [1.76, z + 0.15, 0.34, 0.1, 0.12]], [0.3, 1.8, z + 0.3, 0.19]);
      return;
    case "hooked":
      // A hump along the bridge, the tip coming down over the nostrils.
      roundNose(head, c, [[2.95, z - 0.1, 0.13, 0.1, 0.1], [2.5, z + 0.52, 0.2, 0.13, 0.13], [2.08, z + 0.7, 0.19, 0.16, 0.15], [1.86, z + 0.5, 0.13, 0.1, 0.1], [1.92, z + 0.08, 0.36, 0.1, 0.12]], [0.31, 1.97, z + 0.22, 0.19]);
      return;
    case "rounded":
      // A soft bridge down from between the eyes to a smooth round tip, all the skin's own colour.
      head.shape(c, sym([[0.36, 2.15, z - 0.2], [0, 2.95, z - 0.05], [0, 2.3, z + 0.45]]));
      head.ball(c, 0.58, 0, 2.08, z + 0.38, 1, [1.15, 0.95, 1]);
      for (const s of [-1, 1]) head.ball(c, 0.3, s * 0.5, 1.98, z + 0.15, 0, [1, 0.85, 0.9]);
      return;
    case "bulbous": {
      // A great round nose, ruddier than the face it is on, a wing to each side and a bridge up between the eyes.
      const ruddy = "#" + new THREE.Color(c).lerp(new THREE.Color("#b8493f"), 0.38).getHexString();
      head.shape(c, sym([[0.5, 2.3, z - 0.2], [0, 3.2, z - 0.05], [0, 2.4, z + 0.6]]));
      head.ball(ruddy, 0.92, 0, 2.3, z + 0.5, 1, [1.05, 0.95, 1]);
      for (const s of [-1, 1]) head.ball(ruddy, 0.5, s * 0.78, 2.02, z + 0.22, 0, [1, 0.85, 0.9]);
      return;
    }
    default:
      // Pointy: a straight bridge out to a small rounded tip.
      roundNose(head, c, [[2.9, z - 0.1, 0.13, 0.1, 0.1], [2.45, z + 0.24, 0.22, 0.14, 0.14], [2.06, z + 0.5, 0.19, 0.16, 0.16], [1.97, z + 0.1, 0.36, 0.1, 0.12]], [0.32, 2.0, z + 0.22, 0.19]);
  }
}
/** A point on a face: its height, its angle round from the front toward the +x ear (degrees), and how far it stands off the face. */
export type FacePt = readonly [y: number, deg: number, lift: number];
/**
 * A patch of hair lying on the face, `th` thick, over a grid of points on it (rows of the same length), on the
 * side `s` (-1 for the -x one): one sheet, its corners on the head's own facets (see surfaceAt), so it bends with
 * them rather than bridging under them.
 */
export function lowFacePatch(head: Part, c: string, rings: readonly Ring[], s: number, th: number, rows: readonly (readonly FacePt[])[]) {
  // Each row and the next a third of the way apart, as well: a head bulges between them, and a piece reaching
  // straight from one row to the next would sink into it.
  const grid: FacePt[][] = [];
  for (let i = 0; i < rows.length; i++) {
    if (i === 0) {
      grid.push([...rows[0]]);
      continue;
    }
    for (const t of [1 / 3, 2 / 3, 1]) grid.push(rows[i].map((p, j) => p.map((v, k) => rows[i - 1][j][k] + (v - rows[i - 1][j][k]) * t) as unknown as FacePt));
  }
  const at = ([y, deg, lift]: FacePt, by: number): Pt => {
    const [x, z] = surfaceAt(rings, y, (deg / 180) * Math.PI);
    const k = 1 + by / Math.hypot(x, z);
    return [s * x * k, y, z * k];
  };
  head.sheet(
    c,
    grid.map((row) => row.map((p) => at(p, p[2]))),
    grid.map((row) => row.map((p) => at(p, Math.max(-0.05, p[2] - th)))),
  );
}
/** How far round the head facial hair grows from the front of the face, either side: back to under the ears, not round the neck. */
const JAW_ARC = (110 / 180) * Math.PI;
/** How far forward the face is at height `y`, `x` across it: on its rings' front, flat face or not. */
export function faceZ(rings: readonly Ring[], x: number, y: number): number {
  const pts = section(rings, 8, y);
  let best = -Infinity;
  for (let k = 0; k < pts.length; k++) {
    const [ax, az] = pts[k];
    const [bx, bz] = pts[(k + 1) % pts.length];
    if (ax === bx || x < Math.min(ax, bx) || x > Math.max(ax, bx)) continue;
    best = Math.max(best, az + ((x - ax) / (bx - ax)) * (bz - az));
  }
  return Number.isFinite(best) ? best : faceAt(rings, y);
}
/** Facial hair of each kind, around a head of these rings. */
export function lowFacialHair(head: Part, beard: string, mustache: string, skin: string, hair: string, rings: readonly Ring[], chinY: number, mouthY: number) {
  const c = tone(hair, -0.04);
  const out = (y: number, by: number): Ring => {
    const r = ringAt(rings, y);
    return [y, r.rx + by, r.rz + by, r.dz];
  };
  switch (beard) {
    case "stubble": {
      // Where a full beard grows (the jaw, the cheeks up to the sideburns, the upper lip and under the chin), but
      // lying close on the skin: the skin itself, only darker (its own hue, none of the hair's, whatever colour that
      // is). Darkened as the colour shows on screen, not in the renderer's linear light, where the same share
      // looks hardly darker at all.
      const shade = `#${darker(skin, 0.6)}`;
      head.frontLoft(shade, [out(chinY - 0.04, 0.07), out(chinY + 0.1, 0.08), out(1.6, 0.08), out(2.5, 0.07)], JAW_ARC);
      break;
    }
    case "goatee": {
      const cz = faceAt(rings, chinY + 0.4);
      head.shape(c, sym([[0.55, mouthY - 0.25, cz - 0.05], [0.45, chinY - 0.45, cz - 0.2], [0, chinY - 0.75, cz - 0.05], [0.35, mouthY - 0.2, cz + 0.25], [0, mouthY - 0.15, cz + 0.3]]));
      break;
    }
    case "full": {
      const chin = ringAt(rings, chinY);
      head.frontLoft(c, [[chinY - 0.9, chin.rx * 0.5, chin.rz * 0.45, chin.dz + 0.4], out(chinY + 0.1, 0.28), out(1.6, 0.2), out(2.5, 0.12)], JAW_ARC);
      break;
    }
    case "wizard": {
      // A full beard on the jaw that does not draw in to the chin but carries on down past it, as wide as the
      // cheeks whatever the head's shape, and from inside the bottom of it a long one down the chest.
      const chin = ringAt(rings, chinY);
      const w = ringAt(rings, 1.6).rx + 0.2;
      head.frontLoft(c, [[chinY - 0.7, w * 0.85, chin.rz + 0.1, chin.dz + 0.45], [chinY + 0.1, w * 0.95, chin.rz + 0.3, chin.dz + 0.2], out(1.6, 0.2), out(2.5, 0.12)], JAW_ARC);
      lowWizardBeard(head, c, rings, chinY, w);
      // Sideburns from the top of it up the sides of the face, in front of the ears, to the hair.
      for (const s of [-1, 1]) {
        const row = (y: number, front: number, back: number, lift: number): FacePt[] =>
          [0, 1, 2, 3].map((i) => [y, front + ((back - front) * i) / 3, lift + (i === 0 ? -0.06 : 0)]);
        lowFacePatch(head, c, rings, s, 0.3, [row(2.2, 60, 86, 0.3), row(3.05, 66, 86, 0.24), row(3.9, 70, 86, 0.16)]);
      }
      break;
    }
    case "chops":
      for (const s of [-1, 1]) {
        const pts: Pt[] = [];
        for (const y of [1.2, 2.2, 3.2]) {
          const r = ringAt(rings, y);
          for (const deg of [42, 72, 102]) {
            const a = (deg / 180) * Math.PI;
            pts.push([s * Math.sin(a) * (r.rx + 0.16), y, Math.cos(a) * (r.rz + 0.16) + r.dz]);
          }
        }
        head.shape(c, pts);
      }
      break;
    case "bigChops":
      // An old sailor's: great bushy chops from the sideburns down the cheeks and forward to the corners of the
      // mouth, where a mustache (chosen on its own) runs into them. The chin and the jaw under the ears are shaved.
      for (const s of [-1, 1]) {
        const row = (y: number, front: number, back: number, lift: number): FacePt[] =>
          [0, 1, 2, 3].map((i) => [y, front + ((back - front) * i) / 3, lift + (i === 0 ? -0.08 : 0)]);
        // Each chop sweeps down from the sideburn and forward to the corner of the mouth: its back edge comes forward
        // as it goes down, so the jaw under the ear is bare.
        const low = Math.max(mouthY - 0.6, chinY + 0.1);
        lowFacePatch(head, c, rings, s, 0.34, [
          row(mouthY + 2.25, 70, 90, 0.16),
          row(mouthY + 1.35, 48, 88, 0.3),
          row(mouthY + 0.45, 26, 78, 0.38),
          row(mouthY - 0.2, 20, 60, 0.34),
          row(low, 24, 46, 0.26),
        ]);
      }
      break;
  }
  // The mustache, over a full beard where there is one.
  const mz = faceAt(rings, mouthY) + (beard === "full" || beard === "wizard" ? 0.22 : 0);
  const y = mouthY;
  switch (mustache) {
    case "bushy":
      // Wide past the corners of the mouth, up to the nose, its ends drooping.
      head.shape(c, sym([[1.55, y - 0.05, mz - 0.12], [1.3, y + 0.55, mz + 0.02], [0.4, y + 0.82, mz + 0.3], [0, y + 0.78, mz + 0.4], [0.5, y + 0.02, mz + 0.45], [0, y + 0.12, mz + 0.45], [1.75, y - 0.6, mz - 0.25], [1.15, y - 0.32, mz + 0.18]]));
      return;
    case "standard": {
      // A plain bar under the nose as thick and wide as a handlebar's, its ends rounded off at the corners of
      // the mouth rather than swept up: the same run of short pieces lying on the face, thinning a little.
      const lift = beard === "full" || beard === "wizard" ? 0.22 : 0;
      const along: [number, number, number][] = [[0, 0.5, 0.3], [0.55, 0.44, 0.3], [1.05, 0.34, 0.27], [1.45, 0.22, 0.2], [1.62, 0.12, 0.12]];
      for (const s of [-1, 1]) {
        for (let i = 0; i + 1 < along.length; i++) {
          const pts: Pt[] = [];
          for (const [x, dy, th] of [along[i], along[i + 1]]) {
            const z = faceZ(rings, x, y + dy) + lift;
            for (const t of [-th, th]) pts.push([s * x, y + dy + t, z - 0.05], [s * x, y + dy + t, z + 0.12 + th]);
          }
          head.shape(c, pts);
        }
      }
      return;
    }
    case "pencil":
      // A thin line along the lip.
      head.shape(c, sym([[1.1, y + 0.28, mz - 0.02], [1.1, y + 0.42, mz - 0.02], [0.5, y + 0.36, mz + 0.2], [0.5, y + 0.5, mz + 0.2], [0, y + 0.38, mz + 0.26], [0, y + 0.52, mz + 0.26]]));
      return;
    case "handlebar": {
      // A thick bar under the nose, swept out past the mouth and curled up at the ends, lying on the face
      // all the way: a run of short pieces, each between two points along it, thinning toward the tips.
      const lift = beard === "full" || beard === "wizard" ? 0.22 : 0;
      const along: [number, number, number][] = [[0, 0.5, 0.3], [0.55, 0.44, 0.3], [1.05, 0.34, 0.27], [1.5, 0.42, 0.22], [1.8, 0.72, 0.18], [1.88, 1.05, 0.14], [1.68, 1.25, 0.1]];
      for (const s of [-1, 1]) {
        for (let i = 0; i + 1 < along.length; i++) {
          const pts: Pt[] = [];
          for (const [x, dy, th] of [along[i], along[i + 1]]) {
            const z = faceZ(rings, x, y + dy) + lift;
            for (const t of [-th, th]) pts.push([s * x, y + dy + t, z - 0.05], [s * x, y + dy + t, z + 0.12 + th]);
          }
          head.shape(c, pts);
        }
      }
      return;
    }
    case "walrus":
      // Heavy, hanging down over the mouth.
      head.shape(c, sym([[1.4, y - 0.6, mz - 0.12], [1.3, y + 0.62, mz], [0.4, y + 0.88, mz + 0.35], [0, y + 0.84, mz + 0.45], [0, y - 0.55, mz + 0.52], [0.75, y - 0.68, mz + 0.38]]));
      return;
  }
}
