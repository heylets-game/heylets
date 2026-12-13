// Small helpers for trim: cords, ribbons, glows and boot shafts.

import { strut } from "./beastKit";
import { Pt, Ring } from "./geometry";
import { ringAt } from "./head";
import { Part } from "./part";

/** A point `by` outside a loft through `rings` at height `y`, `a` radians round from +z toward +x. */
export function onRing(rings: readonly Ring[], y: number, a: number, by: number): Pt {
  const r = ringAt(rings, y);
  return [Math.sin(a) * (r.rx + by), y, Math.cos(a) * (r.rz + by) + r.dz];
}
/** A rod through each of `pts` in turn, a joint at each bend: a cord, a strap, a lace. */
export function cord(part: Part, color: string, pts: readonly Pt[], r: number) {
  for (let i = 0; i + 1 < pts.length; i++) {
    strut(part, color, pts[i], pts[i + 1], r);
    if (i > 0) part.ball(color, r, ...pts[i], 0);
  }
}
/** A strap over the top of a low-poly shoe (lowShoe), across it `z` forward of the heel. */
export function overFoot(foot: Part, color: string, z: number, r: number, top = 1.3) {
  cord(foot, color, [[-1.42, 0.3, z], [-1.3, top - 0.1, z], [0, top, z], [1.3, top - 0.1, z], [1.42, 0.3, z]], r);
}
/** A flat ribbon from `a` to `b`, `w` wide (up and down) and thin across x: a streamer, a feather. */
export function ribbon(part: Part, color: string, a: Pt, b: Pt, w: number, wb = w) {
  const pts: Pt[] = [];
  for (const [p, h] of [[a, w], [b, wb]] as const) for (const dy of [-h / 2, h / 2]) for (const dx of [-0.05, 0.05]) pts.push([p[0] + dx, p[1] + dy, p[2]]);
  part.shape(color, pts);
}
/**
 * The shaft of a boot on the shin, from the ankle up to `top` (the knee is 0), a little wider as it goes up, and
 * its rings (for bands round it).
 */
export function bootShaft(shin: Part, color: string, top: number, by = 0): Ring[] {
  const rings: Ring[] = [[-2.35, 1.1 + by, 1.14 + by], [-1, 1.3 + by, 1.34 + by, -0.05], [top, 1.32 + by, 1.36 + by, -0.05]];
  shin.loft(color, rings, 6);
  return rings;
}
/** A thin glowing line from `a` to `b` on a surface facing `yaw` (radians about y): a rune's stroke. */
export function glowStroke(part: Part, color: string, a: Pt, b: Pt, yaw: number, w = 0.1) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const across = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  const len = Math.hypot(dx, dy, dz);
  part.glowBox(color, w, len, 0.06, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, [0, yaw, -Math.atan2(across, dy)]);
}
