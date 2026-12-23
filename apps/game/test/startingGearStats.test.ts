// Starting gear is made with stats, as a common piece of tier 1 (world gear/make.ts starterWeapon, starterGarb): a new hero's.
// Against a real SQLite database with the game's migrations applied (the stand-in for D1 in d1.ts).

import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE, STARTER_TIER, gearRating, rarityIndex, ratingSpent } from "@heylets/world";
import { confirmCharacter, dressInGarb, saveDraft } from "../src/server/db";
import { addHero, openDb } from "./d1";

let sql: DatabaseSync;
let db: D1Database;
beforeEach(() => {
  ({ sql, db } = openDb());
});

const TIER1 = gearRating(rarityIndex("common"), STARTER_TIER);
const statsOf = (json: string) => JSON.parse(json) as Record<string, number>;
const spent = (json: string) => ratingSpent({ statBonus: statsOf(json) });

describe("starting gear", () => {
  it("is made with a common tier 1 piece's stats for a new hero: their weapon, and the clothes they start in", async () => {
    addHero(sql, { id: "ann", name: "Ann", status: "draft", classId: "sage" });
    await saveDraft(db, "ann", "Ann", "sage", { str: 5, int: 5, vit: 5, agi: 5, dex: 5, wis: 5 } as never);
    sql.prepare("UPDATE characters SET appearance = ? WHERE player_id = 'ann'").run(JSON.stringify(DEFAULT_APPEARANCE));
    expect(await confirmCharacter(db, "ann")).toBe(true);
    const kit = sql.prepare("SELECT kind, ref, rarity, tier, stat_bonus_json FROM inventory WHERE player_id = 'ann'").all() as { kind: string; ref: string; rarity: string; tier: number; stat_bonus_json: string }[];
    expect(kit.map((i) => i.ref).sort()).toEqual(["garb_hat", "garb_shoes", "garb_trousers", "garb_tunic", "orb"]);
    for (const piece of kit) {
      expect(piece).toMatchObject({ rarity: "common", tier: 1 });
      expect(spent(piece.stat_bonus_json)).toBe(TIER1);
    }
  });

  it("is made with stats when a hero from before looks came in is first dressed", async () => {
    addHero(sql, { id: "ann", name: "Ann" });
    await dressInGarb(db, "ann", "paladin");
    const garb = sql.prepare("SELECT stat_bonus_json FROM inventory WHERE player_id = 'ann'").all() as { stat_bonus_json: string }[];
    expect(garb).toHaveLength(4);
    for (const piece of garb) expect(spent(piece.stat_bonus_json)).toBe(TIER1);
  });
});
