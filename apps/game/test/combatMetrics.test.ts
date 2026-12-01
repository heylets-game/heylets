// The combat metrics in D1 (src/server/metrics.ts): each fight kept with the commit it was played on, and read back
// by commit and by time.

import { describe, expect, it } from "vitest";
import type { FightRecord } from "@gantt-quest/world";
import { fightStatements, listFights, metricsCommits } from "../src/server/metrics";
import { openDb } from "./d1";

const fight = (code: string, outcome: FightRecord["outcome"] = "victory"): FightRecord => ({
  v: 1,
  outcome,
  rounds: 3,
  zone: { code, level: 4, biome: "woods", size: "small", party: 2, sizedFor: 2, voyage: false, delve: false },
  flags: ["aiOff"],
  units: [
    { id: "ann", side: "hero", name: "Ann", kind: "qa_paladin" },
    { id: "s1", side: "hero", name: "Turtle", kind: "sea_turtle", summonedBy: "ann" },
    { id: "e1", side: "enemy", name: "Bandit", kind: "bandit" },
    { id: "e2", side: "enemy", name: "Bandit", kind: "bandit" },
  ] as FightRecord["units"],
});

const commit = (sha: string, dirty = false) => ({ sha, branch: "main", dirty, recent: [] as [string, string, string][] });

describe("the combat metrics", () => {
  it("keeps each fight with the commit, and reads them back by commit and by time, newest first", async () => {
    const { db } = openDb();
    await db.batch(fightStatements(db, [fight("A"), fight("B", "defeat")], { crewId: "crew1", environment: "dev" }, 1000, commit("aaa")));
    await db.batch(fightStatements(db, [fight("C")], { crewId: null, environment: undefined }, 2000, commit("bbb", true)));

    const all = await listFights(db);
    expect(all).toHaveLength(3);
    expect(all[0].zone).toBe("C");
    expect(all[0]).toMatchObject({ commit: "bbb", dirty: true, environment: "production", crewId: null, heroes: 1, enemies: 2, flags: ["aiOff"], outcome: "victory", level: 4 });
    expect(all[0].record.units).toHaveLength(4);

    const onA = await listFights(db, { commits: ["aaa"] });
    expect(onA.map((f) => f.zone).sort()).toEqual(["A", "B"]);
    expect(onA[0]).toMatchObject({ commit: "aaa", branch: "main", dirty: false, environment: "dev", crewId: "crew1" });
    expect((await listFights(db, { since: 1500 })).map((f) => f.zone)).toEqual(["C"]);
    expect((await listFights(db, { before: 1500 })).map((f) => f.zone).sort()).toEqual(["A", "B"]);
    expect(await listFights(db, { limit: 1 })).toHaveLength(1);
  });

  it("lists the commits played on, named where this build's history knows them", async () => {
    const { db } = openDb();
    await db.batch(fightStatements(db, [fight("A"), fight("B")], { crewId: null, environment: "dev" }, 1000, commit("aaa")));
    await db.batch(fightStatements(db, [fight("C")], { crewId: null, environment: "dev" }, 3000, commit("bbb", true)));
    expect(await metricsCommits(db, [["bbb", "Fights: bandits hit harder", "2026-11-30T10:00:00Z"]])).toEqual([
      { commit: "bbb", branch: "main", fights: 1, dirtyFights: 1, first: 3000, last: 3000, subject: "Fights: bandits hit harder", date: "2026-11-30T10:00:00Z" },
      { commit: "aaa", branch: "main", fights: 2, dirtyFights: 0, first: 1000, last: 1000, subject: null, date: null },
    ]);
  });
});
