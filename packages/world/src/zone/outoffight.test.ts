import { describe, expect, it } from "vitest";
import { at, fails, flatBoard, has, inAFight, must, standEnemy as enemy, standHero, unit } from "../test/zoneBoard";
import { ABILITIES, onlyInFights } from "../content";
import { AP_TURN } from "./kit";
import { FIGHTS_ONLY, checkAbility } from "./combat";
import type { ZoneEvent } from "./types";

// Out of a fight, no condition takes hold but Lucky, and the abilities for the user or an ally (onlyInFights) wait
// for one. A blow that starts a fight is part of it: what it leaves takes hold.

const kit = (abilities: string[]) => ({ classId: "qa_paladin", level: 1, abilities, items: {} });

function calm(abilities: string[]) {
  const state = flatBoard({ rng: 12345, start: at(1, 6), options: { party: 2 } });
  state.aiOff = true;
  standHero(state, "ann", at(5, 6), kit(abilities));
  standHero(state, "bo", at(4, 6), kit(abilities));
  const foe = enemy(state, "dummy", at(6, 6), "g1", { hp: 500, maxHp: 500 }).id;
  return { state, foe };
}

describe("out of a fight", () => {
  it("only abilities aimed at enemies can be used: those for the user or an ally are for a fight", () => {
    expect(onlyInFights(ABILITIES.take_aim)).toBe(true);
    expect(onlyInFights(ABILITIES.mend)).toBe(true);
    expect(onlyInFights(ABILITIES.hex)).toBe(false);
    const { state } = calm(["take_aim", "mend"]);
    expect(fails(state, { type: "use", by: "ann", unit: "ann", ability: "take_aim" })).toBe(FIGHTS_ONLY);
    expect(fails(state, { type: "use", by: "ann", unit: "ann", ability: "mend", target: "bo" })).toBe(FIGHTS_ONLY);
    expect(state.units.every((u) => u.conditions.length === 0)).toBe(true);
  });

  it("one for an ally can still go to a friend in a fight", () => {
    const { state } = calm(["mend"]);
    inAFight(state, "bo");
    expect(checkAbility(state, unit(state, "ann"), "mend", { target: "bo" })).toBeNull();
    expect(checkAbility(state, unit(state, "ann"), "mend", { target: "ann" })).toBe(FIGHTS_ONLY);
  });

  it("what was asked for out of a fight is not done in one that has taken them in since", () => {
    const { state } = calm([]);
    inAFight(state, "bo");
    // And it is Bo's turn, with AP to walk on.
    state.encounter!.acting = ["bo"];
    state.encounter!.budgets.bo = { ap: AP_TURN, move: 5, stride: 2, disengaged: false };
    // Bo's walk was sent before the fight took Bo in: refused, not walked on Bo's turn.
    expect(fails(state, { type: "move", by: "bo", unit: "bo", to: at(3, 6), calm: true })).toBe("A fight has begun.");
    // Asked for in the fight, it is.
    must(state, { type: "move", by: "bo", unit: "bo", to: at(3, 6) });
    // Ann is still out of it: hers goes ahead.
    must(state, { type: "move", by: "ann", unit: "ann", to: at(5, 5), calm: true });
  });

  it("the ground does no harm: fire and poison underfoot neither hurt nor leave anything", () => {
    let { state } = calm([]);
    // Nobody about to start a fight with.
    state.units = state.units.filter((u) => u.side === "hero");
    state = must(state, { type: "dev", by: "dev", dev: { op: "paint", kind: "fire", hexes: [at(5, 5)] } });
    state = must(state, { type: "dev", by: "dev", dev: { op: "paint", kind: "poison", hexes: [at(5, 7)] } });
    for (const to of [at(5, 5), at(5, 7)]) state = must(state, { type: "move", by: "ann", unit: "ann", to });
    expect(state.encounter).toBeNull();
    expect(unit(state, "ann")).toMatchObject({ hp: unit(state, "ann").maxHp, conditions: [] });
  });

  it("a blow that starts a fight leaves what it leaves, as the fight begins", () => {
    let landed = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { state, foe } = calm(["hex"]);
      state.rng = seed;
      const events: ZoneEvent[] = [];
      const after = must(state, { type: "use", by: "ann", unit: "ann", ability: "hex", target: foe }, events);
      expect(after.encounter?.order).toContain(foe);
      // Its band is told as having come because it was struck, by Ann.
      expect(events).toContainEqual(expect.objectContaining({ t: "alert", why: { kind: "struck", by: "ann" } }));
      const failed = events.some((e) => e.t === "roll" && e.roll.kind === "save" && e.roll.id === foe && !e.roll.ok);
      expect(has(after, foe, "fumbling"), `seed ${seed}`).toBe(failed);
      if (failed) landed++;
    }
    expect(landed).toBeGreaterThan(0);
  });
});
