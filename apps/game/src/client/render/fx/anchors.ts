// Effect anchors: where an effect (a condition's look, a move's flash) goes on a creature's body. Every model declares
// its own, in its own space (the figure's model units, 22 to a person's height, nose toward +z, up +y, x its left
// side), so an effect can sit right on a snake, a gull, a slime or a sea monster as well as on a person. Most creatures
// just pick one of a few presets (ANCHOR_PRESETS) and override what differs. A figure's anchors are turned into the
// world every frame by `placeAnchors` (WorldRenderer.unitAnchors), and looks and moves read them from `ctx.anchors()`.
// ../moves/README.md says how to use them.
//
// A creature with no anchors declared gets `upright`, the person's, as every look assumed before.

import * as THREE from "three";

/** A point in a figure's own space: [x, y, z]. */
export type AnchorPt = readonly [number, number, number];

/** The height of a person in model units: the frame figures.ts models in (`setSize(s)` makes this `s` world units). */
export const ANCHOR_FRAME = 22;

/** Where effects attach on one creature, in its own space (model units). */
export interface AnchorSpec {
  /** How high the top of the body stands above the ground. */
  height: number;
  /** The top of the head (a ring over the head, a dazzle, a mark). */
  head: AnchorPt;
  /** The middle of the body, and how far it reaches from there. */
  core: AnchorPt;
  bodyRadius: number;
  /**
   * The footprint on the ground: an ellipse about `at` (x, z), `rx` across the body and `rz` along it (the way it
   * faces). Wide for a mass over several hexes, long for a snake.
   */
  ground: { rx: number; rz: number; at?: readonly [number, number] };
  /** Points over the body that small effects spread over: along a snake's spine, over a beast's back and flanks, a flier's body and wings. */
  spots: readonly AnchorPt[];
  /** A flier's body hangs this high over the ground: ground effects stay down there, under it. */
  afloat?: number;
}

/** Changes to a preset: `scale` first (all of it, or [across, up, along]), then the fields given. */
export type AnchorOverrides = Partial<AnchorSpec> & { scale?: number | readonly [number, number, number] };

const P = (x: number, y: number, z: number): AnchorPt => [x, y, z];

/** The presets. A creature picks one by name (see `anchorsOf`). Sizes are model units; a person stands 22 tall. */
export const ANCHOR_PRESETS = {
  /** A person, or any two-legged figure standing up: feet to crown. The default. */
  upright: {
    height: 22,
    head: P(0, 22, 0),
    core: P(0, 11, 0),
    bodyRadius: 4.5,
    ground: { rx: 4.5, rz: 4.5 },
    spots: [P(0, 3.5, 0), P(-3, 7, 0), P(3, 7, 0), P(0, 11, 0), P(-3.5, 14.5, 0), P(3.5, 14.5, 0), P(0, 18, 0), P(-2.5, 20, 0), P(2.5, 20, 0)],
  },
  /** A beast on four legs (a wolf, a bear): long, low, head forward. */
  quadruped: {
    height: 9,
    head: P(0, 8.5, 6),
    core: P(0, 6.3, 0),
    bodyRadius: 3.2,
    ground: { rx: 3, rz: 6 },
    spots: [P(0, 7.6, -4), P(0, 8, -1), P(0, 8.2, 2), P(-2.3, 5.6, -2.5), P(2.3, 5.6, -2.5), P(-2.3, 5.6, 2.5), P(2.3, 5.6, 2.5), P(0, 7, 5)],
  },
  /** A long body along the ground, front reared (a sea snake): its spine, tail to head. */
  serpent: {
    height: 7,
    head: P(0, 6.5, 6.5),
    core: P(0, 1.6, 0),
    bodyRadius: 2,
    ground: { rx: 2.4, rz: 8 },
    spots: [P(0, 0.9, -7.5), P(1.2, 1.1, -5), P(-1.2, 1.3, -2.5), P(1.2, 1.5, 0), P(-1.2, 1.8, 2.5), P(0.6, 2.8, 4.5), P(0, 4.6, 5.8), P(0, 6.2, 6.5)],
  },
  /** A creature in the air (a gull, a bat): a body with wings out, over the ground. */
  flier: {
    height: 12,
    head: P(0, 10.5, 3),
    core: P(0, 9.2, 0),
    bodyRadius: 3,
    ground: { rx: 3, rz: 3 },
    spots: [P(0, 9.4, -2.5), P(0, 9.8, 1), P(-3.5, 9.8, 0), P(3.5, 9.8, 0), P(-7, 10, 0), P(7, 10, 0), P(0, 9.8, 3)],
    afloat: 6.5,
  },
  /** A low wet heap (a slime, a turtle's shell): wide, no legs to speak of. */
  blob: {
    height: 9,
    head: P(0, 9, 0),
    core: P(0, 4, 0),
    bodyRadius: 5,
    ground: { rx: 6, rz: 6 },
    spots: [P(0, 1.5, 0), P(-3.5, 2.5, 1), P(3.5, 2.5, 1), P(-2, 3.5, -3.5), P(2.5, 3.5, -3), P(0, 5.5, 0), P(-1.5, 7, 0.5), P(1.5, 7, -0.5)],
  },
  /** A great mass over several hexes (the sea monster): the footprint is the body. */
  mass: {
    height: 14,
    head: P(0, 14, 0),
    core: P(0, 5, 0),
    bodyRadius: 8.5,
    ground: { rx: 15, rz: 15 },
    spots: [P(0, 10, 0), P(-6, 6, 3), P(6, 6, 3), P(-6, 5, -5), P(6, 5, -5), P(0, 6, 7), P(0, 5, -8), P(-10, 3, 0), P(10, 3, 0), P(0, 3, 12), P(0, 3, -12)],
  },
  /** Tall and narrow, standing straight (a squid's mantle, a ghost, a post). */
  column: {
    height: 20,
    head: P(0, 19, 0),
    core: P(0, 9.5, 0),
    bodyRadius: 4.5,
    ground: { rx: 5, rz: 5 },
    spots: [P(0, 2.5, 3), P(0, 2.5, -3), P(3, 7, 0), P(-3, 7, 0), P(0, 11, 2), P(0, 11, -2), P(0, 15, 0), P(0, 18, 0)],
  },
  /** Low and sprawling on many legs (a spider): body in the middle, legs out all round. */
  crawler: {
    height: 7,
    head: P(0, 5.5, 3),
    core: P(0, 4.3, 0.5),
    bodyRadius: 4,
    ground: { rx: 7, rz: 7 },
    spots: [P(0, 5.8, -4.2), P(0, 4.8, 1.5), P(-3.5, 3.4, 0), P(3.5, 3.4, 0), P(-6, 2, 3), P(6, 2, 3), P(-6, 2, -3), P(6, 2, -3)],
  },
} satisfies Record<string, AnchorSpec>;

export type AnchorPreset = keyof typeof ANCHOR_PRESETS;

/** A preset, scaled and changed as asked: `anchorsOf("quadruped", { scale: 1.3 })`. Done once when a rig is made. */
export function anchorsOf(preset: AnchorPreset, o: AnchorOverrides = {}): AnchorSpec {
  const base: AnchorSpec = ANCHOR_PRESETS[preset];
  const [sx, sy, sz] = o.scale === undefined ? [1, 1, 1] : typeof o.scale === "number" ? [o.scale, o.scale, o.scale] : o.scale;
  const pt = ([x, y, z]: AnchorPt): AnchorPt => [x * sx, y * sy, z * sz];
  const r = (sx + sz) / 2;
  const afloat = o.afloat ?? (base.afloat !== undefined ? base.afloat * sy : undefined);
  return {
    height: o.height ?? base.height * sy,
    head: o.head ?? pt(base.head),
    core: o.core ?? pt(base.core),
    bodyRadius: o.bodyRadius ?? base.bodyRadius * r,
    ground: o.ground ?? { rx: base.ground.rx * sx, rz: base.ground.rz * sz, ...(base.ground.at ? { at: [base.ground.at[0] * sx, base.ground.at[1] * sz] as const } : {}) },
    spots: o.spots ?? base.spots.map(pt),
    ...(afloat !== undefined ? { afloat } : {}),
  };
}

/** The upright default, for a creature that declares nothing. */
export const DEFAULT_ANCHORS: AnchorSpec = anchorsOf("upright");

/**
 * A creature's anchors in the world, as of this frame. Read it; do not keep it from one frame to the next unless you
 * copy what you need (it is one object reused every frame, so nothing is allocated). Every length is in world units.
 */
export interface WorldAnchors {
  /** The ground under the middle of its footprint. */
  ground: THREE.Vector3;
  /** The footprint's half-width across the body and half-length along it, and the turn of its "along" axis (about y, 0 toward +z). */
  groundRx: number;
  groundRz: number;
  yaw: number;
  /** The middle of the body and its radius. */
  core: THREE.Vector3;
  bodyRadius: number;
  /** The top of the head. */
  head: THREE.Vector3;
  /** How high the body stands over the ground (less as it lies). */
  height: number;
  /** How high the body hangs over the ground (a flier's), 0 on it. */
  afloat: number;
  /** The body's spots; `spots.length` of them. */
  spots: THREE.Vector3[];
  /** Where the creature stands (its feet), the point the figure's own space is laid on. */
  feet: THREE.Vector3;
}

/** A WorldAnchors with room for a creature's spots, to fill with `placeAnchors`. */
export function makeWorldAnchors(spec: AnchorSpec = DEFAULT_ANCHORS): WorldAnchors {
  return {
    ground: new THREE.Vector3(),
    groundRx: 0,
    groundRz: 0,
    yaw: 0,
    core: new THREE.Vector3(),
    bodyRadius: 0,
    head: new THREE.Vector3(),
    height: 0,
    afloat: 0,
    spots: spec.spots.map(() => new THREE.Vector3()),
    feet: new THREE.Vector3(),
  };
}

/**
 * Lay a creature's anchors on the world: its feet where it stands, turned `yaw` (as its root is), drawn `size` world
 * units tall (22 model units), `lie` the share of its height it keeps standing (1 upright; less as it lies down), `drop`
 * model units lower than the spec is drawn for (a flier come down to land; Figure.anchorDrop).
 * Fills `out` (made for the same spec) and gives it back. Allocates nothing.
 */
export function placeAnchors(out: WorldAnchors, spec: AnchorSpec, feet: THREE.Vector3, yaw: number, size: number, lie = 1, drop = 0): WorldAnchors {
  const k = size / ANCHOR_FRAME;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const put = (to: THREE.Vector3, p: AnchorPt) => to.set(feet.x + (p[0] * c + p[2] * s) * k, feet.y + Math.max(0, p[1] - drop) * k * lie, feet.z + (-p[0] * s + p[2] * c) * k);
  out.feet.copy(feet);
  out.yaw = yaw;
  const at = spec.ground.at;
  if (at) out.ground.set(feet.x + (at[0] * c + at[1] * s) * k, feet.y, feet.z + (-at[0] * s + at[1] * c) * k);
  else out.ground.copy(feet);
  out.groundRx = spec.ground.rx * k;
  out.groundRz = spec.ground.rz * k;
  put(out.core, spec.core);
  put(out.head, spec.head);
  out.bodyRadius = spec.bodyRadius * k;
  out.height = Math.max(0.05, (spec.height - drop) * k * lie);
  out.afloat = Math.max(0, (spec.afloat ?? 0) - drop) * k * lie;
  for (let i = 0; i < spec.spots.length; i++) put(out.spots[i], spec.spots[i]);
  return out;
}

/**
 * A point on the footprint (a random one, `scale` of its reach, about the middle outward `inner`): for particle shapes
 * and for placing small meshes. `out` is filled and returned.
 */
export function onFootprint(a: WorldAnchors, out: THREE.Vector3, scale = 1, inner = 0): THREE.Vector3 {
  const r = Math.sqrt(inner * inner + Math.random() * (1 - inner * inner)) * scale;
  const t = Math.random() * Math.PI * 2;
  const x = Math.cos(t) * r * a.groundRx;
  const z = Math.sin(t) * r * a.groundRz;
  const c = Math.cos(a.yaw);
  const s = Math.sin(a.yaw);
  return out.set(a.ground.x + x * c + z * s, a.ground.y, a.ground.z - x * s + z * c);
}

/**
 * Every creature kind's anchors (the rig kinds of figures.ts `rigFor`): a preset, with what differs. Add a line here
 * for every new creature, and pick `upright` for a person-shaped one. A kind not listed (a hero, a townsperson, a
 * bandit) is upright.
 */
export const CREATURE_ANCHORS: Readonly<Record<string, AnchorSpec>> = {
  // Beasts on four legs.
  wolf: anchorsOf("quadruped"),
  scarred_wolf: anchorsOf("quadruped"),
  frost_wolf: anchorsOf("quadruped"),
  ember_hound: anchorsOf("quadruped"),
  pack_leader: anchorsOf("quadruped", { scale: [1.2, 1.15, 1.15] }),
  bear: anchorsOf("quadruped", { scale: [1.3, 1.25, 1.1] }),
  // Long and low, the back arched to about 10.5 over the hips and the head carried low, below the line of the back.
  giant_wolverine: anchorsOf("quadruped", {
    height: 10.5,
    head: [0, 8.6, 6.4],
    core: [0, 6.8, -0.8],
    bodyRadius: 3.4,
    ground: { rx: 3.8, rz: 7.8 },
    spots: [[0, 10.4, -3.5], [0, 9.7, -0.5], [0, 9, 2.5], [-3.5, 6.8, -2.5], [3.5, 6.8, -2.5], [-3.2, 6.3, 2], [3.2, 6.3, 2], [0, 7.5, 8]],
  }),
  snow_bear: anchorsOf("quadruped", { scale: [1.3, 1.25, 1.1] }),
  great_bear: anchorsOf("quadruped", { scale: [1.3, 1.25, 1.1] }),
  // Many legs, low.
  spider: anchorsOf("crawler", { scale: [1.08, 1.05, 1.08] }),
  // Flat to the ground, its legs laid far out to either side (figures/huntsman.ts).
  huntsman_spider: anchorsOf("crawler", {
    height: 4.6,
    head: [0, 4, 3],
    core: [0, 2.8, -0.4],
    bodyRadius: 3.4,
    ground: { rx: 10.5, rz: 8.5, at: [0, 0.5] },
    spots: [[0, 4, -4], [0, 3.9, 1], [-2.4, 3, -1.5], [2.4, 3, -1.5], [-6.5, 2.4, 4], [6.5, 2.4, 4], [-6.5, 2.4, -1.5], [6.5, 2.4, -1.5]],
  }),
  spitting_spider: anchorsOf("crawler", { scale: [0.95, 1.15, 0.95] }),
  // A great body, its abdomen standing well above its head (figures/tarantula.ts).
  giant_tarantula: anchorsOf("crawler", {
    height: 9.4,
    head: [0, 6.8, 4.6],
    core: [0, 5, -1],
    bodyRadius: 5,
    ground: { rx: 9.5, rz: 9.5, at: [0, 0.5] },
    spots: [[0, 9.2, -5], [0, 7.6, -2], [0, 6.2, 2.6], [0, 4.2, 6.4], [-3.8, 5.6, -4.5], [3.8, 5.6, -4.5], [-6, 4.6, 5], [6, 4.6, 5], [-6.5, 4.4, -1], [6.5, 4.4, -1]],
  }),
  orbweaver: anchorsOf("crawler", { scale: [1.35, 1.2, 1.35] }),
  broodmother: anchorsOf("crawler", { scale: 1.2 }),
  spiderling: anchorsOf("crawler"),
  // Small and hunched (figures.ts seaImp, modelled at 0.62 of a person): a person's anchors, drawn smaller and lower.
  sea_imp: anchorsOf("upright", { scale: [0.62, 0.5, 0.62] }),
  // Long and low.
  sea_snake: anchorsOf("serpent"),
  // In the air.
  seagull: anchorsOf("flier"),
  bat: anchorsOf("flier", { scale: 0.9, afloat: 8, core: P(0, 10, 0), head: P(0, 11, 2.5) }),
  // Heaps.
  slime: anchorsOf("blob"),
  sea_turtle: anchorsOf("blob", { scale: [1.2, 1, 1.4], core: P(0, 4.5, 0), head: P(0, 6, 9.5), bodyRadius: 7 }),
  sea_monster: anchorsOf("mass"),
  // Tall and narrow.
  dummy: anchorsOf("column", { height: 14, head: P(0, 14, 0), core: P(0, 8, 0), bodyRadius: 3.7, ground: { rx: 2.5, rz: 2.5 }, spots: [P(0, 2, 0), P(0, 6.5, 0), P(0, 9.5, 0), P(-6, 11.2, 0), P(6, 11.2, 0), P(0, 13, 0)] }),
  squid: anchorsOf("column", { height: 16, head: P(0, 15.5, 0), core: P(0, 8, 0), bodyRadius: 3.4, ground: { rx: 6, rz: 6 }, spots: [P(0, 2, 3), P(-3, 3, 2), P(3, 3, 2), P(0, 6, 0), P(0, 9.5, 0), P(0, 13, 0)] }),
  kraken: anchorsOf("column", { height: 21.6, head: P(0, 21, -3), core: P(0, 10, 0), bodyRadius: 7, ground: { rx: 11, rz: 10 }, spots: [P(-6, 3, 2), P(6, 3, 2), P(0, 4, 5), P(-5, 8, -3), P(5, 8, -3), P(0, 12, -4), P(0, 17, -4), P(0, 20.5, -3.5)] }),
  kraken_arm: anchorsOf("column", { height: 24, head: P(0, 20, 6), core: P(0, 11, -1), bodyRadius: 3, ground: { rx: 3.5, rz: 3.5 }, spots: [P(0, 2, -2), P(0, 7, -2), P(0, 13, -1), P(0, 19, 1), P(0, 22.5, 5), P(0, 20.5, 8)] }),
  // Drawn half again its modelled size (figures.ts, waterElemental), so these are in the units it is drawn at: 24 to the crown.
  water_elemental: anchorsOf("column", { height: 24, head: P(0, 24, 0.3), core: P(0, 12.5, 0), bodyRadius: 6, ground: { rx: 7, rz: 7 }, spots: [P(-6, 2, 0), P(6, 2, 0), P(0, 4, 6), P(0, 4, -6), P(0, 10, 0), P(-6, 15, 0), P(6, 15, 0), P(0, 21, 0)] }),
  shade: anchorsOf("column", { height: 18.5, head: P(0, 18.5, 0), core: P(0, 10, 0), bodyRadius: 4, afloat: 2, ground: { rx: 4.6, rz: 4.6 } }),
  haunt: anchorsOf("column", { height: 18.5, head: P(0, 18.5, 0), core: P(0, 10, 0), bodyRadius: 4, afloat: 2, ground: { rx: 4.6, rz: 4.6 } }),
  wraith: anchorsOf("column", { height: 18.5, head: P(0, 18.5, 0), core: P(0, 10, 0), bodyRadius: 4, afloat: 2, ground: { rx: 4.6, rz: 4.6 } }),
  // Broad two-legged giants: the person's shape, wider.
  ogre: anchorsOf("upright", { scale: [1.35, 1, 1.2] }),
  troll: anchorsOf("upright", { scale: [1.3, 1, 1.15] }),
  // Hunched and trailing: broad, its trailing arms and the moss hanging off it wider than a troll's.
  shambler: anchorsOf("upright", { scale: [1.45, 1, 1.25] }),
  guardian: anchorsOf("upright", { scale: [1.8, 1, 1.5] }),
  skeleton: DEFAULT_ANCHORS,
  skeleton_archer: DEFAULT_ANCHORS,
  // A giant of bones: the person's shape, as broad as an ogre.
  grave_hulk: anchorsOf("upright", { scale: [1.4, 1, 1.2] }),
  // A spirit the height of a tall man, gaunt, hanging a little off the ground: the person's shape.
  specter: DEFAULT_ANCHORS,
  drowned_cutlass: DEFAULT_ANCHORS,
  drowned_gunner: DEFAULT_ANCHORS,
};

/** A creature kind's anchors: its own, else the person's. */
export const anchorsForKind = (kind: string): AnchorSpec => CREATURE_ANCHORS[kind] ?? DEFAULT_ANCHORS;

/**
 * How big a creature's body is for sizing an effect on it, in world units: what `height` was for a person (an
 * effect sized by this is the same on a person as before), but wide masses count by their breadth, not their
 * heap's height. 1.4 for nothing (a creature not on the map).
 */
export const bodySize = (a: WorldAnchors | null): number => (a ? Math.max(0.3, a.height, a.bodyRadius * 2.4) : 1.4);

/** A point on the edge of the footprint at `angle` (0 across, a quarter turn along), `scale` of its reach, at ground level. `out` is filled and returned. */
export function onEllipse(a: WorldAnchors, angle: number, scale: number, out: THREE.Vector3): THREE.Vector3 {
  const x = Math.cos(angle) * a.groundRx * scale;
  const z = Math.sin(angle) * a.groundRz * scale;
  const c = Math.cos(a.yaw);
  const s = Math.sin(a.yaw);
  return out.set(a.ground.x + x * c + z * s, a.ground.y, a.ground.z - x * s + z * c);
}
