// What gear costs and sells for, and the market stall's stock for a hero on a day.

import { makeRng, seedFromString } from "../rng";
import { type ItemDef, SLOTS } from "./item";
import { rollItem } from "./make";
import { type Rarity, rarityIndex } from "./rarity";
import { ratingSpent } from "./roll";

const RARITY_PRICE = [20, 45, 100, 220, 500];

/** The stall's price for a piece of `rarity` carrying `rating` points of gear rating: the rarity's base, and 10 for each point. */
export function listPrice(rarity: Rarity, rating: number): number {
  return Math.round(RARITY_PRICE[rarityIndex(rarity)] + rating * 10);
}

/** What a piece costs at the stall: by its rarity, and 10 for each point of gear rating it carries (ratingSpent). */
export function itemPrice(item: ItemDef): number {
  return listPrice(item.rarity, ratingSpent(item));
}

/** What the market stall pays for an item. */
export function sellPrice(item: ItemDef): number {
  return Math.floor(itemPrice(item) * 0.3);
}

/** The rarest gear any shop sells: never a legendary piece. */
export const SHOP_TOP_RARITY: Rarity = "epic";

export interface ShopEntry {
  index: number;
  item: ItemDef;
  price: number;
}

/**
 * The market stall's stock for one player on one day: one item per slot, none legendary, at the buyer's island tier (the highest tier
 * of island they have helped clear: world zone/clearing.ts). Deterministic in the seed, so the server can re-derive it
 * to check a purchase instead of storing it.
 */
export function shopStock(seed: string, classId: string, tier: number): ShopEntry[] {
  const rng = makeRng(seedFromString(`shop|${seed}`));
  return SLOTS.map((slot, index) => {
    const item = rollItem(rng, classId, 0.3, tier, slot, { guns: false, maxRarity: SHOP_TOP_RARITY });
    return { index, item, price: itemPrice(item) };
  });
}
