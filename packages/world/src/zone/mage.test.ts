import { describe, expect, it } from "vitest";
import { at, fails, has, must, standEnemy as enemy, unit } from "../test/zoneBoard";
import { STARTING_STATS, hexDistance, hexNeighbors, posKey, type HexPos } from "@heylets/core";
import { ABILITIES } from "../content";
import { makeRng } from "../rng";
import { FALL_DAMAGE, forceDamage } from "./movement";
import { abilityArea } from "./aim";
import { walk } from "./combat";
import { saveRoll, type Ctx } from "./engine";
import { shieldOf } from "./unitstate";
import { blast, sameHex } from "./geometry";
import { ACTION_AP, AP_TURN, ICE_ARMOR, WEATHER, WHIRLWIND, tacticOf } from "./kit";
import { rangeAverage, HERO_ROLLS, STAT_GROWTH } from "./rules";
import { damageRange } from "./abilityscale";
import { poolFor } from "../classabilities";
import type { Unit, ZoneEvent, ZoneState } from "./types";
import { board, hero, provoke, use, nextTurn } from "./testkit";

describe("the Mage's class abilities", () => {
  /**
   * A Mage (ann) and a crewmate (bo) two hexes off along the row, in a fight with a dummy far down it. Ann's turn.
   * Everyone stands on row 6, so hexes along it are in a straight line.
   */
  function party(abilities = ["soothing_rain", "chain_lightning", "roar_of_thunder", "trade_winds", "tidal_wave", "whirlwind"]) {
    let state = board();
    state.aiOff = true;
    const ann = hero(state, "ann", "mage", at(5, 6));
    ann.abilities = abilities;
    hero(state, "bo", "paladin", at(3, 6));
    const dummy = enemy(state, "dummy", at(13, 6));
    state = provoke(state);
    while (!state.encounter!.acting.includes("ann")) state = must(state, { type: "timeout" });
    return { state, dummy: dummy.id };
  }
  /** Put a dummy down somewhere, in the fight. */
  function addDummy(state: ZoneState, pos: HexPos): string {
    const e = enemy(state, "dummy", pos);
    state.encounter!.order.push(e.id);
    state.encounter!.init[e.id] = 0;
    return e.id;
  }
  const healsOf = (events: ZoneEvent[], id: string) => events.filter((e) => e.t === "heal" && e.what === "soothing_rain" && e.target === id).length;

  it("are all in the Mage's pool", () => {
    expect(poolFor("mage").map((e) => e.id).sort()).toEqual(["soothing_rain", "chain_lightning", "roar_of_thunder", "trade_winds", "tidal_wave", "whirlwind", "snowstorm", "sleet", "ice_armor", "hurricane"].sort());
  });

  it("Soothing Rain: a 3-hex cloud that lays water, and heals the caster's side under it as it comes, not the enemy", () => {
    let { state } = party();
    const foe = addDummy(state, at(3, 7));
    for (const id of ["ann", "bo", foe]) unit(state, id).hp = 1;
    const events: ZoneEvent[] = [];
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "soothing_rain", at: at(3, 6) }, events);
    const area = abilityArea(state, unit(state, "ann"), "soothing_rain", at(3, 6));
    expect(area).toHaveLength(3);
    for (const p of area) for (const q of area) expect(hexDistance(p, q)).toBeLessThanOrEqual(1);
    for (const p of area) expect(state.surfaces[posKey(p)]?.kind).toBe("water");
    expect(state.weather).toHaveLength(1);
    expect(healsOf(events, "bo")).toBe(1);
    expect(healsOf(events, "ann")).toBe(0);
    expect(healsOf(events, foe)).toBe(0);
    expect(state.encounter!.budgets.ann.ap).toBeLessThanOrEqual(AP_TURN - ACTION_AP);
  });

  it("Soothing Rain: heals as a turn starts in it, and once a turn for walking in, however often", () => {
    let { state } = party();
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "soothing_rain", at: at(3, 6) });
    const area = state.weather![0].hexes;
    const out = at(3, 4);
    expect(area.some((p) => hexDistance(p, out) === 0)).toBe(false);
    unit(state, "bo").hp = 1;
    // Ann walks in and out and in again on her turn: one heal.
    unit(state, "ann").hp = 1;
    const walked: ZoneEvent[] = [];
    const inside = area.find((p) => !state.units.some((u) => u.pos.q === p.q && u.pos.r === p.r))!;
    state.encounter!.budgets.ann.move = 99;
    state = must(state, { type: "move", by: "ann", unit: "ann", to: inside }, walked);
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(6, 6) }, walked);
    state = must(state, { type: "move", by: "ann", unit: "ann", to: inside }, walked);
    expect(healsOf(walked, "ann")).toBe(1);
    // On the next turn, bo (still standing in it) is healed as it starts.
    const turn: ZoneEvent[] = [];
    state = nextTurn(state, turn);
    expect(healsOf(turn, "bo")).toBe(1);
  });

  it("Soothing Rain: puts its water back at the start of every turn, and clears after 3 rounds", () => {
    let { state } = party();
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "soothing_rain", at: at(3, 6) });
    const area = state.weather![0].hexes;
    for (const p of area) delete state.surfaces[posKey(p)];
    state = nextTurn(state);
    for (const p of area) expect(state.surfaces[posKey(p)]?.kind).toBe("water");
    for (let round = 1; round <= 3; round++) {
      expect(state.weather, `round ${round}`).toHaveLength(1);
      state = nextTurn(state);
    }
    expect(state.weather).toHaveLength(0);
  });

  it("Chain Lightning: leaps to every enemy it can reach within 2 hexes of the last, each saving once for a weak hit, and no further", () => {
    const outcomes = new Set<boolean>();
    for (let seed = 1; seed <= 12; seed++) {
      let { state, dummy } = party();
      state.rng = seed;
      const chain = [at(7, 6), at(9, 6), at(10, 6), at(8, 7)].map((p) => addDummy(state, p));
      // 3 hexes from the nearest of the chain: never reached. (The first dummy is further still.)
      const apart = addDummy(state, at(13, 8));
      const events: ZoneEvent[] = [];
      state = must(state, { type: "use", by: "ann", unit: "ann", ability: "chain_lightning", target: chain[0] }, events);
      expect(events.some((e) => e.t === "roll" && e.roll.kind === "attack")).toBe(false);
      const saves = events.flatMap((e) => (e.t === "roll" && e.roll.kind === "save" && e.roll.label === "Chain Lightning" ? [e.roll] : []));
      // Every one in the chain, once, whatever the dice: no miss breaks it.
      expect(saves.map((r) => r.id)).toEqual(chain);
      expect(saves.map((r) => r.id)).not.toContain(apart);
      expect(saves.map((r) => r.id)).not.toContain(dummy);
      const hits = events.filter((e): e is Extract<ZoneEvent, { t: "hit" }> => e.t === "hit" && e.what === "chain_lightning");
      // All but those with a natural 20, whom it does not touch.
      expect(hits.map((h) => h.target)).toEqual(saves.filter((r) => r.kept !== 20).map((r) => r.id));
      for (const h of hits) expect(h.dice?.weak === "save").toBe(saves.find((r) => r.id === h.target)!.ok);
      for (const r of saves) outcomes.add(r.ok);
    }
    expect(outcomes).toEqual(new Set([true, false]));
  });

  it("Roar of Thunder: never misses, always throws the enemy a hex back, and Stuns it unless it saves", () => {
    const outcomes = new Set<boolean>();
    for (let seed = 1; seed <= 12; seed++) {
      let { state } = party();
      state.rng = seed;
      const foe = addDummy(state, at(7, 6));
      const events: ZoneEvent[] = [];
      state = must(state, { type: "use", by: "ann", unit: "ann", ability: "roar_of_thunder", target: foe }, events);
      expect(events.some((e) => e.t === "roll" && e.roll.kind === "attack")).toBe(false);
      const save = events.find((e) => e.t === "roll" && e.roll.kind === "save");
      expect(save?.t === "roll" && save.roll.label).toBe("Resist Roar of Thunder");
      const saved = save?.t === "roll" && save.roll.ok;
      outcomes.add(!!saved);
      expect(has(state, foe, "stunned")).toBe(!saved);
      expect(unit(state, foe).pos).toEqual(at(8, 6));
      expect(fails(nextTurn(state), { type: "use", by: "ann", unit: "ann", ability: "roar_of_thunder", target: foe })).toMatch(/not ready/);
      expect(tacticOf("roar_of_thunder").cooldown).toBe(2);
    }
    // Over the seeds, the Stun is sometimes shaken off and sometimes not.
    expect(outcomes).toEqual(new Set([true, false]));
  });

  it("Trade Winds: 19 hexes that Haste the caster's side and Slow the enemy in them", () => {
    let { state } = party();
    const foe = addDummy(state, at(4, 6));
    const outside = addDummy(state, at(9, 6));
    // Two hexes round (2, 6): Bo at 1 and the dummy at 2 are in it; Ann, at 3, is not.
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "trade_winds", at: at(2, 6) });
    expect(state.weather![0].hexes).toHaveLength(19);
    expect(has(state, "bo", "hasted")).toBe(true);
    expect(has(state, foe, "slowed")).toBe(true);
    expect(has(state, outside, "slowed")).toBe(false);
    expect(has(state, "ann", "hasted")).toBe(false);
  });

  it("Trade Winds: a turn started in them goes twice as far, or half, and walking in on your turn counts too", () => {
    let { state } = party();
    const before = state.encounter!.budgets.bo.move;
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "trade_winds", at: at(3, 6) });
    // Bo shares ann's turn: Hasted now, the move doubles at once.
    expect(state.encounter!.budgets.bo.move).toBe(before * 2);
    state = nextTurn(state);
    expect(has(state, "bo", "hasted")).toBe(true);
    // Ann walks into the winds on her turn.
    state.encounter!.budgets.ann.move = 3;
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(4, 6) });
    expect(has(state, "ann", "hasted")).toBe(true);
  });

  it("Trade Winds: one already Slowed by them walks on through in one go, and is told so once", () => {
    let { state } = party();
    const foe = addDummy(state, at(5, 6));
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "trade_winds", at: at(3, 6) });
    expect(has(state, foe, "slowed")).toBe(true);
    const run = (from: ZoneState, path: HexPos[]) => {
      const next = structuredClone(from);
      const enc = next.encounter!;
      // (Nobody has a reaction left: a blow at it as it leaves would rightly break the walk.)
      Object.assign(enc, { acting: [foe], done: [], reacted: ["ann", "bo"] });
      const ctx: Ctx = { state: next, rng: makeRng(1), events: [], effects: [] };
      walk(ctx, unit(next, foe), path, null);
      return ctx.events.filter((e) => e.t === "moved" || e.t === "condition").map((e) => (e.t === "moved" ? e.path.length : e.t));
    };
    const along = [at(4, 7), at(3, 7), at(2, 7)];
    expect(run(state, along)).toEqual([3]);
    // Not Slowed yet: seen to come in, told once, and then on.
    unit(state, foe).conditions = [];
    expect(run(state, along)).toEqual([1, "condition", 2]);
  });

  it("Tidal Wave: strikes only enemies in the line, and sweeps those that fail to brace to the far end", () => {
    let swept = 0;
    for (let seed = 1; seed <= 10; seed++) {
      let { state } = party();
      state.rng = seed;
      const near = addDummy(state, at(6, 6));
      const far = addDummy(state, at(8, 6));
      const events: ZoneEvent[] = [];
      state = must(state, { type: "use", by: "ann", unit: "ann", ability: "tidal_wave", at: at(6, 6) }, events);
      const saved = (id: string) => events.some((e) => e.t === "roll" && e.roll.kind === "save" && e.roll.id === id && e.roll.ok);
      // The line runs from at(6,6) to at(10,6). The far one goes first, to the end; the near one after it, past whoever
      // stood their ground (nobody bars the way), to the end as well: there is room for two on the last hex.
      expect(unit(state, far).pos).toEqual(saved(far) ? at(8, 6) : at(10, 6));
      expect(unit(state, near).pos).toEqual(saved(near) ? at(6, 6) : at(10, 6));
      swept += [near, far].filter((id) => !saved(id)).length;
      expect(events.some((e) => e.t === "hit" && e.target === "bo")).toBe(false);
      // The line is left under water, and whoever is on it soaked.
      for (let col = 6; col <= 10; col++) expect(state.surfaces[posKey(at(col, 6))]?.kind, `col ${col}`).toBe("water");
      for (const id of [near, far]) expect(unit(state, id).conditions.some((c) => c.kind === "wet")).toBe(true);
    }
    expect(swept).toBeGreaterThan(0);
  });

  it("Whirlwind: those in the blast who fail to brace are thrown up, and come down Prone within 3 hexes of its middle, never where they were", () => {
    const seen = { thrown: 0, braced: 0 };
    const centre = at(9, 6);
    for (let seed = 1; seed <= 30; seed++) {
      let { state } = party();
      state.rng = seed;
      const foes = [centre, ...hexNeighbors(centre, state.map.grid).slice(0, 2)].map((p) => addDummy(state, p));
      const was = new Map(foes.map((id) => [id, unit(state, id).pos]));
      const events: ZoneEvent[] = [];
      state = must(state, { type: "use", by: "ann", unit: "ann", ability: "whirlwind", at: centre }, events);
      expect(state.encounter!.budgets.ann.ap).toBeLessThanOrEqual(AP_TURN - 2);
      for (const id of foes) {
        const struck = events.find((e) => (e.t === "hit" || e.t === "miss") && e.target === id && e.what === "whirlwind");
        expect(struck, `seed ${seed} ${id}`).toBeDefined();
        const braced = struck!.t === "miss" || (struck!.t === "hit" && !!struck!.dice?.weak);
        const u = unit(state, id);
        if (braced) {
          seen.braced++;
          expect(u.pos, `seed ${seed}`).toEqual(was.get(id));
          continue;
        }
        seen.thrown++;
        expect(sameHex(u.pos, was.get(id)!), `seed ${seed}`).toBe(false);
        expect(hexDistance(u.pos, centre)).toBeLessThanOrEqual(3);
        expect(events.some((e) => e.t === "shoved" && e.target === id && e.flung)).toBe(true);
        expect(events.some((e) => e.t === "fell" && e.id === id && e.levels === WHIRLWIND.levels)).toBe(true);
        expect(events.some((e) => e.t === "hit" && e.target === id && e.what === "fall")).toBe(true);
        if (!u.down) expect(has(state, id, "prone"), `seed ${seed}`).toBe(true);
      }
      // Nobody comes down on anyone else.
      const spots = state.units.filter((u) => !u.down).map((u) => posKey(u.pos));
      expect(new Set(spots).size).toBe(spots.length);
      expect(fails(nextTurn(state), { type: "use", by: "ann", unit: "ann", ability: "whirlwind", at: centre })).toMatch(/not ready/);
    }
    expect(seen.thrown).toBeGreaterThan(0);
    expect(seen.braced).toBeGreaterThan(0);
  });

  it("Whirlwind: one too big to move takes the blow, but stays put", () => {
    for (let seed = 1; seed <= 10; seed++) {
      let { state } = party();
      state.rng = seed;
      const big = addDummy(state, at(9, 6));
      unit(state, big).kind = "guardian";
      const was = unit(state, big).pos;
      const events: ZoneEvent[] = [];
      state = must(state, { type: "use", by: "ann", unit: "ann", ability: "whirlwind", at: at(9, 6) }, events);
      expect(unit(state, big).pos).toEqual(was);
      expect(events.some((e) => e.t === "fell" && e.id === big)).toBe(false);
    }
  });

  it("Whirlwind: its blow and its fall grow seven parts with Intelligence to three with Dexterity", () => {
    const by = (int: number, dex: number) => rangeAverage(damageRange({ stats: { ...STARTING_STATS.mage, int, dex }, level: 1 } as Unit, ABILITIES.whirlwind));
    expect(by(20, 0) - by(0, 0)).toBeCloseTo(by(0, 20 * (7 / 3)) - by(0, 0), 0);
    const { state } = party();
    Object.assign(unit(state, "ann").stats!, { int: 40, dex: 20 });
    // The fall: every level past the first hurts, FALL_DAMAGE each.
    expect(forceDamage(state, FALL_DAMAGE * 2, "ann", { int: 0.7, dex: 0.3 })).toBeCloseTo(FALL_DAMAGE * 2 * (1 + STAT_GROWTH * (0.7 * 40 + 0.3 * 20)));
  });

  const savesBy = (events: ZoneEvent[], label: string, id?: string) =>
    events.flatMap((e) => (e.t === "roll" && e.roll.kind === "save" && e.roll.label === label && (!id || e.roll.id === id) ? [e.roll] : []));

  it("Snowstorm: 7 hexes of snow for 3 turns, 3 AP, that every enemy in it saves against as it is cast, and the caster's side never", () => {
    let { state } = party(["snowstorm"]);
    // Round (4, 6): Ann and Bo both stand in it, and so does the enemy.
    const foe = addDummy(state, at(4, 7));
    const events: ZoneEvent[] = [];
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "snowstorm", at: at(4, 6) }, events);
    expect(state.weather).toHaveLength(1);
    expect(state.weather![0]).toMatchObject({ kind: "snow", rounds: WEATHER.snow.rounds });
    expect(state.weather![0].hexes).toHaveLength(7);
    expect(state.weather![0].dc).toBe(HERO_ROLLS.saveDc);
    expect(savesBy(events, "Snowstorm").map((r) => r.id)).toEqual([foe]);
    expect(events.some((e) => e.t === "hit" && e.what === "snowstorm" && e.target !== foe)).toBe(false);
    expect(state.encounter!.budgets.ann.ap).toBe(AP_TURN - 3);
    expect(tacticOf("snowstorm")).toMatchObject({ cost: 3, range: 5, radius: 1, cooldown: 4 });
    expect(ABILITIES.snowstorm.element).toBe("ice");
  });

  it("Snowstorm: bites once as an enemy's turn starts in it, and once a turn for walking in, and clears after 3 rounds", () => {
    let { state } = party(["snowstorm"]);
    const foe = addDummy(state, at(8, 6));
    unit(state, foe).hp = unit(state, foe).maxHp = 999;
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "snowstorm", at: at(8, 6) });
    const turn: ZoneEvent[] = [];
    state = nextTurn(state, turn);
    expect(savesBy(turn, "Snowstorm", foe)).toHaveLength(1);
    // Made part-way through a round, it lasts that many whole rounds after it (as Soothing Rain does).
    for (let round = 1; round <= WEATHER.snow.rounds; round++) {
      expect(state.weather, `round ${round}`).toHaveLength(1);
      state = nextTurn(state);
    }
    expect(state.weather).toHaveLength(0);
  });

  it("Sleet: 3 hexes up to 5 off, saved against, and the ground frozen over", () => {
    let { state } = party(["sleet"]);
    // Two of the clump's three hexes (a clump turns toward the caster: it is not the hex beside it on the far side).
    const clump = abilityArea(state, unit(state, "ann"), "sleet", at(8, 6));
    const foes = [clump[0], clump[1]].map((p) => addDummy(state, p));
    const events: ZoneEvent[] = [];
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "sleet", at: at(8, 6) }, events);
    const area = abilityArea(state, unit(state, "ann"), "sleet", at(8, 6));
    expect(area).toHaveLength(3);
    for (const p of area) expect(state.surfaces[posKey(p)]?.kind).toBe("ice");
    expect(events.some((e) => e.t === "roll" && e.roll.kind === "attack")).toBe(false);
    for (const id of foes) expect(savesBy(events, "Sleet", id)).toHaveLength(1);
    expect(tacticOf("sleet")).toMatchObject({ cost: 2, range: 5, cooldown: 3 });
    expect(ABILITIES.sleet.damage).toBe(6);
  });

  it("Sleet and Snowstorm: a failed save asks a second, against DC 1 (2 on a critical fail), and only failing that Freezes", () => {
    let seconds = 0;
    for (let seed = 1; seed <= 40; seed++) {
      let { state } = party(["sleet"]);
      state.rng = seed;
      const foes = [at(8, 6), at(9, 6), at(8, 7)].map((p) => addDummy(state, p));
      for (const id of foes) unit(state, id).hp = unit(state, id).maxHp = 999;
      const events: ZoneEvent[] = [];
      state = must(state, { type: "use", by: "ann", unit: "ann", ability: "sleet", at: at(8, 6) }, events);
      for (const id of foes) {
        const [first] = savesBy(events, "Sleet", id);
        const second = savesBy(events, "Resist Frozen", id);
        if (!first || first.ok) {
          expect(second).toHaveLength(0);
          expect(has(state, id, "frozen")).toBe(false);
          continue;
        }
        seconds++;
        expect(second).toHaveLength(1);
        expect(second[0].vs).toBe(first.kept === 1 ? 2 : 1);
        expect(has(state, id, "frozen")).toBe(!second[0].ok);
      }
    }
    expect(seconds).toBeGreaterThan(0);
  });

  it("Ice Armor: a shield of 5 or more on an ally up to 6 off, and advantage on their next save, spent on it", () => {
    let { state } = party(["ice_armor"]);
    state = must(state, { type: "use", by: "ann", unit: "ann", ability: "ice_armor", target: "bo" });
    const bo = unit(state, "bo");
    expect(shieldOf(bo)).toBeGreaterThanOrEqual(ICE_ARMOR.shield);
    expect(has(state, "bo", "resolute")).toBe(true);
    const ctx: Ctx = { state, rng: makeRng(1), events: [], effects: [] };
    const roll = saveRoll(ctx, bo, 10, "Test");
    expect(roll.adv).toBe(1);
    expect(roll.advWhy).toContain("Resolute");
    expect(has(state, "bo", "resolute")).toBe(false);
    expect(saveRoll(ctx, bo, 10, "Test").adv).toBe(0);
    expect(tacticOf("ice_armor")).toMatchObject({ cost: 2, range: 6, cooldown: 3 });
  });
});
