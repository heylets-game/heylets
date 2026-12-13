// Looking a piece up by its ref: which slot it goes in, what it is made of, the profile it is made from, and the passive it
// has. The ref names a weapon (weapons.ts), a base (bases.ts) or a piece of starting clothes (garb.ts).

import { WEAPONS } from "../content";
import { STAT_KEYS } from "../progression";
import type { StatKey } from "@heylets/core";
import { BASES, GEAR_BASES } from "./bases";
import { GARB, GARB_PROFILES } from "./garb";
import type { GearMaterial, ItemDef, Slot } from "./item";
import type { GearPassive } from "./passives";
import { expectedSplit, type GearProfile, profileStats } from "./profile";
import { WEAPON_GEAR, weaponProfile } from "./weapons";

/** The slot a piece of gear goes in, from its ref: a weapon id (content.ts WEAPONS) or an armor or trinket base. Undefined if it is neither. */
export function slotOfRef(ref: string): Slot | undefined {
  if (Object.hasOwn(WEAPONS, ref)) return "main_hand";
  return (Object.keys(BASES) as Exclude<Slot, "main_hand">[]).find((s) => BASES[s].some((b) => b.ref === ref)) ?? GARB.find((g) => g.ref === ref)?.slot;
}

/** What a piece with this ref is made from: its weapon's profile, its base, or (starting clothes) GARB_PROFILES. Undefined for anything else. */
export function profileOfRef(ref: string): GearProfile | undefined {
  if (Object.hasOwn(GARB_PROFILES, ref)) return GARB_PROFILES[ref];
  const slot = slotOfRef(ref);
  if (!slot) return undefined;
  return slot === "main_hand" ? weaponProfile(ref) : BASES[slot].find((b) => b.ref === ref);
}

/** What a piece with this ref is made of (GearMaterial): its weapon's, its base's or its starting clothes'. Undefined for anything else. */
export function materialOfRef(ref: string): GearMaterial | undefined {
  if (Object.hasOwn(WEAPON_GEAR, ref)) return WEAPON_GEAR[ref].material;
  return GEAR_BASES.find((b) => b.ref === ref)?.material ?? GARB.find((g) => g.ref === ref)?.material;
}

/**
 * The stats a piece made from `profile` can roll, and the share of its points each comes to on average (they add to 1),
 * in STAT_KEYS order; a stat it can never roll is left out. This is expectedSplit of its ranks, and it is exact for
 * the share of the points drawn: each draw (spendStats) is weighted by rank alone. The one thing that can move it is a
 * stat costing more than what is left to spend (GEAR_TUNING.stats), which drops out of the last draws; while every stat
 * costs a whole point, as now, that never happens.
 */
export function statSpread(profile: GearProfile): { stat: StatKey; share: number }[] {
  const split = expectedSplit(profileStats(profile));
  return STAT_KEYS.filter((k) => (split[k] ?? 0) > 0).map((stat) => ({ stat, share: split[stat]! }));
}

/** statSpread of the piece with this ref; empty for a ref that makes nothing. */
export const statSpreadOfRef = (ref: string): { stat: StatKey; share: number }[] => {
  const profile = profileOfRef(ref);
  return profile ? statSpread(profile) : [];
};

/** What a piece does by being held, if anything: its off-hand passive, or its two-handed one. */
export function passiveOf(item: Pick<ItemDef, "ref" | "slot">): GearPassive | undefined {
  if (item.slot === "off_hand") return BASES.off_hand.find((b) => b.ref === item.ref)?.offhandPassive;
  if (item.slot === "main_hand") return WEAPON_GEAR[item.ref]?.twoHandedPassive;
  return undefined;
}
