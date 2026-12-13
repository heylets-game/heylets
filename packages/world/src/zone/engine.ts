// The small moves every rule is built from: a condition put on or taken
// off, damage dealt, someone healed, an attack or a save rolled. Each one
// changes the state in the context and adds what happened to its events.

import { hexDistance, posKey, type HexPos, type StatKey } from "@heylets/core";
import { tileAt } from "../map";
import type { Rng } from "../rng";
import { covers, elevOf, extraOf, gap, gapTo, inFight, meet, nearOf, traitOf, span } from "./geometry";
import { ABILITIES, ENEMIES, EFFECT_TICK, DEEP_CUTS_DAMAGE, FESTERING_HEAL_PCT, FROZEN_MORE_PCT, VENOM_PCT, GUARDED_CUT_PCT, type Element, STACKING, STACK_TURNS, SUNDERED_DEFENCE, WEAKENED_SAVES, isSpent, isStacking, type Inflict, type SpentEffect, type StackingEffect } from "../content";
import { STAT_LABEL } from "../progression";
import { ENEMY_ABILITIES } from "./enemyabilities";
import { GEAR_TRAITS, TRAITS, traitAdds, type FirstRoll, type GearTrait } from "../gearstats";
import { react } from "./traitreactions";
import { GEAR_PASSIVES, PASSIVE_TUNING, SHIELD_CUT, type GearPassive, type PassiveGrows } from "../gear";
import { auraReachOf, passiveDef, passiveDefs, type PassiveId } from "../classpassives";
import { grown } from "./abilityscale";
import { drown } from "./drowning";
import { endForm, formOf, soakForm } from "./forms";
import { AQUEOUS, AURAS, AURA_GIVES, CONDITION_BONUS, CONDITION_INFO, type ConditionBonus, growsWith, CORAL_ARMOR, dotStacks, ENEMY_KIT, SUMMONS, STONE_WALL, SHIELD_SET_ASIDE, THROWABLES, WEATHER, enemyDefence, enemyRegen, enemySave, enemyTick, tacticOf, unitTier, weatherRule } from "./kit";
import { inDark } from "./light";
import { CRIT_BASE, scaled, HERO_ROLLS, STAT_EDGES, critMultiplier, d20, landing, rangeFor, heroDefence, rollLanded, rollShown, statEdge, statOf, type StatEdge } from "./rules";

/**
 * The base damage of the ability a blow is from, what the stats on how it lands are a share of (rules.ts STAT_EDGES):
 * the ability by its id (Blow `what`): a hero's, or an enemy's tier-1 damage (an Earthquake's aftershock counts as the
 * Earthquake). 0 for a blow from no ability.
 */
const blowBase = (blow: Blow): number =>
  ENEMY_ABILITIES[blow.what]?.damage ??
  // Something thrown (`throw:<item>`): its own base damage (kit.ts ThrowableDef `damage`), as an ability's.
  (blow.what.startsWith("throw:") ? THROWABLES[blow.what.slice(6) as Throwable]?.damage : undefined) ??
  ABILITIES[blow.what]?.damage ??
  0;
import { songDefence, songHit, windward } from "./song";
import type { ApSpent, TurnBegun } from "./metrics";
import type { Budget, Condition, ConditionPart, DotStack, Landed, LandedBy, Roll, RollMod, Rolled, StackSource, Throwable, Unit, UnitCondition, ZoneEffect, ZoneEvent, ZoneOwed, ZoneState } from "./types";

/** This unit's budget, if it is in the middle of its turn in a fight: acting now and not done. */
export function liveBudget(state: ZoneState, unit: Unit): Budget | undefined {
  const enc = state.encounter;
  return enc && enc.acting.includes(unit.id) && !enc.done.includes(unit.id) ? enc.budgets[unit.id] : undefined;
}

export interface Ctx {
  state: ZoneState;
  rng: Rng;
  events: ZoneEvent[];
  effects: ZoneEffect[];
  /** Gold owed for what is being done (ZoneStep `owed`). */
  owed?: ZoneOwed;
  /**
   * Called after each step a unit takes, by the reducer: has it walked into a fight? Returns true to
   * stop it there. `flush` writes out the steps taken so far, so what follows is told in order.
   */
  onStep?: (unit: Unit, flush: () => void) => boolean;
  /**
   * Set while an action that starts a fight, or joins one, is done (zone.ts opening): what it leaves takes hold on
   * whoever it touches, as the fight it opens begins, though nobody is in it yet (takesHold).
   */
  opening?: boolean;
  /** Where each turn begun in this step began among its events, and whose it is: for the combat metrics (metrics.ts). */
  begun?: TurnBegun[];
  /** AP spent in this step, by whom, and where among its events (the action or turn it went on began): for the combat metrics. */
  spent?: ApSpent[];
  /** Piper's Call: the abilities (`<unit id>:<ability>`) that have already given someone a stack of Inspired this action. */
  /** BLOW_BONUSES: the ones (`<kind>:<unit id>:<ability>`) already spent on a foe this action. */
  boosted?: Set<string>;
  piped?: Set<string>;
  /** Reactions that go off once each use of an ability (TraitReaction `once: "ability"`) and have this action: `<unit id>:<source>:<ability>`. */
  reacted?: Set<string>;
  /** The id of whoever is striking a blow of opportunity now (combat.ts provoke): what their gear makes of it (TraitDef `opportunity`). */
  reaction?: string;
  /**
   * Set while a unit uses an ability (combat.ts useAbility): the largest heal it has given anyone else with it so far,
   * and whether it has healed its user, for what the user holds that heals them back after (PassiveDef `healsBack`).
   */
  mending?: { by: string; most: number; self: boolean };
}

export const has = (unit: Unit, kind: Condition): boolean => unit.conditions.some((c) => c.kind === kind);

/** Whether a unit holds a piece with this passive (gear.ts GEAR_PASSIVES): a shield in the off hand, or a weapon in both. */
export const holds = (unit: Pick<Unit, "passives"> | undefined, passive: GearPassive): boolean => !!unit?.passives?.includes(passive);

export function removeCondition(unit: Unit, kind: Condition): void {
  unit.conditions = unit.conditions.filter((c) => c.kind !== kind);
}

/**
 * Put a condition on a unit, or lengthen the one it has. Something soaked cannot be set burning.
 * `amount`: a shield's points (Bolstered), or the AP a Reeling takes; a bigger one replaces a smaller.
 * `told`: what to say of it in the event that tells of it: what of the moment is in it (`mods`, those that add or take
 * something), to be shown; for one counted in stacks by its `amount` (Drowning), how many this lays (`added`) and what
 * laid them (`from`), for the combat metrics.
 */
export function addCondition(ctx: Ctx, unit: Unit, kind: Condition, rounds: number, amount?: number, at?: HexPos, told?: { mods?: RollMod[]; added?: number; from?: StackSource }): void {
  // Bleeding and Burning come in stacks that last as long as they always do, whatever asked for them.
  if (isStacking(kind)) return addStacks(ctx, unit, kind, amount ?? 1);
  if (unit.down || rounds <= 0 || !takesHold(ctx, unit, kind)) return;
  // What gear keeps off: a Storm Crown Stunning, a Stoker's Apron Burning, Sea-Legs Slops a fall, Windrunner Leggings Slowing.
  if (gearWards(unit, kind)) return;
  // A Wind-god's Shanty keeps everyone in it light on their feet.
  if (kind === "slowed" && windward(ctx.state, unit)) return;
  if (kind === "wet") removeCondition(unit, "burning");
  const enc = ctx.state.encounter;
  const mine = !!enc && enc.acting.includes(unit.id) && !enc.done.includes(unit.id);
  const held = unit.conditions.find((c) => c.kind === kind);
  // One kept on it only by where it stands (a smoke's Blinded) is its own now, for its turns.
  if (held?.kept) {
    delete held.kept;
    held.rounds = rounds;
  } else if (held) held.rounds = Math.max(held.rounds, rounds);
  else {
    unit.conditions.push(mine ? { kind, rounds, fresh: true } : { kind, rounds });
    // On its own turn, what changes how far it can go is felt at once.
    const budget = mine ? enc!.budgets[unit.id] : undefined;
    // Movement goes by the AP: hastened or slowed, each AP buys more or less from here on. Knocked flat, no more this turn.
    if (budget && kind === "hasted") budget.stride *= 2;
    if (budget && kind === "slowed") {
      budget.stride = Math.min(budget.stride, Math.max(1, Math.floor(budget.stride / 2)));
      budget.move = Math.floor(budget.move / 2);
    }
    if (budget && kind === "prone") {
      budget.move = 0;
      budget.stride = 0;
    }
  }
  const now = unit.conditions.find((c) => c.kind === kind)!;
  if (amount !== undefined) now.amount = Math.max(now.amount ?? 0, amount);
  // A hex it is tied to (Fettered's spot): the latest one given.
  if (at) now.at = { q: at.q, r: at.r };
  const shown = told?.mods?.filter((m) => m.n !== 0) ?? [];
  ctx.events.push({ t: "condition", target: unit.id, kind, rounds, ...(now.amount !== undefined ? { amount: now.amount } : {}), ...(now.at ? { at: now.at } : {}), ...(shown.length > 0 ? { mods: shown } : {}), ...(told?.added ? { added: told.added } : {}), ...(told?.from ? { from: told.from } : {}) });
}

/**
 * Give a condition made of parts (UnitCondition `parts`: Vigor) one more part, `amount` for `rounds` of the bearer's
 * turns, alongside any it has: its number is theirs added up, its turns the longest any has.
 */
export function addPart(ctx: Ctx, unit: Unit, kind: Condition, rounds: number, amount: number): void {
  if (unit.down || rounds <= 0 || amount <= 0) return;
  const enc = ctx.state.encounter;
  const mine = !!enc && enc.acting.includes(unit.id) && !enc.done.includes(unit.id);
  let c = unit.conditions.find((x) => x.kind === kind);
  if (!c) {
    c = { kind, rounds };
    unit.conditions.push(c);
  }
  setParts(c, [...(c.parts ?? []), mine ? { amount, rounds, fresh: true } : { amount, rounds }]);
  ctx.events.push({ t: "condition", target: unit.id, kind, rounds: c.rounds, amount: c.amount });
}

/** Put these parts on a condition made of them, its `amount` and `rounds` told from them. */
function setParts(c: UnitCondition, parts: ConditionPart[]): void {
  c.parts = parts;
  c.amount = parts.reduce((n, p) => n + p.amount, 0);
  c.rounds = Math.max(0, ...parts.map((p) => p.rounds));
  delete c.fresh;
}

/** Put these stacks on a Bleeding or Burning, its `amount` and `rounds` told from them. */
function setStacks(c: UnitCondition, stacks: DotStack[]): void {
  c.stacks = stacks;
  c.amount = stacks.length;
  c.rounds = Math.max(0, ...stacks.map((s) => s.rounds));
  // Each stack knows this of itself.
  delete c.fresh;
}

/** Whether a trait of a hero's gear keeps this condition off them. */
export function gearWards(unit: Unit, kind: Condition): boolean {
  if (kind === "burning") return traitOf(unit, "fireproof") > 0;
  if (kind === "prone") return traitOf(unit, "steady") > 0;
  if (kind === "slowed") return traitOf(unit, "freedom_of_movement") > 0;
  return false;
}

/**
 * Add `n` stacks of Bleeding or Burning, each lasting STACK_TURNS and taking `tick` off its bearer a turn (EFFECT_TICK
 * when not said), to the nearest whole one. Each keeps the tick it was laid with, whoever lays more. A new stack of
 * Bleeding starts the count of every stack over; each stack of Burning has its own, and the others burn on as they
 * were. Something soaked cannot be set burning. `from`: what laid them, when it is not whoever is acting (the ground),
 * for the combat metrics (metrics.ts).
 *
 * The ground does not pile up: `n` is the most a unit holds from the ground at once, whichever hexes it came from.
 * Those it has are started over, and raised to this `tick` if it is more; only what is missing is added. What
 * abilities leave is apart from it.
 */
export function addStacks(ctx: Ctx, unit: Unit, kind: StackingEffect, n = 1, { tick, from }: { tick?: number; from?: StackSource } = {}): void {
  if (unit.down || n <= 0 || !takesHold(ctx, unit, kind)) return;
  if (kind === "burning" && has(unit, "wet")) return;
  if (gearWards(unit, kind)) return;
  const enc = ctx.state.encounter;
  // Put on during its own turn, the end of that turn does not count against it.
  const fresh = !!enc && enc.acting.includes(unit.id) && !enc.done.includes(unit.id);
  const count = { rounds: STACK_TURNS[kind], ...(fresh ? { fresh: true } : {}) };
  const each = Math.max(1, Math.round(tick ?? EFFECT_TICK[kind]));
  const ground = !!from && "ground" in from;
  const held = unit.conditions.find((c) => c.kind === kind);
  const restart = ({ fresh: _fresh, ...s }: DotStack): DotStack => ({ ...s, ...count });
  const laid: number[] = [];
  let changed = false;
  let stacks = (held ? dotStacks(held) : []).map((s) => {
    if (!ground || !s.ground) return kind === "bleeding" ? restart(s) : s;
    if (each > s.tick) laid.push(s.id);
    if (each > s.tick || s.rounds !== count.rounds || !!s.fresh !== fresh) changed = true;
    return { ...restart(s), tick: Math.max(s.tick, each) };
  });
  const added = ground ? Math.max(0, n - stacks.filter((s) => s.ground).length) : n;
  // Fire underfoot step after step in the one turn: nothing is any different, so nothing is said.
  if (added === 0 && !changed) return;
  const next = Math.max(0, ...stacks.map((s) => s.id)) + 1;
  for (let i = 0; i < added; i++) {
    stacks = [...stacks, { id: next + i, ...count, tick: each, ...(ground ? { ground: true } : {}) }];
    laid.push(next + i);
  }
  const now: UnitCondition = held ?? { kind, rounds: 0 };
  if (!held) unit.conditions.push(now);
  setStacks(now, stacks);
  ctx.events.push({ t: "condition", target: unit.id, kind, rounds: now.rounds, amount: now.amount, ...(added > 0 ? { added } : {}), laid, ...(from ? { from } : {}) });
}

/** One stack of Bleeding closes, the one that takes the most (any healing does it): the rest bleed on, and the last gone, it stops. */
export function staunch(unit: Unit): void {
  const bleed = unit.conditions.find((c) => c.kind === "bleeding");
  if (!bleed) return;
  const stacks = dotStacks(bleed);
  const worst = stacks.reduce((a, b) => (b.tick > a.tick ? b : a), stacks[0]);
  setStacks(bleed, stacks.filter((s) => s !== worst));
  if (bleed.amount === 0) removeCondition(unit, "bleeding");
}

/** What a stacking effect takes off a unit at the start of its turn: what each of its stacks does, together. 0 without it. */
export function dotOf(unit: Unit, kind: StackingEffect): number {
  const c = unit.conditions.find((x) => x.kind === kind);
  return c ? dotStacks(c).reduce((n, s) => n + s.tick, 0) : 0;
}

/** What Burning takes off a unit at the start of its turn. */
export const burnOf = (unit: Unit): number => dotOf(unit, "burning");

/** The start of a unit's turn (or a round out of a fight): each of its Bleeding and Burning stacks hurts it. */
export function tickStacks(ctx: Ctx, unit: Unit): void {
  for (const kind of STACKING) {
    const c = unit.conditions.find((x) => x.kind === kind);
    if (c) tick(ctx, unit, kind, dotOf(unit, kind), { parts: dotStacks(c).map((s) => ({ id: s.id, tick: s.tick })) });
  }
  // Venom: its stacks together, a share of its bearer's most HP each.
  const venom = unit.conditions.find((x) => x.kind === "venom");
  if (venom) tick(ctx, unit, "venom", venomOf(unit), { stacks: venom.amount ?? 1 });
}

/**
 * What a unit's Venom takes off it at the start of its turn: VENOM_PCT of its most HP for each stack, each rounded and at
 * least 1, so the same share of whatever HP it has at any tier. 0 without it.
 */
export function venomOf(unit: Unit): number {
  const c = unit.conditions.find((x) => x.kind === "venom");
  return c ? (c.amount ?? 1) * Math.max(1, Math.round((unit.maxHp * VENOM_PCT) / 100)) : 0;
}

/**
 * The end of a unit's turn (or a round out of a fight): each condition has a turn less to run, bar those put on during
 * that very turn; each stack of Bleeding and Burning counts down on its own.
 */
export function countDown(unit: Unit): void {
  for (const c of unit.conditions) {
    if (UNTIMED.has(c.kind) || c.until || c.kept) continue;
    if (isStacking(c.kind)) {
      setStacks(c, dotStacks(c).map(({ fresh, ...s }) => (fresh ? s : { ...s, rounds: s.rounds - 1 })).filter((s) => s.rounds > 0));
      continue;
    }
    // Each part of one given in parts runs out on its own.
    if (c.parts) {
      setParts(c, c.parts.map(({ fresh, ...p }) => (fresh ? p : { ...p, rounds: p.rounds - 1 })).filter((p) => p.rounds > 0));
      continue;
    }
    if (c.fresh) c.fresh = false;
    else c.rounds -= 1;
  }
  unit.conditions = unit.conditions.filter((c) => c.rounds > 0);
  // A form whose turns are up gives the unit its own abilities back.
  endForm(unit);
}

/**
 * Leave an ability's effect on a unit: stacks of a stacking one or a spent one (SPENT), or any other for the turns it
 * says. `by`: who leaves it, for what their gear makes of it (addUses), and who asks for its second save (Inflict
 * `resist`): one made keeps it off.
 */
/**
 * What one stack of a condition that piles up (inflict) does, as its maker makes it: Deep Cuts' flat damage to the maker's blows,
 * DEEP_CUTS_DAMAGE at tier 1 and grown with their tier as enemy damage is (rules.ts scaled).
 */
const PILING_EACH: Partial<Record<Condition, (by: Unit) => number>> = {
  deep_cuts: (by) => Math.max(1, Math.round(scaled(DEEP_CUTS_DAMAGE, unitTier(by)))),
};

/**
 * The timed conditions that pile up, a stack more each time one is left (its `amount`), every stack lasting the turns the
 * latest says: Venom. Unlike PILING_EACH's they need no maker, and stacks from anyone mix.
 */
const PILES_UP: ReadonlySet<Condition> = new Set<Condition>(["venom"]);

export function inflict(ctx: Ctx, unit: Unit, what: Inflict, by?: Unit): void {
  const stacks = "stacks" in what ? (what.stacks ?? 1) : 1;
  if (isStacking(what.effect)) addStacks(ctx, unit, what.effect, stacks, { tick: "tick" in what ? what.tick : undefined });
  else if (isSpent(what.effect)) addUses(ctx, unit, what.effect, stacks, by);
  else if ("turns" in what && by && what.effect in PILING_EACH) {
    // A condition that piles up, one stack for each time it is left, its number what its maker makes of a stack (PILING_EACH).
    // Stacks from two makers do not mix: the latest one's replace the other's.
    if (unit.down || !takesHold(ctx, unit, what.effect)) return;
    const held = unit.conditions.find((c) => c.kind === what.effect);
    const mine = held?.by === by.id;
    if (held && !mine) removeCondition(unit, what.effect);
    addCondition(ctx, unit, what.effect, what.turns, (mine ? held.amount ?? 1 : 0) + 1);
    const laid = unit.conditions.find((c) => c.kind === what.effect);
    if (laid) {
      laid.by = by.id;
      laid.rounds = UNTIMED_KEEPS;
      laid.carried = { each: PILING_EACH[what.effect]!(by) };
    }
  } else if ("turns" in what && PILES_UP.has(what.effect)) {
    // One more stack, and the count of all of them started over (addCondition keeps the longer of the turns).
    if (unit.down || !takesHold(ctx, unit, what.effect)) return;
    addCondition(ctx, unit, what.effect, what.turns, (unit.conditions.find((c) => c.kind === what.effect)?.amount ?? 0) + 1);
  } else if ("turns" in what) {
    if (what.resist !== undefined && !unit.down && takesHold(ctx, unit, what.effect) && saveRoll(ctx, unit, what.resist, `Resist ${CONDITION_INFO[what.effect].name}`, { against: what.effect, by: by?.id }).ok) return;
    addCondition(ctx, unit, what.effect, what.turns, what.amount);
    // Who laid it, for what reads that (Potent Curses: a Man-o'-War's Sting's Poisoned and Reeling).
    const laid = by && unit.conditions.find((c) => c.kind === what.effect);
    if (laid) laid.by = by.id;
  }
}

/**
 * Give a unit `uses` more of an untimed condition (UNTIMED) that piles up: added to whatever it has left (usesLeft),
 * not the bigger of the two. Fumbling and Inspired. `by`: who gives them (Close Harmony gives more).
 */
export function addUses(ctx: Ctx, unit: Unit, kind: Condition, uses: number, by?: Unit): void {
  if (uses <= 0) return;
  const held = unit.conditions.find((c) => c.kind === kind);
  // Close Harmony: a stack of Fumbling or Inspired given near at hand, to someone with none of it yet, is more than one.
  if ((kind === "fumbling" || kind === "inspired") && !(held && usesLeft(held) > 0) && holds(by, "close_harmony") && gap(by!, unit) <= PASSIVE_TUNING.harmonyRange)
    uses = Math.max(uses, PASSIVE_TUNING.harmonyStacks);
  addCondition(ctx, unit, kind, UNTIMED_KEEPS, (held ? usesLeft(held) : 0) + uses);
}

/** Whether a unit is Unseen (Sneak): no enemy can attack it, or pick it out to. */
export const unseen = (unit: Unit): boolean => has(unit, "unseen");

/** A unit Unseen gives itself away (it has used an ability, thrown something, shoved): it can be seen again. */
export function giveAway(ctx: Ctx, unit: Unit): void {
  if (!unseen(unit)) return;
  removeCondition(unit, "unseen");
  ctx.events.push({ t: "seen", id: unit.id });
}

/**
 * The name of a passive aura (EnemyAbilityDef `aura`) that gives `unit` disadvantage on its saves where it stands (a
 * Haunt's Terror Aura): one had by any of the other side in the fight, standing, within its radius. Null: none reaches it.
 */
export function dreadOver(state: ZoneState, unit: Unit): string | null {
  for (const u of state.units) {
    if (u.side === unit.side || u.down || !inFight(state, u.id)) continue;
    for (const id of u.abilities) {
      const def = ENEMY_ABILITIES[id];
      if (def?.aura?.saves === "disadvantage" && gap(u, unit) <= def.aura.radius) return def.name;
    }
  }
  return null;
}

/**
 * The passives of `unit`'s foes in the fight, up or down, that give it disadvantage on attacks for a condition it has
 * (PassiveDef `foesWith` `attacks`: Bright Beacons), each once by name, with the condition.
 */
export function markedBy(state: ZoneState, unit: Unit): { name: string; condition: Condition }[] {
  const out = new Map<string, Condition>();
  for (const u of state.units) {
    if (u.side === unit.side || !inFight(state, u.id)) continue;
    for (const d of passiveDefs(u.passives)) if (d.foesWith?.attacks === "disadvantage" && has(unit, d.foesWith.condition)) out.set(d.name, d.foesWith.condition);
  }
  return [...out].map(([name, condition]) => ({ name, condition }));
}

/** The conditions that count as wounds, for abilities that grow with them. */
export const DEBUFFS: readonly Condition[] = ["bleeding", "burning", "stunned", "slowed", "fumbling", "exposed", "poisoned", "prone", "sundered", "reeling", "memento_mori", "fettered", "weakened", "frozen", "blinded", "festering", "deep_cuts", "venom"];

/**
 * The conditions that take their bearer's next turn (zone.ts takes it), and until then keep it from striking at anyone
 * passing and give attacks against it advantage: Stunned, and Frozen, which takes more damage besides (engine.ts damage).
 */
export const LOSES_TURN: readonly ("stunned" | "frozen")[] = ["stunned", "frozen"];

/** The first of LOSES_TURN `unit` has, or undefined: it loses its next turn. */
export const turnLost = (unit: Unit): (typeof LOSES_TURN)[number] | undefined => LOSES_TURN.find((c) => has(unit, c));

/** Stone Wall: one of the side that raised a wall, standing beside it, is the steadier for it. */
export const wallDefence = (state: Pick<ZoneState, "weather">, unit: Unit): number =>
  (state.weather ?? []).some((w) => w.kind === "wall" && w.side === unit.side && w.hexes.some((p) => gapTo(unit, p) === 1)) ? STONE_WALL.defence : 0;

/** What `unit` holds against a blow of opportunity (PassiveDef `vsOpportunity`), to its Defence or its saves, by name. */
const vsOpportunity = (unit: Unit, to: "defence" | "saves"): RollMod[] =>
  passiveDefs(unit.passives).flatMap((d) => (d.vsOpportunity?.[to] ? [{ name: d.name, n: d.vsOpportunity[to] }] : []));

/**
 * A unit's Defence: a form's in place of its own, if it is in one (Water Elemental Form, its gear's left out); else its own,
 * if it has one (a creature a hero calls), or its side's (a hero's base, an enemy's kind's), with what its gear adds. With
 * the board (`state`), a Dour Shanty it stands in, and a wall of its side's it stands beside, count too.
 */
export const defenceOf = (unit: Unit, state?: Pick<ZoneState, "units" | "weather">): number => {
  const form = formOf(unit);
  const own = form ? (form.carried?.defence ?? 0) : (unit.defence ?? (unit.side === "hero" && unit.stats ? heroDefence() : enemyDefence(unit.kind))) + extraOf(unit, "defence");
  return own + defenceMods(unit, state).reduce((n, m) => n + m.n, 0);
};

/**
 * What of a unit's Defence comes from the moment rather than its armour, its stats and its gear, a short name each
 * (for a roll against it, Roll `vsMods`): a Dour Shanty and a wall it stands by (with the board), a shield set aside
 * for a torch, Coral Armor, Sundered. What its gear adds is its own, in defenceOf, and no chip.
 */
export function defenceMods(unit: Unit, state?: Pick<ZoneState, "units" | "weather">): RollMod[] {
  const out: RollMod[] = [];
  const song = state ? songDefence(state, unit) : 0;
  if (song) out.push({ name: "Dour Shanty", n: song });
  const wall = state ? wallDefence(state, unit) : 0;
  if (wall) out.push({ name: "Wall", n: wall });
  // Only a shield is set aside for a torch (a lantern or a drum in the off hand gives no Defence to lose).
  if (unit.side === "hero" && unit.stats && (unit.torch ?? 0) > 0 && unit.outfit?.off_hand && holds(unit, "shield")) out.push({ name: "Shield set aside", n: -SHIELD_SET_ASIDE });
  const armor = unit.conditions.find((c) => c.kind === "coral_armor");
  if (armor) out.push({ name: "Coral Armor", n: armor.carried?.defence ?? CORAL_ARMOR.defence });
  if (has(unit, "sundered")) out.push({ name: "Sundered", n: -SUNDERED_DEFENCE });
  if (has(unit, "coral_ward")) out.push({ name: "Coral Ward", n: PASSIVE_TUNING.coralDefence });
  out.push(...bonusMods(unit, "defence"));
  // What a passive of their side's gives them for a condition they have (PassiveDef `sideDefence`: Misty Armor), once each.
  if (state) {
    const got = new Map<string, number>();
    for (const holder of state.units) {
      if (holder.side !== unit.side || holder.down) continue;
      for (const d of passiveDefs(holder.passives)) if (d.sideDefence && has(unit, d.sideDefence.condition)) got.set(d.name, Math.max(got.get(d.name) ?? 0, d.sideDefence.defence));
    }
    for (const [name, n] of got) out.push({ name, n });
  }
  // Held while they have a shield, any (PassiveDef `shieldedDefence`: Thick Shields).
  if (shieldOf(unit) > 0) for (const d of passiveDefs(unit.passives)) if (d.shieldedDefence) out.push({ name: d.name, n: d.shieldedDefence });
  return out;
}

/** Whether a unit stands in water (Aqueous Regeneration heals more there). */
export const inWater = (state: ZoneState, unit: Unit): boolean => span(unit).some((p) => state.surfaces[posKey(p)]?.kind === "water");

/**
 * What comes again as a unit's turn starts (or a round passes out of a fight): Aqueous Regeneration's regeneration
 * (regenerate: not a heal), more for one standing in water, and Rejuvenate's second heal, its range rolled again with
 * the bonus the first one had.
 */
export function regrow(ctx: Ctx, unit: Unit): void {
  if (unit.down) return;
  const regen = unit.conditions.find((c) => c.kind === "regenerating");
  if (regen && unit.hp < unit.maxHp) {
    const water = inWater(ctx.state, unit) ? AQUEOUS.water : 0;
    // The heal it was laid on with, as the Druid grew it then (combat.ts useSupport): its range made from it, rolled afresh.
    const rolled = rollShown(ctx.rng, rangeFor(regen.amount ?? 0), water, false, water ? [{ name: "In water", n: water }] : []);
    regenerate(ctx, unit, rolled.total, { by: regen.by ?? null, what: "aqueous_regeneration", dice: rolled });
  }
  const again = unit.conditions.find((c) => c.kind === "rejuvenating");
  if (again && unit.hp < unit.maxHp) {
    // The heal as it was made, grown by the healer then (combat.ts useSupport): its range made from it now.
    const rolled = rollShown(ctx.rng, rangeFor(again.amount ?? 0));
    heal(ctx, unit, rolled.total, { actor: null, what: "rejuvenate", dice: rolled, ...(again.by ? { over: again.by } : {}) });
  }
}

/**
 * What a unit adds to a save: what its gear adds, and what the moment does (saveMods: Coral Ward, Weakened). No stat
 * moves it, and a hero has nothing of their own; an enemy has its own (EnemyDef `save`), and so has a creature a hero
 * calls (SummonDef `saves`).
 */
export const saveBonus = (unit: Unit, state?: ZoneState): number =>
  (unit.side === "hero" ? (unit.summon ? (SUMMONS[unit.kind]?.saves ?? 0) : 0) : enemySave(unit.kind)) + extraOf(unit, "saves") + saveMods(unit, state).reduce((n, m) => n + m.n, 0);

/**
 * What of a unit's save bonus (saveBonus) comes from the moment, a short name each (Roll `mods`): Coral Ward, Weakened,
 * and with the board (`state`) what allies beside it hold (auraSaves). Its stat's and its gear's are its own.
 */
export const saveMods = (unit: Unit, state?: ZoneState): RollMod[] => {
  const out: RollMod[] = [];
  if (has(unit, "coral_ward")) out.push({ name: "Coral Ward", n: PASSIVE_TUNING.coralSaves });
  out.push(...bonusMods(unit, "saves"));
  const form = formOf(unit);
  if (form?.carried?.saves) out.push({ name: CONDITION_INFO[form.kind].name, n: form.carried.saves });
  if (state) out.push(...auraSaves(state, unit), ...weatherSaves(state, unit));
  const weak = weakenedBy(unit);
  if (weak) out.push({ name: "Weakened", n: -weak });
  return out;
};

/**
 * What a weather of its own side gives a unit standing in it on its saves (WEATHER `saves`: a Sea Anemone), named for
 * the ability that made it: the most of each, however many it stands in.
 */
export function weatherSaves(state: Pick<ZoneState, "weather">, unit: Unit): RollMod[] {
  const got = new Map<string, number>();
  for (const w of state.weather ?? []) {
    const n = (WEATHER[w.kind] as { saves?: number }).saves;
    if (!n || w.side !== unit.side || !w.hexes.some((p) => covers(unit, p))) continue;
    const name = (w.ability && ABILITIES[w.ability]?.name) || w.kind;
    got.set(name, Math.max(got.get(name) ?? 0, n));
  }
  return [...got].map(([name, n]) => ({ name, n }));
}

/**
 * What allies near a unit in a fight give its saves by what they hold (PassiveDef `aura`: Lamplight, Keep the Beat), and
 * what it gives itself by one that reaches its holder too (`self`: Protective Aura): each passive once, however many
 * hold it, named for it.
 */
export function auraSaves(state: ZoneState, unit: Unit): RollMod[] {
  if (!state.encounter || !inFight(state, unit.id)) return [];
  const got = new Map<PassiveId, number>();
  for (const ally of state.units) {
    if (ally.side !== unit.side || ally.down || !inFight(state, ally.id)) continue;
    for (const p of ally.passives ?? []) {
      const aura = passiveDef(p)?.aura;
      if (ally.id === unit.id && !aura?.self) continue;
      if (aura?.saves && gap(ally, unit) <= aura.range + auraReachOf(ally)) got.set(p, Math.max(got.get(p) ?? 0, aura.saves));
    }
  }
  return [...got].map(([p, n]) => ({ name: passiveDef(p)?.name ?? p, n }));
}

/** The save DC a hero's abilities ask for: the base, and what their gear adds (the `save_dc` extra). */
export const saveDcOf = (unit: Unit): number => HERO_ROLLS.saveDc + extraOf(unit, "save_dc") + bonusMods(unit, "dc").reduce((n, m) => n + m.n, 0);

/** What `unit`'s conditions add to `what` (kit.ts CONDITION_BONUS), a RollMod each by the condition's name. */
export const bonusMods = (unit: Pick<Unit, "conditions">, what: ConditionBonus): RollMod[] =>
  unit.conditions.flatMap((c) => { const n = CONDITION_BONUS[c.kind]?.[what]; return n ? [{ name: CONDITION_INFO[c.kind].name, n }] : []; });

/** A number a passive grows with two stats (PassiveGrows), for `unit`: evenly, or mostly with the first (`weighted`). */
export const grownBy = (unit: Unit, g: PassiveGrows, what: "damage" | "heal"): number => grown([growsWith(what, g.by[0], g.by[1], !g.weighted)], what, unit, g.base);

/** A number a passive grows with two stats (PassiveGrows), for `unit`, rolled as a range of it. */
export const rollGrows = (ctx: Ctx, unit: Unit, g: PassiveGrows, what: "damage" | "heal"): Rolled => rollShown(ctx.rng, rangeFor(grownBy(unit, g, what)));

/**
 * `saver` has critically failed (a natural 1) a save that `askerId` asked of them: what the asker holds does to them
 * (PassiveDef `critFailed`: Drowning laid at the asker's save DC, a heal for the asker). Only against the other side.
 */
function critFailedAgainst(ctx: Ctx, askerId: string, saver: Unit): void {
  const asker = ctx.state.units.find((u) => u.id === askerId);
  if (!asker || asker.down || asker.side === saver.side) return;
  for (const p of asker.passives ?? []) {
    const on = passiveDef(p)?.critFailed;
    if (!on) continue;
    if (on.drowning && !saver.down) drown(ctx, saver, on.drowning, saveDcOf(asker));
    if (on.heal) {
      const dice = rollGrows(ctx, asker, on.heal, "heal");
      heal(ctx, asker, dice.total, { actor: asker.id, what: p, dice });
    }
  }
}

/**
 * Keep every aura's condition on those it reaches (kit.ts AURA_GIVES: Might Aura's Mighty): each unit standing, of the
 * bearer's side, within AURAS.range of a bearer standing (and what reaches further: auraReachOf), has it, and nobody
 * else does. And every weather's (WeatherRule `keeps`: Smoke Bomb's) on those standing in it, of its maker's side or
 * the other, kept (UnitCondition `kept`) while they do: one of that kind they had already is theirs and stays as it is.
 * Told by no event: it is read off the units as they stand, after every step and every hex walked.
 */
export function syncAuras(state: ZoneState): void {
  const given = new Set(Object.values(AURA_GIVES));
  const want = new Map<string, Set<Condition>>();
  const wants = (u: Unit, kind: Condition) => (want.get(u.id) ?? want.set(u.id, new Set()).get(u.id)!).add(kind);
  for (const bearer of state.units) {
    if (bearer.down) continue;
    for (const c of bearer.conditions) {
      const gives = AURA_GIVES[c.kind];
      if (!gives) continue;
      for (const u of state.units) if (u.side === bearer.side && !u.down && gap(u, bearer) <= AURAS.range + auraReachOf(bearer)) wants(u, gives);
    }
  }
  for (const w of state.weather ?? []) {
    const keeps = weatherRule(w.kind).keeps;
    if (!keeps) continue;
    for (const u of state.units) {
      const kind = u.side === w.side ? keeps.own : keeps.foes;
      if (kind && !u.down && w.hexes.some((p) => covers(u, p))) wants(u, kind);
    }
  }
  for (const u of state.units) {
    const wanted = want.get(u.id);
    u.conditions = u.conditions.filter((c) => !(given.has(c.kind) || c.kept) || !!wanted?.has(c.kind));
    for (const kind of wanted ?? []) {
      if (u.conditions.some((c) => c.kind === kind)) continue;
      u.conditions.push({ kind, rounds: UNTIMED_KEEPS, ...(given.has(kind) ? {} : { kept: true as const }) });
    }
  }
}

/** What Weakened takes off every save `unit` makes: its `amount` (WEAKENED_SAVES unless said), or 0 if it is not Weakened. */
export const weakenedBy = (unit: Unit): number => {
  const c = unit.conditions.find((x) => x.kind === "weakened");
  return c ? (c.amount ?? WEAKENED_SAVES) : 0;
};

/** A unit goes down: no HP left, nothing on it any more. */
export function strikeDown(ctx: Ctx, unit: Unit): void {
  if (unit.down) return;
  fall(ctx, unit);
}

/** Dev switch (DevOp "undying"): a hero who cannot go down. Blows on them still count in full; their HP stops at 0. */
const undying = (ctx: Ctx, unit: Unit): boolean => !!ctx.state.undying && unit.side === "hero" && !unit.summon;

/** Take `dealt` off a unit's HP, never below 0, and say how much of it counts: no more than they had, unless they cannot go down. */
function wound(ctx: Ctx, unit: Unit, dealt: number): number {
  const counts = undying(ctx, unit) ? dealt : Math.min(dealt, unit.hp);
  unit.hp = Math.max(0, unit.hp - counts);
  if (counts > 0) hurtBy(ctx, unit);
  return counts;
}

/**
 * Conditions that leave something more on their bearer each time they lose HP, by any means (a blow, a burn, the
 * ground): `gives` stacks of a spent effect (content.ts SPENT), as long as they have fewer than `upTo` of it. A new one
 * of the kind is a new entry here.
 * - Memento Mori: a stack of Fumbling, unless they are Fumbling already.
 */
export const ON_HURT: Partial<Record<Condition, { gives: SpentEffect; upTo: number }>> = {
  memento_mori: { gives: "fumbling", upTo: 1 },
};

/** A unit lost HP: what its conditions leave on it for that (ON_HURT). */
function hurtBy(ctx: Ctx, unit: Unit): void {
  for (const c of [...unit.conditions]) {
    const hurt = ON_HURT[c.kind];
    if (!hurt) continue;
    const held = unit.conditions.find((h) => h.kind === hurt.gives);
    const have = held ? usesLeft(held) : 0;
    if (have < hurt.upTo) addUses(ctx, unit, hurt.gives, Math.min(1, hurt.upTo - have));
  }
}

function fall(ctx: Ctx, unit: Unit): void {
  if (undying(ctx, unit)) return;
  // What their gear does as they go (TraitTrigger `downed`: Martyr, Resurrection): healed above 0 by it, they stay up.
  // At 0 first, whatever put them down (a pit takes them whole).
  unit.hp = 0;
  react(ctx, unit, "downed");
  if (unit.hp > 0) return;
  const spot = unit.conditions.find((c) => c.kind === "black_spot");
  const carried = unit.conditions;
  unit.hp = 0;
  unit.down = true;
  unit.conditions = [];
  ctx.events.push({ t: "down", id: unit.id });
  // What everyone else holds for one going down (TraitTrigger `ally_downed`, `foe_downed`: Never Forget). A creature
  // someone called is not an ally going down.
  for (const other of ctx.state.units) {
    if (other === unit || (other.side === unit.side && unit.summon)) continue;
    react(ctx, other, other.side === unit.side ? "ally_downed" : "foe_downed", unit);
  }
  if (spot) passSpot(ctx, unit, spot);
  passOn(ctx, unit, carried);
}

/**
 * `from` has fallen with `carried` on it: what the other side holds passes some of it on to the nearest other of its
 * side (PassiveDef `passesOn`: Pulled Down Together), each holder up or down. Once a passive, however many hold it, at
 * the hardest save DC among them.
 */
function passOn(ctx: Ctx, from: Unit, carried: readonly UnitCondition[]): void {
  const { state } = ctx;
  const passes = new Map<string, { within: number; stacks: number; dc: number }>();
  for (const holder of state.units) {
    if (holder.side === from.side || (state.encounter && !inFight(state, holder.id))) continue;
    for (const d of passiveDefs(holder.passives)) {
      const p = d.passesOn;
      if (!p || !carried.some((c) => c.kind === p.condition)) continue;
      passes.set(d.name, { within: p.within, stacks: p.stacks, dc: Math.max(passes.get(d.name)?.dc ?? 0, saveDcOf(holder)) });
    }
  }
  for (const p of passes.values()) {
    const next = state.units
      .filter((u) => u.side === from.side && u.id !== from.id && !u.down && (!state.encounter || inFight(state, u.id)) && gap(u, from) <= p.within)
      .sort((a, b) => gap(a, from) - gap(b, from) || a.id.localeCompare(b.id))[0];
    if (next) drown(ctx, next, p.stacks, p.dc);
  }
}

/**
 * The Black Spot on one who has fallen before it ran out goes to the nearest of their side still standing (in the fight,
 * if one is on), for what it had left, still laid by whoever laid it.
 */
function passSpot(ctx: Ctx, from: Unit, spot: UnitCondition): void {
  const { state } = ctx;
  const next = state.units
    .filter((u) => u.side === from.side && u.id !== from.id && !u.down && (!state.encounter || inFight(state, u.id)))
    .sort((a, b) => gap(a, from) - gap(b, from) || a.id.localeCompare(b.id))[0];
  if (!next) return;
  addCondition(ctx, next, "black_spot", spot.rounds);
  const laid = next.conditions.find((c) => c.kind === "black_spot");
  if (!laid) return;
  laid.by = spot.by;
  if (spot.carried) laid.carried = spot.carried;
}

/**
 * What an untimed condition (UNTIMED: a shield, Lucky, Frenzied, Fumbling, Inspired) keeps in its `rounds`: it does not wear off with
 * turns, so that is only kept above 0, so it is not taken for spent. What it has left is its `amount` (usesLeft).
 */
export const UNTIMED_KEEPS = 1;
const SHIELD_KEEPS = UNTIMED_KEEPS;

/** A shield is a thing of fights: only one in a fight can be given one. */
const shieldable = (ctx: Ctx, unit: Unit): boolean => inFight(ctx.state, unit.id);

/**
 * Put a shield of `amount` points on a unit in a fight (Bolstered), to last the fight. A bigger one replaces a smaller.
 * `mods`: what of the moment is in `amount` (standing in water), told with it to be shown.
 */
export function shieldUnit(ctx: Ctx, unit: Unit, amount: number, mods: RollMod[] = []): void {
  if (amount <= 0 || !shieldable(ctx, unit)) return;
  const was = shieldOf(unit);
  addCondition(ctx, unit, "bolstered", SHIELD_KEEPS, amount, undefined, { mods });
  shareShield(ctx, unit, shieldOf(unit) - was);
}

/**
 * Add `amount` points to whatever shield a unit in a fight already has (Bulwark Strike), to last the fight. `mods` as
 * shieldUnit's. `shared`: it is a share of another's (shareShield), so it is not shared on again.
 */
export function addShield(ctx: Ctx, unit: Unit, amount: number, mods: RollMod[] = [], shared = false): void {
  if (amount <= 0 || !shieldable(ctx, unit)) return;
  const was = shieldOf(unit);
  addCondition(ctx, unit, "bolstered", SHIELD_KEEPS, was + amount, undefined, { mods });
  if (!shared) shareShield(ctx, unit, shieldOf(unit) - was);
}

/**
 * `unit` has gained `gained` points of shield: what it holds hands a share of them to each ally near it, on top of
 * whatever shield they have (PassiveDef `shieldShare`: Phalanx), rounded. A share is not shared on again.
 */
function shareShield(ctx: Ctx, unit: Unit, gained: number): void {
  if (gained <= 0) return;
  for (const d of passiveDefs(unit.passives)) {
    const share = d.shieldShare;
    if (!share) continue;
    const n = Math.round((gained * share.pct) / 100);
    if (n <= 0) continue;
    for (const ally of ctx.state.units) {
      if (ally !== unit && ally.side === unit.side && !ally.down && gap(ally, unit) <= share.within) addShield(ctx, ally, n, [{ name: d.name, n }], true);
    }
  }
}

/**
 * The only conditions a unit can have out of a fight: Lucky, a coin's worth of luck from the town well. Every other
 * one is a thing of fights: it takes hold only on someone in one (takesHold), and goes when they leave it (leaveFight).
 */
export const OUTLASTS_FIGHT: ReadonlySet<Condition> = new Set(["lucky"]);

/**
 * Whether what fights do reaches a unit now: it is in one, or touched by what opens one (Ctx.opening). Out of a fight
 * nothing takes hold on it (takesHold) and the ground and the weather do it no harm (surfaces.ts, weather.ts).
 */
export const inPlay = (ctx: Ctx, unit: Unit): boolean => !!ctx.opening || inFight(ctx.state, unit.id);

/** Whether a condition can be put on a unit now: on one in play (inPlay), and on any other only what outlasts fights. */
const takesHold = (ctx: Ctx, unit: Unit, kind: Condition): boolean => inPlay(ctx, unit) || OUTLASTS_FIGHT.has(kind);

/** The fight is over for this unit (it ended, or they got away from it): every condition on it goes, bar OUTLASTS_FIGHT. */
export function leaveFight(unit: Unit): void {
  unit.conditions = unit.conditions.filter((c) => OUTLASTS_FIGHT.has(c.kind));
  endForm(unit);
}

/** The points of shield a unit has left (Bolstered), 0 for none. */
export const shieldOf = (unit: Pick<Unit, "conditions">): number => unit.conditions.find((c) => c.kind === "bolstered")?.amount ?? 0;

/** Spend a unit's shield on `amount` of damage. Returns how much of it the shield took; a shield used up is gone. */
function soak(unit: Unit, amount: number): number {
  const held = unit.conditions.find((c) => c.kind === "bolstered");
  if (!held) return 0;
  const took = Math.min(held.amount ?? 0, amount);
  held.amount = (held.amount ?? 0) - took;
  if (held.amount <= 0) removeCondition(unit, "bolstered");
  return took;
}

/**
 * What a unit takes of `amount` of damage, from anything, for what it holds: a shield in the off hand takes SHIELD_CUT
 * percent off (rounding to the nearest). Never less than 1 of a hit that does any.
 */
export function heldCut(unit: Pick<Unit, "passives">, amount: number): number {
  if (amount <= 0 || !unit.passives?.includes("shield")) return amount;
  return Math.max(1, Math.round((amount * (100 - SHIELD_CUT)) / 100));
}

/**
 * What the gear held by `by`, or by their side, adds to damage they deal to `target`, a percentage each (GEAR_PASSIVES):
 * Starlit (anyone of their side holding it, on a target lit by Guiding Light), Undertow (for every stack of Drowning on
 * the other side) and Point Blank (an ability that reaches past arm's length, at a target beside them). `ability`: what
 * dealt it, if an ability did.
 */
export function passiveShares(state: ZoneState, by: Unit, target: Unit, ability?: string): { name: string; pct: number }[] {
  const out: { name: string; pct: number }[] = [];
  if (has(target, "guiding_light") && state.units.some((u) => u.side === by.side && !u.down && holds(u, "starlit"))) out.push({ name: "Starlit", pct: PASSIVE_TUNING.starlitPct });
  if (holds(by, "undertow")) {
    const stacks = state.units.filter((u) => u.side !== by.side && !u.down).reduce((n, u) => n + (u.conditions.find((c) => c.kind === "drowning")?.amount ?? 0), 0);
    if (stacks > 0) out.push({ name: "Undertow", pct: PASSIVE_TUNING.undertowPct * stacks });
  }
  if (holds(by, "point_blank") && ability && ABILITIES[ability] && tacticOf(ability).reach !== "melee" && gap(by, target) <= 1) out.push({ name: "Point Blank", pct: PASSIVE_TUNING.pointBlankPct });
  // What its gear adds to the damage it deals (TraitDef `adds` damage_pct: Last stand, while it is low enough).
  for (const t of GEAR_TRAITS.filter((t) => TRAITS[t].adds === "damage_pct" && traitOf(by, t) > 0)) {
    const low = TRAITS[t].whileHpAtMost;
    if (low === undefined || by.hp * 100 <= by.maxHp * low) out.push({ name: TRAITS[t].name, pct: traitOf(by, t) });
  }
  // A called creature: what its caller's gear adds to its blows (TraitDef `adds` summon_pct: Summoner).
  const caller = by.summon ? state.units.find((u) => u.id === by.summon!.by) : undefined;
  if (caller) for (const t of GEAR_TRAITS.filter((t) => TRAITS[t].adds === "summon_pct" && traitOf(caller, t) > 0)) out.push({ name: TRAITS[t].name, pct: traitOf(caller, t) });
  return out;
}

/** The ally of `unit`'s nearest `target` (not `unit` itself) gets a stack of Inspired: Lead by Example, Piper's Call. */
export function inspireNearest(ctx: Ctx, unit: Unit, target: Unit): void {
  const ally = ctx.state.units
    .filter((u) => u.side === unit.side && u.id !== unit.id && !u.down)
    .sort((a, b) => hexDistance(a.pos, target.pos) - hexDistance(b.pos, target.pos) || a.id.localeCompare(b.id))[0];
  if (ally) addUses(ctx, ally, "inspired", 1, unit);
}

/**
 * Deal damage from a blow or a blast. A shield held takes its share off (heldCut); Guarded halves it (rounding up)
 * (each told on the hit as its `cut`)
 * unless it goes through a guard; a hit that lands always does at least 1, a weak one perhaps nothing. A shield
 * (Bolstered) takes what it can before HP does. Returns the HP it cost. `dice`: what was rolled for it, told with the
 * hit (its `weak`: it landed weakly, so what its dealer's blows leave on whoever they hurt is not left).
 * `splash`: the shock of a blow on someone beside the target, not a blow at it (see the hit event).
 */
export function damage(ctx: Ctx, target: Unit, amount: number, opts: { actor: string | null; what: string; crit?: boolean; dice?: Rolled; splash?: boolean; element?: Element }): number {
  if (target.down) return 0;
  const weakly = !!opts.dice?.weak;
  // What it is made of, and whether the target is weak to that (a squid and fire): more of it.
  const element = opts.element ?? elementOfHit(opts);
  const weak = weakness(target, element);
  const by = opts.actor ? ctx.state.units.find((u) => u.id === opts.actor) : undefined;
  // What it had on it as it was struck, before a fall takes it away (PassiveDef `shieldsHitters`).
  const had = new Set(target.conditions.map((c) => c.kind));
  // What the gear of the one who dealt it (or of their side) makes it: a share more each (passiveShares).
  const shares = by && by.side !== target.side ? passiveShares(ctx.state, by, target, opts.what) : [];
  const more = shares.map((sh) => ({ name: sh.name, n: Math.floor((amount * sh.pct) / 100 + 1e-9) })).filter((m) => m.n > 0);
  if (by && by.side !== target.side && !opts.splash && amount > 0 && ABILITIES[opts.what]) more.push(...blowBonuses(ctx, by, opts.what));
  // Frozen: a share more of whatever hits it, from anyone.
  const frozen = has(target, "frozen") ? Math.floor((amount * FROZEN_MORE_PCT) / 100 + 1e-9) : 0;
  if (frozen > 0) more.push({ name: CONDITION_INFO.frozen.name, n: frozen });
  // Deep Cuts: each stack adds its flat damage to every blow of the one who laid it, from any ability of theirs that harms.
  const cuts = by && by.side !== target.side && !opts.splash && amount > 0 ? target.conditions.find((c) => c.kind === "deep_cuts" && c.by === by.id) : undefined;
  if (cuts) more.push({ name: CONDITION_INFO.deep_cuts.name, n: (cuts.amount ?? 1) * (cuts.carried?.each ?? DEEP_CUTS_DAMAGE) });
  amount += more.reduce((n, m) => n + m.n, 0);
  // What took a share off before HP did, each told on the hit with what it took (its `cut`).
  const cut: RollMod[] = [];
  const cutBy = (name: string, from: number, to: number) => {
    if (to < from) cut.push({ name, n: from - to });
    return to;
  };
  const whole = Math.max(weakly ? 0 : 1, Math.round(amount * weak));
  let dealt = cutBy(GEAR_PASSIVES.shield.name, whole, heldCut(target, whole));
  if (has(target, "guarded")) dealt = cutBy(CONDITION_INFO.guarded.name, dealt, Math.ceil((dealt * (100 - GUARDED_CUT_PCT)) / 100 - 1e-9));
  // A shield first, then a form's own HP (Water Elemental Form): what is left of the blow is the unit's own to take.
  const shielded = soak(target, dealt);
  const blocked = shielded + soakForm(target, dealt - shielded);
  dealt = wound(ctx, target, dealt - blocked);
  const dice = opts.dice && more.length > 0 ? { ...opts.dice, plus: opts.dice.plus + more.reduce((n, m) => n + m.n, 0), total: amount, mods: [...(opts.dice.mods ?? []), ...more] } : opts.dice;
  ctx.events.push({ t: "hit", actor: opts.actor, target: target.id, amount: dealt, what: opts.what, crit: !!opts.crit, ...(blocked > 0 ? { blocked } : {}), ...(cut.length > 0 ? { cut } : {}), ...(dice ? { dice } : {}), ...(opts.splash ? { splash: true } : {}), ...(weak > 1 && element ? { weak: element } : {}) });
  if (target.hp <= 0) fall(ctx, target);
  if (by && by.side !== target.side && target.down) felled(ctx, by);
  if (by && by.side !== target.side && dealt > 0) {
    // Whom Revenge is against: the last of the other side to damage them.
    if (ctx.state.encounter) (ctx.state.encounter.lastHurtBy ??= {})[target.id] = by.id;
    // What its dealer's gear heals them back for it (TraitDef `adds` lifesteal_pct: Lifesteal).
    const steal = traitAdds(by, "lifesteal_pct");
    const back = Math.floor((dealt * steal) / 100 + 1e-9);
    if (back > 0 && !by.down) heal(ctx, by, back, { actor: null, what: "lifesteal" });
    react(ctx, target, "hurt_by", by);
    // An ability aimed at this one alone, not the shock of it on someone beside them (Arc of Lightning).
    if (!opts.splash && ABILITIES[opts.what] && tacticOf(opts.what).shape === "single") react(ctx, by, "struck_one", target);
    // Any ability, of any shape: each one it hurts (Holy Strikes, once a use).
    if (ABILITIES[opts.what]) react(ctx, by, "ability_hurt", target, opts.what);
    if (ABILITIES[opts.what]) shieldHitter(ctx, by, had, opts.what);
  }
  // Piper's Call: an ability that hurts an enemy inspires the ally nearest it, once.
  if (by && holds(by, "pipers_call") && by.side !== target.side && dealt > 0) {
    const key = `${by.id}:${opts.what}`;
    ctx.piped ??= new Set();
    if (!ctx.piped.has(key)) {
      ctx.piped.add(key);
      inspireNearest(ctx, by, target);
    }
  }
  // North Star: whatever its bearer strikes on the other side catches fire.
  const star = by && by.side !== target.side && !weakly ? by.conditions.find((c) => c.kind === "north_star") : undefined;
  if (star) addStacks(ctx, target, "burning", 1, { tick: star.carried?.tick });
  // What its bearer's attacks are spurred on with (SPURS: a Frenzy's Bleeding) is left on whoever they draw blood from.
  if (by && by.side !== target.side && dealt > 0 && !weakly) for (const [, spur] of spursOn(by)) if (spur.leaves) addStacks(ctx, target, spur.leaves, 1, { tick: by.side === "enemy" ? enemyTick(spur.leaves, unitTier(by)) : undefined });
  return dealt;
}

/** Who and what a blow is told as (damage). */
/** Who struck, and with what: an ability's id, either side's (decision C2), or what else it was. */
export type Blow = { actor: string; what: string; splash?: boolean };

/**
 * A blow or a blast lands on `target` as `landed` says (rules.ts landing), by a roll to hit or by the target's save.
 * `full`: what it does landing in full, everything in it. What the two sides' stats make of it (STAT_EDGES, a share of
 * its ability's base: blowBase) counts only against the other side. Nothing landing is told as a miss. Returns the HP it cost.
 */
export function land(ctx: Ctx, target: Unit, full: Rolled, landed: Landed, by: LandedBy, blow: Blow, from?: Pick<Unit, "stats" | "extras">): number {
  if (target.down) return 0;
  if (landed === "none") {
    ctx.events.push({ t: "miss", actor: blow.actor, target: target.id, what: blow.what, ...(by === "save" ? { saved: true } : {}) });
    return 0;
  }
  const actor = ctx.state.units.find((u) => u.id === blow.actor);
  const foes = !!actor && actor.side !== target.side;
  const base = blowBase(blow);
  // Whose stats and gear its side of it comes from: its actor's, unless it says (`from`: a smuggled bomb's smuggler).
  const own = from ?? actor;
  const edge = (unit: (Pick<Unit, "stats"> & { summon?: unknown }) | undefined, of: StatEdge): RollMod => ({ name: STAT_LABEL[STAT_EDGES[of].stat], n: foes ? statEdge(unit, of, base) : 0 });
  const dice = rollLanded(ctx.rng, full, landed, by, {
    times: own ? critMultiplier(own) : CRIT_BASE,
    more: edge(own, landed === "crit" ? "crit" : by === "hit" ? "weakHit" : "weakSave"),
    less: edge(target, by === "hit" ? "dodge" : "brace"),
  });
  return damage(ctx, target, dice.total, { ...blow, crit: landed === "crit", dice });
}

/** A blast that everyone it catches saves against (saveAgainst). */
export interface Blast {
  dc: number;
  label: string;
  /** The condition the save keeps off as well, if it does (saveRoll). */
  against?: Condition;
  /** What it does on a failed save. One roll for everyone in it. */
  dice: Rolled;
  blow: Blow;
  /** What this one victim takes on top of the roll, as parts of the moment (a Wet one takes more from lightning): shown with their roll. */
  more?: (victim: Unit) => RollMod[];
  /** Whose stats and gear its crits and its stat edges come from, if not its actor's own (a smuggled bomb: its smuggler's). */
  from?: Pick<Unit, "stats" | "extras">;
  /** After the damage, for each who did not shrug it off whole: how it landed on them (rules.ts landing). */
  after?: (victim: Unit, landed: Landed) => void;
}

/**
 * Each of `victims` saves against the blast, which lands on them by how they do (land): a failure takes all of it, a
 * success a weak one, a natural 1 a critical and a natural 20 nothing. In the order given, one at a time, as each save
 * is rolled.
 */
export function saveAgainst(ctx: Ctx, victims: readonly Unit[], o: Blast): void {
  for (const victim of victims) {
    const landed = landing(saveRoll(ctx, victim, o.dc, o.label, { against: o.against, by: o.blow.actor, harms: o.dice.total > 0 }));
    const extra = (o.more?.(victim) ?? []).filter((m) => m.n !== 0);
    const added = extra.reduce((n, m) => n + m.n, 0);
    const full = extra.length > 0 ? { ...o.dice, plus: o.dice.plus + added, total: o.dice.total + added, mods: [...(o.dice.mods ?? []), ...extra] } : o.dice;
    land(ctx, victim, full, landed, "save", o.blow, o.from);
    if (landed !== "none") o.after?.(victim, landed);
  }
}

/** Leave each of these on a unit (inflict), while it stands. */
export function inflictAll(ctx: Ctx, unit: Unit, what: readonly Inflict[], by?: Unit): void {
  for (const on of what) if (!unit.down) inflict(ctx, unit, on, by);
}

/**
 * Damage from a condition or from the ground: no guard against it, but a shield held takes its share off (heldCut),
 * told on the tick as its `cut`, as on a hit.
 * `of`: a stacking condition's stacks, so the metrics can credit each its maker's share: how many there are when each
 * does the same (Drowning), or which they are and what each takes (Bleeding, Burning: `parts`).
 */
export function tick(ctx: Ctx, target: Unit, kind: Condition | "poison" | "fire" | "oil" | "water" | "ice", amount: number, of: { stacks?: number; parts?: { id: number; tick: number }[] } = {}): void {
  if (target.down || amount <= 0) return;
  const element = TICK_ELEMENT[kind];
  const weak = weakness(target, element);
  const raw = Math.round(amount * weak);
  // What the wearer's traits take off harm from a condition, not from the ground (TraitDef `adds`: Constitution).
  const lessPct = GROUND_TICKS.has(kind) ? 0 : Math.min(100, traitAdds(target, "over_time_cut_pct"));
  const whole = lessPct > 0 ? Math.max(1, Math.round((raw * (100 - lessPct)) / 100)) : raw;
  const held = heldCut(target, whole);
  const dealt = wound(ctx, target, held);
  const cut: RollMod[] = [...(whole < raw ? overTimeCuts(target, raw - whole) : []), ...(held < whole ? [{ name: GEAR_PASSIVES.shield.name, n: whole - held }] : [])];
  ctx.events.push({ t: "tick", target: target.id, kind, amount: dealt, ...(weak > 1 && element ? { weak: element } : {}), ...(cut.length > 0 ? { cut } : {}), ...of });
  if (target.hp <= 0) fall(ctx, target);
}

/** What `tick` is told of that is the ground, not a condition on its bearer: no trait against harm over time cuts it. */
const GROUND_TICKS: ReadonlySet<string> = new Set(["poison", "fire", "oil", "water", "ice"]);

/** What took `less` off a tick, by name: the trait that did it (TraitDef `adds`: Constitution), or the first, if more than one did. */
function overTimeCuts(unit: Unit, less: number): RollMod[] {
  const t = GEAR_TRAITS.find((t) => TRAITS[t].adds === "over_time_cut_pct" && traitOf(unit, t) > 0);
  return t ? [{ name: TRAITS[t].name, n: less }] : [];
}

/** What the harm a condition or the ground does is made of (content.ts Element): Burning and burning ground are fire, ice is ice. */
const TICK_ELEMENT: Partial<Record<string, Element>> = { burning: "fire", fire: "fire", ice: "ice" };

/** What a hit is made of, from what dealt it: a hero's ability, an enemy's, or something thrown (`throw:<item>`). */
export function elementOfHit(opts: { what: string }): Element | undefined {
  if (opts.what.startsWith("throw:")) return THROWABLES[opts.what.slice(6) as Throwable]?.element;
  return ABILITIES[opts.what]?.element ?? ENEMY_ABILITIES[opts.what]?.element;
}

/** How many times the damage a unit takes from an element (an enemy's `weakTo`): 1 for none, or for a hero. */
export function weakness(unit: Unit, element: Element | undefined): number {
  if (!element || unit.side !== "enemy") return 1;
  return ENEMIES[unit.kind.split("|")[0]]?.weakTo?.[element] ?? 1;
}

/** Whether a unit is in water: on open water, or on a wet patch (a water surface). */
export function wet(state: ZoneState, unit: Unit): boolean {
  return inWater(state, unit) || span(unit).some((p) => tileAt(state.map, p)?.biome === "water");
}

/**
 * What an enemy's own regeneration (EnemyDef `regen`) grows back at the start of its turn: nothing at full health,
 * with the effect that stops it on it (a troll Burning), or where it must be in water and is not (a squid aboard).
 */
export function regenOf(state: ZoneState, unit: Unit): { amount: number; name: string } | null {
  const def = unit.side === "enemy" ? ENEMIES[unit.kind.split("|")[0]] : undefined;
  const grows = def?.regen;
  if (!def || !grows || unit.hp >= unit.maxHp || has(unit, grows.unless)) return null;
  if (grows.where === "water" && !wet(state, unit)) return null;
  // Grown with its tier as its HP is: the same share of its health at every tier.
  return { amount: enemyRegen(def, unitTier(unit)), name: grows.name };
}

/**
 * What a heal of `amount` comes to for `unit` once a Festering wound has had its share (FESTERING_HEAL_PCT): the
 * one place that cuts it, so every way of restoring HP (abilities, potions, regeneration, drains, a heal back) is cut alike.
 * Never to nothing: a heal that was something still does something.
 */
export function festered(unit: Unit, amount: number): number {
  if (amount <= 0 || !has(unit, "festering")) return amount;
  return Math.max(1, Math.round((amount * (100 - FESTERING_HEAL_PCT)) / 100));
}

/** Heal a unit. Someone down is back on their feet. Any healing closes one stack of Bleeding. Returns what was healed. */
export function heal(ctx: Ctx, target: Unit, amount: number, opts: { actor: string | null; what: string; dice?: Rolled; over?: string }): number {
  // A healer of the same side: what their gear makes of the heal (healedBy).
  const healer = opts.actor ? ctx.state.units.find((u) => u.id === opts.actor && u.side === target.side) : undefined;
  let dice = opts.dice;
  const base = amount;
  // Drenched Mending: more for an ally who is Wet or stands in water.
  if (healer && amount > 0 && holds(healer, "drenched_mending") && (has(target, "wet") || wet(ctx.state, target))) {
    const extra = Math.floor((amount * PASSIVE_TUNING.drenchedPct) / 100 + 1e-9);
    amount += extra;
    if (dice && extra > 0) dice = { ...dice, plus: dice.plus + extra, total: dice.total + extra, mods: [...(dice.mods ?? []), { name: "Drenched Mending", n: extra }] };
  }
  // Gear that adds a share to every heal its wearer gives (TraitDef `adds`: Healer).
  if (healer && base > 0) {
    for (const t of GEAR_TRAITS.filter((t) => TRAITS[t].adds === "healing_pct" && traitOf(healer, t) > 0)) {
      const extra = Math.floor((base * traitOf(healer, t)) / 100 + 1e-9);
      amount += extra;
      if (dice && extra > 0) dice = { ...dice, plus: dice.plus + extra, total: dice.total + extra, mods: [...(dice.mods ?? []), { name: TRAITS[t].name, n: extra }] };
    }
  }
  // A Festering wound halves it (festered), whoever heals and however it is healed.
  const cut = festered(target, amount);
  if (cut < amount) {
    if (dice) dice = { ...dice, plus: dice.plus + cut - amount, total: dice.total + cut - amount, mods: [...(dice.mods ?? []), { name: "Festering", n: cut - amount }] };
    amount = cut;
  }
  // Hard Shell: a share of it kept as a heal, and a shield made of what is kept (PassiveDef `healShield`). Not a Help's hand up.
  const shell = healer && opts.what !== "help" ? passiveDefs(healer.passives).find((d) => d.healShield)?.healShield : undefined;
  let shieldOn = 0;
  if (shell && amount > 0) {
    const kept = Math.floor(amount * shell.heal + 1e-9);
    if (dice && kept < amount) dice = { ...dice, plus: dice.plus + kept - amount, total: dice.total + kept - amount, mods: [...(dice.mods ?? []), { name: GEAR_PASSIVES.hard_shell.name, n: kept - amount }] };
    amount = kept;
    shieldOn = Math.round(kept * shell.shield);
  }
  if (amount > 0) staunch(target);
  if (target.down) {
    target.down = false;
    ctx.events.push({ t: "up", id: target.id });
  }
  const healed = Math.max(0, Math.min(target.maxHp - target.hp, Math.round(amount)));
  target.hp += healed;
  ctx.events.push({ t: "heal", actor: opts.actor, target: target.id, amount: healed, what: opts.what, ...(dice ? { dice } : {}) });
  if (healer && amount > 0) healedBy(ctx, healer, target);
  // What the healer's gear does for healing an ally (TraitTrigger `mended_ally`, `healed_ally`). `over`: whose heal over
  // time it is, when it is one (regrow).
  const mender = healer ?? (opts.over ? ctx.state.units.find((u) => u.id === opts.over && u.side === target.side) : undefined);
  if (mender && mender.id !== target.id && healed > 0) {
    react(ctx, mender, "mended_ally", target);
    if (healer && ABILITIES[opts.what]) react(ctx, healer, "healed_ally", target);
  }
  // A heal of an ability's, for what its healer holds that heals them back (PassiveDef `healsBack`: Symbiosis): in a use
  // of it, noted for the end of the use (healBack); any other (one that comes again each turn), paid back now.
  if (mender && ABILITIES[opts.what] && amount > 0) {
    const using = ctx.mending?.by === mender.id ? ctx.mending : undefined;
    if (using && mender.id === target.id) using.self = true;
    else if (using) using.most = Math.max(using.most, amount);
    else if (mender.id !== target.id) healBack(ctx, mender, amount);
  }
  // It stacks: added to whatever shield they have already.
  if (shieldOn > 0) addShield(ctx, target, shieldOn, [{ name: GEAR_PASSIVES.hard_shell.name, n: shieldOn }]);
  return healed;
}

/**
 * A unit regenerates: HP that grows back on its own, as its turn starts. Not a heal: nothing a healer holds adds to
 * it or reacts to it (Drenched Mending, Rousing Air, Heartwood…), it closes no Bleeding, and it gets no one up who is
 * down. `by`: whose it is (a Bard's Revitalizing Shanty), for the log. Returns what grew back.
 */
export function regenerate(ctx: Ctx, unit: Unit, amount: number, opts: { by: string | null; what: string; dice?: Rolled }): number {
  if (unit.down || amount <= 0) return 0;
  const grown = Math.max(0, Math.min(unit.maxHp - unit.hp, Math.round(festered(unit, amount))));
  if (grown <= 0) return 0;
  unit.hp += grown;
  ctx.events.push({ t: "heal", actor: opts.by, target: unit.id, amount: grown, what: opts.what, regen: true, ...(opts.dice ? { dice: opts.dice } : {}) });
  return grown;
}

/**
 * `healer` heals themselves the share they hold of `amount`, a heal of an ability of theirs given to someone else
 * (PassiveDef `healsBack`: Symbiosis), named for what gives it. Nothing for one who holds none, or is down.
 */
export function healBack(ctx: Ctx, healer: Unit, amount: number): void {
  if (healer.down || amount <= 0) return;
  for (const [id, d] of (healer.passives ?? []).map((p) => [p, passiveDef(p)] as const)) {
    // As a heal of no one's, so nothing the healer holds adds to it, or heals them back again.
    if (d?.healsBack) heal(ctx, healer, Math.max(1, Math.round((amount * d.healsBack.pct) / 100)), { actor: null, what: id });
  }
}

/** What the gear of a healer leaves on anyone of theirs they have just healed, themselves too: Heartwood, Coral Ward, Rousing Air. */
function healedBy(ctx: Ctx, healer: Unit, target: Unit): void {
  if (holds(healer, "heartwood")) {
    const n = Math.max(1, Math.round(statOf(healer, "wis") * PASSIVE_TUNING.heartwoodWis));
    addCondition(ctx, target, "heartwood", UNTIMED_KEEPS, 1);
    const held = target.conditions.find((c) => c.kind === "heartwood");
    // It does not stack: the stronger of the two is kept.
    if (held) held.carried = { damage: Math.max(held.carried?.damage ?? 0, n) };
  }
  if (holds(healer, "coral_ward")) {
    addCondition(ctx, target, "coral_ward", 1);
    const held = target.conditions.find((c) => c.kind === "coral_ward");
    if (held) held.until = healer.id;
  }
  // Rousing Air: only someone not Inspired already gets a stack; it does not pile more on.
  const inspired = target.conditions.find((c) => c.kind === "inspired");
  if (holds(healer, "rousing_air") && !(inspired && usesLeft(inspired) > 0)) addUses(ctx, target, "inspired", 1, healer);
}

/** A unit's turn starts: whatever it left on others to last until then (UnitCondition `until`: a Coral Ward) is gone. */
export function untilOver(state: ZoneState, unit: Unit): void {
  for (const u of state.units) u.conditions = u.conditions.filter((c) => c.until !== unit.id);
}

/**
 * The traits of `unit`'s gear that better its first `roll` (gearstats.ts TraitDef `firstRoll`) and are still unused:
 * this round, or for one by the turn this turn of its own (and so never off its turn). Only in a fight.
 */
export function firstRollTraits(state: ZoneState, unit: Unit, roll: FirstRoll): GearTrait[] {
  const enc = state.encounter;
  if (!enc || !unit.traits) return [];
  return GEAR_TRAITS.filter((t) => {
    const first = TRAITS[t].firstRoll;
    if (first?.roll !== roll || traitOf(unit, t) <= 0) return false;
    const used = enc.firsts?.[unit.id]?.[t];
    return first.per === "round" ? used !== enc.round : enc.acting.includes(unit.id) && used !== enc.turnNo;
  });
}

/** `unit`'s first `roll` is made: each of its traits that bettered it (firstRollTraits) is used for this round or turn. */
export function useFirsts(state: ZoneState, unit: Unit, roll: FirstRoll): void {
  const enc = state.encounter;
  for (const t of firstRollTraits(state, unit, roll)) {
    const mine = ((enc!.firsts ??= {})[unit.id] ??= {});
    mine[t] = TRAITS[t].firstRoll!.per === "round" ? enc!.round : enc!.turnNo;
  }
}

/**
 * What `unit` holds that would roll its next attack or save with advantage on more than two dice (PassiveDef
 * `advantageDice`: Insurmountable Advantage) and is still unused: this round, or for one by the turn this turn of its
 * own. The most dice any gives, and the passives that give them; undefined for none, and out of a fight.
 */
export function advantageDiceOf(state: ZoneState, unit: Unit): { dice: number; why: string; ids: PassiveId[] } | undefined {
  const enc = state.encounter;
  if (!enc) return undefined;
  let out: { dice: number; why: string; ids: PassiveId[] } | undefined;
  for (const id of unit.passives ?? []) {
    const def = passiveDef(id);
    const more = def?.advantageDice;
    if (!more || (more.per === "turn" && !enc.acting.includes(unit.id))) continue;
    if (enc.firsts?.[unit.id]?.[id] === (more.per === "round" ? enc.round : enc.turnNo)) continue;
    if (!out || more.dice > out.dice) out = { dice: more.dice, why: def.name, ids: [...(out?.ids ?? []), id] };
    else out.ids.push(id);
  }
  return out;
}

/** The dice `unit`'s attack or save is rolled with for advantage beyond two (advantageDiceOf), each passive that gave them used up by it. Nothing without advantage. */
function moreDice(state: ZoneState, unit: Unit, adv: -1 | 0 | 1): { dice: number; why: string } | undefined {
  const more = adv === 1 ? advantageDiceOf(state, unit) : undefined;
  if (!more) return undefined;
  const enc = state.encounter!;
  const mine = ((enc.firsts ??= {})[unit.id] ??= {});
  for (const id of more.ids) mine[id] = passiveDef(id)!.advantageDice!.per === "round" ? enc.round : enc.turnNo;
  return { dice: more.dice, why: more.why };
}

/**
 * `by` has felled an enemy: what anyone of their side holds (they too) heals them for it, grown with the holder's stats
 * (PassiveDef `fellHeal`: Dark Rituals). Not a creature someone called.
 */
function felled(ctx: Ctx, by: Unit): void {
  if (by.down || by.summon) return;
  for (const holder of ctx.state.units) {
    if (holder.side !== by.side || holder.down || (ctx.state.encounter && !inFight(ctx.state, holder.id))) continue;
    for (const p of holder.passives ?? []) {
      const g = passiveDef(p)?.fellHeal;
      if (!g) continue;
      const dice = rollGrows(ctx, holder, g, "heal");
      heal(ctx, by, dice.total, { actor: holder.id, what: p, dice });
    }
  }
}

/**
 * `by` has hurt an enemy that had `had` on it with `ability`: what anyone of their side holds (they too) shields them
 * for it (PassiveDef `shieldsHitters`: Protective Guidance), grown with the holder's stats. Once a use of the ability
 * for each holder's passive, however many it hurts.
 */
function shieldHitter(ctx: Ctx, by: Unit, had: ReadonlySet<Condition>, ability: string): void {
  if (by.down) return;
  for (const holder of ctx.state.units) {
    if (holder.side !== by.side || holder.down || (ctx.state.encounter && !inFight(ctx.state, holder.id))) continue;
    for (const p of holder.passives ?? []) {
      const on = passiveDef(p)?.shieldsHitters;
      if (!on || !had.has(on.condition)) continue;
      const key = `${holder.id}:${p}:${by.id}:${ability}`;
      if ((ctx.reacted ??= new Set()).has(key)) continue;
      ctx.reacted.add(key);
      addShield(ctx, by, Math.round(grownBy(holder, on.shield, "heal")));
    }
  }
}

/** The names of what gives `unit`'s save advantage for being its first (firstRollTraits), each used up by it. */
export function firstSave(state: ZoneState, unit: Unit): string[] {
  const names = firstRollTraits(state, unit, "save").map((t) => TRAITS[t].name);
  useFirsts(state, unit, "save");
  return names;
}

export interface AttackContext {
  adv: -1 | 0 | 1;
  /** Added to the roll: high ground, cover. The sum of `parts`. */
  mods: number;
  /** What makes up `mods`, a short name each, for the roll (Roll `mods`). */
  parts: RollMod[];
  /** Why it has advantage or disadvantage (`adv`), a short name each, for the roll (Roll `advWhy`). Empty when neither. */
  advWhy: string[];
  /** What advantage and disadvantage cancelled between them, why each (Roll `cancelled`). Absent when it had not both. */
  cancelled?: { adv: string[]; dis: string[] };
  /** Why, in a few words each, for the tooltip. */
  notes: string[];
}

/** What the one who called `unit` into the fight holds (PassiveDef), if it was called (Unit `summon`) and they are still on the board. */
const summonerDefs = (state: ZoneState, unit: Unit) => {
  const by = unit.summon?.by;
  return by ? passiveDefs(state.units.find((u) => u.id === by)?.passives) : [];
};

/**
 * What `unit` holds, or its caller holds for the creatures they call, that bears on it against `target` for a condition
 * `target` has (PassiveDef `vsCondition`: Hit Them While They Drown): `advantage` on its attacks, or `saves` it asks
 * for made with disadvantage. Each once by name, with the condition.
 */
function vsConditionOf(state: ZoneState, unit: Unit, target: Unit, what: "advantage" | "saves"): { name: string; condition: Condition }[] {
  if (unit.side === target.side) return [];
  const out = new Map<string, Condition>();
  for (const d of [...passiveDefs(unit.passives), ...summonerDefs(state, unit).filter((d) => d.vsCondition?.summons)]) {
    if (d.vsCondition?.[what] && has(target, d.vsCondition.condition)) out.set(d.name, d.vsCondition.condition);
  }
  return [...out].map(([name, condition]) => ({ name, condition }));
}

/**
 * What bears on an attack besides the attacker's skill.
 *
 * Advantage: the target is Exposed or Stunned, or Prone and struck in melee; a pack
 * animal has one of its own beside the target; the attacker is Unseen; an ally is beside one who holds Schooling (or whose caller does). Disadvantage: the attacker is Poisoned or Fumbling, carries the Black Spot or a Red Sky, is
 * shooting with an enemy beside them (or on their own hex), or is shooting at something Prone. Shots also get +2 from
 * higher ground, -2 from lower, and -2 at a target standing among trees. A blow by hand down a ladder gets
 * +2, and one struck up it -2.
 */
export function attackContext(state: ZoneState, attacker: Unit, target: Unit, opts: { melee: boolean; harmless?: boolean; opportunity?: boolean }): AttackContext {
  const notes: string[] = [];
  // Each with its short name (for the roll) and why in a few words (for the tooltip).
  const ups: string[] = [];
  const downs: string[] = [];
  const adv = (name: string, why: string) => { ups.push(name); notes.push(`Advantage: ${why}`); };
  const dis = (name: string, why: string) => { downs.push(name); notes.push(`Disadvantage: ${why}`); };
  if (has(target, "exposed")) adv("Exposed", "the target is Exposed");
  for (const c of LOSES_TURN) if (has(target, c)) adv(CONDITION_INFO[c].name, `the target is ${CONDITION_INFO[c].name}`);
  if (has(target, "prone") && opts.melee) adv("Prone", "the target is Prone");
  if (has(attacker, "unseen")) adv("Unseen", "you are Unseen");
  if (has(attacker, "obscured")) adv("Obscured", "you are hidden in smoke");
  if (has(target, "obscured")) dis("Obscured", "the target is hidden in smoke");
  if (has(attacker, "inspired")) adv("Inspired", "you are Inspired");
  if (has(attacker, "lucky")) adv("Lucky", "you are Lucky");
  // A spur is for an attack that does harm (decision R4): a shove gets nothing from a Frenzy.
  if (!opts.harmless) for (const [kind, spur] of spursOn(attacker)) if (spur.advantage) adv(CONDITION_INFO[kind].name, `you are ${CONDITION_INFO[kind].name}`);
  if (has(target, "guiding_light") && target.side !== attacker.side) adv("Guiding Light", "the target is lit by Guiding Light");
  for (const m of vsConditionOf(state, attacker, target, "advantage")) adv(m.name, `the target is ${CONDITION_INFO[m.condition].name}`);
  if (holds(attacker, "flanking") && state.units.some((u) => u.side === attacker.side && u.id !== attacker.id && !u.down && gap(u, target) <= 1)) adv("Flanking", "an ally of yours is beside the target");
  // An ally beside the attacker, for what it holds, or its caller holds for the creatures they call (PassiveDef `allyBeside`: Schooling).
  const schooled = [...passiveDefs(attacker.passives), ...summonerDefs(state, attacker).filter((d) => d.allyBeside?.summons)].filter((d) => d.allyBeside);
  if (schooled.length > 0 && state.units.some((u) => u.side === attacker.side && u.id !== attacker.id && !u.down && gap(u, attacker) <= 1)) {
    for (const name of new Set(schooled.map((d) => d.name))) adv(name, "an ally is beside you");
  }
  if (attacker.side === "enemy" && ENEMY_KIT[attacker.kind]?.pack && state.units.some((u) => u.id !== attacker.id && u.side === "enemy" && !u.down && gap(u, target) <= 1)) adv("Pack", "the pack is on the target");
  for (const t of firstRollTraits(state, attacker, "attack")) adv(TRAITS[t].name, `your first attack this turn (${TRAITS[t].name})`);
  for (const t of firstRollTraits(state, target, "attacked")) dis(TRAITS[t].name, `the first attack against the target this round (${TRAITS[t].name})`);
  if (opts.opportunity) for (const t of opportunityTraits(attacker)) adv(TRAITS[t].name, `a blow of opportunity (${TRAITS[t].name})`);
  for (const t of revengeTraits(state, attacker, target)) adv(TRAITS[t].name, `the target was the last to damage you (${TRAITS[t].name})`);
  if (has(attacker, "poisoned")) dis("Poisoned", "Poisoned");
  if (has(attacker, "fumbling")) dis("Fumbling", "Fumbling");
  if (has(attacker, "black_spot")) dis("Black Spot", "the Black Spot is on you");
  for (const m of markedBy(state, attacker)) dis(m.name, `${CONDITION_INFO[m.condition].name} is on you`);
  if (has(attacker, "red_sky")) dis("Red Sky", "Red Sky at Morning");
  if (has(attacker, "blinded")) dis("Blinded", "you are Blinded");
  // The party strikes blind at what the light does not reach. The things of the caves see in the dark.
  if (attacker.side === "hero" && span(target).every((p) => inDark(state, p))) dis("Dark", "the target is in the dark");
  if (!opts.melee) {
    if (!GEAR_TRAITS.some((t) => TRAITS[t].shootsClose && traitOf(attacker, t) > 0) && state.units.some((u) => u.side !== attacker.side && !u.down && inFight(state, u.id) && gap(u, attacker) <= 1)) dis("Enemy beside", "an enemy is beside you");
    if (has(target, "prone")) dis("Prone", "the target is Prone");
  }
  const parts: RollMod[] = [];
  const add = (name: string, n: number, why: string) => { parts.push({ name, n }); notes.push(`${n < 0 ? "-" : "+"}${Math.abs(n)} ${why}`); };
  // A Beacon on the attacker, or on an ally near enough (AURAS.range): a steady bonus to hit, however many are lit.
  if (state.units.some((u) => u.side === attacker.side && !u.down && has(u, "beacon") && gap(u, attacker) <= AURAS.range + auraReachOf(u))) {
    add("Beacon", AURAS.beaconHit, has(attacker, "beacon") ? "your Beacon" : "an ally's Beacon");
  }
  const sung = songHit(state, attacker);
  if (sung > 0) add("Lively Shanty", sung, "Lively Shanty");
  for (const m of bonusMods(attacker, "toHit")) add(m.name, m.n, m.name);
  // What the attacker's gear adds to hit is their own: in the bonus, but no chip of the moment.
  const gear = extraOf(attacker, "to_hit");
  const [from, to] = meet(attacker, target);
  const rise = elevOf(state.map, from) - elevOf(state.map, to);
  if (!opts.melee) {
    if (rise > 0) add("High ground", 2, "high ground");
    if (rise < 0) add("Uphill", -2, "shooting uphill");
  } else if (Math.abs(rise) >= 2) {
    // Only a ladder joins two that far apart: whoever holds the top of it has the better of it.
    if (rise > 0) add("Ladder", 2, "striking down a ladder");
    else add("Ladder", -2, "striking up a ladder");
  }
  const net = advantageOf(ups, downs);
  parts.push(...net.extra);
  return { adv: net.adv, mods: gear + parts.reduce((n, p) => n + p.n, 0), parts, advWhy: net.advWhy, ...(net.cancelled ? { cancelled: net.cancelled } : {}), notes };
}

/**
 * A roll's advantage from what gives it (`ups`) and what takes it away (`downs`), a short name each. They cancel one for
 * one; what is left of the side with more gives the roll advantage (or disadvantage) for the first of them (`advWhy`),
 * and +1 (or -1) for each after it (`extra`, a RollMod each, to add to the roll's bonus and its `mods`). `cancelled`:
 * what cancelled, when it had both.
 */
export function advantageOf(ups: readonly string[], downs: readonly string[]): { adv: -1 | 0 | 1; advWhy: string[]; extra: RollMod[]; cancelled?: { adv: string[]; dis: string[] } } {
  const net = ups.length - downs.length;
  const adv = Math.sign(net) as -1 | 0 | 1;
  const left = adv > 0 ? ups.slice(0, net) : adv < 0 ? downs.slice(0, -net) : [];
  const cancelled = ups.length > 0 && downs.length > 0 ? { adv: ups.slice(adv > 0 ? net : 0), dis: downs.slice(adv < 0 ? -net : 0) } : undefined;
  return { adv, advWhy: left.slice(0, 1), extra: left.slice(1).map((name) => ({ name, n: adv })), ...(cancelled ? { cancelled } : {}) };
}

/**
 * What of a roll of the moment goes on it (Roll `mods`, `vsMods`, `advWhy`, `cancelled`): only those there are, so a
 * roll with none carries none of them.
 */
export const momentOf = (o: { mods?: RollMod[]; vsMods?: RollMod[]; advWhy?: string[]; cancelled?: Roll["cancelled"] }): Pick<Roll, "mods" | "vsMods" | "advWhy" | "cancelled"> => ({
  ...(o.mods?.length ? { mods: o.mods } : {}),
  ...(o.vsMods?.length ? { vsMods: o.vsMods } : {}),
  ...(o.advWhy?.length ? { advWhy: o.advWhy } : {}),
  ...(o.cancelled ? { cancelled: o.cancelled } : {}),
});

/**
 * Roll an attack and say so. `harms`: it does damage, so short of a natural 1 it lands a weak hit at the least (rules.ts
 * landing); `glances` gives a harmless one the same weak hit (Overwhelm's short drive). A stack each of Fumbling, Inspired
 * and Lucky is spent on it (spendUse).
 */
export function attackRoll(ctx: Ctx, attacker: Unit, target: Unit, opts: { label: string; bonus: number; melee: boolean; harms?: boolean; glances?: boolean }): Roll {
  const c = attackContext(ctx.state, attacker, target, { melee: opts.melee, harmless: !opts.harms, opportunity: ctx.reaction === attacker.id });
  useFirsts(ctx.state, attacker, "attack");
  useFirsts(ctx.state, target, "attacked");
  // Revenge at strength 1 is for the next attack alone: spent until someone damages them again.
  if (revengeTraits(ctx.state, attacker, target).some((t) => traitOf(attacker, t) < 2)) delete ctx.state.encounter!.lastHurtBy![attacker.id];
  // A blow of opportunity at one who holds something against it (PassiveDef `vsOpportunity`: Evasive Maneuvers).
  const dodging = ctx.reaction === attacker.id ? vsOpportunity(target, "defence") : [];
  const roll = d20(ctx.rng, {
    kind: "attack", id: attacker.id, target: target.id, label: opts.label, bonus: opts.bonus + c.mods, vs: defenceOf(target, ctx.state) + dodging.reduce((n, m) => n + m.n, 0), adv: c.adv,
    ...momentOf({ mods: c.parts, vsMods: [...defenceMods(target, ctx.state), ...dodging], advWhy: c.advWhy, cancelled: c.cancelled }),
  }, moreDice(ctx.state, attacker, c.adv));
  if ((opts.harms || opts.glances) && !roll.ok && roll.kept !== 1) roll.weak = true;
  // A Ghostsail Cloak: the first attacks against its wearer each fight pass through them, whatever was rolled.
  const enc = ctx.state.encounter;
  const ghostly = traitOf(target, "ghostly");
  if (enc && ghostly > 0 && (enc.ghosted?.[target.id] ?? 0) < ghostly) {
    (enc.ghosted ??= {})[target.id] = (enc.ghosted[target.id] ?? 0) + 1;
    roll.ok = false;
    roll.crit = false;
    delete roll.weak;
    roll.label = `${roll.label} (Ghostly: passes through)`;
  }
  spendUse(ctx, attacker, "fumbling");
  spendUse(ctx, attacker, "inspired");
  spendLuck(ctx, attacker);
  ctx.events.push({ t: "roll", roll });
  // What either side's gear does for a critical hit, or a natural 1 (TraitTrigger `my_crit`, `their_fumble`).
  if (attacker.side !== target.side) {
    if (roll.crit) react(ctx, attacker, "my_crit", target, undefined, !!opts.harms);
    if (roll.kept === 1) react(ctx, target, "their_fumble", attacker);
  }
  return roll;
}

/** The traits of `attacker`'s gear that give advantage against `target` for being the last to damage them (TraitDef `revenge`). Only in a fight. */
function revengeTraits(state: ZoneState, attacker: Unit, target: Unit): GearTrait[] {
  if (state.encounter?.lastHurtBy?.[attacker.id] !== target.id) return [];
  return GEAR_TRAITS.filter((t) => TRAITS[t].revenge && traitOf(attacker, t) > 0);
}

/** The traits of `unit`'s gear that better their blows of opportunity (TraitDef `opportunity`: No Escape). */
const opportunityTraits = (unit: Unit): GearTrait[] => GEAR_TRAITS.filter((t) => TRAITS[t].opportunity && traitOf(unit, t) > 0);

/**
 * What an untimed condition has left to spend (its stacks): the rolls Lucky has, the attacks a Frenzy has. One kept
 * from before they were held as stacks has its count in its `rounds`.
 */
export const usesLeft = (c: Pick<UnitCondition, "rounds" | "amount">): number => c.amount ?? c.rounds;

/**
 * Spend one use of an untimed condition (usesLeft): the last spent, it is gone. Told as it happens (a `spent`
 * condition event, with what is left), so what is shown counts down use by use, not all at once after.
 */
export function spendUse(ctx: Ctx, unit: Unit, kind: Condition): void {
  const held = unit.conditions.find((c) => c.kind === kind);
  if (!held) return;
  held.amount = usesLeft(held) - 1;
  held.rounds = UNTIMED_KEEPS;
  if (held.amount <= 0) removeCondition(unit, kind);
  ctx.events.push({ t: "condition", target: unit.id, kind, rounds: UNTIMED_KEEPS, amount: Math.max(0, held.amount), spent: true });
}

/**
 * Untimed conditions that spur on their bearer's next attacks, one use each (a Frenzy): what each gives every attack,
 * until its uses (usesLeft) are spent, one at the end of each attack made (attackMade). A new one of the kind is a new
 * entry here, and an UNTIMED condition. Every gift here is for an attack that does harm (decision R4): one that does
 * none (a shove, a Spin Web) neither gets them nor spends a use.
 * - `advantage`: its attacks are rolled with advantage.
 * - `leaves`: a stack of this is left on whoever on the other side one of its attacks draws blood from.
 * - `damage`: its attacks do more damage: the condition's `carried.damage`, made into a range (combat.ts rollDamage).
 */
export const SPURS: Partial<Record<Condition, { advantage?: boolean; leaves?: StackingEffect; damage?: true }>> = {
  frenzied: { advantage: true, leaves: "bleeding" },
  heartwood: { damage: true },
};

/** The spurs (SPURS) a unit has on it, by kind. */
export const spursOn = (unit: Unit) => unit.conditions.flatMap((c) => (SPURS[c.kind] ? [[c.kind, SPURS[c.kind]!] as const] : []));

/** An attack of the unit's that does harm is over (a blow, a shot, a blast): one use of each of its spurs is spent. */
export function attackMade(ctx: Ctx, unit: Unit): void {
  for (const [kind] of spursOn(unit)) spendUse(ctx, unit, kind);
}

/** A roll to hit was made: one lucky roll is spent. */
export function spendLuck(ctx: Ctx, unit: Unit): void {
  spendUse(ctx, unit, "lucky");
}

/**
 * Conditions that keep, turn after turn, until something else uses them up (or the fight ends): Deep Cuts, whose stacks are `amount` and are never used up; Lucky, Fumbling and Inspired, spent a roll
 * to hit at a time (attackRoll); Frenzied, spent an attack at a time (combat.ts enemyAct); and a shield (Bolstered),
 * spent by blows. What each has left is its `amount`, shown as stacks, never as turns (usesLeft). All but Lucky go when
 * the fight does, as every condition does (leaveFight: zone.ts settle, and flee for one who gets away).
 */
export const UNTIMED: ReadonlySet<string> = new Set(["lucky", "bolstered", "frenzied", "fumbling", "inspired", "heartwood", "mighty", "resolute", "motes", "deep_cuts"]);

/**
 * Untimed conditions (UNTIMED) that add their `carried.damage` to the first foe one of their bearer's abilities hurts,
 * a use spent on it, once a use of the ability however many it hurts (Motes of Light). Unlike a spur (SPURS), nothing
 * is spent by an ability that hurts nobody. Only abilities count: Burning, the ground and the weather spend none.
 */
export const BLOW_BONUSES: readonly Condition[] = ["motes"];

/** What `by`'s BLOW_BONUSES add to this blow of `what`'s, each spent on it, if this use of `what` has not had them yet. */
function blowBonuses(ctx: Ctx, by: Unit, what: string): RollMod[] {
  const out: RollMod[] = [];
  for (const kind of BLOW_BONUSES) {
    const held = by.conditions.find((c) => c.kind === kind);
    const key = `${kind}:${by.id}:${what}`;
    if (!held || usesLeft(held) <= 0 || ctx.boosted?.has(key)) continue;
    (ctx.boosted ??= new Set()).add(key);
    out.push({ name: CONDITION_INFO[kind].name, n: held.carried?.damage ?? 0 });
    spendUse(ctx, by, kind);
  }
  return out.filter((m) => m.n > 0);
}

/**
 * Roll a save against a difficulty and say so. `disadvantage`: it is made with disadvantage, for this reason (a short
 * name) or these. `advantage`: it is made with advantage for these, on top of what always gives it. `against`: the
 * condition it keeps off, so that a trait of the unit's gear that is good against it gives advantage (gearstats.ts
 * TraitDef advantageAgainst). `by`: the id of whoever asked for it, for what they hold to answer a critical failure
 * (critFailedAgainst). `harms`: it is a save against damage itself (a blast, a blow landed by the target's save), not
 * against what a blow leaves, for what answers only such a roll (TraitReaction `harming`).
 */
/** What `asker` holds that adds to the DC of a save against their laying `condition` on someone (PassiveDef `dcAgainst`). */
export const dcAgainst = (asker: Unit, condition: Condition): RollMod[] =>
  passiveDefs(asker.passives).flatMap((d) => (d.dcAgainst?.condition === condition ? [{ name: d.name, n: d.dcAgainst.dc }] : []));

export function saveRoll(ctx: Ctx, unit: Unit, vs: number, label: string, opts: { disadvantage?: string | readonly string[]; advantage?: readonly string[]; against?: Condition; by?: string; harms?: boolean } = {}): Roll {
  // Within a Terror Aura of the other side's, every save is made with disadvantage.
  const worse = [...(typeof opts.disadvantage === "string" ? [opts.disadvantage] : (opts.disadvantage ?? [])), dreadOver(ctx.state, unit)].filter((w): w is string => !!w);
  const against = opts.against;
  const better = [...(opts.advantage ?? [])];
  if (against) better.push(...GEAR_TRAITS.filter((t) => traitOf(unit, t) > 0 && (TRAITS[t].advantageAgainst as readonly string[] | undefined)?.includes(against)).map((t) => TRAITS[t].name));
  better.push(...firstSave(ctx.state, unit));
  // Resolute (Ice Armor): this save has advantage, and a stack of it is spent on it.
  if (has(unit, "resolute")) {
    better.push(CONDITION_INFO.resolute.name);
    spendUse(ctx, unit, "resolute");
  }
  // What the gear of whoever asked for it makes of it: the first save each round against their abilities (Spellcraft),
  // and one against their blow of opportunity (No Escape).
  const asker = opts.by ? ctx.state.units.find((u) => u.id === opts.by && u.side !== unit.side) : undefined;
  if (asker) {
    worse.push(...firstRollTraits(ctx.state, asker, "forced").map((t) => TRAITS[t].name));
    useFirsts(ctx.state, asker, "forced");
    if (ctx.reaction === asker.id) worse.push(...opportunityTraits(asker).map((t) => TRAITS[t].name));
    // Against one who holds something for a condition on them, or whose caller does (PassiveDef `vsCondition`).
    worse.push(...vsConditionOf(ctx.state, asker, unit, "saves").map((m) => m.name));
  }
  const { adv, advWhy, extra, cancelled } = advantageOf(better, worse);
  // A save against a blow of opportunity, by one who holds something against it (PassiveDef `vsOpportunity`).
  const dodging = asker && ctx.reaction === asker.id ? vsOpportunity(unit, "saves") : [];
  // Harder to keep off what the asker holds something for (PassiveDef `dcAgainst`: Sheer Cold and Frozen).
  const harder = asker && against ? dcAgainst(asker, against) : [];
  const roll = d20(ctx.rng, {
    kind: "save", id: unit.id, label, bonus: saveBonus(unit, ctx.state) + [...dodging, ...extra].reduce((n, m) => n + m.n, 0), vs: vs + harder.reduce((n, m) => n + m.n, 0), adv,
    ...momentOf({ mods: [...saveMods(unit, ctx.state), ...dodging, ...extra], vsMods: harder, advWhy, cancelled }),
  }, moreDice(ctx.state, unit, adv));
  ctx.events.push({ t: "roll", roll });
  // A critical failure (a natural 1) on a save someone asked for: what they hold may have its say (PassiveDef `critFailed`).
  if (!roll.ok && roll.kept === 1 && opts.by) critFailedAgainst(ctx, opts.by, unit);
  // What either side's gear does for it (TraitTrigger `my_crit`, `their_fumble`).
  if (asker && !roll.ok && roll.kept === 1) react(ctx, asker, "my_crit", unit, undefined, !!opts.harms);
  if (asker && roll.kept === 20) react(ctx, unit, "their_fumble", asker);
  return roll;
}
