import { describe, expect, it } from "vitest";
import { hexDistance } from "@heylets/core";
import { HAUL_XP, createZone, standInHero, stepZone, zoneCleared, zoneOptions } from "../zone";
import { nextTick } from "../zone/clock";
import { shift } from "../zone/movement";
import { makeRng } from "../rng";
import type { ZoneAction, ZoneEffect, ZoneEvent, ZoneState } from "../zone/types";
import { must, fails, unit } from "../test/zoneBoard";
import { PIECES_N, TROUBLE_N, driftAt, driftField, hullStrikes, type Piece } from "./drift";
import { SEA_THINGS, type SeaThingId } from "./seathings";
import { SEA_TROUBLE, TRIP_TROUBLE, troublePlan } from "./trouble";
import { DECK_MARGIN, LEAKS, blastAdrift, burst, looseHarpoon, offHull, QUARTERDECK, holdWood, onQuarterdeck, cannonDamage, hullOf, newVoyage, passSea, STATIONS, VOYAGE_TAIL_MS, deckGrid, holdShare, lanesOver, onDeck, openBerth, seaOf, shipFrame, stationsOn, type VoyageOptions } from "./voyage";

const SLOOP: VoyageOptions = { deck: { cols: 3, rows: 8 }, hull: 60, hold: 8, ms: 60_000 };
const T0 = 1_000_000;

/** A sloop at sea with Ann aboard, the clock started. */
function atSea(v: VoyageOptions = SLOOP, seed = "voyage-seed"): ZoneState {
  let state = createZone("SEA1", seed, zoneOptions({ party: 1, level: 2, voyage: v }));
  state = must(state, { type: "join", hero: standInHero("rogue", "ann", 3)! });
  return must(state, { type: "time", now: T0 });
}
/** Sail on to so long after the start, a few seconds at a time as the room would tell it. */
function sailTo(state: ZoneState, ms: number, sink: ZoneEvent[] = [], paid: ZoneEffect[] = []): ZoneState {
  while (state.voyage!.now! < T0 + ms && !state.encounter && !state.voyage!.outcome) state = must(state, { type: "time", now: Math.min(T0 + ms, state.voyage!.now! + 3000) }, sink, paid);
  return state;
}
const walkTo = (state: ZoneState, to: { q: number; r: number }) => (hexDistance(unit(state, "ann").pos, to) === 0 ? state : must(state, { type: "move", by: "ann", unit: "ann", to }));
/** A sea whose first trouble is `what` (searched for by seed, the plan being the sea's own). */
function seaWith(what: "board" | "surface"): ZoneState {
  for (let i = 0; i < 200; i++) {
    const state = atSea(SLOOP, `voyage-seed-${i}`);
    if (troublePlan(seaOf(state.voyage!))[0]?.trouble.what === what) return state;
  }
  throw new Error(`no sea sends ${what} first`);
}

describe("a ship's deck", () => {
  it("stands each hero who comes aboard at a station: the helm, a harpoon gun, a cannon, then the rest", () => {
    const held: { q: number; r: number }[] = [];
    const ids: string[] = [];
    for (let pos = openBerth(SLOOP, held); pos && ids.length < 9; pos = openBerth(SLOOP, held)) {
      ids.push(stationsOn(SLOOP).find((s) => s.pos.q === pos!.q && s.pos.r === pos!.r)!.id);
      held.push(pos);
    }
    expect(ids).toEqual(["helm", "harpoon-port", "cannon-port", "harpoon-starboard", "cannon-starboard"]);
  });

  it("is planks with the sea all round, the hero aboard at the stern, and nothing to fight", () => {
    const state = atSea();
    const grid = deckGrid(SLOOP);
    expect(state.map.grid).toEqual(grid);
    const deck = state.map.tiles.filter((t) => t.biome === "dock");
    expect(deck).toHaveLength(SLOOP.deck.cols * SLOOP.deck.rows);
    expect(state.map.tiles.every((t) => t.biome === "dock" || t.biome === "water")).toBe(true);
    for (const t of deck) expect(onDeck(SLOOP, t)).toBe(true);
    expect(onDeck(SLOOP, unit(state, "ann").pos)).toBe(true);
    expect(unit(state, "ann").pos.r).toBeGreaterThan(DECK_MARGIN + SLOOP.deck.rows / 2);
    expect(state.units.filter((u) => u.side === "enemy")).toEqual([]);
    // A quiet deck is not a cleared map: the stretch has to be sailed.
    expect(zoneCleared(state)).toBe(false);
    expect(state.voyage).toMatchObject({ t: 0, hull: 60, hullMax: 60, holdMax: 8, hold: [] });
  });

  it("has a harpoon gun each side by the bow and the helm at the stern, all on the deck, and frames them by the ship", () => {
    const stations = stationsOn(SLOOP);
    expect(stations.map((s) => s.kind).sort()).toEqual(["cannon", "cannon", "harpoon", "harpoon", "hatch", "helm"]);
    for (const s of stations) expect(onDeck(SLOOP, s.pos), s.id).toBe(true);
    const [port, star, helm] = ["harpoon-port", "harpoon-starboard", "helm"].map((id) => shipFrame(SLOOP, stations.find((s) => s.id === id)!.pos));
    expect(port.x).toBeLessThan(0);
    expect(star.x).toBeGreaterThan(0);
    expect(port.y).toBeGreaterThan(1);
    expect(helm.y).toBeLessThan(-1);
    expect(Math.abs(helm.x)).toBeLessThan(0.6);
  });

  it("has a raised deck aft, a step up from the main deck, with the helm on it", () => {
    let state = atSea();
    const up = state.map.tiles.filter((t) => onQuarterdeck(SLOOP, t));
    expect(up).toHaveLength(SLOOP.deck.cols * QUARTERDECK.rows);
    for (const t of up) expect(t).toMatchObject({ biome: "dock", elev: 1 });
    expect(state.map.tiles.filter((t) => t.biome === "dock" && !onQuarterdeck(SLOOP, t)).every((t) => (t.elev ?? 0) === 0)).toBe(true);
    const helm = stationsOn(SLOOP).find((s) => s.kind === "helm")!;
    expect(onQuarterdeck(SLOOP, helm.pos)).toBe(true);
    // Down to the main deck and back up: a step anyone can take.
    const below = { q: helm.pos.q, r: helm.pos.r - QUARTERDECK.rows };
    expect(onQuarterdeck(SLOOP, below)).toBe(false);
    state = walkTo(state, below);
    expect(unit(state, "ann").pos).toEqual(below);
    state = must(state, { type: "move", by: "ann", unit: "ann", to: helm.pos });
    expect(unit(state, "ann").pos).toEqual(helm.pos);
  });

  it("keeps the clock running while she sails, and time at sea with it", () => {
    let state = atSea();
    expect(nextTick(state)).toBe(T0 + 3000);
    state = must(state, { type: "time", now: T0 + 3000 });
    expect(state.voyage!.t).toBe(3000);
    // A map left alone has not sailed on without its crew.
    state = must(state, { type: "time", now: T0 + 3000 + 600_000 });
    expect(state.voyage!.t).toBeLessThan(20_000);
  });
});

describe("the helm", () => {
  it("is worked from beside it, a lane at a time, no further than she will go, and not again until she has come round", () => {
    let state = atSea();
    const helm = stationsOn(SLOOP).find((s) => s.kind === "helm")!;
    const bow = stationsOn(SLOOP).find((s) => s.id === "harpoon-port")!;
    state = walkTo(state, bow.pos);
    expect(fails(state, { type: "steer", by: "ann", unit: "ann", dir: 1 })).toMatch(/Stand at the helm/);
    state = walkTo(state, helm.pos);
    const events: ZoneEvent[] = [];
    state = must(state, { type: "steer", by: "ann", unit: "ann", dir: 1 }, events);
    expect(events).toContainEqual({ t: "steered", id: "ann", dir: 1 });
    expect(lanesOver(state.voyage!)).toBe(1);
    expect(fails(state, { type: "steer", by: "ann", unit: "ann", dir: 1 })).toMatch(/coming round/);
    // (All before any trouble the sea sends could reach her.)
    state = sailTo(state, 4000);
    state = must(state, { type: "steer", by: "ann", unit: "ann", dir: 1 });
    state = sailTo(state, 7000);
    expect(fails(state, { type: "steer", by: "ann", unit: "ann", dir: 1 })).toMatch(/as far to starboard/);
    state = must(state, { type: "steer", by: "ann", unit: "ann", dir: -1 });
    expect(lanesOver(state.voyage!)).toBe(1);
  });
});

describe("a harpoon gun", () => {
  /** Sail until salvage one line will bring in lies within the starboard gun's reach, with Ann at the gun; and that thing, in the ship's frame. */
  function inReach(): { state: ZoneState; gun: { x: number; y: number }; thing: { n: number; x: number; y: number; kind: string } } {
    const station = stationsOn(SLOOP).find((s) => s.id === "harpoon-starboard")!;
    const gun = shipFrame(SLOOP, station.pos);
    let state = walkTo(atSea({ ...SLOOP, ms: 120_000 }), station.pos);
    for (let ms = 3000; ms < 110_000; ms += 1000) {
      state = sailTo(state, ms);
      if (state.encounter) break;
      const v = state.voyage!;
      const thing = driftField(seaOf(v), v.t, v.steers, new Set(v.taken)).find((d) => (d.kind === "driftwood" || d.kind === "crate" || d.kind === "barrel") && d.x > gun.x + 0.5 && Math.hypot(d.x - gun.x, d.y - gun.y) < STATIONS.harpoon.reach! - 0.5);
      if (thing) return { state, gun, thing };
    }
    throw new Error("nothing came within reach before the boarders did");
  }

  it("hauls aboard what it is aimed at, into the hold, and is a while being hauled in", () => {
    const { state: before, gun, thing } = inReach();
    const events: ZoneEvent[] = [];
    const aim = { x: thing.x - gun.x, y: thing.y - gun.y };
    const state = must(before, { type: "harpoon", by: "ann", unit: "ann", station: "harpoon-starboard", aim }, events);
    const shot = events.find((e) => e.t === "harpooned")!;
    expect(shot).toMatchObject({ id: "ann", station: "harpoon-starboard", n: thing.n, kind: thing.kind });
    expect(shot.t === "harpooned" && shot.haul!.length).toBeGreaterThan(0);
    expect(state.voyage!.hold).toHaveLength(1);
    expect(state.voyage!.taken).toEqual([thing.n]);
    // It is gone from the sea, and the gun is not ready again at once.
    const v = state.voyage!;
    expect(driftField(seaOf(v), v.t, v.steers, new Set(v.taken)).some((d) => d.n === thing.n)).toBe(false);
    expect(fails(state, { type: "harpoon", by: "ann", unit: "ann", station: "harpoon-starboard", aim })).toMatch(/hauled in/);
  });

  it("falls short when loosed before it is fully drawn: it flies only as far as it was aimed", () => {
    const { state: before, gun, thing } = inReach();
    const far = Math.hypot(thing.x - gun.x, thing.y - gun.y);
    // Aimed straight at it, but drawn to well short of where it is.
    const short = (far - 1.5) / far;
    const aim = { x: (thing.x - gun.x) * short, y: (thing.y - gun.y) * short };
    const events: ZoneEvent[] = [];
    const state = must(before, { type: "harpoon", by: "ann", unit: "ann", station: "harpoon-starboard", aim }, events);
    expect(state.voyage!.taken).not.toContain(thing.n);
  });

  it("misses when aimed at open water, will not fire across the deck, and wants its gunner beside it", () => {
    const { state: before, gun, thing } = inReach();
    const events: ZoneEvent[] = [];
    // Straight up into the sky of the frame: nothing lies dead abeam at that range by chance here.
    const wide = { x: thing.x - gun.x, y: thing.y - gun.y + 6 };
    const state = must(before, { type: "harpoon", by: "ann", unit: "ann", station: "harpoon-starboard", aim: wide }, events);
    const shot = events.find((e) => e.t === "harpooned")!;
    expect(shot.t === "harpooned" && shot.n === thing.n).toBe(false);
    expect(state.voyage!.taken).not.toContain(thing.n);
    expect(fails(before, { type: "harpoon", by: "ann", unit: "ann", station: "harpoon-starboard", aim: { x: -3, y: 1 } })).toMatch(/does not bear/);
    expect(fails(before, { type: "harpoon", by: "ann", unit: "ann", station: "harpoon-port", aim: { x: -3, y: 1 } })).toMatch(/Stand at the harpoon gun/);
    expect(fails(before, { type: "harpoon", by: "ann", unit: "ann", station: "helm", aim: { x: 3, y: 1 } })).toMatch(/no such station/);
  });
});

describe("the stretch", () => {
  it("plans a little trouble for a trip: one or two minor ones, or a single major one", () => {
    for (let i = 0; i < 300; i++) {
      const plan = troublePlan({ seed: `sea${i}`, ms: 150_000 });
      const majors = plan.filter((p) => p.trouble.size === "major");
      if (majors.length > 0) expect(plan).toHaveLength(1);
      else {
        expect(plan.length).toBeGreaterThanOrEqual(TRIP_TROUBLE.min);
        expect(plan.length).toBeLessThanOrEqual(TRIP_TROUBLE.max);
      }
      for (const p of plan) {
        expect(SEA_TROUBLE).toContain(p.trouble);
        expect(p.at).toBeLessThan(150_000);
      }
      // In the order it comes, and never two at once.
      for (let k = 1; k < plan.length; k++) expect(plan[k].at).toBeGreaterThan(plan[k - 1].at + 10_000);
    }
  });

  it("comes down the sea where it can be seen, and comes aboard only if she meets it: a squid surfaces beside her where it met her", () => {
    const events: ZoneEvent[] = [];
    let state = seaWith("surface");
    const first = troublePlan(seaOf(state.voyage!))[0];
    // It is there to be seen before it reaches her, coming down its own lane.
    const seen = driftAt(seaOf(state.voyage!), TROUBLE_N, first.at + 2000, []);
    expect(seen).toMatchObject({ kind: first.trouble.thing, x: first.x });
    state = sailTo(state, 60_000, events);
    expect(state.encounter).not.toBeNull();
    expect(events.find((e) => e.t === "boarded")).toMatchObject({ what: "surface" });
    const came = state.units.filter((u) => u.side === "enemy");
    expect(came.length).toBeGreaterThan(0);
    for (const u of came) {
      expect(u.kind).toBe(first.trouble.lead);
      expect(onDeck(SLOOP, u.pos), u.id).toBe(false);
      expect(state.map.tiles.find((t) => t.q === u.pos.q && t.r === u.pos.r)!.biome).toBe("water");
      // Beside the hull, on the side it came down.
      const deck = state.map.tiles.filter((t) => onDeck(SLOOP, t));
      expect(Math.min(...deck.map((d) => hexDistance(d, u.pos))), u.id).toBeLessThanOrEqual(2);
      expect(Math.sign(shipFrame(SLOOP, u.pos).x)).toBe(Math.sign(first.x));
    }
    // Time at sea stands still while the fight is on, and nothing can be worked.
    const held = must(state, { type: "time", now: state.voyage!.now! + 30_000 });
    expect(held.voyage!.t).toBe(state.voyage!.t);
    expect(fails(state, { type: "steer", by: "ann", unit: "ann", dir: 1 })).toMatch(/boarders/);
  });

  it("goes by if the helm is put over away from it before it arrives", () => {
    const state = seaWith("surface");
    const sea = seaOf(state.voyage!);
    const first = troublePlan(sea)[0];
    const away = { at: first.at, dir: (first.x > 0 ? -1 : 1) as -1 | 1 };
    const met = hullStrikes(sea, 0, sea.ms + 30_000, [away], hullOf(SLOOP)).some((d) => d.n === TROUBLE_N);
    expect(met).toBe(false);
    // Left alone, it meets her.
    expect(hullStrikes(sea, 0, sea.ms + 30_000, [], hullOf(SLOOP)).some((d) => d.n === TROUBLE_N)).toBe(true);
  });

  it("brings raiders off their raft over the rail onto the deck, where it struck", () => {
    const events: ZoneEvent[] = [];
    let state = seaWith("board");
    const first = troublePlan(seaOf(state.voyage!))[0];
    state = sailTo(state, 60_000, events);
    expect(events.find((e) => e.t === "boarded")).toMatchObject({ what: "board" });
    const boarders = state.units.filter((u) => u.side === "enemy");
    expect(boarders.length).toBeGreaterThan(0);
    for (const b of boarders) expect(onDeck(SLOOP, b.pos), b.id).toBe(true);
    expect(boarders.some((b) => b.kind === first.trouble.lead)).toBe(true);
    // On the side the raft came down.
    expect(boarders.every((b) => Math.sign(shipFrame(SLOOP, b.pos).x) === Math.sign(first.x) || Math.abs(shipFrame(SLOOP, b.pos).x) < 0.6)).toBe(true);
  });

  it("strikes her on her drawn side: a rock that meets her hull past the deck's edge holes her", () => {
    const hull = hullOf(SLOOP);
    // Wider than the deck amidships, narrowing to nothing at her stem.
    expect(hull.widthAt(0)).toBeGreaterThan(SLOOP.deck.cols / 2 + 0.25);
    expect(hull.widthAt(hull.fore)).toBe(0);
    expect(hull.widthAt(hull.fore * 0.9)).toBeLessThan(hull.widthAt(0));
  });

  it("sends nothing aboard on calm seas (a dev switch), and sails her through, rocks and all", () => {
    const events: ZoneEvent[] = [];
    // (Sturdy enough to take whatever she meets unsteered: rocks, and the powder kegs every stretch brings.)
    let state = must(atSea({ ...SLOOP, hull: 1000 }), { type: "dev", by: "ann", dev: { op: "calm_sea", on: true } });
    expect(state.calmSea).toBe(true);
    state = sailTo(state, SLOOP.ms! + VOYAGE_TAIL_MS + 6000, events);
    expect(events.some((e) => e.t === "boarded")).toBe(false);
    expect(state.units.some((u) => u.side === "enemy")).toBe(false);
    expect(state.voyage!.outcome).toBe("through");
    // What met her while it was on does not come aboard when it is turned off.
    const off = must(atSea(), { type: "dev", by: "ann", dev: { op: "calm_sea", on: true } });
    const last = troublePlan(seaOf(off.voyage!)).at(-1)!;
    const past = sailTo(off, last.at + 30_000);
    const later = sailTo(must(past, { type: "dev", by: "ann", dev: { op: "calm_sea", on: false } }), last.at + 33_000, events);
    expect(later.calmSea).toBeUndefined();
    expect(later.encounter).toBeNull();
  });

  /** The same voyage, with every boarder struck from the deck as soon as they come: sailed to its end. */
  function sailedThrough(v: VoyageOptions, sink: ZoneEvent[], paid: ZoneEffect[], hauls = 0): ZoneState {
    let state = atSea(v);
    // So many hauls already in the hold (as if harpooned), for what the hold is worth at the end.
    for (let i = 0; i < hauls; i++) state.voyage!.hold.push([{ t: "res", kind: "wood", n: 2 }]);
    for (let guard = 0; guard < 400 && !state.voyage!.outcome; guard++) {
      if (state.encounter) {
        const step = stepZone(state, { type: "dev", by: "ann", dev: { op: "clear_enemies" } } as ZoneAction);
        if (!step.ok) throw new Error(step.error);
        state = step.state;
        continue;
      }
      state = must(state, { type: "time", now: state.voyage!.now! + 3000 }, sink, paid);
    }
    return state;
  }

  it("is sailed through once the sea has no more to bring and the deck is clear: the map is cleared and the hold shared out", () => {
    const events: ZoneEvent[] = [];
    const paid: ZoneEffect[] = [];
    // A hull that will take whatever this sea throws at it.
    const state = sailedThrough({ ...SLOOP, hull: 1000 }, events, paid);
    expect(state.voyage!.outcome).toBe("through");
    expect(state.voyage!.t).toBeGreaterThanOrEqual(SLOOP.ms! + VOYAGE_TAIL_MS);
    expect(zoneCleared(state)).toBe(true);
    expect(events).toContainEqual({ t: "voyage_over", outcome: "through" });
    const grant = paid.find((e) => e.type === "grant" && e.heroId === "ann")!;
    expect(grant.xp).toBeGreaterThan(0);
    // The clock has nothing more to run for.
    expect(nextTick(state)).toBeNull();
  });

  it("pays more XP the fuller the hold she brings home: so much a haul", () => {
    const [emptyPaid, fullPaid]: ZoneEffect[][] = [[], []];
    sailedThrough({ ...SLOOP, hull: 1000 }, [], emptyPaid);
    sailedThrough({ ...SLOOP, hull: 1000 }, [], fullPaid, 3);
    // (The payout is the last grant: a raft a keg blew up on the way paid for itself before it.)
    const xp = (paid: ZoneEffect[]) => ([...paid].reverse().find((e) => e.type === "grant" && e.heroId === "ann") as { xp: number }).xp;
    expect(xp(fullPaid) - xp(emptyPaid)).toBe(3 * HAUL_XP);
  });

  it("shares a hold out so that nobody is handed nothing of something", () => {
    const hold = [[{ t: "res" as const, kind: "wood" as const, n: 5 }, { t: "gold" as const, n: 9 }], [{ t: "res" as const, kind: "wood" as const, n: 2 }, { t: "res" as const, kind: "gem" as const, n: 1 }]];
    expect(holdShare({ hold }, 1)).toEqual({ gold: 9, resources: { wood: 7, gem: 1 } });
    expect(holdShare({ hold }, 3)).toEqual({ gold: 3, resources: { wood: 3, gem: 1 } });
    expect(holdShare({ hold: [] }, 2)).toEqual({ gold: 0, resources: {} });
  });

  it("sinks her when the hull gives: half the hold is lost with her, the map is not cleared, and nothing more can be worked", () => {
    const events: ZoneEvent[] = [];
    const paid: ZoneEffect[] = [];
    // A hull one rock will hole, on a long sea.
    const state = sailedThrough({ ...SLOOP, hull: 10, sound: 5, ms: 400_000 }, events, paid);
    expect(state.voyage).toMatchObject({ outcome: "sunk", hull: 0 });
    expect(events.some((e) => e.t === "hull_struck")).toBe(true);
    expect(events).toContainEqual({ t: "voyage_over", outcome: "sunk" });
    expect(zoneCleared(state)).toBe(false);
    // Nothing was hauled aboard on this run, so nothing is paid, and nobody is the better for it.
    expect(paid.filter((e) => e.type === "grant" && e.xp > 0)).toEqual([]);
    expect(fails(state, { type: "steer", by: "ann", unit: "ann", dir: 1 })).toMatch(/over|helm/);
  });
});

describe("her side", () => {
  it("is a sheer drop to the sea: whoever is shoved over it is lost, with no edge to catch", () => {
    let state = atSea();
    // A bandit at the starboard rail, amidships, with the sea beside it.
    const edge = stationsOn(SLOOP).find((s) => s.id === "cannon-starboard")!.pos;
    const water = state.map.tiles.find((t) => t.biome === "water" && hexDistance(t, edge) === 1 && shipFrame(SLOOP, t).x > shipFrame(SLOOP, edge).x)!;
    state = must(state, { type: "dev", by: "ann", dev: { op: "spawn", kinds: ["bandit"], at: edge } });
    const bandit = state.units.find((u) => u.side === "enemy")!;
    const ctx = { state: structuredClone(state), rng: makeRng(1), events: [] as ZoneEvent[], effects: [] };
    const how = shift(ctx, unit(ctx.state, bandit.id), { q: water.q, r: water.r }, "ann");
    expect(how).toBe("lost");
    expect(ctx.events.some((e) => e.t === "roll" && e.roll.label === "Catch the edge")).toBe(false);
    expect(ctx.events.some((e) => e.t === "sunk" && e.id === bandit.id)).toBe(true);
  });
});

describe("a cannon", () => {
  /** Ann at sea with the first squid up, and the cannon on that squid's side; Ann standing at it, and whose turn it is made hers. */
  function squidUp() {
    let state = sailTo(seaWith("surface"), 60_000);
    const squid = state.units.find((u) => u.side === "enemy")!;
    const side = shipFrame(SLOOP, squid.pos).x > 0 ? 1 : -1;
    const cannon = stationsOn(SLOOP).find((s) => s.kind === "cannon" && s.side === side)!;
    const other = stationsOn(SLOOP).find((s) => s.kind === "cannon" && s.side === -side)!;
    // Put Ann at the gun and give her the turn (the combat sandbox lets a test do that), then leave the sandbox, which tops AP up.
    for (const op of [{ op: "sandbox", on: true }, { op: "place", unit: "ann", at: cannon.pos }, { op: "set_turn", unit: "ann" }, { op: "sandbox", on: false }]) {
      const step = stepZone(state, { type: "dev", by: "ann", dev: op } as ZoneAction);
      if (!step.ok) throw new Error(step.error);
      state = step.state;
    }
    return { state, squid, cannon, other };
  }

  it("fires at something in the water on its side, for an action, and hits it hard", () => {
    const { state, squid, cannon } = squidUp();
    const ap = state.encounter!.budgets.ann.ap;
    const events: ZoneEvent[] = [];
    const after = must(state, { type: "cannon", by: "ann", unit: "ann", station: cannon.id, target: squid.id }, events);
    expect(events).toContainEqual({ t: "cannon", id: "ann", station: cannon.id, target: squid.id });
    const hit = events.find((e) => e.t === "hit" && e.target === squid.id)!;
    expect(hit.t === "hit" && hit.amount).toBeGreaterThanOrEqual(cannonDamage(2).min - 2);
    expect(after.encounter?.budgets.ann?.ap ?? 0).toBeLessThanOrEqual(ap - 2);
  });

  it("fires once a round, only from beside it, only on its own side, and never at the deck", () => {
    const { state, squid, cannon, other } = squidUp();
    expect(fails(state, { type: "cannon", by: "ann", unit: "ann", station: other.id, target: squid.id })).toMatch(/Stand at the cannon/);
    const fired = must(state, { type: "cannon", by: "ann", unit: "ann", station: cannon.id, target: squid.id });
    const again = fired.units.find((u) => u.id === squid.id);
    if (again && !again.down) expect(fails(fired, { type: "cannon", by: "ann", unit: "ann", station: cannon.id, target: squid.id })).toMatch(/fired this round/);
    expect(fails(state, { type: "cannon", by: "ann", unit: "ann", station: cannon.id, target: "ann" })).toMatch(/nothing there/);
  });
});

describe("a cannon's kill", () => {
  it("pays the fight's XP when it finishes the last of them", () => {
    let state = sailTo(seaWith("surface"), 60_000);
    const squid = state.units.find((u) => u.side === "enemy")!;
    const side = shipFrame(SLOOP, squid.pos).x > 0 ? 1 : -1;
    const cannon = stationsOn(SLOOP).find((s) => s.kind === "cannon" && s.side === side)!;
    for (const op of [{ op: "sandbox", on: true }, { op: "place", unit: "ann", at: cannon.pos }, { op: "set_turn", unit: "ann" }, { op: "sandbox", on: false }]) {
      const step = stepZone(state, { type: "dev", by: "ann", dev: op } as ZoneAction);
      if (!step.ok) throw new Error(step.error);
      state = step.state;
    }
    state = structuredClone(state);
    state.units.find((u) => u.id === squid.id)!.hp = 1;
    const paid: ZoneEffect[] = [];
    must(state, { type: "cannon", by: "ann", unit: "ann", station: cannon.id, target: squid.id }, [], paid);
    expect(paid.filter((e) => e.type === "grant" && e.heroId === "ann").reduce((n, e) => n + (e.type === "grant" ? e.xp : 0), 0)).toBeGreaterThan(0);
  });
});

describe("a cannon on a raft", () => {
  it("sinks a raiders' raft coming down on her before it boards, and pays each hero what its band was worth", () => {
    let state = seaWith("board");
    const n = TROUBLE_N;
    // Sail on, a little at a time, until the raft is in a cannon's reach on its side.
    const cannonFor = (x: number) => stationsOn(SLOOP).find((s) => s.kind === "cannon" && s.side === (x > 0 ? 1 : -1))!;
    let raft = driftAt(seaOf(state.voyage!), n, state.voyage!.t, state.voyage!.steers);
    for (let i = 0; i < 400; i++) {
      raft = driftAt(seaOf(state.voyage!), n, state.voyage!.t, state.voyage!.steers);
      if (raft && raft.y < shipFrame(SLOOP, cannonFor(raft.x).pos).y + 6.8 + 2) break;
      state = must(state, { type: "time", now: state.voyage!.now! + 250 });
    }
    expect(raft).toBeTruthy();
    const cannon = cannonFor(raft!.x);
    for (const op of [{ op: "place", unit: "ann", at: cannon.pos }]) {
      const step = stepZone(state, { type: "dev", by: "ann", dev: op } as ZoneAction);
      if (!step.ok) throw new Error(step.error);
      state = step.state;
    }
    const fire = { type: "cannon", by: "ann", unit: "ann", station: cannon.id, adrift: n } as const;
    const events: ZoneEvent[] = [];
    state = must(state, fire, events);
    expect(events).toContainEqual(expect.objectContaining({ t: "blasted", n, left: 1 }));
    // Loaded again only after a while.
    expect(fails(state, fire)).toMatch(/being loaded/);
    state = must(state, { type: "time", now: state.voyage!.now! + STATIONS.cannon.reload });
    const paid: ZoneEffect[] = [];
    const sunk: ZoneEvent[] = [];
    state = must(state, fire, sunk, paid);
    expect(sunk).toContainEqual(expect.objectContaining({ t: "blasted", n, sunk: true }));
    expect(state.voyage!.struck).toContain(n);
    expect(paid.some((e) => e.type === "grant" && e.heroId === "ann" && e.xp > 0)).toBe(true);
    // Nobody comes over the rail from it, in the time it would have taken to reach her (and before the stretch's next trouble).
    state = sailTo(state, state.voyage!.t + 8000);
    expect(state.units.filter((u) => u.side === "enemy")).toEqual([]);
  });

  it("blows wreckage apart into driftwood, each piece hauled in on its own harpoon", () => {
    // A calm sea (nobody comes aboard), sailed on until a wreck is in a harpoon's reach on its side.
    const gunsFor = (x: number) => stationsOn(SLOOP).filter((s) => s.side === (x > 0 ? 1 : -1));
    let state!: ZoneState;
    let wreck: ReturnType<typeof driftAt> = null;
    for (let seed = 0; seed < 20 && !wreck; seed++) {
      state = must(atSea(SLOOP, `wreck-${seed}`), { type: "dev", by: "ann", dev: { op: "calm_sea", on: true } } as ZoneAction);
      for (let i = 0; i < 400 && !wreck && !state.voyage!.outcome; i++) {
        wreck = driftField(seaOf(state.voyage!), state.voyage!.t, state.voyage!.steers).find((d) => {
          if (d.kind !== "wreckage") return false;
          const at = shipFrame(SLOOP, gunsFor(d.x).find((s) => s.kind === "harpoon")!.pos);
          return Math.hypot(d.x - at.x, d.y - at.y) < STATIONS.harpoon.reach! - 1;
        }) ?? null;
        if (!wreck) state = must(state, { type: "time", now: state.voyage!.now! + 250 });
      }
    }
    expect(wreck).toBeTruthy();
    const [cannon, harpoon] = ["cannon", "harpoon"].map((k) => gunsFor(wreck!.x).find((s) => s.kind === k)!);
    state = must(state, { type: "dev", by: "ann", dev: { op: "place", unit: "ann", at: cannon.pos } } as ZoneAction);
    const events: ZoneEvent[] = [];
    state = must(state, { type: "cannon", by: "ann", unit: "ann", station: cannon.id, adrift: wreck!.n }, events);
    const burst = events.find((e) => e.t === "blasted");
    expect(burst).toMatchObject({ n: wreck!.n, broke: expect.any(Array) });
    const pieces = burst!.t === "blasted" ? burst!.broke! : [];
    expect(pieces).toHaveLength(4);
    // The wreck is gone; its pieces are adrift where it was, driftwood.
    const field = driftField(seaOf(state.voyage!), state.voyage!.t, state.voyage!.steers, new Set(state.voyage!.struck));
    expect(field.some((d) => d.n === wreck!.n)).toBe(false);
    for (const n of pieces) {
      const piece = field.find((d) => d.n === n)!;
      expect(piece.kind).toBe("driftwood");
      expect(Math.hypot(piece.x - wreck!.x, piece.y - wreck!.y)).toBeLessThan(1.5);
    }
    expect(fails(state, { type: "cannon", by: "ann", unit: "ann", station: cannon.id, adrift: wreck!.n })).toBeTruthy();
    // One harpoon hauls a piece in, for wood.
    state = must(state, { type: "time", now: state.voyage!.now! + STATIONS.harpoon.reload });
    state = must(state, { type: "dev", by: "ann", dev: { op: "place", unit: "ann", at: harpoon.pos } } as ZoneAction);
    const now = driftAt(seaOf(state.voyage!), pieces[0], state.voyage!.t, state.voyage!.steers)!;
    const from = shipFrame(SLOOP, harpoon.pos);
    const shot: ZoneEvent[] = [];
    state = must(state, { type: "harpoon", by: "ann", unit: "ann", station: harpoon.id, aim: { x: now.x - from.x, y: now.y - from.y } }, shot);
    const hauled = shot.find((e) => e.t === "harpooned" && e.haul);
    expect(hauled).toBeTruthy();
    expect(state.voyage!.taken.some((n) => pieces.includes(n))).toBe(true);
  });

  it("fires at any spot on its side: a miss goes into the sea and still has to be loaded again, a hit is what is there", () => {
    let state = seaWith("board");
    const n = TROUBLE_N;
    let raft = driftAt(seaOf(state.voyage!), n, state.voyage!.t, state.voyage!.steers);
    for (let i = 0; i < 400 && !(raft && raft.y < 9); i++) {
      state = must(state, { type: "time", now: state.voyage!.now! + 250 });
      raft = driftAt(seaOf(state.voyage!), n, state.voyage!.t, state.voyage!.steers);
    }
    const cannon = stationsOn(SLOOP).find((s) => s.kind === "cannon" && s.side === (raft!.x > 0 ? 1 : -1))!;
    state = must(state, { type: "dev", by: "ann", dev: { op: "place", unit: "ann", at: cannon.pos } } as ZoneAction);
    const from = shipFrame(SLOOP, cannon.pos);
    // Out over empty water, astern: a miss.
    const missed: ZoneEvent[] = [];
    state = must(state, { type: "cannon", by: "ann", unit: "ann", station: cannon.id, aim: { x: cannon.side * 4, y: -5 } }, missed);
    expect(missed).toContainEqual(expect.objectContaining({ t: "blasted", station: cannon.id, aim: expect.any(Object) }));
    expect(missed.some((e) => e.t === "blasted" && e.n !== undefined)).toBe(false);
    expect(fails(state, { type: "cannon", by: "ann", unit: "ann", station: cannon.id, aim: { x: cannon.side * 4, y: -5 } })).toMatch(/being loaded/);
    // Never back across her own deck.
    expect(fails(state, { type: "cannon", by: "ann", unit: "ann", station: cannon.id, aim: { x: -cannon.side * 4, y: 0 } })).toMatch(/other side/);
    // Loaded again, at the raft where it is: a hit.
    state = must(state, { type: "time", now: state.voyage!.now! + STATIONS.cannon.reload });
    raft = driftAt(seaOf(state.voyage!), n, state.voyage!.t, state.voyage!.steers)!;
    const hit: ZoneEvent[] = [];
    state = must(state, { type: "cannon", by: "ann", unit: "ann", station: cannon.id, aim: { x: raft.x - from.x, y: raft.y - from.y } }, hit);
    expect(hit).toContainEqual(expect.objectContaining({ t: "blasted", n, left: 1 }));
  });

  it("is no use against a rock or salvage", () => {
    const state = atSea();
    const cannon = stationsOn(SLOOP).find((s) => s.kind === "cannon")!;
    expect(fails(state, { type: "cannon", by: "ann", unit: "ann", station: cannon.id, adrift: 0 } as ZoneAction)).toBeTruthy();
  });
});

describe("leaks", () => {
  it("spring where something strikes her, no more than she can have open", () => {
    const tough = { ...SLOOP, hull: 1000, ms: 400_000 };
    const voyage = newVoyage(tough, "seed");
    let hits = 0;
    for (let t = 0; t < 420_000; t += 3000) hits += passSea(tough, voyage, "seed", 3000).struck.length;
    expect(hits).toBeGreaterThan(0);
    expect(voyage.leaks!.length).toBe(Math.min(LEAKS.most, hits + voyage.boarded));
    for (const leak of voyage.leaks!) {
      expect([-1, 1]).toContain(leak.side);
      expect(Math.abs(leak.along)).toBeLessThanOrEqual(1);
    }
  });

  it("take hull off her while they are open, and none once the sea is past", () => {
    const voyage = newVoyage(SLOOP, "seed");
    // Long past the stretch: nothing more comes to strike her, only the leaks work.
    voyage.t = voyage.ms + VOYAGE_TAIL_MS + 200_000;
    voyage.leaks = [{ id: 1, side: 1, along: 0, low: 0.5 }, { id: 2, side: -1, along: 0.5, low: 0.3 }];
    const hull = voyage.hull;
    passSea(SLOOP, voyage, "seed", LEAKS.every * 3);
    expect(voyage.hull).toBe(hull - 2 * 3 * LEAKS.drain);
    voyage.leaks = [];
    passSea(SLOOP, voyage, "seed", LEAKS.every * 3);
    expect(voyage.hull).toBe(hull - 2 * 3 * LEAKS.drain);
  });

  it("are patched at the hatch with wood from the hold, and not without it", () => {
    let state = atSea();
    const hatch = stationsOn(SLOOP).find((s) => s.kind === "hatch")!;
    state = must(state, { type: "dev", by: "ann", dev: { op: "place", unit: "ann", at: hatch.pos } } as ZoneAction);
    state = structuredClone(state);
    state.voyage!.leaks = [{ id: 7, side: 1, along: 0, low: 0.5 }];
    state.voyage!.hold = [[{ t: "res", kind: "wood", n: 2 }], [{ t: "gold", n: 5 }, { t: "res", kind: "wood", n: 2 }]];
    const events: ZoneEvent[] = [];
    const patched = must(state, { type: "patch", by: "ann", unit: "ann", leak: 7 }, events);
    expect(events).toContainEqual({ t: "patched", id: "ann", leak: 7 });
    expect(patched.voyage!.leaks).toEqual([]);
    expect(holdWood(patched.voyage!)).toBe(4 - LEAKS.wood);
    expect(patched.voyage!.hold).toEqual([[{ t: "gold", n: 5 }, { t: "res", kind: "wood", n: 1 }]]);
    // Not enough wood left for another.
    const short = structuredClone(patched);
    short.voyage!.leaks = [{ id: 8, side: -1, along: 0, low: 0.5 }];
    expect(fails(short, { type: "patch", by: "ann", unit: "ann", leak: 8 })).toMatch(/takes 3 wood/);
  });
});

describe("going down", () => {
  it("keeps the first half of the hold, rounded down, and pays it out with no experience", () => {
    const voyage = newVoyage(SLOOP, "seed");
    voyage.hold = [[{ t: "gold", n: 10 }], [{ t: "res", kind: "wood", n: 4 }], [{ t: "gold", n: 6 }]];
    voyage.hull = 1;
    voyage.t = 0;
    // A sea whose rocks will hole a one-hull ship: sail it until one does.
    for (let t = 0; t < 400_000 && !voyage.outcome; t += 3000) passSea(SLOOP, voyage, "seed", 3000);
    expect(voyage.outcome).toBe("sunk");
    expect(voyage.hold).toEqual([[{ t: "gold", n: 10 }]]);
  });
});

describe("a powder keg", () => {
  const KEG = SEA_THINGS.powder.blast!;
  /** A voyage some way out, with these laid adrift where it is now (in her frame), as pieces: their numbers in order. */
  function adrift(things: [SeaThingId, number, number][], v: VoyageOptions = SLOOP) {
    const voyage = newVoyage(v, "keg");
    // Long past the stretch: the sea has nothing of its own about, only what is laid here.
    voyage.t = voyage.ms + VOYAGE_TAIL_MS + 200_000;
    voyage.pieces = things.map(([kind, x, y], i): Piece => ({ n: PIECES_N + i, kind, at: voyage.t, x, y }));
    const at = (i: number) => driftAt(seaOf(voyage), PIECES_N + i, voyage.t, voyage.steers)!;
    return { voyage, at };
  }

  it("goes up and takes what is round it: salvage gone, a wreck in pieces, a rock left be, another keg up in turn", () => {
    const { voyage, at } = adrift([["powder", 5, 3], ["crate", 5.8, 3.3], ["wreckage", 4.4, 3.8], ["rock", 5.5, 2.3], ["powder", 6.5, 3.9], ["crate", 9, 9]]);
    expect(offHull(SLOOP, at(0))).toBeGreaterThan(KEG.reach);
    const hull = voyage.hull;
    const bursts = burst(SLOOP, voyage, at(0));
    expect(bursts.map((b) => b.n)).toEqual([PIECES_N, PIECES_N + 4]);
    expect(bursts[0].caught).toEqual(expect.arrayContaining([PIECES_N + 1, PIECES_N + 2]));
    expect(bursts[0].broke.length).toBe(4);
    for (const n of [PIECES_N, PIECES_N + 1, PIECES_N + 2, PIECES_N + 4]) expect(voyage.struck).toContain(n);
    // The rock is still there to strike her, and so is the crate well clear of it.
    for (const n of [PIECES_N + 3, PIECES_N + 5]) expect(voyage.struck).not.toContain(n);
    // She was clear of it all: no harm to her.
    expect(voyage.hull).toBe(hull);
    expect(bursts.every((b) => b.hull === 0)).toBe(true);
  });

  it("holes her when it goes up against her side, worse than a rock, and springs a leak", () => {
    const hull = hullOf(SLOOP);
    const { voyage } = adrift([["powder", 0, hull.fore + 2]]);
    const was = voyage.hull;
    let bursts: ReturnType<typeof passSea>["bursts"] = [];
    for (let i = 0; i < 20 && bursts.length === 0; i++) bursts = passSea(SLOOP, voyage, "keg", 500).bursts;
    expect(bursts[0]).toMatchObject({ n: PIECES_N, hull: KEG.hull });
    expect(KEG.hull).toBeGreaterThan(SEA_THINGS.rock.hull!);
    expect(voyage.hull).toBeLessThanOrEqual(was - KEG.hull);
    expect(voyage.leaks!.length).toBeGreaterThan(0);
  });

  it("goes up when a cannon or a harpoon strikes it, and is no haul", () => {
    const [cannon, harpoon] = ["cannon", "harpoon"].map((k) => stationsOn(SLOOP).find((s) => s.kind === k && s.side === 1)!);
    const from = shipFrame(SLOOP, cannon.pos);
    const shot = (() => {
      const { voyage, at } = adrift([["powder", from.x + 4, from.y]]);
      return { blast: blastAdrift(SLOOP, voyage, cannon, at(0).n), voyage };
    })();
    expect(shot.blast).toMatchObject({ sunk: true, burst: [{ n: PIECES_N }] });
    const gun = shipFrame(SLOOP, harpoon.pos);
    const { voyage, at } = adrift([["powder", gun.x + 4, gun.y]]);
    const loosed = looseHarpoon(SLOOP, voyage, "keg", 1, harpoon, { x: at(0).x - gun.x, y: at(0).y - gun.y });
    expect(loosed).toMatchObject({ burst: [{ n: PIECES_N }] });
    expect(voyage.hold).toEqual([]);
  });

  it("sinks her if it holes her through, and is told", () => {
    let state = atSea();
    state = must(state, { type: "dev", by: "ann", dev: { op: "calm_sea", on: true } } as ZoneAction);
    state = structuredClone(state);
    const voyage = state.voyage!;
    voyage.hull = 5;
    voyage.pieces = [{ n: PIECES_N, kind: "powder", at: voyage.t, x: 0, y: hullOf(SLOOP).fore + 1 }];
    const events: ZoneEvent[] = [];
    state = sailTo(state, voyage.t + 10_000, events);
    expect(events).toContainEqual(expect.objectContaining({ t: "blew_up", n: PIECES_N, hull: 5 }));
    expect(events).toContainEqual({ t: "voyage_over", outcome: "sunk" });
    expect(state.voyage!.outcome).toBe("sunk");
  });
});

describe("the dead on her deck", () => {
  it("are put over the side once there is nothing left on them, so they are not in the way of her guns", () => {
    let state = structuredClone(atSea());
    const ann = unit(state, "ann").pos;
    const beside = state.map.tiles.find((t) => onDeck(SLOOP, t) && hexDistance(t, ann) === 1)!;
    state.loot = [{ id: "e1", kind: "body", name: "Bandit", pos: { q: beside.q, r: beside.r }, unit: "bandit", tier: 3, loot: {} }];
    const events: ZoneEvent[] = [];
    state = must(state, { type: "loot", by: "ann", unit: "ann", spot: "e1" }, events);
    // (One that held nothing is gone as soon as it is looked into.)
    if (state.loot!.some((s) => s.id === "e1")) state = must(state, { type: "take", by: "ann", unit: "ann", spot: "e1" }, events);
    expect(state.loot!.some((s) => s.id === "e1")).toBe(false);
    expect(events).toContainEqual({ t: "cleared_body", spot: "e1", pos: { q: beside.q, r: beside.r } });
  });
});
