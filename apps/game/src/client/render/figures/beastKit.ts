// The kit for four-legged creatures: lengthwise bodies, pelts, struts, legs and paws.

import * as THREE from "three";
import { Anim, BREATHE, CLAW, CLAW_ACTS, FLARE, FLURRY, FLURRY_BLOWS, HOWL, RAKE, ROAR, STRIDE, along } from "./acts";
import { SWOOSH_TINT, makeSwoosh } from "./effects";
import { Pt, Ring } from "./geometry";
import { ringAt } from "./head";
import { HALF_PI, Rot } from "./palette";
import { Part } from "./part";

// ---------- creatures ----------

/** Rings for a loft lying along z, nose toward +z: each its z, half-width, half-height, and how high its middle is. */
export type Span = readonly [z: number, rx: number, ry: number, up?: number];
/**
 * A faceted tube lying along z through `spans` (see Span): a body, a snout, a tail. Its flat faces are under
 * and over it and to each side. `pitch` tips its +z end up (and its -z end down), from (x, y, z).
 */
export function lengthwise(part: Part, color: string, spans: readonly Span[], sides = 8, x = 0, y = 0, z = 0, pitch = 0) {
  part.loft(color, spans.map(([sz, rx, ry, up = 0]): Ring => [sz, rx, ry, -up]), sides, x, y, z, [HALF_PI - pitch, 0, 0]);
}
/**
 * A hide of fur over part of a lengthwise loft: between `z0` and `z1`, round it from angle `a0` to `a1`
 * (radians from straight up, toward +x), `by` outside it. A dark stripe down a back, a pale belly, frost.
 */
export function pelt(part: Part, color: string, spans: readonly Span[], z0: number, z1: number, a0: number, a1: number, by = 0.14) {
  const pts: Pt[] = [];
  for (let i = 0; i <= 4; i++) {
    const z = z0 + ((z1 - z0) * i) / 4;
    const r = ringAt(spans as readonly Ring[], z);
    for (let j = 0; j <= 4; j++) {
      const a = a0 + ((a1 - a0) * j) / 4;
      pts.push([Math.sin(a) * (r.rx + by), r.dz + Math.cos(a) * (r.rz + by), z]);
    }
  }
  part.shape(color, pts);
}
/**
 * A stripe of fur over a lengthwise loft that wanders round it as it runs along: `path` is its course, each step a z
 * and the angles (radians from straight up, toward +x) it spans there, `by` outside it. Between each two steps it is
 * a patch of its own (see pelt), so it may curve from the flank up over the back: a wolverine's pale band, a stripe
 * that runs up onto a tail.
 */
export function stripe(part: Part, color: string, spans: readonly Span[], path: readonly (readonly [z: number, a0: number, a1: number])[], by = 0.14) {
  for (let k = 1; k < path.length; k++) {
    const pts: Pt[] = [];
    for (const [z, a0, a1] of [path[k - 1], path[k]]) {
      const r = ringAt(spans as readonly Ring[], z);
      for (let j = 0; j <= 4; j++) {
        const a = a0 + ((a1 - a0) * j) / 4;
        pts.push([Math.sin(a) * (r.rx + by), r.dz + Math.cos(a) * (r.rz + by), z]);
      }
    }
    part.shape(color, pts);
  }
}
/** A tapered, faceted rod from `a` to `b`: a bone, a post, a crossbar. */
export function strut(part: Part, color: string, a: Pt, b: Pt, ra: number, rb = ra, sides = 6) {
  const along = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = along.length();
  const turn = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize()));
  part.loft(color, [[0, ra, ra], [len, rb, rb]], sides, a[0], a[1], a[2], [turn.x, turn.y, turn.z]);
}
/** A flat pill `rx` by `ry` and `depth` thick, facing +z before `rot`: a shine, a stitched mouth. */
export function spot(part: Part, color: string, rx: number, ry: number, depth: number, x: number, y: number, z: number, rot?: Rot) {
  const pts: Pt[] = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    for (const d of [-depth / 2, depth / 2]) pts.push([Math.cos(a) * rx, Math.sin(a) * ry, d]);
  }
  part.shape(color, pts, x, y, z, rot);
}
/**
 * The four-legged gait a wolf and a bear share. `across` is half the body's width, `tall` the back's height,
 * and `stoop` how far (radians) the head is carried nose-down: a wolf's, low and growling. `paws`, for a beast that
 * swipes (see CLAW, FLURRY): its forepaws, right then left, each with the point at its claws' tips and the swoosh
 * they leave. A single swipe is the right's.
 */
export function fourLegs(top: THREE.Group, legs: Part[], head: Part, tail: Part | null, across: number, tall: number, stoop = 0, paws: Paw[] = []) {
  const pose = (a: Anim) => {
    if (a.getUp) {
      // On its belly, the forelegs out in front and the hind legs tucked forward beside it, the head up.
      top.rotation.set(0, 0, 0);
      top.position.set(0, 1.4 - legs[0].joint.position.y, 0);
      for (const leg of legs) {
        const fore = leg.joint.position.z > 0;
        leg.joint.rotation.set(fore ? -HALF_PI : -HALF_PI * 0.85, 0, fore ? 0 : Math.sign(leg.joint.position.x) * 0.35);
      }
      head.joint.rotation.set(stoop * 0.5 - 0.15, 0, 0);
      if (tail) tail.joint.rotation.y = 0;
      return;
    }
    if (a.lying) {
      // On its side.
      top.rotation.set(0, 0, HALF_PI);
      top.position.set(tall * 0.55, across, 0);
      for (const leg of legs) leg.joint.rotation.set(0, 0, 0);
      head.joint.rotation.set(0, 0, 0);
      return;
    }
    if (a.act?.kind === "breathe") {
      // Drawing breath with its front lifted and head thrown back, then braced and leant in, head thrust out and down,
      // trembling as the breath pours out. The forelegs splay a little to brace it.
      const t = a.act.t;
      const rear = along(BREATHE.rear, t);
      const behind = -Math.min(...legs.map((leg) => leg.joint.position.z));
      const hips = legs[0].joint.position.y;
      const shake = along(BREATHE.shake, t) * Math.sin(t * 50) * 0.035;
      const brace = Math.max(0, along(BREATHE.step, t));
      top.rotation.set(-rear, 0, shake * 0.4);
      top.position.set(0, (a.breath + 1) * 0.06 + Math.max(0, behind * Math.sin(rear) + hips * (1 - Math.cos(rear))), along(BREATHE.step, t) * STRIDE * 0.5 * a.scale);
      for (const leg of legs) {
        const fore = leg.joint.position.z > 0;
        const side = Math.sign(leg.joint.position.x) || 1;
        leg.joint.rotation.set(fore ? -rear * 0.6 - brace * 0.25 : rear + brace * 0.15, 0, fore ? -side * brace * 0.18 : 0);
      }
      head.joint.rotation.set(stoop + rear + along(BREATHE.head, t) + shake, shake * 0.5, 0);
      if (tail) tail.joint.rotation.set(0, 0, 0);
      return;
    }
    if (a.act?.kind === "flare") {
      // Hunkered down, legs splayed out wide and fore and hind spread apart, the body sunk between them (by as much as
      // they lower the hips) and the head held low, trembling; then sprung up stiff-legged, legs flung out, head up.
      const t = a.act.t;
      const crouch = along(FLARE.crouch, t);
      const splay = along(FLARE.splay, t);
      const hips = legs[0].joint.position.y;
      const shake = along(FLARE.shake, t) * Math.sin(t * 60) * 0.05;
      const out = splay * 0.6;
      const spread = splay * 0.5;
      const sunk = hips * (1 - Math.cos(out) * Math.cos(spread)) * Math.max(0, Math.min(1, crouch + 0.6));
      top.rotation.set(shake * 0.3, 0, shake);
      top.position.set(shake * 0.4, (a.breath + 1) * 0.06 - sunk + Math.max(0, -crouch) * hips * 0.45, 0);
      for (const leg of legs) {
        const fore = leg.joint.position.z > 0;
        const side = Math.sign(leg.joint.position.x) || 1;
        leg.joint.rotation.set(fore ? -spread : spread, 0, -side * out);
      }
      head.joint.rotation.set(stoop + along(FLARE.head, t) + shake, shake * 0.6, 0);
      if (tail) tail.joint.rotation.set(Math.max(0, -crouch) * -0.6, 0, 0);
      return;
    }
    if (a.act?.kind === "howl") {
      // Sat back on its haunches (lifted as it tips, so the hind feet stay on the ground), forelegs reaching a little,
      // the head thrown right up at the sky and trembling as it holds the note.
      const t = a.act.t;
      const rear = along(HOWL.rear, t);
      const behind = -Math.min(...legs.map((leg) => leg.joint.position.z));
      const hips = legs[0].joint.position.y;
      top.rotation.set(-rear, 0, 0);
      top.position.set(0, (a.breath + 1) * 0.06 + behind * Math.sin(rear) + hips * (1 - Math.cos(rear)), 0);
      for (const leg of legs) leg.joint.rotation.set(leg.joint.position.z > 0 ? -rear * 0.6 : rear, 0, 0);
      const shake = along(HOWL.shake, t) * Math.sin(t * 55) * 0.04;
      head.joint.rotation.set(stoop + rear + along(HOWL.head, t) + shake, 0, shake * 0.5);
      if (tail) tail.joint.rotation.set(0, 0, 0);
      return;
    }
    if (paws.length > 0 && a.act && CLAW_ACTS.has(a.act.kind)) {
      // Reared back on the hind legs (lifted as it tips, so their feet stay on the ground), a paw (or both) raised and raked down.
      const t = a.act.t;
      const kind = a.act.kind;
      const blow = kind === "flurry" ? FLURRY : kind === "rake" ? RAKE : kind === "roar" ? ROAR : CLAW;
      const rear = along(blow.rear, t);
      const behind = -Math.min(...legs.map((leg) => leg.joint.position.z));
      const hips = legs[0].joint.position.y;
      top.rotation.set(-rear, 0, 0);
      top.position.set(0, (a.breath + 1) * 0.06 + behind * Math.sin(rear) + hips * (1 - Math.cos(rear)), along(blow.step, t) * STRIDE * 0.5 * a.scale);
      for (const leg of legs) {
        const i = paws.findIndex((p) => p.leg === leg);
        const swing = kind === "flurry" ? FLURRY.paws[i] : i === 0 && kind === "claw" ? CLAW : i === 0 && kind === "rake" ? RAKE : undefined;
        const side = Math.sign(leg.joint.position.x) || 1;
        if (swing) leg.joint.rotation.set(along(swing.lift, t), 0, -side * along(swing.sweep, t));
        // A foreleg not swiping comes up off the ground with the rest of the front, reaching a little; the hind legs stay upright.
        else leg.joint.rotation.set(leg.joint.position.z > 0 ? -rear * 0.8 : rear, 0, 0);
      }
      // The head kept on the target as the body rears (turned down by as much as it tips up), and dipped into each blow.
      // A roar shakes the head as it bellows.
      const shake = kind === "roar" && t > ROAR.shake[0] && t < ROAR.shake[1] ? Math.sin(t * 46) * 0.07 : 0;
      head.joint.rotation.set(stoop + rear + along(blow.head, t) + shake, shake * 0.6, 0);
      if (tail) tail.joint.rotation.set(0, 0, 0);
      return;
    }
    top.rotation.set(-a.strike * 0.3, 0, 0);
    top.position.set(0, (a.breath + 1) * 0.06 + a.strike * 1.2, 0);
    // (Every turn of a joint is set, not one of them: getting up from a fall, it is eased back from however it lay.)
    legs.forEach((leg, i) => leg.joint.rotation.set((i === 0 || i === 3 ? 1 : -1) * a.swing * 0.7, 0, 0));
    head.joint.rotation.set(stoop + a.breath * 0.04 + a.strike * 0.35, 0, 0);
    if (tail) tail.joint.rotation.set(0, Math.sin(a.t * 3.1) * 0.3, 0);
  };
  return (a: Anim) => {
    pose(a);
    paws.forEach((paw, i) => clawTrail(top, paw, i, a));
  };
}
/**
 * A beast's leg rings (top first) with its top rounded off into a dome, a haunch or a shoulder: a flat-cut top
 * showed its square edge wherever the leg stood out past the body.
 */
export function domed(rings: Ring[]): Ring[] {
  const [y, rx, rz, dz = 0] = rings[0];
  const h = Math.min(rx, rz) * 0.9;
  return [[y + h, rx * 0.2, rz * 0.2, dz], [y + h * 0.8, rx * 0.62, rz * 0.62, dz], [y + h * 0.45, rx * 0.9, rz * 0.9, dz], ...rings];
}
/** A forepaw a beast swipes with (see fourLegs): the leg, where its claws' tips are on it, and the swoosh they leave. */
interface Paw {
  leg: Part;
  tip: THREE.Vector3;
  swoosh: ReturnType<typeof makeSwoosh>;
}
/** A forepaw to swipe with: the swoosh is made now, with the figure, so it is put away with it. */
export function pawOf(leg: Part, tip: THREE.Vector3): Paw {
  return { leg, tip, swoosh: makeSwoosh() };
}
const pawAt = { shoulder: new THREE.Vector3(), claws: new THREE.Vector3() };
/**
 * The swoosh behind a swiping paw's claws, tracked each frame from the shoulder (what the paw turns about) to the
 * claws' tips, in the frame `top` hangs in (the figure's own units, as a held weapon's). `which` paw: 0 the right.
 */
function clawTrail(top: THREE.Group, paw: Paw, which: number, a: Anim) {
  const root = top.parent;
  if (!root) return;
  if (!paw.swoosh.mesh.parent) root.add(paw.swoosh.mesh);
  if (a.lying || a.getUp) return paw.swoosh.hide();
  // Only the rakes down leave one, not the paw going up.
  const t = a.act?.t ?? 0;
  const swiping =
    a.act?.kind === "claw" ? which === 0 && t >= CLAW.rake[0] && t <= CLAW.rake[1]
    : a.act?.kind === "rake" ? which === 0 && t >= RAKE.rake[0] && t <= RAKE.rake[1]
    : a.act?.kind === "flurry" ? FLURRY_BLOWS.some((h, n) => n % 2 === which && t >= h - FLURRY.trail[0] && t <= h + FLURRY.trail[1])
    : false;
  if (swiping) paw.swoosh.tint(SWOOSH_TINT[a.act!.kind]!.color, SWOOSH_TINT[a.act!.kind]!.bright);
  // (`track` keeps copies of what it is given.)
  paw.swoosh.track(a.t, placeIn(paw.leg.joint, ORIGIN, pawAt.shoulder, root), placeIn(paw.leg.joint, paw.tip, pawAt.claws, root), swiping);
}
const ORIGIN = new THREE.Vector3();
const chainOf = new THREE.Matrix4();
/** Where `at`, a point in `frame`, is in the frame of `root`, one of the joints it hangs from. */
function placeIn(frame: THREE.Object3D, at: THREE.Vector3, out: THREE.Vector3, root: THREE.Object3D) {
  chainOf.identity();
  for (let joint: THREE.Object3D | null = frame; joint && joint !== root; joint = joint.parent) {
    joint.updateMatrix();
    chainOf.premultiply(joint.matrix);
  }
  return out.copy(at).applyMatrix4(chainOf);
}
/** A number from 0 to 1 that is the same every time for the same `i` and `salt`: where a tuft of fur falls. */
export const jitter = (i: number, salt: number) => {
  const s = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/**
 * A spike of ragged fur standing off a hide at `at`: it points along `out` (x and y, outward from the body),
 * `len` long, swept back toward -z by `back`, `w` wide at its root. Its root is sunk into the hide.
 */
export function tuft(part: Part, color: string, at: Pt, out: readonly [number, number], len: number, w: number, back: number) {
  const [x, y, z] = at;
  const n = Math.hypot(out[0], out[1]) || 1;
  const ox = out[0] / n;
  const oy = out[1] / n;
  const base: Pt = [x - ox * 0.25, y - oy * 0.25, z];
  part.shape(color, [
    [base[0] + oy * w, base[1] - ox * w, z + w * 0.6],
    [base[0] - oy * w, base[1] + ox * w, z + w * 0.6],
    [base[0], base[1], z - w * 0.8],
    [x + ox * len, y + oy * len, z - back],
  ]);
}
