// Ears and eyes: the eye shapes, irises, brows and the eye patch.

import * as THREE from "three";
import { faceZ, surfaceAt } from "./facial";
import { Pt, Ring } from "./geometry";
import { crownOf } from "./head";
import { OUTLINE, tone } from "./palette";
import { Part } from "./part";
import { extraParts, googlies } from "./state";

/**
 * Ears of each kind at the sides of the head, `x` out from its middle. Pointed ones reach up through the hair;
 * under a hat or helm (`covered`) they are cut shorter.
 */
export function lowEars(head: Part, c: string, kind: string, x: number, covered: boolean) {
  for (const s of [-1, 1]) {
    switch (kind) {
      case "wide":
        // Standing out from the head, fanned back.
        head.shape(c, [[s * x, 3.75, 0.15], [s * x, 2.25, 0.15], [s * x, 3.65, -0.65], [s * x, 2.35, -0.6], [s * (x + 1.05), 3.95, -0.55], [s * (x + 1.15), 2.55, -0.65], [s * (x + 0.95), 3.35, -0.95]]);
        break;
      case "thin":
        head.ball(c, 0.8, s * x, 3, -0.15, 0, [0.3, 0.95, 0.45]);
        break;
      case "tall":
        head.ball(c, 0.8, s * x, 3.2, -0.15, 0, [0.42, 1.45, 0.7]);
        break;
      case "pointy": {
        // Long and swept up and back to a point.
        const tip = covered ? 4.2 : 5.1;
        head.shape(c, [[s * x, 3.7, 0.1], [s * x, 2.3, 0.1], [s * x, 2.4, -0.6], [s * x, 3.6, -0.75], [s * (x + 0.45), 3.2, -0.3], [s * (x + 0.6), tip, -1.45], [s * (x + 0.35), tip - 0.45, -1.3]]);
        break;
      }
      default:
        head.ball(c, 0.8, s * x, 3, -0.15, 0, [0.45, 0.95, 0.85]);
    }
  }
}
/**
 * An inlay on the face: an ellipse `rx` by `ry` about (`cx`, `cy`), laid on the head's own faceted surface
 * (`rings`) `lift` proud of it. The head is an eight-sided loft, and an eye sits across the crease between its
 * front facets; a ball there sinks into one facet and floats off the other, and its outline comes adrift of it.
 * An inlay follows the facets (it holds points over its middle as well as round its rim, so it bends over the
 * crease instead of bridging under it). `clip` reshapes the rim: it returns the height a point should be at.
 */
export function inlayPoints(rings: readonly Ring[], cx: number, cy: number, rx: number, ry: number, lift: number, clip?: (x: number, y: number) => number): Pt[] {
  const pts: Pt[] = [];
  for (const k of [1, 0.6, 0.25]) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const x = cx + Math.cos(a) * rx * k;
      let y = cy + Math.sin(a) * ry * k;
      if (clip) y = clip(x, y);
      const z = faceZ(rings, x, y);
      pts.push([x, y, z + lift]);
      // Its back, well inside the head, so it is solid and never shows an edge.
      if (k === 1) pts.push([x, y, z - 0.3]);
    }
  }
  const mid = clip ? clip(cx, cy) : cy;
  pts.push([cx, mid, faceZ(rings, cx, mid) + lift]);
  return pts;
}
/**
 * The eyes (and brows over them) of each kind, on a head of these `rings`. Each is ink laid on the face (see
 * inlayPoints) with no outline of its own, since it is the outline's colour; its catchlight and a sleepy lid are
 * laid flat over it, so each shades as one colour rather than as a faceted ball. The brows are laid on the face
 * the same way, each over a dark band that is its outline.
 */
/** How wide and tall (half of each) each kind of eye is drawn by lowEyes: what a lid has to cover. */
/** Each kind of eye's half-width and half-height, roughly: what a blinking lid has to cover. */
export const EYE_SIZE: Record<string, [number, number]> = {
  big: [0.55, 0.8], beady: [0.3, 0.3], narrow: [0.5, 0.3], round: [0.42, 0.62], sleepy: [0.45, 0.5], fierce: [0.42, 0.62],
  lashed: [0.45, 0.6], glancing: [0.45, 0.62], lashes: [0.4, 0.55], startled: [0.45, 0.47], drowsy: [0.37, 0.37], square: [0.49, 0.47],
  almond: [0.5, 0.5], doe: [0.47, 0.57], arched: [0.45, 0.69], googly: [0.47, 0.5],
};
/**
 * An eye with a colour: the plain dark eye's shape, its middle filled with the iris colour `iris` (a shade darker,
 * to sit in the eye rather than glow on it), and a dark pupil in that, each a little prouder than the one under it
 * (see inlayPoints). No whites: a white round a coloured middle reads as a stare. Every layer is cut to the eye
 * (and by `clip`, a sleepy or fierce lid).
 */
function colouredEye(head: Part, rings: readonly Ring[], x: number, y: number, rx: number, ry: number, iris: string, clip?: (px: number, py: number) => number) {
  const inEye = (px: number, py: number) => {
    const u = Math.min(1, Math.abs(px - x) / rx);
    const h = ry * Math.sqrt(1 - u * u) * 0.97;
    const c = Math.max(y - h, Math.min(y + h, py));
    return clip ? clip(px, c) : c;
  };
  const [ix, iy] = [rx - 0.09, ry - 0.09];
  head.inlay(OUTLINE, inlayPoints(rings, x, y, rx, ry, 0.07, clip));
  head.inlay(tone(iris, -0.06), inlayPoints(rings, x, y, ix, iy, 0.1, inEye));
  head.inlay(OUTLINE, inlayPoints(rings, x, y - iy * 0.05, ix * 0.45, iy * 0.45, 0.13, inEye));
}
/** A point on the face's front, `x` across and `y` up (head units). */
type P2 = [number, number];
/** How an eye is outlined (see eyeOutline): half its width, its height above and below its middle, and how square it is. */
interface EyeOutline {
  rx: number;
  up: number;
  down: number;
  /** 2 is an ellipse; more is squarer. */
  sq?: number;
  /** Turned this far (radians) so its outer corner is higher: an almond. */
  tilt?: number;
  /** Its bottom cut flat this far up from the lowest point, as a share of `down`. */
  flat?: number;
}
/**
 * The outline of an eye on side `s` round (`cx`, `cy`), counter-clockwise as seen from the front, grown by
 * `grow` all round: `rx` out from its middle, `up` above and `down` below, squarer as `sq` rises past 2.
 */
function eyeOutline(o: EyeOutline, cx: number, cy: number, s: number, grow = 0): P2[] {
  const e = 2 / (o.sq ?? 2);
  const [rx, up, down] = [o.rx + grow, o.up + grow, o.down + grow];
  const pts: P2[] = [];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    let px = rx * Math.sign(c) * Math.abs(c) ** e;
    let py = (sn >= 0 ? up : down) * Math.sign(sn) * Math.abs(sn) ** e;
    if (o.flat) py = Math.max(py, -down * (1 - o.flat));
    if (o.tilt) [px, py] = [px * Math.cos(o.tilt) - py * Math.sin(o.tilt), px * Math.sin(o.tilt) + py * Math.cos(o.tilt)];
    pts.push([cx + s * px, cy + py]);
  }
  // Mirrored on the -x side, it runs clockwise: turned back.
  return s < 0 ? pts.reverse() : pts;
}
/** A circle (or ellipse) as a polygon, counter-clockwise. */
function ellipse2(cx: number, cy: number, rx: number, ry: number): P2[] {
  return Array.from({ length: 24 }, (_, i): P2 => [cx + Math.cos((i / 24) * Math.PI * 2) * rx, cy + Math.sin((i / 24) * Math.PI * 2) * ry]);
}
/** `poly` cut to the side of a line where `side` is not negative (Sutherland–Hodgman, one edge). */
function clipBy(poly: readonly P2[], side: (p: P2) => number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const [da, db] = [side(a), side(b)];
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}
/** `poly` cut to inside the convex, counter-clockwise `within`. */
function clipTo(poly: readonly P2[], within: readonly P2[]): P2[] {
  let out = [...poly];
  for (let i = 0; i < within.length && out.length; i++) {
    const [a, b] = [within[i], within[(i + 1) % within.length]];
    out = clipBy(out, (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
  }
  return out;
}
/**
 * A convex shape `poly` laid on the face `lift` proud of it (an inlay, no outline): its rim and rings inside it
 * follow the head's facets, and its back is well inside the head so it is solid (as inlayPoints). Its edges are
 * cut into short steps and it is pinned to the face at rings close together, so where it lies across a fold
 * between two of the head's facets it bends there instead of sinking under the shape laid beneath it.
 */
function facePoly(head: Part, c: string, rings: readonly Ring[], shape: readonly P2[], lift: number) {
  if (shape.length < 3) return;
  const poly: P2[] = [];
  for (let i = 0; i < shape.length; i++) {
    const [a, b] = [shape[i], shape[(i + 1) % shape.length]];
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.06));
    for (let j = 0; j < steps; j++) poly.push([a[0] + ((b[0] - a[0]) * j) / steps, a[1] + ((b[1] - a[1]) * j) / steps]);
  }
  const mx = poly.reduce((n, p) => n + p[0], 0) / poly.length;
  const my = poly.reduce((n, p) => n + p[1], 0) / poly.length;
  const pts: Pt[] = [[mx, my, faceZ(rings, mx, my) + lift]];
  for (const k of [1, 0.8, 0.6, 0.4, 0.2]) {
    for (const [px, py] of poly) {
      const [x, y] = [mx + (px - mx) * k, my + (py - my) * k];
      const z = faceZ(rings, x, y);
      pts.push([x, y, z + lift]);
      if (k === 1) pts.push([x, y, z - 0.3]);
    }
  }
  head.inlay(c, pts);
}
/** A line along `path` on the face, `w` wide, `lift` proud: a lash, a lid's edge. */
function faceStroke(head: Part, c: string, rings: readonly Ring[], path: readonly P2[], w: number, lift: number) {
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, b] = [path[i], path[i + 1]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // Across it, and a little past each end so the pieces overlap at the bends.
    const [nx, ny] = [(-(b[1] - a[1]) / len) * (w / 2), ((b[0] - a[0]) / len) * (w / 2)];
    const [ex, ey] = [((b[0] - a[0]) / len) * (w / 3), ((b[1] - a[1]) / len) * (w / 3)];
    facePoly(head, c, rings, [[a[0] - ex - nx, a[1] - ey - ny], [b[0] + ex - nx, b[1] + ey - ny], [b[0] + ex + nx, b[1] + ey + ny], [a[0] - ex + nx, a[1] - ey + ny]], lift);
  }
}
/** The iris drawn when no eye colour is chosen: a dark brown. */
const DARK_IRIS = "#3b2722";
const EYE_WHITE = "#f7f3ec";
/**
 * The cartoon eyes, each kind on side `s` round (`x`, `y`): an outline, its white, an
 * iris of `iris` (looking a little to the figure's left, both the same way), a pupil, and the lids and lashes the
 * kind has. Returns false for a kind it does not draw.
 */
function sheetEye(head: Part, rings: readonly Ring[], kind: string, s: number, x: number, y: number, iris: string, skin: string): boolean {
  // How proud of the face each layer lies: far enough apart that none shows through the one over it.
  const L = { rim: 0.07, white: 0.1, iris: 0.13, pupil: 0.16, lid: 0.19, line: 0.21 };
  const pupil = tone(iris, -0.2);
  // Outward from the middle of the face, at angle `a` round the eye from its outer side (a = 0) over the top.
  const round = (o: EyeOutline, a: number, by = 0): P2 => [x + s * Math.cos(a) * (o.rx + by), y + Math.sin(a) * ((Math.sin(a) >= 0 ? o.up : o.down) + by)];
  const ticks = (o: EyeOutline, angles: number[], len = 0.17) => {
    for (const a of angles) faceStroke(head, OUTLINE, rings, [round(o, a, 0.04), round(o, a, 0.04 + len)], 0.07, L.line);
  };
  // An eye with whites: its outline, white and iris (cut to the white), and a pupil in the iris.
  const whiteEye = (o: EyeOutline, ix: number, iy: number, irx: number, iry: number, dot = 0.45) => {
    const white = eyeOutline(o, x, y, s);
    facePoly(head, OUTLINE, rings, eyeOutline(o, x, y, s, 0.07), L.rim);
    facePoly(head, EYE_WHITE, rings, white, L.white);
    facePoly(head, iris, rings, clipTo(ellipse2(x + ix, y + iy, irx, iry), white), L.iris);
    if (dot) facePoly(head, pupil, rings, clipTo(ellipse2(x + ix, y + iy, irx * dot, iry * dot), white), L.pupil);
    return white;
  };
  // A lid over the top of the eye down to a line through (x, `at`) dropping `slope` toward the outer corner, with
  // a dark edge along it reaching `past` beyond the eye at each side.
  const lid = (o: EyeOutline, at: number, slope: number, past: number, color: string) => {
    const lineY = (px: number) => at - slope * (s * (px - x)) / o.rx;
    facePoly(head, color, rings, clipBy(eyeOutline(o, x, y, s, 0.07), (p) => p[1] - lineY(p[0])), L.lid);
    const ends = [x - (o.rx + 0.07 + past), x + (o.rx + 0.07 + past)];
    faceStroke(head, OUTLINE, rings, [[ends[0], lineY(ends[0]) - (past ? 0.06 : 0)], [x, lineY(x)], [ends[1], lineY(ends[1]) - (past ? 0.06 : 0)]], 0.09, L.line);
  };
  // A single lash out from the eye at angle `a`, `len` long, swept `sweep` toward the outer corner at its tip.
  const lash = (o: EyeOutline, a: number, len: number, sweep = 0) => {
    const [bx, by] = round(o, a, 0.04);
    const [tx, ty] = round(o, a, 0.04 + len);
    faceStroke(head, OUTLINE, rings, [[bx, by], [tx + s * sweep, ty]], 0.07, L.line);
  };
  // Eyeliner: a thin line close under the eye the whole way from its inner corner to its outer.
  const under = (o: EyeOutline) => {
    const path: P2[] = [];
    for (let i = 0; i <= 10; i++) path.push(round(o, -Math.PI + 0.12 + ((Math.PI - 0.24) * i) / 10, 0.1));
    faceStroke(head, OUTLINE, rings, path, 0.055, L.line);
  };
  const glance = 0.09;
  switch (kind) {
    case "lashed": {
      // All iris, no white, under a heavy lash line over the top that runs on down the outer side, ending in a
      // lash swept out at the outer corner, and one short lash under it.
      const o: EyeOutline = { rx: 0.4, up: 0.55, down: 0.5, sq: 2.3 };
      facePoly(head, iris, rings, eyeOutline(o, x, y, s), L.iris);
      facePoly(head, pupil, rings, ellipse2(x + glance, y + 0.04, 0.14, 0.19), L.pupil);
      const arc: P2[] = [];
      for (let a = Math.PI - 0.15; a >= -0.3; a -= 0.3) arc.push(round(o, a, 0.06));
      faceStroke(head, OUTLINE, rings, arc, 0.11, L.line);
      lash(o, 0.35, 0.2, 0.08);
      lash(o, -0.75, 0.12, 0.04);
      return true;
    }
    case "glancing": {
      // A tall white with a big iris low and to one side of it, the white a crescent on the other; one lash out
      // from the top of the outer corner.
      const o: EyeOutline = { rx: 0.38, up: 0.55, down: 0.55 };
      whiteEye(o, glance, -0.07, 0.28, 0.4);
      lash(o, 0.55, 0.18, 0.07);
      return true;
    }
    case "lashes": {
      // Smaller than glancing, a rounder iris, two long lashes swept out over its outer half and a short one under.
      const o: EyeOutline = { rx: 0.35, up: 0.47, down: 0.47 };
      whiteEye(o, glance * 0.8, -0.03, 0.26, 0.31);
      lash(o, 1.0, 0.22, 0.08);
      lash(o, 0.55, 0.24, 0.1);
      lash(o, -0.6, 0.12, 0.04);
      return true;
    }
    case "startled": {
      // Round, the iris a ring round the pupil, sitting a little low in the white; one lash at the outer top.
      const o: EyeOutline = { rx: 0.38, up: 0.42, down: 0.4 };
      whiteEye(o, 0, -0.05, 0.24, 0.24, 0.5);
      lash(o, 0.6, 0.14, 0.05);
      return true;
    }
    case "sleepy": {
      // Round, half under a lid that drops toward the outer corner, two little lashes off the lid's outer end.
      const o: EyeOutline = { rx: 0.42, up: 0.44, down: 0.44 };
      whiteEye(o, glance * 0.5, -0.12, 0.29, 0.29);
      lid(o, y + 0.08, 0.1, 0, tone(skin, -0.1));
      const end: P2 = [x + s * (o.rx + 0.05), y + 0.08 - 0.12];
      for (const [dx, dy] of [[0.16, -0.06], [0.12, -0.16]]) faceStroke(head, OUTLINE, rings, [end, [end[0] + s * dx, end[1] + dy]], 0.06, L.line);
      return true;
    }
    case "drowsy": {
      // Small, mostly under a lid whose edge reaches on past the outer corner only, eyeliner under it.
      const o: EyeOutline = { rx: 0.3, up: 0.3, down: 0.3 };
      whiteEye(o, 0.03, -0.1, 0.2, 0.2);
      const lineY = y - 0.02;
      facePoly(head, tone(skin, -0.12), rings, clipBy(eyeOutline(o, x, y, s, 0.07), (p) => p[1] - lineY), L.lid);
      faceStroke(head, OUTLINE, rings, [[x - s * (o.rx + 0.07), lineY], [x + s * (o.rx + 0.17), lineY - 0.05]], 0.09, L.line);
      under(o);
      return true;
    }
    case "narrow": {
      // Half shut: a lash line arched over the lower half of a round iris, ending in a short wing at the outer
      // corner, with a lash under the outer corner.
      const disc = ellipse2(x + glance * 0.6, y - 0.08, 0.27, 0.27);
      facePoly(head, iris, rings, clipBy(disc, (p) => y + 0.02 - p[1]), L.iris);
      facePoly(head, pupil, rings, clipBy(ellipse2(x + glance * 0.6, y - 0.1, 0.12, 0.12), (p) => y + 0.02 - p[1]), L.pupil);
      const o: EyeOutline = { rx: 0.46, up: 0.16, down: 0.16 };
      const arc: P2[] = [];
      for (let a = Math.PI - 0.15; a >= 0.05; a -= 0.3) arc.push(round(o, a, 0));
      faceStroke(head, OUTLINE, rings, [...arc, [x + s * 0.58, y + 0.12]], 0.11, L.line);
      faceStroke(head, OUTLINE, rings, [[x + s * 0.3, y - 0.3], [x + s * 0.42, y - 0.4]], 0.06, L.line);
      return true;
    }
    case "square": {
      // A rounded square, the iris a little low and to one side, one lash up from its outer top corner.
      const o: EyeOutline = { rx: 0.42, up: 0.4, down: 0.4, sq: 5 };
      whiteEye(o, glance, -0.05, 0.25, 0.29);
      lash(o, 0.65, 0.16, 0.06);
      return true;
    }
    case "almond": {
      // Tipped up at the outer corner, two short lashes off its top there, and eyeliner under it.
      const o: EyeOutline = { rx: 0.43, up: 0.4, down: 0.36, tilt: 0.22 };
      whiteEye(o, glance, -0.02, 0.27, 0.3);
      lash(o, 0.75, 0.13, 0.05);
      lash(o, 0.4, 0.15, 0.07);
      under(o);
      return true;
    }
    case "doe": {
      // Round over a flatter bottom, mostly iris, lashes off its outer side, and eyeliner under it.
      const o: EyeOutline = { rx: 0.4, up: 0.5, down: 0.46, sq: 2.4, flat: 0.25 };
      whiteEye(o, glance * 0.7, -0.02, 0.31, 0.4);
      lash(o, 0.5, 0.16, 0.05);
      lash(o, 0.1, 0.15, 0.03);
      under(o);
      return true;
    }
    case "arched": {
      // A tall arch over a flat bottom, the iris low in it, two lashes off the top of the arch's outer slope.
      const o: EyeOutline = { rx: 0.38, up: 0.62, down: 0.3, sq: 2.2 };
      whiteEye(o, glance, -0.06, 0.27, 0.32);
      lash(o, 1.1, 0.15, 0.04);
      lash(o, 0.7, 0.17, 0.07);
      return true;
    }
    case "googly": {
      // A round white with a small pupil of the eye's colour loose in it, one lash on top. The pupil is a part of
      // its own, rolled about the white as the head moves (see rollGooglies).
      const o: EyeOutline = { rx: 0.4, up: 0.43, down: 0.43 };
      const white = eyeOutline(o, x, y, s);
      facePoly(head, OUTLINE, rings, eyeOutline(o, x, y, s, 0.07), L.rim);
      facePoly(head, EYE_WHITE, rings, white, L.white);
      const r = 0.14;
      const pupilPart = new Part(head.joint);
      facePoly(pupilPart, iris === DARK_IRIS ? OUTLINE : iris, rings, ellipse2(x, y, r, r), L.iris);
      extraParts.push(pupilPart);
      googlies.push({ part: pupilPart, rings, cx: x, cy: y, rx: o.rx - r - 0.03, ry: o.down - r - 0.03, du: 0, dv: 0, drawn: null, at: new THREE.Vector3(), vel: new THREE.Vector3(), eye: new THREE.Vector3(), placed: false });
      lash(o, Math.PI / 2 - 0.2, 0.16, 0.05);
      return true;
    }
  }
  return false;
}
/**
 * A brow's shape, from its inner end (u = 0) to its outer (u = 1): how much higher its outer end is than its inner
 * (`rise`, negative lower), how far its middle bows up (`arch`), its half-thickness (`th`), what share of that is
 * left at the outer end (`taper`), how much longer than the usual it is at each end (`len`), how far below the
 * usual it sits (`drop`), and whether its inner end runs on to meet the other brow (`join`).
 */
interface BrowShape {
  rise: number;
  arch: number;
  th: number;
  taper?: number;
  len?: number;
  drop?: number;
  join?: boolean;
}
const BROW_SHAPES: Record<string, BrowShape> = {
  natural: { rise: -0.14, arch: 0, th: 0.16 },
  arched: { rise: -0.12, arch: 0.17, th: 0.12, taper: 0.55 },
  thick: { rise: -0.1, arch: 0.02, th: 0.24, len: 0.08 },
  thin: { rise: -0.08, arch: 0.07, th: 0.075, taper: 0.7 },
  angry: { rise: 0.43, arch: 0, th: 0.19, drop: 0.2 },
  worried: { rise: -0.55, arch: 0.08, th: 0.14, drop: 0.02 },
  bushy: { rise: -0.22, arch: 0.16, th: 0.32, len: 0.16, taper: 1.15 },
  unibrow: { rise: -0.1, arch: 0.04, th: 0.17, join: true },
};
export function lowEyes(head: Part, hair: string, kind: string, asleep: boolean, rings: readonly Ring[], bald = false, iris?: string, skin = "#f1c9a5", browKind = "natural", patch?: "right" | "left") {
  const y = 3.05;
  // A patch over one eye (the right is s = -1), the other eye as chosen.
  const patched = patch === "right" ? -1 : patch === "left" ? 1 : 0;
  if (patched) lowEyePatch(head, rings, patched, bald);
  const fierce = kind === "fierce";
  for (const s of [-1, 1]) {
    const x = s * (kind === "beady" ? 1.05 : 1.15);
    const glint = (gx: number, gy: number, r: number) => head.inlay("#ffffff", inlayPoints(rings, gx, gy, r, r, 0.1));
    // Round and big eyes are all one colour (the chosen eye colour, else the dark of the outline) with glints.
    const fill = iris ? tone(iris, -0.06) : OUTLINE;
    if (s === patched) {
      // Under the patch.
    } else if (asleep) {
      // Shut: a lid line, sagging a little in the middle.
      head.inlay(OUTLINE, inlayPoints(rings, x, y - 0.1, 0.5, 0.09, 0.07, (px, py) => py + 0.16 * ((px - x) / 0.5) ** 2));
    } else if (sheetEye(head, rings, kind, s, x, y, iris ?? DARK_IRIS, skin)) {
      // One of the cartoon eyes (see sheetEye).
    } else if (fierce && iris) {
      // A fierce eye with a colour: the colour round a dark pupil, cut level with the brow.
      const [rx, ry] = EYE_SIZE.fierce;
      colouredEye(head, rings, x, y, rx, ry, iris, (px: number, py: number) => Math.min(py, y + 0.3 + (s * px - 1.15) * 0.55));
    } else if (kind === "big") {
      head.inlay(fill, inlayPoints(rings, x, y + 0.05, 0.55, 0.8, 0.07));
      glint(x + 0.18, y + 0.35, 0.21);
      glint(x - 0.15, y - 0.27, 0.1);
    } else if (kind === "beady") {
      head.inlay(OUTLINE, inlayPoints(rings, x, y, 0.3, 0.3, 0.07));
    } else {
      // Round and fierce eyes. A fierce one is cut level with its brow, low at the inner corner.
      const clip = fierce ? (px: number, py: number) => Math.min(py, y + 0.3 + (s * px - 1.15) * 0.55) : undefined;
      head.inlay(fill, inlayPoints(rings, x, y, 0.42, 0.62, 0.07, clip));
      glint(x + 0.12, y + (fierce ? 0.1 : 0.22), 0.16);
    }
    // The brow, in its shape (natural over fierce eyes is the angry one), laid on the face in short pieces
    // along it so it can bow and taper, over a dark band a little larger all round: its outline, even on every
    // side (an outline shell shows only on the side turned from the viewer, a bar at one end and nothing over
    // the top).
    if (browKind === "none") continue;
    const b = browKind === "natural" && fierce ? BROW_SHAPES.angry : BROW_SHAPES[browKind] ?? BROW_SHAPES.natural;
    const half = 0.575 + (b.len ?? 0);
    const inner = b.join ? 0.02 : 1.2 - half;
    const outer = 1.2 + half;
    const by = y + (kind === "big" ? 1.02 : 0.9) - (b.drop ?? 0);
    const brow = (color: string, grow: number, lift: number) => {
      const n = b.join ? 12 : 8;
      // Along it from a little past its inner end to a little past its outer (by `grow`): where it is and how thick.
      const at = (i: number) => {
        const u = (i / n) * (1 + (2 * grow) / (outer - inner)) - grow / (outer - inner);
        const along = Math.min(1, Math.max(0, u));
        const px = s * (inner + u * (outer - inner));
        const py = by + b.rise * (along - 0.5) + b.arch * (1 - (2 * along - 1) ** 2);
        return { px, py, th: b.th * (1 - (1 - (b.taper ?? 1)) * along) + grow };
      };
      for (let i = 0; i < n; i++) {
        const pts: Pt[] = [];
        for (const { px, py, th } of [at(i), at(i + 1)]) {
          for (const dy of [-th, 0, th]) {
            const z = faceZ(rings, px, py + dy);
            pts.push([px, py + dy, z + lift]);
            if (dy !== 0) pts.push([px, py + dy, z - 0.3]);
          }
        }
        head.inlay(color, pts);
      }
    };
    brow(OUTLINE, 0.09, 0.06);
    brow(hair, 0, 0.14);
  }
}
/** The eye patch's cloth and its strap. */
const PATCH = "#1f1a1c";
const PATCH_STRAP = "#3a2a22";
/**
 * A patch over the eye on side `s` (-1 the right), laid on the face like an eye (see inlayPoints) and a little
 * larger, and its strap: from the patch's outer edge round the side of the head above the ear to the back, and from
 * its inner edge up across the brow to the far temple and on round, a loop that sits over the hair where there is
 * some (see crownOf).
 */
function lowEyePatch(head: Part, rings: readonly Ring[], s: number, bald: boolean) {
  const [x, y] = [s * 1.15, 3.05];
  // Flat along the top, under the brow, and rounded below: a patch, not a big dark eye. A stitched rim round it.
  const top = y + 0.5;
  head.inlay(tone(PATCH, 0.22), inlayPoints(rings, x, y - 0.02, 0.8, 0.84, 0.13, (_px, py) => Math.min(py, top + 0.08)));
  head.inlay(PATCH, inlayPoints(rings, x, y - 0.02, 0.7, 0.74, 0.17, (_px, py) => Math.min(py, top)));
  const over = bald ? rings : crownOf(rings);
  // The strap's height going round the head: `a` is the angle from straight ahead toward the patched side. Low
  // at the patch, level round the back above the ear, and steeply up across the brow to clear the other eye.
  const heightAt = (a: number): number => {
    if (a >= 0.62) return 3.4 + 0.55 * Math.min(1, (a - 0.62) / (Math.PI - 0.62));
    if (a >= 0.1) return 3.45;
    if (a >= -0.55) return 3.45 + (1.05 * (0.1 - a)) / 0.65;
    return 4.5 - (0.55 * (a + 0.55)) / (0.55 - Math.PI);
  };
  const pts: Pt[] = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    // From just inside the patch, the long way round, back to just outside it.
    const a = 0.1 - ((2 * Math.PI - 0.52) * i) / steps;
    const turn = a < -Math.PI ? a + 2 * Math.PI : a;
    const h = heightAt(turn);
    const [px, pz] = surfaceAt(over, h, s * turn);
    pts.push([px + Math.sin(s * turn) * 0.08, h, pz + Math.cos(s * turn) * 0.08]);
  }
  // Each piece a round band laid over the head with no outline of its own, as the patch is: an outlined strap
  // came out as a string of beads, each piece edged in black.
  const r = 0.11;
  const along = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [new THREE.Vector3(...pts[i]), new THREE.Vector3(...pts[i + 1])];
    along.subVectors(b, a).normalize();
    side.set(0, 1, 0).cross(along).normalize();
    up.crossVectors(along, side);
    const band: Pt[] = [];
    // A little past each end, so neighbouring pieces overlap round the bends.
    for (const [end, out] of [[a, -0.04], [b, 0.04]] as const) {
      for (let k = 0; k < 6; k++) {
        const t = (k / 6) * Math.PI * 2;
        const p = end.clone().addScaledVector(along, out).addScaledVector(side, Math.cos(t) * r).addScaledVector(up, Math.sin(t) * r);
        band.push([p.x, p.y, p.z]);
      }
    }
    head.inlay(PATCH_STRAP, band);
  }
}
