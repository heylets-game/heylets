import { forceDamage, KNOCK_DAMAGE } from "./combat";
import { DEFAULT_SCALE, STAT_GROWTH, scaled } from "./rules";
import { describe, expect, it } from "vitest";
import { posKey } from "@gantt-quest/core";
import { at, flatBoard, must, standEnemy as enemy, standHero, unit } from "../test/zoneBoard";
import { makeRng } from "../rng";
import { rangeAverage, rangeFor } from "./rules";
import { throwableFor, tacticFor } from "./abilityscale";
import { THROWABLES, TACTICS } from "./kit";
import { GROUND, groundBonusText, placeSurface, standInSurface, tierPower } from "./surfaces";
import { createZone } from "./zone";
import { DEFAULT_ZONE_OPTIONS } from "./gen";
import { EFFECT_TICK } from "../content";
import { enemyTick, hpScale } from "./kit";
import { burnOf, type Ctx } from "./engine";
import type { ZoneEvent, ZoneState } from "./types";

// Ground can be grown by whoever lays it (GroundSurface `power`): more damage, more of what it leaves, a harder save.
// An ability grows it through its Tactic `ground`, a thrown flask through its own `scales` with the thrower.

const hero = { classId: "qa_paladin", level: 1, abilities: ["bash"], items: {} };
const ctxOf = (state: ZoneState, seed = 1): Ctx => ({ state: structuredClone(state), rng: makeRng(seed), events: [] as ZoneEvent[], effects: [] });

function board() {
  let state = flatBoard({ rng: 12345, start: at(1, 6), options: { party: 1 }, flags: { shareTurns: true } });
  state.aiOff = true;
  Object.assign(standHero(state, "ann", at(3, 6), hero), { hp: 900, maxHp: 900 });
  const foe = enemy(state, "bandit", at(8, 6), "g1", { hp: 900, maxHp: 900 }).id;
  state = must(state, { type: "dev", by: "ann", dev: { op: "start_fight" } });
  return { state, foe };
}

const ticks = (ctx: Ctx, id: string) => ctx.events.filter((e): e is Extract<ZoneEvent, { t: "tick" }> => e.t === "tick" && e.target === id);
const cond = (ctx: Ctx, id: string, kind: string) => unit(ctx.state, id).conditions.find((c) => c.kind === kind);

describe("ground grown by its maker", () => {
  it("fire as it always is: its own damage and a stack of Burning", () => {
    const { state, foe } = board();
    const ctx = ctxOf(state);
    placeSurface(ctx, [unit(ctx.state, foe).pos], "fire", 3, "ann");
    expect(ctx.state.surfaces[posKey(unit(ctx.state, foe).pos)].power).toBeUndefined();
    expect(ticks(ctx, foe).map((t) => t.amount)).toEqual([GROUND.fire!.damage]);
    expect(cond(ctx, foe, "burning")?.amount ?? 1).toBe(1);
  });

  it("fire with power: more damage each time it acts, hotter Burning, and it says so on the hex", () => {
    const { state, foe } = board();
    const ctx = ctxOf(state);
    const pos = unit(ctx.state, foe).pos;
    placeSurface(ctx, [pos], "fire", 3, "ann", { damage: 3, tick: 2 });
    expect(ctx.state.surfaces[posKey(pos)].power).toEqual({ damage: 3, tick: 2 });
    expect(ticks(ctx, foe).map((t) => t.amount)).toEqual([(GROUND.fire!.damage as number) + 3]);
    expect(burnOf(unit(ctx.state, foe))).toBe(EFFECT_TICK.burning + 2);
    standInSurface(ctx, unit(ctx.state, foe));
    // Each time rolled from the range about 5.
    const five = rangeFor((GROUND.fire!.damage as number) + 3);
    for (const n of ticks(ctx, foe).map((t) => t.amount)) expect(n >= five.min && n <= five.max, `${n}`).toBe(true);
    expect(cond(ctx, foe, "burning")?.amount).toBe(1);
  });

  it("a fire set running through oil carries the power of the fire that lit it", () => {
    const { state, foe } = board();
    const ctx = ctxOf(state);
    const pos = unit(ctx.state, foe).pos;
    const beside = { q: pos.q + 1, r: pos.r };
    placeSurface(ctx, [pos, beside], "oil", 4, null);
    placeSurface(ctx, [beside], "fire", 2, "ann", { damage: 4 });
    expect(ctx.state.surfaces[posKey(pos)]).toMatchObject({ kind: "fire", power: { damage: 4 } });
    expect(ticks(ctx, foe).some((t) => t.amount === (GROUND.fire!.damage as number) + 4)).toBe(true);
  });

  it("says what its maker grew it by, for its hover card, and nothing for ground as its kind is", () => {
    expect(groundBonusText({ kind: "fire" })).toBeUndefined();
    expect(groundBonusText({ kind: "fire", power: { damage: 3, tick: 2 } })).toBe("Stronger for whoever laid it: +3 damage, +2 a turn from its Burning.");
    expect(groundBonusText({ kind: "ice", power: { dc: 2 } })).toBe("Stronger for whoever laid it: +2 to the save against it.");
    // Water hurts no one: a damage bonus on it says nothing.
    expect(groundBonusText({ kind: "water", power: { damage: 4 } })).toBeUndefined();
  });

  it("an ability's ground grows with its user, from a part that counts what it leaves out as 0", () => {
    const before = TACTICS.waterbolt;
    TACTICS.waterbolt = { ...before, ground: {}, scales: [{ what: "ground.dc", by: "int_stat", add: 1, per: 5 }] };
    try {
      expect(tacticFor({ stats: { str: 5, int_stat: 12, vit: 5, agi: 5, dex: 5, wis: 5 }, level: 1 }, "waterbolt").ground).toEqual({ dc: 2 });
    } finally {
      TACTICS.waterbolt = before;
    }
  });

  it("Unholy Waters grows the fire it lays with the Warlock, and leaves its water as water is", () => {
    const user = { stats: { str: 5, int_stat: 12, vit: 5, agi: 5, dex: 6, wis: 5 }, level: 3 };
    // Nothing on the tactic: its fire is grown as its damage is, when it is laid (combat.ts abilityGround).
    expect(tacticFor(user, "unholy_waters").ground).toBeUndefined();
    const { state, foe } = board();
    unit(state, "ann").stats = { ...unit(state, "ann").stats!, int_stat: 12, dex: 6 };
    unit(state, "ann").abilities = ["unholy_waters"];
    // 5% of the fire's own a point of 0.7 × 12 Intelligence + 0.3 × 6 Dexterity: its hex's 2, its Burning's 3.
    const fireMore = (base: number) => base * STAT_GROWTH * (0.7 * 12 + 0.3 * 6);
    const after = must(state, { type: "use", by: "ann", unit: "ann", ability: "unholy_waters", at: unit(state, foe).pos });
    const tiles = Object.values(after.surfaces);
    expect(tiles.filter((t) => t.kind === "fire").every((t) => Math.abs((t.power?.damage ?? 0) - fireMore(2)) < 0.011 && Math.abs((t.power?.tick ?? 0) - fireMore(3)) < 0.011)).toBe(true);
    expect(tiles.filter((t) => t.kind === "water").every((t) => t.power === undefined)).toBe(true);
    expect(tiles.some((t) => t.kind === "fire") && tiles.some((t) => t.kind === "water")).toBe(true);
  });

  it("the poison flask's pool hurts more with Dexterity, and acid hits harder with Agility", () => {
    const thrower = { stats: { str: 5, int_stat: 5, vit: 5, agi: 10, dex: 20, wis: 5 }, level: 1 };
    expect(throwableFor(thrower, THROWABLES.poison).ground).toEqual({ damage: 2 });
    const acid = throwableFor(thrower, THROWABLES.acid);
    expect(rangeAverage(acid.damage!)).toBeGreaterThan(THROWABLES.acid.damage!);
  });

  it("a knock or a fall grows with whoever caused it: a hero's stat, an enemy's tier, else the map's", () => {
    const bard = { id: "bard", side: "hero", stats: { str: 5, int_stat: 15, vit: 5, agi: 5, dex: 5, wis: 5 } };
    const wolf = { id: "wolf", side: "enemy", tier: 3 };
    const state = { units: [bard, wolf], options: { tier: 5 } } as unknown as ZoneState;
    expect(forceDamage(state, KNOCK_DAMAGE, "bard", "int_stat")).toBeCloseTo(KNOCK_DAMAGE * (1 + STAT_GROWTH * 15));
    expect(forceDamage(state, KNOCK_DAMAGE, "bard")).toBeCloseTo(KNOCK_DAMAGE * (1 + STAT_GROWTH * 5));
    expect(forceDamage(state, KNOCK_DAMAGE, "wolf")).toBeCloseTo(scaled(KNOCK_DAMAGE, DEFAULT_SCALE, 3));
    expect(forceDamage(state, KNOCK_DAMAGE, null)).toBeCloseTo(scaled(KNOCK_DAMAGE, DEFAULT_SCALE, 5));
  });

  it("a thrown flask grows with its thrower: its blast and the ground it leaves", () => {
    const thrower = { stats: { str: 10, int_stat: 5, vit: 5, agi: 5, dex: 5, wis: 5 }, level: 1 };
    // With no scales of its own it is as it is.
    expect(throwableFor(thrower, { ...THROWABLES.fire, scales: [] })).toEqual({ damage: rangeFor(THROWABLES.fire.damage!), heal: undefined });
    const bomb = {
      ...THROWABLES.fire,
      scales: [
        { what: "damage" as const, by: "str" as const, add: 1, per: 2 },
        { what: "ground.damage" as const, by: "str" as const, add: 1, per: 5 },
      ],
    };
    const as = throwableFor(thrower, bomb);
    expect(as.ground).toEqual({ damage: 2 });
    expect(as.damage).toEqual(rangeFor(THROWABLES.fire.damage! + 5));
  });

  it("a fire bomb: its blast, its fire's hex and its Burning all grow with Dexterity and Agility", () => {
    const none = { stats: { str: 0, int_stat: 0, vit: 0, agi: 0, dex: 0, wis: 0 }, level: 1 };
    expect(throwableFor(none, THROWABLES.fire)).toEqual({ damage: rangeFor(THROWABLES.fire.damage!), heal: undefined });
    const thrower = { stats: { str: 0, int_stat: 10, vit: 0, agi: 20, dex: 40, wis: 0 }, level: 1 };
    const as = throwableFor(thrower, THROWABLES.fire);
    // 5% of each a point of 0.7 × 40 Dexterity + 0.3 × 20 Agility: 34 points.
    const more = (base: number) => base * STAT_GROWTH * 34;
    expect(as.damage).toEqual(rangeFor(3.5 + more(3.5)));
    // The hex's extra kept to whole points, its Burning's to hundredths.
    expect(as.ground?.damage).toBe(Math.floor(more(2)));
    expect(as.ground?.tick).toBeCloseTo(more(3), 1);
  });
});

describe("ground grown by tier", () => {
  it("takes about the same share of an enemy's HP a turn at every tier", () => {
    const perTurn = (tier: number) => {
      const p = tierPower("fire", tier);
      return (GROUND.fire!.damage as number) + (p?.damage ?? 0) + EFFECT_TICK.burning + (p?.tick ?? 0);
    };
    expect(tierPower("fire", 1)).toBeUndefined();
    // Each a whole number: within half a point apiece.
    for (let tier = 1; tier <= 40; tier++) expect(Math.abs(perTurn(tier) - perTurn(1) * hpScale(undefined, tier)), `tier ${tier}`).toBeLessThanOrEqual(1 + 1e-9);
  });

  it("poison hurts more with tier, but Poisons for no longer; ground that does no harm does not grow", () => {
    // 1d4 is 2.5 on average: 2.5 × 3.7 is 9.25.
    expect(tierPower("poison", 10)).toEqual({ damage: 7 });
    for (const kind of ["water", "slime", "oil", "web"] as const) expect(tierPower(kind, 10), kind).toBeUndefined();
  });

  it("the map's own goes by the map's tier, an enemy's by its own, and a hero's by neither", () => {
    const { state, foe } = board();
    state.options.tier = 10;
    unit(state, foe).tier = 5;
    const laid = (by: string | null) => {
      const ctx = ctxOf(state);
      placeSurface(ctx, [at(5, 3)], "fire", 3, by);
      return ctx.state.surfaces[posKey(at(5, 3))];
    };
    expect(laid(null).power).toEqual(tierPower("fire", 10));
    // An enemy's leaves Burning as hot as its abilities do.
    expect(laid(foe).power).toEqual({ damage: 2, tick: enemyTick("burning", 5) - EFFECT_TICK.burning });
    expect(laid("ann").power).toBeUndefined();
    expect(groundBonusText(laid(null))).toBe("Stronger at this map's tier: +5 damage, +8 a turn from its Burning.");
  });

  it("what an enemy lays goes by its tier: a bite's poison hurts more, its ice is harder to stand on", () => {
    const { state, foe } = board();
    state.options.tier = 1;
    unit(state, foe).tier = 5;
    const laid = (kind: "poison" | "ice" | "water", by: string | null) => {
      const ctx = ctxOf(state);
      placeSurface(ctx, [at(5, 3)], kind, 3, by);
      return ctx.state.surfaces[posKey(at(5, 3))].power;
    };
    expect(laid("poison", foe)).toEqual({ damage: 3 });
    // The save ice asks never grows (tierPower).
    expect(laid("ice", foe)).toBeUndefined();
    expect(laid("water", foe)).toBeUndefined();
    expect(laid("poison", "ann")).toBeUndefined();
    expect(laid("ice", "ann")).toBeUndefined();
    // The map's own ice goes by the map's tier.
    expect(laid("ice", null)).toBeUndefined();
    state.options.tier = 10;
    expect(laid("ice", null)).toBeUndefined();
  });

  it("a Smouldering map is made with its fire at its tier, and oil fed to it leaves it as hot", () => {
    const state = createZone("T", "7", { ...DEFAULT_ZONE_OPTIONS, tier: 10, mods: ["smouldering"] });
    const fires = Object.entries(state.surfaces).filter(([, s]) => s.kind === "fire");
    expect(fires.length).toBeGreaterThan(0);
    for (const [, s] of fires) expect(s.power).toEqual(tierPower("fire", 10));
    const ctx = ctxOf(state);
    const [q, r] = fires[0][0].split(",").map(Number);
    placeSurface(ctx, [{ q, r }], "oil", 4, "ann");
    expect(ctx.state.surfaces[fires[0][0]]).toMatchObject({ kind: "fire", power: tierPower("fire", 10) });
  });
});
