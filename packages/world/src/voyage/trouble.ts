// What the sea sends against a ship on a voyage, and how much of it one
// trip meets.
//
// Trouble comes down the sea as things you can see (voyage/drift.ts): a
// raft of lashed logs under a torn sail with a band of raiders on it, or a
// dark shape under the water that is a squid. Each drifts astern down its
// own lane, aimed at her course; put the helm over and it goes by. Only if it
// meets her hull does it come: raiders over the rail onto the deck, a squid
// up out of the water beside her (zone/zone.ts `board`).
//
// A trip meets a little or one big thing: one or two minor troubles, or a
// single major one (a kraken), in waters dangerous enough. A new kind of
// trouble is a line in SEA_TROUBLE: what comes is ordinary enemies
// (content.ts ENEMIES), so its fight is the engine's own.

import { makeRng, seedFromString } from "../rng";
import type { SeaThingId } from "./seathings";

export interface SeaTrouble {
  /** What it looks like coming down the sea (seathings.ts): a raft, or something under the water. */
  thing: SeaThingId;
  /** How it comes when it meets her: over the rail onto the deck, or up out of the water beside her. */
  what: "board" | "surface";
  /** Who leads it (zone/gen.ts `groupKinds` makes up the rest of the band for the party). */
  lead: string;
  /** A minor trouble may come once or twice a trip; a major one comes alone. */
  size: "minor" | "major";
  /** The least level of water it comes in (the map's level: Sea `level`). Left out: any. */
  from?: number;
}

export const SEA_TROUBLE: readonly SeaTrouble[] = [
  { thing: "raft", what: "board", lead: "bandit", size: "minor" },
  { thing: "raft", what: "board", lead: "skeleton", size: "minor" },
  { thing: "lurker", what: "surface", lead: "squid", size: "minor" },
  // A kraken, up out of the deep with its arms round her: a boss fight on the deck, in deeper waters only.
  { thing: "deep", what: "surface", lead: "kraken", size: "major", from: 3 },
];

/**
 * How much trouble a trip meets: between `min` and `max` minor ones, or (`major` of the time, where there is a
 * major trouble to send) a single major one instead.
 *
 * TUNING VALUES, first guesses, meant to be changed as voyages are played.
 */
export const TRIP_TROUBLE = { min: 1, max: 2, major: 0.25 } as const;
/**
 * Where across her course trouble comes down, in hexes either side of her middle: never dead ahead nor clear of her,
 * so a lane's turn of the helm (drift.ts LANE) away from it takes her clear, and none at all leaves her in its way.
 */
export const TROUBLE_OFF = { near: 0.6, far: 1.4 } as const;

/** One trouble a trip meets: what, when it comes into sight (ms into the stretch), and where across her course. */
export interface PlannedTrouble {
  trouble: SeaTrouble;
  at: number;
  x: number;
}

/** Plans already made, by sea: the drift field asks for one every time it is worked out (every frame, on a client). */
const planned = new Map<string, PlannedTrouble[]>();

/** What a stretch of sea (its seed and length) sends against her, in the order it comes into sight. */
export function troublePlan(sea: { seed: string; ms: number; level?: number }): PlannedTrouble[] {
  const key = `${sea.seed}|${sea.ms}|${sea.level ?? 1}`;
  let plan = planned.get(key);
  if (!plan) {
    if (planned.size > 64) planned.clear();
    planned.set(key, (plan = makePlan(sea)));
  }
  return plan;
}

function makePlan(sea: { seed: string; ms: number; level?: number }): PlannedTrouble[] {
  const rng = makeRng(seedFromString(`${sea.seed}|trouble`));
  const here = (t: SeaTrouble) => (t.from ?? 1) <= (sea.level ?? 1);
  const majors = SEA_TROUBLE.filter((t) => t.size === "major" && here(t));
  const minors = SEA_TROUBLE.filter((t) => t.size === "minor" && here(t));
  const lane = () => (rng.chance(0.5) ? -1 : 1) * (TROUBLE_OFF.near + rng.next() * (TROUBLE_OFF.far - TROUBLE_OFF.near));
  if (majors.length > 0 && rng.chance(TRIP_TROUBLE.major)) return [{ trouble: rng.pick(majors), at: (0.35 + rng.next() * 0.2) * sea.ms, x: lane() }];
  if (minors.length === 0) return [];
  const count = rng.int(TRIP_TROUBLE.min, TRIP_TROUBLE.max);
  // Spread out over the stretch: one somewhere in its first half or so; two, one in each half.
  const windows = count === 1 ? [[0.2, 0.55]] : [[0.15, 0.35], [0.5, 0.72]];
  return windows.slice(0, count).map(([lo, hi]) => ({ trouble: rng.pick(minors), at: (lo + rng.next() * (hi - lo)) * sea.ms, x: lane() }));
}
