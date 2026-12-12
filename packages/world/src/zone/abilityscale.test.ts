import { effectOf } from "./spec";
import { describe, expect, it } from "vitest";
import { ABILITIES } from "../content";
import { abilityStats, countOf, pooled, saveOrFor, scalesOf, summonHp, damageRange, healAmount, defaultScales, growthOf, grown, grownRange, healRangeFor, tacticFor, targetEffectFor, type AbilityScale } from "./abilityscale";
import { AURAS, BLOCK, CONTRABAND_GROWTH, CONTRABAND_PRICE, DROWNED_CUTLASS, DROWNED_GUNNER, PICKPOCKET_GOLD, PICKPOCKET_GROWTH, SEA_MONSTER, SEA_TURTLE, TACTICS, WEATHER, growsWith, tacticOf } from "./kit";
import { STAT_GROWTH, rangeAverage, rangeFor } from "./rules";

const hero = (over: Partial<{ str: number; int: number; vit: number; agi: number; dex: number; wis: number }> = {}, level = 1) => ({
  stats: { str: 5, int: 5, vit: 5, agi: 5, dex: 5, wis: 5, ...over },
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
    expect(growthOf(perFive, hero({ str: 9 }), 10)).toBe(1);
    // Counting from further up, it takes away below where it starts.
    const perTwo: AbilityScale = { what: "damage", by: "str", add: 1, per: 2, from: 5 };
    expect(growthOf(perTwo, hero({ str: 5 }), 10)).toBe(0);
    expect(growthOf(perTwo, hero({ str: 9 }), 10)).toBe(2);
    expect(growthOf(perTwo, hero({ str: 4 }), 10)).toBe(-1);
    expect(growthOf({ what: "range", by: "level", add: 1, per: 4 }, hero({}, 9), 5)).toBe(2);
    expect(growthOf({ what: "range", by: "level", add: 1, per: 4, from: 1 }, hero({}, 9), 5)).toBe(2);
  });

  it("by a share of the number for every point over where it starts counting, a rate by name or outright", () => {
    expect(growthOf({ what: "damage", by: "int", share: 0.6 }, hero({ int: 9 }), 10)).toBeCloseTo(10 * 0.6 * 9);
    expect(growthOf({ what: "damage", by: "level", share: 0.1, from: 1 }, hero({}, 11), 6)).toBeCloseTo(6);
  });

  it("keeps within its least and most", () => {
    expect(growthOf({ what: "heal", by: "int", add: 1, per: 2, from: 5, atLeast: 0 }, hero({ int: 2 }), 6)).toBe(0);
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

  it("grows as an ability does when it does not say: its stat into its damage and heal, and nothing with level", () => withScales("flail_strike", undefined, () => {
    const user = hero({ str: 9 }, 6);
    const made = rangeFor(by(ABILITIES.flail_strike.damage!, 9));
    expect(damageRange(user, ABILITIES.flail_strike)).toEqual(made);
    // Level adds nothing.
    expect(damageRange(hero({ str: 9 }, 20), ABILITIES.flail_strike)).toEqual(made);
    // A heal: the stat, and nothing for level.
    withScales("mend", undefined, () => expect(healRangeFor(hero({ int: 3 }, 4), ABILITIES.mend)).toEqual(rangeFor(by(ABILITIES.mend.heal!, 3))));
    // A shield grows with nothing unless the ability says.
    withScales("against_the_waves", undefined, () => expect(effectOf(tacticFor(hero({}, 7), "against_the_waves"), "shieldAllies")?.shield).toBe(effectOf(TACTICS.against_the_waves, "shieldAllies")!.shield));
    // Nothing that goes on a d20 is in it.
    expect(defaultScales(ABILITIES.flail_strike, TACTICS.flail_strike).map((s) => s.what)).toEqual(["damage"]);
  }));

  it("is a range alone: nothing of the hero's is left to add on top", () => withScales("flail_strike", undefined, () => {
    const dice = damageRange(hero({ str: 12 }, 10), ABILITIES.flail_strike);
    expect(dice).toEqual(rangeFor(by(ABILITIES.flail_strike.damage!, 12)));
  }));

  it("grows from its base, whatever number that is, and makes a range only of what it comes to", () => {
    expect(damageRange(hero({ dex: 0 }, 5), ABILITIES.pickpocket)).toEqual(rangeFor(ABILITIES.pickpocket.damage!));
    const dagger = { ...ABILITIES.pickpocket, damage: 2.4 };
    // 2.4 and 5% of it for each of 50 points: 8.4, with no rounding on the way.
    expect(damageRange(hero({ dex: 50 }), dagger)).toEqual(rangeFor(8.4));
    // A small change to a small base tells once it has grown.
    expect(rangeAverage(damageRange(hero({ dex: 50 }), { ...dagger, damage: 2.8 }))).toBeGreaterThan(rangeAverage(damageRange(hero({ dex: 50 }), dagger)));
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

  it("Pickpocket takes about an enemy's gold, a share more for each point of Dexterity and Agility, together", () => {
    expect(effectOf(tacticFor(hero({ dex: 0, agi: 0 }), "pickpocket"), "steal")).toEqual({ kind: "steal", gold: Math.floor(PICKPOCKET_GOLD) });
    // 50 Dexterity and 50 Agility: 50 points at 0.7 and 0.3.
    expect(effectOf(tacticFor(hero({ dex: 50, agi: 50 }), "pickpocket"), "steal")).toEqual({ kind: "steal", gold: Math.floor(PICKPOCKET_GOLD * (1 + PICKPOCKET_GROWTH * 50)) });
  });

  it("Contraband's price grows a share for each point of Dexterity and Agility, together", () => {
    for (const [id, item] of [["contraband_firebomb", "fire"], ["contraband_poison", "poison"], ["contraband_healing", "healing"]] as const) {
      expect(tacticFor(hero({ dex: 0, agi: 0 }), id).price).toEqual({ gold: Math.floor(CONTRABAND_PRICE[item]!) });
      expect(tacticFor(hero({ dex: 50, agi: 50 }), id).price).toEqual({ gold: Math.floor(CONTRABAND_PRICE[item]! * (1 + CONTRABAND_GROWTH * 50)) });
    }
  });

  it("grows a number its own scales say nothing of as every ability's does", () => {
    withScales("flail_strike", [{ what: "damage", by: "str", add: 1, per: 2 }], () => {
      expect(damageRange(hero({ str: 10 }, 20), ABILITIES.flail_strike)).toEqual(rangeFor(ABILITIES.flail_strike.damage! + 5));
    });
    withScales("mend", [], () => expect(healRangeFor(hero({ int: 3 }, 4), ABILITIES.mend)).toEqual(rangeFor(by(ABILITIES.mend.heal!, 3))));
  });

  it("counts every stat that grows the same number together, each keeping its rate", () => {
    // +1 for every 5 Wisdom and every 10 Strength: +1 for every 10 of twice the Wisdom and the Strength.
    expect(pooled([{ what: "range", by: "wis", add: 1, per: 5 }, { what: "range", by: "str", add: 1, per: 10 }])).toEqual([{ what: "range", by: { wis: 2, str: 1 }, add: 1, per: 10 }]);
    // 7 Wisdom and 7 Strength: apart, +1 and +0; together, 21 of 10, +2.
    expect(grown([{ what: "range", by: "wis", add: 1, per: 5 }, { what: "range", by: "str", add: 1, per: 10 }], "range", hero({ wis: 7, str: 7 }), 0)).toBe(2);
    // Level keeps its own count, and so does another number or another size of step.
    const apart: AbilityScale[] = [{ what: "damage", by: "str", add: 1, per: 2 }, { what: "damage", by: "level", add: 1, per: 2 }, { what: "range", by: "str", add: 1, per: 5 }, { what: "damage", by: "dex", add: 2, per: 5 }];
    expect(pooled(apart)).toEqual(apart);
    // Grown from a list made anywhere, not only an ability's own, the stats still count together.
    expect(grown([{ what: "heal", by: "vit", add: 1, per: 4 }, { what: "heal", by: "wis", add: 1, per: 4 }], "heal", hero({ vit: 6, wis: 6 }), 0)).toBe(3);
  });

  it("counts several stats together, each point worth its weight", () => {
    // Strength and Wisdom together, +1 for every 10.
    const both: AbilityScale = { what: "range", by: { str: 1, wis: 1 }, add: 1, per: 10 };
    expect(growthOf(both, hero({ str: 13, wis: 8 }), 0)).toBe(2);
    expect(growthOf(both, hero({ str: 13, wis: 6 }), 0)).toBe(1);
    // A point of Vitality counts as two of Wisdom, +1 for every 4.
    const weighed: AbilityScale = { what: "heal", by: { vit: 2, wis: 1 }, add: 1, per: 4 };
    expect(growthOf(weighed, hero({ vit: 6, wis: 4 }), 0)).toBe(4);
    expect(countOf(hero({ vit: 6, wis: 4 }, 3), { vit: 2, wis: 1, level: 1 })).toBe(19);
  });

  it("Cleave grows by Strength, and Block's shield by Vitality and Wisdom", () => {
    const user = hero({ str: 11, vit: 9, wis: 7 }, 8);
    expect(damageRange(user, ABILITIES.cleave)).toEqual(rangeFor(by(ABILITIES.cleave.damage!, 11)));
    expect(effectOf(tacticFor(user, "block"), "shieldAllies")?.shield).toBe(Math.floor(BLOCK.shield * (1 + 0.05 * (0.75 * 9 + 0.25 * 7))));
  });

  it("the knives: Stab's share with advantage stays as it is, and Eviscerate's Bleeding takes more", () => {
    expect(effectOf(tacticFor(hero({ dex: 20 }), "stab"), "edge")?.pct).toBe(20);
    const user = hero({ dex: 20, agi: 10, int: 10 }, 3);
    expect(damageRange(user, ABILITIES.eviscerate)).toEqual(rangeFor(by(ABILITIES.eviscerate.damage!, 20)));
    // Always one stack: 2 a turn, 2.5% more for each of 30 Dexterity and Agility: 3.5, laid as 4.
    expect(saveOrFor(user, ABILITIES.eviscerate)).toEqual({ effect: "bleeding", tick: 4 });
    expect(saveOrFor(hero({ dex: 0, agi: 0 }), ABILITIES.eviscerate)).toEqual({ effect: "bleeding" });
    // An ability that says nothing of it leaves what it always has.
    expect(saveOrFor(hero({ str: 40 }), ABILITIES.bash)).toEqual(ABILITIES.bash.saveOr);
  });

  it("Branding Strike: hits with Strength, and its Burning is hotter with Wisdom", () => {
    const user = hero({ str: 10, wis: 15 });
    expect(damageRange(user, ABILITIES.branding_strike)).toEqual(rangeFor(by(ABILITIES.branding_strike.damage!, 10)));
    // Always one stack: 3 a turn, 4% more for each of 15 Wisdom: 4.8.
    expect(targetEffectFor(user, ABILITIES.branding_strike)).toEqual({ effect: "burning", tick: 5 });
    expect(targetEffectFor(hero({ wis: 0 }), ABILITIES.branding_strike)).toEqual({ effect: "burning" });
    // An ability that says nothing of it leaves what it always has.
    expect(targetEffectFor(hero({ int: 40 }), ABILITIES.chorus)).toEqual(ABILITIES.chorus.targetEffect);
    expect(targetEffectFor(user, ABILITIES.bash)).toBeUndefined();
  });

  it("Soothing Rain: the rain heals more with the Intelligence of whoever made it", () => {
    const base = WEATHER.rain.heal;
    expect(grownRange(hero({ int: 0 }), "soothing_rain", "heal", base)).toEqual(rangeFor(base));
    expect(grownRange(hero({ int: 12 }), "soothing_rain", "heal", base)).toEqual(rangeFor(by(base, 12)));
    expect(grownRange(hero({ int: 25 }), "soothing_rain", "heal", base)).toEqual(rangeFor(by(base, 25)));
    // An ability that grows no heal leaves it as it is.
    expect(grownRange(hero({ int: 40 }), "trade_winds", "heal", base)).toEqual(rangeFor(base));
  });

  it("Coral Field: the coral cuts 1, and more with the Wisdom and Vitality of whoever made it, half from each", () => {
    const base = WEATHER.coral.damage;
    expect(grownRange(hero({ wis: 0, vit: 0 }), "coral_field", "damage", base)).toEqual(rangeFor(base));
    expect(grownRange(hero({ wis: 26, vit: 19 }), "coral_field", "damage", base)).toEqual(rangeFor(by(base, 22.5)));
  });

  it("Clarion Call's ripple heal gets half the growth of its main heal", () => {
    const user = hero({ int: 12, agi: 9 }, 3);
    const points = 0.7 * 12 + 0.3 * 9;
    expect(healAmount(user, ABILITIES.clarion_call)).toBeCloseTo(by(ABILITIES.clarion_call.heal!, points));
    expect(healAmount(user, ABILITIES.clarion_call, effectOf(TACTICS.clarion_call, "ripple")!.base, effectOf(TACTICS.clarion_call, "ripple")!.growth)).toBeCloseTo(by(effectOf(TACTICS.clarion_call, "ripple")!.base, points / 2));
  });

  it("St. Elmo's Fire leaves hotter Burning a blow with Wisdom and Intelligence together", () => {
    // 3 a turn, 2.5% more for each of 13 (rounded as it is laid).
    expect(effectOf(tacticFor(hero({ wis: 9, int: 4 }), "st_elmos_fire"), "starlit")?.tick).toBeCloseTo(3.97);
  });

  it("Water Burst's spray gets half the growth of its blow", () => {
    const user = hero({ wis: 12 }, 3);
    expect(damageRange(user, ABILITIES.water_burst)).toEqual(rangeFor(by(ABILITIES.water_burst.damage!, 12)));
    expect(damageRange(user, ABILITIES.water_burst, 2, effectOf(TACTICS.water_burst, "spray")!.growth)).toEqual(rangeFor(by(2, 6)));
  });

  it("Focus Light leaves hotter Burning on the lit with Wisdom and Intelligence together", () => {
    // 3 a turn, 2.5% more for each of 17.
    expect(effectOf(tacticFor(hero({ wis: 9, int: 8 }), "focus_light"), "kindle")?.tick).toBeCloseTo(4.27);
  });

  it("Healing Aura's heal grows with Vitality and Wisdom together, as any two-stat heal does", () => {
    expect(effectOf(tacticFor(hero({ vit: 9, wis: 6 }), "healing_aura"), "aura")?.heal).toBe(Math.floor(by(AURAS.heal, 0.7 * 9 + 0.3 * 6)));
    expect(effectOf(tacticFor(hero({ vit: 20, wis: 10 }), "healing_aura"), "aura")?.heal).toBe(Math.floor(by(AURAS.heal, 0.7 * 20 + 0.3 * 10)));
  });

  it("the class abilities set all at once grow what enemies grow against, and nothing that lasts or reaches", () => {
    const sage = hero({ wis: 12, int: 10, vit: 8, agi: 10, str: 10 }, 5);
    // A condition's numbers, carried from the caster: Coral Armor's Defence and cut, a shanty's lift.
    // Buffs to hit and to Defence stay as they are: only the cut and the damage grow.
    expect(effectOf(tacticFor(sage, "coral_armor"), "coralArmor")).toMatchObject({ defence: effectOf(TACTICS.coral_armor, "coralArmor")!.defence, thorns: Math.floor(by(effectOf(TACTICS.coral_armor, "coralArmor")!.thorns, 0.75 * 12 + 0.25 * 8)), rounds: effectOf(TACTICS.coral_armor, "coralArmor")!.rounds });
    // The Lively Shanty's lift is a flat share of damage: nothing of it grows.
    expect(effectOf(tacticFor(sage, "lively_shanty"), "shanty")?.song).toEqual({});
    expect(effectOf(tacticFor(sage, "dour_shanty"), "shanty")?.song).toBeUndefined();
    expect(tacticFor(sage, "aqueous_regeneration").effects).toEqual(TACTICS.aqueous_regeneration.effects);
    // Shields from Vitality, not level.
    expect(effectOf(tacticFor(sage, "endure"), "shieldAllies")?.shield).toBe(Math.floor(by(effectOf(TACTICS.endure, "shieldAllies")!.shield, 8)));
    expect(effectOf(tacticFor(sage, "bulwark_strike"), "brace")?.shield).toBe(Math.floor(by(effectOf(TACTICS.bulwark_strike, "brace")!.shield, 8)));
    // Ranges and turns stay as they are.
    expect(tacticFor(hero({ wis: 40, int: 40 }, 20), "chart_a_course").effects).toEqual(TACTICS.chart_a_course.effects);
    for (const id of ["dour_shanty", "windgod_shanty", "chart_a_course", "stone_wall", "taunt", "red_sky_at_morning"]) expect(ABILITIES[id].stat, id).toBeUndefined();
  });

  it("a summon gives its creatures the caller's stats for their attacks, and grows their HP, not with level", () => {
    // A creature has no stats of its own: only what it is passed.
    const NO_STATS = { str: 0, int: 0, vit: 0, agi: 0, dex: 0, wis: 0 };
    const druid = hero({ vit: 12, wis: 13 }, 1);
    const turtle = effectOf(TACTICS.summon_sea_turtle, "callAlly")!.calls!.sea_turtle!;
    // HP a share of its own more for every Vitality, not level; its bite grows with the Wisdom it is given.
    expect(turtle.passes).toEqual(["vit", "wis"]);
    const turtleHp = Math.floor(SEA_TURTLE.hp * 0.13 * 12 + 1e-9);
    expect(summonHp(druid, turtle.grows, SEA_TURTLE.hp)).toBe(turtleHp);
    expect(summonHp(hero({ vit: 12, wis: 13 }, 20), turtle.grows, SEA_TURTLE.hp)).toBe(turtleHp);
    const bitten = { stats: { ...NO_STATS, wis: 13 }, level: 1 };
    expect(damageRange(bitten, ABILITIES.turtle_bite)).toEqual(rangeFor(by(ABILITIES.turtle_bite.damage!, 13)));
    const warlock = hero({ int: 12, dex: 8 }, 1);
    const sailors = effectOf(TACTICS.summon_sunken_sailors, "callAlly")!.calls!;
    expect(summonHp(warlock, sailors.drowned_cutlass!.grows, DROWNED_CUTLASS.hp)).toBe(Math.floor(DROWNED_CUTLASS.hp * 0.74 * 12 + 1e-9));
    expect(summonHp(warlock, sailors.drowned_gunner!.grows, DROWNED_GUNNER.hp)).toBe(Math.floor(DROWNED_GUNNER.hp * 0.74 * 12 + 1e-9));
    const monster = effectOf(TACTICS.summon_sea_monster, "callAlly")!.calls!.sea_monster!;
    expect(monster.passes).toEqual(["int"]);
    expect(summonHp(warlock, monster.grows, SEA_MONSTER.hp)).toBe(Math.floor(SEA_MONSTER.hp * 0.74 * 12 + 1e-9));
    // The gunner's shot: half from the Intelligence it is given, half from the Dexterity.
    const gunner = { stats: { ...NO_STATS, int: 12, dex: 8 }, level: 1 };
    expect(damageRange(gunner, ABILITIES.sailor_pistol)).toEqual(rangeFor(by(ABILITIES.sailor_pistol.damage!, 10)));
    const cutlass = { stats: { ...NO_STATS, int: 12 }, level: 1 };
    expect(damageRange(cutlass, ABILITIES.sailor_scimitar)).toEqual(rangeFor(by(ABILITIES.sailor_scimitar.damage!, 12)));
  });

  it("every stat an ability grows with, for its line: what its scales read, a summon's, Contraband's bombs'", () => {
    expect(abilityStats("summon_sea_turtle")).toEqual(["wis", "vit"]);
    expect(abilityStats("summon_sunken_sailors")).toEqual(["int", "dex"]);
    expect(abilityStats("contraband_firebomb")).toEqual(expect.arrayContaining(["dex", "agi"]));
    expect(abilityStats("recover")).toEqual(["vit", "wis"]);
    expect(abilityStats("sneak")).toEqual([]);
  });

  it("Bash and Recover grow as they say", () => {
    const user = hero({ str: 12, wis: 9, vit: 7 }, 5);
    expect(damageRange(user, ABILITIES.bash)).toEqual(rangeFor(by(ABILITIES.bash.damage!, 12)));
    expect(healRangeFor(user, ABILITIES.recover)).toEqual(rangeFor(by(ABILITIES.recover.heal!, 0.7 * 7 + 0.3 * 9)));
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
      expect(effectOf(t, "hide")).toEqual({ ...effectOf(TACTICS.sneak, "hide")!, rounds: Math.floor(3 + 3 * 0.25 * 2) });
      expect(t.cooldown).toBe(0);
      expect(effectOf(TACTICS.sneak, "hide")!.rounds).toBe(3);
    });
  });
});
