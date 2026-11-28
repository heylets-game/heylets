// What a hero's gear adds besides stats (gearstats.ts GEAR_EXTRAS), in a fight: each extra goes into the one number
// it names, shown as "Gear" wherever the roll says what made it up.

import { describe, expect, it } from "vitest";
import { at, flatBoard, must, standEnemy, standHero } from "../test/zoneBoard";
import { ABILITIES } from "../content";
import type { Extras } from "../gearstats";
import { maxHpFor } from "../progression";
import { damageRoll } from "./combat";
import { attackContext, defenceMods, defenceOf, saveBonus, saveMods } from "./engine";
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
