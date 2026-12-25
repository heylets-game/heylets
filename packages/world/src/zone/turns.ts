// Whose turn it is and what they have to spend on it: the unit a player acts as, the Action Points it has left, and
// what a thing it does takes from them. (Turns are started, ended and passed on in zone.ts.)

import type { Ctx } from "./engine";
import { unitById } from "./geometry";
import { AP_MAX, SUMMONS } from "./kit";
import { enemyMove } from "./enemystats";
import { heroMove } from "./rules";
import { modsOf } from "./mods";
import type { Budget, Unit, ZoneState } from "./types";
import { countDown } from "./unitstate";
import { react } from "./traitreactions";
import { weatherAtTurnEnd } from "./weather";
import { curseDc, drown, drowningOwed } from "./drowning";
import { quietly } from "./shown";

/** The unit a player is acting as: their own hero, or a stand-in they control. In the combat sandbox, anyone in its fight. */
export function mine(state: ZoneState, by: string, id: string): Unit | string {
  const unit = unitById(state, id);
  const sandboxed = !!unit && sandboxing(state, unit);
  if (!unit || (!sandboxed && (unit.side !== "hero" || (unit.id !== by && unit.controller !== by)))) return "That is not yours to move.";
  if (unit.down) return `${unit.name} is down.`;
  return unit;
}

/** In the combat sandbox, and in its fight: the dev may act as this unit whenever they like, for nothing. */
export const sandboxing = (state: ZoneState, unit: Unit): boolean => !!state.sandbox && !!state.encounter?.order.includes(unit.id);

/**
 * In the combat sandbox, what everyone in the fight has to spend, every time: as much AP as a turn can hold, movement
 * bought as it would be at the start of a turn (stride, with nothing to hold an enemy to its usual walk), and every
 * ability ready. Put right after every action, so nothing is ever spent.
 */
export function topUp(ctx: Ctx): void {
  const { state } = ctx;
  const enc = state.encounter;
  if (!state.sandbox || !enc) return;
  for (const u of state.units) {
    if (!enc.order.includes(u.id) || u.down) continue;
    const b = (enc.budgets[u.id] ??= { ap: AP_MAX, move: 0, stride: strideOf(state, u), disengaged: false });
    b.ap = AP_MAX;
    delete b.walk;
    u.cooldowns = {};
  }
}

/** What 1 AP of movement buys a unit, before anything that hastens or slows it. */
export function strideOf(state: ZoneState, unit: Unit): number {
  return unit.summon && unit.side === "hero" ? (SUMMONS[unit.kind]?.move ?? 1) : unit.side === "hero" && unit.stats ? heroMove(unit.stats) : enemyMove(unit.kind, modsOf(state.options).move);
}

/** What `unit` has left this turn, if it is in a fight: an error if it is not its turn, null if it is in no fight. */
export function budgetOf(state: ZoneState, unit: Unit): Budget | null | string {
  const enc = state.encounter;
  if (!enc || !enc.order.includes(unit.id)) return null;
  if (sandboxing(state, unit)) return enc.budgets[unit.id] ?? "It has nothing to spend.";
  if (!enc.acting.includes(unit.id) || enc.done.includes(unit.id)) return "It is not your turn.";
  return enc.budgets[unit.id] ?? "It is not your turn.";
}

/**
 * Spent out: no AP left, and no movement bought with it still to walk. A unit's turn ends on its own once it is, after
 * whatever it did has played out in full (stepZone), so nobody has to press End turn with nothing left to do.
 */
export const spentOut = (budget: Budget): boolean => budget.ap <= 0 && budget.move < 1 && (budget.course ?? 0) < 1;

/**
 * Run what `id` does (an action, an enemy's turn), noting what it spent of `budget` on it, and where among the step's
 * events it began (Ctx `spent`): for the combat metrics, which read AP spent off budgets, not events. AP lost before a
 * turn's first move (getting up, Reeling, choking: beginTurn) is not in it.
 */
export function spending<T>(ctx: Ctx, id: string, budget: Budget | undefined, fn: () => T): T {
  const was = budget?.ap;
  const at = ctx.events.length;
  const out = fn();
  if (budget && was !== undefined && was > budget.ap) (ctx.spent ??= []).push({ at, id, ap: was - budget.ap });
  return out;
}

/** Take `cost` AP from the budget, if there is one (out of a fight everything is free), or say why not. */
export function spend(budget: Budget | null, cost: number): string | null {
  if (!budget) return null;
  if (budget.ap < cost) return `That takes ${cost} AP, and you have ${budget.ap} left.`;
  budget.ap -= cost;
  return null;
}

/**
 * End a unit's turn: each cooldown and each condition has one turn less to run, bar conditions put on during this very turn.
 * Then the stacks of Drowning it is owed for how it ended the turn (drowning.ts), each running its full count.
 */
export function endTurn(ctx: Ctx, unit: Unit): void {
  // What gear does as a turn ends (TraitTrigger `turn_ended`, `foe_turn_ended`), while its AP left is still known: Rest, Immolate.
  react(ctx, unit, "turn_ended");
  for (const other of ctx.state.units.filter((u) => u.side !== unit.side)) react(ctx, other, "foe_turn_ended", unit);
  // A Sea Anemone stings an enemy that ends its turn on it or beside it.
  weatherAtTurnEnd(ctx, unit);
  for (const key of Object.keys(unit.cooldowns)) {
    unit.cooldowns[key] -= 1;
    if (unit.cooldowns[key] <= 0) delete unit.cooldowns[key];
  }
  const owed = drowningOwed(ctx.state, unit);
  // Read now: a curse on its last turn is gone by the time its stack is laid.
  const owedDc = { drowning_curse: curseDc(unit, "drowning_curse"), black_spot: curseDc(unit, "black_spot") };
  quietly(ctx, () => countDown(unit));
  for (const curse of owed) drown(ctx, unit, 1, owedDc[curse], { condition: curse });
}
