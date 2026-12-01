// The combat metrics in D1: each fight a map's room sees end (packages/world/src/zone/metrics.ts FightRecord), kept with
// the commit the server was running (scripts/build-commit.ts), and read back by the dev tools' metrics page
// (client/metrics/MetricsPage.tsx, through routes/dev.ts).
//
// Kept on every deployment, as the bestiary is: a courtesy that never holds a fight up. Read only on a development one.

import type { FightRecord } from "@gantt-quest/world";
import { BUILD_COMMIT } from "virtual:build-commit";
import { BUILD_ID } from "../build";

/** One fight as the page gets it. */
export interface FightRow {
  id: string;
  recordedAt: number;
  commit: string;
  branch: string | null;
  dirty: boolean;
  build: string;
  environment: string;
  zone: string;
  crewId: string | null;
  outcome: string;
  rounds: number;
  level: number;
  heroes: number;
  enemies: number;
  flags: string[];
  version: number;
  record: FightRecord;
}

/** One commit fights were played on: how many, when the first and last were, and (if this build knows it) its subject. */
export interface CommitRow {
  commit: string;
  branch: string | null;
  fights: number;
  dirtyFights: number;
  first: number;
  last: number;
  subject: string | null;
  date: string | null;
}

/** The most fights one read returns. */
export const FIGHTS_MAX = 2000;

/** The statements that keep these fights: one row each. */
export function fightStatements(
  db: D1Database,
  fights: readonly FightRecord[],
  where: { crewId: string | null; environment: string | undefined },
  now = Date.now(),
  commit = BUILD_COMMIT,
): D1PreparedStatement[] {
  return fights.map((f) => {
    const heroes = f.units.filter((u) => u.side === "hero" && !u.summonedBy).length;
    const enemies = f.units.filter((u) => u.side === "enemy").length;
    return db
      .prepare(
        `INSERT INTO combat_fights (id, recorded_at, commit_sha, branch, dirty, build, environment, zone_code, crew_id, outcome, rounds, level, heroes, enemies, flags, version, record)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)`,
      )
      .bind(
        crypto.randomUUID(), now, commit.sha, commit.branch, commit.dirty ? 1 : 0, BUILD_ID, where.environment ?? "production",
        f.zone.code, where.crewId, f.outcome, f.rounds, f.zone.level, heroes, enemies, f.flags.join(","), f.v, JSON.stringify(f),
      );
  });
}

interface Row {
  id: string;
  recorded_at: number;
  commit_sha: string;
  branch: string | null;
  dirty: number;
  build: string;
  environment: string;
  zone_code: string;
  crew_id: string | null;
  outcome: string;
  rounds: number;
  level: number;
  heroes: number;
  enemies: number;
  flags: string;
  version: number;
  record: string;
}

/**
 * Fights kept, newest first: of these commits (none given: any), ended after `since` and before `before` (epoch ms),
 * at most `limit` (FIGHTS_MAX). A row whose record cannot be read is left out.
 */
export async function listFights(db: D1Database, q: { commits?: string[]; since?: number; before?: number; limit?: number } = {}): Promise<FightRow[]> {
  const where: string[] = [];
  const args: unknown[] = [];
  if (q.commits && q.commits.length > 0) {
    where.push(`commit_sha IN (${q.commits.map(() => "?").join(", ")})`);
    args.push(...q.commits);
  }
  if (q.since !== undefined) {
    where.push("recorded_at >= ?");
    args.push(q.since);
  }
  if (q.before !== undefined) {
    where.push("recorded_at < ?");
    args.push(q.before);
  }
  const limit = Math.max(1, Math.min(FIGHTS_MAX, Math.floor(q.limit ?? FIGHTS_MAX)));
  const rows = await db
    .prepare(`SELECT * FROM combat_fights ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY recorded_at DESC LIMIT ${limit}`)
    .bind(...args)
    .all<Row>();
  const out: FightRow[] = [];
  for (const r of rows.results) {
    let record: FightRecord;
    try {
      record = JSON.parse(r.record) as FightRecord;
    } catch {
      continue;
    }
    out.push({
      id: r.id, recordedAt: r.recorded_at, commit: r.commit_sha, branch: r.branch, dirty: r.dirty === 1, build: r.build, environment: r.environment,
      zone: r.zone_code, crewId: r.crew_id, outcome: r.outcome, rounds: r.rounds, level: r.level, heroes: r.heroes, enemies: r.enemies,
      flags: r.flags ? r.flags.split(",") : [], version: r.version, record,
    });
  }
  return out;
}

/** Every commit fights were kept on, the latest played first, named from this build's own history where it reaches. */
export async function metricsCommits(db: D1Database, recent = BUILD_COMMIT.recent): Promise<CommitRow[]> {
  const rows = await db
    .prepare(
      `SELECT commit_sha, MAX(branch) AS branch, COUNT(*) AS fights, SUM(dirty) AS dirty_fights, MIN(recorded_at) AS first, MAX(recorded_at) AS last
       FROM combat_fights GROUP BY commit_sha ORDER BY last DESC`,
    )
    .all<{ commit_sha: string; branch: string | null; fights: number; dirty_fights: number; first: number; last: number }>();
  const known = new Map(recent.map(([sha, subject, date]) => [sha, { subject, date }]));
  return rows.results.map((r) => ({
    commit: r.commit_sha, branch: r.branch, fights: r.fights, dirtyFights: r.dirty_fights, first: r.first, last: r.last,
    subject: known.get(r.commit_sha)?.subject ?? null, date: known.get(r.commit_sha)?.date ?? null,
  }));
}
