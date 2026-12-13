// What each off-hand piece does by being held (gear/passives.ts GEAR_PASSIVES, Base offhandPassive), in a fight: the shields'
// share off every hit is in twohanded.test.ts; these are the rest.

import { describe, expect, it } from "vitest";
import { at, flatBoard, inAFight, must, standEnemy, standHero } from "../test/zoneBoard";
import { GEAR_BASES } from "../gear/bases";
import { GEAR_PASSIVES, PASSIVE_TUNING, type GearPassive } from "../gear/passives";
import { itemOfRef } from "../gear/make";
import { loadoutOf, typeBonusOf } from "../gear/wear";
import { passiveOf, slotOfRef } from "../gear/refs";
import { makeRng } from "../rng";
import { checkCommon } from "./aim";
import { push } from "./movement";
import { walk } from "./combat";
import { heal, saveRoll, type Ctx } from "./engine";
import { saveMods, shieldOf } from "./unitstate";
import { tacticFor } from "./abilityscale";
import { commonCostFor, COMMON_ACTIONS } from "./kit";
import { lightSources } from "./light";
import type { Unit, ZoneEvent, ZoneState } from "./types";

const board = (seed = 1): ZoneState => flatBoard({ rng: seed, start: at(1, 1), options: { party: 2 }, flags: { aiOff: true } });
const ctxOf = (state: ZoneState, seed = 1): Ctx => ({ state, rng: makeRng(seed), events: [] as ZoneEvent[], effects: [] });
const hero = (state: ZoneState, id: string, col: number, row: number, passive?: GearPassive): Unit => {
  const u = standHero(state, id, at(col, row), { classId: "mage", level: 1, abilities: ["shock"], items: {} });
  u.hp = 1;
  u.maxHp = 1000;
  if (passive) u.passives = [passive];
  inAFight(state, id);
  return u;
};
const foe = (state: ZoneState, col: number, row: number): Unit => {
  const u = standEnemy(state, "bandit", at(col, row), "g1", { hp: 1000, maxHp: 1000 });
  inAFight(state, u.id);
  return u;
};
const stacksOf = (u: Unit, kind: string) => u.conditions.find((c) => c.kind === kind)?.amount ?? 0;

/** A save `asker` asks of `saver`, rolled on seed after seed until it is a natural 1: the ctx it was rolled with. */
function critFail(make: () => { state: ZoneState; asker: Unit; saver: Unit }): { ctx: Ctx; asker: Unit; saver: Unit } {
  for (let seed = 1; seed <= 400; seed++) {
    const { state, asker, saver } = make();
    const ctx = ctxOf(state, seed);
    const roll = saveRoll(ctx, saver, 15, "Resist", { by: asker.id });
    if (roll.kept === 1) return { ctx, asker, saver };
  }
  throw new Error("no natural 1 in 400 seeds");
}

describe("off-hand passives", () => {
  it("every off-hand piece has a passive", () => {
    for (const b of GEAR_BASES.filter((b) => slotOfRef(b.ref) === "off_hand")) {
      const passive = passiveOf({ ref: b.ref, slot: "off_hand" });
      expect(passive, b.ref).toBeDefined();
      expect(GEAR_PASSIVES[passive!], b.ref).toBeDefined();
      expect(loadoutOf([itemOfRef(makeRng(1), "mage", b.ref, "rare", 3)!]).passives, b.ref).toEqual([passive]);
    }
  });

  it("type bonuses grow with rarity as a trinket's do; throw range does not", () => {
    expect(typeBonusOf({ ref: "hatch_shield", rarity: "legendary" })).toEqual({ defence: 2 });
    expect(passiveOf({ ref: "hatch_shield", slot: "off_hand" })).toBe("shield");
    expect(typeBonusOf({ ref: "signal_lantern", rarity: "common" })).toEqual({ saves: 2 });
    expect(typeBonusOf({ ref: "signal_lantern", rarity: "epic" })).toEqual({ saves: 3 });
    expect(typeBonusOf({ ref: "lifebuoy", rarity: "legendary" })).toEqual({ throw_range: 1 });
    expect(typeBonusOf({ ref: "doubloon", rarity: "rare" })).toEqual({ save_dc: 2 });
    expect(typeBonusOf({ ref: "tambourine", rarity: "legendary" })).toEqual({ saves: 2, save_dc: 2 });
  });

  it("Lamplight: lights two hexes round the holder, and allies beside them get +1 to saves", () => {
    const state = board();
    const keeper = hero(state, "keeper", 4, 6, "lamplight");
    const beside = hero(state, "beside", 5, 6);
    const off = hero(state, "off", 7, 6);
    expect(lightSources(state)).toContainEqual({ at: keeper.pos, radius: PASSIVE_TUNING.lamplight.light });
    expect(saveMods(beside, state)).toContainEqual({ name: "Lamplight", n: PASSIVE_TUNING.lamplight.saves });
    expect(saveMods(off, state)).toEqual([]);
    expect(saveMods(keeper, state)).toEqual([]);
    // A second holder beside gives no more: each passive counts once.
    hero(state, "keeper2", 6, 6, "lamplight");
    expect(saveMods(beside, state).filter((m) => m.name === "Lamplight")).toEqual([{ name: "Lamplight", n: 1 }]);
  });

  it("Man Overboard: Help costs an AP less and reaches a fallen ally three hexes off, in sight", () => {
    const state = board();
    const thrower = hero(state, "thrower", 4, 6);
    const down = hero(state, "down", 7, 6);
    down.down = true;
    down.hp = 0;
    expect(checkCommon(state, thrower, "help", { target: "down" }, null)).toMatch(/next to them/);
    thrower.passives = ["man_overboard"];
    expect(commonCostFor(thrower, "help")).toBe(COMMON_ACTIONS.help.cost - PASSIVE_TUNING.manOverboard.ap);
    expect(checkCommon(state, thrower, "help", { target: "down" }, null)).toBeNull();
    down.pos = at(8, 6);
    expect(checkCommon(state, thrower, "help", { target: "down" }, null)).toMatch(/within 3 hexes/);
  });

  it("Man Overboard: a Help from afar is told as a buoy thrown", () => {
    let state = board();
    const thrower = hero(state, "thrower", 4, 6, "man_overboard");
    const down = hero(state, "down", 6, 6);
    down.down = true;
    down.hp = 0;
    thrower.hp = 1000;
    state.encounter!.acting = ["thrower"];
    state.encounter!.budgets.thrower = { ap: 6, move: 0, stride: 2 } as never;
    state = must(state, { type: "common", by: "thrower", unit: "thrower", what: "help", target: "down" });
    expect(state.units.find((u) => u.id === "down")!.down).toBe(false);
  });

  it("Hard Shell: a heal does half, and leaves a shield of what it healed and a tenth more, stacking", () => {
    const state = board();
    hero(state, "druid", 4, 6, "hard_shell");
    const ally = hero(state, "ally", 5, 6);
    const ctx = ctxOf(state);
    expect(heal(ctx, ally, 10, { actor: "druid", what: "mend" })).toBe(5);
    expect(shieldOf(ally)).toBe(Math.round(5 * PASSIVE_TUNING.hardShell.shield));
    // It stacks on the shield already there.
    heal(ctx, ally, 10, { actor: "druid", what: "mend" });
    expect(shieldOf(ally)).toBe(2 * Math.round(5 * PASSIVE_TUNING.hardShell.shield));
    // A hand up is not halved.
    const down = hero(state, "down", 6, 6);
    down.down = true;
    down.hp = 0;
    expect(heal(ctx, down, 1, { actor: "druid", what: "help" })).toBe(1);
  });

  it("Far Sight: a hex further for everything past arm's length, a cone too; not for a blow by hand", () => {
    const plain = { stats: undefined, level: 1 };
    const glass = { ...plain, passives: ["far_sight" as const] };
    expect(tacticFor(glass, "pistol_shot").range).toBe(tacticFor(plain, "pistol_shot").range + PASSIVE_TUNING.farSight);
    expect(tacticFor(glass, "scattershot").range).toBe(tacticFor(plain, "scattershot").range + PASSIVE_TUNING.farSight);
    expect(tacticFor(glass, "stab")).toEqual(tacticFor(plain, "stab"));
  });

  it("Static Charge: an enemy stepping beside the holder saves or takes damage, once a round", () => {
    const state = board();
    const mage = hero(state, "mage", 4, 6, "static_charge");
    mage.hp = 1000;
    const bandit = foe(state, 7, 6);
    const ctx = ctxOf(state);
    walk(ctx, bandit, [at(6, 6), at(5, 6)], null);
    const saves = () => ctx.events.filter((e) => e.t === "roll" && e.roll.label === "Static Charge");
    expect(saves()).toHaveLength(1);
    // Off and back beside again in the same round: nothing more.
    walk(ctx, bandit, [at(6, 6), at(5, 6)], null);
    expect(saves()).toHaveLength(1);
    state.encounter!.round += 1;
    walk(ctx, bandit, [at(6, 6), at(5, 6)], null);
    expect(saves()).toHaveLength(2);
  });

  it("Static Charge: an enemy shoved beside the holder saves too, as one walking there does", () => {
    const state = board();
    const mage = hero(state, "mage", 4, 6, "static_charge");
    mage.hp = 1000;
    const bandit = foe(state, 6, 6);
    const ctx = ctxOf(state);
    push(ctx, at(7, 6), bandit, mage.id);
    expect(bandit.pos).toEqual(at(5, 6));
    expect(ctx.events.filter((e) => e.t === "roll" && e.roll.label === "Static Charge")).toHaveLength(1);
  });

  it("Davy Jones' Due: an enemy that critically fails a save against the holder gets a stack of Drowning", () => {
    const { saver } = critFail(() => {
      const state = board();
      const asker = hero(state, "warlock", 4, 6, "davy_jones");
      return { state, asker, saver: foe(state, 5, 6) };
    });
    expect(stacksOf(saver, "drowning")).toBe(PASSIVE_TUNING.davyJones);
  });

  it("Davy Jones' Due: a natural 1 catching the edge of a drop the holder shoved it toward counts too", () => {
    // The holder and the bandit up on a ledge three levels high; past the bandit, the drop.
    const high = [at(4, 6), at(5, 6)];
    for (let seed = 1; seed <= 400; seed++) {
      const state = flatBoard({ rng: seed, start: at(1, 1), options: { party: 2 }, flags: { aiOff: true }, edit: (t) => void (high.some((p) => p.q === t.q && p.r === t.r) && (t.elev = 3)) });
      const asker = hero(state, "warlock", 4, 6, "davy_jones");
      const bandit = foe(state, 5, 6);
      const ctx = ctxOf(state, seed);
      push(ctx, asker.pos, bandit, asker.id);
      const edge = ctx.events.find((e) => e.t === "roll" && e.roll.label === "Catch the edge");
      expect(edge).toBeDefined();
      if (edge?.t !== "roll" || edge.roll.kept !== 1) continue;
      expect(stacksOf(bandit, "drowning")).toBe(PASSIVE_TUNING.davyJones);
      return;
    }
    throw new Error("no natural 1 in 400 seeds");
  });

  it("Second Wind: the holder heals when an enemy critically fails a save against them", () => {
    const { ctx, asker } = critFail(() => {
      const state = board();
      const asker = hero(state, "mage", 4, 6, "second_wind");
      return { state, asker, saver: foe(state, 5, 6) };
    });
    expect(ctx.events.some((e) => e.t === "heal" && e.target === asker.id && e.what === "second_wind")).toBe(true);
    expect(asker.hp).toBeGreaterThan(1);
  });

  it("Keep the Beat: allies beside get +1 to saves, and each AP of walking goes a hex further", () => {
    let state = board();
    const bard = hero(state, "bard", 4, 6, "keep_the_beat");
    const ally = hero(state, "ally", 4, 7);
    expect(saveMods(ally, state)).toContainEqual({ name: "Keep the Beat", n: PASSIVE_TUNING.keepTheBeat.saves });
    state.encounter = null;
    bard.conditions = [];
    standEnemy(state, "dummy", at(14, 2), "g1");
    state = must(state, { type: "dev", by: "bard", dev: { op: "start_fight" } });
    for (let i = 0; i < 40 && state.encounter && !state.encounter.budgets.bard; i++) state = must(state, { type: "timeout" });
    expect(state.encounter!.budgets.bard.stride).toBe(2 + PASSIVE_TUNING.keepTheBeat.stride);
  });
});
