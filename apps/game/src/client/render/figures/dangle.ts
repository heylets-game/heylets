// What hangs and spins from a figure: the pendulum swing of dangling gear, spinning blades and flickering bolts.

import * as THREE from "three";
import { Part } from "./part";

/** Something turning freely about an axis in the hand (see Kit.spin): its angle, how fast it turns, and the hand's last turn. */
export interface Spinner {
  joint: THREE.Object3D;
  /** The axis it turns about, in the hand's frame. */
  axis: THREE.Vector3;
  angle: number;
  speed: number;
  /** The speed it turns at on its own, and eases back to (see Kit.spin). */
  own: number;
  /** The hand's turn in the world last frame, once it has been `seen`. */
  was: THREE.Quaternion;
  seen: boolean;
}
/** How many times a second a flashing thing may change, and how often it is dark between flashes. */
const FLASH_RATE = 15;
const FLASH_DARK = 0.45;
/**
 * Flash what flickers in the hand: many times a second one of its shapes shows, or none, picked from the clock
 * (the same for anyone watching, and for a test), so a bolt zaps about the glass, a different fork each time.
 * A slot's length wanders too, so it never settles into a beat.
 */
export function flashBolts(sets: THREE.Object3D[][], time: number) {
  const slot = Math.floor(time * FLASH_RATE + Math.sin(time * 2.3) * 1.5);
  sets.forEach((set, k) => {
    const h = Math.abs(Math.sin((slot + 1) * 12.9898 + k * 78.233) * 43758.5453) % 1;
    const pick = h < FLASH_DARK ? -1 : Math.min(set.length - 1, Math.floor(((h - FLASH_DARK) / (1 - FLASH_DARK)) * set.length));
    set.forEach((joint, i) => (joint.visible = i === pick));
  });
}
/** How fast a spinner turns on its own, in radians a second, and how quickly it eases back to that after a jolt. */
export const SPIN_SPEED = 0.7;
const SPIN_EASE = 1.4;
/**
 * A hand turning further than this about the axis in one frame (radians) has snapped round, as a figure does when
 * it turns to face a new way: that leaves the ring be, rather than setting it whirling. And how much one frame's
 * turn may add to its speed (radians a second), so a sharp flick sets it going only so fast.
 */
const SPIN_SNAP = 0.8;
const SPIN_KICK = 3;
const _spinQ = new THREE.Quaternion();
const _spinNow = new THREE.Quaternion();
const _spinAxis = new THREE.Vector3();
/**
 * Turn what spins freely: on its own, slowly; and as the hand turns about its axis it stays behind, as a loose
 * ring would, its speed taking up the difference and easing back to its own turn.
 */
export function turnSpinners(list: Spinner[], dt: number) {
  for (const sp of list) {
    const hand = sp.joint.parent;
    if (!hand) continue;
    hand.updateWorldMatrix(true, false);
    const now = _spinNow;
    hand.matrixWorld.decompose(_pos, now, _scale);
    if (sp.seen && dt > 0) {
      // How far the hand has turned about the spinner's axis since last frame (the axis in the world).
      _spinQ.copy(now).multiply(_inv.copy(sp.was).invert());
      // The shorter way round (q and -q are the same turn).
      if (_spinQ.w < 0) _spinQ.set(-_spinQ.x, -_spinQ.y, -_spinQ.z, -_spinQ.w);
      _spinAxis.copy(sp.axis).applyQuaternion(now).normalize();
      const turned = 2 * Math.atan2(_spinQ.x * _spinAxis.x + _spinQ.y * _spinAxis.y + _spinQ.z * _spinAxis.z, _spinQ.w);
      // Left behind by the hand's turn, it is set spinning the other way, then eases back to its own speed.
      if (Math.abs(turned) < SPIN_SNAP) sp.speed -= Math.max(-SPIN_KICK, Math.min(SPIN_KICK, (turned / dt) * 0.6));
      sp.speed += (sp.own - sp.speed) * (1 - Math.exp(-SPIN_EASE * dt));
      sp.speed = Math.max(-8, Math.min(8, sp.speed));
      sp.angle += sp.speed * dt;
    }
    sp.was.copy(now);
    sp.seen = true;
    sp.joint.quaternion.setFromAxisAngle(sp.axis, sp.angle);
  }
}
/** One joint of something hanging loose: a length of chain, or the weight on its end. */
export interface Link {
  joint: THREE.Group;
  /** From its pivot to its end (the next joint's pivot, or where its weight is), as built, in its parent's frame. */
  rest: THREE.Vector3;
  /** How big its end is, in the figure's units: how far it is kept off the body (0 not at all). */
  size: number;
  /** How heavy its end is, against the others in the chain. */
  weight: number;
  /** Where its end is in the world, and where it was a step ago (its speed). */
  at: THREE.Vector3;
  was: THREE.Vector3;
}
/**
 * Something hanging loose in a hand, swung by how the hand really moves through the world: a turn on the spot, a
 * run, a blow, an arm swinging on the march all fling it, and it falls back under its own weight. One link is a
 * pendulum; more (a flail's chain jointed half way) bend as they swing, the ball on the end pulling the chain.
 */
export interface Dangling {
  links: Link[];
  /** How far a single link may swing from where it was built, in radians, if not all the way round (a clapper). */
  limit?: number;
  /** The haft the end hangs by, in the hand's frame: the last link's end is kept `r` from the line between. */
  clear?: { from: THREE.Vector3; to: THREE.Vector3; r: number };
  /** Whether it has been hung yet, and where the pivot was in the world last frame. */
  placed: boolean;
  pivot: THREE.Vector3;
}
/** A piece of the body as a capsule (a line, rounded out by `r`) in its joint's space, for what swings to bump against. */
interface BodyCapsule {
  joint: THREE.Object3D;
  a: THREE.Vector3;
  b: THREE.Vector3;
  r: number;
}
/**
 * Fit a capsule round each body part, once it is built: along the longest side of what is drawn on it, as thick
 * as the other two sides on average. So a broad-shouldered or long-legged hero's is their own shape.
 */
export function bodyCapsules(parts: Part[]): BodyCapsule[] {
  const out: BodyCapsule[] = [];
  const box = new THREE.Box3();
  const piece = new THREE.Box3();
  const size = new THREE.Vector3();
  const mid = new THREE.Vector3();
  for (const part of parts) {
    if (part.fluff) continue;
    box.makeEmpty();
    part.skin.updateMatrix();
    for (const o of part.skin.children) {
      if (!(o instanceof THREE.Mesh) || !o.userData.body) continue;
      o.geometry.computeBoundingBox();
      box.union(piece.copy(o.geometry.boundingBox!).applyMatrix4(part.skin.matrix));
    }
    if (box.isEmpty()) continue;
    box.getSize(size);
    box.getCenter(mid);
    const half = size.toArray().map((n) => n / 2);
    const long = half.indexOf(Math.max(...half));
    const r = (half.reduce((sum, n) => sum + n, 0) - half[long]) / 2;
    const along = new THREE.Vector3().setComponent(long, Math.max(0, half[long] - r));
    out.push({ joint: part.joint, a: mid.clone().sub(along), b: mid.clone().add(along), r });
  }
  return out;
}
/** Gravity, in the figure's units (22 to its height) a second squared: a little light, so a swing reads. */
const DANGLE_GRAVITY = 95;
/** How much of its speed a swing loses a second, to the air and the chain. */
const DANGLE_DRAG = 2.2;
const _pivot = new THREE.Vector3();
const _step = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _rest = new THREE.Vector3();
const _parentQ = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _pos = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _line = new THREE.Line3();
const _near = new THREE.Vector3();
const _from = new THREE.Vector3();
const _at = new THREE.Vector3();
const _inv = new THREE.Quaternion();
const _off = new THREE.Vector3();
/** The body's capsules in the world this frame: two ends and a radius each. */
const _body: { a: THREE.Vector3; b: THREE.Vector3; r: number }[] = [];
/** How much of its speed a weight keeps each step it is rubbing against the body. */
const RUB = 0.85;
/** Push `bob` out of the capsule from `a` to `b` of radius `r`. True if it was inside. */
function pushOut(bob: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, r: number): boolean {
  _line.set(a, b);
  _line.closestPointToPoint(bob, true, _near);
  const off = _off.subVectors(bob, _near);
  const gap = off.length();
  if (gap >= r) return false;
  if (gap < 1e-6) off.set(1, 0, 0);
  bob.copy(_near).addScaledVector(off.normalize(), r);
  return true;
}
/**
 * Swing what hangs loose: each is a weight on a rod from its pivot, stepped in the world (Verlet), so it keeps
 * its speed while the hand carrying it moves and turns under it. Then its joint is turned to hang toward it.
 */
export function swingDangles(list: Dangling[], dt: number, top: THREE.Object3D, body: BodyCapsule[]) {
  // The whole figure, posed for this frame, into the world: the hands that carry and the body they swing against.
  top.updateWorldMatrix(true, true);
  while (_body.length < body.length) _body.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0 });
  for (const [i, c] of body.entries()) {
    _body[i].a.copy(c.a).applyMatrix4(c.joint.matrixWorld);
    _body[i].b.copy(c.b).applyMatrix4(c.joint.matrixWorld);
  }
  for (const d of list) {
    const first = d.links[0];
    const hand = first.joint.parent;
    if (!hand) continue;
    hand.matrixWorld.decompose(_pos, _parentQ, _scale);
    const scale = _scale.x || 1;
    _pivot.copy(first.joint.position).applyMatrix4(hand.matrixWorld);
    // In the world, which way the first link hangs as built (for a limit).
    _rest.copy(first.rest).normalize().applyQuaternion(_parentQ);
    // The first frame, or a jump across the map (a new scene, a teleport): hang it straight down, at rest.
    if (!d.placed || dt <= 0 || _pivot.distanceTo(d.pivot) > 40 * scale) {
      _dir.copy(d.limit !== undefined ? _rest : DOWN);
      let end = _pivot;
      for (const link of d.links) {
        link.at.copy(end).addScaledVector(_dir, link.rest.length() * scale);
        link.was.copy(link.at);
        end = link.at;
      }
      d.pivot.copy(_pivot);
      d.placed = true;
    } else {
      // A few small steps, the pivot carried along between last frame's place and this one's.
      const steps = Math.min(8, Math.max(1, Math.ceil(dt * 240)));
      const h = dt / steps;
      const keep = Math.exp(-DANGLE_DRAG * h);
      const fall = DANGLE_GRAVITY * scale * h * h;
      const from = _from.copy(d.pivot);
      const last = d.links[d.links.length - 1];
      for (let i = 1; i <= steps; i++) {
        const at = _at.copy(from).lerp(_pivot, i / steps);
        for (const link of d.links) {
          _step.subVectors(link.at, link.was).multiplyScalar(keep);
          link.was.copy(link.at);
          link.at.add(_step);
          link.at.y -= fall;
        }
        // Each link held at its length from the one above: the pivot does not give, and of two ends the
        // lighter gives more (a length of chain, to the ball). A few rounds, as each pulls on the next.
        const hold = () => {
          for (let round = 0; round < (d.links.length > 1 ? 3 : 1); round++) {
            for (const [n, link] of d.links.entries()) {
              const above = n === 0 ? null : d.links[n - 1];
              const anchor = above ? above.at : at;
              _dir.subVectors(link.at, anchor);
              if (_dir.lengthSq() < 1e-12) _dir.copy(DOWN);
              const length = link.rest.length() * scale;
              const off = _dir.length() - length;
              _dir.normalize();
              if (!above) {
                link.at.addScaledVector(_dir, -off);
                continue;
              }
              const share = above.weight / (above.weight + link.weight);
              link.at.addScaledVector(_dir, -off * share);
              above.at.addScaledVector(_dir, off * (1 - share));
            }
          }
        };
        hold();
        // A clapper stays within its bell.
        if (d.limit !== undefined) {
          _dir.subVectors(first.at, at).normalize();
          if (_dir.angleTo(_rest) > d.limit) {
            const axis = _step.crossVectors(_rest, _dir);
            if (axis.lengthSq() < 1e-12) _dir.copy(_rest);
            else _dir.copy(_rest).applyAxisAngle(axis.normalize(), d.limit);
            first.at.copy(at).addScaledVector(_dir, first.rest.length() * scale);
          }
        }
        // Kept off the haft (the end) and the body (every end that has a size): pushed straight out of each
        // (twice round, as one can push it into another), then held to its length again. Touching the body, it
        // rubs, and loses some speed.
        for (let pass = 0; pass < 2; pass++) {
          let moved = false;
          if (d.clear) moved = pushOut(last.at, _a.copy(d.clear.from).applyMatrix4(hand.matrixWorld), _b.copy(d.clear.to).applyMatrix4(hand.matrixWorld), d.clear.r * scale);
          for (const link of d.links) {
            if (link.size <= 0) continue;
            let touched = false;
            for (let c = 0; c < body.length; c++) {
              if (pushOut(link.at, _body[c].a, _body[c].b, (body[c].r + link.size) * scale)) moved = touched = true;
            }
            if (touched) link.was.lerp(link.at, 1 - RUB);
          }
          if (!moved) break;
          hold();
        }
      }
      d.pivot.copy(_pivot);
    }
    // Turn each joint so its link, built along `rest`, lies toward its end: the first in the hand's frame, each
    // next in the frame the one above has just been turned to.
    let end = _pivot;
    for (const link of d.links) {
      _dir.subVectors(link.at, end).normalize().applyQuaternion(_inv.copy(_parentQ).invert());
      link.joint.quaternion.setFromUnitVectors(_rest.copy(link.rest).normalize(), _dir);
      _parentQ.multiply(link.joint.quaternion);
      end = link.at;
    }
  }
}
