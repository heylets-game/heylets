// A wary walk (ZoneAction move `wary`: one of a group following its lead, out of a fight) goes round every hex a band
// that has noticed nobody would see the walker on (fighting.ts watchedHexes); a plain walk goes straight through.

import { describe, expect, it } from "vitest";
import { posKey } from "@heylets/core";
import { at, flatBoard, must, standEnemy, standHero, unit } from "../test/zoneBoard";
import { watchedHexes } from "./fighting";
import type { ZoneEvent, ZoneState } from "./types";

const hero = { classId: "paladin", level: 3, abilities: ["bash"], items: {} };

/** Ann at (2,6), a bandit band at (8,9) that has noticed nobody, and open ground everywhere. */
function setUp(): ZoneState {
  const state = flatBoard({ rng: 7, start: at(1, 1), options: { party: 1 }, flags: { aiOff: true } });
  standHero(state, "ann", at(2, 6), hero);
  standEnemy(state, "bandit", at(8, 9), "g1");
  return state;
}

describe("a wary walk", () => {
  it("goes round where a band would see them, and starts no fight; a plain walk is seen", () => {
    const state = setUp();
    const watched = watchedHexes(state, unit(state, "ann"));
    // The straight way east along row 6 passes within sight of the band.
    expect(watched.has(posKey(at(8, 6)))).toBe(true);

    const events: ZoneEvent[] = [];
    const after = must(state, { type: "move", by: "ann", unit: "ann", to: at(14, 6), wary: true }, events);
    expect(unit(after, "ann").pos).toEqual(at(14, 6));
    expect(after.encounter).toBeFalsy();
    const went = events.flatMap((e) => (e.t === "moved" ? e.path : []));
    expect(went.some((p) => watched.has(posKey(p)))).toBe(false);

    const seen = must(state, { type: "move", by: "ann", unit: "ann", to: at(14, 6) });
    expect(seen.encounter).toBeTruthy();
  });
});
