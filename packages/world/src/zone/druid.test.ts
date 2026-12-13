import { effectOf } from "./spec";
import { describe, expect, it } from "vitest";
import { at, fails, has, must, standEnemy as enemy, unit } from "../test/zoneBoard";
import { posKey, type HexPos } from "@heylets/core";
import { ABILITIES } from "../content";
import { makeRng } from "../rng";
import { abilityArea } from "./aim";
import { enemyAct, walk } from "./combat";
import { damage, type Ctx } from "./engine";
import { defenceOf, saveBonus, saveDcOf } from "./unitstate";
import { flies, stepCost } from "./geometry";
import { ACTION_AP, AP_TURN, AQUEOUS, SEA_SNAKE, SEA_TURTLE, SEAGULL, FORMS, WATER_FORM, SUMMON_AP_TURN, BONUS_AP, TACTICS, tacticOf } from "./kit";
import { enemyStrikes } from "./enemystats";
import { rangeFor, statOf } from "./rules";
import { damageRange, healAmount, healRangeFor, tacticFor } from "./abilityscale";
import { poolFor } from "../classabilities";
import type { Unit, ZoneAction, ZoneEvent, ZoneState } from "./types";
import { board, hero, paint, provoke, use, nextTurn, untilHit, failedSave } from "./testkit";

describe("the Druid's class abilities", () => {
  const ALL = ["coral_field", "aqueous_regeneration", "coral_armor", "revitalizing_splash", "summon_sea_turtle", "summon_sea_snake", "sea_anemone", "water_elemental_form", "summon_seagulls", "deluge"];
  /** A Druid (ann) with a crewmate (bo) beside her and another (cy) further off, in a fight with a dummy far down row 6. Ann's turn. */
  function party() {
    let state = board();
    state.aiOff = true;
    const ann = hero(state, "ann", "druid", at(5, 6));
    ann.abilities = [...ALL];
    hero(state, "bo", "paladin", at(4, 6));
    hero(state, "cy", "mage", at(2, 8));
    const dummy = enemy(state, "dummy", at(13, 6));
    state = provoke(state);
    while (!state.encounter!.acting.includes("ann")) state = must(state, { type: "timeout" });
    return { state, dummy: dummy.id };
  }
  function addFoe(state: ZoneState, pos: HexPos, kind = "dummy"): string {
    const e = enemy(state, kind, pos);
    state.encounter!.order.push(e.id);
    state.encounter!.init[e.id] = -5;
    return e.id;
  }
  const cuts = (events: ZoneEvent[], id: string) => events.filter((e) => e.t === "hit" && e.what === "coral_field" && e.target === id).length;
  const turtleOf = (state: ZoneState) => state.units.filter((u) => u.summon?.by === "ann" && u.kind === "sea_turtle");
  const snakeOf = (state: ZoneState) => state.units.filter((u) => u.summon?.by === "ann" && u.kind === "sea_snake");
  /** Ann's turn, with bo (beside her) changed into a water elemental by her. */
  function elemental() {
    const p = party();
    p.state = must(p.state, use("water_elemental_form", { target: "bo" }));
    return p;
  }
  /** Bo uses an ability. */
  const boUses = (ability: string, aim: { target?: string; at?: HexPos } = {}): ZoneAction => ({ type: "use", by: "bo", unit: "bo", ability, ...aim });

  it("are all in the Druid's pool", () => {
    expect(poolFor("druid").map((e) => e.id).sort()).toEqual([...ALL].sort());
  });

  it("Coral Field: 7 hexes for 4 rounds that cut and Slow the enemy under them, and leave your side alone", () => {
    let { state } = party();
    const foe = addFoe(state, at(8, 7));
    unit(state, "bo").pos = at(7, 5);
    const events: ZoneEvent[] = [];
    state = must(state, use("coral_field", { at: at(8, 6) }), events);
    expect(state.weather).toHaveLength(1);
    expect(state.weather![0]).toMatchObject({ kind: "coral", rounds: 4, side: "hero" });
    expect(state.weather![0].hexes).toHaveLength(7);
    expect(cuts(events, foe)).toBe(1);
    expect(has(state, foe, "slowed")).toBe(true);
    expect(cuts(events, "bo")).toBe(0);
    expect(has(state, "bo", "slowed")).toBe(false);
    expect(state.encounter!.budgets.ann.ap).toBeLessThanOrEqual(AP_TURN - ACTION_AP);
    expect(unit(state, "ann").cooldowns.coral_field).toBe(4);
  });

  it("Coral Field: cuts an enemy again as its turn starts in it, once a turn; your side walks through untouched; gone after 4 rounds", () => {
    let { state } = party();
    const foe = addFoe(state, at(8, 7));
    state = must(state, use("coral_field", { at: at(8, 6) }));
    const walked: ZoneEvent[] = [];
    state.encounter!.budgets.ann.move = 99;
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(9, 6) }, walked);
    expect(cuts(walked, "ann")).toBe(0);
    expect(has(state, "ann", "slowed")).toBe(false);
    const turn: ZoneEvent[] = [];
    state = nextTurn(state, turn);
    expect(cuts(turn, foe)).toBe(1);
    // Made part-way through a round, it lasts 4 whole rounds after it.
    for (let round = 2; round <= 5; round++) {
      expect(state.weather, `round ${round}`).toHaveLength(1);
      state = nextTurn(state);
    }
    expect(state.weather).toHaveLength(0);
  });

  it("Coral Field: one walking into it is told to step in before it cuts them, and to walk on after", () => {
    let { state, dummy } = party();
    // The other side's coral on the second hex of Ann's way.
    state.weather = [{ kind: "coral", hexes: [at(7, 6)], rounds: 4, fresh: false, by: dummy, side: "enemy", touched: {} }];
    state.encounter!.budgets.ann.move = 99;
    const events: ZoneEvent[] = [];
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(9, 6) }, events);
    const cut = events.findIndex((e) => e.t === "hit" && e.what === "coral_field" && e.target === "ann");
    const walks = events.flatMap((e, i) => (e.t === "moved" && e.id === "ann" ? [{ i, to: e.path[e.path.length - 1] }] : []));
    expect(cut).toBeGreaterThan(-1);
    // Into the coral, then the cut, then on.
    expect(walks[0].i).toBeLessThan(cut);
    expect(walks[0].to).toEqual(at(7, 6));
    expect(walks[walks.length - 1].i).toBeGreaterThan(cut);
    expect(unit(state, "ann").pos).toEqual(at(9, 6));
  });

  it("Coral Field: the enemy steers round it if it can", () => {
    let state = board();
    hero(state, "ann", "druid", at(5, 6)).abilities = [...ALL];
    const bandit = enemy(state, "bandit", at(10, 6));
    state = provoke(state);
    while (!state.encounter!.acting.includes("ann")) state = must(state, { type: "timeout" });
    // Coral on the straight way between them; open ground either side.
    state = must(state, use("coral_field", { at: at(8, 6) }));
    const events: ZoneEvent[] = [];
    state = must(state, { type: "end_turn", by: "ann", unit: "ann" }, events);
    expect(cuts(events, bandit.id)).toBe(0);
  });

  it("Aqueous Regeneration: a Bonus action that heals now, and the ally regenerates at the start of each of their next 3 turns, then stops", () => {
    let { state } = party();
    unit(state, "bo").hp = 1;
    const events: ZoneEvent[] = [];
    state = must(state, use("aqueous_regeneration", { target: "bo" }), events);
    expect(events.filter((e) => e.t === "heal" && e.target === "bo")).toHaveLength(1);
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
    const ticks = (evs: ZoneEvent[]) => evs.filter((e) => e.t === "heal" && e.target === "bo" && e.what === "aqueous_regeneration" && !!e.regen).length;
    for (let turn = 1; turn <= 3; turn++) {
      unit(state, "bo").hp = 1;
      const seen: ZoneEvent[] = [];
      state = nextTurn(state, seen);
      expect(ticks(seen), `turn ${turn}`).toBe(1);
    }
    unit(state, "bo").hp = 1;
    const after: ZoneEvent[] = [];
    state = nextTurn(state, after);
    expect(ticks(after)).toBe(0);
    expect(has(state, "bo", "regenerating")).toBe(false);
  });

  it("Aqueous Regeneration: each regeneration is the first heal over, as the Druid grew it", () => {
    let { state } = party();
    unit(state, "bo").hp = 1;
    const events: ZoneEvent[] = [];
    state = must(state, use("aqueous_regeneration", { target: "bo" }), events);
    const amount = healAmount(unit(state, "ann"), ABILITIES.aqueous_regeneration);
    expect(unit(state, "bo").conditions.find((c) => c.kind === "regenerating")?.amount).toBe(amount);
    // Rolled afresh on the first heal's dice, every time it comes again.
    const dice = rangeFor(amount);
    for (let turn = 1; turn <= 3; turn++) {
      unit(state, "bo").hp = 1;
      const seen: ZoneEvent[] = [];
      state = nextTurn(state, seen);
      const tick = seen.find((e) => e.t === "heal" && e.target === "bo" && e.what === "aqueous_regeneration" && !!e.regen);
      expect(tick?.t === "heal" && tick.amount, `turn ${turn}`).toBeGreaterThanOrEqual(dice.min);
      expect(tick?.t === "heal" && tick.amount, `turn ${turn}`).toBeLessThanOrEqual(dice.max);
    }
  });

  it("Rejuvenate: heals now, and the same again at the start of the ally's next turn, then stops", () => {
    let { state } = party();
    unit(state, "ann").abilities = [...unit(state, "ann").abilities, "rejuvenate"];
    unit(state, "bo").hp = 1;
    const events: ZoneEvent[] = [];
    state = must(state, use("rejuvenate", { target: "bo" }), events);
    const first = events.find((e) => e.t === "heal" && e.target === "bo" && e.what === "rejuvenate");
    if (first?.t !== "heal" || !first.dice) throw new Error("no heal");
    // Its dice, grown by the Druid's stat and level.
    const made = healRangeFor(unit(state, "ann"), ABILITIES.rejuvenate);
    expect(first.dice).toMatchObject(made);
    expect(has(state, "bo", "rejuvenating")).toBe(true);
    const again = (evs: ZoneEvent[]) => evs.filter((e) => e.t === "heal" && e.target === "bo" && e.what === "rejuvenate" && e.actor === null);
    unit(state, "bo").hp = 1;
    const seen: ZoneEvent[] = [];
    state = nextTurn(state, seen);
    const second = again(seen);
    expect(second).toHaveLength(1);
    // The same heal: the same dice.
    expect(second[0].t === "heal" && second[0].dice).toMatchObject({ min: first.dice.min, max: first.dice.max, plus: first.dice.plus });
    unit(state, "bo").hp = 1;
    const after: ZoneEvent[] = [];
    state = nextTurn(state, after);
    expect(again(after)).toHaveLength(0);
    expect(has(state, "bo", "rejuvenating")).toBe(false);
  });

  it("Aqueous Regeneration: heals 2 more, now and each turn, for one standing in water", () => {
    const amounts = (wet: boolean) => {
      let { state } = party();
      if (wet) state = paint(state, "water", [at(4, 6)]);
      unit(state, "bo").hp = 1;
      const events: ZoneEvent[] = [];
      state = must(state, use("aqueous_regeneration", { target: "bo" }), events);
      unit(state, "bo").hp = 1;
      state = nextTurn(state, events);
      return events.filter((e) => e.t === "heal" && e.target === "bo").map((e) => (e.t === "heal" ? e.amount : 0));
    };
    const dry = amounts(false);
    const wet = amounts(true);
    expect(dry).toHaveLength(2);
    expect(wet).toEqual(dry.map((n) => n + AQUEOUS.water));
    expect(AQUEOUS.water).toBe(2);
  });

  it("Coral Armor: +2 Defence on the ally for 3 of their turns, in reach 3", () => {
    let { state } = party();
    const before = defenceOf(unit(state, "bo"));
    state = must(state, use("coral_armor", { target: "bo" }));
    expect(defenceOf(unit(state, "bo"))).toBe(before + 2);
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
    // Put on during bo's own (shared) turn: that turn does not count against it.
    for (let turn = 1; turn <= 3; turn++) state = nextTurn(state);
    expect(has(state, "bo", "coral_armor")).toBe(true);
    state = nextTurn(state);
    expect(has(state, "bo", "coral_armor")).toBe(false);
    expect(fails(party().state, use("coral_armor", { target: "cy" }))).toMatch(/Out of range/);
  });

  it("Coral Armor: an enemy that lands a blow up close is cut; one that shoots, or misses, is not", () => {
    let cut = 0;
    for (let seed = 1; seed <= 12; seed++) {
      let { state } = party();
      state = must(state, use("coral_armor", { target: "bo" }));
      const bandit = enemy(state, "bandit", at(4, 5));
      const archer = enemy(state, "archer", at(4, 9));
      const ctx: Ctx = { state, rng: makeRng(seed), events: [], effects: [] };
      enemyAct(ctx, bandit, enemyStrikes("bandit", 1)[0], unit(state, "bo"));
      enemyAct(ctx, archer, enemyStrikes("archer", 1).find((s) => s.range > 1)!, unit(state, "bo"));
      // A weak hit leaves nothing of what a blow sets off: no cut.
      const landed = (id: string) => ctx.events.some((e) => e.t === "hit" && e.actor === id && e.target === "bo" && !e.dice?.weak);
      const thorns = (id: string) => ctx.events.some((e) => e.t === "hit" && e.what === "coral_armor" && e.target === id);
      expect(thorns(bandit.id)).toBe(landed(bandit.id));
      expect(thorns(archer.id)).toBe(false);
      if (landed(bandit.id)) cut++;
    }
    expect(cut).toBeGreaterThan(0);
  });

  it("Revitalizing Splash: a heal over 4 hexes for your side, the fallen got up, enemies passed over, and water left", () => {
    let { state } = party();
    const foe = addFoe(state, at(7, 6));
    unit(state, "bo").pos = at(7, 5);
    Object.assign(unit(state, "bo"), { hp: 0, down: true });
    unit(state, foe).hp = 1;
    unit(state, "ann").hp = 1;
    const events: ZoneEvent[] = [];
    state = must(state, use("revitalizing_splash", { at: at(7, 5) }), events);
    const area = abilityArea(state, unit(state, "ann"), "revitalizing_splash", at(7, 5));
    expect(area).toHaveLength(4);
    for (const p of area) expect(state.surfaces[posKey(p)]?.kind).toBe("water");
    expect(unit(state, "bo").down).toBe(false);
    // Got up from 0 with the heal: 1d8+2 at the least, and the Druid's bonus on top.
    expect(unit(state, "bo").hp).toBeGreaterThanOrEqual(3);
    expect(events.some((e) => e.t === "heal" && e.target === foe)).toBe(false);
    expect(events.some((e) => e.t === "heal" && e.target === "ann")).toBe(false);
    expect(state.encounter!.budgets.ann.ap).toBeLessThanOrEqual(AP_TURN - ACTION_AP);
    expect(unit(state, "ann").cooldowns.revitalizing_splash).toBe(3);
  });

  it("Summon Sea Turtle: called to a hex in reach, it takes its turn with you, played by you, and bites", () => {
    let { state } = party();
    const foe = addFoe(state, at(8, 6));
    state = must(state, use("summon_sea_turtle", { at: at(7, 6) }));
    const [turtle] = turtleOf(state);
    expect(turtle).toMatchObject({ side: "hero", kind: "sea_turtle", controller: "ann", pos: at(7, 6) });
    // Hard to hurt for its armor.
    expect(defenceOf(turtle)).toBe(15);
    const enc = state.encounter!;
    expect(enc.order[enc.order.indexOf("ann") + 1]).toBe(turtle.id);
    expect(enc.acting).toContain(turtle.id);
    expect(enc.budgets[turtle.id]).toMatchObject({ ap: SUMMON_AP_TURN, move: 0, stride: 1 });
    // Ann's player plays it; nobody else does.
    expect(fails(state, { type: "use", by: "bo", unit: turtle.id, ability: "turtle_bite", target: foe })).toMatch(/not yours/);
    const events: ZoneEvent[] = [];
    state = must(state, { type: "use", by: "ann", unit: turtle.id, ability: "turtle_bite", target: foe }, events);
    expect(events.some((e) => e.t === "roll" && e.roll.id === turtle.id)).toBe(true);
    // Next round it is in the shared turn again.
    state = nextTurn(state);
    expect(state.encounter!.acting).toContain(turtle.id);
    expect(fails(state, { type: "common", by: "ann", unit: turtle.id, what: "flee" })).toMatch(/stays/);
  });

  it("Summon Sea Turtle: twice as far for its AP over water, and its bite the same in water or out", () => {
    let { state } = party();
    state = must(state, use("summon_sea_turtle", { at: at(7, 6) }));
    const turtle = turtleOf(state)[0];
    const from = turtle.pos;
    const ahead = { q: from.q + 1, r: from.r };
    const dry = stepCost(state, turtle, from, ahead).cost;
    const wet = stepCost(paint(structuredClone(state), "water", [ahead]), turtle, from, ahead).cost;
    expect(turtle.waterStep).toBe(SEA_TURTLE.move / (SEA_TURTLE.move + SEA_TURTLE.swim!));
    expect(wet).toBe(dry / 2);
    expect(effectOf(TACTICS.turtle_bite, "wading")).toBeUndefined();
  });

  it("Summon Sea Turtle: only in a fight, in reach, on open ground; a second sends the first away", () => {
    let { state } = party();
    expect(fails(state, use("summon_sea_turtle", { at: at(9, 6) }))).toMatch(/Out of range/);
    expect(fails(state, use("summon_sea_turtle", { at: at(4, 6) }))).toMatch(/nowhere/);
    state = must(state, use("summon_sea_turtle", { at: at(7, 6) }));
    const first = turtleOf(state)[0].id;
    for (let i = 0; i < 5; i++) state = nextTurn(state);
    const events: ZoneEvent[] = [];
    state = must(state, use("summon_sea_turtle", { at: at(6, 7) }), events);
    expect(turtleOf(state)).toHaveLength(1);
    expect(turtleOf(state)[0].id).not.toBe(first);
    expect(state.encounter!.order).not.toContain(first);
    expect(events.some((e) => e.t === "dismissed" && e.id === first)).toBe(true);
    // Out of a fight there is nothing to call it to.
    let calm = board();
    hero(calm, "ann", "druid", at(5, 6)).abilities = [...ALL];
    expect(fails(calm, use("summon_sea_turtle", { at: at(6, 6) }))).toMatch(/for a fight/);
  });

  it("Summon Sea Turtle: gone when it falls, and when the fight is over; it holds no lost fight off", () => {
    let { state } = party();
    state = must(state, use("summon_sea_turtle", { at: at(7, 6) }));
    let turtle = turtleOf(state)[0];
    // Falls.
    let fell = structuredClone(state);
    const ctx: Ctx = { state: fell, rng: makeRng(1), events: [], effects: [] };
    damage(ctx, turtleOf(fell)[0], 999, { actor: null, what: "test" });
    fell = must(fell, { type: "end_turn", by: "ann", unit: "ann" });
    expect(turtleOf(fell)).toHaveLength(0);
    expect(fell.encounter!.order).not.toContain(turtle.id);
    // The fight ends.
    const won = must(state, { type: "dev", by: "ann", dev: { op: "end_fight" } });
    expect(won.encounter).toBeNull();
    expect(turtleOf(won)).toHaveLength(0);
    // Every hero down, the turtle still standing: the fight is lost.
    turtle = turtleOf(state)[0];
    for (const id of ["ann", "bo", "cy"]) Object.assign(unit(state, id), { hp: 0, down: true });
    const lost: ZoneEvent[] = [];
    state = must(state, { type: "end_turn", by: "ann", unit: turtle.id }, lost);
    expect(lost.some((e) => e.t === "fight_end" && e.outcome === "defeat")).toBe(true);
    expect(turtleOf(state)).toHaveLength(0);
  });

  it("Summon Sea Snake: a little less HP than a turtle's, Defence 10, quicker; it stands beside a turtle, and a second snake sends the first away", () => {
    let { state } = party();
    state = must(state, use("summon_sea_turtle", { at: at(7, 6) }));
    state = nextTurn(state);
    state = must(state, use("summon_sea_snake", { at: at(6, 7) }));
    const [turtle] = turtleOf(state);
    const [snake] = snakeOf(state);
    expect(snake).toMatchObject({ side: "hero", kind: "sea_snake", controller: "ann", pos: at(6, 7), abilities: ["snake_bite"] });
    expect(defenceOf(snake)).toBe(10);
    expect(defenceOf(turtle)).toBe(15);
    // Each rounded down on its own: within a point or two.
    expect(Math.abs(snake.maxHp - turtle.maxHp * (SEA_SNAKE.hp / SEA_TURTLE.hp))).toBeLessThan(2);
    expect(SEA_SNAKE.move).toBeGreaterThan(SEA_TURTLE.move);
    expect(tacticOf("summon_sea_snake")).toMatchObject({ cost: 3, range: 3, cooldown: 4 });
    for (let i = 0; i < 4; i++) state = nextTurn(state);
    const first = snakeOf(state)[0].id;
    state = must(state, use("summon_sea_snake", { at: at(6, 5) }));
    expect(snakeOf(state)).toHaveLength(1);
    expect(snakeOf(state)[0].id).not.toBe(first);
    expect(turtleOf(state)).toHaveLength(1);
  });

  it("Summon Sea Snake: its bite asks the Druid's save DC, and a failed save leaves the target Poisoned", () => {
    let { state } = party();
    unit(state, "ann").extras = { save_dc: 3 };
    const foe = addFoe(state, at(8, 7), "bandit");
    state = must(state, use("summon_sea_snake", { at: at(7, 7) }));
    const [snake] = snakeOf(state);
    expect(saveDcOf(snake)).toBe(saveDcOf(unit(state, "ann")));
    expect(ABILITIES.snake_bite).toMatchObject({ damage: 5, saveOr: { effect: "poisoned" } });
    const bitten = untilHit(state, { type: "use", by: "ann", unit: snake.id, ability: "snake_bite", target: foe }, foe, failedSave);
    expect(has(bitten.state, foe, "poisoned")).toBe(true);
  });

  it("Summon Seagulls: two gulls that fly, HP grown with the Druid's Wisdom, Defence 14 and +2 to saves; calling again sends both away", () => {
    let { state } = party();
    const gullsOf = (s: ZoneState) => s.units.filter((u) => u.summon?.by === "ann" && u.kind === "seagull");
    state = must(state, use("summon_seagulls", { at: at(7, 6) }));
    const gulls = gullsOf(state);
    expect(gulls).toHaveLength(2);
    const druid = unit(state, "ann");
    for (const g of gulls) {
      expect(g).toMatchObject({ side: "hero", controller: "ann", abilities: ["gull_peck"], maxHp: Math.floor(SEAGULL.hp + Math.floor(SEAGULL.hp * 0.16 * statOf(druid, "wis") + 1e-9)) });
      expect(defenceOf(g)).toBe(14);
      expect(saveBonus(g, state)).toBe(2);
      expect(flies(g)).toBe(true);
      expect(statOf(g, "wis")).toBe(statOf(druid, "wis"));
    }
    expect(flies(druid)).toBe(false);
    expect(ABILITIES.gull_peck).toMatchObject({ damage: 7, stat: "wis" });
    expect(tacticOf("summon_seagulls")).toMatchObject({ cost: 3, range: 3, cooldown: 4 });
    for (let i = 0; i < 4; i++) state = nextTurn(state);
    const first = gullsOf(state).map((g) => g.id);
    state = must(state, use("summon_seagulls", { at: at(6, 5) }));
    expect(gullsOf(state)).toHaveLength(2);
    expect(gullsOf(state).some((g) => first.includes(g.id))).toBe(false);
  });

  it("Deluge: 3 hexes up to 5 off for 2 AP and a cooldown of 3, saved against by the enemy there, and left under water", () => {
    let { state } = party();
    // Two of the clump's three hexes (a clump turns toward the caster: it is not the hex beside it on the far side).
    const clump = abilityArea(state, unit(state, "ann"), "deluge", at(8, 6));
    const foes = [clump[0], clump[1]].map((p) => addFoe(state, p));
    const events: ZoneEvent[] = [];
    state = must(state, use("deluge", { at: at(8, 6) }), events);
    const area = abilityArea(state, unit(state, "ann"), "deluge", at(8, 6));
    expect(area).toHaveLength(3);
    for (const p of area) expect(state.surfaces[posKey(p)]?.kind).toBe("water");
    expect(events.some((e) => e.t === "roll" && e.roll.kind === "attack")).toBe(false);
    for (const id of foes) expect(events.filter((e) => e.t === "roll" && e.roll.kind === "save" && e.roll.id === id)).toHaveLength(1);
    expect(tacticOf("deluge")).toMatchObject({ cost: 2, range: 5, cooldown: 3 });
    expect(ABILITIES.deluge).toMatchObject({ damage: 5, stat: "wis" });
  });

  it("Deluge: an enemy that fails its save is Reeling 1", () => {
    const { state } = party();
    const foe = addFoe(state, at(8, 6), "bandit");
    const hit = untilHit(state, use("deluge", { at: at(8, 6) }), foe, failedSave);
    expect(unit(hit.state, foe).conditions.find((c) => c.kind === "reeling")).toMatchObject({ amount: 1 });
  });

  it("Sea Anemone: one hex for 3 rounds; your side on it has +2 to saves and heals as its turn starts there, not as it is set", () => {
    let { state } = party();
    unit(state, "bo").pos = at(7, 6);
    unit(state, "bo").hp = 3;
    const before = saveBonus(unit(state, "bo"), state);
    const cast: ZoneEvent[] = [];
    state = must(state, use("sea_anemone", { at: at(7, 6) }), cast);
    expect(state.weather).toHaveLength(1);
    expect(state.weather![0]).toMatchObject({ kind: "anemone", rounds: 3, side: "hero", hexes: [at(7, 6)] });
    expect(cast.some((e) => e.t === "heal" && e.target === "bo")).toBe(false);
    expect(saveBonus(unit(state, "bo"), state)).toBe(before + 2);
    expect(saveBonus(unit(state, "ann"), state)).toBe(saveBonus(unit(state, "cy"), state));
    expect(unit(state, "ann").cooldowns.sea_anemone).toBe(3);
    const turn: ZoneEvent[] = [];
    state = nextTurn(state, turn);
    expect(turn.some((e) => e.t === "heal" && e.target === "bo" && e.what === "sea_anemone")).toBe(true);
    for (let round = 2; round <= 4; round++) state = nextTurn(state);
    expect(state.weather).toHaveLength(0);
  });

  it("Sea Anemone: an enemy that ends its turn on it or beside it saves against its sting; one further off does not", () => {
    let { state } = party();
    const near = addFoe(state, at(8, 6), "bandit");
    const far = addFoe(state, at(10, 6), "bandit");
    state = must(state, use("sea_anemone", { at: at(7, 6) }));
    const turn: ZoneEvent[] = [];
    state = nextTurn(state, turn);
    const stung = (id: string) => turn.some((e) => (e.t === "hit" || e.t === "miss") && e.what === "sea_anemone" && e.target === id);
    expect(stung(near)).toBe(true);
    expect(stung(far)).toBe(false);
    expect(stung("ann")).toBe(false);
  });

  it("Water Elemental Form: an ally's own abilities put away for the form's, Defence 15, +3 to saves, and HP of its own grown by the Druid's Vitality", () => {
    let { state } = party();
    const own = [...unit(state, "bo").abilities];
    const saves = saveBonus(unit(state, "bo"), state);
    const hp = effectOf(tacticFor(unit(state, "ann"), "water_elemental_form"), "form")!.hp;
    expect(hp).toBeGreaterThanOrEqual(WATER_FORM.hp);
    state = must(state, use("water_elemental_form", { target: "bo" }));
    const bo = unit(state, "bo");
    expect(bo.abilities).toEqual(FORMS.water_elemental.abilities);
    expect(bo.formerAbilities).toEqual(own);
    expect(bo.conditions.find((c) => c.kind === "water_elemental")).toMatchObject({ rounds: WATER_FORM.rounds, amount: hp });
    expect(defenceOf(bo, state)).toBe(15);
    expect(saveBonus(bo, state)).toBe(saves + 3);
    expect(fails(state, boUses(own[0], { target: "ann" }))).toMatch(/do not have/);
    expect(unit(state, "ann").cooldowns.water_elemental_form).toBe(4);
    // Its turns run out: its own abilities are back.
    for (let i = 0; i < WATER_FORM.rounds + 1; i++) state = nextTurn(state);
    expect(has(state, "bo", "water_elemental")).toBe(false);
    expect(unit(state, "bo").abilities).toEqual(own);
    expect(unit(state, "bo").formerAbilities).toBeUndefined();
  });

  it("Water Elemental Form: blows take its HP first; one that spends it ends the form, and the rest comes off the ally's own", () => {
    let { state } = elemental();
    const bo = unit(state, "bo");
    const hp = bo.hp;
    const pool = bo.conditions.find((c) => c.kind === "water_elemental")!.amount!;
    const ctx: Ctx = { state, rng: makeRng(1), events: [], effects: [] };
    damage(ctx, bo, 5, { actor: null, what: "test" });
    expect(bo.hp).toBe(hp);
    expect(bo.conditions.find((c) => c.kind === "water_elemental")!.amount).toBe(pool - 5);
    damage(ctx, bo, pool, { actor: null, what: "test" });
    expect(has(state, "bo", "water_elemental")).toBe(false);
    expect(bo.hp).toBe(hp - 5);
    expect(bo.abilities).not.toContain("water_slam");
  });

  it("Water Elemental Form: the form's abilities grow with the Druid's Wisdom, not the wearer's", () => {
    let { state } = party();
    unit(state, "ann").stats = { ...unit(state, "ann").stats!, wis: 20 };
    unit(state, "bo").stats = { ...unit(state, "bo").stats!, wis: 1 };
    state = must(state, use("water_elemental_form", { target: "bo" }));
    const bo = unit(state, "bo");
    // Bo as he is, out of the form; and the same with the Druid's Wisdom.
    const plain: Unit = { ...bo, conditions: [] };
    const druidWise: Unit = { ...plain, stats: { ...bo.stats!, wis: 20 } };
    expect(damageRange(bo, ABILITIES.water_slam)).toEqual(damageRange(druidWise, ABILITIES.water_slam));
    expect(damageRange(bo, ABILITIES.water_slam)).not.toEqual(damageRange(plain, ABILITIES.water_slam));
    expect(saveDcOf(bo)).toBe(saveDcOf({ ...bo, conditions: [] }));
  });

  it("Water Elemental Form: the form's ends with the fight, and its own abilities are back", () => {
    let { state } = elemental();
    const won = must(state, { type: "dev", by: "ann", dev: { op: "end_fight" } });
    expect(has(won, "bo", "water_elemental")).toBe(false);
    expect(unit(won, "bo").abilities).not.toContain("water_slam");
  });

  it("Gush: a hit asks a save, a failure pushes a hex, a critical failure 2", () => {
    let { state } = elemental();
    unit(state, "bo").pos = at(6, 7);
    const foe = addFoe(state, at(9, 7), "bandit");
    const push = (want: (kept: number) => boolean) =>
      untilHit(state, boUses("gush", { target: foe }), foe, (ev) => ev.some((e) => e.t === "roll" && e.roll.kind === "save" && e.roll.id === foe && !e.roll.ok && want(e.roll.kept)));
    expect(unit(push((k) => k !== 1).state, foe).pos).toEqual(at(10, 7));
    expect(unit(push((k) => k === 1).state, foe).pos).toEqual(at(11, 7));
    expect(tacticOf("gush")).toMatchObject({ cost: 2, range: 5, cooldown: 1 });
  });

  it("Water Whip: 1 AP, a cone 3 long: those that fail are pushed a hex, 2 on a critical failure", () => {
    let { state } = elemental();
    unit(state, "bo").pos = at(6, 7);
    const foe = addFoe(state, at(7, 7), "bandit");
    const push = (want: (kept: number) => boolean) =>
      untilHit(state, boUses("water_whip", { at: at(7, 7) }), foe, (ev) => ev.some((e) => e.t === "roll" && e.roll.kind === "save" && e.roll.id === foe && !e.roll.ok && want(e.roll.kept)));
    expect(unit(push((k) => k !== 1).state, foe).pos).toEqual(at(8, 7));
    expect(unit(push((k) => k === 1).state, foe).pos).toEqual(at(9, 7));
    expect(tacticOf("water_whip")).toMatchObject({ cost: 1, shape: "cone", length: 3, cooldown: 2 });
  });

  it("Whirlpool and Water Slam: a burst 2 out that knocks those who fail Prone; a slam by hand", () => {
    let { state } = elemental();
    unit(state, "bo").pos = at(6, 7);
    const foe = addFoe(state, at(8, 7), "bandit");
    // Enough HP to stand through it, and be knocked down.
    Object.assign(unit(state, foe), { hp: 999, maxHp: 999 });
    const { state: after } = untilHit(state, boUses("whirlpool"), foe, failedSave);
    expect(has(after, foe, "prone")).toBe(true);
    expect(tacticOf("whirlpool")).toMatchObject({ cost: 3, shape: "burst", radius: 2, cooldown: 4 });
    expect(tacticOf("water_slam")).toMatchObject({ cost: 2, reach: "melee" });
    expect(tacticOf("water_slam").cooldown ?? 0).toBe(0);
    expect(ABILITIES.water_slam.damage).toBe(8);
  });
});
