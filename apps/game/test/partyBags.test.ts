// The party's bags (src/server/partybags.ts): every other hero's pack, and things moved between any two of the party,
// only where there is room, never in a fight, and never to or from anyone outside it.

import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { CARRY_BASE, STACK_MAX } from "@gantt-quest/world";
import { movePartyThing, partyPacks } from "../src/server/partybags";
import { addHero, openDb } from "./d1";

let sql: DatabaseSync;
let db: D1Database;

beforeEach(() => {
  ({ sql, db } = openDb());
  // Ann and Bo are two heroes of one account, both in the party, in one world; Cy is someone else's.
  for (const [id, name] of [["ann", "Ann"], ["bo", "Bo"], ["cy", "Cy"]]) addHero(sql, { id, name, crew: "c1" });
  sql.prepare("UPDATE players SET user_id = 'acct', party = 1 WHERE id IN ('ann', 'bo')").run();
  sql.prepare("UPDATE players SET user_id = 'other' WHERE id = 'cy'").run();
});

const gear = (owner: string, o: { equipped?: boolean; stored?: number | null; slot?: string; ref?: string } = {}) =>
  Number(
    sql
      .prepare("INSERT INTO inventory (player_id, kind, ref, name, rarity, slot, tier, icon, stat_bonus_json, equipped, stored_in, created_at) VALUES (?, 'trinket', ?, 'Ring', 'common', ?, 1, 'x', '{}', ?, ?, 0)")
      .run(owner, o.ref ?? "ring", o.slot ?? "ring", o.equipped ? 1 : 0, o.stored ?? null).lastInsertRowid,
  );
const ownerOf = (id: number) => (sql.prepare("SELECT player_id FROM inventory WHERE id = ?").get(id) as { player_id: string }).player_id;
const qty = (table: string, who: string, kind: string) => (sql.prepare(`SELECT qty FROM ${table} WHERE player_id = ? AND kind = ?`).get(who, kind) as { qty: number } | undefined)?.qty ?? 0;
const give = (table: string, who: string, kind: string, n: number) => sql.prepare(`INSERT INTO ${table} (player_id, kind, qty) VALUES (?, ?, ?)`).run(who, kind, n);

describe("the party's bags", () => {
  it("shows every other hero of the party with what is in their pack, not what they wear", async () => {
    const ring = gear("bo");
    gear("bo", { equipped: true });
    give("resources", "bo", "wood", 7);
    give("consumables", "bo", "healing", 2);
    const packs = await partyPacks(db, "ann");
    expect(packs.map((p) => p.id)).toEqual(["bo"]);
    expect(packs[0]).toMatchObject({ name: "Bo", materials: { wood: 7 }, consumables: { healing: 2 } });
    expect(packs[0].inventory.map((r) => r.id)).toEqual([ring]);
    expect(packs[0].carry?.limit).toBeGreaterThan(0);
  });

  it("moves gear from one pack to another, either way, and nothing worn or stored", async () => {
    const ring = gear("ann");
    expect(await movePartyThing(db, "ann", { from: "ann", to: "bo", item: ring })).toBeNull();
    expect(ownerOf(ring)).toBe("bo");
    expect(await movePartyThing(db, "ann", { from: "bo", to: "ann", item: ring })).toBeNull();
    expect(ownerOf(ring)).toBe("ann");
    const worn = gear("ann", { equipped: true });
    expect(await movePartyThing(db, "ann", { from: "ann", to: "bo", item: worn })).toMatch(/wearing/);
    expect(ownerOf(worn)).toBe("ann");
    expect(await movePartyThing(db, "ann", { from: "bo", to: "ann", item: ring })).toMatch(/does not have/);
  });

  it("moves materials, potions and charters, all or so many of them", async () => {
    give("resources", "ann", "wood", 10);
    give("consumables", "ann", "healing", 3);
    give("consumables", "ann", "lodestone:abc", 1);
    expect(await movePartyThing(db, "ann", { from: "ann", to: "bo", kind: "wood", qty: 4 })).toBeNull();
    expect([qty("resources", "ann", "wood"), qty("resources", "bo", "wood")]).toEqual([6, 4]);
    expect(await movePartyThing(db, "ann", { from: "ann", to: "bo", kind: "healing" })).toBeNull();
    expect([qty("consumables", "ann", "healing"), qty("consumables", "bo", "healing")]).toEqual([0, 3]);
    expect(await movePartyThing(db, "ann", { from: "ann", to: "bo", kind: "lodestone:abc" })).toBeNull();
    expect(qty("consumables", "bo", "lodestone:abc")).toBe(1);
    expect(await movePartyThing(db, "ann", { from: "ann", to: "bo", kind: "wood", qty: 99 })).toMatch(/that many/);
    expect(await movePartyThing(db, "ann", { from: "ann", to: "bo", kind: "gold", qty: 1 })).toMatch(/cannot be moved/);
    expect(qty("resources", "ann", "wood")).toBe(6);
  });

  it("moves nothing into a pack with no room for it, and loses nothing trying", async () => {
    // Bo's pack full of stacks of stone, a square each.
    for (let i = 0; i < CARRY_BASE; i++) give("resources", "bo", `stone${i}`, 1);
    sql.prepare("DELETE FROM resources WHERE player_id = 'bo'").run();
    give("resources", "bo", "stone", STACK_MAX * CARRY_BASE);
    give("resources", "ann", "wood", 5);
    const ring = gear("ann");
    expect(await movePartyThing(db, "ann", { from: "ann", to: "bo", kind: "wood", qty: 5 })).toMatch(/no room/);
    expect(await movePartyThing(db, "ann", { from: "ann", to: "bo", item: ring })).toMatch(/no room/);
    expect([qty("resources", "ann", "wood"), qty("resources", "bo", "wood"), ownerOf(ring)]).toEqual([5, 0, "ann"]);
    // More stone, though, fits on top of a stack that has room.
    sql.prepare("UPDATE resources SET qty = qty - 1 WHERE player_id = 'bo' AND kind = 'stone'").run();
    give("resources", "ann", "stone", 1);
    expect(await movePartyThing(db, "ann", { from: "ann", to: "bo", kind: "stone", qty: 1 })).toBeNull();
  });

  it("moves nothing to or from anyone outside the party, or while either is in a fight", async () => {
    const ring = gear("ann");
    expect(await movePartyThing(db, "ann", { from: "ann", to: "cy", item: ring })).toMatch(/in your party/);
    expect(await movePartyThing(db, "ann", { from: "ann", to: "ann", item: ring })).toMatch(/which two/);
    sql.prepare("INSERT INTO zone_presence (player_id, code, fighting, seen_at) VALUES ('bo', 'Z1', 1, ?)").run(Date.now());
    expect(await movePartyThing(db, "ann", { from: "ann", to: "bo", item: ring })).toMatch(/fight/);
    expect(ownerOf(ring)).toBe("ann");
  });
});
