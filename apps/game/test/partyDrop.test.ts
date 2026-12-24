// Handing something out of the bag to one of the party (src/client/partyDrop.ts): who can take it, and where their
// cards go so that they can be reached.

import { describe, expect, it } from "vitest";
import { STACK_MAX, charterItem } from "@heylets/world";
import { clearPlace, giveProblem } from "../src/client/partyDrop";
import type { Stack } from "../src/client/ui/Slots";
import type { PartyPack } from "../src/server/partybags";

const pack = (o: Partial<PartyPack> = {}, carried = 0, limit = 10) =>
  ({ id: "bo", name: "Bo", classId: "rogue", level: 1, inventory: [], materials: {}, consumables: {}, charters: [], carry: { carried, limit }, ...o }) as unknown as PartyPack;
const wood = (qty: number): Stack => ({ t: "mat", key: "mat:wood:0", kind: "wood", qty, total: qty });
const ring = { t: "gear", key: "gear:1", item: { id: 1, slot: "ring", ref: "ring" } } as unknown as Stack;

describe("giveProblem", () => {
  it("counts the squares it would fill", () => {
    expect(giveProblem(ring, pack({}, 9))).toBeNull();
    expect(giveProblem(ring, pack({}, 10))).toBe("No room");
    expect(giveProblem(wood(1), pack({}, 10))).toBe("No room");
  });

  it("lets a stack top up one they have, in a full pack", () => {
    expect(giveProblem(wood(1), pack({ materials: { wood: STACK_MAX - 1 } }, 10))).toBeNull();
    expect(giveProblem(wood(2), pack({ materials: { wood: STACK_MAX - 1 } }, 10))).toBe("No room");
    const blank: Stack = { t: "stone", key: "stone::0", stone: [], qty: 1, total: 1 };
    expect(charterItem([])).toBeTruthy();
    expect(giveProblem(blank, pack({ charters: [{ stone: [], qty: 1 }] as PartyPack["charters"] }, 10))).toBeNull();
  });

  it("refuses what is worn, and anything in a fight", () => {
    expect(giveProblem(ring, pack(), { worn: true })).toBe("Take it off first");
    expect(giveProblem(ring, pack(), { fighting: true })).toBe("In a fight");
  });
});

describe("clearPlace", () => {
  const cards = { left: 1000, right: 1250, top: 16, bottom: 200 };
  it("leaves the cards alone where the bag is not over them", () => {
    expect(clearPlace(cards, { left: 100, right: 700, top: 0, bottom: 800 })).toBeNull();
    expect(clearPlace(cards, { left: 600, right: 1258, top: 220, bottom: 800 })).toBeNull();
  });
  it("puts them beside the bag, or along its top where there is no room", () => {
    expect(clearPlace(cards, { left: 600, right: 1258, top: 10, bottom: 800 })).toEqual({ left: 338, top: 16, width: 250, row: false });
    expect(clearPlace({ left: 310, right: 352, top: 8, bottom: 200 }, { left: 6, right: 354, top: 34, bottom: 700 })).toEqual({ left: 6, top: 34, width: 348, row: true });
  });
});
