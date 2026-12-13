// Every migration applies in turn, and neither gear table has the extras column (a rolled extras column was made and
// dropped again before anything shipped: it was folded out of the migrations).

import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";

it("leaves neither the pack nor the town chest with extras_json", () => {
  const dir = new URL("../migrations/", import.meta.url);
  const sql = new DatabaseSync(":memory:");
  for (const f of readdirSync(dir).sort().filter((f) => f.endsWith(".sql"))) sql.exec(readFileSync(new URL(f, dir), "utf8"));
  const cols = (table: string) => (sql.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
  for (const table of ["inventory", "town_gear"]) {
    expect(cols(table)).not.toContain("extras_json");
    expect(cols(table)).toContain("traits_json");
  }
});
