import { describe, expect, it } from "vitest";
import { hexDistance, type HexPos } from "@heylets/core";
import { nearestBeside } from "../src/client/town/beside";
import { throughLatest } from "../src/client/town/latest";

describe("walking up beside someone in town", () => {
  const grid = { cols: 12, rows: 12 };
  const them: HexPos = { q: 5, r: 5 };

  it("goes to the open hex beside them that is nearest", () => {
    const from = { q: 9, r: 5 };
    const at = nearestBeside(them, from, grid, () => true)!;
    expect(hexDistance(at, them)).toBe(1);
    expect(hexDistance(at, from)).toBe(3);
  });

  it("goes round to another side where that one is taken, and nowhere when all are", () => {
    const from = { q: 9, r: 5 };
    const first = nearestBeside(them, from, grid, () => true)!;
    const second = nearestBeside(them, from, grid, (h) => h.q !== first.q || h.r !== first.r)!;
    expect(second).not.toEqual(first);
    expect(hexDistance(second, them)).toBe(1);
    expect(nearestBeside(them, from, grid, () => false)).toBeNull();
  });
});

describe("callbacks for something made once", () => {
  it("calls the newest version, and passes on what it is given and what it answers", () => {
    let factor = 2;
    const make = (by: number) => ({ times: (n: number) => n * by });
    const kept = throughLatest(make(factor), () => make(factor));
    expect(kept.times(5)).toBe(10);
    factor = 3;
    expect(kept.times(5)).toBe(15);
  });

  it("has only the ones it was first given, so asking whether there is one is answered truly", () => {
    const first: { onHover(): void; onPlace?(): void } = { onHover() {}, onPlace: undefined };
    const kept = throughLatest(first, () => ({ onHover() {}, onPlace() {} }));
    expect(kept.onPlace).toBeUndefined();
    expect("onHover" in kept).toBe(true);
  });
});
