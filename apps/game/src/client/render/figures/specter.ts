// The Specter: the dead's other heavy, a ghastly spirit, half a skeleton and half smoke.

import * as THREE from "three";
import { Anim, GRASP, HURL, Keys, STRIDE, WAIL, along } from "./acts";
import { lengthwise, strut } from "./beastKit";
import { Pt, sym } from "./geometry";
import { HALF_PI, OUTLINE } from "./palette";
import { Part } from "./part";
import { Rig } from "./rig";

/**
 * What a Specter is made of: the ash-violet smoke of its body and the darker smoke deep in it, the torn grey-violet shroud
 * over its shoulders, old bone, the dark of its hollows, and the sallow corpse-candle light in its eyes and its chest.
 */
export const SPECTER = { smoke: "#6c6585", deep: "#2b2638", shroud: "#4a4460", rag: "#5c5676", bone: "#dcd6c4", hollow: "#9e9784", candle: "#ffe27a", soul: "#fff3c4" };

/**
 * How a Specter shows its face (a wail, for it: Terrifying Visage), over the same turns as a ghost's wail (WAIL): it shrinks back
 * and draws its arms in, then at `peak` thrusts its face out at them, the skull swelling (`swell`) and its jaw dropping wide
 * open (`jaw`, radians), its arms flung out wide behind it, trembling as it holds it, and settles back by `over`.
 */
export const VISAGE_ACT = {
  peak: WAIL.peak,
  over: WAIL.over,
  lean: [[0, 0], [0.28, -0.3], [0.38, 0.45], [1.0, 0.4], [1.35, 0]] as Keys,
  step: [[0, 0], [0.28, -0.4], [0.38, 0.7], [1.0, 0.6], [1.35, 0]] as Keys,
  rise: [[0, 0], [0.28, 0.9], [0.38, 0.2], [1.0, 0.3], [1.35, 0]] as Keys,
  swell: [[0, 1], [0.28, 0.9], [0.38, 1.5], [1.0, 1.42], [1.35, 1]] as Keys,
  jaw: [[0, 0.08], [0.28, 0], [0.38, 1.15], [1.0, 1.05], [1.35, 0.08]] as Keys,
  arms: [[0, 0.9], [0.28, 1.4], [0.38, -0.6], [1.0, -0.5], [1.35, 0.9]] as Keys,
  wide: [[0, 0.15], [0.28, -0.2], [0.38, 1.25], [1.0, 1.2], [1.35, 0.15]] as Keys,
  shake: WAIL.shake,
};

/**
 * A Specter: a gaunt spirit the height of a tall man, hanging off the ground. Below its ribs it is only smoke, a tail
 * of it curling back to a wisp. Its ribcage stands bare over the dark smoke of its chest, a corpse-candle light burning
 * behind it; its arms are long bare bone ending in claws as long as knives, a torn shroud over its shoulders streaming
 * out behind it. Its head is a long skull, no hood, its sockets lit sallow yellow, its jaw hung loose (it drops wide when it
 * shows its face), strands of smoke streaming back off its crown. Three small soul-lights circle its waist.
 */
export function specter(top: THREE.Group): Rig {
  const { smoke, deep, shroud, rag, bone, hollow, candle, soul } = SPECTER;
  const parts: Part[] = [];
  const body = (parts[0] = new Part(top, 0, 2.5, 0));

  // --- The tail: smoke from its waist down, narrowing and curling back to a wisp. Its own joint, so it can sway.
  const tail = (parts[parts.length] = new Part(body.joint, 0, 8.4, 0));
  tail.loft(smoke, [[-8.2, 0.12, 0.12, -2.8], [-7.2, 0.5, 0.45, -2.5], [-5.6, 1.1, 1.0, -1.6], [-3.8, 1.7, 1.5, -0.8], [-1.9, 2.2, 1.9, -0.25], [0, 2.5, 2.05, 0]], 9);
  // Darker smoke wound through it, and tatters of it peeling off.
  tail.loft(deep, [[-6.4, 0.5, 0.45, -1.9], [-4.2, 1.2, 1.1, -1.0], [-2.0, 1.75, 1.55, -0.3], [-0.2, 2.1, 1.8, 0]], 7, 0, 0, 0.12);
  for (let i = 0; i < 5; i++) {
    const a = ((i + 0.5) / 5) * Math.PI * 2;
    const at = (r: number, y: number, turn = 0): Pt => [Math.sin(a + turn) * r, y, Math.cos(a + turn) * r * 0.85 - 0.6];
    tail.shape(i % 2 ? smoke : rag, [at(1.7, -2.2, -0.25), at(1.7, -2.2, 0.25), at(1.4, -1.4), at(2.6, -4.6 - (i % 2) * 1.2, 0.1)]);
  }

  // --- The chest: dark smoke filling a gaunt ribcage, the ribs standing out bare over it.
  body.loft(deep, [[8.0, 2.4, 1.9], [9.2, 1.95, 1.55], [10.5, 2.45, 1.8], [11.7, 3.0, 2.0], [12.5, 3.1, 1.9], [13.1, 1.2, 1.0]], 9);
  // The corpse-candle light behind the ribs.
  body.glowBall(candle, 0.75, 0, 10.6, 0.9, 1, [1, 1.25, 0.8]);
  // Five ribs a side, narrow and long, sweeping round from the spine to a thin breastbone.
  ([[9.3, 2.0], [10.0, 2.35], [10.75, 2.65], [11.5, 2.9], [12.2, 2.95]] as const).forEach(([y, w], n) => {
    for (const s of [-1, 1]) {
      const at = (k: number): Pt => {
        const a = Math.PI * (1 - k);
        return [s * Math.sin(a) * w, y - 0.5 * k, Math.cos(a) * 1.75 + 0.15];
      };
      const steps = [0, 0.3, 0.6, 0.88];
      for (let i = 0; i + 1 < steps.length; i++) strut(body, n % 2 ? hollow : bone, at(steps[i]), at(steps[i + 1]), 0.17, 0.17, 5);
    }
  });
  strut(body, bone, [0, 9.4, 1.75], [0, 12.6, 1.8], 0.2, 0.26, 5);
  // Collarbones out to sharp shoulder knobs, and a neck of three knuckled bones.
  strut(body, bone, [-3.1, 12.7, 0.3], [3.1, 12.7, 0.3], 0.22, 0.22, 5);
  for (const s of [-1, 1]) body.ball(bone, 0.62, s * 3.1, 12.5, 0.2, 1);
  for (let i = 0; i < 3; i++) body.ball(i % 2 ? hollow : bone, 0.42 - i * 0.04, 0, 13.25 + i * 0.45, 0, 1, [1, 0.7, 1]);

  // --- The shroud: torn grey-violet cloth over its shoulders and down its back, ragged at the hem.
  body.frontLoft(shroud, [[8.6, 3.0, 2.6, -0.2], [10.6, 3.25, 2.5, -0.1], [12.4, 3.6, 2.4, 0], [13.3, 2.0, 1.6, 0]], [1.4, 1.35, 1.3, 1.35], 9, [0, Math.PI, 0]);
  for (let i = 0; i < 6; i++) {
    const a = Math.PI + (i - 2.5) * 0.42;
    const at = (r: number, y: number, turn = 0): Pt => [Math.sin(a + turn) * r, y, Math.cos(a + turn) * r * 0.85];
    body.shape(i % 2 ? rag : shroud, [at(3.0, 8.7, -0.18), at(3.0, 8.7, 0.18), at(2.7, 9.3), at(3.2, 6.6 - (i % 3) * 0.9, 0.06)]);
  }
  // Long streamers of it off each shoulder, on joints of their own, to stream out behind it.
  const streamers = [-1, 1].map((s) => {
    const st = (parts[parts.length] = new Part(body.joint, s * 2.6, 12.3, -0.8));
    st.shape(rag, [[-0.5, 0.2, 0], [0.5, 0.2, 0], [-0.4, -0.2, -0.2], [0.45, -0.3, -0.2], [s * 0.6, -3.0, -3.2], [s * 0.2, -4.4, -4.6]]);
    st.shape(shroud, [[-0.4, 0, 0.05], [0.4, -0.1, 0.05], [-s * 0.2, -2.0, -2.4], [-s * 0.5, -3.6, -2.9]]);
    return st;
  });

  // --- The head: a long skull, no hood, on a joint of its own (it thrusts out and swells as it shows its face).
  const head = (parts[parts.length] = new Part(body.joint, 0, 14.4, 0.35));
  head.loft(bone, [[0.4, 1.15, 1.25, 0.25], [1.4, 1.75, 1.85, 0.05], [2.8, 1.95, 2.05, -0.1], [4.0, 1.7, 1.8, -0.25], [4.7, 0.6, 0.65, -0.3]], 9);
  // Cheekbones standing out sharp, and the hollows under them.
  for (const s of [-1, 1]) {
    head.shape(bone, [[s * 1.1, 1.75, 1.6], [s * 1.75, 1.95, 1.0], [s * 1.5, 1.3, 1.3], [s * 1.2, 1.4, 1.7]]);
    head.ball(hollow, 0.45, s * 1.15, 1.15, 1.35, 0, [1, 1.3, 0.6]);
  }
  // Deep sockets, a corpse-candle light burning far back in each, and the hole where the nose was.
  for (const s of [-1, 1]) {
    head.ball(OUTLINE, 0.68, s * 0.72, 2.35, 1.6, 1, [0.95, 1.15, 0.55]);
    head.glowBall(candle, 0.26, s * 0.72, 2.3, 1.88);
  }
  head.shape(OUTLINE, sym([[0.25, 1.75, 1.9], [0, 1.25, 1.98], [0, 1.9, 1.95]]));
  // The upper teeth, long in a lipless mouth.
  for (const x of [-0.75, -0.45, -0.15, 0.15, 0.45, 0.75]) head.box(bone, 0.24, 0.55, 0.2, x, 0.55, 1.45 - Math.abs(x) * 0.25);
  // Strands of smoke streaming back off its crown.
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 0.55;
    head.shape(i % 2 ? smoke : rag, [[x - 0.3, 4.2 - Math.abs(x) * 0.3, -0.4], [x + 0.3, 4.2 - Math.abs(x) * 0.3, -0.4], [x, 4.4, 0.2], [x * 1.4, 3.0 - (i % 2) * 0.8, -3.8 - (i % 3) * 0.6]]);
  }
  // The jaw, hinged at the back of the skull: long and narrow, with its own long teeth. It hangs a little open.
  const jaw = (parts[parts.length] = new Part(head.joint, 0, 0.75, 0.2));
  jaw.shape(bone, sym([[1.25, 0.1, -0.4], [1.15, -0.25, 0.8], [0.55, -1.15, 1.25], [0, -1.3, 1.35], [1.25, 0.25, -0.1], [0.5, -0.75, 1.3], [0, -0.85, 1.45]]));
  for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) jaw.box(bone, 0.22, 0.5, 0.18, x, -0.5, 1.2 - Math.abs(x) * 0.25);

  // --- Arms: long bare bone, a rag of sleeve at the shoulder, and four claws as long as knives on each hand.
  const arms = [-1, 1].map((s) => {
    const arm = (parts[parts.length] = new Part(body.joint, s * 3.15, 12.2, 0.3));
    lengthwise(arm, bone, [[-0.4, 0.42, 0.42], [2.3, 0.28, 0.28], [2.7, 0.4, 0.4], [5.1, 0.24, 0.24], [5.5, 0.36, 0.36]], 6);
    lengthwise(arm, rag, [[-0.7, 0.85, 0.85], [1.4, 0.72, 0.68], [2.6, 0.95, 0.8]], 6);
    arm.ball(hollow, 0.55, 0, 0, 5.8, 0, [1.2, 0.6, 1]);
    for (const k of [-1.5, -0.5, 0.5, 1.5]) {
      const x = k * 0.3;
      strut(arm, bone, [x, 0, 5.9], [x * 1.9, -0.5 - Math.abs(k) * 0.1, 8.4 - Math.abs(k) * 0.35], 0.11, 0.05, 4);
    }
    return arm;
  });

  // --- Three soul-lights circling its waist.
  const souls = [0, 1, 2].map(() => {
    const p = (parts[parts.length] = new Part(body.joint, 0, 9, 0));
    p.glowBall(soul, 0.3, 0, 0, 0, 1);
    p.glowBall(candle, 0.5, 0, 0, 0, 0);
    return p;
  });

  const animate = (a: Anim) => {
    // A face shown swells the skull and a grasp stretches an arm: back to size, unless one is under way.
    head.joint.scale.setScalar(1);
    for (const arm of arms) arm.joint.scale.set(1, 1, 1);
    // The idle stir of it: the tail swaying, the streamers lifting, the jaw working slowly, the head tilting.
    tail.joint.rotation.set(-0.05 + Math.sin(a.t * 1.4) * 0.12, 0, Math.sin(a.t * 1.1) * 0.08);
    streamers.forEach((st, i) => st.joint.rotation.set(-0.15 + Math.sin(a.t * 2.1 + i * 1.7) * 0.18, 0, (i === 0 ? -1 : 1) * Math.sin(a.t * 1.6 + i) * 0.1));
    souls.forEach((p, i) => {
      const turn = a.t * 1.2 + (i * Math.PI * 2) / 3;
      p.joint.position.set(Math.cos(turn) * 3.4, 8.6 + Math.sin(a.t * 2 + i * 1.9) * 0.7, Math.sin(turn) * 2.8);
    });
    jaw.joint.rotation.set(0.08 + Math.sin(a.t * 0.9) * 0.05, 0, 0);
    head.joint.rotation.set(0, 0, Math.sin(a.t * 0.7) * 0.06);
    if (a.lying) {
      top.rotation.set(-HALF_PI, 0, 0);
      top.position.set(0, 4.2, 10);
      return;
    }
    const hover = Math.sin(a.t * 1.6) * 0.6 + 1;
    const drift = (i: number) => Math.sin(a.t * 1.3 + i * 2) * 0.12;
    const t = a.act?.t ?? 0;
    if (a.act?.kind === "grasp") {
      // Ghastly Touch: drawn up and back, then surging in at the target, its right hand alone thrust out long, claws
      // spread at their heart; the other arm swept back, its head jutting in and its jaw dropping a little.
      top.rotation.set(along(GRASP.lean, t), 0, 0);
      top.position.set(0, hover + along(GRASP.rise, t), along(GRASP.step, t) * STRIDE * 0.5 * a.scale);
      arms[0].joint.rotation.set(along(GRASP.arms, t), 0.15, 0);
      arms[0].joint.scale.set(1, 1, along(GRASP.stretch, t));
      arms[1].joint.rotation.set(1.1 - along(GRASP.lean, t), -0.5, 0);
      head.joint.rotation.x = along(GRASP.lean, t) * 0.6;
      jaw.joint.rotation.x = 0.08 + Math.max(0, along(GRASP.stretch, t) - 1) * 0.6;
      return;
    }
    if (a.act?.kind === "hurl") {
      // Enfeebling Curse: it rises, both clawed hands drawn up before its face, fingers hooked, its head bowed over
      // them as it mutters; then it thrusts them out at the target together, head flung up, jaw dropped.
      top.rotation.set(along(HURL.lean, t), 0, 0);
      top.position.set(0, hover + along(HURL.rise, t), along(HURL.step, t) * STRIDE * 0.5 * a.scale);
      const raise = along(HURL.arms, t);
      arms.forEach((arm, i) => arm.joint.rotation.set(raise * 0.7 + drift(i) * 0.3, (i === 0 ? 1 : -1) * (0.45 - along(HURL.wide, t)), 0));
      const gather = Math.max(0, -raise) / 1.7;
      head.joint.rotation.x = gather * 0.5 - Math.max(0, along(HURL.lean, t)) * 0.4;
      jaw.joint.rotation.x = 0.08 + Math.max(0, along(HURL.lean, t)) * 0.9;
      return;
    }
    if (a.act?.kind === "wail") {
      // Terrifying Visage: shrunk back, then its face thrust out at them, the skull swelling, the jaw dropped wide,
      // arms flung out behind, trembling as it holds it (VISAGE_ACT).
      const shake = along(VISAGE_ACT.shake, t);
      const tremble = (k: number) => shake * Math.sin(t * 67 + k) * 0.05;
      top.rotation.set(along(VISAGE_ACT.lean, t) + tremble(0), 0, tremble(1.7));
      top.position.set(tremble(3) * 6, hover + along(VISAGE_ACT.rise, t), along(VISAGE_ACT.step, t) * STRIDE * 0.5 * a.scale);
      head.joint.scale.setScalar(along(VISAGE_ACT.swell, t));
      head.joint.rotation.set(along(VISAGE_ACT.lean, t) * 0.4 + tremble(2.2), 0, tremble(4.1) * 2);
      jaw.joint.rotation.x = along(VISAGE_ACT.jaw, t) + tremble(5) * 3;
      arms.forEach((arm, i) => arm.joint.rotation.set(along(VISAGE_ACT.arms, t) + tremble(i * 2.3) * 2, (i === 0 ? -1 : 1) * along(VISAGE_ACT.wide, t), 0));
      return;
    }
    top.rotation.set(a.strike * 0.35, 0, 0);
    top.position.set(0, hover, 0);
    // At rest its arms hang down before it, claws loose, stirring.
    arms.forEach((arm, i) => arm.joint.rotation.set(0.95 + drift(i) - a.strike * 0.8, (i === 0 ? 1 : -1) * 0.12, 0));
  };
  return { parts, animate, clean: true, spectral: true, head: head.joint };
}
