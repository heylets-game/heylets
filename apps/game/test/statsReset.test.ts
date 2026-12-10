import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { STARTING_STATS } from "@heylets/core";
import { MAX_LEVEL, STAT_KEYS, formerIds, heroAtLevel, startingStats } from "@heylets/world";

// The migration that rebuilds every hero's stats (0070_stats_reset.sql) is written out by hand from the class tables.
// Here it is run on heroes of every class at every level, with stats and points all over the place, and must leave
// each one as the rules would rebuild them (progression.ts heroAtLevel).

const RESET = "0070_stats_reset.sql";

function beforeAndAfter(setUp: (sql: DatabaseSync) => void): DatabaseSync {
  const dir = new URL("../migrations/", import.meta.url);
  const files = readdirSync(dir).sort();
  const at = files.indexOf(RESET);
  const sql = new DatabaseSync(":memory:");
  // The heroes here belong to no player: nothing but their stats is looked at.
  sql.exec("PRAGMA foreign_keys = OFF");
  for (const file of files.slice(0, at)) sql.exec(readFileSync(new URL(file, dir), "utf8"));
  setUp(sql);
  for (const file of files.slice(at)) sql.exec(readFileSync(new URL(file, dir), "utf8"));
  return sql;
}

describe("the stats reset", () => {
  it("rebuilds every hero, of every class at every level, from levelling alone, with every free point to place", () => {
    const heroes: { id: string; classId: string; level: number }[] = [];
    for (const classId of [...Object.keys(STARTING_STATS), "nobody"]) {
      for (let level = 1; level <= MAX_LEVEL; level++) heroes.push({ id: `${classId}-${level}`, classId, level });
    }
    const sql = beforeAndAfter((db) => {
      const add = db.prepare(
        `INSERT INTO characters (player_id, name, class_id, status, level, str, int_stat, vit, agi, dex, wis, unspent_points, created_at)
         VALUES (?, ?, ?, 'active', ?, 17, 3, 11, 9, 2, 14, 7, 0)`,
      );
      // Saved as they were then: the column and the class under their old names (0080 renames them, oldids.ts).
      for (const h of heroes) add.run(h.id, h.id, formerIds(h.classId)[0] ?? h.classId, h.level);
    });
    for (const h of heroes) {
      const row = sql.prepare("SELECT * FROM characters WHERE player_id = ?").get(h.id) as Record<string, number>;
      const want = heroAtLevel(h.classId, h.level);
      expect(Object.fromEntries(STAT_KEYS.map((k) => [k, row[k]])), h.id).toEqual(want.stats);
      expect(row.unspent_points, h.id).toBe(want.unspent);
    }
  });

  it("puts a draft back on its class's starting stats, with no points yet: it gets them when it is made a hero", () => {
    const sql = beforeAndAfter((db) => {
      db.prepare(
        `INSERT INTO characters (player_id, name, class_id, status, level, str, int_stat, vit, agi, dex, wis, unspent_points, created_at)
         VALUES ('d', 'Draft', 'qa_paladin', 'draft', 1, 10, 3, 8, 5, 4, 6, 0, 0)`,
      ).run();
    });
    const row = sql.prepare("SELECT * FROM characters WHERE player_id = 'd'").get() as Record<string, number>;
    expect(Object.fromEntries(STAT_KEYS.map((k) => [k, row[k]]))).toEqual(startingStats("paladin"));
    expect(row.unspent_points).toBe(0);
  });
});
