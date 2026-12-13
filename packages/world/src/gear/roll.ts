// How a piece is rolled: its rating spent point by point on the stats its profile allows, its trait drawn, and which
// of several pieces a drop is. Every draw from the RNG is made here, in the order a piece's making asks for it
// (make.ts, reroll.ts), so what a seed gives never changes with where a piece is made.

import type { Rng } from "../rng";
import type { StatKey, Stats } from "@heylets/core";
import { type GearProfile, profileStats } from "./profile";
import type { Rarity } from "./rarity";
import { tidy } from "./round";
import { comesAt, type GearTrait, type Traits, traitStrength } from "./traits";
import { GEAR_TUNING, type GearRank, gearRating } from "./tuning";

/** The rating a piece made from `profile` at this rarity (its index) and tier spends on its stats: gearRating, times its `ratingScale`. */
export const profileRating = (profile: GearProfile | undefined, rarityIndex: number, tier: number): number =>
  Math.round(gearRating(rarityIndex, tier) * (profile?.ratingScale ?? 1));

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
 * (reroll.ts), at the strength its rarity gives it now; a profile's own trait still comes first, and a piece whose pool
 * for its rarity is empty (an off-hand piece's) loses it.
 */
export function rollTrait(rng: Rng, profile: GearProfile, rarity: Rarity, kept?: GearTrait): Traits {
  if (rarity === "common") return {};
  const pool = (profile.traits?.[rarity] ?? []).filter((t) => comesAt(t, rarity));
  const trait = profile.trait ?? (pool.length > 0 ? (kept ?? rng.pick(pool)) : undefined);
  return trait ? { [trait]: traitStrength(trait, rarity) } : {};
}

/**
 * A piece of `rarity` made from `profile` with `rating` to spend: point by point on the stats it allows, each draw
 * weighted by rank, until nothing left can be paid for; and its trait (rollTrait). `keptTrait`: see rollTrait.
 */
export function spendRating(rng: Rng, profile: GearProfile, rating: number, rarity: Rarity, keptTrait?: GearTrait): GearRoll {
  const traits = rollTrait(rng, profile, rarity, keptTrait);
  return { statBonus: spendStats(rng, profile, rating), traits };
}

/**
 * The stat points of a piece made from `profile` with `rating` to spend in all, drawn as spendRating draws them. With
 * `from`, the stats it has already: they are kept, and only what the rating has left over after paying for them
 * (ratingSpent) is spent on top. A piece that has already spent as much as `rating`, or more, gets nothing added.
 */
export function spendStats(rng: Rng, profile: GearProfile, rating: number, from: Partial<Stats> = {}): Partial<Stats> {
  const t = GEAR_TUNING;
  const statBonus: Partial<Stats> = { ...from };
  let left = rating - ratingSpent({ statBonus });
  const stats = Object.entries(profileStats(profile)) as [StatKey, GearRank][];
  for (;;) {
    const buys = stats.filter(([stat, rank]) => t.weight[rank] > 0 && t.stats[stat] <= left + EPS);
    if (buys.length === 0) break;
    let r = rng.next() * buys.reduce((a, [, rank]) => a + t.weight[rank], 0);
    const [stat] = buys.find(([, rank]) => (r -= t.weight[rank]) < 0) ?? buys[buys.length - 1];
    statBonus[stat] = (statBonus[stat] ?? 0) + 1;
    left -= t.stats[stat];
  }
  return statBonus;
}

/** What a piece's stats cost to make (GEAR_TUNING.stats), all told: what it is worth (gear/shop.ts itemPrice). */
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
