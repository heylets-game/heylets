import { describe, expect, it } from "vitest";
import { smithied, smithyStat } from "./smithy";

describe("a step at the smithy", () => {
  it("adds a point to the stat the piece carries most of, the first of them on a tie", () => {
    expect(smithyStat({ kind: "armor", ref: "hauberk", statBonus: { vit: 2, str: 1 } })).toBe("vit");
    expect(smithyStat({ kind: "weapon", ref: "mace", statBonus: { dex: 1, str: 1 } })).toBe("str");
    expect(smithied({ kind: "armor", ref: "hauberk", statBonus: { vit: 2, str: 1 } })).toEqual({ vit: 3, str: 1 });
  });

  it("adds it, on a piece with no stats, to what its abilities use for a weapon, or to Vitality for armor", () => {
    expect(smithyStat({ kind: "weapon", ref: "staff", statBonus: {} })).toBe("int");
    expect(smithyStat({ kind: "weapon", ref: "gutting_knives", statBonus: {} })).toBe("dex");
    expect(smithyStat({ kind: "weapon", ref: "mace", statBonus: {} })).toBe("str");
    expect(smithyStat({ kind: "armor", ref: "cap", statBonus: {} })).toBe("vit");
    expect(smithied({ kind: "armor", ref: "cap", statBonus: {} })).toEqual({ vit: 1 });
  });
});
