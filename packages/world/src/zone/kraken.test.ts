import { describe, expect, it } from "vitest";
import { at, flatBoard, must, standEnemy as enemy, standHero, unit } from "../test/zoneBoard";
import { makeRng } from "../rng";
import { ENEMIES } from "../content";
import { troublePlan, SEA_TROUBLE } from "../voyage/trouble";
import { newVoyage } from "../voyage/voyage";
import { groupKinds } from "./gen";
import { checkAbility, enemyAct } from "./combat";
import { behaviourOf, hullReach, BEHAVIOURS } from "./behaviours";
import { unitStrike, unitStrikes } from "./kit";
import { atRail, mayAim, reachedByHand } from "./geometry";
import { DECK_MARGIN, boardingHexes, mastsOn, mastSteps, shipPlan } from "../voyage/voyage";
import { createZone, standInHero, zoneOptions } from "../zone";
import { SHIPS } from "../voyage/ships";
import { hexDistance } from "@gantt-quest/core";
import type { Ctx } from "./engine";
import type { ZoneEvent, ZoneState } from "./types";

// A kraken is the sea's major trouble (voyage/trouble.ts): it comes only in deeper waters, up out of the water beside
// the ship with its arms round her (EnemyDef retinue), and its Crushing Hold strikes her hull itself (EnemyAbilityDef
// `hull`), which a fight can hole through.

const hero = { classId: "qa_paladin", level: 1, armor: 0, power: 1, abilities: ["bash"], items: {} };
const ctxOf = (state: ZoneState, seed = 1): Ctx => ({ state: structuredClone(state), rng: makeRng(seed), events: [] as ZoneEvent[], effects: [] });
const SHIP = { deck: { cols: 3, rows: 8 }, hull: 60, hold: 8 };

/** A board with a hero on dry ground and a kraken in the water two hexes off, on a voyage if `voyage`. */
function board(voyage = true) {
  const state = flatBoard({ rng: 4242, start: at(1, 6), options: { party: 1, ...(voyage ? { voyage: SHIP } : {}) }, flags: { shareTurns: true } });
  state.aiOff = true;
  standHero(state, "ann", at(3, 6), hero);
  const kraken = enemy(state, "kraken", at(5, 6));
  for (const t of state.map.tiles) if (t.q >= 5) t.biome = "water";
  if (voyage) state.voyage = newVoyage(SHIP, "kraken-test", 5);
  return { state, id: kraken.id };
}

describe("a kraken", () => {
  it("comes only in waters of level 3 and up, and alone when it does", () => {
    const krakenAt = (level: number) =>
      Array.from({ length: 400 }, (_, i) => troublePlan({ seed: `sea${i}`, ms: 150_000, level })).filter((plan) => plan.some((p) => p.trouble.lead === "kraken"));
    expect(krakenAt(1)).toHaveLength(0);
    expect(krakenAt(2)).toHaveLength(0);
    const deep = krakenAt(5);
    expect(deep.length).toBeGreaterThan(40);
    for (const plan of deep) {
      expect(plan).toHaveLength(1);
      expect(plan[0].trouble.thing).toBe("deep");
      expect(plan[0].trouble.what).toBe("surface");
    }
    // Every major trouble says the least level it comes at.
    for (const t of SEA_TROUBLE.filter((t) => t.size === "major")) expect(t.from).toBeGreaterThan(1);
  });

  it("leaves the plans of shallower waters as they were", () => {
    for (let i = 0; i < 50; i++) {
      const sea = { seed: `sea${i}`, ms: 150_000 };
      expect(troublePlan({ ...sea, level: 2 })).toEqual(troublePlan(sea));
    }
  });

  it("brings its arms, more of them for a bigger party", () => {
    expect(ENEMIES.kraken.boss).toBe(true);
    const arms = (party: number) => groupKinds("kraken", party).filter((k) => k === "kraken_arm").length;
    expect(groupKinds("kraken", 1)[0]).toBe("kraken");
    expect([1, 2, 3, 4, 5, 6].map(arms)).toEqual([...ENEMIES.kraken.retinue!.count]);
    // A boss with no retinue still stands alone.
    expect(groupKinds("broodmother", 6)).toEqual(["broodmother"]);
  });

  it("crushes the ship's hull with its hold, never below nothing, and harms nobody aboard", () => {
    const { state, id } = board();
    const ctx = ctxOf(state);
    const kraken = unit(ctx.state, id);
    const hold = unitStrike(ctx.state, kraken, "crushing_hold")!;
    expect(behaviourOf(hold)).toBe(BEHAVIOURS.hull);
    const before = ctx.state.voyage!.hull;
    const annHp = unit(ctx.state, "ann").hp;
    enemyAct(ctx, kraken, hold, null);
    const struck = ctx.events.find((e) => e.t === "hull_crushed");
    expect(struck && "hull" in struck ? struck.hull : 0).toBeGreaterThan(0);
    expect(ctx.state.voyage!.hull).toBe(before - (struck as { hull: number }).hull);
    expect(unit(ctx.state, "ann").hp).toBe(annHp);
    // A hull nearly gone is only holed through.
    ctx.state.voyage!.hull = 1;
    enemyAct(ctx, kraken, hold, null);
    expect(ctx.state.voyage!.hull).toBe(0);
  });

  it("reaches for the hull only on a voyage still under way, from beside her", () => {
    const { state, id } = board();
    const kraken = unit(state, id);
    expect(hullReach(state, kraken.pos, 3)).toBe(true);
    expect(hullReach(state, { q: 20, r: 6 }, 3)).toBe(false);
    expect(hullReach(board(false).state, kraken.pos, 3)).toBe(false);
    state.voyage!.outcome = "sunk";
    expect(hullReach(state, kraken.pos, 3)).toBe(false);
  });

  it("weighs its hold as worth using while there is someone to fight", () => {
    const { state, id } = board();
    const kraken = unit(state, id);
    const hold = unitStrike(state, kraken, "crushing_hold")!;
    const look = { state, enemy: kraken } as Parameters<ReturnType<typeof behaviourOf>["value"]>[0];
    expect(behaviourOf(hold).value(look, kraken.pos, hold, [unit(state, "ann")])?.worth ?? 0).toBeGreaterThan(0);
    expect(behaviourOf(hold).value(look, kraken.pos, hold, [])).toBeNull();
  });

  it("is struck by hand from the deck: the head from four hexes, an arm from three", () => {
    const { state, id } = board();
    const ann = unit(state, "ann");
    const kraken = unit(state, id);
    const arm = enemy(state, "kraken_arm", at(5, 4));
    expect(reachedByHand(state, ann, kraken, at(1, 6))).toBe(true);
    expect(reachedByHand(state, ann, kraken, at(0, 6))).toBe(false);
    expect(reachedByHand(state, ann, arm, at(2, 4))).toBe(true);
    expect(reachedByHand(state, ann, arm, at(1, 4))).toBe(false);
  });

  it("can be struck by whoever stands beside a friend its arm is holding", () => {
    const { state } = board();
    const arm = enemy(state, "kraken_arm", at(12, 2));
    const ann = unit(state, "ann");
    const bob = standHero(state, "bob", at(2, 6), hero);
    expect(reachedByHand(state, bob, arm)).toBe(false);
    ann.conditions.push({ kind: "fettered", rounds: 2, amount: 0, at: ann.pos, by: arm.id, look: "coil" });
    expect(reachedByHand(state, bob, arm)).toBe(true);
    // Not by Ann herself from where a friend would not be: she is beside herself, so she may strike it too.
    expect(reachedByHand(state, ann, arm)).toBe(true);
    // Another arm, not holding her, is out of reach.
    const other = enemy(state, "kraken_arm", at(12, 8));
    expect(reachedByHand(state, bob, other)).toBe(false);
  });

  it("grips her mast with Mast Grip, and is in reach of whoever stands beside the mast until it lets go", () => {
    const { state } = board();
    state.encounter = { round: 3, order: [], init: {}, acting: [], done: [], budgets: {}, reacted: [], turnNo: 0, deadline: null };
    const ctx = ctxOf(state);
    const arm = enemy(ctx.state, "kraken_arm", at(12, 2));
    const grip = unitStrike(ctx.state, arm, "mast_grip")!;
    enemyAct(ctx, arm, grip, null);
    const mast = mastsOn(ctx.state.options.voyage!)[0];
    expect(arm.grip).toEqual({ at: mast, until: 3 + 2 });
    const beside = standHero(ctx.state, "cal", { q: mast.q + 1, r: mast.r }, hero);
    expect(reachedByHand(ctx.state, beside, arm)).toBe(true);
    ctx.state.encounter!.round = 6;
    expect(reachedByHand(ctx.state, beside, arm)).toBe(false);
  });

  it("finds a mast to lash on every ship, as many as she has, each stepped between two rows of her deck", () => {
    for (const ship of SHIPS) {
      const plan = shipPlan(ship.deck);
      const steps = mastSteps({ deck: ship.deck, hull: ship.hull, hold: ship.hold });
      expect(steps).toHaveLength(plan.masts);
      for (const [i, { fore, aft }] of steps.entries()) {
        // Halfway between a row's middle hex and the next row's, on her centre line, clear of her raised deck aft.
        expect(hexDistance(fore, aft)).toBe(1);
        expect([fore.r, aft.r]).toEqual([DECK_MARGIN + plan.mastRows[i], DECK_MARGIN + plan.mastRows[i] + 1]);
        expect(plan.mastRows[i] + 1).toBeLessThan(ship.deck.rows - plan.quarter);
      }
      expect(new Set(steps.map((s) => `${s.aft.q},${s.aft.r}`)).size).toBe(plan.masts);
    }
  });

  it("grips the mast nearest it on a ship with more than one", () => {
    const brig = SHIPS.find((s) => s.id === "brig")!;
    const state = flatBoard({ rng: 7, start: at(1, 6), options: { party: 1, voyage: { deck: brig.deck, hull: brig.hull, hold: brig.hold } }, flags: { shareTurns: true } });
    state.aiOff = true;
    state.voyage = newVoyage(state.options.voyage!, "brig-test", 5);
    state.encounter = { round: 1, order: [], init: {}, acting: [], done: [], budgets: {}, reacted: [], turnNo: 0, deadline: null };
    const masts = mastsOn(state.options.voyage!);
    expect(masts).toHaveLength(2);
    for (const mast of masts) {
      const ctx = ctxOf(state);
      const arm = enemy(ctx.state, "kraken_arm", { q: mast.q + 3, r: mast.r });
      enemyAct(ctx, arm, unitStrike(ctx.state, arm, "mast_grip")!, null);
      expect(arm.grip?.at).toEqual(mast);
    }
  });

  it("hauled up onto her rail while its arms hold the mast, bites right across her deck", () => {
    const { state, id } = board();
    state.encounter = { round: 3, order: [], init: {}, acting: [], done: [], budgets: {}, reacted: [], turnNo: 0, deadline: null };
    const kraken = unit(state, id);
    const arm = enemy(state, "kraken_arm", at(12, 2));
    const stranger = enemy(state, "kraken_arm", at(12, 8));
    kraken.group = arm.group = "surface1";
    stranger.group = "surface2";
    expect(ENEMIES.kraken.climbs).toBe(true);
    const reach = () => unitStrikes(state, kraken).find((s) => s.id === "crushing_beak")!.range;
    const usual = reach();
    // An arm of another kraken holding on is nothing to it.
    stranger.grip = { at: at(2, 4), until: 4 };
    expect(reach()).toBe(usual);
    // Its own arm on the mast: up on her rail, it reaches right across her deck; and still at anyone at all.
    arm.grip = { at: at(2, 4), until: 4 };
    expect(reach()).toBeGreaterThanOrEqual(6);
    const ann = unit(state, "ann");
    ann.pos = { q: 3, r: 6 };
    expect(mayAim(state, kraken, unitStrike(state, kraken, "crushing_beak")!, ann)).toBe(true);
    // Once it lets go (or the arm is cut down), back down in the water: its usual reach.
    state.encounter.round = 5;
    expect(reach()).toBe(usual);
    state.encounter.round = 4;
    arm.down = true;
    expect(reach()).toBe(usual);
  });

  it("tosses a spitting squid onto a random open hex of dry ground, never more than two out at once", () => {
    const tossed = (seed: number) => {
      const { state, id } = board();
      state.encounter = { round: 1, order: [id, "ann"], init: {}, acting: [], done: [], budgets: {}, reacted: [], turnNo: 0, deadline: null };
      const ctx = ctxOf(state, seed);
      const kraken = unit(ctx.state, id);
      const toss = unitStrike(ctx.state, kraken, "squid_toss")!;
      expect(behaviourOf(toss)).toBe(BEHAVIOURS.summon);
      for (let i = 0; i < 3; i++) enemyAct(ctx, kraken, toss, null);
      const landed = ctx.state.units.filter((u) => u.kind === "squid" && u.summon?.by === id);
      expect(landed).toHaveLength(2);
      expect(ctx.events.filter((e) => e.t === "summoned")).toHaveLength(2);
      for (const squid of landed) {
        const tile = ctx.state.map.tiles.find((t) => t.q === squid.pos.q && t.r === squid.pos.r)!;
        expect(tile.biome).not.toBe("water");
        expect(hexDistance(squid.pos, kraken.pos)).toBeLessThanOrEqual(7);
        expect(ctx.state.units.filter((u) => !u.down && u.pos.q === squid.pos.q && u.pos.r === squid.pos.r)).toHaveLength(1);
      }
      // One goes down: the next toss may bring another, still no more than two.
      landed[0].down = true;
      landed[0].hp = 0;
      enemyAct(ctx, kraken, toss, null);
      enemyAct(ctx, kraken, toss, null);
      expect(ctx.state.units.filter((u) => u.kind === "squid" && !u.down)).toHaveLength(2);
      return landed.map((u) => `${u.pos.q},${u.pos.r}`).join(" ");
    };
    // Where they land is the dice's: not the same hexes every time.
    expect(new Set([1, 2, 3, 4, 5, 6].map(tossed)).size).toBeGreaterThan(1);
  });

  it("dives under her and comes up on her other side, as far off her as it was", () => {
    let state = createZone("SEA1", "dive-seed", zoneOptions({ party: 2, tier: 4, voyage: { ...SHIP, ms: 60_000 } }));
    state = must(state, { type: "join", hero: standInHero("refactor_rogue", "ann", 3)! });
    state = must(state, { type: "time", now: 1_000_000 });
    state = must(state, { type: "dev", by: "ann", dev: { op: "trouble", lead: "kraken" } });
    const ctx = ctxOf(state);
    const kraken = ctx.state.units.find((u) => u.kind === "kraken")!;
    const dive = unitStrike(ctx.state, kraken, "deep_dive")!;
    expect(behaviourOf(dive)).toBe(BEHAVIOURS.dive);
    const deck = ctx.state.map.tiles.filter((t) => t.biome !== "water");
    const offHer = (p: { q: number; r: number }) => Math.min(...deck.map((t) => hexDistance(t, p)));
    const middle = DECK_MARGIN + (SHIP.deck.cols - 1) / 2;
    const side = (p: { q: number; r: number }) => Math.sign(p.q + Math.floor(p.r / 2) - middle);
    const was = { ...kraken.pos };
    enemyAct(ctx, kraken, dive, null);
    const dived = ctx.events.find((e) => e.t === "dived");
    expect(dived && "to" in dived ? dived.to : null).toEqual(kraken.pos);
    expect(side(kraken.pos)).toBe(-side(was));
    expect(offHer(kraken.pos)).toBe(offHer(was));
    expect(kraken.home).toEqual(kraken.pos);
    // From her other side it does all it did from this one: her hull is in its reach, and so is whoever stands at the
    // rail nearest it, for its beak and for a hero's blow by hand back at it.
    expect(hullReach(ctx.state, kraken.pos, unitStrike(ctx.state, kraken, "crushing_hold")!.range)).toBe(true);
    const rail = deck.filter((t) => side(t) === side(kraken.pos)).sort((a, b) => hexDistance(a, kraken.pos) - hexDistance(b, kraken.pos))[0];
    const ann = unit(ctx.state, "ann");
    ann.pos = { q: rail.q, r: rail.r };
    expect(hexDistance(ann.pos, kraken.pos)).toBeLessThanOrEqual(unitStrike(ctx.state, kraken, "crushing_beak")!.range);
    expect(reachedByHand(ctx.state, ann, kraken)).toBe(true);
    // And back again.
    enemyAct(ctx, kraken, dive, null);
    expect(side(kraken.pos)).toBe(side(was));
    // Worth a turn now and then, while there is someone to fight; never off a voyage.
    const look = { state: ctx.state, enemy: kraken } as Parameters<ReturnType<typeof behaviourOf>["value"]>[0];
    expect(behaviourOf(dive).value(look, kraken.pos, dive, [unit(ctx.state, "ann")])?.worth ?? 0).toBeGreaterThan(0);
    expect(behaviourOf(dive).value(look, kraken.pos, dive, [])).toBeNull();
  });

  it("shoves whoever stands where it hauls itself up onto her rail, as its arm first takes her mast", () => {
    let state = createZone("SEA1", "aboard-seed", zoneOptions({ party: 2, tier: 4, voyage: { ...SHIP, ms: 60_000 } }));
    state = must(state, { type: "join", hero: standInHero("refactor_rogue", "ann", 3)! });
    state = must(state, { type: "time", now: 1_000_000 });
    state = must(state, { type: "dev", by: "ann", dev: { op: "trouble", lead: "kraken" } });
    const ctx = ctxOf(state);
    ctx.state.encounter!.round = 1;
    const kraken = ctx.state.units.find((u) => u.kind === "kraken")!;
    const arms = ctx.state.units.filter((u) => u.kind === "kraken_arm");
    const landing = boardingHexes(ctx.state.map, kraken.pos);
    expect(landing.length).toBeGreaterThan(0);
    const ann = unit(ctx.state, "ann");
    ann.pos = { ...landing[0] };
    const grip = unitStrike(ctx.state, arms[0], "mast_grip")!;
    enemyAct(ctx, arms[0], grip, null);
    const shoved = ctx.events.find((e) => e.t === "shoved" && e.target === "ann");
    expect(shoved).toBeTruthy();
    // Back off the rail, further from it than where it came up.
    expect(hexDistance(ann.pos, kraken.pos)).toBeGreaterThan(hexDistance(landing[0], kraken.pos));
    // Already up on her rail, another arm taking hold shoves nobody.
    ann.pos = { ...landing[0] };
    ctx.events.length = 0;
    enemyAct(ctx, arms[1], unitStrike(ctx.state, arms[1], "mast_grip")!, null);
    expect(ctx.events.some((e) => e.t === "shoved")).toBe(false);
  });

  it("lets a hero's own blow by hand (Bash) land on the head from four hexes off", () => {
    const { state, id } = board();
    state.encounter = { round: 1, order: [], init: {}, acting: [], done: [], budgets: {}, reacted: [], turnNo: 0, deadline: null };
    const ann = unit(state, "ann");
    ann.pos = at(1, 6);
    expect(checkAbility(state, ann, "bash", { target: id })).toBeNull();
    ann.pos = at(0, 6);
    expect(checkAbility(state, ann, "bash", { target: id })).not.toBeNull();
  });
});
