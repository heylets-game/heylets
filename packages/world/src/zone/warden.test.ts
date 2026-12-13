import { effectOf } from "./spec";
import { describe, expect, it } from "vitest";
import { GRID, at, fails, has, must, standEnemy as enemy, unit } from "../test/zoneBoard";
import { hexDistance, hexNeighbors, posKey, type HexPos } from "@heylets/core";
import { ABILITIES, WEAPONS } from "../content";
import { type Tile } from "../map";
import { makeRng } from "../rng";
import { checkCommon } from "./aim";
import { damage, type Ctx } from "./engine";
import { defenceOf, shieldOf } from "./unitstate";
import { sameHex, seesFor, stepCost } from "./geometry";
import { WATER_ROUNDS, ACTION_AP, AP_TURN, WEATHER, BULWARK, BONUS_AP, ENDURE, TACTICS } from "./kit";
import { landing, STAT_GROWTH } from "./rules";
import { damageRange, tacticFor } from "./abilityscale";
import { poolFor } from "../classabilities";
import type { ZoneEvent } from "./types";
import { board, hero, paint, provoke, use, nextTurn } from "./testkit";

describe("the Warden's wall", () => {
  const ALL = ["endure", "overwhelm", "stone_wall", "bulwark_strike", "taunt", "depth_charge", "stay_back", "low_tide", "momentum", "deflect"];
  /**
   * A Warden (ann) with a crewmate (bo, a Mage) in a fight with `foes` (dummies with HP to spare, unless `kind` says
   * otherwise). The two heroes share one turn, and it is theirs. `edit` changes the board first.
   */
  function party(foes: HexPos[] = [at(6, 6)], opts: { bo?: HexPos; kind?: string; edit?: (t: Tile) => void } = {}) {
    let state = board(opts.edit);
    state.aiOff = true;
    hero(state, "ann", "warden", at(5, 6)).abilities = ["sturdy_blow", ...ALL];
    hero(state, "bo", "mage", opts.bo ?? at(3, 8));
    const ids = foes.map((pos) => {
      const e = enemy(state, opts.kind ?? "dummy", pos);
      e.hp = e.maxHp = 500;
      return e.id;
    });
    state = provoke(state);
    const enc = state.encounter!;
    enc.order = ["ann", "bo", ...ids];
    Object.assign(enc.init, { ann: 20, bo: 19 }, Object.fromEntries(ids.map((id) => [id, 1])));
    while (!["ann", "bo"].every((id) => state.encounter!.acting.includes(id))) state = must(state, { type: "timeout" });
    return { state, foes: ids };
  }
  const rock = (...hexes: HexPos[]) => (t: Tile) => { if (hexes.some((p) => p.q === t.q && p.r === t.r)) t.biome = "rock"; };

  it("are all in the Warden's pool, and on none of its weapons", () => {
    expect(poolFor("warden").map((e) => e.id).sort()).toEqual([...ALL].sort());
    for (const w of ["foghorn_axe", "ships_anchor", "boarding_pike"]) expect(WEAPONS[w].abilities.some((a) => ALL.includes(a)), w).toBe(false);
  });

  it("Endure: a Bonus action, 2 turns to wait; a high shield on the Warden, and Guarded, the same in water or out", () => {
    let { state } = party();
    expect(ABILITIES.endure.name).toBe("Endure");
    // 5, and 1 more for every 4 of her Vitality.
    const own = ENDURE.shield + Math.floor(unit(state, "ann").stats!.vit / 4);
    expect(effectOf(tacticFor(unit(state, "ann"), "endure"), "shieldAllies")?.shield).toBe(own);
    state = must(state, use("endure"));
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
    expect(unit(state, "ann").cooldowns.endure).toBe(3);
    expect(shieldOf(unit(state, "ann"))).toBe(own);
    expect(has(state, "ann", "guarded")).toBe(true);
    expect(shieldOf(unit(state, "bo"))).toBe(0);
    ({ state } = party());
    state = paint(state, "water", [at(5, 6)]);
    state = must(state, use("endure"));
    expect(shieldOf(unit(state, "ann"))).toBe(own);
  });

  /** Overwhelm tried over seeds until its roll lands as `how` (true: a hit in full; false: nothing at all). */
  function overwhelmed(how: boolean | "weak" | "crit", foes: HexPos[], opts: Parameters<typeof party>[1] = {}) {
    const want = how === true ? "full" : how === false ? "none" : how;
    for (let seed = 1; seed < 400; seed++) {
      let { state, foes: ids } = party(foes, opts);
      state.rng = seed;
      const events: ZoneEvent[] = [];
      state = must(state, use("overwhelm", { target: ids[0] }), events);
      const roll = events.flatMap((e) => (e.t === "roll" && e.roll.label === "Overwhelm" ? [e.roll] : []))[0];
      if (roll && landing(roll) === want) return { state, ids, events };
    }
    throw new Error("it never went that way");
  }

  it("Overwhelm: a weak hit drives it 1 hex back, a critical 3", () => {
    const weak = overwhelmed("weak", [at(6, 6)]);
    expect(weak.events.some((e) => e.t === "miss" && e.what === "overwhelm")).toBe(false);
    expect(unit(weak.state, weak.ids[0]).pos).toEqual(at(7, 6));
    const crit = overwhelmed("crit", [at(6, 6)]);
    expect(unit(crit.state, crit.ids[0]).pos).toEqual(at(9, 6));
  });

  it("Overwhelm: a Bonus action, 2 turns to wait; won, the enemy beside you is driven 2 hexes straight back", () => {
    const { state, ids, events } = overwhelmed(true, [at(6, 6)]);
    // An attack against its Defence, that does no harm.
    const roll = events.flatMap((e) => (e.t === "roll" && e.roll.label === "Overwhelm" ? [e.roll] : []))[0];
    expect(roll).toMatchObject({ kind: "attack", id: "ann", target: ids[0] });
    expect(events.filter((e) => e.t === "hit" && e.target === ids[0])).toEqual([]);
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
    expect(unit(state, "ann").cooldowns.overwhelm).toBe(3);
    expect(unit(state, ids[0]).pos).toEqual(at(8, 6));
    expect(has(state, ids[0], "stunned")).toBe(false);
    // Lost, it stands its ground.
    const lost = overwhelmed(false, [at(6, 6)]);
    expect(unit(lost.state, lost.ids[0]).pos).toEqual(at(6, 6));
    // Only an enemy beside you.
    const { state: far, foes } = party([at(7, 6)]);
    expect(fails(far, use("overwhelm", { target: foes[0] }))).toMatch(/next to/);
  });

  it("Overwhelm: driven into rock, or a wall, it is Stunned and loses its next turn; onto a hex with room it shares it, and at a full one it just stops", () => {
    const flat = overwhelmed(true, [at(6, 6)], { edit: rock(at(7, 6)) });
    expect(unit(flat.state, flat.ids[0]).pos).toEqual(at(6, 6));
    expect(has(flat.state, flat.ids[0], "stunned")).toBe(true);
    const events: ZoneEvent[] = [];
    nextTurn(flat.state, events);
    expect(events.some((e) => e.t === "skip" && e.id === flat.ids[0])).toBe(true);
    // A hex, then the rock.
    const one = overwhelmed(true, [at(6, 6)], { edit: rock(at(8, 6)) });
    expect(unit(one.state, one.ids[0]).pos).toEqual(at(7, 6));
    expect(has(one.state, one.ids[0], "stunned")).toBe(true);
    // Onto another enemy's hex: there is room for two, so it is driven the whole way.
    const shared = overwhelmed(true, [at(6, 6), at(8, 6)]);
    expect(unit(shared.state, shared.ids[0]).pos).toEqual(at(8, 6));
    expect(has(shared.state, shared.ids[0], "stunned")).toBe(false);
    // Up against a hex that is full: no further, and no stun.
    const body = overwhelmed(true, [at(6, 6), at(8, 6), at(8, 6)]);
    expect(unit(body.state, body.ids[0]).pos).toEqual(at(7, 6));
    expect(has(body.state, body.ids[0], "stunned")).toBe(false);
  });

  // A wall of three laid hex by hex, each touching one before it.
  const WALL = [at(8, 6), at(8, 5), at(7, 7)];
  it("Stone Wall: an Action, 5 hexes, 3 turns to wait; a wall of the 3 hexes laid, that nobody walks through", () => {
    let { state, foes } = party([at(12, 6)]);
    state = must(state, use("stone_wall", { hexes: WALL }));
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - ACTION_AP });
    expect(unit(state, "ann").cooldowns.stone_wall).toBe(4);
    const wall = state.weather!.find((w) => w.kind === "wall")!;
    expect(wall.hexes).toEqual(WALL);
    for (const p of wall.hexes) {
      for (const u of [unit(state, "ann"), unit(state, foes[0])]) expect(stepCost(state, u, { q: p.q - 1, r: p.r }, p).cost).toBe(Infinity);
    }
    // Out of reach, and nowhere to raise it.
    expect(fails(state, use("stone_wall", { hexes: [at(11, 6)] }))).toMatch(/Out of range/);
    ({ state } = party([at(8, 6)]));
    expect(fails(state, use("stone_wall", { hexes: WALL }))).toMatch(/room/);
  });

  it("Stone Wall: one to three hexes, each touching one laid before it, none twice", () => {
    const { state } = party([at(12, 6)]);
    const raised = (hexes: HexPos[]) => must(state, use("stone_wall", { hexes })).weather!.find((w) => w.kind === "wall")!.hexes;
    expect(raised([at(8, 6)])).toEqual([at(8, 6)]);
    expect(raised([at(8, 6), at(8, 5)])).toEqual([at(8, 6), at(8, 5)]);
    // Touching the first, not the one just before it.
    expect(raised([at(8, 5), at(8, 6), at(7, 6)])).toHaveLength(3);
    expect(fails(state, use("stone_wall", { hexes: [at(8, 6), at(8, 4)] }))).toMatch(/touch/);
    expect(fails(state, use("stone_wall", { hexes: [at(8, 6), at(8, 6)] }))).toMatch(/already/);
    expect(fails(state, use("stone_wall", { hexes: [...WALL, at(9, 6)] }))).toMatch(/Only 3/);
    expect(fails(state, use("stone_wall", {}))).toMatch(/Pick a hex/);
    // Every one in reach, not only the first.
    expect(fails(state, use("stone_wall", { hexes: [at(10, 6), at(11, 6)] }))).toMatch(/Out of range/);
  });

  it("Stone Wall: the Warden's side sees over it and is steadier beside it; the enemy sees nothing through it and is no steadier", () => {
    let { state, foes } = party([at(10, 6)], { bo: at(7, 6) });
    const before = { bo: defenceOf(unit(state, "bo"), state), foe: defenceOf(unit(state, foes[0]), state) };
    state = must(state, use("stone_wall", { hexes: WALL }));
    expect(defenceOf(unit(state, "bo"), state)).toBe(before.bo + 1);
    // Walk the dummy up to the far side of it: no steadier there.
    unit(state, foes[0]).pos = at(9, 6);
    expect(defenceOf(unit(state, foes[0]), state)).toBe(before.foe);
    expect(seesFor(state, "hero", at(5, 6), at(11, 6))).toBe(true);
    expect(seesFor(state, "enemy", at(11, 6), at(5, 6))).toBe(false);
  });

  it("Stone Wall: the wall comes down after its rounds", () => {
    let { state } = party([at(12, 6)]);
    state = must(state, use("stone_wall", { hexes: WALL }));
    // The round it goes up in, and 3 more.
    for (let i = 0; i < 4; i++) {
      expect(state.weather!.some((w) => w.kind === "wall")).toBe(true);
      state = nextTurn(state);
    }
    expect(state.weather!.some((w) => w.kind === "wall")).toBe(false);
  });

  it("an enemy shooter cannot see a hero behind the wall to shoot", () => {
    // An archer in a hollow it cannot climb out of (it may shoot, but not go round), the Mage far out of its range.
    const pit = (t: Tile) => { if (hexDistance(t, at(11, 6)) === 1) t.elev = 2; };
    const shotAtAnn = (wall: boolean) => {
      let { state, foes } = party([at(11, 6)], { kind: "archer", bo: at(0, 11), edit: pit });
      if (wall) state = must(state, use("stone_wall", { hexes: [at(7, 6), at(7, 5), at(6, 7)] }));
      state.aiOff = false;
      const events: ZoneEvent[] = [];
      nextTurn(state, events);
      return events.some((e) => e.t === "roll" && e.roll.id === foes[0] && e.roll.target === "ann");
    };
    expect(shotAtAnn(false)).toBe(true);
    expect(shotAtAnn(true)).toBe(false);
  });

  /** How each foe's save against `what` went, from the rolls told: "crit" (a natural 1), "full" (failed), "weak" (made) or "none" (a natural 20). */
  const savedHow = (events: ZoneEvent[], id: string) => {
    const roll = events.find((e) => e.t === "roll" && e.roll.kind === "save" && e.roll.id === id)!;
    expect(roll, id).toBeDefined();
    const r = (roll as Extract<ZoneEvent, { t: "roll" }>).roll;
    return r.ok ? (r.kept === 20 ? "none" : "weak") : r.kept === 1 ? "crit" : "full";
  };

  it("Stay Back!: 3 AP, 3 turns to wait; two rows of arc in front, each foe pushed 1 on a save, 2 on a fail, 3 on a natural 1, none on a natural 20", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      // One foe beside her, one in the row behind it, one behind her that the shove does not reach.
      let { state, foes } = party([at(6, 6), at(7, 6), at(4, 6)]);
      state.rng = seed;
      const was = foes.map((id) => hexDistance(unit(state, id).pos, at(5, 6)));
      const events: ZoneEvent[] = [];
      // (What was saved from her last turn is on top of the turn's AP, which is more here than in the other tests.)
      const had = state.encounter!.budgets.ann.ap;
      state = must(state, use("stay_back", { at: at(6, 6) }), events);
      expect(state.encounter!.budgets.ann.ap).toBe(had - 3);
      expect(unit(state, "ann").cooldowns.stay_back).toBe(3);
      // The far one goes first, and a hex has room for two, so each goes the whole way.
      for (const [i, id] of foes.slice(0, 2).entries()) {
        const how = savedHow(events, id);
        seen.add(how);
        const by = { none: 0, weak: 1, full: 2, crit: 3 }[how];
        expect(hexDistance(unit(state, id).pos, at(5, 6)), `seed ${seed} ${id} ${how}`).toBe(was[i] + by);
      }
      expect(events.some((e) => e.t === "roll" && e.roll.id === foes[2])).toBe(false);
      expect(unit(state, foes[2]).pos).toEqual(at(4, 6));
      // No harm done.
      expect(events.some((e) => e.t === "hit" && e.what === "stay_back")).toBe(false);
    }
    expect(seen.has("weak") && seen.has("full")).toBe(true);
  });

  it("Low Tide: 2 AP, 3 turns to wait; foes within 2 save against a little damage, those that fail dragged up to 2 toward her; water round her for 3 rounds", () => {
    const seen = { pulled: 0, braced: 0 };
    for (let seed = 1; seed <= 30; seed++) {
      let { state, foes } = party([at(7, 6), at(8, 6)]);
      state.rng = seed;
      const events: ZoneEvent[] = [];
      state = must(state, use("low_tide"), events);
      expect(state.encounter!.budgets.ann.ap).toBe(AP_TURN - 2);
      expect(unit(state, "ann").cooldowns.low_tide).toBe(3);
      const struck = events.find((e) => (e.t === "hit" || e.t === "miss") && e.target === foes[0] && e.what === "low_tide");
      expect(struck, `seed ${seed}`).toBeDefined();
      const braced = struck!.t === "miss" || (struck!.t === "hit" && !!struck!.dice?.weak);
      if (braced) {
        seen.braced++;
        expect(unit(state, foes[0]).pos).toEqual(at(7, 6));
      } else {
        seen.pulled++;
        expect(hexDistance(unit(state, foes[0]).pos, at(5, 6)), `seed ${seed}`).toBe(1);
      }
      // Out of its reach, 3 off: untouched.
      expect(events.some((e) => (e.t === "hit" || e.t === "miss") && e.target === foes[1])).toBe(false);
      // Water on her hex and every hex beside her, and no further.
      for (const p of [at(5, 6), ...hexNeighbors(at(5, 6), GRID)]) expect(state.surfaces[posKey(p)], `${p.q},${p.r}`).toMatchObject({ kind: "water", rounds: WATER_ROUNDS });
      expect(state.surfaces[posKey(at(7, 6))]?.kind).not.toBe("water");
    }
    expect(seen.pulled).toBeGreaterThan(0);
    expect(seen.braced).toBeGreaterThan(0);
  });

  it("everything that leaves water leaves it for the same 3 rounds", () => {
    expect(WATER_ROUNDS).toBe(3);
    expect(WEATHER.rain.water).toBe(WATER_ROUNDS);
    for (const id of ["waterbolt", "tidal_wave", "sea_slash"]) expect(TACTICS[id].effects!.find((e) => e.kind === "ground")).toMatchObject({ surface: "water", rounds: WATER_ROUNDS });
  });

  it("nobody leaps over the wall, from either side, nor through where two of its hexes meet", () => {
    let { state } = party([at(12, 6)]);
    state = must(state, use("stone_wall", { hexes: WALL }));
    const wall = state.weather!.find((w) => w.kind === "wall")!;
    unit(state, "ann").pos = at(7, 6);
    expect(fails(state, { type: "common", by: "ann", unit: "ann", what: "jump", at: at(9, 6) })).toMatch(/in the way/);
    // Across every hex of it, and across each joint, from a hex two off on either side.
    const foe = unit(state, "bo");
    for (const p of wall.hexes) {
      for (const d of [{ q: 1, r: 0 }, { q: 0, r: 1 }, { q: 1, r: -1 }]) {
        const near = { q: p.q - d.q, r: p.r - d.r };
        const far = { q: p.q + d.q, r: p.r + d.r };
        if (wall.hexes.some((h) => sameHex(h, near) || sameHex(h, far))) continue;
        foe.pos = near;
        expect(checkCommon(state, foe, "jump", { at: far }, null), `${near.q},${near.r} to ${far.q},${far.r}`).toMatch(/in the way/);
      }
    }
    // With the wall down, the same leap is made.
    state.weather = [];
    expect(checkCommon(state, unit(state, "ann"), "jump", { at: at(9, 6) }, state.encounter!.budgets.ann)).toBeNull();
  });

  it("Depth Charge: an Action, 5 hexes, 1 turn to wait; a mine on an empty hex that nobody walks onto, leaps over or sees through", () => {
    let { state, foes } = party([at(12, 6)]);
    state = must(state, use("depth_charge", { at: at(8, 6) }));
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - ACTION_AP });
    expect(unit(state, "ann").cooldowns.depth_charge).toBe(2);
    const mine = state.weather!.find((w) => w.kind === "mine")!;
    expect(mine.hexes).toEqual([at(8, 6)]);
    for (const u of [unit(state, "ann"), unit(state, foes[0])]) expect(stepCost(state, u, at(7, 6), at(8, 6)).cost).toBe(Infinity);
    expect(seesFor(state, "hero", at(5, 6), at(11, 6))).toBe(false);
    expect(seesFor(state, "enemy", at(11, 6), at(5, 6))).toBe(false);
    unit(state, "ann").pos = at(7, 6);
    expect(fails(state, { type: "common", by: "ann", unit: "ann", what: "jump", at: at(9, 6) })).toMatch(/in the way/);
    // Out of reach, and not on anyone.
    ({ state } = party([at(8, 6)]));
    expect(fails(state, use("depth_charge", { at: at(11, 6) }))).toMatch(/Out of range/);
    expect(fails(state, use("depth_charge", { at: at(8, 6) }))).toMatch(/room/);
  });

  it("Depth Charge: two out at once, a third in place of the oldest; they outlast their rounds, and go when the fight does", () => {
    let { state } = party([at(12, 6)]);
    const lay = (p: HexPos) => {
      unit(state, "ann").cooldowns = {};
      state = must(state, use("depth_charge", { at: p }));
      state = nextTurn(state);
    };
    lay(at(8, 6));
    lay(at(8, 4));
    lay(at(8, 8));
    const mines = () => state.weather!.filter((w) => w.kind === "mine").map((w) => w.hexes[0]);
    expect(mines()).toEqual([at(8, 4), at(8, 8)]);
    for (let i = 0; i < 6; i++) state = nextTurn(state);
    expect(mines()).toHaveLength(2);
    // The fight is won: they are gone with it.
    for (const u of state.units) if (u.side === "enemy") u.hp = 1;
    const ctx: Ctx = { state, rng: makeRng(1), events: [], effects: [] };
    for (const u of state.units.filter((x) => x.side === "enemy")) damage(ctx, u, 5, { actor: "ann", what: "bash" });
    state = must(state, { type: "end_turn", by: "ann", unit: "ann" });
    expect(state.encounter).toBeNull();
    expect(mines()).toEqual([]);
  });

  it("Depth Charge: driven into it, an enemy sets it off, and every enemy beside it saves against it; heroes beside it are spared", () => {
    for (let seed = 1; seed < 400; seed++) {
      let { state, foes } = party([at(6, 6), at(8, 5)], { bo: at(8, 7) });
      state = must(state, use("depth_charge", { at: at(8, 6) }));
      state.rng = seed;
      const events: ZoneEvent[] = [];
      const bo = unit(state, "bo").hp;
      state = must(state, use("overwhelm", { target: foes[0] }), events);
      const roll = events.flatMap((e) => (e.t === "roll" && e.roll.label === "Overwhelm" ? [e.roll] : []))[0];
      if (!roll || landing(roll) !== "full") continue;
      expect(events.some((e) => e.t === "detonated" && e.what === "depth_charge")).toBe(true);
      expect(state.weather!.some((w) => w.kind === "mine")).toBe(false);
      // Stopped beside it, and stunned against it as against any wall.
      expect(unit(state, foes[0]).pos).toEqual(at(7, 6));
      const saved = events.flatMap((e) => (e.t === "roll" && e.roll.label === "Depth Charge" ? [e.roll.id] : []));
      expect(saved.sort()).toEqual([...foes].sort());
      expect(unit(state, "bo").hp).toBe(bo);
      return;
    }
    throw new Error("Overwhelm never landed");
  });

  it("Bulwark Strike: an Action, 2 turns to wait; shields first, on top of what is there, then hits harder for the shield, up to its highest roll", () => {
    // The shield it gives first: 5% more for each point of her Vitality.
    const own = effectOf(tacticFor(unit(party().state, "ann"), "bulwark_strike"), "brace")!.shield;
    expect(own).toBe(Math.floor(BULWARK.shield * (1 + STAT_GROWTH * unit(party().state, "ann").stats!.vit) + 1e-9));
    const blow = (shield: number) => {
      for (let seed = 1; seed < 60; seed++) {
        let { state, foes } = party();
        state.rng = seed;
        if (shield > 0) unit(state, "ann").conditions.push({ kind: "bolstered", rounds: 2, amount: shield });
        const events: ZoneEvent[] = [];
        state = must(state, use("bulwark_strike", { target: foes[0] }), events);
        expect(unit(state, "ann").cooldowns.bulwark_strike).toBe(3);
        expect(shieldOf(unit(state, "ann"))).toBe(shield + own);
        const hit = events.find((e) => e.t === "hit" && e.what === "bulwark_strike");
        // A full hit: a weak one or a critical remakes what it adds.
        if (hit?.t === "hit" && !hit.crit && !hit.dice?.weak) return { seed, amount: hit.amount, dice: hit.dice! };
      }
      throw new Error("never landed");
    };
    const bare = blow(0);
    // A shield small enough that what it adds stays under the cap.
    const braced = blow(10);
    const walled = blow(1000);
    expect(braced.seed).toBe(bare.seed);
    expect(walled.seed).toBe(bare.seed);
    // Half the shield carried (the shield it gives first included), but never more than the most the blow could
    // roll without it (BULWARK.upTo): a shield far too big adds just that.
    const { max } = damageRange(unit(party().state, "ann"), ABILITIES.bulwark_strike);
    const plus = bare.dice.plus - Math.floor(own * BULWARK.perShield);
    expect(walled.dice.plus - plus).toBe(max + plus);
    expect(braced.amount - bare.amount).toBe(Math.floor((10 + own) * BULWARK.perShield) - Math.floor(own * BULWARK.perShield));
  });

  it("Taunt: 2 AP, 3 turns to wait; every enemy within 2 hexes of the Warden is Taunted by them for 2 of its turns", () => {
    let { state, foes } = party([at(6, 6), at(7, 6), at(8, 6)]);
    // Whatever AP she has banked from turns that passed before this one, Taunt takes 2 of it.
    const ap = state.encounter!.budgets.ann.ap;
    state = must(state, use("taunt"));
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: ap - ACTION_AP });
    expect(unit(state, "ann").cooldowns.taunt).toBe(4);
    for (const id of foes.slice(0, 2)) expect(unit(state, id).conditions.find((c) => c.kind === "taunted")).toMatchObject({ rounds: 2, by: "ann" });
    expect(has(state, foes[2], "taunted")).toBe(false);
    state = nextTurn(state);
    expect(has(state, foes[0], "taunted")).toBe(true);
    state = nextTurn(state);
    expect(has(state, foes[0], "taunted")).toBe(false);
    ({ state } = party([at(8, 6)]));
    expect(fails(state, use("taunt"))).toMatch(/within 2 hexes/);
  });

  it("Taunt: a Taunted enemy with the Warden out of reach hits nobody else, and comes at the Warden instead", () => {
    for (let seed = 1; seed < 8; seed++) {
      // The bandit stands beside the Mage, out of reach of the Warden this turn even with a jump.
      let { state, foes } = party([at(16, 6)], { kind: "bandit", bo: at(17, 6) });
      state.rng = seed;
      const bandit = unit(state, foes[0]);
      bandit.conditions.push({ kind: "taunted", rounds: 2, by: "ann" });
      const before = hexDistance(bandit.pos, unit(state, "ann").pos);
      state.aiOff = false;
      const events: ZoneEvent[] = [];
      state = nextTurn(state, events);
      expect(events.filter((e) => e.t === "roll" && e.roll.kind === "attack" && e.roll.id === foes[0]).map((e) => e.t === "roll" && e.roll.target), `seed ${seed}`).toEqual([]);
      expect(hexDistance(unit(state, foes[0]).pos, unit(state, "ann").pos), `seed ${seed}`).toBeLessThan(before);
    }
  });

  it("Taunt: a Taunted enemy goes for the Warden over a softer target it would rather hit, and for anyone else only once the Warden is Unseen", () => {
    const swings = (hide: boolean) => {
      const targets = new Set<string>();
      for (let seed = 1; seed < 12; seed++) {
        // The bandit stands between the Warden and the Mage, beside both.
        let { state, foes } = party([at(6, 6)], { kind: "bandit", bo: at(7, 6) });
        state.rng = seed;
        state = must(state, use("taunt"));
        if (hide) unit(state, "ann").conditions.push({ kind: "unseen", rounds: 3 });
        state.aiOff = false;
        const events: ZoneEvent[] = [];
        nextTurn(state, events);
        for (const e of events) if (e.t === "roll" && e.roll.kind === "attack" && e.roll.id === foes[0]) targets.add(e.roll.target!);
      }
      return targets;
    };
    expect(swings(false)).toEqual(new Set(["ann"]));
    // The Warden Unseen: there is nobody to go for but the Mage.
    expect(swings(true)).toEqual(new Set(["bo"]));
  });
});
