// Migration 0075 (Quick off the mark becomes the initiative extra) on rows as 0074 left them: the trait's number moves
// to +Initiative, on top of any there was, and the trait goes; a strength of 0 adds nothing; other traits stay.

import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";

it("turns Quick off the mark into the same +Initiative", () => {
  const dir = new URL("../migrations/", import.meta.url);
  const files = readdirSync(dir).sort();
  const sql = new DatabaseSync(":memory:");
  for (const f of files.filter((f) => f < "0075")) sql.exec(readFileSync(new URL(f, dir), "utf8"));

  sql.prepare("INSERT INTO players (id, name, created_at) VALUES ('ann', 'Ann', 0)").run();
  const put = sql.prepare("INSERT INTO inventory (player_id, kind, ref, name, rarity, slot, equipped, created_at, extras_json, traits_json) VALUES ('ann', 'armor', ?, 'x', 'rare', 'helmet', 0, 0, ?, ?)");
  put.run("lookout_cap", null, '{"quick":2}');
  put.run("lookout_cap", '{"initiative":1,"defence":1}', '{"quick":3,"lamp":1}');
  put.run("lookout_cap", null, '{"quick":0}');
  put.run("storm_crown", null, '{"clear_head":1}');

  sql.exec(readFileSync(new URL(files.find((f) => f.startsWith("0075"))!, dir), "utf8"));

  const rows = sql.prepare("SELECT extras_json, traits_json FROM inventory ORDER BY id").all() as { extras_json: string | null; traits_json: string | null }[];
  const parse = (s: string | null) => (s ? JSON.parse(s) : null);
  expect(rows.map((r) => [parse(r.extras_json), parse(r.traits_json)])).toEqual([
    [{ initiative: 2 }, null],
    [{ initiative: 4, defence: 1 }, { lamp: 1 }],
    [null, null],
    [null, { clear_head: 1 }],
  ]);
});
