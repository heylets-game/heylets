// The party's bags: a player's party (party.ts) are all their own heroes, so what one carries can be handed to another
// straight away, with no trade to agree. The sea bag's party window (client/PartyBags.tsx) shows every other hero's
// pack and moves things between any two of them.
//
// What moves: a piece of gear from a pack (not worn, not stored at home), or so many of a stack: a material
// (`resources`), or something to drink or throw, or a charter (`consumables`). Each move is one batch, as the town
// chest's are (townchest.ts): the first statement takes the thing from the giver only if the taker's pack has room for
// it, and the second gives it only if the first did something. So nothing is made or lost, whatever else happens at once.
//
// Not while either of the two is in a fight: what is in a pack there is what a fight draws on.

import { RESOURCE_KINDS, STACK_MAX, STONE_ITEM, THROWABLE_KINDS, itemCells, type CarryState } from "@gantt-quest/world";
import { consumablesOf } from "./consumables";
import { carryState, carriedSql, getCharacter, getInventory, rowToItem, type InventoryRow } from "./db";
import { lodestonesOf, type HeldStone } from "./lodestones";
import { partyOf } from "./party";
import { PRESENCE_STALE_MS } from "./zones";

/** Another hero's pack, as the party window shows it: what `/api/me` says of the hero's own. */
export interface PartyPack {
  id: string;
  name: string;
  classId: string;
  level: number;
  /** Their gear in the pack (not worn, not stored at home). */
  inventory: InventoryRow[];
  materials: Record<string, number>;
  consumables: Record<string, number>;
  lodestones: HeldStone[];
  carry: CarryState | null;
}

/** Every other hero in `playerId`'s party, oldest first, with their packs. */
export async function partyPacks(db: D1Database, playerId: string): Promise<PartyPack[]> {
  const ids = await partyOf(db, playerId);
  const packs = await Promise.all(
    ids.map(async (id) => {
      const [c, inventory, carry, held, consumables, lodestones] = await Promise.all([
        getCharacter(db, id),
        getInventory(db, id),
        carryState(db, id),
        db.prepare("SELECT kind, qty FROM resources WHERE player_id = ? AND qty > 0").bind(id).all<{ kind: string; qty: number }>(),
        consumablesOf(db, id),
        lodestonesOf(db, id),
      ]);
      if (c?.status !== "active") return null;
      return {
        id, name: c.name, classId: c.class_id, level: c.level,
        inventory: inventory.filter((r) => !r.equipped),
        materials: Object.fromEntries(held.results.map((r) => [r.kind, r.qty])),
        consumables: consumables as Record<string, number>, lodestones, carry,
      } satisfies PartyPack;
    }),
  );
  return packs.filter((p): p is PartyPack => p !== null);
}

/** What a move asks for: who gives, who takes, and a piece of gear by its id or so many of a kind of stack. */
export interface PartyMove {
  from: unknown;
  to: unknown;
  item?: unknown;
  kind?: unknown;
  qty?: unknown;
}

const whole = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);
/** The table a kind of stack is kept in: a material's, or (to drink or throw, a charter) the consumables'. Null for anything else. */
function tableOf(kind: string): "resources" | "consumables" | null {
  if ((RESOURCE_KINDS as readonly string[]).includes(kind)) return "resources";
  if ((THROWABLE_KINDS as readonly string[]).includes(kind) || kind === STONE_ITEM || kind.startsWith(`${STONE_ITEM}:`)) return "consumables";
  return null;
}

/** Whether a hero is in a fight on a map now. */
async function fighting(db: D1Database, id: string): Promise<boolean> {
  const row = await db.prepare("SELECT fighting FROM zone_presence WHERE player_id = ? AND seen_at > ?").bind(id, Date.now() - PRESENCE_STALE_MS).first<{ fighting: number }>();
  return !!row?.fighting;
}

/**
 * Move one thing between two heroes of `playerId`'s party (the hero acted as among them). Returns null when it is
 * done, or a sentence saying why it was not.
 */
export async function movePartyThing(db: D1Database, playerId: string, ask: PartyMove): Promise<string | null> {
  const { from, to } = ask;
  if (typeof from !== "string" || typeof to !== "string" || from === to) return "Say which two of your heroes to move it between.";
  const party = new Set([playerId, ...(await partyOf(db, playerId))]);
  if (!party.has(from) || !party.has(to)) return "Both of them have to be in your party.";
  const [giver, taker, room] = await Promise.all([getCharacter(db, from), getCharacter(db, to), carryState(db, to)]);
  if (giver?.status !== "active" || taker?.status !== "active" || !room) return "Both of them have to be in your party.";
  if ((await Promise.all([fighting(db, from), fighting(db, to)])).some(Boolean)) return "Not in the middle of a fight.";
  const full = `${taker.name}'s pack has no room for it.`;

  if (ask.item !== undefined) {
    if (!whole(ask.item)) return "No such thing.";
    const row = await db.prepare("SELECT * FROM inventory WHERE id = ? AND player_id = ?").bind(ask.item, from).first<InventoryRow>();
    if (!row || row.stored_in !== null) return `${giver.name} does not have that in their pack.`;
    if (row.equipped) return `${giver.name} is wearing that: take it off first.`;
    const cells = itemCells(rowToItem(row));
    // Taken out of the giver's pack and into the taker's in one statement, only while the taker has room.
    const res = await db
      .prepare(`UPDATE inventory SET player_id = ?1 WHERE id = ?2 AND player_id = ?3 AND equipped = 0 AND stored_in IS NULL AND ${carriedSql("?1")} + ?4 <= ?5`)
      .bind(to, row.id, from, cells, room.limit)
      .run();
    return res.meta.changes ? null : full;
  }

  if (typeof ask.kind !== "string") return "Say what to move.";
  const table = tableOf(ask.kind);
  if (!table) return "That cannot be moved.";
  const have = await db.prepare(`SELECT qty FROM ${table} WHERE player_id = ? AND kind = ?`).bind(from, ask.kind).first<{ qty: number }>();
  const qty = ask.qty === undefined ? (have?.qty ?? 0) : ask.qty;
  if (!whole(qty) || qty < 1) return "Say how many.";
  if ((have?.qty ?? 0) < qty) return `${giver.name} does not have that many.`;
  // The squares the taker's stacks of it would fill, more than now (a stack holds STACK_MAX), counted in the same
  // statement that takes them from the giver.
  // Whole numbers throughout: a count bound from JavaScript may arrive as a REAL, and turn the division into a fraction.
  const slots = (n: string) => `((CAST(${n} AS INTEGER) + ${STACK_MAX - 1}) / ${STACK_MAX})`;
  const theirs = `COALESCE((SELECT qty FROM ${table} WHERE player_id = ?4 AND kind = ?2), 0)`;
  const [took] = await db.batch([
    db
      .prepare(
        `UPDATE ${table} SET qty = qty - ?3 WHERE player_id = ?1 AND kind = ?2 AND qty >= ?3
           AND ${carriedSql("?4")} + ${slots(`${theirs} + ?3`)} - ${slots(theirs)} <= ?5`,
      )
      .bind(from, ask.kind, qty, to, room.limit),
    db
      .prepare(`INSERT INTO ${table} (player_id, kind, qty) SELECT ?1, ?2, ?3 WHERE changes() > 0 ON CONFLICT(player_id, kind) DO UPDATE SET qty = qty + excluded.qty`)
      .bind(to, ask.kind, qty),
  ]);
  return took.meta.changes ? null : full;
}
