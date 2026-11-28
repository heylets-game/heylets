// What a piece of gear can be made with, and how it is made from that.
//
// Every weapon and every armor or trinket base has a profile (GearProfile): a rank for each stat and each extra
// (GEAR_RANKS: how likely the roll is to spend on it, never how much it may have), the traits it can have and how
// likely each is, the classes it favours, and for some a group with a share of the drops of its own (the universal
// weapons, which any class can use, are a fifth of the weapons found).
//
// A piece is made by spending two budgets on what its profile allows (gearBudget): its gear rating on its stats (from
// its rarity and tier), and one on its extras and traits (from its rarity alone). The second goes first: its traits,
// each on its own chance if it can pay for it, then point by point its extras and further strength of the traits it
// got, each draw weighted by rank, until nothing more can be paid for. What is left of it goes to the stats, spent
// point by point the same way. A piece's rarity sets how many kinds of extra and trait it can have (GEAR_TUNING.kinds).
//
// The numbers it is all made with are in one table, GEAR_TUNING.

import type { StatKey, Stats } from "@gantt-quest/core";
import type { EffectKind } from "./content";
import type { Rarity } from "./gear";
import type { Rng } from "./rng";

// ---------- ranks ----------

/** How likely a piece is to spend its rating on a stat, an extra or a trait's strength. "none": never. */
export const GEAR_RANKS = ["none", "very_low", "low", "medium", "high", "very_high", "extreme"] as const;
export type GearRank = (typeof GEAR_RANKS)[number];

// ---------- extras ----------

/** Numbers a piece can add to besides the six stats: each one of the numbers the stats add to in a fight, directly. */
export const GEAR_EXTRAS = ["defence", "to_hit", "saves", "damage", "healing", "max_hp", "initiative", "crit", "save_dc", "throw_range", "shove"] as const;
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
  throw_range: "throw range",
  shove: "Shove distance",
};

/** An extra as it reads on a piece: "+2 Defence", "+0.1 critical hit multiplier". */
export const extraText = (extra: GearExtra, n: number): string => `${n < 0 ? "-" : "+"}${Math.abs(n)} ${EXTRA_LABEL[extra]}`;

/** Extras added up, each held to its cap (GEAR_TUNING.extras): however many pieces add to one, it never goes past that. */
export function sumExtras(...all: (Extras | undefined)[]): Extras {
  const out: Extras = {};
  for (const one of all) for (const k of GEAR_EXTRAS) if (one?.[k]) out[k] = capped(k, tidy((out[k] ?? 0) + one[k]!));
  return out;
}

/** An extra held to its cap, if it has one (GEAR_TUNING.extras). */
const capped = (extra: GearExtra, n: number): number => Math.min(n, GEAR_TUNING.extras[extra].cap ?? Infinity);

/** Fractions kept to two places, so that steps of 0.05 add up to what they should. */
const tidy = (n: number): number => Math.round(n * 100) / 100;

// ---------- traits ----------

/** A special bonus a piece of gear can have besides its numbers (Spring heels, Thorns). */
export type GearTrait =
  | "hover" | "sure_footed" | "long_jump" | "blink" | "swift" | "light_step"
  | "lamp" | "clear_head"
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
  /** Conditions its wearer saves against with advantage, the trait's name given as why (zone/engine.ts saveRoll). */
  advantageAgainst?: readonly EffectKind[];
}

export const TRAITS: Record<GearTrait, TraitDef> = {
  hover: { name: "Hover", min: 1, max: 1, blurb: () => "Floats above the ground: nothing on it touches you but fire, and oil and slime don't slow you" },
  sure_footed: { name: "Sure-footed", min: 1, max: 1, blurb: () => "Never slip on ice, and oil and slime don't slow you" },
  long_jump: { name: "Spring heels", min: 1, max: 3, blurb: (n) => `Jump reaches ${n} ${n === 1 ? "hex" : "hexes"} farther and costs 1 AP less` },
  blink: { name: "Blink", min: 5, max: 7, blurb: (n) => `Jump can teleport you up to ${n} hexes for ${BLINK_AP} AP, past anything in the way` },
  swift: { name: "Swift", min: 1, max: 3, blurb: (n) => `Each AP of walking carries you ${n} ${n === 1 ? "hex" : "hexes"} farther` },
  light_step: { name: "Light step", min: 1, max: 1, blurb: () => "Walking away from an enemy draws no free attack" },
  lamp: { name: "Lamp", min: 1, max: 1, blurb: () => "Lights the dark around you, like a lantern that never burns down" },
  clear_head: { name: "Clear head", min: 1, max: 1, advantageAgainst: ["stunned", "reeling"], blurb: () => "Advantage on saves against being Stunned or Reeling" },
  fireproof: { name: "Fireproof", min: 1, max: 1, blurb: () => "Can't be set Burning (fire on the ground still scorches as you cross)" },
  thorns: { name: "Thorns", min: 2, max: 4, blurb: (n) => `Enemies that hit you in melee take ${n} damage` },
  ghostly: { name: "Ghostly", min: 1, max: 2, blurb: (n) => (n === 1 ? "The first attack against you each fight misses" : `The first ${n} attacks against you each fight miss`) },
  steady: { name: "Steady", min: 1, max: 1, blurb: () => "Can't be knocked Prone" },
  trailblazer: { name: "Trailblazer", min: 1, max: 1, blurb: () => "Thick undergrowth costs no extra walking" },
  fleet: { name: "Freedom of Movement", min: 1, max: 2, blurb: (n) => `Can't be Slowed, and each turn starts with ${n} free ${n === 1 ? "hex" : "hexes"} of walking` },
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
  /** What a piece has to spend on its extras and traits, for each step of rarity: common 1×, uncommon 2×… legendary 5× (gearBudget). */
  extraBudget: 5,
  /** How much each rank weighs in a draw. */
  weight: { none: 0, very_low: 1, low: 2, medium: 3, high: 4, very_high: 5, extreme: 6 } as Record<GearRank, number>,
  /** What a point of each stat costs. */
  stats: { str: 1, int_stat: 1, vit: 1, agi: 1, dex: 1, wis: 1 } as Record<StatKey, number>,
  /**
   * What each extra costs a step of, and how much a step adds; and for some, the most it can come to (`cap`), on one
   * piece and on everything a hero wears together.
   */
  extras: {
    defence: { cost: 3, step: 1, cap: 4 },
    to_hit: { cost: 3, step: 1, cap: 4 },
    saves: { cost: 3, step: 1, cap: 4 },
    damage: { cost: 1, step: 1 },
    healing: { cost: 2, step: 1 },
    max_hp: { cost: 1, step: 2 },
    initiative: { cost: 3, step: 1 },
    crit: { cost: 3, step: 0.01 },
    save_dc: { cost: 3, step: 1, cap: 4 },
    throw_range: { cost: 3, step: 1, cap: 3 },
    shove: { cost: 3, step: 1, cap: 2 },
  } as Record<GearExtra, { cost: number; step: number; cap?: number }>,
  /**
   * Each trait: what it costs to buy (at its `min`) and each further step of its strength; the least rarity a piece
   * must be to have it at all (`rarity`, never common: a common piece has no traits), and for a strength above its
   * `min`, the least rarity for each step in turn (`stepRarity`; a step it doesn't name needs what the one before did).
   */
  traits: {
    long_jump: { cost: 10, stepCost: 5, rarity: "uncommon" },
    blink: { cost: 15, stepCost: 5, rarity: "rare" },
    swift: { cost: 15, stepCost: 7, rarity: "uncommon", stepRarity: ["rare", "epic"] },
    thorns: { cost: 7, stepCost: 3, rarity: "uncommon" },
    ghostly: { cost: 20, stepCost: 10, rarity: "epic", stepRarity: ["legendary"] },
    fleet: { cost: 25, stepCost: 15, rarity: "epic" },
    trailblazer: { cost: 5, stepCost: 0, rarity: "uncommon" },
    hover: { cost: 15, stepCost: 0, rarity: "epic" },
    sure_footed: { cost: 12, stepCost: 0, rarity: "epic" },
    light_step: { cost: 20, stepCost: 0, rarity: "legendary" },
    lamp: { cost: 10, stepCost: 0, rarity: "rare" },
    clear_head: { cost: 15, stepCost: 0, rarity: "epic" },
    fireproof: { cost: 15, stepCost: 0, rarity: "rare" },
    steady: { cost: 12, stepCost: 0, rarity: "rare" },
  } as Record<GearTrait, TraitTuning>,
  /**
   * How many different extras and traits a piece of each rarity can have, at most (each extra at as many steps as it
   * is bought, each trait at whatever strength it grows to). What a piece is made again with (spendRating `kept`) it
   * keeps even past these; only no more are added.
   */
  kinds: {
    common: { extras: 1, traits: 0 },
    uncommon: { extras: 2, traits: 1 },
    rare: { extras: 2, traits: 1 },
    epic: { extras: 3, traits: 2 },
    legendary: { extras: 3, traits: 3 },
  } as Record<Rarity, { extras: number; traits: number }>,
  /** How a trait's further steps weigh when its own odds don't say. */
  traitGrowth: "medium" as GearRank,
  /** Each group's share of the drops for a slot (GearProfile.group): the universal weapons, a fifth of the weapons found. */
  groups: { universal: 0.2 } as Record<GearGroup, number>,
  /** The chance a drop is one of the pieces that favour the hero it is for, when there are any (and any others). */
  favoured: 0.75,
};

/** What a trait costs and which rarities can have it (GEAR_TUNING.traits). */
export interface TraitTuning {
  cost: number;
  stepCost: number;
  rarity: Exclude<Rarity, "common">;
  stepRarity?: readonly Rarity[];
}

/** The rarities in order, for comparing (gear.ts RARITIES, which this can't import without a loop). */
const RARITY_RANK: Record<Rarity, number> = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };

/** The least rarity a piece must be to have `trait` at strength `n` (GEAR_TUNING.traits). */
export function traitFloor(trait: GearTrait, n: number): Rarity {
  const tune = GEAR_TUNING.traits[trait];
  let floor: Rarity = tune.rarity;
  for (let step = 1; step <= n - TRAITS[trait].min; step++) floor = tune.stepRarity?.[step - 1] ?? floor;
  return floor;
}

/** The strongest `trait` can be on a piece of `rarity`: 0 if it can't be had there at all. */
export function traitCeiling(trait: GearTrait, rarity: Rarity): number {
  const def = TRAITS[trait];
  let n = 0;
  for (let k = def.min; k <= def.max; k++) if (RARITY_RANK[traitFloor(trait, k)] <= RARITY_RANK[rarity]) n = k;
  return n;
}

/** The rating a piece of this rarity (its index, 0 for common) and tier has to spend on its stats (GEAR_TUNING.rating). */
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

/** What a piece has already and keeps when it is made again (spendRating `kept`). */
export type KeptGear = Partial<Pick<GearRoll, "traits" | "extras">>;

/** What a piece has to spend: on its stats, and on its extras and traits (gearBudget). */
export interface GearBudget {
  stats: number;
  extras: number;
}

/**
 * What a piece of this rarity (its index, 0 for common) and tier has to spend: its gear rating on its stats
 * (gearRating), and GEAR_TUNING.extraBudget for each step of rarity on its extras and traits.
 */
export function gearBudget(rarityIndex: number, tier: number): GearBudget {
  return { stats: gearRating(rarityIndex, tier), extras: GEAR_TUNING.extraBudget * (Math.max(0, rarityIndex) + 1) };
}

/**
 * Spend `budget` on what `profile` allows a piece of `rarity`. Its extras and traits budget first: its traits, each on
 * its own chance if that can pay for it and the rarity is high enough (traitFloor), then point by point on its extras
 * and steps of the traits it got (as far as the rarity allows, traitCeiling), each draw weighted by rank, until nothing
 * left can be paid for. What it could not spend goes to the stats, and the stats budget with it is spent point by point
 * on the stats the same way. No more kinds of extra or trait than the rarity allows (GEAR_TUNING.kinds).
 * `allTraits` buys every trait on its list the rarity allows, at the most it allows, whatever the chance or the budget
 * (the dev toolbox's way of making a piece to try). `kept` is what the piece has already, at its strength, paid for
 * before anything else, out of the extras budget and then the stats' (reroll.ts: old gear keeps its traits, and what a
 * trait turned into); the rest of its list is bought as for any piece, and a kept trait can grow as a bought one does.
 */
export function spendRating(rng: Rng, profile: GearProfile, budget: GearBudget, rarity: Rarity, opts: { allTraits?: boolean; kept?: KeptGear } = {}): GearRoll {
  const t = GEAR_TUNING;
  const kept = opts.kept ?? {};
  const out: GearRoll = { statBonus: {}, extras: { ...kept.extras }, traits: { ...kept.traits } };
  let left = budget.extras - ratingSpent({ statBonus: {}, ...kept });
  const most = t.kinds[rarity];
  const count = (on: object) => Object.keys(on).length;
  for (const odds of profile.traits ?? []) {
    if (out.traits[odds.trait] !== undefined) continue;
    if (count(out.traits) >= most.traits) break;
    const top = traitCeiling(odds.trait, rarity);
    if (top === 0) continue;
    if (opts.allTraits) {
      out.traits[odds.trait] = top;
      continue;
    }
    const cost = t.traits[odds.trait].cost;
    if (cost <= left + EPS && rng.chance(odds.chance)) {
      out.traits[odds.trait] = TRAITS[odds.trait].min;
      left -= cost;
    }
  }
  interface Buy { weight: number; cost: number; buy: () => void }
  /** Draw from what `offers` puts up, weighted by rank, until nothing it puts up can be paid for out of `left`. */
  const spend = (offers: (offer: (rank: GearRank | undefined, cost: number, buy: () => void) => void) => void) => {
    for (;;) {
      const buys: Buy[] = [];
      offers((rank, cost, buy) => {
        const weight = rank ? t.weight[rank] : 0;
        if (weight > 0 && cost > 0 && cost <= left + EPS) buys.push({ weight, cost, buy });
      });
      if (buys.length === 0) return;
      let r = rng.next() * buys.reduce((a, b) => a + b.weight, 0);
      const pick = buys.find((b) => (r -= b.weight) < 0) ?? buys[buys.length - 1];
      pick.buy();
      left -= pick.cost;
    }
  };
  spend((offer) => {
    for (const [extra, rank] of Object.entries(profile.extras ?? {}) as [GearExtra, GearRank][]) {
      const { cost, step, cap } = t.extras[extra];
      if (cap !== undefined && (out.extras[extra] ?? 0) + step > cap + EPS) continue;
      if (out.extras[extra] === undefined && count(out.extras) >= most.extras) continue;
      offer(rank, cost, () => (out.extras[extra] = tidy((out.extras[extra] ?? 0) + step)));
    }
    for (const odds of profile.traits ?? []) {
      const n = out.traits[odds.trait];
      if (n !== undefined && n < traitCeiling(odds.trait, rarity)) offer(odds.grow ?? t.traitGrowth, t.traits[odds.trait].stepCost, () => (out.traits[odds.trait] = n + 1));
    }
  });
  // What the extras could not use (or, below 0, what what was kept cost past it) goes to the stats.
  left += budget.stats;
  const stats = profile.stats ?? DEFAULT_STATS;
  spend((offer) => {
    for (const [stat, rank] of Object.entries(stats) as [StatKey, GearRank][]) offer(rank, t.stats[stat], () => (out.statBonus[stat] = (out.statBonus[stat] ?? 0) + 1));
  });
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
