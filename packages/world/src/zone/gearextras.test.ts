import { describe, expect, it } from "vitest";
import { at, flatBoard, must, standEnemy as enemy, standHero, unit } from "../test/zoneBoard";
import { makeRng } from "../rng";
import { checkThrow, doCommon } from "./combat";
import type { Ctx } from "./engine";
import type { ZoneEvent, ZoneState } from "./types";

// Gear extras that reach past a hero's stats into what they can do in a fight: how far they throw, how far they shove.

const hero = { classId: "qa_paladin", level: 3, abilities: ["bash"], items: { acid: 3 } };

function setUp() {
  let state = flatBoard({ rng: 12345, start: at(2, 6), options: { party: 1 }, flags: { shareTurns: true } });
  state.aiOff = true;
  Object.assign(standHero(state, "ann", at(4, 6), hero), { hp: 900, maxHp: 900 });
  const brute = enemy(state, "brute", at(5, 6), "g1", { hp: 900, maxHp: 900 }).id;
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

describe("gear extras in a fight", () => {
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
