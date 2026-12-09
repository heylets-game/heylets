// What a piece of gear can be made with, and how it is made from that.
//
// Every weapon and every armor or trinket base has a profile (GearProfile): a rank for each stat (GEAR_RANKS: how
// likely the roll is to spend on it, never how much it may have), the traits it can have at each rarity, its type
// bonus, the classes it favours, and for some a group with a share of the drops of its own (the universal weapons,
// which any class can use, are a fifth of the weapons found). An off-hand piece has an off-hand passive, and a
// two-handed weapon a two-handed passive (gear.ts).
//
// A piece is made by spending its gear rating (from its rarity and tier) point by point on its stats, each draw
// weighted by rank. Every piece above common has one trait, drawn evenly from its profile's pool for its rarity, at
// the strength that rarity gives it (TRAIT_STRENGTH). Its type bonus is not rolled: it is the same on every piece of
// its kind and rarity, so it is read from the profile (typeBonusOf), never kept on the piece.
//
// The numbers it is all made with are in one table, GEAR_TUNING.

import type { StatKey, Stats } from "@gantt-quest/core";
import type { EffectKind } from "./content";
import type { Rarity } from "./gear";
import type { Rng } from "./rng";

// ---------- ranks ----------

/** How likely a piece is to spend its rating on a stat. "none": never. */
export const GEAR_RANKS = ["none", "very_low", "low", "medium", "high", "very_high", "extreme"] as const;
export type GearRank = (typeof GEAR_RANKS)[number];

// ---------- type bonuses ----------

/**
 * Numbers a piece's type bonus can add to besides the six stats: each one of the numbers the stats add to in a fight,
 * directly. What everything a hero wears adds to them, all told, is their `extras` (HeroSheet, Unit).
 */
export const GEAR_EXTRAS = ["defence", "to_hit", "saves", "healing", "max_hp", "initiative", "crit", "save_dc", "throw_range", "shove"] as const;
export type GearExtra = (typeof GEAR_EXTRAS)[number];
/** What a piece's type bonus (or all a hero wears) adds to each of GEAR_EXTRAS. */
export type Extras = Partial<Record<GearExtra, number>>;

/** How each reads on a piece, after its number ("+2 Defence"). */
export const EXTRA_LABEL: Record<GearExtra, string> = {
  defence: "Defence",
  to_hit: "to hit",
  saves: "to saves",
  healing: "healing",
  max_hp: "max HP",
  initiative: "Initiative",
  crit: "critical hit multiplier",
  save_dc: "to the saves your abilities ask for",
  throw_range: "throw range",
  shove: "Shove distance",
};

/** One as it reads on a piece: "+2 Defence", "+0.1 critical hit multiplier". */
export const extraText = (extra: GearExtra, n: number): string => `${n < 0 ? "-" : "+"}${Math.abs(n)} ${EXTRA_LABEL[extra]}`;

/** Added up over everything worn, with no cap on any of them. */
export function sumExtras(...all: (Extras | undefined)[]): Extras {
  const out: Extras = {};
  for (const one of all) for (const k of GEAR_EXTRAS) if (one?.[k]) out[k] = tidy((out[k] ?? 0) + one[k]!);
  return out;
}

/** Fractions kept to two places, so that steps of 0.05 add up to what they should. */
const tidy = (n: number): number => Math.round(n * 100) / 100;

/**
 * A piece's type bonus as its profile sets it: for each number, either one amount at every rarity, or one for each
 * rarity in turn (common, uncommon, rare, epic, legendary).
 */
export type TypeBonus = Partial<Record<GearExtra, number | readonly [number, number, number, number, number]>>;

/** The rarities in order, for comparing and for reading a TypeBonus (gear.ts RARITIES, which this can't import without a loop). */
const RARITY_RANK: Record<Rarity, number> = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };

/** What a type bonus comes to on a piece of `rarity`: only the numbers it adds to. */
export function typeBonusAt(bonus: TypeBonus | undefined, rarity: Rarity): Extras {
  const out: Extras = {};
  for (const [k, v] of Object.entries(bonus ?? {}) as [GearExtra, number | readonly number[]][]) {
    const n = typeof v === "number" ? v : v[RARITY_RANK[rarity]];
    if (n) out[k] = n;
  }
  return out;
}

// ---------- traits ----------

/** A special bonus a piece of gear can have besides its numbers (Spring heels, Thorns). */
export type GearTrait =
  | "hover" | "sure_footed" | "long_jump" | "blink" | "swift" | "light_step"
  | "lamp" | "clear_head"
  | "fireproof" | "thorns" | "ghostly"
  | "steady" | "trailblazer" | "fleet"
  | "healer" | "far_range" | "wary" | "first_strike" | "resolute";
/** The traits a piece (or all a hero wears) has, each with its strength (1 for a trait with no number). */
export type Traits = Partial<Record<GearTrait, number>>;

/** What a blink through Phase Treads costs. */
export const BLINK_AP = 3;

export interface TraitDef {
  name: string;
  /** What it does, with the piece's own strength in it. Plain words for players. */
  blurb: (n: number) => string;
  /** The strength it comes at on the least rare piece that has it, and the most it can be. Both 1 for a trait with no number. */
  min: number;
  max: number;
  /** Conditions its wearer saves against with advantage, the trait's name given as why (zone/engine.ts saveRoll). */
  advantageAgainst?: readonly EffectKind[];
  /**
   * The first roll of a kind its wearer makes, or has made against them, `per` round or `per` of their own turns, is
   * better for them (zone/engine.ts firstRollTraits): their first `attack` and their first `save` with advantage, the
   * first attack `attacked` at them with disadvantage. Only in a fight.
   */
  firstRoll?: { roll: FirstRoll; per: "round" | "turn" };
  /**
   * What its strength adds to: `range`, hexes onto every ability aimed at a target or a hex some way off, as Long Shot
   * does (zone/abilityscale.ts reachHeld); `healing_pct`, a percentage onto every heal its wearer gives (zone/engine.ts heal).
   */
  adds?: "range" | "healing_pct";
  /** The least rare piece it can come on. Absent: any above common. A pool that names it for a rarer piece is passed over (rollTrait). */
  from?: TraitRarity;
  /**
   * Its strength is its tier-1 amount, and grows with the tier of the piece it is on, as heroes' abilities do
   * (TRAIT_TIER_GROWTH, traitAt): for a trait whose number is damage, so it keeps up with what it is set against.
   */
  growsWithTier?: boolean;
}

/** The rolls a trait can make the first of better (TraitDef `firstRoll`). */
export type FirstRoll = "attack" | "attacked" | "save";

export const TRAITS: Record<GearTrait, TraitDef> = {
  hover: { name: "Hover", min: 1, max: 1, blurb: () => "Floats above the ground: nothing on it touches you but fire, and oil and slime don't slow you" },
  sure_footed: { name: "Sure-footed", min: 1, max: 1, blurb: () => "Never slip on ice, and oil and slime don't slow you" },
  long_jump: { name: "Spring heels", min: 1, max: 4, blurb: (n) => `Jump reaches ${n} ${n === 1 ? "hex" : "hexes"} farther and costs 1 AP less` },
  blink: { name: "Blink", min: 5, max: 5, from: "legendary", blurb: (n) => `Jump can teleport you up to ${n} hexes for ${BLINK_AP} AP, past anything in the way` },
  swift: { name: "Swift", min: 1, max: 3, from: "rare", blurb: (n) => `Each AP of walking carries you ${n} ${n === 1 ? "hex" : "hexes"} farther` },
  light_step: { name: "Light step", min: 1, max: 1, blurb: () => "Walking away from an enemy draws no free attack" },
  lamp: { name: "Lamp", min: 1, max: 1, blurb: () => "Lights the dark around you, like a lantern that never burns down" },
  clear_head: { name: "Clear head", min: 1, max: 1, advantageAgainst: ["stunned", "reeling"], blurb: () => "Advantage on saves against being Stunned or Reeling" },
  fireproof: { name: "Fireproof", min: 1, max: 1, blurb: () => "Can't be set Burning (fire on the ground still scorches as you cross)" },
  thorns: { name: "Thorns", min: 2, max: 4, from: "rare", growsWithTier: true, blurb: (n) => `Enemies that hit you in melee take about ${Math.round(n * 10) / 10} damage` },
  ghostly: { name: "Ghostly", min: 1, max: 2, blurb: (n) => (n === 1 ? "The first attack against you each fight misses" : `The first ${n} attacks against you each fight miss`) },
  steady: { name: "Steady", min: 1, max: 1, blurb: () => "Can't be knocked Prone" },
  trailblazer: { name: "Trailblazer", min: 1, max: 1, blurb: () => "Thick undergrowth costs no extra walking" },
  fleet: { name: "Freedom of Movement", min: 1, max: 1, from: "legendary", blurb: (n) => `Can't be Slowed, and each turn starts with ${n} free ${n === 1 ? "hex" : "hexes"} of walking` },
  healer: { name: "Healer", min: 15, max: 30, from: "uncommon", adds: "healing_pct", blurb: (n) => `Your heals do ${n}% more` },
  far_range: { name: "Far range", min: 1, max: 3, from: "rare", adds: "range", blurb: (n) => `What you aim at a target or a hex some way off reaches ${n} ${n === 1 ? "hex" : "hexes"} further` },
  wary: { name: "Wary", min: 1, max: 1, from: "uncommon", firstRoll: { roll: "attacked", per: "round" }, blurb: () => "The first attack against you each round has disadvantage" },
  first_strike: { name: "First strike", min: 1, max: 1, from: "epic", firstRoll: { roll: "attack", per: "turn" }, blurb: () => "Your first attack on each of your turns has advantage" },
  resolute: { name: "Resolute", min: 1, max: 1, from: "uncommon", firstRoll: { roll: "save", per: "round" }, blurb: () => "Your first save each round has advantage" },
};

export const GEAR_TRAITS = Object.keys(TRAITS) as GearTrait[];

/**
 * How strong a trait is on a piece of each rarity, where that is more than its `min`: a rarity not named has the
 * strength of the one below it. Never past its `max`.
 */
export const TRAIT_STRENGTH: Partial<Record<GearTrait, Partial<Record<Rarity, number>>>> = {
  long_jump: { rare: 2, epic: 3, legendary: 4 },
  swift: { epic: 2, legendary: 3 },
  thorns: { epic: 3, legendary: 4 },
  ghostly: { legendary: 2 },
  healer: { rare: 20, epic: 25, legendary: 30 },
  far_range: { epic: 2, legendary: 3 },
};

/**
 * What a trait that grows with tier (TraitDef `growsWithTier`) gains for every tier of its piece past the first, as a
 * share of its tier-1 strength. Set to how fast heroes' basic attacks grow a tier in gear of their tier: measured on
 * 2026-12-02 over the eight classes in common gear, 0.23 to 0.24 of their tier-1 damage a tier from tier 5 to 60.
 */
export const TRAIT_TIER_GROWTH = 0.24;

/** What a trait of `strength` (its tier-1 amount) comes to on a piece of `tier`: grown if it grows with tier (TRAIT_TIER_GROWTH), as it is if not. */
export function traitAt(trait: GearTrait, strength: number, tier: number): number {
  if (!TRAITS[trait].growsWithTier) return strength;
  return Math.round(strength * (1 + TRAIT_TIER_GROWTH * (Math.max(1, Math.floor(tier)) - 1)) * 100) / 100;
}

/** How strong `trait` is on a piece of `rarity` (TRAIT_STRENGTH), at tier 1 (traitAt grows it with the piece's tier). */
export function traitStrength(trait: GearTrait, rarity: Rarity): number {
  const def = TRAITS[trait];
  let n = def.min;
  for (const [r, v] of Object.entries(TRAIT_STRENGTH[trait] ?? {}) as [Rarity, number][]) if (RARITY_RANK[r] <= RARITY_RANK[rarity]) n = Math.max(n, v);
  return Math.min(n, def.max);
}

/** The rarities that can have a trait: all but common, which never has one. */
export type TraitRarity = Exclude<Rarity, "common">;

/** A trait pool for every rarity from `from` up: `traitsFrom("rare", ["lamp"])`. */
export function traitsFrom(from: TraitRarity, pool: readonly GearTrait[]): Partial<Record<TraitRarity, readonly GearTrait[]>> {
  const all: TraitRarity[] = ["uncommon", "rare", "epic", "legendary"];
  return Object.fromEntries(all.filter((r) => RARITY_RANK[r] >= RARITY_RANK[from]).map((r) => [r, pool]));
}

// ---------- profiles ----------

/** What a piece of gear can be made with. Set per weapon (gear.ts WEAPON_GEAR) and per base (gear.ts BASES). */
export interface GearProfile {
  /** How likely each stat is to be spent on. A stat left out is never. Absent: its shape's, or DEFAULT_STATS. */
  stats?: Partial<Record<StatKey, GearRank>>;
  /** The stat mix it is made in (GEAR_SHAPES), in place of `stats`: also what it favours, unless `favours` is given (shaped). */
  shape?: GearShape;
  /** What every piece of it adds besides its stats, by rarity (typeBonusAt). Absent: nothing. */
  typeBonus?: TypeBonus;
  /** The traits a piece of each rarity can have, one drawn evenly. A rarity not named, or an empty pool, has none. */
  traits?: Partial<Record<TraitRarity, readonly GearTrait[]>>;
  /**
   * Its own trait, the one it is named for (the Springheel Boots' Spring heels): every piece of it above common has
   * it, in place of a draw from `traits`. Its least rarity (`min` on the base) is never below the trait's `from`.
   */
  trait?: GearTrait;
  /** The classes it favours: a drop for a hero of one is that much likelier to be it (GEAR_TUNING.favoured). */
  favours?: readonly string[];
  /**
   * A group with a share of the drops of its own (GEAR_TUNING.groups): that share of the drops for a slot is one of
   * the group's pieces there, evenly, before the favoured ones are chosen from. A piece added to the group shares it.
   */
  group?: GearGroup;
}

// ---------- shapes ----------

/**
 * The stat mixes armor and trinkets are made in, each a lead stat, a second and a little of a third. "Led": very high,
 * high, low (about 62 / 31 / 8 of a piece's points); "even": high, high, low (44 / 44 / 11). A base names its shape
 * (GearProfile.shape) in place of ranks of its own, and the classes it favours are the ones the shape is built for
 * (CLASS_BUILDS, fitsBuild), so a new base needs only a shape to drop for the right heroes.
 *
 * The set is the fewest that give every class at least three pieces in every slot that fit its build: each slot has a
 * base in each, but for the Sage's pair (Wisdom-led or Intelligence-led) and the Rogue's (Dexterity-led or
 * Agility-led), of which a slot needs one. The Rogue holds no off-hand piece (its weapons are all two-handed), so the
 * off hand has neither of its own two.
 */
export const GEAR_SHAPES = {
  /** Paladin, Warden. */
  str_vit: { str: "very_high", vit: "high", wis: "low" },
  /** Paladin, Warden. */
  vit_str: { vit: "very_high", str: "high", agi: "low" },
  /** Paladin, Warden. */
  str_vit_even: { str: "high", vit: "high", wis: "low" },
  /** Paladin, Druid, Sage. */
  wis_vit: { wis: "very_high", vit: "high", str: "low" },
  /** Paladin, Druid. */
  vit_wis: { vit: "very_high", wis: "high", agi: "low" },
  /** Druid. */
  wis_agi: { wis: "very_high", agi: "high", vit: "low" },
  /** Sage. */
  wis_int: { wis: "very_high", int_stat: "high", vit: "low" },
  /** Sage. */
  int_wis: { int_stat: "very_high", wis: "high", vit: "low" },
  /** Mage, Warlock. */
  int_dex: { int_stat: "very_high", dex: "high", vit: "low" },
  /** Mage, Warlock, Rogue. */
  dex_int: { dex: "very_high", int_stat: "high", agi: "low" },
  /** Mage, Warlock, Bard, Sage. */
  int_vit: { int_stat: "very_high", vit: "high", agi: "low" },
  /** Bard. */
  int_agi: { int_stat: "very_high", agi: "high", vit: "low" },
  /** Bard, Rogue. */
  agi_int: { agi: "very_high", int_stat: "high", dex: "low" },
  /** Rogue. */
  dex_agi: { dex: "very_high", agi: "high", vit: "low" },
  /** Rogue. */
  agi_dex: { agi: "very_high", dex: "high", int_stat: "low" },
} as const satisfies Record<string, Partial<Record<StatKey, GearRank>>>;
export type GearShape = keyof typeof GEAR_SHAPES;

/**
 * What each class builds on, by class id: `leads`, the stats a piece of theirs may have most of; `uses`, every stat
 * their abilities grow with (abilityscale.ts abilityStats), the leads among them. Vitality is good for everyone
 * (BUILD_FIT.always).
 */
export const CLASS_BUILDS: Record<string, { leads: readonly StatKey[]; uses: readonly StatKey[] }> = {
  qa_paladin: { leads: ["str", "wis", "vit"], uses: ["str", "wis", "vit"] },
  devops_mage: { leads: ["int_stat", "dex"], uses: ["int_stat", "dex"] },
  refactor_rogue: { leads: ["dex", "agi"], uses: ["dex", "agi", "int_stat"] },
  backend_druid: { leads: ["wis", "vit"], uses: ["wis", "vit", "agi"] },
  frontend_bard: { leads: ["int_stat", "agi"], uses: ["int_stat", "agi"] },
  staff_sage: { leads: ["wis", "int_stat"], uses: ["wis", "int_stat"] },
  sre_warden: { leads: ["str", "vit"], uses: ["str", "vit"] },
  data_warlock: { leads: ["int_stat", "dex"], uses: ["int_stat", "dex"] },
};

/** When a piece fits a class's build (fitsBuild): `share` of its points, all told, on what the class uses or on `always`. */
export const BUILD_FIT = { share: 0.85, always: ["vit"] as readonly StatKey[] };

/** The share of a piece's points each stat comes to, as many pieces made from these ranks would average out (GEAR_TUNING.weight). */
export function expectedSplit(stats: Partial<Record<StatKey, GearRank>>): Partial<Record<StatKey, number>> {
  const entries = Object.entries(stats) as [StatKey, GearRank][];
  const total = entries.reduce((n, [, r]) => n + GEAR_TUNING.weight[r], 0);
  return total > 0 ? Object.fromEntries(entries.map(([k, r]) => [k, GEAR_TUNING.weight[r] / total])) : {};
}

/**
 * Whether pieces made from these ranks fit a class's build (CLASS_BUILDS): the stat they have most of is one the class
 * leads with, and BUILD_FIT.share of their points are on what it uses or on Vitality.
 */
export function fitsBuild(stats: Partial<Record<StatKey, GearRank>>, classId: string): boolean {
  const build = CLASS_BUILDS[classId];
  const split = expectedSplit(stats);
  const keys = Object.keys(split) as StatKey[];
  if (!build || keys.length === 0) return false;
  const top = keys.reduce((a, k) => (split[k]! > split[a]! ? k : a));
  const on = keys.filter((k) => build.uses.includes(k) || BUILD_FIT.always.includes(k)).reduce((n, k) => n + split[k]!, 0);
  return build.leads.includes(top) && on >= BUILD_FIT.share - 1e-9;
}

/** The ranks a profile makes pieces with: its own, its shape's (GEAR_SHAPES), or DEFAULT_STATS. */
export const profileStats = (profile: GearProfile): Partial<Record<StatKey, GearRank>> => profile.stats ?? (profile.shape ? GEAR_SHAPES[profile.shape] : DEFAULT_STATS);

/** A profile with its shape worked out: its ranks, and (unless it names its own) the classes whose build they fit. */
export function shaped<T extends GearProfile>(profile: T): T {
  if (!profile.shape) return profile;
  const stats = profileStats(profile);
  return { ...profile, stats, favours: profile.favours ?? Object.keys(CLASS_BUILDS).filter((c) => fitsBuild(stats, c)) };
}

/** Groups of pieces with a share of the drops of their own (GearProfile.group). */
export type GearGroup = "universal";

/** The stats of a piece whose profile sets none: all six alike. Stands in until each item has its own. */
export const DEFAULT_STATS: Readonly<Partial<Record<StatKey, GearRank>>> = { str: "medium", int_stat: "medium", vit: "medium", agi: "medium", dex: "medium", wis: "medium" };

// ---------- the numbers ----------

/** Every number gear is made with. PLACEHOLDERS for now, to be set. */
export const GEAR_TUNING = {
  /**
   * A piece's gear rating, what it spends on its stats: its tier × `perTier` × (1 + its rarity's multiplier in
   * `rarityMult`: common, uncommon, rare, epic, legendary), rounded to the nearest whole number (a half up). At low
   * tiers some rarities come out the same.
   */
  rating: { perTier: 5, rarityMult: [0, 0.05, 0.1, 0.15, 0.2] },
  /** How much each rank weighs in a draw. */
  weight: { none: 0, very_low: 2, low: 4, medium: 8, high: 16, very_high: 32, extreme: 64 } as Record<GearRank, number>,
  /** What a point of each stat costs. */
  stats: { str: 1, int_stat: 1, vit: 1, agi: 1, dex: 1, wis: 1 } as Record<StatKey, number>,
  /** Each group's share of the drops for a slot (GearProfile.group): the universal weapons, a fifth of the weapons found. */
  groups: { universal: 0.2 } as Record<GearGroup, number>,
  /** The chance a drop is one of the pieces that favour the hero it is for, when there are any (and any others). */
  favoured: 0.75,
};

/** The rating a piece of this rarity (its index, 0 for common) and tier has to spend on its stats (GEAR_TUNING.rating). */
export function gearRating(rarityIndex: number, tier: number): number {
  const r = GEAR_TUNING.rating;
  const mult = r.rarityMult[Math.min(Math.max(0, rarityIndex), r.rarityMult.length - 1)];
  return Math.round(tidy(Math.max(0, tier) * r.perTier * (1 + mult)));
}

// ---------- making a piece ----------

/** What a piece is made with: its stat points and its trait. */
export interface GearRoll {
  statBonus: Partial<Stats>;
  traits: Traits;
}

/** Room for the error in adding fractions: a cost of 0.3 is paid out of 0.3 left. */
const EPS = 1e-9;

/**
 * The trait a piece of `rarity` made from `profile` has, at the strength the rarity gives it (traitStrength): the
 * profile's own trait (GearProfile `trait`) if it has one, else one drawn evenly from its pool for that rarity. None for
 * common, or for a rarity with no pool. `kept`: a trait the piece has already, which it keeps in place of drawing one
 * (reroll.ts), at the strength its rarity gives it now; a profile's own trait still comes first.
 */
export function rollTrait(rng: Rng, profile: GearProfile, rarity: Rarity, kept?: GearTrait): Traits {
  if (rarity === "common") return {};
  const pool = (profile.traits?.[rarity] ?? []).filter((t) => RARITY_RANK[TRAITS[t].from ?? "uncommon"] <= RARITY_RANK[rarity]);
  const trait = profile.trait ?? kept ?? (pool.length > 0 ? rng.pick(pool) : undefined);
  return trait ? { [trait]: traitStrength(trait, rarity) } : {};
}

/**
 * A piece of `rarity` made from `profile` with `rating` to spend: point by point on the stats it allows, each draw
 * weighted by rank, until nothing left can be paid for; and its trait (rollTrait). `keptTrait`: see rollTrait.
 */
export function spendRating(rng: Rng, profile: GearProfile, rating: number, rarity: Rarity, keptTrait?: GearTrait): GearRoll {
  const t = GEAR_TUNING;
  const traits = rollTrait(rng, profile, rarity, keptTrait);
  const statBonus: Partial<Stats> = {};
  let left = rating;
  const stats = Object.entries(profileStats(profile)) as [StatKey, GearRank][];
  for (;;) {
    const buys = stats.filter(([stat, rank]) => t.weight[rank] > 0 && t.stats[stat] <= left + EPS);
    if (buys.length === 0) break;
    let r = rng.next() * buys.reduce((a, [, rank]) => a + t.weight[rank], 0);
    const [stat] = buys.find(([, rank]) => (r -= t.weight[rank]) < 0) ?? buys[buys.length - 1];
    statBonus[stat] = (statBonus[stat] ?? 0) + 1;
    left -= t.stats[stat];
  }
  return { statBonus, traits };
}

/** What a piece's stats cost to make (GEAR_TUNING.stats), all told: what it is worth (gear.ts itemPrice). */
export function ratingSpent(item: { statBonus: Partial<Stats> }): number {
  let n = 0;
  for (const [stat, v] of Object.entries(item.statBonus) as [StatKey, number][]) n += (v ?? 0) * GEAR_TUNING.stats[stat];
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
