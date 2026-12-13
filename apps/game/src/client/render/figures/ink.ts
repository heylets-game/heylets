// Tattoos: their surfaces on the body and the cells laid on it.

import * as THREE from "three";
import { INK_COLORS, INK_LEVELS, INK_REGIONS, decodeInk, inkCell, inkColorOf, inkLevelOf, type Appearance, type Ink, type InkRegion, type InkView } from "@heylets/world";
import { Ring } from "./geometry";
import { HEAD_RINGS, MOUTH_Y, ringAt } from "./head";
import { SHIN, THIGH } from "./limbs";
import { Part } from "./part";
import { chosen } from "./state";
import { BARE_ARM } from "./torso";

// ---------- tattoos ----------

/** How big an ink cell is on the body, in its part's units before scaling. */
const INK_CELL = 0.13;
/**
 * Where an ink region's grid lies on the body (see INK_REGIONS): the loft it is drawn on, in its part's space
 * before the part is scaled, with how many sides it has; and the grid's half width and top there. The grid is
 * seen square on, from the front or the back, so a cell lands on the body where it is seen to be.
 */
export interface InkSurface {
  rings: readonly Ring[];
  sides: number;
  half: number;
  top: number;
  cell: number;
}
export function inkSurface(region: InkRegion, look?: Pick<Appearance, "headShape"> | null): InkSurface {
  const cell = INK_CELL;
  const half = (INK_REGIONS[region].cols * cell) / 2;
  switch (region) {
    case "head":
      return { rings: HEAD_RINGS[look?.headShape ?? "round"] ?? HEAD_RINGS.round, sides: 8, half, top: 6.64, cell };
    case "armR":
    case "armL":
      // From just under the vest's sleeve to the wrist.
      return { rings: BARE_ARM, sides: 6, half, top: -0.87, cell };
    case "thighR":
    case "thighL":
      // From just under the drawers to the knee.
      return { rings: THIGH, sides: 6, half, top: -1.46, cell };
    default:
      // From the knee down to the ankle.
      return { rings: SHIN, sides: 6, half, top: 0, cell };
  }
}
/** A loft's cross-section at height `y`: its corners, round from the front, in (x, z). */
export function section(rings: readonly Ring[], sides: number, y: number): [number, number][] {
  const r = ringAt(rings, y);
  return Array.from({ length: sides }, (_, k) => {
    const a = ((k + 0.5) / sides) * Math.PI * 2;
    return [Math.sin(a) * r.rx, Math.cos(a) * r.rz + r.dz];
  });
}
/** How far out to either side a loft reaches at height `y` (0 above or below it): its outline seen square on. */
export function inkAcross(surface: InkSurface, y: number): number {
  const { rings } = surface;
  if (y < rings[0][0] || y > rings[rings.length - 1][0]) return 0;
  return Math.max(...section(rings, surface.sides, y).map(([x]) => Math.abs(x)));
}
/**
 * The point on a loft at height `y` and across `x`, on its front (or back), lifted a little off it, outward
 * along the face it lies on.
 */
function onSurface(surface: InkSurface, x: number, y: number, back: boolean): [number, number, number] {
  const pts = section(surface.rings, surface.sides, y);
  const reach = Math.max(...pts.map(([px]) => Math.abs(px)));
  const cx = Math.max(-reach * 0.999, Math.min(reach * 0.999, x));
  let best: { z: number; nx: number; nz: number } | null = null;
  for (let k = 0; k < pts.length; k++) {
    const [ax, az] = pts[k];
    const [bx, bz] = pts[(k + 1) % pts.length];
    if (ax === bx || cx < Math.min(ax, bx) || cx > Math.max(ax, bx)) continue;
    const z = az + ((cx - ax) / (bx - ax)) * (bz - az);
    if (best && (back ? z >= best.z : z <= best.z)) continue;
    // Outward from the loft: the edge's normal, turned away from its middle.
    let nx = bz - az;
    let nz = -(bx - ax);
    const len = Math.hypot(nx, nz) || 1;
    nx /= len;
    nz /= len;
    const midZ = (az + bz) / 2 - ringAt(surface.rings, y).dz;
    if (nx * (ax + bx) / 2 + nz * midZ < 0) {
      nx = -nx;
      nz = -nz;
    }
    best = { z, nx, nz };
  }
  if (!best) return [cx, y, 0];
  const lift = 0.035;
  return [cx + best.nx * lift, y, best.z + best.nz * lift];
}
/**
 * Lay one side's inked cells over a loft on `part`: each cell cut where the loft's faces turn and where its
 * rings change, so every piece lies flat on the face under it, and gathered into one mesh per shade.
 */
function inkOn(part: Part, surface: InkSurface, cols: number, view: InkView, cells: Map<number, number>) {
  const { half, top, cell, rings } = surface;
  const back = view === "b";
  // Seen from the front, the grid's left is the figure's right (-x); from the back, its left.
  const xAt = (c: number) => (back ? half - c * cell : -half + c * cell);
  /** The triangles of each ink (a colour at a level), to lie over the skin as see-through as it was inked. */
  const byInk = new Map<number, number[]>();
  for (const [at, ink] of cells) {
    const c = at % cols;
    const r = Math.floor(at / cols);
    const yTop = top - r * cell;
    const yBottom = yTop - cell;
    const xa = Math.min(xAt(c), xAt(c + 1));
    const xb = Math.max(xAt(c), xAt(c + 1));
    if (Math.abs((xa + xb) / 2) >= inkAcross(surface, (yTop + yBottom) / 2)) continue;
    if (!byInk.has(ink)) byInk.set(ink, []);
    const out = byInk.get(ink)!;
    const ys = [yBottom, ...rings.map((ring) => ring[0]).filter((y) => y > yBottom && y < yTop), yTop];
    for (let i = 0; i + 1 < ys.length; i++) {
      const [y0, y1] = [ys[i], ys[i + 1]];
      const mid = (y0 + y1) / 2;
      const reach = inkAcross(surface, mid);
      if (reach <= 0) continue;
      const turns = section(rings, surface.sides, mid).map(([x]) => x);
      const xs = [Math.max(xa, -reach), ...turns.filter((x) => x > xa && x < xb), Math.min(xb, reach)].sort((p, q) => p - q);
      for (let j = 0; j + 1 < xs.length; j++) {
        const [x0, x1] = [xs[j], xs[j + 1]];
        if (x1 - x0 < 1e-4) continue;
        const a = onSurface(surface, x0, y0, back);
        const b = onSurface(surface, x1, y0, back);
        const c2 = onSurface(surface, x1, y1, back);
        const d = onSurface(surface, x0, y1, back);
        // Wound to face out: toward +z on the front, -z on the back.
        if (back) out.push(...a, ...c2, ...b, ...a, ...d, ...c2);
        else out.push(...a, ...b, ...c2, ...a, ...c2, ...d);
      }
    }
  }
  for (const [ink, positions] of byInk) {
    if (positions.length) part.inkGeometry(INK_COLORS[inkColorOf(ink) - 1] ?? INK_COLORS[0], inkLevelOf(ink) / INK_LEVELS, positions);
  }
}
/** The colour a cell of ink shows on this skin: its ink laid over the skin, as strongly as it was inked. */
export function inkOver(skin: string, cell: number): string {
  const ink = INK_COLORS[inkColorOf(cell) - 1] ?? INK_COLORS[0];
  return `#${new THREE.Color(skin).lerp(new THREE.Color(ink), inkLevelOf(cell) / INK_LEVELS).getHexString()}`;
}
/** Draw the tattoos a hero drew on `region`, front and back, on the part it lies on. */
export function inkPart(part: Part, region: InkRegion, ink: Ink) {
  const surface = inkSurface(region, chosen);
  const { cols } = INK_REGIONS[region];
  for (const view of ["f", "b"] as const) {
    const cells = decodeInk(ink[`${region}.${view}`], cols);
    if (cells.size) inkOn(part, surface, cols, view, cells);
  }
}
/**
 * The ink a stock figure's Look `tattoos` lays on `region` seen from `view`: its cells, on the same grids a hero draws
 * theirs on, so it is laid by the same code (inkOn). Bare forearms get bands at the elbow and wrist with a zigzag
 * between; the head, a diamond and a line on the brow and a pair of stripes on each cheek from the front, and
 * zigzag bands across the crown from behind. Any look can have them: the pattern follows its region, not its kind.
 */
function tattooCells(region: InkRegion, view: InkView, color: number): Map<number, number> {
  const { cols } = INK_REGIONS[region];
  const cells = new Map<number, number>();
  const ink = inkCell(color, INK_LEVELS);
  const put = (row: number, col: number) => {
    if (col >= 0 && col < cols && row >= 0) cells.set(row * cols + col, ink);
  };
  const run = (row: number, from: number, to: number) => {
    for (let c = from; c <= to; c++) put(row, c);
  };
  if (region === "armR" || region === "armL") {
    for (const r of [1, 2, 23, 24]) run(r, 0, cols - 1);
    // A zigzag down the arm, two cells thick, between the bands.
    for (let r = 5; r <= 20; r++) {
      const k = Math.abs(((r - 5) % 8) - 4);
      run(r, 5 + k * 2, 6 + k * 2);
    }
  } else if (region === "head") {
    if (view === "f") {
      // A diamond over the brow with a line rising from it, and two stripes down each cheek.
      for (let r = 11; r <= 17; r++) {
        const d = Math.abs(r - 14);
        run(r, 28 - (3 - d), 27 + (3 - d));
      }
      for (let r = 4; r <= 10; r++) run(r, 27, 28);
      for (const [a, b] of [[17, 18], [20, 21], [34, 35], [37, 38]]) for (let r = 28; r <= 35; r++) run(r, a, b);
    } else {
      for (const top of [12, 22]) {
        for (let c = 12; c <= 43; c++) {
          const k = Math.abs(((c - 12) % 8) - 4);
          run(top + (k >> 1), c, c);
        }
      }
    }
  }
  return cells;
}
/** A stock figure's tattoos (its Look `tattoos`) on `region` of `part`, front and back. */
export function tattooPart(part: Part, region: InkRegion, color: number, head?: Pick<Appearance, "headShape"> | null) {
  const surface = inkSurface(region, head);
  const { cols } = INK_REGIONS[region];
  for (const view of ["f", "b"] as const) inkOn(part, surface, cols, view, tattooCells(region, view, color));
}
/**
 * Where the face is on a head of the chosen look, in the head grid's units, for the paper doll to sketch
 * under the ink: the eyes, brows, nose, mouth and ears, and where the hair covers.
 */
export function inkGuides(look: Appearance | null | undefined) {
  const shape = look?.headShape ?? "round";
  const rings = HEAD_RINGS[shape] ?? HEAD_RINGS.round;
  return {
    eyeY: 3.05,
    eyeX: look?.eyes === "beady" ? 1.05 : 1.15,
    browY: 3.95,
    noseY: 2.3,
    mouthY: MOUTH_Y[shape] ?? 1.45,
    earX: ringAt(rings, 3).rx * 0.97,
    earY: 3,
    /** The cap of hair comes down to here all round, and the fall at the back to `napeY`. */
    capY: 4.35,
    napeY: 1.9,
    bald: look?.hairStyle === "bald",
  };
}
