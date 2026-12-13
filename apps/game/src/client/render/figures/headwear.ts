// What goes on the head: helms, hoods, hats, the worn hats and helmets.

import type { Look } from "../looks";
import { spot, strut } from "./beastKit";
import { drawHat, spike } from "./draw";
import { faceZ } from "./facial";
import { Pt, Ring, sym } from "./geometry";
import { HEAD_RINGS, OVER_HAIR, cheekGuards, facet, fitted, grown, headDelta, headRings, ringAt } from "./head";
import { DIVE_BRASS, DIVE_IRON, GEAR, HALF_PI, OUTLINE, Rot, tone } from "./palette";
import { Part } from "./part";
import { chosen, face } from "./state";
import { onRing } from "./trim";

/** A steel dome with a brow band, cheek guards and a crest: the paladin's helm, or (with a nasal) a diving helm. */
function lowHelm(head: Part, c: string, band: string, crest: string, nasal = false) {
  const dome = fitted(OVER_HAIR);
  head.loft(c, dome, 10);
  head.loft(band, fitted([[3.85, 3.84, 3.54], [4.45, 3.82, 3.52, -0.02]]), 10);
  cheekGuards(head, c);
  head.shape(crest, sym([[0.42, 7.2, 2.2], [0.42, 8.7, 1.2], [0.42, 9.1, -0.6], [0.42, 8.3, -2.7], [0.42, 7, -2.6]]));
  if (nasal) {
    const f = facet(dome, 10, 3.9, 0, 0.25);
    head.shape(c, sym([[0.38, 3.95, f.z], [0.3, 2.35, f.z + 0.45], [0, 2.2, f.z + 0.6], [0, 3.95, f.z + 0.2]]));
  }
}
/**
 * A hood, low-poly: a cloth shell round the head, from an oval opening that frames the face, swelling over
 * the ears and crown and tapering to a soft point down the back; dark inside round the face. `trim` bands the
 * opening (a worn hood). Its mantle over the shoulders is drawn on the body (see lowMantle).
 *
 * The shell is a loft run front to back and laid on its side (turned so the loft's +y runs back, -z): each
 * ring's rx is its half-width, its rz its half-height and its dz how far up its middle is from `mid`. The
 * opening reaches from the brow to just under the chin of a head of these rings.
 */
function lowHood(head: Part, c: string, rings: readonly Ring[], trim?: string) {
  const side: Rot = [-HALF_PI, 0, 0];
  const chin = Math.min(0.6, rings[0][0] + 0.1);
  const brow = 5.3;
  const mid = (brow + chin) / 2;
  const half = (brow - chin) / 2;
  // As much wider as the face is anywhere from the chin to the brow than a round one (a square or pear jaw),
  // so it is framed by the opening, not pushed through the sides; the crown follows a narrower top in.
  let wide = 0;
  for (let y = chin; y <= brow; y += 0.25) wide = Math.max(wide, ringAt(rings, y).rx - ringAt(HEAD_RINGS.round, y).rx);
  const crown = Math.min(0, ringAt(rings, 4.9).rx - ringAt(HEAD_RINGS.round, 4.9).rx);
  // The opening stands out past the hair at the brow, so the face sits back inside the hood.
  const shell: Ring[] = [
    [-3.3, 2.85 + wide, half, 0],
    [-2.4, 3.65 + wide, half + 1, 0.45],
    [-0.5, 4.05 + wide, 3.75, 3.5 - mid],
    [1.5, 3.85 + (wide + crown) / 2, 3.55 + crown, 3.6 - mid],
    [3, 2.75 + crown, 2.75 + crown, 3.9 - mid],
    [4, 1.2, 1.2, 4.15 - mid],
    [4.5, 0.15, 0.15, 4.05 - mid],
  ];
  // Drawn up to a peak over the brow: the opening itself rises to a point, a pointed arch round the face, and
  // the point carries back over the crown, easing off toward the back of the head.
  const apex = [0.9, 0.72, 0.38, 0.12, 0, 0, 0];
  head.shell(c, shell, 12, { open: "start", apex }, 0, mid, 0, side);
  // The lining round the face, in shadow.
  const lining: Ring[] = shell.slice(0, 3).map(([y, rx, rz, dz = 0]) => [y + 0.05, rx - 0.14, rz - 0.14, dz]);
  head.shell(tone(c, -0.32), lining, 12, { open: "both", inward: true, apex }, 0, mid, 0, side);
  // Its rim round the face, following the arch: a band of the trim (a worn hood's, or a look's own hood trim), or
  // else a thin line of outline ink, so the edge of the opening is drawn as every other edge is.
  // It is a slanted frame, narrower at its front edge than behind, so it faces the viewer and reads as a rim.
  const rim = (c: string, by: number) =>
    head.shell(c, [[-3.42, 2.66 + wide, half - 0.2, 0], [-3.2, 2.95 + wide + by, half + 0.1 + by, 0]], 12, { open: "both", apex: [0.95, 0.88] }, 0, mid, 0, side);
  rim(trim ?? OUTLINE, trim ? 0.12 : 0);
}
/**
 * The Lighthouse Paladin's Lantern Helm, low-poly: a steel dome banded in brass, cheek guards, and on top a little
 * lantern burning, its brass posts round the light and a peaked cap over it in `cap`. Worn, it lights the dark
 * (wearsLanternHelm).
 */
export function lowLanternHelm(head: Part, cap: string) {
  const c = "#aeb6c2";
  const dome = fitted(OVER_HAIR);
  const band = fitted([[3.85, 3.84, 3.54], [4.45, 3.82, 3.52, -0.02]]);
  head.loft(c, dome, 10);
  // The brow band a twist of brass rope: a rounded roll, its strands slanting round the head.
  const roll = fitted([[3.8, 3.84, 3.54], [3.98, 4.04, 3.74], [4.15, 4.12, 3.82, -0.01], [4.32, 4.04, 3.74, -0.02], [4.5, 3.82, 3.52, -0.02]]);
  head.loft(GEAR.gold, roll, 14);
  const b = ringAt(roll, 4.15);
  const strands = 30;
  for (let i = 0; i < strands; i++) {
    const t = (i / strands) * Math.PI * 2;
    head.box(tone(GEAR.gold, -0.22), 0.09, 0.66, 0.08, Math.sin(t) * (b.rx + 0.02), 4.15, Math.cos(t) * (b.rz + 0.02) + b.dz, [0, t, 0.7]);
  }
  // A brass comb from the brow up over the crown and down the back, under the lantern: a hull of its edge, the
  // inside lost in the dome.
  const comb: Pt[] = [];
  for (const [y, out] of [[4.6, 0.2], [5.6, 0.42], [6.7, 0.55], [7.4, 0.6]] as const) {
    const r = ringAt(dome, y);
    comb.push([0.24, y, r.dz + r.rz + out], [0.24, y, r.dz - r.rz - out]);
  }
  const top = ringAt(dome, 7.75);
  comb.push([0.24, 8.35, top.dz + 0.9], [0.24, 8.35, top.dz - 0.9]);
  head.shape(GEAR.gold, sym(comb));
  // A short peak over the brow, angled a little down, following the curve of the band.
  const f = ringAt(band, 3.85);
  const peak: Pt[] = [];
  // Short: the camera looks down on heroes, and a longer one hides their eyes.
  for (const [x, out] of [[0, 0.8], [1.6, 0.58], [2.9, 0.2]] as const) {
    const z = f.dz + f.rz * Math.sqrt(Math.max(0, 1 - (x / f.rx) ** 2));
    peak.push([x, 3.9, z - 0.1], [x, 3.7, z - 0.1], [x, 3.84 - out * 0.15, z + out], [x, 3.68 - out * 0.15, z + out]);
  }
  head.shape(c, sym(peak));
  cheekGuards(head, c);
  // Brass rivets on each cheek guard, and the same line of them carried on up each side of the dome over the
  // band, as far apart and in line with them.
  const rivetZ = 0.35;
  const rivetGap = 1.1;
  for (const s of [-1, 1]) {
    for (const y of [2.45, 2.45 + rivetGap]) head.ball(GEAR.gold, 0.19, s * (ringAt(headRings(), y).rx + 0.66), y, rivetZ, 0);
    for (let y = 4.75; y < 7.3; y += rivetGap) {
      const r = ringAt(dome, y);
      const across = r.rx * Math.sqrt(Math.max(0, 1 - ((rivetZ - r.dz) / r.rz) ** 2));
      head.ball(GEAR.gold, 0.19, s * (across + 0.04), y, rivetZ, 0);
    }
  }
  const d = headDelta(7.6);
  const z = d.dz - 0.1;
  head.cyl(GEAR.gold, 1.15, 1.35, 0.5, 0, 7.95, z, 8);
  head.glowBox("#ffd27a", 1.3, 1.5, 1.3, 0, 8.95, z);
  for (const [x, k] of [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]]) head.box(GEAR.gold, 0.26, 1.7, 0.26, x, 8.95, z + k);
  head.cyl(GEAR.gold, 1.2, 1.2, 0.3, 0, 9.85, z, 8);
  head.cone(cap, 1.2, 1.1, 0, 10.5, z, 8);
  head.ball(GEAR.gold, 0.25, 0, 11.15, z, 0);
}
/** The headgear a class, townsperson or enemy has by default, rounded to go with low-poly heads. */
export function lowHat(head: Part, look: Look) {
  const rings = HEAD_RINGS[(chosen ?? face)?.headShape ?? "round"] ?? HEAD_RINGS.round;
  switch (look.hat) {
    case "helm":
      lowHelm(head, "#aeb6c2", tone("#aeb6c2", 0.07), look.accent);
      return;
    case "lamphelm":
      lowLanternHelm(head, look.accent);
      return;
    case "coral": {
      // A band of kelp round the brow, and on it a crown of branching coral, taller at the front, with a little
      // shell at its middle.
      const c = look.hatColor ?? look.accent;
      const kelp = "#3d6b2e";
      head.loft(kelp, fitted([[3.95, 3.84, 3.54], [4.65, 3.88, 3.58, -0.03]]), 10);
      const d = headDelta(4.6);
      for (let i = 0; i < 7; i++) {
        const a = ((i - 3) / 3) * 1.9;
        const tall = 1 - Math.abs(i - 3) * 0.12;
        const base: Pt = [Math.sin(a) * (3.75 + d.rx), 4.55, Math.cos(a) * (3.5 + d.rz) + d.dz];
        const tip: Pt = [base[0] * 1.18, 4.55 + 3.3 * tall, base[2] * 1.18];
        const col = i % 2 ? c : tone(c, 0.1);
        strut(head, col, base, tip, 0.42, 0.22);
        head.ball(tone(col, 0.15), 0.26, ...tip, 0);
        // Two side branches off each, forking up and away to either side, each with a knobbed end.
        for (const [at, side, up] of [[0.35, 1, 1.5], [0.6, -1, 1.2]] as const) {
          const mid: Pt = [base[0] + (tip[0] - base[0]) * at, base[1] + (tip[1] - base[1]) * at, base[2] + (tip[2] - base[2]) * at];
          const end: Pt = [mid[0] + Math.cos(a) * 0.95 * side, mid[1] + up, mid[2] - Math.sin(a) * 0.95 * side];
          strut(head, col, mid, end, 0.22, 0.14);
          head.ball(tone(col, 0.15), 0.18, ...end, 0);
        }
      }
      head.ball("#f0dcc8", 0.45, 0, 4.4, 3.75 + d.rz + d.dz, 0, [1, 0.8, 0.5]);
      return;
    }
    case "wizard": {
      // A wide brim just over the brows, a band, and a tall crown that bends back to its tip. A hat of its own
      // colour (a witch's) is that colour brim and all; otherwise the crown is the robe's and the brim the trim's.
      const c = look.hatColor ?? look.body;
      head.loft(look.hatColor ? tone(c, 0.04) : look.accent, fitted([[4.3, 5.3, 5.05, -0.05], [4.68, 5.3, 5.05, -0.05]]), 14);
      head.loft(c, fitted([[4.5, 3.82, 3.52, -0.05], [6.2, 3.22, 2.97, -0.15], [7.8, 2.25, 2.05, -0.4], [9.3, 1.3, 1.2, -0.85], [10.5, 0.55, 0.55, -1.5], [11.1, 0.1, 0.1, -1.95]]), 10);
      head.loft(tone(c, -0.08), fitted([[4.65, 3.86, 3.56, -0.05], [5.3, 3.72, 3.44, -0.08]]), 10);
      const f = facet(fitted(OVER_HAIR), 10, 5, 0, 0.3);
      head.shape(look.accent, sym([[0, 5.55, f.z], [0.5, 5, f.z], [0, 4.45, f.z], [0, 5, f.z + 0.25]]));
      return;
    }
    case "hood":
      lowHood(head, look.hatColor ?? look.body, rings, look.hoodTrim);
      return;
    case "leaves": {
      // A wreath: a band of twigs, leaves round it, and a berry.
      head.loft(tone(look.accent, -0.3), fitted([[4.4, 3.8, 3.5], [4.85, 3.8, 3.5]]), 10);
      const d = headDelta(4.85);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        head.ball(i % 2 ? look.accent : tone(look.accent, -0.1), 0.95, Math.sin(a) * (3.85 + d.rx), 4.85 + (i % 2) * 0.3, Math.cos(a) * (3.55 + d.rz) + d.dz, 0, [1.25, 0.5, 1.25]);
      }
      head.ball("#c8433d", 0.55, 1.5 + d.rx * 0.4, 5.35, 3.3 + d.rz + d.dz, 1);
      return;
    }
    case "feather": {
      // A soft cap pushed back, a band, and a long feather sweeping up behind.
      const c = look.body;
      head.loft(c, fitted([[4.2, 3.84, 3.54], [5.2, 3.9, 3.6, -0.15], [6.3, 3.35, 3.1, -0.4], [7, 2.15, 2.05, -0.65], [7.35, 0.6, 0.6, -0.8]]), 10);
      head.loft(tone(c, -0.08), fitted([[4.12, 3.9, 3.6], [4.6, 3.92, 3.62]]), 10);
      head.shape(look.accent, [[-2.3, 5.6, -1.6], [-2.75, 5.6, -1.8], [-3.2, 8.4, -2.9], [-3.55, 9.6, -3.6], [-3.8, 10.6, -4.5], [-3.0, 8.6, -2.5], [-2.9, 7.4, -2.1]]);
      return;
    }
    case "tricorn": {
      // A low round crown, and round it a broad brim cocked up into three walls that meet in three points: one
      // over the brow and one behind each ear. Each wall bows out where it passes the crown, rises highest there,
      // and leans out a little; a gold braid runs along its top edge.
      const c = look.hatColor ?? look.body;
      const d = headDelta(4.6);
      const rx = (r: number) => r + d.rx;
      const rz = (r: number) => r + d.rz;
      head.loft(c, fitted([[4.2, 3.86, 3.56], [5.5, 3.78, 3.48, -0.05], [6.5, 3.2, 2.95, -0.1], [7.05, 2, 1.85, -0.1], [7.25, 0.4, 0.4, -0.1]]), 10);
      // Where the walls stand, going round from the front point: a point, the middle of a wall, the next point...
      const foot: { a: number; r: number; y: number; top: number }[] = [];
      for (let i = 0; i < 6; i++) {
        const point = i % 2 === 0;
        foot.push({ a: (i / 6) * Math.PI * 2, r: point ? 6.1 : 4.35, y: point ? 4.75 : 4.35, top: point ? 5.15 : 6.75 });
      }
      const at = (f: (typeof foot)[number], k: number, y: number, out = 1): Pt => [Math.sin(f.a) * rx(f.r) * k * out, y, Math.cos(f.a) * rz(f.r) * k * out + d.dz];
      for (let i = 0; i < 6; i++) {
        const f = foot[i];
        const g = foot[(i + 1) % 6];
        const pts: Pt[] = [];
        for (const k of [1, 0.9]) pts.push(at(f, k, f.y), at(g, k, g.y), at(f, k, f.top, 1.05), at(g, k, g.top, 1.05));
        head.shape(c, pts);
        strut(head, GEAR.gold, at(f, 0.97, f.top + 0.05, 1.05), at(g, 0.97, g.top + 0.05, 1.05), 0.17);
      }
      // A cockade of the sash's red on the left wall.
      const w = foot[1];
      head.ball(look.accent, 0.62, ...at(w, 1.06, 5.7, 1.03), 0, [1, 1, 0.45]);
      head.ball(GEAR.gold, 0.25, ...at(w, 1.13, 5.7, 1.03), 0);
      return;
    }
    case "circlet": {
      const band = fitted([[4.3, 3.66, 3.36], [4.75, 3.66, 3.36]]);
      head.loft(look.accent, band, 10);
      const f = facet(band, 10, 4.5, 0, 0.2);
      head.glowBall("#7fe3ff", 0.55, 0, 4.6, f.z);
      return;
    }
    case "brim": {
      // A round crown on a wide brim, the hair showing under it.
      const c = look.hatColor ?? look.body;
      head.loft(c, fitted([[4.9, 5.5, 5.3, -0.05], [5.25, 5.5, 5.3, -0.05]]), 14);
      head.loft(c, fitted([[5, 3.62, 3.35, -0.05], [6.6, 3.35, 3.1, -0.1], [7.9, 3.05, 2.82, -0.12], [8.3, 2.4, 2.25, -0.12], [8.45, 0.5, 0.5, -0.12]]), 10);
      head.loft(look.accent, fitted([[5.25, 3.7, 3.42, -0.05], [5.9, 3.62, 3.36, -0.07]]), 10);
      return;
    }
    case "turban": {
      const c = look.hatColor ?? look.accent;
      head.loft(c, fitted([[4, 3.8, 3.5], [5, 4.18, 3.88, -0.1], [6.4, 3.92, 3.62, -0.15], [7.4, 2.8, 2.6, -0.15], [7.95, 1, 1, -0.1]]), 10);
      head.loft(tone(c, -0.08), fitted([[5.6, 4.15, 3.85, -0.12], [6.05, 4.05, 3.75, -0.14]]), 10);
      head.ball(c, 1.15, 0.6, 7.95, -0.3, 1);
      const f = facet(fitted([[5, 4.18, 3.88, -0.1], [6.4, 3.92, 3.62, -0.15]]), 10, 5.5, 0, 0.2);
      head.ball(look.accent, 0.55, 0, 5.5, f.z, 0);
      return;
    }
    case "watchcap": {
      // A fisherman's knit cap: snug over the hair and standing a little proud of the crown, its foot turned up
      // into a thick cuff round the brow.
      const c = look.hatColor ?? look.accent;
      head.loft(c, fitted([[4.6, 3.86, 3.56, -0.05], [5.6, 3.8, 3.52, -0.06], [6.8, 3.3, 3.05, -0.1], [7.7, 2.5, 2.3, -0.12], [8.2, 1.3, 1.2, -0.12], [8.35, 0.3, 0.3, -0.12]]), 10);
      head.loft(tone(c, -0.08), fitted([[3.85, 4.02, 3.72, -0.02], [4.3, 4.14, 3.84, -0.03], [5.25, 4.1, 3.8, -0.05], [5.6, 3.92, 3.62, -0.06]]), 10);
      return;
    }
    case "kerchief": {
      // Tied close over the hair, knotted at the back with two tails.
      const c = look.hatColor ?? look.accent;
      head.loft(c, fitted(grown(OVER_HAIR, -0.05)), 10);
      if (look.knotSide) {
        // Knotted on the left side, above the ear, its two tails hanging down past the jaw.
        const d = headDelta(4.4);
        const x = 3.85 + d.rx;
        const z = d.dz - 0.7;
        head.ball(tone(c, -0.08), 0.65, x + 0.1, 4.45, z, 1);
        head.shape(c, [[x + 0.1, 4.4, z - 0.1], [x + 0.35, 4.3, z - 0.45], [x + 0.75, 2.2, z - 0.9], [x + 0.6, 2.0, z - 0.35], [x + 0.45, 2.3, z - 0.6]]);
        head.shape(tone(c, -0.08), [[x + 0.1, 4.4, z + 0.15], [x + 0.35, 4.3, z + 0.45], [x + 0.55, 2.7, z + 0.25], [x + 0.45, 2.85, z + 0.75]]);
        return;
      }
      // The knot and its tails stay on the back of the head, however deep it is.
      const d = headDelta(4.9);
      const back = d.dz - d.rz;
      head.ball(tone(c, -0.08), 0.7, 0, 4.9, -3.55 + back, 1);
      head.shape(c, [[0.15, 4.9, -3.5 + back], [0.65, 4.9, -3.65 + back], [1.45, 2.9, -3.75 + back], [1.95, 3.05, -3.75 + back], [1.7, 2.6, -3.85 + back]]);
      head.shape(tone(c, -0.08), [[-0.15, 4.9, -3.5 + back], [-0.6, 4.9, -3.65 + back], [-0.95, 3.3, -3.75 + back], [-1.4, 3.4, -3.75 + back]]);
      return;
    }
    case "greathelm": {
      // A great helm over the whole head, its front pushed out over the nose, a slit for the eyes, breaths
      // below, and a crest.
      const c = look.hatColor ?? "#8b95a5";
      // Down past the chin of a long face or a pointed one.
      const low = Math.min(0, headRings()[0][0] - 0.35);
      // Its front out over the nose, and deep enough behind to close over the hair at the nape.
      const helm = fitted([[0.1 + low, 2.9, 2.95, 0.3], [1.4, 3.5, 3.35, 0.3], [3.2, 3.6, 3.4, 0.12], [5.4, 3.7, 3.45, -0.06], [6.7, 2.95, 2.75, -0.1], [7.4, 1.65, 1.55, -0.1], [7.7, 0.35, 0.35, -0.1]]);
      head.loft(c, helm, 10);
      head.loft(tone(c, -0.1), fitted([[low, 3.0, 3.05, 0.3], [0.5 + low, 3.2, 3.2, 0.3]]), 10);
      for (const k of [-1, 0, 1]) {
        const f = facet(helm, 10, 3.3, k, 0.02);
        head.box(OUTLINE, 2.1, 0.5, 0.3, f.x, 3.3, f.z, [0, f.turn, 0]);
      }
      const f = facet(helm, 10, 2, 0, 0.02);
      for (const x of [-0.5, 0, 0.5]) head.box(OUTLINE, 0.22, 1.1, 0.3, x, 2, f.z);
      head.shape(look.accent, sym([[0.42, 7.2, 2.0], [0.42, 8.3, 0.9], [0.42, 8.5, -0.8], [0.42, 7.8, -2.6], [0.42, 6.9, -2.5]]));
      // A look with spikes has a row of them down the crest's sides and one at each cheek.
      if (look.spikes) {
        for (const s of [-1, 1]) {
          for (const [y, z] of [[6.6, 1.4], [7.1, -0.2], [6.7, -1.9]] as const) spike(head, look.spikes, [s * 1.5, y, z], [s * 0.7, 1, 0], 1.0, 0.25);
          spike(head, look.spikes, [s * 3.1, 2.4, 1.2], [s, 0.1, 0.5], 1.0, 0.25);
        }
      }
      return;
    }
    case "diver": {
      const c = look.hatColor ?? "#c2893a";
      lowDiverHelm(head, c, tone(c, -0.2));
      return;
    }
    case "horns": {
      head.loft(look.accent, fitted([[4.3, 3.74, 3.44], [4.8, 3.74, 3.44]]), 10);
      for (const s of [-1, 1]) {
        // Each horn curls out and up from the band.
        head.loft(look.accent, [[0, 0.85, 0.85], [1.2, 0.7, 0.7, 0.25], [2.3, 0.45, 0.45, 0.8], [3.1, 0.12, 0.12, 1.5]], 6, s * (3.2 + headDelta(5.2).rx), 5.2, 0, [0, 0, -s * 0.7]);
      }
      return;
    }
  }
}
/**
 * A deep-sea diver's helmet, low-poly: a round bowl over the whole head on a collar round the neck, bolted at
 * its foot, a clear round window in front (an opening, so the face shows through), a smaller one of glass on
 * each side, and a valve on top, in `c` trimmed with `dark`. The Warden's own is brass; the Diving Helm worn as
 * armor is iron trimmed in brass. The bowl is a loft run front to back and laid on its side (as the hood is):
 * its first ring is the window, and each ring's rx is its half-width, rz its half-height and dz how far up its
 * middle is from `mid`.
 */
function lowDiverHelm(head: Part, c: string, dark: string) {
  const d = headDelta(4);
  const w = (r: number) => r + d.rx;
  const mid = 4;
  const portY = 3;
  const side: Rot = [-HALF_PI, 0, 0];
  // Round as a ball, front to back, but for the window cut flat across its front.
  const bowl: Ring[] = [[-3.75, 2.05, 2.05, portY - mid]];
  for (const y of [-3.55, -3.1, -2.6, -1.8, -0.8, 0.3, 1.4, 2.4, 3.2, 3.8, 4.15, 4.3]) {
    const k = Math.sqrt(Math.max(0, 1 - (y / 4.35) ** 2));
    bowl.push([y, Math.max(0.3, w(4.05) * k), Math.max(0.3, 4.15 * k), (portY - mid) * Math.min(1, Math.max(0, (-y - 1.8) / 1.95))]);
  }
  head.shell(c, bowl, 16, { open: "start" }, 0, mid, d.dz, side);
  // Its lining, in shadow, round the window.
  head.shell(tone(c, -0.45), bowl.slice(0, 3).map(([y, rx, rz, dz = 0]) => [y + 0.05, rx - 0.14, rz - 0.14, dz] as Ring), 16, { open: "both", inward: true }, 0, mid, d.dz, side);
  // The window's rim, and a glint on the glass at its edge.
  head.ring(dark, 2.15, 0.34, 0, portY, 3.8 + d.dz);
  head.box("#e8f6f8", 0.2, 0.6, 0.08, -1.3, portY + 1.15, 3.78 + d.dz, [0, 0, 0.6]);
  // The collar round the neck that the bowl sits on, bolted round.
  head.loft(c, fitted([[-0.6, 3.15, 3.15, 0.1], [0.4, 3.45, 3.45, 0.1], [1, 3.2, 3.2, 0.1]]), 12);
  head.loft(dark, fitted([[-0.75, 3.3, 3.3, 0.1], [-0.2, 3.35, 3.35, 0.1]]), 12);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    head.ball(tone(c, 0.12), 0.2, Math.sin(a) * 3.42, -0.45, Math.cos(a) * 3.42 + 0.1, 0);
  }
  // A small window of glass on each side.
  for (const s of [-1, 1]) {
    const x = s * (w(4.05) + 0.05);
    const pts: Pt[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      for (const k of [-0.25, 0.06]) pts.push([x + s * k, 3.6 + Math.sin(a) * 0.75, Math.cos(a) * 0.75 + d.dz]);
    }
    head.shape("#2c5560", pts);
    head.ring(dark, 0.87, 0.26, x + s * 0.1, 3.6, d.dz, [0, s * HALF_PI, 0]);
  }
  // The air valve on top, and the hose coupling at the back.
  head.cyl(dark, 0.4, 0.55, 0.5, 0, mid + 4.1, d.dz, 8);
  head.cyl(c, 0.6, 0.6, 0.9, 0, 5, -4.05 + d.dz, 8, [HALF_PI, 0, 0]);
  head.cyl(dark, 0.75, 0.75, 0.3, 0, 5, -4.5 + d.dz, 8, [HALF_PI, 0, 0]);
}
/**
 * The Spyglass Visor, low-poly: a lookout's cap. Leather snug over the crown with a seam up the middle, a riveted
 * brass band round the brow and flaps down over the ears; goggles over the eyes on a strap round the back; and a
 * spyglass drawn out over one eye, in three lengths, held on an arm hinged at the temple. The far lens is alight
 * in `trim`.
 */
function lowSpyglassVisor(head: Part, trim: string) {
  const rings = headRings();
  const leather = "#7a4a2a";
  const stitch = "#5a3520";
  const brass = DIVE_BRASS;
  const bright = tone(DIVE_BRASS, 0.18);
  // The cap, snug over the hair, and a raised seam over the top from the brow to the nape.
  const cap = fitted([[3.95, 3.8, 3.5], [5.3, 3.77, 3.47, -0.05], [6.5, 3.14, 2.94, -0.1], [7.25, 1.98, 1.88, -0.1], [7.62, 0.6, 0.6, -0.1]]);
  head.loft(leather, cap, 12);
  const seam: Pt[] = [];
  for (const y of [4.6, 5.6, 6.5, 7.1, 7.5]) {
    const r = ringAt(cap, y);
    seam.unshift([0, y, r.dz + r.rz + 0.04]);
    seam.push([0, y, r.dz - r.rz - 0.04]);
  }
  seam.splice(seam.length / 2, 0, [0, 7.66, -0.1]);
  for (let i = 0; i + 1 < seam.length; i++) strut(head, stitch, seam[i], seam[i + 1], 0.2);
  // The brass band round the brow, studded with rivets.
  const band = fitted([[3.75, 3.98, 3.68], [4.55, 3.96, 3.66, -0.02]]);
  head.loft(brass, band, 12);
  for (let k = -5; k <= 6; k++) {
    if (k === 0) continue;
    const f = facet(band, 12, 4.15, k, 0.04);
    head.ball(bright, 0.14, f.x, 4.15, f.z);
  }
  // Flaps over the ears, a brass stud on each.
  const at = (y: number, out: number) => ringAt(rings, y).rx + out;
  for (const s of [-1, 1]) {
    head.shape(leather, [
      [s * at(4, 0.3), 4, 1.2], [s * at(4, 0.3), 4, -1.5], [s * at(4, 0.78), 4, 1.05], [s * at(4, 0.78), 4, -1.35],
      [s * at(1.5, 0.22), 1.5, 0.65], [s * at(1.5, 0.22), 1.5, -0.85], [s * at(1.5, 0.62), 1.5, 0.5], [s * at(1.5, 0.62), 1.5, -0.7],
    ]);
    head.ball(bright, 0.2, s * at(2.2, 0.68), 2.2, -0.1);
  }
  // The goggles: an eyecup over each eye on a strap round the head, a bridge between them over the nose.
  const eye = (s: number): Pt => [s * 1.15, 3.05, faceZ(rings, s * 1.15, 3.05)];
  const strapR = ringAt(rings, 3.05);
  const strap: Pt[] = [];
  for (let i = 0; i <= 8; i++) {
    const a = 0.95 + (i / 8) * (Math.PI * 2 - 1.9);
    strap.push([Math.sin(a) * (strapR.rx + 0.85), 3.05, strapR.dz + Math.cos(a) * (strapR.rz + 0.45)]);
  }
  for (let i = 0; i + 1 < strap.length; i++) strut(head, stitch, strap[i], strap[i + 1], 0.24);
  for (const s of [-1, 1]) strut(head, stitch, strap[s < 0 ? 0 : strap.length - 1], [eye(s)[0] + s * 0.55, 3.05, eye(s)[2] + 0.25], 0.24);
  for (const s of [-1, 1]) {
    const [x, y, z] = eye(s);
    head.cyl(brass, 0.66, 0.72, 0.5, x, y, z + 0.2, 10, [HALF_PI, 0, 0]);
    head.ring(bright, 0.62, 0.14, x, y, z + 0.47);
  }
  const [rx, ry, rz] = eye(1);
  head.cyl(GEAR.dark, 0.55, 0.55, 0.06, rx, ry, rz + 0.44, 10, [HALF_PI, 0, 0]);
  head.box("#e8f6f8", 0.14, 0.42, 0.06, rx - 0.22, ry + 0.16, rz + 0.48, [0, 0, 0.6]);
  strut(head, brass, [eye(-1)[0] + 0.6, 3.2, eye(-1)[2] + 0.3], [eye(1)[0] - 0.6, 3.2, eye(1)[2] + 0.3], 0.13);
  // The spyglass over the other eye, angled a little out: an eyepiece, a bright drawn length, a leather grip and
  // the brass barrel, rimmed at each joint, and the lens at its end.
  const [ex, ey, ez] = eye(-1);
  const out = -0.14;
  const along = (t: number, up = 0): Pt => [ex + Math.sin(out) * t, ey + up, ez + 0.2 + Math.cos(out) * t];
  strut(head, bright, along(0.2), along(1.3), 0.5, 0.5, 10);
  head.ring(GEAR.dark, 0.54, 0.1, ...along(1.3), [0, out, 0]);
  strut(head, leather, along(1.3), along(2.15), 0.62, 0.62, 10);
  head.ring(brass, 0.65, 0.12, ...along(1.45), [0, out, 0]);
  head.ring(brass, 0.65, 0.12, ...along(2.0), [0, out, 0]);
  strut(head, brass, along(2.15), along(2.95), 0.72, 0.82, 10);
  head.ring(bright, 0.82, 0.16, ...along(2.95), [0, out, 0]);
  head.glowBall(trim, 0.6, ...along(2.7));
  // Its arm, from a knurled wheel on the band at the temple to a clamp round the drawn length.
  const temple: Pt = [-(ringAt(band, 4.1).rx + 0.15), 4.1, 1.4];
  head.cyl(brass, 0.5, 0.5, 0.32, ...temple, 10, [0, 0, HALF_PI]);
  head.ball(bright, 0.2, temple[0] - 0.2, temple[1], temple[2]);
  strut(head, brass, temple, along(0.85, 0.55), 0.14);
  head.ring(brass, 0.54, 0.1, ...along(0.85), [0, out, 0]);
}
/** The hats worn in the helmet slot that are drawn by their ref (lowWornHat, blockyHat): no diving helm's bowl. */
export const WORN_HATS = new Set(["tricorn", "sun_hat", "bandana", "lookout_cap", "miners_lamp", "storm_crown", "keepers_cap", "souwester", "watch_cap", "feathered_cap", "beret"]);
/** Headgear worn as a hood (a mantle over the shoulders, see lowHood), by its ref: the hood's colour. */
export const HOODS: Record<string, string> = { hood: GEAR.leather, cowl: "#3a3644" };
/** Whether worn headgear is a hood (see HOODS; an icon of "hood" is one too). */
export const isHood = (helmet: { ref: string; icon: string }) => helmet.ref in HOODS || helmet.icon === "hood";
/**
 * A peaked cap: a crown wider at the top than its band, a line round the top of the band, a short shiny peak, and a
 * badge on the front (the Lookout's Cap's brass spyglass, or the Lightkeeper's Cap's lighthouse with its lamp lit).
 */
function peakedCap(head: Part, crownColor: string, bandColor: string, line: string, trim: string, badge: "spyglass" | "lighthouse") {
  const crown = fitted([[3.9, 3.86, 3.56], [4.9, 3.9, 3.6, -0.02], [6.0, 4.25, 4.0, 0.05], [6.55, 4.15, 3.9, 0], [6.8, 3.3, 3.05, -0.05], [6.9, 0.5, 0.5, -0.05]]);
  head.loft(crownColor, crown, 12);
  const band = fitted([[3.85, 3.96, 3.66], [4.7, 3.98, 3.68, -0.02]]);
  head.loft(bandColor, band, 12);
  head.loft(line, fitted([[4.7, 4.0, 3.7, -0.02], [4.86, 4.0, 3.7, -0.02]]), 12);
  brimPeak(head, GEAR.dark, band, 3.9);
  if (badge === "spyglass") {
    const f = facet(crown, 12, 5.4, 0, 0.12);
    spot(head, DIVE_BRASS, 0.62, 0.5, 0.2, 0, 5.4, f.z, [-0.25, 0, 0]);
    head.ball(trim, 0.2, 0, 5.4, f.z + 0.14, 0);
    return;
  }
  // A little gold lighthouse standing on the band, its lamp alight in the trim.
  const f = facet(band, 12, 4.3, 0, 0.1);
  head.box(GEAR.gold, 0.42, 0.9, 0.2, 0, 4.75, f.z + 0.05, [-0.1, 0, 0]);
  head.glowBall(trim, 0.24, 0, 5.4, f.z + 0.02);
  head.cone(GEAR.gold, 0.3, 0.35, 0, 5.75, f.z, 4);
}
/**
 * A short peak over the brow, angled a little down, following the curve of a band (rings round the head, its
 * lowest at `y`), as the Lantern Helm's: short, as the camera looks down on heroes and a longer one hides the eyes.
 */
function brimPeak(head: Part, c: string, band: readonly Ring[], y: number) {
  const f = ringAt(band, y);
  const peak: Pt[] = [];
  for (const [x, out] of [[0, 0.95], [1.6, 0.7], [2.9, 0.22]] as const) {
    const z = f.dz + f.rz * Math.sqrt(Math.max(0, 1 - (x / f.rx) ** 2));
    peak.push([x, y + 0.05, z - 0.1], [x, y - 0.15, z - 0.1], [x, y - 0.01 - out * 0.15, z + out], [x, y - 0.17 - out * 0.15, z + out]);
  }
  head.shape(c, sym(peak));
}
/** A hat worn in the helmet slot, rounded, by its ref (see WORN_HATS). False for a ref it does not draw. */
function lowWornHat(head: Part, ref: string, trim: string, look: Look): boolean {
  switch (ref) {
    case "tricorn":
      // Tricorn: black, edged in gold braid, with a cockade of the trim (the class tricorn's shape).
      lowHat(head, { ...look, hat: "tricorn", hatColor: "#25222c", accent: trim });
      return true;
    case "bandana": {
      // Bandana: red cloth tied close over the head, knotted at the back with two tails, spotted white, its hem
      // at the brow in the trim.
      const red = "#c23a30";
      lowHat(head, { ...look, hat: "kerchief", hatColor: red, knotSide: false });
      const cloth = fitted(grown(OVER_HAIR, -0.05));
      for (const [y, a] of [[4.5, 0.5], [4.6, -0.6], [5.5, 0], [5.6, 1.2], [5.4, -1.3], [6.4, 0.6], [6.5, -0.5], [4.7, 1.6], [4.8, -1.75], [6.2, 1.9], [6.3, -2.0], [7.0, 0]] as const) {
        head.ball("#f3ede0", 0.17, ...onRing(cloth, y, a, 0.04), 0, [1, 1, 0.6]);
      }
      head.loft(trim, fitted([[3.92, 3.76, 3.46], [4.15, 3.78, 3.48]]), 10);
      return true;
    }
    case "sun_hat": {
      // Straw Sun Hat: a wide brim of straw drooping a little at its edge, a ring of the weave across it, a round
      // crown and a band of the trim.
      const straw = "#e3c77e";
      head.loft(straw, fitted([[4.72, 5.95, 5.7, -0.05], [4.95, 5.95, 5.7, -0.05], [5.2, 3.9, 3.62, -0.05]]), 16);
      head.loft(tone(straw, -0.14), fitted([[5.02, 5.35, 5.1, -0.05], [5.1, 4.95, 4.7, -0.05]]), 16);
      head.loft(straw, fitted([[5.0, 3.72, 3.45, -0.05], [6.6, 3.45, 3.2, -0.1], [7.6, 3.05, 2.85, -0.12], [7.95, 2.0, 1.9, -0.12], [8.05, 0.4, 0.4, -0.12]]), 12);
      head.loft(trim, fitted([[5.15, 3.82, 3.55, -0.05], [5.85, 3.72, 3.45, -0.07]]), 12);
      return true;
    }
    case "lookout_cap":
      // Lookout's Cap: a navy peaked cap, its band dark with a line of the trim, and a brass spyglass badge.
      peakedCap(head, "#24365a", tone("#24365a", -0.25), trim, trim, "spyglass");
      return true;
    case "keepers_cap":
      // Lightkeeper's Cap: a white-topped peaked cap, a dark band with a gold cord, a gold lighthouse on the front.
      peakedCap(head, "#e8e4da", "#2a2a34", GEAR.gold, trim, "lighthouse");
      return true;
    case "souwester": {
      // Sou'wester: a yellow oilskin rain hat, a round crown, the brim short at the front and long behind, tipped
      // down at the back to keep the rain off the neck; a band of the trim.
      const oil = "#d8b13a";
      head.loft(oil, fitted([[4.6, 3.86, 3.56, -0.05], [5.8, 3.8, 3.5, -0.08], [6.9, 3.2, 2.95, -0.1], [7.5, 2.1, 1.95, -0.1], [7.75, 0.5, 0.5, -0.1]]), 12);
      head.loft(oil, fitted([[4.3, 5.1, 5.6, -1.0], [4.55, 5.1, 5.6, -1.0], [4.8, 3.9, 3.6, -0.05]]), 14, 0, 0, 0, [-0.16, 0, 0]);
      head.loft(trim, fitted([[4.8, 3.9, 3.6, -0.05], [5.3, 3.86, 3.56, -0.06]]), 12);
      return true;
    }
    case "watch_cap":
      // Watch Cap: a slate knitted cap with its cuff turned up, a stripe of the trim round the cuff.
      lowHat(head, { ...look, hat: "watchcap", hatColor: "#3a4a5e" });
      head.loft(trim, fitted([[4.75, 4.18, 3.88, -0.04], [4.98, 4.17, 3.87, -0.045]]), 10);
      return true;
    case "feathered_cap":
      // Feathered Cap: a soft green cap pushed back, and a long feather of the trim sweeping up behind, pinned with gold.
      lowHat(head, { ...look, hat: "feather", body: "#2f6a4a", accent: trim });
      head.ball(GEAR.gold, 0.32, -2.45, 5.6, -1.55, 0);
      return true;
    case "beret": {
      // Shanty Beret: a soft beret of deep red on a narrow band of the same cloth set straight on the brow, its full
      // crown puffed out past the head all round and slouched down over one ear, a pompom of the trim on top. One
      // loft from the band up, so no hair shows between them; the crown is tipped about the band (moved back across
      // by as much as the tip carries the band over) so the band stays put.
      const ber = "#8a3040";
      const tip = -0.16;
      head.loft(tone(ber, -0.1), fitted([[3.95, 3.9, 3.6], [4.35, 3.92, 3.62, -0.02]]), 12);
      head.loft(ber, fitted([[4.2, 3.86, 3.56, -0.02], [4.75, 4.45, 4.15, -0.08], [5.4, 5.0, 4.7, -0.14], [6.15, 5.05, 4.75, -0.16], [6.85, 4.4, 4.12, -0.16], [7.45, 3.2, 3.0, -0.16], [7.85, 1.5, 1.4, -0.16], [7.95, 0.3, 0.3, -0.16]]), 14, Math.sin(tip) * 4.2, 0, 0, [0, 0, tip]);
      // A seam round the crown where the top meets the side, a shade deeper.
      head.loft(tone(ber, -0.12), fitted([[5.98, 5.09, 4.79, -0.16], [6.18, 5.09, 4.79, -0.16]]), 14, Math.sin(tip) * 4.2, 0, 0, [0, 0, tip]);
      head.ball(trim, 0.45, -Math.sin(tip) * 3.75, 8.2, -0.16, 1);
      return true;
    }
    case "miners_lamp": {
      // Miner's Lamp: a snug leather cap with a dark band, and on its front a brass lamp on a bracket, its lens lit,
      // rimmed in the trim.
      const leather = "#6b4a2e";
      const cap = fitted([[3.95, 3.82, 3.52], [5.3, 3.8, 3.5, -0.05], [6.5, 3.16, 2.96, -0.1], [7.25, 2.0, 1.9, -0.1], [7.6, 0.6, 0.6, -0.1]]);
      head.loft(leather, cap, 12);
      const band = fitted([[3.8, 3.98, 3.68], [4.55, 3.98, 3.68, -0.02]]);
      head.loft(tone(leather, -0.2), band, 12);
      brimPeak(head, tone(leather, -0.1), band, 3.85);
      const f = facet(cap, 12, 5.3, 0, 0);
      head.box(DIVE_BRASS, 1.1, 1.3, 0.3, 0, 5.2, f.z + 0.1);
      head.cyl(DIVE_BRASS, 0.62, 0.7, 1.0, 0, 5.4, f.z + 0.7, 10, [HALF_PI, 0, 0]);
      head.cyl(tone(DIVE_BRASS, 0.15), 0.85, 0.65, 0.35, 0, 5.4, f.z + 1.3, 10, [HALF_PI, 0, 0]);
      head.ring(trim, 0.78, 0.11, 0, 5.4, f.z + 1.48);
      head.glowBall("#fff0b0", 0.62, 0, 5.4, f.z + 1.4);
      return true;
    }
    case "storm_crown": {
      // Storm Crown: a band of dark silver, rising round it in points like lightning bolts (tallest at the front),
      // and a stone of the trim, glowing, set in the front of the band.
      const silver = "#6c7380";
      const band = fitted([[4.25, 3.86, 3.56], [4.95, 3.86, 3.56, -0.02]]);
      head.loft(silver, band, 12);
      head.loft(tone(silver, 0.22), fitted([[4.9, 3.92, 3.62, -0.02], [5.05, 3.92, 3.62, -0.02]]), 12);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const tall = 1.4 + 0.9 * Math.max(0, Math.cos(a));
        const base = onRing(band, 4.95, a, -0.05);
        const side: Pt = [Math.cos(a), 0, -Math.sin(a)];
        const step = (p: Pt, up: number, along: number, out: number): Pt => [p[0] + side[0] * along + Math.sin(a) * out, p[1] + up, p[2] + side[2] * along + Math.cos(a) * out];
        const p1 = step(base, 0.45 * tall, 0.3, 0.06);
        const p2 = step(p1, 0.12 * tall, -0.45, 0.04);
        const p3 = step(p2, 0.5 * tall, 0.22, 0.06);
        strut(head, silver, base, p1, 0.24, 0.18);
        strut(head, silver, p1, p2, 0.17, 0.16);
        strut(head, silver, p2, p3, 0.17, 0.03);
        head.ball(tone(silver, 0.3), 0.08, ...p3, 0);
      }
      const f = facet(band, 12, 4.6, 0, 0.14);
      head.ring(tone(silver, 0.25), 0.46, 0.1, 0, 4.6, f.z);
      head.glowBall(trim, 0.42, 0, 4.6, f.z + 0.05);
      return true;
    }
  }
  return false;
}
/** A hat worn in the helmet slot, on the box figure, by its ref (see WORN_HATS). False for a ref it does not draw. */
export function blockyHat(head: Part, ref: string, trim: string, look: Look): boolean {
  switch (ref) {
    case "tricorn":
      drawHat(head, { ...look, hat: "tricorn", hatColor: "#25222c", accent: trim });
      for (const s of [-1, 1]) head.box(GEAR.gold, 0.3, 0.3, 8, s * 5.3, 6.4, 0, [0, 0, -s * 0.4]);
      head.box(GEAR.gold, 9.5, 0.3, 0.3, 0, 6.85, -5.05, [-0.25, 0, 0]);
      return true;
    case "bandana":
      drawHat(head, { ...look, hat: "kerchief", hatColor: "#c23a30" });
      for (const [x, z] of [[-1.8, 3.3], [1.2, 3.3], [3.55, 0.5], [-3.55, -0.8]] as const) head.box("#f3ede0", Math.abs(x) > 3 ? 0.2 : 0.5, 0.5, Math.abs(x) > 3 ? 0.5 : 0.2, x, 5.6, z);
      head.box(trim, 7.1, 0.3, 6.6, 0, 4.7, -0.1);
      return true;
    case "sun_hat":
      head.cyl("#e3c77e", 6.6, 6.6, 0.4, 0, 5.9, 0, 12);
      head.cyl(tone("#e3c77e", -0.14), 5.2, 5.2, 0.45, 0, 5.9, 0, 12);
      head.cyl("#e3c77e", 4.4, 4.4, 0.5, 0, 5.95, 0, 12);
      head.cyl("#e3c77e", 3, 3.3, 2.4, 0, 7.3, 0, 8);
      head.cyl(trim, 3.4, 3.4, 0.6, 0, 6.5, 0, 8);
      return true;
    case "lookout_cap":
      head.box("#24365a", 7.2, 1.8, 6.8, 0, 6, 0);
      head.box("#24365a", 7.8, 0.6, 7.4, 0, 7.1, 0.1);
      head.box(tone("#24365a", -0.25), 7.3, 0.8, 6.9, 0, 5.1, 0);
      head.box(trim, 7.35, 0.2, 6.95, 0, 5.55, 0);
      head.box(GEAR.dark, 5, 0.3, 2, 0, 4.8, 3.9, [0.2, 0, 0]);
      head.box(DIVE_BRASS, 1.2, 1, 0.3, 0, 6.3, 3.5);
      return true;
    case "miners_lamp":
      head.box("#6b4a2e", 7.1, 3, 6.7, 0, 5.4, 0);
      head.box(tone("#6b4a2e", -0.2), 7.3, 0.7, 6.9, 0, 4.2, 0);
      head.cyl(DIVE_BRASS, 0.8, 0.9, 1.4, 0, 5.6, 3.9, 6, [HALF_PI, 0, 0]);
      head.box(trim, 1.6, 1.6, 0.2, 0, 5.6, 4.6);
      head.glowBox("#fff0b0", 1.1, 1.1, 0.3, 0, 5.6, 4.7);
      return true;
    case "storm_crown":
      head.box("#6c7380", 7.1, 0.9, 6.6, 0, 5.0, -0.1);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const [x, z] = [Math.sin(a) * 3.3, Math.cos(a) * 3.1];
        const tall = i === 0 ? 1.4 : 1;
        head.box("#6c7380", 0.45, 1 * tall, 0.45, x, 5.9 * 1, z, [0, a, 0.4]);
        head.box("#6c7380", 0.4, 1.1 * tall, 0.4, x + Math.cos(a) * 0.2, 6.8 + (tall - 1), z - Math.sin(a) * 0.2, [0, a, -0.4]);
      }
      head.glowBox(trim, 0.9, 0.9, 0.3, 0, 5.0, 3.3);
      return true;
  }
  return false;
}
/** Armor on the head, rounded: a hat (see WORN_HATS), a leather hood, the Spyglass Visor, or a diving helm (anything else). */
export function lowWornHelmet(head: Part, helmet: { ref: string; icon: string }, trim: string, look: Look) {
  if (lowWornHat(head, helmet.ref, trim, look)) return;
  const rings = HEAD_RINGS[(chosen ?? face)?.headShape ?? "round"] ?? HEAD_RINGS.round;
  if (isHood(helmet)) {
    lowHood(head, HOODS[helmet.ref] ?? GEAR.leather, rings, trim);
    return;
  }
  if (helmet.ref === "boarding_helm") {
    // Boarding Helm: a steel morion, its brim swept up to a point front and back, a tall comb over the crown, gold
    // rivets round it, and a plume of the trim at the side.
    const steel = "#b8c0cb";
    const dome = fitted([[4.2, 3.95, 3.65], [5.5, 3.95, 3.65, -0.05], [6.8, 3.4, 3.15, -0.1], [7.7, 2.3, 2.15, -0.1], [8.1, 0.5, 0.5, -0.1]]);
    head.loft(steel, dome, 12);
    head.loft(GEAR.steel, fitted([[3.95, 4.75, 5.9, -0.1], [4.2, 4.75, 5.9, -0.1], [4.45, 3.98, 3.68]]), 14);
    for (const sz of [-1, 1]) head.shape(GEAR.steel, sym([[1.4, 4.0, sz * 5.4], [0, 5.2, sz * 6.6], [0, 3.95, sz * 6.1], [1.0, 4.25, sz * 5.1]]));
    head.shape(steel, [-0.13, 0.13].flatMap((x): Pt[] => [[x, 7.0, -2.8], [x, 8.05, 0], [x, 7.0, 2.6], [x, 8.4, -2.4], [x, 9.6, -0.2], [x, 8.5, 2.3]]));
    for (let i = 0; i < 10; i++) head.ball(GEAR.gold, 0.12, ...onRing(dome, 4.7, (i / 10) * Math.PI * 2, 0.03), 0);
    strut(head, trim, [-3.6, 5.4, -0.6], [-4.5, 7.7, -1.7], 0.36, 0.24);
    head.ball(trim, 0.42, -4.6, 7.9, -1.8, 0);
    return;
  }
  if (helmet.ref === "kettle_helm") {
    // Kettle Helm: a round steel cap on a broad brim drooping a little all round, a band of the trim, a knob on top.
    const steel = "#aeb6c2";
    head.loft(steel, fitted([[4.4, 3.95, 3.65], [5.8, 3.95, 3.65, -0.05], [7.0, 3.3, 3.05, -0.1], [7.8, 2.0, 1.9, -0.1], [8.05, 0.5, 0.5, -0.1]]), 12);
    head.loft(tone(steel, -0.1), fitted([[4.1, 6.1, 5.8, -0.05], [4.35, 6.2, 5.9, -0.05], [4.6, 3.98, 3.68]]), 16);
    head.loft(trim, fitted([[4.6, 4.0, 3.7], [5.1, 4.0, 3.7, -0.02]]), 12);
    head.ball(tone(steel, -0.1), 0.32, 0, 8.15, -0.1, 0);
    return;
  }
  if (helmet.ref === "visor" || helmet.icon === "brutal-helm") {
    lowSpyglassVisor(head, trim);
    return;
  }
  // The Diving Helm: a diver's helmet in dark iron, trimmed in brass, with a knob of its trim on the valve.
  lowDiverHelm(head, DIVE_IRON, DIVE_BRASS);
  head.ball(trim, 0.32, 0, 8.45, headDelta(4).dz);
}
