// The gear traits added after the reacting ones (gear/traits.ts TRAITS): Alert, Point blank, Revenge, Last stand, Rest,
// Immolate, Secret entrance, Lifesteal, Stony Skin and Summoner.

import { describe, expect, it } from "vitest";
import type { HexPos } from "@heylets/core";
import { at, flatBoard, inAFight, must, standEnemy, standHero } from "../test/zoneBoard";
import { comesAt, traitStrength, type GearTrait, type Traits } from "../gear/traits";
import { makeRng } from "../rng";
import { attackContext, passiveShares } from "./unitstate";
import { attackRoll, damage, type Ctx } from "./engine";
import { react } from "./traitreactions";
import { calledAs, summonCall } from "./summon";
import type { Unit, ZoneEvent, ZoneState } from "./types";

const board = (): ZoneState => flatBoard({ rng: 12345, start: at(1, 1), options: { party: 1 }, flags: { aiOff: true } });
const hero = (state: ZoneState, id: string, pos: HexPos, traits: Traits = {}, classId = "paladin"): Unit => {
  const u = standHero(state, id, pos, { classId, level: 1, abilities: ["bash"], items: {} });
  if (Object.keys(traits).length > 0) u.traits = traits;
  return u;
};
const foe = (state: ZoneState, id: string, pos: HexPos): Unit => {
  const u = standEnemy(state, "bandit", pos, "g1", { hp: 100, maxHp: 100 });
  u.id = id;
  return u;
};
const fighting = (state: ZoneState, seed = 3): Ctx => {
  inAFight(state, ...state.units.map((u) => u.id));
  return { state, rng: makeRng(seed), events: [], effects: [] };
};
const RARITIES = ["common", "uncommon", "rare", "epic", "legendary"] as const;

describe("the new traits' rarities and strengths", () => {
  it("come where they were set, a strength of their own at each", () => {
    const where = (t: GearTrait) => RARITIES.filter((r) => comesAt(t, r));
    const of = (t: GearTrait) => where(t).map((r) => traitStrength(t, r));
    expect(where("alert")).toEqual(["uncommon"]);
    expect(where("close_shot")).toEqual(["epic"]);
    expect(where("revenge")).toEqual(["uncommon", "legendary"]);
    expect(of("revenge")).toEqual([1, 2]);
    expect(of("last_stand")).toEqual([20, 30, 40]);
    expect(where("rest")).toEqual(["rare"]);
    expect(where("immolate")).toEqual(["legendary"]);
    expect(where("secret_entrance")).toEqual(["legendary"]);
    expect(of("lifesteal")).toEqual([10, 20, 30]);
    expect(where("stony_skin")).toEqual(["epic", "legendary"]);
    expect(of("stony_skin")).toEqual([1, 2]);
    expect(of("summoner")).toEqual([10, 20, 30]);
  });
});

describe("Alert and Secret entrance: coming into a fight", () => {
  it("Alert rolls initiative with advantage; Secret entrance starts the fight Unseen", () => {
    let state = board();
    hero(state, "ann", at(3, 6), { alert: 1, secret_entrance: 1 });
    hero(state, "bo", at(3, 8));
    standEnemy(state, "wolf", at(9, 6));
    const events: ZoneEvent[] = [];
    state = must(state, { type: "dev", by: "ann", dev: { op: "start_fight" } }, events);
    const init = (id: string) => events.find((e) => e.t === "roll" && e.roll.kind === "initiative" && e.roll.id === id && e.roll.label === "Initiative");
    const annInit = init("ann") as Extract<ZoneEvent, { t: "roll" }>;
    expect(annInit.roll.adv).toBe(1);
    expect(annInit.roll.advWhy).toEqual(["Alert"]);
    expect((init("bo") as Extract<ZoneEvent, { t: "roll" }>).roll.adv).toBe(0);
    const ann = state.units.find((u) => u.id === "ann")!;
    expect(ann.conditions.some((c) => c.kind === "unseen")).toBe(true);
    expect(state.units.find((u) => u.id === "bo")!.conditions.some((c) => c.kind === "unseen")).toBe(false);
  });
});

describe("Point blank", () => {
  it("a shot with an enemy beside its wearer has no disadvantage for it", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6), { close_shot: 1 });
    const bo = hero(state, "bo", at(5, 8));
    const wolf = foe(state, "wolf", at(6, 6));
    const far = foe(state, "far", at(9, 6));
    fighting(state);
    void wolf;
    expect(attackContext(state, ann, far, { melee: false }).advWhy).not.toContain("Enemy beside");
    bo.pos = at(5, 7);
    state.units.find((u) => u.id === "wolf")!.pos = at(6, 7);
    expect(attackContext(state, bo, far, { melee: false }).advWhy).toContain("Enemy beside");
  });
});

describe("Revenge", () => {
  it("strength 1: the next attack against the last enemy to damage its wearer has advantage, then it is spent", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6), { revenge: 1 });
    const wolf = foe(state, "wolf", at(6, 6));
    const other = foe(state, "other", at(5, 7));
    const ctx = fighting(state);
    expect(attackContext(state, ann, wolf, { melee: true }).advWhy).not.toContain("Revenge");
    damage(ctx, ann, 3, { actor: "wolf", what: "bite" });
    expect(attackContext(state, ann, wolf, { melee: true }).advWhy).toContain("Revenge");
    expect(attackContext(state, ann, other, { melee: true }).advWhy).not.toContain("Revenge");
    attackRoll(ctx, ann, wolf, { label: "Bash", bonus: 0, melee: true, harms: true });
    expect(attackContext(state, ann, wolf, { melee: true }).advWhy).not.toContain("Revenge");
  });

  it("strength 2: every attack against them has it", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6), { revenge: 2 });
    const wolf = foe(state, "wolf", at(6, 6));
    const ctx = fighting(state);
    damage(ctx, ann, 3, { actor: "wolf", what: "bite" });
    attackRoll(ctx, ann, wolf, { label: "Bash", bonus: 0, melee: true, harms: true });
    expect(attackContext(state, ann, wolf, { melee: true }).advWhy).toContain("Revenge");
  });
});

describe("Last stand and Summoner: a share more damage", () => {
  it("Last stand adds its percent only at or below 25% of max HP", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6), { last_stand: 30 });
    const wolf = foe(state, "wolf", at(6, 6));
    fighting(state);
    ann.hp = Math.floor(ann.maxHp * 0.25) + 1;
    expect(passiveShares(state, ann, wolf)).not.toContainEqual({ name: "Last stand", pct: 30 });
    ann.hp = Math.floor(ann.maxHp * 0.25);
    expect(passiveShares(state, ann, wolf)).toContainEqual({ name: "Last stand", pct: 30 });
  });

  it("Summoner: the creatures its wearer calls have its percent more HP, and their blows deal it more", () => {
    const plain = board();
    const ann = hero(plain, "ann", at(5, 6), {}, "druid");
    const turtle = summonCall({ state: plain, rng: makeRng(1), events: [], effects: [] }, ann, "sea_turtle", at(5, 8))[0];
    const strong = board();
    const bo = hero(strong, "bo", at(5, 6), { summoner: 20 }, "druid");
    const big = summonCall({ state: strong, rng: makeRng(1), events: [], effects: [] }, bo, "sea_turtle", at(5, 8))[0];
    // Its HP is worked out unrounded (CalledAs.own), then grown by the percent and rounded down once.
    expect(big.maxHp).toBe(Math.floor(calledAs(bo, "sea_turtle").own * 1.2 + 1e-9));
    expect(big.maxHp).toBeGreaterThan(turtle.maxHp);
    const wolf = foe(strong, "wolf", at(6, 8));
    expect(passiveShares(strong, big, wolf)).toContainEqual({ name: "Summoner", pct: 20 });
  });
});

describe("Lifesteal", () => {
  it("heals its wearer its percent of the damage they deal the other side", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6), { lifesteal: 20 });
    const wolf = foe(state, "wolf", at(6, 6));
    const ctx = fighting(state);
    ann.hp = 1;
    const dealt = damage(ctx, wolf, 30, { actor: "ann", what: "bash" });
    const back = Math.floor(dealt * 0.2);
    expect(back).toBeGreaterThan(0);
    expect(ctx.events).toContainEqual(expect.objectContaining({ t: "heal", target: "ann", what: "lifesteal", amount: back }));
    expect(ann.hp).toBe(1 + back);
  });
});

describe("Rest and Immolate: as a turn ends", () => {
  it("Rest heals its strength for each AP left past 2", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6), { rest: 2 });
    foe(state, "wolf", at(9, 6));
    const ctx = fighting(state);
    ann.hp = 1;
    state.encounter!.budgets.ann = { ap: 5, move: 0, stride: 3 } as never;
    react(ctx, ann, "turn_ended");
    expect(ann.hp).toBe(1 + 2 * 3);
    state.encounter!.budgets.ann = { ap: 2, move: 0, stride: 3 } as never;
    react(ctx, ann, "turn_ended");
    expect(ann.hp).toBe(7);
  });

  it("Immolate burns an enemy that ends its turn beside its wearer, and not one farther off", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6), { immolate: 3 });
    const near = foe(state, "near", at(6, 6));
    const far = foe(state, "far", at(8, 6));
    const ctx = fighting(state);
    react(ctx, ann, "foe_turn_ended", far);
    expect(far.hp).toBe(100);
    react(ctx, ann, "foe_turn_ended", near);
    expect(near.hp).toBeLessThan(100);
    expect(ctx.events).toContainEqual(expect.objectContaining({ t: "hit", what: "immolate", target: "near" }));
  });
});

describe("Stony Skin", () => {
  it("an enemy beside its wearer that damages them saves against their DC, or is Reeling its strength", () => {
    let reeled = false;
    for (let seed = 1; seed < 40 && !reeled; seed++) {
      const state = board();
      const ann = hero(state, "ann", at(5, 6), { stony_skin: 2 });
      const wolf = foe(state, "wolf", at(6, 6));
      const ctx = fighting(state, seed);
      damage(ctx, ann, 3, { actor: "wolf", what: "bite" });
      const save = ctx.events.find((e) => e.t === "roll" && e.roll.kind === "save" && e.roll.label === "Stony Skin") as Extract<ZoneEvent, { t: "roll" }> | undefined;
      expect(save?.roll.id).toBe("wolf");
      const reeling = wolf.conditions.find((c) => c.kind === "reeling");
      expect(!!reeling).toBe(!save!.roll.ok);
      if (reeling) {
        expect(reeling.amount).toBe(2);
        reeled = true;
      }
    }
    expect(reeled).toBe(true);
    // Not from farther off.
    const state = board();
    const ann = hero(state, "ann", at(5, 6), { stony_skin: 1 });
    foe(state, "wolf", at(8, 6));
    const ctx = fighting(state);
    damage(ctx, ann, 3, { actor: "wolf", what: "bite" });
    expect(ctx.events.some((e) => e.t === "roll" && e.roll.label === "Stony Skin")).toBe(false);
  });
});
