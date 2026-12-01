import { describe, expect, it } from "vitest";
import { CREATION_FREE_POINTS, DEFAULT_STATS, STARTING_STATS } from "@gantt-quest/core";
import { MAX_LEVEL, applyXp, atMaxLevel, barPixels, creationPicks, healthBand, heroAtLevel, startingStats, toLevel, xpProgress, xpToNext } from "./index";

describe("progression", () => {
  it("starts a hero on their class's stats, with nothing rolled", () => {
    expect(startingStats("qa_paladin")).toEqual(STARTING_STATS.qa_paladin);
    expect(startingStats("nobody")).toEqual(DEFAULT_STATS);
    // A copy: changing it changes no class.
    startingStats("qa_paladin").str += 5;
    expect(STARTING_STATS.qa_paladin.str).toBe(9);
  });

  it("rebuilds a hero at any level from levelling alone: a class stat a level, and every free point left to place", () => {
    expect(heroAtLevel("qa_paladin", 1)).toEqual({ stats: STARTING_STATS.qa_paladin, unspent: CREATION_FREE_POINTS });
    // Levels 2 to 5: Strength, Vitality, Wisdom, Strength; free points on 2 and 4.
    const five = heroAtLevel("qa_paladin", 5);
    const pal = STARTING_STATS.qa_paladin;
    expect(five.stats).toEqual({ ...pal, str: pal.str + 2, vit: pal.vit + 1, wis: pal.wis + 1 });
    expect(five.unspent).toBe(CREATION_FREE_POINTS + 2);
    // It agrees with levelling up from level 1, but for the creation points.
    let p = { classId: "staff_sage", level: 1, xp: 0, stats: startingStats("staff_sage"), unspent: 0 };
    while (p.level < 12) p = applyXp(p, xpToNext(p.level));
    expect(heroAtLevel("staff_sage", 12)).toEqual({ stats: p.stats, unspent: p.unspent + CREATION_FREE_POINTS });
    // Not past the cap.
    expect(heroAtLevel("qa_paladin", 99)).toEqual(heroAtLevel("qa_paladin", MAX_LEVEL));
  });

  it("takes the points a new hero places only as stats by name, whole and not under 0, two at most", () => {
    expect(creationPicks(undefined)).toEqual({});
    expect(creationPicks({ str: 1, wis: 1 })).toEqual({ str: 1, wis: 1 });
    expect(creationPicks({ dex: 2, agi: 0 })).toEqual({ dex: 2 });
    expect(creationPicks({ dex: 3 })).toBeNull();
    expect(creationPicks({ str: 1, vit: 1, agi: 1 })).toBeNull();
    expect(creationPicks({ str: -1, vit: 3 })).toBeNull();
    expect(creationPicks({ luck: 1 })).toBeNull();
    expect(creationPicks({ str: 0.5 })).toBeNull();
    expect(creationPicks([1])).toBeNull();
  });

  it("levels up with one class stat a level, taking turns down the class's list, and a free point on the even ones", () => {
    const p = { classId: "qa_paladin", level: 1, xp: 0, stats: { ...STARTING_STATS.qa_paladin }, unspent: 0 };
    const out = applyXp(p, xpToNext(1) + xpToNext(2) + 5);
    expect(out.level).toBe(3);
    expect(out.xp).toBe(5);
    expect(out.levelsGained).toBe(2);
    // Level 2 gives a free point, level 3 none.
    expect(out.unspent).toBe(1);
    // The Paladin grows Strength, Vitality, then Wisdom: level 2 is Strength's turn, level 3 Vitality's, level 4 Wisdom's.
    expect(out.stats).toEqual({ ...p.stats, str: p.stats.str + 1, vit: p.stats.vit + 1 });
    const four = applyXp(out, xpToNext(3) - 5);
    expect(four.stats).toEqual({ ...p.stats, str: p.stats.str + 1, vit: p.stats.vit + 1, wis: p.stats.wis + 1 });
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

describe("taking a hero straight to a level", () => {
  const fresh = (classId: string) => ({ classId, level: 1, xp: 40, ...heroAtLevel(classId, 1) });

  it("goes up as levelling by XP would, keeping what they placed, with no XP into the new level", () => {
    const placed = { ...fresh("qa_paladin"), stats: { ...fresh("qa_paladin").stats, dex: fresh("qa_paladin").stats.dex + 2 }, unspent: CREATION_FREE_POINTS - 2 };
    let byXp: ReturnType<typeof applyXp> = { ...placed, xp: 0, levelsGained: 0 };
    while (byXp.level < 7) byXp = applyXp(byXp, xpToNext(byXp.level));
    expect(toLevel(placed, 7)).toEqual({ classId: "qa_paladin", level: 7, xp: 0, stats: byXp.stats, unspent: byXp.unspent });
  });

  it("comes back down by taking off what those levels gave, and is the same hero again", () => {
    const placed = { ...fresh("staff_sage"), stats: { ...fresh("staff_sage").stats, wis: fresh("staff_sage").stats.wis + 1 }, unspent: CREATION_FREE_POINTS - 1 };
    const up = toLevel(placed, 12);
    expect(toLevel(up, 1)).toEqual({ ...placed, xp: 0 });
  });

  it("is reset to the level's own stats coming down past free points already placed", () => {
    const up = toLevel(fresh("qa_paladin"), 10);
    // Every free point they had at 10 placed on Vitality.
    const spentAll = { ...up, stats: { ...up.stats, vit: up.stats.vit + up.unspent }, unspent: 0 };
    expect(toLevel(spentAll, 3)).toEqual({ classId: "qa_paladin", level: 3, xp: 0, ...heroAtLevel("qa_paladin", 3) });
  });

  it("stays between level 1 and the highest", () => {
    expect(toLevel(fresh("qa_paladin"), 99).level).toBe(MAX_LEVEL);
    expect(toLevel(fresh("qa_paladin"), 0).level).toBe(1);
  });
});
