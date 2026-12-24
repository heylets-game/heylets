// The Huntsman: a flat, long-legged spider that runs like a crab.

import * as THREE from "three";
import { Anim, FANG, Keys, WEB, along } from "./acts";
import { Span, lengthwise, strut } from "./beastKit";
import { LegPlan, band, crawlerLegs, curlLeg, fur, hide, onHide, patchOn, sinceHit, standLeg, traceOn, walk } from "./crawlerKit";
import { GEAR } from "./palette";
import { Part } from "./part";
import { Rig } from "./rig";

/** Its colours: the grey-brown of its body and legs, lighter on its back, the dark and the pale it is mottled with, its jaws, and its eyes. */
export interface HuntsmanCoat {
  body: string;
  back: string;
  dark: string;
  pale: string;
  jaws: string;
  eyes: string;
}
const COAT: HuntsmanCoat = { body: "#776a5b", back: "#94866f", dark: "#3a3028", pale: "#cdbfa4", jaws: "#5a2f22", eyes: "#ffe9a0" };

/** Front to back, all laid out to the sides, knees leant over toward the tail so the tips sweep forward. The second pair is the longest. */
const LEGS: readonly LegPlan[] = [
  { z: 1.4, x: 1.8, yaw: 0.58, reach: 10.4, long: 1.02, tilt: 0.85 },
  { z: 0.6, x: 2.2, yaw: 1.1, reach: 11.4, long: 1.1, tilt: 0.85 },
  { z: -0.3, x: 2.2, yaw: 1.72, reach: 10.2, long: 0.98, tilt: 0.8 },
  { z: -1.1, x: 1.8, yaw: 2.36, reach: 10.2, long: 0.98, tilt: 0.7 },
];
/** A patter: twice the usual steps, short and barely off the ground. */
const SKITTER = { stride: 2.1, lift: 1.2, duty: 0.5, cadence: 2, lag: 0.07 };
/** Its fang strike, landing when any spider's does (FANG): it presses itself flat, then springs in low with its first two pairs of legs thrown open (`open`) and shut round the target (`grab`). */
const SPRING = {
  rear: [[0, 0], [0.14, -0.25], [0.28, 1], [FANG.hit, -0.4], [0.5, -0.35], [0.76, 0], [FANG.over, 0]] as Keys,
  sink: [[0, 0], [0.16, -0.9], [0.3, 0.5], [FANG.hit, -0.2], [0.76, 0], [FANG.over, 0]] as Keys,
  reach: [[0, 0], [0.2, -0.5], [FANG.hit, 1], [0.52, 0.95], [0.78, 0], [FANG.over, 0]] as Keys,
  open: [[0, 0], [0.14, 0.15], [0.28, 1], [FANG.hit, 0.2], [0.55, 0.08], [0.76, 0], [FANG.over, 0]] as Keys,
  grab: [[0, 0], [0.28, 0], [FANG.hit, 1], [0.54, 0.9], [0.76, 0], [FANG.over, 0]] as Keys,
  gape: [[0, 0], [0.26, 1], [FANG.hit, -0.35], [0.52, -0.35], [0.76, 0], [FANG.over, 0]] as Keys,
};
/** Hit, it is flat on the ground at once and flicked back and round, and as quickly up again. */
const START = {
  over: 0.42,
  sink: [[0, 0], [0.05, -0.95], [0.18, -0.8], [0.42, 0]] as Keys,
  back: [[0, 0], [0.07, -1.7], [0.2, -1.2], [0.42, 0]] as Keys,
  turn: [[0, 0], [0.06, 0.2], [0.2, -0.05], [0.42, 0]] as Keys,
};

/**
 * A huntsman spider, eyes toward +z: a body as flat as a flagstone, mottled grey-brown with a dark streak down its long
 * abdomen, two rows of eyes across the front of it over short stout jaws, and very long banded legs laid out to either side
 * like a crab's, their knees low and leant back.
 */
export function huntsman(top: THREE.Group, coat: HuntsmanCoat = COAT): Rig {
  const parts: Part[] = [];
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => (parts[parts.length] = new Part(parent, x, y, z));
  const [cy, cz] = [2.7, 1.3];
  const chest = part(top, 0, cy, cz);
  const plate: Span[] = [[-2.3, 1.1, 0.5], [-1.5, 2.2, 0.82, 0.05], [-0.2, 2.7, 1, 0.1], [1, 2.6, 0.98, 0.1], [1.9, 2.1, 0.85, 0.1], [2.5, 1.3, 0.6, 0.05]];
  lengthwise(chest, coat.body, plate, 12);
  hide(chest, coat.back, plate, 12, -1.9, 1.7, -1.15, 1.15, 0.09);
  hide(chest, coat.dark, plate, 12, -1.9, 1.8, Math.PI - 0.9, Math.PI + 0.9, 0.08);
  // Dark rays out from the middle of its back, and a pale band under the eyes.
  for (const s of [-1, 1]) for (const [z, a] of [[1.2, 0.7], [0, 1], [-1.4, 0.8]] as const) traceOn(chest, coat.dark, plate, [[-0.4, s * 0.1], [z, s * a]], 0.1, 0.12);
  chest.box(coat.pale, 2.3, 0.26, 0.4, 0, -0.12, 2.42);
  // Eight eyes in two rows: four across the brow, the outer ones bigger, and four wider set behind them.
  for (const s of [-1, 1]) {
    chest.glowBall(coat.eyes, 0.2, ...onHide(plate, 2.42, s * 0.4));
    chest.glowBall(coat.eyes, 0.29, ...onHide(plate, 2.36, s * 1.05));
    chest.glowBall(coat.eyes, 0.18, ...onHide(plate, 1.86, s * 0.35));
    chest.glowBall(coat.eyes, 0.23, ...onHide(plate, 1.8, s * 1));
  }
  const JAW: Span[] = [[-0.5, 0.5, 0.5], [0.3, 0.66, 0.7, -0.05], [1, 0.55, 0.6, -0.2], [1.35, 0.3, 0.35, -0.3]];
  const jaws = [-1, 1].map((s) => {
    const jaw = part(chest.joint, s * 0.6, -0.3, 2.3);
    lengthwise(jaw, coat.jaws, JAW, 8);
    strut(jaw, GEAR.bone, [0, -0.5, 1], [-s * 0.25, -1.55, 0.95], 0.22, 0.04, 6);
    return jaw;
  });
  const PALP: Span[] = [[0, 0.3, 0.3], [1.6, 0.34, 0.34], [3, 0.26, 0.26], [3.3, 0.12, 0.12]];
  const palps = [-1, 1].map((s) => {
    const palp = part(chest.joint, s * 1.5, -0.2, 2);
    palp.joint.rotation.order = "YXZ";
    lengthwise(palp, coat.body, PALP, 6);
    band(palp, coat.dark, PALP, 1.3, 1.9, 0.07, 6);
    return { palp, s };
  });
  // The abdomen: long, flat and narrower than its chest is broad.
  const sac: Span[] = [[-6.8, 0.4, 0.32, 0.1], [-6.2, 1.25, 0.65, 0.15], [-4.8, 2.1, 1, 0.2], [-3, 2.35, 1.12, 0.2], [-1.3, 1.85, 0.92, 0.12], [0, 0.95, 0.5, 0.02], [0.4, 0.6, 0.38]];
  const belly = part(chest.joint, 0, 0.05, -2.1);
  lengthwise(belly, coat.body, sac, 12);
  hide(belly, coat.back, sac, 12, -6, -0.6, -1.2, 1.2, 0.09);
  hide(belly, coat.dark, sac, 12, -5.8, -0.8, Math.PI - 0.8, Math.PI + 0.8, 0.08);
  patchOn(belly, coat.dark, sac, [[-0.9, -0.16], [-0.9, 0.16], [-2.9, 0.2], [-3.7, 0], [-2.9, -0.2]], 0.5);
  for (const z of [-4.1, -4.9, -5.6]) for (const s of [-1, 1]) traceOn(belly, coat.dark, sac, [[z + 0.3, 0], [z - 0.25, s * 0.6]], 0.12, 0.12);
  for (const [z, a, size, color] of [[-1.7, 0.75, 0.3, coat.pale], [-2, -0.8, 0.34, coat.dark], [-2.9, 0.85, 0.36, coat.dark], [-3.1, -0.7, 0.3, coat.pale], [-4.2, 0.95, 0.3, coat.pale], [-4.4, -1, 0.32, coat.dark]] as const)
    patchOn(belly, color, sac, [[z + size, a], [z + size * 0.2, a + size * 0.8], [z - size, a + size * 0.2], [z - size * 0.3, a - size * 0.7]], 0.4);
  fur(belly, coat.pale, sac, { from: -6.2, to: -1, rows: 6, round: 2, len: 0.4, thick: 0.1, lie: -0.35, arc: [1.2, 1.9] });
  fur(belly, coat.pale, sac, { from: -6.2, to: -1, rows: 6, round: 2, len: 0.4, thick: 0.1, lie: -0.35, arc: [-1.9, -1.2] });

  const legs = crawlerLegs(top, parts, {
    hip: [cy - 0.15, cz],
    bones: { femur: 5.2, tibia: 5.9, tarsus: 3.6 },
    slope: 0.36,
    sole: 0.12,
    plans: LEGS,
    draw(bone, p, len) {
      if (bone === "femur") {
        const spans: Span[] = [[-0.3, 0.5, 0.48], [0.9, 0.66, 0.58], [len * 0.7, 0.58, 0.5], [len, 0.44, 0.42]];
        lengthwise(p, coat.body, spans, 8);
        for (const [from, to] of [[0.3, 0.44], [0.62, 0.78]]) band(p, coat.dark, spans, len * from, len * to, 0.07);
      } else if (bone === "tibia") {
        const spans: Span[] = [[0, 0.44, 0.42], [1, 0.5, 0.46], [len * 0.6, 0.42, 0.4], [len, 0.32, 0.32]];
        p.ball(coat.dark, 0.54, 0, 0, 0, 1);
        lengthwise(p, coat.body, spans, 8);
        band(p, coat.pale, spans, len * 0.2, len * 0.3, 0.07);
        band(p, coat.dark, spans, len * 0.38, len * 0.54, 0.07);
        band(p, coat.dark, spans, len * 0.74, len * 0.9, 0.07);
        // Long fine spines along it, front and back.
        for (const a of [Math.PI / 2, -Math.PI / 2]) fur(p, coat.dark, spans, { from: 0.9, to: len * 0.95, rows: 4, round: 1, len: 0.75, thick: 0.08, lie: 0.35, arc: [a - 0.1, a + 0.1] });
      } else {
        const spans: Span[] = [[0, 0.32, 0.32], [len * 0.6, 0.27, 0.25], [len * 0.92, 0.24, 0.18], [len, 0.1, 0.09]];
        p.ball(coat.body, 0.36, 0, 0, 0, 1);
        lengthwise(p, coat.body, spans, 6);
        band(p, coat.dark, spans, len * 0.55, len * 0.9, 0.06, 6);
      }
    },
  });

  const skitter = walk(SKITTER);
  const hurtFor = sinceHit();
  const at = new THREE.Vector3();
  const quirk = Math.random() * 20;
  const animate = (a: Anim) => {
    skitter.step(a);
    const sinceHurt = hurtFor(a);
    if (a.lying) {
      // On its back, its long legs folded in over it.
      top.rotation.set(0.04, 0, Math.PI);
      top.position.set(0, 4.2, 0);
      chest.joint.rotation.set(0, 0, 0);
      belly.joint.rotation.set(0, 0, 0);
      legs.forEach((leg, i) => curlLeg(leg, leg.yaw + (i % 2 ? 0.14 : 0), -0.6 - (i % 3) * 0.1, -2.3 - (i % 2) * 0.14, -3.2));
      jaws.forEach((jaw) => jaw.joint.rotation.set(0.2, 0, 0));
      palps.forEach(({ palp, s }) => palp.joint.rotation.set(0.7, -s * 0.2, 0));
      return;
    }
    const fang = a.act?.kind === "fang" ? a.act.t : -1;
    const web = a.act?.kind === "web" ? a.act.t : -1;
    const hurt = fang < 0 && web < 0 && sinceHurt < START.over ? sinceHurt : START.over;
    const rear = fang >= 0 ? along(SPRING.rear, fang) : a.strike * 0.8;
    const open = fang >= 0 ? along(SPRING.open, fang) : a.strike;
    const grab = fang >= 0 ? along(SPRING.grab, fang) : 0;
    const gape = fang >= 0 ? along(SPRING.gape, fang) : a.strike;
    const ahead = fang >= 0 ? along(SPRING.reach, fang) * 4 : a.strike * 3;
    const [step, going] = [skitter.phase(), skitter.going()];
    // Stood still it is quite still, but for a sudden start every so often.
    const start = Math.max(0, Math.sin(a.t * 0.7 + quirk) - 0.97) * 33 * Math.sin(a.t * 40) * (1 - going);
    // Which way a hit flicks it round: not always the same.
    const way = Math.sin(quirk + (a.t - hurt) * 9) > 0 ? 1 : -1;
    top.rotation.set((rear > 0 ? -rear * 0.3 : -rear * 0.25) + (web >= 0 ? along(WEB.pitch, web) : 0), Math.sin(step) * going * 0.07 + start * 0.03 + along(START.turn, hurt) * way, Math.sin(step * 2) * going * 0.025);
    top.position.set(
      Math.sin(step) * going * 0.16,
      (a.breath + 1) * 0.06 - going * 0.2 + Math.max(0, rear) * 0.7 + (fang >= 0 ? along(SPRING.sink, fang) : 0) + (web >= 0 ? along(WEB.sink, web) : 0) + along(START.sink, hurt),
      ahead + along(START.back, hurt),
    );
    chest.joint.rotation.set(0, 0, 0);
    belly.joint.rotation.set(a.breath * 0.02 + Math.max(0, rear) * 0.26 + (web >= 0 ? along(WEB.arch, web) * 0.5 + Math.sin(web * 70) * along(WEB.shake, web) * 0.05 : 0), -Math.sin(step) * going * 0.06, 0);
    jaws.forEach((jaw, i) => jaw.joint.rotation.set(-gape * 0.6, (i ? 1 : -1) * Math.max(0, gape) * 0.35, 0));
    palps.forEach(({ palp, s }, i) => palp.joint.rotation.set(0.32 - open * 0.6 + Math.sin(a.t * 6 + i * 2 + quirk) * 0.07, -s * 0.12 + s * open * 0.3, 0));
    const brace = web >= 0 ? along(WEB.brace, web) : 0;
    for (const leg of legs) {
      at.copy(leg.stand);
      skitter.foot(leg, at);
      let raise = 0;
      if (leg.pair < 2) {
        // The first two pairs: thrown up and open as it springs, then shut round what it lands on. One lifts and feels ahead, standing.
        const much = leg.pair === 0 ? 1 : 0.65;
        const feel = leg.pair === 0 ? Math.max(0, Math.sin(a.t * 1.1 + quirk + leg.side * 2) - 0.92) * 12 * (1 - going) : 0;
        raise = Math.max(0, open) * 0.7 * much;
        at.y += (open * 5.5 + grab * 1.2) * much + feel;
        at.z += (open * 1.5 + grab * 3) * much;
        at.x += leg.side * (open * 1.2 - grab * 3.4) * much;
      }
      at.x += leg.side * brace * 0.6;
      standLeg(top, leg, at, raise);
    }
  };
  return { parts, animate, clean: true, spins: true, hurts: true };
}
