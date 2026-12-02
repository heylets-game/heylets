import { describe, expect, it } from "vitest";
import { ABILITIES } from "../content";
import { abilitySaveDc, abilityStats, abilityToHit, countOf, pooled, saveOrFor, scalesOf, summonGrowth, damageDice, healAmount, defaultScales, growthOf, grown, grownDice, healDiceFor, tacticFor, targetEffectFor, type AbilityScale } from "./abilityscale";
import { DROWNED_CUTLASS, DROWNED_GUNNER, SEA_TURTLE, TACTICS, WEATHER, abilityDice, growsWith, tacticOf } from "./kit";
import { SCALE_RATES, STAT_GROWTH, diceAverage, diceFor, statBonus } from "./rules";

const hero = (over: Partial<{ str: number; int_stat: number; vit: number; agi: number; dex: number; wis: number }> = {}, level = 1) => ({
  stats: { str: 5, int_stat: 5, vit: 5, agi: 5, dex: 5, wis: 5, ...over },
  level,
});

/** `base` grown by STAT_GROWTH for every one of `points`. */
const by = (base: number, points: number) => base * (1 + STAT_GROWTH * points);

/** `ability`'s tactic with `scales` (none at all: undefined) for the length of `run`, put back after. */
function withScales(ability: string, scales: AbilityScale[] | undefined, run: () => void): void {
  const before = TACTICS[ability];
  const { scales: _own, ...rest } = before;
  TACTICS[ability] = scales ? { ...rest, scales } : rest;
  try {
    run();
  } finally {
    TACTICS[ability] = before;
  }
}

describe("how an ability grows", () => {
  it("by a flat amount for every so many points over where it starts counting", () => {
    // A stat counts from 0 unless the scale says otherwise.
    const perFive: AbilityScale = { what: "damage", by: "str", add: 1, per: 5 };
    expect(growthOf(perFive, hero({ str: 4 }), 10)).toBe(0);
    expect(growthOf(perFive, hero({ str: 10 }), 10)).toBe(2);
    expect(growthOf(perFive, hero({ str: 9 }), 10)).toBe(statBonus(9));
    // Counting from further up, it takes away below where it starts.
    const perTwo: AbilityScale = { what: "damage", by: "str", add: 1, per: 2, from: 5 };
    expect(growthOf(perTwo, hero({ str: 5 }), 10)).toBe(0);
    expect(growthOf(perTwo, hero({ str: 9 }), 10)).toBe(2);
    expect(growthOf(perTwo, hero({ str: 4 }), 10)).toBe(-1);
    expect(growthOf({ what: "range", by: "level", add: 1, per: 4 }, hero({}, 9), 5)).toBe(2);
    expect(growthOf({ what: "range", by: "level", add: 1, per: 4, from: 1 }, hero({}, 9), 5)).toBe(2);
  });

  it("by a share of the number for every point over where it starts counting, a rate by name or outright", () => {
    expect(growthOf({ what: "damage", by: "int_stat", share: "high" }, hero({ int_stat: 9 }), 10)).toBeCloseTo(10 * SCALE_RATES.high * 9);
    expect(growthOf({ what: "damage", by: "level", share: 0.1, from: 1 }, hero({}, 11), 6)).toBeCloseTo(6);
  });

  it("keeps within its least and most", () => {
    expect(growthOf({ what: "heal", by: "int_stat", add: 1, per: 2, from: 5, atLeast: 0 }, hero({ int_stat: 2 }), 6)).toBe(0);
    expect(growthOf({ what: "range", by: "dex", add: 1, atMost: 3 }, hero({ dex: 20 }), 5)).toBe(3);
  });

  it("adds every scale of the same number together, and none of another", () => {
    const scales: AbilityScale[] = [
      { what: "damage", by: "str", add: 1, per: 2, from: 5 },
      { what: "damage", by: "level", add: 1, per: 2 },
      { what: "range", by: "dex", add: 1 },
    ];
    expect(grown(scales, "damage", hero({ str: 9, dex: 9 }, 4), 6)).toBe(6 + 2 + 2);
    expect(grown(scales, "heal", hero({ str: 9 }, 4), 6)).toBe(6);
  });

  it("grows as an ability does when it does not say: its stat into its damage, heal, roll and save, and nothing with level", () => withScales("flail_strike", undefined, () => {
    const user = hero({ str: 9 }, 6);
    const made = diceFor(by(ABILITIES.flail_strike.damage!, 9));
    expect(damageDice(user, ABILITIES.flail_strike)).toEqual(made);
    // Level adds nothing.
    expect(damageDice(hero({ str: 9 }, 20), ABILITIES.flail_strike)).toEqual(made);
    // A heal: the stat, and nothing for level.
    withScales("mend", undefined, () => expect(healDiceFor(hero({ int_stat: 3 }, 4), ABILITIES.mend)).toEqual(diceFor(by(ABILITIES.mend.heal!, 3))));
    // A shield grows with nothing unless the ability says.
    withScales("raise_guard", undefined, () => expect(tacticFor(hero({}, 7), "raise_guard").shield?.shield).toBe(TACTICS.raise_guard.shield!.shield));
    // To hit and the save it asks for: the stat's bonus.
    expect(abilityToHit(hero({ str: 14 }, 6), "flail_strike")).toBe(statBonus(14));
    expect(abilitySaveDc(hero({ str: 14 }, 6), "flail_strike")).toBe(statBonus(14));
    expect(defaultScales(ABILITIES.flail_strike, TACTICS.flail_strike).map((s) => s.what).sort()).toEqual(["damage", "save_dc", "to_hit"]);
  }));

  it("is dice alone: nothing of the hero's is left to add on top", () => withScales("flail_strike", undefined, () => {
    const dice = damageDice(hero({ str: 12 }, 10), ABILITIES.flail_strike);
    expect(dice).toEqual(diceFor(by(ABILITIES.flail_strike.damage!, 12)));
  }));

  it("grows from its base, whatever number that is, and makes dice only of what it comes to", () => {
    expect(damageDice(hero({ dex: 0 }, 5), ABILITIES.pickpocket)).toEqual(abilityDice(ABILITIES.pickpocket));
    const dagger = { ...ABILITIES.pickpocket, damage: 2.4 };
    // 2.4 and 5% of it for each of 50 points: 8.4, with no rounding on the way.
    expect(damageDice(hero({ dex: 50 }), dagger)).toEqual(diceFor(8.4));
    // A small change to a small base tells once it has grown.
    expect(diceAverage(damageDice(hero({ dex: 50 }), { ...dagger, damage: 2.8 }))).toBeGreaterThan(diceAverage(damageDice(hero({ dex: 50 }), dagger)));
  });

  it("no ability's damage or heal grows faster for growing with two stats than with one", () => {
    const worth = (s: AbilityScale) => (s.share as number) * (typeof s.by === "string" ? 1 : Object.values(s.by).reduce((n, w) => n + w, 0));
    for (const id of Object.keys(TACTICS).filter((x) => ABILITIES[x])) {
      for (const what of ["damage", "heal"] as const) {
        const scales = scalesOf(id).filter((s) => s.what === what);
        for (const s of scales) expect(s.share, `${id} ${what}`).toBeTypeOf("number");
        if (scales.length > 0) expect(scales.reduce((n, s) => n + worth(s), 0), `${id} ${what}`).toBeCloseTo(STAT_GROWTH);
      }
    }
    // The main stat alone gives less than it would with no second one.
    const [one, two] = [growsWith("damage", "str"), growsWith("damage", "str", "dex")];
    expect(growthOf(two, hero({ str: 20, dex: 0 }), 10)).toBeLessThan(growthOf(one, hero({ str: 20, dex: 0 }), 10));
    expect(growthOf(two, hero({ str: 20, dex: 20 }), 10)).toBeCloseTo(growthOf(one, hero({ str: 20 }), 10));
  });

  it("Pickpocket takes 1 more gold for every 5 Dexterity and every 10 Agility, together", () => {
    expect(tacticFor(hero({ dex: 0, agi: 0 }), "pickpocket").steal).toEqual({ gold: 0 });
    // 10 Dexterity and 10 Agility: 2 for the Dexterity, 1 for the Agility.
    expect(tacticFor(hero({ dex: 10, agi: 10 }), "pickpocket").steal).toEqual({ gold: 3 });
  });

  it("grows a number its own scales say nothing of as every ability's does", () => {
    withScales("flail_strike", [{ what: "damage", by: "str", add: 1, per: 2 }], () => {
      expect(damageDice(hero({ str: 10 }, 20), ABILITIES.flail_strike)).toEqual(diceFor(ABILITIES.flail_strike.damage! + 5));
      expect(abilityToHit(hero({ str: 10 }), "flail_strike")).toBe(statBonus(10));
    });
    withScales("mend", [], () => expect(healDiceFor(hero({ int_stat: 3 }, 4), ABILITIES.mend)).toEqual(diceFor(by(ABILITIES.mend.heal!, 3))));
  });

  it("counts every stat that grows the same number together, each keeping its rate", () => {
    // +1 for every 5 Wisdom and every 10 Strength: +1 for every 10 of twice the Wisdom and the Strength.
    expect(pooled([{ what: "save_dc", by: "wis", add: 1, per: 5 }, { what: "save_dc", by: "str", add: 1, per: 10 }])).toEqual([{ what: "save_dc", by: { wis: 2, str: 1 }, add: 1, per: 10 }]);
    // 7 Wisdom and 7 Strength: apart, +1 and +0; together, 21 of 10, +2.
    withScales("flail_strike", [{ what: "save_dc", by: "wis", add: 1, per: 5 }, { what: "save_dc", by: "str", add: 1, per: 10 }], () => expect(abilitySaveDc(hero({ wis: 7, str: 7 }), "flail_strike")).toBe(2));
    // Level keeps its own count, and so does another number or another size of step.
    const apart: AbilityScale[] = [{ what: "damage", by: "str", add: 1, per: 2 }, { what: "damage", by: "level", add: 1, per: 2 }, { what: "to_hit", by: "str", add: 1, per: 5 }, { what: "damage", by: "dex", add: 2, per: 5 }];
    expect(pooled(apart)).toEqual(apart);
    // Grown from a list made anywhere, not only an ability's own, the stats still count together.
    expect(grown([{ what: "heal", by: "vit", add: 1, per: 4 }, { what: "heal", by: "wis", add: 1, per: 4 }], "heal", hero({ vit: 6, wis: 6 }), 0)).toBe(3);
    // Rally: half a percent for every 5 of Intelligence and Agility together.
    expect(tacticFor(hero({ int_stat: 7, agi: 8 }), "hornpipe").rally?.pct).toBe(11.5);
  });

  it("counts several stats together, each point worth its weight", () => {
    // Strength and Wisdom together, +1 for every 10.
    const both: AbilityScale = { what: "save_dc", by: { str: 1, wis: 1 }, add: 1, per: 10 };
    expect(growthOf(both, hero({ str: 13, wis: 8 }), 0)).toBe(2);
    expect(growthOf(both, hero({ str: 13, wis: 6 }), 0)).toBe(1);
    // A point of Vitality counts as two of Wisdom, +1 for every 4.
    const weighed: AbilityScale = { what: "heal", by: { vit: 2, wis: 1 }, add: 1, per: 4 };
    expect(growthOf(weighed, hero({ vit: 6, wis: 4 }), 0)).toBe(4);
    expect(countOf(hero({ vit: 6, wis: 4 }, 3), { vit: 2, wis: 1, level: 1 })).toBe(19);
  });

  it("Cleave grows by standard scaling on Strength, and Block's shield by Vitality and Wisdom", () => {
    const user = hero({ str: 11, vit: 9, wis: 7 }, 8);
    expect(damageDice(user, ABILITIES.cleave)).toEqual(diceFor(by(ABILITIES.cleave.damage!, 11)));
    expect(abilityToHit(user, "cleave")).toBe(2);
    expect(tacticFor(user, "block").shield?.shield).toBe(Math.floor(8 * (1 + 0.125 * 9 + 0.04 * 7)));
  });

  it("the flail's Strike and Armor Crush ask a save that grows with Wisdom and Strength, 10 of each", () => {
    const user = hero({ str: 23, wis: 11 }, 3);
    for (const id of ["flail_strike", "armor_crush"]) {
      // 34 Wisdom and Strength together.
      expect(abilitySaveDc(user, id)).toBe(3);
      expect(abilityToHit(user, id)).toBe(4);
      expect(damageDice(user, ABILITIES[id])).toEqual(diceFor(by(ABILITIES[id].damage!, 23)));
    }
  });

  it("the knives: Stab's share with advantage grows with Dexterity, and Eviscerate's Bleeding takes more", () => {
    expect(tacticFor(hero({ dex: 20 }), "stab").edgePct).toBe(20);
    const user = hero({ dex: 20, agi: 10, int_stat: 10 }, 3);
    expect(damageDice(user, ABILITIES.eviscerate)).toEqual(diceFor(by(ABILITIES.eviscerate.damage!, 20)));
    // 20 Agility and Intelligence together.
    expect(abilitySaveDc(user, "eviscerate")).toBe(2);
    // Always one stack: 2 a turn, 2% more for each of 30 Dexterity and Agility: 3.2.
    expect(saveOrFor(user, ABILITIES.eviscerate)).toEqual({ effect: "bleeding", tick: 3 });
    expect(saveOrFor(hero({ dex: 0, agi: 0 }), ABILITIES.eviscerate)).toEqual({ effect: "bleeding" });
    // An ability that says nothing of it leaves what it always has.
    expect(saveOrFor(hero({ str: 40 }), ABILITIES.bash)).toEqual(ABILITIES.bash.saveOr);
  });

  it("Branding Strike: hits with Strength, and its Burning is hotter with Wisdom", () => {
    const user = hero({ str: 10, wis: 15 });
    expect(abilityToHit(user, "branding_strike")).toBe(2);
    expect(damageDice(user, ABILITIES.branding_strike)).toEqual(diceFor(by(ABILITIES.branding_strike.damage!, 10)));
    // Always one stack: 3 a turn, 4% more for each of 15 Wisdom: 4.8.
    expect(targetEffectFor(user, ABILITIES.branding_strike)).toEqual({ effect: "burning", tick: 5 });
    expect(targetEffectFor(hero({ wis: 0 }), ABILITIES.branding_strike)).toEqual({ effect: "burning" });
    // An ability that says nothing of it leaves what it always has.
    expect(targetEffectFor(hero({ int_stat: 40 }), ABILITIES.chorus)).toEqual(ABILITIES.chorus.targetEffect);
    expect(targetEffectFor(user, ABILITIES.bash)).toBeUndefined();
  });

  it("Soothing Rain: the rain heals more with the Intelligence of whoever made it", () => {
    const base = WEATHER.rain.heal;
    expect(grownDice(hero({ int_stat: 0 }), "soothing_rain", "heal", base)).toEqual(base);
    expect(grownDice(hero({ int_stat: 12 }), "soothing_rain", "heal", base)).toEqual(diceFor(by(diceAverage(base), 12)));
    expect(grownDice(hero({ int_stat: 25 }), "soothing_rain", "heal", base)).toEqual(diceFor(by(diceAverage(base), 25)));
    // An ability that grows no heal leaves the dice as they are.
    expect(grownDice(hero({ int_stat: 40 }), "trade_winds", "heal", base)).toEqual(base);
  });

  it("Coral Field: the coral cuts 1, and more with the Wisdom and Vitality of whoever made it, half from each", () => {
    const base = WEATHER.coral.damage;
    expect(grownDice(hero({ wis: 0, vit: 0 }), "coral_field", "damage", base)).toEqual(base);
    expect(grownDice(hero({ wis: 26, vit: 19 }), "coral_field", "damage", base)).toEqual(diceFor(by(diceAverage(base), 22.5)));
  });

  it("Clarion Call's ripple heal gets half the growth of its main heal", () => {
    const user = hero({ int_stat: 12, agi: 9 }, 3);
    const points = 0.7 * 12 + 0.3 * 9;
    expect(healAmount(user, ABILITIES.clarion_call)).toBeCloseTo(by(ABILITIES.clarion_call.heal!, points));
    expect(healAmount(user, ABILITIES.clarion_call, TACTICS.clarion_call.ripple, TACTICS.clarion_call.besideGrowth)).toBeCloseTo(by(TACTICS.clarion_call.ripple!, points / 2));
  });

  it("St. Elmo's Fire leaves hotter Burning a blow with Wisdom and Intelligence together", () => {
    // 3 a turn, 2% more for each of 13 (rounded as it is laid).
    expect(tacticFor(hero({ wis: 9, int_stat: 4 }), "st_elmos_fire").starlitTick).toBeCloseTo(3.78);
  });

  it("Water Burst's spray gets half the growth of its blow", () => {
    const user = hero({ wis: 12 }, 3);
    expect(damageDice(user, ABILITIES.water_burst)).toEqual(diceFor(by(ABILITIES.water_burst.damage!, 12)));
    expect(damageDice(user, ABILITIES.water_burst, 2, TACTICS.water_burst.besideGrowth)).toEqual(diceFor(by(2, 6)));
  });

  it("Focus Light leaves hotter Burning on the lit with Wisdom and Intelligence together", () => {
    // 3 a turn, 2% more for each of 17.
    expect(tacticFor(hero({ wis: 9, int_stat: 8 }), "focus_light").kindleLit).toBeCloseTo(4.02);
  });

  it("Healing Aura's heal grows with Vitality and Wisdom together, 1 for every 8", () => {
    expect(tacticFor(hero({ vit: 9, wis: 6 }), "healing_aura").aura?.heal).toBe(1);
    expect(tacticFor(hero({ vit: 10, wis: 6 }), "healing_aura").aura?.heal).toBe(2);
  });

  it("the class abilities set all at once grow what enemies grow against, and nothing that lasts or reaches", () => {
    const sage = hero({ wis: 12, int_stat: 10, vit: 8, agi: 10, str: 10 }, 5);
    // A condition's numbers, carried from the caster: Coral Armor's Defence and cut, a shanty's lift.
    // Buffs to hit and to Defence stay as they are: only the cut and the damage grow.
    expect(tacticFor(sage, "coral_armor").armor).toMatchObject({ defence: TACTICS.coral_armor.armor!.defence, cut: 4, rounds: TACTICS.coral_armor.armor!.rounds });
    expect(tacticFor(sage, "lively_shanty").song).toEqual({ damage: 2 });
    expect(tacticFor(sage, "dour_shanty").song).toBeUndefined();
    expect(tacticFor(sage, "aqueous_regeneration").regen).toEqual(TACTICS.aqueous_regeneration.regen);
    // Shields from Vitality, not level.
    expect(tacticFor(sage, "against_the_waves").shield?.shield).toBe(Math.floor(by(TACTICS.against_the_waves.shield!.shield, 8)));
    expect(tacticFor(sage, "bulwark_strike").bulwark?.shield).toBe(Math.floor(by(TACTICS.bulwark_strike.bulwark!.shield, 8)));
    // Ranges and turns stay as they are.
    expect(tacticFor(hero({ wis: 40, int_stat: 40 }, 20), "chart_a_course").chart).toEqual(TACTICS.chart_a_course.chart);
    for (const id of ["dour_shanty", "windgod_shanty", "chart_a_course", "fortify", "taunt", "red_sky_at_morning"]) expect(ABILITIES[id].stat, id).toBeUndefined();
  });

  it("a summon gives its creatures the caller's stats for their attacks, and grows their HP and Defence, not with level", () => {
    const druid = hero({ vit: 12, wis: 13 }, 1);
    const turtle = TACTICS.summon_sea_turtle.calls!.sea_turtle!;
    // HP 1 for every Vitality, Defence 1 for every 5; its bite grows with the Wisdom it is given.
    expect(turtle.passes).toEqual(["vit", "wis"]);
    expect(summonGrowth(druid, turtle.grows)).toEqual({ hp: 12, defence: 2 });
    expect(summonGrowth(hero({ vit: 12, wis: 13 }, 20), turtle.grows)).toEqual(summonGrowth(druid, turtle.grows));
    const bitten = { stats: { ...SEA_TURTLE.stats, wis: 13 }, level: 1 };
    expect(damageDice(bitten, ABILITIES.turtle_bite)).toEqual(diceFor(by(ABILITIES.turtle_bite.damage!, 13)));
    expect(abilityToHit(bitten, "turtle_bite")).toBe(2);
    const warlock = hero({ int_stat: 12, dex: 8 }, 1);
    const sailors = TACTICS.summon_sunken_sailors.calls!;
    expect(summonGrowth(warlock, sailors.drowned_cutlass!.grows)).toEqual({ hp: 12, defence: 2 });
    expect(summonGrowth(warlock, sailors.drowned_gunner!.grows)).toEqual({ hp: 6, defence: 2 });
    // The gunner's shot: half from the Intelligence it is given, half from the Dexterity.
    const gunner = { stats: { ...DROWNED_GUNNER.stats, int_stat: 12, dex: 8 }, level: 1 };
    expect(damageDice(gunner, ABILITIES.sailor_pistol)).toEqual(diceFor(by(ABILITIES.sailor_pistol.damage!, 10)));
    const cutlass = { stats: { ...DROWNED_CUTLASS.stats, int_stat: 12 }, level: 1 };
    expect(damageDice(cutlass, ABILITIES.sailor_scimitar)).toEqual(diceFor(by(ABILITIES.sailor_scimitar.damage!, 12)));
  });

  it("every stat an ability grows with, for its line: what its scales read, a summon's, Contraband's bombs'", () => {
    expect(abilityStats("summon_sea_turtle")).toEqual(["wis", "vit"]);
    expect(abilityStats("summon_sunken_sailors")).toEqual(["int_stat", "dex"]);
    expect(abilityStats("contraband")).toEqual(expect.arrayContaining(["dex", "agi", "int_stat"]));
    expect(abilityStats("recover")).toEqual(["vit", "wis"]);
    expect(abilityStats("sneak")).toEqual([]);
  });

  it("Bash and Recover grow as they say", () => {
    const user = hero({ str: 12, wis: 9, vit: 7 }, 5);
    expect(damageDice(user, ABILITIES.bash)).toEqual(diceFor(by(ABILITIES.bash.damage!, 12)));
    expect(abilityToHit(user, "bash")).toBe(2);
    expect(abilitySaveDc(user, "bash")).toBe(2);
    expect(healDiceFor(user, ABILITIES.recover)).toEqual(diceFor(by(ABILITIES.recover.heal!, 0.7 * 7 + 0.3 * 9)));
  });

  it("grows any number of its tactic, rounded down and never below 0, leaving the shared tactic as it was", () => {
    withScales("bow_shot", [{ what: "range", by: "dex", add: 1, per: 3, from: 5 }, { what: "cooldown", by: "level", add: -1, per: 2 }], () => {
      const far = tacticFor(hero({ dex: 14 }, 5), "bow_shot");
      expect(far.range).toBe(TACTICS.bow_shot.range + 3);
      expect(far.cooldown).toBeUndefined();
      expect(tacticOf("bow_shot").range).toBe(7);
    });
    withScales("sneak", [{ what: "hide.rounds", by: "dex", share: 0.25, from: 5 }, { what: "cooldown", by: "level", add: -1 }], () => {
      const t = tacticFor(hero({ dex: 7 }, 9), "sneak");
      expect(t.hide).toEqual({ ...TACTICS.sneak.hide, rounds: Math.floor(3 + 3 * 0.25 * 2) });
      expect(t.cooldown).toBe(0);
      expect(TACTICS.sneak.hide!.rounds).toBe(3);
    });
  });
});
