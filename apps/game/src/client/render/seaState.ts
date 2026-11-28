// The state of the open sea a ship sails through: how high the swell runs, how choppy it is on top, how much
// of it breaks white, and how grey it goes. A handful of numbers, so anything can drive it: the weather does
// (`seaFromSky`), and a passage of its own (a squall, a kraken's churn) can push it rougher for a while
// (`WorldRenderer.pushSea`). The water's shader draws it (water.ts, `setOpenSea`) and the sound follows it
// (the "sea" parameter in audio/manifest.ts).
//
// Still water (the Harbor, a map's shore, the atlas) has no sea state: it is drawn as it always was.

/** How the open sea is running. Every value is 0 to 1 but `pace`. */
export interface SeaState {
  /** The long rolling waves: 0 a flat calm, 1 a heavy sea. */
  swell: number;
  /** The short waves on top of them. */
  chop: number;
  /** How much of the crests break into whitecaps. */
  whitecaps: number;
  /** Long streaks of foam blown down the wind, as in a gale. */
  streaks: number;
  /** How fast the waves run, 1 at a fair breeze. */
  pace: number;
  /** How far the water's blue goes to a dark slate grey under a heavy sky. */
  gloom: number;
}

/** The sea in each kind of weather. The weather blends between them; a passage may name one to push toward. */
export const SEA_STATES = {
  /** Fair: a long, easy swell, the odd whitecap. */
  fair: { swell: 0.32, chop: 0.22, whitecaps: 0.12, streaks: 0, pace: 0.9, gloom: 0 },
  /** Overcast: the wind picks up and more of it breaks. */
  overcast: { swell: 0.5, chop: 0.42, whitecaps: 0.32, streaks: 0.05, pace: 1.05, gloom: 0.3 },
  /** Rain: a lumpy, grey sea. */
  rain: { swell: 0.68, chop: 0.62, whitecaps: 0.5, streaks: 0.3, pace: 1.2, gloom: 0.55 },
  /** A storm: heavy seas streaked with foam. */
  storm: { swell: 1, chop: 0.85, whitecaps: 0.85, streaks: 0.85, pace: 1.45, gloom: 0.85 },
} satisfies Record<string, SeaState>;

const KEYS = ["swell", "chop", "whitecaps", "streaks", "pace", "gloom"] as const;

/** A sea state to fill in place (no allocation each frame). */
export const seaState = (from: SeaState = SEA_STATES.fair): SeaState => ({ ...from });

/** `out` moved `t` (0 to 1) of the way from `a` to `b`. Returns `out`. */
export function mixSea(out: SeaState, a: SeaState, b: SeaState, t: number): SeaState {
  for (const k of KEYS) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
}

/** The sea the sky makes: fair to overcast by the cloud, on to rain by the rain, on to a storm by the storm. Fills `out`. */
export function seaFromSky(out: SeaState, overcast: number, rain: number, storm: number): SeaState {
  mixSea(out, SEA_STATES.fair, SEA_STATES.overcast, clamp01(overcast));
  mixSea(out, out, SEA_STATES.rain, clamp01(rain));
  return mixSea(out, out, SEA_STATES.storm, clamp01(storm));
}

/**
 * Something rougher than the weather laid over it (a squall, a kraken's churn): each value of `push` is taken
 * where it is more than the sea's own, `weight` (0 to 1) of the way. Fills `out`.
 */
export function roughen(out: SeaState, push: Partial<SeaState>, weight: number): SeaState {
  for (const k of KEYS) {
    const v = push[k];
    if (v !== undefined && v > out[k]) out[k] += (v - out[k]) * clamp01(weight);
  }
  return out;
}

/** `out` eased toward `goal` over about `seconds`, a frame of `dt` at a time, so the sea never changes at a stroke. */
export function easeSea(out: SeaState, goal: SeaState, dt: number, seconds: number): SeaState {
  return mixSea(out, out, goal, Math.min(1, dt / Math.max(1e-3, seconds)));
}

/** How rough the sea is, 0 to 1, as one number: what the sound follows. */
export const roughness = (s: SeaState): number => clamp01(0.55 * s.swell + 0.2 * s.chop + 0.25 * s.whitecaps);

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
