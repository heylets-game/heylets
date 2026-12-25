// Bait and rods from the fishmonger: what a player has, buying more at his shack, and taking bait as it is used. The
// rules (prices, how much is carried, what is used when) are in packages/world/src/fishing.ts, and the rods' in
// packages/world/src/fishfight.ts.

import { BAIT_SALE, BOAT_SALE, RODS, baitBuyProblem, boatBuyProblem, bestRod, isBaitId, isBoatId, isRodId, rodBuyProblem, type BaitCounts, type BaitId, type RodId, type Vessel } from "@heylets/world";
import { getCharacter, giveStatements, IF_DONE, payStatements } from "./db";
import { ownedVessel } from "./fishmarket";
import { partyGold } from "./purse";

/** How much of each kind of bait a player has. */
export async function baitOf(db: D1Database, playerId: string): Promise<BaitCounts> {
  const rows = await db.prepare("SELECT kind, count FROM bait WHERE player_id = ? AND count > 0").bind(playerId).all<{ kind: string; count: number }>();
  const out: BaitCounts = {};
  for (const r of rows.results) if (isBaitId(r.kind)) out[r.kind] = r.count;
  return out;
}

/** The rods a player has bought (not the cane rod, which everyone has). */
export async function rodsOf(db: D1Database, playerId: string): Promise<RodId[]> {
  const rows = await db.prepare("SELECT kind FROM rods WHERE player_id = ?").bind(playerId).all<{ kind: string }>();
  return rows.results.map((r) => r.kind).filter(isRodId);
}

/** The best rod a player owns: what they fight fish with. */
export const ownedRod = async (db: D1Database, playerId: string): Promise<RodId> => bestRod(await rodsOf(db, playerId));

export interface BaitCounter {
  bait: BaitCounts;
  rods: RodId[];
  /** The best boat they own (crafted or bought), or null. */
  vessel: Vessel | null;
  gold: number;
}

/** What the counter shows: the bait, rods and boat a player has, and their party's gold (purse.ts). */
export async function baitCounter(db: D1Database, playerId: string): Promise<BaitCounter> {
  const [bait, rods, vessel, gold] = await Promise.all([baitOf(db, playerId), rodsOf(db, playerId), ownedVessel(db, playerId), partyGold(db, playerId)]);
  return { bait, rods, vessel, gold };
}

/**
 * Buy a boat: the same furnishing as one crafted at home, kept at the pier. The gold is taken, and the boat given, only
 * if the player can pay and has no such boat (nor a rowboat, for a barrel), in one batch.
 */
export async function buyBoat(db: D1Database, playerId: string, kind: unknown): Promise<BaitCounter | string> {
  if (!isBoatId(kind)) return "He doesn't sell that.";
  const [c, have] = await Promise.all([getCharacter(db, playerId), ownedVessel(db, playerId)]);
  if (c?.status !== "active") return "Create a character first.";
  const problem = boatBuyProblem(kind, have, await partyGold(db, playerId));
  if (problem) return problem;
  const price = BOAT_SALE[kind].price;
  // `kind` is one of the boats (isBoatId), so it can be written into the guard.
  const [paid] = await db.batch([
    ...(await payStatements(db, playerId, { gold: price }, `NOT EXISTS (SELECT 1 FROM furnishings WHERE player_id = ?1 AND (def_id = '${kind}' OR def_id = 'rowboat'))`)),
    ...giveStatements(db, playerId, { furnishing: { defId: kind } }, IF_DONE),
  ]);
  if (paid.meta.changes === 0) return "That didn't go through. Try again.";
  return baitCounter(db, playerId);
}

/** Buy a rod. The gold is taken, and the rod given, only if the player can pay and has not got it, in one batch. */
export async function buyRod(db: D1Database, playerId: string, kind: unknown): Promise<BaitCounter | string> {
  if (!isRodId(kind) || kind === "cane") return "He doesn't sell that.";
  const [c, owned] = await Promise.all([getCharacter(db, playerId), rodsOf(db, playerId)]);
  if (c?.status !== "active") return "Create a character first.";
  const problem = rodBuyProblem(kind, owned, await partyGold(db, playerId));
  if (problem) return problem;
  const price = RODS[kind].price;
  // `kind` is one of the rods (isRodId), so it can be written into the guard.
  const [paid] = await db.batch([
    ...(await payStatements(db, playerId, { gold: price }, `NOT EXISTS (SELECT 1 FROM rods WHERE player_id = ?1 AND kind = '${kind}')`)),
    db.prepare("INSERT INTO rods (player_id, kind) SELECT ?1, ?2 WHERE changes() > 0 ON CONFLICT(player_id, kind) DO NOTHING").bind(playerId, kind),
  ]);
  if (paid.meta.changes === 0) return "That didn't go through. Try again.";
  return baitCounter(db, playerId);
}

/**
 * Buy one lot of `kind` (a tin of worms, a pot of shrimp, a lure). The gold is taken, and the bait given, only if
 * the player can pay and has room for it, in one batch: two bought at once cannot both slip past the limit.
 */
export async function buyBait(db: D1Database, playerId: string, kind: unknown): Promise<BaitCounter | string> {
  if (!isBaitId(kind)) return "He doesn't sell that.";
  const [c, have] = await Promise.all([getCharacter(db, playerId), baitOf(db, playerId)]);
  if (c?.status !== "active") return "Create a character first.";
  const problem = baitBuyProblem(kind, have[kind] ?? 0, await partyGold(db, playerId));
  if (problem) return problem;
  const sale = BAIT_SALE[kind];
  // `kind` is one of the baits (isBaitId) and the numbers the catalogue's, so they can be written into the guard.
  const [paid] = await db.batch([
    ...(await payStatements(db, playerId, { gold: sale.price }, `COALESCE((SELECT count FROM bait WHERE player_id = ?1 AND kind = '${kind}'), 0) + ${sale.per} <= ${sale.max}`)),
    db
      .prepare("INSERT INTO bait (player_id, kind, count) SELECT ?1, ?2, ?3 WHERE changes() > 0 ON CONFLICT(player_id, kind) DO UPDATE SET count = count + ?3")
      .bind(playerId, kind, sale.per),
  ]);
  if (paid.meta.changes === 0) return "That didn't go through. Try again.";
  return baitCounter(db, playerId);
}

/** Take one of `kind`, if the statement before it in the same batch changed a row (the cast that used it was saved). */
export const spendBaitAfter = (db: D1Database, playerId: string, kind: BaitId): D1PreparedStatement =>
  db.prepare("UPDATE bait SET count = count - 1 WHERE player_id = ?1 AND kind = ?2 AND count > 0 AND changes() > 0").bind(playerId, kind);
