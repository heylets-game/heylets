import { describe, expect, it } from "vitest";
import { at, fails, flatBoard, inAFight, standEnemy as enemy, standHero } from "../test/zoneBoard";
import { ABILITIES } from "../content";
import { inflict, type Ctx } from "./engine";
import { heroNumbers } from "./numbers";
import { CLASS_PASSIVE_TUNING } from "../classpassives";
import type { Rng } from "../rng";
import type { Inflict } from "../content";
import { tacticOf } from "./kit";
import type { Unit } from "./types";

describe("a second save before an effect takes hold (Inflict resist)", () => {
  /** Dice that always come up `n`. */
  const always = (n: number): Rng => ({ next: () => (n - 1) / 20, int: () => n, pick: (items) => items[0], chance: () => false, state: () => 0 });
  function setUp(passives: string[] = []) {
    const state = flatBoard({ rng: 1, start: at(1, 1), options: { party: 1 }, flags: { aiOff: true } });
    const ann = standHero(state, "ann", at(5, 6), { classId: "mage", level: 5, abilities: ["sleet"], items: {} });
    ann.passives = passives as Unit["passives"];
    const foe = enemy(state, "bandit", at(5, 7));
    inAFight(state, ann.id, foe.id);
    return { state, ann, foe };
  }

  it("takes hold only if that save fails, asked by whoever left it, so Sheer Cold makes it harder", () => {
    const crit = ABILITIES.sleet.bySave!.crit as Inflict;
    for (const [passives, vs] of [[[], 2], [["sheer_cold"], 2 + CLASS_PASSIVE_TUNING.sheerCold]] as const) {
      const { state, ann, foe } = setUp([...passives]);
      const ctx: Ctx = { state, rng: always(1), events: [], effects: [] };
      inflict(ctx, foe, crit, ann);
      const roll = ctx.events.find((e) => e.t === "roll");
      expect(roll?.t === "roll" && roll.roll.vs).toBe(vs);
      expect(foe.conditions.some((c) => c.kind === "frozen")).toBe(true);
    }
    const { state, ann, foe } = setUp();
    inflict({ state, rng: always(20), events: [], effects: [] }, foe, crit, ann);
    expect(foe.conditions.some((c) => c.kind === "frozen")).toBe(false);
  });

  it("leaves Sheer Cold off the first save, which is against the harm, not the Frozen", () => {
    const { state, ann } = setUp(["sheer_cold"]);
    const n = heroNumbers(ann, ABILITIES.sleet, tacticOf("sleet"));
    expect(n.against).toBe("frozen");
    expect(n.asks).toBeUndefined();
  });
});
