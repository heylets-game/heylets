// Who cleared a map (clearing.ts): the heroes in the fight that cleared it who were not away when it was cleared.
// Going down on it, or earning no XP on it, does not matter. The server raises each one's island tier to the map's tier.

import { describe, expect, it } from "vitest";
import { at, flatBoard, must, standEnemy, standHero } from "../test/zoneBoard";
import { stepZone } from "./zone";
import type { ZoneAction, ZoneState } from "./types";

const board = (): ZoneState => flatBoard({ rng: 777, start: at(1, 1), options: { party: 3, tier: 4 }, flags: { aiOff: true } });
const hero = (state: ZoneState, id: string, x: number, controller?: string) => standHero(state, id, at(x, 6), { classId: "qa_paladin", level: 2, abilities: ["bash"], items: {}, controller });
const startFight: ZoneAction = { type: "dev", by: "ann", dev: { op: "start_fight" } };
/** Every enemy in the fight falls at once: the fight is won. */
const winFight: ZoneAction = { type: "dev", by: "ann", dev: { op: "end_fight" } };

/** Ann, Bo and Cy against one bandit, the only enemy on the map. */
function oneBand(): ZoneState {
  const state = board();
  hero(state, "ann", 4);
  hero(state, "bo", 3);
  hero(state, "cy", 2);
  standEnemy(state, "bandit", at(6, 6), "g1", { tier: 4 });
  return must(state, startFight);
}

const cleared = (state: ZoneState, action: ZoneAction) => {
  const step = stepZone(state, action);
  if (!step.ok) throw new Error(step.error);
  return step;
};

describe("who cleared a map", () => {
  it("is everyone in the fight that cleared it, at the map's tier", () => {
    const step = cleared(oneBand(), winFight);
    expect(step.cleared).toEqual({ heroes: ["ann", "bo", "cy"], tier: 4 });
    // Kept by the server only.
    expect(step.state.clearing?.won).toEqual(["ann", "bo", "cy"]);
  });

  it("is nobody while an enemy is left, and the last fight's heroes once it is cleared", () => {
    let state = board();
    hero(state, "ann", 4);
    hero(state, "bo", 3);
    standEnemy(state, "bandit", at(6, 6), "g1", { tier: 4 });
    standEnemy(state, "bandit", at(14, 14), "g2", { tier: 4 });
    state = must(state, startFight);
    const first = cleared(state, winFight);
    expect(first.cleared).toBeUndefined();
    // Bo goes away before the second fight: only Ann is in it.
    state = must(first.state, { type: "away", player: "bo", away: true });
    state = must(state, startFight);
    expect(cleared(state, winFight).cleared).toEqual({ heroes: ["ann"], tier: 4 });
  });

  it("counts a hero who went down on the map", () => {
    const state = oneBand();
    const bo = state.units.find((u) => u.id === "bo")!;
    bo.hp = 0;
    bo.down = true;
    expect(cleared(state, winFight).cleared?.heroes).toEqual(["ann", "bo", "cy"]);
  });

  it("counts a hero on a map saved while going down and earning XP still mattered", () => {
    const state = oneBand();
    state.clearing = { fell: ["bo"], earned: ["ann"], won: [] };
    expect(cleared(state, winFight).cleared?.heroes).toEqual(["ann", "bo", "cy"]);
  });

  it("leaves out a hero who is away when it is cleared", () => {
    const state = must(oneBand(), { type: "away", player: "cy", away: true });
    expect(cleared(state, winFight).cleared?.heroes).toEqual(["ann", "bo"]);
  });

  it("counts a hero who earned no XP on it", () => {
    const state = board();
    hero(state, "ann", 4);
    // A training dummy is worth no XP: beating it pays nobody.
    standEnemy(state, "dummy", at(6, 6), "g1", { tier: 4 });
    expect(cleared(must(state, startFight), winFight).cleared?.heroes).toEqual(["ann"]);
  });

  it("leaves out a stand-in a player plays", () => {
    const state = board();
    hero(state, "ann", 4);
    hero(state, "s1", 3, "ann");
    standEnemy(state, "bandit", at(6, 6), "g1", { tier: 4 });
    expect(cleared(must(state, startFight), winFight).cleared?.heroes).toEqual(["ann"]);
  });

  it("counts for nothing in the combat sandbox", () => {
    const state = oneBand();
    state.sandbox = true;
    expect(cleared(state, winFight).cleared).toBeUndefined();
  });
});
