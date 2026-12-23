// The Shambler: a heap of roots and vines walking out of the fens.

import * as THREE from "three";
import { BIPED_GET_UP } from "./acts";
import { Ring, sym } from "./geometry";
import { giant, stooped } from "./giants";
import { tone } from "./palette";
import { Part } from "./part";
import { Rig } from "./rig";
import { USUAL } from "./state";

/**
 * A shambler: vaguely a person, large and hunched, made of twisted roots and vines. Its legs are thick bundles of root
 * with knuckled knees and splayed root feet; its body a mossy hump of knotted wood; its long arms vines that trail to
 * the ground and end in knotted root clubs. Moss and leaves hang off it everywhere. It has no face, only two faint pale
 * green points of light deep in the tangle where a head would be (the part tagged "eyes", for effects to find).
 */
export function shambler(top: THREE.Group): Rig {
  const parts: Part[] = [];
  const b = giant(top, parts, { ...USUAL, legs: 1.0, girth: 1.2, shoulders: 1.3, hips: 1.1, head: 1 }, 1.3, -3.6);
  const bark = "#5a4128";
  const dark = tone(bark, -0.14);
  const pale = tone(bark, 0.12);
  const moss = "#4f6f2c";
  const leaf = "#6e9a3a";
  const glow = "#c9ffb0";
  // A twisted root: a loft that wanders, drawn as a few rings so it kinks like a root does.
  const root = (p: Part, color: string, from: number, to: number, r: number, bend: number) => {
    const rings: Ring[] = [];
    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      rings.push([from + (to - from) * k, r * (1 - 0.35 * k) * (1 + (i % 2 ? 0.18 : -0.08)), r * (1 - 0.35 * k) * (i % 2 ? 0.92 : 1.1), bend * Math.sin(k * 5)]);
    }
    p.loft(color, rings, 5);
  };
  // Legs: bundles of three roots twisted together, a knuckle of a knee, and a root foot splayed into toes.
  for (const [thigh, shin, foot] of [[b.thighR, b.shinR, b.footR], [b.thighL, b.shinL, b.footL]] as const) {
    root(thigh, bark, 0.8, -2.8, 1.35, 0.25);
    thigh.loft(dark, [[0.6, 0.7, 0.7], [-1.2, 0.8, 0.8], [-2.6, 0.7, 0.7]], 5, 0.9, 0, 0.5);
    thigh.loft(pale, [[0.4, 0.6, 0.6], [-1.4, 0.75, 0.75], [-2.7, 0.6, 0.6]], 5, -0.9, 0, -0.4);
    shin.ball(dark, 1.15, 0, 0, 0.3, 0, [1, 0.9, 1]);
    root(shin, bark, 0.2, -2.4, 1.2, -0.3);
    shin.loft(moss, [[-0.2, 0.5, 0.5], [-1.2, 0.6, 0.6]], 5, 0.7, 0, -0.5);
    // Toes: roots running out across the ground, and gripping into it.
    for (const [x, long] of [[-0.9, 3.1], [0, 3.7], [0.9, 3.1]] as const) {
      foot.loft(dark, [[0.9, 0.7, 0.7, 0], [0.5, 0.6, 0.6, long * 0.4], [0.3, 0.35, 0.35, long]], 4, x, 0, 0.3);
    }
    foot.box(dark, 2.6, 0.8, 2.6, 0, 0.5, 0.6);
  }
  // The body: a hunched hump of knotted wood, broad at the shoulders, with moss over the back and roots wound round it.
  const t = b.torso;
  const trunk: Ring[] = [[-0.8, 3.4, 2.7, 0.1], [1.2, 3.9, 3.1, 0.2], [3.4, 4.5, 3.4, 0.1], [5.4, 5.3, 3.4, -0.3], [6.6, 4.4, 2.8, -0.55], [7.3, 2.2, 1.8, -0.4]];
  t.loft(bark, trunk, 7);
  for (const [a, y, r] of [[0.4, 1.6, 4.0], [-0.6, 3.4, 4.4], [0.9, 5.1, 4.6]] as const) {
    // A root wound round the middle, as a ring set a little proud of the trunk.
    t.ring(dark, r, 0.45, 0, y, a * 0.6, [Math.PI / 2 + a * 0.35, 0, 0]);
  }
  t.ball(moss, 2.9, 0, 6.4, -1.7, 0, [1.6, 0.6, 1.2]);
  t.ball(moss, 1.8, -3.6, 5.9, -0.6, 0, [1.3, 0.55, 1.2]);
  t.ball(leaf, 1.1, 3.4, 6.2, -0.2, 0, [1.4, 0.45, 1.1]);
  // Knots and burls on the chest and back, and a split in the chest where something pale shows.
  for (const [x, y, z, r] of [[1.9, 4.6, 3.1, 0.7], [-2.2, 3.1, 3.2, 0.6], [0.5, 1.4, 3.3, 0.5], [-1.4, 5.0, -3.2, 0.8], [2.4, 2.4, -3.1, 0.6]] as const) t.ball(pale, r, x, y, z, 0, [1, 1, 0.7]);
  t.shape("#2a1c10", sym([[0.35, 3.5, 3.45], [0.2, 2.2, 3.5], [0, 3.7, 3.7], [0, 1.9, 3.75]]));
  // Hanging moss and leaves, in ragged strips off the shoulders and the hips.
  for (const [x, z, y, len] of [[-3.6, 0.8, 6.0, 3.2], [3.4, 0.5, 6.1, 2.8], [-1.2, -2.6, 5.4, 3.6], [1.8, -2.5, 5.6, 3.0], [-2.6, 2.4, 1.2, 2.2], [2.5, 2.3, 1.0, 2.4], [0, 3.0, 0.6, 2.0]] as const) {
    t.shape(moss, [[x - 0.55, y, z], [x + 0.55, y, z], [x - 0.3, y - len, z + 0.25], [x + 0.3, y - len * 0.8, z - 0.2], [x, y - len * 1.1, z + 0.05]]);
  }
  for (const [x, y, z, rot] of [[-2.5, 6.6, 2.0, 0.4], [2.9, 6.8, 1.6, -0.5], [0.4, 7.2, -1.2, 0.2], [-3.9, 4.2, -1.8, 0.7], [4.2, 4.0, -1.0, -0.6]] as const) {
    t.shape(leaf, [[x, y, z], [x + 0.7, y + 0.3, z + 0.1], [x + 1.5, y + 0.1 - rot * 0.4, z], [x + 0.7, y - 0.3, z + 0.05]]);
  }
  // The head: no more than a knot of tangled root sunk low between the shoulders, and two faint pale points of light in the dark of it.
  const h = b.head;
  h.joint.position.set(0, 6.0, 1.9);
  h.loft(dark, [[0.2, 1.4, 1.3, 0.3], [1.3, 2.0, 1.8, 0.2], [2.7, 1.8, 1.7, 0], [3.4, 0.8, 0.8, -0.2]], 6);
  for (const [x, y, z] of [[-1.3, 1.8, 1.0], [1.4, 2.2, 0.7], [0, 3.3, 0.2], [-0.4, 0.9, 1.4]] as const) h.loft(bark, [[y - 0.6, 0.45, 0.45, z], [y, 0.35, 0.35, z + 0.4], [y + 0.5, 0.25, 0.25, z]], 4, x, 0, 1.0);
  h.shape("#18110a", sym([[1.6, 1.2, 1.8], [1.4, 2.5, 1.9], [0, 1.0, 1.9], [0, 2.6, 2.0]]));
  h.glowTag = "eyes";
  for (const s of [-1, 1]) h.glowBall(glow, 0.2, s * 0.65, 1.95, 1.7);
  // Arms: long vines that trail to the ground, twisted of three strands, with a knuckled elbow, and each ends in a knotted root club.
  for (const arm of [b.armR, b.armL]) {
    root(arm, bark, 0.8, -3.6, 0.95, 0.35);
    arm.loft(pale, [[0.4, 0.4, 0.4], [-1.8, 0.5, 0.5], [-3.4, 0.4, 0.4]], 5, 0.7, 0, 0.6);
    arm.loft(dark, [[0.2, 0.4, 0.4], [-2.0, 0.5, 0.5], [-3.6, 0.4, 0.4]], 5, -0.6, 0, -0.5);
    arm.ball(dark, 0.9, 0, -3.8, 0, 0, [1, 1.1, 1]);
    root(arm, bark, -3.9, -6.6, 0.8, -0.3);
    // The club: a great knot of root, bulging, with burls and root-ends splaying out of it.
    arm.ball(bark, 1.9, 0, -8.0, 0.2, 0, [1, 1.35, 1]);
    arm.ball(pale, 0.8, 0.9, -7.2, 0.9, 0, [1, 1, 0.8]);
    arm.ball(pale, 0.7, -1.0, -8.7, 0.6, 0, [1, 1, 0.8]);
    for (const [x, z] of [[-0.9, 0.4], [0.9, -0.2], [0, 1.0], [0.2, -1.0]] as const) arm.cone(dark, 0.45, 1.5, x, -9.4, z, 4, [Math.PI, 0, 0]);
    arm.shape(moss, [[-0.5, -5.4, 0.3], [0.5, -5.4, 0.3], [0, -7.4, 0.6], [0.3, -8.2, -0.2]]);
    arm.shape(leaf, [[0.4, -6.2, 0.5], [1.3, -6.0, 0.4], [1.0, -6.8, 0.5]]);
  }
  b.rest.armR = -0.05;
  b.rest.armL = -0.05;
  return { parts, animate: stooped(b, 0.45, 0.08), acts: true, getUp: BIPED_GET_UP };
}
