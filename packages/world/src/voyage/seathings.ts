// What drifts past a ship at sea (voyage/drift.ts): salvage to harpoon and
// haul aboard, and rocks to steer round.
//
// A new kind of thing is a line in SEA_THINGS: how big it is (how forgiving
// the aim), how fast it drifts, how often it turns up, how many harpoons it
// takes to bring in, and what it is worth (`haul`) or what it does to the
// hull (`hull`).

import type { ResourceKind } from "../hut";
import type { Rng } from "../rng";

export type SeaThingId = "driftwood" | "crate" | "barrel" | "bottle" | "wreckage" | "rock" | "raft" | "lurker" | "deep" | "powder";

/** Something hauled aboard, as the hold keeps it: gold, or so much of a material. */
export type Salvage = { t: "gold"; n: number } | { t: "res"; kind: ResourceKind; n: number };

export interface SeaThingDef {
  id: SeaThingId;
  name: string;
  /** How far from its middle a harpoon may pass and still take it, in hexes. */
  size: number;
  /** How fast it drifts astern, as a multiple of the sea's own pace: light things ride the wind. */
  pace: number;
  /** How often it turns up, against the others. */
  weight: number;
  /** How many harpoons it takes to bring in (each must strike while the last still holds). Left out: one. */
  harpoons?: number;
  /** What hauling it aboard puts in the hold. Left out: it is no salvage. */
  haul?: (rng: Rng, level: number) => Salvage[];
  /** What it takes off the hull when it strikes the ship. Left out: it bumps along the side and does no harm. */
  hull?: number;
  /**
   * What a cannon does to it (fired on out of a fight: voyage.ts blastAdrift): `hits` balls to it, and then it
   * `sinks` (gone, before it can reach her) or `breaks` into so many `pieces` of another thing adrift (`into`), each
   * to be hauled in on its own. Left out: no use firing on it.
   */
  cannon?: { hits: number; does: "sinks" } | { hits: number; does: "breaks"; into: SeaThingId; pieces: number };
  /**
   * It goes up in a fireball when anything strikes it: a cannonball, a harpoon, or her hull (voyage.ts burst). What
   * else is adrift within `reach` hexes goes with it (sunk, or broken as a cannon would leave it; another such thing
   * goes up in turn), but for what `blastProof` stands; and if her hull is within `reach` she loses `hull` and springs
   * a leak.
   */
  blast?: { reach: number; hull: number };
  /** A blast leaves it be (a rock; something under the water). */
  blastProof?: true;
  /**
   * How many of it a stretch of sea brings, `min` to `max` (drift.ts plannedThings), spread out along it, rather than
   * rolled at random among the rest (its `weight` then 0): for something there should be a few of on every trip,
   * never none and never a crowd. They come down anywhere from her path out to the edge of the field.
   */
  perTrip?: { min: number; max: number };
}

/** What a crate may hold. */
const CRATE_KINDS: ResourceKind[] = ["wood", "iron", "copper", "fur", "stone"];
/** Gold in a find: more the further out the water is. */
const gold = (rng: Rng, lo: number, hi: number, level: number): Salvage => ({ t: "gold", n: Math.round(rng.int(lo, hi) * (1 + (level - 1) * 0.15)) });

export const SEA_THINGS: Record<SeaThingId, SeaThingDef> = {
  driftwood: { id: "driftwood", name: "Driftwood", size: 0.6, pace: 1, weight: 10, haul: (rng) => [{ t: "res", kind: "wood", n: rng.int(2, 4) }] },
  crate: { id: "crate", name: "Crate", size: 0.5, pace: 1, weight: 7, haul: (rng, level) => [{ t: "res", kind: rng.pick(CRATE_KINDS), n: rng.int(2, 5) }, gold(rng, 2, 6, level)] },
  barrel: { id: "barrel", name: "Barrel", size: 0.45, pace: 1.15, weight: 5, haul: (rng, level) => [gold(rng, 8, 18, level)] },
  bottle: { id: "bottle", name: "Bottle", size: 0.3, pace: 1.3, weight: 2, haul: (rng, level) => [gold(rng, 14, 30, level), { t: "res", kind: "gem", n: rng.chance(0.25) ? 1 : 0 }] },
  wreckage: {
    id: "wreckage", name: "Wreckage", size: 0.9, pace: 0.8, weight: 3, harpoons: 2, cannon: { hits: 1, does: "breaks", into: "driftwood", pieces: 4 },
    haul: (rng, level) => [{ t: "res", kind: "wood", n: rng.int(5, 9) }, { t: "res", kind: "iron", n: rng.int(2, 4) }, gold(rng, 6, 14, level)],
  },
  // TUNING: about one rock every half minute, half of them in her way; one that strikes her costs a Sloop an eighth
  // of her hull, so a stretch sailed with nobody at the helm costs her about a third and a helmsman none.
  rock: { id: "rock", name: "Rock", size: 0.8, pace: 0.7, weight: 3, hull: 8, blastProof: true },
  // A keg of gunpowder, banded red. Fired on from well off, it is a fireball and a way through whatever was round it;
  // let into her side, it holes her worse than a rock.
  // TUNING: two to four on a stretch; set off against her it costs a Sloop a fifth of her hull.
  powder: { id: "powder", name: "Powder keg", size: 0.45, pace: 1, weight: 0, perTrip: { min: 2, max: 4 }, cannon: { hits: 1, does: "sinks" }, blast: { reach: 1.8, hull: 12 } },
  // Trouble (voyage/trouble.ts): never rolled among what drifts by (weight 0), but sent on its own plan. Steered
  // round, it goes by; met, it comes aboard.
  raft: { id: "raft", name: "Raiders' raft", size: 1.1, pace: 0.75, weight: 0, cannon: { hits: 2, does: "sinks" } },
  lurker: { id: "lurker", name: "Something under the water", size: 0.9, pace: 0.85, weight: 0, blastProof: true },
  // A shadow under the water far bigger than a squid's, slow and steady: a kraken coming up from the deep.
  deep: { id: "deep", name: "A great shadow under the water", size: 1.8, pace: 0.7, weight: 0, blastProof: true },
};

export const SEA_THING_IDS = Object.keys(SEA_THINGS) as SeaThingId[];

/** One kind of thing, picked by weight. */
export function rollSeaThing(rng: Rng): SeaThingId {
  const total = SEA_THING_IDS.reduce((n, id) => n + SEA_THINGS[id].weight, 0);
  let at = rng.next() * total;
  return SEA_THING_IDS.find((id) => (at -= SEA_THINGS[id].weight) < 0) ?? "driftwood";
}

/** What hauling a thing aboard puts in the hold (nothing of nothing: an empty find is left out). */
export function haulOf(id: SeaThingId, rng: Rng, level: number): Salvage[] {
  return (SEA_THINGS[id].haul?.(rng, level) ?? []).filter((s) => s.n > 0);
}
