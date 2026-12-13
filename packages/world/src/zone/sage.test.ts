import { describe, expect, it } from "vitest";
import { at, fails, has, must, standEnemy as enemy, unit } from "../test/zoneBoard";
import { hexDistance, posKey, type HexPos } from "@heylets/core";
import { ABILITIES, EFFECT_TICK } from "../content";
import { makeRng } from "../rng";
import { courseFor } from "./movement";
import { abilityArea } from "./aim";
import { walk } from "./combat";
import { addCondition, addStacks, damage, type Ctx } from "./engine";
import { attackContext, burnOf } from "./unitstate";
import { damageShares } from "./numbers";
import { chartOf, constellationLinks } from "./stars";
import { zoneReach } from "./geometry";
import { ACTION_AP, AP_TURN, CHART, BONUS_AP, tacticOf } from "./kit";
import { clusterHexes } from "./aim";
import { poolFor } from "../classabilities";
import type { ZoneAction, ZoneEvent, ZoneState } from "./types";
import { board, hero, provoke, use, nextTurn, untilHit, failedSave } from "./testkit";

describe("the Sage's stars", () => {
  const ALL = ["falling_star", "constellation", "new_moon", "chart_a_course", "north_star", "star_cluster", "great_comet", "motes_of_light", "destiny", "meteor_shower"];
  /**
   * A Sage (ann) with a crewmate 3 hexes along row 6 (bo) and another 3 past him (cy), in a fight with `foes` (dummies,
   * with HP to spare). The three heroes share one turn, and it is theirs.
   */
  function party(foes: HexPos[] = [at(14, 10)]) {
    let state = board();
    state.aiOff = true;
    hero(state, "ann", "sage", at(5, 6)).abilities = [...ALL];
    hero(state, "bo", "paladin", at(8, 6));
    hero(state, "cy", "mage", at(11, 6));
    const ids = foes.map((pos) => {
      const e = enemy(state, "dummy", pos);
      e.hp = e.maxHp = 500;
      return e.id;
    });
    state = provoke(state);
    const enc = state.encounter!;
    enc.order = ["ann", "bo", "cy", ...ids];
    Object.assign(enc.init, { ann: 20, bo: 19, cy: 18 }, Object.fromEntries(ids.map((id) => [id, 1])));
    while (!["ann", "bo", "cy"].every((id) => state.encounter!.acting.includes(id))) state = must(state, { type: "timeout" });
    return { state, foes: ids };
  }
  const cast = (ability: string, aim: { target?: string; at?: HexPos; hexes?: HexPos[]; targets?: string[] } = {}): ZoneAction => ({ type: "use", by: "ann", unit: "ann", ability, ...aim });
  const hurt = (state: ZoneState, id: string) => unit(state, id).maxHp - unit(state, id).hp;

  it("are all in the Sage's pool", () => {
    expect(poolFor("sage").map((e) => e.id).sort()).toEqual([...ALL].sort());
  });

  it("Meteor Shower: three clumps of 3 hexes up to 6 off, for 4 AP and a cooldown of 5; an enemy in two of them saves once", () => {
    let { state, foes: ids } = party([at(9, 9), at(5, 10)]);
    expect(tacticOf("meteor_shower")).toMatchObject({ cost: 4, range: 6, cooldown: 5, places: 3, clumps: 3 });
    expect(ABILITIES.meteor_shower).toMatchObject({ damage: 7 });
    expect(fails(state, cast("meteor_shower", { hexes: [at(13, 6)] }))).toMatch(/range/i);
    expect(fails(state, cast("meteor_shower", { hexes: [at(9, 9), at(9, 9)] }))).toMatch(/picked already/i);
    // Two clumps round the first foe, one round the second: each in a clump, the first in two.
    const laid = [at(9, 9), at(9, 10), at(5, 10)];
    const area = abilityArea(state, unit(state, "ann"), "meteor_shower", undefined, undefined, undefined, laid);
    expect(new Set(area.map(posKey)).size).toBe(area.length);
    expect(area.length).toBeGreaterThan(3);
    const events: ZoneEvent[] = [];
    state = must(state, cast("meteor_shower", { hexes: laid }), events);
    for (const id of ids) expect(events.filter((e) => e.t === "roll" && e.roll.kind === "save" && e.roll.id === id)).toHaveLength(1);
    expect(events.some((e) => e.t === "roll" && e.roll.kind === "attack")).toBe(false);
    expect(state.encounter!.budgets.ann.ap).toBe(AP_TURN - 4);
  });

  it("Meteor Shower: each clump turns with where in its hex it was aimed, as a clump aimed alone does", () => {
    const { state } = party([at(9, 9)]);
    const ann = unit(state, "ann");
    const middle = at(9, 9);
    const ways = [{ q: 0.3, r: 0 }, { q: 0, r: 0.3 }, { q: -0.3, r: 0.3 }, { q: -0.3, r: 0 }, { q: 0, r: -0.3 }, { q: 0.3, r: -0.3 }];
    const shapes = new Set(ways.map((lean) => abilityArea(state, ann, "meteor_shower", undefined, undefined, undefined, [middle], [lean]).map(posKey).sort().join(" ")));
    expect(shapes.size).toBeGreaterThan(1);
    for (const lean of ways) {
      expect(abilityArea(state, ann, "meteor_shower", undefined, undefined, undefined, [middle], [lean]).map(posKey).sort()).toEqual(clusterHexes(state, ann.pos, middle, 3, lean).map(posKey).sort());
    }
  });

  it("Star Cluster: of two enemies sharing a hex, only the one picked there is struck", () => {
    const { state, foes } = party([at(7, 7), at(7, 7), at(5, 8)]);
    const saves = (events: ZoneEvent[]) => foes.filter((id) => events.some((e) => e.t === "roll" && e.roll.kind === "save" && e.roll.id === id));
    // Picked by id: the second of the pair, and the one alone.
    let events: ZoneEvent[] = [];
    must(state, cast("star_cluster", { hexes: [at(7, 7), at(5, 8)], targets: [foes[1], foes[2]] }), events);
    expect(saves(events)).toEqual([foes[1], foes[2]]);
    // Not named: the first there, and the shared hex picked twice is each of the pair in turn.
    events = [];
    must(state, cast("star_cluster", { hexes: [at(7, 7), at(5, 8)] }), events);
    expect(saves(events)).toEqual([foes[0], foes[2]]);
    events = [];
    must(state, cast("star_cluster", { hexes: [at(7, 7), at(7, 7)] }), events);
    expect(saves(events)).toEqual([foes[0], foes[1]]);
    expect(fails(state, cast("star_cluster", { hexes: [at(7, 7), at(7, 7)], targets: [foes[0], foes[0]] }))).toMatch(/picked already/i);
  });

  it("Meteor Shower: an enemy that fails its save is lit with Guiding Light", () => {
    const { state, foes } = party([at(9, 9)]);
    const hit = untilHit(state, cast("meteor_shower", { hexes: [at(9, 9)] }), foes[0], failedSave);
    expect(has(hit.state, foes[0], "guiding_light")).toBe(true);
  });

  it("Destiny: a hex up to 6 off, not beside the Sage or an ally, for 2 AP and a cooldown of 4", () => {
    const { state } = party();
    expect(tacticOf("destiny")).toMatchObject({ cost: 2, range: 6, cooldown: 4 });
    expect(fails(state, cast("destiny", { at: at(9, 6) }))).toMatch(/near an ally/i);
    expect(fails(state, cast("destiny", { at: at(6, 6) }))).toMatch(/near you/i);
    expect(fails(state, cast("destiny", { at: at(13, 6) }))).toMatch(/range/i);
    const next = must(state, cast("destiny", { at: at(8, 9) }));
    expect(next.weather).toEqual([expect.objectContaining({ kind: "destiny", side: "hero", hexes: [at(8, 9)], rounds: 1 })]);
  });

  it("Destiny: the first ally onto it is Destined, 5% more damage a hex they were from it, for 3 turns, and it is gone", () => {
    let { state } = party();
    const mark = at(8, 9);
    const far = hexDistance(unit(state, "bo").pos, mark);
    expect(far).toBeGreaterThan(1);
    state = must(state, cast("destiny", { at: mark }));
    state = must(state, { type: "move", by: "bo", unit: "bo", to: mark });
    expect(unit(state, "bo").conditions.find((c) => c.kind === "destined")).toMatchObject({ amount: 5 * far, rounds: 3 });
    expect(damageShares(state, unit(state, "bo"))).toContainEqual({ name: "Destined", pct: 5 * far });
    expect(state.weather ?? []).toHaveLength(0);
  });

  it("Guiding Light: anyone attacking a lit enemy has advantage", () => {
    const { state, foes } = party();
    const ctx = () => attackContext(state, unit(state, "bo"), unit(state, foes[0]), { melee: false });
    expect(ctx().adv).toBe(0);
    unit(state, foes[0]).conditions.push({ kind: "guiding_light", rounds: 3 });
    expect(ctx().adv).toBe(1);
    expect(ctx().notes.join(" ")).toMatch(/Guiding Light/);
  });

  it("Falling Star: an Action, 7 hexes, 3 turns to wait; landed, the target burns and is lit for 3 of its turns", () => {
    let landed: ZoneState | null = null;
    for (let seed = 1; seed < 40 && !landed; seed++) {
      let { state, foes } = party([at(12, 6)]);
      state.rng = seed;
      const events: ZoneEvent[] = [];
      state = must(state, cast("falling_star", { target: foes[0] }), events);
      expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - ACTION_AP });
      expect(unit(state, "ann").cooldowns.falling_star).toBe(4);
      if (events.some((e) => e.t === "hit" && e.what === "falling_star")) landed = state;
      else expect(has(state, foes[0], "guiding_light")).toBe(false);
    }
    expect(landed).not.toBeNull();
    const target = landed!.units.find((u) => u.side === "enemy")!;
    expect(target.conditions.find((c) => c.kind === "guiding_light")?.rounds).toBe(3);
    expect(target.conditions.some((c) => c.kind === "burning")).toBe(true);
    // 7 hexes, and no further.
    const { state, foes } = party([at(13, 6)]);
    expect(fails(state, cast("falling_star", { target: foes[0] }))).toMatch(/range/);
  });

  it("Constellation: an Action that sets a star on a hex up to 5 off and links from it ally after ally within 4, the Sage among them; enemies under the star or on the links save for a weak hit and are lit if they fail, the Sage's side untouched", () => {
    // ann at (5,6), bo at (8,6), cy at (11,6). The star at (9,8): bo is nearest, then ann (3 from bo, as cy is, and
    // first by name); cy, 6 from ann, is left out. A foe on the star, one between bo and ann, one off the links altogether.
    const { state, foes } = party([at(9, 8), at(7, 6), at(14, 10)]);
    const star = at(9, 8);
    const links = constellationLinks(state, unit(state, "ann"), star);
    expect(links.map((l) => l.to.id)).toEqual(["bo", "ann"]);
    expect(links[0].from).toEqual(star);
    const ap = state.encounter!.budgets.ann.ap;
    const saves = (events: ZoneEvent[]) => events.flatMap((e) => (e.t === "roll" && e.roll.kind === "save" ? [e.roll] : []));
    const allFail = (events: ZoneEvent[]) => saves(events).length === 2 && saves(events).every((r) => !r.ok);
    const allSave = (events: ZoneEvent[]) => saves(events).length === 2 && saves(events).every((r) => r.ok);
    const failed = untilHit(state, cast("constellation", { at: star }), foes[0], allFail).state;
    expect(failed.encounter!.budgets.ann.ap).toBe(ap - ACTION_AP);
    expect(unit(failed, "ann").cooldowns.constellation).toBe(3);
    for (const id of foes.slice(0, 2)) {
      expect(hurt(failed, id)).toBeGreaterThan(0);
      expect(has(failed, id, "guiding_light")).toBe(true);
    }
    expect(hurt(failed, foes[2])).toBe(0);
    expect(has(failed, foes[2], "guiding_light")).toBe(false);
    for (const id of ["ann", "bo", "cy"]) expect(hurt(failed, id)).toBe(0);
    // Those that brace still take a little, but are not lit.
    const saved = untilHit(state, cast("constellation", { at: star }), foes[0], allSave).state;
    for (const id of foes.slice(0, 2)) {
      expect(hurt(saved, id)).toBeGreaterThan(0);
      expect(has(saved, id, "guiding_light")).toBe(false);
    }
  });

  it("Constellation: the star goes no further than 5 hexes, an ally more than 4 from the last one linked is left out, and with nobody to link it cannot be used", () => {
    let { state } = party();
    expect(fails(state, cast("constellation"))).toMatch(/Pick a hex/);
    expect(fails(state, cast("constellation", { at: at(11, 6) }))).toMatch(/range/);
    // From a star at (1,6): ann at 4 is linked, then bo 3 past her; cy, 3 past bo, too.
    unit(state, "cy").pos = at(13, 6);
    expect(constellationLinks(state, unit(state, "ann"), at(1, 6)).map((l) => l.to.id)).toEqual(["ann", "bo"]);
    // A star with nobody within 4 of it.
    unit(state, "bo").pos = at(13, 7);
    expect(fails(state, cast("constellation", { at: at(5, 1) }))).toMatch(/No ally/);
  });

  it("New Moon: puts out every Guiding Light, striking each lit enemy hard; the unlit are untouched", () => {
    let { state, foes } = party([at(12, 6), at(14, 9), at(2, 10)]);
    expect(fails(state, cast("new_moon"))).toMatch(/No enemy is lit/);
    for (const id of foes.slice(0, 2)) unit(state, id).conditions.push({ kind: "guiding_light", rounds: 3 });
    const ap = state.encounter!.budgets.ann.ap;
    state = must(state, cast("new_moon"));
    expect(state.encounter!.budgets.ann.ap).toBe(ap - 3);
    expect(unit(state, "ann").cooldowns.new_moon).toBe(5);
    for (const id of foes.slice(0, 2)) {
      expect(has(state, id, "guiding_light")).toBe(false);
      expect(hurt(state, id)).toBeGreaterThanOrEqual(10);
    }
    expect(hurt(state, foes[2])).toBe(0);
  });

  it("Chart a Course: 1 AP marking a hex; the Sage's side moves 1 further for each AP, but only on steps toward it", () => {
    let { state } = party();
    const { ap, stride } = state.encounter!.budgets.bo;
    expect(fails(state, cast("chart_a_course", { at: at(14, 6) }))).toMatch(/range/);
    const annAp = state.encounter!.budgets.ann.ap;
    state = must(state, cast("chart_a_course", { at: at(13, 6) }));
    expect(state.encounter!.budgets.ann.ap).toBe(annAp - BONUS_AP);
    expect(chartOf(unit(state, "ann"))).toEqual(at(13, 6));
    expect(state.encounter!.budgets.bo.course).toBe(0);
    // Away from the mark, no further than ever.
    expect(fails(state, { type: "move", by: "bo", unit: "bo", to: at(8 - ap * stride - 1, 6) })).toMatch(/AP you have left/);
    // Toward it, CHART.speed further for each AP, the course's movement spent first. (Up row 6 from bo: cy is passed, the mark is past the end.)
    unit(state, "cy").pos = at(11, 2);
    unit(state, "ann").pos = at(5, 2);
    unit(state, "bo").pos = at(2, 6);
    const far = ap * (stride + CHART.speed);
    expect(fails(state, { type: "move", by: "bo", unit: "bo", to: at(2 + far + 1, 6) })).toMatch(/AP you have left/);
    // One AP's worth: a stride and the course's share of it.
    state = must(state, { type: "move", by: "bo", unit: "bo", to: at(2 + stride + CHART.speed, 6) });
    expect(state.encounter!.budgets.bo).toMatchObject({ ap: ap - 1, course: 0, move: 0 });
    state = must(state, { type: "move", by: "bo", unit: "bo", to: at(2 + far, 6) });
    expect(state.encounter!.budgets.bo).toMatchObject({ ap: 0, move: 0 });
  });

  it("Chart a Course: a way that wanders off and back still gets the course's movement for its steps toward the mark", () => {
    let { state } = party();
    state = must(state, cast("chart_a_course", { at: at(13, 6) }));
    const move = 5;
    // Rock in the way along row 6 a hex past bo: the walk has to go round it, a step off the row and back.
    // (A new array with a new tile in it: a state's tiles are shared from step to step, so one is never changed where it lies.)
    state.map.tiles = state.map.tiles.map((t) => (t.q === at(9, 6).q && t.r === 6 ? { ...t, biome: "rock" } : t));
    unit(state, "cy").pos = at(11, 2);
    const reach = zoneReach(state, unit(state, "bo"), move, undefined, { marks: [at(13, 6)], left: 3 });
    expect(reach.get(posKey(at(10, 6)))?.cost).toBeLessThan(3);
  });

  it("Chart a Course: the mark lasts 4 of the Sage's turns, gives each turn's movement anew, and a new mark replaces it", () => {
    let { state } = party();
    state = must(state, cast("chart_a_course", { at: at(13, 6) }));
    state = nextTurn(state);
    expect(state.encounter!.budgets.bo.course).toBe(0);
    expect(courseFor(state, unit(state, "bo"), state.encounter!.budgets.bo)?.left).toBe(state.encounter!.budgets.bo.ap * CHART.speed);
    // Ready again once 2 more of the Sage's turns have gone by.
    state = nextTurn(state);
    expect(fails(state, cast("chart_a_course", { at: at(2, 6) }))).toMatch(/not ready/);
    state = nextTurn(state);
    state = must(state, cast("chart_a_course", { at: at(2, 6) }));
    expect(unit(state, "ann").conditions.filter((c) => c.kind === "charted")).toHaveLength(1);
    expect(chartOf(unit(state, "ann"))).toEqual(at(2, 6));
    for (let turn = 1; turn <= 4; turn++) state = nextTurn(state);
    expect(chartOf(unit(state, "ann"))).toBeDefined();
    state = nextTurn(state);
    expect(chartOf(unit(state, "ann"))).toBeUndefined();
    expect(state.encounter!.budgets.bo.course).toBeUndefined();
  });

  it("North Star: strikes and lights every enemy beside the ally, then the ally's blows set what they hit Burning", () => {
    let { state, foes } = party([at(9, 6), at(8, 7), at(12, 10)]);
    state = must(state, cast("north_star", { target: "bo" }));
    expect(unit(state, "ann").cooldowns.north_star).toBe(4);
    for (const id of foes.slice(0, 2)) {
      expect(hurt(state, id)).toBeGreaterThan(0);
      expect(has(state, id, "guiding_light")).toBe(true);
      // The star's own blow sets nothing alight.
      expect(has(state, id, "burning")).toBe(false);
    }
    expect(hurt(state, foes[2])).toBe(0);
    expect(unit(state, "bo").conditions.find((c) => c.kind === "north_star")?.rounds).toBe(3);
    // Lit, the blow has advantage; landed, the target burns.
    let burned = false;
    for (let seed = 1; seed < 20 && !burned; seed++) {
      const tryState = structuredClone(state);
      tryState.rng = seed;
      const events: ZoneEvent[] = [];
      const next = must(tryState, { type: "use", by: "bo", unit: "bo", ability: "bash", target: foes[0] }, events);
      if (events.some((e) => e.t === "hit" && e.what === "bash")) burned = has(next, foes[0], "burning");
    }
    expect(burned).toBe(true);
  });

  it("North Star: every blow adds a stack of Burning, and each stack burns", () => {
    const { state, foes } = party();
    const ctx: Ctx = { state, rng: makeRng(3), events: [], effects: [] };
    const target = unit(state, foes[0]);
    addStacks(ctx, target, "burning");
    expect(burnOf(target)).toBe(EFFECT_TICK.burning);
    addCondition(ctx, unit(state, "bo"), "north_star", 3);
    damage(ctx, target, 1, { actor: "bo", what: "bash" });
    expect(burnOf(target)).toBe(2 * EFFECT_TICK.burning);
    damage(ctx, target, 1, { actor: "bo", what: "bash" });
    expect(burnOf(target)).toBe(3 * EFFECT_TICK.burning);
  });
});
