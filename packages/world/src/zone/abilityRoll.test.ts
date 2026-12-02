import { describe, expect, it } from "vitest";
import { at, flatBoard, must, standEnemy as enemy, standHero, unit } from "../test/zoneBoard";
import { ABILITIES } from "../content";
import { damageRoll, healRoll } from "./combat";
import { STAT_GROWTH, rangeAverage, rangeFor, statOf } from "./rules";
import type { Unit, ZoneEvent } from "./types";

// What an ability's tooltip says it rolls is what it rolls: the ability's own range, grown by the hero's stat, weapon
// and level.

function board(level: number) {
  let state = flatBoard({ rng: 1, start: at(1, 6), options: { party: 2 } });
  state.aiOff = true;
  const ann = Object.assign(standHero(state, "ann", at(5, 6), { classId: "qa_paladin", level, abilities: ["bash"], items: {} }), { hp: 900, maxHp: 900 });
  const foe = Object.assign(enemy(state, "skeleton", at(6, 6)), { hp: 900, maxHp: 900 });
  state = must(state, { type: "dev", by: "ann", dev: { op: "start_fight" } });
  return { state, ann: ann.id, foe: foe.id };
}

describe("an ability's roll as its user would make it", () => {
  it("grows the ability's own range by the hero's stat", () => {
    const low = board(1);
    const high = board(9);
    const bash = ABILITIES.bash;
    // The number the range is made from: the ability's, and what Bash grows it by (STAT_GROWTH of it for every Strength).
    const made = (u: Unit) => rangeFor(bash.damage! * (1 + STAT_GROWTH * statOf(u, "str")));
    expect(damageRoll(low.state, unit(low.state, "ann"), bash)).toEqual(made(unit(low.state, "ann")));
    expect(damageRoll(high.state, unit(high.state, "ann"), bash)).toEqual(made(unit(high.state, "ann")));
    expect(rangeAverage(damageRoll(high.state, unit(high.state, "ann"), bash))).toBeGreaterThan(rangeAverage(rangeFor(bash.damage!)));
    const heal = Object.values(ABILITIES).find((a) => a.heal && !a.damage)!;
    expect(rangeAverage(healRoll(unit(high.state, "ann"), heal))).toBeGreaterThan(rangeAverage(rangeFor(heal.heal!)));
  });

  it("is what a blow then rolls", () => {
    for (let seed = 1; seed < 40; seed++) {
      let { state, foe } = board(7);
      state.rng = seed;
      const shown = damageRoll(state, unit(state, "ann"), ABILITIES.bash);
      const events: ZoneEvent[] = [];
      state = must(state, { type: "use", by: "ann", unit: "ann", ability: "bash", target: foe }, events);
      const hit = events.find((e) => e.t === "hit" && e.what === "bash");
      if (hit?.t !== "hit" || hit.crit) continue;
      expect(hit.dice).toMatchObject({ min: shown.min, max: shown.max, plus: 0 });
      return;
    }
    throw new Error("never landed");
  });
});
