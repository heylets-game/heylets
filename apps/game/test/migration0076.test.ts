// Migration 0076 (Trailblazer becomes Fleet) on rows as 0075 left them: the trait is swapped for Fleet at 1, or the
// Fleet a piece had if that is more; other traits stay, in both tables.

import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";

it("gives every piece with Trailblazer Fleet in its place", () => {
  const dir = new URL("../migrations/", import.meta.url);
  const files = readdirSync(dir).sort();
  const sql = new DatabaseSync(":memory:");
  for (const f of files.filter((f) => f < "0076")) sql.exec(readFileSync(new URL(f, dir), "utf8"));

  sql.prepare("INSERT INTO players (id, name, created_at) VALUES ('ann', 'Ann', 0)").run();
  const put = sql.prepare("INSERT INTO inventory (player_id, kind, ref, name, rarity, slot, equipped, created_at, traits_json) VALUES ('ann', 'armor', 'pathfinders', 'x', 'rare', 'legs', 0, 0, ?)");
  put.run('{"trailblazer":1}');
  put.run('{"trailblazer":1,"fleet":2,"lamp":1}');
  put.run('{"steady":1}');
  put.run(null);

  sql.exec(readFileSync(new URL(files.find((f) => f.startsWith("0076"))!, dir), "utf8"));

  const rows = sql.prepare("SELECT traits_json FROM inventory ORDER BY id").all() as { traits_json: string | null }[];
  expect(rows.map((r) => (r.traits_json ? JSON.parse(r.traits_json) : null))).toEqual([{ fleet: 1 }, { fleet: 2, lamp: 1 }, { steady: 1 }, null]);
});
