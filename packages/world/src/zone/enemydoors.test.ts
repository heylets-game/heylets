import { hexDistance, posKey, type HexPos } from "@gantt-quest/core";
import { describe, expect, it } from "vitest";
import { GRID, at, flatBoard, inAFight, standEnemy, standHero, unit } from "../test/zoneBoard";
import { makeRng } from "../rng";
import { enemyTurn } from "./ai";
import type { Ctx } from "./engine";
import { tileAt } from "../map";
import type { ZoneEvent, ZoneState } from "./types";

// An enemy in a fight opens a shut door when there is no other way to anyone it could strike.

const hero = { classId: "qa_paladin", level: 1, abilities: ["bash"], items: {} };
const DOOR = at(8, 6);

/** A board cut in two by rock down column 8, with a shut door in it (and a gap at `gap`, if given): a hero to the east, a foe to the west. */
function board(foeAt: HexPos, o: { kind?: string; heroAt?: HexPos; gap?: HexPos } = {}) {
  const state = flatBoard({ rng: 7, start: at(14, 6) });
  const wall = new Map(Array.from({ length: GRID.rows }, (_, r) => [posKey(at(8, r)), at(8, r)]));
  if (o.gap) wall.delete(posKey(o.gap));
  state.map.tiles = state.map.tiles.map((t) => (posKey(t) === posKey(DOOR) ? { ...t, biome: "gate" as const } : wall.has(posKey(t)) ? { ...t, biome: "rock" as const } : t));
  state.map.pois.push({ id: "gate1", kind: "gate", pos: DOOR, hidden: false, cleared: false, usedBy: [], enemies: [] });
  state.keys = 1;
  Object.assign(standHero(state, "ann", o.heroAt ?? at(13, 6), hero), { hp: 900, maxHp: 900 });
  const foe = standEnemy(state, o.kind ?? "bandit", foeAt, "g1").id;
  inAFight(state, "ann", foe);
  return { state, foe };
}

function turn(state: ZoneState, foe: string, ap = 4) {
  const events: ZoneEvent[] = [];
  const ctx: Ctx = { state: structuredClone(state), rng: makeRng(3), events, effects: [] };
  const budget = { ap, move: 0, stride: 2, disengaged: false, walk: 2 };
  enemyTurn(ctx, unit(ctx.state, foe), budget);
  return { after: ctx.state, events, budget, opened: events.some((e) => e.t === "door" && e.how === "opened" && e.id === foe) };
}

const shut = (state: ZoneState) => !state.map.pois.find((p) => p.id === "gate1")!.cleared;

describe("an enemy and a shut door", () => {
  it("opens it for 2 AP when there is no other way, with no key, roll or noise, and goes on through", () => {
    const { state, foe } = board(at(7, 6));
    const { after, events, budget, opened } = turn(state, foe);
    expect(opened).toBe(true);
    expect(shut(after)).toBe(false);
    expect(tileAt(after.map, DOOR)!.biome).toBe("cave");
    expect(after.keys).toBe(1);
    expect(events.some((e) => e.t === "roll" || e.t === "alert")).toBe(false);
    expect(hexDistance(unit(after, foe).pos, at(13, 6))).toBeLessThan(hexDistance(DOOR, at(13, 6)));
    expect(budget.ap).toBe(0);
    // The state it was planned from is untouched: steps share their tiles.
    expect(tileAt(state.map, DOOR)!.biome).toBe("gate");
  });

  it("walks up to it first, and opens it on a later turn if it has not the AP left", () => {
    const { state, foe } = board(at(3, 6));
    const first = turn(state, foe, 3);
    expect(first.opened).toBe(false);
    expect(hexDistance(unit(first.after, foe).pos, DOOR)).toBe(1);
    expect(turn(first.after, foe).opened).toBe(true);
  });

  it("strikes whoever is just beyond it with what it has left", () => {
    const { state, foe } = board(at(7, 6), { heroAt: at(9, 6) });
    const { events, opened } = turn(state, foe, 6);
    expect(opened).toBe(true);
    expect(events.some((e) => e.t === "used" && e.id === foe)).toBe(true);
  });

  it("is opened by one that shoots too, to see through", () => {
    const { state, foe } = board(at(7, 6), { kind: "archer", heroAt: at(11, 6) });
    const { events, opened } = turn(state, foe);
    expect(opened).toBe(true);
    expect(events.some((e) => e.t === "used" && e.id === foe)).toBe(true);
    // From further back it goes up to the door to open it, though it would have a line from where it stands.
    const back = board(at(5, 6), { kind: "archer", heroAt: at(10, 6) });
    expect(turn(back.state, back.foe).opened).toBe(true);
  });

  it("leaves it shut where there is another way, however long", () => {
    const { state, foe } = board(at(7, 6), { gap: at(8, 0) });
    const { after, opened } = turn(state, foe);
    expect(opened).toBe(false);
    expect(shut(after)).toBe(true);
    expect(unit(after, foe).pos).not.toEqual(at(7, 6));
  });

  it("is left alone by a big one that could not get through it", () => {
    const { state, foe } = board(at(5, 5), { kind: "guardian" });
    expect(shut(turn(state, foe, 6).after)).toBe(true);
  });
});
