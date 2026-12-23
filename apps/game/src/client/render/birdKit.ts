/**
 * Pieces any winged creature can share (the seagull's now; a gull, a tern or a bat's later): the maths of a wing beat
 * and of a puff of loose feathers, with nothing drawn here. A creature builds its own parts (see figures.ts) and hands
 * the joints it wants moved to these.
 */

/** Anything with a joint to pose: a Part. */
export interface Joined {
  joint: { position: { set(x: number, y: number, z: number): unknown }; rotation: { set(x: number, y: number, z: number): unknown }; scale: { setScalar(s: number): unknown } };
}

/** A wing: from the shoulder to the wrist (`arm`), and the long hand beyond it (`hand`). `side` is -1 (left) or 1 (right). */
export interface Wing {
  arm: Joined;
  hand: Joined;
  side: -1 | 1;
}

/** How a wing is held and beaten. Angles are radians; a rise lifts the tip. */
export interface Beat {
  /** Seconds on the render clock, and beats a second (in radians a second: 2pi is one a second). */
  t: number;
  rate: number;
  /**
   * Where the beat is, in radians, kept by a rig whose rate changes from one frame to the next (adding rate x dt each
   * frame): used in place of t x rate, which on a long-running clock jumps a long way at the smallest change of rate and
   * sets the wings buzzing. Leave it out for a steady rate.
   */
  phase?: number;
  /** How far up and down the arm swings about its held angle. */
  depth: number;
  /** The angle it is held at (a slight lift when gliding). */
  hold?: number;
  /** 0 beating, 1 held still out in a glide (the beat dies away and the wing steadies). */
  glide?: number;
  /** How far the hand trails the arm in its beat (a share of the beat; 0 stiff, 1 whips). */
  whip?: number;
  /** Swept back (+) or forward (-) about upright, both wings alike: flared, or folded in a dive. */
  sweep?: number;
  /** A fold at the wrist, drawn in toward the body (+). */
  fold?: number;
}

/** Pose a pair or more of wings as one beat. */
export function beatWings(wings: readonly Wing[], b: Beat): void {
  const live = 1 - (b.glide ?? 0);
  const at = b.phase ?? b.t * b.rate;
  const arm = Math.sin(at) * b.depth * live + (b.hold ?? 0);
  // The hand follows a little behind the arm, and bends further the harder it beats.
  const hand = Math.sin(at - 0.9) * b.depth * (b.whip ?? 0.5) * live;
  for (const w of wings) {
    w.arm.joint.rotation.set(0, w.side * (b.sweep ?? 0) * -1, w.side * arm);
    w.hand.joint.rotation.set(0, w.side * (b.fold ?? 0) * -1, w.side * hand);
  }
}

/** A loose feather: one piece, flung out and spinning as it falls, gone when its time is up. */
export interface Puff {
  joints: readonly Joined[];
  /** Seconds the whole puff lasts. */
  life: number;
  /** How fast they leave, and how hard they fall (world units of the figure's own, per second). */
  speed?: number;
  gravity?: number;
}

/** A small number from a whole one, steady for the same seed: where each feather goes. */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Pose loose feathers `age` seconds after a burst from (x, y, z), `seed` told apart so no two puffs fly alike. Past
 * its life each shrinks to nothing (a scale of 0 cannot be undone, so it is left a speck).
 */
export function puffFeathers(p: Puff, age: number, seed: number, x: number, y: number, z: number): void {
  const speed = p.speed ?? 9;
  const gravity = p.gravity ?? 14;
  p.joints.forEach((j, i) => {
    const h = (k: number) => hash(seed * 31 + i * 7 + k);
    const done = age / p.life;
    if (age < 0 || done >= 1) return j.joint.scale.setScalar(0.001);
    const around = h(1) * Math.PI * 2;
    const out = speed * (0.35 + h(2) * 0.65);
    const drag = 1 - Math.exp(-age * 2.6);
    // Out and up with drag, then down on a slow drift: a feather falls light.
    j.joint.position.set(x + Math.cos(around) * out * drag * 0.4, y + out * (0.6 + h(3) * 0.5) * drag * 0.4 - gravity * 0.12 * age * age, z + Math.sin(around) * out * drag * 0.4);
    j.joint.rotation.set(age * (3 + h(4) * 5), age * (2 + h(5) * 4) + h(6) * 6, Math.sin(age * 9 + i) * 0.8);
    j.joint.scale.setScalar(Math.max(0.001, 1 - Math.max(0, (done - 0.55) / 0.45)));
  });
}

/** Where a puff is not showing: every feather a speck. */
export function hidePuff(p: Puff): void {
  for (const j of p.joints) j.joint.scale.setScalar(0.001);
}
