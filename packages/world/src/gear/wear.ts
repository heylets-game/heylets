// What a piece gives the hero who wears it: its type bonus and its traits as they read, and what everything worn adds up
// to (loadoutOf). And which pieces cannot be held together (handsClash).

import type { StatKey, Stats } from "@heylets/core";
import { type Extras, extraText, sumExtras, typeBonusAt } from "./extras";
import type { ItemDef, Slot } from "./item";
import { GEAR_PASSIVES, type GearPassive } from "./passives";
import { passiveOf, profileOfRef } from "./refs";
import { GEAR_TRAITS, type GearTrait, traitAt, traitName, type Traits, TRAITS } from "./traits";
import { isTwoHanded } from "./weapons";

/** Every stat gear can add to: what is worn is added up over them. */
const STATS: StatKey[] = ["str", "int", "vit", "agi", "dex", "wis"];

export interface Loadout {
  /** Weapon id in the main hand, or null if none is equipped. */
  weapon: string | null;
  bonus: Partial<Stats>;
  /** What their type bonuses add to besides the stats, all told (gear/extras.ts GEAR_EXTRAS). */
  extras: Extras;
  /** What the pieces held do by being held (GEAR_PASSIVES), each once. */
  passives: GearPassive[];
}

/** What a piece's type bonus comes to (GearProfile.typeBonus, by its kind and rarity). Empty for none. */
export function typeBonusOf(item: Pick<ItemDef, "ref" | "rarity">): Extras {
  return typeBonusAt(profileOfRef(item.ref)?.typeBonus, item.rarity);
}

/** A piece's type bonus, as it reads: "+2 Defence, +1 to hit". Empty when it has none. */
export const typeBonusSummary = (item: Pick<ItemDef, "ref" | "rarity">): string =>
  Object.entries(typeBonusOf(item)).map(([k, n]) => extraText(k as keyof Extras, n!)).join(", ");

/** The traits a piece has, each as it reads on it ("Spring heels: Jump reaches 2 hexes farther…"), in TRAITS order, at its tier (traitAt; tier 1 if not given). */
export function traitLines(item: Pick<ItemDef, "traits" | "rarity"> & Partial<Pick<ItemDef, "tier">>): { trait: GearTrait; name: string; blurb: string }[] {
  return GEAR_TRAITS.filter((t) => item.traits?.[t] !== undefined).map((t) => ({ trait: t, name: traitName(t, item.rarity), blurb: TRAITS[t].blurb(traitAt(t, item.traits![t]!, item.tier ?? 1)) }));
}

/**
 * Traits a hero has from what they wear, each at the strongest any piece has it, grown with that piece's tier where the
 * trait does (traitAt). Hidden gear counts: it is worn for what it does.
 */
export function traitsOf(worn: ItemDef[]): Traits {
  const out: Traits = {};
  for (const item of worn) for (const [t, n] of Object.entries(item.traits ?? {}) as [GearTrait, number][]) out[t] = Math.max(out[t] ?? 0, traitAt(t, n, item.tier));
  return out;
}

/**
 * Add up everything a set of equipped items gives: the weapon in hand, their stat points, their type bonuses and what
 * the pieces held do (passiveOf). An off-hand piece alongside a two-handed weapon counts for nothing (equipping never
 * allows it: handsClash).
 */
export function loadoutOf(worn: ItemDef[]): Loadout {
  const twoHanded = worn.some((i) => i.slot === "main_hand" && isTwoHanded(i.ref));
  const equipped = twoHanded ? worn.filter((i) => i.slot !== "off_hand") : worn;
  const passives = [...new Set(equipped.flatMap((i) => passiveOf(i) ?? []))];
  const out: Loadout = { weapon: null, bonus: {}, extras: sumExtras(...equipped.map(typeBonusOf), ...passives.map((p) => GEAR_PASSIVES[p].extras ?? {})), passives };
  for (const item of equipped) {
    if (item.kind === "weapon") out.weapon = item.ref;
    for (const key of STATS) if (item.statBonus[key]) out.bonus[key] = (out.bonus[key] ?? 0) + item.statBonus[key]!;
  }
  return out;
}

/**
 * Which of what a hero wears comes off for `item` to go on, besides whatever is in its own slot: a two-handed weapon
 * takes the off hand's piece off, and an off-hand piece takes a two-handed weapon off.
 */
export function handsClash<T extends Pick<ItemDef, "ref" | "slot">>(item: Pick<ItemDef, "ref" | "slot">, worn: readonly T[]): T[] {
  if (item.slot === "main_hand" && isTwoHanded(item.ref)) return worn.filter((w) => w.slot === "off_hand");
  if (item.slot === "off_hand") return worn.filter((w) => w.slot === "main_hand" && isTwoHanded(w.ref));
  return [];
}

/**
 * What `item` is measured against before it goes on (gearVerdict, the item card): what is in its slot, and, for a
 * two-handed weapon, the off hand's piece too, since both come off for it. `worn` gives what is in a slot.
 */
export function comparedWith<T extends Pick<ItemDef, "ref" | "slot">>(item: Pick<ItemDef, "ref" | "slot">, worn: (slot: Slot) => T | null | undefined): T[] {
  const slots: Slot[] = item.slot === "main_hand" && isTwoHanded(item.ref) ? ["main_hand", "off_hand"] : [item.slot];
  return slots.flatMap((s) => worn(s) ?? []);
}
