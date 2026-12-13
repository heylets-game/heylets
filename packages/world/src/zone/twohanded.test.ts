// What each two-handed weapon does by being held (gear/passives.ts GEAR_PASSIVES, WEAPON_GEAR twoHandedPassive), in a fight.

import { describe, expect, it } from "vitest";
import { at, flatBoard, inAFight, standEnemy, standHero } from "../test/zoneBoard";
import { GEAR_PASSIVES, PASSIVE_TUNING, type GearPassive } from "../gear/passives";
import { WEAPON_GEAR } from "../gear/weapons";
import { loadoutOf } from "../gear/wear";
import { weaponItem } from "../gear/make";
import { makeRng } from "../rng";
import { checkAbility } from "./aim";
import { force, push, shift } from "./movement";
import { walk } from "./combat";
import { addUses, attackMade, damage, heal, type Ctx } from "./engine";
import { attackContext, defenceMods, has, leaveFight, saveMods, untilOver } from "./unitstate";
import { tacticFor } from "./abilityscale";
import { statOf } from "./rules";
import type { Unit, ZoneEvent, ZoneState } from "./types";

const board = (seed = 1): ZoneState => flatBoard({ rng: seed, start: at(1, 1), options: { party: 2 }, flags: { aiOff: true } });
const ctxOf = (state: ZoneState, seed = 1): Ctx => ({ state, rng: makeRng(seed), events: [] as ZoneEvent[], effects: [] });
const hero = (state: ZoneState, id: string, col: number, row: number, passive?: GearPassive, classId = "paladin", abilities = ["bash"]): Unit => {
  const u = standHero(state, id, at(col, row), { classId, level: 1, abilities, items: {} });
  u.hp = 1;
  u.maxHp = 1000;
  if (passive) u.passives = [passive];
  inAFight(state, id);
  return u;
};
/** A bandit, in the fight (so what is left on it takes hold). */
const foe = (state: ZoneState, col: number, row: number): Unit => {
  const u = standEnemy(state, "bandit", at(col, row), "g1", { hp: 1000, maxHp: 1000 });
  inAFight(state, u.id);
  return u;
};
const stacksOf = (u: Unit, kind: string) => u.conditions.find((c) => c.kind === kind)?.amount ?? 0;

describe("two-handed passives", () => {
  it("every two-handed weapon has one, and only they do", () => {
    for (const [id, gear] of Object.entries(WEAPON_GEAR)) {
      expect(!!gear.twoHandedPassive, id).toBe(!!gear.twoHanded);
      if (gear.twoHandedPassive) expect(GEAR_PASSIVES[gear.twoHandedPassive], id).toBeDefined();
    }
    expect(loadoutOf([weaponItem("shortbow", "rare", 3)]).passives).toEqual(["long_shot"]);
  });

  it("Drenched Mending: a heal does half again on anyone Wet, the healer too, not on someone dry", () => {
    const state = board();
    const mage = hero(state, "mage", 4, 6, "drenched_mending");
    const ally = hero(state, "ally", 5, 6);
    const dry = hero(state, "dry", 6, 6);
    ally.conditions.push({ kind: "wet", rounds: 2 });
    mage.conditions.push({ kind: "wet", rounds: 2 });
    const ctx = ctxOf(state);
    expect(heal(ctx, ally, 10, { actor: "mage", what: "mend" })).toBe(15);
    expect(heal(ctx, dry, 10, { actor: "mage", what: "mend" })).toBe(10);
    expect(heal(ctx, mage, 10, { actor: "mage", what: "mend" })).toBe(15);
  });

  it("Flanking: advantage on an enemy beside an ally", () => {
    const state = board();
    const rogue = hero(state, "rogue", 4, 6, "flanking");
    const bandit = foe(state, 6, 6);
    expect(attackContext(state, rogue, bandit, { melee: false }).advWhy).not.toContain("Flanking");
    hero(state, "ally", 7, 6);
    expect(attackContext(state, rogue, bandit, { melee: false }).advWhy).toContain("Flanking");
  });

  it("Long Shot: a hex further for what is aimed off, not for a cone; and a hex further to throw", () => {
    const plain = { stats: undefined, level: 1 };
    const bow = { ...plain, passives: ["long_shot" as const] };
    expect(tacticFor(bow, "pistol_shot").range).toBe(tacticFor(plain, "pistol_shot").range + PASSIVE_TUNING.longShot);
    expect(tacticFor(bow, "scattershot")).toEqual(tacticFor(plain, "scattershot"));
    expect(tacticFor(bow, "stab")).toEqual(tacticFor(plain, "stab"));
    expect(loadoutOf([weaponItem("shortbow", "rare", 3)]).extras.throw_range).toBe(PASSIVE_TUNING.longShot);
  });

  it("Long Reach: a blow by hand at one target reaches two hexes", () => {
    const state = board();
    const warden = hero(state, "warden", 4, 6, undefined, "warden", ["goading_strike"]);
    const bandit = foe(state, 6, 6);
    expect(checkAbility(state, warden, "goading_strike", { target: bandit.id })).toMatch(/Too far/);
    warden.passives = ["long_reach"];
    expect(checkAbility(state, warden, "goading_strike", { target: bandit.id })).toBeNull();
    bandit.pos = at(7, 6);
    expect(checkAbility(state, warden, "goading_strike", { target: bandit.id })).toMatch(/Too far/);
  });

  it("Hooked: a blow of opportunity that lands leaves the enemy Slowed", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const state = board(seed);
      const rogue = hero(state, "rogue", 4, 6, "hooked", "rogue", ["tear"]);
      rogue.hp = 1000;
      const bandit = foe(state, 5, 6);
      const ctx = ctxOf(state, seed);
      walk(ctx, bandit, [bandit.pos, at(6, 6)], null);
      const landed = ctx.events.some((e) => e.t === "hit" && e.actor === "rogue");
      if (!landed) continue;
      expect(has(bandit, "slowed")).toBe(true);
      return;
    }
    throw new Error("the blow never landed");
  });

  it("Heartwood: anyone healed, the healer too, keeps a spur of the healer's Wisdom for their next attack, until the fight ends", () => {
    const state = board();
    const druid = hero(state, "druid", 4, 6, "heartwood", "druid");
    const ally = hero(state, "ally", 5, 6);
    const ctx = ctxOf(state);
    heal(ctx, druid, 5, { actor: "druid", what: "mend" });
    expect(has(druid, "heartwood")).toBe(true);
    heal(ctx, ally, 5, { actor: "druid", what: "mend" });
    heal(ctx, ally, 5, { actor: "druid", what: "mend" });
    const held = ally.conditions.find((c) => c.kind === "heartwood")!;
    expect(held.amount).toBe(1);
    expect(held.carried?.damage).toBe(Math.max(1, Math.round(statOf(druid, "wis") * PASSIVE_TUNING.heartwoodWis)));
    attackMade(ctx, ally);
    expect(has(ally, "heartwood")).toBe(false);
    leaveFight(druid);
    expect(has(druid, "heartwood")).toBe(false);
  });

  it("Coral Ward: anyone healed, the healer too, gets Defence and saves until the healer's next turn", () => {
    const state = board();
    const druid = hero(state, "druid", 4, 6, "coral_ward", "druid");
    const ally = hero(state, "ally", 5, 6);
    const ctx = ctxOf(state);
    heal(ctx, druid, 5, { actor: "druid", what: "mend" });
    heal(ctx, ally, 5, { actor: "druid", what: "mend" });
    heal(ctx, ally, 5, { actor: "druid", what: "mend" });
    for (const u of [druid, ally]) {
      expect(defenceMods(u)).toContainEqual({ name: "Coral Ward", n: PASSIVE_TUNING.coralDefence });
      expect(saveMods(u)).toContainEqual({ name: "Coral Ward", n: PASSIVE_TUNING.coralSaves });
    }
    expect(defenceMods(ally).filter((m) => m.name === "Coral Ward")).toHaveLength(1);
    untilOver(state, ally);
    expect(has(druid, "coral_ward")).toBe(true);
    untilOver(state, druid);
    expect(has(druid, "coral_ward") || has(ally, "coral_ward")).toBe(false);
  });

  it("Close Harmony: Fumbling or Inspired given within two hexes, to someone with none, is two stacks", () => {
    const state = board();
    const bard = hero(state, "bard", 4, 6, "close_harmony", "bard");
    const near = foe(state, 6, 6);
    const far = foe(state, 7, 6);
    const ctx = ctxOf(state);
    addUses(ctx, near, "fumbling", 1, bard);
    addUses(ctx, far, "fumbling", 1, bard);
    addUses(ctx, bard, "inspired", 1, bard);
    expect([stacksOf(near, "fumbling"), stacksOf(far, "fumbling"), stacksOf(bard, "inspired")]).toEqual([2, 1, 2]);
    // Only to someone with none of it yet: a second stack near at hand is one.
    addUses(ctx, near, "fumbling", 1, bard);
    addUses(ctx, bard, "inspired", 1, bard);
    expect([stacksOf(near, "fumbling"), stacksOf(bard, "inspired")]).toEqual([3, 3]);
  });

  it("Piper's Call: an ability that hurts an enemy inspires the ally nearest it, once", () => {
    const state = board();
    const bard = hero(state, "bard", 4, 6, "pipers_call", "bard");
    const near = hero(state, "near", 7, 6);
    const far = hero(state, "far", 2, 6);
    const bandit = foe(state, 6, 6);
    const ctx = ctxOf(state);
    damage(ctx, bandit, 5, { actor: "bard", what: "blasting_tone" });
    damage(ctx, bandit, 5, { actor: "bard", what: "blasting_tone" });
    expect([stacksOf(near, "inspired"), stacksOf(far, "inspired"), stacksOf(bard, "inspired")]).toEqual([1, 0, 0]);
  });

  it("Rousing Air: anyone healed, the healer too, gets a stack of Inspired", () => {
    const state = board();
    const bard = hero(state, "bard", 4, 6, "rousing_air", "bard");
    const ally = hero(state, "ally", 5, 6);
    const ctx = ctxOf(state);
    heal(ctx, ally, 5, { actor: "bard", what: "hornpipe" });
    heal(ctx, bard, 5, { actor: "bard", what: "hornpipe" });
    expect([stacksOf(ally, "inspired"), stacksOf(bard, "inspired")]).toEqual([1, 1]);
    // Someone already Inspired gets no more.
    heal(ctx, ally, 5, { actor: "bard", what: "hornpipe" });
    expect(stacksOf(ally, "inspired")).toBe(1);
  });

  it("Starlit: the holder's whole side does more to what is lit by Guiding Light", () => {
    const state = board();
    hero(state, "sage", 2, 6, "starlit", "sage");
    hero(state, "ally", 4, 6);
    const bandit = foe(state, 5, 6);
    const ctx = ctxOf(state);
    expect(damage(ctx, bandit, 100, { actor: "ally", what: "bash" })).toBe(100);
    bandit.conditions.push({ kind: "guiding_light", rounds: 2 });
    expect(damage(ctx, bandit, 100, { actor: "ally", what: "bash" })).toBe(100 + PASSIVE_TUNING.starlitPct);
  });

  it("Undertow: more for every stack of Drowning on the other side, all told", () => {
    const state = board();
    hero(state, "warlock", 4, 6, "undertow", "warlock");
    const a = foe(state, 5, 6);
    const b = foe(state, 8, 6);
    a.conditions.push({ kind: "drowning", rounds: 2, amount: 2 });
    b.conditions.push({ kind: "drowning", rounds: 2, amount: 1 });
    expect(damage(ctxOf(state), b, 100, { actor: "warlock", what: "sink" })).toBe(100 + 3 * PASSIVE_TUNING.undertowPct);
  });

  it("Point Blank: an ability that reaches past arm's length does more to an enemy beside the holder", () => {
    const state = board();
    hero(state, "gunner", 4, 6, "point_blank");
    const beside = foe(state, 5, 6);
    const away = foe(state, 8, 6);
    const ctx = ctxOf(state);
    expect(damage(ctx, beside, 100, { actor: "gunner", what: "scattershot" })).toBe(100 + PASSIVE_TUNING.pointBlankPct);
    expect(damage(ctx, away, 100, { actor: "gunner", what: "scattershot" })).toBe(100);
    expect(damage(ctx, beside, 100, { actor: "gunner", what: "bludgeon" })).toBe(100);
  });

  it("Off Balance: an enemy moved by force is left Fumbling", () => {
    const state = board();
    hero(state, "gunner", 4, 6, "off_balance");
    const bandit = foe(state, 5, 6);
    expect(shift(ctxOf(state), bandit, at(6, 6), "gunner")).toBe("moved");
    expect(stacksOf(bandit, "fumbling")).toBe(1);
  });

  it("Off Balance: driven back several hexes is one forced movement, told as one and Fumbling once", () => {
    const state = board();
    const gunner = hero(state, "gunner", 4, 6, "off_balance");
    const bandit = foe(state, 5, 6);
    const ctx = ctxOf(state);
    const drive = force(ctx, bandit, gunner.id);
    for (let k = 0; k < 3; k++) expect(push(ctx, gunner.pos, bandit, gunner.id, undefined, drive)).toBe("moved");
    drive.end();
    expect(bandit.pos).toEqual(at(8, 6));
    expect(ctx.events.filter((e) => e.t === "shoved")).toEqual([{ t: "shoved", id: "gunner", target: bandit.id, from: at(5, 6), to: at(8, 6), path: [at(6, 6), at(7, 6), at(8, 6)] }]);
    expect(stacksOf(bandit, "fumbling")).toBe(1);
  });
});
