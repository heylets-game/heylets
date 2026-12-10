// Selling out of the whole party (server/purse.ts): the market stall buys the gear in any hero of the party's pack,
// and the stall, the dealer and the Chartmaker buy materials out of every pack, the hero selling first. The gold goes to
// the hero selling. Nothing is bought from anyone outside the party, or from a hero in a fight.

import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { GEM_PRICE, STALL_BUYS, sellPrice } from "@heylets/world";
import { sellItem, sellMaterial } from "../src/server/db/stall";
import { dealerView, sellToDealer } from "../src/server/dealer";
import { sellGems } from "../src/server/chartmaker";
import { addHero, openDb } from "./d1";

let sql: DatabaseSync;
let db: D1Database;

beforeEach(() => {
  ({ sql, db } = openDb());
  // Ann and Bo are two heroes of one account, both in the party, in one world; Cy is someone else's.
  for (const [id, name] of [["ann", "Ann"], ["bo", "Bo"], ["cy", "Cy"]]) addHero(sql, { id, name, crew: "c1" });
  sql.prepare("UPDATE players SET user_id = 'acct', party = 1 WHERE id IN ('ann', 'bo')").run();
  sql.prepare("UPDATE players SET user_id = 'other' WHERE id = 'cy'").run();
  sql.prepare("UPDATE characters SET gold = 0").run();
});

const gear = (owner: string, equipped = false) =>
  Number(
    sql
      .prepare("INSERT INTO inventory (player_id, kind, ref, name, rarity, slot, tier, icon, stat_bonus_json, equipped, created_at) VALUES (?, 'trinket', 'ring', 'Ring', 'common', 'ring', 1, 'x', '{}', ?, 0)")
      .run(owner, equipped ? 1 : 0).lastInsertRowid,
  );
const gone = (id: number) => sql.prepare("SELECT 1 FROM inventory WHERE id = ?").get(id) === undefined;
const gold = (who: string) => (sql.prepare("SELECT gold FROM characters WHERE player_id = ?").get(who) as { gold: number }).gold;
const qty = (who: string, kind: string) => (sql.prepare("SELECT qty FROM resources WHERE player_id = ? AND kind = ?").get(who, kind) as { qty: number } | undefined)?.qty ?? 0;
const give = (who: string, kind: string, n: number) => sql.prepare("INSERT INTO resources (player_id, kind, qty) VALUES (?, ?, ?)").run(who, kind, n);
const herb = Object.keys(STALL_BUYS)[0] as keyof typeof STALL_BUYS;

describe("selling out of the whole party", () => {
  it("sells gear from another hero's pack to the stall, the gold to the hero selling", async () => {
    const ring = gear("bo");
    const price = sellPrice({ kind: "trinket", ref: "ring", name: "Ring", rarity: "common", slot: "ring", tier: 1, icon: "x", statBonus: {} } as never);
    expect(await sellItem(db, "ann", ring)).toBe(price);
    expect(gone(ring)).toBe(true);
    expect([gold("ann"), gold("bo")]).toEqual([price, 0]);
  });

  it("sells nothing worn, nothing of anyone outside the party, and nothing of a hero in a fight", async () => {
    expect(await sellItem(db, "ann", gear("bo", true))).toMatch(/Unequip/);
    const theirs = gear("cy");
    expect(await sellItem(db, "ann", theirs)).toMatch(/No such/);
    expect(gone(theirs)).toBe(false);
    const ring = gear("bo");
    sql.prepare("INSERT INTO zone_presence (player_id, code, fighting, seen_at) VALUES ('bo', 'Z1', 1, ?)").run(Date.now());
    expect(await sellItem(db, "ann", ring)).toMatch(/fight/);
    expect(gone(ring)).toBe(false);
  });

  it("sells materials to the stall out of every pack, the hero selling's first", async () => {
    give("ann", herb, 2);
    give("bo", herb, 3);
    give("cy", herb, 9);
    expect(await sellMaterial(db, "ann", herb, 4)).toBe(STALL_BUYS[herb]! * 4);
    expect([qty("ann", herb), qty("bo", herb), qty("cy", herb)]).toEqual([0, 1, 9]);
    expect(gold("ann")).toBe(STALL_BUYS[herb]! * 4);
    expect(await sellMaterial(db, "ann", herb, 2)).toMatch(/.+/);
    expect(qty("bo", herb)).toBe(1);
  });

  it("sells gems to the Chartmaker out of every pack", async () => {
    give("bo", "gem", 3);
    expect(await sellGems(db, "ann", 2)).toBe(GEM_PRICE * 2);
    expect([qty("bo", "gem"), gold("ann")]).toEqual([1, GEM_PRICE * 2]);
  });

  it("sells to the dealer out of every pack, and shows what the party carries", async () => {
    give("ann", "wood", 1);
    give("bo", "wood", 5);
    expect((await dealerView(db, "ann")).have.wood).toBe(6);
    const res = await sellToDealer(db, "ann", "wood", 4);
    expect(typeof res).toBe("object");
    expect([qty("ann", "wood"), qty("bo", "wood")]).toEqual([0, 2]);
    expect(gold("ann")).toBe((res as { gold: number }).gold);
    expect(await sellToDealer(db, "ann", "wood", 3)).toMatch(/do not have/);
  });
});
