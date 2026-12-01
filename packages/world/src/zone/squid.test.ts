import { describe, expect, it } from "vitest";
import { at, flatBoard, must, standEnemy as enemy, standHero, unit } from "../test/zoneBoard";
import { makeRng } from "../rng";
import { ENEMIES, SQUID_REGEN, SQUID_WEAKNESS } from "../content";
import { damage, elementOfHit, regenOf, tick, weakness, type Ctx } from "./engine";
import { enemyHp, enemyRegen } from "./kit";
import { placeSurface } from "./surfaces";
import type { ZoneEvent, ZoneState } from "./types";

// A Spitting Squid is a sea creature: fire and ice hurt it half as much again (EnemyDef weakTo), and its wounds close
// at the start of each of its turns while it is in water, open sea or a wet patch (EnemyDef regen `where`), unless it
// is Burning.

const hero = { classId: "qa_paladin", level: 1, armor: 0, power: 1, abilities: ["bash"], items: {} };
const ctxOf = (state: ZoneState, seed = 1): Ctx => ({ state: structuredClone(state), rng: makeRng(seed), events: [] as ZoneEvent[], effects: [] });

function board(opts: { water?: boolean } = {}) {
  let state = flatBoard({ rng: 12345, start: at(1, 6), options: { party: 1 }, flags: { shareTurns: true } });
  state.aiOff = true;
  standHero(state, "ann", at(3, 6), hero);
  const squid = enemy(state, "squid", at(8, 6));
  if (opts.water) {
    const tile = state.map.tiles.find((t) => t.q === squid.pos.q && t.r === squid.pos.r)!;
    tile.biome = "water";
  }
  state = must(state, { type: "dev", by: "ann", dev: { op: "start_fight" } });
  return { state, id: squid.id };
}

describe("a Spitting Squid", () => {
  it("is weak to fire and to ice, and to nothing else", () => {
    expect(ENEMIES.squid.weakTo).toEqual({ fire: SQUID_WEAKNESS, ice: SQUID_WEAKNESS });
    const { state, id } = board();
    const squid = unit(state, id);
    expect(weakness(squid, "fire")).toBe(SQUID_WEAKNESS);
    expect(weakness(squid, "ice")).toBe(SQUID_WEAKNESS);
    expect(weakness(squid, undefined)).toBe(1);
    // A hero is weak to nothing.
    expect(weakness(unit(state, "ann"), "fire")).toBe(1);
  });

  it("knows a hit's element from the hero's ability, the enemy's, or the thing thrown", () => {
    expect(elementOfHit({ what: "Branding Strike", ability: "branding_strike" })).toBe("fire");
    expect(elementOfHit({ what: "Frost Mote", ability: "frost_mote" })).toBe("ice");
    expect(elementOfHit({ what: "throw:fire" })).toBe("fire");
    expect(elementOfHit({ what: "throw:acid" })).toBeUndefined();
    expect(elementOfHit({ what: "bash", ability: "bash" })).toBeUndefined();
  });

  it("takes half again from a fire or an ice hit, and the hit says so", () => {
    const { state, id } = board();
    for (const [opts, expected, weak] of [
      [{ what: "bash", ability: "bash" }, 10, undefined],
      [{ what: "throw:fire" }, 15, "fire"],
      [{ what: "Frost Mote", ability: "frost_mote" }, 15, "ice"],
    ] as const) {
      const ctx = ctxOf(state);
      const squid = unit(ctx.state, id);
      squid.hp = squid.maxHp = 100;
      const dealt = damage(ctx, squid, 10, { actor: "ann", ...opts });
      expect(dealt).toBe(expected);
      const hit = ctx.events.find((e) => e.t === "hit");
      expect(hit && "weak" in hit ? hit.weak : undefined).toBe(weak);
    }
  });

  it("burns half again from Burning and from burning ground", () => {
    const { state, id } = board();
    const ctx = ctxOf(state);
    const squid = unit(ctx.state, id);
    squid.hp = squid.maxHp = 100;
    tick(ctx, squid, "burning", 4);
    expect(squid.hp).toBe(100 - 6);
    tick(ctx, squid, "poison", 4);
    expect(squid.hp).toBe(100 - 6 - 4);
  });

  it("mends in the sea, and in a wet patch, but not on dry deck or while Burning", () => {
    const sea = board({ water: true });
    const wounded = (s: ZoneState, id: string) => {
      const u = unit(s, id);
      u.hp = u.maxHp - 10;
      return u;
    };
    expect(regenOf(sea.state, wounded(sea.state, sea.id))).toMatchObject({ amount: SQUID_REGEN });

    const dry = board();
    expect(regenOf(dry.state, wounded(dry.state, dry.id))).toBeNull();

    const ctx = ctxOf(dry.state);
    placeSurface(ctx, [unit(ctx.state, dry.id).pos], "water", 3, null);
    expect(regenOf(ctx.state, wounded(ctx.state, dry.id))).toMatchObject({ amount: SQUID_REGEN });

    const burning = wounded(sea.state, sea.id);
    burning.conditions.push({ kind: "burning", rounds: 2 } as never);
    expect(regenOf(sea.state, burning)).toBeNull();
  });

  it("mends nothing at full health", () => {
    const { state, id } = board({ water: true });
    expect(regenOf(state, unit(state, id))).toBeNull();
  });
});

describe("regeneration by tier", () => {
  it("grows with the tier as HP does: about the same share of its health at every tier, and never below 1", () => {
    for (const kind of ["troll", "squid", "kraken"]) {
      const share = (tier: number) => enemyRegen(ENEMIES[kind], tier) / enemyHp(kind, tier);
      expect(enemyRegen(ENEMIES[kind], 1)).toBe(ENEMIES[kind].regen!.amount);
      for (const tier of [0, 5, 10, 20]) expect(Math.abs(share(tier) - share(1)), `${kind} at ${tier}`).toBeLessThan(0.02);
    }
    expect(enemyRegen(ENEMIES.troll, 20)).toBeGreaterThan(enemyRegen(ENEMIES.troll, 1));
    expect(enemyRegen(ENEMIES.troll, 0)).toBeGreaterThanOrEqual(1);
  });

  it("is what a squid of a higher tier grows back on its turn", () => {
    const sea = board({ water: true });
    const u = unit(sea.state, sea.id);
    u.tier = 12;
    u.hp = 1;
    expect(regenOf(sea.state, u)).toMatchObject({ amount: enemyRegen(ENEMIES.squid, 12) });
  });
});

describe("what a player reads of it", () => {
  it("says what it is weak to and that it mends in water", async () => {
    const { enemyTraits } = await import("../enemytraits");
    expect(enemyTraits(ENEMIES.squid)).toEqual([
      { id: "weak_fire_ice", name: "Weak to fire and ice", text: "Takes half again as much from fire and ice" },
      { id: "regen", name: "Mends in water", text: `Grows back ${SQUID_REGEN} HP at the start of each of its turns while it is in water, unless it is Burning` },
    ]);
    // A troll's regeneration reads as it always has.
    expect(enemyTraits(ENEMIES.troll)[0]).toMatchObject({ id: "regen", name: "Regenerate" });
    // Read at a tier, it says what it grows back there.
    expect(enemyTraits(ENEMIES.squid, 10).find((t) => t.id === "regen")?.text).toContain(`Grows back ${enemyRegen(ENEMIES.squid, 10)} HP`);
  });
});
