import { effectOf } from "./spec";
import { describe, expect, it } from "vitest";
import { GRID, at, fails, has, must, standEnemy as enemy, unit } from "../test/zoneBoard";
import { hexDistance, hexNeighbors, posKey, type HexPos } from "@heylets/core";
import { ABILITIES } from "../content";
import { type Tile } from "../map";
import { makeRng } from "../rng";
import { walk } from "./combat";
import { addCondition, damage } from "./engine";
import { attackContext, syncAuras } from "./unitstate";
import { blast } from "./geometry";
import { THROW_RANGE, ACTION_AP, AP_MAX, AP_TURN, WEATHER, CONTRABAND, BONUS_AP } from "./kit";
import { landing, HERO_ROLLS } from "./rules";
import { tacticFor } from "./abilityscale";
import { stepZone } from "./zone";
import { poolFor } from "../classabilities";
import type { ZoneAction, ZoneEvent, ZoneState } from "./types";
import { board, hero, provoke, use, nextTurn } from "./testkit";

describe("the Rogue's class abilities", () => {
  const ALL = ["smugglers_route", "sneak", "pickpocket", "tactical_retreat", "contraband_firebomb", "contraband_poison", "contraband_healing", "bait_and_switch", "throwing_knife", "smoke_bomb"];
  /**
   * A Rogue (ann) with a crewmate (bo) beside her and another (cy) further off, in a fight with a dummy far down
   * row 6. Ann's turn. `edit` changes the board first.
   */
  function party(edit?: (tile: Tile) => void) {
    let state = board(edit);
    state.aiOff = true;
    const ann = hero(state, "ann", "rogue", at(5, 6));
    ann.abilities = [...ann.abilities, ...ALL];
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
    state.encounter!.init[e.id] = 0;
    return e.id;
  }
  const step = (state: ZoneState, action: ZoneAction) => {
    const s = stepZone(state, action);
    if (!s.ok) throw new Error(s.error);
    return s;
  };
  const rock = (...hexes: HexPos[]) => (t: Tile) => { if (hexes.some((p) => p.q === t.q && p.r === t.r)) t.biome = "rock"; };

  it("are all in the Rogue's pool", () => {
    expect(poolFor("rogue").map((e) => e.id).sort()).toEqual([...ALL].sort());
  });

  it("Throwing Knife: reaches exactly as far as you throw, for 2 AP and a cooldown of 1", () => {
    let { state } = party();
    const ann = unit(state, "ann");
    expect(tacticFor(ann, "throwing_knife").range).toBe(THROW_RANGE);
    // Far range adds to other shots, not to this: only what adds to a throw does.
    ann.traits = { ...ann.traits, far_range: 1 };
    expect(tacticFor(ann, "throwing_knife").range).toBe(THROW_RANGE);
    const far = addFoe(state, at(5 + THROW_RANGE + 1, 6));
    expect(fails(state, use("throwing_knife", { target: far }))).toMatch(/range/i);
    ann.extras = { ...ann.extras, throw_range: 1 };
    expect(tacticFor(ann, "throwing_knife").range).toBe(THROW_RANGE + 1);
    state = must(state, use("throwing_knife", { target: far }));
    expect(state.encounter!.budgets.ann.ap).toBe(AP_TURN - 2);
    expect(unit(state, "ann").cooldowns.throwing_knife).toBe(1);
  });

  it("Smoke Bomb: a blast of smoke as far as you throw, for 2 AP and a cooldown of 4, lasting 2 rounds", () => {
    let { state } = party();
    const ann = unit(state, "ann");
    expect(tacticFor(ann, "smoke_bomb")).toMatchObject({ cost: 2, range: THROW_RANGE, shape: "blast", radius: 1, cooldown: 4 });
    expect(fails(state, use("smoke_bomb", { at: at(5 + THROW_RANGE + 1, 6) }))).toMatch(/range/i);
    ann.extras = { ...ann.extras, throw_range: 1 };
    state = must(state, use("smoke_bomb", { at: at(5 + THROW_RANGE + 1, 6) }));
    expect(state.encounter!.budgets.ann.ap).toBe(AP_TURN - 2);
    expect(unit(state, "ann").cooldowns.smoke_bomb).toBe(4);
    expect(state.weather).toEqual([expect.objectContaining({ kind: "smoke", side: "hero" })]);
    expect(state.weather![0].hexes).toHaveLength(7);
    expect(WEATHER.smoke.rounds).toBe(2);
  });

  it("Smoke Bomb: your side in it is Obscured and the enemy in it Blinded, only while they stand in it", () => {
    let { state } = party();
    const foe = addFoe(state, at(6, 6));
    const far = addFoe(state, at(8, 8));
    // Blinded already, for longer: that one is its own and outlasts the smoke.
    addCondition({ state, rng: makeRng(1), events: [], effects: [] }, unit(state, far), "blinded", 5);
    state = must(state, use("smoke_bomb", { at: at(5, 6) }));
    expect([has(state, "ann", "obscured"), has(state, "bo", "obscured"), has(state, foe, "blinded"), has(state, foe, "obscured"), has(state, "cy", "obscured")]).toEqual([true, true, true, false, false]);
    const [a, f] = [unit(state, "ann"), unit(state, foe)];
    expect(f.conditions.find((x) => x.kind === "blinded")).toMatchObject({ kept: true });
    // Struck from in the smoke at one hidden in it: disadvantage twice over; striking out of it, advantage.
    expect(attackContext(state, f, a, { melee: true }).adv).toBe(-1);
    expect(attackContext(state, a, f, { melee: true }).adv).toBe(1);
    expect(attackContext(state, a, f, { melee: true }).advWhy).toContain("Obscured");
    // The smoke gone, so is what it kept on them; a Blinded of its own stays.
    state.weather = [];
    syncAuras(state);
    expect(["ann", "bo", foe].map((id) => unit(state, id).conditions.some((x) => x.kind === "obscured" || x.kind === "blinded"))).toEqual([false, false, false]);
    expect(has(state, far, "blinded")).toBe(true);
  });

  it("Throwing Knife: a hit leaves the target to save against one stack of Bleeding", () => {
    expect(ABILITIES.throwing_knife).toMatchObject({ damage: 6, stat: "dex", saveOr: { effect: "bleeding" } });
    expect(ABILITIES.throwing_knife.saveOr).not.toHaveProperty("stacks");
  });

  it("Bait and Switch: on an ally, the two of you trade places, for 2 AP and a cooldown of 3", () => {
    let { state } = party();
    const events: ZoneEvent[] = [];
    state = must(state, use("bait_and_switch", { target: "cy" }), events);
    expect(unit(state, "ann").pos).toEqual(at(2, 8));
    expect(unit(state, "cy").pos).toEqual(at(5, 6));
    expect(events.filter((e) => e.t === "blinked").map((e) => (e as { id: string }).id).sort()).toEqual(["ann", "cy"]);
    expect(state.encounter!.budgets.ann.ap).toBe(AP_TURN - 2);
    expect(unit(state, "ann").cooldowns.bait_and_switch).toBe(3);
  });

  it("Bait and Switch: on an enemy, you arrive on the open hex beside them nearest you, drawing no blow", () => {
    let { state } = party();
    addFoe(state, at(6, 6), "bandit");
    const foe = addFoe(state, at(10, 6));
    const far = hexDistance(at(5, 6), at(10, 6));
    const events: ZoneEvent[] = [];
    state = must(state, use("bait_and_switch", { target: foe }), events);
    const ann = unit(state, "ann");
    expect(hexDistance(ann.pos, at(10, 6))).toBe(1);
    expect(hexDistance(ann.pos, at(5, 6))).toBe(far - 1);
    expect(unit(state, foe).pos).toEqual(at(10, 6));
    expect(events.some((e) => e.t === "hit" || e.t === "miss")).toBe(false);
  });

  it("Bait and Switch: on an enemy, you always arrive out of harmful ground if a hex beside them is, however far round", () => {
    let { state } = party();
    const foe = addFoe(state, at(10, 6));
    const round = hexNeighbors(at(10, 6), GRID).sort((a, b) => hexDistance(at(5, 6), b) - hexDistance(at(5, 6), a));
    const safe = round[0];
    for (const p of round.slice(1)) state.surfaces[posKey(p)] = { kind: "fire", rounds: 5, by: null };
    state = must(state, use("bait_and_switch", { target: foe }));
    expect(unit(state, "ann").pos).toEqual(safe);
    // With every hex beside them burning, the nearest it is.
    let lit = party().state;
    const foe2 = addFoe(lit, at(10, 6));
    for (const p of round) lit.surfaces[posKey(p)] = { kind: "fire", rounds: 5, by: null };
    lit = must(lit, use("bait_and_switch", { target: foe2 }));
    expect(hexDistance(unit(lit, "ann").pos, at(5, 6))).toBe(hexDistance(at(5, 6), at(10, 6)) - 1);
  });

  it("Bait and Switch: 6 hexes at most, never yourself, and only where there is room", () => {
    const { state, dummy } = party();
    expect(fails(state, use("bait_and_switch", { target: dummy }))).toMatch(/range/i);
    expect(fails(state, use("bait_and_switch", { target: "ann" }))).toMatch(/ally or an enemy/);
    const beside = party().state;
    const near = addFoe(beside, at(6, 6));
    expect(fails(beside, use("bait_and_switch", { target: near }))).toMatch(/beside .* already/);
    // Ringed by its own: no room beside it.
    const boxed = party().state;
    const shut = addFoe(boxed, at(9, 6));
    for (const p of hexNeighbors(at(9, 6), GRID)) addFoe(boxed, p);
    expect(fails(boxed, use("bait_and_switch", { target: shut }))).toMatch(/nowhere to stand/);
  });

  it("Smuggler's Route: a Bonus action to a hex up to 3 off, through a wall, spending no movement", () => {
    let { state } = party(rock(at(6, 5), at(6, 6), at(6, 7)));
    const move = state.encounter!.budgets.ann.move;
    const events: ZoneEvent[] = [];
    state = must(state, use("smugglers_route", { at: at(8, 6) }), events);
    expect(unit(state, "ann").pos).toEqual(at(8, 6));
    expect(events.some((e) => e.t === "blinked" && e.id === "ann")).toBe(true);
    expect(state.encounter!.budgets.ann).toMatchObject({ move, ap: AP_TURN - BONUS_AP });
    expect(unit(state, "ann").cooldowns.smugglers_route).toBe(4);
    // Bo stayed: nobody was picked to come along.
    expect(unit(state, "bo").pos).toEqual(at(4, 6));
  });

  it("Smuggler's Route: not further than 3, nor onto rock or a hex with no room left on it", () => {
    let { state } = party(rock(at(7, 6)));
    expect(fails(state, use("smugglers_route", { at: at(9, 6) }))).toMatch(/Too far/);
    expect(fails(state, use("smugglers_route", { at: at(7, 6) }))).toMatch(/nowhere to stand/);
    // Two stand on Bo's hex: it is full.
    unit(state, "cy").pos = at(4, 6);
    expect(fails(state, use("smugglers_route", { at: at(4, 6) }))).toMatch(/nowhere to stand/);
    // With only Bo on it, there is room beside them.
    unit(state, "cy").pos = at(2, 8);
    state = must(state, use("smugglers_route", { at: at(4, 6) }));
    expect(unit(state, "ann").pos).toEqual(at(4, 6));
    expect(unit(state, "bo").pos).toEqual(at(4, 6));
  });

  it("Smuggler's Route: an ally beside you comes too, to the same side of where you land, or the nearest open hex", () => {
    let { state } = party();
    state = must(state, use("smugglers_route", { target: "bo", at: at(8, 6) }));
    expect(unit(state, "ann").pos).toEqual(at(8, 6));
    expect(unit(state, "bo").pos).toEqual(at(7, 6));
    // A friend on that side does not take it: there is room for Bo on their hex.
    let shared = party().state;
    unit(shared, "cy").pos = at(7, 6);
    shared = must(shared, use("smugglers_route", { target: "bo", at: at(8, 6) }));
    expect(unit(shared, "bo").pos).toEqual(at(7, 6));
    // An enemy there does, one being enough: Bo arrives on the nearest open hex beside where Ann lands.
    let again = party().state;
    const held = addFoe(again, at(7, 6));
    again = must(again, use("smugglers_route", { target: "bo", at: at(8, 6) }));
    expect(hexDistance(unit(again, "bo").pos, at(8, 6))).toBe(1);
    expect(hexDistance(unit(again, "bo").pos, at(7, 6))).toBe(1);
    expect(unit(again, held).pos).toEqual(at(7, 6));
    // And Ann herself cannot land on a hex an enemy holds.
    expect(fails(again, use("smugglers_route", { at: at(7, 6) }))).toMatch(/nowhere to stand/);
  });

  it("Smuggler's Route: the ally has to be beside you, and there has to be room for them", () => {
    const { state } = party();
    expect(fails(state, use("smugglers_route", { target: "cy", at: at(8, 6) }))).toMatch(/beside you/);
    const boxed = party(rock(...hexNeighbors(at(8, 6), GRID))).state;
    expect(fails(boxed, use("smugglers_route", { target: "bo", at: at(8, 6) }))).toMatch(/no room/);
    // Alone, the same hex is fine.
    expect(unit(must(boxed, use("smugglers_route", { at: at(8, 6) })), "ann").pos).toEqual(at(8, 6));
  });

  it("Smuggler's Route: leaving an enemy's side draws no blow", () => {
    let { state } = party();
    addFoe(state, at(6, 6), "bandit");
    const events: ZoneEvent[] = [];
    state = must(state, use("smugglers_route", { at: at(5, 9) }), events);
    expect(events.some((e) => e.t === "reaction")).toBe(false);
  });

  it("Sneak: you and every ally beside you go Unseen for 3 turns; one further off does not", () => {
    let { state } = party();
    state = must(state, use("sneak"));
    expect(has(state, "ann", "unseen")).toBe(true);
    expect(has(state, "bo", "unseen")).toBe(true);
    expect(has(state, "cy", "unseen")).toBe(false);
    expect(state.encounter!.budgets.ann.ap).toBeLessThanOrEqual(AP_TURN - ACTION_AP);
    // Through the 3 turns after the one it is used on (and every enemy turn between), and no further.
    for (let turn = 1; turn <= 4; turn++) {
      expect(has(state, "ann", "unseen"), `turn ${turn}`).toBe(true);
      state = nextTurn(state);
    }
    expect(has(state, "ann", "unseen")).toBe(false);
  });

  it("Sneak: an enemy will not attack the Unseen, nor strike at them as they walk off", () => {
    let { state } = party();
    const bandit = addFoe(state, at(6, 6), "bandit");
    state = must(state, use("sneak"));
    state.encounter!.budgets.ann.move = 20;
    const walked: ZoneEvent[] = [];
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(7, 4) }, walked);
    expect(walked.some((e) => e.t === "reaction")).toBe(false);
    // The bandit's turn: it has only cy to go for.
    state.aiOff = false;
    const turn: ZoneEvent[] = [];
    state = nextTurn(state, turn);
    const aimedAt = turn.filter((e) => e.t === "used" && e.id === bandit).map((e) => e.t === "used" && e.target);
    expect(aimedAt).not.toContain("ann");
    expect(aimedAt).not.toContain("bo");
  });

  it("Sneak: using an ability gives you away, with advantage on its roll to hit", () => {
    let { state, dummy } = party();
    state = must(state, use("sneak"));
    state = nextTurn(state);
    unit(state, dummy).pos = at(6, 6);
    const events: ZoneEvent[] = [];
    state = must(state, use("stab", { target: dummy }), events);
    const roll = events.find((e) => e.t === "roll" && e.roll.kind === "attack");
    expect(roll?.t === "roll" && roll.roll.adv).toBe(1);
    expect(has(state, "ann", "unseen")).toBe(false);
    expect(events.some((e) => e.t === "seen" && e.id === "ann")).toBe(true);
    // Bo, who did nothing, is still Unseen.
    expect(has(state, "bo", "unseen")).toBe(true);
  });

  it("Sneak: nobody out of a fight notices the Unseen walking by", () => {
    let state = board();
    const ann = hero(state, "ann", "rogue", at(2, 6));
    ann.conditions.push({ kind: "unseen", rounds: 3 });
    enemy(state, "bandit", at(8, 6));
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(6, 6) });
    expect(state.encounter).toBeNull();
  });

  it("Pickpocket: a Bonus action blow that, landing, pays about an enemy's gold, once an enemy", () => {
    // A light cut: 3.5 before it grows.
    expect(ABILITIES.pickpocket.damage).toBe(3.5);
    let paid = 0;
    let missed = 0;
    for (let seed = 1; seed <= 12; seed++) {
      let { state, dummy } = party();
      state.rng = seed;
      unit(state, "ann").level = 3;
      unit(state, dummy).pos = at(6, 6);
      const first = step(state, use("pickpocket", { target: dummy }));
      expect(first.state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
      // Landed in full: a weak hit picks no pocket.
      const hit = first.events.some((e) => e.t === "hit" && e.target === dummy && !e.dice?.weak);
      const gold = first.effects.filter((e) => e.type === "grant").map((e) => e.gold);
      // About an enemy's gold, grown by her Dexterity and Agility.
      expect(gold).toEqual(hit ? [effectOf(tacticFor(unit(state, "ann"), "pickpocket"), "steal")!.gold] : []);
      if (!hit) {
        missed += 1;
        continue;
      }
      paid += 1;
      expect(unit(first.state, dummy).picked).toBe(true);
      // Its pockets are empty now: the next one, even landing, pays nothing.
      state = first.state;
      state.encounter!.budgets.ann.ap = AP_MAX;
      delete unit(state, "ann").cooldowns.pickpocket;
      expect(step(state, use("pickpocket", { target: dummy })).effects).toEqual([]);
    }
    expect(paid).toBeGreaterThan(0);
    expect(missed).toBeGreaterThan(0);
  });

  it("Pickpocket: Unseen, it is no blow, just the gold, and you stay Unseen", () => {
    let { state, dummy } = party();
    state = must(state, use("sneak"));
    state = nextTurn(state);
    unit(state, dummy).pos = at(6, 6);
    const hp = unit(state, dummy).hp;
    const s = step(state, use("pickpocket", { target: dummy }));
    expect(s.events.some((e) => e.t === "roll")).toBe(false);
    expect(unit(s.state, dummy).hp).toBe(hp);
    expect(s.effects).toEqual([{ type: "grant", heroId: "ann", xp: 0, resources: {}, gold: effectOf(tacticFor(unit(state, "ann"), "pickpocket"), "steal")!.gold }]);
    expect(has(s.state, "ann", "unseen")).toBe(true);
  });

  it("Tactical Retreat: a heavy blow, then away to a hex up to 4 off if one is picked, hit or miss", () => {
    for (let seed = 1; seed <= 4; seed++) {
      let { state, dummy } = party(rock(at(6, 5), at(5, 5)));
      state.rng = seed;
      unit(state, dummy).pos = at(6, 6);
      const events: ZoneEvent[] = [];
      state = must(state, use("tactical_retreat", { target: dummy, at: at(5, 3) }), events);
      expect(events.filter((e) => e.t === "roll" && e.roll.kind === "attack")).toHaveLength(1);
      expect(unit(state, "ann").pos).toEqual(at(5, 3));
      expect(state.encounter!.budgets.ann.ap).toBeLessThanOrEqual(AP_TURN - ACTION_AP);
    }
    // No hex picked: the blow alone.
    let { state, dummy } = party();
    unit(state, dummy).pos = at(6, 6);
    state = must(state, use("tactical_retreat", { target: dummy }));
    expect(unit(state, "ann").pos).toEqual(at(5, 6));
    // A hex further off than that is refused.
    const far = party();
    unit(far.state, far.dummy).pos = at(6, 6);
    expect(fails(far.state, use("tactical_retreat", { target: far.dummy, at: at(10, 6) }))).toBe("Too far.");
  });

  it("Tactical Retreat: hits harder than a Stab", () => {
    expect(ABILITIES.tactical_retreat.damage!).toBeGreaterThan(ABILITIES.stab.damage!);
  });

  it("Contraband: an ally gets one fire bomb, thrown before any of their own, gone after 3 turns; the user none", () => {
    let { state } = party();
    unit(state, "ann").items.fire = 0;
    state = must(state, use("contraband_firebomb", { target: "bo" }));
    expect(state.encounter!.budgets.ann.ap).toBeLessThanOrEqual(AP_TURN - BONUS_AP);
    expect(has(state, "ann", "smuggled_fire")).toBe(false);
    expect(unit(state, "bo").conditions.find((c) => c.kind === "smuggled_fire")?.amount).toBe(CONTRABAND.count);
    // Bo's bomb is Ann's: it carries her stats, her save DC and her crits, to be thrown with them, whatever his are.
    expect(unit(state, "bo").conditions.find((c) => c.kind === "smuggled_fire")?.carried).toEqual({ ...unit(state, "ann").stats, dc: HERO_ROLLS.saveDc + (unit(state, "ann").extras?.save_dc ?? 0), crit: unit(state, "ann").extras?.crit ?? 0 });
    // Ann has none of her own, and none smuggled.
    state.encounter!.budgets.ann.ap = AP_MAX;
    expect(fails(state, { type: "throw", by: "ann", unit: "ann", item: "fire", at: at(10, 6) })).toMatch(/no fire bomb/i);
    // Bo's own bomb is still in his pack after throwing the smuggled one.
    state = must(state, { type: "throw", by: "bo", unit: "bo", item: "fire", at: at(9, 7) });
    expect(unit(state, "bo").items.fire).toBe(1);
    expect(has(state, "bo", "smuggled_fire")).toBe(false);
    // Not thrown, it is gone after the 3 turns that follow.
    let later = party().state;
    later = must(later, use("contraband_firebomb", { target: "ann" }));
    for (let turn = 1; turn <= 3; turn++) later = nextTurn(later);
    expect(has(later, "ann", "smuggled_fire")).toBe(true);
    later = nextTurn(later);
    expect(has(later, "ann", "smuggled_fire")).toBe(false);
  });

  it("Contraband: whoever uses it owes its price, not who it goes to; a stand-in owes nothing", () => {
    const { state } = party();
    const gold = tacticFor(unit(state, "ann"), "contraband_firebomb").price!.gold;
    const s = step(state, use("contraband_firebomb", { target: "bo" }));
    expect(s.owed).toEqual({ heroId: "ann", gold });
    expect(s.events).toContainEqual({ t: "paid", id: "ann", gold });
    unit(state, "ann").controller = "ann";
    expect(step(state, use("contraband_firebomb", { target: "bo" })).owed).toBeUndefined();
  });

  it("Contraband: used on yourself, the one bomb is yours", () => {
    let { state } = party();
    unit(state, "ann").items.fire = 0;
    state = must(state, use("contraband_firebomb"));
    expect(has(state, "bo", "smuggled_fire")).toBe(false);
    // Contraband takes 1 AP: plenty left to throw it.
    state.encounter!.budgets.ann.ap = AP_MAX;
    state = must(state, { type: "throw", by: "ann", unit: "ann", item: "fire", at: at(10, 6) });
    expect(has(state, "ann", "smuggled_fire")).toBe(false);
    state.encounter!.budgets.ann.ap = AP_MAX;
    expect(fails(state, { type: "throw", by: "ann", unit: "ann", item: "fire", at: at(10, 6) })).toMatch(/no fire bomb/i);
  });

  it("Contraband: Poison Flask: an ally gets a poison flask, thrown before their own, poison left with the Rogue's numbers", () => {
    let { state } = party();
    state = must(state, use("contraband_poison", { target: "bo" }));
    expect(unit(state, "bo").conditions.find((c) => c.kind === "smuggled_poison")?.amount).toBe(CONTRABAND.count);
    expect(unit(state, "bo").conditions.find((c) => c.kind === "smuggled_poison")?.carried).toMatchObject(unit(state, "ann").stats!);
    const own = unit(state, "bo").items.poison ?? 0;
    state = must(state, { type: "throw", by: "bo", unit: "bo", item: "poison", at: at(9, 7) });
    expect(unit(state, "bo").items.poison ?? 0).toBe(own);
    expect(has(state, "bo", "smuggled_poison")).toBe(false);
    expect(state.surfaces[posKey(at(9, 7))]?.kind).toBe("poison");
  });

  it("Contraband: Healing Potion: one smuggled in can be drunk with none of your own, and is gone once it is", () => {
    let { state } = party();
    unit(state, "ann").items.healing = 0;
    state = must(state, use("contraband_healing"));
    expect(has(state, "ann", "smuggled_healing")).toBe(true);
    unit(state, "ann").hp = 1;
    state.encounter!.budgets.ann.ap = AP_MAX;
    state = must(state, { type: "drink", by: "ann", unit: "ann", item: "healing" });
    expect(unit(state, "ann").hp).toBeGreaterThan(1);
    expect(has(state, "ann", "smuggled_healing")).toBe(false);
    expect(unit(state, "ann").items.healing).toBe(0);
    state.encounter!.budgets.ann.ap = AP_MAX;
    expect(fails(state, { type: "drink", by: "ann", unit: "ann", item: "healing" })).toMatch(/no healing potion/i);
  });

  it("Contraband: each is priced as the apothecary prices its thing, against the fire bomb", () => {
    const rogue = party().state;
    const price = (id: string) => tacticFor(unit(rogue, "ann"), id).price!.gold;
    expect(price("contraband_poison")).toBeLessThan(price("contraband_healing"));
    expect(price("contraband_healing")).toBeLessThan(price("contraband_firebomb"));
  });

  it("throwing gives the Unseen away too", () => {
    let { state } = party();
    state = must(state, use("sneak"));
    state = nextTurn(state);
    state = must(state, { type: "throw", by: "ann", unit: "ann", item: "fire", at: at(10, 6) });
    expect(has(state, "ann", "unseen")).toBe(false);
  });
});
