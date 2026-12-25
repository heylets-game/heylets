// The small moves every rule is built from: a condition put on or taken
// off, damage dealt, someone healed, an attack or a save rolled. Each one
// changes the state in the context and adds what happened to its events.
//
// Everything here takes a Ctx (the state, the dice, the events). What a unit is, read off its state with no
// dice and no events (its conditions, Defence, saves, shield), is unitstate.ts, which this reads and never the
// other way round. Damage, healing, conditions and rolls call each other (a hit can set a unit burning, burning
// hurts): functions only, nothing run at load.

import { hexDistance, type HexPos } from "@heylets/core";
import { quietly } from "./shown";
import type { Rng } from "../rng";
import { gap, inFight, traitOf } from "./geometry";
import { ABILITIES, EFFECT_TICK, type Element, STACKING, STACK_TURNS, isSpent, isStacking, type Inflict, type StackingEffect } from "../content";
import { STAT_LABEL } from "../progression";
import { GEAR_TRAITS, TRAITS, traitAdds } from "../gear/traits";
import { react } from "./traitreactions";
import { GEAR_PASSIVES, type PassiveGrows } from "../gear/passives";
import { passiveDef, passiveDefs } from "../classpassives";
import { grown } from "./abilityscale";
import { drown } from "./drowning";
import { soakForm } from "./forms";
import { AQUEOUS, dotStacks, tacticOf } from "./kit";
import { CONDITION_INFO } from "./conditiontext";
import { enemyTick, unitTier } from "./enemystats";
import { BLOW_BONUSES, ON_HURT, OUTLASTS_FIGHT, kindsWith, ruleOf } from "./conditions";
import { hooksOf } from "./passivehooks";
import { CRIT_BASE, STAT_EDGES, critMultiplier, d20, landing, rangeFor, rollLanded, rollShown, statEdge, type StatEdge } from "./rules";
import { windward } from "./song";
import type { ApSpent, TurnBegun } from "./metrics";
import type { Condition, DotStack, Landed, LandedBy, Roll, RollMod, Rolled, StackSource, Unit, UnitCondition, ZoneEffect, ZoneEvent, ZoneOwed, ZoneState } from "./types";
import { getUp, keptOff, removeCondition, setParts, setStacks, dotOf, pctTickOf, stacksNow, syncDrainedHp, UNTIMED_KEEPS, usesLeft, unseen, inWater, grownBy, saveDcOf, shieldOf, SHIELD_KEEPS, elementOfHit, weakness, passiveShares, has, heldCutBy, heldCut, soak, blocked, spursOn, type Blow, blowBase, TICK_ELEMENT, GROUND_TICKS, overTimeCuts, festered, healCutBy, staunch, attackContext, useFirsts, revengeTraits, vsOpportunity, defenceOf, momentOf, defenceMods, moreDice, dreadOver, firstSave, firstRollTraits, opportunityTraits, vsConditionOf, advantageOf, dcAgainst, saveBonus, saveMods } from "./unitstate";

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
   * Set while an action that starts a fight, or joins one, is done (fighting.ts opens): what it leaves takes hold on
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
  /** Set while something is being watched for changes nothing tells of (shown.ts quietly), so it is told once. */
  hushed?: boolean;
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
  // What gear keeps off (a Storm Crown Stunning, a Stoker's Apron Burning, Sea-Legs Slops a fall, Windrunner Leggings
  // Slowing) and what the unit already has (ConditionRule `wardedBy`, `keptOffBy`).
  if (keptOff(unit, kind)) return;
  const rule = ruleOf(kind);
  // A Wind-god's Shanty keeps everyone in it light on their feet (ConditionRule `windwardFrees`).
  if (rule.windwardFrees && windward(ctx.state, unit)) return;
  for (const gone of rule.clears ?? []) removeCondition(unit, gone);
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
    if (budget && rule.stride === "double") budget.stride *= 2;
    if (budget && rule.stride === "halve") {
      budget.stride = Math.min(budget.stride, Math.max(1, Math.floor(budget.stride / 2)));
      budget.move = Math.floor(budget.move / 2);
    }
    if (budget && rule.flattens) {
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
 * What an area (ground, a weather, a field) leaves on whoever is in it, asked again at every hex and every turn: put on
 * them the first time, and after that only kept going, with nothing said. So a walk through more of the same is one
 * walk, with no word and no pause at each step (combat.ts walk). Returns whether it was newly put on.
 */
export function keepIn(ctx: Ctx, unit: Unit, kind: Condition, rounds: number): boolean {
  const held = unit.conditions.find((c) => c.kind === kind);
  // (One kept on it only by where it stands is not its own yet: addCondition makes it so.)
  if (held && !held.kept) {
    quietly(ctx, () => (held.rounds = Math.max(held.rounds, rounds)));
    return false;
  }
  addCondition(ctx, unit, kind, rounds);
  return has(unit, kind);
}

/**
 * Give a condition made of parts (UnitCondition `parts`: Vigor) one more part, `amount` for `rounds` of the bearer's
 * turns, alongside any it has: its number is theirs added up, its turns the longest any has.
 */
export function addPart(ctx: Ctx, unit: Unit, kind: Condition, rounds: number, amount: number, by?: string): void {
  if (unit.down || rounds <= 0 || amount <= 0) return;
  const enc = ctx.state.encounter;
  const mine = !!enc && enc.acting.includes(unit.id) && !enc.done.includes(unit.id);
  let c = unit.conditions.find((x) => x.kind === kind);
  if (!c) {
    c = { kind, rounds };
    unit.conditions.push(c);
  }
  setParts(c, [...(c.parts ?? []), { amount, rounds, ...(mine ? { fresh: true } : {}), ...(by ? { by } : {}) }]);
  syncDrainedHp(unit);
  ctx.events.push({ t: "condition", target: unit.id, kind, rounds: c.rounds, amount: c.amount });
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
  if (keptOff(unit, kind)) return;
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

/** The start of a unit's turn (or a round out of a fight): each of its Bleeding and Burning stacks hurts it. */
export function tickStacks(ctx: Ctx, unit: Unit): void {
  for (const kind of STACKING) {
    const c = unit.conditions.find((x) => x.kind === kind);
    if (c) tick(ctx, unit, kind, dotOf(unit, kind), { parts: dotStacks(c).map((s) => ({ id: s.id, tick: s.tick })) });
  }
  // One that eats a share of its bearer's most HP a stack (ConditionRule `ticksPct`: Venom): its stacks together.
  for (const kind of kindsWith("ticksPct")) {
    const c = unit.conditions.find((x) => x.kind === kind);
    if (!c) continue;
    // Only the stacks that count just now (Terrifying Visage: those whose maker can see it).
    const stacks = stacksNow(ctx.state, unit, c);
    if (stacks > 0) tick(ctx, unit, kind, pctTickOf(unit, kind, stacks), { stacks });
  }
}

/**
 * Leave an ability's effect on a unit: stacks of a stacking one or a spent one (SPENT), or any other for the turns it
 * says. `by`: who leaves it, for what their gear makes of it (addUses), and who asks for its second save (Inflict
 * `resist`): one made keeps it off.
 */
export function inflict(ctx: Ctx, unit: Unit, what: Inflict, by?: Unit): void {
  const stacks = "stacks" in what ? (what.stacks ?? 1) : 1;
  if (isStacking(what.effect)) addStacks(ctx, unit, what.effect, stacks, { tick: "tick" in what ? what.tick : undefined });
  else if (isSpent(what.effect)) addUses(ctx, unit, what.effect, stacks, by);
  else if ("turns" in what && by && ruleOf(what.effect).piles) {
    // A condition that piles up, one stack for each time it is left, its number what its maker makes of a stack (ConditionRule `piles`).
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
    }
  } else if ("turns" in what && ruleOf(what.effect).inParts) {
    // A part of its own, its own turns and number, and who left it (ConditionRule `inParts`: a Specter's drains).
    if (unit.down || !takesHold(ctx, unit, what.effect)) return;
    addPart(ctx, unit, what.effect, what.turns, what.amount ?? 1, by?.id);
  } else if ("turns" in what && ruleOf(what.effect).stacksFree) {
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
  // What its giver holds (PassiveHooks `giveMore`: Close Harmony): a stack given near at hand, to someone with none of it yet, is more than one.
  if (by && !(held && usesLeft(held) > 0)) for (const { hook } of hooksOf(by, "giveMore")) if (hook.kinds.includes(kind) && gap(by, unit) <= hook.within) uses = Math.max(uses, hook.stacks);
  addCondition(ctx, unit, kind, UNTIMED_KEEPS, (held ? usesLeft(held) : 0) + uses);
}

/** A unit Unseen gives itself away (it has used an ability, thrown something, shoved): it can be seen again. */
export function giveAway(ctx: Ctx, unit: Unit): void {
  if (!unseen(unit)) return;
  removeCondition(unit, "unseen");
  ctx.events.push({ t: "seen", id: unit.id });
}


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

/** A unit goes down: no HP left, nothing on it any more. */
export function strikeDown(ctx: Ctx, unit: Unit, into?: Unit["under"]): void {
  if (unit.down) return;
  fall(ctx, unit, into);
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

function fall(ctx: Ctx, unit: Unit, into?: Unit["under"]): void {
  if (undying(ctx, unit)) return;
  // What their gear does as they go (TraitTrigger `downed`: Martyr, Resurrection): healed above 0 by it, they stay up.
  // At 0 first, whatever put them down (a pit takes them whole).
  unit.hp = 0;
  react(ctx, unit, "downed");
  if (unit.hp > 0) return;
  // What goes on to another of their side with them (ConditionRule `passesOnFall`: the Black Spot).
  const passing = unit.conditions.filter((c) => ruleOf(c.kind).passesOnFall);
  const carried = unit.conditions;
  unit.hp = 0;
  unit.down = true;
  if (into) unit.under = into;
  unit.conditions = [];
  syncDrainedHp(unit);
  ctx.events.push({ t: "down", id: unit.id, ...(into ? { into } : {}) });
  // What everyone else holds for one going down (TraitTrigger `ally_downed`, `foe_downed`: Never Forget). A creature
  // someone called is not an ally going down.
  for (const other of ctx.state.units) {
    if (other === unit || (other.side === unit.side && unit.summon)) continue;
    react(ctx, other, other.side === unit.side ? "ally_downed" : "foe_downed", unit);
  }
  for (const spot of passing) passSpot(ctx, unit, spot);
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
 * A condition on one who has fallen before it ran out (ConditionRule `passesOnFall`: the Black Spot) goes to the nearest of their side still standing (in the fight,
 * if one is on), for what it had left, still laid by whoever laid it.
 */
function passSpot(ctx: Ctx, from: Unit, spot: UnitCondition): void {
  const { state } = ctx;
  const next = state.units
    .filter((u) => u.side === from.side && u.id !== from.id && !u.down && (!state.encounter || inFight(state, u.id)))
    .sort((a, b) => gap(a, from) - gap(b, from) || a.id.localeCompare(b.id))[0];
  if (!next) return;
  addCondition(ctx, next, spot.kind, spot.rounds);
  const laid = next.conditions.find((c) => c.kind === spot.kind);
  if (!laid) return;
  laid.by = spot.by;
  if (spot.carried) laid.carried = spot.carried;
}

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
 * Whether what fights do reaches a unit now: it is in one, or touched by what opens one (Ctx.opening). Out of a fight
 * nothing takes hold on it (takesHold) and the ground and the weather do it no harm (surfaces.ts, weather.ts).
 */
export const inPlay = (ctx: Ctx, unit: Unit): boolean => !!ctx.opening || inFight(ctx.state, unit.id);

/** Whether a condition can be put on a unit now: on one in play (inPlay), and on any other only what outlasts fights. */
const takesHold = (ctx: Ctx, unit: Unit, kind: Condition): boolean => inPlay(ctx, unit) || OUTLASTS_FIGHT.has(kind);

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
  // A condition that takes more from every blow (ConditionRule `takesMorePct`: Frozen): a share more of whatever hits it, from anyone.
  for (const kind of kindsWith("takesMorePct")) {
    const extra = has(target, kind) ? Math.floor((amount * ruleOf(kind).takesMorePct!) / 100 + 1e-9) : 0;
    if (extra > 0) more.push({ name: CONDITION_INFO[kind].name, n: extra });
  }
  // One that adds a share more for each stack to every blow of the one who laid it, from any ability of theirs that harms (ConditionRule `cutsDeeperPct`: Deep Cuts).
  if (by && by.side !== target.side && !opts.splash && amount > 0) {
    for (const kind of kindsWith("cutsDeeperPct")) {
      const cuts = target.conditions.find((c) => c.kind === kind && c.by === by.id);
      const extra = cuts ? Math.floor((amount * (cuts.amount ?? 1) * ruleOf(kind).cutsDeeperPct!) / 100 + 1e-9) : 0;
      if (extra > 0) more.push({ name: CONDITION_INFO[kind].name, n: extra });
    }
  }
  amount += more.reduce((n, m) => n + m.n, 0);
  // What took a share off before HP did, each told on the hit with what it took (its `cut`).
  const cut: RollMod[] = [];
  const cutBy = (name: string, from: number, to: number) => {
    if (to < from) cut.push({ name, n: from - to });
    return to;
  };
  const whole = Math.max(weakly ? 0 : 1, Math.round(amount * weak));
  let dealt = cutBy(heldCutBy(target), whole, heldCut(target, whole));
  // And one that takes less (ConditionRule `takesLessPct`: Guarded).
  for (const kind of kindsWith("takesLessPct")) if (has(target, kind)) dealt = cutBy(CONDITION_INFO[kind].name, dealt, Math.ceil((dealt * (100 - ruleOf(kind).takesLessPct!)) / 100 - 1e-9));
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
  // What the passives its dealer holds do for it (PassiveHooks `dealtDamage`: Piper's Call).
  if (by && by.side !== target.side && dealt > 0) for (const { hook } of hooksOf(by, "dealtDamage")) hook(ctx, by, target, opts.what, dealt);
  // Starfire (`north_star`): whatever its bearer strikes on the other side catches fire (ConditionRule `strikeLeaves`).
  if (by && by.side !== target.side && !weakly) for (const c of by.conditions) if (ruleOf(c.kind).strikeLeaves) addStacks(ctx, target, ruleOf(c.kind).strikeLeaves!, 1, { tick: c.carried?.tick });
  // What its bearer's attacks are spurred on with (SPURS: a Frenzy's Bleeding) is left on whoever they draw blood from.
  if (by && by.side !== target.side && dealt > 0 && !weakly) for (const [, spur] of spursOn(by)) if (spur.leaves) addStacks(ctx, target, spur.leaves, 1, { tick: by.side === "enemy" ? enemyTick(spur.leaves, unitTier(by)) : undefined });
  return dealt;
}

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
  const cut: RollMod[] = [...(whole < raw ? overTimeCuts(target, raw - whole) : []), ...(held < whole ? [{ name: heldCutBy(target), n: whole - held }] : [])];
  ctx.events.push({ t: "tick", target: target.id, kind, amount: dealt, ...(weak > 1 && element ? { weak: element } : {}), ...(cut.length > 0 ? { cut } : {}), ...of });
  if (target.hp <= 0) fall(ctx, target);
}

/** Heal a unit. Someone down is back on their feet. Any healing closes one stack of Bleeding. Returns what was healed. */
export function heal(ctx: Ctx, target: Unit, amount: number, opts: { actor: string | null; what: string; dice?: Rolled; over?: string }): number {
  // A healer of the same side: what their gear makes of the heal (healedBy).
  const healer = opts.actor ? ctx.state.units.find((u) => u.id === opts.actor && u.side === target.side) : undefined;
  let dice = opts.dice;
  const base = amount;
  // What the passives its healer holds add to it (PassiveHooks `healMore`: Drenched Mending).
  if (healer && amount > 0) {
    for (const { id, hook } of hooksOf(healer, "healMore")) {
      const extra = hook(ctx, healer, target, amount);
      amount += extra;
      if (dice && extra > 0) dice = { ...dice, plus: dice.plus + extra, total: dice.total + extra, mods: [...(dice.mods ?? []), { name: GEAR_PASSIVES[id].name, n: extra }] };
    }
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
    if (dice) dice = { ...dice, plus: dice.plus + cut - amount, total: dice.total + cut - amount, mods: [...(dice.mods ?? []), { name: CONDITION_INFO[healCutBy(target)!].name, n: cut - amount }] };
    amount = cut;
  }
  // Hard Shell: a share of it kept as a heal, and a shield made of what is kept (PassiveDef `healShield`). Not a Help's hand up.
  const shellDef = healer && opts.what !== "help" ? passiveDefs(healer.passives).find((d) => d.healShield) : undefined;
  const shell = shellDef?.healShield;
  let shieldOn = 0;
  if (shell && amount > 0) {
    const kept = Math.floor(amount * shell.heal + 1e-9);
    if (dice && kept < amount) dice = { ...dice, plus: dice.plus + kept - amount, total: dice.total + kept - amount, mods: [...(dice.mods ?? []), { name: shellDef!.name, n: kept - amount }] };
    amount = kept;
    shieldOn = Math.round(kept * shell.shield);
  }
  if (amount > 0) quietly(ctx, () => staunch(target));
  if (target.down) {
    getUp(target);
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
  if (shieldOn > 0) addShield(ctx, target, shieldOn, [{ name: shellDef!.name, n: shieldOn }]);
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

/** What the passives of a healer leave on anyone of theirs they have just healed, themselves too (PassiveHooks `healed`: Heartwood, Coral Ward, Rousing Air). */
function healedBy(ctx: Ctx, healer: Unit, target: Unit): void {
  for (const { hook } of hooksOf(healer, "healed")) hook(ctx, healer, target);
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

/** An attack of the unit's that does harm is over (a blow, a shot, a blast): one use of each of its spurs is spent. */
export function attackMade(ctx: Ctx, unit: Unit): void {
  for (const [kind] of spursOn(unit)) spendUse(ctx, unit, kind);
}

/** A roll to hit was made: one lucky roll is spent. */
export function spendLuck(ctx: Ctx, unit: Unit): void {
  spendUse(ctx, unit, "lucky");
}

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

export function saveRoll(ctx: Ctx, unit: Unit, vs: number, label: string, opts: { disadvantage?: string | readonly string[]; advantage?: readonly string[]; against?: Condition; by?: string; harms?: boolean } = {}): Roll {
  // Within a Terror Aura of the other side's, every save is made with disadvantage.
  const worse = [...(typeof opts.disadvantage === "string" ? [opts.disadvantage] : (opts.disadvantage ?? [])), dreadOver(ctx.state, unit)].filter((w): w is string => !!w);
  const against = opts.against;
  const better = [...(opts.advantage ?? [])];
  if (against) better.push(...GEAR_TRAITS.filter((t) => traitOf(unit, t) > 0 && (TRAITS[t].advantageAgainst as readonly string[] | undefined)?.includes(against)).map((t) => TRAITS[t].name));
  better.push(...firstSave(ctx.state, unit));
  // Rattled (a Grave Hulk's Grave Roar): this save has disadvantage, and a stack of it is spent on it.
  if (has(unit, "rattled")) {
    worse.push(CONDITION_INFO.rattled.name);
    spendUse(ctx, unit, "rattled");
  }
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
