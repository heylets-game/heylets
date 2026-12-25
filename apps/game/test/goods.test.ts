// The one way anything is given to a hero (src/server/db/goods.ts), against a real SQLite database with the game's
// migrations applied (d1.ts): everything a hero can be given arrives, a guard that does not hold gives none of it, and
// a chain goes on only from something that was done.

import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { FURNISHINGS, type ItemDef } from "@heylets/world";
import { IF_DONE, giveStatements, payStatements, sqlText, type Goods } from "../src/server/db";
import { addHero, openDb } from "./d1";

let sql: DatabaseSync;
let db: D1Database;

const ring: ItemDef = { kind: "trinket", ref: "ring", name: "Sea Ring", rarity: "rare", slot: "ring", statBonus: { dex: 2 }, tier: 1, icon: "ring" };
const everything: Goods = { gold: 5, resources: { wood: 3, gem: 1 }, items: { water: 2 }, gear: { item: ring }, furnishing: { defId: "chair" }, blueprint: "table" };

beforeEach(() => {
  ({ sql, db } = openDb());
  addHero(sql, { id: "ann", name: "Ann", crew: "CREWAA", gold: 10 });
});

const count = (table: string) => (sql.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE player_id = 'ann'`).get() as { n: number }).n;
const gold = () => (sql.prepare("SELECT gold FROM characters WHERE player_id = 'ann'").get() as { gold: number }).gold;
const holds = () => ({ gold: gold(), kinds: count("resources"), items: count("consumables"), gear: count("inventory"), furnishings: count("furnishings"), blueprints: count("blueprints") });

describe("giving a hero goods", () => {
  it("gives all of it, and adds to what they have", async () => {
    await db.batch(giveStatements(db, "ann", everything));
    await db.batch(giveStatements(db, "ann", { resources: { wood: 2 }, items: { water: 1 } }));
    expect(holds()).toEqual({ gold: 15, kinds: 2, items: 1, gear: 1, furnishings: 1, blueprints: 1 });
    expect(sql.prepare("SELECT qty FROM resources WHERE player_id = 'ann' AND kind = 'wood'").get()).toEqual({ qty: 5 });
    expect(sql.prepare("SELECT label, crew_id FROM furnishings").get()).toEqual({ label: FURNISHINGS.chair.name, crew_id: "CREWAA" });
    expect(sql.prepare("SELECT equipped, stored_in, stat_bonus_json AS stats FROM inventory").get()).toEqual({ equipped: 0, stored_in: null, stats: '{"dex":2}' });
  });

  it("gives all of what was paid for, and none of what was not", async () => {
    const buy = async (price: number) => db.batch([...(await payStatements(db, "ann", { gold: price })), ...giveStatements(db, "ann", everything, IF_DONE)]);
    await buy(11);
    expect(holds()).toEqual({ gold: 10, kinds: 0, items: 0, gear: 0, furnishings: 0, blueprints: 0 });
    const res = await buy(10);
    expect(holds()).toEqual({ gold: 5, kinds: 2, items: 1, gear: 1, furnishings: 1, blueprints: 1 });
    expect(res.at(-1)!.meta.changes).toBe(1);
  });

  it("holds each thing to a guard of its own when it is given one", async () => {
    const guard = (name: string) => `EXISTS (SELECT 1 FROM characters WHERE player_id = ?1 AND name = ${sqlText(name)})`;
    await db.batch(giveStatements(db, "ann", everything, guard("O'Brien")));
    expect(holds().gold).toBe(10);
    await db.batch(giveStatements(db, "ann", everything, guard("Ann")));
    expect(holds()).toEqual({ gold: 15, kinds: 2, items: 1, gear: 1, furnishings: 1, blueprints: 1 });
  });

  it("has no statements for nothing, and never takes", () => {
    expect(giveStatements(db, "ann", {})).toEqual([]);
    expect(giveStatements(db, "ann", { gold: -5, resources: { wood: -1, stone: 0 }, items: { water: -2 } })).toEqual([]);
  });
});
