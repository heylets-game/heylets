// A zone saved before its woods were thick undergrowth (map.ts Biome) has undergrowth where its forest was, as soon as
// it is loaded (loadZone): slow to cross, and drawn as brush, not trees.

import { describe, expect, it } from "vitest";
import { at, flatBoard } from "../test/zoneBoard";
import { tileAt } from "../map";
import { loadZone } from "./zone";

describe("a zone saved with forest", () => {
  it("has thick undergrowth there once loaded, and the rest of its ground as it was", () => {
    const state = flatBoard({ rng: 1, start: at(1, 1) });
    tileAt(state.map, at(5, 5))!.biome = "forest";
    const before = state.map.tiles.filter((t) => t.biome !== "forest").map((t) => t.biome);
    loadZone(state);
    expect(tileAt(state.map, at(5, 5))!.biome).toBe("undergrowth");
    expect(state.map.tiles.some((t) => t.biome === "forest")).toBe(false);
    expect(state.map.tiles.filter((t) => !(t.q === at(5, 5).q && t.r === at(5, 5).r)).map((t) => t.biome)).toEqual(before);
  });
});
