// How a boat finds its way over the atlas's water: round islands, never over them (seaway.ts).

import { hexDistance, posKey, type HexPos } from "@gantt-quest/core";
import { describe, expect, it } from "vitest";
import { ATLAS_HOME, atlasGround, atlasNodeById, smoothWay, seaWay, type IsWater } from "./index";

/** Land is whatever `land` says; everything else is sea. */
const sea = (land: (h: HexPos) => boolean): IsWater => (h) => !land(h);
/** An island: every hex within `radius` of `middle`. */
const island = (middle: HexPos, radius: number) => (h: HexPos) => hexDistance(h, middle) <= radius;

/** Every hex a straight line from a to b passes over, sampled finely. */
function over(a: HexPos, b: HexPos): HexPos[] {
  const out: HexPos[] = [];
  const steps = Math.max(1, hexDistance(a, b) * 6);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const fq = a.q + (b.q - a.q) * t, fr = a.r + (b.r - a.r) * t, fs = -fq - fr;
    let q = Math.round(fq), r = Math.round(fr);
    const s = Math.round(fs);
    const dq = Math.abs(q - fq), dr = Math.abs(r - fr), ds = Math.abs(s - fs);
    if (dq > dr && dq > ds) q = -r - s;
    else if (dr > ds) r = -q - s;
    out.push({ q, r });
  }
  return out;
}

describe("seaWay", () => {
  it("sails straight over open sea", () => {
    const way = seaWay(sea(() => false), { q: 0, r: 0 }, { q: 6, r: 0 })!;
    expect(way[0]).toEqual({ q: 0, r: 0 });
    expect(way.at(-1)).toEqual({ q: 6, r: 0 });
    expect(way).toHaveLength(7);
  });

  it("goes round an island that lies in the way, and never steps onto land", () => {
    const land = island({ q: 4, r: 0 }, 3);
    const way = seaWay(sea(land), { q: -2, r: 0 }, { q: 10, r: 0 })!;
    expect(way.at(-1)).toEqual({ q: 10, r: 0 });
    expect(way.length).toBeGreaterThan(13);
    for (const h of way) expect(land(h), posKey(h)).toBe(false);
    for (let i = 1; i < way.length; i++) expect(hexDistance(way[i - 1], way[i])).toBe(1);
  });

  it("ends at the coast when it is bound for an island's middle", () => {
    const land = island({ q: 5, r: 0 }, 3);
    const way = seaWay(sea(land), { q: -4, r: 2 }, { q: 5, r: 0 })!;
    const end = way.at(-1)!;
    expect(land(end)).toBe(false);
    // The nearest water to the middle is a hex off the shore (radius 3, so 4 from the middle).
    expect(hexDistance(end, { q: 5, r: 0 })).toBe(4);
    for (const h of way) expect(land(h)).toBe(false);
  });

  it("has no way from the land, and goes no further than the water it can reach", () => {
    const land = island({ q: 0, r: 0 }, 2);
    expect(seaWay(sea(land), { q: 0, r: 0 }, { q: 8, r: 0 })).toBeNull();
    // A pool in the island, cut off from the sea: the boat in it can go nowhere.
    const pool = (h: HexPos) => hexDistance(h, { q: 0, r: 0 }) <= 4 && !(h.q === 0 && h.r === 0);
    expect(seaWay(sea(pool), { q: 0, r: 0 }, { q: 9, r: 0 })).toEqual([{ q: 0, r: 0 }]);
  });

  it("keeps off the shore where it can", () => {
    // A long wall of land with the sea to its north: the way hugs the wall by choice only if there is no more room.
    const wall = (h: HexPos) => h.r === 0 && h.q >= 0 && h.q <= 20;
    const way = seaWay(sea(wall), { q: -3, r: -1 }, { q: 24, r: -1 })!;
    const shore = way.filter((h) => [{ q: 0, r: 1 }, { q: -1, r: 1 }, { q: 1, r: 0 }, { q: 1, r: -1 }, { q: 0, r: -1 }, { q: -1, r: 0 }].some((d) => wall({ q: h.q + d.q, r: h.r + d.r })));
    expect(shore.length).toBeLessThanOrEqual(1);
  });
});

describe("smoothWay", () => {
  it("takes the zigzag out of a way, leaving straight runs over open water", () => {
    const land = island({ q: 4, r: 0 }, 3);
    const water = sea(land);
    const way = seaWay(water, { q: -2, r: 0 }, { q: 10, r: 0 })!;
    const smooth = smoothWay(water, way);
    expect(smooth.length).toBeLessThan(way.length);
    expect(smooth[0]).toEqual(way[0]);
    expect(smooth.at(-1)).toEqual(way.at(-1));
    // Every point of every straight run is water.
    for (let i = 1; i < smooth.length; i++) for (const h of over(smooth[i - 1], smooth[i])) expect(land(h), `${posKey(h)} on a run`).toBe(false);
  });

  it("leaves a short way alone", () => {
    const water = sea(() => false);
    expect(smoothWay(water, [{ q: 0, r: 0 }])).toEqual([{ q: 0, r: 0 }]);
    expect(smoothWay(water, [{ q: 0, r: 0 }, { q: 1, r: 0 }])).toEqual([{ q: 0, r: 0 }, { q: 1, r: 0 }]);
  });
});

describe("over the atlas's own seas", () => {
  const seed = "CREWAA";
  // (The ground is worked out once for each hex: a search looks at the same ones again and again.)
  const memo = new Map<string, number>();
  const known = new Map<string, boolean>();
  const water: IsWater = (h) => {
    const key = posKey(h);
    if (!known.has(key)) known.set(key, atlasGround(seed, h, memo).biome === "water");
    return known.get(key)!;
  };

  it("takes a boat from the open water off the Harbor to the coast of every place near, without crossing any land", () => {
    const home = atlasNodeById(seed, ATLAS_HOME)!;
    // Open water some way out, as the ship's mooring is found.
    let from: HexPos | null = null;
    for (let r = 4; r < 14 && !from; r++) for (let q = -r; q <= r && !from; q++) {
      const h = { q: home.hex.q + q, r: home.hex.r + r };
      if ([h, ...[0, 1, 2, 3, 4, 5].map((k) => ({ q: h.q + Math.round(2 * Math.cos((k * Math.PI) / 3)), r: h.r + Math.round(2 * Math.sin((k * Math.PI) / 3)) }))].every(water)) from = h;
    }
    expect(from).not.toBeNull();
    let sailed = 0;
    for (const id of ["1,0", "1,-1", "0,-1", "-1,0", "-1,1", "0,1", "2,0", "2,-1", "1,1", "2,-2"]) {
      const place = atlasNodeById(seed, id)!;
      const way = seaWay(water, from!, place.hex);
      if (!way) continue;
      sailed++;
      const smooth = smoothWay(water, way);
      for (const h of way) expect(water(h), `${id}: ${posKey(h)}`).toBe(true);
      for (let i = 1; i < smooth.length; i++) for (const h of over(smooth[i - 1], smooth[i])) expect(water(h), `${id}: a run over ${posKey(h)}`).toBe(true);
    }
    expect(sailed).toBeGreaterThan(5);
  }, 30_000);
});
