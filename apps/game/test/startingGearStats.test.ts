// Starting gear is made with stats, as a common piece of tier 1 (world gear/make.ts starterWeapon, starterGarb): a new hero's,
// and (reroll mark 2, rerollOldGear) any hero's from before, the first time they come in after. Against a real SQLite
// database with the game's migrations applied (the stand-in for D1 in d1.ts).

import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE, STARTER_TIER, gearRating, profileOfRef, profileRating, rarityIndex, ratingSpent } from "@heylets/world";
import { confirmCharacter, dressInGarb, rerollOldGear, saveDraft } from "../src/server/db";
import { addHero, openDb } from "./d1";

let sql: DatabaseSync;
let db: D1Database;
beforeEach(() => {
  ({ sql, db } = openDb());
});

const TIER1 = gearRating(rarityIndex("common"), STARTER_TIER);
/** A staff is two-handed, so it is made with twice a piece of clothing's rating (GearProfile.ratingScale). */
const STAFF = profileRating(profileOfRef("staff"), rarityIndex("common"), STARTER_TIER);
const statsOf = (json: string) => JSON.parse(json) as Record<string, number>;
const spent = (json: string) => ratingSpent({ statBonus: statsOf(json) });
const total = (json: string) => Object.values(statsOf(json)).reduce((a, b) => a + b, 0);

/** A piece in Ann's inventory as it was saved before this change, unmarked (as the mark finds it). */
const put = (o: { ref: string; kind: string; slot: string; stats?: object; rarity?: string; tier?: number; upgrades?: number; traits?: object; reroll?: number }) =>
  Number(
    sql
      .prepare("INSERT INTO inventory (player_id, kind, ref, name, rarity, slot, tier, icon, stat_bonus_json, equipped, created_at, traits_json, upgrades, reroll) VALUES ('ann', ?, ?, ?, ?, ?, ?, 'x', ?, 1, 0, ?, ?, ?)")
      .run(o.kind, o.ref, o.ref, o.rarity ?? "common", o.slot, o.tier ?? 1, JSON.stringify(o.stats ?? {}), o.traits ? JSON.stringify(o.traits) : null, o.upgrades ?? 0, o.reroll ?? 0).lastInsertRowid,
  );
const row = (id: number) => sql.prepare("SELECT stat_bonus_json, tier, reroll FROM inventory WHERE id = ?").get(id) as { stat_bonus_json: string; tier: number; reroll: number };
// Reroll mark 2 is set by no migration now (the fold left it out, as every row is marked 1): marked here the way the
// one that set it did, every common weapon and piece of starting clothes with no trait that is not already marked.
const markStarting = () => {
  for (const table of ["inventory", "town_gear"]) {
    sql.exec(`UPDATE ${table} SET reroll = 2 WHERE reroll = 0 AND rarity = 'common' AND traits_json IS NULL AND (kind = 'weapon' OR ref LIKE 'garb\\_%' ESCAPE '\\')`);
  }
};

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

  it("from before is given its stats once, the old smithy's steps taken off, and nothing else is touched", async () => {
    addHero(sql, { id: "ann", name: "Ann", crew: "c1" });
    const weapon = put({ ref: "staff", kind: "weapon", slot: "main_hand" });
    // A tunic taken to the old smithy twice: the two points it has were the smithy's, and are taken off again (0084),
    // so it is given just the stats of a new piece.
    const tunic = put({ ref: "garb_tunic", kind: "armor", slot: "body", stats: { vit: 2 }, upgrades: 2 });
    // A common weapon that dropped with its stats, and one that had stats besides the smithy's.
    const dropped = put({ ref: "staff", kind: "weapon", slot: "main_hand", stats: { str: 3, dex: 2 } });
    const odd = put({ ref: "garb_hat", kind: "armor", slot: "helmet", stats: { str: 1, dex: 1 }, upgrades: 1 });
    // Rare gear is not even looked at.
    const rare = put({ ref: "staff", kind: "weapon", slot: "main_hand", rarity: "rare", tier: 3 });
    // Starting gear still waiting for the 0075 re-roll is filled by that.
    const waiting = put({ ref: "garb_shoes", kind: "trinket", slot: "boots", reroll: 1 });
    markStarting();
    expect([weapon, tunic, dropped, odd, waiting, rare].map((id) => row(id).reroll)).toEqual([2, 2, 2, 2, 1, 0]);

    expect(await rerollOldGear(db, "ann", "c1")).toBe(true);
    expect(spent(row(weapon).stat_bonus_json)).toBe(STAFF);
    expect(row(weapon).tier).toBe(1);
    expect(total(row(tunic).stat_bonus_json)).toBe(TIER1);
    expect(statsOf(row(dropped).stat_bonus_json)).toEqual({ str: 3, dex: 2 });
    // Its one step comes off its best stat, the first of them on a tie (smithy.ts unsmithied), and no stats are added.
    expect(statsOf(row(odd).stat_bonus_json)).toEqual({ dex: 1 });
    expect(spent(row(waiting).stat_bonus_json)).toBe(TIER1);
    expect(statsOf(row(rare).stat_bonus_json)).toEqual({});
    for (const id of [weapon, tunic, dropped, odd, waiting]) expect(row(id).reroll).toBe(0);
    // Once.
    const after = row(weapon);
    expect(await rerollOldGear(db, "ann", "c1")).toBe(false);
    expect(row(weapon)).toEqual(after);
  });

  it("from before, in the crew's town chest, is given its stats too", async () => {
    addHero(sql, { id: "ann", name: "Ann", crew: "c1" });
    sql.prepare("INSERT INTO town_tabs (id, crew_id, name, position, created_at) VALUES (1, 'c1', 'Tab', 0, 0)").run();
    sql.prepare("INSERT INTO town_gear (id, tab_id, kind, ref, name, rarity, slot, tier, stat_bonus_json, put_at) VALUES (900, 1, 'armor', 'garb_hat', 'Lantern Helm', 'common', 'helmet', 1, '{}', 0)").run();
    markStarting();
    await rerollOldGear(db, "ann", "c1");
    const hat = sql.prepare("SELECT stat_bonus_json, reroll FROM town_gear WHERE id = 900").get() as { stat_bonus_json: string; reroll: number };
    expect(spent(hat.stat_bonus_json)).toBe(TIER1);
    expect(hat.reroll).toBe(0);
  });
});
