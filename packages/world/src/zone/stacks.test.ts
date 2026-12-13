import { describe, expect, it } from "vitest";
import { at, flatBoard, inAFight, standEnemy } from "../test/zoneBoard";
import { ABILITIES, EFFECT_TICK, STACK_TURNS, isStacking, type Inflict } from "../content";
import { makeRng } from "../rng";
import { addCondition, addStacks, heal, tickStacks, type Ctx } from "./engine";
import { burnOf, countDown, heldCut } from "./unitstate";
import { GEAR_PASSIVES } from "../gear/passives";
import { ENEMY_ABILITIES } from "./enemyabilities";
import { abilityStrikes } from "./enemystats";
import { FIRE_TILE_DAMAGE, placeSurface, standInSurface } from "./surfaces";
import type { Unit } from "./types";

describe("stacking Bleeding and Burning", () => {
  const setUp = () => {
    const state = flatBoard({ rng: 1, start: at(1, 1), options: { party: 1 }, flags: { aiOff: true } });
    const foe = standEnemy(state, "dummy", at(6, 6), "g1", { hp: 500, maxHp: 500 });
    inAFight(state, foe.id);
    const ctx: Ctx = { state, rng: makeRng(1), events: [], effects: [] };
    return { ctx, foe };
  };
  const cond = (u: Unit, kind: string) => u.conditions.find((c) => c.kind === kind);

  it("lasts as long as it always does, whatever leaves it: Bleeding 3 turns, Burning 2", () => {
    const { ctx, foe } = setUp();
    addCondition(ctx, foe, "bleeding", 9);
    addCondition(ctx, foe, "burning", 9);
    expect(cond(foe, "bleeding")).toMatchObject({ rounds: STACK_TURNS.bleeding, amount: 1 });
    expect(cond(foe, "burning")).toMatchObject({ rounds: STACK_TURNS.burning, amount: 1 });
    // No ability says how long one lasts.
    const left: (Inflict | undefined)[] = [
      ...Object.values(ABILITIES).flatMap((a) => [a.saveOr, a.targetEffect, a.selfEffect]),
      ...Object.values(ENEMY_ABILITIES).map((a) => a.saveOr),
    ];
    for (const what of left) if (what && isStacking(what.effect)) expect("turns" in what, what.effect).toBe(false);
  });

  it("an enemy's Bleeding and Burning take more a turn with its tier, in as many stacks as ever", () => {
    const strike = (id: string, tier: number) => abilityStrikes([id], tier)[0];
    expect(strike("searing_bite", 1).saveOr).toEqual({ effect: "burning" });
    expect(strike("searing_bite", 10).saveOr).toEqual({ effect: "burning", tick: 14 });
    expect(strike("savage_bite", 10)).toMatchObject({ saveOr: { effect: "bleeding", stacks: 2, tick: 9 }, bySave: { weak: [{ effect: "bleeding", tick: 9 }] } });
    expect(strike("ink_spit", 10).saveOr).toEqual(ENEMY_ABILITIES.ink_spit.saveOr);
    expect(strike("wolf_lunge", 10).saveOr).toEqual(ENEMY_ABILITIES.wolf_lunge.saveOr);
  });

  it("each stack keeps what it was laid with, whoever lays more, and they are felt together", () => {
    const { ctx, foe } = setUp();
    addStacks(ctx, foe, "burning", 1, { tick: 7 });
    countDown(foe);
    placeSurface(ctx, [foe.pos], "fire", 5, null, { tick: 1 });
    expect(burnOf(foe)).toBe(7 + 4);
    const was = foe.hp;
    tickStacks(ctx, foe);
    expect(was - foe.hp).toBe(11);
    expect(ctx.events.filter((e) => e.t === "tick").at(-1)).toMatchObject({ amount: 11, parts: [{ tick: 7 }, { tick: 4 }] });
    // The first burns out, and only the ground's is left.
    countDown(foe);
    expect(burnOf(foe)).toBe(4);
  });

  it("a shield held takes its share off what Burning does, and the tick says how much, as a hit does", () => {
    const { ctx, foe } = setUp();
    foe.passives = ["shield"];
    addStacks(ctx, foe, "burning", 1, { tick: 20 });
    const was = foe.hp;
    tickStacks(ctx, foe);
    const kept = heldCut(foe, 20);
    expect(was - foe.hp).toBe(kept);
    expect(ctx.events.filter((e) => e.t === "tick").at(-1)).toMatchObject({ amount: kept, cut: [{ name: GEAR_PASSIVES.shield.name, n: 20 - kept }] });
    // Without one, nothing is cut, and the tick says nothing of it.
    foe.passives = undefined;
    tickStacks(ctx, foe);
    expect(ctx.events.filter((e) => e.t === "tick").at(-1)).not.toHaveProperty("cut");
  });

  it("healing closes the Bleeding that takes the most", () => {
    const { ctx, foe } = setUp();
    addStacks(ctx, foe, "bleeding", 1, { tick: 3 });
    addStacks(ctx, foe, "bleeding", 1, { tick: 9 });
    addStacks(ctx, foe, "bleeding", 1, { tick: 2 });
    foe.hp -= 10;
    heal(ctx, foe, 1, { actor: null, what: "test" });
    expect(cond(foe, "bleeding")?.stacks?.map((s) => s.tick)).toEqual([3, 2]);
  });

  it("a new stack of Bleeding starts every stack's count over, and each stack bleeds", () => {
    const { ctx, foe } = setUp();
    addStacks(ctx, foe, "bleeding");
    countDown(foe);
    countDown(foe);
    expect(cond(foe, "bleeding")).toMatchObject({ rounds: 1, amount: 1 });
    addStacks(ctx, foe, "bleeding");
    expect(cond(foe, "bleeding")).toMatchObject({ rounds: STACK_TURNS.bleeding, amount: 2 });
    const was = foe.hp;
    tickStacks(ctx, foe);
    expect(was - foe.hp).toBe(2 * EFFECT_TICK.bleeding);
  });

  it("any healing closes one stack of Bleeding", () => {
    const { ctx, foe } = setUp();
    addStacks(ctx, foe, "bleeding", 2);
    foe.hp -= 10;
    heal(ctx, foe, 1, { actor: null, what: "test" });
    expect(cond(foe, "bleeding")).toMatchObject({ amount: 1 });
    heal(ctx, foe, 1, { actor: null, what: "test" });
    expect(cond(foe, "bleeding")).toBeUndefined();
  });

  it("each stack of Burning keeps its own count, and goes out on its own", () => {
    const { ctx, foe } = setUp();
    addStacks(ctx, foe, "burning");
    countDown(foe);
    addStacks(ctx, foe, "burning");
    expect(cond(foe, "burning")).toMatchObject({ rounds: STACK_TURNS.burning, amount: 2 });
    expect(burnOf(foe)).toBe(2 * EFFECT_TICK.burning);
    // The first stack burns out; the second burns on.
    countDown(foe);
    expect(cond(foe, "burning")).toMatchObject({ rounds: 1, amount: 1 });
    countDown(foe);
    expect(cond(foe, "burning")).toBeUndefined();
  });

  it("fire on the ground does a little every time, but its Burning does not pile up", () => {
    const { ctx, foe } = setUp();
    // Fire set under it catches it at once.
    placeSurface(ctx, [foe.pos], "fire", 5, null);
    expect(cond(foe, "burning")).toMatchObject({ amount: 1 });
    const was = foe.hp;
    standInSurface(ctx, foe);
    standInSurface(ctx, foe);
    expect(was - foe.hp).toBe(2 * FIRE_TILE_DAMAGE);
    expect(cond(foe, "burning")).toMatchObject({ amount: 1 });
  });

  it("more fire starts the Burning it left over, at the hotter of the two, and never adds to it", () => {
    const { ctx, foe } = setUp();
    const step = (q: number, tick?: number) => {
      foe.pos = at(q, 6);
      placeSurface(ctx, [foe.pos], "fire", 5, null, tick ? { tick } : undefined);
    };
    step(6);
    countDown(foe);
    expect(cond(foe, "burning")).toMatchObject({ rounds: 1, amount: 1 });
    step(7, 5);
    expect(cond(foe, "burning")).toMatchObject({ rounds: STACK_TURNS.burning, amount: 1 });
    expect(burnOf(foe)).toBe(EFFECT_TICK.burning + 5);
    countDown(foe);
    // Cooler fire starts it over too, and leaves it as hot.
    step(8);
    expect(cond(foe, "burning")).toMatchObject({ rounds: STACK_TURNS.burning, amount: 1 });
    expect(burnOf(foe)).toBe(EFFECT_TICK.burning + 5);
    // Again in the same breath: nothing is different, so nothing is said of it.
    const said = ctx.events.filter((e) => e.t === "condition").length;
    standInSurface(ctx, foe);
    expect(ctx.events.filter((e) => e.t === "condition")).toHaveLength(said);
  });

  it("more fire leaves Burning from anything else on its own count", () => {
    const { ctx, foe } = setUp();
    addStacks(ctx, foe, "burning", 1, { tick: 7 });
    placeSurface(ctx, [foe.pos], "fire", 5, null);
    countDown(foe);
    standInSurface(ctx, foe);
    expect(cond(foe, "burning")?.stacks?.map((s) => s.rounds)).toEqual([1, STACK_TURNS.burning]);
  });

  it("Burning from anything else stacks with the ground's, whichever came first", () => {
    const { ctx, foe } = setUp();
    addStacks(ctx, foe, "burning", 2);
    placeSurface(ctx, [foe.pos], "fire", 5, null);
    expect(cond(foe, "burning")).toMatchObject({ amount: 3 });
    addStacks(ctx, foe, "burning");
    standInSurface(ctx, foe);
    expect(cond(foe, "burning")).toMatchObject({ amount: 4 });
  });
});
