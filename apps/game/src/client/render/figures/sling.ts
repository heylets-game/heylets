// Instruments and things slung on the back, and the carrying poses.

import * as THREE from "three";
import { Biped, FREE_BEND, HELD_BACK, HELD_BEND } from "./biped";
import { HOLD, Instrument, gear } from "./hold";
import { GEAR, HALF_PI, tone } from "./palette";
import { Part } from "./part";
import { extraParts, m, setSlung } from "./state";

/** A lute in its own part's frame: the belly at the origin facing +z, the neck up +y. Its icon's model, low-poly. */
export function drawLute(p: Part, trim: string) {
  if (gear(p, "lute", trim, HOLD.lute)) return;
  p.ball(GEAR.leather, 2.3, 0, 0, 0, 1, [1, 1.2, 0.5]);
  p.ball(tone(GEAR.leather, 0.08), 2.1, 0, 0.05, 0.2, 1, [0.92, 1.1, 0.42]);
  p.cyl(GEAR.dark, 0.7, 0.7, 0.2, 0, 0.5, 1.05, 10, [HALF_PI, 0, 0]);
  p.box(GEAR.wood, 0.75, 5.6, 0.55, 0, 4.6, 0.3);
  p.box(trim, 1.2, 1.3, 0.8, 0, 7.7, 0.1, [-0.3, 0, 0]);
  p.box(GEAR.paper, 0.35, 7.4, 0.1, 0, 3, 1.15);
}
/** How far forward each arm comes (radians) to play a lute across the body, and to hold a flute across the chest. */
export const LUTE_ARMS = { right: -0.5, left: -1.35 };
export const FLUTE_ARMS = { right: -0.9, left: -1.2 };
/** How far forward each arm comes (radians) to hold a squeeze box before the chest. */
export const ACCORDION_ARMS = { right: -1.0, left: -1.0 };
/** A squeeze box in its own part's frame: from the end board at the origin up +y to the other at `span`, keys to the front. */
export function drawAccordion(p: Part, trim: string, span: number) {
  // Its icon's model, drawn out to reach from hand to hand: 15.5 long from board to board.
  if (gear(p, "squeeze_box", trim, { grip: [0, -7.75, 0], scale: [0.5, span / 15.5, 0.5] })) return;
  p.box("#b8333a", 3.4, 1, 2.2, 0, 0.5, 0);
  p.box(GEAR.paper, 3, span - 2, 1.9, 0, span / 2, 0);
  p.box("#b8333a", 3.4, 1, 2.2, 0, span - 0.5, 0);
  p.box(trim, 0.3, span - 2, 0.8, -1.7, span / 2, -0.5);
}
/** A flute in its own part's frame: a pipe up +y from just below the grip at the origin to past `span`, finger holes to the front. */
export function drawFlute(p: Part, trim: string, span: number) {
  // Its icon's model, slimmed and drawn out to reach from hand to hand: 16 long from foot to mouthpiece.
  if (gear(p, "bosuns_pipe", trim, { grip: [0, -8, 0], scale: [0.45, (span + 1.6) / 16, 0.45], at: [0, -0.8, 0] })) return;
  p.cyl(GEAR.paper, 0.38, 0.38, span + 1.6, 0, span / 2, 0, 8);
  for (const t of [0.3, 0.45, 0.6]) p.box(GEAR.dark, 0.3, 0.4, 0.3, 0, span * t, 0.3);
  p.cyl(trim, 0.5, 0.5, 0.8, 0, span + 0.4, 0, 8);
}
/** Where a hand is, in the torso's frame, its arm (on side `side`, -1 right) turned `forward` and `out` as the biped turns it. */
export function handAt(side: number, forward: number, out: number): THREE.Vector3 {
  const shoulderX = 4.05 * m.shoulders + 0.45;
  return new THREE.Vector3(0, -5.1 * m.armLen, 0).applyEuler(new THREE.Euler(forward, 0, out)).add(new THREE.Vector3(side * shoulderX, 5.5, 0));
}
/** Set a joint at `at`, its +y along `dir` and its +z as near the front (+z) as that allows. */
export function layAlong(joint: THREE.Object3D, at: THREE.Vector3, dir: THREE.Vector3) {
  const y = dir.clone().normalize();
  const z = new THREE.Vector3(0, 0, 1).addScaledVector(y, -y.z).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  joint.position.copy(at);
  joint.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
/** An instrument played in front and slung behind (see stow): its two parts, and the arms it is played with. */
export function sling(b: Biped, front: Part, back: Part, arms: { right: number; left: number }, kind: Exclude<Instrument, "bell">, span: number, color: string) {
  extraParts.push(front, back);
  b.instrument(kind, front, span, color);
  setSlung({
    front,
    back,
    rest: b.rest,
    arms,
    stowed: false,
    since: 0,
    p: 0,
    home: { pos: back.joint.position.clone(), quat: back.joint.quaternion.clone() },
    held: null,
  });
  // Played straight-armed: the instrument is laid from hand to hand (see handAt).
  b.rest.armL = arms.left;
  b.rest.bendL = 0;
  return { arm: arms.right, bend: 0 };
}
/**
 * An instrument carried two ways: in the hands, played across the body, while standing (or fighting), and
 * slung on the back while walking, the arms free to swing. Set by drawHeld for the figure being built.
 */
export interface Slung {
  front: Part;
  back: Part;
  rest: Biped["rest"];
  /** How far forward each arm comes to play it. */
  arms: { right: number; left: number };
  /** Where it should be: on the back (or in the hands). */
  stowed: boolean;
  /** How long the hero has been doing the other thing, to swap only once they keep at it. */
  since: number;
  /** Where it is: 0 in the hands, 1 on the back, between while it swings round. */
  p: number;
  /** The slung lute's own place on the back, in the torso's frame. */
  home: { pos: THREE.Vector3; quat: THREE.Quaternion };
  /** Where the lute in the hands was last seen, in the torso's frame: where a swing to the back starts. */
  held: { pos: THREE.Vector3; quat: THREE.Quaternion } | null;
}
/** How long the lute takes to swing round from the hands to the back, or back again, in seconds. */
const SWING_ROUND = 0.45;
export const scratch = { m: new THREE.Matrix4(), scale: new THREE.Vector3(), sweep: new THREE.Quaternion(), up: new THREE.Vector3(0, 1, 0) };
/**
 * Sling it on the back once they have walked a moment, and bring it round again once they stop (or strike).
 * In between it swings round the right side of the body: the slung lute starts where the one in the hands
 * is, goes round the hip in an arc, a little up and out as it passes, turning as it goes, and settles on the
 * back; the arms ease from playing to swinging free (or back) with it.
 */
export function stow(s: Slung, walking: boolean, strike: number, dt: number) {
  const want = walking && strike < 0.05;
  if (want === s.stowed) s.since = 0;
  else {
    s.since += dt;
    if (s.since > (want ? 0.15 : 0.35)) {
      s.stowed = want;
      s.since = 0;
    }
  }
  const torso = s.back.joint.parent;
  // While it is held, keep track of where it is against the torso (from the frame just drawn).
  if (s.p === 0 && torso) {
    scratch.m.copy(torso.matrixWorld).invert().multiply(s.front.joint.matrixWorld);
    const held = s.held ?? { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
    scratch.m.decompose(held.pos, held.quat, scratch.scale);
    // Before anything has been drawn there is nothing to go by.
    s.held = held.pos.lengthSq() > 0.01 ? held : null;
  }
  const goal = s.stowed ? 1 : 0;
  // A swing needs somewhere to start from; with none (a portrait, the first frame) it just goes there.
  if (!s.held) s.p = goal;
  else if (s.p < goal) s.p = Math.min(goal, s.p + dt / SWING_ROUND);
  else if (s.p > goal) s.p = Math.max(goal, s.p - dt / SWING_ROUND);
  const e = s.p * s.p * (3 - 2 * s.p);

  s.front.joint.visible = s.p === 0;
  s.back.joint.visible = s.p > 0;
  const { pos, quat } = s.home;
  if (s.p === 0 || s.p === 1 || !s.held) {
    s.back.joint.position.copy(pos);
    s.back.joint.quaternion.copy(quat);
  } else {
    const from = s.held;
    // Round the right side (toward -x): the angle about the body falls from the front to the back.
    const a0 = Math.atan2(from.pos.x, from.pos.z);
    let a1 = Math.atan2(pos.x, pos.z);
    if (a1 > a0) a1 -= Math.PI * 2;
    const lift = Math.sin(Math.PI * e);
    const a = a0 + (a1 - a0) * e;
    const r = Math.hypot(from.pos.x, from.pos.z) * (1 - e) + Math.hypot(pos.x, pos.z) * e + lift * 0.9;
    s.back.joint.position.set(Math.sin(a) * r, from.pos.y + (pos.y - from.pos.y) * e + lift * 1.4, Math.cos(a) * r);
    // Turned with the sweep round the body, and eased into its own lie on the back.
    scratch.sweep.setFromAxisAngle(scratch.up, a - a0);
    s.back.joint.quaternion.copy(scratch.sweep).multiply(from.quat).slerp(quat, e);
  }
  s.rest.armL = s.arms.left + (-0.05 - s.arms.left) * e;
  s.rest.armR = s.arms.right + (-0.35 - s.arms.right) * e;
  s.rest.bendL = s.rest.bendR = FREE_BEND * e;
}
/**
 * Carry what the right hand holds. `arm` is how far forward a straight arm would have held it: with the elbow
 * bent (`bend`, HELD_BEND unless given) the upper arm is drawn back a little (HELD_BACK), less the further
 * forward that was, and the forearm does the reaching. A `bend` of 0 keeps the arm straight, exactly at `arm`;
 * `upper` sets the upper arm outright, whatever `arm` is.
 */
export function apply(b: Biped, pose: Carry) {
  const arm = pose.arm ?? -0.35;
  const bend = pose.bend ?? HELD_BEND;
  b.rest.armR = pose.upper ?? (bend === 0 ? arm : HELD_BACK + 0.4 * (arm + 0.35));
  b.rest.bendR = bend;
  b.rest.tiltR = pose.tilt ?? 0;
}
export type Carry = { arm?: number; tilt?: number; bend?: number; upper?: number };
/** The left hand carries the twin of what the right does (a second dagger, a second hook): the same crook of the arm. */
export function carryLeft(b: Biped, tilt: number) {
  b.pair();
  b.rest.armL = HELD_BACK;
  b.rest.bendL = HELD_BEND;
  b.rest.tiltL = tilt;
}
