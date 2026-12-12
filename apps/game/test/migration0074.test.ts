// Migration 0074 (gear's powers are traits carried on the item) on rows as 0073 left them: a base's power becomes the
// same trait at the strength it rolled, or the lowest it could have had; gear with no power has no traits; and the
// Lookout's Cap's Quick off the mark is not given (it is part of the cap's kind now). No extras column is ever made.

import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";

it("turns each piece's power into a trait it carries, at the strength it had", () => {
  const dir = new URL("../migrations/", import.meta.url);
  const files = readdirSync(dir).sort();
  const sql = new DatabaseSync(":memory:");
  for (const f of files.filter((f) => f < "0074")) sql.exec(readFileSync(new URL(f, dir), "utf8"));

  sql.prepare("INSERT INTO players (id, name, created_at) VALUES ('ann', 'Ann', 0)").run();
  const put = sql.prepare("INSERT INTO inventory (player_id, kind, ref, name, rarity, slot, equipped, created_at, perk_amount) VALUES ('ann', ?, ?, ?, ?, ?, 0, 0, ?)");
  put.run("trinket", "phase_treads", "Mythic Phase Treads", "legendary", "boots", 7);
  put.run("trinket", "springheels", "Mythic Springheel Boots", "legendary", "boots", null);
  put.run("armor", "lookout_cap", "Fine Lookout's Cap", "rare", "helmet", null);
  put.run("trinket", "cloudsteps", "Mythic Cloudstep Boots", "legendary", "boots", null);
  put.run("armor", "hauberk", "Hauberk of Calm Seas", "common", "body", null);

  sql.exec(readFileSync(new URL(files.find((f) => f.startsWith("0074"))!, dir), "utf8"));

  const rows = sql.prepare("SELECT ref, traits_json FROM inventory ORDER BY id").all() as { ref: string; traits_json: string | null }[];
  expect(rows.map((r) => [r.ref, r.traits_json && JSON.parse(r.traits_json)])).toEqual([
    ["phase_treads", { blink: 7 }],
    // 0074 wrote the id this trait had then: 0078 renames it.
    ["springheels", { long_jump: 2 }],
    ["lookout_cap", null],
    ["cloudsteps", { hover: 1 }],
    ["hauberk", null],
  ]);
  const cols = (table: string) => (sql.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
  for (const table of ["inventory", "town_gear"]) {
    expect(cols(table)).toContain("traits_json");
    expect(cols(table)).not.toContain("extras_json");
  }
});
