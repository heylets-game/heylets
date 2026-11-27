// How a hero's ability grows: which of its numbers get bigger, with what, and how fast. Each ability says so for
// itself in its tactic (kit.ts Tactic `scales`): a list of ways it grows, each one a number of the ability's (its
// damage, its heal, or any number of its tactic: its range, a shield's size, how many rounds it lasts), what that
// grows with (any stat, the hero's level, the weapon in hand) and at what rate. An ability that says nothing grows as
// every ability always has (defaultScales). Damage and heals grow before they are turned into dice (rules.ts diceFor),
// as an enemy's do, so every hero ability hurts and heals with dice alone; what the moment adds on top (a Bard's
// tune, Rallied) is left to combat.ts.

import type { StatKey } from "@gantt-quest/core";
import { ABILITIES, type AbilityDef } from "../content";
import { TACTICS, tacticOf, type Tactic } from "./kit";
import { POINTS_PER_BONUS, SCALE_RATES, diceAverage, diceFor, statOf, type Dice, type ScaleRate } from "./rules";
import type { Unit } from "./types";

/** What an ability's number can grow with: one of the user's stats, their level, or the power of the weapon in their hand. */
export type ScaleSource = StatKey | "level" | "weapon";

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
 * Call's ripple, Soothing Tone's), or a number of its tactic.
 */
export type ScaledNumber = "damage" | "heal" | TacticNumber;

interface ScaleBase {
  what: ScaledNumber;
  by: ScaleSource;
  /** Where counting starts: the stat, level or power at which it adds nothing. All count from 0 unless said. */
  from?: number;
  /** The least and most it can add (or take away, below `from`), however high or low what it grows with is. */
  atLeast?: number;
  atMost?: number;
}

/**
 * One way an ability grows. Either by a share of the number it grows, for every point over `from` (`share`: a
 * rate by name, as an enemy's ability grows with level, or a share outright: 0.1 is a tenth more per point), or by
 * `add` for every `per` points over `from` (+1 for every 5 Strength is what a stat gives anywhere else: rules.ts statBonus).
 */
export type AbilityScale = ScaleBase & ({ share: ScaleRate | number; add?: never; per?: never } | { add: number; per?: number; share?: never });

/** Where a source starts counting when a scale does not say. */
const FROM: Record<ScaleSource, number> = { str: 0, int_stat: 0, vit: 0, agi: 0, dex: 0, wis: 0, level: 0, weapon: 0 };

/** How much `unit` has of what a scale grows with. */
export function sourceOf(unit: Pick<Unit, "stats" | "level" | "power">, by: ScaleSource): number {
  if (by === "level") return unit.level;
  if (by === "weapon") return unit.power ?? 0;
  return statOf(unit, by);
}

/** What one scale adds to `base` (the number it grows, before any growth) for `unit`. Negative below where it starts counting. */
export function growthOf(scale: AbilityScale, unit: Pick<Unit, "stats" | "level" | "power">, base: number): number {
  const points = sourceOf(unit, scale.by) - (scale.from ?? FROM[scale.by]);
  const n =
    scale.share !== undefined
      ? base * (typeof scale.share === "number" ? scale.share : SCALE_RATES[scale.share]) * points
      : scale.add * Math.floor(points / Math.max(1, scale.per ?? 1));
  return Math.min(scale.atMost ?? Infinity, Math.max(scale.atLeast ?? -Infinity, n));
}

/** `base` grown by every scale of `scales` that grows `what`. Not rounded: what it is for decides that. */
export function grown(scales: readonly AbilityScale[], what: ScaledNumber, unit: Pick<Unit, "stats" | "level" | "power">, base: number): number {
  return scales.reduce((n, s) => (s.what === what ? n + growthOf(s, unit, base) : n), base);
}

/** The parts of a tactic that are a shield, each grown by the user's level unless the ability says otherwise. */
const SHIELD_PARTS = ["shield", "ward", "bulwark", "standStrong"] as const satisfies readonly (keyof Tactic)[];

/**
 * How an ability grows when it does not say. Damage: the stat's bonus (+1 for every POINTS_PER_BONUS points, as
 * rules.ts statBonus), half the user's level and the weapon's power. A heal: the stat's bonus and half the level. A
 * shield: the level.
 */
export function defaultScales(def: Pick<AbilityDef, "stat" | "damage" | "heal">, tactic: Tactic): AbilityScale[] {
  const out: AbilityScale[] = [];
  if (def.damage || tactic.dice || tactic.spray) {
    out.push({ what: "damage", by: def.stat, add: 1, per: POINTS_PER_BONUS, atLeast: 0 }, { what: "damage", by: "level", add: 1, per: 2 }, { what: "damage", by: "weapon", add: 1 });
  }
  if (def.heal || tactic.ripple) out.push({ what: "heal", by: def.stat, add: 1, per: POINTS_PER_BONUS, atLeast: 0 }, { what: "heal", by: "level", add: 1, per: 2 });
  for (const part of SHIELD_PARTS) if (tactic[part]) out.push({ what: `${part}.shield`, by: "level", add: 1 });
  return out;
}

const defaults = new Map<string, readonly AbilityScale[]>();

/** How an ability grows: what its tactic says (`scales`), or as every ability does (defaultScales). */
export function scalesOf(ability: string): readonly AbilityScale[] {
  const tactic = tacticOf(ability);
  if (tactic.scales) return tactic.scales;
  let kept = defaults.get(ability);
  if (!kept) {
    kept = Object.freeze(ABILITIES[ability] ? defaultScales(ABILITIES[ability], tactic) : []);
    defaults.set(ability, kept);
  }
  return kept;
}

/** A tactic's number at `path` ("range", "ward.shield"), or undefined if it has none there. */
function numberAt(tactic: Tactic, path: TacticNumber): number | undefined {
  const [part, key] = path.split(".");
  const at = (tactic as unknown as Record<string, unknown>)[part];
  const n = key === undefined ? at : at && typeof at === "object" ? (at as Record<string, unknown>)[key] : undefined;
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
 * An ability's tactic as `unit` uses it: every number of it that grows (scalesOf) grown, rounded down, never below 0.
 * Damage and heals are not in it: they are worked out with the dice (damageDice, healDiceFor). The shared tactic
 * itself when nothing of it grows.
 */
export function tacticFor(unit: Pick<Unit, "stats" | "level" | "power">, ability: string): Tactic {
  const tactic = tacticOf(ability);
  const scales = scalesOf(ability);
  let out = tactic;
  // Each number once, with every scale of it together, grown from what the ability gives it.
  const done = new Set<ScaledNumber>(["damage", "heal"]);
  for (const { what } of scales) {
    if (done.has(what)) continue;
    done.add(what);
    const base = numberAt(tactic, what as TacticNumber);
    if (base !== undefined) out = withNumber(out, what as TacticNumber, Math.max(0, Math.floor(grown(scales, what, unit, base))));
  }
  return out;
}

/** The number an ability's damage dice are made from before it grows: its tactic's dice (their average), or a little under its `damage`. */
const damageBase = (def: AbilityDef): number => {
  const set = TACTICS[def.id]?.dice;
  return set ? diceAverage(set) : Math.max(2, (def.damage ?? 0) - 2);
};

/**
 * The dice `unit` hurts with, with `def`, from `base` (the ability's own damage when not given: damageBase; a Water
 * Burst's spray, say, when it is): grown as the ability grows its damage, then made into dice. Dice the tactic sets
 * outright are kept as they are while nothing grows them.
 */
export function damageDice(unit: Pick<Unit, "stats" | "level" | "power">, def: AbilityDef, base?: number): Dice {
  const from = base ?? damageBase(def);
  const amount = grown(scalesOf(def.id), "damage", unit, from);
  const set = base === undefined ? TACTICS[def.id]?.dice : undefined;
  return set && amount === from ? set : diceFor(amount);
}

/** The number a heal's dice are made from, `heal` (the ability's own when not given) grown as the ability grows its heals. */
export function healAmount(unit: Pick<Unit, "stats" | "level" | "power">, def: AbilityDef, heal = def.heal ?? 0): number {
  return grown(scalesOf(def.id), "heal", unit, Math.max(2, heal - 1));
}

/** The dice `unit` heals with, with `def`: from its `heal` (or `heal` given, a Clarion Call's ripple), grown, then made into dice. */
export const healDiceFor = (unit: Pick<Unit, "stats" | "level" | "power">, def: AbilityDef, heal?: number): Dice => diceFor(healAmount(unit, def, heal));
