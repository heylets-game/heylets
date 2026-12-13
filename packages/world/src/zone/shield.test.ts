// A shield held in the off hand (gear/passives.ts GEAR_PASSIVES "shield"): the hero takes SHIELD_CUT percent less damage, from
// blows and from what burns or poisons them alike.

import { describe, expect, it } from "vitest";
import { at, flatBoard, standHero } from "../test/zoneBoard";
import { SHIELD_CUT } from "../gear/passives";
import { makeRng } from "../rng";
import { damage, tick, type Ctx } from "./engine";
import type { Unit, ZoneEvent, ZoneState } from "./types";

const board = (): ZoneState => flatBoard({ rng: 1, start: at(1, 1), options: { party: 1 }, flags: { aiOff: true } });
const ctxOf = (state: ZoneState): Ctx => ({ state, rng: makeRng(1), events: [] as ZoneEvent[], effects: [] });
const hero = (state: ZoneState, shield: boolean): Unit => {
  const u = standHero(state, "ann", at(4, 6), { classId: "paladin", level: 1, abilities: ["bash"], items: {} });
  u.hp = u.maxHp = 200;
  if (shield) u.passives = ["shield"];
  return u;
};
const cut = (n: number) => Math.round((n * (100 - SHIELD_CUT)) / 100);

describe("a shield in the off hand", () => {
  it("takes its share off a blow", () => {
    const state = board();
    const u = hero(state, true);
    expect(damage(ctxOf(state), u, 20, { actor: null, what: "test" })).toBe(cut(20));
    expect(u.hp).toBe(200 - cut(20));
    const bare = board();
    expect(damage(ctxOf(bare), hero(bare, false), 20, { actor: null, what: "test" })).toBe(20);
  });

  it("tells what it took off on the hit, with Guarded's share after it", () => {
    const state = board();
    const u = hero(state, true);
    u.conditions.push({ kind: "guarded", rounds: 1 });
    const ctx = ctxOf(state);
    damage(ctx, u, 20, { actor: null, what: "test" });
    const hit = ctx.events.find((e): e is Extract<ZoneEvent, { t: "hit" }> => e.t === "hit")!;
    expect(hit.cut).toEqual([{ name: "Shield", n: 20 - cut(20) }, { name: "Guarded", n: cut(20) - hit.amount }]);
    const bare = board();
    const plain = ctxOf(bare);
    damage(plain, hero(bare, false), 20, { actor: null, what: "test" });
    expect(plain.events.find((e) => e.t === "hit")).not.toHaveProperty("cut");
  });

  it("takes its share off what burns them", () => {
    const state = board();
    const u = hero(state, true);
    tick(ctxOf(state), u, "burning", 20);
    expect(u.hp).toBe(200 - cut(20));
  });

  it("never turns a hit into nothing", () => {
    const state = board();
    expect(damage(ctxOf(state), hero(state, true), 1, { actor: null, what: "test" })).toBe(1);
  });
});
