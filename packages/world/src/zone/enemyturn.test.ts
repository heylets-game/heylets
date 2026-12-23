import { describe, expect, it } from "vitest";
import { at, has, must, standEnemy as enemy, unit } from "../test/zoneBoard";
import { STARTING_STATS, hexDistance, posKey, type HexPos } from "@heylets/core";
import { ENEMY_ABILITIES } from "./enemyabilities";
import { ENEMIES, REELING_AP } from "../content";
import { moveLeft, walkAp } from "./movement";
import { walk } from "./combat";
import { zoneOptions } from "./gen";
import { adjacent, pathIn, tolledReach, zoneReach } from "./geometry";
import { ACTION_AP, AP_TURN } from "./kit";
import { ENEMY_MOVE_AP, enemyDefence, enemyHp, enemySave, ENEMY_TIER_GROWTH, enemyMove, enemyStrikes, retortDamage } from "./enemystats";
import { d20, rangeAverage, heroMove } from "./rules";
import { createZone, loadZone } from "./zone";
import type { ZoneEvent } from "./types";
import { board, hero, paint, provoke, duel, use, nextTurn } from "./testkit";

// ---------- the enemy ----------

describe("enemy strength", () => {
  it("grows in a straight line with its tier, as gear does: the same added every tier, its share of the tier-1 number", () => {
    const hp = [1, 2, 3, 10, 20].map((t) => enemyHp("ogre", t));
    const step = ENEMIES.ogre.hp * ENEMY_TIER_GROWTH.hp;
    expect(Math.abs(hp[1] - (ENEMIES.ogre.hp + step))).toBeLessThanOrEqual(0.5);
    expect(Math.abs(hp[3] - (ENEMIES.ogre.hp + 9 * step))).toBeLessThanOrEqual(0.5);
    expect(Math.abs(hp[4] - (ENEMIES.ogre.hp + 19 * step))).toBeLessThanOrEqual(0.5);
    // Damage the same way: a straight line at the ability's rate, a strong blow stronger than a weak one at every tier.
    const avg = (kind: string, t: number) => rangeAverage(enemyStrikes(kind, t)[0].dice);
    expect(avg("ogre", 20) - avg("ogre", 10)).toBeCloseTo(avg("ogre", 10) - avg("ogre", 0), -1);
    for (const t of [0, 1, 5, 20]) expect(avg("ogre", t)).toBeGreaterThan(avg("wolf", t));
  });

  it("goes down to tier 0, weaker than tier 1 in everything that grows, and never below that", () => {
    expect(enemyHp("bandit", 0)).toBeLessThan(enemyHp("bandit", 1));
    expect(enemyHp("bandit", 0)).toBeGreaterThanOrEqual(1);
    expect(enemyHp("bandit", -3)).toBe(enemyHp("bandit", 0));
    expect(rangeAverage(enemyStrikes("bandit", 0)[0].dice)).toBeLessThan(rangeAverage(enemyStrikes("bandit", 1)[0].dice));
    // A spiderling, the weakest there is, still stands with a hit point at tier 0.
    expect(enemyHp("spiderling", 0)).toBeGreaterThanOrEqual(1);
    const state = createZone("T0", "tier-zero", zoneOptions({ groups: 1, kinds: ["bandit"], party: 1, tier: 0 }));
    const bandits = state.units.filter((u) => u.side === "enemy");
    expect(bandits.length).toBeGreaterThan(0);
    for (const b of bandits) expect(b).toMatchObject({ tier: 0, maxHp: enemyHp("bandit", 0) });
  });

  it("brings a zone saved before tiers up to date: its level is its tier, its tier its rings, an enemy's level its tier", () => {
    const state = createZone("OLD", "old-save", zoneOptions({ groups: 1, kinds: ["wolf"], party: 1, tier: 3, rings: 2 }));
    const old = JSON.parse(JSON.stringify(state)) as typeof state & { options: Record<string, unknown> };
    old.options = { ...old.options, level: 3, tier: 2 };
    delete old.options.rings;
    for (const u of old.units) if (u.side === "enemy") Object.assign(u, { level: 3, tier: undefined });
    old.loot = [{ id: "b1", kind: "body", name: "Wolf", pos: at(1, 1), unit: "wolf", loot: {}, ...({ level: 3 } as object) }];
    const loaded = loadZone(old);
    expect(loaded.options).toMatchObject({ tier: 3, rings: 2 });
    expect(loaded.options).not.toHaveProperty("level");
    for (const u of loaded.units.filter((x) => x.side === "enemy")) expect(u).toMatchObject({ tier: 3, level: 0 });
    expect(loaded.loot?.[0]).toMatchObject({ tier: 3 });
    expect(loaded.loot?.[0]).not.toHaveProperty("level");
  });

  it("rises with tier, and each band has as many as its leader would bring", () => {
    expect(enemyHp("wolf", 1)).toBe(ENEMIES.wolf.hp);
    expect(enemyHp("wolf", 4)).toBeGreaterThan(enemyHp("wolf", 1));
    // What goes on a d20, or is rolled against, never does.
    expect(enemyStrikes("wolf", 50)[0].potency).toBe(enemyStrikes("wolf", 1)[0].potency);
    expect(enemyDefence("wolf")).toBe(ENEMIES.wolf.defence);
    expect(enemySave("wolf")).toBe(ENEMIES.wolf.save);
    // A band is as many as the party (one more, for a party of three or four): never fewer than two.
    const bands = (party: number) => {
      const zone = createZone("T", "bands", zoneOptions({ groups: 2, kinds: ["wolf"], party }));
      return Object.keys(zone.groups).map((g) => zone.units.filter((u) => u.group === g).length);
    };
    expect(bands(1)).toEqual([2, 2]);
    expect(bands(2)).toEqual([2, 2]);
    expect(bands(4)).toEqual([5, 5]);
    // A zone made when there was a threat setting is made the same, whatever it said.
    expect(zoneOptions({ threat: 1 })).toEqual(zoneOptions({}));
  });
});

describe("the enemy's turn", () => {
  it("goes about as far on an AP as an ordinary hero does, and the quick a step further: never more than 3", () => {
    // What each of them covers for 1 AP on open ground. An ordinary hero covers 2 (rules.ts heroMove).
    const strides: Record<string, number> = {
      dummy: 0, squid: 0, kraken: 0, kraken_arm: 0,
      bandit: 2, skeleton: 2, cultist: 2, brute: 2, bear: 2, ogre: 2, troll: 2, slime: 2, snow_bear: 2, wraith: 2, witch: 2, archer: 2,
      cutthroat: 2, gunner: 2, acolyte: 2, fanatic: 2, dark_knight: 2,
      wolf: 3, frost_wolf: 3, ember_hound: 3, spider: 3, spiderling: 3, shade: 3, bat: 3, sea_imp: 3,
      pack_leader: 3, great_bear: 2, guardian: 2, haunt: 2, broodmother: 2, scarred_wolf: 3, giant_wolverine: 2,
      huntsman_spider: 3, spitting_spider: 3, giant_tarantula: 2,
      shambler: 2, orbweaver: 2, grave_hulk: 2, specter: 3, skeleton_archer: 2, hag: 2,
    };
    // A new enemy needs a line in the table above: say which are missing (or gone) rather than diffing two lists.
    const missing = Object.keys(ENEMIES).filter((k) => !(k in strides));
    expect(missing, `add a stride for: ${missing.join(", ")}`).toEqual([]);
    expect(Object.keys(strides).filter((k) => !(k in ENEMIES)), "strides for enemies that no longer exist").toEqual([]);
    for (const kind of Object.keys(ENEMIES)) expect(enemyMove(kind), kind).toBe(strides[kind]);
    expect(heroMove({ ...STARTING_STATS.paladin, agi: 5 })).toBe(2);
    expect(Math.max(...Object.keys(ENEMIES).map((kind) => enemyMove(kind)))).toBe(3);
    // What a map's modifiers add comes on top.
    expect(enemyMove("bandit", 1)).toBe(3);
    expect(enemyMove("bat", 1)).toBe(4);
    expect(ENEMY_MOVE_AP).toBe(2);
  });

  it("gets up off the ground before it walks or strikes, and says so", () => {
    const { state: start, foe } = duel("bandit", "paladin", at(5, 6), at(9, 6));
    let state = start;
    Object.assign(unit(state, "ann"), { hp: 900, maxHp: 900 });
    state.aiOff = false;
    unit(state, foe).conditions = [{ kind: "prone", rounds: 3 }];
    const events: ZoneEvent[] = [];
    state = nextTurn(state, events);
    const mine = events.filter((e) => "id" in e && e.id === foe);
    // Its turn begins, and the first thing it does is get up.
    expect(mine.slice(0, 2)).toEqual([expect.objectContaining({ t: "began", id: foe }), { t: "stood", id: foe }]);
    expect(mine.some((e) => e.t === "moved" || e.t === "used")).toBe(true);
    expect(unit(state, foe).conditions.some((c) => c.kind === "prone")).toBe(false);
  });

  it("starts a Reeling unit's next turn with 2 less AP, says so, and it runs down with the turn", () => {
    const apNext = (reeling: boolean) => {
      let { state } = duel("dummy", "paladin", at(5, 6), at(9, 6));
      // Two turns of it, this one (ending now) and the next.
      if (reeling) unit(state, "ann").conditions.push({ kind: "reeling", rounds: 2 });
      const events: ZoneEvent[] = [];
      state = nextTurn(state, events);
      // Its last turn: it goes as this turn ends, as any condition does.
      expect(unit(state, "ann").conditions.find((c) => c.kind === "reeling")?.rounds ?? 0).toBe(reeling ? 1 : 0);
      expect(events.filter((e) => e.t === "reeled")).toEqual(reeling ? [{ t: "reeled", id: "ann", ap: REELING_AP }] : []);
      return state.encounter!.budgets.ann.ap;
    };
    expect(apNext(true)).toBe(apNext(false) - REELING_AP);
  });

  it("takes as much AP as its number says, when what left it Reeling says", () => {
    const apNext = (amount?: number) => {
      let { state } = duel("dummy", "paladin", at(5, 6), at(9, 6));
      if (amount !== undefined) unit(state, "ann").conditions.push({ kind: "reeling", rounds: 2, amount });
      const events: ZoneEvent[] = [];
      state = nextTurn(state, events);
      if (amount !== undefined) expect(events.filter((e) => e.t === "reeled")).toEqual([{ t: "reeled", id: "ann", ap: amount }]);
      return state.encounter!.budgets.ann.ap;
    };
    expect(apNext(1)).toBe(apNext() - 1);
    expect(apNext(3)).toBe(apNext() - 3);
  });

  it("runs when nothing is in reach, but puts no more than two of its AP into the ground in a turn, and keeps the rest", () => {
    let state = board();
    Object.assign(hero(state, "ann", "paladin", at(1, 6)), { hp: 900, maxHp: 900 });
    const bear = enemy(state, "bear", at(13, 6));
    const events: ZoneEvent[] = [];
    state = provoke(state, "ann", events);
    const stepsOf = (told: ZoneEvent[]) => told.filter((e): e is Extract<ZoneEvent, { t: "moved" }> => e.t === "moved" && e.id === bear.id).flatMap((e) => e.path).length;
    for (let i = 0; i < 3 && stepsOf(events) === 0; i++) state = must(state, { type: "timeout" }, events);
    // A bear covers 2 for each AP, and two AP are all it walks with: 4 hexes of open ground, straight at her.
    expect(enemyMove("bear") * ENEMY_MOVE_AP).toBe(4);
    expect(stepsOf(events)).toBe(4);
    expect(hexDistance(unit(state, bear.id).pos, at(1, 6))).toBe(12 - 4);
    // The two it did not spend are kept for its next turn.
    expect(state.encounter!.banked?.[bear.id]).toBe(AP_TURN - ENEMY_MOVE_AP);
    // It comes on at that pace, with all the AP it has saved, and in the turn it gets to her it strikes as well.
    const turns: ZoneEvent[][] = [];
    for (let i = 0; i < 6 && !turns.some((told) => told.some((e) => e.t === "used" && e.id === bear.id)); i++) {
      const told: ZoneEvent[] = [];
      state = must(state, { type: "timeout" }, told);
      turns.push(told);
    }
    expect(turns.length).toBe(2);
    for (const told of turns) expect(stepsOf(told)).toBeLessThanOrEqual(4);
    const last = turns[turns.length - 1];
    expect(stepsOf(last)).toBeGreaterThan(0);
    expect(last.filter((e) => e.t === "used" && e.id === bear.id && !!ENEMY_ABILITIES[e.what]).length).toBeGreaterThanOrEqual(1);
    expect(adjacent(unit(state, bear.id).pos, unit(state, "ann").pos)).toBe(true);
  });

  it("is held to two AP of movement, which a hero is not; what lengthens its stride (Hasted) still does", () => {
    const run = (hasted: boolean) => {
      let state = board();
      Object.assign(hero(state, "ann", "paladin", at(1, 6)), { hp: 900, maxHp: 900 });
      // Bite only: a Lunge would spring the last of the way, and stop its walk short.
      const wolf = enemy(state, "wolf", at(15, 6), "g1", { abilities: ["wolf_bite"] });
      if (hasted) wolf.conditions.push({ kind: "hasted", rounds: 9 });
      const events: ZoneEvent[] = [];
      state = provoke(state, "ann", events);
      const steps = () => events.filter((e): e is Extract<ZoneEvent, { t: "moved" }> => e.t === "moved" && e.id === wolf.id).flatMap((e) => e.path).length;
      for (let i = 0; i < 3 && steps() === 0; i++) state = must(state, { type: "timeout" }, events);
      return { state, steps: steps() };
    };
    // A wolf covers 3 for each AP: 6 hexes in its turn, and twice that Hasted, the same two AP spent.
    expect(run(false).steps).toBe(ENEMY_MOVE_AP * enemyMove("wolf"));
    expect(run(true).steps).toBe(ENEMY_MOVE_AP * enemyMove("wolf") * 2);
    // A hero's budget has no such limit: all four of her AP can go on walking.
    const { state } = run(false);
    expect(state.encounter!.acting).toEqual(["ann"]);
    expect(state.encounter!.budgets.ann.walk).toBeUndefined();
    expect(moveLeft(state.encounter!.budgets.ann)).toBe(AP_TURN * heroMove(unit(state, "ann").stats!));
    // An enemy's says how many it may still walk with, and movement is reckoned by it.
    expect(moveLeft({ ap: 4, move: 0, stride: 3, disengaged: false, walk: ENEMY_MOVE_AP })).toBe(6);
    expect(moveLeft({ ap: 6, move: 1, stride: 3, disengaged: false, walk: 1 })).toBe(4);
    expect(moveLeft({ ap: 1, move: 0, stride: 3, disengaged: false, walk: 2 })).toBe(3);
    expect(walkAp({ ap: 4, move: 0, stride: 3, disengaged: false, walk: 2 }, ACTION_AP)).toBe(2);
    expect(walkAp({ ap: 3, move: 0, stride: 3, disengaged: false, walk: 2 }, ACTION_AP)).toBe(1);
    expect(walkAp({ ap: 1, move: 0, stride: 3, disengaged: false }, ACTION_AP)).toBe(0);
  });

  it("closes on a hero and attacks", () => {
    let state = board();
    hero(state, "ann", "paladin", at(4, 6));
    const wolf = enemy(state, "wolf", at(9, 6));
    const events: ZoneEvent[] = [];
    state = provoke(must(state, { type: "move", by: "ann", unit: "ann", to: at(5, 6) }), "ann", events);
    for (let i = 0; i < 4 && !events.some((e) => e.t === "used" && e.id === wolf.id); i++) state = must(state, { type: "timeout" }, events);
    expect(events.some((e) => e.t === "used" && e.id === wolf.id)).toBe(true);
    expect(adjacent(unit(state, wolf.id).pos, unit(state, "ann").pos)).toBe(true);
  });

  it("walks round fire or poison when there is a clean way", () => {
    for (const kind of ["fire", "poison"] as const) {
      let state = board();
      hero(state, "ann", "paladin", at(4, 6));
      const wolf = enemy(state, "wolf", at(9, 6));
      // A puddle right on the straight line between them, with open ground either side.
      state = paint(state, kind, [at(7, 6), at(6, 6)]);
      const events: ZoneEvent[] = [];
      state = provoke(must(state, { type: "move", by: "ann", unit: "ann", to: at(5, 6) }), "ann", events);
      for (let i = 0; i < 3 && !events.some((e) => e.t === "moved" && e.id === wolf.id); i++) state = must(state, { type: "timeout" }, events);
      const walked = events.filter((e): e is Extract<ZoneEvent, { t: "moved" }> => e.t === "moved" && e.id === wolf.id).flatMap((e) => e.path);
      expect(walked.length, kind).toBeGreaterThan(0);
      expect(walked.some((p) => state.surfaces[posKey(p)]), kind).toBe(false);
      expect(events.some((e) => e.t === "tick" && e.target === wolf.id), kind).toBe(false);
    }
  });

  /** Fire right across the board between Ann and a wolf, three deep but for one row well off the straight line, where it is one deep. */
  const wallOfFire = (wolfAt: number, from: number) => {
    let state = board();
    Object.assign(hero(state, "ann", "paladin", at(4, 6)), { hp: 900, maxHp: 900 });
    // Bite only: a Lunge would spring the last of the way.
    const wolf = enemy(state, "wolf", at(wolfAt, 6), "g1", { abilities: ["wolf_bite"] });
    Object.assign(wolf, { hp: 900, maxHp: 900 });
    const here = new Set(state.map.tiles.map((t) => posKey(t)));
    const thin = new Set([at(from, 3), at(from + 2, 3)].map(posKey));
    const wall = [from, from + 1, from + 2].flatMap((col) => Array.from({ length: 60 }, (_, row) => at(col, row))).filter((p) => here.has(posKey(p)) && !thin.has(posKey(p)));
    state = paint(state, "fire", wall);
    return { state, wolf: wolf.id };
  };

  it("finds the way of least toll its movement runs to", () => {
    const { state, wolf } = wallOfFire(9, 6);
    const burns = (p: HexPos) => (state.surfaces[posKey(p)] ? 1 : 0);
    const to = at(5, 6);
    const plain = zoneReach(state, unit(state, wolf), 14);
    const ways = tolledReach(state, unit(state, wolf), 14, burns);
    const least = ways.get(posKey(to))!;
    expect(least.toll).toBe(1);
    expect(pathIn(ways, to)!.reduce((n, p) => n + burns(p), 0)).toBe(1);
    expect(least.cost).toBeGreaterThan(plain.get(posKey(to))!.cost);
    expect([...ways.values()].every((r) => r.cost <= 14)).toBe(true);
    expect([...ways.keys()].sort()).toEqual([...plain.keys()].sort());
    // With only the movement for the shortest way, it goes that way, fire and all.
    const tight = plain.get(posKey(to))!.cost;
    expect(tolledReach(state, unit(state, wolf), tight, burns).get(posKey(to))).toMatchObject({ cost: tight, toll: 3 });
  });

  it("goes through as little fire as it can where every way has some, and still goes", () => {
    // Too far off to strike this turn: it has the time to go by the thin of it.
    let { state, wolf } = wallOfFire(15, 8);
    const events: ZoneEvent[] = [];
    state = provoke(state, "ann", events);
    const burnt = new Set(Object.keys(state.surfaces));
    for (let i = 0; i < 8 && !events.some((e) => e.t === "used" && e.id === wolf); i++) state = must(state, { type: "timeout" }, events);
    const walked = events.filter((e): e is Extract<ZoneEvent, { t: "moved" }> => e.t === "moved" && e.id === wolf).flatMap((e) => e.path);
    expect(events.some((e) => e.t === "used" && e.id === wolf)).toBe(true);
    expect(walked.filter((p) => burnt.has(posKey(p))).length).toBe(1);
  });

  it("keeps an archer at a distance when it can shoot from where it is", () => {
    let state = board();
    hero(state, "ann", "paladin", at(4, 6));
    const archer = enemy(state, "archer", at(9, 6));
    const events: ZoneEvent[] = [];
    state = provoke(must(state, { type: "move", by: "ann", unit: "ann", to: at(5, 6) }), "ann", events);
    for (let i = 0; i < 3 && !events.some((e) => e.t === "used" && e.id === archer.id); i++) state = must(state, { type: "timeout" }, events);
    expect(events.some((e) => e.t === "used" && e.id === archer.id)).toBe(true);
    expect(hexDistance(unit(state, archer.id).pos, unit(state, "ann").pos)).toBeGreaterThan(1);
  });
});

// ---------- a troll ----------

describe("a troll", () => {
  it("grows back at the start of each of its turns, unless it is burning", () => {
    const { state, foe } = duel("troll");
    unit(state, foe).hp = 5;
    const events: ZoneEvent[] = [];
    const healed = must(state, { type: "end_turn", by: "ann", unit: "ann" }, events);
    expect(unit(healed, foe).hp).toBe(5 + ENEMIES.troll.regen!.amount);
    expect(events).toContainEqual({ t: "heal", actor: foe, target: foe, amount: ENEMIES.troll.regen!.amount, what: "Regenerate" });

    unit(state, foe).conditions.push({ kind: "burning", rounds: 3 });
    const lit = must(state, { type: "end_turn", by: "ann", unit: "ann" });
    expect(unit(lit, foe).hp).toBeLessThan(5);
  });
});

describe("a cave slime", () => {
  it("Acid Armor: whoever lands a blow on it up close is burned, for about 3 at tier 1", () => {
    let burned = 0;
    for (let seed = 1; seed <= 12; seed++) {
      let { state, foe } = duel("slime", "paladin", at(5, 6), at(7, 6));
      unit(state, "ann").abilities = ["branding_strike"];
      state.rng = seed;
      const events: ZoneEvent[] = [];
      state = must(state, use("branding_strike", { target: foe }), events);
      // Landed in full: a weak hit sets off no Acid Armor.
      const landed = events.some((e) => e.t === "hit" && e.actor === "ann" && e.target === foe && !e.dice?.weak);
      const acid = events.filter((e) => e.t === "hit" && e.what === "Acid Armor" && e.target === "ann");
      expect(acid.length).toBe(landed ? 1 : 0);
      for (const e of acid) {
        expect(e.t === "hit" && e.actor).toBe(foe);
        expect(e.t === "hit" && e.amount).toBeGreaterThanOrEqual(1);
        expect(e.t === "hit" && e.amount).toBeLessThanOrEqual(5);
      }
      if (landed) burned++;
    }
    expect(burned).toBeGreaterThan(0);
    // About 3 at tier 1.
    expect(retortDamage(ENEMIES.slime.retort!, 1)).toEqual({ min: 2, max: 4 });
  });
});
