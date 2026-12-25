// A party: several of one account's heroes, played together by one player.
//
// Each member is a hero of their own, as if played alone: their own sheet,
// pack, XP and share of the loot. What the party changes is only who walks
// onto a map together: every member comes onto it beside the hero the
// player went in as, on that player's one connection (zone-room.ts), and the
// player picks which of them they are acting as. A request names that hero
// (auth.ts heroAsked), so every other route reads `c.get("player")` as before.
//
// The party is changed only in town: not while any of it (or the hero being
// added or taken out) is out on a map.
//
// The party is kept on the account (players.party). The hero being played is
// always in it. On a map, only the members who are in the same world as that
// hero come along: adding a hero from another world brings them into this one.
//
// The hero being played can be taken out of it too (passLead): the lead passes to another of the party, whom the
// device plays from then on.
//
// A party is at most PARTY_MOST heroes, the one being played among them. A party
// already bigger than that (from before the limit) brings only its oldest along.

import { MAX_CREW, PARTY_MOST } from "@heylets/world";
import { crewFor, joinCrew, refreshHarbor, type Env } from "./db";
import { currentCrewSql, now } from "./db/rows";
import { onAZone } from "./zones";

/** Said when the party cannot be changed: one of them is out on a map. */
export const PARTY_IN_TOWN = "Change your party in the Harbor, not out on a map.";

/** Whether the party (the hero being played, the rest of it, and `heroId`) is all off the maps, so it can be changed. */
async function allInTown(db: D1Database, playerId: string, heroId: string): Promise<boolean> {
  const heroes = [...new Set([playerId, heroId, ...(await partyOf(db, playerId))])];
  return !(await Promise.all(heroes.map((id) => onAZone(db, id)))).some(Boolean);
}

/**
 * SQL for the id of the hero account `user` is playing: its most recently chosen finished hero, as a device with no
 * hero of its own picked plays (auth.ts playerForRequest). They are in the party whether flagged or not.
 */
const leadSql = (user: string) =>
  `(SELECT l.id FROM players l JOIN characters lc ON lc.player_id = l.id AND lc.status = 'active'
     WHERE l.user_id = ${user} ORDER BY l.last_played_at DESC, l.created_at, l.id LIMIT 1)`;

/**
 * The other heroes in `playerId`'s party who are in the same world as them now: the hero being played first, then the
 * rest oldest first. The hero being played is always in the party, flagged or not, so a new hero made and played beside
 * an old party shows in each flagged member's party too (not in that of a hero played alone on another device).
 * `member` asks only of a hero who is in it themselves (one walking for another in town). At most PARTY_MOST less one:
 * the rest of a party bigger than that stay behind.
 */
export async function partyOf(db: D1Database, playerId: string, member = false): Promise<string[]> {
  const rows = await db
    .prepare(
      `SELECT p.id FROM players p
         JOIN players me ON me.id = ?1 AND me.user_id IS NOT NULL AND me.user_id = p.user_id${member ? ` AND (me.party = 1 OR me.id = ${leadSql("me.user_id")})` : ""}
         JOIN characters ch ON ch.player_id = p.id AND ch.status = 'active'
        WHERE p.id != ?1 AND (p.party = 1 OR (me.party = 1 AND p.id = ${leadSql("p.user_id")})) AND ${currentCrewSql("p.id")} IS ${currentCrewSql("?1")}
        ORDER BY p.id = ${leadSql("p.user_id")} DESC, p.created_at, p.id
        LIMIT ?2`,
    )
    .bind(playerId, PARTY_MOST - 1)
    .all<{ id: string }>();
  return rows.results.map((r) => r.id);
}

/** The rest of `playerId`'s party (partyOf), with their heroes' names: as a muster shows who they bring. */
export async function partyNamed(db: D1Database, playerId: string): Promise<{ id: string; name: string }[]> {
  const ids = await partyOf(db, playerId);
  if (ids.length === 0) return [];
  const rows = await db
    .prepare(`SELECT player_id AS id, name FROM characters WHERE status = 'active' AND player_id IN (${ids.map(() => "?").join(",")})`)
    .bind(...ids)
    .all<{ id: string; name: string }>();
  const names = new Map(rows.results.map((r) => [r.id, r.name]));
  return ids.map((id) => ({ id, name: names.get(id) ?? "A hero" }));
}

/** How many heroes these players bring onto a map: each of them, and each one's party with them. */
export async function heroesOf(db: D1Database, playerIds: readonly string[]): Promise<number> {
  const heroes = new Set(playerIds);
  for (const party of await Promise.all(playerIds.map((id) => partyOf(db, id)))) for (const id of party) heroes.add(id);
  return heroes.size;
}

/** How many players (people) these heroes are played by: several heroes of one account are one player. */
export async function playersOf(db: D1Database, heroIds: readonly string[]): Promise<number> {
  if (heroIds.length === 0) return 0;
  const row = await db
    .prepare(`SELECT COUNT(DISTINCT COALESCE(user_id, id)) AS n FROM players WHERE id IN (${heroIds.map(() => "?").join(",")})`)
    .bind(...heroIds)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** How many players (people) have a finished hero in a crew's world, whether or not they are playing now. */
export async function crewPlayers(db: D1Database, crewId: string): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(DISTINCT COALESCE(p.user_id, p.id)) AS n FROM crew_members m
         JOIN players p ON p.id = m.player_id
         JOIN characters ch ON ch.player_id = p.id AND ch.status = 'active'
        WHERE m.crew_id = ?`,
    )
    .bind(crewId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** Is `heroId` one of the heroes on `userId`'s account, with a finished character? */
async function ownHero(db: D1Database, userId: string, heroId: string): Promise<boolean> {
  return !!(await db
    .prepare("SELECT 1 FROM players p JOIN characters ch ON ch.player_id = p.id AND ch.status = 'active' WHERE p.id = ? AND p.user_id = ?")
    .bind(heroId, userId)
    .first());
}

/**
 * Put one of the account's heroes into the party of the hero being played (`playerId`), and into the world they are
 * in, if they are not there already. Gives an error to show, or null.
 */
export async function addToParty(env: Env, userId: string, playerId: string, heroId: string): Promise<string | null> {
  const db = env.DB;
  if (heroId === playerId) return "They are the hero you are playing.";
  if (!(await ownHero(db, userId, heroId))) return "That is not one of your heroes.";
  if (!(await allInTown(db, playerId, heroId))) return PARTY_IN_TOWN;
  const party = await partyOf(db, playerId);
  if (party.includes(heroId)) return null;
  if (party.length + 1 >= PARTY_MOST) return `A party is at most ${PARTY_MOST} heroes, you among them.`;
  const crew = await crewFor(db, playerId);
  if (!crew) return "Go into a world first.";
  const there = await crewFor(db, heroId);
  if (there?.id !== crew.id) {
    const joined = await joinCrew(db, heroId, crew.id, MAX_CREW);
    if (!joined) return "This world is full.";
  }
  await db.prepare("UPDATE players SET party = 1 WHERE id IN (?, ?)").bind(playerId, heroId).run();
  // The new member shows on the Harbor's roster.
  await refreshHarbor(env, crew.id);
  return null;
}

/** Take one of the account's heroes out of the party of the hero being played (`playerId`). They stay in the world. */
export async function dropFromParty(db: D1Database, userId: string, playerId: string, heroId: string): Promise<string | null> {
  if (!(await allInTown(db, playerId, heroId))) return PARTY_IN_TOWN;
  const done = await db.prepare("UPDATE players SET party = 0 WHERE id = ? AND user_id = ?").bind(heroId, userId).run();
  return done.meta.changes > 0 ? null : "That is not one of your heroes.";
}

/**
 * Take the hero this device plays (`from`) out of their own party: the lead passes to `to`, another of it, who this
 * device plays from now on (the caller sets the hero cookie) and who keeps the rest of the party. `from` stays in the
 * world, out of the party. Gives an error to show, or null.
 */
export async function passLead(db: D1Database, userId: string, from: string, to: string): Promise<string | null> {
  if (from === to) return "Pick another of your party to lead it.";
  if (!(await ownHero(db, userId, from)) || !(await ownHero(db, userId, to))) return "That is not one of your heroes.";
  if (!(await partyOf(db, from)).includes(to)) return "Only one of your party can take the lead.";
  if (!(await allInTown(db, from, to))) return PARTY_IN_TOWN;
  await db.batch([
    db.prepare("UPDATE players SET last_played_at = ?, party = 1 WHERE id = ?").bind(now(), to),
    db.prepare("UPDATE players SET party = 0 WHERE id = ?").bind(from),
  ]);
  return null;
}
