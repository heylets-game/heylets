// The combat metrics (metrics.ts): a fight's tally, read off its events, and handed over when it ends.

import { describe, expect, it } from "vitest";
import { at, flatBoard, inAFight, must, standEnemy, standHero, unit } from "../test/zoneBoard";
import { tacticFor } from "./abilityscale";
import { tallyStep, type FightRecord } from "./metrics";
import type { Roll, ZoneAction, ZoneEvent, ZoneState } from "./types";
import { stepZone, zoneView } from "./zone";

const board = (): ZoneState => flatBoard({ rng: 12345, start: at(2, 6), options: { party: 1 }, flags: { aiOff: true } });

/** Ann, a paladin, and a bandit, in a fight already on. */
function setUp() {
  const state = board();
  standHero(state, "ann", at(5, 6), { classId: "qa_paladin", level: 1, abilities: ["bash", "block"], items: {} });
  const foe = standEnemy(state, "bandit", at(6, 6)).id;
  return { state, foe };
}

const roll = (o: Partial<Roll> & Pick<Roll, "kind" | "id">): Roll => ({ label: "Bash", d20: [12], kept: 12, bonus: 4, total: 16, vs: 12, adv: 0, ok: true, crit: false, ...o });

describe("a fight's tally", () => {
  it("credits each hit, roll, save, shield and kill to whoever did it, with what", () => {
    const { state: prev, foe } = setUp();
    const next = inAFight(structuredClone(prev), "ann", foe);
    const events: ZoneEvent[] = [
      { t: "fight_start", units: ["ann", foe] },
      { t: "used", id: "ann", what: "bash", name: "Bash", target: foe },
      { t: "roll", roll: roll({ kind: "attack", id: "ann", target: foe, d20: [20], kept: 20, crit: true }) },
      { t: "hit", actor: "ann", target: foe, amount: 9, what: "bash", crit: true, dice: { min: 4, max: 8, n: 6, plus: 5, total: 11, crit: 5 } },
      // A save the bash forced, and what it put on.
      { t: "roll", roll: roll({ kind: "save", id: foe, label: "Stun", ok: false, bonus: 1, vs: 13 }) },
      { t: "condition", target: foe, kind: "stunned", rounds: 1 },
      { t: "used", id: "ann", what: "block", name: "Block" },
      { t: "condition", target: "ann", kind: "bolstered", rounds: 99, amount: 6 },
      { t: "used", id: foe, what: "attack", name: "Slash", ability: "bandit_slash", target: "ann" },
      { t: "roll", roll: roll({ kind: "attack", id: foe, target: "ann", label: "Slash", ok: false, kept: 1, total: 5 }) },
      { t: "miss", actor: foe, target: "ann", what: "Slash", ability: "bandit_slash" },
      { t: "roll", roll: roll({ kind: "attack", id: foe, target: "ann", label: "Slash" }) },
      { t: "hit", actor: foe, target: "ann", amount: 2, what: "Slash", ability: "bandit_slash", crit: false, blocked: 4 },
      { t: "used", id: "ann", what: "bash", name: "Bash", target: foe },
      { t: "roll", roll: roll({ kind: "attack", id: "ann", target: foe }) },
      { t: "hit", actor: "ann", target: foe, amount: 3, what: "bash", crit: false },
      { t: "down", id: foe },
      { t: "fight_end", outcome: "victory" },
    ];
    const [fight, ...more] = tallyStep(prev, next, events);
    expect(more).toEqual([]);
    expect(next.tally).toBeUndefined();
    expect(fight).toMatchObject({ outcome: "victory", flags: ["aiOff"], zone: { code: "TEST", party: 1 } });
    const ann = fight.units.find((u) => u.id === "ann")!;
    const bandit = fight.units.find((u) => u.id === foe)!;

    expect(ann).toMatchObject({ side: "hero", kind: "qa_paladin", actions: 3, dealt: 12, critDealt: 9, kills: 1, taken: 2, absorbed: 4, shieldingDone: 6, shieldingTaken: 6 });
    expect(ann.attack).toMatchObject({ made: 2, hit: 2, missed: 0, crit: 1, bonusSum: 8, vsSum: 24 });
    expect(ann.defence).toMatchObject({ against: 2, hitBy: 1, missedBy: 1 });
    expect(ann.saves).toMatchObject({ forced: 1, forcedPassed: 0 });
    expect(ann.inflicted).toEqual({ stunned: 1, bolstered: 1 });
    expect(ann.takenFrom).toEqual({ bandit: 2 });
    expect(ann.abilities.bash).toMatchObject({ name: "Bash", uses: 2, attacks: 2, hits: 2, crits: 1, damage: 12, critDamage: 9, instances: 2, biggest: 9, rolled: 11, saves: 1, saved: 0, kills: 1, conditions: { stunned: 1 } });
    expect(ann.abilities.block).toMatchObject({ uses: 1, shielding: 6, attacks: 0 });

    expect(bandit).toMatchObject({ side: "enemy", kind: "bandit", taken: 12, critTaken: 9, downs: 1, downRound: 1, endHp: 0, received: { stunned: 1 } });
    expect(bandit.saves).toMatchObject({ rolled: 1, passed: 0, bonusSum: 1, vsSum: 13 });
    expect(bandit.attack).toMatchObject({ made: 2, hit: 1, missed: 1, fumble: 1 });
    expect(bandit.abilities.bandit_slash).toMatchObject({ name: "Slash", uses: 1, attacks: 2, hits: 1, misses: 1, fumbles: 1, damage: 2, absorbed: 4 });
  });

  it("keeps weak landings apart: a missed roll's weak hit, a save made against a blast, and saves' natural 1s and 20s", () => {
    const { state: prev, foe } = setUp();
    const next = inAFight(structuredClone(prev), "ann", foe);
    const [fight] = tallyStep(prev, next, [
      { t: "fight_start", units: ["ann", foe] },
      { t: "used", id: "ann", what: "bash", name: "Bash", target: foe },
      // Missed its roll, but landed weakly.
      { t: "roll", roll: roll({ kind: "attack", id: "ann", target: foe, ok: false, weak: true, kept: 5, total: 9 }) },
      { t: "hit", actor: "ann", target: foe, amount: 2, what: "bash", crit: false, dice: { min: 1, max: 3, n: 2, plus: 0, total: 2, weak: "hit" } },
      // A full hit.
      { t: "used", id: "ann", what: "bash", name: "Bash", target: foe },
      { t: "roll", roll: roll({ kind: "attack", id: "ann", target: foe }) },
      { t: "hit", actor: "ann", target: foe, amount: 10, what: "bash", crit: false, dice: { min: 8, max: 12, n: 10, plus: 0, total: 10 } },
      // A blast the bandit saved against (a share of it), then one it rolled a 20 on (nothing), then a 1 (a critical).
      { t: "used", id: "ann", what: "bash", name: "Bash", target: foe },
      { t: "roll", roll: roll({ kind: "save", id: foe, ok: true }) },
      { t: "hit", actor: "ann", target: foe, amount: 3, what: "bash", crit: false, dice: { min: 2, max: 4, n: 3, plus: 0, total: 3, weak: "save" } },
      { t: "roll", roll: roll({ kind: "save", id: foe, ok: true, d20: [20], kept: 20 }) },
      { t: "roll", roll: roll({ kind: "save", id: foe, ok: false, d20: [1], kept: 1 }) },
      { t: "fight_end", outcome: "victory" },
    ]);
    const ann = fight.units.find((u) => u.id === "ann")!;
    const bandit = fight.units.find((u) => u.id === foe)!;
    expect(ann.attack).toMatchObject({ made: 2, hit: 1, missed: 1, weak: 1 });
    expect(ann).toMatchObject({ dealt: 15, weakDealt: 5 });
    expect(ann.abilities.bash).toMatchObject({ attacks: 2, hits: 1, misses: 1, weak: 1, damage: 15, instances: 3, weakDamage: 5, weakInstances: 2, rolled: 10 });
    expect(bandit.defence).toMatchObject({ against: 2, missedBy: 1, weakBy: 1 });
    expect(bandit).toMatchObject({ taken: 15, weakTaken: 5 });
    expect(bandit.saves).toMatchObject({ rolled: 3, passed: 2, nat1: 1, nat20: 1 });
  });

  it("credits harm over time to whoever put it on, and the kill it makes", () => {
    const { state: prev, foe } = setUp();
    const next = inAFight(structuredClone(prev), "ann", foe);
    tallyStep(prev, next, [
      { t: "fight_start", units: ["ann", foe] },
      { t: "used", id: "ann", what: "throw:fire", name: "Fire flask", at: at(6, 6) },
      { t: "condition", target: foe, kind: "burning", rounds: 3, amount: 1 },
    ]);
    expect(next.tally).toBeDefined();
    // A later step: the burn ticks on the bandit's turn, which is nobody's doing but the one who set it.
    const later = structuredClone(next);
    const [fight] = tallyStep(next, later, [
      { t: "round", n: 2 },
      { t: "tick", target: foe, kind: "burning", amount: 4 },
      { t: "down", id: foe },
      { t: "fight_end", outcome: "victory" },
    ], [{ at: 1, ids: [foe] }]);
    const ann = fight.units.find((u) => u.id === "ann")!;
    expect(ann.abilities["throw:fire"]).toMatchObject({ uses: 1, damage: 4, kills: 1, conditions: { burning: 1 } });
    expect(ann).toMatchObject({ dealt: 4, kills: 1 });
    expect(fight.units.find((u) => u.id === foe)).toMatchObject({ turns: 1, takenFrom: { "dot:burning": 4 }, downRound: 2, unlaidTaken: 0 });
    expect(fight.rounds).toBe(2);
  });

  it("counts harm over time nobody laid as taken, and apart, as nobody's dealt", () => {
    const { state: prev, foe } = setUp();
    const next = inAFight(structuredClone(prev), "ann", foe);
    const [fight] = tallyStep(prev, next, [
      { t: "fight_start", units: ["ann", foe] },
      // Fire that was on the map before anyone came: nobody's.
      { t: "tick", target: foe, kind: "fire", amount: 3 },
      { t: "fight_end", outcome: "victory" },
    ]);
    expect(fight.units.find((u) => u.id === foe)).toMatchObject({ taken: 3, unlaidTaken: 3, takenFrom: { "dot:fire": 3 } });
    expect(fight.units.find((u) => u.id === "ann")).toMatchObject({ dealt: 0 });
  });

  it("credits each stack of a condition to whoever laid it, though a later stack lengthens it", () => {
    const { state, foe } = setUp();
    standHero(state, "bo", at(5, 7), { classId: "qa_paladin", level: 1, abilities: ["bash"], items: {} });
    const prev = inAFight(state, "ann", foe);
    const next = structuredClone(prev);
    tallyStep(prev, next, [
      { t: "fight_start", units: ["ann", "bo", foe] },
      { t: "used", id: "ann", what: "rend", name: "Rend", ability: "rend" },
      { t: "condition", target: foe, kind: "bleeding", rounds: 3, amount: 5, added: 5, laid: [1, 2, 3, 4, 5] },
      { t: "used", id: "bo", what: "nick", name: "Nick", ability: "nick" },
      { t: "condition", target: foe, kind: "bleeding", rounds: 3, amount: 6, added: 1, laid: [6] },
    ]);
    const later = structuredClone(next);
    const [fight] = tallyStep(next, later, [
      { t: "round", n: 2 },
      // All six tick, two HP for each of Ann's and seven for Bo's: hers keep counting for her on the turns the sixth gave them.
      { t: "tick", target: foe, kind: "bleeding", amount: 17, parts: [1, 2, 3, 4, 5, 6].map((id) => ({ id, tick: id === 6 ? 7 : 2 })) },
      // A heal closed the worst (Bo's): only Ann's tick.
      { t: "tick", target: foe, kind: "bleeding", amount: 10, parts: [1, 2, 3, 4, 5].map((id) => ({ id, tick: 2 })) },
      { t: "fight_end", outcome: "victory" },
    ], [{ at: 1, ids: [foe] }]);
    const ann = fight.units.find((u) => u.id === "ann")!;
    const bo = fight.units.find((u) => u.id === "bo")!;
    expect(ann.abilities.rend).toMatchObject({ damage: 20, instances: 2, conditions: { bleeding: 1 } });
    expect(bo.abilities.nick).toMatchObject({ damage: 7, instances: 1, conditions: { bleeding: 1 } });
    expect(ann.dealt + bo.dealt).toBe(27);
  });

  it("credits stacks laid by a curse to whoever laid the curse, and stacks from the ground to whoever laid the ground", () => {
    const { state: prev, foe } = setUp();
    const next = inAFight(structuredClone(prev), "ann", foe);
    tallyStep(prev, next, [
      { t: "fight_start", units: ["ann", foe] },
      { t: "used", id: "ann", what: "black_spot", name: "Black Spot", ability: "black_spot" },
      { t: "condition", target: foe, kind: "black_spot", rounds: 4 },
      { t: "used", id: "ann", what: "firewall", name: "Firewall", ability: "firewall" },
      { t: "surface", kind: "fire", hexes: [at(6, 6)] },
    ]);
    const later = structuredClone(next);
    // The bandit's turn: nobody is acting, but the curse and the ground are Ann's doing.
    const [fight] = tallyStep(next, later, [
      { t: "condition", target: foe, kind: "burning", rounds: 3, amount: 1, added: 1, laid: [1], from: { ground: at(6, 6) } },
      { t: "condition", target: foe, kind: "drowning", rounds: 3, amount: 1, added: 1, from: { condition: "black_spot" } },
      { t: "tick", target: foe, kind: "burning", amount: 3, parts: [{ id: 1, tick: 3 }] },
      { t: "tick", target: foe, kind: "drowning", amount: 2, stacks: 1 },
      { t: "fight_end", outcome: "victory" },
    ], [{ at: 0, ids: [foe] }]);
    const ann = fight.units.find((u) => u.id === "ann")!;
    expect(ann.abilities.firewall).toMatchObject({ damage: 3, conditions: { burning: 1 } });
    expect(ann.abilities.black_spot).toMatchObject({ damage: 2, conditions: { black_spot: 1, drowning: 1 } });
  });

  it("is kept through a real fight, never shown to a player, and handed over when the fight is won", () => {
    let { state, foe } = setUp();
    unit(state, foe).hp = unit(state, foe).maxHp = 30;
    const sheet = {
      base: { str: 3, int_stat: 1, vit: 2, agi: 1, dex: 1, wis: 1 },
      worn: [{ slot: "main_hand" as const, ref: "mace", name: "Fine Mace", rarity: "rare" as const, tier: 4, stats: { str: 2 }, upgrades: 1, hidden: true }],
      fed: "stew",
    };
    unit(state, "ann").sheet = sheet;
    state = must(state, { type: "dev", by: "ann", dev: { op: "start_fight" } });
    const fights: FightRecord[] = [];
    const step = (action: ZoneAction) => {
      const res = stepZone(state, action);
      if (!res.ok) return false;
      fights.push(...res.fights);
      state = res.state;
      return true;
    };
    for (let turn = 0; turn < 40 && state.encounter; turn++) {
      if (!state.encounter.acting.includes("ann")) continue;
      if (turn === 0) step({ type: "use", by: "ann", unit: "ann", ability: "block" });
      while (state.encounter && step({ type: "use", by: "ann", unit: "ann", ability: "bash", target: foe }));
      if (!state.encounter) break;
      expect(state.tally).toBeDefined();
      expect(zoneView(state, "ann")).not.toHaveProperty("tally");
      expect(zoneView(state, "ann").units.find((u) => u.id === "ann")).not.toHaveProperty("sheet");
      step({ type: "end_turn", by: "ann", unit: "ann" });
    }
    expect(state.encounter).toBeNull();
    expect(state.tally).toBeUndefined();
    expect(fights).toHaveLength(1);
    const [fight] = fights;
    expect(fight.outcome).toBe("victory");
    const ann = fight.units.find((u) => u.id === "ann")!;
    const bandit = fight.units.find((u) => u.id === foe)!;
    expect(bandit.taken).toBe(30);
    expect(ann.dealt).toBe(30);
    expect(ann.kills).toBe(1);
    expect(ann.turns).toBeGreaterThan(0);
    expect(ann.attack.made).toBe(ann.attack.hit + ann.attack.missed);
    expect(ann.abilities.bash.uses).toBe(ann.abilities.bash.attacks);
    expect(ann.abilities.block.shielding).toBeGreaterThan(0);
    // AP, off her budget: what each Block and Bash cost her.
    const me = unit(state, "ann");
    expect(ann.apSpent).toBe(ann.abilities.block.uses * tacticFor(me, "block").cost + ann.abilities.bash.uses * tacticFor(me, "bash").cost);
    expect(ann.apSpent).toBeGreaterThan(0);
    expect(ann.initiative).not.toBeNull();
    expect(fight.crew).toEqual([{ id: "ann", name: unit(state, "ann").name, kind: "qa_paladin", level: 1, inFight: true }]);
    // What she brought, piece by piece (a hidden one too), and her stats without it.
    expect(ann).toMatchObject({ level: 1, baseStats: sheet.base, fed: "stew", gear: { main_hand: { ref: "mace", rarity: "rare", tier: 4, stats: { str: 2 }, upgrades: 1, hidden: true } } });
  });
});
