// The class passives in a fight (classpassives.ts CLASS_PASSIVES): what each does, held as a hero holds them.

import { describe, expect, it } from "vitest";
import type { HexPos } from "@heylets/core";
import { at, flatBoard, inAFight, must, standEnemy, standHero, unit } from "../test/zoneBoard";
import { CLASS_PASSIVE_TUNING } from "../classpassives";
import { shoveOf } from "./kit";
import { makeRng } from "../rng";
import { addStacks, attackRoll, damage, regrow, saveRoll, type Ctx } from "./engine";
import { attackContext, auraSaves, defenceOf, grownBy, turnLost } from "./unitstate";
import { grown, tacticFor } from "./abilityscale";
import { EFFECT_TICK, FROZEN_MORE_PCT } from "../content";
import { damageShares } from "./numbers";
import { effectOf } from "./spec";
import { GUIDING_LIGHT, dotScales, dotStacks } from "./kit";
import { lightSources } from "./light";
import { abilityArea, checkCommon } from "./aim";
import { doCommon, resolveAbility } from "./combat";
import { forceDamage, push, shoveDest, shoveStep } from "./movement";
import { lineThrough } from "./geometry";
import type { Roll, Unit, ZoneEvent, ZoneState } from "./types";

const board = (): ZoneState => flatBoard({ rng: 12345, start: at(1, 1), options: { party: 1 }, flags: { aiOff: true } });
const hero = (state: ZoneState, id: string, pos: HexPos): Unit => standHero(state, id, pos, { classId: "paladin", level: 5, abilities: ["bash"], items: {} });
const foe = (state: ZoneState, id: string, pos: HexPos): Unit => {
  const u = standEnemy(state, "bandit", pos, "g1", { hp: 100, maxHp: 100 });
  u.id = id;
  return u;
};
const fighting = (state: ZoneState, seed = 3): Ctx => {
  inAFight(state, ...state.units.map((u) => u.id));
  return { state, rng: makeRng(seed), events: [], effects: [] };
};
const holyHeals = (ctx: Ctx) => ctx.events.filter((e) => e.t === "heal" && e.what === "holy_strikes");

describe("Holy Strikes", () => {
  /** Ann holds it; bo and cy are near her, dan too far. */
  function party() {
    const state = board();
    const ann = hero(state, "ann", at(5, 6));
    ann.passives = ["holy_strikes"];
    const bo = hero(state, "bo", at(7, 6));
    const cy = hero(state, "cy", at(8, 6));
    const dan = hero(state, "dan", at(12, 6));
    const b1 = foe(state, "b1", at(5, 7));
    const b2 = foe(state, "b2", at(4, 7));
    return { state, ann, bo, cy, dan, b1, b2 };
  }

  it("heals the ally within 3 hexes with the least HP, once each use of an ability however many it hurts", () => {
    const { state, ann, bo, cy, dan, b1, b2 } = party();
    Object.assign(bo, { hp: 20, maxHp: 40 });
    Object.assign(cy, { hp: 10, maxHp: 40 });
    Object.assign(dan, { hp: 1, maxHp: 40 });
    ann.hp = 1;
    const ctx = fighting(state);
    damage(ctx, b1, 5, { actor: "ann", what: "bash" });
    damage(ctx, b2, 5, { actor: "ann", what: "bash" });
    const heals = holyHeals(ctx);
    expect(heals.map((e) => e.t === "heal" && e.target)).toEqual(["cy"]);
    // Grown with her Vitality and Wisdom, as she stands.
    expect(grownBy(ann, CLASS_PASSIVE_TUNING.holyStrikes.heal, "heal")).toBeGreaterThanOrEqual(CLASS_PASSIVE_TUNING.holyStrikes.heal.base);
    // Another ability in the same action is another use.
    damage(ctx, b1, 5, { actor: "ann", what: "cleave" });
    expect(holyHeals(ctx)).toHaveLength(2);
  });

  it("passes over an ally at 90% of their max HP or more while there is anyone else", () => {
    const { state, bo, cy, dan } = party();
    Object.assign(bo, { hp: 36, maxHp: 40 });
    Object.assign(cy, { hp: 39, maxHp: 100 });
    dan.hp = dan.maxHp;
    const ctx = fighting(state);
    damage(ctx, state.units.find((u) => u.id === "b1")!, 5, { actor: "ann", what: "bash" });
    expect(holyHeals(ctx).map((e) => e.t === "heal" && e.target)).toEqual(["cy"]);
  });

  it("heals one at 90% or more when nobody else is in reach", () => {
    const { state, bo, cy } = party();
    Object.assign(bo, { hp: 37, maxHp: 40 });
    Object.assign(cy, { hp: 38, maxHp: 40 });
    const ctx = fighting(state);
    damage(ctx, state.units.find((u) => u.id === "b1")!, 5, { actor: "ann", what: "bash" });
    expect(holyHeals(ctx).map((e) => e.t === "heal" && e.target)).toEqual(["bo"]);
  });

  it("is not set off by harm that is not an ability's, or that hurts nobody", () => {
    const { state, bo } = party();
    bo.hp = 1;
    const ctx = fighting(state);
    damage(ctx, state.units.find((u) => u.id === "b1")!, 5, { actor: "ann", what: "burning" });
    expect(holyHeals(ctx)).toHaveLength(0);
  });
});

describe("Greater Auras", () => {
  it("a gear aura reaches a hex further", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6));
    ann.passives = ["lamplight"];
    const bo = hero(state, "bo", at(7, 6));
    fighting(state);
    expect(auraSaves(state, bo)).toEqual([]);
    ann.passives = ["lamplight", "greater_auras"];
    expect(auraSaves(state, bo)).toEqual([{ name: "Lamplight", n: 1 }]);
  });
});

describe("Misty Armor", () => {
  it("gives the holder and every Wet ally standing +1 Defence, once however many hold it", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6));
    const bo = hero(state, "bo", at(15, 6));
    const cy = hero(state, "cy", at(16, 6));
    const b1 = foe(state, "b1", at(5, 8));
    for (const u of [ann, bo, b1]) u.conditions.push({ kind: "wet", rounds: 3 });
    const was = { ann: defenceOf(ann, state), bo: defenceOf(bo, state), cy: defenceOf(cy, state), b1: defenceOf(b1, state) };
    ann.passives = ["misty_armor"];
    cy.passives = ["misty_armor"];
    expect(defenceOf(ann, state)).toBe(was.ann + 1);
    expect(defenceOf(bo, state)).toBe(was.bo + 1);
    // Not Wet, or of the other side: nothing.
    expect(defenceOf(cy, state)).toBe(was.cy);
    expect(defenceOf(b1, state)).toBe(was.b1);
    // The holder down: nothing from theirs, though another's still counts.
    ann.down = true;
    expect(defenceOf(bo, state)).toBe(was.bo + 1);
    cy.down = true;
    expect(defenceOf(bo, state)).toBe(was.bo);
  });
});

describe("Hydroconductivity", () => {
  /** What `ability` adds against a Wet bandit, by name, on its full landings over a few seeds, as a share of the rest. */
  function shares(ability: string, passives: Unit["passives"]) {
    let state = flatBoard({ rng: 12345, start: at(2, 6), options: { party: 1 }, flags: { shareTurns: true } });
    state.aiOff = true;
    const ann = standHero(state, "ann", at(4, 6), { classId: "mage", level: 5, abilities: [ability], items: {} });
    ann.stats = { ...ann.stats!, int: 30 };
    ann.passives = passives;
    const wet = standEnemy(state, "bandit", at(6, 6), "g1", { hp: 900, maxHp: 900 }).id;
    unit(state, wet).conditions.push({ kind: "wet", rounds: 9 });
    state = must(state, { type: "dev", by: "ann", dev: { op: "start_fight" } });
    const out: { base: number; mods: Record<string, number> }[] = [];
    for (let seed = 1; seed <= 30; seed++) {
      const ctx: Ctx = { state: structuredClone(state), rng: makeRng(seed), events: [] as ZoneEvent[], effects: [] };
      resolveAbility(ctx, unit(ctx.state, "ann"), ability, { target: wet });
      const hit = ctx.events.find((e): e is Extract<ZoneEvent, { t: "hit" }> => e.t === "hit" && e.target === wet);
      if (!hit?.dice || hit.dice.weak || hit.dice.crit) continue;
      const mods = Object.fromEntries((hit.dice.mods ?? []).map((m) => [m.name, m.n]));
      out.push({ base: hit.dice.total - Object.values(mods).reduce((n, m) => n + m, 0), mods });
    }
    return out;
  }

  it("lightning does 20% more to the Wet on top of its own 20%", () => {
    for (const ability of ["shock", "lightning_strike", "chain_lightning"]) {
      const seen = shares(ability, ["hydroconductivity"]);
      expect(seen.length, ability).toBeGreaterThan(0);
      for (const { base, mods } of seen) {
        expect(mods.Wet, ability).toBe(Math.floor(base * 0.2 + 1e-9));
        expect(mods.Hydroconductivity, ability).toBe(Math.floor(base * 0.2 + 1e-9));
      }
    }
  });

  it("nothing more without it, nor for what is not lightning", () => {
    for (const { mods } of shares("shock", [])) expect(mods.Hydroconductivity).toBeUndefined();
    for (const { mods } of shares("waterbolt", ["hydroconductivity"])) expect(mods.Hydroconductivity).toBeUndefined();
  });
});

describe("Mobile", () => {
  const rogue = (passives: Unit["passives"]) => ({ stats: { str: 5, int: 5, vit: 5, agi: 5, dex: 5, wis: 5 }, level: 5, passives });
  it("abilities that move their user go a hex further", () => {
    for (const [ability, more] of [["smugglers_route", 1], ["tactical_retreat", 1]] as const) {
      const was = tacticFor(rogue([]), ability);
      const now = tacticFor(rogue(["mobile"]), ability);
      expect(effectOf(now, "blink")!.range, ability).toBe(effectOf(was, "blink")!.range + more);
    }
    // Smuggler's Route is nothing but its blink: its reach goes with it. Tactical Retreat's blow reaches as it did.
    expect(tacticFor(rogue(["mobile"]), "smugglers_route").range).toBe(tacticFor(rogue([]), "smugglers_route").range + 1);
    expect(tacticFor(rogue(["mobile"]), "tactical_retreat").range).toBe(tacticFor(rogue([]), "tactical_retreat").range);
    expect(effectOf(tacticFor(rogue(["mobile"]), "slicing_wind"), "stride")!.hexes).toBe(effectOf(tacticFor(rogue([]), "slicing_wind"), "stride")!.hexes + 1);
    // Nothing else changes.
    expect(tacticFor(rogue(["mobile"]), "stab")).toEqual(tacticFor(rogue([]), "stab"));
  });
});

describe("Evasive Maneuvers", () => {
  it("+2 Defence and +2 to saves against a blow of opportunity, and nothing against any other", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6));
    ann.passives = ["evasive_maneuvers"];
    const b1 = foe(state, "b1", at(5, 7));
    const ctx = fighting(state);
    const vs = defenceOf(ann, state);
    expect(attackRoll(ctx, b1, ann, { label: "Swipe", bonus: 0, melee: true }).vs).toBe(vs);
    const plain = saveRoll(ctx, ann, 15, "Resist", { by: b1.id });
    ctx.reaction = b1.id;
    const blow = attackRoll(ctx, b1, ann, { label: "Swipe", bonus: 0, melee: true });
    expect(blow.vs).toBe(vs + 2);
    expect(blow.vsMods).toContainEqual({ name: "Evasive Maneuvers", n: 2 });
    const save = saveRoll(ctx, ann, 15, "Resist", { by: b1.id });
    expect(save.bonus).toBe(plain.bonus + 2);
    expect(save.mods).toContainEqual({ name: "Evasive Maneuvers", n: 2 });
  });
});

/** `x`, which the test needs there. */
const got = <T>(x: T | undefined): T => {
  expect(x).toBeDefined();
  return x!;
};

describe("Symbiosis", () => {
  /** Ann, a Druid, holds it; bo and cy are hurt, beside her. */
  function party() {
    const state = board();
    const druid = (id: string, pos: HexPos) => standHero(state, id, pos, { classId: "druid", level: 5, abilities: ["restore", "revitalizing_splash"], items: {} });
    const ann = druid("ann", at(5, 6));
    ann.passives = ["symbiosis"];
    const bo = druid("bo", at(6, 6));
    const cy = druid("cy", at(7, 6));
    for (const u of [ann, bo, cy]) Object.assign(u, { hp: 1, maxHp: 200 });
    return { state, ann, bo, cy };
  }
  const heals = (ctx: Ctx) => ctx.events.filter((e): e is Extract<ZoneEvent, { t: "heal" }> => e.t === "heal");
  const backs = (ctx: Ctx) => heals(ctx).filter((e) => e.what === "symbiosis");

  it("heals the holder half of what their healing ability rolled for someone else", () => {
    const { state, ann, bo } = party();
    const ctx = fighting(state);
    resolveAbility(ctx, ann, "restore", { target: bo.id });
    const given = got(heals(ctx).find((e) => e.target === "bo" && e.what === "restore"));
    expect(backs(ctx).map((e) => [e.target, e.amount])).toEqual([["ann", Math.max(1, Math.round(given.dice!.total / 2))]]);
  });

  it("gives nothing for a heal of the holder's own, nor without it", () => {
    const { state, ann, bo } = party();
    const ctx = fighting(state);
    resolveAbility(ctx, ann, "restore", { target: ann.id });
    expect(backs(ctx)).toEqual([]);
    ann.passives = [];
    resolveAbility(ctx, ann, "restore", { target: bo.id });
    expect(backs(ctx)).toEqual([]);
  });

  it("once a use, of the largest heal, and nothing for a use that heals the holder too", () => {
    const { state, ann, bo, cy } = party();
    const area = abilityArea(state, ann, "revitalizing_splash", bo.pos);
    expect(area.length).toBeGreaterThan(1);
    // Bo and cy in the splash, ann outside it.
    ann.pos = at(1, 2);
    cy.pos = got(area.find((p) => p.q !== bo.pos.q || p.r !== bo.pos.r));
    let ctx = fighting(state);
    resolveAbility(ctx, ann, "revitalizing_splash", { at: bo.pos });
    const given = heals(ctx).filter((e) => e.what === "revitalizing_splash");
    expect(given.map((e) => e.target).sort()).toEqual(["bo", "cy"]);
    const most = Math.max(...given.map((e) => e.dice!.total));
    expect(backs(ctx).map((e) => e.amount)).toEqual([Math.max(1, Math.round(most / 2))]);
    // Ann in it too: nothing back.
    ann.pos = cy.pos;
    cy.pos = at(12, 2);
    ann.cooldowns = {};
    ctx = fighting(state);
    resolveAbility(ctx, ann, "revitalizing_splash", { at: bo.pos });
    expect(heals(ctx).some((e) => e.target === "ann" && e.what === "revitalizing_splash")).toBe(true);
    expect(backs(ctx)).toEqual([]);
  });

  it("each heal that comes again on someone else heals the holder half of it", () => {
    const { state, ann, bo } = party();
    bo.conditions.push({ kind: "rejuvenating", rounds: 1, amount: 10, by: ann.id });
    ann.conditions.push({ kind: "rejuvenating", rounds: 1, amount: 10, by: ann.id });
    const ctx = fighting(state);
    regrow(ctx, bo);
    const tick = got(heals(ctx).find((e) => e.target === "bo" && e.what === "rejuvenate"));
    expect(backs(ctx).map((e) => [e.target, e.amount])).toEqual([["ann", Math.max(1, Math.round(tick.dice!.total / 2))]]);
    // Her own comes back to her with nothing more.
    regrow(ctx, ann);
    expect(backs(ctx)).toHaveLength(1);
  });
});

describe("Schooling", () => {
  function party() {
    const state = board();
    const ann = standHero(state, "ann", at(5, 6), { classId: "druid", level: 5, abilities: ["thornlash"], items: {} });
    ann.passives = ["schooling"];
    const turtle = standHero(state, "turtle", at(9, 6), { classId: "druid", level: 5, abilities: ["turtle_bite"], items: {} });
    turtle.summon = { by: ann.id };
    const b1 = foe(state, "b1", at(5, 7));
    const b2 = foe(state, "b2", at(9, 7));
    return { state, ann, turtle, b1, b2 };
  }
  const schooled = (state: ZoneState, attacker: Unit, target: Unit) => attackContext(state, attacker, target, { melee: true }).advWhy.includes("Schooling");

  it("advantage for the holder while an ally stands beside them", () => {
    const { state, ann, turtle, b1 } = party();
    expect(schooled(state, ann, b1)).toBe(false);
    turtle.pos = at(4, 6);
    expect(schooled(state, ann, b1)).toBe(true);
    // An ally down is no help.
    turtle.down = true;
    expect(schooled(state, ann, b1)).toBe(false);
  });

  it("advantage for what the holder calls while an ally stands beside it, not beside the holder", () => {
    const { state, ann, turtle, b2 } = party();
    expect(schooled(state, turtle, b2)).toBe(false);
    ann.pos = at(10, 6);
    expect(schooled(state, turtle, b2)).toBe(true);
    // Nothing for a creature the holder did not call, or once the caller lets it go.
    ann.passives = [];
    expect(schooled(state, turtle, b2)).toBe(false);
  });
});

describe("Quick with a Tune", () => {
  /** Ann, a Bard, with these abilities; a wolf to fight. */
  function start(abilities: string[], passives: Unit["passives"]) {
    let state = board();
    const ann = standHero(state, "ann", at(3, 6), { classId: "bard", level: 5, abilities, items: {} });
    ann.passives = passives;
    standEnemy(state, "wolf", at(9, 6));
    const events: ZoneEvent[] = [];
    state = must(state, { type: "dev", by: "ann", dev: { op: "start_fight" } }, events);
    return { ann: got(state.units.find((u) => u.id === "ann")), events };
  }
  const songs = (u: Unit) => u.conditions.filter((c) => c.kind.endsWith("_shanty")).map((c) => c.kind);

  it("starts the fight singing the first shanty of the holder's abilities, free and with no cooldown", () => {
    const { ann, events } = start(["dissonance", "dour_shanty", "lively_shanty"], ["quick_with_a_tune"]);
    expect(songs(ann)).toEqual(["dour_shanty"]);
    expect(ann.cooldowns.dour_shanty ?? 0).toBe(0);
    expect(events.some((e) => e.t === "used" && e.id === "ann" && e.what === "dour_shanty")).toBe(true);
    expect(songs(start(["lively_shanty"], ["quick_with_a_tune"]).ann)).toEqual(["lively_shanty"]);
  });

  it("nothing without a shanty, or without it", () => {
    expect(songs(start(["dissonance"], ["quick_with_a_tune"]).ann)).toEqual([]);
    expect(songs(start(["dour_shanty"], []).ann)).toEqual([]);
  });
});

describe("Strengthening Presence", () => {
  function party() {
    const state = board();
    const bard = (id: string, pos: HexPos) => standHero(state, id, pos, { classId: "bard", level: 5, abilities: ["dissonance"], items: {} });
    const ann = bard("ann", at(5, 6));
    ann.passives = ["strengthening_presence"];
    return { state, ann, bo: bard("bo", at(7, 6)), cy: bard("cy", at(9, 6)), b1: foe(state, "b1", at(6, 7)) };
  }
  const presence = (state: ZoneState, u: Unit) => damageShares(state, u).filter((s) => s.name === "Strengthening Presence").map((s) => s.pct);

  it("the holder and every ally within 2 hexes do 10% more damage, not foes", () => {
    const { state, ann, bo, cy, b1 } = party();
    expect([ann, bo, cy, b1].map((u) => presence(state, u))).toEqual([[10], [10], [], []]);
    // Not added up, however many hold it.
    bo.passives = ["strengthening_presence"];
    expect(presence(state, bo)).toEqual([10]);
    // Nothing from a holder who is down.
    bo.passives = [];
    ann.down = true;
    expect(presence(state, bo)).toEqual([]);
  });

  it("reaches as far as the holder's shanty does", () => {
    const { state, ann, cy } = party();
    expect(presence(state, cy)).toEqual([]);
    ann.conditions.push({ kind: "dour_shanty", rounds: 4, joined: ["x", "y"] });
    expect(presence(state, cy)).toEqual([10]);
  });
});

describe("Light of Rebuke", () => {
  const lit = (u: Unit) => u.conditions.some((c) => c.kind === "guiding_light");
  const rebukes = (ctx: Ctx) => ctx.events.flatMap((e) => (e.t === "roll" && e.roll.kind === "save" && e.roll.label === "Light of Rebuke" ? [e.roll] : []));

  it("lasts as long as Guiding Light always does", () => {
    expect(CLASS_PASSIVE_TUNING.lightOfRebuke).toBe(GUIDING_LIGHT.rounds);
  });

  it("an enemy that damages the holder saves or is lit with Guiding Light", () => {
    let failed = 0;
    let saved = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const state = board();
      const ann = hero(state, "ann", at(5, 6));
      ann.passives = ["light_of_rebuke"];
      const b1 = foe(state, "b1", at(9, 6));
      const ctx = fighting(state, seed);
      damage(ctx, ann, 1, { actor: "b1", what: "attack" });
      const [roll, more] = rebukes(ctx);
      expect(more).toBeUndefined();
      expect(roll?.id).toBe("b1");
      expect(lit(b1)).toBe(!roll?.ok);
      if (lit(b1)) failed++;
      else saved++;
    }
    expect(failed).toBeGreaterThan(0);
    expect(saved).toBeGreaterThan(0);
  });

  it("asks nothing of an ally that hurts the holder, nor of anyone when someone else is hurt", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6));
    ann.passives = ["light_of_rebuke"];
    const bo = hero(state, "bo", at(6, 6));
    foe(state, "b1", at(9, 6));
    const ctx = fighting(state);
    damage(ctx, ann, 1, { actor: "bo", what: "attack" });
    damage(ctx, bo, 1, { actor: "b1", what: "attack" });
    expect(rebukes(ctx)).toEqual([]);
  });
});

describe("Bright Beacons", () => {
  function party() {
    const state = board();
    const ann = hero(state, "ann", at(5, 6));
    ann.passives = ["bright_beacons"];
    const b1 = foe(state, "b1", at(9, 6));
    const b2 = foe(state, "b2", at(9, 8));
    b1.conditions.push({ kind: "guiding_light", rounds: 3 });
    return { state, ann, b1, b2 };
  }
  const beaconed = (state: ZoneState, attacker: Unit, target: Unit) => attackContext(state, attacker, target, { melee: true }).advWhy.includes("Bright Beacons");

  it("an enemy lit by Guiding Light makes every attack with disadvantage, the holder up or down", () => {
    const { state, ann, b1, b2 } = party();
    fighting(state);
    expect(beaconed(state, b1, ann)).toBe(true);
    expect(attackContext(state, b1, ann, { melee: true }).adv).toBe(-1);
    expect(beaconed(state, b2, ann)).toBe(false);
    ann.down = true;
    expect(beaconed(state, b1, ann)).toBe(true);
    // Its saves are its own.
    expect(saveRoll(fighting(state), b1, 10, "test", { by: "ann" }).adv).toBe(0);
  });

  it("an enemy lit by Guiding Light glows a hex round it in the dark", () => {
    const { state, ann, b1, b2 } = party();
    state.options.biome = "caves";
    const glows = (u: Unit) => lightSources(state).some((s) => s.at.q === u.pos.q && s.at.r === u.pos.r && s.radius === CLASS_PASSIVE_TUNING.brightBeacons);
    expect(glows(b1)).toBe(true);
    expect(glows(b2)).toBe(false);
    ann.down = true;
    expect(glows(b1)).toBe(true);
    ann.passives = [];
    expect(glows(b1)).toBe(false);
  });
});

describe("Thick Shields", () => {
  it("+2 Defence while the holder has any shield, and nothing without one", () => {
    const state = board();
    const ann = standHero(state, "ann", at(5, 6), { classId: "warden", level: 5, abilities: ["bash"], items: {} });
    const plain = defenceOf(ann, state);
    ann.passives = ["thick_shields"];
    expect(defenceOf(ann, state)).toBe(plain);
    ann.conditions.push({ kind: "bolstered", rounds: 2, amount: 1 });
    const shielded = defenceOf(ann, state);
    ann.passives = [];
    expect(shielded).toBe(defenceOf(ann, state) + CLASS_PASSIVE_TUNING.thickShields);
  });
});

describe("Sturdy", () => {
  it("nothing moves the holder by force, and it is told why", () => {
    const state = board();
    const ann = standHero(state, "ann", at(5, 6), { classId: "warden", level: 5, abilities: ["bash"], items: {} });
    ann.passives = ["sturdy"];
    const b1 = foe(state, "b1", at(4, 6));
    const ctx = fighting(state);
    const hp = ann.hp;
    expect(push(ctx, b1.pos, ann, b1.id)).toBe("heavy");
    expect(ann.pos).toEqual(at(5, 6));
    expect(ann.hp).toBe(hp);
    expect(ctx.events).toContainEqual({ t: "heavy", id: "ann", why: "Sturdy" });
    // Without it, the same shove moves her.
    ann.passives = [];
    expect(push(ctx, b1.pos, ann, b1.id)).toBe("moved");
    expect(ann.pos).not.toEqual(at(5, 6));
  });
});

const drowning = (u: Unit, stacks = 1) => u.conditions.push({ kind: "drowning", rounds: 3, amount: stacks });
const stacksOf = (u: Unit) => u.conditions.find((c) => c.kind === "drowning")?.amount ?? 0;

describe("Hit Them While They Drown", () => {
  function party() {
    const state = board();
    const ann = hero(state, "ann", at(5, 6));
    ann.passives = ["hit_them_while_they_drown"];
    const bo = hero(state, "bo", at(5, 8));
    const turtle = hero(state, "turtle", at(6, 6));
    turtle.summon = { by: ann.id };
    const b1 = foe(state, "b1", at(9, 6));
    const b2 = foe(state, "b2", at(9, 8));
    drowning(b1);
    return { state, ann, bo, turtle, b1, b2 };
  }
  const hits = (state: ZoneState, attacker: Unit, target: Unit) => attackContext(state, attacker, target, { melee: true }).advWhy.includes("Hit Them While They Drown");

  it("the holder and the creatures they call have advantage on attacks against anyone Drowning", () => {
    const { state, ann, bo, turtle, b1, b2 } = party();
    expect(hits(state, ann, b1)).toBe(true);
    expect(attackContext(state, ann, b1, { melee: true }).adv).toBe(1);
    expect(hits(state, turtle, b1)).toBe(true);
    expect(hits(state, ann, b2)).toBe(false);
    expect(hits(state, bo, b1)).toBe(false);
  });

  it("anyone Drowning makes the saves the holder or their creatures ask for with disadvantage", () => {
    const { state, b1, b2 } = party();
    const ctx = fighting(state);
    expect(saveRoll(ctx, b1, 10, "test", { by: "ann" }).advWhy).toContain("Hit Them While They Drown");
    expect(saveRoll(ctx, b1, 10, "test", { by: "turtle" }).adv).toBe(-1);
    expect(saveRoll(ctx, b1, 10, "test", { by: "bo" }).adv).toBe(0);
    expect(saveRoll(ctx, b1, 10, "test").adv).toBe(0);
    expect(saveRoll(ctx, b2, 10, "test", { by: "ann" }).adv).toBe(0);
  });
});

describe("Pulled Down Together", () => {
  function party() {
    const state = board();
    const ann = hero(state, "ann", at(5, 6));
    ann.passives = ["pulled_down_together"];
    const b1 = foe(state, "b1", at(9, 6));
    const b2 = foe(state, "b2", at(10, 6));
    const b3 = foe(state, "b3", at(11, 6));
    return { state, ann, b1, b2, b3 };
  }
  const kill = (ctx: Ctx, u: Unit) => damage(ctx, u, 1000, { actor: "ann", what: "attack" });

  it("an enemy that dies Drowning gives the nearest other enemy within 2 hexes a stack, the holder up or down", () => {
    const { state, ann, b1, b2, b3 } = party();
    drowning(b1, 3);
    drowning(b2);
    ann.down = true;
    const ctx = fighting(state);
    kill(ctx, b1);
    expect(b1.down).toBe(true);
    expect(stacksOf(b2)).toBe(1 + CLASS_PASSIVE_TUNING.pulledDownTogether.stacks);
    expect(stacksOf(b3)).toBe(0);
  });

  it("passes nothing on from one not Drowning, nor to one too far, nor twice for two holders", () => {
    const { state, b1, b2, b3 } = party();
    hero(state, "bo", at(5, 8)).passives = ["pulled_down_together"];
    b2.pos = at(14, 6);
    b3.pos = at(9, 7);
    const ctx = fighting(state);
    kill(ctx, b2);
    drowning(b1);
    b3.pos = at(15, 6);
    kill(ctx, b1);
    expect(stacksOf(b3)).toBe(0);
    b3.pos = at(9, 7);
    const c = foe(state, "c", at(9, 5));
    drowning(c);
    inAFight(state, c.id);
    kill(ctx, c);
    expect(stacksOf(b3)).toBe(1);
  });
});

describe("Protective Aura", () => {
  it("the holder and every ally within 2 hexes get +1 to saves, a hex further with Greater Auras", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6));
    ann.passives = ["protective_aura"];
    const near = hero(state, "near", at(7, 6));
    const far = hero(state, "far", at(8, 6));
    const b1 = foe(state, "b1", at(5, 7));
    fighting(state);
    const give = { name: "Protective Aura", n: CLASS_PASSIVE_TUNING.protectiveAura.saves };
    expect(auraSaves(state, ann)).toEqual([give]);
    expect(auraSaves(state, near)).toEqual([give]);
    expect(auraSaves(state, far)).toEqual([]);
    expect(auraSaves(state, b1)).toEqual([]);
    ann.passives = ["protective_aura", "greater_auras"];
    expect(auraSaves(state, far)).toEqual([give]);
  });
});

describe("Burning Fury", () => {
  function party() {
    const state = board();
    const ann = hero(state, "ann", at(5, 6));
    ann.passives = ["burning_fury"];
    const b1 = foe(state, "b1", at(5, 7));
    return { state, ann, b1 };
  }
  const burning = (u: Unit) => {
    const c = u.conditions.find((x) => x.kind === "burning");
    return c ? dotStacks(c) : [];
  };
  /** The first seed from which `roll` comes out as `wanted`, with what it left. */
  function until(wanted: (r: Roll) => boolean, roll: (ctx: Ctx, ann: Unit, b1: Unit) => Roll) {
    for (let seed = 1; seed < 500; seed++) {
      const { state, ann, b1 } = party();
      const ctx = fighting(state, seed);
      if (wanted(roll(ctx, ann, b1))) return { ann, b1 };
    }
    throw new Error("no such roll");
  }

  it("a critical hit with a blow that does damage sets the enemy Burning, hotter with Wisdom", () => {
    const { ann, b1 } = until((r) => r.crit, (ctx, ann, b1) => attackRoll(ctx, ann, b1, { label: "Bash", bonus: 0, melee: true, harms: true }));
    const what = "target_effect.tick";
    const tick = Math.max(1, Math.round(grown(dotScales(what, "burning", "wis"), what, ann, EFFECT_TICK.burning)));
    expect(burning(b1).map((s) => s.tick)).toEqual([tick]);
  });

  it("a critical failure on a save against damage adds a stack", () => {
    const { b1 } = until((r) => r.kept === 1, (ctx, ann, b1) => {
      addStacks(ctx, b1, "burning", 1);
      return saveRoll(ctx, b1, 15, "Resist Bash", { by: ann.id, harms: true });
    });
    expect(burning(b1)).toHaveLength(1 + CLASS_PASSIVE_TUNING.burningFury);
  });

  it("nothing for a critical that decides no damage: a Shove, a save against what a blow leaves", () => {
    const hit = until((r) => r.crit, (ctx, ann, b1) => attackRoll(ctx, ann, b1, { label: "Shove", bonus: 0, melee: true }));
    expect(burning(hit.b1)).toEqual([]);
    const save = until((r) => r.kept === 1, (ctx, ann, b1) => saveRoll(ctx, b1, 15, "Resist Bash", { by: ann.id, against: "prone" }));
    expect(burning(save.b1)).toEqual([]);
  });
});

describe("Gale", () => {
  it("a Shove reaches enemies within 5 hexes in sight, a ranged attack, and knocks back from there", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6));
    const b1 = foe(state, "b1", at(5, 9));
    fighting(state);
    expect(checkCommon(state, ann, "shove", { target: b1.id }, null)).toBe("You have to be next to it.");
    ann.passives = ["gale"];
    expect(shoveOf(ann)).toEqual({ range: CLASS_PASSIVE_TUNING.gale, stat: "int" });
    expect(checkCommon(state, ann, "shove", { target: b1.id }, null)).toBeNull();
    const far = foe(state, "far", at(5, 12));
    expect(checkCommon(state, ann, "shove", { target: far.id }, null)).toMatch(/within 5 hexes/);
    for (let seed = 1; seed < 200; seed++) {
      const s = board();
      const a = hero(s, "ann", at(5, 6));
      a.passives = ["gale"];
      // Straight down one of the six ways from her (SE), so the knock is unambiguous: a foe off that line is knocked
      // along the exact line from her through it (combat.ts shoveStep).
      const b = foe(s, "b1", { q: a.pos.q, r: a.pos.r + 3 });
      const ctx = fighting(s, seed);
      doCommon(ctx, a, "shove", { target: b.id }, null);
      const roll = ctx.events.find((e): e is Extract<ZoneEvent, { t: "roll" }> => e.t === "roll" && e.roll.label === "Shove")?.roll;
      if (!roll?.ok) continue;
      expect(b.pos).toEqual({ q: a.pos.q, r: a.pos.r + 4 });
      return;
    }
    throw new Error("no shove landed");
  });

  it("a Gale's shove from off the six straight lines goes along the exact line from her through the target", () => {
    // Off every straight line from her, where the nearest of the six ways (directionToward) and the exact line part.
    const offset = { q: -2, r: 4 };
    for (let seed = 1; seed < 200; seed++) {
      const s = board();
      const a = hero(s, "ann", at(5, 6));
      a.passives = ["gale"];
      const where = { q: a.pos.q + offset.q, r: a.pos.r + offset.r };
      const b = foe(s, "b1", where);
      const ctx = fighting(s, seed);
      doCommon(ctx, a, "shove", { target: b.id }, null);
      const roll = ctx.events.find((e): e is Extract<ZoneEvent, { t: "roll" }> => e.t === "roll" && e.roll.label === "Shove")?.roll;
      if (!roll?.ok) continue;
      const exact = lineThrough(where, { q: 2 * where.q - a.pos.q, r: 2 * where.r - a.pos.r }, 1)[0]!;
      expect(b.pos).toEqual(exact);
      expect(b.pos).toEqual(shoveStep(a.pos, where));
      // The nearest of the six ways would have sent it somewhere else, so this is not the old rule.
      expect(b.pos).not.toEqual(shoveDest(a.pos, where));
      return;
    }
    throw new Error("no shove landed");
  });

  it("what a Gale's shove knocks into a wall is hurt more with Intelligence, not Strength", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6));
    ann.stats = { ...ann.stats!, str: 0, int: 10 };
    fighting(state);
    expect(forceDamage(state, 10, ann.id, shoveOf(ann).stat)).toBe(10);
    ann.passives = ["gale"];
    expect(forceDamage(state, 10, ann.id, shoveOf(ann).stat)).toBeGreaterThan(10);
  });
});

describe("Sheer Cold and Frozen", () => {
  it("saves against being Frozen by the holder are made against +2, and nothing else is", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6));
    ann.passives = ["sheer_cold"];
    const b1 = foe(state, "b1", at(5, 7));
    const ctx = fighting(state);
    expect(saveRoll(ctx, b1, 13, "Resist", { by: ann.id, against: "frozen" }).vs).toBe(13 + CLASS_PASSIVE_TUNING.sheerCold);
    expect(saveRoll(ctx, b1, 13, "Resist", { by: ann.id, against: "stunned" }).vs).toBe(13);
  });

  it("a Frozen enemy takes 20% more damage, and attacks on it have advantage", () => {
    const state = board();
    const ann = hero(state, "ann", at(5, 6));
    const b1 = foe(state, "b1", at(5, 7));
    const ctx = fighting(state);
    b1.conditions.push({ kind: "frozen", rounds: 1 });
    expect(damage(ctx, b1, 10, { actor: ann.id, what: "bash" })).toBe(10 + Math.floor((10 * FROZEN_MORE_PCT) / 100));
    expect(attackContext(state, ann, b1, { melee: true }).adv).toBeGreaterThan(0);
    expect(turnLost(b1)).toBe("frozen");
  });
});
