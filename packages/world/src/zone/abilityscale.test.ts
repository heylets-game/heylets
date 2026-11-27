import { describe, expect, it } from "vitest";
import { ABILITIES } from "../content";
import { damageDice, defaultScales, growthOf, grown, healDiceFor, scalesOf, tacticFor, type AbilityScale } from "./abilityscale";
import { TACTICS, abilityDice, healDice, tacticOf } from "./kit";
import { SCALE_RATES, diceFor, mod } from "./rules";

const hero = (over: Partial<{ str: number; int_stat: number; vit: number; agi: number; dex: number }> = {}, level = 1, power = 0) => ({
  stats: { str: 5, int_stat: 5, vit: 5, agi: 5, dex: 5, ...over },
  level,
  power,
});

/** `ability`'s tactic with `scales` for the length of `run`, put back after. */
function withScales(ability: string, scales: AbilityScale[], run: () => void): void {
  const before = TACTICS[ability];
  TACTICS[ability] = { ...before, scales };
  try {
    run();
  } finally {
    TACTICS[ability] = before;
  }
}

describe("how an ability grows", () => {
  it("by a flat amount for every so many points over where it starts counting", () => {
    const perTwo: AbilityScale = { what: "damage", by: "str", add: 1, per: 2 };
    expect(growthOf(perTwo, hero({ str: 5 }), 10)).toBe(0);
    expect(growthOf(perTwo, hero({ str: 9 }), 10)).toBe(2);
    // Below 5 it takes away, as a stat's modifier does.
    expect(growthOf(perTwo, hero({ str: 4 }), 10)).toBe(mod(4));
    expect(growthOf({ what: "range", by: "level", add: 1, per: 4 }, hero({}, 9), 5)).toBe(2);
    expect(growthOf({ what: "range", by: "level", add: 1, per: 4, from: 1 }, hero({}, 9), 5)).toBe(2);
    expect(growthOf({ what: "damage", by: "weapon", add: 1 }, hero({}, 1, 3), 6)).toBe(3);
  });

  it("by a share of the number for every point over where it starts counting, a rate by name or outright", () => {
    expect(growthOf({ what: "damage", by: "int_stat", share: "high" }, hero({ int_stat: 9 }), 10)).toBeCloseTo(10 * SCALE_RATES.high * 4);
    expect(growthOf({ what: "damage", by: "level", share: 0.1, from: 1 }, hero({}, 11), 6)).toBeCloseTo(6);
  });

  it("keeps within its least and most", () => {
    expect(growthOf({ what: "heal", by: "int_stat", add: 1, per: 2, atLeast: 0 }, hero({ int_stat: 2 }), 6)).toBe(0);
    expect(growthOf({ what: "range", by: "dex", add: 1, atMost: 3 }, hero({ dex: 20 }), 5)).toBe(3);
  });

  it("adds every scale of the same number together, and none of another", () => {
    const scales: AbilityScale[] = [
      { what: "damage", by: "str", add: 1, per: 2 },
      { what: "damage", by: "level", add: 1, per: 2 },
      { what: "range", by: "dex", add: 1 },
    ];
    expect(grown(scales, "damage", hero({ str: 9, dex: 9 }, 4), 6)).toBe(6 + 2 + 2);
    expect(grown(scales, "heal", hero({ str: 9 }, 4), 6)).toBe(6);
  });

  it("grows as every ability always has when it does not say: stat, half the level and the weapon into its damage", () => {
    const user = hero({ str: 9 }, 6, 2);
    const made = diceFor(Math.max(2, ABILITIES.bash.damage! - 2) + mod(9) + 2 + 3);
    expect(damageDice(user, ABILITIES.bash)).toEqual(made);
    // A heal: the stat (never less than nothing) and half the level.
    expect(healDiceFor(hero({ int_stat: 3 }, 4), ABILITIES.mend)).toEqual(diceFor(Math.max(2, ABILITIES.mend.heal! - 1) + 2));
    // A shield: the level.
    expect(tacticFor(hero({}, 7), "block").shield?.shield).toBe(TACTICS.block.shield!.shield + 7);
    expect(defaultScales(ABILITIES.bash, TACTICS.bash).every((s) => s.what === "damage")).toBe(true);
  });

  it("is dice alone: nothing of the hero's is left to add on top", () => {
    const dice = damageDice(hero({ str: 12 }, 10, 4), ABILITIES.bash);
    expect(dice).toEqual(diceFor(Math.max(2, ABILITIES.bash.damage! - 2) + mod(12) + 4 + 5));
  });

  it("keeps dice set outright while nothing grows them, and makes them again from their average when something does", () => {
    expect(damageDice(hero({ dex: 5 }, 1, 0), ABILITIES.pickpocket)).toEqual(abilityDice(ABILITIES.pickpocket));
    expect(damageDice(hero({ dex: 11 }, 4, 2), ABILITIES.pickpocket)).toEqual(diceFor(3.5 + 3 + 2 + 2));
  });

  it("never grows an ability whose scales are empty", () => {
    withScales("bash", [], () => {
      expect(scalesOf("bash")).toEqual([]);
      expect(damageDice(hero({ str: 20 }, 20, 9), ABILITIES.bash)).toEqual(abilityDice(ABILITIES.bash));
    });
    withScales("mend", [], () => expect(healDiceFor(hero({ int_stat: 20 }, 20), ABILITIES.mend)).toEqual(healDice(ABILITIES.mend)));
  });

  it("grows any number of its tactic, rounded down and never below 0, leaving the shared tactic as it was", () => {
    withScales("bow_shot", [{ what: "range", by: "dex", add: 1, per: 3 }, { what: "cooldown", by: "level", add: -1, per: 2 }], () => {
      const far = tacticFor(hero({ dex: 14 }, 5), "bow_shot");
      expect(far.range).toBe(TACTICS.bow_shot.range + 3);
      expect(far.cooldown).toBeUndefined();
      expect(tacticOf("bow_shot").range).toBe(7);
    });
    withScales("sneak", [{ what: "hide.rounds", by: "dex", share: 0.25 }, { what: "cooldown", by: "level", add: -1 }], () => {
      const t = tacticFor(hero({ dex: 7 }, 9), "sneak");
      expect(t.hide).toEqual({ ...TACTICS.sneak.hide, rounds: Math.floor(3 + 3 * 0.25 * 2) });
      expect(t.cooldown).toBe(0);
      expect(TACTICS.sneak.hide!.rounds).toBe(3);
    });
  });
});
