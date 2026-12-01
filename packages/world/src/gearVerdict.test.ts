// How a piece stands against what is in its slot (gear.ts gearVerdict): by gear budget and rarity, not stat by stat.

import { describe, expect, it } from "vitest";
import { gearBudget, gearVerdict, type ItemDef, type Rarity } from "./gear";
import { gearRating } from "./gearstats";

const ring = (rarity: Rarity, tier: number, o: Partial<ItemDef> = {}): ItemDef =>
  ({ kind: "trinket", ref: "ring", name: "Ring", rarity, slot: "ring", statBonus: { str: 3 }, tier, icon: "ring", ...o }) as ItemDef;

describe("gear verdicts", () => {
  it("weigh a piece's budget: its rating for rarity and tier, and a point a smithy step", () => {
    expect(gearBudget(ring("rare", 4))).toBe(gearRating(2, 4));
    expect(gearBudget(ring("rare", 4, { upgrades: 2 }))).toBe(gearRating(2, 4) + 2);
  });

  it("call better in budget or rarity, and worse in neither, an upgrade; the reverse a downgrade", () => {
    expect(gearVerdict(ring("common", 5), ring("common", 4))).toBe("UPGRADE");
    expect(gearVerdict(ring("rare", 4), ring("common", 4))).toBe("UPGRADE");
    expect(gearVerdict(ring("common", 4), ring("common", 4, { upgrades: 1 }))).toBe("DOWNGRADE");
    expect(gearVerdict(ring("uncommon", 3), ring("rare", 4))).toBe("DOWNGRADE");
    expect(gearVerdict(ring("epic", 1), null)).toBe("UPGRADE");
  });

  it("call better in one and worse in the other a sidegrade, whatever the stats say", () => {
    // A rarer piece a tier down: more rarity, less budget.
    expect(gearVerdict(ring("legendary", 2, { statBonus: { str: 99 } }), ring("common", 6, { statBonus: { str: 1 } }))).toBe("SIDEGRADE");
  });

  it("call alike budget and rarity the same piece, or a sidegrade when its stats or trait differ", () => {
    expect(gearVerdict(ring("rare", 4), ring("rare", 4))).toBe("SAME");
    expect(gearVerdict(ring("rare", 4, { statBonus: { dex: 3 } }), ring("rare", 4))).toBe("SIDEGRADE");
  });
});
