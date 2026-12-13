// What a piece of gear can be made with: its profile (GearProfile), the stat mixes armor is made in (GEAR_SHAPES), what
// each class builds on, and the trait pools by what a piece is for. Set per weapon (weapons.ts) and per base (bases.ts).

import type { StatKey } from "@heylets/core";
import type { TypeBonus } from "./extras";
import type { GearTrait, TraitRarity } from "./traits";
import { GEAR_TUNING, type GearGroup, type GearRank } from "./tuning";

/** What a piece of gear can be made with. Set per weapon (gear/weapons.ts WEAPON_GEAR) and per base (gear/bases.ts BASES). */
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
  /**
   * How many times the gear rating of its rarity and tier it spends on its stats (profileRating): a two-handed weapon's
   * is GEAR_TUNING.twoHandedRating. Absent: 1.
   */
  ratingScale?: number;
  /** The classes it favours: a drop for a hero of one is that much likelier to be it (GEAR_TUNING.favoured). */
  favours?: readonly string[];
  /**
   * A group with a share of the drops of its own (GEAR_TUNING.groups): that share of the drops for a slot is one of
   * the group's pieces there, evenly, before the favoured ones are chosen from. A piece added to the group shares it.
   */
  group?: GearGroup;
}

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
  wis_int: { wis: "very_high", int: "high", vit: "low" },
  /** Sage. */
  int_wis: { int: "very_high", wis: "high", vit: "low" },
  /** Mage, Warlock. */
  int_dex: { int: "very_high", dex: "high", vit: "low" },
  /** Mage, Warlock, Rogue. */
  dex_int: { dex: "very_high", int: "high", agi: "low" },
  /** Mage, Warlock, Bard, Sage. */
  int_vit: { int: "very_high", vit: "high", agi: "low" },
  /** Bard. */
  int_agi: { int: "very_high", agi: "high", vit: "low" },
  /** Bard, Rogue. */
  agi_int: { agi: "very_high", int: "high", dex: "low" },
  /** Rogue. */
  dex_agi: { dex: "very_high", agi: "high", vit: "low" },
  /** Rogue. */
  agi_dex: { agi: "very_high", dex: "high", int: "low" },
} as const satisfies Record<string, Partial<Record<StatKey, GearRank>>>;

export type GearShape = keyof typeof GEAR_SHAPES;

/**
 * What each class builds on, by class id: `leads`, the stats a piece of theirs may have most of; `uses`, every stat
 * their abilities grow with (abilityscale.ts abilityStats), the leads among them. Vitality is good for everyone
 * (BUILD_FIT.always).
 */
export const CLASS_BUILDS: Record<string, { leads: readonly StatKey[]; uses: readonly StatKey[] }> = {
  paladin: { leads: ["str", "wis", "vit"], uses: ["str", "wis", "vit"] },
  mage: { leads: ["int", "dex"], uses: ["int", "dex"] },
  rogue: { leads: ["dex", "agi"], uses: ["dex", "agi", "int"] },
  druid: { leads: ["wis", "vit"], uses: ["wis", "vit", "agi"] },
  bard: { leads: ["int", "agi"], uses: ["int", "agi"] },
  sage: { leads: ["wis", "int"], uses: ["wis", "int"] },
  warden: { leads: ["str", "vit"], uses: ["str", "vit"] },
  warlock: { leads: ["int", "dex"], uses: ["int", "dex"] },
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

/** The stats of a piece whose profile sets none: all six alike. Stands in until each item has its own. */
export const DEFAULT_STATS: Readonly<Partial<Record<StatKey, GearRank>>> = { str: "medium", int: "medium", vit: "medium", agi: "medium", dex: "medium", wis: "medium" };

/** The ranks a profile makes pieces with: its own, its shape's (GEAR_SHAPES), or DEFAULT_STATS. */
export const profileStats = (profile: GearProfile): Partial<Record<StatKey, GearRank>> => profile.stats ?? (profile.shape ? GEAR_SHAPES[profile.shape] : DEFAULT_STATS);

/** A profile with its shape worked out: its ranks, and (unless it names its own) the classes whose build they fit. */
export function shaped<T extends GearProfile>(profile: T): T {
  if (!profile.shape) return profile;
  const stats = profileStats(profile);
  return { ...profile, stats, favours: profile.favours ?? Object.keys(CLASS_BUILDS).filter((c) => fitsBuild(stats, c)) };
}

/**
 * Trait pools by what a piece is for, given as one list for every rarity (traitsFrom "uncommon"): a trait comes only
 * at the rarities it can (comesAt), so each rarity draws from the ones in it that fit. Each has at least one trait
 * that comes at uncommon (Healer, Wary, Resolute, Group Therapy), so every piece above common has one.
 *
 * The traits a base is named for (Spring heels, Lamp, Thorns and the rest) come with the slot instead (gear.ts
 * SLOT_TRAITS), so any piece in that slot may have them.
 */
export const TRAIT_ROLES = {
  /** Front-liners who take the blows: Paladin, Warden. */
  guard: ["wary", "resolute", "riposte", "constitution", "regret", "martyr", "revenge", "last_stand", "stony_skin", "immolate"],
  /** Healers who stand in the fight: Paladin, Druid. */
  mender: ["healer", "group_therapy", "resolute", "joyful_altruist", "constitution", "martyr", "rest"],
  /** Healers and spellcasters at once: Sage. */
  seer: ["healer", "group_therapy", "resolute", "joyful_altruist", "far_range", "spellcraft", "rest"],
  /** Casters who hurt: Mage, Warlock. */
  storm: ["resolute", "wary", "far_range", "arc_lightning", "spellcraft", "strike_fear", "close_shot"],
  /** Those who lift the party and needle the enemy: Bard. */
  minstrel: ["group_therapy", "wary", "mocking_words", "confidence", "schadenfreude", "spellcraft", "alert"],
  /** Quick, precise fighters: Rogue. */
  skirmisher: ["wary", "evasive", "schadenfreude", "strike_fear", "first_strike", "constitution", "alert", "revenge", "secret_entrance"],
} as const satisfies Record<string, readonly GearTrait[]>;

export type TraitRole = keyof typeof TRAIT_ROLES;

/** The trait pool a base of each shape draws from (TRAIT_ROLES), for the classes the shape is made for. */
export const SHAPE_TRAIT_ROLE: Record<GearShape, TraitRole> = {
  str_vit: "guard",
  vit_str: "guard",
  str_vit_even: "guard",
  wis_vit: "mender",
  vit_wis: "mender",
  wis_agi: "mender",
  wis_int: "seer",
  int_wis: "seer",
  int_dex: "storm",
  dex_int: "storm",
  int_vit: "storm",
  int_agi: "minstrel",
  agi_int: "minstrel",
  dex_agi: "skirmisher",
  agi_dex: "skirmisher",
};
