// The numbers gear is made with: the ranks of a stat, the gear rating a piece spends, what a stat costs, how the
// drops are shared. One table, GEAR_TUNING, all placeholders until they are set.

import type { StatKey } from "@heylets/core";
import { tidy } from "./round";

/** How likely a piece is to spend its rating on a stat. "none": never. */
export const GEAR_RANKS = ["none", "very_low", "low", "medium", "high", "very_high", "extreme"] as const;

export type GearRank = (typeof GEAR_RANKS)[number];

/** Groups of pieces with a share of the drops of their own (GearProfile.group). */
export type GearGroup = "universal";

/** Every number gear is made with. PLACEHOLDERS for now, to be set. */
export const GEAR_TUNING = {
  /**
   * A piece's gear rating, what it spends on its stats: its tier × `perTier` × (1 + its rarity's multiplier in
   * `rarityMult`: common, uncommon, rare, epic, legendary), rounded to the nearest whole number (a half up). At low
   * tiers some rarities come out the same.
   */
  rating: { perTier: 5, rarityMult: [0, 0.05, 0.1, 0.15, 0.2] },
  /** How many times a one-handed weapon's rating a two-handed weapon spends (GearProfile.ratingScale). */
  twoHandedRating: 2,
  /** How much each rank weighs in a draw. */
  weight: { none: 0, very_low: 2, low: 4, medium: 8, high: 16, very_high: 32, extreme: 64 } as Record<GearRank, number>,
  /** What a point of each stat costs. */
  stats: { str: 1, int: 1, vit: 1, agi: 1, dex: 1, wis: 1 } as Record<StatKey, number>,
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
