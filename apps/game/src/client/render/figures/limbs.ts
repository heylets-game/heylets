// Hands, legs, feet, the peg leg and the hook.

import { strut } from "./beastKit";
import { KNEE } from "./biped";
import { Pt, Ring, sym } from "./geometry";
import { GEAR, tone } from "./palette";
import { Part } from "./part";
import { LINEN } from "./torso";

/** A big round mitt of a hand, the thumb forward and toward the body. `s` is the side (-1 right, 1 left). */
export function lowHand(arm: Part, skin: string, s: number) {
  arm.loft(skin, [[-6.35, 0.5, 0.55, 0.1], [-5.85, 1.12, 1.05, 0.15], [-4.9, 1.18, 1.1, 0.1], [-4.15, 0.85, 0.85]], 6);
  arm.ball(skin, 0.48, -s * 0.55, -4.95, 0.95);
}
/** A tapered leg in two pieces that meet at the knee, so it can bend: the thigh on `thigh`, the shin on `shin`. */
export const THIGH: Ring[] = [[-2.95, 1.08, 1.12], [-1.4, 1.3, 1.36], [0.2, 1.5, 1.5], [0.85, 1.1, 1.1]];
export const SHIN: Ring[] = [[-2.25, 0.92, 0.98], [-1, 1.15, 1.2, -0.05], [0.4, 1.1, 1.14]];
export function lowLeg(thigh: Part, shin: Part | null, color: string) {
  thigh.loft(color, THIGH, 6);
  shin?.loft(color, SHIN, 6);
}
/** A bare leg, the drawers over the top of the thigh. (No shin on a peg leg's side: see lowPegLeg.) */
export function lowBareLeg(thigh: Part, shin: Part | null, skin: string) {
  lowLeg(thigh, shin, skin);
  thigh.loft(LINEN, [[-1.5, 1.42, 1.48], [0.3, 1.6, 1.6], [0.9, 1.2, 1.2]], 6);
}
/** What a peg leg is turned from, and the iron shod on its end. */
const PEG_WOOD = "#9a7448";
/**
 * A wooden peg in place of a shin and a foot (see LEGS), on the shin's part: a cup the knee sits in, strapped
 * on, and a post tapering down to the ground, shod in iron. The ground is KNEE below the knee, in the shin's
 * own space, as it is under a foot.
 */
export function lowPegLeg(shin: Part) {
  shin.loft(tone(PEG_WOOD, -0.08), [[-0.85, 0.62, 0.62], [-0.35, 1.08, 1.1], [0.35, 1.22, 1.26], [0.6, 1.1, 1.14]], 6);
  shin.loft(GEAR.leather, [[-0.05, 1.28, 1.32], [0.25, 1.3, 1.34]], 6);
  shin.ball(GEAR.gold, 0.16, 0, 0.1, 1.36, 0);
  shin.loft(PEG_WOOD, [[KNEE + 0.25, 0.3, 0.3], [-1.5, 0.38, 0.38], [-0.6, 0.6, 0.6]], 6);
  shin.loft(tone(PEG_WOOD, 0.1), [[-1.35, 0.44, 0.44], [-1.15, 0.46, 0.46]], 6);
  shin.loft(GEAR.iron, [[KNEE, 0.26, 0.26], [KNEE + 0.35, 0.33, 0.33]], 6);
}
/**
 * An iron hook in place of a hand (see ARMS), on the arm's part where the mitt would be: a leather cuff over the
 * wrist, a short shaft, and the hook curling forward and up to its point.
 */
export function lowHook(arm: Part) {
  arm.loft(GEAR.leather, [[-5.05, 0.78, 0.78], [-4.7, 1.02, 1.02], [-4.1, 0.92, 0.92]], 6);
  arm.loft(tone(GEAR.leather, -0.14), [[-4.75, 1.08, 1.08], [-4.5, 1.08, 1.08]], 6);
  arm.ball(GEAR.iron, 0.5, 0, -5.12, 0, 0, [1, 0.5, 1]);
  // Down from the cuff, then round a half circle forward and up past it, thinning to the point.
  const r = 0.62;
  const pts: Pt[] = [[0, -5.1, 0], [0, -6.2, 0]];
  for (let i = 1; i <= 6; i++) {
    const t = (i / 6) * 1.2 * Math.PI;
    pts.push([0, -6.2 - r * Math.sin(t), r - r * Math.cos(t)]);
  }
  const thick = (i: number) => 0.24 - (0.16 * i) / (pts.length - 1);
  for (let i = 0; i + 1 < pts.length; i++) {
    strut(arm, GEAR.steel, pts[i], pts[i + 1], thick(i), thick(i + 1));
    if (i > 0) arm.ball(GEAR.steel, thick(i), ...pts[i], 0);
  }
}
/** A chunky round-toed shoe, its sole on the ground at the foot's origin. */
export function lowShoe(foot: Part, color: string) {
  foot.shape(color, sym([[1.22, 0, -1.3], [1.3, 0, 1.4], [0.9, 0, 2.45], [0, 0, 2.7], [1.05, 1.35, -1.05], [1.1, 1.15, 0.7], [0.75, 0.75, 2.15], [0, 0.85, 2.4]]));
  foot.shape(tone(color, -0.12), sym([[1.3, 0, -1.4], [1.38, 0, 1.45], [0.95, 0, 2.55], [0, 0, 2.8], [1.3, 0.35, -1.4], [1.38, 0.35, 1.45], [0.95, 0.35, 2.55], [0, 0.35, 2.8]]));
}
/** A bare foot: a rounded wedge, flat on the ground, the ankle into the shin. */
export function lowBareFoot(foot: Part, skin: string) {
  foot.shape(skin, sym([[0.95, 0, -1], [1.05, 0, 1.3], [0.7, 0, 2.2], [0, 0, 2.4], [0.8, 1.1, -0.7], [0.75, 0.7, 1.1], [0, 0.55, 2.1], [0, 1.25, -0.6]]));
}
