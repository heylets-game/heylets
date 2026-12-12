// Gear made again from its profile, once: the server does it the first time its owner comes in after a change marks
// it (apps/game server db/reroll.ts).
//
// - Gear from before every piece had a profile of its own (gearstats.ts, migration 0074) is made again: rerollItem.
// - Starting gear from before it was made with stats (migration 0077): a starting weapon or starting clothes with
//   nothing on them but the smithy's work are given the stats a common piece of tier 1 has. fillBare.
//
// Either way a piece keeps what it is (its ref, rarity, tier and name), the trait it had if it had one (unless it can
// have none now, as an off-hand piece can't), and the smithy's work on it; its stats are spent afresh from its gear
// rating (twice as much for a two-handed weapon). A piece above common with no trait draws one
// from its profile's pool, as a new piece does. Whatever extras it had are gone: what a piece adds besides its stats is
// its type bonus, read from its kind.

import type { ItemDef } from "./gear";
import { STARTER_TIER, profileOfRef, rarityIndex } from "./gear";
import { profileRating, spendRating, type GearTrait } from "./gearstats";
import { makeRng } from "./rng";
import { smithied } from "./smithy";

/**
 * `item` made again from its profile with its gear rating, seeded by `seed` (its row id, so the same piece always
 * comes out the same): its base's own trait if it has one (GearProfile `trait`), else its trait kept (the first, if an
 * old piece had more), or drawn afresh if it had none, at the strength its rarity gives it now; its stats spent as for a new piece, then each step of the smithy's work
 * (`upgrades`) put back on its best stat. A piece with no profile stays as it is.
 */
export function rerollItem(item: ItemDef, seed: number): ItemDef {
  const profile = profileOfRef(item.ref);
  if (!profile) return item;
  const kept = Object.keys(item.traits ?? {})[0] as GearTrait | undefined;
  const roll = spendRating(makeRng(seed), profile, profileRating(profile, rarityIndex(item.rarity), item.tier), item.rarity, kept);
  const { traits: _t, ...rest } = item;
  let out: ItemDef = { ...rest, statBonus: roll.statBonus, ...(Object.keys(roll.traits).length > 0 ? { traits: roll.traits } : {}) };
  for (let i = 0; i < Math.floor(item.upgrades ?? 0); i++) out = { ...out, statBonus: smithied(out) };
  return out;
}

/**
 * Whether a piece was made with nothing to spend: no trait, and no stats but what the smithy's work put on it. Only
 * starting gear from before it was made with stats is (every piece made since spends at least a common tier 1's rating).
 */
export function isBare(item: ItemDef): boolean {
  if (item.traits && Object.keys(item.traits).length > 0) return false;
  let worked: ItemDef = { ...item, statBonus: {} };
  for (let i = 0; i < Math.floor(item.upgrades ?? 0); i++) worked = { ...worked, statBonus: smithied(worked) };
  const same = (a: Partial<Record<string, number>>, b: Partial<Record<string, number>>) => {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every((k) => (a[k] ?? 0) === (b[k] ?? 0));
  };
  return same(item.statBonus, worked.statBonus);
}

/** A bare piece (isBare) made with its stats as starting gear is, a common piece of STARTER_TIER (rerollItem); any other piece stays as it is. */
export function fillBare(item: ItemDef, seed: number): ItemDef {
  return isBare(item) ? rerollItem({ ...item, tier: STARTER_TIER }, seed) : item;
}
