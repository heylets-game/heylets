import { describe, expect, it } from "vitest";
import { HERO_CLASSES } from "./content";
import {
  PASSIVE_LEVELS,
  PASSIVE_POOLS,
  PASSIVE_SLOTS,
  classPassivesOf,
  parsePassiveLoadout,
  passiveDef,
  passiveSlotError,
  passiveSlotsOf,
  withClassPassives,
  withPassiveInSlot,
  type PassivePools,
} from "./classpassives";

// The rules are tried on a made-up pool of gear passives, so the real pools can change (or be empty) without these
// tests changing.
const pools: PassivePools = {
  paladin: [
    { id: "long_shot", level: 5 },
    { id: "far_sight", level: 5 },
    { id: "lamplight", level: 10 },
    { id: "keep_the_beat", level: 10 },
  ],
};

describe("class passive pools", () => {
  it("only name passives that exist, at a level a passive opens at, for a class that exists", () => {
    for (const [classId, pool] of Object.entries(PASSIVE_POOLS)) {
      expect(HERO_CLASSES.some((c) => c.id === classId), classId).toBe(true);
      for (const e of pool) {
        expect(passiveDef(e.id), e.id).toBeDefined();
        expect(PASSIVE_LEVELS, e.id).toContain(e.level);
      }
    }
  });
});

describe("passiveSlotsOf", () => {
  it("holds nothing before the first passive level", () => {
    expect(passiveSlotsOf("paladin", 4, [], pools)).toEqual([null, null, null, null]);
  });
  it("holds each reached level's first option until another is picked", () => {
    expect(passiveSlotsOf("paladin", 5, [], pools)).toEqual(["long_shot", null, null, null]);
    expect(passiveSlotsOf("paladin", 20, [], pools)).toEqual(["long_shot", "lamplight", null, null]);
  });
  it("holds the pick, if it is still one of that level's options", () => {
    expect(passiveSlotsOf("paladin", 10, ["far_sight", "keep_the_beat"], pools)).toEqual(["far_sight", "keep_the_beat", null, null]);
    // Another level's option, or one no longer in the pool: the first is held.
    expect(passiveSlotsOf("paladin", 10, ["lamplight", "shield"], pools)).toEqual(["long_shot", "lamplight", null, null]);
  });
  it("holds nothing for a class with no pool", () => {
    expect(classPassivesOf("mage", 20, [], pools)).toEqual([]);
  });
});

describe("picking", () => {
  it("can pick any option of a reached level", () => {
    expect(passiveSlotError("paladin", 5, 0, "far_sight", pools)).toBeNull();
  });
  it("can't pick another level's option, a level not reached, or a slot that isn't one", () => {
    expect(passiveSlotError("paladin", 20, 0, "lamplight", pools)).toMatch(/isn't one/);
    expect(passiveSlotError("paladin", 9, 1, "lamplight", pools)).toMatch(/level 10/);
    expect(passiveSlotError("paladin", 20, PASSIVE_SLOTS, "lamplight", pools)).toMatch(/no such slot/);
  });
  it("puts the pick in its slot and keeps the rest", () => {
    expect(withPassiveInSlot([null, "keep_the_beat"], 0, "far_sight")).toEqual(["far_sight", "keep_the_beat", null, null]);
  });
  it("reads back only passives that exist", () => {
    expect(parsePassiveLoadout('["far_sight", "nonsense", 3]')).toEqual(["far_sight", null, null, null]);
    expect(parsePassiveLoadout("not json")).toEqual([null, null, null, null]);
  });
});

describe("withClassPassives", () => {
  it("adds the class passives held to the gear's, once each, and what they add to the extras", () => {
    const sheet = { classId: "paladin", level: 10, passives: ["far_sight" as const], extras: { max_hp: 3 }, passiveLoadout: ["far_sight", null] };
    const out = withClassPassives(sheet, pools);
    expect(out.passives).toEqual(["far_sight", "lamplight"]);
    expect(out.extras).toEqual({ max_hp: 3 });
    // Long Shot adds to throw range, held from the class as from gear.
    expect(withClassPassives({ classId: "paladin", level: 5, extras: {}, passiveLoadout: [] }, pools).extras).toEqual({ throw_range: 1 });
  });
  it("leaves a hero with no class passives as they were", () => {
    const sheet = { classId: "paladin", level: 4, passives: [], passiveLoadout: [] };
    expect(withClassPassives(sheet, pools)).toBe(sheet);
  });
});
