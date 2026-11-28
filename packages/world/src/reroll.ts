// Gear made before every piece had a profile of its own (gearstats.ts) is made again from it, once: the server does
// it the first time its owner comes in after the change (apps/game server db/reroll.ts). It keeps what it is (its
// ref, rarity, tier and name), the traits it had and the smithy's work on it; its stats and extras are spent afresh.

import type { ItemDef } from "./gear";
import { profileOfRef, rarityIndex } from "./gear";
import { gearRating, spendRating } from "./gearstats";
import { makeRng } from "./rng";
import { smithied } from "./smithy";

/**
 * `item` made again from its profile with its gear rating, seeded by `seed` (its row id, so the same piece always
 * comes out the same): its traits kept at their strength and paid for first (spendRating `kept`), the rest spent as
 * for a new piece, then each step of the smithy's work (`upgrades`) put back on its best stat. A piece with nothing on
 * it (a starting weapon, starting clothes) or with no profile stays as it is: it was made with nothing to spend.
 */
export function rerollItem(item: ItemDef, seed: number): ItemDef {
  const profile = profileOfRef(item.ref);
  const made = Object.keys(item.statBonus).length > 0 || item.extras || item.traits;
  if (!profile || !made) return item;
  const roll = spendRating(makeRng(seed), profile, gearRating(rarityIndex(item.rarity), item.tier), false, item.traits ?? {});
  const { extras: _e, traits: _t, ...rest } = item;
  let out: ItemDef = {
    ...rest,
    statBonus: roll.statBonus,
    ...(Object.keys(roll.extras).length > 0 ? { extras: roll.extras } : {}),
    ...(Object.keys(roll.traits).length > 0 ? { traits: roll.traits } : {}),
  };
  for (let i = 0; i < Math.floor(item.upgrades ?? 0); i++) out = { ...out, statBonus: smithied(out) };
  return out;
}
