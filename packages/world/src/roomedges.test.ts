import { describe, expect, it } from "vitest";
import { FURNISHINGS, HUT_TIERS } from "./hut";
import { hexCentre, hutRoom, onCutFloor, placeProblem, hutFloor, wallSheets } from "./hutroom";
import { KEEPER_HOUSES, keeperRoom } from "./keepers";
import { pubRoom } from "./pub";
import { edgeFills, endNotches, sideNotches, squaredWalls } from "./roomedges";
import type { Tile } from "./map";

const key = (p: { q: number; r: number }) => `${p.q},${p.r}`;

describe("a floor's notches", () => {
  /** A deck: `cols` across and `rows` long in a brick layout, water round it. */
  const deck = (cols: number, rows: number): Tile[] => {
    const tiles: Tile[] = [];
    for (let r = -2; r < rows + 2; r++) {
      for (let c = -2; c < cols + 2; c++) tiles.push({ q: c - Math.floor(r / 2), r, biome: r >= 0 && r < rows && c >= 0 && c < cols ? "dock" : "water", h: 0 });
    }
    return tiles;
  };
  const planks = (t: Tile) => t.biome === "dock";

  it("are found down both sides of a deck, one for every row that stops short, and along both its ends", () => {
    const tiles = deck(3, 8);
    const sides = sideNotches(tiles, planks);
    // Each row is short on one side or the other: eight rows, eight notches, four a side.
    expect(sides).toHaveLength(8);
    expect(sides.filter((n) => n.side === -1)).toHaveLength(4);
    expect(sides.filter((n) => n.side === 1)).toHaveLength(4);
    for (const n of sides) expect(planks(n.from)).toBe(true);
    const ends = endNotches(tiles, planks);
    // Past each end, the hexes that reach in between two of the deck's: two at the bow, two at the stern.
    expect(ends.filter((n) => n.room === 1)).toHaveLength(2);
    expect(ends.filter((n) => n.room === -1)).toHaveLength(2);
    // Nothing is a notch twice.
    expect(new Set([...sides, ...ends].map(key)).size).toBe(sides.length + ends.length);
  });

  it("square a deck off: a half hex in every notch down its sides and along its ends, and a quarter at each corner where a full row ends", () => {
    for (const [cols, rows] of [[3, 8], [3, 10], [4, 7]]) {
      const fills = edgeFills(deck(cols, rows), planks);
      const count = (cut: string) => fills.filter((f) => f.cut === cut).length;
      expect(count("side"), `${cols}x${rows}`).toBe(rows);
      // Each end row has a full-width side and a short side: one corner at each end, and half hexes over the rest of it.
      expect(count("corner"), `${cols}x${rows}`).toBe(2);
      expect(count("end"), `${cols}x${rows}`).toBe(cols * 2);
      for (const f of fills) expect(planks(f.from)).toBe(true);
      expect(new Set(fills.map(key)).size).toBe(fills.length);
      // The floor it adds up to is the deck's own square: so many whole hexes' worth of halves and quarters.
      const area = fills.reduce((n, f) => n + (f.cut === "corner" ? 0.25 : 0.5), 0);
      expect(area).toBe(rows / 2 + cols + 0.5);
    }
  });

  it("are not found where something else stands, unless it is allowed", () => {
    const tiles = deck(3, 4).map((t) => (t.biome === "water" ? { ...t, biome: "rock" as const } : t));
    expect(sideNotches(tiles, planks)).toEqual([]);
    expect(endNotches(tiles, planks)).toEqual([]);
    expect(sideNotches(tiles, planks, (there) => there?.biome === "rock").length).toBeGreaterThan(0);
  });
});

describe("a room's cut walls", () => {
  it("are walls, down the sides and along the back, each with the room on one side of it", () => {
    for (const tier of [0, 1, 2]) {
      const room = hutRoom(tier);
      const cuts = squaredWalls(room);
      expect(cuts.size, `tier ${tier}`).toBeGreaterThan(3);
      expect([...cuts.values()].some((c) => c.cut === "side")).toBe(true);
      expect([...cuts.values()].some((c) => c.cut === "end")).toBe(true);
      for (const [k, cut] of cuts) {
        const [q, r] = k.split(",").map(Number);
        expect(room.tiles.find((t) => t.q === q && t.r === r)!.biome, k).toBe("wall");
        // The room's side of it is floor it gave up; the far side is still wall.
        const mid = hexCentre({ q, r });
        // A little way toward the room (both ways, in a corner) is floor it gave up; the same way out is still wall.
        const [dx, dz] = cut.cut === "side" ? [cut.room, 0] : cut.cut === "end" ? [0, cut.room] : [cut.rx, cut.rz];
        const off = (d: number) => ({ x: mid.x + dx * d, z: mid.z + dz * d });
        expect(onCutFloor(room, off(0.3)), k).toBe(true);
        expect(onCutFloor(room, off(-0.3)), k).toBe(false);
      }
      // The same every time it is asked.
      expect(squaredWalls(room)).toBe(cuts);
    }
  });

  it("let a piece of furniture stand against the straight wall, on the half the wall gave up, and no further", () => {
    const room = hutRoom(1);
    const cuts = squaredWalls(room);
    const floor = hutFloor(room);
    const piece = "chest";
    expect(FURNISHINGS[piece]).toBeDefined();
    // A floor hex beside a wall cut down its side: pushed toward that wall as far as a piece may go in its hex.
    let tried = 0;
    for (const [k, cut] of cuts) {
      if (cut.cut !== "side") continue;
      const [q, r] = k.split(",").map(Number);
      const beside = floor.find((f) => f.q === q + cut.room && f.r === r);
      if (!beside) continue;
      tried++;
      // Toward the wall by most of a hex: its footprint reaches over the old edge of the floor, onto the half.
      const spot = { x: -cut.room * 0.78, z: 0, angle: 0 };
      expect(placeProblem(room, [], piece, beside, spot), k).toBeNull();
      // And it still may not stand on the wall hex itself.
      expect(placeProblem(room, [], piece, { q, r }), k).toBe("That is a wall.");
    }
    expect(tried).toBeGreaterThan(0);
  });
});

describe("a room's papered walls", () => {
  const rooms = [...HUT_TIERS.map((t) => [`a tier ${t.tier} hut`, hutRoom(t.tier)] as const), ...KEEPER_HOUSES.map((k) => [`the ${k}`, keeperRoom(k)] as const), ["the pub", pubRoom()] as const];

  it.each(rooms)("run unbroken along the back wall and down each side from the corner, in %s", (_, room) => {
    const sheets = wallSheets(room);
    // Each straight wall's stretches, merged: one run each, with no gap and nothing doubled.
    const runs = (nx: number, nz: number) => {
      const on = sheets.filter((s) => Math.round(s.nx) === nx && Math.round(s.nz) === nz);
      const planes = new Set(on.map((s) => (nx !== 0 ? s.x0 : s.z0).toFixed(3)));
      expect(planes.size, `walls facing ${nx},${nz}`).toBe(1);
      const spans = on.map((s) => (nx !== 0 ? [Math.min(s.z0, s.z1), Math.max(s.z0, s.z1)] : [Math.min(s.x0, s.x1), Math.max(s.x0, s.x1)])).sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < spans.length; i++) expect(spans[i][0], `walls facing ${nx},${nz}`).toBeCloseTo(spans[i - 1][1], 6);
      return { at: Number([...planes][0]), from: spans[0][0], to: spans[spans.length - 1][1] };
    };
    const [back, left, right] = [runs(0, 1), runs(1, 0), runs(-1, 0)];
    // The back wall's paper reaches both side walls, and the side walls' starts at the back wall.
    expect(back.from).toBeCloseTo(left.at, 3);
    expect(back.to).toBeCloseTo(right.at, 3);
    expect(left.from).toBeCloseTo(back.at, 3);
    expect(right.from).toBeCloseTo(back.at, 3);
    // Only square-on walls in a room cut straight.
    expect(sheets.every((s) => Math.abs(s.nx) > 0.999 || Math.abs(s.nz) > 0.999)).toBe(true);
  });
});
