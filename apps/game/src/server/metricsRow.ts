// A kept fight as D1 holds it (migration 0076, combat_fights) and as it is read back: shared by the Worker
// (server/metrics.ts) and the command line (scripts/metrics.ts), so it imports nothing a script cannot.

import type { FightRecord } from "@gantt-quest/world";

/** One fight as it is read back. */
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

/** Its row in combat_fights. */
export interface FightRowSql {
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
  /** The map's tier: the enemies' (the column is called `level`, older than enemies going by tier). */
  level: number;
  heroes: number;
  enemies: number;
  flags: string;
  version: number;
  record: string;
}

/** A row read back, or null when its record cannot be read. */
export function fightFromRow(r: FightRowSql): FightRow | null {
  let record: FightRecord;
  try {
    record = JSON.parse(r.record) as FightRecord;
  } catch {
    return null;
  }
  return {
    id: r.id, recordedAt: r.recorded_at, commit: r.commit_sha, branch: r.branch, dirty: r.dirty === 1, build: r.build, environment: r.environment,
    zone: r.zone_code, crewId: r.crew_id, outcome: r.outcome, rounds: r.rounds, level: r.level, heroes: r.heroes, enemies: r.enemies,
    flags: r.flags ? r.flags.split(",") : [], version: r.version, record,
  };
}
