import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { ABILITIES, STAT_KEYS, WEAPONS, abilitiesFor, formerIds, type ItemDef } from "@heylets/world";
import type { StatKey } from "@heylets/core";

// The migration that turns gear's old power and armor into stat points (0072_gear_stats_only.sql) writes out by hand
// the stat each weapon's abilities use. Here it is run on gear of every kind, and must put each point where a step at
// the smithy would (smithyStat below: the old smithy's rule, kept here since the smith no longer adds steps, so the
// migration is still checked against what it was written to match).

const MIGRATION = "0072_gear_stats_only.sql";

/**
 * The stat a step at the old smithy added a point to: the one the piece carried most of (the first in STAT_KEYS on a
 * tie). A piece that carried none took it in the stat its abilities use, for a weapon (its first ability's), or in
 * Vitality, for armor.
 */
function smithyStat(item: Pick<ItemDef, "kind" | "ref" | "statBonus">): StatKey {
  const best = STAT_KEYS.reduce<StatKey | null>((b, k) => ((item.statBonus[k] ?? 0) > (b ? item.statBonus[b] ?? 0 : 0) ? k : b), null);
  if (best) return best;
  if (item.kind === "weapon") return ABILITIES[abilitiesFor(item.ref)[0]]?.stat ?? "str";
  return "vit";
}

function beforeAndAfter(setUp: (sql: DatabaseSync) => void): DatabaseSync {
  const dir = new URL("../migrations/", import.meta.url);
  const files = readdirSync(dir).sort();
  const at = files.indexOf(MIGRATION);
  const sql = new DatabaseSync(":memory:");
  // The gear here belongs to no player: nothing but its stats is looked at.
  sql.exec("PRAGMA foreign_keys = OFF");
  for (const file of files.slice(0, at)) sql.exec(readFileSync(new URL(file, dir), "utf8"));
  setUp(sql);
  for (const file of files.slice(at)) sql.exec(readFileSync(new URL(file, dir), "utf8"));
  return sql;
}

type Piece = { kind: ItemDef["kind"]; ref: string; power: number; stats: Partial<ItemDef["statBonus"]> };

const PIECES: Piece[] = [
  // Its biggest stat takes the points.
  { kind: "armor", ref: "hauberk", power: 6, stats: { vit: 2, str: 1 } },
  // A tie goes to the first of the stats, in their order.
  { kind: "weapon", ref: "mace", power: 3, stats: { dex: 1, str: 1 } },
  // None: a weapon's ability stat, every weapon there is.
  ...Object.keys(WEAPONS).map((ref): Piece => ({ kind: "weapon", ref, power: 2, stats: {} })),
  // None, on armor: Vitality.
  { kind: "armor", ref: "cap", power: 2, stats: {} },
  // No power: left as it was.
  { kind: "trinket", ref: "band", power: 0, stats: { agi: 1 } },
];

describe("gear's old power and armor, as stat points", () => {
  it("puts each point where a step at the smithy would, in the pack and in the town chest alike", () => {
    const sql = beforeAndAfter((db) => {
      const pack = db.prepare(
        `INSERT INTO inventory (player_id, kind, ref, name, rarity, slot, power, level_req, icon, stat_bonus_json, equipped, created_at)
         VALUES ('p', ?, ?, 'x', 'rare', 'body', ?, 1, 'x', ?, 0, 0)`,
      );
      const chest = db.prepare(
        `INSERT INTO town_gear (id, tab_id, kind, ref, name, rarity, slot, power, level_req, icon, stat_bonus_json, put_at)
         VALUES (?, 1, ?, ?, 'x', 'rare', 'body', ?, 1, 'x', ?, 0)`,
      );
      PIECES.forEach((p, i) => {
        // Saved then under the id it had then: 0078 renames it after (oldids.ts).
        const ref = formerIds(p.ref)[0] ?? p.ref;
        pack.run(p.kind, ref, p.power, JSON.stringify(p.stats));
        chest.run(i + 1, p.kind, ref, p.power, JSON.stringify(p.stats));
      });
    });
    for (const table of ["inventory", "town_gear"]) {
      const rows = sql.prepare(`SELECT kind, ref, power, stat_bonus_json FROM ${table} ORDER BY rowid`).all() as { kind: ItemDef["kind"]; ref: string; power: number; stat_bonus_json: string }[];
      rows.forEach((row, i) => {
        const p = PIECES[i];
        const stat = smithyStat({ kind: p.kind, ref: p.ref, statBonus: p.stats });
        const want = p.power > 0 ? { ...p.stats, [stat]: (p.stats[stat] ?? 0) + p.power } : p.stats;
        expect(JSON.parse(row.stat_bonus_json), `${table} ${p.ref}`).toEqual(want);
        expect(row.power, `${table} ${p.ref}`).toBe(0);
      });
    }
  });
});
