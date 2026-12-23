// What a passive held in the hand (gear/passives.ts GEAR_PASSIVES) DOES in a fight, as data: one entry per passive in
// PASSIVE_HOOKS, saying which moments of the fight it hooks and what it does there. The engine and the turn run the
// hooks of whatever a unit holds (hooksOf) and name no passive. A new one is a new entry, typed by its id, so a typo
// fails the typecheck.
//
// Passives that only change a number (Lamplight's light, Long Shot's reach, Hard Shell's shield...) need no hook:
// they are fields of their PassiveDef (gear/passives.ts, classpassives.ts), read through passiveDefs wherever they matter, and
// the class passives are all written that way. A hook here is for what takes a small function of its own.
//
// The ORDER of the entries is the order the hooks of one moment run in when a unit holds more than one (Starlit,
// Undertow and Point Blank are told in that order; so are Heartwood, Coral Ward and Rousing Air), as the if-checks
// they replace were. Do not sort it.
//
// This module and engine.ts import each other: nothing here runs until a fight does, so the cycle is harmless.

import { ABILITIES } from "../content";
import { statOf } from "./rules";
import { GEAR_PASSIVES, PASSIVE_TUNING, SHIELD_CUT, type GearPassive } from "../gear/passives";
import { gap } from "./geometry";
import { SHIELD_SET_ASIDE, tacticOf } from "./kit";
import { UNTIMED_KEEPS, has, usesLeft, wet } from "./unitstate";
import { addCondition, addUses, inspireNearest, type Ctx } from "./engine";
import type { Condition, Unit, ZoneState } from "./types";

/** What a hook that gives a share more damage returns: the percent more, for a blow of `ability` by `by` at `target`. */
type DamageShare = (state: ZoneState, by: Unit, target: Unit, ability: string | undefined) => number;

/**
 * Each engine moment a passive can hook, and what it is given. All of them are optional, and a passive may hook several.
 * - `damageShare`: a share more of the damage `by`'s blows do. `from: "side"`: held by anyone of `by`'s side standing,
 *   not only `by` (Starlit); the share is told by the passive's name when it is more than 0.
 * - `healMore`: how much more a heal by its holder does on `target`, of `amount`, told by the passive's name.
 * - `healed`: its holder has just healed `target` (themselves too) for something.
 * - `giveMore`: a stack of one of these `kinds` its holder gives to someone within `within` hexes who has none of it is `stacks` stacks.
 * - `dealtDamage`: its holder's blow of `what` hurt `target`, of the other side, for `dealt`.
 * - `attackAdvantage`: its holder's attack on `target` has advantage, for this name and reason, or not.
 * - `opportunityLanded`: its holder's blow of opportunity landed on `victim`.
 * - `forcedMove`: its holder has moved `target`, of the other side, by force (once for the whole of it).
 * - `takesLessPct`: its holder takes this much less, in percent, from every blow and tick (never under 1 of a hit that does any).
 * - `defenceSetAside`: the Defence its holder loses while a torch is in their hand.
 */
export interface PassiveHooks {
  damageShare?: { from: "self" | "side"; pct: DamageShare };
  healMore?: (ctx: Ctx, healer: Unit, target: Unit, amount: number) => number;
  healed?: (ctx: Ctx, healer: Unit, target: Unit) => void;
  giveMore?: { kinds: readonly Condition[]; within: number; stacks: number };
  dealtDamage?: (ctx: Ctx, by: Unit, target: Unit, what: string, dealt: number) => void;
  attackAdvantage?: (state: ZoneState, attacker: Unit, target: Unit) => { name: string; why: string } | undefined;
  opportunityLanded?: (ctx: Ctx, holder: Unit, victim: Unit) => void;
  forcedMove?: (ctx: Ctx, holder: Unit, target: Unit) => void;
  takesLessPct?: number;
  defenceSetAside?: number;
}

/** A moment (or a number) a passive can hook: a key of PassiveHooks. */
export type HookKey = keyof PassiveHooks;

export const PASSIVE_HOOKS: { readonly [P in GearPassive]?: PassiveHooks } = {
  shield: { takesLessPct: SHIELD_CUT, defenceSetAside: SHIELD_SET_ASIDE },
  drenched_mending: {
    // More for an ally who is Wet or stands in water.
    healMore: (ctx, _healer, target, amount) => (has(target, "wet") || wet(ctx.state, target) ? Math.floor((amount * PASSIVE_TUNING.drenchedPct) / 100 + 1e-9) : 0),
  },
  flanking: {
    attackAdvantage: (state, attacker, target) =>
      state.units.some((u) => u.side === attacker.side && u.id !== attacker.id && !u.down && gap(u, target) <= 1) ? { name: "Flanking", why: "an ally of yours is beside the target" } : undefined,
  },
  hooked: {
    // A blow of opportunity that lands leaves the one walking away Slowed.
    opportunityLanded: (ctx, _holder, victim) => {
      if (!victim.down) addCondition(ctx, victim, "slowed", PASSIVE_TUNING.hookedTurns);
    },
  },
  heartwood: {
    healed: (ctx, healer, target) => {
      const n = Math.max(1, Math.round(statOf(healer, "wis") * PASSIVE_TUNING.heartwoodWis));
      addCondition(ctx, target, "heartwood", UNTIMED_KEEPS, 1);
      const held = target.conditions.find((c) => c.kind === "heartwood");
      // It does not stack: the stronger of the two is kept.
      if (held) held.carried = { damage: Math.max(held.carried?.damage ?? 0, n) };
    },
  },
  coral_ward: {
    healed: (ctx, healer, target) => {
      addCondition(ctx, target, "coral_ward", 1);
      const held = target.conditions.find((c) => c.kind === "coral_ward");
      if (held) held.until = healer.id;
    },
  },
  close_harmony: {
    // Near at hand, to someone with none of it yet, a stack is more than one.
    giveMore: { kinds: ["fumbling", "inspired"], within: PASSIVE_TUNING.harmonyRange, stacks: PASSIVE_TUNING.harmonyStacks },
  },
  pipers_call: {
    // An ability that hurts an enemy inspires the ally nearest it, once an ability.
    dealtDamage: (ctx, by, target, what) => {
      const key = `${by.id}:${what}`;
      ctx.piped ??= new Set();
      if (ctx.piped.has(key)) return;
      ctx.piped.add(key);
      inspireNearest(ctx, by, target);
    },
  },
  rousing_air: {
    // Only someone not Inspired already gets a stack; it does not pile more on.
    healed: (ctx, healer, target) => {
      const inspired = target.conditions.find((c) => c.kind === "inspired");
      if (!(inspired && usesLeft(inspired) > 0)) addUses(ctx, target, "inspired", 1, healer);
    },
  },
  starlit: {
    damageShare: { from: "side", pct: (_state, _by, target) => (has(target, "guiding_light") ? PASSIVE_TUNING.starlitPct : 0) },
  },
  undertow: {
    // For every stack of Drowning on the other side, all told.
    damageShare: {
      from: "self",
      pct: (state, by) => PASSIVE_TUNING.undertowPct * state.units.filter((u) => u.side !== by.side && !u.down).reduce((n, u) => n + (u.conditions.find((c) => c.kind === "drowning")?.amount ?? 0), 0),
    },
  },
  point_blank: {
    // An ability that reaches past arm's length, at a target beside them.
    damageShare: { from: "self", pct: (_state, by, target, ability) => (ability && ABILITIES[ability] && tacticOf(ability).reach !== "melee" && gap(by, target) <= 1 ? PASSIVE_TUNING.pointBlankPct : 0) },
  },
  off_balance: {
    // Whoever is moved by force by one holding it is left Fumbling.
    forcedMove: (ctx, holder, target) => addUses(ctx, target, "fumbling", 1, holder),
  },
};

/**
 * The passives `unit` holds that hook this (a key of PassiveHooks), with what they do there, in PASSIVE_HOOKS's order.
 * Each once, however many pieces give it.
 */
export function hooksOf<K extends HookKey>(unit: Pick<Unit, "passives"> | undefined, hook: K): { id: GearPassive; hook: NonNullable<PassiveHooks[K]> }[] {
  if (!unit?.passives?.length) return [];
  const out: { id: GearPassive; hook: NonNullable<PassiveHooks[K]> }[] = [];
  for (const id of Object.keys(PASSIVE_HOOKS) as GearPassive[]) {
    const found = PASSIVE_HOOKS[id]![hook];
    if (found !== undefined && unit.passives.includes(id)) out.push({ id, hook: found as NonNullable<PassiveHooks[K]> });
  }
  return out;
}

/**
 * What the passives held by `by` (or by their side, for one that is the whole side's) add to the damage they deal to
 * `target` with `ability`, a percentage each, by the passive's name (PassiveHooks `damageShare`), in PASSIVE_HOOKS's order.
 */
export function damageSharesOf(state: ZoneState, by: Unit, target: Unit, ability?: string): { name: string; pct: number }[] {
  const out: { name: string; pct: number }[] = [];
  for (const id of Object.keys(PASSIVE_HOOKS) as GearPassive[]) {
    const share = PASSIVE_HOOKS[id]!.damageShare;
    if (!share) continue;
    const held = share.from === "side" ? state.units.some((u) => u.side === by.side && !u.down && !!u.passives?.includes(id)) : !!by.passives?.includes(id);
    const pct = held ? share.pct(state, by, target, ability) : 0;
    if (pct > 0) out.push({ name: GEAR_PASSIVES[id].name, pct });
  }
  return out;
}
