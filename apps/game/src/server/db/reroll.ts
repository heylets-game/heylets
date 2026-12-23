// Gear marked to be made again (world gear/reroll.ts): a player's, and their crew's in the town chest, the first time they
// come in after the change that marked it (routes/me.ts). The mark is 1, from before every item had a profile of its
// own or before the trait pools, off hands without traits and two-handed weapons at twice the stats (migration 0075
// marks every row): the piece is made again from its profile (rerollItem). The old smithy's steps (`upgrades`) are
// set to 0 with it: made again, a piece's stats are spent afresh, so nothing of them is left to take off.

import { canReroll, gearColumns, rerollItem } from "@heylets/world";
import { rowToItem, type InventoryRow } from "./rows";

/** A row of either table as read whole: a town chest row has no `hidden`, which reads as not hidden. */
type Marked = InventoryRow & { reroll?: number };

/** Rows already logged as having no profile, so a row that stays marked is logged once per isolate, not on every visit. */
const warned = new Set<string>();

/** Statements that write each marked row of `table` back as re-rolled, unmarking it. Only a row still marked the same is written. */
function rewrites(db: D1Database, table: "inventory" | "town_gear", rows: Marked[]): D1PreparedStatement[] {
  const out: D1PreparedStatement[] = [];
  for (const row of rows) {
    const mark = row.reroll ?? 1;
    const worn = rowToItem(row);
    // A piece with no profile (a ref nothing knows) cannot be made again: it keeps its mark, so it is tried again the next time.
    if (!canReroll(worn)) {
      if (!warned.has(`${table}:${row.id}`)) {
        warned.add(`${table}:${row.id}`);
        console.warn("reroll:no-profile", { table, id: row.id, ref: row.ref });
      }
      continue;
    }
    const item = rerollItem(worn, row.id);
    const c = gearColumns(item);
    out.push(
      db
        .prepare(`UPDATE ${table} SET stat_bonus_json = ?, traits_json = ?, tier = ?, upgrades = 0, reroll = 0 WHERE id = ? AND reroll = ?`)
        .bind(JSON.stringify(item.statBonus), c.traits_json, item.tier, row.id, mark),
    );
  }
  return out;
}

/**
 * Re-roll the marked gear `playerId` owns (worn, carried or stored at home) and, if they are in crew `crewId`, the
 * marked gear in that crew's town chest. True if anything was re-rolled, so the caller reads it again.
 */
export async function rerollOldGear(db: D1Database, playerId: string, crewId: string | null): Promise<boolean> {
  const [mine, chest] = await Promise.all([
    db.prepare("SELECT * FROM inventory WHERE player_id = ? AND reroll > 0").bind(playerId).all<Marked>(),
    crewId
      ? db.prepare("SELECT * FROM town_gear WHERE reroll > 0 AND tab_id IN (SELECT id FROM town_tabs WHERE crew_id = ?)").bind(crewId).all<Marked>()
      : Promise.resolve({ results: [] as Marked[] }),
  ]);
  const own = rewrites(db, "inventory", mine.results);
  const all = [...own, ...rewrites(db, "town_gear", chest.results)];
  if (all.length === 0) return false;
  await db.batch(all);
  return own.length > 0;
}
