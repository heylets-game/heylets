// The party's purse (src/server/purse.ts): whatever a hero buys is paid out of their party's gold, materials and
// charters between them, the hero acting first and then the rest oldest first, all or nothing, and never out of
// anyone outside the party.

import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { SEED_PRICE, charterItem } from "@heylets/world";
import { buySeeds, plantBed } from "../src/server/garden";
import { goldRefusal, orNothing, payStatements } from "../src/server/db";
import { purseOf, splitCost, type Share } from "../src/server/purse";
import { addHero, openDb } from "./d1";

let sql: DatabaseSync;
let db: D1Database;

beforeEach(() => {
  ({ sql, db } = openDb());
  // Ann and Bo are two heroes of one account, both in the party, in one world (Bo the younger); Cy is someone else's.
  addHero(sql, { id: "ann", name: "Ann", crew: "c1", gold: 4, at: 1 });
  addHero(sql, { id: "bo", name: "Bo", crew: "c1", gold: 30, at: 2 });
  addHero(sql, { id: "cy", name: "Cy", crew: "c1", gold: 500, at: 3 });
  sql.prepare("UPDATE players SET user_id = 'acct', party = 1 WHERE id IN ('ann', 'bo')").run();
  sql.prepare("UPDATE players SET user_id = 'other' WHERE id = 'cy'").run();
});

const gold = (who: string) => (sql.prepare("SELECT gold FROM characters WHERE player_id = ?").get(who) as { gold: number }).gold;
const qty = (table: string, who: string, kind: string) => (sql.prepare(`SELECT qty FROM ${table} WHERE player_id = ? AND kind = ?`).get(who, kind) as { qty: number } | undefined)?.qty ?? 0;
const give = (table: string, who: string, kind: string, n: number) => sql.prepare(`INSERT INTO ${table} (player_id, kind, qty) VALUES (?, ?, ?)`).run(who, kind, n);
const held = (id: string, o: Partial<Share> = {}): Share => ({ id, gold: 0, resources: {}, items: {}, ...o });

describe("splitting a cost", () => {
  it("takes from the hero acting first, then the rest in turn, and lists only who pays", () => {
    const shares = splitCost([held("a", { gold: 3, resources: { wood: 1 } }), held("b", { gold: 10, resources: { wood: 5 } }), held("c", { gold: 10 })], { gold: 5, resources: { wood: 2 } });
    expect(shares).toEqual([held("a", { gold: 3, resources: { wood: 1 } }), held("b", { gold: 2, resources: { wood: 1 } })]);
  });

  it("is null when they have not enough between them, and always lists the hero acting", () => {
    expect(splitCost([held("a", { gold: 3 }), held("b", { gold: 1 })], { gold: 5 })).toBeNull();
    expect(splitCost([held("a"), held("b", { items: { x: 1 } })], { items: { x: 1 } })).toEqual([held("a"), held("b", { items: { x: 1 } })]);
  });
});

describe("the party's purse", () => {
  it("is everything the party holds between them, and nothing of anyone outside it", async () => {
    give("resources", "bo", "wood", 7);
    give("resources", "cy", "wood", 100);
    expect(await purseOf(db, "ann")).toMatchObject({ gold: 34, resources: { wood: 7 } });
  });

  it("pays for what a hero buys out of the whole party, the hero's own gold first", async () => {
    // Three packets of seeds cost more than Ann has: Bo pays the rest.
    expect(await buySeeds(db, "ann", 3)).toEqual({ seeds: 3, gold: 3 * SEED_PRICE });
    expect([gold("ann"), gold("bo"), gold("cy")]).toEqual([0, 34 - 3 * SEED_PRICE, 500]);
  });

  it("takes nothing at all when the party has not enough between them", async () => {
    expect(await buySeeds(db, "ann", 4)).toMatch(/gold/i);
    expect([gold("ann"), gold("bo"), gold("cy")]).toEqual([4, 30, 500]);
  });

  it("takes nothing when what was split up has gone meanwhile", async () => {
    const pay = await payStatements(db, "ann", { gold: 20 });
    sql.prepare("UPDATE characters SET gold = 0 WHERE player_id = 'bo'").run();
    const res = await db.batch(pay);
    expect(res[0].meta.changes).toBe(0);
    expect([gold("ann"), gold("bo")]).toEqual([4, 0]);
  });

  it("spends materials from any pack of the party", async () => {
    give("resources", "bo", "seeds", 1);
    // Ann has no garden (no shack), so planting is refused before anything is taken; the purse still counts Bo's seeds.
    expect(await plantBed(db, "ann", 0, "seeds")).toMatch(/shack/);
    expect(qty("resources", "bo", "seeds")).toBe(1);
    const [paid] = await db.batch(await payStatements(db, "ann", { resources: { seeds: 1 } }));
    expect(paid.meta.changes).toBe(1);
    expect(qty("resources", "bo", "seeds")).toBe(0);
  });

  it("lays a charter from any pack of the party", async () => {
    give("consumables", "bo", charterItem([]), 1);
    give("consumables", "cy", charterItem([]), 5);
    const lay = async () => (await db.batch(await payStatements(db, "ann", { items: { [charterItem([])]: 1 } })))[0].meta.changes > 0;
    expect(await lay()).toBe(true);
    expect(qty("consumables", "bo", charterItem([]))).toBe(0);
    expect(await lay()).toBe(false);
    expect(qty("consumables", "cy", charterItem([]))).toBe(5);
  });

  it("writes nothing of a batch whose price was not paid (orNothing), and all of one whose was", async () => {
    const buy = async (price: number) => db.batch([...(await payStatements(db, "ann", { gold: price })), orNothing(db), db.prepare("INSERT INTO resources (player_id, kind, qty) VALUES ('ann', 'wood', 3)")]);
    await expect(buy(35)).rejects.toThrow();
    expect([gold("ann"), gold("bo"), qty("resources", "ann", "wood")]).toEqual([4, 30, 0]);
    expect(await goldRefusal(db, "ann", 35)).toBe("That costs 35 gold, and you have 34.");
    await buy(34);
    expect([gold("ann"), gold("bo"), qty("resources", "ann", "wood")]).toEqual([0, 0, 3]);
    expect(await goldRefusal(db, "ann", 0)).toBeNull();
  });
});
