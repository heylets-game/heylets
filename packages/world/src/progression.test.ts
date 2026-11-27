import { describe, expect, it } from "vitest";
import { DEFAULT_STATS, STARTING_STATS } from "@gantt-quest/core";
import { MAX_LEVEL, applyXp, atMaxLevel, barPixels, healthBand, makeRng, rollStartingStats, xpProgress, xpToNext } from "./index";

describe("progression", () => {
  it("rolls starting stats around the class baseline", () => {
    const rng = makeRng(5);
    for (let i = 0; i < 50; i++) {
      const s = rollStartingStats(rng, "qa_paladin");
      expect(s.str).toBeGreaterThanOrEqual(8);
      expect(s.str).toBeLessThanOrEqual(11);
    }
  });

  it("levels up with one class stat a level, taking turns down the class's list, and a free point on the even ones", () => {
    const p = { classId: "qa_paladin", level: 1, xp: 0, stats: { ...STARTING_STATS.qa_paladin }, unspent: 0 };
    const out = applyXp(p, xpToNext(1) + xpToNext(2) + 5);
    expect(out.level).toBe(3);
    expect(out.xp).toBe(5);
    expect(out.levelsGained).toBe(2);
    // Level 2 gives a free point, level 3 none.
    expect(out.unspent).toBe(1);
    // The Paladin grows Strength then Vitality: level 2 is Strength's turn, level 3 Vitality's.
    expect(out.stats).toEqual({ ...p.stats, str: p.stats.str + 1, vit: p.stats.vit + 1 });
    const four = applyXp(out, xpToNext(3) - 5);
    expect(four.stats).toEqual({ ...p.stats, str: p.stats.str + 2, vit: p.stats.vit + 1 });
    expect(p.stats.str).toBe(STARTING_STATS.qa_paladin.str);
  });
});

describe("overhead plate", () => {
  it("measures XP through the current level", () => {
    expect(xpProgress(1, 0)).toBe(0);
    expect(xpProgress(1, xpToNext(1) / 2)).toBeCloseTo(0.5);
    expect(xpProgress(3, xpToNext(3) * 2)).toBe(1);
    expect(xpProgress(2, -5)).toBe(0);
    expect(xpProgress(2, Number.NaN)).toBe(0);
  });

  it("agrees with levelling: xp left over after a level-up is progress into the next", () => {
    const after = applyXp({ classId: "test", level: 1, xp: 0, stats: { ...DEFAULT_STATS }, unspent: 0 }, xpToNext(1) + 10);
    expect(after.level).toBe(2);
    expect(xpProgress(after.level, after.xp)).toBeCloseTo(10 / xpToNext(2));
  });

  it("bands health green, yellow and red", () => {
    expect(healthBand(1)).toBe("good");
    expect(healthBand(0.51)).toBe("good");
    expect(healthBand(0.5)).toBe("hurt");
    expect(healthBand(0.26)).toBe("hurt");
    expect(healthBand(0.25)).toBe("low");
    expect(healthBand(0)).toBe("low");
  });

  it("snaps bars to whole pixels, showing a sliver but never a false full", () => {
    expect(barPixels(0, 30)).toBe(0);
    expect(barPixels(0.001, 30)).toBe(1);
    expect(barPixels(0.5, 30)).toBe(15);
    expect(barPixels(0.999, 30)).toBe(29);
    expect(barPixels(1, 30)).toBe(30);
    expect(barPixels(2, 30)).toBe(30);
  });

  it("stops at level 20: no level past it, and no XP kept there", () => {
    expect(MAX_LEVEL).toBe(20);
    const stats = { ...STARTING_STATS.qa_paladin };
    const near = { classId: "qa_paladin", level: 19, xp: 0, stats, unspent: 0 };
    // Far more than enough for several levels: it goes to 20 and no further.
    const capped = applyXp(near, 1_000_000);
    expect(capped.level).toBe(20);
    expect(capped.levelsGained).toBe(1);
    expect(capped.xp).toBe(0);
    expect(capped.unspent).toBe(1);
    expect(capped.stats.str).toBe(stats.str + 1);
    // At the cap, more XP changes nothing.
    const again = applyXp(capped, 5_000);
    expect(again).toMatchObject({ level: 20, xp: 0, unspent: 1, levelsGained: 0 });
    expect(again.stats).toEqual(capped.stats);
    expect(atMaxLevel(20)).toBe(true);
    expect(atMaxLevel(19)).toBe(false);
    expect(xpToNext(20)).toBe(0);
    expect(xpProgress(20, 0)).toBe(1);
  });
});
