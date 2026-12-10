// The class passives in a fight (classpassives.ts CLASS_PASSIVES): what each does, held as a hero holds them.

import { describe, expect, it } from "vitest";
import type { HexPos } from "@heylets/core";
import { at, flatBoard, inAFight, standEnemy, standHero } from "../test/zoneBoard";
import { CLASS_PASSIVE_TUNING } from "../classpassives";
import { makeRng } from "../rng";
import { auraSaves, damage, grownBy, type Ctx } from "./engine";
import type { Unit, ZoneState } from "./types";

const board = (): ZoneState => flatBoard({ rng: 12345, start: at(1, 1), options: { party: 1 }, flags: { aiOff: true } });
const hero = (state: ZoneState, id: string, pos: HexPos): Unit => standHero(state, id, pos, { classId: "paladin", level: 5, abilities: ["bash"], items: {} });
const foe = (state: ZoneState, id: string, pos: HexPos): Unit => {
  const u = standEnemy(state, "bandit", pos, "g1", { hp: 100, maxHp: 100 });
  u.id = id;
  return u;
};
const fighting = (state: ZoneState, seed = 3): Ctx => {
  inAFight(state, ...state.units.map((u) => u.id));
  return { state, rng: makeRng(seed), events: [], effects: [] };
};
const holyHeals = (ctx: Ctx) => ctx.events.filter((e) => e.t === "heal" && e.what === "holy_strikes");

describe("Holy Strikes", () => {
  /** Ann holds it; bo and cy are near her, dan too far. */
  function party() {
    const state = board();
    const ann = hero(state, "ann", at(5, 6));
    ann.passives = ["holy_strikes"];
    const bo = hero(state, "bo", at(7, 6));
    const cy = hero(state, "cy", at(8, 6));
    const dan = hero(state, "dan", at(12, 6));
    const b1 = foe(state, "b1", at(5, 7));
    const b2 = foe(state, "b2", at(4, 7));
    return { state, ann, bo, cy, dan, b1, b2 };
  }

  it("heals the ally within 3 hexes with the least HP, once each use of an ability however many it hurts", () => {
    const { state, ann, bo, cy, dan, b1, b2 } = party();
    Object.assign(bo, { hp: 20, maxHp: 40 });
    Object.assign(cy, { hp: 10, maxHp: 40 });
    Object.assign(dan, { hp: 1, maxHp: 40 });
    ann.hp = 1;
    const ctx = fighting(state);
    damage(ctx, b1, 5, { actor: "ann", what: "bash" });
    damage(ctx, b2, 5, { actor: "ann", what: "bash" });
    const heals = holyHeals(ctx);
    expect(heals.map((e) => e.t === "heal" && e.target)).toEqual(["cy"]);
    // Grown with her Vitality and Wisdom, as she stands.
    expect(grownBy(ann, CLASS_PASSIVE_TUNING.holyStrikes.heal, "heal")).toBeGreaterThanOrEqual(CLASS_PASSIVE_TUNING.holyStrikes.heal.base);
    // Another ability in the same action is another use.
    damage(ctx, b1, 5, { actor: "ann", what: "cleave" });
    expect(holyHeals(ctx)).toHaveLength(2);
  });

  it("passes over an ally at 90% of their max HP or more while there is anyone else", () => {
    const { state, bo, cy, dan } = party();
    Object.assign(bo, { hp: 36, maxHp: 40 });
    Object.assign(cy, { hp: 39, maxHp: 100 });
    dan.hp = dan.maxHp;
    const ctx = fighting(state);
    damage(ctx, state.units.find((u) => u.id === "b1")!, 5, { actor: "ann", what: "bash" });
    expect(holyHeals(ctx).map((e) => e.t === "heal" && e.target)).toEqual(["cy"]);
  });

  it("heals one at 90% or more when nobody else is in reach", () => {
    const { state, bo, cy } = party();
    Object.assign(bo, { hp: 37, maxHp: 40 });
    Object.assign(cy, { hp: 38, maxHp: 40 });
    const ctx = fighting(state);
    damage(ctx, state.units.find((u) => u.id === "b1")!, 5, { actor: "ann", what: "bash" });
    expect(holyHeals(ctx).map((e) => e.t === "heal" && e.target)).toEqual(["bo"]);
  });

  it("is not set off by harm that is not an ability's, or that hurts nobody", () => {
    const { state, bo } = party();
    bo.hp = 1;
    const ctx = fighting(state);
    damage(ctx, state.units.find((u) => u.id === "b1")!, 5, { actor: "ann", what: "burning" });
    expect(holyHeals(ctx)).toHaveLength(0);
  });
});

describe("Greater Auras", () => {
  it("a gear aura reaches a hex further", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6));
    ann.passives = ["lamplight"];
    const bo = hero(state, "bo", at(7, 6));
    fighting(state);
    expect(auraSaves(state, bo)).toEqual([]);
    ann.passives = ["lamplight", "greater_auras"];
    expect(auraSaves(state, bo)).toEqual([{ name: "Lamplight", n: 1 }]);
  });
});
