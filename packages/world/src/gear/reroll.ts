// Gear made again from its profile, once: the server does it the first time its owner comes in after a change marks
// it (apps/game server db/reroll.ts).
//
// Gear from before every piece had a profile of its own (gear/profile.ts, migration 0075) is made again: rerollItem.
//
// A piece keeps what it is (its ref, rarity, tier and name) and the trait it had if it had one (unless it can have none
// now, as an off-hand piece can't); its stats are spent afresh from its gear rating (twice as much for a two-handed
// weapon). A piece above common with no trait draws one from its profile's pool, as a new piece does. Whatever extras
// it had are gone: what a piece adds besides its stats is its type bonus, read from its kind.

import type { ItemDef } from "./item";
import { profileOfRef } from "./refs";
import { rarityIndex } from "./rarity";
import { profileRating, spendRating } from "./roll";
import type { GearProfile } from "./profile";
import type { GearTrait } from "./traits";
import { renamedId } from "../oldids";
import { makeRng } from "../rng";

/** The profile `item` is made from: its ref's, read through the old-id renamer (a row an old build wrote before the rename still names it by its old id). */
const profileOf = (item: Pick<ItemDef, "ref">): GearProfile | undefined => profileOfRef(renamedId(item.ref));

/** Whether `item` has a profile to be made again from. A piece without one is left as it is by rerollItem, so the server keeps it marked to try again (db/reroll.ts). */
export const canReroll = (item: Pick<ItemDef, "ref">): boolean => profileOf(item) !== undefined;

/**
 * `item` made again from its profile with its gear rating, seeded by `seed` (its row id, so the same piece always
 * comes out the same): its base's own trait if it has one (GearProfile `trait`), else its trait kept (the first, if an
 * old piece had more), or drawn afresh if it had none, at the strength its rarity gives it now; its stats spent as for a new piece. A piece with no profile stays as it is.
 */
export function rerollItem(item: ItemDef, seed: number): ItemDef {
  const profile = profileOf(item);
  if (!profile) return item;
  const kept = Object.keys(item.traits ?? {})[0] as GearTrait | undefined;
  const roll = spendRating(makeRng(seed), profile, profileRating(profile, rarityIndex(item.rarity), item.tier), item.rarity, kept);
  const { traits: _t, ...rest } = item;
  return { ...rest, statBonus: roll.statBonus, ...(Object.keys(roll.traits).length > 0 ? { traits: roll.traits } : {}) };
}
