import { effectOf } from "./spec";
import { describe, expect, it } from "vitest";
import { at, fails, has, inAFight, must, standEnemy as enemy, unit } from "../test/zoneBoard";
import { hexDistance, posKey, type HexPos } from "@heylets/core";
import { ABILITIES, HERO_CLASSES, SUNDERED_DEFENCE, WEAPONS, abilitiesFor } from "../content";
import { makeRng } from "../rng";
import { abilityArea, checkAbility } from "./aim";
import { abilityChecks } from "./combat";
import { addCondition, damage, type Ctx } from "./engine";
import { attackContext, defenceOf, shieldOf } from "./unitstate";
import { adjacent } from "./geometry";
import { ACTION_AP, AP_TURN, RALLY, BLOCK, BONUS_AP, AGAINST_WAVES, STAND_STRONG, STURDY, TACTICS, tacticOf } from "./kit";
import { heroMove, STAT_GROWTH } from "./rules";
import { damageRange, tacticFor } from "./abilityscale";
import type { ZoneEvent, ZoneState } from "./types";
import { board, hero, paint, provoke, duel, use, untilHit, failedSave, savedAll } from "./testkit";

describe("Paladin weapons", () => {
  it("gives each weapon two abilities of its own, the second once a turn", () => {
    expect(WEAPONS.mace.abilities).toEqual(["bash", "recover"]);
    expect(WEAPONS.cutlass.abilities).toEqual(["cleave", "block"]);
    expect(WEAPONS.chainshot_flail.abilities).toEqual(["flail_strike", "armor_crush"]);
    for (const id of ["bash", "recover", "cleave", "block", "flail_strike", "armor_crush"]) expect(tacticOf(id).cooldown, id).toBe(Object.values(WEAPONS).some((w) => w.abilities[0] === id) ? undefined : 1);
    expect(ABILITIES.bash.saveOr).toEqual({ effect: "prone", turns: 1 });
    expect(ABILITIES.flail_strike.saveOr).toEqual({ effect: "slowed", turns: 2 });
    expect(ABILITIES.armor_crush.saveOr).toEqual({ effect: "sundered", turns: 2 });
  });

  it("Cleave: swings through the three hexes beside you on the side aimed at, however far off the aim", () => {
    const { state, foe } = duel("dummy", "paladin", at(5, 6), at(7, 6));
    const ann = unit(state, "ann");
    ann.abilities = ["cleave"];
    for (const aim of [unit(state, foe).pos, at(12, 6)]) {
      const area = abilityArea(state, ann, "cleave", aim);
      expect(area).toHaveLength(3);
      for (const p of area) expect(hexDistance(p, ann.pos)).toBe(1);
      expect(area.map(posKey)).toContain(posKey(unit(state, foe).pos));
    }
    expect(checkAbility(state, ann, "cleave", { at: unit(state, foe).pos })).toBeNull();
    expect(checkAbility(state, ann, "cleave", { at: at(3, 6) })).toMatch(/No enemy is in that swing/);
    expect(checkAbility(state, ann, "cleave", {})).toMatch(/which way/);
  });

  it("Bash with the Action and Armor Crush with the Bonus action, both in one turn", () => {
    let { state, foe } = duel("dummy", "paladin", at(5, 6), at(7, 6));
    unit(state, "ann").abilities = ["bash", "armor_crush"];
    expect(tacticOf("armor_crush").cost).toBe(BONUS_AP);
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "bash", target: foe });
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "armor_crush", target: foe });
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - ACTION_AP - BONUS_AP });
  });

  it("Recover heals and Block shields, 1 AP each, both in one turn", () => {
    let { state } = duel("dummy", "paladin", at(5, 6), at(7, 6));
    unit(state, "ann").abilities = ["recover", "block"];
    unit(state, "ann").hp = 5;
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "recover" });
    expect(unit(state, "ann").hp).toBeGreaterThan(5);
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "block" });
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - 2 * BONUS_AP });
    state = duel("dummy", "paladin", at(5, 6), at(7, 6)).state;
    unit(state, "ann").abilities = ["block"];
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "block" });
    expect(shieldOf(unit(state, "ann"))).toBe(Math.floor(BLOCK.shield * (1 + 0.05 * (0.75 * unit(state, "ann").stats!.vit + 0.25 * unit(state, "ann").stats!.wis))));
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
  });

  it("Sundered takes Defence off", () => {
    const { state, foe } = duel("dummy", "paladin", at(5, 6), at(7, 6));
    const target = unit(state, foe);
    const before = defenceOf(target, state);
    const ctx: Ctx = { state, rng: makeRng(1), events: [], effects: [] };
    addCondition(ctx, target, "sundered", 2);
    expect(defenceOf(target, state)).toBe(before - SUNDERED_DEFENCE);
  });
});

describe("Mage weapons", () => {
  it("gives each weapon two abilities of its own, the second once a turn (Lightning Strike every other turn)", () => {
    expect(WEAPONS.staff.abilities).toEqual(["shock", "mend"]);
    expect(WEAPONS.logbook.abilities).toEqual(["slicing_wind", "winds_blessing"]);
    expect(WEAPONS.barometer_rod.abilities).toEqual(["waterbolt", "lightning_strike"]);
    for (const id of ["shock", "mend", "slicing_wind", "winds_blessing", "waterbolt"]) expect(tacticOf(id).cooldown, id).toBe(Object.values(WEAPONS).some((w) => w.abilities[0] === id) ? undefined : 1);
    expect(tacticOf("lightning_strike").cooldown).toBe(2);
    // Lightning hits harder on the Wet, and a Waterbolt leaves them Wet.
    expect(effectOf(tacticOf("shock"), "against")).toEqual({ kind: "against", condition: "wet", pct: 20 });
    expect(effectOf(tacticOf("lightning_strike"), "against")).toEqual({ kind: "against", condition: "wet", pct: 20 });
    expect(effectOf(tacticOf("waterbolt"), "ground")?.surface).toBe("water");
    expect(ABILITIES.lightning_strike.saveOr).toEqual({ effect: "stunned", turns: 1 });
    expect(tacticOf("mend").cost).toBe(ACTION_AP);
    expect(tacticOf("winds_blessing").cost).toBe(BONUS_AP);
  });

  it("Slicing Wind: the Mage gets a hex more for each AP of movement this turn, hit or miss", () => {
    let { state, foe } = duel("dummy", "mage", at(5, 6), at(8, 6));
    unit(state, "ann").abilities = ["slicing_wind"];
    const stride = state.encounter!.budgets.ann.stride;
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "slicing_wind", target: foe });
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - ACTION_AP, stride: stride + 1 });
  });

  it("Wind's Blessing: one more movement for each AP now on yourself, else on the ally's next turn", () => {
    let { state } = duel("dummy", "mage", at(5, 6), at(8, 6));
    unit(state, "ann").abilities = ["winds_blessing"];
    const stride = state.encounter!.budgets.ann.stride;
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "winds_blessing", target: "ann" });
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP, stride: stride + 1 });
    expect(unit(state, "ann").conditions.some((c) => c.kind === "tailwind")).toBe(false);

    // An ally whose turn is over carries it to their next.
    state = board();
    state.aiOff = true;
    hero(state, "ann", "mage", at(5, 6)).abilities = ["winds_blessing"];
    hero(state, "bo", "paladin", at(4, 6));
    enemy(state, "dummy", at(9, 6));
    state = provoke(state);
    while (!state.encounter!.acting.includes("ann") || state.encounter!.done.includes("ann")) state = must(state, { type: "timeout" });
    if (state.encounter!.acting.includes("bo") && !state.encounter!.done.includes("bo")) state = must(state, { type: "end_turn", by: "bo", unit: "bo" });
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "winds_blessing", target: "bo" });
    expect(unit(state, "bo").conditions.find((c) => c.kind === "tailwind")?.amount).toBe(1);
    state = must(state, { type: "end_turn", by: "ann", unit: "ann" });
    while (!state.encounter!.acting.includes("bo") || state.encounter!.done.includes("bo")) state = must(state, { type: "timeout" });
    const budget = state.encounter!.budgets.bo;
    expect(budget.stride).toBe(heroMove(unit(state, "bo").stats!) + 1);
  });

  it("Waterbolt: a hit leaves water under the target, and soaks it", () => {
    let { state, foe } = duel("dummy", "mage", at(5, 6), at(8, 6));
    unit(state, "ann").abilities = ["waterbolt"];
    const events: ZoneEvent[] = [];
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "waterbolt", target: foe }, events);
    // Landed in full: a weak hit leaves no water.
    const hit = events.some((e) => e.t === "hit" && e.target === foe && !e.dice?.weak);
    expect(state.surfaces[posKey(unit(state, foe).pos)]?.kind === "water").toBe(hit);
    expect(unit(state, foe).conditions.some((c) => c.kind === "wet")).toBe(hit);
  });
});

describe("Rogue weapons", () => {
  it("gives each weapon two abilities of its own, the second once a turn, Eviscerate longer", () => {
    expect(WEAPONS.gutting_knives.abilities).toEqual(["stab", "eviscerate"]);
    expect(WEAPONS.shortbow.abilities).toEqual(["bow_shot", "take_aim"]);
    expect(WEAPONS.gaff_hook.abilities).toEqual(["tear", "snag"]);
    for (const id of ["stab", "bow_shot", "take_aim", "tear", "snag"]) expect(tacticOf(id).cooldown, id).toBe(Object.values(WEAPONS).some((w) => w.abilities[0] === id) ? undefined : 1);
    expect(tacticOf("eviscerate").cooldown).toBe(3);
    expect(tacticOf("take_aim").cost).toBe(BONUS_AP);
    expect(effectOf(tacticOf("stab"), "edge")?.pct).toBe(20);
    expect(ABILITIES.tear.saveOr).toEqual({ effect: "bleeding" });
    expect(ABILITIES.snag.saveOr).toEqual({ effect: "slowed", turns: 2 });
  });

  it("Take Aim: the next roll to hit has advantage, and is spent by it", () => {
    let { state, foe } = duel("dummy", "rogue", at(5, 6), at(9, 6));
    unit(state, "ann").abilities = ["take_aim", "bow_shot"];
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "take_aim" });
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
    expect(unit(state, "ann").conditions.some((c) => c.kind === "inspired")).toBe(true);
    const events: ZoneEvent[] = [];
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "bow_shot", target: foe }, events);
    const roll = events.find((e) => e.t === "roll" && e.roll.kind === "attack");
    expect(roll?.t === "roll" && roll.roll.adv).toBe(1);
    expect(unit(state, "ann").conditions.some((c) => c.kind === "inspired")).toBe(false);
  });

  it("Eviscerate: a hit leaves the target Bleeding unless it saves", () => {
    const { state, foe } = duel("dummy", "rogue", at(5, 6), at(7, 6));
    unit(state, "ann").abilities = ["eviscerate"];
    const after = untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "eviscerate", target: foe }, foe);
    const save = after.events.find((e) => e.t === "roll" && e.roll.kind === "save");
    expect(save?.t === "roll" && save.roll.label).toBe("Resist Eviscerate");
    expect(unit(after.state, foe).conditions.some((c) => c.kind === "bleeding")).toBe(!(save?.t === "roll" && save.roll.ok));
  });

  it("Snag: reaches 3 hexes, leaves the target where it is, and Slows it unless it saves", () => {
    const { state, foe } = duel("dummy", "rogue", at(4, 6), at(8, 6));
    unit(state, "ann").abilities = ["snag"];
    expect(hexDistance(unit(state, "ann").pos, unit(state, foe).pos)).toBe(3);
    const where = unit(state, foe).pos;
    let slowed = false;
    let held = false;
    for (let seed = 1; seed < 120 && !(slowed && held); seed++) {
      const tryState = structuredClone(state);
      tryState.rng = seed;
      const events: ZoneEvent[] = [];
      const next = must(tryState, { type: "use", by: "ann", unit: "ann", ability: "snag", target: foe }, events);
      if (!events.some((e) => e.t === "hit" && e.target === foe)) continue;
      expect(unit(next, foe).pos).toEqual(where);
      const save = events.find((e) => e.t === "roll" && e.roll.kind === "save");
      const isSlowed = unit(next, foe).conditions.some((c) => c.kind === "slowed");
      expect(isSlowed).toBe(save?.t === "roll" && !save.roll.ok);
      if (isSlowed) slowed = true;
      else held = true;
    }
    expect(slowed && held).toBe(true);
    unit(state, foe).pos = at(9, 6);
    expect(checkAbility(state, unit(state, "ann"), "snag", { target: foe })).toMatch(/Out of range/);
  });
});

describe("Druid weapons", () => {
  const rows = (state: ZoneState, from: HexPos, toward: HexPos) => {
    const hexes = abilityArea(state, { ...unit(state, "ann"), pos: from }, "coral_burst", toward);
    return [1, 2, 3].map((n) => hexes.filter((p) => hexDistance(p, from) === n).length);
  };

  it("gives each weapon two abilities, the second once a turn, Restore longer", () => {
    expect(WEAPONS.driftwood_staff.abilities).toEqual(["thornlash", "rejuvenate"]);
    expect(WEAPONS.sickle.abilities).toEqual(["sea_slash", "binding_kelp"]);
    expect(WEAPONS.coral_staff.abilities).toEqual(["coral_burst", "restore"]);
    for (const id of ["sea_slash", "binding_kelp", "coral_burst"]) expect(tacticOf(id).cooldown, id).toBe(Object.values(WEAPONS).some((w) => w.abilities[0] === id) ? undefined : 1);
    expect(tacticOf("restore").cooldown).toBe(2);
    expect(tacticOf("binding_kelp").cost).toBe(BONUS_AP);
    expect(tacticOf("restore").cost).toBe(BONUS_AP);
    expect(tacticOf("coral_burst").cost).toBe(ACTION_AP);
  });

  it("Coral Burst: a cone of 1 hex, then 2, then 3, whichever way it is aimed", () => {
    const state = board();
    hero(state, "ann", "druid", at(8, 6)).abilities = ["coral_burst"];
    for (const to of [at(12, 6), at(4, 6), at(8, 2), at(8, 10), at(11, 3), at(10, 9), at(12, 7)]) expect(rows(state, at(8, 6), to), `${to.q},${to.r}`).toEqual([1, 2, 3]);
    // It starts beside you, in the direction aimed at, and stays one clump.
    const cone = abilityArea(state, unit(state, "ann"), "coral_burst", at(12, 6));
    expect(new Set(cone.map(posKey)).size).toBe(6);
    expect(cone.map(posKey)).toContain(posKey(at(9, 6)));
    const checked = checkAbility(state, unit(state, "ann"), "coral_burst", {});
    expect(checked).toMatch(/Pick a direction/);
  });

  it("Coral Burst and Blasting Tone point any way at all, not only the six straight ways, and are always the same size", () => {
    const state = board();
    const from = at(8, 6);
    hero(state, "ann", "druid", from).abilities = ["coral_burst", "blasting_tone"];
    const aims: HexPos[] = [];
    for (let dq = -4; dq <= 4; dq++) for (let dr = -4; dr <= 4; dr++) {
      const p = { q: from.q + dq, r: from.r + dr };
      if (hexDistance(p, from) >= 1 && hexDistance(p, from) <= 4) aims.push(p);
    }
    const shapes = new Set<string>();
    for (const to of aims) {
      const tag = `${to.q},${to.r}`;
      // The cone: 1, then 2, then 3, and the hex aimed at is in it whenever it is that near.
      const cone = abilityArea(state, unit(state, "ann"), "coral_burst", to);
      expect(rows(state, from, to), tag).toEqual([1, 2, 3]);
      if (hexDistance(from, to) <= 3) expect(cone.map(posKey), tag).toContain(posKey(to));
      // The line: 4 hexes, each a step further out and beside the last, through the hex aimed at.
      const line = abilityArea(state, unit(state, "ann"), "blasting_tone", to);
      expect(line.map((p) => hexDistance(p, from)), tag).toEqual([1, 2, 3, 4]);
      for (let i = 1; i < line.length; i++) expect(hexDistance(line[i], line[i - 1]), tag).toBe(1);
      expect(line.map(posKey), tag).toContain(posKey(to));
      if (hexDistance(from, to) === 4) shapes.add(line.map(posKey).join(" "));
    }
    // Far more ways to point than six: every hex 4 out gives a line of its own.
    expect(shapes.size).toBe(24);
  });

  it("Coral Burst: strikes only enemies in it, leaving an ally in the cone alone, and cuts those who fail to brace", () => {
    let { state, foe } = duel("dummy", "druid", at(5, 6), at(7, 6));
    hero(state, "bo", "paladin", at(6, 6));
    state.encounter!.acting = ["ann"];
    unit(state, "ann").abilities = ["coral_burst"];
    const bo = unit(state, "bo").hp;
    let bled = false;
    for (let seed = 1; seed < 80 && !bled; seed++) {
      const tryState = structuredClone(state);
      tryState.rng = seed;
      const events: ZoneEvent[] = [];
      const next = must(tryState, { type: "use", by: "ann", unit: "ann", ability: "coral_burst", at: unit(tryState, foe).pos }, events);
      expect(unit(next, "bo").hp).toBe(bo);
      expect(events.some((e) => e.t === "hit" && e.target === foe)).toBe(true);
      bled = unit(next, foe).conditions.some((c) => c.kind === "bleeding");
    }
    expect(bled).toBe(true);
  });

  it("Sea Slash: a hit leaves water under the target and under you", () => {
    let { state, foe } = duel("dummy", "druid", at(5, 6), at(7, 6));
    unit(state, "ann").abilities = ["sea_slash"];
    const here = unit(state, "ann").pos;
    for (let seed = 1; seed < 80; seed++) {
      const tryState = structuredClone(state);
      tryState.rng = seed;
      const events: ZoneEvent[] = [];
      const next = must(tryState, { type: "use", by: "ann", unit: "ann", ability: "sea_slash", target: foe }, events);
      const hit = events.some((e) => e.t === "hit" && e.target === foe);
      expect(next.surfaces[posKey(here)]?.kind === "water").toBe(hit);
      expect(next.surfaces[posKey(unit(next, foe).pos)]?.kind === "water").toBe(hit);
      if (hit) return;
    }
    throw new Error("never landed");
  });

  it("Binding Kelp: a Bonus action at range 4, no roll to hit: Slowed on a failed save, Stunned instead if the target stands in water", () => {
    const { state, foe } = duel("dummy", "druid", at(5, 6), at(9, 6));
    unit(state, "ann").abilities = ["binding_kelp"];
    unit(state, foe).pos = at(9, 6);
    expect(checkAbility(state, unit(state, "ann"), "binding_kelp", { target: foe })).toBeNull();
    unit(state, foe).pos = at(11, 6);
    expect(checkAbility(state, unit(state, "ann"), "binding_kelp", { target: foe })).toMatch(/Out of range/);
    unit(state, foe).pos = at(9, 6);
    const held = (water: boolean) => {
      const s = structuredClone(state);
      if (water) s.surfaces[posKey(unit(s, foe).pos)] = { kind: "water", rounds: 5, by: null };
      let got: string | null = null;
      for (let seed = 1; seed < 80 && !got; seed++) {
        const tryState = structuredClone(s);
        tryState.rng = seed;
        const events: ZoneEvent[] = [];
        const next = must(tryState, { type: "use", by: "ann", unit: "ann", ability: "binding_kelp", target: foe }, events);
        expect(events.some((e) => e.t === "roll" && e.roll.kind === "attack")).toBe(false);
        expect(next.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
        got = unit(next, foe).conditions.find((c) => c.kind === "slowed" || c.kind === "stunned")?.kind ?? null;
      }
      return got;
    };
    expect(held(false)).toBe("slowed");
    expect(held(true)).toBe("stunned");
  });

  it("Restore: heals a little and lifts every debuff, then waits a turn", () => {
    let { state } = duel("dummy", "druid", at(5, 6), at(9, 6));
    unit(state, "ann").abilities = ["restore"];
    unit(state, "ann").hp = 5;
    const ctx: Ctx = { state, rng: makeRng(1), events: [], effects: [] };
    for (const kind of ["bleeding", "slowed", "exposed", "sundered"] as const) addCondition(ctx, unit(state, "ann"), kind, 3);
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "restore", target: "ann" });
    expect(unit(state, "ann").hp).toBeGreaterThan(5);
    expect(unit(state, "ann").conditions.filter((c) => ["bleeding", "slowed", "exposed", "sundered"].includes(c.kind))).toEqual([]);
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
    state = must(state, { type: "end_turn", by: "ann", unit: "ann" });
    expect(fails(state, { type: "use", by: "ann", unit: "ann", ability: "restore", target: "ann" })).toMatch(/not ready/);
  });
});

describe("Bard weapons", () => {
  it("gives each weapon two abilities, the second once a turn, the Pipe's Soothing Tone and the Bell's Clarion Call longer", () => {
    expect(WEAPONS.lute.abilities).toEqual(["dissonance", "encore"]);
    expect(WEAPONS.bosuns_pipe.abilities).toEqual(["blasting_tone", "soothing_tone"]);
    expect(WEAPONS.ships_bell.abilities).toEqual(["peal", "clarion_call"]);
    for (const id of ["dissonance", "encore", "blasting_tone", "peal"]) expect(tacticOf(id).cooldown, id).toBe(Object.values(WEAPONS).some((w) => w.abilities[0] === id) ? undefined : 1);
    expect(tacticOf("soothing_tone").cooldown).toBe(2);
    expect(tacticOf("clarion_call").cooldown).toBe(2);
    expect(tacticOf("encore").cost).toBe(BONUS_AP);
    for (const id of ["dissonance", "blasting_tone", "soothing_tone", "peal", "clarion_call", "hornpipe"]) expect(tacticOf(id).cost, id).toBe(ACTION_AP);
  });

  it("Dissonance: a hit makes the target save or be Fumbling, and then its next attack is rolled with disadvantage", () => {
    const { state, foe } = duel("dummy", "bard", at(5, 6), at(9, 6));
    unit(state, "ann").abilities = ["dissonance"];
    const after = untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "dissonance", target: foe }, foe);
    const save = after.events.find((e): e is Extract<ZoneEvent, { t: "roll" }> => e.t === "roll" && e.roll.kind === "save");
    expect(save?.roll.label).toBe("Resist Dissonance");
    const fumbling = unit(after.state, foe).conditions.some((c) => c.kind === "fumbling");
    expect(fumbling).toBe(!save!.roll.ok);
    expect(unit(after.state, foe).conditions.some((c) => c.kind === "stunned")).toBe(false);
    if (fumbling) expect(attackContext(after.state, unit(after.state, foe), unit(after.state, "ann"), { melee: false }).adv).toBe(-1);
  });

  it("Second Wind: a Bonus action that heals a little and leaves the target's next roll to hit with advantage", () => {
    let { state, foe } = duel("dummy", "bard", at(5, 6), at(9, 6));
    hero(state, "bo", "paladin", at(5, 7));
    unit(state, "ann").abilities = ["encore", "bow_shot"];
    unit(state, "ann").hp = 5;
    unit(state, "bo").hp = 5;
    const move = state.encounter!.budgets.ann.move;
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "encore", target: "ann" });
    expect(unit(state, "ann").hp).toBeGreaterThan(5);
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP, move });
    expect(unit(state, "ann").conditions.some((c) => c.kind === "inspired")).toBe(true);
    expect(attackContext(state, unit(state, "ann"), unit(state, foe), { melee: false }).adv).toBe(1);
    expect(unit(state, "ann").conditions.some((c) => c.kind === "tailwind" || c.kind === "hasted")).toBe(false);
  });

  it("Second Wind on an ally: they are healed and Inspired, and it is still there on their own turn", () => {
    let { state } = duel("dummy", "bard", at(5, 6), at(9, 6));
    hero(state, "bo", "paladin", at(5, 7));
    inAFight(state, "bo");
    unit(state, "ann").abilities = ["encore"];
    unit(state, "bo").hp = 5;
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "encore", target: "bo" });
    expect(unit(state, "bo").hp).toBeGreaterThan(5);
    expect(unit(state, "bo").conditions.some((c) => c.kind === "inspired")).toBe(true);
    state = must(state, { type: "end_turn", by: "ann", unit: "ann" });
    while (!state.encounter!.acting.includes("ann") || state.encounter!.done.includes("ann")) state = must(state, { type: "timeout" });
    expect(unit(state, "bo").conditions.some((c) => c.kind === "inspired")).toBe(true);
  });

  it("Blasting Tone: a line of 4 hexes that strikes the enemies on it and spares an ally", () => {
    const { state, foe } = duel("dummy", "bard", at(5, 6), at(8, 6));
    hero(state, "bo", "paladin", at(7, 6));
    unit(state, "ann").abilities = ["blasting_tone"];
    expect(abilityArea(state, unit(state, "ann"), "blasting_tone", at(12, 6))).toHaveLength(4);
    const bo = unit(state, "bo").hp;
    const events: ZoneEvent[] = [];
    const next = must(state, { type: "use", by: "ann", unit: "ann", ability: "blasting_tone", at: at(12, 6) }, events);
    expect(events.some((e) => e.t === "hit" && e.target === foe)).toBe(true);
    expect(unit(next, "bo").hp).toBe(bo);
  });

  it("Soothing Tone: heals you and every ally within 2 hexes, not one further off, then waits a turn", () => {
    let { state } = duel("dummy", "bard", at(5, 6), at(11, 6));
    hero(state, "bo", "paladin", at(8, 6));
    hero(state, "cy", "rogue", at(9, 6));
    unit(state, "ann").abilities = ["soothing_tone"];
    for (const id of ["ann", "bo", "cy"]) unit(state, id).hp = 1;
    // ann is at (6, 6): bo is 2 off, cy is 3.
    expect(hexDistance(unit(state, "ann").pos, unit(state, "bo").pos)).toBe(2);
    expect(hexDistance(unit(state, "ann").pos, unit(state, "cy").pos)).toBe(3);
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "soothing_tone" });
    expect(unit(state, "ann").hp).toBeGreaterThan(1);
    expect(unit(state, "bo").hp).toBeGreaterThan(1);
    expect(unit(state, "cy").hp).toBe(1);
    state = must(state, { type: "end_turn", by: "ann", unit: "ann" });
    // Whoever's turn comes next, hers is not ready again yet.
    expect(unit(state, "ann").cooldowns.soothing_tone).toBeGreaterThan(0);
  });

  it("Peal: a hit pushes the target 1 hex back unless it saves", () => {
    const { state, foe } = duel("dummy", "bard", at(5, 6), at(9, 6));
    unit(state, "ann").abilities = ["peal"];
    const from = hexDistance(unit(state, "ann").pos, unit(state, foe).pos);
    let pushed = false;
    let held = false;
    for (let seed = 1; seed < 120 && !(pushed && held); seed++) {
      const tryState = structuredClone(state);
      tryState.rng = seed;
      const events: ZoneEvent[] = [];
      const next = must(tryState, { type: "use", by: "ann", unit: "ann", ability: "peal", target: foe }, events);
      if (!events.some((e) => e.t === "hit" && e.target === foe)) continue;
      const save = events.find((e) => e.t === "roll" && e.roll.kind === "save");
      expect(save).toBeDefined();
      const now = hexDistance(unit(next, "ann").pos, unit(next, foe).pos);
      if (save?.t === "roll" && save.roll.ok) { expect(now).toBe(from); held = true; }
      else { expect(now).toBe(from + 1); pushed = true; }
    }
    expect(pushed && held).toBe(true);
  });

  it("Bellows Blast: strikes every enemy beside you, spares an ally, pushes back whoever fails to brace, and is ready again next turn", () => {
    let { state, foe } = duel("dummy", "bard", at(5, 6), at(7, 6));
    hero(state, "bo", "paladin", at(6, 7));
    unit(state, "ann").abilities = ["bellows_blast"];
    expect(WEAPONS.squeeze_box.abilities).toEqual(["bellows_blast", "hornpipe"]);
    expect(hexDistance(unit(state, "ann").pos, unit(state, foe).pos)).toBe(1);
    const bo = unit(state, "bo").hp;
    let pushed = false;
    let held = false;
    for (let seed = 1; seed < 120 && !(pushed && held); seed++) {
      const tryState = structuredClone(state);
      tryState.rng = seed;
      const events: ZoneEvent[] = [];
      const next = must(tryState, { type: "use", by: "ann", unit: "ann", ability: "bellows_blast" }, events);
      expect(unit(next, "bo").hp).toBe(bo);
      expect(unit(next, foe).hp).toBeLessThan(unit(state, foe).hp);
      const save = events.find((e) => e.t === "roll" && e.roll.kind === "save");
      const now = hexDistance(unit(next, "ann").pos, unit(next, foe).pos);
      if (save?.t === "roll" && save.roll.ok) { expect(now).toBe(1); held = true; }
      else { expect(now).toBe(2); pushed = true; }
    }
    expect(pushed && held).toBe(true);
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "bellows_blast" });
    state = must(state, { type: "end_turn", by: "ann", unit: "ann" });
    while (!state.encounter!.acting.includes("ann") || state.encounter!.done.includes("ann")) state = must(state, { type: "timeout" });
    must(state, { type: "use", by: "ann", unit: "ann", ability: "bellows_blast" });
  });

  it("Hornpipe: 2 AP that Rallies the Bard and every ally within 2 hexes, then waits two turns", () => {
    let { state } = duel("dummy", "bard", at(5, 6), at(11, 6));
    // The duel has stepped Ann up to (6, 6): Bo is 1 hex off, Cy 3.
    hero(state, "bo", "paladin", at(7, 6));
    hero(state, "cy", "rogue", at(9, 6));
    inAFight(state, "bo", "cy");
    unit(state, "ann").abilities = ["hornpipe"];
    expect([hexDistance(unit(state, "ann").pos, unit(state, "bo").pos), hexDistance(unit(state, "ann").pos, unit(state, "cy").pos)]).toEqual([1, 3]);
    const stride = state.encounter!.budgets.ann.stride;
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "hornpipe" });
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - ACTION_AP, stride });
    expect(["ann", "bo", "cy"].map((id) => has(state, id, "rallied"))).toEqual([true, true, false]);
    expect(tacticOf("hornpipe").cooldown).toBe(2);
  });

  it("Rallied: a share more damage on the next attack, then it is spent", () => {
    let { state, foe } = duel("dummy", "bard", at(5, 6), at(7, 6));
    unit(state, "ann").abilities = ["hornpipe", "dissonance"];
    unit(state, foe).hp = 999;
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "hornpipe" });
    expect(has(state, "ann", "rallied")).toBe(true);
    // A blow that lands in full, so its dice are Dissonance's own range (a weak one is rolled from a share of it).
    const after = untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "dissonance", target: foe }, foe, (ev) => ev.some((e) => e.t === "hit" && e.target === foe && !e.dice?.weak));
    expect(has(after.state, "ann", "rallied")).toBe(false);
    const blow = after.events.find((e) => e.t === "hit" && e.target === foe);
    if (blow?.t !== "hit" || !blow.dice) throw new Error("no blow");
    // Dissonance's dice grown by the Bard, and the Rally's share of what they came to on top, shown as Rallied.
    const own = damageRange(unit(after.state, "ann"), ABILITIES.dissonance);
    expect(blow.dice).toMatchObject(own);
    const rally = blow.dice.mods?.find((m) => m.name === "Rallied")?.n ?? 0;
    const pct = effectOf(tacticFor(unit(after.state, "ann"), "hornpipe"), "rally")!.pct;
    expect(rally).toBe(Math.max(RALLY.atLeast, Math.floor(((blow.dice.total - rally) * pct) / 100 + 1e-9)));
    expect(blow.dice.plus).toBe(rally + (blow.dice.crit ?? 0));
  });

  it("Clarion Call: a good heal on the target, and a lesser one on every ally beside it, but none further off", () => {
    const { state } = duel("dummy", "bard", at(5, 6), at(11, 6));
    hero(state, "bo", "paladin", at(8, 6));
    hero(state, "cy", "rogue", at(9, 6));
    hero(state, "di", "mage", at(7, 9));
    unit(state, "ann").abilities = ["clarion_call"];
    for (const id of ["ann", "bo", "cy", "di"]) unit(state, id).hp = 1;
    const events: ZoneEvent[] = [];
    const next = must(state, { type: "use", by: "ann", unit: "ann", ability: "clarion_call", target: "bo" }, events);
    const healed = events.flatMap((e) => (e.t === "heal" ? [e.target] : [])).sort();
    expect(healed).toEqual(["bo", "cy"]);
    expect(unit(next, "bo").hp).toBeGreaterThan(unit(state, "bo").hp);
    expect(unit(next, "di").hp).toBe(1);
    expect(unit(next, "ann").hp).toBe(1);
  });
});

describe("Sage weapons", () => {
  it("gives the orb and scepter two abilities each, with St. Elmo's Fire and Rust Armor on a longer cooldown", () => {
    expect(WEAPONS.orb.abilities).toEqual(["starbeam", "st_elmos_fire"]);
    expect(WEAPONS.scepter.abilities).toEqual(["water_burst", "rust_armor"]);
    for (const id of ["starbeam", "water_burst"]) expect(tacticOf(id).cooldown, id).toBe(Object.values(WEAPONS).some((w) => w.abilities[0] === id) ? undefined : 1);
    expect(tacticOf("st_elmos_fire").cooldown).toBe(3);
    expect(tacticOf("rust_armor").cooldown).toBe(2);
    expect(tacticOf("st_elmos_fire").cost).toBe(BONUS_AP);
    expect(ABILITIES.rust_armor.saveOr).toEqual({ effect: "sundered", turns: 3 });
  });

  it("Starbeam: a hit lights the target with Guiding Light only if it fails its save", () => {
    const { state, foe } = duel("dummy", "sage", at(5, 6), at(9, 6));
    unit(state, "ann").abilities = ["starbeam"];
    const lit = (s: ZoneState) => unit(s, foe).conditions.some((c) => c.kind === "guiding_light");
    const failed = untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "starbeam", target: foe }, foe, failedSave);
    expect(lit(failed.state)).toBe(true);
    const saved = untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "starbeam", target: foe }, foe, savedAll);
    expect(lit(saved.state)).toBe(false);
    expect(unit(failed.state, foe).conditions.some((c) => c.kind === "exposed")).toBe(false);
  });

  it("St. Elmo's Fire: a Bonus action that gives an ally within 4 hexes North Star, none of it a blow", () => {
    let { state } = duel("dummy", "sage", at(5, 6), at(11, 6));
    hero(state, "bo", "paladin", at(9, 6));
    hero(state, "cy", "rogue", at(12, 9));
    inAFight(state, "bo", "cy");
    unit(state, "ann").abilities = ["st_elmos_fire"];
    expect(hexDistance(unit(state, "ann").pos, unit(state, "bo").pos)).toBe(3);
    expect(checkAbility(state, unit(state, "ann"), "st_elmos_fire", { target: "cy" })).toMatch(/Out of range/);
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "st_elmos_fire", target: "bo" });
    expect(unit(state, "bo").conditions.some((c) => c.kind === "north_star")).toBe(true);
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
    state = must(state, { type: "end_turn", by: "ann", unit: "ann" });
    while (!state.encounter!.acting.includes("ann") || state.encounter!.done.includes("ann")) state = must(state, { type: "timeout" });
    expect(fails(state, { type: "use", by: "ann", unit: "ann", ability: "st_elmos_fire", target: "bo" })).toMatch(/not ready/);
  });

  it("Water Burst: a hit drenches every other enemy beside the target, and none further off", () => {
    const { state, foe } = duel("dummy", "mage", at(5, 6), at(9, 6));
    const next = enemy(state, "dummy", at(10, 6));
    const far = enemy(state, "dummy", at(9, 9));
    expect(adjacent(unit(state, foe).pos, next.pos)).toBe(true);
    expect(adjacent(unit(state, foe).pos, far.pos)).toBe(false);
    unit(state, "ann").abilities = ["water_burst"];
    const after = untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "water_burst", target: foe }, foe);
    expect(unit(after.state, next.id).hp).toBeLessThan(unit(state, next.id).hp);
    expect(unit(after.state, far.id).hp).toBe(unit(state, far.id).hp);
    expect(after.events.filter((e) => e.t === "hit" && e.what === "water_burst")).toHaveLength(2);
  });

  it("Rust Armor: 3 hexes, strikes only enemies, and Sunders those that fail to brace", () => {
    const { state, foe } = duel("dummy", "sage", at(5, 6), at(9, 6));
    hero(state, "bo", "paladin", at(10, 6));
    unit(state, "ann").abilities = ["rust_armor"];
    expect(abilityArea(state, unit(state, "ann"), "rust_armor", unit(state, foe).pos)).toHaveLength(3);
    const bo = unit(state, "bo").hp;
    const after = untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "rust_armor", at: unit(state, foe).pos }, foe, failedSave);
    expect(unit(after.state, foe).conditions.find((c) => c.kind === "sundered")?.rounds).toBeGreaterThan(0);
    expect(unit(after.state, "bo").hp).toBe(bo);
    const dc = defenceOf(unit(after.state, foe), after.state);
    expect(dc).toBe(defenceOf(unit(state, foe), state) - 2);
  });

  it("gives the astrolabe Moonlight and Focus Light, Focus Light once a turn", () => {
    expect(WEAPONS.astrolabe.abilities).toEqual(["moonlight", "focus_light"]);
    expect(tacticOf("moonlight").cooldown).toBeUndefined();
    expect(tacticOf("focus_light").cooldown).toBe(1);
    expect(tacticOf("focus_light").cost).toBe(BONUS_AP);
    expect(tacticOf("moonlight").range).toBe(7);
    expect(tacticOf("focus_light").range).toBe(5);
  });

  it("Moonlight: 3 hexes, strikes only enemies, and lights those that fail to brace", () => {
    const { state, foe } = duel("dummy", "sage", at(5, 6), at(9, 6));
    hero(state, "bo", "paladin", at(10, 6));
    unit(state, "ann").abilities = ["moonlight"];
    expect(abilityArea(state, unit(state, "ann"), "moonlight", unit(state, foe).pos)).toHaveLength(3);
    const bo = unit(state, "bo").hp;
    const lit = (s: ZoneState) => unit(s, foe).conditions.some((c) => c.kind === "guiding_light");
    const failed = untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "moonlight", at: unit(state, foe).pos }, foe, failedSave);
    expect(lit(failed.state)).toBe(true);
    expect(unit(failed.state, "bo").hp).toBe(bo);
    const saved = untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "moonlight", at: unit(state, foe).pos }, foe, savedAll);
    expect(lit(saved.state)).toBe(false);
  });

  it("Focus Light: a Bonus action that sets a target Burning only if it is lit by Guiding Light", () => {
    const { state, foe } = duel("dummy", "sage", at(5, 6), at(9, 6));
    unit(state, "ann").abilities = ["focus_light"];
    const burning = (s: ZoneState) => unit(s, foe).conditions.some((c) => c.kind === "burning");
    const plain = untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "focus_light", target: foe }, foe);
    expect(burning(plain.state)).toBe(false);
    expect(plain.state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
    const ctx: Ctx = { state, rng: makeRng(1), events: [], effects: [] };
    addCondition(ctx, unit(state, foe), "guiding_light", 3);
    const lit = untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "focus_light", target: foe }, foe);
    expect(burning(lit.state)).toBe(true);
  });
});

describe("Warden weapons", () => {
  it("starts the Warden with the maul, and gives each weapon two abilities, the second once a turn, Guard and Throw Pike longer", () => {
    expect(HERO_CLASSES.find((c) => c.id === "warden")!.weapons[0]).toBe("ships_anchor");
    expect(WEAPONS.ships_anchor.abilities).toEqual(["sturdy_blow", "stand_strong"]);
    expect(WEAPONS.foghorn_axe.abilities).toEqual(["disarming_chop", "against_the_waves"]);
    expect(WEAPONS.boarding_pike.abilities).toEqual(["goading_strike", "throw_pike"]);
    for (const id of ["sturdy_blow", "stand_strong", "disarming_chop", "goading_strike"]) expect(tacticOf(id).cooldown, id).toBe(Object.values(WEAPONS).some((w) => w.abilities[0] === id) ? undefined : 1);
    expect(tacticOf("against_the_waves").cooldown).toBe(2);
    expect(tacticOf("throw_pike").cooldown).toBe(3);
    for (const id of ["stand_strong", "against_the_waves"]) expect(tacticOf(id).cost, id).toBe(BONUS_AP);
    expect(ABILITIES.disarming_chop.saveOr).toEqual({ effect: "fumbling", stacks: 1 });
  });

  it("Sturdy Blow: a shield, hit or miss, on top of any already there", () => {
    const { state, foe } = duel("dummy", "warden", at(5, 6), at(7, 6));
    unit(state, "ann").abilities = ["sturdy_blow"];
    const shield = STURDY.shield + Math.floor(unit(state, "ann").stats!.vit / 8);
    let missed = false;
    for (let seed = 1; seed < 60 && !missed; seed++) {
      const tryState = structuredClone(state);
      tryState.rng = seed;
      const events: ZoneEvent[] = [];
      const next = must(tryState, { type: "use", by: "ann", unit: "ann", ability: "sturdy_blow", target: foe }, events);
      expect(shieldOf(unit(next, "ann"))).toBe(shield);
      missed = events.some((e) => e.t === "roll" && e.roll.kind === "attack" && !e.roll.ok);
    }
    expect(missed).toBe(true);
  });

  it("Stand Strong: a Bonus action shield, bigger for each enemy beside the Warden", () => {
    let { state } = duel("dummy", "warden", at(5, 6), at(7, 6));
    enemy(state, "dummy", at(6, 7));
    enemy(state, "dummy", at(10, 9));
    unit(state, "ann").abilities = ["stand_strong"];
    const beside = state.units.filter((u) => u.side === "enemy" && adjacent(u.pos, unit(state, "ann").pos)).length;
    expect(beside).toBe(2);
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "stand_strong" });
    // 5% more for each point of her Vitality.
    const own = Math.floor(STAND_STRONG.shield * (1 + STAT_GROWTH * unit(state, "ann").stats!.vit) + 1e-9);
    expect(shieldOf(unit(state, "ann"))).toBe(own + Math.floor((own * STAND_STRONG.perFoePct) / 100) * beside);
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
  });

  it("Disarming Chop: a hit leaves the target Fumbling unless it saves", () => {
    const { state, foe } = duel("dummy", "warden", at(5, 6), at(7, 6));
    unit(state, "ann").abilities = ["disarming_chop"];
    const fumbling = (s: ZoneState) => unit(s, foe).conditions.some((c) => c.kind === "fumbling");
    expect(fumbling(untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "disarming_chop", target: foe }, foe, failedSave).state)).toBe(true);
    expect(fumbling(untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "disarming_chop", target: foe }, foe, savedAll).state)).toBe(false);
  });

  it("Against the Waves (the axe): a Bonus action that shields the Warden, more in water, then waits a turn", () => {
    let { state } = duel("dummy", "warden", at(5, 6), at(9, 6));
    expect(ABILITIES.against_the_waves.name).toBe("Against the Waves");
    unit(state, "ann").abilities = ["against_the_waves"];
    const wet = paint(structuredClone(state), "water", [unit(state, "ann").pos]);
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "against_the_waves" });
    expect(unit(state, "ann").conditions.some((c) => c.kind === "guarded")).toBe(false);
    const grownGuard = effectOf(tacticFor(unit(state, "ann"), "against_the_waves"), "shieldAllies")!;
    expect(grownGuard.shield).toBe(Math.floor(AGAINST_WAVES.shield * (1 + STAT_GROWTH * unit(state, "ann").stats!.vit) + 1e-9));
    expect(shieldOf(unit(state, "ann"))).toBe(grownGuard.shield);
    const soaked = must(wet, { type: "use", by: "ann", unit: "ann", ability: "against_the_waves" });
    expect(shieldOf(unit(soaked, "ann"))).toBe(grownGuard.shield + Math.floor((grownGuard.shield * grownGuard.waterPct!) / 100 + 1e-9));
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
    state = must(state, { type: "end_turn", by: "ann", unit: "ann" });
    while (!state.encounter!.acting.includes("ann") || state.encounter!.done.includes("ann")) state = must(state, { type: "timeout" });
    expect(fails(state, { type: "use", by: "ann", unit: "ann", ability: "against_the_waves" })).toMatch(/not ready/);
  });

  it("Goading Strike: a hit leaves the target Taunted by the Warden unless it saves", () => {
    const { state, foe } = duel("dummy", "warden", at(5, 6), at(7, 6));
    unit(state, "ann").abilities = ["goading_strike"];
    const taunted = (s: ZoneState) => unit(s, foe).conditions.find((c) => c.kind === "taunted");
    const failed = untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "goading_strike", target: foe }, foe, failedSave);
    expect(taunted(failed.state)).toMatchObject({ rounds: 2, by: "ann" });
    expect(taunted(untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "goading_strike", target: foe }, foe, savedAll).state)).toBeUndefined();
  });

  it("Throw Pike: reaches 4 hexes and drags what it hits straight in toward the Warden", () => {
    const { state, foe } = duel("dummy", "warden", at(4, 6), at(8, 6));
    unit(state, "ann").abilities = ["throw_pike"];
    expect(hexDistance(unit(state, "ann").pos, unit(state, foe).pos)).toBe(3);
    const after = untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "throw_pike", target: foe }, foe);
    expect(unit(after.state, foe).pos).toEqual(at(6, 6));
    unit(state, foe).pos = at(9, 6);
    expect(checkAbility(state, unit(state, "ann"), "throw_pike", { target: foe })).toBeNull();
    unit(state, foe).pos = at(10, 6);
    expect(checkAbility(state, unit(state, "ann"), "throw_pike", { target: foe })).toMatch(/Out of range/);
  });
});

describe("Warlock weapons", () => {
  const drowning = (s: ZoneState, id: string) => unit(s, id).conditions.find((c) => c.kind === "drowning")?.amount ?? 0;

  it("keeps Hex and Soul Drain on the grimoire, Hex with no share of max HP and Soul Drain on a 2-turn wait", () => {
    expect(WEAPONS.grimoire.abilities).toEqual(["hex", "soul_drain"]);
    expect(WEAPONS.undertow_staff.abilities).toEqual(["sink", "pull_of_the_deep"]);
    expect(ABILITIES.soul_drain.damage).toBe(9);
    expect(tacticOf("soul_drain").cooldown).toBe(3);
    expect(tacticOf("hex").cooldown).toBeUndefined();
    expect(tacticOf("sink").cooldown).toBeUndefined();
    expect(tacticOf("pull_of_the_deep").cooldown).toBe(3);
  });

  it("Sink: a hit leaves a stack of Drowning unless the target saves", () => {
    const { state, foe } = duel("dummy", "warlock", at(5, 6), at(9, 6));
    unit(state, "ann").abilities = ["sink"];
    let sunk = false;
    let held = false;
    for (let seed = 1; seed < 120 && !(sunk && held); seed++) {
      const tryState = structuredClone(state);
      tryState.rng = seed;
      const events: ZoneEvent[] = [];
      const next = must(tryState, { type: "use", by: "ann", unit: "ann", ability: "sink", target: foe }, events);
      if (!events.some((e) => e.t === "hit" && e.target === foe)) continue;
      const save = events.find((e) => e.t === "roll" && e.roll.kind === "save");
      const failed = save?.t === "roll" && !save.roll.ok;
      expect(drowning(next, foe)).toBe(failed ? 1 : 0);
      if (failed) sunk = true;
      else held = true;
    }
    expect(sunk && held).toBe(true);
  });

  it("Pull of the Deep: 3 hexes up to 5 off; strikes every enemy in them, not an ally or one outside, and drowns those that fail to brace", () => {
    const { state, foe } = duel("dummy", "warlock", at(5, 6), at(9, 6));
    const far = enemy(state, "dummy", at(9, 11));
    hero(state, "bo", "paladin", at(9, 7));
    unit(state, "ann").abilities = ["pull_of_the_deep"];
    const at9 = unit(state, foe).pos;
    expect(abilityArea(state, unit(state, "ann"), "pull_of_the_deep", at9)).toHaveLength(3);
    const bo = unit(state, "bo").hp;
    let drowned = false;
    for (let seed = 1; seed < 120 && !drowned; seed++) {
      const tryState = structuredClone(state);
      tryState.rng = seed;
      const events: ZoneEvent[] = [];
      const next = must(tryState, { type: "use", by: "ann", unit: "ann", ability: "pull_of_the_deep", at: at9 }, events);
      expect(events.some((e) => e.t === "hit" && e.target === foe)).toBe(true);
      expect(unit(next, far.id).hp).toBe(unit(state, far.id).hp);
      expect(unit(next, "bo").hp).toBe(bo);
      expect(drowning(next, "bo")).toBe(0);
      drowned = drowning(next, foe) === 1;
    }
    expect(drowned).toBe(true);
    // Too far off to aim at.
    expect(fails(state, { type: "use", by: "ann", unit: "ann", ability: "pull_of_the_deep", at: at(13, 6) })).toMatch(/range/i);
  });

  it("Soul Drain: heals the Warlock a share of the damage it deals, growing with Dexterity and Intelligence", () => {
    const { state, foe } = duel("dummy", "warlock", at(5, 6), at(9, 6));
    unit(state, "ann").abilities = ["soul_drain"];
    unit(state, "ann").hp = 1;
    const after = untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "soul_drain", target: foe }, foe);
    const blow = after.events.find((e) => e.t === "hit" && e.target === foe);
    const healed = after.events.find((e) => e.t === "heal" && e.target === "ann");
    if (blow?.t !== "hit" || healed?.t !== "heal") throw new Error("no drain");
    expect(healed.amount).toBe(Math.min(unit(state, "ann").maxHp - 1, Math.max(1, Math.round(blow.amount * 0.5))));
  });

  it("gives the chalice Vile Splash and Drink Deeply, Drink Deeply on a cooldown", () => {
    expect(WEAPONS.bilge_chalice.abilities).toEqual(["vile_splash", "drink_deeply"]);
    expect(tacticOf("vile_splash").cooldown).toBeUndefined();
    expect(tacticOf("drink_deeply").cooldown).toBe(3);
    expect(tacticOf("drink_deeply").cost).toBe(BONUS_AP);
  });

  it("Vile Splash: the target braces, no roll to hit; failing, it is left in poison, which Poisons it", () => {
    const { state, foe } = duel("dummy", "warlock", at(5, 6), at(9, 6));
    unit(state, "ann").abilities = ["vile_splash"];
    expect(abilityChecks("vile_splash")).toEqual({ toHit: false, save: true });
    let braced = 0;
    let failed = 0;
    for (let seed = 1; seed < 80; seed++) {
      const tryState = structuredClone(state);
      tryState.rng = seed;
      const events: ZoneEvent[] = [];
      const next = must(tryState, { type: "use", by: "ann", unit: "ann", ability: "vile_splash", target: foe }, events);
      expect(events.some((e) => e.t === "roll" && e.roll.kind === "attack")).toBe(false);
      expect(events.some((e) => e.t === "roll" && e.roll.kind === "save" && e.roll.id === foe)).toBe(true);
      const hit = events.find((e) => e.t === "hit" && e.target === foe);
      const through = hit?.t === "hit" && !hit.dice?.weak;
      if (hit?.t === "hit" && hit.dice?.weak) {
        expect(hit.dice.weak).toBe("save");
        braced++;
      }
      expect(next.surfaces[posKey(unit(next, foe).pos)]?.kind === "poison").toBe(through);
      if (through) {
        failed++;
        expect(unit(next, foe).conditions.some((c) => c.kind === "poisoned")).toBe(true);
      }
    }
    expect(braced).toBeGreaterThan(0);
    expect(failed).toBeGreaterThan(0);
  });

  it("Drink Deeply: a Bonus action that heals the Warlock a lot and Poisons them, then waits", () => {
    let { state, foe } = duel("dummy", "warlock", at(5, 6), at(9, 6));
    unit(state, "ann").abilities = ["drink_deeply"];
    unit(state, "ann").hp = 1;
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "drink_deeply" });
    expect(unit(state, "ann").hp).toBeGreaterThan(10);
    expect(unit(state, "ann").conditions.some((c) => c.kind === "poisoned")).toBe(true);
    expect(attackContext(state, unit(state, "ann"), unit(state, foe), { melee: false }).adv).toBe(-1);
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
    state = must(state, { type: "end_turn", by: "ann", unit: "ann" });
    while (!state.encounter!.acting.includes("ann") || state.encounter!.done.includes("ann")) state = must(state, { type: "timeout" });
    expect(unit(state, "ann").conditions.some((c) => c.kind === "poisoned")).toBe(true);
    expect(fails(state, { type: "use", by: "ann", unit: "ann", ability: "drink_deeply" })).toMatch(/not ready/);
  });

  it("a Warlock's critical hit adds nothing of its own: no Drowning, no Bleeding", () => {
    const { state, foe } = duel("dummy", "warlock", at(5, 6), at(9, 6));
    unit(state, "ann").abilities = ["vile_splash"];
    for (let seed = 1; seed < 400; seed++) {
      const tryState = structuredClone(state);
      tryState.rng = seed;
      const events: ZoneEvent[] = [];
      const next = must(tryState, { type: "use", by: "ann", unit: "ann", ability: "vile_splash", target: foe }, events);
      const hit = events.find((e) => e.t === "hit" && e.target === foe);
      if (!hit || hit.t !== "hit") continue;
      expect(drowning(next, foe)).toBe(0);
      expect(unit(next, foe).conditions.some((c) => c.kind === "bleeding")).toBe(false);
      if (hit.crit) return;
    }
    throw new Error("never a critical hit");
  });
});

describe("Ship's guns", () => {
  /** A Paladin on one hex and a dummy `gap` hexes off along the row. */
  const gap = (n: number) => {
    const d = duel("dummy", "paladin", at(4, 6), at(4 + n, 6));
    unit(d.state, "ann").pos = at(4, 6);
    unit(d.state, d.foe).pos = at(4 + n, 6);
    return d;
  };
  it("are weapons no class owns, with two abilities each, that a Paladin can carry into a fight", () => {
    expect(WEAPONS.pistol.abilities).toEqual(["pistol_shot", "pistol_whip"]);
    expect(WEAPONS.blunderbuss.abilities).toEqual(["bludgeon", "scattershot"]);
    expect(WEAPONS.harpoon_gun.abilities).toEqual(["barbed_line", "harpoon_shot"]);
    // The first of each is the plain attack, with no wait.
    for (const id of ["bludgeon", "barbed_line"]) expect(TACTICS[id].cooldown, id).toBeUndefined();
    expect(ABILITIES.bludgeon.name).toBe("Bludgeon");
    for (const id of ["pistol", "blunderbuss", "harpoon_gun"]) expect(WEAPONS[id].classId, id).toBeUndefined();
    const { state } = duel("dummy", "paladin", at(4, 6), at(8, 6));
    unit(state, "ann").abilities = abilitiesFor("pistol");
    expect(unit(state, "ann").abilities).toContain("pistol_shot");
  });

  it("reach as they say: the pistol 6 hexes, the harpoon 6, the barbed line 3, the whip and butt only beside you", () => {
    expect(TACTICS.pistol_shot).toMatchObject({ reach: "ranged", range: 6 });
    expect(TACTICS.harpoon_shot).toMatchObject({ reach: "ranged", range: 6, cooldown: 3 });
    expect(effectOf(TACTICS.harpoon_shot, "pull")?.hexes).toBe(2);
    expect(TACTICS.barbed_line).toMatchObject({ reach: "ranged", range: 3 });
    expect(TACTICS.pistol_whip).toMatchObject({ reach: "melee", cost: BONUS_AP });
    expect(TACTICS.bludgeon).toMatchObject({ reach: "melee" });
    const { state, foe } = gap(6);
    unit(state, "ann").abilities = ["pistol_shot"];
    expect(hexDistance(unit(state, "ann").pos, unit(state, foe).pos)).toBe(6);
    expect(checkAbility(state, unit(state, "ann"), "pistol_shot", { target: foe })).toBeNull();
    unit(state, foe).pos = at(11, 6);
    expect(hexDistance(unit(state, "ann").pos, unit(state, foe).pos)).toBe(7);
    expect(checkAbility(state, unit(state, "ann"), "pistol_shot", { target: foe })).toMatch(/Out of range/);
  });

  it("Harpoon: reaches 6 hexes and hauls what it hits 2 hexes toward the shooter", () => {
    const { state, foe } = gap(6);
    unit(state, "ann").abilities = ["harpoon_shot"];
    const after = untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "harpoon_shot", target: foe }, foe);
    expect(unit(after.state, foe).pos).toEqual(at(8, 6));
    // The haul is told as pulled, not as a shove back, and as one forced movement over both hexes.
    const hauls = after.events.filter((e) => e.t === "shoved");
    expect(hauls).toHaveLength(1);
    expect(hauls[0]).toMatchObject({ pulled: true, to: at(8, 6) });
    expect(hauls[0].t === "shoved" && hauls[0].path?.length).toBe(2);
    unit(state, foe).pos = at(11, 6);
    expect(checkAbility(state, unit(state, "ann"), "harpoon_shot", { target: foe })).toMatch(/Out of range/);
  });

  it("Scattershot: a cone 3 hexes long that strikes the enemies in it and leaves an ally in the cone alone", () => {
    let { state, foe } = duel("dummy", "paladin", at(5, 6), at(7, 6));
    hero(state, "bo", "paladin", at(6, 6));
    state.encounter!.acting = ["ann"];
    unit(state, "ann").abilities = ["scattershot"];
    const bo = unit(state, "bo").hp;
    const cone = abilityArea(state, unit(state, "ann"), "scattershot", unit(state, foe).pos);
    expect(cone.map(posKey)).toContain(posKey(unit(state, foe).pos));
    expect(Math.max(...cone.map((p) => hexDistance(p, unit(state, "ann").pos)))).toBe(3);
    const events: ZoneEvent[] = [];
    const next = must(state, { type: "use", by: "ann", unit: "ann", ability: "scattershot", at: unit(state, foe).pos }, events);
    expect(unit(next, "bo").hp).toBe(bo);
    expect(events.some((e) => e.t === "hit" && e.target === foe)).toBe(true);
  });
});
