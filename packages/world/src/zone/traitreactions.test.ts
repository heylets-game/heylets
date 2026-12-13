// The traits of gear that react to what happens in a fight (zone/traitreactions.ts), and the other traits added with
// them: Spellcraft, Throwing Arm, Constitution, Evasive and No Escape (gear/traits.ts TRAITS).

import { describe, expect, it } from "vitest";
import type { HexPos } from "@heylets/core";
import { at, flatBoard, inAFight, standEnemy, standHero } from "../test/zoneBoard";
import { comesAt, traitStrength, type GearTrait, type Traits } from "../gear/traits";
import { rollTrait } from "../gear/roll";
import { makeRng } from "../rng";
import { attackRoll, damage, heal, saveRoll, tick, type Ctx } from "./engine";
import { usesLeft } from "./unitstate";
import { THROW_RANGE, commonCostFor, throwReach } from "./kit";
import { enemyStrikes } from "./enemystats";
import { enemyAct } from "./combat";
import { react } from "./traitreactions";
import type { Unit, ZoneState } from "./types";

const board = (): ZoneState => flatBoard({ rng: 12345, start: at(1, 1), options: { party: 1 }, flags: { aiOff: true } });
const hero = (state: ZoneState, id: string, pos: HexPos, traits: Traits = {}): Unit => {
  const u = standHero(state, id, pos, { classId: "paladin", level: 1, abilities: ["bash"], items: {} });
  if (Object.keys(traits).length > 0) u.traits = traits;
  return u;
};
const foe = (state: ZoneState, id: string, pos: HexPos): Unit => {
  const u = standEnemy(state, "bandit", pos, "g1", { hp: 100, maxHp: 100 });
  u.id = id;
  return u;
};
/** A fight with everyone on the board in it. */
const fighting = (state: ZoneState, seed = 3): Ctx => {
  inAFight(state, ...state.units.map((u) => u.id));
  return { state, rng: makeRng(seed), events: [], effects: [] };
};
const stacks = (u: Unit, kind: "inspired" | "fumbling"): number => {
  const c = u.conditions.find((x) => x.kind === kind);
  return c ? usesLeft(c) : 0;
};
const hitBy = (ctx: Ctx, what: string, target: string) => ctx.events.find((e) => e.t === "hit" && e.what === what && e.target === target);
const healedBy = (ctx: Ctx, what: string, target: string) => ctx.events.find((e) => e.t === "heal" && e.what === what && e.target === target);

describe("which rarities a trait comes at", () => {
  it("only those from its least to its rarest", () => {
    const rarities = ["common", "uncommon", "rare", "epic", "legendary"] as const;
    const at = (t: GearTrait) => rarities.filter((r) => comesAt(t, r));
    expect(at("spellcraft")).toEqual(["epic"]);
    expect(at("throwing_arm")).toEqual(["rare", "epic"]);
    expect(at("riposte")).toEqual(["rare", "epic", "legendary"]);
    expect(at("group_therapy")).toEqual(["uncommon", "rare", "epic", "legendary"]);
    for (const t of ["confidence", "schadenfreude", "strike_fear", "mocking_words", "evasive"] as const) expect(at(t)).toEqual(["rare"]);
    for (const t of ["regret", "no_escape", "martyr"] as const) expect(at(t)).toEqual(["epic"]);
    expect(at("resurrection")).toEqual(["legendary"]);
    // A pool that names one for a rarity it does not come at rolls nothing.
    const pool = { traits: { rare: ["spellcraft"], epic: ["spellcraft"], legendary: ["spellcraft"] } } as const;
    expect((["rare", "epic", "legendary"] as const).map((r) => rollTrait(makeRng(1), pool, r))).toEqual([{}, { spellcraft: 1 }, {}]);
  });

  it("at the strength each rarity gives it", () => {
    const of = (t: GearTrait, rs: readonly ("uncommon" | "rare" | "epic" | "legendary")[]) => rs.map((r) => traitStrength(t, r));
    expect(of("throwing_arm", ["rare", "epic"])).toEqual([1, 2]);
    expect(of("riposte", ["rare", "epic", "legendary"])).toEqual([2, 3, 4]);
    expect(of("arc_lightning", ["rare", "epic", "legendary"])).toEqual([1, 2, 3]);
    expect(of("group_therapy", ["uncommon", "rare", "epic", "legendary"])).toEqual([1, 2, 3, 4]);
    expect(of("constitution", ["rare", "epic", "legendary"])).toEqual([20, 30, 40]);
    expect(of("joyful_altruist", ["rare", "epic", "legendary"])).toEqual([1, 2, 3]);
  });
});

describe("traits that change a number", () => {
  it("Throwing Arm: Ann throws its strength farther", () => {
    expect(throwReach({ traits: { throwing_arm: 2 } })).toBe(THROW_RANGE + 2);
    expect(throwReach({ extras: { throw_range: 1 }, traits: { throwing_arm: 1 } })).toBe(THROW_RANGE + 2);
  });

  it("Evasive: Disengage costs 1 AP", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6), { evasive: 1 });
    expect(commonCostFor(ann, "disengage")).toBe(1);
    delete ann.traits;
    expect(commonCostFor(ann, "disengage")).toBe(2);
  });

  it("Constitution: harm from a condition is cut by its percent, and shown; the ground's is not", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6), { constitution: 30 });
    const ctx = fighting(state);
    tick(ctx, ann, "bleeding", 10);
    expect(ann.maxHp - ann.hp).toBe(7);
    expect(ctx.events.find((e) => e.t === "tick")).toMatchObject({ amount: 7, cut: [{ name: "Constitution", n: 3 }] });
    ann.hp = ann.maxHp;
    tick(ctx, ann, "fire", 10);
    expect(ann.maxHp - ann.hp).toBe(10);
  });
});

describe("Spellcraft and No Escape", () => {
  it("Spellcraft: the first save an enemy makes against Ann each round has disadvantage", () => {
    const state = board();
    hero(state, "ann", at(5, 6), { spellcraft: 1 });
    const bandit = foe(state, "b1", at(6, 6));
    const ctx = fighting(state);
    const first = saveRoll(ctx, bandit, 12, "Hex", { by: "ann" });
    expect(first.adv).toBe(-1);
    expect(first.advWhy).toContain("Spellcraft");
    expect(saveRoll(ctx, bandit, 12, "Hex", { by: "ann" }).adv).toBe(0);
    state.encounter!.round += 1;
    expect(saveRoll(ctx, bandit, 12, "Hex", { by: "ann" }).adv).toBe(-1);
  });

  it("No Escape: Ann's blows of opportunity have advantage, and saves against them disadvantage; no other blow", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6), { no_escape: 1 });
    const bandit = foe(state, "b1", at(6, 6));
    const ctx = fighting(state);
    expect(attackRoll(ctx, ann, bandit, { label: "Bash", bonus: 0, melee: true }).adv).toBe(0);
    ctx.reaction = "ann";
    const roll = attackRoll(ctx, ann, bandit, { label: "Bash", bonus: 0, melee: true });
    expect(roll.adv).toBe(1);
    expect(roll.advWhy).toContain("No Escape");
    expect(saveRoll(ctx, bandit, 12, "Bash", { by: "ann" }).advWhy).toContain("No Escape");
  });
});

describe("traits that answer a critical roll", () => {
  it("Confidence and Strike Fear: Ann's critical hit Inspires her and leaves the enemy Fumbling, once a round", () => {
    let crits = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const state = board();
      const ann = hero(state, "ann", at(5, 6), { confidence: 1, strike_fear: 1 });
      const bandit = foe(state, "b1", at(6, 6));
      const ctx = fighting(state, seed);
      const roll = attackRoll(ctx, ann, bandit, { label: "Bash", bonus: 0, melee: true });
      expect(stacks(ann, "inspired")).toBe(roll.crit ? 1 : 0);
      expect(stacks(bandit, "fumbling")).toBe(roll.crit ? 1 : 0);
      if (!roll.crit) continue;
      crits++;
      // Again this round: nothing more.
      react(ctx, ann, "my_crit", bandit);
      expect(stacks(ann, "inspired")).toBe(1);
      state.encounter!.round += 1;
      react(ctx, ann, "my_crit", bandit);
      expect(stacks(ann, "inspired")).toBe(2);
      expect(stacks(bandit, "fumbling")).toBe(2);
    }
    expect(crits).toBeGreaterThan(0);
  });

  it("an enemy's natural 1 on a save Ann asked for counts as her critical", () => {
    let ones = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const state = board();
      const ann = hero(state, "ann", at(5, 6), { confidence: 1 });
      const bandit = foe(state, "b1", at(6, 6));
      const ctx = fighting(state, seed);
      const roll = saveRoll(ctx, bandit, 12, "Hex", { by: "ann" });
      expect(stacks(ann, "inspired")).toBe(roll.kept === 1 ? 1 : 0);
      if (roll.kept === 1) ones++;
    }
    expect(ones).toBeGreaterThan(0);
  });

  it("Schadenfreude and Mocking Words: an enemy's natural 1 at Ann, or her natural 20 against one, Inspires her and leaves it Fumbling", () => {
    let fumbles = 0;
    let twenties = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const state = board();
      const ann = hero(state, "ann", at(5, 6), { schadenfreude: 1, mocking_words: 1 });
      const bandit = foe(state, "b1", at(6, 6));
      const ctx = fighting(state, seed);
      const roll = attackRoll(ctx, bandit, ann, { label: "Cut", bonus: 0, melee: true });
      const one = roll.kept === 1;
      expect(stacks(ann, "inspired")).toBe(one ? 1 : 0);
      // Fumbling laid after the roll is spent: it is there for the next.
      expect(stacks(bandit, "fumbling")).toBe(one ? 1 : 0);
      if (one) fumbles++;
      const save = saveRoll(ctx, ann, 12, "Grab", { by: "b1" });
      if (save.kept === 20 && !one) {
        twenties++;
        expect(stacks(ann, "inspired")).toBe(1);
      }
    }
    expect(fumbles).toBeGreaterThan(0);
    expect(twenties).toBeGreaterThan(0);
  });
});

describe("traits that answer a blow", () => {
  it("Riposte: an enemy that misses Ann up close, or only grazes her, takes about its strength; one that lands does not", () => {
    let answered = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const state = board();
      const ann = hero(state, "ann", at(5, 6), { riposte: 3 });
      const bandit = foe(state, "b1", at(6, 6));
      const ctx = fighting(state, seed);
      enemyAct(ctx, bandit, enemyStrikes("bandit", 1)[0], ann);
      const roll = ctx.events.find((e) => e.t === "roll" && e.roll.id === "b1")!;
      const shy = roll.t === "roll" && (!roll.roll.ok || !!roll.roll.weak);
      expect(!!hitBy(ctx, "riposte", "b1")).toBe(shy);
      if (shy) answered++;
    }
    expect(answered).toBeGreaterThan(0);
  });

  it("Regret: the first time each enemy hurts Ann each round, it is left Fumbling", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6), { regret: 1 });
    const b1 = foe(state, "b1", at(6, 6));
    const b2 = foe(state, "b2", at(4, 6));
    const ctx = fighting(state);
    damage(ctx, ann, 2, { actor: "b1", what: "cut" });
    damage(ctx, ann, 2, { actor: "b1", what: "cut" });
    damage(ctx, ann, 2, { actor: "b2", what: "cut" });
    expect([stacks(b1, "fumbling"), stacks(b2, "fumbling")]).toEqual([1, 1]);
    state.encounter!.round += 1;
    damage(ctx, ann, 2, { actor: "b1", what: "cut" });
    expect(stacks(b1, "fumbling")).toBe(2);
  });

  it("Arc of Lightning: an ability at one enemy jumps to the nearest other within 2 hexes of it", () => {
    const state = board();
    hero(state, "ann", at(5, 6), { arc_lightning: 2 });
    const b1 = foe(state, "b1", at(6, 6));
    foe(state, "b2", at(8, 6));
    foe(state, "b3", at(9, 6));
    const ctx = fighting(state);
    damage(ctx, b1, 5, { actor: "ann", what: "bash" });
    expect(hitBy(ctx, "arc_lightning", "b2")).toBeTruthy();
    expect(hitBy(ctx, "arc_lightning", "b3")).toBeUndefined();
    // Not from what is not an ability, nor the shock of one beside its target.
    const again: Ctx = { ...ctx, events: [] };
    damage(again, b1, 5, { actor: "ann", what: "thorns" });
    damage(again, b1, 5, { actor: "ann", what: "bash", splash: true });
    expect(hitBy(again, "arc_lightning", "b2")).toBeUndefined();
  });
});

describe("traits that answer a heal", () => {
  it("Group Therapy: an ability's heal on an ally heals the nearest other ally within 2 hexes of them", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6), { group_therapy: 3 });
    const bob = hero(state, "bob", at(8, 6));
    const cat = hero(state, "cat", at(9, 6));
    const dan = hero(state, "dan", at(12, 6));
    for (const u of [ann, bob, cat, dan]) u.hp = 1;
    const ctx = fighting(state);
    heal(ctx, bob, 5, { actor: "ann", what: "mend" });
    expect(healedBy(ctx, "group_therapy", "cat")).toBeTruthy();
    expect(healedBy(ctx, "group_therapy", "dan")).toBeUndefined();
    // Not for healing herself, a hand up, or a heal over time.
    const again: Ctx = { ...ctx, events: [] };
    heal(again, ann, 5, { actor: "ann", what: "mend" });
    heal(again, bob, 1, { actor: "ann", what: "help" });
    heal(again, bob, 5, { actor: null, what: "rejuvenate", over: "ann" });
    expect(again.events.some((e) => e.t === "heal" && e.what === "group_therapy")).toBe(false);
  });

  it("Joyful Altruist: healing an ally, over time too, heals Ann; healing herself does not", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6), { joyful_altruist: 2 });
    const bob = hero(state, "bob", at(8, 6));
    ann.hp = bob.hp = 1;
    const ctx = fighting(state);
    heal(ctx, bob, 5, { actor: "ann", what: "mend" });
    heal(ctx, bob, 5, { actor: null, what: "rejuvenate", over: "ann" });
    expect(ctx.events.filter((e) => e.t === "heal" && e.what === "joyful_altruist" && e.target === "ann")).toHaveLength(2);
    const again: Ctx = { ...ctx, events: [] };
    heal(again, ann, 5, { actor: "ann", what: "mend" });
    expect(healedBy(again, "joyful_altruist", "ann")).toBeUndefined();
  });
});

describe("traits that answer going down", () => {
  it("Martyr: the first time Ann goes down, every ally is healed 15% of their max HP and Inspired", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6), { martyr: 1 });
    const bob = hero(state, "bob", at(9, 6));
    foe(state, "b1", at(6, 6));
    bob.hp = 1;
    const ctx = fighting(state);
    damage(ctx, ann, 999, { actor: "b1", what: "cut" });
    expect(ann.down).toBe(true);
    expect(bob.hp).toBe(1 + Math.round(bob.maxHp * 0.15));
    expect(stacks(bob, "inspired")).toBe(1);
    // Up and down again: once a fight.
    heal(ctx, ann, 5, { actor: "bob", what: "mend" });
    bob.hp = 1;
    damage(ctx, ann, 999, { actor: "b1", what: "cut" });
    expect(bob.hp).toBe(1);
  });

  it("Resurrection: the first time Ann would go down she stands at 10% of her max HP, and enemies beside her are knocked back 2", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6), { resurrection: 1 });
    const b1 = foe(state, "b1", at(6, 6));
    const ctx = fighting(state);
    damage(ctx, ann, 999, { actor: "b1", what: "cut" });
    expect(ann.down).toBe(false);
    expect(ann.hp).toBe(Math.round(ann.maxHp * 0.1));
    expect(b1.pos).toEqual(at(8, 6));
    expect(ctx.events.some((e) => e.t === "down")).toBe(false);
    damage(ctx, ann, 999, { actor: "b1", what: "cut" });
    expect(ann.down).toBe(true);
  });

  it("nothing reacts out of a fight", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6), { resurrection: 1 });
    foe(state, "b1", at(6, 6));
    const ctx: Ctx = { state, rng: makeRng(1), events: [], effects: [] };
    damage(ctx, ann, 999, { actor: "b1", what: "cut" });
    expect(ann.down).toBe(true);
  });
});
