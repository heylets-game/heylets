import { effectOf } from "./spec";
import { describe, expect, it } from "vitest";
import { GRID, at, fails, has, must, standEnemy as enemy, unit } from "../test/zoneBoard";
import { hexDistance, hexNeighbors, type HexPos } from "@heylets/core";
import { EFFECT_TICK } from "../content";
import { makeRng } from "../rng";
import { checkCommon } from "./aim";
import { addCondition, damage, type Ctx } from "./engine";
import { attackContext, defenceOf } from "./unitstate";
import { shantyOf, shantyRadius, songHeal, songsOn } from "./song";
import { sameHex } from "./geometry";
import { ACTION_AP, AP_MAX, AP_TURN, SHANTY, BONUS_AP } from "./kit";
import { rangeFor, heroMove } from "./rules";
import { tacticFor } from "./abilityscale";
import { poolFor } from "../classabilities";
import type { Unit, ZoneAction, ZoneEvent, ZoneState } from "./types";
import { board, hero, provoke, use, nextTurn, untilHit, failedSave } from "./testkit";

describe("the Bard's shanties", () => {
  const ALL = ["lively_shanty", "dour_shanty", "windgod_shanty", "chorus", "lead_by_example", "revitalizing_shanty", "tomfoolery", "go_for_it", "imbue_vigor", "wave_of_mutilation"];
  /**
   * A Bard (ann) with a crewmate beside her (bo) and another 4 hexes off (cy), in a fight with a dummy far down row 6.
   * The three heroes share one turn, and it is theirs.
   */
  function party() {
    let state = board();
    state.aiOff = true;
    hero(state, "ann", "bard", at(5, 6)).abilities = [...ALL];
    hero(state, "bo", "paladin", at(4, 6));
    hero(state, "cy", "mage", at(2, 8));
    const dummy = enemy(state, "dummy", at(13, 6));
    state = provoke(state);
    const enc = state.encounter!;
    enc.order = ["ann", "bo", "cy", dummy.id];
    Object.assign(enc.init, { ann: 20, bo: 19, cy: 18, [dummy.id]: 1 });
    while (!["ann", "bo", "cy"].every((id) => state.encounter!.acting.includes(id))) state = must(state, { type: "timeout" });
    return { state, dummy: dummy.id };
  }
  const sing = (kind: string): ZoneAction => ({ type: "use", by: "ann", unit: "ann", ability: kind });
  const join = (who: string, bard = "ann"): ZoneAction => ({ type: "common", by: who, unit: who, what: "join", target: bard });
  const song = (state: ZoneState) => shantyOf(unit(state, "ann"))!;
  const hitMods = (state: ZoneState, id: string, dummy: string) => attackContext(state, unit(state, id), unit(state, dummy), { melee: false }).mods;

  it("are all in the Bard's pool", () => {
    expect(poolFor("bard").map((e) => e.id).sort()).toEqual([...ALL].sort());
  });

  it("a shanty is a Bonus action, sung for 4 turns, 4 to wait; one at a time, the new one replacing the old", () => {
    let { state } = party();
    state = must(state, sing("lively_shanty"));
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
    expect(song(state)).toMatchObject({ kind: "lively_shanty", rounds: 4, joined: [] });
    expect(unit(state, "ann").cooldowns.lively_shanty).toBe(5);
    state = nextTurn(state);
    state = must(state, sing("dour_shanty"));
    expect(has(state, "ann", "lively_shanty")).toBe(false);
    expect(song(state).kind).toBe("dour_shanty");
    // Sung through 4 more of the Bard's turns (the one it was struck up in does not count), then gone.
    for (let turn = 1; turn <= 4; turn++) state = nextTurn(state);
    expect(has(state, "ann", "dour_shanty")).toBe(true);
    state = nextTurn(state);
    expect(has(state, "ann", "dour_shanty")).toBe(false);
  });

  it("Lively Shanty: +2 to hit and more damage for the Bard and allies within 2, not one further off", () => {
    let { state, dummy } = party();
    const before = { ann: hitMods(state, "ann", dummy), bo: hitMods(state, "bo", dummy), cy: hitMods(state, "cy", dummy) };
    // Its +2, and what the Bard grows it by (carried on the song).
    const lift = SHANTY.lively.hit + (effectOf(tacticFor(unit(state, "ann"), "lively_shanty"), "shanty")?.song?.hit ?? 0);
    state = must(state, sing("lively_shanty"));
    expect(hitMods(state, "ann", dummy)).toBe(before.ann + lift);
    expect(hitMods(state, "bo", dummy)).toBe(before.bo + lift);
    expect(hitMods(state, "cy", dummy)).toBe(before.cy);
    expect(songsOn(state, unit(state, "bo"))).toHaveLength(1);
  });

  it("a creature called into the fight can join a shanty, once, for its own lift alone: no wider, and no more for anyone else", () => {
    let { state, dummy } = party();
    state = must(state, sing("lively_shanty"));
    // A sea turtle of Bo's, beside the Bard, taking its turn with Bo's.
    const turtle: Unit = { ...structuredClone(unit(state, "bo")), id: "s9", kind: "sea_turtle", pos: at(5, 7), summon: { by: "bo" }, controller: "bo", abilities: ["turtle_bite"], conditions: [] };
    state.units.push(turtle);
    const enc = state.encounter!;
    enc.order.splice(enc.order.indexOf("bo") + 1, 0, turtle.id);
    enc.init[turtle.id] = enc.init.bo;
    enc.acting.push(turtle.id);
    enc.budgets[turtle.id] = { ap: AP_TURN, move: 0, stride: 1, disengaged: false };
    const before = { radius: shantyRadius(song(state)), bo: hitMods(state, "bo", dummy) };
    const joinTurtle: ZoneAction = { type: "common", by: "bo", unit: turtle.id, what: "join", target: "ann" };
    state = must(state, joinTurtle);
    expect(has(state, turtle.id, "inspired")).toBe(true);
    expect(song(state)).toMatchObject({ joined: [], joinedOwn: [turtle.id], surge: 0 });
    expect(shantyRadius(song(state))).toBe(before.radius);
    expect(hitMods(state, "bo", dummy)).toBe(before.bo);
    expect(fails(state, joinTurtle)).toMatch(/no shanty here you have not joined/);
    // An ally joining still widens it and lifts everyone.
    state = must(state, join("bo"));
    expect(shantyRadius(song(state))).toBe(before.radius + 1);
  });

  it("Lively Shanty: joining is a Bonus action, once: a hex wider, advantage on your next attack, and +1 more to hit for all until the Bard's next turn", () => {
    let { state, dummy } = party();
    state = must(state, sing("lively_shanty"));
    state = must(state, join("bo"));
    expect(state.encounter!.budgets.bo.ap).toBeLessThanOrEqual(AP_TURN - BONUS_AP);
    expect(song(state).joined).toEqual(["bo"]);
    expect(shantyRadius(song(state))).toBe(3);
    expect(has(state, "bo", "inspired")).toBe(true);
    expect(attackContext(state, unit(state, "bo"), unit(state, dummy), { melee: false }).adv).toBe(1);
    const mods = hitMods(state, "ann", dummy);
    // Never twice, and never your own.
    expect(fails(nextTurn(state), join("bo"))).toMatch(/not joined/);
    expect(fails(state, join("ann"))).toMatch(/not joined|own/);
    // The extra +1 is gone once the Bard's turn comes round.
    state = nextTurn(state);
    expect(hitMods(state, "ann", dummy)).toBe(mods - 1);
  });

  it("Lively Shanty: the advantage from joining is spent on the next roll to hit", () => {
    let { state, dummy } = party();
    state = must(state, sing("lively_shanty"));
    state = must(state, join("bo"));
    unit(state, "bo").pos = at(12, 6);
    state = must(state, { type: "use", by: "bo", unit: "bo", ability: "bash", target: dummy });
    expect(has(state, "bo", "inspired")).toBe(false);
  });

  it("Dour Shanty: +2 Defence within reach; joining Guards you and adds +1 for everyone in it until the Bard's next turn", () => {
    let { state } = party();
    const before = { ann: defenceOf(unit(state, "ann"), state), bo: defenceOf(unit(state, "bo"), state), cy: defenceOf(unit(state, "cy"), state) };
    // Its +2, and what the Bard grows it by (carried on the song).
    const lift = SHANTY.dour.defence + (effectOf(tacticFor(unit(state, "ann"), "dour_shanty"), "shanty")?.song?.defence ?? 0);
    state = must(state, sing("dour_shanty"));
    expect(defenceOf(unit(state, "bo"), state)).toBe(before.bo + lift);
    expect(defenceOf(unit(state, "cy"), state)).toBe(before.cy);
    state = must(state, join("bo"));
    expect(has(state, "bo", "guarded")).toBe(true);
    expect(defenceOf(unit(state, "ann"), state)).toBe(before.ann + lift + 1);
    expect(defenceOf(unit(state, "bo"), state)).toBe(before.bo + lift + 1);
    state = nextTurn(state);
    expect(defenceOf(unit(state, "bo"), state)).toBe(before.bo + lift);
    // The hex it widened by stays.
    expect(shantyRadius(song(state))).toBe(3);
  });

  it("a shanty widens a hex for each who joins, reaching those it did not", () => {
    let { state } = party();
    state = must(state, sing("dour_shanty"));
    // cy is 4 off: out of reach, and so cannot join yet.
    expect(fails(state, join("cy"))).toMatch(/no shanty/);
    hero(state, "di", "paladin", at(6, 6));
    state.encounter!.order.splice(3, 0, "di");
    state.encounter!.acting.push("di");
    state.encounter!.budgets.di = { ...state.encounter!.budgets.bo };
    state = must(state, join("bo"));
    expect(songsOn(state, unit(state, "cy"))).toHaveLength(0);
    state = must(state, join("di"));
    expect(songsOn(state, unit(state, "cy"))).toHaveLength(1);
    state = must(state, join("cy"));
    expect(song(state).joined).toEqual(["bo", "di", "cy"]);
  });

  it("Wind-god's Shanty: 1 more movement for each AP at once and every turn after, and no Slowing", () => {
    let { state } = party();
    unit(state, "bo").conditions.push({ kind: "slowed", rounds: 3 });
    const stride = state.encounter!.budgets.bo.stride;
    const base = heroMove(unit(state, "bo").stats!);
    state = must(state, sing("windgod_shanty"));
    expect(state.encounter!.budgets.bo.stride).toBe(stride + 1);
    expect(has(state, "bo", "slowed")).toBe(false);
    // Struck up again on a later turn, nothing more is owed for the turn the movement was already given in.
    state = nextTurn(state);
    expect(state.encounter!.budgets.bo.stride).toBe(base + 1);
    const ctx: Ctx = { state, rng: makeRng(1), events: [], effects: [] };
    addCondition(ctx, unit(state, "bo"), "slowed", 2);
    expect(has(state, "bo", "slowed")).toBe(false);
    // Out of its reach, Slowing takes as ever.
    addCondition(ctx, unit(state, "cy"), "slowed", 2);
    expect(has(state, "cy", "slowed")).toBe(true);
  });

  it("Wind-god's Shanty: joining Disengages you, and gives 1 more movement for each AP to everyone in it, that turn only", () => {
    let { state } = party();
    state = must(state, sing("windgod_shanty"));
    const { ann, bo } = state.encounter!.budgets;
    const [annStride, boStride] = [ann.stride, bo.stride];
    state = must(state, join("bo"));
    expect(state.encounter!.budgets.bo.disengaged).toBe(true);
    expect(state.encounter!.budgets.ann.disengaged).toBe(false);
    // That was bo's one Disengage this fight.
    expect(state.encounter!.disengaged).toEqual(["bo"]);
    expect(checkCommon(state, unit(state, "bo"), "disengage", {}, state.encounter!.budgets.bo)).toMatch(/already disengaged/);
    expect(state.encounter!.budgets.bo.stride).toBe(boStride + 1);
    expect(state.encounter!.budgets.ann.stride).toBe(annStride + 1);
    // The join's lift lasts until the Bard's turn comes round: everyone who starts their turn with the Bard still has it (5a523a02).
    state = nextTurn(state);
    expect(state.encounter!.budgets.bo.stride).toBe(heroMove(unit(state, "bo").stats!) + 2);
    state = nextTurn(state);
    expect(state.encounter!.budgets.bo.stride).toBe(heroMove(unit(state, "bo").stats!) + 1);
  });

  function addFoe(state: ZoneState, pos: HexPos): string {
    const e = enemy(state, "dummy", pos);
    e.hp = e.maxHp = 999;
    state.encounter!.order.push(e.id);
    state.encounter!.init[e.id] = 0;
    return e.id;
  }

  it("Chorus: 7 hexes that strike and Slow only the enemy, harder for each ally in it by a share of its base", () => {
    const strike = (allyIn: boolean, seed: number) => {
      let { state } = party();
      const foe = addFoe(state, at(8, 6));
      addFoe(state, at(9, 6));
      if (allyIn) unit(state, "bo").pos = at(7, 6);
      state.rng = seed;
      const events: ZoneEvent[] = [];
      state = must(state, { type: "use", by: "ann", unit: "ann", ability: "chorus", at: at(8, 6) }, events);
      const saved = events.some((e) => e.t === "roll" && e.roll.kind === "save" && e.roll.id === foe && e.roll.ok);
      const amount = events.filter((e) => e.t === "hit" && e.target === foe).map((e) => (e.t === "hit" ? e.amount : 0))[0];
      const crit = events.some((e) => e.t === "hit" && e.target === foe && e.crit);
      return { state, events, saved, crit, amount, foe };
    };
    const seed = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].find((n) => !strike(false, n).saved && !strike(false, n).crit)!;
    const alone = strike(false, seed);
    const sung = strike(true, seed);
    // What one voice adds: CHORUS_PCT of its base, grown by the Bard's Agility.
    const voice = effectOf(tacticFor(unit(party().state, "ann"), "chorus"), "chorus")!.n;
    expect(Math.abs(sung.amount - alone.amount - voice)).toBeLessThan(1);
    expect(sung.events.some((e) => e.t === "hit" && e.target === "bo")).toBe(false);
    expect(sung.state.units.find((u) => u.id === sung.foe)!.conditions.some((c) => c.kind === "slowed")).toBe(true);
    expect(sung.state.encounter!.budgets.ann.ap).toBeLessThanOrEqual(AP_TURN - ACTION_AP);
    expect(unit(sung.state, "ann").cooldowns.chorus).toBe(4);
  });

  it("Lead by Example: landed, it Inspires the ally nearest the target; missed, nobody", () => {
    let landedOnce = false;
    for (let seed = 1; seed <= 12; seed++) {
      let { state } = party();
      const foe = addFoe(state, at(8, 6));
      unit(state, "cy").pos = at(9, 7);
      state.rng = seed;
      const events: ZoneEvent[] = [];
      state = must(state, { type: "use", by: "ann", unit: "ann", ability: "lead_by_example", target: foe }, events);
      // Landed in full: a weak hit inspires nobody.
      const landed = events.some((e) => e.t === "hit" && e.target === foe && !e.dice?.weak);
      landedOnce ||= landed;
      expect(has(state, "cy", "inspired")).toBe(landed);
      expect(has(state, "bo", "inspired")).toBe(false);
      expect(has(state, "ann", "inspired")).toBe(false);
      expect(unit(state, "ann").cooldowns.lead_by_example).toBe(3);
    }
    expect(landedOnce).toBe(true);
  });

  /** What `who` was healed by `what` in `events`, in all. */
  const healedBy = (events: ZoneEvent[], who: string, what: string) => events.filter((e) => e.t === "heal" && e.target === who && e.what === what).reduce((n, e) => n + (e.t === "heal" ? e.amount : 0), 0);

  it("Revitalizing Shanty: everyone in it regenerates as their turn starts, not one further off", () => {
    let { state } = party();
    for (const id of ["ann", "bo", "cy"]) unit(state, id).hp = 1;
    state = must(state, sing("revitalizing_shanty"));
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
    expect(unit(state, "ann").cooldowns.revitalizing_shanty).toBe(5);
    // What the Bard grows it by (Agility), carried on the song.
    const grown = effectOf(tacticFor(unit(state, "ann"), "revitalizing_shanty"), "shanty")!;
    expect(song(state).carried).toMatchObject({ heal: grown.heal, join: grown.join });
    const dice = rangeFor(songHeal(song(state)));
    const events: ZoneEvent[] = [];
    state = nextTurn(state, events);
    for (const id of ["ann", "bo"]) {
      const healed = healedBy(events, id, "revitalizing_shanty");
      expect(healed).toBeGreaterThanOrEqual(dice.min);
      expect(healed).toBeLessThanOrEqual(dice.max);
      // Regeneration, not a heal, and nobody heals them: it grows back on its own.
      expect(events.find((e) => e.t === "heal" && e.target === id && e.what === "revitalizing_shanty")).toMatchObject({ regen: true });
    }
    expect(healedBy(events, "cy", "revitalizing_shanty")).toBe(0);
  });

  it("Revitalizing Shanty: its regeneration is not a heal, so nothing that reacts to healing does", () => {
    let { state } = party();
    unit(state, "ann").passives = ["rousing_air", "heartwood"];
    // Enough HP to outlast the bleeding's tick (EFFECT_TICK.bleeding) as the regeneration comes in.
    unit(state, "bo").hp = 1 + EFFECT_TICK.bleeding * 2;
    unit(state, "bo").conditions.push({ kind: "bleeding", rounds: 3, amount: 1 });
    state = must(state, sing("revitalizing_shanty"));
    const events: ZoneEvent[] = [];
    state = nextTurn(state, events);
    expect(healedBy(events, "bo", "revitalizing_shanty")).toBeGreaterThan(0);
    for (const kind of ["inspired", "heartwood"] as const) expect(has(state, "bo", kind)).toBe(false);
    expect(has(state, "bo", "bleeding")).toBe(true);
  });

  it("Revitalizing Shanty: joining heals you at once, and adds 1 to its regeneration for each who joined", () => {
    let { state } = party();
    for (const id of ["ann", "bo"]) unit(state, id).hp = 1;
    state = must(state, sing("revitalizing_shanty"));
    const plain = songHeal(song(state));
    const events: ZoneEvent[] = [];
    state = must(state, join("bo"), events);
    const once = rangeFor(song(state).carried!.join);
    const healed = healedBy(events, "bo", "revitalizing_shanty");
    expect(healed).toBeGreaterThanOrEqual(once.min);
    expect(healed).toBeLessThanOrEqual(once.max);
    expect(songHeal(song(state))).toBe(plain + SHANTY.revitalizing.perJoin);
    // The lift lasts until the Bard's next turn starts: the regeneration of all who start their turns with the Bard
    // is the lifted one, and after it the plain one again.
    for (const id of ["ann", "bo"]) unit(state, id).hp = 1;
    const later: ZoneEvent[] = [];
    state = nextTurn(state, later);
    for (const id of ["ann", "bo"]) expect(healedBy(later, id, "revitalizing_shanty")).toBeGreaterThanOrEqual(rangeFor(plain + SHANTY.revitalizing.perJoin).min);
    expect(songHeal(song(state))).toBe(plain);
  });

  it("Tomfoolery: a failed save knocks the enemy Prone, and every hero within 2 who sees it laughs, a stack of Fumbling each", () => {
    let { state } = party();
    const foe = addFoe(state, at(7, 6));
    // Bo beside it, Ann 2 off, Cy too far off to laugh.
    unit(state, "bo").pos = hexNeighbors(at(7, 6), GRID).find((p) => hexDistance(p, unit(state, "ann").pos) === 1 && !state.units.some((u) => sameHex(u.pos, p)))!;
    expect(hexDistance(unit(state, "ann").pos, at(7, 6))).toBe(2);
    expect(hexDistance(unit(state, "cy").pos, at(7, 6))).toBeGreaterThan(2);
    const use: ZoneAction = { type: "use", by: "ann", unit: "ann", ability: "tomfoolery", target: foe };
    const failed = untilHit(state, use, foe, failedSave);
    expect(has(failed.state, foe, "prone")).toBe(true);
    expect(unit(failed.state, foe).conditions.find((c) => c.kind === "fumbling")?.amount).toBe(2);
    expect(failed.events.find((e) => e.t === "laughed")).toMatchObject({ at: foe, by: expect.arrayContaining(["ann", "bo"]) });
    expect(failed.state.encounter!.budgets.ann.ap).toBe(AP_TURN - ACTION_AP);
    expect(unit(failed.state, "ann").cooldowns.tomfoolery).toBe(3);
    // Saved: a weak hit, no fall, no laughing.
    const kept = untilHit(state, use, foe, (events) => !failedSave(events));
    expect(has(kept.state, foe, "prone")).toBe(false);
    expect(has(kept.state, foe, "fumbling")).toBe(false);
  });

  it("Tomfoolery: one already Prone is not laughed at again", () => {
    let { state } = party();
    const foe = addFoe(state, at(7, 6));
    unit(state, foe).conditions.push({ kind: "prone", rounds: 1 });
    const { state: after } = untilHit(state, { type: "use", by: "ann", unit: "ann", ability: "tomfoolery", target: foe }, foe, failedSave);
    expect(has(after, foe, "fumbling")).toBe(false);
  });

  it("Go for it!: an ally (never the Bard) starts their next turn with 2 AP more, within the most AP there can be", () => {
    let { state } = party();
    expect(fails(state, { type: "use", by: "ann", unit: "ann", ability: "go_for_it", target: "ann" })).toMatch(/not yourself/);
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "go_for_it", target: "bo" });
    expect(state.encounter!.budgets.ann.ap).toBe(AP_TURN - ACTION_AP);
    expect(unit(state, "ann").cooldowns.go_for_it).toBe(1);
    expect(unit(state, "bo").conditions.find((c) => c.kind === "vigor")?.amount).toBe(2);
    // Bo spends all of this turn's, so nothing is saved for the next.
    state.encounter!.budgets.bo.ap = 0;
    const events: ZoneEvent[] = [];
    state = nextTurn(state, events);
    expect(state.encounter!.budgets.bo.ap).toBe(Math.min(AP_MAX, AP_TURN + 2));
    // Vigor 2 for 1 turn: it lasts out the turn it gives its AP to.
    expect(has(state, "bo", "vigor")).toBe(true);
    expect(events.some((e) => e.t === "vigor" && e.id === "bo")).toBe(true);
  });

  it("Join the Song is for a fight", () => {
    const state = board();
    hero(state, "ann", "bard", at(5, 6)).conditions.push({ kind: "lively_shanty", rounds: 4, joined: [] });
    hero(state, "bo", "paladin", at(4, 6));
    expect(fails(state, join("bo"))).toMatch(/for a fight/);
  });
});
