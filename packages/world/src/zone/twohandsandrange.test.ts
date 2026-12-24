// What range adds to, what a two-handed weapon leaves no hand for, a bite that is worse in web, and how a fight leaves
// everyone on the map (abilityscale.ts aimedOff, aim.ts checkLight, combat.ts againstMods, zone.ts aftermath).

import { describe, expect, it } from "vitest";
import { at, fails, flatBoard, has, must, standEnemy, standHero, unit } from "../test/zoneBoard";
import { ENEMIES } from "../content";
import { TRAITS, comesAt } from "../gear/traits";
import { posKey } from "@heylets/core";
import { makeRng } from "../rng";
import { effectOf } from "./spec";
import { tacticFor } from "./abilityscale";
import { ENEMY_ABILITIES } from "./enemyabilities";
import { enemyAct } from "./combat";
import { unitStrike } from "./enemystats";
import { placeSurface } from "./surfaces";
import type { Ctx } from "./engine";
import type { ZoneEvent, ZoneState } from "./types";

const ctxOf = (state: ZoneState, seed = 1): Ctx => ({ state: structuredClone(state), rng: makeRng(seed), events: [] as ZoneEvent[], effects: [] });

function facing(kind: string) {
  let state = flatBoard({ rng: 12345, start: at(1, 6), options: { party: 1 }, flags: { shareTurns: true } });
  state.aiOff = true;
  Object.assign(standHero(state, "ann", at(6, 6), { classId: "paladin", level: 1, abilities: ["bash"], items: { torch: 1 } }), { hp: 900, maxHp: 900 });
  const foe = standEnemy(state, kind, at(7, 6), "g1", { hp: 900, maxHp: 900 }).id;
  state = must(state, { type: "dev", by: "ann", dev: { op: "start_fight" } });
  return { state, foe };
}

describe("what adds to range", () => {
  const plain = { stats: undefined, level: 1 };
  const far = { ...plain, traits: { far_range: 2 } };
  it.each(["star_cluster", "summon_sea_turtle", "stone_wall"])("adds to %s, which is aimed some way off", (id) => {
    expect(tacticFor(far, id).range).toBe(tacticFor(plain, id).range + 2);
  });
  it.each(["momentum", "smugglers_route"])("takes %s further, and not only its aim", (id) => {
    expect(effectOf(tacticFor(far, id), "blink")!.range).toBe(effectOf(tacticFor(plain, id), "blink")!.range + 2);
  });
  it.each(["block", "beacon_aura", "low_tide"])("does nothing for %s, which is round its user", (id) => {
    expect(tacticFor(far, id)).toEqual(tacticFor(plain, id));
  });
});

describe("a weapon for both hands", () => {
  it("leaves none for a torch", () => {
    const state = flatBoard({ rng: 1, start: at(1, 1), options: { party: 1 } });
    const ann = standHero(state, "ann", at(4, 4), { classId: "mage", level: 1, abilities: ["shock"], items: { torch: 1 } });
    ann.bothHands = true;
    expect(fails(state, { type: "light", by: "ann", unit: "ann" })).toMatch(/both hands/);
    delete ann.bothHands;
    expect(unit(must(state, { type: "light", by: "ann", unit: "ann" }), "ann").torch).toBeGreaterThan(0);
  });
});

describe("the spiders", () => {
  it("a Webweaver's bite does a fifth more to whoever stands in web, and poisons nobody", () => {
    const { state, foe } = facing("spider");
    let seen = 0;
    for (const web of [false, true]) {
      for (let seed = 1; seed <= 40; seed++) {
        const ctx = ctxOf(state, seed);
        if (web) placeSurface(ctx, [at(6, 6)], "web", 5, null);
        const spider = unit(ctx.state, foe);
        enemyAct(ctx, spider, unitStrike(ctx.state, spider, "venomous_bite")!, unit(ctx.state, "ann"));
        expect(has(ctx.state, "ann", "poisoned")).toBe(false);
        const hit = ctx.events.find((e): e is Extract<ZoneEvent, { t: "hit" }> => e.t === "hit" && e.target === "ann");
        if (!hit?.dice || hit.dice.weak || hit.dice.crit) continue;
        seen++;
        const extra = hit.dice.mods?.find((m) => m.name === "On web")?.n ?? 0;
        expect(extra).toBe(web ? Math.floor((hit.dice.total - extra) * 0.2 + 1e-9) : 0);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
  it("a Broodmother's bite asks a save against Venom, and a spiderling's none", () => {
    expect(ENEMY_ABILITIES.impaling_fang.bySave?.full).toContainEqual(expect.objectContaining({ effect: "venom" }));
    expect(ENEMY_ABILITIES.spiderling_bite.saveOr).toBeUndefined();
  });
  it("the Giant Spider goes by Webweaver", () => {
    expect(ENEMIES.spider.name).toBe("Webweaver");
  });
});

describe("the end of a fight", () => {
  it("leaves every hero on the map whole, one who never fought too, and no fire under them", () => {
    const { state } = facing("bandit");
    const bea = standHero(state, "bea", at(1, 1), { classId: "mage", level: 1, abilities: ["shock"], items: {} });
    bea.hp = 1;
    unit(state, "ann").hp = 5;
    const ctx = ctxOf(state);
    placeSurface(ctx, [at(1, 1)], "fire", 5, null);
    const over = must(ctx.state, { type: "dev", by: "ann", dev: { op: "end_fight" } });
    expect(over.encounter).toBeNull();
    for (const id of ["ann", "bea"]) expect(unit(over, id).hp).toBe(unit(over, id).maxHp);
    expect(Object.values(over.surfaces).some((s) => s.kind === "fire")).toBe(false);
  });
  it("leaves no fire where the heroes wake after losing one", () => {
    const { state } = facing("bandit");
    unit(state, "ann").hp = 0;
    unit(state, "ann").down = true;
    const ctx = ctxOf(state);
    placeSurface(ctx, [state.start], "fire", 5, null);
    const over = must(ctx.state, { type: "timeout" });
    expect(over.encounter).toBeNull();
    expect(unit(over, "ann").pos).toEqual(state.start);
    expect(over.surfaces[posKey(state.start)]).toBeUndefined();
  });
});

it("a lamp comes at uncommon and no other rarity", () => {
  expect(TRAITS.lamp).toBeDefined();
  expect((["uncommon", "rare", "epic", "legendary"] as const).filter((r) => comesAt("lamp", r))).toEqual(["uncommon"]);
});
