import { describe, expect, it } from "vitest";
import { FREE_POINTS_PER_LEVEL, LEVELUP_AUTO_ALLOC, STARTING_STATS, freePointsAt, levelUpStat, xpForLevel } from "./stats";

describe("class stat tables", () => {
  it("every class starts with 30 points across the first five stats, Wisdom on top, and grows at least one stat", () => {
    for (const [id, stats] of Object.entries(STARTING_STATS)) {
      const { wis: _wis, ...five } = stats;
      expect(Object.values(five).reduce((a, b) => a + b, 0), id).toBe(30);
      const grows = LEVELUP_AUTO_ALLOC[id];
      expect(grows.length, id).toBeGreaterThan(0);
      for (const stat of grows) expect(Object.keys(stats), id).toContain(stat);
    }
    expect(Object.keys(LEVELUP_AUTO_ALLOC).sort()).toEqual(Object.keys(STARTING_STATS).sort());
  });
});

describe("freePointsAt", () => {
  it("gives a free point on every even level and none on the odd ones", () => {
    expect(freePointsAt(1)).toBe(0);
    for (let level = 2; level <= 20; level++) expect(freePointsAt(level), String(level)).toBe(level % 2 === 0 ? FREE_POINTS_PER_LEVEL : 0);
  });
});

describe("levelUpStat", () => {
  it("goes round the class's list, one stat a level from level 2", () => {
    const grows = LEVELUP_AUTO_ALLOC.qa_paladin;
    expect(levelUpStat("qa_paladin", 1)).toBeUndefined();
    for (let level = 2; level <= 20; level++) expect(levelUpStat("qa_paladin", level)).toBe(grows[(level - 2) % grows.length]);
  });

  it("takes a list of any length, and none for a class it does not know", () => {
    LEVELUP_AUTO_ALLOC.test_three = ["str", "dex", "vit"];
    try {
      expect([2, 3, 4, 5, 6].map((l) => levelUpStat("test_three", l))).toEqual(["str", "dex", "vit", "str", "dex"]);
    } finally {
      delete LEVELUP_AUTO_ALLOC.test_three;
    }
    expect(levelUpStat("nobody", 5)).toBeUndefined();
  });
});

describe("xpForLevel", () => {
  it("is nothing at level 1 and climbs with every level after", () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(100);
    for (let level = 2; level < 30; level++) expect(xpForLevel(level + 1)).toBeGreaterThan(xpForLevel(level));
  });
});
