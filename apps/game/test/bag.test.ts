import { describe, expect, it } from "vitest";
import { CHEST_COLS, PACK_COLS, PACK_ROWS, charterItem } from "@heylets/world";
import { bagRules, CHARTERS_STAY, SIDE_VERBS, STAYS_IN_PACK } from "../src/client/bag/rules";
import { bagLayout, DOLL_ROWS, U } from "../src/client/bag/sizes";
import type { Stack } from "../src/client/ui/Slots";

const DESK = { w: 1440, h: 900 };
const PHONE = { w: 390, h: 760 };
const SIDEWAYS = { w: 844, h: 390 };

describe("how big the bag is drawn", () => {
  it("is full size on a desktop, alone or with a chest beside it", () => {
    expect(bagLayout(DESK, null, { open: true })).toEqual({ pair: null, wide: false, bagU: U, sideU: expect.any(Number) });
    const both = bagLayout(DESK, { kind: "chest", rows: 5 }, { open: true });
    expect(both.pair).toBeNull();
    expect(both.sideU).toBeLessThanOrEqual(U);
  });

  it("shrinks so the pack fits across a phone", () => {
    const { bagU, wide } = bagLayout(PHONE, null, { open: true });
    expect(bagU * PACK_COLS).toBeLessThan(PHONE.w);
    expect(wide).toBe(false);
  });

  it("lies open on a phone on its side, unless what is behind it is needed", () => {
    const open = bagLayout(SIDEWAYS, null, { open: true });
    expect(open.wide).toBe(true);
    expect(open.bagU * 2 * PACK_COLS).toBeLessThan(SIDEWAYS.w);
    expect(open.bagU * DOLL_ROWS).toBeLessThan(SIDEWAYS.h);
    expect(bagLayout(SIDEWAYS, null, { open: false }).wide).toBe(false);
  });

  it("shares a phone with whatever is beside it: one over the other upright, side by side on its side", () => {
    for (const beside of [{ kind: "trade" }, { kind: "town" }, { kind: "party" }, { kind: "chest", rows: 4 }] as const) {
      const up = bagLayout(PHONE, beside, { open: true });
      expect(up.pair?.abreast).toBe(false);
      expect(up.sideU * CHEST_COLS).toBeLessThan(PHONE.w);
      const side = bagLayout(SIDEWAYS, beside, { open: true });
      expect(side.pair?.abreast).toBe(true);
      expect(side.bagU * PACK_ROWS).toBeLessThan(SIDEWAYS.h);
      expect(side.wide).toBe(false);
    }
  });

  it("is drawn at these sizes: slots.css counts the same pixels, so a change here is a change there", () => {
    const sizes = (view: typeof DESK, beside: Parameters<typeof bagLayout>[1]) => {
      const { bagU, sideU } = bagLayout(view, beside, { open: true });
      return [bagU, sideU];
    };
    expect({ desk: sizes(DESK, { kind: "trade" }), phone: sizes(PHONE, { kind: "trade" }), sideways: sizes(SIDEWAYS, { kind: "trade" }), chest: sizes(PHONE, { kind: "chest", rows: 4 }), alone: sizes(PHONE, null)[0] }).toMatchInlineSnapshot(`
      {
        "alone": 29,
        "chest": [
          29,
          29,
        ],
        "desk": [
          51,
          42,
        ],
        "phone": [
          29,
          29,
        ],
        "sideways": [
          32,
          25,
        ],
      }
    `);
  });
});

describe("what may go between the bag and the window beside it", () => {
  const wood = (qty: number) => ({ t: "mat", key: "mat:wood:0", kind: "wood", qty, total: qty }) as Stack;
  const potion = { t: "use", key: "use:healing:0", kind: "healing", qty: 1, total: 1 } as Stack;
  const charter = { t: "stone", key: "stone::0", stone: [], qty: 1, total: 1 } as unknown as Stack;
  const room = { side: "chest", tab: null, name: "crate", kept: {}, used: 0, free: 4, packHeld: {}, packUsed: 0, limit: 10 } as const;

  it("is materials into a chest while there is a square for them", () => {
    expect(bagRules(room).inProblem(wood(5))).toBeNull();
    expect(bagRules({ ...room, free: 0 }).inProblem(wood(5))).toBe("The crate is too full for that.");
    // A part-full stack takes more with no new square.
    expect(bagRules({ ...room, free: 0, kept: { wood: 1 } }).inProblem(wood(1))).toBeNull();
  });

  it("is never what there is to drink or throw, and charters only at the town chest", () => {
    expect(bagRules(room).inProblem(potion)).toBe(STAYS_IN_PACK);
    expect(bagRules(room).inProblem(charter)).toBe(CHARTERS_STAY);
    expect(bagRules({ ...room, side: "trade" }).inProblem(charter)).toBe(CHARTERS_STAY);
    expect(bagRules({ ...room, side: "town", tab: "charters" }).inProblem(charter)).toBeNull();
    expect(bagRules({ ...room, side: "town", tab: "materials" }).inProblem(charter)).not.toBeNull();
  });

  it("comes back out of a trade always, and out of a chest only into a pack with room", () => {
    const full = { packUsed: 10, limit: 10 };
    expect(bagRules({ ...room, ...full }).outProblem(wood(5))).not.toBeNull();
    expect(bagRules({ ...room, ...full, side: "trade" }).outProblem(wood(5))).toBeNull();
    expect(bagRules({ ...room, ...full, packHeld: { [charterItem([])]: 1, wood: 1 } }).outProblem(wood(1))).toBeNull();
  });

  it("is said in each window's own words", () => {
    expect(SIDE_VERBS.trade).toEqual({ in: "Offer", out: "Take back", part: "Take back" });
    expect([SIDE_VERBS.chest.in, SIDE_VERBS.town.in]).toEqual(["Stow", "Put in"]);
  });
});
