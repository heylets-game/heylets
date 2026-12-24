// The kit for many-legged creatures: hides, fur and markings over a body, legs jointed three times, and the gait they walk with.

import * as THREE from "three";
import { Anim } from "./acts";
import { Span, lengthwise, strut } from "./beastKit";
import { Pt, Ring } from "./geometry";
import { ringAt } from "./head";
import { Part } from "./part";

// ---------- on a body ----------

/** A point on a lengthwise loft: `z` along it, `a` radians round it from straight up (toward +x), `by` outside it. */
export function onHide(spans: readonly Span[], z: number, a: number, by = 0): Pt {
  const r = ringAt(spans as readonly Ring[], z);
  return [Math.sin(a) * (r.rx + by), r.dz + Math.cos(a) * (r.rz + by), z];
}
/**
 * A hide over part of a lengthwise loft of `sides` sides (an even number) that swells and narrows along its
 * length, where pelt's one flat-sided piece would let the body show through: between `z0` and `z1`, round it
 * from angle `a0` to `a1` (radians from straight up, toward +x), `by` outside it, a piece to each stretch of
 * the loft and a face to each of its faces. Each piece goes a little way into the body, so a narrow one is still a solid.
 */
export function hide(part: Part, color: string, spans: readonly Span[], sides: number, z0: number, z1: number, a0: number, a1: number, by = 0.12) {
  const along = [z0, ...spans.map((s) => s[0]).filter((z) => z > z0 && z < z1), z1];
  const step = (Math.PI * 2) / sides;
  const round = [a0];
  for (let a = (Math.floor(a0 / step) + 0.5) * step; a < a1; a += step) if (a > a0) round.push(a);
  round.push(a1);
  for (let i = 0; i + 1 < along.length; i++) part.shape(color, [along[i], along[i + 1]].flatMap((z) => round.flatMap((a) => [onHide(spans, z, a, by), onHide(spans, z, a, by - 0.4)])));
}
/** A flat marking on the back of a lengthwise loft, its corners at (z, angle round), let `deep` into it, swelling a little toward `peak` round it (its own middle, if left out). */
export function patchOn(part: Part, color: string, spans: readonly Span[], corners: readonly (readonly [z: number, a: number])[], deep = 0.7, peak = corners.reduce((sum, c) => sum + c[1], 0) / corners.length) {
  const z = corners.reduce((sum, c) => sum + c[0], 0) / corners.length;
  part.shape(color, [...corners.map(([cz, a]) => onHide(spans, cz, a, 0.2)), onHide(spans, z, peak, 0.36), onHide(spans, z, peak, -deep)]);
}
/** A thin line laid over a lengthwise loft through `path` (each a z and an angle round), `r` thick, its middle `by` outside it: a groove, a thread of silk. */
export function traceOn(part: Part, color: string, spans: readonly Span[], path: readonly (readonly [z: number, a: number])[], r = 0.1, by = 0.12) {
  for (let i = 0; i + 1 < path.length; i++) {
    const [[z0, a0], [z1, a1]] = [path[i], path[i + 1]];
    // In short lengths, so it goes over the curve of the body and not through it.
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(z1 - z0) / 0.9, Math.abs(a1 - a0) / 0.4)));
    const at = (k: number) => onHide(spans, z0 + (z1 - z0) * (k / n), a0 + (a1 - a0) * (k / n), by);
    for (let k = 0; k < n; k++) strut(part, color, at(k), at(k + 1), r, r, 4);
  }
}
/** A ring of another colour round a lengthwise loft (a limb, a snout) from `z0` to `z1`, following its swell, `by` outside it. */
export function band(part: Part, color: string, spans: readonly Span[], z0: number, z1: number, by = 0.09, sides = 8) {
  const at = (z: number): Span => {
    const r = ringAt(spans as readonly Ring[], z);
    return [z, r.rx + by, r.rz + by, r.dz];
  };
  lengthwise(part, color, [z0, ...spans.map((s) => s[0]).filter((z) => z > z0 + 0.05 && z < z1 - 0.05), z1].map(at), sides);
}
/** A coat of bristles standing off a lengthwise loft (see fur). */
export interface Fur {
  from: number;
  to: number;
  /** How many rows along it, and how many bristles round each. */
  rows: number;
  round: number;
  len: number;
  thick?: number;
  /** How far along z the tips are swept from the roots, as a pelt lies. */
  lie?: number;
  /** Only between these angles round it (radians from straight up); all the way round if left out. */
  arc?: readonly [number, number];
}
/** Bristles over a lengthwise loft (a body, or a limb drawn along z), each row set between those of the last, no two quite the same length. */
export function fur(part: Part, color: string, spans: readonly Span[], { from, to, rows, round, len, thick = 0.18, lie = 0, arc = [0, Math.PI * 2] }: Fur) {
  for (let i = 0; i < rows; i++) {
    const z = from + ((to - from) * (i + 0.5)) / rows;
    for (let j = 0; j < round; j++) {
      const a = arc[0] + ((arc[1] - arc[0]) * (j + (i % 2 ? 0.75 : 0.25))) / round;
      const k = 0.8 + 0.4 * Math.abs(Math.sin(i * 12.9 + j * 7.3));
      const tip = onHide(spans, z, a, len * k);
      strut(part, color, onHide(spans, z, a, -thick), [tip[0], tip[1], tip[2] + lie * k], thick, 0.03, 3);
    }
  }
}

// ---------- the legs ----------

/** One pair of legs, from its right (+x) leg: where the hip is (`z` along the body, `x` out from it), which way it points, and how far out it stands. */
export interface LegPlan {
  z: number;
  x: number;
  /** Radians round from straight ahead. */
  yaw: number;
  /** How far out from the hip the foot stands along the ground. */
  reach: number;
  /** How long its bones are beside the usual (1). */
  long: number;
  /**
   * How far over the knee leans from standing straight up over the leg, toward the tail (radians). 0: a knee held up over the
   * body, as most spiders'. Toward half a turn's half (1.57): legs laid out flat to the sides like a crab's, tips sweeping forward.
   */
  tilt?: number;
}
/** The three bones of a leg: from the hip up to the knee, down to the ankle, and the foot. */
export interface LegBones {
  femur: number;
  tibia: number;
  tarsus: number;
}
export interface CrawlerLeg extends LegBones {
  upper: Part;
  lower: Part;
  toe: Part;
  hip: THREE.Vector3;
  /** Where its foot stands, in the figure's space. */
  stand: THREE.Vector3;
  yaw: number;
  tilt: number;
  /** How far its foot slopes down to the ground (radians). */
  slope: number;
  side: 1 | -1;
  /** Which pair, 0 at the front, and which of the two sets that step turn about: neighbours along a side, and the two of a pair, are never in the same one. */
  pair: number;
  set: 0 | 1;
}
/**
 * Legs for a many-legged body, two for each of `plans`, hung from `top` with their hips at `hip` (height, and where the
 * plans' z starts). Each bone is a part drawn by `draw` along its own +z from the joint, its back up (+y), so the lengthwise
 * tools (bands, fur) work on it. They have no pose until each is placed (see standLeg, curlLeg).
 */
export function crawlerLegs(top: THREE.Object3D, parts: Part[], o: { hip: readonly [y: number, z: number]; bones: LegBones; slope: number; sole: number; plans: readonly LegPlan[]; draw: (bone: keyof LegBones, part: Part, length: number, pair: number) => void }): CrawlerLeg[] {
  return o.plans.flatMap(({ z, x, yaw, reach, long, tilt = 0 }, pair) =>
    ([1, -1] as const).map((side) => {
      const [femur, tibia, tarsus] = [o.bones.femur * long, o.bones.tibia * long, o.bones.tarsus * long];
      const hip = new THREE.Vector3(side * x, o.hip[0], o.hip[1] + z);
      const upper = new Part(top, hip.x, hip.y, hip.z);
      const lower = new Part(upper.joint, 0, 0, femur);
      const toe = new Part(lower.joint, 0, 0, tibia);
      parts.push(upper, lower, toe);
      o.draw("femur", upper, femur, pair);
      o.draw("tibia", lower, tibia, pair);
      o.draw("tarsus", toe, tarsus, pair);
      const stand = new THREE.Vector3(side * (x + Math.sin(yaw) * reach), o.sole, hip.z + Math.cos(yaw) * reach);
      return { upper, lower, toe, femur, tibia, tarsus, hip, stand, yaw: side * yaw, tilt, slope: o.slope, side, pair, set: ((pair + (side > 0 ? 0 : 1)) % 2) as 0 | 1 };
    }),
  );
}
const X = new THREE.Vector3(1, 0, 0);
const _hip = new THREE.Vector3();
const _line = new THREE.Vector3();
const _foot = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _turn = new THREE.Quaternion();
/** The turn that points +z along `ahead` with +y as near `up` as it goes. */
function facing(out: THREE.Quaternion, ahead: THREE.Vector3, up: THREE.Vector3) {
  _z.copy(ahead).normalize();
  _x.crossVectors(up, _z).normalize();
  _y.crossVectors(_z, _x);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}
/** The corner between two sides `a` and `b` of a triangle whose third is `c`. */
const corner = (a: number, b: number, c: number) => Math.acos(THREE.MathUtils.clamp((a * a + b * b - c * c) / (2 * a * b), -1, 1));
/**
 * Bend a leg so its foot is at `foot`, in the space `top` is in, however `top` is placed and turned (so set `top` first): the body
 * can sink, rear and lunge over planted feet. A foot out of reach is brought in along the same line. `raise`: 0 with its
 * foot sloping down to the ground, to 1 thrown up with it pointing at the sky.
 */
export function standLeg(top: THREE.Object3D, leg: CrawlerLeg, foot: THREE.Vector3, raise = 0) {
  _hip.copy(leg.hip).applyQuaternion(top.quaternion).add(top.position);
  const heading = Math.atan2(foot.x - _hip.x, foot.z - _hip.z);
  const slope = leg.slope + (-1.1 - leg.slope) * Math.max(0, Math.min(1, raise));
  _foot.set(Math.sin(heading) * Math.cos(slope), -Math.sin(slope), Math.cos(heading) * Math.cos(slope));
  _line.copy(foot).addScaledVector(_foot, -leg.tarsus).sub(_hip);
  const far = THREE.MathUtils.clamp(_line.length(), Math.abs(leg.femur - leg.tibia) + 0.05, leg.femur + leg.tibia - 0.02);
  // The way the knee points: up, leant over toward the tail by its tilt.
  _pole.set(Math.cos(heading) * leg.side * Math.sin(leg.tilt), Math.cos(leg.tilt), -Math.sin(heading) * leg.side * Math.sin(leg.tilt));
  facing(_q, _line, _pole).multiply(_turn.setFromAxisAngle(X, -corner(leg.femur, far, leg.tibia)));
  leg.upper.joint.quaternion.copy(top.quaternion).invert().multiply(_q);
  leg.lower.joint.quaternion.setFromAxisAngle(X, Math.PI - corner(leg.femur, leg.tibia, far));
  _q.multiply(leg.lower.joint.quaternion).invert();
  leg.toe.joint.quaternion.copy(_q).multiply(facing(_turn, _foot, _pole));
}
/** Hold a leg by its angles, on the body's own terms: turned `yaw` from straight ahead, its three bones `e1`, `e2` and `e3` above level. */
export function curlLeg(leg: CrawlerLeg, yaw: number, e1: number, e2: number, e3: number) {
  leg.upper.joint.rotation.set(-e1, yaw, 0, "YXZ");
  leg.lower.joint.rotation.set(e1 - e2, 0, 0);
  leg.toe.joint.rotation.set(e2 - e3, 0, 0);
}

// ---------- the walk ----------

/** How a many-legged creature walks: its two sets of legs step turn about (CrawlerLeg.set). Lengths are the figure's own units. */
export interface Gait {
  /** How far each foot goes fore and aft of where it stands, and how high it is lifted on the way forward. */
  stride: number;
  lift: number;
  /** The share of a step each foot is on the ground: over a half, there are moments with every foot down. */
  duty: number;
  /** Steps to one of the usual walk's: 2 patters, twice as quick and half as far. */
  cadence: number;
  /** How far behind the pair ahead each pair steps, as a share of a step: a ripple down the legs. */
  lag: number;
}
export interface Walk {
  /** Take in this frame's pose, once a frame before any foot. */
  step(a: Anim): void;
  /** Where it is in its step (radians, always running on), and how much it is walking: 0 stood still to 1. */
  phase(): number;
  going(): number;
  /** Move `at`, where this leg's foot stands, to where the walk has it now. */
  foot(leg: CrawlerLeg, at: THREE.Vector3): void;
}
export function walk(gait: Gait): Walk {
  let [phase, going] = [0, 0];
  let [wasAt, wasSwing, wasAngle] = [-1, 0, 0];
  /** The walk's swing a quarter of a step on, worked out from which way it is going: with the swing, it tells the whole circle. */
  let ahead = 0;
  /** How fast it is stepping (radians a second), evened out: the swing comes in fits when it is quick, and its feet should not. */
  let pace = 0;
  return {
    step(a) {
      const dt = wasAt < 0 ? 0 : Math.max(0, Math.min(0.1, a.t - wasAt));
      if (dt > 0) {
        const rate = (a.swing - wasSwing) / dt;
        const want = Math.sign(rate) * Math.sqrt(Math.max(0, 1 - a.swing * a.swing)) * Math.min(1, Math.abs(rate) / 1.5);
        ahead += (want - ahead) * Math.min(1, dt * 25);
        const much = Math.min(1, Math.hypot(a.swing, ahead) * 1.2);
        going += ((much < 0.08 ? 0 : much) - going) * Math.min(1, dt * 12);
        const angle = much > 0.08 ? Math.atan2(a.swing, ahead) : wasAngle;
        const on = Math.atan2(Math.sin(angle - wasAngle), Math.cos(angle - wasAngle));
        pace += (Math.max(0, on) / dt - pace) * Math.min(1, dt * 9);
        phase += pace * dt * gait.cadence * (a.backing ? -1 : 1);
        wasAngle = angle;
      }
      wasAt = a.t;
      wasSwing = a.swing;
    },
    phase: () => phase,
    going: () => going,
    foot(leg, at) {
      const round = phase / (Math.PI * 2) + leg.set * 0.5 - leg.pair * gait.lag;
      const p = round - Math.floor(round);
      const air = 1 - gait.duty;
      const k = p / air;
      at.z += (p < air ? -1 + 2 * k * k * (3 - 2 * k) : 1 - (2 * (p - air)) / gait.duty) * gait.stride * going;
      if (p < air) at.y += Math.sin(Math.PI * k) * gait.lift * going;
    },
  };
}
/** Seconds since it was last hit, counting on past the act's own end (Anim.act "hit"), for a flinch that takes longer to get over; Infinity if it never was. */
export function sinceHit(): (a: Anim) => number {
  let [n, at] = [-1, -Infinity];
  return (a) => {
    if (a.act?.kind === "hit" && a.act.n !== n) [n, at] = [a.act.n, a.t - a.act.t];
    return a.t - at;
  };
}
