import { effectOf } from "./spec";
import { describe, expect, it } from "vitest";
import { at, fails, has, inAFight, must, standEnemy as enemy, unit } from "../test/zoneBoard";
import { STARTING_STATS, hexDistance, hexNeighbors, posKey, type HexPos } from "@heylets/core";
import { ABILITIES } from "../content";
import { makeRng } from "../rng";
import { abilityArea, wayBetween } from "./aim";
import { walk } from "./combat";
import { addCondition, addShield, damage, shieldUnit, type Ctx } from "./engine";
import { attackContext } from "./unitstate";
import { unitAt } from "./geometry";
import { ACTION_AP, AP_TURN, AURAS, BONUS_AP, BOLSTER, tacticOf } from "./kit";
import { unitStrikes } from "./enemystats";
import { rangeAverage, rangeFor, statOf } from "./rules";
import { damageRange, tacticFor } from "./abilityscale";
import { litHexes } from "./light";
import { poolFor } from "../classabilities";
import type { SurfaceKind, Unit, ZoneEvent, ZoneState } from "./types";
import { IN_A_DIVING_HELM, board, hero, provoke, use, endShared, nextTurn } from "./testkit";

describe("the Paladin's class abilities", () => {
  /**
   * A Paladin (ann) and two crewmates in a fight with a dummy: bo two hexes from ann, cy three. Ann's turn.
   * `spare` is another hex beside ann, left empty.
   */
  function party() {
    let state = board();
    state.aiOff = true;
    const annAt = at(5, 6);
    const dummyAt = at(6, 6);
    const [spare] = hexNeighbors(annAt, state.map.grid).filter((p) => !sameHexes(p, dummyAt));
    const ann = hero(state, "ann", "paladin", annAt);
    ann.abilities = ["beacon_aura", "healing_aura", "branding_strike", "stoke_the_fire", "bolster", "show_the_way", "might_aura", "blinding_light"];
    hero(state, "bo", "rogue", at(3, 6));
    hero(state, "cy", "mage", at(2, 6));
    const dummy = enemy(state, "dummy", dummyAt);
    state = provoke(state);
    while (!state.encounter!.acting.includes("ann")) state = must(state, { type: "timeout" });
    // bo at the edge of an aura's reach, cy just past it.
    expect(hexDistance(unit(state, "ann").pos, unit(state, "bo").pos)).toBe(AURAS.range);
    expect(hexDistance(unit(state, "ann").pos, unit(state, "cy").pos)).toBe(AURAS.range + 1);
    expect(hexDistance(unit(state, "ann").pos, dummy.pos)).toBe(1);
    return { state, dummy: dummy.id, spare };
  }
  const sameHexes = (a: HexPos, b: HexPos) => a.q === b.q && a.r === b.r;
  const lasts = (state: ZoneState, kind: string) => unit(state, "ann").conditions.find((c) => c.kind === kind)?.rounds;

  it("are all in the Paladin's pool", () => {
    expect(poolFor("paladin").map((e) => e.id).sort()).toEqual(["beacon_aura", "healing_aura", "branding_strike", "stoke_the_fire", "bolster", "show_the_way", "might_aura", "blinding_light", "lead_the_charge", "lighthouse_beam"].sort());
  });

  it("Beacon Aura: a Bonus action that gives the Paladin and allies within 2 hexes +2 to hit, not anyone further off", () => {
    let { state, dummy } = party();
    const foe = () => unit(state, dummy);
    const before = (id: string, melee: boolean) => attackContext(state, unit(state, id), foe(), { melee });
    const was = { bo: before("bo", true), ann: before("ann", true), cy: before("cy", false), foe: attackContext(state, foe(), unit(state, "ann"), { melee: true }) };
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "beacon_aura" });
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
    const bo = attackContext(state, unit(state, "bo"), foe(), { melee: true });
    expect(bo.mods).toBe(was.bo.mods + AURAS.beaconHit);
    expect(bo.adv).toBe(was.bo.adv);
    expect(bo.notes.join()).toMatch(/\+2 an ally's Beacon/);
    const ann = attackContext(state, unit(state, "ann"), foe(), { melee: true });
    expect(ann.mods).toBe(was.ann.mods + AURAS.beaconHit);
    expect(ann.adv).toBe(was.ann.adv);
    expect(ann.notes.join()).toMatch(/\+2 your Beacon/);
    // Too far off for it.
    expect(attackContext(state, unit(state, "cy"), foe(), { melee: false }).mods).toBe(was.cy.mods);
    // Enemies beside the Paladin get nothing from it.
    const theirs = attackContext(state, foe(), unit(state, "ann"), { melee: true });
    expect([theirs.mods, theirs.adv]).toEqual([was.foe.mods, was.foe.adv]);
  });

  it("Beacon Aura: lights the dark around the Paladin while it lasts, and lasts 4 of the Paladin's turns after this one", () => {
    let { state } = party();
    state.options = { ...state.options, biome: "caves" };
    // In a Diving Helm, so only the Beacon lights the dark.
    unit(state, "ann").outfit = IN_A_DIVING_HELM;
    const near = hexNeighbors(unit(state, "ann").pos, state.map.grid)[0];
    expect(litHexes(state)!.has(posKey(near))).toBe(false);
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "beacon_aura" });
    expect(litHexes(state)!.has(posKey(near))).toBe(true);
    for (let turn = 1; turn <= 4; turn++) {
      state = nextTurn(state);
      expect(lasts(state, "beacon"), `turn ${turn}`).toBeGreaterThan(0);
    }
    state = endShared(state);
    expect(lasts(state, "beacon")).toBeUndefined();
    expect(litHexes(state)!.has(posKey(near))).toBe(false);
  });

  it("Healing Aura: heals the Paladin and allies within 2 hexes at the start of each of their next 4 turns", () => {
    let { state } = party();
    for (const id of ["ann", "bo", "cy"]) unit(state, id).hp = 1;
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "healing_aura" });
    expect(state.encounter!.budgets.ann.ap).toBeLessThanOrEqual(AP_TURN - BONUS_AP);
    // Nothing on the turn it is put up.
    expect(unit(state, "ann").hp).toBe(1);
    const events: ZoneEvent[] = [];
    for (let turn = 0; turn < 6; turn++) state = nextTurn(state, events);
    const healed = (id: string) => events.filter((e) => e.t === "heal" && e.what === "healing_aura" && e.target === id);
    expect(healed("ann")).toHaveLength(4);
    expect(healed("bo")).toHaveLength(4);
    expect(healed("cy")).toHaveLength(0);
    for (const e of healed("ann")) if (e.t === "heal") expect(e.amount).toBeGreaterThanOrEqual(rangeFor(AURAS.heal).min);
    expect(unit(state, "cy").hp).toBe(1);
  });

  it("Greater Auras: Beacon Aura and Healing Aura reach a hex further", () => {
    let { state, dummy } = party();
    unit(state, "ann").passives = ["greater_auras"];
    const was = attackContext(state, unit(state, "cy"), unit(state, dummy), { melee: false }).mods;
    for (const id of ["ann", "bo", "cy"]) unit(state, id).hp = 1;
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "beacon_aura" });
    expect(attackContext(state, unit(state, "cy"), unit(state, dummy), { melee: false }).mods).toBe(was + AURAS.beaconHit);
    state = endShared(state);
    while (!state.encounter!.acting.includes("ann")) state = must(state, { type: "timeout" });
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "healing_aura" });
    const events: ZoneEvent[] = [];
    for (let turn = 0; turn < 3; turn++) state = nextTurn(state, events);
    expect(events.some((e) => e.t === "heal" && e.what === "healing_aura" && e.target === "cy")).toBe(true);
  });

  it("Healing Aura: does not get a fallen ally up", () => {
    let { state } = party();
    Object.assign(unit(state, "bo"), { hp: 0, down: true });
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "healing_aura" });
    state = nextTurn(state);
    expect(unit(state, "bo").down).toBe(true);
  });

  it("Branding Strike: an Action blow that sets what it hits Burning, and needs a rest after", () => {
    let hits = 0;
    for (let seed = 1; seed <= 12; seed++) {
      let { state, dummy } = party();
      state.rng = seed;
      const events: ZoneEvent[] = [];
      state = must(state, { type: "use", by: "ann", unit: "ann", ability: "branding_strike", target: dummy }, events);
      // Landed in full: a weak hit sets nothing Burning.
      const hit = events.some((e) => e.t === "hit" && e.target === dummy && !e.dice?.weak);
      if (hit) hits++;
      expect(unit(state, dummy).conditions.some((c) => c.kind === "burning")).toBe(hit);
      expect(state.encounter!.budgets.ann.ap).toBeLessThanOrEqual(AP_TURN - ACTION_AP);
      expect(fails(nextTurn(state), { type: "use", by: "ann", unit: "ann", ability: "branding_strike", target: dummy })).toMatch(/not ready/);
    }
    expect(hits).toBeGreaterThan(0);
  });

  it("Branding Strike: hits harder than a Bash", () => {
    expect(ABILITIES.branding_strike.damage!).toBeGreaterThan(ABILITIES.bash.damage!);
  });

  it("Stoke the Fire: every enemy beside the Paladin braces for a weak hit, and those that fail are set Burning, nothing further off", () => {
    let burnt = 0;
    for (let seed = 1; seed <= 12; seed++) {
      let { state, dummy, spare } = party();
      const second = enemy(state, "dummy", spare).id;
      const far = enemy(state, "dummy", at(8, 6)).id;
      inAFight(state, second, far);
      expect(hexDistance(unit(state, "ann").pos, unit(state, second).pos)).toBe(1);
      state.rng = seed;
      const events: ZoneEvent[] = [];
      state = must(state, { type: "use", by: "ann", unit: "ann", ability: "stoke_the_fire" }, events);
      for (const id of [dummy, second]) {
        const save = events.find((e): e is Extract<ZoneEvent, { t: "roll" }> => e.t === "roll" && e.roll.kind === "save" && e.roll.id === id && e.roll.label === "Stoke the Fire");
        expect(save, `seed ${seed} ${id}`).toBeDefined();
        expect(events.some((e) => e.t === "hit" && e.target === id)).toBe(save!.roll.kept !== 20);
        const burning = unit(state, id).conditions.some((c) => c.kind === "burning");
        expect(burning, `seed ${seed} ${id}`).toBe(!save!.roll.ok);
        if (burning) burnt++;
      }
      expect(events.some((e) => (e.t === "roll" && (e.roll.target === far || e.roll.id === far)) || (e.t === "hit" && e.target === far))).toBe(false);
      expect(unit(state, far).conditions).toEqual([]);
    }
    expect(burnt).toBeGreaterThan(0);
  });

  const wardOf = (state: ZoneState, id: string) => unit(state, id).conditions.find((c) => c.kind === "bolstered")?.amount;

  it("Bolster: an Action that shields the Paladin and allies within 2 hexes, not anyone further off", () => {
    let { state } = party();
    const events: ZoneEvent[] = [];
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "bolster" }, events);
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - ACTION_AP });
    // 10, and 1 more for every 4 of her Vitality and Wisdom together.
    const size = effectOf(tacticFor(unit(state, "ann"), "bolster"), "shieldAllies")!.shield;
    expect(size).toBe(BOLSTER.shield + Math.floor((statOf(unit(state, "ann"), "vit") + statOf(unit(state, "ann"), "wis")) / 4));
    // The event says how big the shield is, for the bars to show it as the fight is played out.
    expect(events.filter((e) => e.t === "condition" && e.kind === "bolstered").map((e) => e.t === "condition" && [e.target, e.amount])).toEqual([["ann", size], ["bo", size]]);
    expect(wardOf(state, "ann")).toBe(size);
    expect(wardOf(state, "bo")).toBe(size);
    expect(wardOf(state, "cy")).toBeUndefined();
    expect(fails(nextTurn(state), { type: "use", by: "ann", unit: "ann", ability: "bolster" })).toMatch(/not ready/);
  });

  it("Bolster: the shield takes a blow's damage before HP, and is gone once spent", () => {
    let { state } = party();
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "bolster" });
    const events: ZoneEvent[] = [];
    const ctx: Ctx = { state: structuredClone(state), rng: makeRng(3), events, effects: [] };
    const bo = unit(ctx.state, "bo");
    const hp = bo.hp;
    const size = wardOf(ctx.state, "bo")!;
    expect(damage(ctx, bo, size - 3, { actor: null, what: "test" })).toBe(0);
    expect(bo.hp).toBe(hp);
    expect(wardOf(ctx.state, "bo")).toBe(3);
    expect(damage(ctx, bo, 5, { actor: null, what: "test" })).toBe(2);
    expect(bo.hp).toBe(hp - 2);
    expect(wardOf(ctx.state, "bo")).toBeUndefined();
    expect(events.filter((e) => e.t === "hit").map((e) => e.t === "hit" && [e.amount, e.blocked])).toEqual([[0, size - 3], [2, 3]]);
  });


  it("Bolster: the shield never wears off with turns, and is gone from everyone once the fight is over", () => {
    let { state } = party();
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "bolster" });
    const size = wardOf(state, "ann");
    for (let turn = 1; turn <= 8; turn++) {
      state = nextTurn(state);
      expect(wardOf(state, "ann"), `turn ${turn}`).toBe(size);
      expect(wardOf(state, "bo"), `turn ${turn}`).toBe(size);
    }
    state = must(state, { type: "dev", by: "ann", dev: { op: "end_fight" } });
    expect(state.encounter).toBeNull();
    expect(state.units.filter((u) => u.conditions.some((c) => c.kind === "bolstered")).map((u) => u.id)).toEqual([]);
  });

  it("Shields are only for those in a fight: none is given out of one, and one who gets away leaves theirs behind", () => {
    let { state, dummy } = party();
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "bolster" });
    expect(wardOf(state, "ann")).toBeGreaterThan(0);
    expect(wardOf(state, "bo")).toBeGreaterThan(0);
    // Ann flees (the dummy well off, so she can): her shield goes with her leaving; Bo, still in it, keeps his.
    unit(state, dummy).pos = at(10, 6);
    state = must(state, { type: "common", by: "ann", unit: "ann", what: "flee" });
    expect(state.encounter!.fled).toContain("ann");
    expect(wardOf(state, "ann")).toBeUndefined();
    expect(wardOf(state, "bo")).toBeGreaterThan(0);
    // Out of the fight, a shield given to her does nothing; to Bo, in it, it lands.
    const ctx: Ctx = { state: structuredClone(state), rng: makeRng(1), events: [], effects: [] };
    shieldUnit(ctx, unit(ctx.state, "ann"), 12);
    addShield(ctx, unit(ctx.state, "ann"), 5);
    expect(wardOf(ctx.state, "ann")).toBeUndefined();
    addShield(ctx, unit(ctx.state, "bo"), 5);
    expect(wardOf(ctx.state, "bo")).toBe(wardOf(state, "bo")! + 5);
  });

  it("Show the Way: lifts every harmful condition off an ally, and leaves the good ones", () => {
    let { state } = party();
    const bo = unit(state, "bo");
    bo.conditions = (["burning", "poisoned", "slowed", "exposed", "hasted"] as const).map((kind) => ({ kind, rounds: 3 }));
    const before = state.encounter!.budgets.ann.ap;
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "show_the_way", target: "bo" });
    expect(unit(state, "bo").conditions.map((c) => c.kind)).toEqual(["hasted"]);
    expect(state.encounter!.budgets.ann.ap).toBe(before - BONUS_AP);
  });

  it("Show the Way: heals the ally a little, less than a Mend", () => {
    let { state } = party();
    unit(state, "bo").hp = 1;
    const events: ZoneEvent[] = [];
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "show_the_way", target: "bo" }, events);
    expect(unit(state, "bo").hp).toBeGreaterThan(1);
    expect(events.some((e) => e.t === "heal" && e.target === "bo" && e.what === "show_the_way")).toBe(true);
    expect(ABILITIES.show_the_way.heal!).toBeLessThan(ABILITIES.mend.heal!);
  });

  it("Show the Way: clears the fire, poison, oil, ice and slime off the way you would walk, but not water, nor ground off it", () => {
    let { state } = party();
    const annPos = unit(state, "ann").pos;
    const boPos = unit(state, "bo").pos;
    // The straight way is barred (by what is left of a wall: nobody walks through it, anyone sees over it): the walk goes round.
    const between = at(4, 6);
    expect(hexDistance(annPos, between) + hexDistance(between, boPos)).toBe(hexDistance(annPos, boPos));
    // (A new array with a new tile in it: a state's tiles are shared from step to step, so one is never changed where it lies.)
    state.map.tiles = state.map.tiles.map((t) => (sameHexes(t, between) ? { ...t, prop: "wall_broken" } : t));
    const way = wayBetween(state, unit(state, "ann"), boPos);
    expect(way).toHaveLength(4);
    expect(way.some((p) => sameHexes(p, between))).toBe(false);
    expect(way[0]).toEqual(annPos);
    expect(way[3]).toEqual(boPos);
    const lay = (pos: HexPos, kind: SurfaceKind) => (state.surfaces[posKey(pos)] = { kind, rounds: 5, by: null });
    lay(way[0], "oil");
    lay(way[1], "fire");
    lay(way[2], "slime");
    lay(way[3], "ice");
    lay(between, "poison");
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "show_the_way", target: "bo" });
    for (const p of way) expect(state.surfaces[posKey(p)], posKey(p)).toBeUndefined();
    expect(state.surfaces[posKey(between)].kind).toBe("poison");
    // Water is no harm, and stays.
    ({ state } = party());
    lay(at(4, 6), "water");
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "show_the_way", target: "bo" });
    expect(state.surfaces[posKey(at(4, 6))].kind).toBe("water");
  });

  it("Show the Way: with no way on foot to the ally, clears the straight line instead", () => {
    let { state } = party();
    const annPos = unit(state, "ann").pos;
    const boPos = unit(state, "bo").pos;
    // Enemies all round bo (cy, who could be walked past, out of the way): there is no walking to them.
    unit(state, "cy").pos = at(1, 1);
    for (const p of hexNeighbors(boPos, state.map.grid)) if (!unitAt(state, p)) enemy(state, "dummy", p);
    const way = wayBetween(state, unit(state, "ann"), boPos);
    expect(way).toEqual([annPos, at(4, 6), boPos]);
    for (const p of way) state.surfaces[posKey(p)] = { kind: "fire", rounds: 5, by: null };
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "show_the_way", target: "bo" });
    for (const p of way) expect(state.surfaces[posKey(p)], posKey(p)).toBeUndefined();
  });

  it("Show the Way: takes the way over oil and slime, not round them", () => {
    const { state } = party();
    for (const p of [at(4, 6), ...hexNeighbors(at(4, 6), state.map.grid)]) state.surfaces[posKey(p)] = { kind: "slime", rounds: 5, by: null };
    expect(wayBetween(state, unit(state, "ann"), unit(state, "bo").pos)).toHaveLength(3);
  });

  it("Might Aura: a Bonus action that gives the Paladin and allies within 2 hexes 20% more Strength and Intelligence, not anyone further off", () => {
    let { state } = party();
    for (const id of ["ann", "bo", "cy"]) unit(state, id).stats = { ...unit(state, id).stats!, str: 21, int: 30 };
    const boShock = damageRange(unit(state, "bo"), ABILITIES.shock);
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "might_aura" });
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
    for (const id of ["ann", "bo"]) {
      expect(has(state, id, "mighty"), id).toBe(true);
      // 20% more, rounded down: 21 is 25, 30 is 36.
      expect([statOf(unit(state, id), "str"), statOf(unit(state, id), "int")], id).toEqual([25, 36]);
    }
    expect(has(state, "cy", "mighty")).toBe(false);
    expect(statOf(unit(state, "cy"), "str")).toBe(21);
    // What grows with Intelligence hits harder for it.
    expect(rangeAverage(damageRange(unit(state, "bo"), ABILITIES.shock))).toBeGreaterThan(rangeAverage(boShock));
  });

  it("Might Aura: follows the Paladin's reach as allies come and go, and ends with the aura", () => {
    let { state } = party();
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "might_aura" });
    // bo out of reach, cy into it: each as it stands after the next step.
    [unit(state, "bo").pos, unit(state, "cy").pos] = [at(1, 1), at(4, 6)];
    state = must(state, { type: "timeout" });
    expect(has(state, "bo", "mighty")).toBe(false);
    expect(has(state, "cy", "mighty")).toBe(true);
    for (let turn = 1; turn <= 4; turn++) {
      state = nextTurn(state);
      expect(lasts(state, "might"), `turn ${turn}`).toBeGreaterThan(0);
    }
    state = endShared(state);
    expect(lasts(state, "might")).toBeUndefined();
    expect(["ann", "cy"].filter((id) => has(state, id, "mighty"))).toEqual([]);
  });

  it("Might Aura: Greater Auras reaches a hex further with it, and a fallen Paladin's gives nothing", () => {
    let { state } = party();
    unit(state, "ann").passives = ["greater_auras"];
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "might_aura" });
    expect(has(state, "cy", "mighty")).toBe(true);
    Object.assign(unit(state, "ann"), { hp: 0, down: true });
    state = must(state, { type: "timeout" });
    expect(["bo", "cy"].filter((id) => has(state, id, "mighty"))).toEqual([]);
  });

  it("Blinding Light: a 3-hex cone that Blinds those who fail for 2 turns (Blinded 2 on a critical fail), a fifth to those who brace", () => {
    const seen = { weak: 0, full: 0, crit: 0 };
    for (let seed = 1; seed <= 60; seed++) {
      let { state, dummy } = party();
      state.rng = seed;
      const annPos = unit(state, "ann").pos;
      const area = abilityArea(state, unit(state, "ann"), "blinding_light", unit(state, dummy).pos);
      // 1 hex, then 2, then 3.
      expect(area.map((p) => hexDistance(annPos, p)).sort()).toEqual([1, 2, 2, 3, 3, 3]);
      const second = enemy(state, "dummy", area.find((p) => hexDistance(annPos, p) === 2)!).id;
      const third = enemy(state, "dummy", area.find((p) => hexDistance(annPos, p) === 3)!).id;
      const far = enemy(state, "dummy", at(9, 6)).id;
      expect(hexDistance(annPos, unit(state, far).pos)).toBe(4);
      inAFight(state, second, third, far);
      const events: ZoneEvent[] = [];
      state = must(state, { type: "use", by: "ann", unit: "ann", ability: "blinding_light", at: unit(state, dummy).pos }, events);
      expect(state.encounter!.budgets.ann.ap).toBeLessThanOrEqual(AP_TURN - 2);
      for (const id of [dummy, second, third]) {
        const hit = events.find((e) => (e.t === "hit" || e.t === "miss") && e.target === id && e.what === "blinding_light");
        expect(hit, `seed ${seed} ${id}`).toBeDefined();
        // Saved: a fifth of it, or (a natural 20) none.
        const how = hit!.t === "miss" ? "weak" : hit!.t === "hit" && hit!.crit ? "crit" : hit!.t === "hit" && hit!.dice?.weak ? "weak" : "full";
        seen[how]++;
        const blinded = unit(state, id).conditions.find((c) => c.kind === "blinded");
        if (how === "weak") expect(blinded, `seed ${seed}`).toBeUndefined();
        else expect(blinded, `seed ${seed}`).toMatchObject({ rounds: 2, amount: how === "crit" ? 2 : 1 });
      }
      expect(events.some((e) => e.t === "hit" && e.target === far)).toBe(false);
      expect(fails(nextTurn(state), { type: "use", by: "ann", unit: "ann", ability: "blinding_light", at: unit(state, dummy).pos })).toMatch(/not ready/);
    }
    expect(seen.weak).toBeGreaterThan(0);
    expect(seen.full).toBeGreaterThan(0);
    expect(seen.crit).toBeGreaterThan(0);
  });

  it("Blinding Light: grows seven parts with Strength to three with Wisdom", () => {
    const by = (str: number, wis: number) => rangeAverage(damageRange({ stats: { ...STARTING_STATS.paladin, str, wis }, level: 1 } as Unit, ABILITIES.blinding_light));
    expect(by(20, 0) - by(0, 0)).toBeCloseTo(by(0, 20 * (7 / 3)) - by(0, 0), 0);
    expect(by(10, 0)).toBeGreaterThan(by(0, 10));
  });

  it("Blinded: attacks with disadvantage, and its abilities past arm's length reach as many hexes less as its number, never under 1", () => {
    let { state } = party();
    const witch = enemy(state, "witch", at(8, 6));
    inAFight(state, witch.id);
    const reach = () => unitStrikes(state, unit(state, witch.id)).find((s) => s.id === "weakening_hex")!.range;
    const full = reach();
    expect(full).toBe(5);
    unit(state, witch.id).conditions.push({ kind: "blinded", rounds: 2, amount: 2 });
    expect(reach()).toBe(3);
    const roll = attackContext(state, unit(state, witch.id), unit(state, "ann"), { melee: false });
    expect(roll.adv).toBe(-1);
    expect(roll.notes.join()).toMatch(/Blinded/);
    unit(state, witch.id).conditions = [{ kind: "blinded", rounds: 2, amount: 9 }];
    expect(reach()).toBe(1);
    // A hero's: a spell reaches less, a blow by hand as it always does.
    const cy = unit(state, "cy");
    cy.conditions.push({ kind: "blinded", rounds: 2 });
    expect(tacticFor(cy, "shock").range).toBe(tacticOf("shock").range - 1);
    expect(tacticFor(cy, "bash").range).toBe(1);
  });

  it("Blinded again: the turns start over, and the stronger number stays", () => {
    const { state } = party();
    const ctx: Ctx = { state, rng: makeRng(1), events: [], effects: [] };
    const bo = unit(state, "bo");
    addCondition(ctx, bo, "blinded", 1, 2);
    addCondition(ctx, bo, "blinded", 2, 1);
    expect(bo.conditions.find((c) => c.kind === "blinded")).toMatchObject({ rounds: 2, amount: 2 });
  });
});
