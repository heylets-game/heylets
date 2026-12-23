// What any creature made of living seawater shares: its shades (dark in the deep, bright at a crest, white as foam),
// the way a water body flows and sloshes, bubbles rising along it, and spray thrown off it. All plain numbers
// and colours, so a rig (figures.ts) can pose its own parts from them: a water elemental today, a tide-sprite or
// a drowned thing's wave tomorrow.

import * as THREE from "three";

/** The shades of seawater, from the darkest (where it is deepest) to the foam on a breaking crest, and the light inside it. */
export interface WaterShades {
  abyss: string;
  deep: string;
  mid: string;
  shallow: string;
  crest: string;
  foam: string;
  /** Light that shines from inside it (eyes, a heart); `bubble` is a little bubble's (unlit). */
  glow: string;
  bubble: string;
}

/** `tint` (a hero's colour, say) is let through into the light inside the water, and a little into its shallows. */
export function waterShades(tint?: string | null, k = 0.3): WaterShades {
  const mix = (base: string, amount = k) => (tint ? `#${new THREE.Color(base).lerp(new THREE.Color(tint), amount).getHexString()}` : base);
  return {
    abyss: "#0f4678",
    deep: "#176aa8",
    mid: "#2b8fd0",
    shallow: mix("#4fb4ea", k * 0.25),
    crest: mix("#9fe0ff", k * 0.25),
    foam: "#eefcff",
    glow: mix("#b6f6ff"),
    bubble: "#d4f6ff",
  };
}

/** A slow, endless sway of `amp` for the `i`th piece of a body: each lags a beat behind the one below it, so a ripple climbs. */
export function sway(t: number, i: number, amp = 1, speed = 1, lag = 0.9): number {
  return Math.sin(t * 1.7 * speed - i * lag) * amp;
}

/**
 * A bubble clinging to a body and rising along it: `k`, how far up its way it is (0 to 1, then it starts again),
 * `around`, which way round the body it is, and `size`, how big it is now (nothing at either end, so it swells out
 * of the water and pops).
 */
export function bubbleAt(t: number, phase: number, speed = 0.3): { k: number; around: number; size: number } {
  const k = (((t * speed + phase) % 1) + 1) % 1;
  return { k, around: phase * 17 + t * 0.9 + k * 4, size: Math.sin(k * Math.PI) ** 0.6 };
}

/** One drop of spray, thrown from `from` with a `dir` (unit) and a `speed` at time `born` (seconds on the render clock). */
export interface Drop {
  dir: THREE.Vector3;
  speed: number;
  from: THREE.Vector3;
  born: number;
}

/** A flock of `n` drops, none thrown yet: each with its own bearing in a fan (`fan`, radians either side of +z; π for all round) and its own lift. */
export function makeSpray(n: number, seed = 1): { drops: Drop[]; luck: number[] } {
  let s = seed * 9301 + 49297;
  const next = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  return {
    drops: Array.from({ length: n }, () => ({ dir: new THREE.Vector3(), speed: 0, from: new THREE.Vector3(), born: -Infinity })),
    luck: Array.from({ length: n * 3 }, next),
  };
}

/** Throw the whole flock from `from` at time `t`, `fan` radians either side of +z, `lift` up, at about `speed`. */
export function throwSpray(spray: { drops: Drop[]; luck: number[] }, t: number, from: THREE.Vector3, fan: number, lift: number, speed: number) {
  spray.drops.forEach((d, i) => {
    const a = (spray.luck[i * 3] * 2 - 1) * fan;
    const up = lift * (0.4 + spray.luck[i * 3 + 1] * 0.9);
    d.dir.set(Math.sin(a), up, Math.cos(a)).normalize();
    d.speed = speed * (0.55 + spray.luck[i * 3 + 2] * 0.8);
    d.from.copy(from);
    d.born = t;
  });
}

/** Where a drop is `t` seconds on from when it was thrown, and how big (it shrinks to nothing over `life` seconds); null once it is gone. */
export function dropAt(d: Drop, t: number, life = 0.7, gravity = 24): { x: number; y: number; z: number; size: number } | null {
  const age = t - d.born;
  if (age < 0 || age > life) return null;
  return {
    x: d.from.x + d.dir.x * d.speed * age,
    y: Math.max(0.2, d.from.y + d.dir.y * d.speed * age - 0.5 * gravity * age * age),
    z: d.from.z + d.dir.z * d.speed * age,
    size: Math.sin((1 - age / life) * Math.PI * 0.5) ** 0.7,
  };
}
