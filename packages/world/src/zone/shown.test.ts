// The picture, replayed: every step of a great many fights is played onto the picture of the state before it, event by
// event, and must come out as the state after (docs/shown-state.md). The fights are run by src/test/replay.ts.

import { describe, expect, it } from "vitest";
import { band, CLASSES, ENEMY_KINDS, everyEnemy, everyHeroAbility, everyStrike, HERO_ABILITIES, play, Run, startFight, STRIKES, VIEWER, walk } from "../test/replay";
import { applyEvent, eventsSent, type Shown } from "./shown";
import { createZone, standInHero } from "./zone";
import type { ZoneEvent, ZoneView } from "./types";

/** The first few of the differences: enough to say what is wrong. */
const found = (runs: Run[]) => runs.flatMap((r) => r.wrong).slice(0, 12);
// (Long fights, on a machine that may be busy: each test is given time well over what it takes.)
describe("the picture replayed", { timeout: 60_000 }, () => {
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
    const { runs, used } = everyHeroAbility();
    expect(found(runs)).toEqual([]);
    expect(HERO_ABILITIES.filter((a) => !used.has(a))).toEqual([]);
  });

  it("every enemy, left to its own devices", () => {
    expect(found(everyEnemy())).toEqual([]);
  });

  it("every enemy ability", () => {
    const { runs, struck } = everyStrike();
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

describe("a hero a pit has", () => {
  it("has no body from when they are told down until they are up, told or not", () => {
    const ann = { id: "ann", side: "hero", pos: { q: 0, r: 0 }, hp: 9, maxHp: 9, down: false, conditions: [] };
    const shown = { units: [structuredClone(ann)] } as unknown as Shown;
    const then = { units: [ann] } as unknown as ZoneView;
    const under = () => shown.units[0].under;
    applyEvent(shown, { t: "sunk", id: "ann", by: null, from: ann.pos, into: { q: 1, r: 0 }, pit: "void", hauled: true }, then);
    expect(under()).toBeUndefined();
    applyEvent(shown, { t: "down", id: "ann", into: "void" }, then);
    expect(under()).toBe("void");
    applyEvent(shown, { t: "up", id: "ann" }, then);
    expect(shown.units[0]).not.toHaveProperty("under");
    applyEvent(shown, { t: "down", id: "ann", into: "lava" }, then);
    applyEvent(shown, { t: "changed", units: { ann: { down: false, under: null } } } as unknown as ZoneEvent, then);
    expect(shown.units[0]).not.toHaveProperty("under");
  });
});
