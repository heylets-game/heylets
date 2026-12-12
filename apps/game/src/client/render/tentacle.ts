/**
 * Pieces any creature with tentacles and eyes can share (the sea monster's, a kraken's later): the maths of a
 * writhing chain of segments and of an eye that blinks and swivels, with nothing drawn here. A creature builds its own
 * parts (see figures.ts) and hands the joints it wants moved to these.
 */
import * as THREE from "three";

/** Anything with a rotation to pose: a Part's joint. */
export interface Bendable {
  rotation: THREE.Euler;
}

/** One tentacle's way of moving. Angles are radians of lean outward (+) or back and up (-), per segment unless said. */
export interface Writhe {
  /** Seconds on the render clock. */
  t: number;
  /** Where in its own rhythm this tentacle is, so a ring of them never moves as one. */
  phase: number;
  /** How far the first segment leans out from upright (all of it, not per segment). */
  lean: number;
  /** How far the tip curls back over the rest, summed along the whole tentacle: eases in toward the tip. */
  curl: number;
  /** How wide the wave running up it is, and how fast it runs. */
  sway?: number;
  speed?: number;
  /** 0 as it idles, 1 whipped straight out (its curl and wave let go of) at `reach` of lean. */
  whip?: number;
  reach?: number;
  /** An extra bend added to every segment, from a flinch or a lash's rebound. */
  kick?: number;
  /** How much it twists side to side (about its own length). */
  twist?: number;
}

/** Pose a chain of joints, root first, as a writhing tentacle (see Writhe). */
export function writhe(joints: readonly Bendable[], w: Writhe): void {
  const n = joints.length;
  const whip = w.whip ?? 0;
  const sway = w.sway ?? 0.16;
  const speed = w.speed ?? 1.5;
  for (let j = 0; j < n; j++) {
    const k = n > 1 ? j / (n - 1) : 0;
    const wave = Math.sin(w.t * speed + w.phase - j * 0.65);
    const idle = j === 0 ? w.lean + wave * 0.1 : wave * sway * (0.3 + k) - (w.curl / n) * (0.4 + 1.8 * k * k);
    // Whipped out, it holds one long line, easing a little more at its tip.
    const out = j === 0 ? (w.reach ?? 1) : 0.05 + k * 0.08;
    const bend = idle + (out - idle) * whip + (w.kick ?? 0) * (j === 0 ? 0.5 : 0.35 + k * 0.5);
    joints[j].rotation.set(bend, 0, Math.sin(w.t * 1.1 + w.phase + j * 0.5) * 0.12 * (w.twist ?? 1));
  }
}

/** The widths down a tentacle of `n` segments, each [where it starts, where it ends], from `root` to `tip`. */
export function taper(n: number, root: number, tip: number): [number, number][] {
  return Array.from({ length: n }, (_, j) => {
    const k0 = j / n;
    const k1 = (j + 1) / n;
    // Thick, then fine toward the tip: a gentle curve, not a straight cone.
    const at = (k: number) => tip + (root - tip) * (1 - k) ** 1.4;
    return [at(k0), at(k1)] as [number, number];
  });
}

/** A colour between two, as hex: flat colours shaded dark at the root and bright at the tip. */
export function tint(from: string, to: string, k: number): string {
  return `#${new THREE.Color(from).lerp(new THREE.Color(to), Math.max(0, Math.min(1, k))).getHexString()}`;
}

/** An eye's moment: how shut its lid is (0 open, 1 shut), and where it looks (yaw, pitch). */
export interface Gaze {
  lid: number;
  yaw: number;
  pitch: number;
}

/**
 * Where an eye is at time `t`: blinking now and then, each eye at its own rate from its own `phase` (so a crowd of them
 * never blinks together), and looking about on its own. `rate` is blinks a second.
 */
export function gaze(t: number, phase: number, rate = 0.3, wander = 0.5): Gaze {
  const c = (t * rate + phase * 0.173) % 1;
  // A blink is a quick close and open at the start of its cycle, and now and then (every third) a second one after it.
  const blink = (from: number) => (c >= from && c < from + 0.05 ? Math.sin(((c - from) / 0.05) * Math.PI) : 0);
  const double = Math.floor(t * rate + phase * 0.173) % 3 === 0 ? blink(0.09) : 0;
  return {
    lid: Math.max(blink(0), double),
    yaw: Math.sin(t * 0.6 + phase) * wander + Math.sin(t * 1.7 + phase * 3) * wander * 0.25,
    pitch: Math.sin(t * 0.45 + phase * 2) * wander * 0.6,
  };
}

/** A pulse that rises quick and falls away with a ripple, `s` seconds after it began (0 before, near 0 long after). */
export const rebound = (s: number, rate = 5, spin = 14): number => (s < 0 ? 0 : Math.exp(-s * rate) * Math.cos(s * spin));
