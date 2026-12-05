// The Lapidary in D1 (packages/world/src/lapidary.ts): what its keeper does
// that is not work on a lodestone. Cutting and working lodestones is in
// lodestones.ts; here she buys gems.

import { GEM_PRICE, sellGemsProblem } from "@gantt-quest/world";
import { getCharacter, sellFromParty } from "./db";
import { purseOf } from "./purse";

/**
 * Sell gems to the lapidary, out of the packs of the seller's whole party (sellFromParty). Returns the gold paid, or
 * why not. The price is the catalogue's.
 */
export async function sellGems(db: D1Database, playerId: string, qty: unknown): Promise<number | string> {
  const [c, purse] = await Promise.all([getCharacter(db, playerId), purseOf(db, playerId)]);
  if (c?.status !== "active") return "Create a character first.";
  const problem = sellGemsProblem(qty, purse.resources);
  if (problem) return problem;
  const n = qty as number;
  const gold = GEM_PRICE * n;
  return (await sellFromParty(db, playerId, { gem: n }, gold)) ? gold : "You no longer have that many.";
}
