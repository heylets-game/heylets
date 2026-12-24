// How big a change to a number is shown as (src/client/ui/changeSize.ts): its arrows, its colour's strength, and whether it is good.

import { describe, expect, it } from "vitest";
import { BIG_CHANGE, HUGE_CHANGE, LEAST_BASE, changeSize } from "../src/client/ui/changeSize";

describe("changeSize", () => {
  it("gives one, two or three arrows by the share of what it was", () => {
    expect(changeSize(100, 110)).toMatchObject({ tone: "good", way: "up", arrows: 1 });
    expect(changeSize(100, 100 + 100 * BIG_CHANGE)).toMatchObject({ arrows: 2 });
    expect(changeSize(100, 100 + 100 * HUGE_CHANGE)).toMatchObject({ arrows: 3, strength: 1 });
    expect(changeSize(100, 20)).toMatchObject({ tone: "bad", way: "down", arrows: 3 });
  });

  it("grows stronger with the change, and never past full", () => {
    const at = [105, 120, 140, 170].map((to) => changeSize(100, to).strength);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(changeSize(100, 900).strength).toBe(1);
  });

  it("measures a change from nothing, or next to it, against a least amount", () => {
    expect(LEAST_BASE[""]).toBe(4);
    expect(changeSize(0, 1).arrows).toBe(1);
    expect(changeSize(0, 2).arrows).toBe(2);
    expect(changeSize(0, 3).arrows).toBe(3);
    expect(changeSize(2, 3).arrows).toBe(1);
    expect(changeSize(0, 5, { unit: "%" }).arrows).toBe(1);
  });

  it("is good going down where less is better, and measures numbers below zero by their size", () => {
    expect(changeSize(10, 5, { higherIsBetter: false })).toMatchObject({ tone: "good", way: "down", arrows: 2 });
    expect(changeSize(-20, -30, { higherIsBetter: false, unit: "%" })).toMatchObject({ tone: "good", way: "down", arrows: 2 });
    expect(changeSize(5, 10, { higherIsBetter: false })).toMatchObject({ tone: "bad", way: "up", arrows: 3 });
  });

  it("marks no change as none", () => {
    expect(changeSize(7, 7)).toEqual({ tone: "same", way: "none", arrows: 0, strength: 0 });
    expect(changeSize(0, 0).tone).toBe("same");
  });
});
