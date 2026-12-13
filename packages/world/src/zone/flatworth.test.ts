import { describe, expect, it } from "vitest";
import { at, flatBoard, inAFight, standEnemy, standHero, unit } from "../test/zoneBoard";
import { ENEMIES } from "../content";
import { makeRng } from "../rng";
import { enemyTurn } from "./ai";
import { HIT_WORTH, behaviourOf } from "./behaviours";
import { ENEMY_ABILITIES } from "./enemyabilities";
import type { Ctx } from "./engine";
import { SPLASH_SHARE, mindOf } from "./kit";
import { abilityStrikes, enemyHp } from "./enemystats";
import type { ZoneEvent } from "./types";

// What an enemy makes of its abilities is a flat amount for each one they would land on: never their damage, its tier,
// or how many HP anyone has.

const hero = { classId: "paladin", level: 1, abilities: ["bash"], items: {} };

function board(kind: string, tier: number, hp = 900) {
  const state = flatBoard({ rng: 5, start: at(2, 6), options: { party: 3, tier } });
  for (const [id, pos] of [["ann", at(6, 6)], ["bob", at(7, 6)], ["cat", at(10, 8)]] as const) Object.assign(standHero(state, id, pos, hero), { hp, maxHp: hp });
  const health = enemyHp(kind, tier);
  const foe = standEnemy(state, kind, at(5, 6), "g1", { tier, hp: health, maxHp: health }).id;
  // One of its own, half dead, for those that mend.
  const pal = standEnemy(state, "bandit", at(3, 5), "g1", { tier, hp: enemyHp("bandit", tier) / 2, maxHp: enemyHp("bandit", tier) }).id;
  inAFight(state, "ann", "bob", "cat", foe, pal);
  return { state, foe };
}

const KINDS = Object.keys(ENEMIES).filter((k) => ENEMIES[k].abilities.length > 0);

describe("what an enemy makes of its abilities", () => {
  it("is the same at every tier, whatever map edge it has and however healthy the heroes are", () => {
    for (const kind of KINDS) {
      const worths = (tier: number, more: number, hp: number) => {
        const { state, foe } = board(kind, tier, hp);
        const enemy = unit(state, foe);
        const heroes = state.units.filter((u) => u.side === "hero");
        return abilityStrikes(enemy.abilities, tier, more).map((a) => [a.id, behaviourOf(a).value({ state, enemy, mind: mindOf(kind) }, enemy.pos, a, heroes)?.worth ?? null]);
      };
      expect(worths(20, 6, 30), kind).toEqual(worths(1, 0, 900));
    }
  });

  it("so it opens its turn the same way at tier 1 and tier 20, given the same dice", () => {
    for (const kind of KINDS) {
      for (let seed = 1; seed <= 5; seed++) {
        const opening = (tier: number) => {
          const { state, foe } = board(kind, tier);
          const events: ZoneEvent[] = [];
          const ctx: Ctx = { state, rng: makeRng(seed), events, effects: [] };
          // It draws no blows on the way: how those land is a matter of its Defence, which does grow.
          enemyTurn(ctx, unit(state, foe), { ap: 4, move: 0, stride: 2, disengaged: true, walk: 2 });
          const used = events.find((e) => e.t === "used" && e.id === foe);
          return used?.t === "used" ? [used.name, used.target, used.at] : null;
        };
        expect(opening(20), `${kind}, seed ${seed}`).toEqual(opening(1));
      }
    }
  });

  it("is HIT_WORTH for each hero an ability lands on, however hard it hits", () => {
    const { state, foe } = board("ogre", 1);
    const enemy = unit(state, foe);
    const heroes = state.units.filter((u) => u.side === "hero");
    const worth = (id: string) => behaviourOf(abilityStrikes([id], 1)[0]).value({ state, enemy, mind: mindOf("ogre") }, enemy.pos, abilityStrikes([id], 1)[0], heroes)?.worth;
    expect(ENEMY_ABILITIES.slash.damage).not.toBe(ENEMY_ABILITIES.stone_fist.damage);
    expect(worth("slash")).toBe(HIT_WORTH);
    expect(worth("stone_fist")).toBe(HIT_WORTH);
    // Ann, and Bob beside her: a splash counts for its share, a burst in full.
    expect(worth("club_smash")).toBe((1 + SPLASH_SHARE) * HIT_WORTH);
    expect(worth("slam")).toBe(2 * HIT_WORTH);
  });
});
