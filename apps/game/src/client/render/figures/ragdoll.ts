// A figure falling apart into a ragdoll when it dies.

import * as THREE from "three";
import { FRAME } from "./palette";
import { Part } from "./part";

// ---------- falling dead ----------

/** Gravity for a body falling, in the figure's units (22 to its height) a second squared: about the real thing. */
const RAG_GRAVITY = 130;
/** Steps a second the fall is worked out in, and rounds of holding each piece together per step. */
const RAG_RATE = 120;
const RAG_ROUNDS = 6;
/** How much of its sideways speed a corner on the ground keeps each step: the ground grips. */
const RAG_GRIP = 0.55;
/**
 * How hard a joint holds the angle it had at the moment of death, per round: a little, so limbs flop but do not fold
 * flat. Held harder, a beast fallen on its side kept its legs out stiff, and from above it looked to be standing.
 */
const RAG_TONE = 0.01;
/** How long a body may go on settling, and how still it must be (units a step) for long enough to call it settled. */
const RAG_MAX = 4;
const RAG_STILL = 0.004;
/**
 * Down, as far as anyone watching can tell (seconds into the fall): on the ground, though it goes on settling by
 * hairs for a while yet (too little to see, but enough that it is seldom still). A body drops its own height under
 * RAG_GRAVITY in about this long; a wolf, measured, is on the ground by 0.55.
 */
const RAG_DOWN = 0.6;
/** How fast the blow that fells it knocks its head away (units a second): enough to topple it over its feet. */
export const RAG_PUSH = 40;
/**
 * Turning a body over onto its side or back as it falls: how hard (radians a second squared) and how fast at most
 * (radians a second). Its pieces are boxes, and a box stays put on any flat face: an ogre sat on the bottom of its
 * body, and a bear stood on its four legs with only its head drooping. What carries the rest is turned till it
 * lies down, and held there, from rolling on over (a bear onto its back) or back up onto its legs (a wolf), for as
 * long as it goes on settling.
 */
const RAG_TOPPLE = 30;
const RAG_TOPPLE_SPEED = 3;
/** Lying, as far as that turning goes: the edge of it that stood upright now this near level (the sine of its slope). */
const RAG_LAID_DOWN = 0.2;
/** No piece of it moves faster than this (units a second), whatever the pushing apart of pieces caught in each other asks. */
const RAG_FASTEST = 90;
/** Getting up off the ground, in seconds: the arms and legs are drawn in first, and the body rises after them. */
export const RISE_LIMBS = 0.5;
export const RISE_BODY_FROM = 0.15;
export const RISE_BODY = 0.75;
interface RagPiece {
  part: Part;
  /** Its box's eight corners and its joint: indices into the particles. */
  corners: number[];
  /** The part its box hangs from (null: the one that carries the rest, or one hung straight from the body's top). */
  parent: RagPiece | null;
  /** Its joint's turn, relative to the figure, as it fell, and the middle of its box then. */
  q0: THREE.Quaternion;
  mid0: THREE.Vector3;
  origin0: THREE.Vector3;
  /** Its box's three edges as it fell (corner 0 to 1, 2 and 4), for working out how it has turned since. */
  frame0: THREE.Matrix4;
  depth: number;
}
/** Two particles held `length` apart, `stiff` of the way each round. */
type RagStick = [number, number, number, number];
export interface Ragdoll {
  /** Work the fall on by `dt` seconds and pose the figure to match. False once it has come to rest. */
  step(dt: number): boolean;
  /** Down on the ground and lying still (or given up waiting for it to be), though it may twitch on a little. */
  down(): boolean;
  /** Put every joint back as it was when it fell (for one got up again). */
  restore(): void;
}
export const _rq = new THREE.Quaternion();
const _rm = new THREE.Matrix4();
export const _rv = new THREE.Vector3();
const _rx = new THREE.Vector3();
const _ry = new THREE.Vector3();
const _rz = new THREE.Vector3();
/** A frame (a turn) from three edges of a box: the first as it is, the second squared to it, the third across both. */
function frameOf(p: Float32Array, c: number[], out: THREE.Matrix4) {
  const at = (i: number, v: THREE.Vector3) => v.set(p[c[i] * 3], p[c[i] * 3 + 1], p[c[i] * 3 + 2]);
  const o = at(0, _rv);
  at(1, _rx).sub(o).normalize();
  at(2, _ry).sub(o);
  _ry.addScaledVector(_rx, -_ry.dot(_rx)).normalize();
  _rz.crossVectors(_rx, _ry);
  return out.makeBasis(_rx, _ry, _rz);
}
/**
 * Let a figure go limp and fall: each part of it a solid box of eight particles, each joint a particle held to
 * the boxes either side of it, all of them dropped under gravity onto the ground under its feet (y = 0 in the
 * figure's own space) and pushed `push` (in that space, along the ground) by the blow that felled it. Each frame
 * the boxes are read back as turns of the joints, so whatever the rig is (a man, a wolf, a bat), it crumples
 * as it is jointed.
 */
export function ragdoll(top: THREE.Group, parts: Part[], push: THREE.Vector3): Ragdoll {
  const scaler = top.parent!;
  scaler.updateWorldMatrix(true, true);
  const toFigure = new THREE.Matrix4().copy(scaler.matrixWorld).invert();
  const figureQ = new THREE.Quaternion();
  scaler.getWorldQuaternion(figureQ);
  const fromFigure = figureQ.clone().invert();
  const byJoint = new Map(parts.map((p) => [p.joint as THREE.Object3D, p]));
  const saved = new Map<THREE.Object3D, THREE.Quaternion>(parts.map((p) => [p.joint, p.joint.quaternion.clone()]));
  saved.set(top, top.quaternion.clone());
  const savedTop = top.position.clone();

  const pos: number[] = [];
  const sticks: RagStick[] = [];
  const add = (v: THREE.Vector3) => (pos.push(v.x, v.y, v.z), pos.length / 3 - 1);
  const dist = (a: number, b: number) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
  const stick = (a: number, b: number, stiff = 1) => sticks.push([a, b, dist(a, b), stiff]);

  // Each part's box, in the figure's space as it stands now.
  const pieces: RagPiece[] = [];
  const box = new THREE.Box3();
  const piece = new THREE.Box3();
  for (const part of parts) {
    if (part.fluff) continue;
    box.makeEmpty();
    part.skin.updateMatrix();
    for (const o of part.skin.children) {
      if (!(o instanceof THREE.Mesh) || !o.userData.body) continue;
      o.geometry.computeBoundingBox();
      box.union(piece.copy(o.geometry.boundingBox!).applyMatrix4(part.skin.matrix));
    }
    if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(1, 1, 1));
    // Nothing quite flat, so its box always has a turn to read back.
    const size = box.getSize(new THREE.Vector3()).max(new THREE.Vector3(0.8, 0.8, 0.8));
    box.setFromCenterAndSize(box.getCenter(new THREE.Vector3()), size);
    const m = _rm.multiplyMatrices(toFigure, part.joint.matrixWorld);
    const corners: number[] = [];
    for (let i = 0; i < 8; i++) {
      const c = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      corners.push(add(c.applyMatrix4(m)));
    }
    corners.push(add(new THREE.Vector3().setFromMatrixPosition(m)));
    for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) stick(corners[a], corners[b]);
    const q0 = new THREE.Quaternion();
    part.joint.getWorldQuaternion(q0).premultiply(fromFigure);
    let depth = 0;
    for (let o = part.joint.parent; o && o !== top; o = o.parent) depth++;
    pieces.push({ part, corners, parent: null, q0, mid0: box.getCenter(new THREE.Vector3()).applyMatrix4(m), origin0: new THREE.Vector3().setFromMatrixPosition(m), frame0: new THREE.Matrix4(), depth });
  }
  if (pieces.length === 0) return { step: () => false, down: () => true, restore() {} };
  const atStart = new Float32Array(pos);
  for (const p of pieces) frameOf(atStart, p.corners, p.frame0);
  // What carries the rest: the biggest part hung straight from the top (a body, a torso).
  const volume = (p: RagPiece) => dist(p.corners[0], p.corners[1]) * dist(p.corners[0], p.corners[2]) * dist(p.corners[0], p.corners[4]);
  const roots = pieces.filter((p) => p.depth === 0);
  const main = (roots.length > 0 ? roots : pieces).reduce((a, b) => (volume(b) > volume(a) ? b : a));
  // Each joint held to the box above it (a part hung from the top, to the main one's), and a little to the angle it had.
  for (const p of pieces) {
    if (p === main) continue;
    let up: THREE.Object3D | null = p.part.joint.parent;
    while (up && up !== top && !byJoint.has(up)) up = up.parent;
    const parentPart = up && up !== top ? byJoint.get(up)! : main.part;
    p.parent = pieces.find((q) => q.part === parentPart) ?? main;
    const joint = p.corners[8];
    for (let i = 0; i < 8; i++) stick(joint, p.parent.corners[i]);
    stick(p.corners[0], p.parent.corners[7], RAG_TONE);
    stick(p.corners[7], p.parent.corners[0], RAG_TONE);
  }
  // The joint particle is carried on its own box too.
  for (const p of pieces) for (let i = 0; i < 8; i++) stick(p.corners[8], p.corners[i]);

  // What carries the rest is turned over till the edge of its box that stood upright lies along the ground: a body
  // onto its back or its front, a beast onto its side. It rolls about its longest edge along the ground (across
  // the shoulders, a beast's length), the way the blow knocks it, and either way for a blow head on to that; one
  // no wider one way than the other (a post) falls the way it was knocked. One squat already (a turtle)
  // is left be.
  const edgeAt = (p: ArrayLike<number>, k: number, out: THREE.Vector3) => {
    const a = main.corners[0];
    const b = main.corners[k];
    return out.set(p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2]);
  };
  const edges = [1, 2, 4].map((k) => {
    const v = edgeAt(pos, k, new THREE.Vector3());
    return { k, length: v.length(), dir: v.normalize() };
  });
  const upright = edges.reduce((a, b) => (Math.abs(b.dir.y) > Math.abs(a.dir.y) ? b : a));
  const [e1, e2] = edges.filter((e) => e !== upright);
  const along = new THREE.Vector3(push.x, 0, push.z).normalize();
  // The way the top of it goes: across its long edge, to the side the blow knocks it.
  const fallTo = new THREE.Vector3();
  if (Math.max(e1.length, e2.length) < Math.min(e1.length, e2.length) * 1.25) fallTo.copy(along);
  else {
    const long = e1.length > e2.length ? e1 : e2;
    fallTo.set(long.dir.x, 0, long.dir.z).cross(_ry.set(0, 1, 0)).normalize();
    const knocked = fallTo.dot(along);
    if (knocked < 0 || (Math.abs(knocked) < 0.2 && Math.random() < 0.5)) fallTo.negate();
  }
  const toppling = upright.length >= Math.min(e1.length, e2.length) * 0.9 && Math.abs(upright.dir.y) > RAG_LAID_DOWN;
  // Turning about this, the top of it goes toward `fallTo`.
  const axis = new THREE.Vector3().crossVectors(_ry.set(0, 1, 0), fallTo).normalize();
  const mid = new THREE.Vector3();
  const n = pos.length / 3;
  // Nothing starts under the ground (a foot drawn a little into it, or one already lying), or it would be thrown out of it.
  let low = 0;
  for (let i = 0; i < n; i++) low = Math.min(low, pos[i * 3 + 1]);
  for (let i = 0; i < n; i++) pos[i * 3 + 1] -= low;
  const now = new Float32Array(pos);
  const was = new Float32Array(pos);
  // Knocked away from the blow, the higher the harder, so it topples over its feet; and a little up.
  const h = 1 / RAG_RATE;
  // Turned over, it is knocked the way it turns, or the two together lay it on an edge (a post on its crosspiece).
  const kick = toppling ? fallTo.clone().multiplyScalar(push.length()) : push;
  for (let i = 0; i < n; i++) {
    const lift = Math.max(0, now[i * 3 + 1]) / FRAME;
    was[i * 3] -= kick.x * lift * h;
    was[i * 3 + 1] -= 6 * lift * h;
    was[i * 3 + 2] -= kick.z * lift * h;
  }
  const order = [...pieces].sort((a, b) => a.depth - b.depth);
  // Where the main joint is in the top's space, and how it is turned there (undone): the top is carried by it.
  top.updateWorldMatrix(true, true);
  const mainAt = new THREE.Vector3().setFromMatrixPosition(_rm.copy(top.matrixWorld).invert().multiply(main.part.joint.matrixWorld));
  const topQ0 = new THREE.Quaternion();
  top.getWorldQuaternion(topQ0).premultiply(fromFigure);
  const mainQ0 = main.q0.clone();
  const mainInTop = topQ0.clone().invert().multiply(main.q0).invert();
  let time = 0;
  let spare = 0;
  let still = 0;

  const solve = () => {
    const keep = 0.998;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        const j = i * 3 + k;
        const v = Math.max(-RAG_FASTEST * h, Math.min(RAG_FASTEST * h, (now[j] - was[j]) * keep));
        was[j] = now[j];
        now[j] += v;
      }
      now[i * 3 + 1] -= RAG_GRAVITY * h * h;
    }
    // Turning it over: the whole of it pushed round its middle, as one piece, till what carries the rest lies, and
    // then slowed to a stop there. How fast it turns now is read off how all of it moves round the middle.
    if (toppling) {
      mid.set(0, 0, 0);
      for (let i = 0; i < n; i++) (mid.x += now[i * 3]), (mid.y += now[i * 3 + 1]), (mid.z += now[i * 3 + 2]);
      mid.divideScalar(n);
      let spin = 0;
      let reach = 0;
      for (let i = 0; i < n; i++) {
        _rx.set(now[i * 3] - mid.x, now[i * 3 + 1] - mid.y, now[i * 3 + 2] - mid.z);
        _rx.addScaledVector(axis, -_rx.dot(axis));
        _ry.set(now[i * 3] - was[i * 3], now[i * 3 + 1] - was[i * 3 + 1], now[i * 3 + 2] - was[i * 3 + 2]);
        spin += _rz.crossVectors(_rx, _ry).dot(axis);
        reach += _rx.lengthSq();
      }
      spin /= h * (reach || 1);
      const lying = Math.abs(edgeAt(now, upright.k, _rv).normalize().y) <= RAG_LAID_DOWN;
      const want = lying ? 0 : RAG_TOPPLE_SPEED;
      const more = Math.max(-RAG_TOPPLE * h, Math.min(RAG_TOPPLE * h, want - spin));
      // Only ever toward lying: never slowed while it is still getting there, nor turned back once it is past.
      if (lying ? more < 0 && spin > 0 : more > 0) {
        for (let i = 0; i < n; i++) {
          _rx.set(now[i * 3] - mid.x, now[i * 3 + 1] - mid.y, now[i * 3 + 2] - mid.z);
          _rz.crossVectors(axis, _rx).multiplyScalar(more * h);
          now[i * 3] += _rz.x;
          now[i * 3 + 1] += _rz.y;
          now[i * 3 + 2] += _rz.z;
        }
      }
    }
    for (let round = 0; round < RAG_ROUNDS; round++) {
      for (const [a, b, length, stiff] of sticks) {
        const dx = now[b * 3] - now[a * 3];
        const dy = now[b * 3 + 1] - now[a * 3 + 1];
        const dz = now[b * 3 + 2] - now[a * 3 + 2];
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        const k = ((d - length) / d) * 0.5 * stiff;
        now[a * 3] += dx * k;
        now[a * 3 + 1] += dy * k;
        now[a * 3 + 2] += dz * k;
        now[b * 3] -= dx * k;
        now[b * 3 + 1] -= dy * k;
        now[b * 3 + 2] -= dz * k;
      }
      // The ground: nothing goes under it, and what touches it is held back by it.
      for (let i = 0; i < n; i++) {
        if (now[i * 3 + 1] >= 0) continue;
        now[i * 3 + 1] = 0;
        // Stopped dead on it: being pushed up out of it (a foot drawn a little into the ground) is no leap.
        was[i * 3 + 1] = 0;
        was[i * 3] = now[i * 3] - (now[i * 3] - was[i * 3]) * RAG_GRIP;
        was[i * 3 + 2] = now[i * 3 + 2] - (now[i * 3 + 2] - was[i * 3 + 2]) * RAG_GRIP;
      }
    }
    let most = 0;
    for (let j = 0; j < now.length; j++) most = Math.max(most, Math.abs(now[j] - was[j]));
    return most;
  };

  const turned = new THREE.Matrix4();
  const parentQ = new THREE.Quaternion();
  /** Read the boxes back as the figure's pose: the top carried with the main box, every other joint turned with its own. */
  const pose = () => {
    const rel = (p: RagPiece) => {
      frameOf(now, p.corners, turned);
      return _rq.setFromRotationMatrix(turned.multiply(_rm.copy(p.frame0).transpose()));
    };
    // The top: turned as the main box has, and placed so the main joint lands where its particle is.
    top.quaternion.copy(rel(main)).multiply(mainQ0).multiply(mainInTop);
    const j = main.corners[8];
    top.position.set(now[j * 3], now[j * 3 + 1], now[j * 3 + 2]).sub(_rv.copy(mainAt).applyQuaternion(top.quaternion));
    top.updateMatrixWorld(true);
    for (const p of order) {
      if (p === main) continue;
      const want = rel(p).multiply(p.q0);
      p.part.joint.parent!.getWorldQuaternion(parentQ).premultiply(fromFigure);
      p.part.joint.quaternion.copy(parentQ.invert().multiply(want));
      p.part.joint.updateMatrixWorld(true);
    }
  };

  return {
    step(dt) {
      if (time >= RAG_MAX) return false;
      spare += Math.min(dt, 0.1);
      while (spare >= h) {
        spare -= h;
        time += h;
        still = solve() < RAG_STILL ? still + h : 0;
      }
      pose();
      return still < 0.5 && time < RAG_MAX;
    },
    down: () => time >= RAG_DOWN || still >= 0.5,
    restore() {
      for (const [joint, q] of saved) joint.quaternion.copy(q);
      top.position.copy(savedTop);
    },
  };
}
