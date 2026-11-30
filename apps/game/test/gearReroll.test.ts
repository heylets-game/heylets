// Gear from before every item had a profile of its own is made again from it, once (migration 0074, rerollOldGear):
// a player's own, worn or carried, and their crew's in the town chest, the first time they come in after. Against a
// real SQLite database with the game's migrations applied (the stand-in for D1 in d1.ts).

import type { DatabaseSync } from "node:sqlite";
import { beforeEach, expect, it } from "vitest";
import { gearRating, rarityIndex, ratingSpent, savedGear, traitStrength } from "@gantt-quest/world";
import { rerollOldGear } from "../src/server/db";
import { addHero, openDb } from "./d1";

let sql: DatabaseSync;
let db: D1Database;
beforeEach(() => {
  ({ sql, db } = openDb());
  addHero(sql, { id: "ann", name: "Ann", crew: "c1" });
});

const put = (ref: string, slot: string, kind: string, stats: object, traits: object | null, reroll = 1) =>
  Number(
    sql
      .prepare("INSERT INTO inventory (player_id, kind, ref, name, rarity, slot, tier, icon, stat_bonus_json, equipped, created_at, traits_json, reroll) VALUES ('ann', ?, ?, ?, 'epic', ?, 8, 'x', ?, 0, 0, ?, ?)")
      .run(kind, ref, ref, slot, JSON.stringify(stats), traits ? JSON.stringify(traits) : null, reroll).lastInsertRowid,
  );
const row = (table: string, id: number) =>
  sql.prepare(`SELECT stat_bonus_json, extras_json, traits_json, reroll FROM ${table} WHERE id = ?`).get(id) as { stat_bonus_json: string; extras_json: string | null; traits_json: string | null; reroll: number };

it("makes a player's marked gear again from its profile, keeping its trait and dropping its extras, once", async () => {
  const mail = put("barnacle_mail", "body", "armor", { str: 9 }, { thorns: 3 });
  sql.prepare("UPDATE inventory SET extras_json = '{\"defence\":2}' WHERE id = ?").run(mail);
  const fresh = put("hauberk", "body", "armor", { str: 9 }, null, 0);
  expect(await rerollOldGear(db, "ann", null)).toBe(true);
  const got = row("inventory", mail);
  expect(got.reroll).toBe(0);
  const item = { statBonus: JSON.parse(got.stat_bonus_json), ...savedGear(got) };
  expect(item.traits).toEqual({ thorns: traitStrength("thorns", "epic") });
  expect(got.extras_json).toBeNull();
  expect(ratingSpent(item)).toBe(gearRating(rarityIndex("epic"), 8));
  expect(item.statBonus).not.toEqual({ str: 9 });
  // Gear made since is left alone, and it is all done once.
  expect(JSON.parse(row("inventory", fresh).stat_bonus_json)).toEqual({ str: 9 });
  const after = row("inventory", mail);
  expect(await rerollOldGear(db, "ann", null)).toBe(false);
  expect(row("inventory", mail)).toEqual(after);
});

it("does the crew's town chest too", async () => {
  sql.prepare("INSERT INTO town_tabs (id, crew_id, name, position, created_at) VALUES (1, 'c1', 'Tab', 0, 0)").run();
  sql.prepare("INSERT INTO town_gear (id, tab_id, kind, ref, name, rarity, slot, tier, stat_bonus_json, put_at, reroll) VALUES (900, 1, 'armor', 'hauberk', 'Hauberk', 'rare', 'body', 4, '{\"vit\":4}', 0, 1)").run();
  expect(await rerollOldGear(db, "ann", "c1")).toBe(false);
  expect(row("town_gear", 900).reroll).toBe(0);
});
