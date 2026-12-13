// The Grave Hulk: the dead's heavy, a giant of bones heaped on bones.

import * as THREE from "three";
import { BIPED_GET_UP } from "./acts";
import { strut } from "./beastKit";
import { giant, stooped } from "./giants";
import { Pt, Ring, sym } from "./geometry";
import { OUTLINE, tone } from "./palette";
import { Part } from "./part";
import { Rig } from "./rig";
import { USUAL, lowPoly, m } from "./state";

/** What a Grave Hulk is made of: old yellowed bone and the darker bone in its hollows, grave-dirt, roots, the grey of its headstone, iron, and the pale green grave-light burning in it. */
export const GRAVE_HULK = { bone: "#ddd3b6", hollow: "#a99c7c", dirt: "#4a3b2c", root: "#5e4630", moss: "#5d6b3a", stone: "#8b887e", iron: "#4f4c48", light: "#b8f08a" };

/**
 * A Grave Hulk: a skeleton the size of an ogre, stooped under its own weight, every bone of it twice as thick as a man's
 * and doubled where a man's is single. Grave-light burns pale green in its ribcage and its eye sockets, a broken headstone is
 * strapped across its back, grave-dirt and roots are caught in its pelvis and ribs, moss on its shoulders, and a broken
 * shackle hangs off each wrist. Its fists are great knots of knuckle bone, for slamming.
 */
export function graveHulk(top: THREE.Group): Rig {
  const parts: Part[] = [];
  const b = giant(top, parts, { ...USUAL, legs: 0.9, girth: 1.35, shoulders: 1.4, hips: 1.25, head: 1, legGirth: 1, armLen: 1.1, armGirth: 1.3 }, 1.3);
  const { bone, hollow, dirt, root, moss, stone, iron, light } = GRAVE_HULK;
  // Where the shoulders are, as the biped set them (biped.ts shoulderX), for what is drawn over them.
  const shoulder = lowPoly ? 4.05 * m.shoulders + 0.45 : 4.5;

  // --- Legs: a thick thigh bone, a kneecap like a fist, two shin bones side by side, and a broad bony foot.
  for (const [thigh, shin, foot] of [[b.thighR, b.shinR, b.footR], [b.thighL, b.shinL, b.footL]] as const) {
    thigh.loft(bone, [[0.7, 0.85, 0.85], [0.2, 1.05, 1.05], [-0.6, 0.75, 0.75], [-1.9, 0.66, 0.66], [-2.55, 0.95, 0.9]], 7);
    shin.ball(hollow, 1.05, 0, -0.05, 0.3, 0, [1, 0.85, 0.9]);
    for (const x of [-0.38, 0.38]) shin.loft(x < 0 ? bone : hollow, [[-0.15, 0.62, 0.6], [-0.9, 0.42, 0.42], [-2, 0.4, 0.4], [-2.45, 0.6, 0.6]], 6, x, 0, 0);
    foot.shape(bone, sym([[0.95, 0, -1.1], [1.1, 0, 1.2], [0.75, 0, 2.5], [0, 0, 2.7], [0.8, 0.75, -0.9], [0.7, 0.6, 1.2], [0, 0.65, 2.3], [0, 1.15, -0.6]]));
    for (const x of [-0.6, 0, 0.6]) foot.ball(hollow, 0.32, x, 0.3, 2.65);
  }

  // --- The trunk: a broad pelvis with grave-dirt packed in its bowl, a spine of great knuckled vertebrae, and a deep ribcage.
  const t = b.torso;
  t.loft(hollow, [[-0.5, 2.3, 1.4, 0.05], [0.4, 3.2, 1.75], [1.4, 3.5, 1.8, -0.1]], 9);
  t.ball(dirt, 1.6, 0, 1.2, 0.2, 0, [1.4, 0.55, 0.9]);
  const spine: Ring[] = [];
  for (let i = 0, y = 1.0; y <= 7.2; i++, y += 0.52) spine.push([y, i % 2 ? 0.95 : 0.68, i % 2 ? 0.88 : 0.64]);
  t.loft(bone, spine, 7, 0, 0, -0.9);
  // Four ribs a side, thick as a man's arm, sweeping round from the spine to a heavy breastbone.
  ([[2.4, 2.9], [3.55, 3.35], [4.7, 3.55], [5.8, 3.3]] as const).forEach(([y, w], n) => {
    for (const s of [-1, 1]) {
      const at = (k: number): Pt => {
        const a = Math.PI * (1 - k);
        return [s * Math.sin(a) * w, y - 0.6 * k, Math.cos(a) * 1.9 + 0.1];
      };
      const steps = [0, 0.22, 0.45, 0.68, 0.9];
      for (let i = 0; i + 1 < steps.length; i++) strut(t, n % 2 ? hollow : bone, at(steps[i]), at(steps[i + 1]), 0.42, 0.42, 6);
    }
  });
  strut(t, bone, [0, 1.75, 1.95], [0, 6.2, 2.0], 0.55, 0.7);
  // The grave-light in its chest, a pale green coal behind the ribs.
  t.glowBall(light, 1.05, 0, 3.9, 0.35, 1, [1, 1.2, 0.8]);
  // Roots grown in among the ribs, and a clump of dirt caught in them.
  strut(t, root, [-2.6, 2.2, 1.4], [-1.2, 4.6, 1.9], 0.16);
  strut(t, root, [-1.2, 4.6, 1.9], [0.4, 5.3, 2.0], 0.12);
  strut(t, root, [2.4, 5.5, 1.3], [3.3, 3.2, 0.9], 0.14);
  t.ball(dirt, 0.55, -2.2, 2.6, 1.5, 0, [1, 0.7, 0.8]);
  // Collarbones out to each shoulder, a great round shoulder joint, a shoulder blade over it like a plate, and moss on it.
  strut(t, bone, [-shoulder + 0.3, 6.55, 0.2], [shoulder - 0.3, 6.55, 0.2], 0.55);
  for (const s of [-1, 1]) {
    t.ball(bone, 1.25, s * shoulder, 5.75, 0, 1);
    t.shape(hollow, [[s * (shoulder - 1.6), 7.3, -1.4], [s * (shoulder + 1.3), 7.0, -0.9], [s * (shoulder + 1.1), 5.6, -1.6], [s * (shoulder - 1.4), 4.6, -1.9], [s * (shoulder - 0.2), 6.6, -2.1]]);
    t.ball(moss, 0.75, s * (shoulder - 0.2), 6.75, -0.3, 0, [1.2, 0.45, 1]);
  }

  // --- On its back: a broken headstone, strapped on with a length of chain, its top snapped off at a slant.
  t.shape(stone, [[-2.4, 1.8, -2.1], [2.4, 1.8, -2.1], [-2.4, 1.8, -2.9], [2.4, 1.8, -2.9], [-2.4, 7.2, -2.3], [2.4, 6.1, -2.3], [-2.4, 7.2, -3.0], [2.4, 6.1, -3.0], [-1.2, 7.8, -2.4], [-1.2, 7.8, -3.0]]);
  t.box(tone(stone, -0.18), 2.2, 0.2, 0.08, 0, 5.2, -3.05);
  t.box(tone(stone, -0.18), 1.4, 0.2, 0.08, 0, 4.4, -3.05);
  for (const [y, tilt] of [[2.9, 0.15], [5.6, -0.2]] as const) {
    for (let i = -4; i <= 4; i++) t.ring(iron, 0.32, 0.09, i * 0.62, y + i * tilt * 0.3, -3.2 + Math.abs(i) * 0.12, [0, i % 2 ? HALF : 0, 0]);
  }

  // --- Arms: thick upper arm, an elbow knob, two forearm bones, and a fist that is a knot of knuckles; a broken shackle at each wrist.
  for (const [arm, side] of [[b.armR, -1], [b.armL, 1]] as const) {
    arm.loft(bone, [[0.4, 0.78, 0.78], [0, 0.88, 0.88], [-0.6, 0.62, 0.62], [-1.9, 0.56, 0.56], [-2.3, 0.8, 0.8]], 7);
    arm.ball(hollow, 0.9, 0, -2.35, -0.1);
    for (const x of [-0.26, 0.26]) arm.loft(x < 0 ? bone : hollow, [[-2.4, 0.5, 0.5], [-3.2, 0.36, 0.36], [-4.1, 0.4, 0.4], [-4.4, 0.55, 0.55]], 6, x, 0, 0);
    arm.ball(bone, 1.05, 0, -5.2, 0.15, 1, [1, 0.95, 1.05]);
    for (const x of [-0.6, -0.2, 0.2, 0.6]) arm.ball(hollow, 0.36, x, -5.75, 0.9);
    arm.ring(iron, 0.75, 0.2, 0, -4.1, 0, [HALF, 0, 0]);
    for (let i = 0; i < 3; i++) arm.ring(iron, 0.28, 0.08, side * 0.55, -4.5 - i * 0.48, 0.3, [0, i % 2 ? HALF : 0, 0]);
  }

  // --- The skull: big and heavy-browed, a crack across its crown, a square jaw of great teeth, and grave-light in its sockets.
  const h = b.head;
  h.loft(bone, [[1.4, 2.6, 2.4, 0.5], [2.3, 3.2, 2.95, 0.3], [3.6, 3.4, 3.15, 0], [5.0, 3.3, 3.05, -0.1], [5.9, 2.6, 2.5, -0.15], [6.4, 1.1, 1.1, -0.15]], 10);
  h.shape(hollow, sym([[3.2, 4.35, 2.55], [3.2, 4.9, 2.4], [0, 4.6, 3.2], [0, 5.15, 3.0], [2.6, 4.2, 3.0]]));
  h.loft(hollow, [[-0.2, 2.1, 1.6, 1.05], [0.45, 2.55, 1.95, 0.9], [1.65, 2.55, 2.1, 0.65]], 8);
  for (const x of [-1.6, -0.8, 0, 0.8, 1.6]) h.shape(bone, [[x - 0.32, 1.5, 2.15], [x + 0.32, 1.5, 2.15], [x - 0.28, 1.5, 2.75 - Math.abs(x) * 0.2], [x + 0.28, 1.5, 2.75 - Math.abs(x) * 0.2], [x, 0.55, 2.5 - Math.abs(x) * 0.2]]);
  for (const s of [-1, 1]) {
    h.ball(OUTLINE, 1.05, s * 1.35, 3.5, 2.7, 1, [0.9, 0.85, 0.5]);
    h.glowBall(light, 0.42, s * 1.35, 3.45, 2.95);
  }
  h.shape(OUTLINE, sym([[0.45, 2.55, 2.5], [0.45, 2.55, 3.15], [0, 1.85, 2.5], [0, 1.85, 3.2]]));
  h.shape(OUTLINE, [[-0.6, 6.1, 1.4], [-0.3, 6.15, 1.4], [0.5, 5.5, 2.45], [0.75, 5.0, 2.8], [0.6, 5.05, 2.85]]);

  return { parts, animate: stooped(b, 0.22, 0.06), acts: true, getUp: BIPED_GET_UP };
}

/** A quarter turn, for links of chain set across each other. */
const HALF = Math.PI / 2;
