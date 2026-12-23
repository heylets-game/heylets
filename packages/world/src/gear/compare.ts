// How one piece of gear stands against another: its gear budget and the verdict on the item card (better, worse, a trade).

import { STAT_KEYS } from "../progression";
import type { ItemDef } from "./item";
import { rarityIndex } from "./rarity";
import { profileOfRef } from "./refs";
import { profileRating } from "./roll";

/** A piece's gear budget: the rating it spends on its stats for its kind, rarity and tier (profileRating). */
export const gearBudget = (item: Pick<ItemDef, "ref" | "rarity" | "tier">): number => profileRating(profileOfRef(item.ref), rarityIndex(item.rarity), item.tier);

/** How a piece stands against what is in its slot now (gearVerdict). */
export type GearVerdict = "UPGRADE" | "DOWNGRADE" | "SIDEGRADE" | "SAME";

/**
 * How `candidate` stands against `current` (what would come off for it: comparedWith; a piece, or none), by their gear
 * budgets (gearBudget, added together for more than one) and rarities (the rarest of them): better in one and worse in
 * neither is an upgrade, worse in one and better in neither a downgrade, better in one and worse in the other a
 * sidegrade. Alike in both: the same piece, or else a sidegrade (other stats, another trait). Anything is an upgrade on
 * an empty slot.
 */
export function gearVerdict(candidate: ItemDef, current: ItemDef | readonly ItemDef[] | null): GearVerdict {
  const off = current === null ? [] : Array.isArray(current) ? (current as readonly ItemDef[]) : [current as ItemDef];
  if (off.length === 0) return "UPGRADE";
  const budget = Math.sign(gearBudget(candidate) - off.reduce((n, i) => n + gearBudget(i), 0));
  const rarity = Math.sign(rarityIndex(candidate.rarity) - Math.max(...off.map((i) => rarityIndex(i.rarity))));
  if (budget >= 0 && rarity >= 0 && budget + rarity > 0) return "UPGRADE";
  if (budget <= 0 && rarity <= 0 && budget + rarity < 0) return "DOWNGRADE";
  if (budget !== 0 || rarity !== 0) return "SIDEGRADE";
  const alike = (item: ItemDef) => JSON.stringify([item.ref, item.slot, STAT_KEYS.map((k) => item.statBonus[k] ?? 0), Object.entries(item.traits ?? {}).sort()]);
  return off.length === 1 && alike(candidate) === alike(off[0]) ? "SAME" : "SIDEGRADE";
}
