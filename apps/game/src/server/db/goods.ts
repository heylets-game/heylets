// What a hero is given, written to D1: the one way anything reaches a pack, a purse or a hut, whoever gives it (a shop, a
// job done, a catch, a trade, a won fight). What is taken from them, and by what rules a price is split over a party, is
// spending.ts.

import { FURNISHINGS, RESOURCE_KINDS, type ItemDef, type Resources } from "@heylets/world";
import { insertItemStatement, newFurnishingCrewSql, now } from "./rows";

/** Everything a hero can be given. Amounts of nothing, or less, are left out. */
export interface Goods {
  gold?: number;
  resources?: Resources;
  /** What stacks in the pack beside the materials: things to drink or throw, and charters (as `charterItem` names them), so many of each kind. */
  items?: Partial<Record<string, number>>;
  /** Gear, unworn: into the pack, or the container at home `storedIn`. Nothing here looks at the room there is. */
  gear?: { item: ItemDef; storedIn?: number | null };
  /** A new furnishing, unplaced, in the hut of the world they are in now (a boat: in every world). Named as the catalogue has it, unless said. */
  furnishing?: { defId: string; label?: string };
  /** A blueprint they know from now on. */
  blueprint?: string;
}

/** SQL, true if the statement before this one in the batch changed a row: what follows a price that was paid, or a claim that was made. */
export const IF_DONE = "changes() > 0";

/** A value of ours (an id from the database, a token, a kind from the catalogue) written into SQL as text. Never a request's own. */
export const sqlText = (v: string) => `'${v.replace(/'/g, "''")}'`;

/**
 * Statements that give `goods` to a hero, each only if `when` holds: SQL in which ?1 is the hero, and anything else is
 * written in (sqlText). Given IF_DONE they are a chain, each running only if the one before it changed a row, so the
 * last one's changes say whether all of it was given, and a statement after them can go on with the chain. (A blueprint
 * they know already changes nothing, so it comes last.) With nothing to give there are no statements.
 */
export function giveStatements(db: D1Database, heroId: string, goods: Goods, when = "1"): D1PreparedStatement[] {
  const out: D1PreparedStatement[] = [];
  const gold = Math.floor(goods.gold ?? 0);
  if (gold > 0) out.push(db.prepare(`UPDATE characters SET gold = gold + ?2 WHERE player_id = ?1 AND ${when}`).bind(heroId, gold));
  const stack = (table: "resources" | "consumables", kind: string, n: number | undefined) => {
    const qty = Math.floor(n ?? 0);
    if (qty > 0) out.push(db.prepare(`INSERT INTO ${table} (player_id, kind, qty) SELECT ?1, ?2, ?3 WHERE ${when} ON CONFLICT(player_id, kind) DO UPDATE SET qty = qty + excluded.qty`).bind(heroId, kind, qty));
  };
  for (const kind of RESOURCE_KINDS) stack("resources", kind, goods.resources?.[kind]);
  for (const [kind, n] of Object.entries(goods.items ?? {})) stack("consumables", kind, n);
  if (goods.gear) out.push(insertItemStatement(db, heroId, goods.gear.item, { storedIn: goods.gear.storedIn, when }));
  if (goods.furnishing) {
    const { defId, label } = goods.furnishing;
    out.push(
      db
        .prepare(`INSERT INTO furnishings (player_id, def_id, label, meta_json, created_at, crew_id) SELECT ?1, ?2, ?3, '{}', ?4, ${newFurnishingCrewSql("?1", "?2")} WHERE ${when}`)
        .bind(heroId, defId, label ?? FURNISHINGS[defId].name, now()),
    );
  }
  if (goods.blueprint) out.push(db.prepare(`INSERT OR IGNORE INTO blueprints (player_id, blueprint_id) SELECT ?1, ?2 WHERE ${when}`).bind(heroId, goods.blueprint));
  return out;
}
