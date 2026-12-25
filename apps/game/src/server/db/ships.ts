// The crew's ship in D1 (packages/world/src/voyage/ships.ts has the ships and
// the rules).
//
// Which ships a crew owns is not stored apart: every crew has the Sloop, and
// the bigger ones are crew projects, owned once built (crew_projects). The
// crew sails the best of them. What is kept here, in crew_ships, is how each
// ship's hull stands: a row from the first time it is written, and a sound
// hull where there is none. Nothing wears a hull yet (the sea encounters
// will); this file reads it, and mends it with a hero's wood.

import { checkMend, cleanHull, crewShip, projectById, shipById, type CrewShip, type ShipDef } from "@heylets/world";
import { purseOf } from "../purse";
import { payStatements } from "./spending";

/** The ship a crew sails (the best it owns) and how her hull stands. */
export async function shipOf(db: D1Database, crewId: string): Promise<{ ship: ShipDef; hull: number }> {
  const [built, hulls] = await db.batch([
    db.prepare("SELECT project_id FROM crew_projects WHERE crew_id = ? AND built_at IS NOT NULL").bind(crewId),
    db.prepare("SELECT ship_id, hull FROM crew_ships WHERE crew_id = ?").bind(crewId),
  ]);
  const ship = crewShip((built.results as { project_id: string }[]).map((r) => r.project_id).filter((id) => !!projectById(id)));
  const row = (hulls.results as { ship_id: string; hull: number }[]).find((r) => r.ship_id === ship.id);
  return { ship, hull: cleanHull(ship, row?.hull) };
}

/**
 * A voyage has worn a ship's hull by `damage` (how much less she came home with than she set out with): taken off
 * what the yard has for her, never below nothing. Off whatever stands now, so mending done while she was out is kept.
 */
export function wearStatements(db: D1Database, crewId: string, shipId: string, damage: number): D1PreparedStatement[] {
  const ship = shipById(shipId);
  if (!ship || !(damage > 0)) return [];
  const worn = Math.round(damage);
  return [
    db
      .prepare(
        `INSERT INTO crew_ships (crew_id, ship_id, hull, updated_at) VALUES (?1, ?2, MAX(0, ?3 - ?4), ?5)
         ON CONFLICT(crew_id, ship_id) DO UPDATE SET hull = MAX(0, crew_ships.hull - ?4), updated_at = ?5`,
      )
      .bind(crewId, ship.id, ship.hull, worn, Date.now()),
  ];
}

/** Wear her now (wearStatements), on its own. */
export async function wearShip(db: D1Database, crewId: string, shipId: string, damage: number): Promise<void> {
  const worn = wearStatements(db, crewId, shipId, damage);
  if (worn.length > 0) await db.batch(worn);
}

/** A crew's ship as its Harbor is told of it. */
export async function crewShipState(db: D1Database, crewId: string): Promise<CrewShip> {
  const { ship, hull } = await shipOf(db, crewId);
  return { id: ship.id, hull };
}

/**
 * Mend the crew's ship with the player's own wood: as much as her hull needs, or as far as their wood goes. Says
 * how much wood went and how her hull stands, or why nothing was mended.
 *
 * The write is one batch, and both halves of it or neither: the hull is written only if it still stands as it was
 * read and the player still holds the wood, and the wood is taken only if that write was made (it is known by its
 * time). So a second press, or a crewmate mending at the same moment, cannot spend wood for nothing.
 */
export async function mendShip(db: D1Database, crewId: string, playerId: string): Promise<{ error: string } | { wood: number; ship: CrewShip }> {
  const [{ ship, hull }, purse] = await Promise.all([shipOf(db, crewId), purseOf(db, playerId)]);
  // The wood is the mender's party's between them (purse.ts).
  const check = checkMend(ship, hull, purse.resources.wood ?? 0);
  if (!check.ok) return { error: check.error };
  const at = Date.now();
  // The wood is taken only while her hull is as it was read, and the hull mended only if it was. The crew's id is ours
  // and the ship's the catalogue's, so both can be written into the guard.
  const text = (v: string) => `'${v.replace(/'/g, "''")}'`;
  const asRead = `COALESCE((SELECT hull FROM crew_ships WHERE crew_id = ${text(crewId)} AND ship_id = ${text(ship.id)}), ${Math.floor(ship.hull)}) = ${Math.floor(hull)}`;
  const res = await db.batch([
    ...(await payStatements(db, playerId, { resources: { wood: check.wood } }, asRead)),
    db
      .prepare(
        `INSERT INTO crew_ships (crew_id, ship_id, hull, updated_at)
         SELECT ?1, ?2, ?3, ?4 WHERE changes() > 0
         ON CONFLICT(crew_id, ship_id) DO UPDATE SET hull = excluded.hull, updated_at = excluded.updated_at`,
      )
      .bind(crewId, ship.id, check.hull, at),
  ]);
  if (res[res.length - 1].meta.changes === 0) return { error: "Someone else was mending her, or your wood changed. Look again." };
  return { wood: check.wood, ship: await crewShipState(db, crewId) };
}
