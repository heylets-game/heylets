// Scenes made up on asking, from the game's own data: any ability, condition or figure, with none written for it. The
// board, who uses it, on whom and from how far are worked out from what the ability says of itself, and the rules are
// asked which of the ways it might be aimed they take. A new ability has a scene the moment it is in the game's data.

import { hexDistance, type HexPos } from "@heylets/core";
import { classAbilities, CLASSES } from "../../../../packages/world/src/test/replay";
import { ABILITIES, ENEMIES, HERO_CLASSES, WEAPONS } from "../../../../packages/world/src/content";
import { CONDITION_INFO } from "../../../../packages/world/src/zone/conditiontext";
import { ENEMY_ABILITIES } from "../../../../packages/world/src/zone/enemyabilities";
import { span } from "../../../../packages/world/src/zone/geometry";
import { FORMS, SUMMON_CALLS, SUMMONS, tacticOf } from "../../../../packages/world/src/zone/kit";
import { effectOf, spreadOf } from "../../../../packages/world/src/zone/spec";
import { FIELD_KINDS, type Condition, type UnitCondition, type ZoneEvent, type ZoneState } from "../../../../packages/world/src/zone/types";
import { at, comesOut, common, doAct, field, fight, foe, hero, make, nextTurn, put, strike, unitOf, use, walk, type Act, type AimedAt, type Outcome, type Scene } from "./board";

export interface How {
  /** Who uses it: a class, or a kind of enemy. The first that has it, left out. */
  by?: string;
  outcome?: Outcome;
  /** Rounds that go by after it, to see what lasts. */
  rounds?: number;
}

// ---------- which way to aim it ----------

/** The most throws of the dice an aim is given to show what it does, while one is being picked. */
const TRIES = 25;
/** What says that an ability did something, and not only that it was used. */
const DONE: ReadonlySet<ZoneEvent["t"]> = new Set(["hit", "heal", "surface", "weather", "shoved", "dragged", "blinked", "jumped", "summoned", "tick", "dived", "changed", "condition", "vigor", "skip", "reeled", "laughed", "hull_crushed"]);

/**
 * The first of these acts the rules take and that comes to something: with what was asked of it, or (nothing asked) a
 * plain hit where it can hit at all. Not asked, and never more than used: the first they took.
 */
function pick(state: ZoneState, tries: Act[], what: string, outcome?: Outcome): Act | string {
  let why = "";
  const allowed: { act: Act; events: ZoneEvent[] }[] = [];
  for (const act of tries) {
    const done = doAct(state, act, 1);
    if (typeof done === "string") why ||= done;
    else allowed.push({ act, events: done.events });
  }
  /** Those whose first throw shows them to be blows, of which it is asked how they land. */
  const blows = allowed.filter(({ events }) => events.some((e) => e.t === "hit" || e.t === "miss" || (e.t === "roll" && e.roll.kind !== "initiative")));
  const search = (among: typeof allowed, until: NonNullable<Act["until"]>, throws: number) => {
    for (const { act } of among) {
      const done = doAct(state, { ...act, until }, throws);
      if (typeof done !== "string") return { ...act, until, dice: done.dice };
    }
    return null;
  };
  // (Asked for a natural 20, or a miss that is rare, it is given longer.)
  if (outcome) return search(blows.slice(0, 4), comesOut(outcome, what), 150) ?? (allowed.length > 0 ? `It never comes out as a ${outcome}.` : why);
  const does = (events: ZoneEvent[]) => events.some((e) => DONE.has(e.t));
  return search(blows, comesOut("hit", what), TRIES) ?? search(allowed.filter((a) => does(a.events)), does, 1) ?? search(allowed, does, TRIES) ?? allowed[0]?.act ?? why;
}

/** Somewhere to stand on the field. */
const spots: HexPos[] = Array.from({ length: 12 * 16 }, (_, i) => at(i % 16, Math.floor(i / 16)));

/** The ways something might be aimed: at its likeliest first. `away`: it is a blow and then off to a hex, which has to be said with its target. */
function aims(state: ZoneState, me: string, hexes: number, away = false): AimedAt[] {
  const from = unitOf(state, me);
  const others = state.units.filter((u) => u.side !== from.side && !u.down);
  const friends = state.units.filter((u) => u.side === from.side && u.id !== me && !u.down);
  const open = spots.filter((p) => !state.units.some((u) => span(u).some((s) => s.q === p.q && s.r === p.r)));
  const byNear = (to: HexPos) => [...open].sort((a, b) => hexDistance(a, to) - hexDistance(b, to));
  const first = others[0];
  const row = first ? byNear(first.pos) : [];
  /** Hexes that touch, for something laid down one at a time. */
  const chain = row.slice(0, 1);
  for (const p of row) if (chain.length < hexes && !chain.includes(p) && chain.some((c) => hexDistance(c, p) === 1)) chain.push(p);
  return [
    { hexes: others.slice(0, hexes).map((u) => u.pos) },
    ...others.map((u) => ({ hexes: [u.pos] })),
    ...(first && away ? byNear(from.pos).slice(6, 9).map((p) => ({ target: first.id, at: p })) : []),
    ...others.map((u) => ({ target: u.id })),
    ...others.map((u) => ({ at: u.pos })),
    { hexes: chain },
    ...friends.map((u) => ({ target: u.id })),
    {},
    { target: me },
    ...byNear(from.pos).slice(0, 6).map((p) => ({ at: p })),
    ...(first ? byNear(first.pos).slice(0, 12).map((p) => ({ at: p })) : []),
    ...(first ? byNear(first.pos).slice(0, 12).map((p) => ({ hexes: [p] })) : []),
  ];
}

const middle = (a: HexPos, b: HexPos): HexPos => ({ q: Math.round((a.q + b.q) / 2), r: Math.round((a.r + b.r) / 2) });
const ANN = at(6, 6);
/** Whoever stands `n` hexes off from Ann along the row. */
const off = (n: number) => at(6 + n, 6);
/** How far off to stand, to be reached `range` hexes away: near enough to see both. */
const apart = (range: number) => Math.max(1, Math.min(range, 3));

// ---------- a hero's ability ----------

/** The class whose hero has it: by their weapon, their class, a form they take or a creature they call. */
const classFor = (ability: string) => CLASSES.find((c) => classAbilities(c).includes(ability));
const weaponFor = (ability: string) => Object.values(WEAPONS).find((w) => w.abilities.includes(ability))?.id;
/** What comes first for one that no hero has of their own: the ability that calls the creature that has it, or takes the form. */
function firstUse(ability: string): { ability: string; creature?: string } | null {
  const creature = Object.keys(SUMMONS).find((k) => SUMMONS[k].abilities.includes(ability));
  const form = Object.keys(FORMS).find((k) => FORMS[k as keyof typeof FORMS].abilities.includes(ability));
  const by = Object.keys(ABILITIES).find((id) => {
    const call = effectOf(tacticOf(id), "callAlly")?.call;
    return creature ? !!call && SUMMON_CALLS[call].includes(creature) : !!form && effectOf(tacticOf(id), "form")?.form === form;
  });
  return by ? { ability: by, creature } : null;
}

function heroAbility(ability: string, how: How): Scene {
  const def = ABILITIES[ability];
  const before = classFor(ability) ? null : firstUse(ability);
  const uses = before ? [before.ability, ability] : [ability];
  const classId = how.by ?? classFor(uses[0]) ?? CLASSES[0];
  if (!CLASSES.includes(classId)) throw new Error(`There is no class "${classId}".`);
  const tactic = tacticOf(ability);
  const close = tactic.reach === "melee" && !tactic.leap || tactic.shape === "burst" || tactic.shape === "adjacent" || tactic.shape === "arc" || !!before;
  const gap = close ? 1 : apart(tactic.range);
  const board = (lit: boolean) => {
    const state = field();
    hero(state, "ann", classId, ANN, uses, { holds: weaponFor(ability) });
    hero(state, "bob", classId === "paladin" ? "rogue" : "paladin", at(5, 7));
    foe(state, "foe", "bandit", off(gap));
    foe(state, "second", "bandit", at(6 + gap, 7));
    foe(state, "third", "wolf", off(gap + 1));
    const begun = fight(state);
    // Hurt, so that a heal shows, and with something on them to be cleansed.
    for (const id of ["ann", "bob"]) {
      const u = unitOf(begun, id);
      Object.assign(u, { hp: Math.ceil(u.maxHp * 0.5) });
    }
    if (lit) for (const id of ["foe", "second"]) unitOf(begun, id).conditions.push({ kind: "guiding_light", rounds: 6 });
    return begun;
  };
  // (One that puts lights out has some to put out.)
  const lit = !!effectOf(tactic, "newMoon");
  let state = board(lit);
  const acts: Act[] = [];
  let me = "ann";
  for (const id of uses) {
    const tries = aims(state, me, tacticOf(id).places ?? 1, !!effectOf(tacticOf(id), "blink")).map((aim) => use(me, id, aim));
    const act = pick(state, tries, id, id === ability ? how.outcome : undefined);
    if (typeof act === "string") throw new Error(`${ABILITIES[id].name}: ${act}`);
    acts.push(act);
    state = (doAct(state, act) as { after: ZoneState }).after;
    const called = state.units.find((u) => before?.creature && u.kind === before.creature);
    if (!called || me === called.id) continue;
    // What was called is put down beside whoever it is to go for, where there is room for all of it.
    me = called.id;
    for (const at of spots) {
      const down: Act = { does: { type: "dev", by: "ann", dev: { op: "place", unit: me, at } } };
      const done = doAct(state, down);
      if (typeof done === "string" || !span(unitOf(done.after, me)).some((p) => hexDistance(p, unitOf(state, "foe").pos) === 1)) continue;
      acts.push(down);
      state = done.after;
      break;
    }
  }
  return { about: `${def.name}, by a ${HERO_CLASSES.find((c) => c.id === classId)!.name}`, look: middle(ANN, off(gap)), board: () => board(lit), acts: [...acts, ...lasting(how)] };
}

const lasting = (how: How): Act[] => Array.from({ length: how.rounds ?? 0 }, () => nextTurn(true));

// ---------- an enemy's ----------

function enemyAbility(ability: string, how: How): Scene {
  const def = ENEMY_ABILITIES[ability];
  const kind = how.by ?? Object.keys(ENEMIES).find((k) => ENEMIES[k].abilities.includes(ability)) ?? "brute";
  if (!ENEMIES[kind]) throw new Error(`There is no enemy "${kind}".`);
  const { reach } = def;
  const range = "range" in reach && typeof reach.range === "number" ? reach.range : 2;
  const spread = spreadOf(def)?.shape;
  const near = (reach.kind === "single" && reach.melee && !reach.leap) || reach.kind === "around" || spread === "sweep" || reach.kind === "self" || reach.kind === "allies" || !!def.aura;
  const board = (gap: number) => {
    const state = field();
    hero(state, "ann", "paladin", ANN, ["bash"]);
    hero(state, "bob", "rogue", at(5, 5));
    hero(state, "cat", "mage", at(5, 7));
    foe(state, "foe", kind, off(gap), { abilities: [ability] });
    foe(state, "second", "bandit", at(6 + gap + 2, 5));
    const begun = fight(state);
    Object.assign(unitOf(begun, "second"), { hp: 200 });
    for (const u of begun.units) if (u.side === "hero") Object.assign(u, { hp: 400, maxHp: 400 });
    return begun;
  };
  const about = `${def.name}, by a ${ENEMIES[kind].name}`;
  // (One it is, and does not do: it stands there, and someone walks through it.)
  if (def.aura) return { about, look: middle(ANN, off(2)), board: () => board(2), acts: [walk("bob", at(6, 5)), ...lasting({ rounds: how.rounds ?? 1 })] };
  let said = "";
  // As near as it wants to be, or (a big one needs the room, a leap a run at it) further off; and only then from out of reach.
  for (const anywhere of [false, true])
    for (let gap = near ? 1 : apart(range); gap <= 4; gap++) {
      const state = board(gap);
      if (span(unitOf(state, "foe")).some((p) => state.units.some((u) => u.side === "hero" && hexDistance(u.pos, p) === 0))) continue;
      const act = pick(state, aims(state, "foe", 1).map((aim) => strike("foe", ability, aim, undefined, anywhere)), ability, how.outcome);
      if (typeof act === "string") said ||= act;
      else return { about, look: middle(ANN, off(gap)), board: () => board(gap), acts: [act, ...lasting(how)] };
    }
  throw new Error(`${def.name}: ${said}`);
}

/** Any ability, a hero's or an enemy's (`by` says whose, where both have one of that id). */
export function abilityScene(ability: string, how: How = {}): Scene {
  if (ENEMY_ABILITIES[ability] && (!ABILITIES[ability] || (how.by && ENEMIES[how.by]))) return enemyAbility(ability, how);
  if (ABILITIES[ability]) return heroAbility(ability, how);
  throw new Error(`There is no ability "${ability}".`);
}

// ---------- a condition ----------

/** What a condition needs said of it to be drawn, besides its turns. */
const amounts: Partial<Record<Condition, Partial<UnitCondition>>> = {
  bolstered: { amount: 40 },
  water_elemental: { amount: 40 },
  bleeding: { amount: 3 },
  burning: { amount: 3 },
  ...Object.fromEntries(FIELD_KINDS.map((k) => [k, { amount: 2 }])),
};

/** A condition on a hero and an enemy beside each other: it goes on, a round or more goes by, and it comes off. */
export function conditionScene(kind: Condition, how: How = {}): Scene {
  if (!CONDITION_INFO[kind]) throw new Error(`There is no condition "${kind}".`);
  const both = (over: Partial<UnitCondition>) =>
    make((s) => {
      for (const id of ["ann", "foe"]) {
        const held = kind === "fettered" ? { at: unitOf(s, id).pos } : {};
        const act = put(id, kind, { ...amounts[kind], ...held, ...over }).does;
        if (typeof act === "object" && act.type === "make") act.so(s);
      }
    });
  return {
    about: `${CONDITION_INFO[kind].name}, on a hero and on an enemy`,
    look: at(7, 6),
    far: 9,
    board() {
      const state = field();
      hero(state, "ann", "paladin", at(6, 6), ["bash"], { hp: 400, maxHp: 400 });
      foe(state, "foe", "bandit", at(8, 6));
      return fight(state);
    },
    acts: [both({ rounds: 9 }), walk("foe", at(8, 7)), ...lasting({ rounds: how.rounds ?? 1 }), both({ rounds: 0 })],
  };
}

// ---------- a figure ----------

/** A class or a kind of enemy through what every one of them does: it walks up, strikes, is struck, and goes down (a hero is then helped up). */
export function figureScene(kind: string): Scene {
  const enemy = !CLASSES.includes(kind);
  if (enemy && !ENEMIES[kind]) throw new Error(`There is no class or enemy "${kind}".`);
  const weapon = Object.values(WEAPONS).find((w) => w.classId === kind);
  const [me, them] = enemy ? ["foe", "ann"] : ["ann", "foe"];
  const own = enemy ? ENEMIES[kind].abilities.filter((a) => ENEMY_ABILITIES[a] && !ENEMY_ABILITIES[a].aura) : weapon?.abilities ?? [];
  const board = () => {
    const state = field();
    hero(state, "ann", enemy ? "paladin" : kind, at(6, 6), enemy ? ["bash"] : own, { hp: 400, maxHp: 400 });
    hero(state, "bob", "druid", at(5, 7), [], { hp: 400, maxHp: 400 });
    foe(state, "foe", enemy ? kind : "bandit", at(10, 6));
    return fight(state);
  };
  const acts: Act[] = [];
  let state = board();
  const go = (act: Act | string) => {
    const done = typeof act === "string" ? act : doAct(state, act);
    if (typeof done === "string") return false;
    acts.push(act as Act);
    state = done.after;
    return true;
  };
  const beside = (col: number[]) => col.some((c) => go(walk(me, at(c, 6))));
  beside(enemy ? [7, 8, 9] : [9]);
  for (const id of own) if (go(pick(state, aims(state, me, 1).map((aim) => (enemy ? strike(me, id, aim, undefined, true) : use(me, id, aim))), id))) break;
  const blow = (): Act | string => (enemy ? pick(state, [use("ann", "bash", { target: "foe" })], "bash") : pick(state, [strike(them, "slash", { target: me }, undefined, true)], "slash"));
  // (Its blow may have thrown them apart.)
  if (enemy) go(make((s) => void Object.assign(unitOf(s, "ann"), { pos: spots.find((p) => span(unitOf(s, "foe")).some((q) => hexDistance(p, q) === 1) && !s.units.some((u) => u.id !== "ann" && span(u).some((q) => hexDistance(p, q) === 0)))! })));
  go(blow());
  go(make((s) => void (unitOf(s, me).hp = 1)));
  go(blow());
  if (!enemy) {
    const by = unitOf(state, "ann").pos;
    for (const p of spots.filter((p) => hexDistance(p, by) === 1)) if (go(walk("bob", p))) break;
    go(common("bob", "help", { target: "ann" }));
  }
  return { about: enemy ? `${ENEMIES[kind].name}, in a fight` : `${HERO_CLASSES.find((c) => c.id === kind)!.name}, in a fight`, look: at(8, 6), board, acts };
}
