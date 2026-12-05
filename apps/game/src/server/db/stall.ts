// The market stall in D1: gear and foraged materials sold to it, and the
// day's stock bought from it. (Furniture bought and sold there is with the
// rest of what a hut costs, in spending.ts.)

import { STALL_BUYS, carryProblem, itemCells, sellMaterialProblem, sellPrice, shopStock, type ResourceKind, type ShopEntry } from "@gantt-quest/world";
import { getCharacter } from "./characters";
import { carryState, keptAtHome, packHasRoomSql } from "./inventory";
import { now, paidItemStatement, rowToItem, type InventoryRow } from "./rows";
import { partyGold, purseHeroes, purseOf } from "../purse";
import { inAFight } from "../zones";
import { payStatements, sellFromParty } from "./spending";

/**
 * Sell an unequipped item to the market stall, out of the pack of any hero of the seller's party (purse.ts): the party
 * sells together as it buys together. The gold goes to the hero selling. Returns the gold paid, or an error message.
 */
export async function sellItem(db: D1Database, playerId: string, itemId: number): Promise<number | string> {
  const heroes = await purseHeroes(db, playerId);
  const marks = heroes.map((_, i) => `?${i + 2}`).join(", ");
  const row = await db.prepare(`SELECT *, player_id AS owner FROM inventory WHERE id = ?1 AND player_id IN (${marks}) AND stored_in IS NULL`).bind(itemId, ...heroes).first<InventoryRow & { owner: string }>();
  if (!row) return (await keptAtHome(db, playerId, itemId)) ?? "No such item.";
  if (row.equipped) return "Unequip it first.";
  // What a hero in a fight carries is what the fight draws on (as with moving it between packs, partybags.ts).
  if (row.owner !== playerId && (await inAFight(db, row.owner))) return "Not while they are in the middle of a fight.";
  const gold = sellPrice(rowToItem(row));
  const res = await db.batch([
    db.prepare("DELETE FROM inventory WHERE id = ? AND player_id = ? AND equipped = 0 AND stored_in IS NULL").bind(itemId, row.owner),
    db.prepare("UPDATE characters SET gold = gold + ? WHERE player_id = ? AND changes() > 0").bind(gold, playerId),
  ]);
  return res[0].meta.changes > 0 ? gold : "No such item.";
}

/**
 * Sell foraged materials to the market stall, out of the packs of the seller's whole party (sellFromParty). Returns
 * the gold paid, or an error. The price is the catalogue's.
 */
export async function sellMaterial(db: D1Database, playerId: string, kind: unknown, qty: unknown): Promise<number | string> {
  const [c, purse] = await Promise.all([getCharacter(db, playerId), purseOf(db, playerId)]);
  if (c?.status !== "active") return "Create a character first.";
  const problem = sellMaterialProblem(kind, qty, purse.resources);
  if (problem) return problem;
  const k = kind as ResourceKind;
  const n = qty as number;
  const gold = STALL_BUYS[k]! * n;
  return (await sellFromParty(db, playerId, { [k]: n }, gold)) ? gold : "You no longer have that many.";
}

// ---------- the market stall ----------

const DAY_MS = 24 * 60 * 60_000;

export interface ShopView {
  /** Epoch ms when the stock next changes. */
  refreshAt: number;
  entries: (ShopEntry & { bought: boolean })[];
}

export async function getShop(db: D1Database, playerId: string): Promise<ShopView | null> {
  const c = await getCharacter(db, playerId);
  if (!c || c.status !== "active") return null;
  const day = Math.floor(now() / DAY_MS);
  const bought = await db.prepare("SELECT idx FROM shop_purchases WHERE player_id = ? AND day = ?").bind(playerId, day).all<{ idx: number }>();
  const taken = new Set(bought.results.map((r) => r.idx));
  return {
    refreshAt: (day + 1) * DAY_MS,
    entries: shopStock(`${playerId}|${day}`, c.class_id, c.island_tier).map((e) => ({ ...e, bought: taken.has(e.index) })),
  };
}

/** Buy one entry of today's stock. The stock is re-derived here, so the client cannot name its own item or price. */
export async function buyShopItem(db: D1Database, playerId: string, index: number): Promise<string | null> {
  const [shop, c, carry] = await Promise.all([getShop(db, playerId), getCharacter(db, playerId), carryState(db, playerId)]);
  const entry = shop?.entries.find((e) => e.index === index);
  if (!shop || !c || !carry || !entry) return "The stall has nothing like that.";
  if (entry.bought) return "Already sold.";
  if ((await partyGold(db, playerId)) < entry.price) return "Not enough gold.";
  const cells = itemCells(entry.item);
  const full = carryProblem(carry, cells);
  if (full) return full;
  const day = Math.floor(now() / DAY_MS);
  try {
    // The price (out of the party's purse) checks the gold and the room in the
    // pack again; the purchase is recorded only if it was paid, and the item
    // given only if it was recorded. The purchase row's primary key makes a
    // double-buy fail the whole batch.
    const res = await db.batch([
      ...(await payStatements(db, playerId, { gold: entry.price }, packHasRoomSql(carry.limit, cells))),
      db.prepare("INSERT INTO shop_purchases (player_id, day, idx) SELECT ?1, ?2, ?3 WHERE changes() > 0").bind(playerId, day, index),
      paidItemStatement(db, playerId, entry.item),
    ]);
    if (res[res.length - 1].meta.changes === 0) {
      // Gold or room went elsewhere between the check and the batch: nothing happened.
      const fresh = await carryState(db, playerId);
      return (fresh && carryProblem(fresh, cells)) || "Not enough gold.";
    }
  } catch {
    return "Already sold.";
  }
  return null;
}
