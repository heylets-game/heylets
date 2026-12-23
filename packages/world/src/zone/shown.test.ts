// The picture, replayed: every step of a great many fights is played onto the picture of the state before it, event by
// event, and must come out as the state after (docs/shown-state.md). The fights are run by src/test/replay.ts.

import { describe, expect, it } from "vitest";
import { at, inAFight } from "../test/zoneBoard";
import { CLASSES, classAbilities, ENEMY_KINDS, foe, ground, hero, HERO_ABILITIES, Run, sturdy, STRIKES, takeTurn, useOn, VIEWER, walk } from "../test/replay";
import { eventsSent } from "./shown";
import { createZone, standInHero } from "./zone";
import type { ZoneEvent } from "./types";

/** The first few of the differences: enough to say what is wrong. */
const found = (runs: Run[]) => runs.flatMap((r) => r.wrong).slice(0, 12);
const startFight = (run: Run) => run.do({ type: "dev", by: VIEWER, dev: { op: "start_fight" } });

/** A party of a class and two others against a band, on the board with everything on it. */
function band(classId: string, kinds: string[], seed: number, o: { heroHp?: number; foeHp?: number; dark?: boolean; level?: number } = {}): Run {
  const state = ground(seed);
  const all = classAbilities(classId);
  sturdy(hero(state, VIEWER, classId, at(4, 6), all, o.level), o.heroHp ?? 200);
  sturdy(hero(state, "bob", "paladin", at(4, 5), classAbilities("paladin"), o.level), o.heroHp ?? 200);
  sturdy(hero(state, "cat", "druid", at(3, 7), classAbilities("druid"), o.level), o.heroHp ?? 200);
  kinds.forEach((kind, i) => foe(state, kind, at(8 + (i % 2), 4 + i), "g1", { hp: o.foeHp ?? 150, maxHp: o.foeHp ?? 150 }));
  if (o.dark) state.scene = { site: "cave", backdrop: "void" };
  const run = new Run(state, `${classId} vs ${kinds.join(",")} (seed ${seed})`);
  startFight(run);
  return run;
}

const play = (run: Run, turns: number) => {
  for (let t = 0; t < turns && run.state.encounter; t++) takeTurn(run, t);
};

describe("the picture replayed", () => {
  it("fights won and lost, each class against several bands", () => {
    const bands = [["bandit", "bandit", "brute"], ["wolf", "wolf", "wolf"], ["shaman", "skeleton", "spider"], ["troll", "shade", "warlock"]].map((b) => b.filter((k) => ENEMY_KINDS.includes(k)));
    const runs: Run[] = [];
    CLASSES.forEach((classId, c) => {
      const won = band(classId, bands[c % bands.length], c + 1, { foeHp: 25 });
      play(won, 14);
      const lost = band(classId, bands[(c + 1) % bands.length], c + 20, { heroHp: 14, foeHp: 300 });
      play(lost, 14);
      runs.push(won, lost);
    });
    expect(found(runs)).toEqual([]);
    const outcomes = runs.flatMap((r) => r.events).flatMap((e) => (e.t === "fight_end" ? [e.outcome] : []));
    expect(outcomes).toContain("victory");
    expect(outcomes).toContain("defeat");
  });

  it("a fight fled, and one come back to", () => {
    const runs = [1, 2, 3].map((seed) => {
      const run = band("rogue", ["bandit", "wolf"], seed);
      for (let n = 0; n < 30 && run.state.encounter; n++) {
        const unit = run.turn();
        if (!unit) run.do({ type: "timeout" });
        else {
          walk(run, true);
          if (!run.do({ type: "common", by: unit.id, unit: unit.id, what: "flee" })) run.endTurn();
        }
      }
      // Time out of the fight: what was on them runs down.
      for (let t = 0; t <= 8; t++) run.do({ type: "time", now: t * 6000 });
      walk(run);
      play(run, 3);
      return run;
    });
    expect(found(runs)).toEqual([]);
    expect(runs.flatMap((r) => r.events).some((e) => e.t === "fight_end" && e.outcome === "fled")).toBe(true);
  });

  it("every hero ability", () => {
    const used = new Set<string>();
    const runs: Run[] = [];
    for (const classId of CLASSES) {
      for (const ability of classAbilities(classId)) {
        if (used.has(ability)) continue;
        const state = ground(7);
        sturdy(hero(state, VIEWER, classId, at(5, 6), [ability]));
        const bob = sturdy(hero(state, "bob", "paladin", at(5, 5), ["bash"]));
        bob.hp = 100;
        sturdy(hero(state, "cat", "mage", at(4, 7), ["shock"])).hp = 100;
        foe(state, "brute", at(6, 6), "g1", { hp: 400, maxHp: 400 });
        foe(state, "bandit", at(7, 5), "g1", { hp: 400, maxHp: 400 });
        foe(state, "wolf", at(6, 7), "g1", { hp: 400, maxHp: 400 });
        const run = new Run(state, `${classId} ${ability}`);
        startFight(run);
        // Something on them to be cleansed, counted down and ticked.
        inAFight(run.state, "bob");
        run.unit("bob")!.conditions.push({ kind: "poisoned", rounds: 3 }, { kind: "slowed", rounds: 2 });
        // And lit, for what puts the light out.
        run.state.units.find((u) => u.side === "enemy")!.conditions.push({ kind: "guiding_light", rounds: 6 });
        for (let round = 0; round < 5 && run.state.encounter; round++) {
          run.until(VIEWER);
          if (useOn(run, ability)) used.add(ability);
          run.endTurn();
        }
        runs.push(run);
      }
    }
    expect(found(runs)).toEqual([]);
    // Those that want something first (a form's own, a hero down, a crate) are not all reached: most are.
    expect(HERO_ABILITIES.filter((a) => !used.has(a))).toEqual([]);
  });

  it("every enemy, left to its own devices", () => {
    const runs = ENEMY_KINDS.map((kind, i) => {
      const run = band(CLASSES[i % CLASSES.length], [kind, kind], i + 1, { heroHp: 400, foeHp: 200 });
      for (let t = 0; t < 7 && run.state.encounter; t++) {
        if (t % 3 === 2) takeTurn(run, t);
        else if (!run.endTurn()) run.do({ type: "timeout" });
      }
      return run;
    });
    expect(found(runs)).toEqual([]);
  });

  it("every enemy ability", () => {
    const struck = new Set<string>();
    const runs = STRIKES.map((ability, i) => {
      const kind = ENEMY_KINDS.find((k) => foe(ground(1), k, at(6, 6)).abilities.includes(ability)) ?? "brute";
      const state = ground(i + 1);
      state.aiOff = true;
      sturdy(hero(state, VIEWER, "paladin", at(5, 6), ["bash"]));
      sturdy(hero(state, "bob", "rogue", at(4, 6), ["stab"]));
      sturdy(hero(state, "cat", "sage", at(5, 5), ["starbeam"]));
      const enemy = foe(state, kind, at(7, 6), "g1", { hp: 500, maxHp: 500, abilities: [ability] });
      const run = new Run(state, `${kind} ${ability}`);
      startFight(run);
      run.do({ type: "dev", by: VIEWER, dev: { op: "sandbox", on: true } });
      for (let n = 0; n < 3; n++) {
        const me = run.unit(enemy.id);
        if (!me || me.down) break;
        const targets = [VIEWER, "bob", "cat", enemy.id];
        const hexes = [at(5, 6), at(6, 6), at(4, 5), at(8, 7)];
        const done = [...targets.map((target) => ({ target })), ...hexes.map((h) => ({ at: h })), {}].some((aim) =>
          run.do({ type: "dev", by: VIEWER, dev: { op: "strike", unit: enemy.id, ability, anywhere: true, ...aim } }),
        );
        if (done) struck.add(ability);
        for (let t = 0; t < 4; t++) run.do({ type: "dev", by: VIEWER, dev: { op: "next_turn" } });
      }
      return run;
    });
    expect(found(runs)).toEqual([]);
    // (An aura is never struck with: it is there, or not.)
    expect(struck.size).toBeGreaterThan(STRIKES.length * 0.8);
  });

  it("on made maps: walking into a fight, in the dark, chests and doors, and what is left to search", () => {
    const runs = [
      { biome: "caves" as const, seed: "one" },
      { biome: "caves" as const, seed: "two", delve: true },
      { biome: "meadow" as const, seed: "three" },
      { biome: "woods" as const, seed: "four" },
    ].map(({ biome, seed, delve }) => {
      const run = new Run(createZone("TEST", seed, { size: "small", biome, groups: 3, kinds: [], elevation: 1, obstacles: 1, clear: 3, party: 2, tier: 1, delve }), `${biome} ${seed}`);
      run.do({ type: "join", hero: { ...standInHero("paladin", VIEWER, 10)!, items: { torch: 2, healing: 2 } } });
      run.do({ type: "join", hero: standInHero("mage", "bob", 10)! });
      run.do({ type: "light", by: VIEWER, unit: VIEWER });
      for (let n = 0; n < 8 && !run.state.encounter; n++) if (!walk(run)) break;
      if (!run.state.encounter) startFight(run);
      for (const u of run.state.units) if (u.side === "enemy") u.hp = Math.min(u.hp, 12);
      play(run, 30);
      for (let t = 0; t <= 12; t++) run.do({ type: "time", now: t * 20_000 });
      for (const spot of run.state.loot ?? []) {
        for (const to of [spot.pos, ...[[1, 0], [0, 1], [-1, 1]].map(([q, r]) => ({ q: spot.pos.q + q, r: spot.pos.r + r }))]) if (run.do({ type: "move", by: VIEWER, unit: VIEWER, to })) break;
        run.do({ type: "loot", by: VIEWER, unit: VIEWER, spot: spot.id });
        run.do({ type: "take", by: VIEWER, unit: VIEWER, spot: spot.id });
      }
      run.do({ type: "stow", by: VIEWER, unit: VIEWER });
      run.do({ type: "away", player: VIEWER, away: true });
      return run;
    });
    expect(found(runs)).toEqual([]);
  });

  it("says nothing in a changed of a unit the dark hides", () => {
    const state = createZone("TEST", "one", { size: "small", biome: "caves", groups: 3, kinds: [], elevation: 1, obstacles: 1, clear: 3, party: 1, tier: 1 });
    const hidden = state.units[0].id;
    const events: ZoneEvent[] = [
      { t: "changed", units: { [hidden]: { hp: 1 }, seen: { hp: 2 } } },
      { t: "changed", units: { [hidden]: { hp: 3 } } },
      { t: "changed", units: { [hidden]: { hp: 3 } }, weather: [] },
    ];
    const out = eventsSent(state, [hidden], events);
    expect(out).toEqual([{ t: "changed", units: { seen: { hp: 2 } } }, { t: "changed", weather: [] }]);
    expect(JSON.stringify(out)).not.toContain(`"${hidden}"`);
  });
});
