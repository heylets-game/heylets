// Migration 0080: every stored id renamed to what it is now (packages/world/src/oldids.ts), against a SQLite database
// made with the migrations before it and filled the way the build before it left it.

import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { SQL_DEPTH_LIMIT, migrationSql } from "../scripts/rename-ids.ts";

const dir = new URL("../migrations/", import.meta.url);
const FILE = "0080_renamed_ids.sql";
const read = (file: string) => readFileSync(new URL(file, dir), "utf8");

let sql: DatabaseSync;
beforeEach(() => {
  sql = new DatabaseSync(":memory:");
  for (const file of readdirSync(dir).sort().filter((f) => f < FILE)) sql.exec(read(file));
  sql.exec("PRAGMA foreign_keys = OFF");
});
const migrate = () => sql.exec(read(FILE));
const one = (q: string) => sql.prepare(q).get() as Record<string, unknown>;
const all = (q: string) => sql.prepare(q).all() as Record<string, unknown>[];

describe("migration 0080, old ids renamed", () => {
  it("is what the rename script makes of the table today", () => {
    expect(read(FILE)).toBe(migrationSql());
  });

  it("nests no statement deeper than D1 allows (local SQLite would let it by)", () => {
    // How deep a statement nests, by its brackets, and its OR chain: each is a level of the expression tree.
    const depth = (statement: string) => {
      let at = 0;
      let most = 0;
      for (const ch of statement.replace(/'(?:[^']|'')*'/g, "''")) {
        if (ch === "(") most = Math.max(most, ++at);
        if (ch === ")") at--;
      }
      return most + (statement.match(/ OR /g)?.length ?? 0);
    };
    const statements = read(FILE).split("\n").filter((l) => l.startsWith("UPDATE") || l.startsWith("ALTER"));
    expect(Math.max(...statements.map(depth))).toBeLessThan(SQL_DEPTH_LIMIT - 10);
  });

  it("renames a hero's class, their Intelligence column, and the ids in their loadout", () => {
    sql.exec(`INSERT INTO characters (player_id, name, class_id, status, level, xp, str, int_stat, vit, agi, dex, unspent_points, gold, created_at, wis, ability_loadout)
      VALUES ('ann', 'fleet', 'qa_paladin', 'active', 3, 0, 9, 4, 9, 4, 4, 0, 0, 0, 6, '{"slots":["butt_stroke","raise_guard","against_the_waves","encore"]}')`);
    migrate();
    expect(one("SELECT name, class_id, int, ability_loadout FROM characters")).toEqual({
      // A name is not an id, though it is spelled like one.
      name: "fleet",
      class_id: "paladin",
      int: 4,
      // The swapped pair each moves once; encore keeps its id (second_wind is a passive's).
      ability_loadout: '{"slots":["bludgeon","against_the_waves","endure","encore"]}',
    });
  });

  it("renames gear, its pictures, the stat keys and traits on it", () => {
    sql.exec(`INSERT INTO inventory (player_id, kind, ref, name, rarity, slot, stat_bonus_json, equipped, created_at, icon, traits_json) VALUES
      ('ann', 'weapon', 'pager_axe', 'Foghorn Axe', 'rare', 'main_hand', '{"str":2,"int_stat":1}', 1, 0, 'pager-axe', '[{"id":"long_jump"},{"id":"fleet"},{"id":"close_shot"}]'),
      ('ann', 'weapon', 'maul', 'Ship''s Anchor', 'rare', 'main_hand', '{}', 0, 0, 'maul', '[]')`);
    migrate();
    expect(all("SELECT ref, icon, stat_bonus_json, traits_json FROM inventory ORDER BY id")).toEqual([
      { ref: "foghorn_axe", icon: "foghorn-axe", stat_bonus_json: '{"str":2,"int":1}', traits_json: '[{"id":"spring_heels"},{"id":"freedom_of_movement"},{"id":"close_shot"}]' },
      { ref: "ships_anchor", icon: "ships_anchor", stat_bonus_json: "{}", traits_json: "[]" },
    ]);
  });

  it("makes lodestones charters, ranked modifiers and all, and the chest's tab with them", () => {
    sql.exec(`INSERT INTO consumables (player_id, kind, qty) VALUES ('ann', 'lodestone', 2), ('ann', 'lodestone:lodebearing+piloted2', 1), ('ann', 'lodestone:piloted+lodebearing3', 1), ('ann', 'healing', 3)`);
    sql.exec(`INSERT INTO town_tabs (crew_id, name, kind, color, position, created_at) VALUES ('c', 'Lodestones', 'lodestones', '#fff', 2, 0), ('c', 'My stones', 'lodestones', '#fff', 3, 0)`);
    sql.exec(`INSERT INTO atlas_nodes (crew_id, node, status, opened_at, stone) VALUES ('c', 'n1', 'open', 0, 'lodebearing2+piloted')`);
    migrate();
    expect(all("SELECT kind FROM consumables ORDER BY rowid").map((r) => r.kind)).toEqual(["charter", "charter:well_charted+piloted2", "charter:piloted+well_charted3", "healing"]);
    expect(all("SELECT name, kind FROM town_tabs ORDER BY position")).toEqual([{ name: "Charters", kind: "charters" }, { name: "My stones", kind: "charters" }]);
    expect(one("SELECT charter FROM atlas_nodes")).toEqual({ charter: "well_charted2+piloted" });
  });

  it("renames ids in a zone's state, JSON kept in JSON included, and leaves prose alone", () => {
    const state = { units: [{ kind: "alpha", name: "alpha", classId: "sre_warden", conditions: [{ kind: "mending" }, { kind: "invisible" }], stats: { int_stat: 5 } }], log: "Ann swings the maul", kept: JSON.stringify({ ref: "tome" }) };
    sql.prepare("INSERT INTO zones (code, seed, options_json, state_json, status, created_by, created_at, updated_at) VALUES ('z', 's', ?, ?, 'active', 'ann', 0, 0)").run(JSON.stringify({ site: "citadel" }), JSON.stringify(state));
    migrate();
    const row = one("SELECT options_json, state_json FROM zones") as { options_json: string; state_json: string };
    expect(JSON.parse(row.options_json)).toEqual({ site: "stronghold" });
    const after = JSON.parse(row.state_json);
    expect(after.units[0]).toMatchObject({ kind: "pack_leader", classId: "warden", conditions: [{ kind: "healing_aura" }, { kind: "unseen" }], stats: { int: 5 } });
    expect(after.log).toBe("Ann swings the maul");
    expect(JSON.parse(after.kept)).toEqual({ ref: "logbook" });
  });

  it("renames what content overrides are for", () => {
    sql.exec(`INSERT INTO content_overrides (kind, target, value_json, updated_by, updated_at) VALUES ('stats', 'weapon:maul', '{"abilities":["butt_stroke"]}', 'x', 0), ('palette', 'qa_paladin', '{}', 'x', 0)`);
    migrate();
    expect(all("SELECT target, value_json FROM content_overrides ORDER BY target")).toEqual([
      { target: "paladin", value_json: "{}" },
      { target: "weapon:ships_anchor", value_json: '{"abilities":["bludgeon"]}' },
    ]);
  });
});
