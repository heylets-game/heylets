// The drift field: what slides past a ship under way, and where each piece
// of it is at any moment.
//
// The ship stands still on her map and the sea moves (see the plan in the
// voyage's own notes: zone kind "voyage"). Things come into sight ahead and
// drift astern down either side. Nothing here is stepped: where a thing is
// at time `t` is worked out from the sea's seed, the thing's number, the
// time, and the turns the helm has made, and from nothing else. So the
// client draws the field every frame and the server never simulates it:
// when a harpoon is loosed, the server works out where everything was at
// the moment it saw the shot, and judges the aim (`harpoonHit`).
//
// The arithmetic is plain on purpose (+, -, *, /, comparisons, and sqrt,
// which every engine rounds the same): no sin, cos, exp or pow, so a
// browser and the server agree to the last bit. The same rule as the
// fishing fight (fishfight.ts).
//
// The ship's frame, in hexes: `x` across her (starboard is +), `y` along
// her (ahead is +), 0,0 at the middle of her deck.

import { makeRng, seedFromString } from "../rng";
import { SEA_THINGS, SEA_THING_IDS, rollSeaThing, type SeaThingId } from "./seathings";
import { troublePlan } from "./trouble";

/** The numbers of the trouble a stretch sends (voyage/trouble.ts), apart from everything else that drifts by. */
export const TROUBLE_N = 1_000_000;

/** How fast the sea runs astern, in hexes a second, at a thing's pace of 1. */
export const DRIFT_PACE = 0.9;
/** How far ahead of the ship's middle a thing comes into the field, and how far astern it leaves it. */
export const DRIFT_AHEAD = 16;
export const DRIFT_ASTERN = 12;
/** One thing comes into the field every so often (each a little early or late). */
export const DRIFT_GAP_MS = 2600;
/** How near the ship's side a thing may drift, and how far out. */
export const DRIFT_NEAR = 2.2;
export const DRIFT_FAR = 7.5;
/**
 * How far either side of her course rocks come down, in hexes. TUNING: a Sloop's hull reaches about 1.9 hexes out
 * amidships (voyage.ts hullOf), so about half of them are in her way and a lane's turn of the helm clears one.
 */
export const ROCK_OFF = { near: 0.3, far: 3.6 } as const;
/** How far a turn of the helm carries the ship sideways, in hexes, and how long she takes over it. */
export const LANE = 2;
export const LANE_MS = 1800;

/** A stretch of sea: what it is made from, and how long it runs (things stop coming once it is run). */
export interface Sea {
  seed: string;
  ms: number;
  /** How dangerous the waters are (the map's level): what trouble they may send (trouble.ts). Left out: 1. */
  level?: number;
  /** Things the voyage has put into the sea itself (a wreck broken by a cannon: its pieces), on top of what the sea sends. */
  pieces?: readonly Piece[];
}

/**
 * Something put adrift by what happened on a voyage, not sent by the sea: its number (PIECES_N on), what it is, when
 * it was put there, and where (her frame at that moment, the helm's leeway then already allowed for in `x`).
 */
export interface Piece {
  n: number;
  kind: SeaThingId;
  at: number;
  x: number;
  y: number;
}
/** The numbers of what a voyage puts adrift itself (Piece), apart from everything the sea sends. */
export const PIECES_N = 2_000_000;
/** The numbers of what the sea sends by plan, so many a trip (seathings.ts `perTrip`: plannedThings). */
export const PLANNED_N = 1_500_000;

/** Of the things a stretch of sea brings by plan (`perTrip`), how far out from her path they may come, in hexes. */
const PLANNED_OFF = { near: 0.2, far: DRIFT_FAR } as const;

const plans = new Map<string, { kind: SeaThingId; at: number; x: number }[]>();
/**
 * What the sea sends a stretch by plan (seathings.ts `perTrip`): of each such kind, so many, each in its own share of
 * the stretch (a little either way inside it), on either side, anywhere from her path out. The same every time for
 * the same sea. Numbered PLANNED_N on, in this order.
 */
export function plannedThings(sea: { seed: string; ms: number }): { kind: SeaThingId; at: number; x: number }[] {
  const key = `${sea.seed}|${sea.ms}`;
  let plan = plans.get(key);
  if (plan) return plan;
  if (plans.size > 64) plans.clear();
  const rng = makeRng(seedFromString(`${sea.seed}|planned`));
  plan = [];
  for (const id of SEA_THING_IDS) {
    const per = SEA_THINGS[id].perTrip;
    if (!per) continue;
    const count = rng.int(per.min, per.max);
    for (let i = 0; i < count; i++) {
      const at = ((i + 0.15 + rng.next() * 0.7) / count) * sea.ms * 0.92;
      const x = (rng.chance(0.5) ? -1 : 1) * (PLANNED_OFF.near + rng.next() * (PLANNED_OFF.far - PLANNED_OFF.near));
      plan.push({ kind: id, at, x });
    }
  }
  plans.set(key, plan);
  return plan;
}

/** A turn of the helm: when, and which way (-1 to port, +1 to starboard). */
export interface Steer {
  at: number;
  dir: -1 | 1;
}

export interface Drifting {
  /** Its number in the sea: the same thing every time, and how the hold remembers what was taken. */
  n: number;
  kind: SeaThingId;
  x: number;
  y: number;
}

/** A thing as the sea first made it: what, when it comes into the field, and where across the ship's path. */
function born(sea: Sea, n: number): { kind: SeaThingId; at: number; x: number; pace: number; ahead?: number } | null {
  if (n >= PIECES_N) {
    const piece = sea.pieces?.find((p) => p.n === n);
    return piece ? { kind: piece.kind, at: piece.at, x: piece.x, pace: DRIFT_PACE * SEA_THINGS[piece.kind].pace, ahead: piece.y } : null;
  }
  if (n >= PLANNED_N) {
    const thing = plannedThings(sea)[n - PLANNED_N];
    return thing ? { kind: thing.kind, at: thing.at, x: thing.x, pace: DRIFT_PACE * SEA_THINGS[thing.kind].pace } : null;
  }
  if (n >= TROUBLE_N) {
    const planned = troublePlan(sea)[n - TROUBLE_N];
    return planned ? { kind: planned.trouble.thing, at: planned.at, x: planned.x, pace: DRIFT_PACE * SEA_THINGS[planned.trouble.thing].pace } : null;
  }
  const rng = makeRng(seedFromString(`${sea.seed}|drift|${n}`));
  const kind = rollSeaThing(rng);
  const side = rng.chance(0.5) ? -1 : 1;
  // Rocks lie nearer the ship's path than salvage does: they are there to be steered round. About half come down
  // somewhere along her side (voyage.ts hullOf), the rest go by clear of her.
  const out = kind === "rock" ? ROCK_OFF.near + rng.next() * (ROCK_OFF.far - ROCK_OFF.near) : DRIFT_NEAR + rng.next() * (DRIFT_FAR - DRIFT_NEAR);
  return { kind, at: n * DRIFT_GAP_MS + rng.next() * DRIFT_GAP_MS * 0.6, x: side * out, pace: DRIFT_PACE * SEA_THINGS[kind].pace };
}

/** How far the helm has carried the ship to starboard by time `t`: each turn eased in over LANE_MS. */
export function leeway(steers: readonly Steer[], t: number): number {
  let x = 0;
  for (const s of steers) {
    if (t <= s.at) continue;
    const u = Math.min(1, (t - s.at) / LANE_MS);
    x += s.dir * LANE * u * u * (3 - 2 * u);
  }
  return x;
}

/** Where thing `n` is at time `t`, or null if it has not come into the field yet, has left it, or the sea had run before it came. */
export function driftAt(sea: Sea, n: number, t: number, steers: readonly Steer[]): Drifting | null {
  if (n < 0) return null;
  const b = born(sea, n);
  if (!b || (b.at > sea.ms && b.ahead === undefined) || t < b.at) return null;
  const y = (b.ahead ?? DRIFT_AHEAD) - (b.pace * (t - b.at)) / 1000;
  if (y < -DRIFT_ASTERN) return null;
  // The ship going to starboard is the sea going to port.
  return { n, kind: b.kind, x: b.x - leeway(steers, t), y };
}

/** Everything in the field at time `t`, the furthest ahead first. `taken` are the numbers of things already hauled aboard. */
export function driftField(sea: Sea, t: number, steers: readonly Steer[], taken: ReadonlySet<number> = new Set()): Drifting[] {
  // The slowest thing takes this long to cross the field: nothing older than that is still in it.
  const slowest = Math.min(...Object.values(SEA_THINGS).map((d) => d.pace)) * DRIFT_PACE;
  const life = ((DRIFT_AHEAD + DRIFT_ASTERN) / slowest) * 1000;
  const first = Math.max(0, Math.floor((t - life) / DRIFT_GAP_MS) - 1);
  const last = Math.floor(t / DRIFT_GAP_MS);
  const out: Drifting[] = [];
  for (let n = first; n <= last; n++) {
    if (taken.has(n)) continue;
    const at = driftAt(sea, n, t, steers);
    if (at) out.push(at);
  }
  // What the voyage has put adrift itself.
  for (const p of sea.pieces ?? []) {
    if (taken.has(p.n)) continue;
    const at = driftAt(sea, p.n, t, steers);
    if (at) out.push(at);
  }
  // What it sends so many of a trip (perTrip).
  const plannedCount = plannedThings(sea).length;
  for (let n = PLANNED_N; n < PLANNED_N + plannedCount; n++) {
    if (taken.has(n)) continue;
    const at = driftAt(sea, n, t, steers);
    if (at) out.push(at);
  }
  // And whatever trouble the stretch sends, on its own plan.
  const trouble = troublePlan(sea).length;
  for (let n = TROUBLE_N; n < TROUBLE_N + trouble; n++) {
    if (taken.has(n)) continue;
    const at = driftAt(sea, n, t, steers);
    if (at) out.push(at);
  }
  return out.sort((a, b) => b.y - a.y || a.n - b.n);
}

/**
 * A harpoon loosed at time `t` from `gun` along `aim` (any length: only its direction counts), reaching `reach`
 * hexes: the first thing it meets, or null if it meets none. A thing is met if the shot passes within the
 * thing's own size of its middle (plus `slack`: a forgiving aim, and the moment between the player's eye and the
 * server's clock), or comes down short of it by no more than that.
 */
export function harpoonHit(sea: Sea, t: number, steers: readonly Steer[], taken: ReadonlySet<number>, gun: { x: number; y: number }, aim: { x: number; y: number }, reach: number, slack = 0): Drifting | null {
  const len = Math.sqrt(aim.x * aim.x + aim.y * aim.y);
  if (!(len > 0)) return null;
  const [ux, uy] = [aim.x / len, aim.y / len];
  let best: Drifting | null = null;
  let bestAlong = Infinity;
  for (const thing of driftField(sea, t, steers, taken)) {
    const [dx, dy] = [thing.x - gun.x, thing.y - gun.y];
    const along = dx * ux + dy * uy;
    const near = SEA_THINGS[thing.kind].size + slack;
    // (A thing just past where it comes down is taken too, as one just off its line is.)
    if (along <= 0 || along > reach + near) continue;
    const off = Math.abs(dx * uy - dy * ux);
    if (off <= near && along < bestAlong) [best, bestAlong] = [thing, along];
  }
  return best;
}

/**
 * The things that struck the hull between `from` and `to`: those whose middle came inside the ship's sides
 * (`half` hexes either way across, `fore` ahead of her middle and `aft` behind it) at some moment of it. Looked
 * for a tenth of a second at a time. Each strikes once: `struck` are the numbers of those that already have.
 */
export function hullStrikes(sea: Sea, from: number, to: number, steers: readonly Steer[], hull: { half: number; fore: number; aft: number; widthAt?: (y: number) => number }, struck: ReadonlySet<number> = new Set()): Drifting[] {
  const out = new Map<number, Drifting>();
  for (let t = from; t <= to; t += 100) {
    for (const thing of driftField(sea, t, steers, struck)) {
      if (out.has(thing.n)) continue;
      const reach = SEA_THINGS[thing.kind].size * 0.5;
      // Her width where it is along her: narrowing to her stem, where her outline is given (voyage.ts hullOf).
      const half = hull.widthAt ? hull.widthAt(Math.max(-hull.aft, Math.min(hull.fore, thing.y))) : hull.half;
      if (Math.abs(thing.x) <= half + reach && thing.y <= hull.fore + reach && thing.y >= -hull.aft - reach) out.set(thing.n, thing);
    }
  }
  return [...out.values()].sort((a, b) => a.n - b.n);
}
