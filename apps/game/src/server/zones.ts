// Zones in D1: the row a ZoneRoom loads its map from and saves it back to.
// D1 is the system of record: the room's copy is a cache.

import { zoneCleared, type ZoneOptions, type ZoneState } from "@heylets/world";
import { currentCrewSql } from "./db/rows";

export interface ZoneRow {
  code: string;
  seed: string;
  options_json: string;
  state_json: string | null;
  /**
   * `lost`: a voyage whose ship was sunk. It is over, and was not won. `abandoned`: the crew let the map go (atlas.ts
   * `abandonMap`); it is over too, and stays so whatever the room saves after.
   */
  status: "open" | "fight" | "cleared" | "lost" | "abandoned";
  kind: ZoneKind;
  crew_id: string | null;
  /** On a zone the atlas made: the node of the crew's chart it was made for. */
  node: string | null;
}

/** What a zone is for: a map made in the dev toolbox, a crew's delve into the caves, or a landfall on a crew's chart (atlas.ts). */
export type ZoneKind = "dev" | "caves" | "atlas";

/** A crew's cave left alone this long is let go: going down again makes a fresh one. */
export const CAVE_IDLE_MS = 12 * 60 * 60_000;

/** What a zone is made for, and what is written in the same batch as it. */
export interface ZoneMaking {
  kind?: ZoneKind;
  crewId?: string | null;
  node?: string | null;
  /** Its price, as payStatements has it: the zone is made only if it was taken. */
  pay?: readonly D1PreparedStatement[];
  /** What else to write once it is made, given its code; each guarded with `changes() > 0`, as the zone itself is. */
  after?: (code: string) => D1PreparedStatement[];
}

/** Make a zone's row and return its code: four letters, no vowels, so codes never spell anything. Null, with nothing written, if its price could not be paid. */
export async function createZoneRow(db: D1Database, playerId: string, options: ZoneOptions, seed: string, making: ZoneMaking & { pay: readonly D1PreparedStatement[] }): Promise<string | null>;
export async function createZoneRow(db: D1Database, playerId: string, options: ZoneOptions, seed: string, making?: ZoneMaking & { pay?: undefined }): Promise<string>;
export async function createZoneRow(db: D1Database, playerId: string, options: ZoneOptions, seed: string, { kind = "dev", crewId = null, node = null, pay = [], after }: ZoneMaking = {}): Promise<string | null> {
  const alphabet = "BCDFGHJKLMNPQRSTVWXZ";
  const now = Date.now();
  for (let attempt = 0; attempt < 5; attempt++) {
    const bytes = crypto.getRandomValues(new Uint8Array(4));
    const code = [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
    try {
      const res = await db.batch([
        ...pay,
        db
          .prepare(`INSERT INTO zones (code, seed, options_json, status, created_by, created_at, updated_at, kind, crew_id, node) SELECT ?, ?, ?, 'open', ?, ?, ?, ?, ?, ? WHERE ${pay.length > 0 ? "changes() > 0" : "1"}`)
          .bind(code, seed, JSON.stringify(options), playerId, now, now, kind, crewId, node),
        ...(after?.(code) ?? []),
      ]);
      return res[pay.length].meta.changes > 0 ? code : null;
    } catch (err) {
      // The code is taken, and nothing was written: try another. Anything else is not for trying again here.
      if (!/UNIQUE constraint failed: zones\.code/i.test(err instanceof Error ? err.message : String(err))) throw err;
    }
  }
  throw new Error("could not allocate a zone code");
}

export async function getZoneRow(db: D1Database, code: string): Promise<ZoneRow | null> {
  return db.prepare("SELECT code, seed, options_json, state_json, status, kind, crew_id, node FROM zones WHERE code = ?").bind(code).first<ZoneRow>();
}

/** The crew's cave still being fought through: not cleared, and visited lately. Null if there is none. */
export async function openCave(db: D1Database, crewId: string): Promise<string | null> {
  const row = await db
    .prepare("SELECT code FROM zones WHERE crew_id = ? AND kind = 'caves' AND status NOT IN ('cleared', 'abandoned') AND updated_at > ? ORDER BY updated_at DESC LIMIT 1")
    .bind(crewId, Date.now() - CAVE_IDLE_MS)
    .first<{ code: string }>();
  return row?.code ?? null;
}

/**
 * Let a map go: it is over, and the crew's place on the chart is free to be set out for afresh. Only a map with no fight
 * on it and not already over. True if this is what let it go.
 */
export async function letGoZone(db: D1Database, code: string): Promise<boolean> {
  const res = await db.prepare("UPDATE zones SET status = 'abandoned', updated_at = ? WHERE code = ? AND status = 'open'").bind(Date.now(), code).run();
  return res.meta.changes > 0;
}

/** Presence older than this is taken for a room that went away without saying so. */
export const PRESENCE_STALE_MS = 12 * 60 * 60_000;

/** Whether a hero is in a fight on a map now: what is in their pack then is what the fight draws on. */
export async function inAFight(db: D1Database, id: string): Promise<boolean> {
  const row = await db.prepare("SELECT fighting FROM zone_presence WHERE player_id = ? AND seen_at > ?").bind(id, Date.now() - PRESENCE_STALE_MS).first<{ fighting: number }>();
  return !!row?.fighting;
}

// Presence is a courtesy to the roster, never a reason for a zone or the Harbor to fail: if it cannot be
// written or read (a database that has not had migration 0035 yet), that is logged and everything carries on.
const unwritten = (what: string) => (err: unknown) => console.warn(`zones:presence-${what}-failed`, { err: err instanceof Error ? err.message : String(err) });

/** A player is on this zone, in a fight or not. */
export async function setPresence(db: D1Database, playerId: string, code: string, fighting: boolean): Promise<void> {
  await db
    .prepare("INSERT INTO zone_presence (player_id, code, fighting, seen_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(player_id) DO UPDATE SET code = ?2, fighting = ?3, seen_at = ?4")
    .bind(playerId, code, fighting ? 1 : 0, Date.now())
    .run()
    .catch(unwritten("set"));
}

/** A player has left a zone (`code` given: only if that is still the one they are down as being on), or turned up somewhere else. */
export async function clearPresence(db: D1Database, playerId: string, code?: string): Promise<void> {
  const gone = code ? db.prepare("DELETE FROM zone_presence WHERE player_id = ? AND code = ?").bind(playerId, code) : db.prepare("DELETE FROM zone_presence WHERE player_id = ?").bind(playerId);
  await gone.run().catch(unwritten("clear"));
}

/** Whether a player is out on a zone right now (as opposed to in the Harbor). Not on one, if presence cannot be read. */
export async function onAZone(db: D1Database, playerId: string): Promise<boolean> {
  const row = await db
    .prepare("SELECT 1 AS here FROM zone_presence WHERE player_id = ? AND seen_at > ?")
    .bind(playerId, Date.now() - PRESENCE_STALE_MS)
    .first()
    .catch((err) => (unwritten("read")(err), null));
  return !!row;
}

/**
 * SQL for the crew a read is about. `THIS_CREW` is the crew whose id is bound; `CREW_OF_PLAYER` is the crew of the
 * player whose id is bound, for a read that starts from a player and would otherwise ask for their crew first: the
 * world they are in now (db/rows.ts currentCrewSql). In none, it names no crew and the read finds nobody.
 */
const THIS_CREW = "?";
const CREW_OF_PLAYER = currentCrewSql("?");
type WhichCrew = string;

async function presenceIn(db: D1Database, crew: WhichCrew, id: string): Promise<Map<string, { code: string; fighting: boolean }>> {
  const rows = await db
    .prepare(`SELECT p.player_id AS id, p.code, p.fighting FROM zone_presence p JOIN crew_members m ON m.player_id = p.player_id WHERE m.crew_id = ${crew} AND p.seen_at > ?`)
    .bind(id, Date.now() - PRESENCE_STALE_MS)
    .all<{ id: string; code: string; fighting: number }>()
    .then((r) => r.results, (err) => (unwritten("read")(err), []));
  return new Map(rows.map((p) => [p.id, { code: p.code, fighting: !!p.fighting }]));
}

/** Who of a crew is out on a zone, by player id. Nobody, if presence cannot be read. */
export async function crewPresence(db: D1Database, crewId: string): Promise<Map<string, { code: string; fighting: boolean }>> {
  return presenceIn(db, THIS_CREW, crewId);
}

export interface CrewPlace {
  id: string;
  name: string;
  classId: string;
  level: number;
  /** The zone they are on, or null if they are not on one (in the Harbor, or away). */
  zone: { code: string; fighting: boolean } | null;
  /** Walking the Harbor (or in one of its buildings) right now: set where the Harbor's room was asked. */
  town?: boolean;
}

async function placesIn(db: D1Database, crew: WhichCrew, id: string): Promise<CrewPlace[]> {
  const [members, away] = await Promise.all([
    db
      .prepare(`SELECT m.player_id AS id, c.name, c.class_id AS classId, c.level FROM crew_members m JOIN characters c ON c.player_id = m.player_id AND c.status = 'active' WHERE m.crew_id = ${crew} ORDER BY m.joined_at, m.player_id`)
      .bind(id)
      .all<{ id: string; name: string; classId: string; level: number }>(),
    presenceIn(db, crew, id),
  ]);
  return members.results.map((m) => ({ ...m, zone: away.get(m.id) ?? null }));
}

/** Everyone in a crew and where they are, for the roster shown on a zone. */
export async function crewPlaces(db: D1Database, crewId: string): Promise<CrewPlace[]> {
  return placesIn(db, THIS_CREW, crewId);
}

/**
 * The same for the crew a player is in, read without first asking which crew that is (nobody, for a player in
 * none): a zone's roster asks for it every few seconds.
 */
export async function crewPlacesOf(db: D1Database, playerId: string): Promise<CrewPlace[]> {
  return placesIn(db, CREW_OF_PLAYER, playerId);
}

/**
 * A teleport to crewmate `to`, as `me` would make it: the zone they are on (null for the Harbor), or why not.
 * Nobody drops into someone else's fight, and nobody slips out of their own that way: they flee it first.
 */
export function teleportTo(places: CrewPlace[], me: string, to: unknown): { zone: string | null; name: string } | { error: string; status: 400 | 409 } {
  const friend = places.find((m) => m.id === to);
  if (!friend || friend.id === me) return { error: "Pick a crewmate.", status: 400 };
  if (places.find((m) => m.id === me)?.zone?.fighting) return { error: "You are in a fight: flee it first, or see it through.", status: 409 };
  if (friend.zone?.fighting) return { error: `${friend.name} is in a fight. Wait for it to end, or walk in from the map.`, status: 409 };
  return { zone: friend.zone?.code ?? null, name: friend.name };
}

/** 'fight' while one is on, 'lost' for a voyage whose ship went down, 'cleared' once no enemy is left on the map (and, in a cave, nothing is left to open), else 'open'. */
export function zoneStatus(state: ZoneState): "open" | "fight" | "cleared" | "lost" {
  if (state.encounter) return "fight";
  if (state.voyage?.outcome === "sunk") return "lost";
  return zoneCleared(state) ? "cleared" : "open";
}

export function saveZoneStatement(db: D1Database, state: ZoneState): D1PreparedStatement {
  // A map the crew let go stays let go: the room saving after it (a hero's last step, the clock) must not reopen it.
  return db.prepare("UPDATE zones SET state_json = ?1, status = CASE WHEN status = 'abandoned' THEN status ELSE ?2 END, updated_at = ?3 WHERE code = ?4").bind(JSON.stringify(state), zoneStatus(state), Date.now(), state.code);
}
