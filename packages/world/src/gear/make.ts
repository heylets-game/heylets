// Making a piece of gear: a drop rolled for a hero (rollItem), one chosen piece (itemOfRef), a weapon, and a new hero's
// starting weapon and clothes. The draws themselves are roll.ts's; this is what is made from them.

import { heroClass, WEAPONS } from "../content";
import type { Rng } from "../rng";
import type { Stats } from "@heylets/core";
import { type Base, BASES, madeIn } from "./bases";
import { GARB, GARB_HAT, GARB_PROFILES, garbIcon, LANTERN_HELM_CLASS, LANTERN_HELM_ICON, STARTER_TIER } from "./garb";
import { type ItemDef, kindOfSlot, madeOf, type Slot, tierOf } from "./item";
import { type Rarity, RARITY_PREFIX, rarityIndex, rollRarity } from "./rarity";
import { slotOfRef } from "./refs";
import { type GearRoll, pickFavoured, profileRating, spendRating } from "./roll";
import { TRAITS } from "./traits";
import { gearRating } from "./tuning";
import { SHIPS_GUNS, WEAPON_ICON, weaponProfile } from "./weapons";

/**
 * A class's weapon as an item of `tier`, carrying `statBonus` and `made`'s trait. With nothing given, a bare common
 * one of tier 1 (what a stand-in is drawn holding); a hero's own starting weapon is made with stats (starterWeapon).
 */
export function weaponItem(weaponId: string, rarity: Rarity = "common", tier = 1, statBonus: Partial<Stats> = {}, made: Partial<Pick<GearRoll, "traits">> = {}): ItemDef {
  const w = WEAPONS[weaponId];
  return {
    kind: "weapon",
    ref: w.id,
    name: `${RARITY_PREFIX[rarity]}${w.name}`,
    rarity,
    slot: "main_hand",
    statBonus,
    ...madeOf(made),
    tier: tierOf(tier),
    icon: WEAPON_ICON[w.id] ?? "broadsword",
  };
}

/** A weapon of this rarity and tier, made from its profile (spendRating). */
export function makeWeapon(rng: Rng, weaponId: string, rarity: Rarity, tier: number): ItemDef {
  const made = spendRating(rng, weaponProfile(weaponId), profileRating(weaponProfile(weaponId), rarityIndex(rarity), tier), rarity);
  return weaponItem(weaponId, rarity, tier, made.statBonus, made);
}

/** What a roll of gear may be held to: its rarity between `minRarity` and `maxRarity`, and (`guns: false`) no ship's gun. */
export interface RollLimits {
  minRarity?: Rarity;
  maxRarity?: Rarity;
  guns?: boolean;
}

const SLOT_WEIGHT: [Slot, number][] = [
  ["main_hand", 2], ["off_hand", 1], ["body", 2], ["helmet", 1.5], ["legs", 1.5], ["boots", 1], ["ring", 1], ["amulet", 1],
];

/**
 * Roll one item of `tier` for a hero of `classId`. Pass `slot` to force where it goes (the shop does, to stock one of
 * everything). `minRarity` lifts anything rolled below it, and `maxRarity` lowers anything rolled above it. Which
 * weapon or base it is: pickFavoured, among those made in its rarity; a weapon is always one the class can use, a
 * ship's gun included unless `guns` is false (the shop sells only class weapons). What it carries: spent from its gear
 * rating on what its profile allows (spendRating). Gear has no tier below 1 (tierOf): asked for less (a hero whose island
 * tier is 0, a tier-0 island's spoils), it is tier 1.
 */
export function rollItem(rng: Rng, classId: string, quality: number, tier: number, slot?: Slot, { minRarity, maxRarity, guns = true }: RollLimits = {}): ItemDef {
  tier = tierOf(tier);
  if (!slot) {
    const total = SLOT_WEIGHT.reduce((a, [, w]) => a + w, 0);
    let r = rng.next() * total;
    slot = "amulet";
    for (const [s, w] of SLOT_WEIGHT) {
      r -= w;
      if (r <= 0) {
        slot = s;
        break;
      }
    }
  }
  const rolled = rollRarity(rng, quality);
  // A floor or a cap on the rarity moves the roll without drawing again, so it never changes what follows.
  const capped = maxRarity && rarityIndex(rolled) > rarityIndex(maxRarity) ? maxRarity : rolled;
  const rarity = minRarity && rarityIndex(capped) < rarityIndex(minRarity) ? minRarity : capped;

  if (slot === "main_hand") {
    const cls = heroClass(classId);
    const usable = (cls ? [...cls.weapons, ...SHIPS_GUNS] : Object.keys(WEAPONS)).filter((id) => guns || !SHIPS_GUNS.includes(id));
    return makeWeapon(rng, pickFavoured(rng, usable.map(weaponProfile), classId).id, rarity, tier);
  }
  const base = pickFavoured(rng, BASES[slot].filter((b) => madeIn(b, rarity)), classId);
  return baseItem(slot, base, rarity, tier, spendRating(rng, base, profileRating(base, rarityIndex(rarity), tier), rarity));
}

/** A piece of armor or a trinket made from one base, carrying what was made for it. */
function baseItem(slot: Exclude<Slot, "main_hand">, base: Base, rarity: Rarity, tier: number, made: GearRoll): ItemDef {
  return {
    kind: kindOfSlot(slot),
    ref: base.ref,
    name: `${RARITY_PREFIX[rarity]}${base.name}`,
    rarity,
    slot,
    statBonus: made.statBonus,
    ...madeOf(made),
    tier: tierOf(tier),
    icon: base.icon,
  };
}

/**
 * One chosen piece of gear, made as a drop would be: `ref` names the weapon or the base. Undefined for a ref that is not gear. For the dev
 * toolbox. `classId` is whose it is for, and makes no difference to what it is.
 */
export function itemOfRef(rng: Rng, _classId: string, ref: string, rarity: Rarity, tier: number): ItemDef | undefined {
  const slot = slotOfRef(ref);
  if (!slot) return undefined;
  if (slot === "main_hand") return makeWeapon(rng, ref, rarity, tier);
  const base = BASES[slot].find((b) => b.ref === ref);
  // Starting clothes are never made this way; a base is never made below its floor, or above its trait's rarest (upTo).
  if (!base) return undefined;
  if (!madeIn(base, rarity)) rarity = rarityIndex(rarity) < rarityIndex(base.min ?? "common") ? base.min! : (TRAITS[base.trait!].upTo ?? "legendary");
  return baseItem(slot, base, rarity, tier, spendRating(rng, base, profileRating(base, rarityIndex(rarity), tier), rarity));
}

/**
 * A new hero's starting clothes, named for their class ("Lighthouse Paladin Tunic"); the Paladin's hat is their Lantern
 * Helm. Each is made as a common piece of STARTER_TIER, its stats spent from its profile (GARB_PROFILES) with `rng`.
 */
export function starterGarb(classId: string, rng: Rng): ItemDef[] {
  const cls = heroClass(classId);
  const lantern = classId === LANTERN_HELM_CLASS;
  return GARB.map((g) => {
    const made = spendRating(rng, GARB_PROFILES[g.ref], gearRating(rarityIndex("common"), STARTER_TIER), "common");
    return {
      kind: kindOfSlot(g.slot),
      ref: g.ref,
      name: lantern && g.ref === GARB_HAT ? "Lantern Helm" : `${cls?.name ?? "Plain"} ${g.name}`,
      rarity: "common",
      slot: g.slot,
      statBonus: made.statBonus,
      ...madeOf(made),
      tier: STARTER_TIER,
      icon: lantern && g.ref === GARB_HAT ? LANTERN_HELM_ICON : cls ? garbIcon(g.piece, cls.id) : g.icon,
    };
  });
}

/** A new hero's starting weapon: made as a common piece of STARTER_TIER, as a drop of it would be (makeWeapon). */
export function starterWeapon(rng: Rng, weaponId: string): ItemDef {
  return makeWeapon(rng, weaponId, "common", STARTER_TIER);
}
