/**
 * What anything raised from the sea floor shares (the Warlock's sunken sailors now; a drowned captain, a wrecked
 * ship's dead, a reef thing tomorrow): barnacles and coral crusted on bone, strands of kelp that sway, and drips that
 * run off the body and fall. The drawing is done on whatever part is handed in (anything with `ball`, `cone` and
 * `loft`, a Part of figures.ts); the numbers for the sway and the drips are plain, so a rig poses its own pieces.
 */

import { tint } from "./tentacle";
import { sway } from "./waterBody";

/** The little the dressing asks of a part to draw on. */
export interface Dressable {
  ball(color: string, radius: number, x?: number, y?: number, z?: number, detail?: number, squash?: [number, number, number]): unknown;
  cone(color: string, radius: number, h: number, x?: number, y?: number, z?: number, sides?: number, rot?: [number, number, number]): unknown;
  loft(color: string, rings: readonly (readonly [number, number, number])[], sides?: number, x?: number, y?: number, z?: number): unknown;
}

/** Something with a joint to pose. */
export interface Hinged {
  joint: { rotation: { x: number; z: number } };
}

/** The colours of the sea floor on a thing from it. */
export const SEA_FLOOR = {
  /** Bone gone green: bright, and the shade in its hollows. */
  bone: "#b9cdb0",
  hollow: "#8aa595",
  crust: "#dcd8c4",
  crustDark: "#a49f8a",
  coral: "#e0766a",
  coralTip: "#f6b79a",
  weed: "#3f6a3a",
  weedTip: "#7fb24f",
  /** The ghostly light in a drowned thing's eyes, and a wet sheen. */
  glow: "#6ff4e0",
  sheen: "#c9f1e6",
  drip: "#a6dce6",
} as const;

/** Barnacles crusted on bone: a low cluster of pale shells at each point (in the part's own space), a dark mouth in the biggest. */
export function barnacles(part: Dressable, at: readonly (readonly [number, number, number])[], size = 0.3): void {
  at.forEach(([x, y, z], i) => {
    part.ball(SEA_FLOOR.crust, size, x, y, z, 0, [1, 0.8, 1]);
    part.ball(SEA_FLOOR.crust, size * 0.7, x + size * 0.9, y - size * 0.3, z + size * 0.2, 0, [1, 0.8, 1]);
    if (i % 2) part.ball(SEA_FLOOR.crustDark, size * 0.38, x, y + size * 0.55, z + size * 0.25);
  });
}

/** A tuft of coral growing out of bone at `at`, three pronged branches leaning out from it. */
export function coralTuft(part: Dressable, at: readonly [number, number, number], scale = 1, color: string = SEA_FLOOR.coral): void {
  const [x, y, z] = at;
  const prongs: readonly [number, number, number][] = [[0, 0, 0], [0.5, 0.2, 0.3], [-0.45, 0.15, -0.2]];
  prongs.forEach(([lx, lz, tilt], i) => {
    part.cone(i === 0 ? SEA_FLOOR.coralTip : color, 0.26 * scale, (1.1 - i * 0.2) * scale, x + lx * scale, y + 0.45 * scale, z + lz * scale, 4, [tilt, 0, -lx * 0.9]);
  });
}

/**
 * A strand of kelp hanging from `from`, in `links` stacked parts that each hang from the one above (made by `spawn`,
 * given the parent joint-holder and where in it), flat blades dark at the root and bright at the tip. Returns the parts,
 * root first, for `swayKelp`.
 */
export function kelpStrand<P extends Hinged & { joint: object }>(
  spawn: (parent: P | null, x: number, y: number, z: number) => P & Dressable,
  from: readonly [number, number, number],
  len: number,
  width = 0.5,
  links = 2,
): P[] {
  const out: P[] = [];
  const each = len / links;
  for (let i = 0; i < links; i++) {
    const p = spawn(out[i - 1] ?? null, i === 0 ? from[0] : 0, i === 0 ? from[1] : -each, i === 0 ? from[2] : 0);
    const k0 = i / links;
    const k1 = (i + 1) / links;
    const w0 = width * (1 - k0 * 0.5);
    const w1 = width * (1 - k1 * 0.6);
    // A flat blade with a slight belly, widest a third of the way down.
    p.loft(tint(SEA_FLOOR.weed, SEA_FLOOR.weedTip, k0 ** 0.8), [[0, w0, 0.1], [-each * 0.35, w0 * 1.1, 0.1], [-each * 1.05, w1, 0.08]], 5);
    out.push(p);
  }
  return out;
}

/** Sway a strand of kelp as if in a slow current: each link a beat behind the one above. `i` makes each strand its own. */
export function swayKelp(strand: readonly Hinged[], t: number, i: number, amp = 0.2, speed = 1): void {
  strand.forEach((link, j) => {
    link.joint.rotation.z = sway(t, j + i * 2, amp * (1 + j * 0.5), speed);
    link.joint.rotation.x = sway(t, j + i * 3 + 1.3, amp * 0.6 * (1 + j * 0.5), speed * 0.8);
  });
}

/**
 * One of a pool of drips: where on its way it is (`fall`, how far it has dropped in the figure's units, 0 to about 9)
 * and how big (`size`: it swells at the source, falls, and is gone). `i` is the drip's place in the pool, so none
 * run in step; `rate` is falls a second.
 */
export function dripAt(t: number, i: number, rate = 0.5): { fall: number; size: number } {
  const k = (((t * rate + i * 0.381) % 1) + 1) % 1;
  return { fall: k * k * 9, size: Math.min(1, k / 0.15) * Math.min(1, (1 - k) / 0.08 + 0.2) };
}

/** A jaw that clacks now and then: how far open (radians) at `t`, shut for most of it, then a short rattle of three. */
export function jawClack(t: number, phase = 0): number {
  const k = (((t * 0.28 + phase) % 1) + 1) % 1;
  if (k > 0.22) return 0.04;
  return 0.04 + Math.max(0, Math.sin((k / 0.22) * Math.PI * 3)) * 0.34;
}
