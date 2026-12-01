// Lodestones in D1 (packages/world/src/lodestone.ts): a hero's own, carried
// in the pack. They are kept with what there is to drink or throw (the
// `consumables` table: a kind and how many), each kind of stone its own
// kind of item, so they stack, take a square of the pack a stack, and are
// counted toward what the pack holds like anything else in it (carriedSql
// in db/inventory.ts). Nothing here reads them as something to drink or throw:
// `consumablesOf` passes over any kind it does not know.

import {
  PLAIN_STONE_COST,
  STONE_ITEM,
  addedSlots,
  attuneCost,
  attuneProblem,
  attuned,
  cleanStone,
  fuse,
  fuseProblem,
  makeRng,
  reroll,
  rerollCost,
  rerollProblem,
  stoneItem,
  stoneKey,
  stoneOfItem,
  temperCost,
  temperProblem,
  tempered,
  type Lodestone,
  type ZoneMod,
  type ZoneModId,
} from "@gantt-quest/world";
import { carryState, packHasRoomSql, payStatements, spendStatements } from "./db";
import { holdingsOf, shareCost, type Cost } from "./purse";

export interface HeldStone {
  stone: Lodestone;
  qty: number;
}

/** The lodestones in a hero's pack: each kind they hold and how many, the ones that carry most first. */
export async function lodestonesOf(db: D1Database, playerId: string): Promise<HeldStone[]> {
  const rows = await db
    .prepare("SELECT kind, qty FROM consumables WHERE player_id = ?1 AND qty > 0 AND (kind = ?2 OR kind LIKE ?3)")
    .bind(playerId, STONE_ITEM, `${STONE_ITEM}:%`)
    .all<{ kind: string; qty: number }>();
  return rows.results
    .flatMap((r) => {
      const stone = stoneOfItem(r.kind);
      return stone ? [{ stone, qty: r.qty }] : [];
    })
    .sort((a, b) => b.stone.length - a.stone.length || stoneKey(a.stone).localeCompare(stoneKey(b.stone)));
}

/** A statement that puts a lodestone in a hero's pack: one found in a bounty. */
export function gainStone(db: D1Database, playerId: string, stone: Lodestone): D1PreparedStatement {
  return db.prepare("INSERT INTO consumables (player_id, kind, qty) VALUES (?1, ?2, 1) ON CONFLICT(player_id, kind) DO UPDATE SET qty = qty + 1").bind(playerId, stoneItem(stone));
}

/** The charters in every pack of `playerId`'s party between them (purse.ts): what they can lay in a slot or work at the bench. */
export async function partyLodestones(db: D1Database, playerId: string): Promise<HeldStone[]> {
  const counts = new Map<string, number>();
  for (const h of await holdingsOf(db, playerId, "all")) for (const [kind, n] of Object.entries(h.items)) counts.set(kind, (counts.get(kind) ?? 0) + n);
  return [...counts]
    .flatMap(([kind, qty]) => {
      const stone = stoneOfItem(kind);
      return stone && qty > 0 ? [{ stone, qty }] : [];
    })
    .sort((a, b) => b.stone.length - a.stone.length || stoneKey(a.stone).localeCompare(stoneKey(b.stone)));
}

/** Take one lodestone out of the packs of a hero's party (their own first, purse.ts). False if none of them holds one like it. */
export async function spendStone(db: D1Database, playerId: string, stone: Lodestone): Promise<boolean> {
  const [paid] = await db.batch(await payStatements(db, playerId, { items: { [stoneItem(stone)]: 1 } }));
  return paid.meta.changes > 0;
}

/**
 * Draw up a blank charter (a plain lodestone) from fur and wood (the party's, purse.ts), into the pack. The materials are taken and the stone gained in
 * one batch, which checks again that the materials are there and (for the first of a stack, which takes a
 * square) that the pack has the room. Returns why not, or null once it is in the pack.
 */
export async function cutStone(db: D1Database, playerId: string): Promise<string | null> {
  const [carry, held] = await Promise.all([carryState(db, playerId), lodestonesOf(db, playerId)]);
  const plain = held.find((h) => h.stone.length === 0)?.qty ?? 0;
  const squares = addedSlots(plain, 1);
  const spend = await payStatements(db, playerId, { resources: PLAIN_STONE_COST }, squares > 0 && carry ? packHasRoomSql(carry.limit, squares) : "1");
  const res = await db.batch([
    ...spend,
    db.prepare("INSERT INTO consumables (player_id, kind, qty) SELECT ?1, ?2, 1 WHERE changes() > 0 ON CONFLICT(player_id, kind) DO UPDATE SET qty = qty + 1").bind(playerId, STONE_ITEM),
  ]);
  return res[spend.length].meta.changes > 0 ? null : "You have not the fur and wood for it, or the room in your pack.";
}

// ---------- the bench: working the stones in a pack into others (packages/world/src/stonecraft.ts) ----------

const dice = () => makeRng(Math.floor(Math.random() * 2 ** 31));
const NO_LONGER = "You no longer have what that takes, or the room in your pack for what it makes.";

/**
 * Statements for a piece of bench work: they take `cost` and the stones used (`used`: how many of each kind go in,
 * as items) out of the party's packs, the hero's own first (purse.ts), and put the stone made into the hero's pack,
 * all or nothing, and only if the pack will have room for it. The kinds are written into the SQL as text, and are
 * only ever ones `stoneItem` made of a clean stone.
 */
async function benchStatements(db: D1Database, playerId: string, used: Map<string, number>, made: Lodestone, cost: Cost = {}): Promise<D1PreparedStatement[]> {
  const [carry, held, shares] = await Promise.all([carryState(db, playerId), lodestonesOf(db, playerId), shareCost(db, playerId, { ...cost, items: Object.fromEntries(used) })]);
  const have = (kind: string) => held.find((h) => stoneItem(h.stone) === kind)?.qty ?? 0;
  // The squares the stone made will take, less the ones emptied by what goes in out of the hero's own pack.
  const mine = shares[0]?.id === playerId ? shares[0].items : {};
  const freed = Object.entries(mine).filter(([kind, n]) => have(kind) === n).length;
  const squares = addedSlots(have(stoneItem(made)) - (mine[stoneItem(made)] ?? 0), 1) - freed;
  return [
    ...spendStatements(db, shares, squares > 0 && carry ? packHasRoomSql(carry.limit, squares) : "1"),
    db.prepare("INSERT INTO consumables (player_id, kind, qty) SELECT ?1, ?2, 1 WHERE changes() > 0 ON CONFLICT(player_id, kind) DO UPDATE SET qty = qty + 1").bind(playerId, stoneItem(made)),
  ];
}

/** Fuse three lodestones from the party's packs into one that carries one more thing. Returns why not, or the stone made. */
export async function fuseStones(db: D1Database, playerId: string, raw: unknown): Promise<string | { made: Lodestone }> {
  const stones = (Array.isArray(raw) ? raw : []).map(cleanStone);
  if (stones.some((s) => !s)) return "That is no charter.";
  const problem = fuseProblem(stones as Lodestone[]);
  if (problem) return problem;
  const used = new Map<string, number>();
  for (const s of stones as Lodestone[]) used.set(stoneItem(s), (used.get(stoneItem(s)) ?? 0) + 1);
  const made = fuse(dice(), stones as Lodestone[]);
  // Nothing is paid but the stones.
  const res = await db.batch(await benchStatements(db, playerId, used, made));
  return res[res.length - 1].meta.changes > 0 ? { made } : NO_LONGER;
}

/** Add a chosen modifier to a lodestone from the pack, for gold and that modifier's material. Returns why not, or the stone made. */
export async function attuneStone(db: D1Database, playerId: string, raw: unknown, mod: unknown): Promise<string | { made: Lodestone }> {
  const stone = cleanStone(raw);
  if (!stone) return "That is no charter.";
  const problem = attuneProblem(stone, mod);
  if (problem) return problem;
  const made = attuned(stone, mod as ZoneModId);
  const cost = attuneCost(stone, mod as ZoneModId);
  const used = new Map([[stoneItem(stone), 1]]);
  const res = await db.batch(await benchStatements(db, playerId, used, made, cost));
  return res[res.length - 1].meta.changes > 0 ? { made } : NO_LONGER;
}

/** Raise one thing a lodestone from the pack carries by a rank, for gold, its material and gems. Returns why not, or the stone made. */
export async function temperStone(db: D1Database, playerId: string, raw: unknown, mod: unknown): Promise<string | { made: Lodestone }> {
  const stone = cleanStone(raw);
  if (!stone) return "That is no charter.";
  const problem = temperProblem(stone, mod);
  if (problem) return problem;
  const made = tempered(stone, mod as ZoneMod);
  const cost = temperCost(mod as ZoneMod);
  const used = new Map([[stoneItem(stone), 1]]);
  const res = await db.batch(await benchStatements(db, playerId, used, made, cost));
  return res[res.length - 1].meta.changes > 0 ? { made } : NO_LONGER;
}

/** For gold, change what a lodestone from the pack carries for as many other things. Returns why not, or the stone made. */
export async function rerollStone(db: D1Database, playerId: string, raw: unknown): Promise<string | { made: Lodestone }> {
  const stone = cleanStone(raw);
  if (!stone) return "That is no charter.";
  const problem = rerollProblem(stone);
  if (problem) return problem;
  const made = reroll(dice(), stone);
  const used = new Map([[stoneItem(stone), 1]]);
  const res = await db.batch(await benchStatements(db, playerId, used, made, { gold: rerollCost(stone) }));
  return res[res.length - 1].meta.changes > 0 ? { made } : NO_LONGER;
}
