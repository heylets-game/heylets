import { describe, expect, it } from "vitest";
import { at, fails, inAFight, must, standEnemy as enemy, unit } from "../test/zoneBoard";
import { posKey } from "@heylets/core";
import type { ZoneEvent } from "./types";
import { board, hero, paint, duel } from "./testkit";

// ---------- the ground ----------

describe("surfaces", () => {
  it("hurts and poisons whoever walks into poison, and wears off after its rounds", () => {
    let { state } = duel("dummy", "paladin", at(4, 6), at(8, 6));
    state = paint(state, "poison", [at(6, 6)]);
    const hp = unit(state, "ann").hp;
    const events: ZoneEvent[] = [];
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(6, 6) }, events);
    expect(unit(state, "ann").hp).toBeLessThan(hp);
    expect(unit(state, "ann").conditions.some((c) => c.kind === "poisoned")).toBe(true);
    expect(events.some((e) => e.t === "tick" && e.kind === "poison")).toBe(true);
    const rounds = state.surfaces[posKey(at(6, 6))].rounds;
    const round = state.encounter!.round;
    while (state.encounter && state.encounter.round < round + rounds) state = must(state, { type: "timeout" });
    expect(state.surfaces[posKey(at(6, 6))]).toBeUndefined();
  });

  it("runs fire through every joined hex of oil", () => {
    let state = board();
    state = paint(state, "oil", [at(5, 6), at(6, 6), at(7, 6), at(10, 2)]);
    state = paint(state, "fire", [at(5, 6)]);
    for (const p of [at(5, 6), at(6, 6), at(7, 6)]) expect(state.surfaces[posKey(p)].kind).toBe("fire");
    expect(state.surfaces[posKey(at(10, 2))].kind).toBe("oil");
  });

  it("sets poison off as a burst that hurts whoever stands in it", () => {
    let state = board();
    const ann = hero(state, "ann", "paladin", at(6, 6));
    // In a fight: out of one the ground does no harm (engine.ts inPlay).
    inAFight(state, "ann", enemy(state, "dummy", at(12, 2)).id);
    state = paint(state, "poison", [at(6, 6), at(7, 6)]);
    const hp = unit(state, "ann").hp;
    const events: ZoneEvent[] = [];
    state = must(state, { type: "dev", by: "dev", dev: { op: "paint", kind: "fire", hexes: [at(7, 6)] } }, events);
    expect(events.some((e) => e.t === "burst")).toBe(true);
    expect(state.surfaces[posKey(at(6, 6))].kind).toBe("fire");
    expect(unit(state, "ann").hp).toBeLessThan(hp);
    expect(ann.id).toBe("ann");
  });

  it("puts fire out with water, freezes water, and melts ice", () => {
    let state = board();
    state = paint(state, "fire", [at(5, 6)]);
    state = paint(state, "water", [at(5, 6)]);
    expect(state.surfaces[posKey(at(5, 6))]).toBeUndefined();
    state = paint(state, "water", [at(5, 6)]);
    state = paint(state, "ice", [at(5, 6)]);
    expect(state.surfaces[posKey(at(5, 6))].kind).toBe("ice");
    state = paint(state, "fire", [at(5, 6)]);
    expect(state.surfaces[posKey(at(5, 6))].kind).toBe("water");
  });

  it("makes oil cost a step more, and soaks whoever crosses water so they cannot burn", () => {
    let { state } = duel("dummy", "paladin", at(4, 6), at(9, 6));
    state = paint(state, "oil", [at(6, 6)]);
    state = paint(state, "water", [at(7, 6)]);
    state = paint(state, "fire", [at(8, 5)]);
    state.encounter!.budgets.ann.move = 10;
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(6, 6) });
    expect(state.encounter!.budgets.ann.move).toBe(10 - 2);
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(7, 6) });
    expect(unit(state, "ann").conditions.some((c) => c.kind === "wet")).toBe(true);
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(8, 5) });
    expect(unit(state, "ann").conditions.some((c) => c.kind === "burning")).toBe(false);
  });

  it("makes slime cost a step more and slow whoever walks in; fire burns it off and water washes it away", () => {
    let { state } = duel("dummy", "paladin", at(4, 6), at(9, 6));
    state = paint(state, "slime", [at(6, 6)]);
    state.encounter!.budgets.ann.move = 10;
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(6, 6) });
    // A step onto it costs two, and the slowing halves what is left.
    expect(state.encounter!.budgets.ann.move).toBe(Math.floor((10 - 2) / 2));
    expect(unit(state, "ann").conditions.some((c) => c.kind === "slowed")).toBe(true);
    let ground = board();
    ground = paint(ground, "slime", [at(5, 6), at(6, 6)]);
    ground = paint(ground, "fire", [at(5, 6)]);
    expect(ground.surfaces[posKey(at(5, 6))]).toMatchObject({ kind: "fire", rounds: 1 });
    // Fire does not run along slime as it does along oil.
    expect(ground.surfaces[posKey(at(6, 6))].kind).toBe("slime");
    ground = paint(ground, "water", [at(6, 6)]);
    expect(ground.surfaces[posKey(at(6, 6))]).toBeUndefined();
    // Slime thrown on a fire smothers it.
    ground = paint(ground, "fire", [at(8, 6)]);
    ground = paint(ground, "slime", [at(8, 6)]);
    expect(ground.surfaces[posKey(at(8, 6))]).toBeUndefined();
  });

  it("leaves those an acid flask splashes Exposed unless they dodge, and lays a slick where a slime flask lands", () => {
    let state = board();
    state.aiOff = true;
    hero(state, "ann", "paladin", at(3, 6)).items = { acid: 1, slime: 1 };
    const foes = [enemy(state, "dummy", at(8, 6)), enemy(state, "dummy", at(9, 6)), enemy(state, "dummy", at(8, 7))];
    const events: ZoneEvent[] = [];
    state = must(state, { type: "throw", by: "ann", unit: "ann", item: "acid", at: foes[0].pos }, events);
    expect(unit(state, "ann").items.acid ?? 0).toBe(0);
    for (const f of foes) {
      const save = events.find((e) => e.t === "roll" && e.roll.kind === "save" && e.roll.id === f.id);
      expect(save).toBeDefined();
      const exposed = unit(state, f.id).conditions.some((c) => c.kind === "exposed");
      expect(exposed).toBe(save!.t === "roll" && !save!.roll.ok);
    }
    expect(events.some((e) => e.t === "hit" && e.what === "throw:acid")).toBe(true);
    state = must(state, { type: "throw", by: "ann", unit: "ann", item: "slime", at: at(6, 3) });
    expect(state.surfaces[posKey(at(6, 3))]).toMatchObject({ kind: "slime", rounds: 3 });
  });

  it("lays poison where a flask lands, and starts the fight if it lands on a group", () => {
    let state = board();
    state.aiOff = true;
    hero(state, "ann", "paladin", at(3, 6));
    const wolf = enemy(state, "wolf", at(8, 6));
    const events: ZoneEvent[] = [];
    state = must(state, { type: "throw", by: "ann", unit: "ann", item: "poison", at: wolf.pos }, events);
    expect(state.surfaces[posKey(wolf.pos)].kind).toBe("poison");
    expect(Object.keys(state.surfaces)).toHaveLength(7);
    expect(unit(state, "ann").items.poison).toBe(1);
    expect(unit(state, wolf.id).conditions.some((c) => c.kind === "poisoned")).toBe(true);
    expect(state.encounter).not.toBeNull();
    // Laid on open ground with nobody near, it starts nothing.
    let quiet = board();
    hero(quiet, "ann", "paladin", at(3, 6));
    enemy(quiet, "wolf", at(14, 6));
    quiet = must(quiet, { type: "throw", by: "ann", unit: "ann", item: "poison", at: at(6, 6) });
    expect(quiet.encounter).toBeNull();
    expect(fails(quiet, { type: "throw", by: "ann", unit: "ann", item: "poison", at: at(15, 2) })).toMatch(/Too far/);
  });
});
