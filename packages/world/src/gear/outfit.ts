// What a hero is seen wearing (Outfit), slot by slot, and what a fight's metrics keep of each piece worn (WornPiece).

import { type Appearance, appearanceKey } from "../appearance";
import type { Stats } from "@heylets/core";
import { canHide, type ItemDef, type Slot, SLOTS } from "./item";
import type { Rarity } from "./rarity";
import type { Traits } from "./traits";

/**
 * What a hero is visibly wearing, slot by slot: enough for a client to draw
 * the items on the hero's sprite, and nothing else. It also carries how the
 * hero chose to look (appearance.ts), so wherever a hero is drawn in their
 * gear they are drawn as themselves.
 */
export type Outfit = Partial<Record<Slot, { icon: string; ref: string; rarity: Rarity }>> & { appearance?: Appearance };

/** One piece a hero wears, as the combat metrics keep it (zone/metrics.ts): what it is, how strong, and what it gives. */
export interface WornPiece {
  slot: Slot;
  ref: string;
  name: string;
  rarity: Rarity;
  tier: number;
  stats: Partial<Stats>;
  traits?: Traits;
  hidden?: boolean;
}

/** Every piece a hero wears, shown or hidden. */
export const wornOf = (equipped: readonly ItemDef[]): WornPiece[] =>
  equipped.map((i) => ({
    slot: i.slot, ref: i.ref, name: i.name, rarity: i.rarity, tier: i.tier, stats: { ...i.statBonus },
    ...(i.traits ? { traits: { ...i.traits } } : {}), ...(i.hidden ? { hidden: true } : {}),
  }));

export function outfitOf(equipped: ItemDef[]): Outfit {
  const out: Outfit = {};
  // Hidden gear is worn for what it does, not for how it looks. What is in the hands is always shown.
  for (const item of equipped) if (!(item.hidden && canHide(item.slot))) out[item.slot] = { icon: item.icon, ref: item.ref, rarity: item.rarity };
  return out;
}

/**
 * Stable string for an outfit, for caching whatever is drawn from it. A piece is drawn from its ref (and, for a
 * class's own clothes or a lantern helm, its icon), so both are in it: two bases can share an icon.
 */
export function outfitKey(outfit: Outfit | undefined): string {
  if (!outfit) return "";
  return SLOTS.map((s) => (outfit[s] ? `${outfit[s]!.ref}/${outfit[s]!.icon}:${outfit[s]!.rarity[0]}` : "-")).join(",") + (outfit.appearance ? `|${appearanceKey(outfit.appearance)}` : "");
}
