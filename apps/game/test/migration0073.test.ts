// Migration 0073 (gear's powers are traits carried on the item) on rows as 0072 left them: a base's power becomes the
// same trait at the strength it rolled, or the lowest it could have had; gear with no power has no traits; and both
// tables gain room for extras.

import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";

it("turns each piece's power into a trait it carries, at the strength it had", () => {
  const dir = new URL("../migrations/", import.meta.url);
  const files = readdirSync(dir).sort();
  const sql = new DatabaseSync(":memory:");
  for (const f of files.filter((f) => f < "0073")) sql.exec(readFileSync(new URL(f, dir), "utf8"));

  sql.prepare("INSERT INTO players (id, name, created_at) VALUES ('ann', 'Ann', 0)").run();
  const put = sql.prepare("INSERT INTO inventory (player_id, kind, ref, name, rarity, slot, equipped, created_at, perk_amount) VALUES ('ann', ?, ?, ?, ?, ?, 0, 0, ?)");
  put.run("trinket", "phase_treads", "Mythic Phase Treads", "legendary", "boots", 7);
  put.run("trinket", "springheels", "Mythic Springheel Boots", "legendary", "boots", null);
  put.run("armor", "lookout_cap", "Fine Lookout's Cap", "rare", "helmet", null);
  put.run("trinket", "cloudsteps", "Mythic Cloudstep Boots", "legendary", "boots", null);
  put.run("armor", "hauberk", "Hauberk of Calm Seas", "common", "body", null);

  sql.exec(readFileSync(new URL(files.find((f) => f.startsWith("0073"))!, dir), "utf8"));

  const rows = sql.prepare("SELECT ref, extras_json, traits_json FROM inventory ORDER BY id").all() as { ref: string; extras_json: string | null; traits_json: string | null }[];
  expect(rows.map((r) => [r.ref, r.extras_json, r.traits_json && JSON.parse(r.traits_json)])).toEqual([
    ["phase_treads", null, { blink: 7 }],
    // 0073 wrote the id this trait had then: 0080 renames it.
    ["springheels", null, { long_jump: 2 }],
    ["lookout_cap", null, { quick: 2 }],
    ["cloudsteps", null, { hover: 1 }],
    ["hauberk", null, null],
  ]);
  const cols = (table: string) => (sql.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
  for (const table of ["inventory", "town_gear"]) expect(cols(table)).toEqual(expect.arrayContaining(["extras_json", "traits_json"]));
});
