// Hair and cloth that hangs from a part and swings: attaching it, and the braids' swing.

import * as THREE from "three";
import { Anim } from "./acts";
import { Pt, Ring } from "./geometry";
import { Part } from "./part";
import { braids, extraParts } from "./state";

/**
 * Hang a length of hair in two jointed pieces, to swing as the figure moves. `side` staggers its idle stir;
 * `drape` is a braid lying over a shoulder and down the chest, which can lift off them but not swing into them.
 */
export function hang(root: Part, end: Part, side: number, drape: Drape = 0, leg?: THREE.Object3D, fence?: Fence) {
  extraParts.push(root, end);
  braids.push({ root, end, side, drape, leg, fence, x: 0, vx: 0, z: 0, vz: 0, ex: 0, evx: 0, ez: 0, evz: 0, last: -1 });
}
/** Turn a part's meshes, drawn hanging straight down, to hang along `dir` instead. */
export function aimDown(skin: THREE.Group, dir: THREE.Vector3) {
  skin.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().normalize());
}
/** The rings of a plaited length of hair from `y0` down to `y1`, leaning forward from `dz0` to `dz1`: fat and thin by turns. */
export function plait(y0: number, y1: number, dz0: number, dz1: number, r: number, rEnd = r): Ring[] {
  const out: Ring[] = [];
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const rr = (r + (rEnd - r) * t) * (i % 2 ? 0.8 : 1);
    out.push([y0 + (y1 - y0) * t, rr, rr, dz0 + (dz1 - dz0) * t]);
  }
  return out;
}
/**
 * What a sash's end may not swing into: where its two pieces hang from (in the torso's frame), how long each is,
 * and the body's section at a height `y` as an ellipse about the torso's axis (half-widths across and front to
 * back, and how far forward its middle is).
 */
interface Fence {
  at: Pt;
  lengths: [number, number];
  section(y: number): [rx: number, rz: number, dz: number];
}
/** The direction a piece hangs when it is turned `x` about the across axis and `z` about the front-to-back one. */
function hangDir(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  return out.set(Math.sin(z), -Math.cos(z) * Math.cos(x), -Math.cos(z) * Math.sin(x));
}
const _hang = new THREE.Vector3();
/** How far inside a section a point is: over 0 when it is within it (1 at its middle), 0 or under outside. */
function sunk(fence: Fence, x: number, y: number, z: number): number {
  const [rx, rz, dz] = fence.section(y);
  return 1 - Math.hypot(x / rx, (z - dz) / rz);
}
/** Where hair hangs against the body: 0 free (a ponytail), 1 down the chest, -1 down the back. */
type Drape = 0 | 1 | -1;
/** A braid's (or a ponytail's) two joints, and the springs that swing them: the root's angles and speeds, then the end's. */
export interface Braid {
  root: Part;
  end: Part;
  side: number;
  drape: Drape;
  /** The thigh it hangs beside, on the outside of it (a sash's end): pushed ahead and out by it, never through it. */
  leg?: THREE.Object3D;
  /** The body (a coat's skirts, the hips and thighs) it hangs against, which it may not swing into. */
  fence?: Fence;
  x: number;
  vx: number;
  z: number;
  vz: number;
  ex: number;
  evx: number;
  ez: number;
  evz: number;
  last: number;
}
/**
 * Swing the braids and ponytails: each joint is a damped spring. The root is pulled back on the march, side to side with
 * the stride and back in a strike, with a little idle stir; the end is flung by how fast the root moves, so
 * it lags and whips after it.
 */
export function swingBraids(list: Braid[], a: Anim) {
  for (const b of list) {
    const dt = b.last < 0 ? 0 : Math.min(0.05, Math.max(0, a.t - b.last));
    b.last = a.t;
    const still = a.lying || a.sitting > 0.5 || a.floor > 0.5;
    const s = b.side;
    // A ponytail swings back on the march; a braid over the shoulder is bounced up off it on each step.
    // Draped on the body, it is bounced off it on each step (forward off the chest, back off the back).
    const tx = still ? 0 : b.drape ? -b.drape * (0.1 * Math.abs(a.swing) + 0.35 * a.strike + 0.02 * (1 + Math.sin(a.t * 1.7 + s))) : 0.22 * Math.abs(a.swing) + 0.45 * a.strike + 0.035 * Math.sin(a.t * 1.7 + s);
    const tz = still ? 0 : b.drape ? 0.15 * a.swing - s * 0.05 : 0.2 * a.swing + 0.03 * Math.sin(a.t * 1.3 + s * 2);
    const spring = (at: number, v: number, goal: number, k: number, damp: number) => {
      const nv = v + (-(at - goal) * k - v * damp) * dt;
      return [at + nv * dt, nv] as const;
    };
    [b.x, b.vx] = spring(b.x, b.vx, tx, 70, 6);
    [b.z, b.vz] = spring(b.z, b.vz, tz, 70, 6);
    [b.ex, b.evx] = spring(b.ex, b.evx, -b.vx * 0.09, 95, 5);
    [b.ez, b.evz] = spring(b.ez, b.evz, -b.vz * 0.09, 95, 5);
    if (b.drape) {
      // The body stops it: tipping toward it (forward for a braid down the back, back for one down the
      // chest) would push it into the body, and outward (toward the side it hangs on) into the arm. It stops
      // dead there, and swings back out.
      const d = b.drape;
      if (d * b.x > 0) [b.x, b.vx] = [0, d * b.vx > 0 ? 0 : b.vx];
      if (s * b.z > 0) [b.z, b.vz] = [0, s * b.vz > 0 ? 0 : b.vz];
      if (d * b.ex > 0) [b.ex, b.evx] = [0, d * b.evx > 0 ? 0 : b.evx];
      if (s * b.ez > 0.04) [b.ez, b.evz] = [s * 0.04, s * b.evz > 0 ? 0 : b.evz];
    }
    if (b.leg) {
      // The thigh swings under it: forward (its angle falling) it shoves the end ahead of it and out to the
      // side; back, it falls away and the end swings free. Neither piece may swing in toward the leg.
      const front = b.leg.rotation.x + 0.12;
      const out = 0.05 + 0.35 * Math.max(0, -b.leg.rotation.x);
      if (b.x > front) [b.x, b.vx] = [front, Math.min(0, b.vx)];
      if (b.x + b.ex > front + 0.08) [b.ex, b.evx] = [front + 0.08 - b.x, Math.min(0, b.evx)];
      if (b.z < out) [b.z, b.vz] = [out, Math.max(0, b.vz)];
      if (b.z + b.ez < out) [b.ez, b.evz] = [out - b.z, Math.max(0, b.evz)];
    }
    if (b.fence) {
      // A sash's end is stopped by the coat or the legs it hangs over: whichever of its two pieces is inside the
      // body is swung out (and then the lower one, if it is still), a step at a time, its speed lost where it
      // is stopped, so it rides over the cloth instead of sinking into it.
      const f = b.fence;
      const [x0, y0, z0] = f.at;
      for (let i = 0; i < 24; i++) {
        const d1 = hangDir(b.x, b.z, _hang);
        const [x1, y1, z1] = [x0 + f.lengths[0] * d1.x, y0 + f.lengths[0] * d1.y, z0 + f.lengths[0] * d1.z];
        const d2 = hangDir(b.x + b.ex, b.z + b.ez, _hang);
        const [x2, y2, z2] = [x1 + f.lengths[1] * d2.x, y1 + f.lengths[1] * d2.y, z1 + f.lengths[1] * d2.z];
        const upper = Math.min(sunk(f, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), sunk(f, x1, y1, z1));
        const lower = Math.min(sunk(f, (x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2), sunk(f, x2, y2, z2));
        // (Never out past a third of a turn, whatever is in the way.)
        if (upper > -0.02 && b.z < 0.6) {
          b.z += 0.05;
          b.vz = Math.max(0, b.vz);
        } else if (lower > -0.02 && b.ez < 0.6) {
          b.ez += 0.05;
          b.evz = Math.max(0, b.evz);
        } else break;
      }
    }
    b.root.joint.rotation.set(b.x, 0, b.z);
    b.end.joint.rotation.set(b.ex, 0, b.ez);
  }
}
