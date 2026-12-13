// A piece of gear as the game keeps it: its slot and kind (ItemDef), the material it is made of, and the tier it was
// made for, which sets who can wear it. And how its trait and its rarity raise are saved on a row.

import { heroClass, WEAPONS } from "../content";
import type { ResourceKind } from "../hut";
import { atMaxLevel } from "../progression";
import type { Stats } from "@heylets/core";
import type { Rarity } from "./rarity";
import type { GearRoll } from "./roll";
import { GEAR_TRAITS, type Traits } from "./traits";

export const SLOTS = ["main_hand", "off_hand", "body", "helmet", "legs", "boots", "ring", "amulet"] as const;

export type Slot = (typeof SLOTS)[number];

/** Whether the piece in a slot can be hidden on the hero: worn gear can, what is held in the hands (weapon, shield) cannot. */
export const canHide = (slot: Slot) => slot !== "main_hand" && slot !== "off_hand";

export const SLOT_LABEL: Record<Slot, string> = {
  main_hand: "Main Hand",
  off_hand: "Off Hand",
  body: "Body",
  helmet: "Helmet",
  legs: "Legs",
  boots: "Boots",
  ring: "Ring",
  amulet: "Amulet",
};

/** Icon shown in an empty slot. Names are keys into the client's pixel art (itemArt.ts). */
export const SLOT_ICON: Record<Slot, string> = {
  main_hand: "hand",
  off_hand: "round-shield",
  body: "chest-armor",
  helmet: "heavy-helm",
  legs: "armored-pants",
  boots: "boots",
  ring: "ring",
  amulet: "gem-chain",
};

export type ItemKind = "weapon" | "armor" | "trinket";

const ARMOR_SLOTS: Slot[] = ["off_hand", "body", "helmet", "legs"];

export function kindOfSlot(slot: Slot): ItemKind {
  return slot === "main_hand" ? "weapon" : ARMOR_SLOTS.includes(slot) ? "armor" : "trinket";
}

/**
 * The material a piece of gear is made of, which the smith asks for when she works on it (smithy.ts): the resource
 * kinds that name a thing gear is made from. Every weapon (WeaponGear), base (Base) and piece of starting clothes
 * (GARB) names one.
 */
export type GearMaterial = Extract<ResourceKind, "iron" | "fur" | "wood" | "cloth" | "bone" | "glass" | "precious_metal">;

/** A persistent item: written to the player's inventory when it drops or is bought. */
export interface ItemDef {
  kind: ItemKind;
  /** Weapon id (see WEAPONS) or a base id from the tables below. */
  ref: string;
  name: string;
  rarity: Rarity;
  slot: Slot;
  statBonus: Partial<Stats>;
  /**
   * How strong a piece it is: the level it was made for (a drop takes the tier of the map it is found on, the market a buyer's level), 1
   * and up with no top. It sets its gear rating (gearRating) and who can wear it (equipProblem, TIER_REACH).
   */
  tier: number;
  icon: string;
  /** Set once the smith has raised its rarity (smithy.ts upgradeRarity): it can be done to a piece only once. Absent for any other piece. */
  rarityRaised?: true;
  /** Worn but not drawn: it still counts for everything, but the hero is shown without it. */
  hidden?: boolean;
  /** Its trait, with its strength (gear/traits.ts TRAITS): one at most, none on a common piece. Absent when none. */
  traits?: Traits;
}

export const statPoints = (item: Pick<ItemDef, "statBonus">) => Object.values(item.statBonus).reduce((a, n) => a + (n ?? 0), 0);

/** Traits as an item keeps them: only when there are any. */
export const madeOf = (made: Partial<Pick<GearRoll, "traits">>): Pick<ItemDef, "traits"> => (made.traits && Object.keys(made.traits).length > 0 ? { traits: made.traits } : {});

/**
 * An item's trait as a saved row keeps it (`traits_json`, null for none), back on the item. Only traits there still
 * are: one taken out of the game since the row was saved is not read back. (`extras_json`, from when gear rolled
 * extras, is no longer read: what a piece adds besides its stats is its type bonus, read from its kind.)
 */
export function savedGear(row: { traits_json?: string | null; rarity_raised?: number | null }): Pick<ItemDef, "traits" | "rarityRaised"> {
  const raised = row.rarity_raised ? { rarityRaised: true as const } : {};
  if (!row.traits_json) return raised;
  const all = JSON.parse(row.traits_json) as Record<string, number>;
  return { ...madeOf({ traits: Object.fromEntries(Object.entries(all).filter(([k]) => (GEAR_TRAITS as readonly string[]).includes(k))) }), ...raised };
}

/** An item's trait, and whether the smith has raised its rarity, as a row is saved with it (savedGear reads them back): JSON or null for none, and 1 or 0. */
export function gearColumns(item: Pick<ItemDef, "traits" | "rarityRaised">): { traits_json: string | null; rarity_raised: number } {
  const { traits } = madeOf(item);
  return { traits_json: traits ? JSON.stringify(traits) : null, rarity_raised: item.rarityRaised ? 1 : 0 };
}

/** How many tiers above their own level a hero can wear gear of. */
export const TIER_REACH = 2;

/** A tier as it is kept: a whole number, 1 at the least. */
export const tierOf = (tier: number): number => Math.max(1, Math.floor(Number.isFinite(tier) ? tier : 1));

/**
 * The tier a hero is geared for, from every piece they own: the best they have for each slot, averaged over the slots
 * they have anything for (so it may be a fraction). 1 with nothing. What a price that keeps up with a hero goes by:
 * it counts what is owned, not worn, so taking gear off changes nothing.
 */
export function ownedTier(pieces: readonly Pick<ItemDef, "slot" | "tier">[]): number {
  const best = new Map<Slot, number>();
  for (const p of pieces) best.set(p.slot, Math.max(best.get(p.slot) ?? 1, tierOf(p.tier)));
  return best.size > 0 ? [...best.values()].reduce((a, n) => a + n, 0) / best.size : 1;
}

/** Whether a hero of `level` can wear gear of `tier`: up to TIER_REACH above their level, any at all at the top level (MAX_LEVEL). */
export const canWearTier = (tier: number, level: number): boolean => atMaxLevel(level) || tier <= level + TIER_REACH;

/** The hero level a piece of `tier` can be worn from. */
export const levelForTier = (tier: number): number => Math.max(1, tier - TIER_REACH);

/** Why a hero cannot equip an item, or null if they can. */
export function equipProblem(item: ItemDef, classId: string, level: number): string | null {
  if (!canWearTier(item.tier, level)) return `Tier ${item.tier}: wearable from level ${levelForTier(item.tier)}`;
  const only = item.kind === "weapon" ? WEAPONS[item.ref]?.classId : undefined;
  if (only && only !== classId) return `Only a ${heroClass(only)?.name ?? "different class"} can use this`;
  return null;
}

