// The Giant Tarantula: a great furred spider, heavy and slow.

import * as THREE from "three";
import { Anim, FANG, Keys, WEB, along } from "./acts";
import { Span, lengthwise, strut } from "./beastKit";
import { LegPlan, band, crawlerLegs, curlLeg, fur, hide, sinceHit, standLeg, traceOn, walk } from "./crawlerKit";
import { GEAR } from "./palette";
import { Part } from "./part";
import { Rig } from "./rig";

/** Its colours: the dark of its body, darker under it, the velvet of its back, the pale rim and bands, the red of its knees and rump, its fur, and its eyes. */
export interface TarantulaCoat {
  body: string;
  under: string;
  velvet: string;
  rim: string;
  knee: string;
  fur: string;
  eyes: string;
}
const COAT: TarantulaCoat = { body: "#2e221c", under: "#15100d", velvet: "#4a362a", rim: "#b08a5e", knee: "#c4461f", fur: "#5a4436", eyes: "#ffb04a" };

/** Front to back. The first and last pairs are the longest. */
const LEGS: readonly LegPlan[] = [
  { z: 1.9, x: 1.9, yaw: 0.42, reach: 7.6, long: 1.06 },
  { z: 0.8, x: 2.45, yaw: 0.96, reach: 7.7, long: 1 },
  { z: -0.4, x: 2.45, yaw: 1.82, reach: 7.4, long: 0.96 },
  { z: -1.5, x: 2, yaw: 2.45, reach: 8.4, long: 1.1 },
];
/** A slow, deliberate tread: long steps, feet lifted well clear and put down, most of them on the ground at any moment. */
const TREAD = { stride: 2.4, lift: 2, duty: 0.62, cadence: 1, lag: 0.05 };
/**
 * Its fang strike, landing when any spider's does (FANG): it heaves up into a tarantula's threat, two pairs of legs flung high
 * (`fore`) and its fangs bared (`gape`), hangs there, and drops its whole weight on the target (`rear` below 0, `sink`), staying
 * down on it before it draws back. `quake`: its abdomen shuddering with the blow.
 */
const PLUNGE = {
  rear: [[0, 0], [0.2, 1], [0.28, 1.06], [FANG.hit, -0.4], [0.58, -0.34], [FANG.over, 0]] as Keys,
  reach: [[0, 0], [0.26, -0.5], [FANG.hit, 1], [0.6, 0.94], [FANG.over, 0]] as Keys,
  fore: [[0, 0], [0.18, 1], [0.29, 1.05], [FANG.hit, 0.06], [0.6, 0], [FANG.over, 0]] as Keys,
  gape: [[0, 0], [0.22, 1], [0.3, 1], [FANG.hit, -0.3], [0.6, -0.3], [FANG.over, 0]] as Keys,
  sink: [[0, 0], [0.28, 0], [FANG.hit, -0.3], [0.42, -0.6], [0.62, -0.4], [FANG.over, 0]] as Keys,
  quake: [[0, 0], [FANG.hit - 0.01, 0], [FANG.hit + 0.03, 1], [0.7, 0]] as Keys,
};
/** Its hind legs up off the ground and rubbing the hairs off its abdomen, as it arches it (WEB): Irritating Hairs. */
const RUB: Keys = [[0, 0], [0.16, 1], [WEB.hit + 0.08, 1], [0.8, 0]];
/** A heavy flinch: driven back and down onto its legs, and slow to push itself up again. */
const RECOIL = {
  over: 0.75,
  sink: [[0, 0], [0.09, -1.3], [0.26, -1], [0.75, 0]] as Keys,
  back: [[0, 0], [0.1, -1.5], [0.32, -1.15], [0.75, 0]] as Keys,
  tip: [[0, 0], [0.08, -0.16], [0.24, 0.07], [0.75, 0]] as Keys,
  quake: [[0, 0], [0.05, 1], [0.6, 0]] as Keys,
};

/**
 * A tarantula, eyes toward +z: a broad velvet shield with a pale rim and grooves raying from its middle, a knot of small eyes on
 * a bump at its brow, two great bulging jaws thrust out before it with a fang under each, feelers like a fifth pair of legs, and
 * a huge egg of an abdomen, red-haired at the rump. Its legs are as thick as a man's arm, blunt-footed, furred all over, red at the knee.
 */
export function tarantula(top: THREE.Group, coat: TarantulaCoat = COAT): Rig {
  const parts: Part[] = [];
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => (parts[parts.length] = new Part(parent, x, y, z));
  const [cy, cz] = [3.9, 2.6];
  const chest = part(top, 0, cy, cz);
  const shield: Span[] = [[-2.9, 1.1, 0.8, 0.1], [-2.1, 2.3, 1.5, 0.25], [-0.7, 3, 1.9, 0.35], [0.8, 2.9, 1.9, 0.35], [2, 2.3, 1.6, 0.25], [2.9, 1.6, 1.2, 0.1], [3.3, 0.9, 0.7, 0]];
  lengthwise(chest, coat.body, shield, 12);
  // The pale rim low round it, and the velvet over that.
  hide(chest, coat.rim, shield, 12, -2.4, 2.7, -1.3, 1.3, 0.08);
  hide(chest, coat.velvet, shield, 12, -2.2, 2.5, -1.02, 1.02, 0.2);
  hide(chest, coat.under, shield, 12, -2.3, 2.4, Math.PI - 0.8, Math.PI + 0.8, 0.1);
  for (const [z, a] of [[1.5, 0.55], [0, 0.85], [-1.7, 0.7]] as const) for (const s of [-1, 1]) traceOn(chest, coat.under, shield, [[-0.65, s * 0.08], [z, s * a]], 0.09, 0.22);
  chest.ball(coat.under, 0.34, 0, 2.38, -0.65, 0, [1, 0.5, 1.3]);
  fur(chest, coat.fur, shield, { from: -2.4, to: 2.4, rows: 5, round: 4, len: 0.6, thick: 0.15, lie: -0.3, arc: [1, 2.1] });
  fur(chest, coat.fur, shield, { from: -2.4, to: 2.4, rows: 5, round: 4, len: 0.6, thick: 0.15, lie: -0.3, arc: [-2.1, -1] });
  // The bump its eyes are gathered on: two round ones ahead, the rest small about them.
  chest.ball(coat.body, 0.85, 0, 1.6, 2.1, 1, [1.15, 0.8, 0.9]);
  for (const s of [-1, 1]) {
    chest.glowBall(coat.eyes, 0.27, s * 0.36, 1.86, 2.78);
    chest.glowBall(coat.eyes, 0.19, s * 0.86, 1.8, 2.5);
    chest.glowBall(coat.eyes, 0.17, s * 0.62, 2.18, 2.3);
    chest.glowBall(coat.eyes, 0.15, s * 0.8, 1.42, 2.72);
  }
  // The jaws: two great furred bulges side by side, thrust out ahead and drooping, a long fang folded down from the end of each.
  const JAW: Span[] = [[-0.6, 0.6, 0.65, 0.1], [0.2, 0.92, 1.05, 0.1], [1.2, 0.95, 1.1, -0.1], [2, 0.75, 0.85, -0.35], [2.4, 0.4, 0.45, -0.5]];
  const jaws = [-1, 1].map((s) => {
    const jaw = part(chest.joint, s * 0.84, 0.05, 2.5);
    lengthwise(jaw, coat.velvet, JAW, 8);
    fur(jaw, coat.knee, JAW, { from: 0.4, to: 2.1, rows: 3, round: 4, len: 0.5, thick: 0.14, lie: 0.35, arc: [-1.3, 1.3] });
    // The fang: from under the tip, curving back and in.
    strut(jaw, coat.under, [0, -0.7, 1.75], [-s * 0.06, -1.5, 1.95], 0.42, 0.34, 6);
    strut(jaw, GEAR.bone, [-s * 0.06, -1.4, 1.93], [-s * 0.2, -2.75, 1.35], 0.3, 0.04, 6);
    return jaw;
  });
  // The feelers: short thick legs of their own, bent at the knee, their round tips held just off the ground.
  const PALP: Span[] = [[0, 0.5, 0.55], [1.3, 0.58, 0.62], [2.4, 0.5, 0.52]];
  const PALP_TIP: Span[] = [[0, 0.5, 0.5], [1.8, 0.5, 0.5], [2.6, 0.58, 0.55], [3, 0.3, 0.3]];
  const palps = [-1, 1].map((s) => {
    const palp = part(chest.joint, s * 1.95, -0.3, 2);
    palp.joint.rotation.order = "YXZ";
    lengthwise(palp, coat.body, PALP, 8);
    fur(palp, coat.fur, PALP, { from: 0.2, to: 2.2, rows: 2, round: 4, len: 0.5, thick: 0.13, lie: 0.25 });
    const tip = part(palp.joint, 0, 0, 2.4);
    tip.ball(coat.knee, 0.62, 0, 0, 0, 1);
    lengthwise(tip, coat.body, PALP_TIP, 8);
    fur(tip, coat.fur, PALP_TIP, { from: 0.6, to: 2.6, rows: 2, round: 4, len: 0.45, thick: 0.13, lie: 0.25 });
    return { palp, tip, s };
  });
  // The abdomen: a great egg slung behind from a narrow waist, red-haired over the rump.
  const egg: Span[] = [[-8.6, 0.8, 0.7, 0.7], [-8, 2.1, 1.9, 0.9], [-6.8, 3.4, 3.1, 1.1], [-5, 4.1, 3.7, 1.25], [-3, 3.9, 3.4, 1.1], [-1.3, 2.8, 2.4, 0.7], [0, 1.3, 1.1, 0.2], [0.5, 0.8, 0.7, 0.1]];
  const belly = part(chest.joint, 0, 0.35, -2.6);
  lengthwise(belly, coat.body, egg, 12);
  hide(belly, coat.velvet, egg, 12, -6.6, -0.8, -1.1, 1.1, 0.12);
  hide(belly, coat.under, egg, 12, -7.2, -0.9, Math.PI - 0.8, Math.PI + 0.8, 0.1);
  fur(belly, coat.fur, egg, { from: -4.8, to: -0.8, rows: 5, round: 9, len: 0.85, lie: -0.6, arc: [-2.3, 2.3] });
  fur(belly, coat.knee, egg, { from: -8.1, to: -4.8, rows: 5, round: 9, len: 1.25, lie: -0.9, arc: [-2.1, 2.1] });
  for (const s of [-1, 1]) strut(belly, coat.under, [s * 0.4, 0.75, -8.3], [s * 0.7, 1.15, -9.6], 0.32, 0.14, 6);

  const legs = crawlerLegs(top, parts, {
    hip: [cy - 0.5, cz],
    bones: { femur: 4.6, tibia: 5, tarsus: 3.5 },
    slope: 0.75,
    sole: 0.4,
    plans: LEGS,
    draw(bone, p, len) {
      if (bone === "femur") {
        const spans: Span[] = [[-0.3, 0.7, 0.75], [0.8, 0.95, 1.08], [len * 0.7, 0.9, 1], [len, 0.72, 0.76]];
        lengthwise(p, coat.body, spans, 8);
        band(p, coat.rim, spans, len * 0.8, len * 0.9);
        fur(p, coat.fur, spans, { from: 0.5, to: len * 0.8, rows: 4, round: 4, len: 0.75, thick: 0.16, lie: 0.4 });
      } else if (bone === "tibia") {
        const spans: Span[] = [[0, 0.7, 0.76], [1.3, 0.84, 0.9], [len * 0.65, 0.78, 0.84], [len, 0.62, 0.64]];
        p.ball(coat.knee, 0.92, 0, 0, 0, 1);
        lengthwise(p, coat.body, spans, 8);
        band(p, coat.knee, spans, 0.35, 1.6);
        band(p, coat.rim, spans, len * 0.84, len * 0.93);
        fur(p, coat.knee, spans, { from: 0.4, to: 1.7, rows: 1, round: 5, len: 0.7, thick: 0.16, lie: 0.4 });
        fur(p, coat.fur, spans, { from: 1.8, to: len * 0.86, rows: 3, round: 4, len: 0.75, thick: 0.16, lie: 0.4 });
      } else {
        // The foot does not come to a point: a blunt, padded end.
        const spans: Span[] = [[0, 0.6, 0.62], [len * 0.5, 0.58, 0.6], [len * 0.85, 0.62, 0.58], [len, 0.34, 0.32]];
        p.ball(coat.body, 0.66, 0, 0, 0, 1);
        lengthwise(p, coat.body, spans, 8);
        band(p, coat.under, spans, len * 0.6, len * 0.92);
        fur(p, coat.fur, spans, { from: 0.3, to: len * 0.7, rows: 2, round: 4, len: 0.55, thick: 0.14, lie: 0.4 });
      }
    },
  });

  const tread = walk(TREAD);
  const hurtFor = sinceHit();
  const at = new THREE.Vector3();
  const quirk = Math.random() * 20;
  /** The lean into any other blow (Anim.strike), come up into more slowly: this much of it cannot be thrown about. */
  let threat = 0;
  let wasAt = -1;
  const animate = (a: Anim) => {
    const dt = wasAt < 0 ? 0 : Math.max(0, Math.min(0.1, a.t - wasAt));
    wasAt = a.t;
    tread.step(a);
    const sinceHurt = hurtFor(a);
    if (a.lying) {
      // On its back, propped on its abdomen, its legs curled in over it.
      top.rotation.set(0.3, 0, Math.PI);
      top.position.set(0, 8.2, 0);
      chest.joint.rotation.set(0, 0, 0);
      belly.joint.rotation.set(0, 0, 0);
      legs.forEach((leg, i) => curlLeg(leg, leg.yaw + (i % 2 ? 0.12 : 0), -0.55 - (i % 3) * 0.08, -1.95 - (i % 2) * 0.12, -3));
      jaws.forEach((jaw) => jaw.joint.rotation.set(0.2, 0, 0));
      palps.forEach(({ palp, tip, s }) => {
        palp.joint.rotation.set(0.5, s * 0.1, 0);
        tip.joint.rotation.set(1.3, 0, 0);
      });
      return;
    }
    const fang = a.act?.kind === "fang" ? a.act.t : -1;
    const web = a.act?.kind === "web" ? a.act.t : -1;
    const own = fang >= 0 || web >= 0;
    threat += ((own ? 0 : a.strike) - threat) * Math.min(1, dt * 16);
    const hurt = !own && sinceHurt < RECOIL.over ? sinceHurt : RECOIL.over;
    const rear = fang >= 0 ? along(PLUNGE.rear, fang) : threat * 0.75;
    const fore = fang >= 0 ? along(PLUNGE.fore, fang) : threat * 0.9;
    const gape = fang >= 0 ? along(PLUNGE.gape, fang) : web >= 0 ? along(WEB.brace, web) * 0.45 : threat;
    const ahead = fang >= 0 ? along(PLUNGE.reach, fang) * 3.2 : threat * 2.2;
    const quake = fang >= 0 ? along(PLUNGE.quake, fang) : along(RECOIL.quake, hurt);
    const arch = web >= 0 ? along(WEB.arch, web) * 0.55 + Math.sin(web * 70) * along(WEB.shake, web) * 0.05 : 0;
    const rub = web >= 0 ? along(RUB, web) : 0;
    const [step, going] = [tread.phase(), tread.going()];
    const up = Math.max(0, rear);
    // Reared, its abdomen hangs back down behind it (belly, below), and it is lifted to clear the ground.
    top.rotation.set((rear > 0 ? -rear * 0.72 : -rear * 0.42) + (web >= 0 ? along(WEB.pitch, web) : 0) + along(RECOIL.tip, hurt), Math.sin(step) * going * 0.045, Math.sin(step + 0.6) * going * 0.04);
    top.position.set(
      Math.sin(a.t * 0.5 + quirk) * 0.1,
      (a.breath + 1) * 0.12 + Math.cos(step * 2) * going * 0.18 + up * 2.3 + (fang >= 0 ? along(PLUNGE.sink, fang) : 0) + (web >= 0 ? along(WEB.sink, web) : 0) + along(RECOIL.sink, hurt),
      ahead + along(RECOIL.back, hurt),
    );
    chest.joint.rotation.set(0, 0, 0);
    // The weight of its abdomen: it trails the walk, and goes on shaking after a blow.
    belly.joint.rotation.set(a.breath * 0.03 + up * 0.5 + arch + Math.sin(a.t * 42) * quake * 0.06, -Math.sin(step - 0.7) * going * 0.08, Math.sin(a.t * 31) * quake * 0.04);
    jaws.forEach((jaw, i) => jaw.joint.rotation.set(Math.sin(a.t * 1.3 + i * 2 + quirk) * 0.04 - gape * 0.7, (i ? 1 : -1) * Math.max(0, gape) * 0.22, 0));
    palps.forEach(({ palp, tip, s }, i) => {
      const feel = Math.sin(a.t * 1.7 + i * 2.4 + quirk) * 0.1;
      palp.joint.rotation.set(-0.5 - fore * 0.6 + feel, s * (0.22 + fore * 0.35), 0);
      tip.joint.rotation.set(1.45 - fore * 0.7 - feel * 1.4, 0, 0);
    });
    const brace = web >= 0 ? along(WEB.brace, web) : 0;
    for (const leg of legs) {
      at.copy(leg.stand);
      tread.foot(leg, at);
      let raise = 0;
      // As it comes down on something its forelegs come down ahead with it; the rest stay planted.
      if (leg.pair < 2) at.z += Math.max(0, ahead) * (leg.pair === 0 ? 1 : 0.6);
      if (leg.pair === 0) {
        // Standing, one of the first pair is slowly lifted and put down again now and then, feeling the way.
        const feel = Math.max(0, Math.sin(a.t * 0.55 + quirk + leg.side * 1.9) - 0.88) * 8 * (1 - going);
        raise = Math.max(0, fore);
        at.y += fore * 11.5 + feel * 1.6;
        at.x += leg.side * fore * 2.2;
        at.z -= fore * 3.4;
      } else if (leg.pair === 1) {
        raise = Math.max(0, fore) * 0.6;
        at.y += fore * 6.5;
        at.z += fore * 2;
      } else if (leg.pair === 3 && rub > 0) {
        // Up against its abdomen's flank, stroking down it, the two turn about.
        const stroke = Math.sin(web * 38 + (leg.side > 0 ? 0 : Math.PI));
        at.x += (leg.side * 5.6 - at.x) * rub;
        at.y += (8.2 + stroke * 1.3 - at.y) * rub;
        at.z += (-3.6 + stroke * 1.4 - at.z) * rub;
      }
      at.x += leg.side * brace * 0.7;
      standLeg(top, leg, at, raise);
    }
  };
  return { parts, animate, clean: true, spins: true, hurts: true };
}
