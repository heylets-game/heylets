// A plot in a crew's Harbor in D1: the ground a hut stands on, bought for
// gold, and the resource bin on it that is filled to raise the shack.

import { PLOT_PRICE, RESOURCE_KINDS, RESOURCE_LABEL, SHACK_COST, binDeposit, binNeeds, type Resources } from "@gantt-quest/world";
import { purseOf } from "../purse";
import { homeWorld } from "./huts";
import { homeCrewSql } from "./rows";
import { payStatements } from "./spending";

/**
 * A player's plot in world `crewId` (by default the one they are in now) and, while their shack is still to be
 * raised, what is in the resource bin on it. `bin` is null once the shack stands.
 */
export async function homeOf(db: D1Database, playerId: string, crewId?: string | null): Promise<{ plot: number | null; bin: Resources | null }> {
  const world = homeWorld(crewId);
  const row = await db
    .prepare(`SELECT plot, bin_json FROM huts WHERE player_id = ?1 AND crew_id = ${world.sql}`)
    .bind(playerId, ...world.bind)
    .first<{ plot: number | null; bin_json: string | null }>();
  return { plot: row?.plot ?? null, bin: row?.plot != null && row.bin_json !== null ? parseBin(row.bin_json) : null };
}

/** True if the player has a plot with a shack standing on it in world `crewId` (by default the one they are in now): a hut to walk into and rest in. */
export async function hasShack(db: D1Database, playerId: string, crewId?: string | null): Promise<boolean> {
  const home = await homeOf(db, playerId, crewId);
  return home.plot !== null && home.bin === null;
}

export function parseBin(json: string): Resources {
  try {
    const raw = JSON.parse(json) as Record<string, unknown>;
    const out: Resources = {};
    for (const k of RESOURCE_KINDS) {
      const n = Math.floor(Number(raw?.[k] ?? 0));
      if (n > 0) out[k] = n;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Put materials into the resource bin on the player's plot: as much of each
 * kind as their party holds (purse.ts), up to what the shack still needs. Once
 * the bin is full the shack goes up. Each kind is paid on its own, the bin's
 * statement running only if the materials were taken, and the bin is checked
 * again inside them so two requests at once cannot overfill it.
 */
export async function fillBin(db: D1Database, playerId: string): Promise<string | { put: Resources; bin: Resources | null }> {
  const [home, purse] = await Promise.all([homeOf(db, playerId), purseOf(db, playerId)]);
  if (home.plot === null) return "You have no plot to build on.";
  if (home.bin === null) return "Your shack is already standing.";
  const put = binDeposit(home.bin, purse.resources);
  const kinds = RESOURCE_KINDS.filter((k) => (put[k] ?? 0) > 0);
  if (kinds.length === 0) {
    const need = binNeeds(home.bin);
    return `The bin still wants ${RESOURCE_KINDS.filter((k) => need[k]).map((k) => `${need[k]} ${RESOURCE_LABEL[k].toLowerCase()}`).join(" and ")}, and you have none to put in.`;
  }
  const inBin = (k: string) => `COALESCE(json_extract(bin_json, '$.${k}'), 0)`;
  // The bin on their plot in the world they are in now.
  const here = `player_id = ?1 AND crew_id = ${homeCrewSql("?1")}`;
  // Each kind's bin statement, and where it falls in the batch.
  const statements: D1PreparedStatement[] = [];
  const binAt: number[] = [];
  for (const k of kinds) {
    const n = Math.floor(put[k]!);
    statements.push(...(await payStatements(db, playerId, { resources: { [k]: n } }, `EXISTS (SELECT 1 FROM huts WHERE ${here} AND plot IS NOT NULL AND bin_json IS NOT NULL AND ${inBin(k)} + ${n} <= ${Math.floor(SHACK_COST[k] ?? 0)})`)));
    binAt.push(statements.length);
    statements.push(db.prepare(`UPDATE huts SET bin_json = json_set(bin_json, '$.${k}', ${inBin(k)} + ?2) WHERE ${here} AND changes() > 0`).bind(playerId, n));
  }
  const full = RESOURCE_KINDS.filter((k) => (SHACK_COST[k] ?? 0) > 0).map((k) => `${inBin(k)} >= ${Math.floor(SHACK_COST[k]!)}`);
  statements.push(db.prepare(`UPDATE huts SET bin_json = NULL WHERE ${here} AND bin_json IS NOT NULL AND ${full.join(" AND ")}`).bind(playerId));
  const res = await db.batch(statements);
  const moved: Resources = {};
  kinds.forEach((k, i) => {
    if (res[binAt[i]].meta.changes > 0) moved[k] = put[k];
  });
  if (Object.keys(moved).length === 0) return "The bin or your materials changed just now. Try again.";
  return { put: moved, bin: (await homeOf(db, playerId)).bin };
}

/** The plot a player's hut stands on in the world they are in now, or null. */
export async function plotOf(db: D1Database, playerId: string): Promise<number | null> {
  return (await homeOf(db, playerId)).plot;
}

/**
 * Buy a plot in the crew's Harbor. One plot a player in each world, one player
 * a plot. The gold only moves if the plot is still free and the buyer has none
 * in this world, and the plot is only written if the gold moved. Each world is
 * its own home: a hero with a hut in another world starts here from bare ground.
 */
export async function buyPlot(db: D1Database, crewId: string, playerId: string, plot: number, plots: number): Promise<string | null> {
  if (!Number.isInteger(plot) || plot < 0 || plot >= plots) return "There is no such plot.";
  // Paid out of the party's purse (purse.ts). The crew's id is ours and the plot a whole number, so both can be written into the guard.
  const crew = `'${crewId.replace(/'/g, "''")}'`;
  const [paid] = await db.batch([
    ...(await payStatements(
      db,
      playerId,
      { gold: PLOT_PRICE },
      `NOT EXISTS (SELECT 1 FROM huts WHERE player_id = ?1 AND crew_id = ${crew} AND plot IS NOT NULL) AND NOT EXISTS (SELECT 1 FROM huts WHERE crew_id = ${crew} AND plot = ${plot})`,
    )),
    // New ground has only a resource bin on it; the shack goes up once the bin is filled. A hut kept from an earlier
    // stay in this world (its plot given up on leaving) keeps its size, finishes and furniture, and is raised again.
    db
      .prepare(
        "INSERT INTO huts (player_id, crew_id, tier, plot, bin_json) SELECT ?1, ?3, 1, ?2, '{}' WHERE changes() > 0 ON CONFLICT (player_id, crew_id) DO UPDATE SET plot = excluded.plot, bin_json = '{}'",
      )
      .bind(playerId, plot, crewId),
  ]);
  if (paid.meta.changes > 0) return null;
  if (await db.prepare("SELECT 1 FROM huts WHERE player_id = ? AND crew_id = ? AND plot IS NOT NULL").bind(playerId, crewId).first()) return "You already own a plot.";
  const taken = await db.prepare("SELECT 1 FROM huts WHERE crew_id = ? AND plot = ?").bind(crewId, plot).first();
  return taken ? "Someone has already bought that plot." : `A plot costs ${PLOT_PRICE} gold.`;
}
