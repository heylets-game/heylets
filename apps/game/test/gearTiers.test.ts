import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { ItemDef } from "@gantt-quest/world";

// The migration that gives gear a tier (0072_gear_tiers.sql) has to work out what level each piece made before it was
// made at, from what the piece kept. Here gear is made as it was before 0071 (power and armor still its own, the
// level it needed to wear it), both migrations run over it, and each piece must come out with the tier its drop
// level points to.

const FIRST = "0071_gear_stats_only.sql";

function migrated(setUp: (sql: DatabaseSync) => void): DatabaseSync {
  const dir = new URL("../migrations/", import.meta.url);
  const files = readdirSync(dir).sort();
  const at = files.indexOf(FIRST);
  const sql = new DatabaseSync(":memory:");
  sql.exec("PRAGMA foreign_keys = OFF");
  for (const file of files.slice(0, at)) sql.exec(readFileSync(new URL(file, dir), "utf8"));
  setUp(sql);
  for (const file of files.slice(at)) sql.exec(readFileSync(new URL(file, dir), "utf8"));
  return sql;
}

const RARITIES = ["common", "uncommon", "rare", "epic", "legendary"] as const;

/** A piece as it was made before 0071, at `level`: its power (with the smithy's steps), its points and the level it asked for. */
function oldPiece(kind: ItemDef["kind"], slot: string, rarity: (typeof RARITIES)[number], level: number, upgrades = 0) {
  const ri = RARITIES.indexOf(rarity);
  const power = kind === "weapon" ? ri + Math.floor(level / 4) : kind === "armor" ? (slot === "body" ? 3 : 2) + ri + Math.floor(level / 3) : 0;
  const points = kind === "weapon" ? Math.floor(ri / 2) : kind === "armor" ? ri : ri + 1;
  return { kind, slot, rarity, level, upgrades, power: power + upgrades, stats: points > 0 ? { dex: points } : {}, levelReq: ri >= 2 ? Math.max(1, level - 1) : 1 };
}

/** The tier 0072 means to give it: the drop level back for rare and better, what the power tells for the rest. */
function wanted(p: ReturnType<typeof oldPiece>): number {
  if (["rare", "epic", "legendary"].includes(p.rarity)) return p.levelReq + 1;
  if (p.kind === "weapon") return Math.max(1, 4 * Math.floor(p.level / 4));
  if (p.kind === "armor") return Math.max(1, 3 * Math.floor(p.level / 3));
  return 1;
}

const PIECES = [1, 2, 4, 7, 9, 12, 20].flatMap((level) =>
  RARITIES.flatMap((rarity) => [
    oldPiece("weapon", "main_hand", rarity, level),
    oldPiece("armor", "body", rarity, level),
    oldPiece("armor", "helmet", rarity, level, rarity === "uncommon" ? 2 : 0),
    oldPiece("trinket", "ring", rarity, level),
  ]),
);

describe("gear made before tiers", () => {
  it("gets the tier its drop level points to, in the pack and in the town chest alike, its stats left as they were", () => {
    const sql = migrated((db) => {
      const pack = db.prepare(
        `INSERT INTO inventory (player_id, kind, ref, name, rarity, slot, power, level_req, icon, stat_bonus_json, equipped, created_at, upgrades)
         VALUES ('p', ?, 'mace', 'x', ?, ?, ?, ?, 'x', ?, 0, 0, ?)`,
      );
      const chest = db.prepare(
        `INSERT INTO town_gear (id, tab_id, kind, ref, name, rarity, slot, power, level_req, icon, stat_bonus_json, put_at, upgrades)
         VALUES (?, 1, ?, 'mace', 'x', ?, ?, ?, ?, 'x', ?, 0, ?)`,
      );
      PIECES.forEach((p, i) => {
        pack.run(p.kind, p.rarity, p.slot, p.power, p.levelReq, JSON.stringify(p.stats), p.upgrades);
        chest.run(i + 1, p.kind, p.rarity, p.slot, p.power, p.levelReq, JSON.stringify(p.stats), p.upgrades);
      });
    });
    for (const table of ["inventory", "town_gear"]) {
      const rows = sql.prepare(`SELECT tier, stat_bonus_json FROM ${table} ORDER BY rowid`).all() as { tier: number; stat_bonus_json: string }[];
      rows.forEach((row, i) => {
        const p = PIECES[i];
        const what = `${table} ${p.rarity} ${p.kind} ${p.slot} at level ${p.level}`;
        expect(row.tier, what).toBe(wanted(p));
        // 0071 turned its power into points; 0072 changes none of them.
        const points = Object.values(JSON.parse(row.stat_bonus_json) as Record<string, number>).reduce((a, b) => a + b, 0);
        expect(points, what).toBe(Object.values(p.stats).reduce((a, b) => a + b, 0) + p.power);
      });
    }
  });

  it("is tier 1 for gear made new from here on unless it says otherwise", () => {
    const sql = migrated(() => {});
    sql.prepare(`INSERT INTO inventory (player_id, kind, ref, name, rarity, slot, icon, stat_bonus_json, equipped, created_at) VALUES ('p', 'armor', 'x', 'x', 'common', 'body', 'x', '{}', 0, 0)`).run();
    expect(sql.prepare("SELECT tier FROM inventory").get()).toEqual({ tier: 1 });
  });
});
