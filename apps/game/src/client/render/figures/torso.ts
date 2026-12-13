// The torso and what lies against it: shirts, sleeves, coat panels and bare arms.

import type { Look } from "../looks";
import { strut } from "./beastKit";
import { lowChest } from "./chest";
import { HemRing, Pt, Ring, sym } from "./geometry";
import { faceAt, ringAt } from "./head";
import { THIGH } from "./limbs";
import { GEAR, tone } from "./palette";
import { Part } from "./part";
import { coatHem } from "./skirts";
import { m } from "./state";

/**
 * A hood's mantle, low-poly, on the body (so it sits on the shoulders however the head turns): up the neck
 * under the hood, out over the tops of the arms, and down the chest and back, to a point behind and parted in
 * front from the hem up to a bow tied below the throat. It stands `over` past whatever is worn on the chest (see
 * amuletOver). `tie` is the bow's colour; `trim` bands the hem (a worn hood).
 */
export function lowMantle(torso: Part, c: string, over: number, tie: string, trim?: string) {
  // In the torso's own units (its girth is its part's scale): where the arms hang, and how far a sleeve reaches
  // out from there at its widest and at its top.
  const arm = (4.05 * m.shoulders + 0.45) / m.girth;
  const [widest, top] = [1.32 / m.girth, 0.75 / m.girth];
  const t = over + 0.18;
  const hem = (a: number) => (Math.cos(a) > 0 ? 1.9 : 2.2) * Math.abs(Math.cos(a)) ** 2.2;
  // The opening: wide at the hem, closing to the bow.
  const rings: HemRing[] = [
    [4.85, arm + widest + t + 0.3, 2.4 + t, 0.1, 1, 0.95],
    [5.75, arm + widest + t + 0.08, 2.3 + t, 0.08, 0.12, 0.06],
    [6.45, arm + top + t + 0.1, 2.1 + t, 0.02, 0],
    [6.8, 2.6 + t, 1.95 + t, 0, 0],
    [7.1, 2, 1.75, 0, 0],
  ];
  torso.hanging(c, rings, 16, hem);
  if (trim) {
    const [y, rx, rz, dz, , open = 0] = rings[0];
    torso.hanging(trim, [[y - 0.03, rx + 0.07, rz + 0.07, dz, 1, open], [y + 0.3, rx + 0.07, rz + 0.07, dz, 1, open - 0.08]], 16, hem);
  }
  // The bow, where the opening closes: a knot, two loops out to the sides and two ends hanging down the opening.
  const [y1, , rz1, dz1, fall1] = rings[1];
  const knot: Pt = [0, y1 - fall1 * hem(0) + 0.05, rz1 + dz1 + 0.25];
  torso.ball(tie, 0.3, ...knot, 0, [1.1, 0.9, 0.8]);
  for (const s of [-1, 1]) {
    torso.ball(tie, 0.36, knot[0] + s * 0.5, knot[1] + 0.08, knot[2] - 0.05, 0, [1.3, 0.65, 0.5]);
    strut(torso, tie, knot, [knot[0] + s * 0.32, knot[1] - 1.05, knot[2] + 0.12], 0.12, 0.09);
  }
}
/**
 * How far out from the middle the outside of a thigh reaches at height `y` (the torso's own units; the hips are
 * at 0), with room for trousers or greaves over it: what the clothes at the waist have to cover.
 */
export function thighReach(y: number): number {
  const fuller = 0.5 + 0.5 * m.hips;
  return 1.7 * m.hips + (ringAt(THIGH, y).rx * m.legGirth + 0.14) * fuller + 0.12;
}
/** A ring just outside `rings` at height `y`, `by` larger all round. */
export function around(rings: readonly Ring[], y: number, by: number, dz = 0): Ring {
  const r = ringAt(rings, y);
  return [y, r.rx + by, r.rz + by, r.dz + dz];
}
/** The class's tunic, belted, with a placket down the front. */
export function lowTorso(torso: Part, look: Look, sh: number) {
  const rings = lowChest(torso, look.skin, look.body, sh, look.accent);
  placket(torso, tone(look.body, 0.08), rings, 0.4, 2.8, 5.4, 0.08);
  torso.shape(GEAR.gold, sym([[0.6, 0.85, 1.75], [0.6, 1.75, 1.8], [0.5, 0.95, 2.05], [0.5, 1.65, 2.08]]));
}
/**
 * A strip down the front of the chest (`rings`), `w` either side of the middle, from `y0` up to `y1`, lying on it
 * `lift` proud: a placket, following the chest's shape however full it is.
 */
export function placket(torso: Part, c: string, rings: readonly Ring[], w: number, y0: number, y1: number, lift: number) {
  const ys = Array.from({ length: 7 }, (_, i) => y0 + ((y1 - y0) * i) / 6);
  const at = (by: number) => ys.map((y): Pt[] => [-w, 0, w].map((x): Pt => [x, y, faceAt(rings, y) + by]));
  torso.sheet(c, at(lift), at(-0.12));
}
/** What is under the clothes: a plain linen vest, and short drawers on the hips. */
export const LINEN = "#e6dcc4";
export function lowUndershirt(torso: Part, skin: string, sh: number) {
  const rings = lowChest(torso, skin, LINEN, sh);
  // Its neckline: the skin of the chest showing in a little V, laid flat on the chest's front face (an inlay,
  // with no outline), not standing off it as a block.
  const v: [number, number][] = [[-0.8, 5.95], [0.8, 5.95], [0, 4.65], [0, 6.3]];
  torso.inlay(skin, v.flatMap(([x, y]): Pt[] => [[x, y, faceAt(rings, y) + 0.03], [x, y, faceAt(rings, y) - 0.12]]));
  // The drawers' waistband, round the hips.
  torso.loft(tone(LINEN, -0.06), [around(rings, -0.7, 0.06), around(rings, 0.3, 0.06)]);
}
/**
 * The skirts of a long coat, open at the front, as two panels round the legs from the waist to the shin:
 * each a slice of a flaring ring from `a0` to `a1` (radians from +z, toward +x), a little thick.
 */
export function coatPanel(part: Part, color: string, s: number, a0: number, a1: number, grow = 0, span?: [top: number, bottom: number]) {
  const steps = 6;
  // The skirts flare over the hips, wider for wide ones, and out over the tops of the thighs.
  const all: [number, number, number, number][] = [
    [1.4, 2.85 * (1 + m.hips) * 0.5 + grow, 2 + grow, 0.05],
    [0.2, Math.max(3.1 * m.hips, thighReach(0.2) + 0.1) + grow, 2.25 + grow, 0],
    [coatHem(), Math.max(3.4 * m.hips, thighReach(0.2) + 0.25) + grow, 2.6 + grow, -0.15],
  ];
  // Only the stretch from `span`'s top to its bottom (a skirt folded at the knee is two): the rings inside it, and
  // one at each end, between the rings either side of it.
  const at = (y: number): [number, number, number, number] => {
    const i = Math.max(0, all.findIndex(([ry], k) => k + 1 < all.length && y <= ry && y >= all[k + 1][0]));
    const [p, q] = [all[i], all[i + 1]];
    const t = (p[0] - y) / (p[0] - q[0]);
    return [y, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t, p[3] + (q[3] - p[3]) * t];
  };
  const rings = span ? [at(span[0]), ...all.filter(([y]) => y < span[0] && y > span[1]), at(span[1])] : all;
  // A thin shell of cloth, hollow inside: built as small curved tiles, one per step round and per band down, each
  // the smallest solid holding its corners on the outer face and the same a cloth's thickness further in. (One
  // solid round the whole arc would fill the inside of the curve, a slab between the legs.)
  const thick = 0.16;
  const on = (a: number, [y, rx, rz, dz]: [number, number, number, number], inset: number): Pt => [s * Math.sin(a) * (rx - inset), y, Math.cos(a) * (rz - inset) + dz];
  for (let i = 0; i < steps; i++) {
    const [p, q] = [a0 + ((a1 - a0) * i) / steps, a0 + ((a1 - a0) * (i + 1)) / steps];
    for (let j = 0; j + 1 < rings.length; j++) {
      const pts: Pt[] = [];
      for (const a of [p, q]) for (const r of [rings[j], rings[j + 1]]) for (const inset of [0, thick]) pts.push(on(a, r, inset));
      part.shape(color, pts);
    }
  }
}
/** An arm in a sleeve with a cuff, from the shoulder joint down. */
export const SLEEVE: Ring[] = [[-3.9, 0.95, 0.95], [-2.6, 1.05, 1.05], [-1, 1.2, 1.22], [0.2, 1.32, 1.32], [0.95, 0.75, 0.75]];
export function lowSleeve(arm: Part, cloth: string, cuff: string) {
  arm.loft(cloth, SLEEVE, 6);
  arm.loft(cuff, [[-4.15, 1.08, 1.08], [-3.45, 1.1, 1.1]], 6);
}
/** A tunic sleeve rolled up above the elbow, the turned-back cuff fat round the arm, and the forearm bare below. */
export function lowRolledSleeve(arm: Part, skin: string, cloth: string) {
  arm.loft(skin, BARE_ARM.slice(0, 3), 6);
  arm.loft(cloth, [[-1.6, 1.2, 1.22], [-1, 1.22, 1.24], [0.2, 1.32, 1.32], [0.95, 0.75, 0.75]], 6);
  arm.loft(tone(cloth, 0.07), [[-2.05, 1.24, 1.26], [-1.8, 1.36, 1.38], [-1.4, 1.36, 1.38], [-1.2, 1.26, 1.28]], 6);
}
/** A bare arm, with the vest's short sleeve over the shoulder. */
export const BARE_ARM: Ring[] = [[-4.2, 0.85, 0.85], [-2.6, 0.98, 0.98], [-1, 1.12, 1.14], [0.2, 1.2, 1.2], [0.85, 0.7, 0.7]];
export function lowBareArm(arm: Part, skin: string) {
  arm.loft(skin, BARE_ARM, 6);
  arm.loft(LINEN, [[-1.2, 1.24, 1.26], [0.3, 1.36, 1.36], [1, 0.8, 0.8]], 6);
}
