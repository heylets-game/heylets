// Coral over any set of hexes, out of a single root, and the ways it comes up. As a reef, boughs run along the ground
// from hex to hex and throw up branches as they go (`grow`: a Coral Field); laid in rows, it stands in crests,
// one along each row of hexes, that each come up by themselves (`stand`: a Coral Burst). The hexes and the look (CoralLook) are data, for whatever next
// wants coral. The same hexes always make the same coral. It is two instanced meshes however big it is.

import * as THREE from "three";

export interface CoralLook {
  color: string;
  /** The ends of the branches. */
  tip: string;
  /** Branches end in points rather than round knobs. */
  sharp: boolean;
  /** How tall the branches stand nearest the root and farthest from it, in world units. */
  height: readonly [near: number, far: number];
  /** How far they lean away from the root (0 upright, 1 well over). */
  lean: number;
  /** Branches standing on each hex, besides those along the boughs. */
  thick: number;
  /**
   * For coral laid in rows (CoralGrowth `rows`) in place of boughs and `thick`: how tall the crest along each stands, how
   * deep it is from front to back, how far it reaches past the middles of the hexes at its ends,
   * and how many branches stand to a world unit of its length, from the first row to the last.
   */
  crest?: { high: readonly [first: number, last: number]; deep: readonly [first: number, last: number]; past: readonly [first: number, last: number]; many: readonly [first: number, last: number] };
}

/** A Coral Field's: low and rounded, so whoever stands in it is still seen. */
export const REEF: CoralLook = { color: "#ff7f6e", tip: "#ffd9c9", sharp: false, height: [0.55, 0.32], lean: 0.25, thick: 5 };
/** A Coral Burst's: thrown up and outward, taller the farther it goes, sharp at every tip. */
export const SPINES: CoralLook = { color: "#ff8f7a", tip: "#fff0e6", sharp: true, height: [1, 1], lean: 0.45, thick: 0, crest: { high: [0.6, 0.95], deep: [0.5, 0.75], past: [0.6, 0.6], many: [12, 6.5] } };

/** Seconds one length of coral takes to grow once the coral has reached it. */
const RISE = 0.16;
/** How far from the middle of a hex branches keep, so they do not stand in whoever is on it. */
const CLEAR = 0.38;
const UP = new THREE.Vector3(0, 1, 0);

interface Limb {
  from: THREE.Vector3;
  turn: THREE.Quaternion;
  long: number;
  wide: number;
  /** How far the coral has run from its root when this begins to grow. */
  along: number;
  /** A pale end on it. */
  tip: boolean;
  /** The foot of the branch it is part of, and the row that stands in. */
  foot: THREE.Vector3;
  row: number;
}

/** Numbers that come out the same for the same hexes. */
function noise(points: readonly THREE.Vector3[]): () => number {
  let s = 7;
  for (const p of points) s = (s * 31 + Math.round(p.x * 100) * 17 + Math.round(p.z * 100) * 59) % 233280;
  s = Math.abs(s);
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
}

/** Seconds a reef takes to come up over the whole of its ground, from its middle to its edge. */
export const REEF_POP = 0.45;
/** How far a reef's ground (its tint and outline) has opened out from its middle, `age` seconds into coming up: 0 to 1, a little past it on the way. */
export function reefOpen(age: number): number {
  const t = Math.min(1, Math.max(0, age / REEF_POP));
  return 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
}

/** The middle of some hexes: where a coral with no other root grows from. */
export function middle(points: readonly THREE.Vector3[]): THREE.Vector3 {
  return points.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(Math.max(1, points.length));
}

export class CoralGrowth {
  readonly group = new THREE.Group();
  /** How far the coral runs from its root, along its boughs. */
  readonly reach: number;
  /** The foot of every branch, and the row it stands in. */
  readonly feet: { at: THREE.Vector3; row: number }[] = [];
  private readonly limbs: Limb[] = [];
  private readonly shafts: THREE.InstancedMesh;
  private readonly tips: THREE.InstancedMesh;

  /**
   * Coral over the hexes whose middles are `spots`, out of `root`, drawn full grown until `grow` or `stand` says otherwise.
   * `rows`: the same hexes, row by row from the root, for a look with a `crest`.
   */
  constructor(spots: readonly THREE.Vector3[], root: THREE.Vector3, look: CoralLook, rows: readonly (readonly THREE.Vector3[])[] = []) {
    // Put in order of place, so it does not matter which order they are given in.
    const hexes = [...spots].sort((a, b) => a.x - b.x || a.z - b.z);
    const rand = noise(hexes);
    const spread = (by: number) => (rand() - 0.5) * 2 * by;
    const flat = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
    const far = Math.max(0.001, ...hexes.map((p) => flat(p, root)));

    let row = 0;
    const limb = (from: THREE.Vector3, dir: THREE.Vector3, long: number, wide: number, along: number, tip: boolean, foot = from) => {
      const turn = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
      this.limbs.push({ from: from.clone(), turn, long, wide, along, tip, foot: foot.clone(), row });
    };
    /** A branch standing at `at`, leaning away from the root, with arms off it. */
    const branch = (at: THREE.Vector3, along: number, high = 1) => {
      this.feet.push({ at: at.clone(), row });
      const out = Math.min(1, flat(at, root) / far);
      const tall = (look.height[0] + (look.height[1] - look.height[0]) * out) * high * (0.75 + rand() * 0.5);
      const away = at.clone().sub(root).setY(0);
      if (away.lengthSq() > 1e-6) away.normalize();
      const dir = UP.clone().addScaledVector(away, look.lean).add(new THREE.Vector3(spread(0.25), 0, spread(0.25))).normalize();
      limb(at, dir, tall, 0.045 + tall * 0.05, along, true);
      const arms = 2 + Math.floor(rand() * 2);
      const turned = rand() * Math.PI * 2;
      for (let i = 0; i < arms; i++) {
        const up = 0.3 + rand() * 0.35;
        const a = turned + (i / arms) * Math.PI * 2;
        const side = dir.clone().multiplyScalar(0.8).add(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.75));
        limb(at.clone().addScaledVector(dir, tall * up), side, tall * (0.35 + rand() * 0.2), 0.03 + tall * 0.03, along + tall * up, true, at);
      }
    };

    // A crest along each row: a line through its hexes from one side to the other and a little past them, with branches
    // thick about it, the tallest along its middle.
    if (look.crest) {
      const { high, deep, past, many } = look.crest;
      const between = ([a, b]: readonly [number, number], k: number) => a + (b - a) * k;
      const ahead = middle(hexes).sub(root);
      const facing = Math.atan2(ahead.z, ahead.x);
      // (Told from the way it faces, so that a row is never cut where the angles start over.)
      const side = (p: THREE.Vector3) => Math.atan2(Math.sin(Math.atan2(p.z - root.z, p.x - root.x) - facing), Math.cos(Math.atan2(p.z - root.z, p.x - root.x) - facing));
      for (row = 0; row < rows.length; row++) {
        const k = rows.length > 1 ? row / (rows.length - 1) : 1;
        const line = [...rows[row]].sort((a, b) => side(a) - side(b)).map((p) => p.clone());
        if (line.length === 0) continue;
        const across = new THREE.Vector3(-Math.sin(facing), 0, Math.cos(facing));
        const [first, last] = [line[0], line[line.length - 1]];
        const way = (from: THREE.Vector3, to: THREE.Vector3) => (line.length > 1 ? to.clone().sub(from).setY(0).normalize() : across.clone());
        const [start, end] = [way(line[Math.min(1, line.length - 1)], first), way(line[Math.max(0, line.length - 2)], last)];
        if (line.length === 1) start.negate();
        line.unshift(first.clone().addScaledVector(start, between(past, k)));
        line.push(last.clone().addScaledVector(end, between(past, k)));
        for (let i = 0; i < line.length - 1; i++) {
          const [a, b] = [line[i], line[i + 1]];
          const long = flat(a, b);
          const on = way(a, b);
          if (line.length <= 3) on.copy(across);
          const count = Math.max(2, Math.round(long * between(many, k)));
          for (let j = 0; j < count; j++) {
            const off = spread(1);
            const at = a.clone().lerp(b, (j + rand()) / count);
            at.addScaledVector(new THREE.Vector3(on.z, 0, -on.x), (off * between(deep, k)) / 2);
            branch(at, flat(at, root), between(high, k) * (1 - 0.5 * off * off));
          }
        }
      }
      row = 0;
    }
    // Boughs along the ground: each hex is reached from the nearest one closer to the root, so all of it is one coral.
    const ran = new Map<THREE.Vector3, number>();
    for (const p of look.crest ? [] : [...hexes].sort((a, b) => flat(a, root) - flat(b, root))) {
      let from = root;
      let before = 0;
      for (const [q, along] of ran) {
        if (flat(q, root) < flat(p, root) - 0.05 && flat(q, p) < flat(from, p)) [from, before] = [q, along];
      }
      const length = flat(from, p);
      ran.set(p, before + length);
      if (length < 0.05) continue;
      const steps = Math.max(2, Math.round(length / 0.55));
      let at = from.clone();
      for (let i = 1; i <= steps; i++) {
        const next = from.clone().lerp(p, i / steps);
        if (i < steps) next.add(new THREE.Vector3(spread(0.14), 0.05 + rand() * 0.08, spread(0.14)));
        const along = before + (length * (i - 1)) / steps;
        const wide = 0.13 - 0.06 * Math.min(1, (before + (length * i) / steps) / (far + 0.5));
        limb(at, next.clone().sub(at), at.distanceTo(next) + 0.03, wide, along, false);
        at = next;
        if (hexes.every((h) => flat(h, next) > CLEAR)) branch(next, along + length / steps);
      }
    }
    // And branches standing all over each hex, clear of its middle.
    for (const p of hexes) {
      for (let i = 0; i < look.thick; i++) {
        const a = ((i + rand() * 0.8) / look.thick) * Math.PI * 2;
        const r = CLEAR + rand() * 0.36;
        const at = new THREE.Vector3(p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r);
        branch(at, flat(at, root));
      }
    }
    this.reach = Math.max(...this.limbs.map((l) => l.along), 0);

    const shaft = new THREE.CylinderGeometry(0.6, 1, 1, 5);
    shaft.translate(0, 0.5, 0);
    const end = look.sharp ? new THREE.ConeGeometry(0.62, 5, 5) : new THREE.IcosahedronGeometry(1.05, 0);
    if (look.sharp) end.translate(0, 2.4, 0);
    // A little light of its own, so it still reads at dusk and in a cave.
    const matter = (color: string) => new THREE.MeshLambertMaterial({ flatShading: true, emissive: new THREE.Color(color).multiplyScalar(0.2) });
    this.shafts = new THREE.InstancedMesh(shaft, matter(look.color), this.limbs.length);
    this.tips = new THREE.InstancedMesh(end, matter(look.tip), this.limbs.length);
    const tint = new THREE.Color();
    this.limbs.forEach((_, i) => {
      this.shafts.setColorAt(i, tint.set(look.color).offsetHSL(spread(0.02), 0, spread(0.07)));
      this.tips.setColorAt(i, tint.set(look.tip).offsetHSL(0, 0, spread(0.03)));
    });
    for (const mesh of [this.shafts, this.tips]) {
      mesh.frustumCulled = false; // its bounds are taken before it has grown
      this.group.add(mesh);
    }
    this.grow(Infinity, 1);
  }

  /** Show it `age` seconds into growing, running out from its root at `speed`; `stands` (1 to 0) draws all of it back into the ground. */
  grow(age: number, speed: number, stands = 1): void {
    const m = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const size = new THREE.Vector3();
    this.limbs.forEach((l, i) => {
      const t = Math.min(1, Math.max(0, (age - l.along / speed) / RISE));
      // Out fast, a little past its length, and back to it.
      const out = t <= 0 ? 0 : (1 + 0.18 * Math.sin(t * Math.PI)) * (1 - (1 - t) ** 2) * stands;
      const long = Math.max(1e-4, l.long * out);
      const wide = Math.max(1e-4, l.wide * Math.min(1, out * 1.4));
      this.shafts.setMatrixAt(i, m.compose(l.from, l.turn, size.set(wide, long, wide)));
      const end = l.tip ? wide : 1e-4;
      at.copy(UP).applyQuaternion(l.turn).multiplyScalar(long).add(l.from);
      this.tips.setMatrixAt(i, m.compose(at, l.turn, size.setScalar(end)));
    });
    this.shafts.instanceMatrix.needsUpdate = true;
    this.tips.instanceMatrix.needsUpdate = true;
    // Sinking, the whole of it goes down together, arms and all.
    this.group.position.y = -(1 - stands) * 0.5;
  }

  /** Show each row standing this high (0 not at all, 1 full height), every branch of it rising out of its foot as one. */
  stand(heights: readonly number[]): void {
    const m = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const tip = new THREE.Vector3();
    const size = new THREE.Vector3();
    this.limbs.forEach((l, i) => {
      const up = Math.max(1e-4, heights[l.row] ?? 0);
      at.copy(l.from).sub(l.foot).multiplyScalar(up).add(l.foot);
      this.shafts.setMatrixAt(i, m.compose(at, l.turn, size.set(l.wide * up, l.long * up, l.wide * up)));
      tip.copy(UP).applyQuaternion(l.turn).multiplyScalar(l.long * up).add(at);
      this.tips.setMatrixAt(i, m.compose(tip, l.turn, size.setScalar(l.tip ? l.wide * up : 1e-4)));
    });
    this.shafts.instanceMatrix.needsUpdate = true;
    this.tips.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of [this.shafts, this.tips]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
  }
}
