// Migration 0078: every migration applies in turn, and neither gear table is left with the extras column.

import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";

it("drops extras_json from the pack and the town chest", () => {
  const dir = new URL("../migrations/", import.meta.url);
  const sql = new DatabaseSync(":memory:");
  for (const f of readdirSync(dir).sort().filter((f) => f.endsWith(".sql") && f < "0079")) sql.exec(readFileSync(new URL(f, dir), "utf8"));
  const cols = (table: string) => (sql.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
  for (const table of ["inventory", "town_gear"]) {
    expect(cols(table)).not.toContain("extras_json");
    expect(cols(table)).toContain("traits_json");
  }
});
