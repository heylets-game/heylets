// What each condition DOES, as data: one entry per condition kind in CONDITION_RULES, and the engine (engine.ts), the
// turn (zone.ts), the AI and the reaction rules ask it instead of naming a kind. To give a condition a new rule, say it
// here; to add a new KIND of rule, add a field to ConditionRule and one place that reads it.
//
// This is what a condition does in play. How it reads (its name, colour and blurb) is kit.ts CONDITION_INFO; the flat
// numbers some give their bearer (a Swift Omen) are kit.ts CONDITION_BONUS; what an aura hands out is kit.ts AURA_GIVES.
//
// The ORDER of the entries is the order the engine goes through them wherever it goes through more than one at a
// time (the advantage a roll is given, the Defence a unit has, the turn a unit loses first), so it is kept as it was
// when these were if-checks: do not tidy it into alphabetical order.

import type { GearTrait } from "../gear/traits";
import { PASSIVE_TUNING } from "../gear/passives";
import { DEEP_CUTS_PCT, FESTERING_HEAL_PCT, VENOM_PCT, VISAGE_PCT, FROZEN_MORE_PCT, GUARDED_CUT_PCT, SUNDERED_DEFENCE, type Element, type StackingEffect, type SpentEffect } from "../content";
import { CORAL_ARMOR } from "./kit";
import type { Condition, Unit, UnitCondition } from "./types";

/**
 * Where among the other sources of advantage and disadvantage on an attack an edge of a condition's comes (engine.ts
 * attackContext): the engine adds its own sources (a spur, what gear gives, an ally beside) between these, and the
 * order of them is the order the roll's reasons are told in.
 * - `early`: the first of the advantages (the target's conditions, then the attacker's) and the first disadvantage.
 * - `afterSpurs`: after a spur's advantage.
 * - `afterTraits`: after what gear gives the attacker or the target for a first roll, a revenge or a blow of opportunity.
 * - `afterMarks`: after what a foe's passive marks them with.
 * - `afterShooters`: after the disadvantage of shooting with an enemy beside.
 */
export type EdgeSlot = "early" | "afterSpurs" | "afterTraits" | "afterMarks" | "afterShooters";

/** A reason an attack has advantage or disadvantage for a condition on one side of it (ConditionRule `edges`). */
export interface AttackEdge {
  /** Which side of the attack has the condition: the one making it, or the one it is made at. */
  whose: "attacker" | "target";
  gives: "advantage" | "disadvantage";
  slot: EdgeSlot;
  /** Its short name, for the roll (Roll `advWhy`). */
  name: string;
  /** Why, in a few words, for the tooltip. */
  why: string;
  /** Only for an attack by hand (`melee`) or from a distance (`ranged`). */
  at?: "melee" | "ranged";
  /** Only when the attack is between the two sides, not at one of the attacker's own. */
  foesOnly?: true;
}

/** What a condition gives its bearer's Defence or saves for as long as it is on them, by the number on it (ConditionRule `moment`). */
export interface MomentMod {
  name: string;
  n: (c: UnitCondition) => number;
}

/** What a condition does. Every field is optional: a condition with none is only what its blurb says. */
export interface ConditionRule {
  /** Counts as a wound: a Cleanse lifts it, and abilities that grow with wounds count it (engine.ts DEBUFFS). */
  debuff?: true;
  /** What it is made of when it hurts (a tick of it): a Burning is fire. */
  element?: Element;
  /** Takes its bearer's next turn, and until then keeps it from striking at anyone passing (zone.ts takes it). */
  losesTurn?: true;
  /**
   * What it keeps its bearer from doing while it is on them: `moving` (no walking, even with AP to spend),
   * `reacting` (no blow at anyone passing) and `acting` (a turn in the middle goes no further). `losesTurn` blocks
   * reacting without saying so.
   */
  blocks?: readonly ("moving" | "reacting" | "acting")[];
  /** Is not kept in turns but in uses (its `amount`), spent as they are used, so the turns do not run it down (engine.ts UNTIMED). */
  untimed?: true;
  /** Still on a unit when the fight is over: the only kind that does not go with it (engine.ts OUTLASTS_FIGHT). */
  outlastsFight?: true;
  /** A trait of a hero's gear that keeps it off them. */
  wardedBy?: GearTrait;
  /** Cannot be put on a unit who has any of these. */
  keptOffBy?: readonly Condition[];
  /** Putting it on takes these off. */
  clears?: readonly Condition[];
  /** A Wind-god's Shanty keeps it off whoever it reaches, and takes it off them when it does. */
  windwardFrees?: true;
  /** What it does to how far each AP of walking goes: halved or doubled, at once if it is put on mid-turn. */
  stride?: "halve" | "double";
  /** Put on mid-turn, it leaves no walking for the rest of it; at the start of a turn it is got up from for `getUp` AP. */
  flattens?: { getUp: number };
  /** Those who have it save with disadvantage against being shoved over an edge (`Catch the edge`). */
  slipsEdge?: true;
  /** Its bearer takes this much more, in percent, from every blow. */
  takesMorePct?: number;
  /** Its bearer takes this much less, in percent, from every blow until its next turn. */
  takesLessPct?: number;
  /** Each stack of it (its `amount`) makes every blow of whoever laid it on its bearer do this much more damage, in percent, from any ability of theirs that harms. */
  cutsDeeperPct?: number;
  /** Piles up: one stack for each time it is left (by an ability's `turns` effect). Stacks from two makers do not mix: the latest maker's replace the other's. */
  piles?: true;
  /**
   * Piles up with no maker: one stack more for each time it is left (by an ability's `turns` effect), stacks from anyone
   * mixing, and the count of all of them started over by the latest (Venom).
   */
  stacksFree?: true;
  /** At the start of each of its bearer's turns, takes this share, in percent, of their most HP for each stack (engine.ts pctTickOf: Venom). */
  ticksPct?: number;
  /**
   * Held in parts (UnitCondition `parts`): each time it is left (by an ability's `turns` effect) is a part of its own, with
   * its own count of turns, its number (the Inflict's `amount`, 1 when not said) and who left it (engine.ts addPart). Its
   * `amount` is theirs added together. A Specter's drains and Terrifying Visage.
   */
  inParts?: true;
  /** The number an enemy's ability leaves it with (the Inflict's `amount`) grows with the enemy's tier, as its damage does (enemystats.ts grownLeft). */
  growsWithTier?: true;
  /**
   * Held in parts (`inParts`): a part counts for what it does (its `ticksPct`) only while whoever left it stands in the fight
   * and can see its bearer (engine.ts partsSeen). Terrifying Visage.
   */
  whileSeen?: true;
  /** Its bearer gets this much less, in percent, from every heal. */
  healsLessPct?: number;
  /** Leaves its bearer's Defence this many points more or less (a number each of what is on it: Coral Armor's may be bigger). */
  defence?: MomentMod;
  /** Leaves its bearer's saves this many points more or less. */
  saves?: MomentMod;
  /** Each time its bearer loses HP, by any means, it leaves `gives` stacks of a spent effect, while they have fewer than `upTo`. */
  onHurt?: { gives: SpentEffect; upTo: number };
  /**
   * Spurs on its bearer's next attacks, one use each (an UNTIMED condition): what each does for an attack that does
   * harm. `advantage`: rolled with advantage. `leaves`: a stack of this on whoever it draws blood from. `damage`: more
   * damage, its `carried.damage`.
   */
  spur?: { advantage?: boolean; leaves?: StackingEffect; damage?: true };
  /** Adds its `carried.damage` to the first foe each ability of its bearer's hurts, one use spent on it (an UNTIMED condition). */
  blowBonus?: true;
  /** Whatever its bearer strikes on the other side catches fire: a stack of this, with the tick it was laid with. */
  strikeLeaves?: StackingEffect;
  /** Its bearer falls with it on: it goes to the nearest of their side still standing, for what it had left. */
  passesOnFall?: true;
  /** Reasons an attack has advantage or disadvantage, for a unit holding it on either side. */
  edges?: readonly AttackEdge[];
}

/** An edge, written short: the side, what it gives, where it goes, its name and why. */
const edge = (whose: AttackEdge["whose"], gives: AttackEdge["gives"], slot: EdgeSlot, name: string, why: string, rest: Pick<AttackEdge, "at" | "foesOnly"> = {}): AttackEdge => ({ whose, gives, slot, name, why, ...rest });

const rules = {
  exposed: { debuff: true, edges: [edge("target", "advantage", "early", "Exposed", "the target is Exposed")] },
  // The two that lose a turn go in this order: the first of them is the one told when a turn is lost.
  stunned: { debuff: true, losesTurn: true, edges: [edge("target", "advantage", "early", "Stunned", "the target is Stunned")] },
  frozen: {
    debuff: true,
    losesTurn: true,
    takesMorePct: FROZEN_MORE_PCT,
    edges: [edge("target", "advantage", "early", "Frozen", "the target is Frozen")],
  },
  prone: {
    debuff: true,
    wardedBy: "steady",
    blocks: ["moving", "reacting", "acting"],
    flattens: { getUp: 1 },
    slipsEdge: true,
    edges: [
      edge("target", "advantage", "early", "Prone", "the target is Prone", { at: "melee" }),
      edge("target", "disadvantage", "afterShooters", "Prone", "the target is Prone", { at: "ranged" }),
    ],
  },
  unseen: { edges: [edge("attacker", "advantage", "early", "Unseen", "you are Unseen")] },
  obscured: {
    edges: [
      edge("attacker", "advantage", "early", "Obscured", "you are hidden in smoke"),
      edge("target", "disadvantage", "early", "Obscured", "the target is hidden in smoke"),
    ],
  },
  inspired: { untimed: true, edges: [edge("attacker", "advantage", "early", "Inspired", "you are Inspired")] },
  lucky: { untimed: true, outlastsFight: true, edges: [edge("attacker", "advantage", "early", "Lucky", "you are Lucky")] },
  frenzied: { untimed: true, spur: { advantage: true, leaves: "bleeding" } },
  heartwood: { untimed: true, spur: { damage: true } },
  motes: { untimed: true, blowBonus: true },
  bolstered: { untimed: true },
  mighty: { untimed: true },
  resolute: { untimed: true },
  // Resolute's mirror: each stack is a save made with disadvantage (engine.ts saveRoll spends one).
  rattled: { untimed: true, debuff: true },
  guiding_light: { edges: [edge("target", "advantage", "afterSpurs", "Guiding Light", "the target is lit by Guiding Light", { foesOnly: true })] },
  poisoned: { debuff: true, edges: [edge("attacker", "disadvantage", "afterTraits", "Poisoned", "Poisoned")] },
  fumbling: { untimed: true, debuff: true, edges: [edge("attacker", "disadvantage", "afterTraits", "Fumbling", "Fumbling")] },
  black_spot: {
    passesOnFall: true,
    edges: [edge("attacker", "disadvantage", "afterTraits", "Black Spot", "the Black Spot is on you")],
  },
  red_sky: { edges: [edge("attacker", "disadvantage", "afterMarks", "Red Sky", "Red Sky at Morning")] },
  blinded: { debuff: true, edges: [edge("attacker", "disadvantage", "afterMarks", "Blinded", "you are Blinded")] },
  bleeding: { debuff: true },
  burning: { debuff: true, element: "fire", wardedBy: "fireproof", keptOffBy: ["wet"] },
  slowed: { debuff: true, wardedBy: "freedom_of_movement", windwardFrees: true, stride: "halve" },
  hasted: { stride: "double" },
  wet: { clears: ["burning"] },
  guarded: { takesLessPct: GUARDED_CUT_PCT },
  deep_cuts: { untimed: true, debuff: true, cutsDeeperPct: DEEP_CUTS_PCT, piles: true },
  festering: { debuff: true, healsLessPct: FESTERING_HEAL_PCT },
  venom: { debuff: true, stacksFree: true, ticksPct: VENOM_PCT },
  // A Specter's: each stack its own, for its own turns.
  // What they take off a stat is rules.ts CONDITION_DRAINS.
  vit_drain: { debuff: true, inParts: true, growsWithTier: true },
  str_drain: { debuff: true, inParts: true, growsWithTier: true },
  terrifying_visage: { debuff: true, inParts: true, ticksPct: VISAGE_PCT, whileSeen: true },
  memento_mori: { debuff: true, onHurt: { gives: "fumbling", upTo: 1 } },
  north_star: { strikeLeaves: "burning" },
  coral_armor: { defence: { name: "Coral Armor", n: (c) => c.carried?.defence ?? CORAL_ARMOR.defence } },
  sundered: { debuff: true, defence: { name: "Sundered", n: () => -SUNDERED_DEFENCE } },
  coral_ward: {
    defence: { name: "Coral Ward", n: () => PASSIVE_TUNING.coralDefence },
    saves: { name: "Coral Ward", n: () => PASSIVE_TUNING.coralSaves },
  },
  reeling: { debuff: true },
  fettered: { debuff: true },
  weakened: { debuff: true },
} satisfies { [K in Condition]?: ConditionRule };

/** Every condition that has rules of its own, by kind (what a kind without one does is only what its blurb says). */
export const CONDITION_RULES: { readonly [K in Condition]?: ConditionRule } = rules;

/** The rule of a condition kind: empty for one with none. */
export const ruleOf = (kind: Condition): ConditionRule => CONDITION_RULES[kind] ?? NO_RULE;
const NO_RULE: ConditionRule = {};

/** The kinds with this field set (any value but undefined), in the table's order. */
export const kindsWith = (field: keyof ConditionRule): readonly Condition[] => {
  let kinds = WITH.get(field);
  if (!kinds) WITH.set(field, (kinds = (Object.keys(CONDITION_RULES) as Condition[]).filter((k) => CONDITION_RULES[k]![field] !== undefined)));
  return kinds;
};
const WITH = new Map<keyof ConditionRule, readonly Condition[]>();

/** The kinds that take their bearer's next turn (ConditionRule `losesTurn`), in the order the first of them is told. */
type TurnLosing = { [K in keyof typeof rules]: (typeof rules)[K] extends { losesTurn: true } ? K : never }[keyof typeof rules];
export const LOSES_TURN: readonly TurnLosing[] = kindsWith("losesTurn") as readonly TurnLosing[];

/** The conditions that count as wounds, for abilities that grow with them and a Cleanse (ConditionRule `debuff`). */
export const DEBUFFS: readonly Condition[] = kindsWith("debuff");

/** Conditions kept in uses, not turns (ConditionRule `untimed`). */
export const UNTIMED: ReadonlySet<string> = new Set(kindsWith("untimed"));

/** The only conditions a unit keeps out of a fight (ConditionRule `outlastsFight`). */
export const OUTLASTS_FIGHT: ReadonlySet<Condition> = new Set(kindsWith("outlastsFight"));

/** Conditions that leave something more on their bearer each time they lose HP (ConditionRule `onHurt`). */
export const ON_HURT: Partial<Record<Condition, NonNullable<ConditionRule["onHurt"]>>> = Object.fromEntries(kindsWith("onHurt").map((k) => [k, CONDITION_RULES[k]!.onHurt!]));

/** Untimed conditions that spur on their bearer's next attacks (ConditionRule `spur`). */
export const SPURS: Partial<Record<Condition, NonNullable<ConditionRule["spur"]>>> = Object.fromEntries(kindsWith("spur").map((k) => [k, CONDITION_RULES[k]!.spur!]));

/** Untimed conditions that add to the first foe an ability hurts (ConditionRule `blowBonus`). */
export const BLOW_BONUSES: readonly Condition[] = kindsWith("blowBonus");

/** Whether this kind blocks that (ConditionRule `blocks`; a kind that loses a turn blocks reacting). */
export const blocksKind = (kind: Condition, what: "moving" | "reacting" | "acting"): boolean => {
  const r = ruleOf(kind);
  return !!r.blocks?.includes(what) || (what === "reacting" && !!r.losesTurn);
};

/** What of the table's Defence or saves (ConditionRule `defence`, `saves`) is on a unit with these conditions, a name each, in the table's order. */
export function momentMods(conditions: readonly UnitCondition[], what: "defence" | "saves"): { name: string; n: number }[] {
  const out: { name: string; n: number }[] = [];
  for (const kind of kindsWith(what)) {
    const c = conditions.find((x) => x.kind === kind);
    if (c) out.push({ name: CONDITION_RULES[kind]![what]!.name, n: CONDITION_RULES[kind]![what]!.n(c) });
  }
  return out;
}
