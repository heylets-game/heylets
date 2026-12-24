// Water leaves whoever crosses it Wet (surfaces.ts). One already Wet crosses more of it without a word or a pause:
// their walk is one walk, and it only keeps them Wet.

import { describe, expect, it } from "vitest";
import { posKey } from "@heylets/core";
import { makeRng } from "../rng";
import { at, flatBoard, inAFight, standHero } from "../test/zoneBoard";
import { walk } from "./combat";
import type { Ctx } from "./engine";
import type { ZoneEvent } from "./types";

describe("water underfoot", () => {
  it("one already Wet walks through puddles as one walk, and nothing is said", () => {
    const state = flatBoard({ rng: 3, start: at(1, 1), options: { party: 1 }, flags: { aiOff: true } });
    const ann = standHero(state, "ann", at(2, 6), { classId: "paladin", level: 3, abilities: ["bash"], items: {} });
    inAFight(state, "ann");
    for (const c of [3, 5]) state.surfaces[posKey(at(c, 6))] = { kind: "water", rounds: 5 } as never;
    ann.conditions.push({ kind: "wet", rounds: 1 });
    const ctx: Ctx = { state, rng: makeRng(1), events: [] as ZoneEvent[], effects: [] };
    walk(ctx, ann, [at(3, 6), at(4, 6), at(5, 6), at(6, 6)], null);
    // (How long it now stays is told as a `changed`, which says nothing and does not break the walk.)
    expect(ctx.events.filter((e) => e.t !== "changed")).toEqual([{ t: "moved", id: "ann", path: [at(3, 6), at(4, 6), at(5, 6), at(6, 6)] }]);
    expect(ann.conditions.find((c) => c.kind === "wet")?.rounds).toBe(2);
  });
});
