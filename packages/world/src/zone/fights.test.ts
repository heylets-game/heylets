import { describe, expect, it } from "vitest";
import { GRID, at, fails, has, must, standEnemy as enemy, unit } from "../test/zoneBoard";
import { hexDistance, hexNeighbors, posKey, type HexPos } from "@heylets/core";
import { ENEMY_ABILITIES } from "./enemyabilities";
import { ENEMIES, WEAPONS, abilitiesFor } from "../content";
import { makeRng } from "../rng";
import { moveLeft } from "./movement";
import { FIGHTS_ONLY } from "./aim";
import { enemyAct, walk } from "./combat";
import { type Ctx } from "./engine";
import { attackContext, shieldOf } from "./unitstate";
import { ALERT_RANGE, zoneOptions } from "./gen";
import { HEX_ROOM, adjacent, blockerAt, flies, isDead, sameHex, solid, stepCost, unitAt, zoneReach } from "./geometry";
import { ACTION_AP, AP_MAX, AP_TURN, COMMON_ACTIONS, BONUS_AP, ENEMY_BURST, FLEE_RANGE, TACTICS, commonCost, tacticOf } from "./kit";
import { ENEMY_MOVE_AP, enemyMove, enemyStrikes } from "./enemystats";
import { clusterHexes } from "./aim";
import { heroMove } from "./rules";
import { spentOut } from "./turns";
import { createZone, standInHero, stepZone, zoneView } from "./zone";
import type { ZoneAction, ZoneEffect, ZoneEvent, ZoneState } from "./types";
import { board, tileEdit, hero, provoke, duel, use, nextTurn } from "./testkit";

describe("starting a fight", () => {
  it("starts when a hero comes within an enemy's sight, and not before", () => {
    let state = board();
    state.aiOff = true;
    hero(state, "ann", "paladin", at(1, 6));
    const wolf = enemy(state, "wolf", at(10, 6));
    const mate = enemy(state, "wolf", at(11, 6));
    // One hex further off than it sees, in plain sight: nothing.
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(9 - ALERT_RANGE, 6) });
    expect(state.encounter).toBeNull();
    expect(unit(state, "ann").pos).toEqual(at(9 - ALERT_RANGE, 6));
    const events: ZoneEvent[] = [];
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(10 - ALERT_RANGE, 6) }, events);
    expect(hexDistance(unit(state, "ann").pos, wolf.pos)).toBe(ALERT_RANGE);
    expect(state.encounter).not.toBeNull();
    expect(new Set(state.encounter!.order)).toEqual(new Set(["ann", wolf.id, mate.id]));
    expect(state.groups.g1.alerted).toBe(true);
    expect(events.some((e) => e.t === "fight_start")).toBe(true);
    // Each of the three rolls initiative once; any roll besides is two of them rolling off a tie.
    const rolls = events.flatMap((e) => (e.t === "roll" && e.roll.kind === "initiative" ? [e.roll] : []));
    expect(rolls.filter((r) => r.label === "Initiative").map((r) => r.id).sort()).toEqual(["ann", wolf.id, mate.id].sort());
    expect(rolls.every((r) => r.label === "Initiative" || r.label === "Tie-break")).toBe(true);
    // Nobody shares a place in the order.
    const places = state.encounter!.order.map((id) => `${state.encounter!.init[id]}/${state.encounter!.tie?.[id] ?? 0}`);
    expect(new Set(places).size).toBe(3);
  });

  it("stops a hero who walks past an enemy on the first hex it can see", () => {
    let state = board();
    state.aiOff = true;
    hero(state, "ann", "paladin", at(3, 6));
    const wolf = enemy(state, "wolf", at(7, 5));
    // The straight way to the far side runs right under its nose.
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(12, 6) });
    expect(state.encounter).not.toBeNull();
    expect(hexDistance(unit(state, "ann").pos, wolf.pos)).toBe(ALERT_RANGE);
    expect(unit(state, "ann").pos).not.toEqual(at(12, 6));
  });

  it("leaves a hero far away free to walk, and pulls them in when they come near", () => {
    let state = board();
    state.aiOff = true;
    hero(state, "ann", "paladin", at(5, 2));
    hero(state, "bo", "paladin", at(1, 10));
    enemy(state, "wolf", at(7, 2));
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(6, 2) });
    expect(state.encounter!.order).not.toContain("bo");
    // Bo is in no fight: no turn to wait for, and the walk costs nothing.
    state = must(state, { type: "move", by: "bo", unit: "bo", to: at(1, 8) });
    expect(unit(state, "bo").pos).toEqual(at(1, 8));
    const events: ZoneEvent[] = [];
    state = must(state, { type: "move", by: "bo", unit: "bo", to: at(6, 3) }, events);
    expect(state.encounter!.order).toContain("bo");
    expect(events.some((e) => e.t === "fight_join" && e.id === "bo")).toBe(true);
    // Stopped where they came into range, short of where they were going.
    expect(Math.min(...state.units.filter((u) => u.id !== "bo" && state.encounter!.order.includes(u.id)).map((u) => hexDistance(u.pos, unit(state, "bo").pos)))).toBe(ALERT_RANGE);
  });

  it("pulls a second group in when a fighter comes within its sight", () => {
    let state = board();
    state.aiOff = true;
    hero(state, "ann", "rogue", at(4, 2));
    enemy(state, "wolf", at(6, 2), "g1");
    const far = enemy(state, "bandit", at(4, 3 + ALERT_RANGE), "g2");
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(5, 2) });
    expect(state.encounter!.order).not.toContain(far.id);
    while (state.encounter!.acting[0] !== "ann") state = must(state, { type: "timeout" });
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(4, 3) });
    expect(state.groups.g2.alerted).toBe(true);
    expect(state.encounter!.order).toContain(far.id);
  });
});

// ---------- turns ----------

describe("turns", () => {
  /** Ann and Bo in a fight with a dummy, on the initiatives given, with the dummy's turn just over: the round comes round to them. */
  function rolled(init: { ann: number; bo: number }, share = true) {
    let state = board();
    state.aiOff = true;
    // Whether heroes side by side in the order take a turn together is the tests' own switch: in play nobody does.
    state.shareTurns = share;
    hero(state, "ann", "paladin", at(5, 6));
    hero(state, "bo", "paladin", at(5, 7));
    const dummy = enemy(state, "dummy", at(7 + ALERT_RANGE, 6));
    state = provoke(must(state, { type: "move", by: "ann", unit: "ann", to: at(6, 6) }));
    Object.assign(state.encounter!, { order: ["ann", "bo", dummy.id], init: { ...init, [dummy.id]: 1 }, acting: [dummy.id], done: [dummy.id], budgets: {} });
    return must(state, { type: "timeout" });
  }

  it("under the tests' switch for shared turns, gives heroes side by side in the order one shared turn", () => {
    let state = rolled({ ann: 15, bo: 15 });
    expect(new Set(state.encounter!.acting)).toEqual(new Set(["ann", "bo"]));
    // Either can go first, and the turn passes only when both have ended theirs.
    state = must(state, { type: "end_turn", by: "bo", unit: "bo" });
    expect(state.encounter!.acting).toContain("ann");
    expect(fails(state, { type: "end_turn", by: "bo", unit: "bo" })).toMatch(/not your turn/);
    const turn = state.encounter!.turnNo;
    state = must(state, { type: "end_turn", by: "ann", unit: "ann" });
    expect(state.encounter!.turnNo).toBeGreaterThan(turn);
  });

  it("spends AP on anything, in any order, and refuses what it cannot pay for", () => {
    let { state, foe } = duel("dummy", "paladin", at(5, 6), at(8, 6));
    const budget = () => state.encounter!.budgets.ann;
    expect(budget()).toMatchObject({ ap: AP_TURN, move: 0 });
    const stride = budget().stride;
    expect(stride).toBe(heroMove(unit(state, "ann").stats!));
    // A step buys a stride of movement for 1 AP, and what is left of it is spent before another AP is.
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(7, 6) });
    expect(budget()).toMatchObject({ ap: AP_TURN - 1, move: stride - 1 });
    // An attack (once an Action) is 2 AP; another is 2 more.
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "bash", target: foe });
    expect(budget().ap).toBe(AP_TURN - 1 - ACTION_AP);
    expect(fails(state, { type: "use", by: "ann", unit: "ann", ability: "bash", target: foe })).toMatch(/takes 2 AP, and you have 1 left/);
    // Block (once a Bonus action) is 1.
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "block" });
    expect(budget().ap).toBe(0);
    expect(shieldOf(unit(state, "ann"))).toBeGreaterThan(0);
    expect(fails(state, { type: "drink", by: "ann", unit: "ann", item: "healing" })).toMatch(/takes 1 AP/);
    expect(fails(state, { type: "move", by: "ann", unit: "ann", to: at(1, 1) })).toMatch(/AP you have left/);
  });

  it("carries AP left at the end of a turn into the next, to 6 at most", () => {
    let { state } = duel("dummy", "paladin", at(5, 6), at(8, 6));
    const ann = () => state.encounter!.budgets.ann;
    const nextTurn = (s: ZoneState) => {
      s = must(s, { type: "end_turn", by: "ann", unit: "ann" });
      while (!s.encounter!.acting.includes("ann") || s.encounter!.done.includes("ann")) s = must(s, { type: "timeout" });
      return s;
    };
    expect(ann().ap).toBe(AP_TURN);
    state = nextTurn(state);
    expect(ann().ap).toBe(AP_MAX);
    state = nextTurn(state);
    expect(ann().ap).toBe(AP_MAX);
    // Movement bought and not walked is not kept.
    state.encounter!.budgets.ann.stride = 3;
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(4, 6) });
    expect(ann().move).toBeGreaterThan(0);
    state = nextTurn(state);
    expect(ann()).toMatchObject({ ap: AP_MAX, move: 0 });
  });

  it("ends a turn on its own once the last AP is spent, after what spent it has played out", () => {
    let { state, foe } = duel("dummy", "paladin", at(5, 6), at(7, 6));
    const turn = state.encounter!.turnNo;
    Object.assign(state.encounter!.budgets.ann, { ap: ACTION_AP + BONUS_AP, move: 0 });
    expect(spentOut(state.encounter!.budgets.ann)).toBe(false);
    // AP still left: the turn goes on.
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "block" });
    expect(state.encounter).toMatchObject({ turnNo: turn, acting: ["ann"], done: [] });
    // The last of them: the blow lands, then the dummy has its turn, and it is hers again with a fresh turn's worth (none were left to keep).
    const events: ZoneEvent[] = [];
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "bash", target: foe }, events);
    const turnAt = events.findIndex((e) => e.t === "turn");
    expect(turnAt).toBeGreaterThan(0);
    const usedAt = events.findIndex((e) => e.t === "used" && e.what === "bash");
    expect(usedAt).toBeGreaterThanOrEqual(0);
    expect(usedAt).toBeLessThan(turnAt);
    expect(state.encounter!.turnNo).toBeGreaterThan(turn);
    expect(state.encounter!.acting).toEqual(["ann"]);
    expect(state.encounter!.budgets.ann.ap).toBe(AP_TURN);
    // Spent out is no AP left and nothing bought with them left to walk, a course charted included.
    expect(spentOut({ ap: 0, move: 0, stride: 2, disengaged: false })).toBe(true);
    expect(spentOut({ ap: 0, move: 1, stride: 2, disengaged: false })).toBe(false);
    expect(spentOut({ ap: 0, move: 0, stride: 2, disengaged: false, course: 1 })).toBe(false);
    expect(spentOut({ ap: 1, move: 0, stride: 2, disengaged: false })).toBe(false);
  });

  it("keeps a spent-out turn going while movement bought with the last AP is left to walk", () => {
    let { state } = duel("dummy", "paladin", at(5, 6), at(8, 6));
    const turn = state.encounter!.turnNo;
    Object.assign(state.encounter!.budgets.ann, { ap: 1, move: 0, stride: 3 });
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(5, 6) });
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: 0, move: 2 });
    expect(state.encounter).toMatchObject({ turnNo: turn, done: [] });
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(3, 6) });
    expect(state.encounter!.turnNo).toBeGreaterThan(turn);
  });

  it("ends only the spent-out hero's part of a turn two are taking together (the tests' switch for shared turns)", () => {
    let state = board();
    state.aiOff = true;
    hero(state, "ann", "paladin", at(3, 6));
    hero(state, "bo", "paladin", at(3, 8));
    enemy(state, "wolf", at(9, 6));
    state = provoke(state);
    const fresh = () => ({ ap: AP_TURN, move: 0, stride: 2, disengaged: false });
    Object.assign(state.encounter!, { acting: ["ann", "bo"], done: [], budgets: { ann: { ...fresh(), ap: BONUS_AP }, bo: fresh() } });
    const turn = state.encounter!.turnNo;
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "block" });
    expect(state.encounter).toMatchObject({ turnNo: turn, acting: ["ann", "bo"], done: ["ann"] });
    expect(fails(state, { type: "use", by: "ann", unit: "ann", ability: "block" })).toMatch(/not your turn/);
    state = must(state, { type: "end_turn", by: "bo", unit: "bo" });
    expect(state.encounter!.turnNo).toBeGreaterThan(turn);
  });

  it("charges 2 for thick undergrowth and 1 more to climb, buying a stride at a time", () => {
    let state = board((t) => { tileEdit(at(7, 6), { biome: "undergrowth" })(t); tileEdit(at(6, 5), { elev: 1 })(t); });
    state.aiOff = true;
    hero(state, "ann", "paladin", at(5, 6));
    enemy(state, "dummy", at(7 + ALERT_RANGE, 6));
    state = provoke(must(state, { type: "move", by: "ann", unit: "ann", to: at(6, 6) }));
    const budget = () => state.encounter!.budgets.ann;
    budget().stride = 2;
    expect(budget()).toMatchObject({ ap: AP_TURN, move: 0 });
    // Into the undergrowth: 2, a stride's worth.
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(7, 6) });
    expect(budget()).toMatchObject({ ap: AP_TURN - 1, move: 0 });
    // One step back and up, onto open ground a level up: 1 + 1, another AP.
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(6, 5) });
    expect(budget()).toMatchObject({ ap: AP_TURN - 2, move: 0 });
    expect(COMMON_ACTIONS).not.toHaveProperty("dash");
  });

  it("ends the turn when its timer runs out", () => {
    let { state } = duel("dummy");
    const turn = state.encounter!.turnNo;
    state = must(state, { type: "timeout" });
    expect(state.encounter!.turnNo).toBeGreaterThan(turn);
  });
});

// ---------- attacks ----------

describe("attacks", () => {
  it("needs a melee target adjacent, and a ranged one in range with a clear line", () => {
    let state = board((t) => tileEdit(at(7, 6), { biome: "rock" })(t));
    state.aiOff = true;
    hero(state, "ann", "rogue", at(4, 6));
    const foe = enemy(state, "dummy", at(9, 6));
    state = provoke(must(state, { type: "move", by: "ann", unit: "ann", to: at(5, 6) }));
    expect(fails(state, { type: "use", by: "ann", unit: "ann", ability: "stab", target: foe.id })).toMatch(/next to it/);
    expect(fails(state, { type: "use", by: "ann", unit: "ann", ability: "bow_shot", target: foe.id })).toMatch(/clear line/);
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(5, 5) });
    const events: ZoneEvent[] = [];
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "bow_shot", target: foe.id }, events);
    const roll = events.find((e) => e.t === "roll" && e.roll.kind === "attack");
    expect(roll).toBeDefined();
    expect(events.some((e) => e.t === "hit" || e.t === "miss")).toBe(true);
  });

  it("gives advantage and disadvantage for the reasons it says, and they cancel", () => {
    const state = board((t) => { tileEdit(at(5, 5), { elev: 1 })(t); tileEdit(at(9, 5), { biome: "undergrowth" })(t); });
    const ann = hero(state, "ann", "rogue", at(5, 6));
    const foe = enemy(state, "bandit", at(9, 6));
    const far = { melee: false };
    expect(attackContext(state, ann, foe, far)).toMatchObject({ adv: 0, mods: 0 });
    foe.conditions = [{ kind: "exposed", rounds: 2 }];
    expect(attackContext(state, ann, foe, far).adv).toBe(1);
    ann.conditions = [{ kind: "poisoned", rounds: 2 }];
    expect(attackContext(state, ann, foe, far).adv).toBe(0);
    foe.conditions = [];
    expect(attackContext(state, ann, foe, far).adv).toBe(-1);
    ann.conditions = [];
    // A Prone target gives advantage, but only up close.
    foe.conditions = [{ kind: "prone", rounds: 1 }];
    expect(attackContext(state, ann, foe, { melee: true }).adv).toBe(1);
    expect(attackContext(state, ann, foe, far).adv).toBe(-1);
    foe.conditions = [];
    // High ground; a target in thick undergrowth has no cover.
    expect(attackContext(state, { ...ann, pos: at(5, 5) }, foe, far).mods).toBe(2);
    expect(attackContext(state, ann, { ...foe, pos: at(9, 5) }, far).mods).toBe(0);
  });

  it("makes shooting with an enemy beside you harder", () => {
    const { state, foe } = duel("dummy", "rogue", at(5, 6), at(8, 6));
    const ann = unit(state, "ann");
    expect(attackContext(state, ann, unit(state, foe), { melee: false }).adv).toBe(0);
    expect(attackContext(state, { ...ann, pos: at(7, 6) }, unit(state, foe), { melee: false }).adv).toBe(-1);
  });

  it("puts an ability with a cooldown out of use for that many turns, the one it was used in counted as it ends", () => {
    let { state, foe } = duel("dummy", "paladin", at(6, 6), at(8, 6));
    unit(state, "ann").abilities = ["stoke_the_fire"];
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "stoke_the_fire" });
    const wait = tacticOf("stoke_the_fire").cooldown!;
    expect(fails(state, { type: "use", by: "ann", unit: "ann", ability: "stoke_the_fire" }), "the same turn").toMatch(/not ready/);
    for (let turn = 1; turn < wait; turn++) {
      state = must(state, { type: "end_turn", by: "ann", unit: "ann" });
      expect(fails(state, { type: "use", by: "ann", unit: "ann", ability: "stoke_the_fire" }), `turn ${turn}`).toMatch(/not ready/);
    }
    state = must(state, { type: "end_turn", by: "ann", unit: "ann" });
    must(state, { type: "use", by: "ann", unit: "ann", ability: "stoke_the_fire" });
    expect(foe).toBeDefined();
  });

  it("gives a cooldown of 1 (once a turn) or more to everything but a weapon's basic attack", () => {
    let { state, foe } = duel("dummy", "paladin", at(5, 6), at(7, 6));
    unit(state, "ann").abilities = ["bash", "armor_crush"];
    // Once a turn: not again this turn, ready again the next.
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "armor_crush", target: foe });
    expect(fails(state, { type: "use", by: "ann", unit: "ann", ability: "armor_crush", target: foe })).toMatch(/not ready/);
    // The basic attack: as often as the AP allow.
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "bash", target: foe });
    expect(fails(state, { type: "use", by: "ann", unit: "ann", ability: "bash", target: foe })).toMatch(/takes 2 AP/);
    state = must(state, { type: "end_turn", by: "ann", unit: "ann" });
    must(state, { type: "use", by: "ann", unit: "ann", ability: "armor_crush", target: foe });
    const basic = new Set([...Object.values(WEAPONS).map((w) => w.abilities[0]), "punch", "turtle_bite", "snake_bite", "gull_peck", "water_slam", "monster_lash", "sailor_pistol", "sailor_scimitar"]);
    for (const [id, t] of Object.entries(TACTICS)) {
      if (basic.has(id) && !t.cooldown) continue;
      expect(t.cooldown, id).toBeGreaterThanOrEqual(1);
    }
    for (const w of Object.values(WEAPONS)) for (const id of w.abilities.slice(1)) expect(tacticOf(id).cooldown, id).toBeGreaterThanOrEqual(1);
  });
});

describe("opportunity attacks", () => {
  it("strikes a hero who walks out of an enemy's reach, once a round, and not one who disengaged", () => {
    let { state, foe } = duel("bandit", "paladin", at(6, 6), at(8, 6));
    const events: ZoneEvent[] = [];
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(5, 6) }, events);
    expect(events.some((e) => e.t === "reaction" && e.id === foe && e.target === "ann")).toBe(true);
    expect(state.encounter!.reacted).toContain(foe);
    // Back in and out again in the same round: its reaction is spent.
    state.encounter!.budgets.ann.move = 10;
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(7, 6) });
    const again: ZoneEvent[] = [];
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(5, 6) }, again);
    expect(again.some((e) => e.t === "reaction")).toBe(false);
  });

  it("lets a hero who disengaged walk away untouched, and does not strike for moving around within reach", () => {
    let { state } = duel("bandit", "paladin", at(6, 6), at(8, 6));
    const round: ZoneEvent[] = [];
    // From one hex beside it to another beside it.
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(7, 5) }, round);
    expect(round.some((e) => e.t === "reaction")).toBe(false);
    state = must(state, { type: "common", by: "ann", unit: "ann", what: "disengage" });
    const away: ZoneEvent[] = [];
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(5, 4) }, away);
    expect(away.some((e) => e.t === "reaction")).toBe(false);
  });

  it("lets a hero disengage only once a fight", () => {
    let { state } = duel("bandit", "paladin", at(6, 6), at(8, 6));
    state = must(state, { type: "common", by: "ann", unit: "ann", what: "disengage" });
    expect(state.encounter!.disengaged).toEqual(["ann"]);
    expect(fails(state, { type: "common", by: "ann", unit: "ann", what: "disengage" })).toMatch(/already disengaged/);
    // Nor on a later turn of the same fight.
    state.encounter!.budgets.ann = { ap: AP_TURN, move: 0, stride: 2, disengaged: false };
    expect(fails(state, { type: "common", by: "ann", unit: "ann", what: "disengage" })).toMatch(/already disengaged/);
  });

  it("lets a hero strike an enemy that walks away from them", () => {
    const { state, foe } = duel("bandit", "paladin", at(6, 6), at(8, 6));
    const bandit = unit(state, foe);
    const events: ZoneEvent[] = [];
    const ctx: Ctx = { state, rng: makeRng(7), events, effects: [] };
    walk(ctx, bandit, [at(9, 6), at(10, 6)], { ap: AP_TURN, move: 5, stride: 2, disengaged: false });
    expect(events.some((e) => e.t === "reaction" && e.id === "ann" && e.target === foe)).toBe(true);
    expect(events.some((e) => e.t === "roll" && e.roll.id === "ann" && e.roll.kind === "attack")).toBe(true);
    expect(state.encounter!.reacted).toContain("ann");
  });
});

// ---------- winning and losing ----------

describe("the end of a fight", () => {
  it("is won when every enemy in it is down: the dead are cleared and the fallen get up", () => {
    let state = board();
    state.aiOff = true;
    hero(state, "ann", "paladin", at(6, 6));
    const bo = hero(state, "bo", "paladin", at(6, 7));
    const foe = enemy(state, "bat", at(7, 6));
    state = must(state, { type: "common", by: "ann", unit: "ann", what: "shove", target: foe.id });
    expect(state.encounter).not.toBeNull();
    unit(state, "bo").down = true;
    unit(state, "bo").hp = 0;
    unit(state, foe.id).hp = 1;
    const events: ZoneEvent[] = [];
    for (let i = 0; i < 40 && state.encounter; i++) {
      const actor = state.encounter.acting.find((id) => !state.encounter!.done.includes(id) && id === "ann");
      if (!actor) { state = must(state, { type: "timeout" }, events); continue; }
      const target = unit(state, foe.id);
      if (!adjacent(target.pos, unit(state, "ann").pos)) {
        const reach = zoneReach(state, unit(state, "ann"), moveLeft(state.encounter.budgets.ann));
        const spot = [...reach.values()].filter((r) => r.stop && adjacent(r.pos, target.pos)).sort((a, b) => a.cost - b.cost)[0];
        if (spot) state = must(state, { type: "move", by: "ann", unit: "ann", to: spot.pos }, events);
      }
      const step = stepZone(state, { type: "use", by: "ann", unit: "ann", ability: "bash", target: foe.id });
      if (step.ok) { state = step.state; events.push(...step.events); }
      if (state.encounter) state = must(state, { type: "end_turn", by: "ann", unit: "ann" }, events);
    }
    expect(state.encounter).toBeNull();
    expect(events.some((e) => e.t === "fight_end" && e.outcome === "victory")).toBe(true);
    expect(state.units.some((u) => u.side === "enemy")).toBe(false);
    expect(state.groups).toEqual({});
    expect(unit(state, "bo")).toMatchObject({ down: false, hp: unit(state, "bo").maxHp });
    expect(bo.id).toBe("bo");
  });

  it("is lost when every hero in it is down: they wake at the start and the enemy go home healed", () => {
    let state = board();
    const ann = hero(state, "ann", "paladin", at(3, 6));
    ann.hp = 1;
    const bear = enemy(state, "bear", at(9, 6));
    bear.hp = 3;
    const events: ZoneEvent[] = [];
    state = provoke(must(state, { type: "move", by: "ann", unit: "ann", to: at(7, 6) }), "ann", events);
    for (let i = 0; i < 60 && state.encounter; i++) state = must(state, { type: "timeout" }, events);
    expect(events.some((e) => e.t === "fight_end" && e.outcome === "defeat")).toBe(true);
    expect(state.encounter).toBeNull();
    expect(unit(state, "ann")).toMatchObject({ down: false, hp: unit(state, "ann").maxHp });
    expect(hexDistance(unit(state, "ann").pos, state.start)).toBeLessThanOrEqual(1);
    expect(unit(state, bear.id)).toMatchObject({ hp: unit(state, bear.id).maxHp, pos: bear.home });
    expect(state.groups.g1.alerted).toBe(false);
  });

  it("sends every hero out of a won fight whole, the wounded and the fallen alike", () => {
    let { state } = duel("skeleton");
    const bo = hero(state, "bo", "mage", at(3, 9));
    state.encounter!.order.push("bo");
    unit(state, "ann").hp = 2;
    Object.assign(bo, { hp: 0, down: true });
    state = must(state, { type: "dev", by: "ann", dev: { op: "end_fight" } });
    expect(state.encounter).toBeNull();
    expect(unit(state, "ann")).toMatchObject({ down: false, hp: unit(state, "ann").maxHp });
    expect(unit(state, "bo")).toMatchObject({ down: false, hp: unit(state, "bo").maxHp });
  });

  it("pays a won fight's XP to each player's hero, never a stand-in's, leaves the fallen lying to be searched, and says when the map is cleared", () => {
    let { state, foe } = duel("skeleton");
    const fell = unit(state, foe).pos;
    const helper = hero(state, "bo", "mage", at(3, 9));
    helper.controller = "ann";
    state.encounter!.order.push("bo");
    unit(state, foe).hp = 1;
    const events: ZoneEvent[] = [];
    const effects: ZoneEffect[] = [];
    for (let i = 0; i < 20 && state.encounter; i++) {
      if (!state.encounter.acting.includes("ann") || state.encounter.done.includes("ann")) { state = must(state, { type: "timeout" }, events); continue; }
      const target = unit(state, foe);
      if (!adjacent(target.pos, unit(state, "ann").pos)) {
        const reach = zoneReach(state, unit(state, "ann"), moveLeft(state.encounter.budgets.ann));
        const spot = [...reach.values()].filter((r) => r.stop && adjacent(r.pos, target.pos)).sort((a, b) => a.cost - b.cost)[0];
        if (spot) state = must(state, { type: "move", by: "ann", unit: "ann", to: spot.pos }, events);
      }
      const step = stepZone(state, { type: "use", by: "ann", unit: "ann", ability: "bash", target: foe });
      if (step.ok) { state = step.state; events.push(...step.events); effects.push(...step.effects); }
      if (state.encounter) state = must(state, { type: "end_turn", by: "ann", unit: "ann" }, events);
    }
    expect(events.some((e) => e.t === "fight_end" && e.outcome === "victory")).toBe(true);
    // The XP, and nothing else: nothing is put in anyone's pack for them.
    expect(effects).toEqual([{ type: "grant", heroId: "ann", xp: ENEMIES.skeleton.xp, resources: {} }]);
    expect(events).toContainEqual({ t: "spoils", id: "ann", xp: ENEMIES.skeleton.xp, resources: {} });
    // What the skeleton had is still on it: it lies where it fell, to be walked up to and searched.
    expect(state.units.some((u) => u.id === foe)).toBe(false);
    expect(state.loot).toEqual([{ id: foe, kind: "body", name: ENEMIES.skeleton.name, pos: fell, unit: "skeleton", tier: 1, loot: {} }]);
    expect(events.some((e) => e.t === "cleared")).toBe(true);
  });

  it("a dev spawn puts its first enemy on the hex clicked, beside an enemy if the rules allow, and spreads the rest", () => {
    let state = board();
    enemy(state, "wolf", at(7, 6));
    hero(state, "ann", "paladin", at(4, 6));
    // Put down in sight of ann they start a fight: kept still, so where they were put is what is looked at.
    state.aiOff = true;
    const spawn = (kinds: string[], pos: HexPos) => (state = must(state, { type: "dev", by: "ann", dev: { op: "spawn", kinds, at: pos } }));
    const on = (pos: HexPos) => state.units.filter((u) => sameHex(u.pos, pos)).length;
    const crowd = () => Math.max(...state.units.map((u) => on(u.pos)));
    spawn(["wolf", "wolf", "wolf"], at(7, 6));
    expect(on(at(7, 6))).toBe(HEX_ROOM);
    expect(state.units.filter((u) => u.side === "enemy")).toHaveLength(4);
    expect(crowd()).toBe(HEX_ROOM);
    // A full hex, or a hero's, takes nobody more.
    spawn(["wolf"], at(7, 6));
    expect(on(at(7, 6))).toBe(HEX_ROOM);
    spawn(["wolf"], at(4, 6));
    expect(on(at(4, 6))).toBe(1);
    expect(crowd()).toBe(HEX_ROOM);
  });

  it("says nothing of a cleared map while another group still stands", () => {
    let { state, foe } = duel("skeleton");
    enemy(state, "bat", at(14, 2), "g2");
    unit(state, foe).hp = 1;
    const events: ZoneEvent[] = [];
    state = must(state, { type: "dev", by: "ann", dev: { op: "end_fight" } }, events);
    expect(events.some((e) => e.t === "cleared")).toBe(false);
  });

  it("plays whole fights on generated maps without breaking its own rules", () => {
    let struck = 0;
    for (let seed = 0; seed < 9; seed++) {
      let state = createZone("PLAY", `play-${seed}`, zoneOptions({ size: "small", biome: (["meadow", "woods", "caves", "shore"] as const)[seed % 4], groups: 2, party: 2, clear: 3, obstacles: 2, elevation: 2 }));
      state = must(state, { type: "join", hero: standInHero("rogue", "ann", 3)! });
      state = must(state, { type: "join", hero: standInHero("mage", "bo", 3)! });
      const kinds = new Map(state.units.map((u) => [u.id, u.kind]));
      const events: ZoneEvent[] = [];
      const check = () => {
        const where = `seed ${seed}`;
        // No hex holds more than it has room for (the dead take up none), and none holds fighters of both sides.
        const crowd = new Map<string, number>();
        const sides = new Map<string, Set<string>>();
        for (const u of state.units) {
          if (isDead(u)) continue;
          crowd.set(posKey(u.pos), (crowd.get(posKey(u.pos)) ?? 0) + 1);
          sides.set(posKey(u.pos), (sides.get(posKey(u.pos)) ?? new Set()).add(u.side));
        }
        expect(Math.max(...crowd.values()), where).toBeLessThanOrEqual(HEX_ROOM);
        expect(Math.max(...[...sides.values()].map((s) => s.size)), where).toBe(1);
        for (const b of Object.values(state.encounter?.budgets ?? {})) expect(b.walk ?? 0, where).toBeGreaterThanOrEqual(0);
        for (const u of state.units) {
          expect(u.hp, where).toBeGreaterThanOrEqual(0);
          expect(u.hp, where).toBeLessThanOrEqual(u.maxHp);
          // Only what flies may be over water, and nobody at all is off the land or on what bars the way.
          if (!flies(u)) expect(solid(state.map.tiles.find((t) => t.q === u.pos.q && t.r === u.pos.r)), where).toBe(false);
          expect(state.map.tiles.some((t) => t.q === u.pos.q && t.r === u.pos.r), where).toBe(true);
          expect(blockerAt(state, u.pos), where).toBe(false);
        }
        const enc = state.encounter;
        if (enc) {
          for (const id of enc.acting) expect(enc.order, where).toContain(id);
          // A turn is one fighter's alone, and nobody shares a place in the order.
          expect(enc.acting.length, where).toBeLessThanOrEqual(1);
          expect(new Set(enc.order.map((id) => `${enc.init[id]}/${enc.tie?.[id] ?? 0}`)).size, where).toBe(enc.order.length);
          for (const b of Object.values(enc.budgets)) expect(b.ap, where).toBeGreaterThanOrEqual(0);
        }
        // Whoever fell and was cleared away lies there to be searched; nobody lost to a pit does.
        for (const s of state.loot ?? []) expect(state.units.some((u) => u.id === s.id), where).toBe(false);
      };
      for (let step = 0; step < 150; step++) {
        if (!state.units.some((u) => u.side === "enemy" && !u.down)) break;
        for (const id of ["ann", "bo"]) {
          const me = unit(state, id);
          if (me.down) continue;
          const fighting = !!state.encounter?.order.includes(id);
          if (fighting && (!state.encounter!.acting.includes(id) || state.encounter!.done.includes(id))) continue;
          const target = state.units.filter((u) => u.side === "enemy" && !u.down).sort((a, b) => hexDistance(a.pos, me.pos) - hexDistance(b.pos, me.pos))[0];
          if (!target) continue;
          const ability = me.abilities[0];
          let tried = stepZone(state, { type: "use", by: id, unit: id, ability, target: target.id });
          if (!tried.ok) {
            // Walk as near as the turn allows.
            const reach = zoneReach(state, me, fighting ? moveLeft(state.encounter!.budgets[id]) : 12);
            const spot = [...reach.values()].filter((r) => r.stop).sort((a, b) => hexDistance(a.pos, target.pos) - hexDistance(b.pos, target.pos) || a.cost - b.cost)[0];
            if (spot && hexDistance(spot.pos, target.pos) < hexDistance(me.pos, target.pos)) state = must(state, { type: "move", by: id, unit: id, to: spot.pos }, events);
            tried = stepZone(state, { type: "use", by: id, unit: id, ability, target: target.id });
          }
          if (tried.ok) {
            state = tried.state;
            events.push(...tried.events);
          }
          check();
          if (state.encounter?.acting.includes(id) && !state.encounter.done.includes(id)) state = must(state, { type: "end_turn", by: id, unit: id }, events);
          check();
        }
        if (state.encounter && !state.encounter.acting.some((id) => !state.encounter!.done.includes(id))) state = must(state, { type: "timeout" }, events);
      }
      // Either the map is cleared or it ran long; either way the state is whole.
      check();
      // No enemy walked further in a turn of its own than its two AP of movement would take it (being shoved about is not walking).
      let turn: string | null = null;
      let steps = 0;
      for (const e of events) {
        if (e.t === "turn") [turn, steps] = [e.ids[0] ?? null, 0];
        else if (e.t === "moved" && e.id === turn && !["ann", "bo"].includes(e.id)) {
          steps += e.path.length;
          expect(steps, `seed ${seed}: ${kinds.get(e.id)} ${e.id}`).toBeLessThanOrEqual(ENEMY_MOVE_AP * enemyMove(kinds.get(e.id)!));
        }
        if (e.t === "used" && !!ENEMY_ABILITIES[e.what] && !["ann", "bo"].includes(e.id)) struck += 1;
      }
    }
    // And for all that they do not go far, they still get their blows in.
    expect(struck).toBeGreaterThan(20);
  }, 60_000);
});

// ---------- fleeing ----------

describe("a dead enemy's hex", () => {
  /** Ann in a fight with two bandits, AI off, on her turn. The one beside her has just died where it stood; the other is far off. */
  function overTheBody() {
    let state = board();
    state.aiOff = true;
    hero(state, "ann", "paladin", at(4, 6));
    const dead = enemy(state, "bandit", at(5, 6));
    const other = enemy(state, "bandit", at(12, 2));
    state = provoke(state);
    while (!state.encounter!.acting.includes("ann")) state = must(state, { type: "timeout" });
    Object.assign(unit(state, dead.id), { hp: 0, down: true });
    return { state, dead: dead.id, other: other.id };
  }

  it("is free the moment it dies, with the fight still on: it is walked onto and walked through", () => {
    const { state, dead } = overTheBody();
    expect(state.encounter).not.toBeNull();
    // The body is still there (it is cleared when the fight ends), and it is in nobody's way.
    expect(unit(state, dead)).toMatchObject({ down: true, pos: at(5, 6) });
    expect(zoneReach(state, unit(state, "ann"), moveLeft(state.encounter!.budgets.ann)).get(posKey(at(5, 6)))).toMatchObject({ cost: 1, stop: true });
    // Onto it: she stops there, and is not shuffled off it.
    const onto: ZoneEvent[] = [];
    const stood = must(state, { type: "move", by: "ann", unit: "ann", to: at(5, 6) }, onto);
    expect(unit(stood, "ann").pos).toEqual(at(5, 6));
    expect(onto.filter((e) => e.t === "moved")).toEqual([{ t: "moved", id: "ann", path: [at(5, 6)] }]);
    // Through it: the straight way to the hex beyond.
    const through: ZoneEvent[] = [];
    const past = must(state, { type: "move", by: "ann", unit: "ann", to: at(6, 6) }, through);
    expect(unit(past, "ann").pos).toEqual(at(6, 6));
    expect(through.filter((e) => e.t === "moved")).toEqual([{ t: "moved", id: "ann", path: [at(5, 6), at(6, 6)] }]);
  });

  it("can be jumped onto, and an enemy can be shoved onto it", () => {
    const { state } = overTheBody();
    const jumped = must(state, { type: "common", by: "ann", unit: "ann", what: "jump", at: at(5, 6) });
    expect(unit(jumped, "ann").pos).toEqual(at(5, 6));
    // A dummy between her and a body: shoved, it lands on the body's hex instead of being knocked down where it stands.
    const shoved = board();
    shoved.aiOff = true;
    hero(shoved, "ann", "paladin", at(4, 6));
    const foe = enemy(shoved, "dummy", at(5, 6));
    Object.assign(enemy(shoved, "bandit", at(6, 6)), { hp: 0, down: true });
    let pushed: ZoneState | null = null;
    for (let seed = 1; seed < 40 && !pushed; seed++) {
      const step = stepZone({ ...shoved, rng: seed }, { type: "common", by: "ann", unit: "ann", what: "shove", target: foe.id });
      if (step.ok && step.events.some((e) => e.t === "shoved")) pushed = step.state;
    }
    expect(pushed).not.toBeNull();
    expect(unit(pushed!, foe.id).pos).toEqual(at(6, 6));
    expect(unit(pushed!, foe.id).conditions.some((c) => c.kind === "prone")).toBe(false);
  });

  it("is the only one that takes up no room: an enemy on its feet bars the way, and a fallen hero keeps their place on their hex", () => {
    let state = board();
    state.aiOff = true;
    hero(state, "ann", "paladin", at(4, 6));
    hero(state, "bo", "paladin", at(4, 8));
    hero(state, "cy", "paladin", at(4, 8));
    hero(state, "di", "paladin", at(6, 8));
    const foe = enemy(state, "bandit", at(5, 6));
    state = provoke(state);
    while (!state.encounter!.acting.includes("ann")) state = must(state, { type: "timeout" });
    for (const id of ["bo", "di"]) Object.assign(unit(state, id), { hp: 0, down: true });
    const reach = zoneReach(state, unit(state, "ann"), 10);
    // The bandit bars the way: its hex is nowhere she can go, however much movement she has.
    expect(reach.has(posKey(unit(state, foe.id).pos))).toBe(false);
    expect(stepCost(state, unit(state, "ann"), at(4, 6), at(5, 6))).toEqual({ cost: Infinity, stop: false });
    // Bo is down, but still there: with Cy standing over them the hex is full. It is walked through, and not stopped on or landed on.
    expect(reach.get(posKey(at(4, 8)))).toMatchObject({ stop: false });
    expect(reach.get(posKey(at(4, 9)))).toBeDefined();
    expect(fails(state, { type: "move", by: "ann", unit: "ann", to: at(4, 8) })).toMatch(/standing there/);
    expect(fails(state, { type: "common", by: "ann", unit: "ann", what: "jump", at: at(4, 8) })).toMatch(/nowhere to land/);
    // Di lies alone on theirs: one more can stand there, and a friend lying there costs nothing to step over.
    expect(reach.get(posKey(at(6, 8)))).toMatchObject({ stop: true });
    expect(stepCost(state, unit(state, "ann"), at(5, 8), at(6, 8))).toEqual({ cost: 1, stop: true });
    expect(unitAt(state, at(6, 8))?.id).toBe("di");
    expect(unitAt(state, at(4, 8))?.id).toBe("cy");
    // To the bandit, Di lying there is as much in the way as Cy on their feet: a hero who is down is not dead.
    expect(stepCost(state, unit(state, foe.id), at(5, 8), at(6, 8))).toEqual({ cost: Infinity, stop: false });
    expect(stepCost(state, unit(state, foe.id), at(5, 8), at(4, 8))).toEqual({ cost: Infinity, stop: false });
  });

  it("is given back to it if the fight is lost, unless someone not in the fight stands there: then it takes the nearest free hex", () => {
    let { state, dead, other } = overTheBody();
    // Bo, who is in no fight, has walked onto the body's hex (its post); Ann falls to the other bandit.
    hero(state, "bo", "paladin", at(5, 6));
    unit(state, other).pos = at(13, 3);
    Object.assign(unit(state, "ann"), { hp: 0, down: true });
    const events: ZoneEvent[] = [];
    state = must(state, { type: "timeout" }, events);
    expect(events).toContainEqual({ t: "fight_end", outcome: "defeat" });
    expect(state.encounter).toBeNull();
    expect(unit(state, "bo").pos).toEqual(at(5, 6));
    expect(unit(state, dead)).toMatchObject({ down: false, hp: unit(state, dead).maxHp });
    expect(hexDistance(unit(state, dead).pos, at(5, 6))).toBe(1);
    expect(unit(state, other)).toMatchObject({ pos: at(12, 2), hp: unit(state, other).maxHp });
    expect(new Set(state.units.map((u) => posKey(u.pos))).size).toBe(state.units.length);
  });
});

describe("fleeing", () => {
  const flee = (id = "ann"): ZoneAction => ({ type: "common", by: id, unit: id, what: "flee" });
  /** Ann and Bo in a fight with a wolf, AI off, and it is Ann's turn. */
  function pair(annClass = "paladin") {
    let state = board();
    state.aiOff = true;
    hero(state, "ann", annClass, at(3, 6));
    hero(state, "bo", "paladin", at(3, 8));
    const wolf = enemy(state, "wolf", at(9, 6));
    state = provoke(state);
    expect(new Set(state.encounter!.order)).toEqual(new Set(["ann", "bo", wolf.id]));
    while (!state.encounter!.acting.includes("ann")) state = must(state, { type: "timeout" });
    return { state, wolf: wolf.id };
  }

  it("is for a fight, on your turn, once no enemy in it is within 2 hexes, and costs the Action (a Rogue's Bonus action)", () => {
    const alone = board();
    hero(alone, "ann", "paladin", at(3, 6));
    expect(fails(alone, flee())).toMatch(/for a fight/);
    // Two hexes off: too close.
    const { state: near } = duel("bandit", "paladin", at(5, 6), at(8, 6));
    expect(hexDistance(unit(near, "ann").pos, near.units.find((u) => u.side === "enemy")!.pos)).toBe(FLEE_RANGE);
    expect(fails(near, flee())).toMatch(/too close to get away/);
    // Clear of it, but the Action is gone.
    const { state: clear } = duel("bandit", "paladin", at(3, 6), at(9, 6));
    clear.encounter!.budgets.ann.ap = 1;
    expect(fails(clear, flee())).toMatch(/takes 2 AP/);
    // The same for every class: a Rogue has no cheaper way out.
    expect(commonCost("flee")).toBe(COMMON_ACTIONS.flee.cost);
    const { state: rogue } = duel("bandit", "rogue", at(3, 6), at(9, 6));
    rogue.encounter!.budgets.ann.ap = 1;
    expect(fails(rogue, flee())).toMatch(/takes 2 AP/);
  });

  it("ends the fight with nobody winning when the last hero gets away: nothing paid, nobody moved, the enemy home and whole again", () => {
    let { state, foe } = duel("bandit", "paladin", at(3, 6), at(9, 6));
    const bandit = unit(state, foe);
    bandit.hp -= 4;
    bandit.conditions.push({ kind: "bleeding", rounds: 3 });
    bandit.pos = at(7, 6);
    unit(state, "ann").hp -= 3;
    unit(state, "ann").cooldowns = { bash: 2 };
    const before = structuredClone(unit(state, "ann"));
    const step = stepZone(state, flee());
    if (!step.ok) throw new Error(step.error);
    state = step.state;
    expect(step.events).toContainEqual({ t: "used", id: "ann", what: "flee", name: "Flee", target: undefined, at: undefined });
    expect(step.events).toContainEqual({ t: "fled", id: "ann" });
    expect(step.events).toContainEqual({ t: "fight_end", outcome: "fled" });
    expect(step.events.some((e) => e.t === "spoils" || e.t === "cleared")).toBe(false);
    expect(step.effects).toEqual([]);
    expect(state.encounter).toBeNull();
    // No worse off than losing: where she stood, and whole again, as anyone out of a fight is.
    expect(unit(state, "ann")).toMatchObject({ pos: before.pos, hp: before.maxHp, down: false, cooldowns: {} });
    // The bandit is back at its post with its wounds bound, so fleeing is no way to wear it down, and has stopped looking.
    expect(unit(state, foe)).toMatchObject({ pos: at(9, 6), hp: bandit.maxHp, down: false, conditions: [] });
    expect(state.groups.g1.alerted).toBe(false);
    // She walks free, and coming within its sight again starts a new fight.
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(8 - ALERT_RANGE, 6) });
    expect(state.encounter).toBeNull();
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(9 - ALERT_RANGE, 6) });
    expect(state.encounter?.order).toContain(foe);
  });

  it("goes on for whoever is still in it, and draws the one who fled back only when an enemy in it is within 2 hexes", () => {
    let { state, wolf } = pair();
    state = must(state, flee());
    expect(state.encounter).not.toBeNull();
    expect(state.encounter!.order).toEqual(expect.arrayContaining(["bo", wolf]));
    expect(state.encounter!.order).not.toContain("ann");
    expect(state.encounter!.fled).toEqual(["ann"]);
    // Walking is free again, and well inside ALERT_RANGE of the fight she stays out of it.
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(6, 6) });
    expect(unit(state, "ann").pos).toEqual(at(6, 6));
    expect(state.encounter!.order).not.toContain("ann");
    // Within 2 of the wolf: back in, and stopped there.
    const events: ZoneEvent[] = [];
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(8, 6) }, events);
    expect(events).toContainEqual({ t: "fight_join", id: "ann", why: { kind: "near", near: wolf }, seats: expect.any(Object) });
    expect(hexDistance(unit(state, "ann").pos, unit(state, wolf).pos)).toBe(FLEE_RANGE);
    expect(state.encounter!.order).toContain("ann");
    expect(state.encounter!.fled).toEqual([]);
  });

  it("draws a hero who fled back in when an enemy in the fight comes within 2 hexes of them", () => {
    let { state, wolf } = pair();
    state = must(state, flee());
    // The wolf, after Bo, comes past her.
    state.units.find((u) => u.id === wolf)!.pos = at(5, 6);
    const events: ZoneEvent[] = [];
    state = must(state, { type: "time", now: 1 }, events);
    expect(events).toContainEqual({ t: "fight_join", id: "ann", why: { kind: "near", near: wolf }, seats: expect.any(Object) });
    expect(state.encounter!.order).toContain("ann");
  });

  it("keeps a hero who fled from reaching back into the fight from outside it, or using what is for fights alone", () => {
    const { state: start, wolf } = pair("mage");
    const out = must(start, flee());
    // Sturdy enough to outlast a shock, so the fight is still on to be in.
    Object.assign(unit(out, wolf), { hp: 200, maxHp: 200 });
    // Out of the fight there is no Action to spend and no cooldown running: a blow, a heal or a flask for anyone in
    // it would come free and off the turn order, every time they fled. They go back to it instead.
    expect(fails(out, { type: "use", by: "ann", unit: "ann", ability: "shock", target: wolf })).toMatch(/got away from that fight/);
    expect(fails(out, { type: "use", by: "ann", unit: "ann", ability: "mend", target: "bo" })).toMatch(/got away from that fight/);
    expect(fails(out, { type: "throw", by: "ann", unit: "ann", item: "healing", at: unit(out, "bo").pos })).toMatch(/got away from that fight/);
    // Mending themselves is for a fight, and they are out of it (onlyInFights).
    expect(fails(out, { type: "use", by: "ann", unit: "ann", ability: "mend", target: "ann" })).toBe(FIGHTS_ONLY);
    // A hero who never was in it, shooting in from further off than ALERT_RANGE, is in it too.
    let far = board();
    far.aiOff = true;
    hero(far, "ann", "paladin", at(3, 2));
    const archer = hero(far, "cy", "rogue", at(12, 2));
    const foe = enemy(far, "bandit", at(5, 2));
    Object.assign(foe, { hp: 200, maxHp: 200 });
    far = provoke(far);
    expect(far.encounter!.order).not.toContain(archer.id);
    expect(Math.min(hexDistance(archer.pos, foe.pos), hexDistance(archer.pos, at(3, 2)))).toBeGreaterThan(ALERT_RANGE);
    const shot: ZoneEvent[] = [];
    far = must(far, { type: "use", by: "cy", unit: "cy", ability: "bow_shot", target: foe.id }, shot);
    expect(far.encounter!.order).toContain("cy");
    expect(shot).toContainEqual({ t: "fight_join", id: "cy", why: { kind: "acted", on: foe.id }, seats: expect.any(Object) });
  });

  /**
   * Bo and Ann sharing a turn, Bo first and Ann last of the two, the wolf after them, AI off: the order set out by
   * hand so it is the same every time.
   */
  function shared() {
    let state = board();
    state.aiOff = true;
    hero(state, "ann", "paladin", at(3, 6));
    hero(state, "bo", "paladin", at(3, 9));
    const wolf = enemy(state, "wolf", at(9, 6)).id;
    state = provoke(state);
    const fresh = { ap: AP_TURN, move: 5, stride: 2, disengaged: false };
    Object.assign(state.encounter!, { order: ["bo", "ann", wolf], init: { bo: 20, ann: 15, [wolf]: 5 }, acting: ["bo", "ann"], done: [], budgets: { bo: { ...fresh }, ann: { ...fresh } } });
    return { state, wolf };
  }

  it("brings one who fled back in the place they had, to wait for the next round: no second turn out of it", () => {
    let { state, wolf } = shared();
    const { round } = state.encounter!;
    state = must(state, flee());
    expect(state.encounter!.acting).toEqual(["bo"]);
    expect(state.encounter!.waits).toEqual(["ann"]);
    // Straight back within 2 of the wolf, while Bo still has the turn: in again, with no fresh roll for it.
    const events: ZoneEvent[] = [];
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(8, 6) }, events);
    expect(hexDistance(unit(state, "ann").pos, unit(state, wolf).pos)).toBe(FLEE_RANGE);
    expect(events.some((e) => e.t === "roll")).toBe(false);
    expect(state.encounter!.init.ann).toBe(15);
    expect(state.encounter!.order).toEqual(["bo", "ann", wolf]);
    // Bo ends the turn: next in the order is Ann, but she has had this round's. The wolf goes, then a new round.
    state = must(state, { type: "end_turn", by: "bo", unit: "bo" });
    expect(state.encounter!.round).toBe(round + 1);
    expect(state.encounter!.acting).toEqual(["bo", "ann"]);
    expect(state.encounter!.waits).toBeUndefined();
  });

  it("a hero who fled leaves what the fight put on them behind, all but Lucky, though the fight goes on", () => {
    let { state } = shared();
    unit(state, "ann").conditions.push({ kind: "burning", rounds: 3 }, { kind: "slowed", rounds: 2 }, { kind: "lucky", rounds: 1, amount: 1 });
    state = must(state, flee());
    expect(state.encounter).not.toBeNull();
    expect(state.encounter!.order).not.toContain("ann");
    expect(unit(state, "ann").conditions).toEqual([{ kind: "lucky", rounds: 1, amount: 1 }]);
  });

  it("hands the turn on to whoever came after a hero who fled on a turn of their own", () => {
    let state = board();
    state.aiOff = true;
    hero(state, "ann", "paladin", at(3, 6));
    hero(state, "bo", "paladin", at(3, 9));
    const a = enemy(state, "wolf", at(9, 6));
    const b = enemy(state, "wolf", at(9, 9));
    state = provoke(state);
    const turnOf = (order: string[]) => {
      const s = structuredClone(state);
      Object.assign(s.encounter!, { order, acting: ["ann"], done: [], budgets: { ann: { ap: AP_TURN, move: 5, stride: 2, disengaged: false } } });
      return s;
    };
    const { round, turnNo } = state.encounter!;
    // In the middle of the round: the wolf after her goes next (and does nothing, with the AI off), then Bo.
    const mid = must(turnOf([a.id, "ann", b.id, "bo"]), flee());
    expect(mid.encounter).toMatchObject({ round, turnNo: turnNo + 2, acting: ["bo"], order: [a.id, b.id, "bo"] });
    expect(mid.encounter!.resume).toBeUndefined();
    // Last in the order: a new round, from the top.
    const last = must(turnOf([a.id, "bo", b.id, "ann"]), flee());
    expect(last.encounter).toMatchObject({ round: round + 1, turnNo: turnNo + 2, acting: ["bo"] });
    // Sharing a turn with Bo: it is still Bo's.
    const sharing = turnOf([a.id, "ann", "bo", b.id]);
    sharing.encounter!.acting = ["ann", "bo"];
    sharing.encounter!.budgets.bo = { ap: AP_TURN, move: 5, stride: 2, disengaged: false };
    const after = must(sharing, flee());
    expect(after.encounter).toMatchObject({ turnNo, acting: ["bo"], done: [] });
  });

  it("leaves the fight lost for the fallen when the last hero standing gets away from them", () => {
    let { state, wolf } = pair();
    unit(state, "bo").down = true;
    unit(state, "bo").hp = 0;
    unit(state, wolf).hp -= 3;
    const annBefore = structuredClone(unit(state, "ann"));
    const events: ZoneEvent[] = [];
    state = must(state, flee(), events);
    expect(events).toContainEqual({ t: "fight_end", outcome: "defeat" });
    expect(state.encounter).toBeNull();
    // The fallen wake at the start, as from any lost fight; the one who ran is where she ran to.
    expect(unit(state, "bo")).toMatchObject({ down: false, hp: unit(state, "bo").maxHp });
    expect(hexDistance(unit(state, "bo").pos, state.start)).toBeLessThanOrEqual(1);
    expect(unit(state, "ann")).toMatchObject({ pos: annBefore.pos, hp: annBefore.hp });
    expect(unit(state, wolf)).toMatchObject({ hp: unit(state, wolf).maxHp, pos: at(9, 6) });
  });

  it("leaves the enemy who fell fallen, heals the rest, and finds a post taken by a hero the nearest free hex", () => {
    let state = board();
    state.aiOff = true;
    hero(state, "ann", "paladin", at(3, 6));
    const fallen = enemy(state, "bandit", at(9, 6));
    const other = enemy(state, "bandit", at(9, 4));
    state = provoke(state);
    while (!state.encounter!.acting.includes("ann")) state = must(state, { type: "timeout" });
    Object.assign(unit(state, fallen.id), { hp: 0, down: true });
    // The other has come out to her: she has got round it to stand on its post.
    unit(state, other.id).pos = at(5, 3);
    unit(state, other.id).hp = 2;
    unit(state, "ann").pos = at(9, 4);
    const step = stepZone(state, flee());
    if (!step.ok) throw new Error(step.error);
    expect(step.effects).toEqual([]);
    expect(step.state.units.some((u) => u.id === fallen.id)).toBe(false);
    const back = step.state.units.find((u) => u.id === other.id)!;
    expect(hexDistance(back.pos, at(9, 4))).toBe(1);
    expect(back.hp).toBe(back.maxHp);
    expect(unit(step.state, "ann").pos).toEqual(at(9, 4));
  });

  it("draws nobody whose player has left into a fight, nor lets its blows land on them, until they come back", () => {
    let state = board();
    state.aiOff = true;
    hero(state, "ann", "paladin", at(3, 6));
    hero(state, "bo", "paladin", at(3, 8));
    const mate = hero(state, "s1", "mage", at(2, 9));
    mate.controller = "bo";
    const ogre = enemy(state, "ogre", at(4, 7));
    expect([hexDistance(ogre.pos, at(3, 6)), hexDistance(ogre.pos, at(3, 8))]).toEqual([ENEMY_BURST, ENEMY_BURST]);
    // Bo has gone, and the stand-in Bo plays with him: off the map, kept where they stood.
    state = must(state, { type: "away", player: "bo", away: true });
    expect(state.units.map((u) => u.id)).not.toContain("bo");
    expect(state.units.map((u) => u.id)).not.toContain("s1");
    expect(state.parked!.map((u) => [u.id, u.away])).toEqual([["bo", true], ["s1", true]]);
    expect(unit(state, "ann").away).toBeUndefined();
    state = provoke(state);
    expect(state.encounter!.order).toEqual(expect.arrayContaining(["ann", ogre.id]));
    expect(state.encounter!.order).not.toContain("bo");
    expect(state.encounter!.order).not.toContain("s1");
    // The ogre stamps the ground: Ann, in the fight, is caught; Bo, beside her and not in it, is not.
    const slam = enemyStrikes("ogre", 1).find((s) => s.burst)!;
    const events: ZoneEvent[] = [];
    const ctx: Ctx = { state: structuredClone(state), rng: makeRng(3), events, effects: [] };
    enemyAct(ctx, unit(ctx.state, ogre.id), slam, null);
    expect(events.some((e) => (e.t === "hit" || e.t === "roll") && ("target" in e ? e.target === "ann" : e.roll.id === "ann"))).toBe(true);
    expect(events.some((e) => (e.t === "hit" && e.target === "bo") || (e.t === "roll" && e.roll.id === "bo"))).toBe(false);
    // He comes back: he is here again, and near the fight he is in it.
    const back: ZoneEvent[] = [];
    state = must(state, { type: "join", hero: standInHero("paladin", "bo", 1)! }, back);
    expect(unit(state, "bo").away).toBeUndefined();
    expect(unit(state, "s1").away).toBeUndefined();
    expect([unit(state, "bo").pos, unit(state, "s1").pos]).toEqual([at(3, 8), at(2, 9)]);
    expect(state.parked).toBeUndefined();
    expect(back).toContainEqual({ t: "fight_join", id: "bo", why: { kind: "near", near: expect.any(String) }, seats: expect.any(Object) });
    expect(state.encounter!.order).toContain("s1");
  });

  it("takes a hero whose player has left off the map, unseen and in nobody's way, and puts them back where they stood", () => {
    let state = board();
    state.aiOff = true;
    hero(state, "ann", "paladin", at(3, 6));
    hero(state, "bo", "paladin", at(3, 8));
    state = must(state, { type: "away", player: "bo", away: true });
    // Nobody else is shown him, and his hex is free.
    expect(zoneView(state, "ann").units.map((u) => u.id)).toEqual(["ann"]);
    expect("parked" in zoneView(state, "ann")).toBe(false);
    expect(unitAt(state, at(3, 8))).toBeUndefined();
    // No room left on his hex while he was gone (a chest stands there now): he comes back beside it.
    state.map.pois.push({ id: "chest-bo", kind: "cache", pos: at(3, 8), hidden: false, cleared: false, usedBy: [], enemies: [], loot: "chest" });
    state = must(state, { type: "join", hero: standInHero("paladin", "bo", 1)! });
    expect(hexDistance(unit(state, "bo").pos, at(3, 8))).toBe(1);
    expect(state.units.filter((u) => u.id === "bo")).toHaveLength(1);
  });

  it("takes a hero whose player left in the middle of a fight off the map once it is over", () => {
    let { state } = pair();
    state = must(state, { type: "away", player: "ann", away: true });
    expect(unit(state, "ann").away).toBe(true);
    state.encounter = null;
    state = must(state, { type: "time", now: 1 });
    expect(state.units.map((u) => u.id)).not.toContain("ann");
    expect(state.parked!.map((u) => u.id)).toEqual(["ann"]);
  });


  it("pulses half of a landed Club Smash onto every other hero beside its target (a quarter if they save), and nobody further off", () => {
    let state = board();
    state.aiOff = true;
    const ann = at(5, 6);
    const [ogreAt, boAt] = hexNeighbors(ann, GRID);
    const cyAt = hexNeighbors(boAt, GRID).find((p) => hexDistance(p, ann) === 2 && hexDistance(p, ogreAt) > 1)!;
    for (const [id, pos] of [["ann", ann], ["bo", boAt], ["cy", cyAt]] as const) Object.assign(hero(state, id, "paladin", pos), { hp: 900, maxHp: 900 });
    const ogre = enemy(state, "ogre", ogreAt);
    state = provoke(state);
    const smash = enemyStrikes("ogre", 1).find((s) => s.name === "Club Smash")!;
    // Seen both ways: once with Bo getting clear of the pulse, and once caught by it.
    const seen = new Set<boolean>();
    for (let seed = 1; seed < 200 && seen.size < 2; seed++) {
      const events: ZoneEvent[] = [];
      const ctx: Ctx = { state: structuredClone(state), rng: makeRng(seed), events, effects: [] };
      enemyAct(ctx, unit(ctx.state, ogre.id), smash, unit(ctx.state, "ann"));
      const hits = events.filter((e): e is Extract<ZoneEvent, { t: "hit" }> => e.t === "hit");
      const onAnn = hits.find((e) => e.target === "ann");
      // Missed, or only a weak hit: no shock goes out from it.
      if (!onAnn || onAnn.dice!.weak) {
        expect(hits.filter((e) => e !== onAnn)).toEqual([]);
        continue;
      }
      expect(onAnn.splash).toBeUndefined();
      const save = events.find((e): e is Extract<ZoneEvent, { t: "roll" }> => e.t === "roll" && e.roll.id === "bo")!;
      expect(save.roll.kind).toBe("save");
      seen.add(save.roll.ok);
      const share = Math.floor(onAnn.dice!.total / 2);
      const onBo = hits.find((e) => e.target === "bo");
      expect(!onBo).toBe(save.roll.kept === 20);
      if (onBo) expect(onBo).toMatchObject({ splash: true });
      if (onBo && !save.roll.ok && save.roll.kept !== 1) expect(onBo.amount).toBe(Math.max(1, share));
      expect(hits.some((e) => e.target === "cy")).toBe(false);
      expect(events.some((e) => e.t === "roll" && e.roll.id === "cy")).toBe(false);
      expect(unit(ctx.state, "ann").conditions.some((c) => c.kind === "stunned")).toBe(false);
    }
    expect(seen.size).toBe(2);
  });

  it("throws a Cultist's Immolate onto four hexes round its target: each hero there saves for a weak hit, and fire is left on all four", () => {
    let state = board();
    state.aiOff = true;
    const ann = at(5, 6);
    const [boAt] = hexNeighbors(ann, GRID);
    const cultAt = at(5, 2);
    const hexes = clusterHexes(state, cultAt, ann, 4);
    expect(hexes).toHaveLength(4);
    // Cy stands well off it.
    const cyAt = at(5, 10);
    expect(hexes.every((p) => hexDistance(p, cyAt) > 1)).toBe(true);
    for (const [id, pos] of [["ann", ann], ["bo", boAt], ["cy", cyAt]] as const) Object.assign(hero(state, id, "paladin", pos), { hp: 900, maxHp: 900 });
    const caught = ["ann", "bo"].filter((id) => hexes.some((p) => hexDistance(p, unit(state, id).pos) === 0));
    expect(caught).toContain("ann");
    const cult = enemy(state, "cultist", cultAt);
    state = provoke(state);
    const immolate = enemyStrikes("cultist", 1).find((s) => s.name === "Immolate")!;
    const events: ZoneEvent[] = [];
    const ctx: Ctx = { state: structuredClone(state), rng: makeRng(3), events, effects: [] };
    enemyAct(ctx, unit(ctx.state, cult.id), immolate, unit(ctx.state, "ann"));
    expect(events).toContainEqual(expect.objectContaining({ t: "used", name: "Immolate", target: "ann", at: ann }));
    // No roll to hit: a save for each one caught, and a hit on each, full or half.
    expect(events.some((e) => e.t === "roll" && e.roll.kind === "attack")).toBe(false);
    for (const id of caught) {
      const save = events.find((e): e is Extract<ZoneEvent, { t: "roll" }> => e.t === "roll" && e.roll.id === id)!;
      const hit = events.find((e): e is Extract<ZoneEvent, { t: "hit" }> => e.t === "hit" && e.target === id);
      expect(hit?.dice?.weak).toBe(save.roll.ok && hit ? "save" : undefined);
      expect(!hit).toBe(save.roll.kept === 20);
    }
    expect(events.some((e) => e.t === "hit" && e.target === "cy")).toBe(false);
    for (const p of hexes) expect(ctx.state.surfaces[posKey(p)]?.kind).toBe("fire");
  });

  it("throws a Rime Wraith's Icy Bomb onto three hexes: each hero there saves for a weak hit, and ice is left on all three whatever they roll", () => {
    let state = board();
    state.aiOff = true;
    const ann = at(5, 6);
    const wraithAt = at(5, 2);
    const hexes = clusterHexes(state, wraithAt, ann, 3);
    expect(hexes).toHaveLength(3);
    Object.assign(hero(state, "ann", "paladin", ann), { hp: 900, maxHp: 900 });
    const wraith = enemy(state, "wraith", wraithAt);
    state = provoke(state);
    const bomb = enemyStrikes("wraith", 1).find((s) => s.name === "Icy Bomb")!;
    // Over a few rolls, so it is seen to ice the ground on a save as well as on a failure.
    const saves = new Set<boolean>();
    for (let seed = 1; seed <= 12; seed++) {
      const events: ZoneEvent[] = [];
      const ctx: Ctx = { state: structuredClone(state), rng: makeRng(seed), events, effects: [] };
      enemyAct(ctx, unit(ctx.state, wraith.id), bomb, unit(ctx.state, "ann"));
      expect(events.some((e) => e.t === "roll" && e.roll.kind === "attack")).toBe(false);
      const save = events.find((e): e is Extract<ZoneEvent, { t: "roll" }> => e.t === "roll" && e.roll.id === "ann")!;
      const hit = events.find((e): e is Extract<ZoneEvent, { t: "hit" }> => e.t === "hit" && e.target === "ann");
      expect(hit?.dice?.weak).toBe(save.roll.ok && hit ? "save" : undefined);
      expect(!hit).toBe(save.roll.kept === 20);
      saves.add(save.roll.ok);
      for (const p of hexes) expect(ctx.state.surfaces[posKey(p)]?.kind).toBe("ice");
    }
    expect(saves).toEqual(new Set([true, false]));
  });

  it("brings a hero's class abilities with them, after the weapon's, and refreshes them on a return", () => {
    const sheet = standInHero("paladin", "cy", 3)!;
    let state = must(board(), { type: "join", hero: { ...sheet, classAbilities: ["shock", "bash"] } });
    const weapon = abilitiesFor(sheet.weapon);
    expect(unit(state, "cy").abilities).toEqual([...new Set([...weapon, "shock", "bash"])]);
    state = must(state, { type: "join", hero: { ...sheet, classAbilities: [] } });
    expect(unit(state, "cy").abilities).toEqual(weapon);
  });

  describe("enemies felled by the blow that opens the fight", () => {
    /** Ann about to throw fire at skeletons who have not noticed her, each with this much HP. */
    function ambush(...hps: number[]) {
      const state = board();
      state.aiOff = true;
      hero(state, "ann", "paladin", at(2, 6)).items = { fire: 2 };
      unit(state, "ann").hp -= 5;
      const foes = hps.map((hp, i) => Object.assign(enemy(state, "skeleton", at(5, 5 + i)), { hp }).id);
      const events: ZoneEvent[] = [];
      const paid: ZoneEffect[] = [];
      const after = must(state, { type: "throw", by: "ann", unit: "ann", item: "fire", at: at(5, 6) }, events, paid);
      return { state: after, foes, events, paid };
    }

    it("pay their XP when it fells them all: a fight begun and won at once", () => {
      const { state, foes, events, paid } = ambush(1, 1);
      expect(state.encounter).toBeNull();
      expect(events.filter((e) => e.t === "fight_start" || e.t === "fight_end").map((e) => e.t)).toEqual(["fight_start", "fight_end"]);
      expect(paid).toEqual([{ type: "grant", heroId: "ann", xp: 2 * ENEMIES.skeleton.xp, resources: {} }]);
      expect(events.some((e) => e.t === "cleared")).toBe(true);
      expect(unit(state, "ann").hp).toBe(unit(state, "ann").maxHp);
      // The band is told of once, however many of it were struck.
      expect(events.filter((e) => e.t === "alert")).toHaveLength(1);
      // Nobody dead rolled for a turn, and each lies there to be searched, once.
      expect(events.some((e) => e.t === "roll" && e.roll.kind === "initiative" && foes.includes(e.roll.id))).toBe(false);
      expect(state.loot?.filter((l) => foes.includes(l.id))).toHaveLength(2);
    });

    it("are paid for with the rest when it fells only some, and never have a turn", () => {
      const first = ambush(1, 400);
      expect(first.paid).toEqual([]);
      expect(first.state.encounter!.order.at(-1)).toBe(first.foes[0]);
      const paid: ZoneEffect[] = [];
      const events: ZoneEvent[] = [];
      const state = must(first.state, { type: "dev", by: "ann", dev: { op: "end_fight" } }, events, paid);
      expect(state.encounter).toBeNull();
      expect(paid).toEqual([{ type: "grant", heroId: "ann", xp: 2 * ENEMIES.skeleton.xp, resources: {} }]);
    });
  });

  it("keeps a hero at full HP when a level or better gear raises their max after a won fight, and one who is hurt as hurt as they were", () => {
    const sheet = standInHero("paladin", "ann", 3)!;
    const better = { ...sheet, level: 4, maxHp: sheet.maxHp + 9 };
    let state = must(board(), { type: "join", hero: sheet });
    enemy(state, "skeleton", at(6, 6));
    state = must(state, { type: "dev", by: "ann", dev: { op: "start_fight" } });
    unit(state, "ann").hp = 5;
    // Read again in the fight, nothing changes till it is over.
    state = must(state, { type: "join", hero: better });
    expect(unit(state, "ann")).toMatchObject({ hp: 5, maxHp: sheet.maxHp });
    state = must(state, { type: "dev", by: "ann", dev: { op: "end_fight" } });
    expect(state.encounter).toBeNull();
    state = must(state, { type: "join", hero: better });
    expect(unit(state, "ann")).toMatchObject({ hp: better.maxHp, maxHp: better.maxHp });
    // Hurt by the ground since, say: 4 HP short before and after, whichever way the max goes.
    unit(state, "ann").hp -= 4;
    state = must(state, { type: "join", hero: sheet });
    expect(unit(state, "ann").hp).toBe(sheet.maxHp - 4);
    state = must(state, { type: "join", hero: better });
    expect(unit(state, "ann").hp).toBe(better.maxHp - 4);
    // And never put down by it.
    unit(state, "ann").hp = 2;
    state = must(state, { type: "join", hero: { ...sheet, maxHp: 10 } });
    expect(unit(state, "ann")).toMatchObject({ hp: 1, down: false });
  });

  it("keeps a hero whose player leaves in the middle of a fight in it", () => {
    let { state } = pair();
    state = must(state, { type: "away", player: "ann", away: true });
    expect(state.encounter!.order).toContain("ann");
  });

  it("keeps its own rules through whole fights where heroes run off and get caught again", () => {
    let ran = 0;
    for (let seed = 0; seed < 8; seed++) {
      let state = createZone("RUN", `run-${seed}`, zoneOptions({ size: "small", biome: (["meadow", "caves"] as const)[seed % 2], groups: 2, party: 2, clear: 3, obstacles: 1, elevation: 1 }));
      state = must(state, { type: "join", hero: standInHero("rogue", "ann", 3)! });
      state = must(state, { type: "join", hero: standInHero("paladin", "bo", 3)! });
      const dice = makeRng(seed + 1);
      const check = () => {
        const where = `seed ${seed}`;
        // No hex holds more than it has room for (the dead take up none), and none holds fighters of both sides.
        const crowd = new Map<string, number>();
        const sides = new Map<string, Set<string>>();
        for (const u of state.units) {
          if (isDead(u)) continue;
          crowd.set(posKey(u.pos), (crowd.get(posKey(u.pos)) ?? 0) + 1);
          sides.set(posKey(u.pos), (sides.get(posKey(u.pos)) ?? new Set()).add(u.side));
        }
        expect(Math.max(...crowd.values()), where).toBeLessThanOrEqual(HEX_ROOM);
        expect(Math.max(...[...sides.values()].map((s) => s.size)), where).toBe(1);
        const enc = state.encounter;
        if (!enc) return;
        // A turn is one fighter's alone.
        expect(enc.acting.length, where).toBeLessThanOrEqual(1);
        for (const id of enc.acting) expect(enc.order, where).toContain(id);
        for (const id of enc.fled ?? []) expect(enc.order, where).not.toContain(id);
        expect(enc.resume, where).toBeUndefined();
        expect(enc.order.some((id) => unit(state, id).side === "hero"), where).toBe(true);
      };
      for (let step = 0; step < 150; step++) {
        if (!state.units.some((u) => u.side === "enemy" && !u.down)) break;
        for (const id of ["ann", "bo"]) {
          const me = unit(state, id);
          if (me.down) continue;
          const enc = state.encounter;
          const fighting = !!enc?.order.includes(id);
          if (fighting && (!enc!.acting.includes(id) || enc!.done.includes(id))) continue;
          const foes = state.units.filter((u) => u.side === "enemy" && !u.down && (!fighting || enc!.order.includes(u.id)));
          if (fighting && dice.int(1, 3) === 1) {
            // Run: as far from them as this turn goes (blows and all), then off, if that got clear.
            const reach = zoneReach(state, me, moveLeft(enc!.budgets[id]));
            const far = (p: HexPos) => Math.min(...foes.map((f) => hexDistance(f.pos, p)));
            const spot = [...reach.values()].filter((r) => r.stop).sort((a, b) => far(b.pos) - far(a.pos))[0];
            if (spot && spot.cost > 0) state = must(state, { type: "move", by: id, unit: id, to: spot.pos });
            check();
            const out = stepZone(state, flee(id));
            if (out.ok) {
              state = out.state;
              ran += 1;
              check();
              continue;
            }
            if (unit(state, id).down || !state.encounter?.budgets[id]) continue;
          }
          const now = unit(state, id);
          const target = foes.sort((a, b) => hexDistance(a.pos, now.pos) - hexDistance(b.pos, now.pos))[0];
          if (!target) continue;
          const ability = now.abilities[0];
          let tried = stepZone(state, { type: "use", by: id, unit: id, ability, target: target.id });
          if (!tried.ok) {
            const me = now;
            const reach = zoneReach(state, me, state.encounter?.order.includes(id) ? (state.encounter.budgets[id]?.move ?? 0) : 12);
            const spot = [...reach.values()].filter((r) => r.stop).sort((a, b) => hexDistance(a.pos, target.pos) - hexDistance(b.pos, target.pos) || a.cost - b.cost)[0];
            if (spot && hexDistance(spot.pos, target.pos) < hexDistance(me.pos, target.pos)) state = must(state, { type: "move", by: id, unit: id, to: spot.pos });
            tried = stepZone(state, { type: "use", by: id, unit: id, ability, target: target.id });
          }
          if (tried.ok) state = tried.state;
          check();
          if (state.encounter?.acting.includes(id) && !state.encounter.done.includes(id)) state = must(state, { type: "end_turn", by: id, unit: id });
          check();
        }
        if (state.encounter && !state.encounter.acting.some((id) => !state.encounter!.done.includes(id))) state = must(state, { type: "timeout" });
        check();
      }
    }
    expect(ran).toBeGreaterThan(0);
  }, 60_000);
});
