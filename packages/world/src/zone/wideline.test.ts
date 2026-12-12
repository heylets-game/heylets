import { describe, expect, it } from "vitest";
import { hexDistance, posKey } from "@heylets/core";
import { at, flatBoard } from "../test/zoneBoard";
import { arcHexes } from "./combat";
import { lineFrom } from "./geometry";

// A line can be more than one hex wide (Spread `width`): a band of runs side by side, aimed any way, not only along
// the six ways out of a hex (Wave of Mutilation, Stay Back!).

const board = () => flatBoard({ rng: 1, start: at(2, 2) });
const from = at(6, 6);

describe("a wide line", () => {
  it("is `width` hexes each step out, `length` steps, its middle the 1-wide line", () => {
    const { map } = board();
    for (const aim of [at(9, 6), at(8, 4), at(9, 3), at(4, 9), at(7, 3)]) {
      const wide = lineFrom(map, from, aim, 5, 3);
      expect(wide, posKey(aim)).toHaveLength(15);
      for (let d = 1; d <= 5; d++) expect(wide.filter((p) => hexDistance(from, p) === d), `${posKey(aim)} ${d}`).toHaveLength(3);
      const keys = wide.map(posKey);
      for (const p of lineFrom(map, from, aim, 5)) expect(keys, posKey(aim)).toContain(posKey(p));
    }
  });

  it("3 wide, its first step is the swing of three beside its user", () => {
    const state = board();
    const first = lineFrom(state.map, from, at(9, 6), 1, 3).map(posKey).sort();
    expect(first).toEqual(arcHexes(state, from, at(9, 6)).map(posKey).sort());
  });

  it("aimed between two of the six ways, it points where it is aimed, not the nearest of them", () => {
    const { map } = board();
    // Two hexes off the straight way out along q: the band leans with the aim.
    const leaning = lineFrom(map, from, at(10, 4), 4, 3).map(posKey);
    const straight = lineFrom(map, from, at(10, 6), 4, 3).map(posKey);
    expect(leaning).not.toEqual(straight);
  });
});
