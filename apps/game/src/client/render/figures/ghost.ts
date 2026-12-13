// Ghosts.

import * as THREE from "three";
import { Anim, GRASP, HURL, STRIDE, WAIL, along } from "./acts";
import { lengthwise } from "./beastKit";
import { Pt } from "./geometry";
import { HALF_PI } from "./palette";
import { Part } from "./part";
import { Rig } from "./rig";

/**
 * A ghost of the Haunted Caverns: a pale hooded shape with a ragged hem, hollow eyes and reaching hands,
 * hanging in the air. What sets one ghost apart from another is in `look` (GhostLook).
 */
interface GhostLook {
  /** The tarnished crown of whoever it was in life. */
  crown?: string;
  /** A gem set in the front of the crown, glowing. */
  gem?: string;
  /** Ice on it: shards stand from its shoulders and back, and it is the cold light in its eyes. */
  rime?: string;
  /** A light burning in its eyes (rime's light when not said). */
  glare?: string;
  /** A high collar standing up behind its head and a cape down its back: the state it kept in life. */
  mantle?: string;
  /** Iron on its wrists, each with a broken chain hanging from it: what binds it here. */
  shackles?: string;
}
export function ghost(top: THREE.Group, pale = "#dfe8f2", shade = "#a7b6cc", eye = "#24203a", look: GhostLook = {}): Rig {
  const { crown, rime, mantle, shackles } = look;
  const glare = look.glare ?? rime;
  const parts: Part[] = [];
  const body = (parts[0] = new Part(top, 0, 2, 0));
  // One shape from the hem up over a round head, narrowing at the neck.
  body.loft(pale, [[4.2, 4.6, 4.5], [6.5, 4.3, 4.2, 0.05], [9.5, 3.75, 3.65, 0.15], [11.4, 3.7, 3.6, 0.15], [13.4, 3.9, 3.8, 0.05], [15.3, 3.1, 3, -0.1], [16.2, 1.75, 1.7, -0.15], [16.55, 0.4, 0.4, -0.15]], 10);
  // The ragged hem: tatters hanging below it, long and short by turns.
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * Math.PI * 2;
    const half = Math.PI / 10;
    const long = i % 2 === 1;
    const at = (turn: number, r: number, y: number): Pt => [Math.sin(a + turn) * r, y, Math.cos(a + turn) * r];
    body.shape(long ? shade : pale, [at(-half, 4.62, 4.6), at(half, 4.62, 4.6), at(0, 3.5, 4.6), at(0, 4.3, 5.2), at(long ? 0.12 : -0.1, 4.15, long ? 1.3 : 2.2)]);
  }
  for (const s of [-1, 1]) body.ball(eye, 1, s * 1.5, 13, 3.35, 1, [0.92, 1.12, 0.55]);
  body.ball(eye, 1, 0, 10.2, 3.42, 1, [1.15, 0.8, 0.5]);
  if (glare) for (const s of [-1, 1]) body.glowBall(glare, 0.55, s * 1.5, 13, 3.72);
  if (mantle) {
    // The cape: from the shoulders to the hem, widening as it falls, over the back only (half a turn about y puts a
    // front loft behind). Its top is closed to its middle, so it stops below the head, inside the shoulders.
    body.frontLoft(mantle, [[4.4, 4.85, 4.75, 0.05], [7, 4.5, 4.4, 0.05], [10, 3.98, 3.88, 0.12], [12.4, 3.98, 3.88, 0.1]], [1.25, 1.2, 1.15, 1.25], 10, [0, Math.PI, 0]);
    // The collar: thin panels standing round the back of the neck and flaring out, each rising to a point, so
    // it is open above and the head shows through (a loft would be closed over the top of the head).
    for (let i = 0; i < 7; i++) {
      // As wide round as the cape's top (1.25 either side of straight back), so the two meet edge to edge.
      const a = Math.PI + (i - 3) * 0.33;
      const at = (r: number, y: number, turn = 0): Pt => [Math.sin(a + turn) * r, y, Math.cos(a + turn) * r];
      const panel = (out: number): Pt[] => [at(3.95 + out, 12.3, -0.26), at(3.95 + out, 12.3, 0.26), at(4.85 + out, 15.9, -0.3), at(4.85 + out, 15.9, 0.3), at(5.05 + out, 16.9 - Math.abs(i - 3) * 0.2)];
      body.shape(mantle, [...panel(0), ...panel(0.3)]);
    }
  }
  if (rime) {
    // Shards of ice round the shoulders and down the back (not the front, where the arms reach), long and short by turns.
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + (i - 3) * 0.42;
      const long = i % 2 === 0 ? 3.4 : 2.1;
      const y = 10.6 + (i % 2) * 0.9;
      const at = (r: number, h: number, turn = 0): Pt => [Math.sin(a + turn) * r, h, Math.cos(a + turn) * r + 0.1];
      body.shape(rime, [at(3.3, y - 0.7, -0.14), at(3.3, y - 0.7, 0.14), at(3.3, y + 0.5), at(2.9, y), at(3.9 + long, y + long * 0.75)]);
    }
  }
  if (crown) {
    body.loft(crown, [[15.3, 3.15, 3.05, -0.1], [16.2, 3, 2.92, -0.12]], 8);
    for (let i = 0; i < 4; i++) {
      const a = i * HALF_PI + 0.4;
      const at = (r: number, y: number, turn = 0): Pt => [Math.sin(a + turn) * r, y, Math.cos(a + turn) * r - 0.1];
      body.shape(crown, [at(3.05, 16.1, -0.3), at(3.05, 16.1, 0.3), at(2.6, 16.1), at(2.85, 17.55)]);
    }
    if (look.gem) body.glowBall(look.gem, 0.5, 0, 15.75, 3.12);
  }
  const arms = [-1, 1].map((s) => {
    const arm = (parts[parts.length] = new Part(body.joint, s * 3.6, 9.6, 1));
    // A sleeve reaching forward, flaring at the cuff, and a pale hand with long fingers.
    lengthwise(arm, shade, [[-0.6, 1, 1], [1.5, 0.92, 0.88], [3.6, 0.82, 0.78], [4.4, 1.02, 0.95]], 6);
    arm.shape(pale, [[-0.7, 0.35, 4.2], [0.7, 0.35, 4.2], [-0.7, -0.45, 4.2], [0.7, -0.45, 4.2], [-0.75, 0.05, 5.55], [0, 0.2, 5.95], [0.75, 0.05, 5.55], [0, -0.55, 5.3]]);
    if (shackles) {
      // A cuff of iron round the sleeve, and a few links hanging from it, each turned across the last, ending broken.
      arm.ring(shackles, 1.02, 0.24, 0, 0, 3.05);
      for (let i = 0; i < 4; i++) arm.ring(shackles, 0.36, 0.11, 0, -1.4 - i * 0.6, 3.05 - i * 0.08, i % 2 ? [0, HALF_PI, 0] : undefined);
    }
    return arm;
  });
  const animate = (a: Anim) => {
    // A wail swells it and a grasp stretches its arms: back to size, unless one is under way.
    body.joint.scale.setScalar(1);
    for (const arm of arms) arm.joint.scale.set(1, 1, 1);
    if (a.lying) {
      top.rotation.set(-HALF_PI, 0, 0);
      top.position.set(0, 4.2, 10);
      return;
    }
    const hover = Math.sin(a.t * 1.8) * 0.7 + 0.7;
    const drift = (i: number) => Math.sin(a.t * 1.3 + i * 2) * 0.15;
    if (a.act?.kind === "grasp") {
      // Drawn up and back, then surged in at the target, leaning into it with its arms out level, stretched long.
      const t = a.act.t;
      top.rotation.set(along(GRASP.lean, t), 0, 0);
      top.position.set(0, hover + along(GRASP.rise, t), along(GRASP.step, t) * STRIDE * 0.5 * a.scale);
      const stretch = along(GRASP.stretch, t);
      arms.forEach((arm, i) => {
        arm.joint.rotation.set(along(GRASP.arms, t) + drift(i) * 0.3, 0, 0);
        arm.joint.scale.set(1, 1, stretch);
      });
      return;
    }
    if (a.act?.kind === "hurl") {
      // Risen and leaning back, arms high overhead and drawn together, then flung forward and down level at the mark.
      const t = a.act.t;
      top.rotation.set(along(HURL.lean, t), 0, 0);
      top.position.set(0, hover + along(HURL.rise, t), along(HURL.step, t) * STRIDE * 0.5 * a.scale);
      arms.forEach((arm, i) => arm.joint.rotation.set(along(HURL.arms, t) + drift(i) * 0.3, (i === 0 ? -1 : 1) * along(HURL.wide, t), 0));
      return;
    }
    if (a.act?.kind === "wail") {
      // Huddled in, then flung up and back, arms up and wide, swelling and trembling as it screams.
      const t = a.act.t;
      const shake = along(WAIL.shake, t);
      const tremble = (k: number) => shake * Math.sin(t * 61 + k) * 0.05;
      top.rotation.set(along(WAIL.lean, t) + tremble(0), 0, tremble(1.7));
      top.position.set(tremble(3) * 6, hover + along(WAIL.rise, t), 0);
      body.joint.scale.setScalar(along(WAIL.swell, t));
      arms.forEach((arm, i) => {
        const s = i === 0 ? -1 : 1;
        arm.joint.rotation.set(along(WAIL.lift, t) + tremble(i * 2.3) * 2, s * along(WAIL.wide, t), 0);
      });
      return;
    }
    top.rotation.set(a.strike * 0.35, 0, 0);
    top.position.set(0, hover, 0);
    arms.forEach((arm, i) => arm.joint.rotation.set(-0.25 + drift(i) - a.strike * 0.6, 0, 0));
  };
  return { parts, animate, clean: true, spectral: true };
}
