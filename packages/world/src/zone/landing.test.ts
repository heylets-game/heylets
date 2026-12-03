import { describe, expect, it } from "vitest";
import { makeRng } from "../rng";
import { leavesOn, savesAgainst } from "./abilityscale";
import { STAT_EDGES, d20, landing, rollLanded, rollShown, statEdge } from "./rules";
import type { Roll } from "./types";

const roll = (over: Partial<Roll>): Roll => ({ id: "a", label: "x", kind: "attack", d20: [10], kept: 10, adv: 0, bonus: 0, total: 10, vs: 12, ok: false, crit: false, ...over });

describe("how a blow lands", () => {
  it("by a roll to hit: a critical, in full, weakly, or (a natural 1, or a blow that does no harm) not at all", () => {
    expect(landing(roll({ kept: 20, ok: true, crit: true }))).toBe("crit");
    expect(landing(roll({ kept: 15, ok: true }))).toBe("full");
    expect(landing(roll({ weak: true }))).toBe("weak");
    expect(landing(roll({ kept: 1 }))).toBe("none");
    expect(landing(roll({}))).toBe("none");
  });

  it("by a save, the other way round", () => {
    const save = (kept: number, ok: boolean) => landing(roll({ kind: "save", kept, ok }));
    expect([save(1, false), save(5, false), save(15, true), save(20, true)]).toEqual(["crit", "full", "weak", "none"]);
  });

  it("a natural 20 always saves and a natural 1 never does, whatever they add up to", () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 200; seed++) {
      const easy = d20(makeRng(seed), { id: "a", kind: "save", label: "x", adv: 0, bonus: 30, vs: 10 });
      const hard = d20(makeRng(seed), { id: "a", kind: "save", label: "x", adv: 0, bonus: 0, vs: 40 });
      expect(easy.ok).toBe(easy.kept !== 1);
      expect(hard.ok).toBe(hard.kept === 20);
      seen.add(easy.kept);
    }
    expect(seen.has(1) && seen.has(20)).toBe(true);
  });

  it("weakly: a fifth of it, rolled a quarter either way; a critical: all of it, half as much again and more", () => {
    const of100 = { min: 75, max: 125 };
    const got = new Set<number>();
    for (let seed = 1; seed <= 300; seed++) {
      const rng = makeRng(seed);
      const full = rollShown(rng, of100);
      const weak = rollLanded(rng, full, "weak", "hit");
      expect(weak).toMatchObject({ min: 15, max: 25, plus: 0, weak: "hit" });
      got.add(weak.total);
      expect(rollLanded(rng, full, "crit", "save", { times: 1.75 }).total).toBe(full.total + Math.round(full.total * 0.75));
      expect(rollLanded(rng, full, "full", "hit")).toBe(full);
    }
    expect([Math.min(...got), Math.max(...got)]).toEqual([15, 25]);
  });

  it("what stats add stops at the most the blow could do in full, and what they take off at nothing", () => {
    const rng = makeRng(3);
    const full = rollShown(rng, { min: 8, max: 12 }, 2, false, [{ name: "Rallied", n: 2 }]);
    expect(rollLanded(rng, full, "weak", "hit", { more: { name: "Strength", n: 500 } }).total).toBe(10);
    expect(rollLanded(rng, full, "weak", "save", { less: { name: "Wisdom", n: 500 } }).total).toBe(0);
    expect(rollLanded(rng, full, "crit", "hit", { times: 2, more: { name: "Dexterity", n: 7 } }).total).toBe(full.total * 2 + 7);
  });

  it("each stat gives a share of the blow's base damage a point, rounded down, and an enemy, with none, nothing", () => {
    const stats = { str: 29, int_stat: 0, vit: 0, agi: 0, dex: 0, wis: 0 };
    expect(statEdge({ stats }, "weakHit", 6)).toBe(Math.floor((6 * 29 * STAT_EDGES.weakHit.pct) / 100));
    expect(statEdge({}, "weakHit", 6)).toBe(0);
  });
});

describe("what is left by how it landed", () => {
  const usual = { effect: "bleeding" } as const;
  it("on a critical, what is said for one, or what a full one leaves; on a weak one, only what is said; on none, nothing", () => {
    const worse = { effect: "bleeding", stacks: 3 } as const;
    expect(leavesOn(usual, undefined, "crit")).toEqual([usual]);
    expect(leavesOn(usual, { crit: worse }, "crit")).toEqual([worse]);
    expect(leavesOn(usual, { crit: worse }, "full")).toEqual([usual]);
    expect(leavesOn(usual, { crit: worse }, "weak")).toEqual([]);
    expect(leavesOn(usual, { weak: [usual, worse] }, "weak")).toEqual([usual, worse]);
    expect(leavesOn(usual, { weak: worse }, "none")).toEqual([]);
  });
  it("is saved against by what it may leave", () => {
    expect(savesAgainst(usual, undefined)).toBe("bleeding");
    expect(savesAgainst(undefined, { crit: { effect: "stunned", turns: 1 } })).toBe("stunned");
    expect(savesAgainst(undefined, undefined)).toBeUndefined();
  });
});
