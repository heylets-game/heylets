// How a hero's ability grows: which of its numbers get bigger, with what, and how fast. Each ability says so for
// itself in its tactic (kit.ts Tactic `scales`): a list of ways it grows, each one a number of the ability's (its
// damage, its heal, or any number of its tactic: its range, a shield's size, how many rounds it lasts), what that
// grows with (any stat, or the hero's level) and at what rate. An ability that says nothing grows as
// every ability always has (defaultScales). Damage and heals grow before they are turned into a range (rules.ts rangeFor),
// as an enemy's do; what the moment adds on top (a Bard's
// tune, Rallied) is left to combat.ts.

import { PASSIVE_TUNING } from "../gear/passives";
import { passiveDef, passiveDefs } from "../classpassives";
import { GEAR_TRAITS, TRAITS } from "../gear/traits";
import type { StatKey } from "@heylets/core";
import { ABILITIES, EFFECT_TICK, isStacking, type AbilityDef, type ByLanding, type Inflict } from "../content";
import { THROWABLES, tacticOf, throwReach, type Tactic, type ThrowableDef } from "./kit";
import { STAT_GROWTH, rangeFor, reachBlinded, statOf, type RollRange } from "./rules";
import type { GroundPower, Landed, Unit } from "./types";
import { effectOf, type Effect } from "./spec";
import { GROUND } from "./kit";
import { lentStats } from "./forms";

/**
 * Who `ability`'s numbers grow for: `unit` itself, or, for one of the abilities of a form it is in, `unit` with the
 * stats the form's maker lent it (forms.ts lentStats: Water Elemental Form's Wisdom, the Druid's).
 */
export function grower<U extends Pick<Unit, "stats" | "level">>(unit: U, ability: string): U {
  const lent = lentStats(unit as Partial<Unit>, ability);
  return lent && unit.stats ? { ...unit, stats: { ...unit.stats, ...lent } } : unit;
}

/** What an ability's number can grow with: one of the user's stats, or their level. */
export type ScaleSource = StatKey | "level";

/**
 * What a scale counts: one source, or several added up, each point of one worth its weight in the count
 * (`{ str: 1, wis: 1 }`: Strength and Wisdom together; `{ vit: 2, wis: 1 }`: a point of Vitality counts as two of Wisdom).
 */
export type ScaleBy = ScaleSource | Partial<Record<ScaleSource, number>>;

/** A tactic's own numbers, by name. */
type NumberKeys<T> = { [K in keyof T & string]-?: NonNullable<T[K]> extends number ? K : never }[keyof T & string];
/** The numbers inside a tactic's parts, as "part.number" ("ground.dc"). Lists (`scales`) are left out. */
type PartNumbers<T> = {
  [K in keyof T & string]-?: NonNullable<T[K]> extends number | readonly unknown[] ? never : NonNullable<T[K]> extends object ? `${K}.${NumberKeys<NonNullable<T[K]>>}` : never;
}[keyof T & string];

/** The numbers of what an ability does, as "kind.number" ("brace.shield", "hide.rounds"): its effects' (spec.ts Effect). */
type EffectNumbers<E> = E extends { kind: infer K extends string } ? `${K}.${NumberKeys<E>}` : never;

/** A number in an ability's tactic that can grow: "range", "radius", "cooldown", "ground.dc", or one of its effects' ("brace.shield", "hide.rounds")… */
export type TacticNumber = NumberKeys<Tactic> | PartNumbers<Tactic> | EffectNumbers<Effect>;

/**
 * Which of an ability's numbers grows: its damage (its AbilityDef `damage`, and with it what
 * the ability hurts with besides: a Water Burst's spray), its heal (its `heal`, and the heals it spreads: Clarion
 * Call's ripple, Soothing Tone's), how many turns of its condition a failed save leaves, or what each stack of Bleeding or Burning takes a turn
 * (`save_or.turns`, `save_or.tick`: its AbilityDef `saveOr`), the same of what it leaves outright
 * (`target_effect.turns`, `target_effect.tick`: its AbilityDef `targetEffect`), or a number of its tactic. How many
 * stacks an ability leaves does not grow.
 */
export type ScaledNumber =
  | "hp"
  | "damage"
  | "heal"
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
 * One way an ability grows. Either by a share of the number it grows, for every point over `from` (`share`: 0.1
 * is a tenth more per point), as damage,
 * heals and shields do (kit.ts growsWith); or, for what starts from nothing, by `add` for every `per` points over `from`.
 * Nothing that goes on a d20 grows (rules.ts HERO_ROLLS).
 */
export type AbilityScale = ScaleBase & ({ share: number; add?: never; per?: never } | { add: number; per?: number; share?: never });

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
      ? base * scale.share * points
      : scale.add * Math.floor(points / Math.max(1, scale.per ?? 1));
  return Math.min(scale.atMost ?? Infinity, Math.max(scale.atLeast ?? -Infinity, n));
}

/** `base` grown by every scale of `scales` that grows `what`, its stats counted together (pooled). Not rounded: what it is for decides that. */
export function grown(scales: readonly AbilityScale[], what: ScaledNumber, unit: Pick<Unit, "stats" | "level">, base: number): number {
  // Its stats counted together whatever list it is given (pooled): scalesOf's lists are pooled already, and pool to themselves.
  return pooled(scales.filter((s) => s.what === what)).reduce((n, s) => n + growthOf(s, unit, base), base);
}

/**
 * How an ability grows when it does not say: its damage and its heal by STAT_GROWTH of their base for every point of its
 * stat. Nothing grows with level, and no roll to hit or save grows at all (rules.ts HERO_ROLLS). An ability with no
 * stat grows with nothing.
 */
export function defaultScales(def: Pick<AbilityDef, "stat" | "damage" | "heal">, tactic: Tactic): AbilityScale[] {
  const by = def.stat;
  if (!by) return [];
  const share = (what: ScaledNumber): AbilityScale => ({ what, by, share: STAT_GROWTH });
  const out: AbilityScale[] = [];
  if (def.damage || effectOf(tactic, "spray")) out.push(share("damage"));
  if (def.heal || effectOf(tactic, "ripple")) out.push(share("heal"));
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
 * every ability's does (defaultScales).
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

/**
 * Where a path's part is: the tactic's own part of that name (its `ground`), else its effect of that kind (spec.ts
 * Effect), else undefined.
 */
function partAt(tactic: Tactic, part: string): unknown {
  const own = (tactic as unknown as Record<string, unknown>)[part];
  if (own !== undefined && part !== "effects") return own;
  return tactic.effects?.find((e) => e.kind === part);
}

/** A tactic's number at `path` ("range", "ground.dc", "brace.shield"), or undefined if it has none there. */
function numberAt(tactic: Tactic, path: TacticNumber): number | undefined {
  const [part, key] = path.split(".");
  const at = partAt(tactic, part);
  // A part the tactic has counts a number it leaves out as 0 (a `ground` with only its damage set grows its `dc` too).
  const n = key === undefined ? at : at && typeof at === "object" ? ((at as Record<string, unknown>)[key] ?? 0) : undefined;
  return typeof n === "number" ? n : undefined;
}

/** `tactic` with the number at `path` set to `n`: a copy, the shared tactic and its parts left as they are. */
function withNumber(tactic: Tactic, path: TacticNumber, n: number): Tactic {
  const [part, key] = path.split(".");
  if (key !== undefined && (tactic as unknown as Record<string, unknown>)[part] === undefined && tactic.effects?.some((e) => e.kind === part))
    return { ...tactic, effects: tactic.effects.map((e) => (e.kind === part ? ({ ...e, [key]: n } as Effect) : e)) };
  const out = { ...tactic } as unknown as Record<string, unknown>;
  out[part] = key === undefined ? n : { ...(out[part] as Record<string, unknown>), [key]: n };
  return out as unknown as Tactic;
}

/**
 * An ability's tactic as `unit` uses it: every number of it that grows (scalesOf) grown, never below 0, rounded down:
 * to a whole number, or to a hundredth for a number that grows by fractions (Hornpipe's 0.5% a step).
 * Damage and heals are not in it: they are worked out with the range (damageRange, healRangeFor). The shared tactic
 * itself when nothing of it grows.
 */
export function tacticFor(unit: Pick<Unit, "stats" | "level"> & Partial<Pick<Unit, "passives" | "traits" | "conditions" | "extras">>, ability: string): Tactic {
  return movesHeld(unit, reachHeld(unit, grownTactic(unit, ability)));
}

/** An ability's tactic with its own numbers grown for `unit` (tacticFor), before what the user holds and wears adds to its reach. */
export function grownTactic(unit: Pick<Unit, "stats" | "level">, ability: string): Tactic {
  const tactic = tacticOf(ability);
  const scales = scalesOf(ability);
  let out = tactic;
  // Each number once, with every scale of it together, grown from what the ability gives it.
  const done = new Set<ScaledNumber>(["damage", "heal", "save_or.tick", "save_or.turns", "target_effect.tick", "target_effect.turns"]);
  for (const { what } of scales) {
    if (done.has(what)) continue;
    done.add(what);
    const base = numberAt(tactic, what as TacticNumber);
    if (base === undefined) continue;
    const fine = growsFinely(ability, what);
    const n = grown(scales, what, grower(unit, ability), base);
    out = withNumber(out, what as TacticNumber, roundTactic(n, fine));
  }
  return out;
}

/** A grown tactic number as tacticFor keeps it: never below 0, rounded down to a whole number, or to a hundredth when it grows by fractions (`fine`). */
export const roundTactic = (n: number, fine: boolean): number => Math.max(0, fine ? Math.floor(n * 100 + 1e-9) / 100 : Math.floor(n + 1e-9));

/** Whether any of `ability`'s scales of `what` grows it by fractions, so tacticFor keeps it to a hundredth (roundTactic). */
export const growsFinely = (ability: string, what: ScaledNumber): boolean => scalesOf(ability).some((s) => s.what === what && s.add !== undefined && !Number.isInteger(s.add));

/** The number at `path` of `tactic` (its own, or one of its effects': the first of that kind); undefined if it has none there. */
export const numberIn = (tactic: Tactic, path: TacticNumber): number | undefined => numberAt(tactic, path);

/** The number at `path` of `ability`'s own tactic, before anything grows it; undefined if it has none there. */
export const tacticBase = (ability: string, path: TacticNumber): number | undefined => numberAt(tacticOf(ability), path);

/**
 * What each way `ability` grows `what` adds to `base` for `unit` (who its numbers grow for: grower), its stats counted
 * together (pooled), as grown adds them: the scale, and what it adds, not rounded. For a breakdown of the number.
 */
export function growthParts(unit: Pick<Unit, "stats" | "level">, ability: string, what: ScaledNumber, base: number): { scale: AbilityScale; n: number }[] {
  const who = grower(unit, ability);
  return pooled(scalesOf(ability).filter((s) => s.what === what)).map((scale) => ({ scale, n: growthOf(scale, who, base) }));
}

/** One thing a number of an ability's is made of, by name ("Far range", 1): what a breakdown of it lists (breakdown.ts). */
export interface NumberPart {
  name: string;
  n: number;
}

const sumOf = (parts: readonly NumberPart[]): number => parts.reduce((n, p) => n + p.n, 0);

/**
 * How far an ability that moves its user goes further, for what they hold (PassiveDef `moveReach`: Mobile), a part
 * each by the passive's name. 0 parts for one that moves nothing.
 */
function moveParts(unit: Partial<Pick<Unit, "passives">>, tactic: Tactic): NumberPart[] {
  if (!tactic.effects?.some((e) => e.kind === "blink" || e.kind === "stride")) return [];
  return passiveDefs(unit.passives).flatMap((d) => (d.moveReach ? [{ name: d.name, n: d.moveReach }] : []));
}

/**
 * How far an ability that moves its user goes, for what they hold (moveParts): a `blink` (and an ability that is
 * nothing but one, its reach with it) and a `stride`.
 */
function movesHeld(unit: Partial<Pick<Unit, "passives">>, tactic: Tactic): Tactic {
  const more = sumOf(moveParts(unit, tactic));
  if (more <= 0) return tactic;
  const effects = tactic.effects!.map((e) => (e.kind === "blink" ? { ...e, range: e.range + more } : e.kind === "stride" ? { ...e, hexes: e.hexes + more } : e));
  return { ...tactic, effects, ...(tactic.shape === "self" && effectOf(tactic, "blink") ? { range: tactic.range + more } : {}) };
}

/** The shapes aimed at a target or a hex some way off: what Long Shot reaches further with. One from the user (a line, a cone, a burst) is not. */
const AIMED_OFF: ReadonlySet<Tactic["shape"]> = new Set(["single", "chain", "blast", "ally", "unit"]);

/**
 * Whether an ability is aimed at a target or a hex some way off, so what adds range to those adds to it: the shapes above,
 * hexes or foes picked one at a time (`placed`: Star Cluster), and one on its user that is still aimed at a hex: a call
 * (`callAlly`) or a way of getting there (`blink`: Momentum, Smuggler's Route).
 */
const aimedOff = (tactic: Tactic): boolean =>
  AIMED_OFF.has(tactic.shape) || tactic.shape === "placed" || (tactic.shape === "self" && !!(effectOf(tactic, "callAlly") || effectOf(tactic, "blink")));

/**
 * What changes how far an ability reaches for what the user holds and wears, past arm's length, and what is on them, a
 * part each: what a passive held adds to range (PassiveDef `range`: Long Shot only for one aimed at a target or a hex,
 * Far Sight for every one), and a trait that adds range (Far range) for one aimed at a target or a hex. The area it
 * covers there is as it was. Long Reach: a hex further for a blow by hand at one target. One that reaches as far as
 * its user throws (Tactic `rangeIs`: Throwing Knife) reaches exactly that (throwReach), and nothing else adds to it.
 * Blinded: a reach past arm's length aimed at a target or a hex comes in, never under 1 (rules.ts reachBlinded).
 * `tactic`: the ability's, its own numbers grown (tacticFor). Their sum is what its range gains.
 */
function reachParts(unit: Partial<Pick<Unit, "passives" | "traits" | "conditions" | "extras">>, tactic: Tactic): NumberPart[] {
  const out: NumberPart[] = [];
  const passives = unit.passives ?? [];
  if (tactic.rangeIs === "throw") out.push({ name: "How far you throw", n: throwReach(unit) - tactic.range });
  else if (tactic.reach !== "melee" && tactic.range > 0) {
    const aimed = aimedOff(tactic);
    // Every trait of the user's gear that adds to range (gear/traits.ts TraitDef `adds`: Far range), and what they hold.
    if (aimed) for (const t of GEAR_TRAITS) if (TRAITS[t].adds === "range" && unit.traits?.[t]) out.push({ name: TRAITS[t].name, n: unit.traits[t]! });
    for (const d of passiveDefs(passives)) if (d.range?.add && (aimed || !d.range.aimed)) out.push({ name: d.name, n: d.range.add });
  } else if (passives.includes("long_reach") && tactic.reach === "melee" && tactic.shape === "single") {
    out.push({ name: passiveDef("long_reach")?.name ?? "Long Reach", n: PASSIVE_TUNING.longReach });
  }
  if (AIMED_OFF.has(tactic.shape)) {
    const held = tactic.range + sumOf(out);
    const range = reachBlinded(unit, held);
    if (range !== held) out.push({ name: "Blinded", n: range - held });
  }
  return out.filter((p) => p.n !== 0);
}

/** How far an ability reaches for what the user holds and wears, and what is on them (reachParts). */
function reachHeld(unit: Partial<Pick<Unit, "passives" | "traits" | "conditions" | "extras">>, tactic: Tactic): Tactic {
  const more = sumOf(reachParts(unit, tactic));
  if (more === 0) return tactic;
  // One that is nothing but a blink goes as far as its effect says: that grows with its reach.
  const blinks = tactic.shape === "self" && effectOf(tactic, "blink");
  const effects = blinks ? tactic.effects!.map((e) => (e.kind === "blink" ? { ...e, range: e.range + more } : e)) : undefined;
  return { ...tactic, range: tactic.range + more, ...(effects ? { effects } : {}) };
}

/**
 * What an ability's range gains past its own grown number (tacticFor), a part each: what reachParts says, and for one
 * that is nothing but a blink, how much further it goes (moveParts). For a breakdown of its range.
 */
export function rangeHeldParts(unit: Pick<Unit, "stats" | "level"> & Partial<Pick<Unit, "passives" | "traits" | "conditions" | "extras">>, grownTactic: Tactic): NumberPart[] {
  const reach = reachParts(unit, grownTactic);
  const held = { ...grownTactic, range: grownTactic.range + sumOf(reach) };
  return [...reach, ...(held.shape === "self" && effectOf(held, "blink") ? moveParts(unit, held) : [])];
}

/** `base` grown as `def` grows its `what`, by `share` of that growth: what its range is made from, not rounded. */
function grownBase(unit: Pick<Unit, "stats" | "level">, def: AbilityDef, what: "damage" | "heal", base: number, share: number): number {
  return base + (grown(scalesOf(def.id), what, grower(unit, def.id), base) - base) * share;
}

/**
 * The range `unit` hurts with, with `def`, from `base` (the ability's own base damage when not given; a Water Burst's
 * spray, say, when it is): grown as the ability grows its damage, by `share` of that growth (all of it unless said: a
 * spray gets what its `spray` or `ripple` effect's `growth` says), and only then made into a range.
 */
export const damageRange = (unit: Pick<Unit, "stats" | "level">, def: AbilityDef, base = def.damage ?? 0, share = 1): RollRange => rangeFor(grownBase(unit, def, "damage", base, share));

/**
 * The number a heal's range is made from, `heal` (the ability's own base when not given) grown as the ability grows its
 * heals, by `share` of that growth (all of it unless said: a Clarion Call's ripple gets half, its `spray` or `ripple` effect's `growth`).
 */
export const healAmount = (unit: Pick<Unit, "stats" | "level">, def: AbilityDef, heal = def.heal ?? 0, share = 1): number => grownBase(unit, def, "heal", heal, share);

/** The range `unit` heals with, with `def`: from its `heal` (or `heal` given, a Clarion Call's ripple), grown, then made into a range. */
export const healRangeFor = (unit: Pick<Unit, "stats" | "level">, def: AbilityDef, heal?: number, share?: number): RollRange => rangeFor(healAmount(unit, def, heal, share));

/**
 * The range an ability leaves to something else to roll later (a weather's heal, a field's cuts), from `base` (what it
 * does on average when nothing grows it), grown by the ability's scales of `what` for `unit`.
 */
export const grownRange = (unit: Pick<Unit, "stats" | "level">, ability: string, what: ScaledNumber, base: number): RollRange => rangeFor(grown(scalesOf(ability), what, grower(unit, ability), base));

/**
 * `on` with its turns grown by the scales of `prefix` (`save_or`, `target_effect`), rounded down and never below 1, or
 * what each of its stacks takes a turn (Bleeding, Burning), to the nearest whole one. A spent one is as it is.
 */
function grownInflict(own: Pick<Unit, "stats" | "level">, ability: string, on: Inflict, prefix: "save_or" | "target_effect"): Inflict {
  const scales = scalesOf(ability);
  const unit = grower(own, ability);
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

/** What is left on a target by how it landed: what `by` says for it, or (got through to) `usual` (content.ts ByLanding). */
export function leavesOn(usual: Inflict | undefined, by: ByLanding | undefined, landed: Landed): Inflict[] {
  if (landed === "none") return [];
  const left = landed === "weak" ? by?.weak : ((landed === "crit" ? by?.crit : undefined) ?? by?.full ?? usual);
  return left ? [left].flat() : [];
}

/** What a target's save against this is for, so which stat it is made with: what a failure leaves, or the first thing it may. Undefined: there is nothing to save against. */
export const savesAgainst = (usual: Inflict | undefined, by: ByLanding | undefined): Inflict["effect"] | undefined =>
  (usual ?? (["full", "crit", "weak"] as const).flatMap((l) => [by?.[l] ?? []].flat())[0])?.effect;

/**
 * What the first save against this is made as against, for what the saver's gear and the asker's passives make of a
 * save against a condition: what savesAgainst says, unless that has a second save of its own (Inflict `resist`), which is
 * the one made against it. Undefined: against nothing in particular.
 */
export function firstSaveAgainst(usual: Inflict | undefined, by: ByLanding | undefined): Inflict["effect"] | undefined {
  const first = usual ?? (["full", "crit", "weak"] as const).flatMap((l) => [by?.[l] ?? []].flat())[0];
  return first && "resist" in first && first.resist !== undefined ? undefined : first?.effect;
}

/** What `unit`'s ability leaves on a target whose save came out as `landed`, grown (`saveOr`, `bySave`). */
export const saveLeaves = (unit: Pick<Unit, "stats" | "level">, def: AbilityDef, landed: Landed): Inflict[] =>
  leavesOn(def.saveOr, def.bySave, landed).map((on) => grownInflict(unit, def.id, on, "save_or"));

/** What `unit`'s ability leaves on a target it landed on as `landed`, no save, grown (`targetEffect`, `byHit`). */
export const hitLeaves = (unit: Pick<Unit, "stats" | "level">, def: AbilityDef, landed: Landed): Inflict[] =>
  leavesOn(def.targetEffect, def.byHit, landed).map((on) => grownInflict(unit, def.id, on, "target_effect"));

/** What `unit` throws `def` with (kit.ts ThrowableDef `scales`): its blast, its heal and its ground, grown. */
export interface ThrownAs {
  damage?: RollRange;
  heal?: RollRange;
  ground?: GroundPower;
}

/**
 * A thrown flask as `unit` throws it: what it is, grown by its `scales` with the thrower, as an ability's numbers are
 * (grown, its stats counted together). A flask with no scales is as it is.
 */
export function throwableFor(unit: Pick<Unit, "stats" | "level">, def: ThrowableDef): ThrownAs {
  const scales = def.scales ?? [];
  const range = (base: number | undefined, what: ScaledNumber): RollRange | undefined => (base === undefined ? undefined : rangeFor(grown(scales, what, unit, base)));
  const ground = (["damage", "tick", "dc"] as const).reduce<GroundPower>((out, k) => {
    // Its Burning's `tick` is kept to a hundredth, as an ability's is (tacticFor): it is rounded as it is laid.
    const fine = k === "tick" ? 100 : 1;
    // What it adds over what its kind of ground always does: a share grows that (GROUND, EFFECT_TICK), a flat step only itself.
    const kind = def.surface?.kind;
    const of = kind ? GROUND[kind] : undefined;
    const usual = k === "damage" ? (of?.damage ?? 0) : k === "tick" && of?.applies && isStacking(of.applies.kind) ? EFFECT_TICK[of.applies.kind] : 0;
    const n = Math.floor((grown(scales, `ground.${k}`, unit, usual + (def.ground?.[k] ?? 0)) - usual) * fine + 1e-9) / fine;
    return n ? { ...out, [k]: n } : out;
  }, {});
  return {
    damage: range(def.damage, "damage"),
    heal: range(def.heal, "heal"),
    ...(Object.keys(ground).length > 0 ? { ground } : {}),
  };
}

/** The HP `caller` adds to a creature they call (a `callAlly` effect's `calls` `grows`), rounded down. */
export const summonHp = (caller: Pick<Unit, "stats" | "level">, grows: readonly AbilityScale[] | undefined, base = 0): number => Math.max(0, Math.floor(grown(grows ?? [], "hp", caller, base) - base + 1e-9));

/** The stats a list of scales reads, in order, level left out. */
const statsIn = (scales: readonly AbilityScale[] | undefined): StatKey[] =>
  (scales ?? []).flatMap((s) => (typeof s.by === "string" ? [s.by] : (Object.keys(s.by) as ScaleSource[]))).filter((k): k is StatKey => k !== "level");

/**
 * Every stat an ability grows with, its own stat first: what its scales read (scalesOf), the stats a summon passes
 * to what it calls and grows it by (a `callAlly` effect's `calls`), and what a smuggled thing grows with (a `smuggle` effect:
 * its item's `scales`). What its line shows a player. None for one that grows with nothing.
 */
export function abilityStats(ability: string): StatKey[] {
  const tactic = tacticOf(ability);
  const all = [
    ...(ABILITIES[ability]?.stat ? [ABILITIES[ability].stat!] : []),
    ...statsIn(scalesOf(ability)),
    ...Object.values(effectOf(tactic, "callAlly")?.calls ?? {}).flatMap((c) => [...(c?.passes ?? []), ...statsIn(c?.grows)]),
    ...(effectOf(tactic, "smuggle") ? statsIn(THROWABLES[effectOf(tactic, "smuggle")!.item].scales) : []),
  ];
  return [...new Set(all)];
}
