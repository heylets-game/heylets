// The Warlock's sea. Drowning is a condition on an enemy that comes in
// stacks (its `amount`): at the start of each of its turns it loses a little
// HP for every stack, then must hold its breath (a save, harder for
// every stack) or lose 2 of its AP. Every stack laid on starts the count again
// for all of them. Two curses lay the stacks: the Curse of Drowning, one
// whenever the enemy starts or ends a turn standing in water, and the Black
// Spot, one at the end of each of its turns. The Black Spot also spoils its
// attacks (engine.ts attackContext), and is passed on to the nearest of its
// side when it falls (engine.ts fall).
//
// The start and end of a turn call in here from zone.ts; the abilities that
// lay the curses are in combat.ts.

import { addCondition, saveRoll, tick, type Ctx } from "./engine";
import { has, inWater, removeCondition } from "./unitstate";
import { flies } from "./geometry";
import { passiveDefs } from "../classpassives";
import { ACTION_AP, DROWNING, breathDc, drowningDamage } from "./kit";
import type { Budget, CurseKind, StackSource, Unit, ZoneState } from "./types";

/** The stacks of Drowning on a unit, 0 for none. */
export const drowningStacks = (unit: Pick<Unit, "conditions">): number => unit.conditions.find((c) => c.kind === "drowning")?.amount ?? 0;

/**
 * Lay `stacks` more stacks of Drowning on a unit. All of them, old and new, run DROWNING.rounds more of its turns.
 * `dc`: the save DC of whoever lays them, what holding its breath is rolled against (breathDc); of several layers', the
 * hardest. `from`: the curse on it that lays them, when it is not whoever is acting (the combat metrics credit its layer).
 */
export function drown(ctx: Ctx, unit: Unit, stacks: number, dc?: number, from?: StackSource): void {
  if (unit.down || stacks <= 0) return;
  // The count starts again: addCondition keeps the longer of what is left and what is laid, and what is left is never more.
  addCondition(ctx, unit, "drowning", DROWNING.rounds, drowningStacks(unit) + stacks, undefined, { added: stacks, ...(from ? { from } : {}) });
  const laid = unit.conditions.find((c) => c.kind === "drowning");
  if (laid && dc !== undefined) laid.carried = { ...laid.carried, dc: Math.max(dc, laid.carried?.dc ?? 0) };
}

/** The Curse of Drowning bites: the unit carries it and stands in water (not flying over it). */
const cursedInWater = (state: ZoneState, unit: Unit): boolean => has(unit, "drowning_curse") && inWater(state, unit) && !flies(unit);

/** A unit's turn starts: the Curse takes hold if it starts in water, then every stack of Drowning takes its HP. */
export function drowningAtStart(ctx: Ctx, unit: Unit): void {
  if (unit.down) return;
  if (cursedInWater(ctx.state, unit)) drown(ctx, unit, 1, curseDc(unit, "drowning_curse"), { condition: "drowning_curse" });
  const stacks = drowningStacks(unit);
  if (stacks > 0) tick(ctx, unit, "drowning", drowningDamage(unit, stacks), { stacks });
}

/** With its turn underway and its budget set: it holds its breath, or loses ACTION_AP of its AP. */
export function holdBreath(ctx: Ctx, unit: Unit, budget: Budget): void {
  const stacks = drowningStacks(unit);
  if (unit.down || stacks <= 0) return;
  // A curse on it whose layer holds something for that (PassiveDef `curses` `breath`: Potent Curses): with disadvantage.
  const worse = unit.conditions.flatMap((c) => {
    const layer = c.by ? ctx.state.units.find((u) => u.id === c.by) : undefined;
    return passiveDefs(layer?.passives).filter((d) => d.curses?.breath?.includes(c.kind)).map((d) => d.name);
  });
  if (saveRoll(ctx, unit, breathDc(stacks, unit.conditions.find((c) => c.kind === "drowning")?.carried?.dc), "Hold your breath", { disadvantage: [...new Set(worse)] }).ok) return;
  budget.ap = Math.max(0, budget.ap - ACTION_AP);
  ctx.events.push({ t: "choked", id: unit.id });
}

/**
 * The stacks a unit is owed as its turn ends, by the curse that lays each: one for ending it in water with the Curse on
 * it, one for the Black Spot. Counted before its conditions run down (so a curse's last turn still counts), and laid
 * on after (so they run their full count).
 */
export const drowningOwed = (state: ZoneState, unit: Unit): ("drowning_curse" | "black_spot")[] =>
  unit.down ? [] : [...(cursedInWater(state, unit) ? (["drowning_curse"] as const) : []), ...(has(unit, "black_spot") ? (["black_spot"] as const) : [])];

/** The save DC of whoever laid a curse on a unit, as the curse carries it (layCurse): what the Drowning it lays is held against. */
export const curseDc = (unit: Unit, kind: "drowning_curse" | "black_spot"): number | undefined => unit.conditions.find((c) => c.kind === kind)?.carried?.dc;

/** Lay a curse that remembers who laid it (Curse of Drowning, the Black Spot), and their save DC, on an enemy, afresh. */
export function layCurse(ctx: Ctx, by: Pick<Unit, "id">, target: Unit, kind: CurseKind, rounds: number, dc?: number): void {
  if (target.down) return;
  removeCondition(target, kind);
  addCondition(ctx, target, kind, rounds);
  const laid = target.conditions.find((c) => c.kind === kind);
  if (!laid) return;
  laid.by = by.id;
  if (dc !== undefined) laid.carried = { dc };
}
