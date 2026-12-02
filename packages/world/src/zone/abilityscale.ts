// How a hero's ability grows: which of its numbers get bigger, with what, and how fast. Each ability says so for
// itself in its tactic (kit.ts Tactic `scales`): a list of ways it grows, each one a number of the ability's (its
// damage, its heal, or any number of its tactic: its range, a shield's size, how many rounds it lasts), what that
// grows with (any stat, or the hero's level) and at what rate. An ability that says nothing grows as
// every ability always has (defaultScales). Damage and heals grow before they are turned into dice (rules.ts diceFor),
// as an enemy's do, so every hero ability hurts and heals with dice alone; what the moment adds on top (a Bard's
// tune, Rallied) is left to combat.ts.

import { PASSIVE_TUNING } from "../gear";
import { GEAR_TRAITS, TRAITS } from "../gearstats";
import type { StatKey } from "@gantt-quest/core";
import { ABILITIES, EFFECT_TICK, isStacking, type AbilityDef, type Inflict } from "../content";
import { SMUGGLED, TACTICS, THROWABLES, tacticOf, type Tactic, type ThrowableDef } from "./kit";
import { POINTS_PER_BONUS, SCALE_RATES, diceAverage, diceFor, statOf, type Dice, type ScaleRate } from "./rules";
import type { GroundPower, Unit } from "./types";

/** What an ability's number can grow with: one of the user's stats, or their level. */
export type ScaleSource = StatKey | "level";

/**
 * What a scale counts: one source, or several added up, each point of one worth its weight in the count
 * (`{ str: 1, wis: 1 }`: Strength and Wisdom together; `{ vit: 2, wis: 1 }`: a point of Vitality counts as two of Wisdom).
 */
export type ScaleBy = ScaleSource | Partial<Record<ScaleSource, number>>;

/** A tactic's own numbers, by name. */
type NumberKeys<T> = { [K in keyof T & string]-?: NonNullable<T[K]> extends number ? K : never }[keyof T & string];
/** The numbers inside a tactic's parts, as "part.number" ("ward.shield", "rally.rounds"). Lists (`scales`) are left out. */
type PartNumbers<T> = {
  [K in keyof T & string]-?: NonNullable<T[K]> extends number | readonly unknown[] ? never : NonNullable<T[K]> extends object ? `${K}.${NumberKeys<NonNullable<T[K]>>}` : never;
}[keyof T & string];

/** A number in an ability's tactic that can grow: "range", "radius", "cooldown", "ward.shield", "hide.rounds"… */
export type TacticNumber = NumberKeys<Tactic> | PartNumbers<Tactic>;

/**
 * Which of an ability's numbers grows: its damage (its AbilityDef `damage`, or its tactic's `dice`, and with it what
 * the ability hurts with besides: a Water Burst's spray), its heal (its `heal`, and the heals it spreads: Clarion
 * Call's ripple, Soothing Tone's), what it adds to its roll to hit (`to_hit`) or to the save it asks for (`save_dc`), each
 * how many turns of its condition a failed save leaves, or what each stack of Bleeding or Burning takes a turn
 * (`save_or.turns`, `save_or.tick`: its AbilityDef `saveOr`), the same of what it leaves outright
 * (`target_effect.turns`, `target_effect.tick`: its AbilityDef `targetEffect`), or a number of its tactic. How many
 * stacks an ability leaves does not grow.
 */
export type ScaledNumber =
  | "hp"
  | "defence"
  | "damage"
  | "heal"
  | "to_hit"
  | "save_dc"
  | "save_or.tick"
  | "save_or.turns"
  | "target_effect.tick"
  | "target_effect.turns"
  | TacticNumber;

interface ScaleBase {
  what: ScaledNumber;
  by: ScaleBy;
  /** Where counting starts: the count (ScaleBy) at which it adds nothing. 0 unless said. */
  from?: number;
  /** The least and most it can add (or take away, below `from`), however high or low what it grows with is. */
  atLeast?: number;
  atMost?: number;
}

/**
 * One way an ability grows. Either by a share of the number it grows, for every point over `from` (`share`: a
 * rate by name, as an enemy's ability grows with tier, or a share outright: 0.1 is a tenth more per point), or by
 * `add` for every `per` points over `from` (+1 for every 5 Strength is what a stat gives anywhere else: rules.ts statBonus).
 */
export type AbilityScale = ScaleBase & ({ share: ScaleRate | number; add?: never; per?: never } | { add: number; per?: number; share?: never });

/** How much `unit` has of what a scale grows with. */
export function sourceOf(unit: Pick<Unit, "stats" | "level">, by: ScaleSource): number {
  if (by === "level") return unit.level;
  return statOf(unit, by);
}

/** How many points `unit` has toward a scale (ScaleBy): its one source, or its sources by their weights, added up. */
export function countOf(unit: Pick<Unit, "stats" | "level">, by: ScaleBy): number {
  if (typeof by === "string") return sourceOf(unit, by);
  return (Object.entries(by) as [ScaleSource, number][]).reduce((n, [src, w]) => n + w * sourceOf(unit, src), 0);
}

/** What one scale adds to `base` (the number it grows, before any growth) for `unit`. Negative below where it starts counting. */
export function growthOf(scale: AbilityScale, unit: Pick<Unit, "stats" | "level">, base: number): number {
  const points = countOf(unit, scale.by) - (scale.from ?? 0);
  const n =
    scale.share !== undefined
      ? base * (typeof scale.share === "number" ? scale.share : SCALE_RATES[scale.share]) * points
      : scale.add * Math.floor(points / Math.max(1, scale.per ?? 1));
  return Math.min(scale.atMost ?? Infinity, Math.max(scale.atLeast ?? -Infinity, n));
}

/** `base` grown by every scale of `scales` that grows `what`, its stats counted together (pooled). Not rounded: what it is for decides that. */
export function grown(scales: readonly AbilityScale[], what: ScaledNumber, unit: Pick<Unit, "stats" | "level">, base: number): number {
  // Its stats counted together whatever list it is given (pooled): scalesOf's lists are pooled already, and pool to themselves.
  return pooled(scales.filter((s) => s.what === what)).reduce((n, s) => n + growthOf(s, unit, base), base);
}


/**
 * How an ability grows when it does not say: its damage, its heal, its roll to hit and the save it asks for, each by
 * the stat's bonus (+1 for every POINTS_PER_BONUS points, as rules.ts statBonus). Nothing grows with level: what an
 * ability does grows with its user's stats alone. An ability with no stat grows with nothing.
 */
export function defaultScales(def: Pick<AbilityDef, "stat" | "damage" | "heal">, tactic: Tactic): AbilityScale[] {
  const stat = def.stat;
  const byStat = (what: ScaledNumber): AbilityScale[] => (stat ? [{ what, by: stat, add: 1, per: POINTS_PER_BONUS, atLeast: 0 }] : []);
  const out: AbilityScale[] = [...byStat("to_hit"), ...byStat("save_dc")];
  if (def.damage || tactic.dice || tactic.spray) out.push(...byStat("damage"));
  if (def.heal || tactic.ripple) out.push(...byStat("heal"));
  return out;
}

const defaults = new Map<string, readonly AbilityScale[]>();
/** An ability's own scales with the defaults for what they leave out, kept by the list they were made from. */
const merged = new WeakMap<readonly AbilityScale[], readonly AbilityScale[]>();

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** A flat scale's sources as weights, each point of one counting for that many (ScaleBy). */
const weightsOf = (by: ScaleBy): Partial<Record<ScaleSource, number>> => (typeof by === "string" ? { [by]: 1 } : by);

/**
 * Scales that grow the same number with stats are counted together: every flat one of a number (`add`, the same
 * amount a step, counting from 0, with no least or most) that goes by stats alone is made one, its stats added up
 * before the steps are counted. Each stat keeps its own rate by its weight: +1 for every 5 Wisdom and +1 for every
 * 10 Strength is +1 for every 10 of twice the Wisdom and the Strength together. Level is not a stat, and keeps
 * its own count.
 */
export function pooled(scales: readonly AbilityScale[]): AbilityScale[] {
  const poolable = (s: AbilityScale): boolean =>
    s.add !== undefined && s.from === undefined && s.atLeast === undefined && s.atMost === undefined && !("level" in weightsOf(s.by)) && Number.isInteger(s.per ?? 1);
  const out: AbilityScale[] = [];
  const done = new Set<AbilityScale>();
  for (const s of scales) {
    if (done.has(s)) continue;
    const group = poolable(s) ? scales.filter((o) => !done.has(o) && poolable(o) && o.what === s.what && o.add === s.add) : [s];
    for (const g of group) done.add(g);
    if (group.length === 1) {
      out.push(s);
      continue;
    }
    // Every scale's step brought to one size (the least each `per` goes into), and each stat weighted to keep its rate.
    const pers = group.map((g) => Math.max(1, g.per ?? 1));
    const per = pers.reduce((a, b) => (a * b) / gcd(a, b));
    const by: Partial<Record<ScaleSource, number>> = {};
    group.forEach((g, i) => {
      for (const [src, w] of Object.entries(weightsOf(g.by)) as [ScaleSource, number][]) by[src] = (by[src] ?? 0) + (w * per) / pers[i];
    });
    out.push({ what: s.what, by, add: s.add!, per });
  }
  return out;
}

/**
 * How an ability grows: what its tactic says (`scales`), number by number; a number it says nothing of grows as
 * every ability's does (defaultScales). An ability that sets its damage's growth still hits and asks its save as
 * any other does, unless it sets those too.
 */
export function scalesOf(ability: string): readonly AbilityScale[] {
  const tactic = tacticOf(ability);
  let base = defaults.get(ability);
  if (!base) {
    base = Object.freeze(ABILITIES[ability] ? defaultScales(ABILITIES[ability], tactic) : []);
    defaults.set(ability, base);
  }
  const own = tactic.scales;
  if (!own) return base;
  let out = merged.get(own);
  if (!out) {
    const said = new Set(own.map((s) => s.what));
    out = Object.freeze(pooled([...own, ...base.filter((s) => !said.has(s.what))]));
    merged.set(own, out);
  }
  return out;
}

/** A tactic's number at `path` ("range", "ward.shield"), or undefined if it has none there. */
function numberAt(tactic: Tactic, path: TacticNumber): number | undefined {
  const [part, key] = path.split(".");
  const at = (tactic as unknown as Record<string, unknown>)[part];
  // A part the tactic has counts a number it leaves out as 0 (a `ground` with only its damage set grows its `dc` too).
  const n = key === undefined ? at : at && typeof at === "object" ? ((at as Record<string, unknown>)[key] ?? 0) : undefined;
  return typeof n === "number" ? n : undefined;
}

/** `tactic` with the number at `path` set to `n`: a copy, the shared tactic and its parts left as they are. */
function withNumber(tactic: Tactic, path: TacticNumber, n: number): Tactic {
  const [part, key] = path.split(".");
  const out = { ...tactic } as unknown as Record<string, unknown>;
  out[part] = key === undefined ? n : { ...(out[part] as Record<string, unknown>), [key]: n };
  return out as unknown as Tactic;
}

/**
 * An ability's tactic as `unit` uses it: every number of it that grows (scalesOf) grown, never below 0, rounded down:
 * to a whole number, or to a hundredth for a number that grows by fractions (Hornpipe's 0.5% a step).
 * Damage and heals are not in it: they are worked out with the dice (damageDice, healDiceFor). The shared tactic
 * itself when nothing of it grows.
 */
export function tacticFor(unit: Pick<Unit, "stats" | "level"> & Partial<Pick<Unit, "passives" | "traits">>, ability: string): Tactic {
  const tactic = tacticOf(ability);
  const scales = scalesOf(ability);
  let out = tactic;
  // Each number once, with every scale of it together, grown from what the ability gives it.
  const done = new Set<ScaledNumber>(["damage", "heal", "to_hit", "save_dc", "save_or.tick", "save_or.turns", "target_effect.tick", "target_effect.turns"]);
  for (const { what } of scales) {
    if (done.has(what)) continue;
    done.add(what);
    const base = numberAt(tactic, what as TacticNumber);
    if (base === undefined) continue;
    const fine = scales.some((s) => s.what === what && s.add !== undefined && !Number.isInteger(s.add));
    const n = grown(scales, what, unit, base);
    out = withNumber(out, what as TacticNumber, Math.max(0, fine ? Math.floor(n * 100 + 1e-9) / 100 : Math.floor(n)));
  }
  return reachHeld(unit, out);
}

/** The shapes aimed at a target or a hex some way off: what Long Shot reaches further with. One from the user (a line, a cone, a burst) is not. */
const AIMED_OFF: ReadonlySet<Tactic["shape"]> = new Set(["single", "chain", "blast", "ally"]);

/**
 * How far an ability reaches for what the user holds (gear.ts GEAR_PASSIVES) and wears: Long Shot, and a trait that adds
 * range (Far range), hexes further for one aimed at a target or a hex past arm's length (the area it covers there is
 * as it was); Long Reach, a hex further for a blow by hand at one target.
 */
function reachHeld(unit: Partial<Pick<Unit, "passives" | "traits">>, tactic: Tactic): Tactic {
  const passives = unit.passives ?? [];
  if (tactic.reach !== "melee" && AIMED_OFF.has(tactic.shape) && tactic.range > 0) {
    // Long Shot, and every trait of the user's gear that adds to range (gearstats.ts TraitDef `adds`: Far range).
    const further = (passives.includes("long_shot") ? PASSIVE_TUNING.longShot : 0) + GEAR_TRAITS.reduce((n, t) => n + (TRAITS[t].adds === "range" ? (unit.traits?.[t] ?? 0) : 0), 0);
    return further > 0 ? { ...tactic, range: tactic.range + further } : tactic;
  }
  if (passives.includes("long_reach") && tactic.reach === "melee" && tactic.shape === "single") return { ...tactic, range: tactic.range + PASSIVE_TUNING.longReach };
  return tactic;
}

/** The number an ability's damage dice are made from before it grows: its tactic's dice (their average), or a little under its `damage`. */
const damageBase = (def: AbilityDef): number => {
  const set = TACTICS[def.id]?.dice;
  return set ? diceAverage(set) : Math.max(2, (def.damage ?? 0) - 2);
};

/**
 * The dice `unit` hurts with, with `def`, from `base` (the ability's own damage when not given: damageBase; a Water
 * Burst's spray, say, when it is): grown as the ability grows its damage, by `share` of that growth (all of it unless
 * said: a spray gets what Tactic `besideGrowth` says), then made into dice. Dice the tactic sets
 * outright are kept as they are while nothing grows them.
 */
export function damageDice(unit: Pick<Unit, "stats" | "level">, def: AbilityDef, base?: number, share = 1): Dice {
  const from = base ?? damageBase(def);
  const amount = from + (grown(scalesOf(def.id), "damage", unit, from) - from) * share;
  const set = base === undefined ? TACTICS[def.id]?.dice : undefined;
  return set && amount === from ? set : diceFor(amount);
}

/**
 * The number a heal's dice are made from, `heal` (the ability's own when not given) grown as the ability grows its heals,
 * by `share` of that growth (all of it unless said: a Clarion Call's ripple gets half, Tactic `besideGrowth`).
 */
export function healAmount(unit: Pick<Unit, "stats" | "level">, def: AbilityDef, heal = def.heal ?? 0, share = 1): number {
  const base = Math.max(2, heal - 1);
  return base + (grown(scalesOf(def.id), "heal", unit, base) - base) * share;
}

/** The dice `unit` heals with, with `def`: from its `heal` (or `heal` given, a Clarion Call's ripple), grown, then made into dice. */
export const healDiceFor = (unit: Pick<Unit, "stats" | "level">, def: AbilityDef, heal?: number, share?: number): Dice => diceFor(healAmount(unit, def, heal, share));

/**
 * Dice an ability leaves to something else to roll later (a weather's heal, a field's cuts), from `base` (the dice it
 * rolls when nothing grows them), grown by the ability's scales of `what` for `unit`: `base` itself while nothing grows
 * them, else made from their average grown (rules.ts diceFor).
 */
export function grownDice(unit: Pick<Unit, "stats" | "level">, ability: string, what: ScaledNumber, base: Dice): Dice {
  const from = diceAverage(base);
  const amount = grown(scalesOf(ability), what, unit, from);
  return amount === from ? base : diceFor(amount);
}

/** What `unit`'s ability adds to its roll to hit: its `to_hit` growth (by default, its stat's bonus). */
export const abilityToHit = (unit: Pick<Unit, "stats" | "level">, ability: string): number => Math.floor(grown(scalesOf(ability), "to_hit", unit, 0));

/** What `unit`'s ability adds to the save it asks for, over 8: its `save_dc` growth (by default, its stat's bonus). */
export const abilitySaveDc = (unit: Pick<Unit, "stats" | "level">, ability: string): number => Math.floor(grown(scalesOf(ability), "save_dc", unit, 0));

/**
 * `on` with its turns grown by the scales of `prefix` (`save_or`, `target_effect`), rounded down and never below 1, or
 * what each of its stacks takes a turn (Bleeding, Burning), to the nearest whole one. A spent one is as it is.
 */
function grownInflict(unit: Pick<Unit, "stats" | "level">, ability: string, on: Inflict, prefix: "save_or" | "target_effect"): Inflict {
  const scales = scalesOf(ability);
  if ("turns" in on) return { ...on, turns: Math.max(1, Math.floor(grown(scales, `${prefix}.turns`, unit, on.turns))) };
  if (!isStacking(on.effect)) return on;
  const base = on.tick ?? EFFECT_TICK[on.effect];
  const tick = Math.max(1, Math.round(grown(scales, `${prefix}.tick`, unit, base)));
  return tick === base ? on : { ...on, tick };
}

/**
 * What a failed save against `unit`'s ability leaves (its AbilityDef `saveOr`), grown (grownInflict). Undefined for an ability with none.
 */
export const saveOrFor = (unit: Pick<Unit, "stats" | "level">, def: AbilityDef): Inflict | undefined => (def.saveOr ? grownInflict(unit, def.id, def.saveOr, "save_or") : undefined);

/**
 * What `unit`'s ability leaves on whoever it gets through to, no save (its AbilityDef `targetEffect`),
 * grown (grownInflict). Undefined for an ability with none.
 */
export const targetEffectFor = (unit: Pick<Unit, "stats" | "level">, def: AbilityDef): Inflict | undefined =>
  def.targetEffect ? grownInflict(unit, def.id, def.targetEffect, "target_effect") : undefined;

/** What `unit` throws `def` with (kit.ts ThrowableDef `scales`): its blast's dice, the save against it, its heal and its ground, grown. */
export interface ThrownAs {
  damage?: Dice;
  heal?: Dice;
  dc: number;
  ground?: GroundPower;
}

/**
 * A thrown flask as `unit` throws it: what it is, grown by its `scales` with the thrower, as an ability's numbers are
 * (grown, its stats counted together). A flask with no scales is as it is. `dc` is `saveDc` grown by its "save_dc".
 */
export function throwableFor(unit: Pick<Unit, "stats" | "level">, def: ThrowableDef, saveDc: number): ThrownAs {
  const scales = def.scales ?? [];
  const dice = (base: Dice | undefined, what: ScaledNumber): Dice | undefined => {
    if (!base || !scales.some((s) => s.what === what)) return base;
    // Its own dice while nothing grows them, as an ability's (damageDice, grownDice).
    const from = diceAverage(base);
    const amount = grown(scales, what, unit, from);
    return amount === from ? base : diceFor(amount);
  };
  const ground = (["damage", "tick", "dc"] as const).reduce<GroundPower>((out, k) => {
    // Its Burning's `tick` is kept to a hundredth, as an ability's is (tacticFor): it is rounded as it is laid.
    const fine = k === "tick" ? 100 : 1;
    const n = Math.floor(grown(scales, `ground.${k}`, unit, def.ground?.[k] ?? 0) * fine + 1e-9) / fine;
    return n ? { ...out, [k]: n } : out;
  }, {});
  return {
    damage: dice(def.damage, "damage"),
    heal: dice(def.heal, "heal"),
    dc: saveDc + Math.floor(grown(scales, "save_dc", unit, 0) + 1e-9),
    ...(Object.keys(ground).length > 0 ? { ground } : {}),
  };
}

/** What a creature called into a fight is grown by, from its caller's stats (Tactic `calls` `grows`): its HP and Defence. */
export interface SummonGrowth {
  hp: number;
  defence: number;
}

/** What `caller` grows a creature they call by (Tactic `calls` `grows`), each rounded down. */
export function summonGrowth(caller: Pick<Unit, "stats" | "level">, grows: readonly AbilityScale[] | undefined): SummonGrowth {
  const of = (what: ScaledNumber) => Math.max(0, Math.floor(grown(grows ?? [], what, caller, 0) + 1e-9));
  return { hp: of("hp"), defence: of("defence") };
}

/** The stats a list of scales reads, in order, level left out. */
const statsIn = (scales: readonly AbilityScale[] | undefined): StatKey[] =>
  (scales ?? []).flatMap((s) => (typeof s.by === "string" ? [s.by] : (Object.keys(s.by) as ScaleSource[]))).filter((k): k is StatKey => k !== "level");

/**
 * Every stat an ability grows with, its own stat first: what its scales read (scalesOf), the stats a summon passes
 * to what it calls and grows it by (Tactic `calls`), and what a smuggled fire bomb grows with (Tactic `smuggle`:
 * THROWABLES[SMUGGLED] `scales`). What its line shows a player. None for one that grows with nothing.
 */
export function abilityStats(ability: string): StatKey[] {
  const tactic = tacticOf(ability);
  const all = [
    ...(ABILITIES[ability]?.stat ? [ABILITIES[ability].stat!] : []),
    ...statsIn(scalesOf(ability)),
    ...Object.values(tactic.calls ?? {}).flatMap((c) => [...(c?.passes ?? []), ...statsIn(c?.grows)]),
    ...(tactic.smuggle ? statsIn(THROWABLES[SMUGGLED].scales) : []),
  ];
  return [...new Set(all)];
}
