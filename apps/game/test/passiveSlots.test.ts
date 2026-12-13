// Picking a class passive for a slot (classpassives.ts), against a real SQLite database with the game's migrations
// applied (the stand-in for D1 in d1.ts). Tried on a made-up pool, so the real pools can change or be empty.

import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import type { PassivePools } from "@heylets/world";
import { setPassiveSlot } from "../src/server/db";
import { addHero, openDb } from "./d1";

let sql: DatabaseSync;
let db: D1Database;
const picksOf = (id: string) => JSON.parse((sql.prepare("SELECT passive_loadout FROM characters WHERE player_id = ?").get(id) as { passive_loadout: string }).passive_loadout);
const pools: PassivePools = {
  paladin: [
    { id: "lamplight", level: 10 },
    { id: "keep_the_beat", level: 10 },
    { id: "long_shot", level: 20 },
    { id: "far_sight", level: 20 },
  ],
};

beforeEach(() => {
  ({ sql, db } = openDb());
});

describe("setPassiveSlot", () => {
  it("starts with nothing picked", () => {
    addHero(sql, { id: "ann", name: "Ann", level: 10 });
    expect(picksOf("ann")).toEqual([]);
  });

  it("keeps a pick, and swaps it for the other option", async () => {
    addHero(sql, { id: "ann", name: "Ann", level: 20 });
    expect(await setPassiveSlot(db, "ann", 0, "keep_the_beat", pools)).toBeNull();
    expect(picksOf("ann")).toEqual(["keep_the_beat", null]);
    expect(await setPassiveSlot(db, "ann", 0, "lamplight", pools)).toBeNull();
    expect(picksOf("ann")).toEqual(["lamplight", null]);
    expect(await setPassiveSlot(db, "ann", 1, "far_sight", pools)).toBeNull();
    expect(picksOf("ann")).toEqual(["lamplight", "far_sight"]);
  });

  it("turns down a level not reached, or another level's option", async () => {
    addHero(sql, { id: "bob", name: "Bob", level: 9 });
    expect(await setPassiveSlot(db, "bob", 0, "lamplight", pools)).toMatch(/level 10/);
    expect(await setPassiveSlot(db, "bob", 1, "lamplight", pools)).toMatch(/isn't one/);
    expect(picksOf("bob")).toEqual([]);
  });
});
