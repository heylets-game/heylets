// What a hero's gear adds besides stats (gearstats.ts GEAR_EXTRAS), in a fight: each extra goes into the one number
// it names, shown as "Gear" wherever the roll says what made it up.

import { describe, expect, it } from "vitest";
import { at, flatBoard, must, standEnemy, standHero, unit } from "../test/zoneBoard";
import { ABILITIES } from "../content";
import type { Extras } from "../gearstats";
import { maxHpFor } from "../progression";
import { makeRng } from "../rng";
import { checkThrow, damageRoll, doCommon } from "./combat";
import { attackContext, defenceMods, defenceOf, saveBonus, saveMods, type Ctx } from "./engine";
import { critMultiplier } from "./rules";
import { zoneHero } from "./zone";
import type { HexPos } from "@gantt-quest/core";
import type { Roll, Unit, ZoneEvent, ZoneState } from "./types";

const board = (seed = 12345): ZoneState => flatBoard({ rng: seed, start: at(1, 1), options: { party: 1 }, flags: { aiOff: true } });
const hero = (state: ZoneState, pos: HexPos, extras: Extras = {}, classId = "qa_paladin", abilities = ["bash"]): Unit => {
  const u = standHero(state, "ann", pos, { classId, level: 1, abilities, items: {} });
  if (Object.keys(extras).length > 0) u.extras = extras;
  return u;
};
const foe = (state: ZoneState, pos: HexPos): Unit => standEnemy(state, "bandit", pos, "g1", { hp: 500, maxHp: 500 });

describe("gear extras in a fight", () => {
  it("Defence: on top of the hero's own, shown as Gear", () => {
    const state = board();
    const plain = defenceOf(hero(state, at(4, 6)), state);
    const u = hero(board(), at(4, 6), { defence: 2 });
    expect(defenceOf(u)).toBe(plain + 2);
    expect(defenceMods(u)).toContainEqual({ name: "Gear", n: 2 });
  });

  it("to hit: added to every attack the hero makes", () => {
    const state = board();
    const target = foe(state, at(5, 6));
    const u = hero(state, at(4, 6), { to_hit: 3 });
    const c = attackContext(state, u, target, { melee: true });
    expect(c.parts).toContainEqual({ name: "Gear", n: 3 });
    delete u.extras;
    expect(attackContext(state, u, target, { melee: true }).mods).toBe(c.mods - 3);
  });

  it("saves: added to every save, shown with Weakened", () => {
    const u = hero(board(), at(4, 6), { saves: 2 });
    const plain = hero(board(), at(4, 6));
    expect(saveBonus(u, "agi")).toBe(saveBonus(plain, "agi") + 2);
    expect(saveMods(u)).toEqual([{ name: "Gear", n: 2 }]);
    u.conditions.push({ kind: "weakened", rounds: 2, amount: 1 });
    expect(saveBonus(u, "agi")).toBe(saveBonus(plain, "agi") + 1);
  });

  it("damage: added to the hero's damage as the moment's is", () => {
    const state = board();
    const u = hero(state, at(4, 6), { damage: 2 });
    const plain = hero(board(), at(4, 6));
    expect(damageRoll(state, u, ABILITIES.bash).plus).toBe(damageRoll(board(), plain, ABILITIES.bash).plus + 2);
  });

  it("critical hit multiplier: on top of what Dexterity adds", () => {
    const u = hero(board(), at(4, 6), { crit: 0.25 });
    const plain = hero(board(), at(4, 6));
    expect(critMultiplier(u)).toBeCloseTo(critMultiplier(plain) + 0.25, 5);
  });

  it("max HP: on top of what Vitality and level give, carried into the map", () => {
    const stats = { str: 5, int_stat: 5, vit: 5, agi: 5, dex: 5, wis: 5 };
    expect(maxHpFor(stats, 3, { max_hp: 7 })).toBe(maxHpFor(stats, 3) + 7);
    const sheet = { id: "ann", name: "Ann", classId: "qa_paladin", level: 3, base: stats, bonus: {}, weapon: "mace", extras: { max_hp: 7, defence: 1 } };
    const h = zoneHero(sheet);
    expect(h.maxHp).toBe(maxHpFor(stats, 3) + 7);
    expect(h.extras).toEqual({ max_hp: 7, defence: 1 });
  });

  it("initiative and the saves the hero's abilities ask for: added to the rolls", () => {
    const rollsOf = (extras: Extras) => {
      const out: Roll[] = [];
      for (let seed = 1; seed <= 30; seed++) {
        let state = board(seed);
        hero(state, at(4, 6), extras);
        foe(state, at(5, 6));
        const events: ZoneEvent[] = [];
        state = must(state, { type: "dev", by: "ann", dev: { op: "start_fight" } }, events);
        for (let i = 0; i < 40 && state.encounter && state.encounter.acting[0] !== "ann"; i++) state = must(state, { type: "timeout" });
        const bandit = state.units.find((u) => u.side === "enemy")!;
        must(state, { type: "use", by: "ann", unit: "ann", ability: "bash", target: bandit.id }, events);
        out.push(...events.flatMap((e) => (e.t === "roll" ? [e.roll] : [])));
      }
      return out;
    };
    const plain = rollsOf({});
    const geared = rollsOf({ initiative: 2, save_dc: 3 });
    const init = (rolls: Roll[]) => rolls.find((r) => r.kind === "initiative" && r.id === "ann")!.bonus;
    expect(init(geared)).toBe(init(plain) + 2);
    const dc = (rolls: Roll[]) => rolls.find((r) => r.kind === "save" && r.label.startsWith("Resist"))?.vs;
    expect(dc(plain)).toBeDefined();
    expect(dc(geared)).toBe(dc(plain)! + 3);
  });

  it("healing: added to the hero's heals, shown as Gear", () => {
    const heals = (extras: Extras) => {
      let state = board();
      const u = hero(state, at(4, 6), extras, "devops_mage", ["mend"]);
      u.hp = 1;
      foe(state, at(8, 6));
      state = must(state, { type: "dev", by: "ann", dev: { op: "start_fight" } });
      for (let i = 0; i < 40 && state.encounter && state.encounter.acting[0] !== "ann"; i++) state = must(state, { type: "timeout" });
      const events: ZoneEvent[] = [];
      state = must(state, { type: "use", by: "ann", unit: "ann", ability: "mend", target: "ann" }, events);
      return events.find((e) => e.t === "heal") as Extract<ZoneEvent, { t: "heal" }>;
    };
    const geared = heals({ healing: 4 });
    expect(geared.dice?.mods).toContainEqual({ name: "Gear", n: 4 });
    expect(heals({}).dice?.mods ?? []).not.toContainEqual(expect.objectContaining({ name: "Gear" }));
  });
});

// How far they throw and how far they shove.

const thrower = { classId: "qa_paladin", level: 3, abilities: ["bash"], items: { acid: 3 } };

function setUp() {
  let state = flatBoard({ rng: 12345, start: at(2, 6), options: { party: 1 }, flags: { shareTurns: true } });
  state.aiOff = true;
  Object.assign(standHero(state, "ann", at(4, 6), thrower), { hp: 900, maxHp: 900 });
  const brute = standEnemy(state, "brute", at(5, 6), "g1", { hp: 900, maxHp: 900 }).id;
  state = must(state, { type: "dev", by: "ann", dev: { op: "start_fight" } });
  return { state, brute };
}

/** Ann shoves the brute, seed after seed until it lands: where it ends up. */
function shoveLands(state: ZoneState, brute: string) {
  for (let seed = 1; seed <= 60; seed++) {
    const ctx: Ctx = { state: structuredClone(state), rng: makeRng(seed), events: [] as ZoneEvent[], effects: [] };
    doCommon(ctx, unit(ctx.state, "ann"), "shove", { target: brute }, null);
    if (!ctx.events.some((e) => e.t === "miss")) return unit(ctx.state, brute).pos;
  }
  throw new Error("never landed");
}

describe("gear extras for throwing and shoving", () => {
  it("a Shove pushes a hex further for each point of Shove distance", () => {
    const { state, brute } = setUp();
    expect(shoveLands(state, brute)).toEqual(at(6, 6));
    unit(state, "ann").extras = { shove: 2 };
    expect(shoveLands(state, brute)).toEqual(at(8, 6));
  });

  it("throw range reaches as many hexes further as the gear adds", () => {
    const { state } = setUp();
    const ann = unit(state, "ann");
    const furthest = () => Math.max(...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter((d) => checkThrow(state, ann, "acid", at(4 + d, 6)) === null));
    const without = furthest();
    ann.extras = { throw_range: 3 };
    expect(furthest()).toBe(without + 3);
  });
});
