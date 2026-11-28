// What a piece of gear can be made with, and how it is made from that.
//
// Every weapon and every armor or trinket base has a profile (GearProfile): a rank for each stat and each extra
// (GEAR_RANKS: how likely the roll is to spend on it, never how much it may have), the traits it can have and how
// likely each is, the classes it favours, and for some a group with a share of the drops of its own (the universal
// weapons, which any class can use, are a fifth of the weapons found).
//
// A piece is made by spending a budget, its gear rating (gearRating: from its rarity and tier only), on what its
// profile allows. Its traits are bought first, each on its own chance if the budget can pay for it; what is left goes
// point by point to its stats, its extras and further strength of the traits it got, each draw weighted by rank,
// until nothing more can be paid for.
//
// The numbers it is all made with are in one table, GEAR_TUNING.

import type { StatKey, Stats } from "@gantt-quest/core";
import type { Rng } from "./rng";

// ---------- ranks ----------

/** How likely a piece is to spend its rating on a stat, an extra or a trait's strength. "none": never. */
export const GEAR_RANKS = ["none", "very_low", "low", "medium", "high", "very_high", "extreme"] as const;
export type GearRank = (typeof GEAR_RANKS)[number];

// ---------- extras ----------

/** Numbers a piece can add to besides the six stats: each one of the numbers the stats add to in a fight, directly. */
export const GEAR_EXTRAS = ["defence", "to_hit", "saves", "damage", "healing", "max_hp", "initiative", "crit", "save_dc"] as const;
export type GearExtra = (typeof GEAR_EXTRAS)[number];
/** What a piece (or all a hero wears) adds to each extra. */
export type Extras = Partial<Record<GearExtra, number>>;

/** How each extra reads on a piece, after its number ("+2 Defence"). */
export const EXTRA_LABEL: Record<GearExtra, string> = {
  defence: "Defence",
  to_hit: "to hit",
  saves: "to saves",
  damage: "damage",
  healing: "healing",
  max_hp: "max HP",
  initiative: "Initiative",
  crit: "critical hit multiplier",
  save_dc: "to the saves your abilities ask for",
};

/** An extra as it reads on a piece: "+2 Defence", "+0.1 critical hit multiplier". */
export const extraText = (extra: GearExtra, n: number): string => `${n < 0 ? "-" : "+"}${Math.abs(n)} ${EXTRA_LABEL[extra]}`;

/** Extras added up. */
export function sumExtras(...all: (Extras | undefined)[]): Extras {
  const out: Extras = {};
  for (const one of all) for (const k of GEAR_EXTRAS) if (one?.[k]) out[k] = tidy((out[k] ?? 0) + one[k]!);
  return out;
}

/** Fractions kept to two places, so that steps of 0.05 add up to what they should. */
const tidy = (n: number): number => Math.round(n * 100) / 100;

// ---------- traits ----------

/** A special bonus a piece of gear can have besides its numbers (Spring heels, Thorns). */
export type GearTrait =
  | "hover" | "sure_footed" | "long_jump" | "blink" | "swift" | "light_step"
  | "quick" | "lamp" | "clear_head"
  | "fireproof" | "thorns" | "ghostly"
  | "steady" | "trailblazer" | "fleet";
/** The traits a piece (or all a hero wears) has, each with its strength (1 for a trait with no number). */
export type Traits = Partial<Record<GearTrait, number>>;

/** What a blink through Phase Treads costs. */
export const BLINK_AP = 3;

export interface TraitDef {
  name: string;
  /** What it does, with the piece's own strength in it. Plain words for players. */
  blurb: (n: number) => string;
  /** The strength it is bought at, and the most further steps of it can take it to. Both 1 for a trait with no number. */
  min: number;
  max: number;
}

export const TRAITS: Record<GearTrait, TraitDef> = {
  hover: { name: "Hover", min: 1, max: 1, blurb: () => "Floats above the ground: nothing on it touches you but fire, and oil and slime don't slow you" },
  sure_footed: { name: "Sure-footed", min: 1, max: 1, blurb: () => "Never slip on ice, and oil and slime don't slow you" },
  long_jump: { name: "Spring heels", min: 1, max: 2, blurb: (n) => `Jump reaches ${n} ${n === 1 ? "hex" : "hexes"} farther and costs 1 AP less` },
  blink: { name: "Blink", min: 5, max: 7, blurb: (n) => `Jump can teleport you up to ${n} hexes for ${BLINK_AP} AP, past anything in the way` },
  swift: { name: "Swift", min: 1, max: 2, blurb: (n) => `Each AP of walking carries you ${n} ${n === 1 ? "hex" : "hexes"} farther` },
  light_step: { name: "Light step", min: 1, max: 1, blurb: () => "Walking away from an enemy draws no free attack" },
  quick: { name: "Quick off the mark", min: 1, max: 4, blurb: (n) => `+${n} to going first in a fight` },
  lamp: { name: "Lamp", min: 1, max: 1, blurb: () => "Lights the dark around you, like a lantern that never burns down" },
  clear_head: { name: "Clear head", min: 1, max: 1, blurb: () => "Can't be Stunned" },
  fireproof: { name: "Fireproof", min: 1, max: 1, blurb: () => "Can't be set Burning (fire on the ground still scorches as you cross)" },
  thorns: { name: "Thorns", min: 2, max: 4, blurb: (n) => `Enemies that hit you in melee take ${n} damage` },
  ghostly: { name: "Ghostly", min: 1, max: 2, blurb: (n) => (n === 1 ? "The first attack against you each fight misses" : `The first ${n} attacks against you each fight miss`) },
  steady: { name: "Steady", min: 1, max: 1, blurb: () => "Can't be knocked Prone" },
  trailblazer: { name: "Trailblazer", min: 1, max: 1, blurb: () => "Forest and hills cost no extra walking" },
  fleet: { name: "Fleet", min: 1, max: 2, blurb: (n) => `Can't be Slowed, and each turn starts with ${n} free ${n === 1 ? "hex" : "hexes"} of walking` },
};

export const GEAR_TRAITS = Object.keys(TRAITS) as GearTrait[];

// ---------- profiles ----------

/** One trait a piece can have: how likely it is to be bought, and how likely each further step of its strength is. */
export interface TraitOdds {
  trait: GearTrait;
  /** The chance it is bought, 0 to 1, if the budget can pay for it. */
  chance: number;
  /** Weighs each further step of its strength against the stats and extras (GEAR_TUNING.weight). Default: GEAR_TUNING.traitGrowth. */
  grow?: GearRank;
}

/** What a piece of gear can be made with. Set per weapon (gear.ts WEAPON_GEAR) and per base (gear.ts BASES). */
export interface GearProfile {
  /** How likely each stat is to be spent on. A stat left out is never. Absent: DEFAULT_STATS. */
  stats?: Partial<Record<StatKey, GearRank>>;
  /** How likely each extra is to be spent on. One left out is never. */
  extras?: Partial<Record<GearExtra, GearRank>>;
  /** The traits it can have. */
  traits?: readonly TraitOdds[];
  /** The classes it favours: a drop for a hero of one is that much likelier to be it (GEAR_TUNING.favoured). */
  favours?: readonly string[];
  /**
   * A group with a share of the drops of its own (GEAR_TUNING.groups): that share of the drops for a slot is one of
   * the group's pieces there, evenly, before the favoured ones are chosen from. A piece added to the group shares it.
   */
  group?: GearGroup;
}

/** Groups of pieces with a share of the drops of their own (GearProfile.group). */
export type GearGroup = "universal";

/** The stats of a piece whose profile sets none: all six alike. Stands in until each item has its own. */
export const DEFAULT_STATS: Readonly<Partial<Record<StatKey, GearRank>>> = { str: "medium", int_stat: "medium", vit: "medium", agi: "medium", dex: "medium", wis: "medium" };

// ---------- the numbers ----------

/**
 * Every number gear is made with. PLACEHOLDERS for now (a rating like the old stat points, ranks weighted 0 to 6,
 * everything costing 1), to be set.
 */
export const GEAR_TUNING = {
  /**
   * A piece's gear rating: its tier × `perTier` × (1 + its rarity's multiplier in `rarityMult`: common, uncommon,
   * rare, epic, legendary), rounded to the nearest whole number (a half up). At low tiers some rarities come out
   * the same.
   */
  rating: { perTier: 5, rarityMult: [0, 0.05, 0.1, 0.15, 0.2] },
  /** How much each rank weighs in a draw. */
  weight: { none: 0, very_low: 1, low: 2, medium: 3, high: 4, very_high: 5, extreme: 6 } as Record<GearRank, number>,
  /** What a point of each stat costs. */
  stats: { str: 1, int_stat: 1, vit: 1, agi: 1, dex: 1, wis: 1 } as Record<StatKey, number>,
  /** What each extra costs a step of, and how much a step adds. */
  extras: {
    defence: { cost: 1, step: 1 },
    to_hit: { cost: 1, step: 1 },
    saves: { cost: 1, step: 1 },
    damage: { cost: 1, step: 1 },
    healing: { cost: 1, step: 1 },
    max_hp: { cost: 1, step: 1 },
    initiative: { cost: 1, step: 1 },
    crit: { cost: 1, step: 0.05 },
    save_dc: { cost: 1, step: 1 },
  } as Record<GearExtra, { cost: number; step: number }>,
  /** What each trait costs to buy (at its `min`), and each further step of its strength. */
  traits: Object.fromEntries(GEAR_TRAITS.map((t) => [t, { cost: 1, stepCost: 1 }])) as Record<GearTrait, { cost: number; stepCost: number }>,
  /** How a trait's further steps weigh when its own odds don't say. */
  traitGrowth: "medium" as GearRank,
  /** Each group's share of the drops for a slot (GearProfile.group): the universal weapons, a fifth of the weapons found. */
  groups: { universal: 0.2 } as Record<GearGroup, number>,
  /** The chance a drop is one of the pieces that favour the hero it is for, when there are any (and any others). */
  favoured: 0.75,
};

/** The rating a piece of this rarity (its index, 0 for common) and tier has to spend (GEAR_TUNING.rating). */
export function gearRating(rarityIndex: number, tier: number): number {
  const r = GEAR_TUNING.rating;
  const mult = r.rarityMult[Math.min(Math.max(0, rarityIndex), r.rarityMult.length - 1)];
  return Math.round(tidy(Math.max(0, tier) * r.perTier * (1 + mult)));
}

// ---------- making a piece ----------

/** What a piece is made with: its stat points, extras and traits. */
export interface GearRoll {
  statBonus: Partial<Stats>;
  extras: Extras;
  traits: Traits;
}

/** Room for the error in adding fractions: a cost of 0.3 is paid out of 0.3 left. */
const EPS = 1e-9;

/**
 * Spend `rating` on what `profile` allows: its traits first, each on its own chance if the budget can pay for it, then
 * point by point on its stats, its extras and steps of the traits it got, each draw weighted by rank, until nothing
 * left can be paid for. `allTraits` buys every trait on its list, at its most, whatever the chance or the budget
 * (the dev toolbox's way of making a piece to try). `kept` are traits the piece has already, at their strength, paid
 * for out of the rating before anything else (gear.ts rerollItem: old gear keeps its traits); the rest of its list
 * is bought as for any piece, and kept ones can grow as bought ones do.
 */
export function spendRating(rng: Rng, profile: GearProfile, rating: number, allTraits = false, kept: Traits = {}): GearRoll {
  const t = GEAR_TUNING;
  const out: GearRoll = { statBonus: {}, extras: {}, traits: { ...kept } };
  let left = rating - ratingSpent({ statBonus: {}, traits: kept });
  for (const odds of profile.traits ?? []) {
    if (out.traits[odds.trait] !== undefined) continue;
    const def = TRAITS[odds.trait];
    if (allTraits) {
      out.traits[odds.trait] = def.max;
      continue;
    }
    const cost = t.traits[odds.trait].cost;
    if (cost <= left + EPS && rng.chance(odds.chance)) {
      out.traits[odds.trait] = def.min;
      left -= cost;
    }
  }
  const stats = profile.stats ?? DEFAULT_STATS;
  interface Buy { weight: number; cost: number; buy: () => void }
  for (;;) {
    const buys: Buy[] = [];
    const offer = (rank: GearRank | undefined, cost: number, buy: () => void) => {
      const weight = rank ? t.weight[rank] : 0;
      if (weight > 0 && cost > 0 && cost <= left + EPS) buys.push({ weight, cost, buy });
    };
    for (const [stat, rank] of Object.entries(stats) as [StatKey, GearRank][]) offer(rank, t.stats[stat], () => (out.statBonus[stat] = (out.statBonus[stat] ?? 0) + 1));
    for (const [extra, rank] of Object.entries(profile.extras ?? {}) as [GearExtra, GearRank][]) {
      const { cost, step } = t.extras[extra];
      offer(rank, cost, () => (out.extras[extra] = tidy((out.extras[extra] ?? 0) + step)));
    }
    for (const odds of profile.traits ?? []) {
      const n = out.traits[odds.trait];
      if (n !== undefined && n < TRAITS[odds.trait].max) offer(odds.grow ?? t.traitGrowth, t.traits[odds.trait].stepCost, () => (out.traits[odds.trait] = n + 1));
    }
    if (buys.length === 0) break;
    let r = rng.next() * buys.reduce((a, b) => a + b.weight, 0);
    const pick = buys.find((b) => (r -= b.weight) < 0) ?? buys[buys.length - 1];
    pick.buy();
    left -= pick.cost;
  }
  return out;
}

/** What a piece's stats, extras and traits cost to make (GEAR_TUNING), all told: what it is worth (gear.ts itemPrice). */
export function ratingSpent(item: { statBonus: Partial<Stats>; extras?: Extras; traits?: Traits }): number {
  const t = GEAR_TUNING;
  let n = 0;
  for (const [stat, v] of Object.entries(item.statBonus) as [StatKey, number][]) n += (v ?? 0) * t.stats[stat];
  for (const [extra, v] of Object.entries(item.extras ?? {}) as [GearExtra, number][]) n += (v / t.extras[extra].step) * t.extras[extra].cost;
  for (const [trait, v] of Object.entries(item.traits ?? {}) as [GearTrait, number][]) n += t.traits[trait].cost + Math.max(0, v - TRAITS[trait].min) * t.traits[trait].stepCost;
  return tidy(n);
}

/**
 * One of `candidates` for a drop for a hero of `classId`: first, each group among them (GearProfile.group) on its share
 * (GEAR_TUNING.groups), one of its pieces evenly; else, on GEAR_TUNING.favoured, one of the rest that favours the
 * class (when some do and some don't), or one of those that don't. Evenly within each.
 */
export function pickFavoured<T extends GearProfile>(rng: Rng, candidates: readonly T[], classId: string): T {
  const groups = [...new Set(candidates.flatMap((c) => (c.group ? [c.group] : [])))];
  if (groups.length > 0) {
    let r = rng.next();
    for (const g of groups) if ((r -= GEAR_TUNING.groups[g]) < 0) return rng.pick(candidates.filter((c) => c.group === g));
  }
  const rest = candidates.filter((c) => !c.group);
  const pool = rest.length > 0 ? rest : candidates;
  const fav = pool.filter((c) => c.favours?.includes(classId));
  const other = pool.filter((c) => !c.favours?.includes(classId));
  if (fav.length === 0 || other.length === 0) return rng.pick(pool);
  return rng.pick(rng.chance(GEAR_TUNING.favoured) ? fav : other);
}
