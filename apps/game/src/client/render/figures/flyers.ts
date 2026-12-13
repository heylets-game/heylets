// Bats and seagulls.

import * as THREE from "three";
import { beatWings, hidePuff, puffFeathers } from "../birdKit";
import { Anim, DIVE, along, diveAt } from "./acts";
import { lengthwise, strut } from "./beastKit";
import { Pt } from "./geometry";
import { GEAR, HALF_PI, OUTLINE } from "./palette";
import { Part } from "./part";
import { Rig } from "./rig";

/** A cave bat, wings spread, hanging in the air: small, dark and red-eyed. */
export function bat(top: THREE.Group): Rig {
  const parts: Part[] = [];
  const dark = "#4a3b52";
  const wing = "#2f2538";
  const body = (parts[0] = new Part(top, 0, 10, 0));
  // A furry egg of a body, tall pointed ears, red eyes and a fang.
  body.loft(dark, [[-2.75, 0.7, 0.65], [-2.1, 1.7, 1.45], [-0.6, 2.3, 1.95], [0.9, 2.25, 1.95, 0.1], [2.1, 1.75, 1.6, 0.15], [2.8, 0.7, 0.7, 0.1]], 8);
  for (const s of [-1, 1]) {
    body.shape(dark, [[s * 0.45, 2, -0.35], [s * 1.75, 2, -0.35], [s * 1.1, 2, 0.6], [s * 1.35, 4, 0.05]]);
    body.glowBall("#ff4d4d", 0.4, s * 0.85, 0.75, 1.72);
  }
  body.shape(GEAR.paper, [[0.12, -0.4, 1.7], [0.52, -0.4, 1.7], [0.32, -0.4, 2], [0.32, -1.25, 1.85]]);
  const wings = [-1, 1].map((s) => {
    const p = (parts[parts.length] = new Part(body.joint, s * 1.6, 0.8, 0));
    // An arm out to the wrist and a long finger on to the tip along the top; two more fingers fanning down;
    // the skin between them scalloped from one fingertip to the next.
    const wrist: [number, number] = [s * 4.2, 1.3];
    const tip: [number, number] = [s * 7.8, 0.9];
    const lower: [number, number] = [s * 6.6, -2.2];
    const inner: [number, number] = [s * 4, -2.4];
    const skin = (pts: [number, number][]) => p.shape(wing, pts.flatMap(([x, y]): Pt[] => [[x, y, -0.13], [x, y, 0.13]]));
    skin([[0, 1], wrist, inner, [s * 1.9, -1]]);
    skin([[0, 1], [s * 1.9, -1], [s * 0.2, -1.3]]);
    skin([wrist, inner, [s * 5.4, -1.35]]);
    skin([wrist, [s * 5.4, -1.35], lower]);
    skin([wrist, lower, [s * 7, -0.35]]);
    skin([wrist, [s * 7, -0.35], tip]);
    strut(p, dark, [0, 0.95, 0], [wrist[0], wrist[1], 0], 0.38, 0.28, 5);
    for (const end of [tip, lower, inner]) strut(p, dark, [wrist[0], wrist[1], 0], [end[0], end[1], 0], 0.24, 0.12, 5);
    p.ball(dark, 0.4, wrist[0], wrist[1] + 0.2, 0);
    return p;
  });
  const animate = (a: Anim) => {
    if (a.lying) {
      top.rotation.set(-HALF_PI, 0, 0);
      top.position.set(0, -8, 10);
      wings.forEach((p, i) => p.joint.rotation.set(0, 0, (i ? -1 : 1) * 0.2));
      return;
    }
    // Diving (a Fell Swoop): nose-down and low, wings swept back along its sides and barely fluttering, then a flare.
    const dive = a.act?.kind === "dive" ? diveAt(a.act.t, a.act.air ?? 0) : null;
    const tuck = dive ? Math.min(1, Math.abs(dive.sweep) / DIVE.sweep) : 0;
    top.rotation.set(a.strike * 0.5 + (dive?.pitch ?? 0), 0, 0);
    top.position.set(0, Math.sin(a.t * 5) * 0.6 * (1 - tuck) + (dive?.drop ?? 0), 0);
    const flap = Math.sin(a.t * 15) * 0.6 * (1 - tuck * 0.85);
    wings.forEach((p, i) => {
      const s = i ? 1 : -1;
      p.joint.rotation.set(0, s * (dive?.sweep ?? 0), s * (flap + (dive?.fold ?? 0)));
    });
  };
  return { parts, animate, clean: true, dives: true };
}
/**
 * A seagull (Summon Seagulls), as the harbor's gulls are but larger and a cheekier bird: white, grey-backed, black at the
 * wingtips with a white spot in each, a yellow hooked beak with a red spot, pink legs, a beady eye. It hangs over its hex
 * on a hover: wing beats now and again between glides, its head cocking from side to side, a little bob. It flaps and
 * glides along as it moves; to peck it rises, then dives beak first and climbs away with its wings flared; struck, it
 * tumbles in a burst of loose feathers; down, it lies on the ground with its wings splayed. Wings and feathers are
 * posed by birdKit.ts.
 *
 * It only flies when it has cause to: on the move (Anim.swing), pecking or struck (Anim.strike, Anim.act). Otherwise
 * it stands on the ground on its legs with its wings folded, its head bobbing and turning and its tail waggled now
 * and then; it takes off and lands again in a blend (`air`, 0 landed to 1 flying). Rig.dropped tells the effect anchors
 * how far down it has come.
 */
export function seagull(top: THREE.Group): Rig {
  /** How far the body sinks from its hover to stand on its feet (their soles hang 3.2 below the body's middle). */
  const STAND = 5.8;
  const parts: Part[] = [];
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => (parts[parts.length] = new Part(parent, x, y, z));
  const white = "#f6f4ec";
  const grey = "#a3adb8";
  const black = "#2f3238";
  const yellow = "#eab52f";
  const pink = "#e68c9c";
  const ROOT = 9;
  const body = part(top, 0, ROOT, 0);
  // A plump white body, a pale grey saddle over its back.
  lengthwise(body, white, [[-3.4, 0.35, 0.25], [-2.4, 0.95, 0.75], [-0.8, 1.4, 1.25], [0.9, 1.45, 1.35, 0.1], [2.2, 1.1, 1.1, 0.3], [2.9, 0.6, 0.65, 0.4]]);
  body.shape(grey, [[-1, 1.2, -2.2], [1, 1.2, -2.2], [-1.15, 1.0, 1.2], [1.15, 1.0, 1.2], [0, 1.65, -0.6], [0, 1.65, 0.6]]);
  // A tail fan: white over a grey underlayer, with a few quills.
  const tail = part(body.joint, 0, 0, -3.1);
  tail.shape(white, [[-0.6, 0.12, 0], [0.6, 0.12, 0], [-1.7, 0.05, -2.6], [1.7, 0.05, -2.6], [0, 0.25, -2.7]]);
  tail.shape(grey, [[-0.5, -0.1, 0], [0.5, -0.1, 0], [-1.2, -0.12, -2], [1.2, -0.12, -2]]);
  // The head on a short neck: round, a heavy brow, a hooked yellow beak, a beady eye ringed in yellow.
  const head = part(body.joint, 0, 1.2, 2.9);
  head.ball(white, 1.2, 0, 0.1, 0.35, 1, [1, 1.02, 1.1]);
  head.shape(grey, [[-0.55, 0.9, -0.4], [0.55, 0.9, -0.4], [-0.5, 1.1, 0.3], [0.5, 1.1, 0.3]]);
  for (const s of [-1, 1]) {
    head.ball(yellow, 0.34, s * 0.82, 0.38, 0.55);
    head.ball(OUTLINE, 0.22, s * 0.93, 0.4, 0.62);
    head.ball("#ffffff", 0.07, s * 1.02, 0.5, 0.72);
    // A brow, low, for the look of one that knows something you do not.
    head.shape(grey, [[s * 0.6, 0.78, 0.35], [s * 1.12, 0.78, 0.75], [s * 0.7, 0.62, 0.95], [s * 1.12, 0.6, 0.35]]);
  }
  head.shape(yellow, [[-0.42, 0.22, 1.1], [0.42, 0.22, 1.1], [-0.4, -0.18, 1.1], [0.4, -0.18, 1.1], [0, 0.1, 2.9], [0, -0.45, 2.7]]);
  head.shape("#cf9a22", [[-0.34, -0.2, 1.1], [0.34, -0.2, 1.1], [0, -0.4, 2.5], [0, -0.12, 2.5]]);
  head.ball("#d8443a", 0.17, 0, -0.38, 2.1);
  // Pink legs, with webbed feet: hung below as it hovers, drawn up in a dive.
  const legs = [-1, 1].map((s) => {
    const l = part(body.joint, s * 0.6, -1, -0.2);
    strut(l, pink, [0, 0, 0], [0, -1.3, -0.6], 0.2, 0.15);
    strut(l, pink, [0, -1.3, -0.6], [0, -2.2, -0.2], 0.15, 0.12);
    l.shape(pink, [[-0.9, -2.3, 0.7], [0.9, -2.3, 0.7], [0, -2.25, -0.4], [0, -2.1, 0.5]]);
    return l;
  });
  // Wings: a broad grey arm out to the wrist and a long swept hand beyond it, black at the tip with white spots.
  const wings = ([-1, 1] as const).map((s) => {
    const arm = part(body.joint, s * 1.1, 0.7, 0.3);
    const flat = (p: Part, color: string, pts: [number, number][], y = 0.12) => p.shape(color, pts.flatMap(([x, z]): Pt[] => [[x, -y, z], [x, y, z]]));
    flat(arm, grey, [[0, 1.4], [s * 4.4, 0.95], [s * 4.4, -0.9], [0, -1.6]]);
    flat(arm, white, [[0, -1.6], [s * 4.4, -0.9], [s * 4.1, -1.7], [s * 1.2, -2]]);
    const hand = part(arm.joint, s * 4.4, 0, 0);
    flat(hand, grey, [[0, 0.95], [s * 2.4, 0.2], [s * 2.5, -1.2], [0, -0.9]]);
    flat(hand, black, [[s * 2.4, 0.2], [s * 5.1, -1.5], [s * 2.6, -1.3], [s * 2.5, -1.2]]);
    flat(hand, white, [[s * 3.1, -0.5], [s * 3.6, -0.6], [s * 3.5, -1], [s * 3.05, -0.95]], 0.17);
    flat(hand, white, [[s * 3.9, -0.8], [s * 4.3, -0.95], [s * 4.1, -1.25], [s * 3.8, -1.15]], 0.17);
    return { arm, hand, side: s };
  });
  // Loose feathers, each a thin white leaf, shrunk to a speck till one is shed.
  const loose = Array.from({ length: 7 }, () => {
    const f = part(top, 0, ROOT, 0);
    f.shape(white, [[0, 0, 0.9], [0.22, 0.04, 0], [-0.22, 0.04, 0], [0, 0, -0.9], [0, 0.08, 0]]);
    f.joint.scale.setScalar(0.001);
    return f;
  });
  const puff = { joints: loose, life: 1 };
  hidePuff(puff);
  // What it keeps from one frame to the next: when its last peck and its last hurt began, its speed of flight.
  const was = { strike: 0, peckAt: -9, hurtN: -1, hurtAt: -9, t: 0, move: 0, air: 0, beat: 0 };
  const animate = (a: Anim) => {
    const dt = Math.max(0, Math.min(0.1, a.t - was.t));
    was.t = a.t;
    // How fast it is going: smoothed slowly, so the stride swinging either way does not pulse through the flight.
    was.move += (Math.min(1, Math.abs(a.swing) * 1.6) - was.move) * Math.min(1, dt * 3);
    const move = was.move;
    if (a.strike >= 0.55 && was.strike < 0.3 && !a.act) was.peckAt = a.t;
    was.strike = a.strike;
    if (a.act?.kind === "hit" && a.act.n !== was.hurtN) [was.hurtN, was.hurtAt] = [a.act.n, a.t];
    const hurt = a.t - was.hurtAt;
    // Feathers drift on after a blow, however it is tumbling.
    if (hurt >= 0 && hurt < puff.life && !a.lying) puffFeathers(puff, hurt, was.hurtN, 0, ROOT + 1, 0);
    else hidePuff(puff);
    if (a.lying) {
      // Flopped onto the ground, one wing flung out further than the other, the head to one side, legs stuck out.
      top.rotation.set(0.1, 0, 0.18);
      top.position.set(0, -ROOT + 1.5, 0);
      wings.forEach((w) => {
        w.arm.joint.rotation.set(0, w.side * -0.35, w.side * -0.1);
        w.hand.joint.rotation.set(0, w.side * -0.2, w.side * (w.side < 0 ? -0.35 : 0.05));
      });
      head.joint.rotation.set(0.3, 0.5, 0.7);
      tail.joint.rotation.set(0.2, 0, 0);
      legs.forEach((l, i) => l.joint.rotation.set(1 - i * 0.4, 0, (i ? 1 : -1) * 0.3));
      return;
    }
    // In the air for as long as it is moving, pecking, struck or doing anything else; on the ground otherwise.
    const peckAge = a.t - was.peckAt;
    const busy = move > 0.1 || a.strike > 0.05 || !!a.act || (peckAge >= 0 && peckAge < 1) || (hurt >= 0 && hurt < 0.9);
    was.air += ((busy ? 1 : 0) - was.air) * Math.min(1, dt * (busy ? 7 : 3.5));
    const air = was.air * was.air * (3 - 2 * was.air);
    // Idle: a hover with beats between glides, a bob on the air; moving, slow deep beats (a gull's, a little over one a
    // second) easing into a glide now and then rather than snapping into it.
    const glideAt = (x: number, from: number) => Math.max(0, Math.min(1, (x - from) / 0.3));
    const glide = 0.85 * (move > 0.1 ? glideAt(Math.sin(a.t * 1.3), 0.4) : glideAt(Math.sin(a.t * 0.9), 0.35));
    const rate = 8 - move * 1.5;
    const bob = Math.sin(a.t * 2.3) * 0.55;
    let lift = 0;
    let pitch = move * 0.18;
    let ahead = 0;
    let roll = Math.sin(a.t * 0.8) * 0.07;
    let spread = 0;
    let sweep = 0;
    let neck = 0;
    let flapDepth = 0.55 + move * 0.25;
    let hold = 0.1;
    // A peck: up on the first beats, a sharp dive and a jab of the beak, then back up and away, wings flared.
    const peck = a.t - was.peckAt;
    if (peck >= 0 && peck < 0.8) {
      lift = along([[0, 0], [0.2, 2.8], [0.3, 2.4], [0.4, -1.3], [0.5, -1], [0.8, 0]], peck);
      pitch = along([[0, 0], [0.2, -0.45], [0.3, -0.35], [0.4, 1.0], [0.5, 0.6], [0.8, 0]], peck);
      ahead = along([[0, 0], [0.22, -1], [0.4, 4.8], [0.5, 3.4], [0.8, 0]], peck);
      neck = along([[0, 0], [0.22, -0.4], [0.38, 0.9], [0.5, 0.4], [0.8, 0]], peck);
      sweep = along([[0, 0], [0.3, 0], [0.4, 0.6], [0.55, 0], [0.8, 0]], peck);
      spread = along([[0, 0], [0.2, 1], [0.34, 0.2], [0.5, 1], [0.8, 0]], peck);
      flapDepth = 0.55 + spread * 0.4;
      hold = 0.1 + spread * 0.35;
    }
    // A hurt: rolled over and thrown back, flapping wildly, a drop and a catch.
    if (hurt >= 0 && hurt < 0.6) {
      const k = hurt / 0.6;
      roll = along([[0, 0], [0.15, 0.9], [0.4, -0.8], [0.7, 0.35], [1, 0]], k) * (was.hurtN % 2 ? 1 : -1);
      pitch = along([[0, 0], [0.12, -0.7], [0.5, 0.3], [1, 0]], k);
      lift = along([[0, 0], [0.2, 0.8], [0.5, -1.6], [1, 0]], k);
      ahead = along([[0, 0], [0.15, -2], [1, 0]], k);
      flapDepth = 0.9;
      hold = 0.5;
    }
    // On the ground: upright, a little breath, its head forward and back and turned about; its tail now and then waggled.
    const stand = 1 - air;
    const waggle = Math.max(0, Math.sin(a.t * 0.55) * 2 - 1.4) * Math.sin(a.t * 14);
    const groundPeck = Math.max(0, Math.sin(a.t * 0.7 + 2) * 3 - 2);
    top.rotation.set(pitch * air - 0.1 * stand, 0, roll * air);
    top.position.set(0, (bob + lift) * air - STAND * stand + Math.sin(a.t * 1.6) * 0.06 * stand, ahead * air);
    // The beat's rate changes (moving, pecking, struck), so its phase is kept and moved on by it (Beat.phase).
    const beatRate = hurt >= 0 && hurt < 0.6 ? 20 : peck >= 0 && peck < 0.8 ? 14 : rate;
    was.beat = (was.beat + beatRate * dt) % (Math.PI * 200);
    beatWings(wings, { t: a.t, rate: beatRate, phase: was.beat, depth: flapDepth, hold: hold + (glide ? 0.05 : 0), glide: hurt >= 0 && hurt < 0.6 ? 0 : glide, whip: 0.7, sweep, fold: sweep * 0.8 });
    // The head cocks first one way and then the other, quick and a little too sure of itself; low and still when it dives.
    const cock = Math.sin(a.t * 1.7) * 0.55 + Math.sin(a.t * 4.1) * 0.08;
    head.joint.rotation.set(neck * air - pitch * 0.5 * air + stand * (0.1 + groundPeck * 0.5), Math.sin(a.t * 0.9 + 1) * 0.35 * (1 - move * air) + Math.sin(a.t * 0.37) * 0.4 * stand, cock * (1 - Math.abs(neck)) * 0.6);
    tail.joint.rotation.set(-pitch * 0.4 * air + 0.1 * stand + Math.sin(was.beat * 0.5) * 0.08 * air, Math.sin(a.t * 1.3) * 0.1 + waggle * 0.3 * stand, 0);
    legs.forEach((l, i) => l.joint.rotation.set((0.15 + move * 0.9 + Math.abs(neck) * 0.7 + Math.sin(a.t * 2 + i) * 0.05) * air + 0.1 * stand, 0, 0));
    // Wings folded back along the flanks (the arm swept back, the hand folded on it), and blended with the beat on the way.
    if (stand > 0.001) {
      wings.forEach((w) => {
        const r = w.arm.joint.rotation;
        const h = w.hand.joint.rotation;
        r.set(r.x * air, r.y * air + w.side * 1.3 * stand, r.z * air - w.side * 0.12 * stand);
        h.set(h.x * air, h.y * air + w.side * 0.7 * stand, h.z * air);
      });
    }
  };
  return { parts, animate, clean: true, hurts: true, dropped: () => STAND * (1 - (was.air * was.air * (3 - 2 * was.air))) };
}
