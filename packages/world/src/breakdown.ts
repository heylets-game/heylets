// Where each number of a hero's ability comes from: its damage, its heal, its roll to hit, the save it asks for, its
// range and every other number of it that grows, each as a list of named parts that add up to what the hero has
// now. What a tooltip shows when the player asks for more (holding Alt over an ability). Every part is worked out by
// the functions a fight uses (zone/abilityscale.ts, zone/numbers.ts, zone/engine.ts), so it says what a fight does.

import type { StatKey } from "@heylets/core";
import { ABILITIES, EFFECT_TICK, isStacking, type AbilityDef, type Inflict } from "./content";
import { passiveDef, type PassiveId } from "./classpassives";
import { GEAR_PASSIVES, isTwoHanded, passiveOf, typeBonusOf, type ItemDef } from "./gear";
import { GEAR_TRAITS, TRAITS, type Extras, type GearExtra } from "./gearstats";
import { STAT_KEYS, STAT_LABEL } from "./progression";
import { damageRange, grower, growsFinely, growthParts, grownTactic, healAmount, rangeHeldParts, roundTactic, saveOrFor, scalesOf, sourceOf, tacticBase, tacticFor, targetEffectFor, type AbilityScale, type NumberPart, type ScaledNumber, type TacticNumber } from "./zone/abilityscale";
import { abilityChecks, damageRoll, healRoll } from "./zone/combat";
import { bonusMods } from "./zone/engine";
import { CONDITION_INFO, SUMMON_AP_TURN, SUMMONS, SUMMON_CALLS, tacticOf } from "./zone/kit";
import { effectOf } from "./zone/spec";
import { calledAs } from "./zone/summon";
import { damageShares, withShares, type Share } from "./zone/numbers";
import { HERO_ROLLS, RANGE_SPREAD, rangeText, type RollRange } from "./zone/rules";
import { songHit } from "./zone/song";
import type { Condition, Unit, ZoneState } from "./zone/types";

export type { NumberPart } from "./zone/abilityscale";

/** One number of an ability, as a breakdown shows it: its name, what it comes to, and what it is made of. */
export interface BreakdownLine {
  /** "Damage", "To hit", "Range". */
  label: string;
  /** What it comes to, as the tooltip shows it: "7–11", "+2", "6 hexes". */
  value: string;
  /** What it is made of, in order, adding up to the number `value` is made from. The first is what it starts from. */
  parts: NumberPart[];
  /** A few words on what is done with the sum ("Rolled from 7 to 11, around 9"), or on what is left out of it. */
  note?: string;
  /** Its parts are a list of numbers side by side (a creature's stats), not added up: each is shown as it is. */
  plain?: boolean;
}

/**
 * Something a hero's figures come from besides their stats, by name: a piece they wear (its type bonus and the passive
 * it carries), or one of their class passives. With them, a breakdown names which piece gives what; without, it says
 * only "Gear and passives".
 */
export interface ExtraSource {
  name: string;
  extras: Extras;
}

/**
 * Where a hero's extras (Unit `extras`) come from, a source each (ExtraSource): every piece they wear that counts (an
 * off hand under a two-handed weapon does not), with its type bonus and the extras of the passive it carries (the first
 * piece carrying one, as loadoutOf counts each passive once), then their class passives (`classPassives`: those of
 * theirs that are not their gear's).
 */
export function extraSources(worn: readonly ItemDef[], classPassives: readonly PassiveId[] = []): ExtraSource[] {
  const twoHanded = worn.some((i) => i.slot === "main_hand" && isTwoHanded(i.ref));
  const counted = twoHanded ? worn.filter((i) => i.slot !== "off_hand") : worn;
  const seen = new Set<string>();
  const out: ExtraSource[] = [];
  for (const item of counted) {
    const extras: Extras = { ...typeBonusOf(item) };
    const passive = passiveOf(item);
    if (passive && !seen.has(passive)) {
      seen.add(passive);
      for (const [k, n] of Object.entries(GEAR_PASSIVES[passive].extras ?? {}) as [GearExtra, number][]) extras[k] = (extras[k] ?? 0) + n;
    }
    out.push({ name: item.name, extras });
  }
  for (const p of classPassives) {
    if (seen.has(p)) continue;
    const def = passiveDef(p);
    if (def?.extras) out.push({ name: def.name, extras: def.extras });
  }
  return out;
}

/** What `unit`'s extras give to `key`, a part each: by source when `sources` are given (and what they do not account for as "Other"), else as one. */
function extraParts(unit: Pick<Unit, "extras">, key: GearExtra, sources?: readonly ExtraSource[]): NumberPart[] {
  const all = unit.extras?.[key] ?? 0;
  if (!sources) return all ? [{ name: "Gear and passives", n: all }] : [];
  const parts = sources.flatMap((s) => (s.extras[key] ? [{ name: s.name, n: s.extras[key]! }] : []));
  const left = all - parts.reduce((n, p) => n + p.n, 0);
  return Math.abs(left) > 1e-9 ? [...parts, { name: "Other", n: left }] : parts;
}

const fmt = (n: number): string => String(Math.round(n * 100) / 100);
const sum = (parts: readonly NumberPart[]): number => parts.reduce((n, p) => n + p.n, 0);

/** How a scale reads in a breakdown: what it counts, as the hero has it, and how fast it grows ("Strength 14 (+5% of base a point)"). */
export function scaleName(scale: AbilityScale, unit: Pick<Unit, "stats" | "level">): string {
  const weights = typeof scale.by === "string" ? { [scale.by]: 1 } : scale.by;
  const counted = (Object.entries(weights) as [StatKey | "level", number][]).map(([src, w]) => `${src === "level" ? "Level" : STAT_LABEL[src]} ${sourceOf(unit, src)}${w !== 1 ? ` ×${fmt(w)}` : ""}`).join(" + ");
  const per = Math.max(1, scale.per ?? 1);
  const rate = scale.share !== undefined ? `+${fmt(scale.share * 100)}% of base a point` : `+${fmt(scale.add!)} ${per === 1 ? "a point" : `for every ${per}`}`;
  const from = scale.from ? `, counted over ${scale.from}` : "";
  return `${counted} (${rate}${from})`;
}

/** The parts of a number `ability` grows: `base`, then what each of its scales of `what` adds for `unit`. */
function grownParts(unit: Pick<Unit, "stats" | "level">, ability: string, what: ScaledNumber, base: number, baseName = "Base"): NumberPart[] {
  const who = grower(unit, ability);
  return [{ name: baseName, n: base }, ...growthParts(unit, ability, what, base).map((g) => ({ name: scaleName(g.scale, who), n: g.n }))];
}

/** `parts` with a last one for what rounding does to their sum, when it does anything, so they add up to `total`. */
function rounded(parts: NumberPart[], total: number): NumberPart[] {
  const off = total - sum(parts);
  return Math.abs(off) > 1e-9 ? [...parts, { name: off > 0 ? "Rounded up" : "Rounded down", n: off }] : parts;
}

/** What a range is rolled from, in words. */
const rollNote = (range: RollRange): string =>
  range.min === range.max ? `Always ${range.min}` : `Rolled from ${range.min} to ${range.max}: ${Math.round(RANGE_SPREAD * 100)}% either side of the average`;

/** What of `unit`'s gear adds a share to every heal they give (TraitDef `adds`: Healer), by name. */
const healPcts = (unit: Pick<Unit, "traits">): { name: string; pct: number }[] =>
  GEAR_TRAITS.flatMap((t) => (TRAITS[t].adds === "healing_pct" && unit.traits?.[t] ? [{ name: TRAITS[t].name, pct: unit.traits[t]! }] : []));

/**
 * What a heal of `unit`'s ability comes to as they would give it now: its range (healRoll), what their gear adds to
 * every heal, and the shares their gear adds on top (Healer), as a fight adds them (combat.ts rollHeal, engine.ts heal).
 * What its tooltip shows.
 */
export function healShown(unit: Pick<Unit, "stats" | "level" | "extras" | "traits">, def: AbilityDef): RollRange {
  const range = healRoll(unit as Unit, def);
  const flat = unit.extras?.healing ?? 0;
  const pcts = healPcts(unit);
  const grow = (n: number) => n + pcts.reduce((t, p) => t + Math.floor((n * p.pct) / 100 + 1e-9), 0);
  return { min: grow(range.min + flat), max: grow(range.max + flat) };
}

/** What a tactic number is called in a breakdown, by its path ("range", "brace.shield"): its own name, or its last word made readable. */
const NUMBER_NAME: Record<string, string> = {
  range: "Range",
  radius: "Area",
  cooldown: "Cooldown",
  cost: "AP cost",
  shield: "Shield",
  rounds: "Rounds",
  turns: "Turns",
  hexes: "Hexes",
  dc: "Save DC",
  tick: "Damage a turn",
  pct: "Percent",
  heal: "Heal",
  damage: "Damage",
  hit: "To hit",
  toHit: "To hit",
};
function numberName(path: string): string {
  const [part, key] = path.split(".");
  const word = (w: string) => NUMBER_NAME[w] ?? w.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
  // A number of one of its parts (its ground, or one of its effects) by that part's name too, so it never reads as the ability's own ("Ripple: heal").
  return key === undefined ? word(part) : `${word(part)}: ${word(key).toLowerCase()}`;
}

/** How a tactic number reads, by its path: hexes for a reach, turns for a wait. */
function numberValue(path: string, n: number): string {
  const key = path.split(".").pop()!;
  if (key === "range" || key === "radius" || key === "hexes") return `${fmt(n)} ${n === 1 ? "hex" : "hexes"}`;
  if (key === "cooldown" || key === "turns") return `${fmt(n)} ${n === 1 ? "turn" : "turns"}`;
  if (key === "rounds") return `${fmt(n)} ${n === 1 ? "round" : "rounds"}`;
  if (key === "cost") return `${fmt(n)} AP`;
  if (key === "pct") return `${fmt(n)}%`;
  return fmt(n);
}

/** What a condition an ability leaves is called. */
const conditionName = (effect: Inflict["effect"]): string => CONDITION_INFO[effect as Condition]?.name ?? effect;

/**
 * Every number of hero ability `ability`, as `unit` has it now, and what each is made of (BreakdownLine). `state`: the
 * fight they are in, for what the moment adds (a Lively Shanty, Rallied); `sources`: where their extras come from
 * (extraSources), to name the piece that gives each. A number that is only its base, with nothing added, is left out,
 * but for damage, heals and the rolls, which are always shown.
 */
export function abilityBreakdown(unit: Unit, ability: string, opts: { state?: ZoneState; sources?: readonly ExtraSource[]; shares?: readonly Share[] } = {}): BreakdownLine[] {
  const def = ABILITIES[ability];
  if (!def) return [];
  const { state, sources } = opts;
  const out: BreakdownLine[] = [];
  const checks = abilityChecks(ability);
  const grown = grownTactic(unit, ability);
  const held = tacticFor(unit, ability);

  if (def.damage) {
    const parts = grownParts(unit, ability, "damage", def.damage);
    const avg = sum(parts);
    // Shares of what is rolled that are always there for this unit (`shares`: what a creature's caller's gear adds), on the range too.
    const always = opts.shares ?? [];
    const rolled = state ? damageRoll(state, unit, def) : damageRange(unit, def);
    const range = { min: withShares(rolled.min, [...always]), max: withShares(rolled.max, [...always]) };
    // What the moment adds is a share of what is rolled: shown here on the average, as it would come to there.
    for (const s of [...(state ? damageShares(state, unit) : []), ...always]) parts.push({ name: `${s.name} (+${fmt(s.pct)}%)`, n: Math.max(s.atLeast ?? 0, Math.floor((Math.max(1, avg) * s.pct) / 100 + 1e-9)) });
    out.push({ label: "Damage", value: rangeText(range), parts, note: rollNote(range) });
  }

  if (def.heal) {
    const parts = [...grownParts(unit, ability, "heal", def.heal), ...extraParts(unit, "healing", sources)];
    const avg = Math.max(1, healAmount(unit, def)) + (unit.extras?.healing ?? 0);
    // Gear that adds a share to every heal, shown on the average as damage's shares are.
    for (const p of healPcts(unit)) parts.push({ name: `${p.name} (+${fmt(p.pct)}%)`, n: Math.floor((avg * p.pct) / 100 + 1e-9) });
    const shown = healShown(unit, def);
    out.push({ label: "Heal", value: rangeText(shown), parts, note: rollNote(shown) });
  }

  if (checks.toHit) {
    const base = tacticOf(ability).toHit ?? 0;
    const own = rounded(grownParts(unit, ability, "toHit", base, "Ability"), grown.toHit ?? 0);
    const parts: NumberPart[] = [
      { name: "Base", n: HERO_ROLLS.toHit },
      ...own.filter((p, i) => i > 0 || p.n !== 0),
      ...extraParts(unit, "to_hit", sources),
      ...bonusMods(unit, "toHit"),
      ...(state && songHit(state, unit) ? [{ name: "Lively Shanty", n: songHit(state, unit) }] : []),
    ];
    const total = sum(parts);
    out.push({ label: "To hit", value: `${total < 0 ? "−" : "+"}${fmt(Math.abs(total))}`, parts, note: "Added to a d20 against the target's Defence. What each target and the ground add (high ground, advantage) comes on top" });
  }

  if (checks.save) {
    const parts: NumberPart[] = [{ name: "Base", n: HERO_ROLLS.saveDc }, ...extraParts(unit, "save_dc", sources), ...bonusMods(unit, "dc")];
    out.push({ label: "Save DC", value: fmt(sum(parts)), parts, note: "What a target's save has to reach" });
  }

  // Every number of its tactic that grows, and its range, which what is held and worn can lengthen too.
  const paths = new Set<string>();
  for (const s of scalesOf(ability)) if (!["damage", "heal", "hp", "toHit"].includes(s.what) && !s.what.startsWith("save_or.") && !s.what.startsWith("target_effect.")) paths.add(s.what);
  if (tacticOf(ability).range > 0) paths.add("range");
  for (const path of paths) {
    const base = tacticBase(ability, path as TacticNumber);
    if (base === undefined) continue;
    const growth = grownParts(unit, ability, path as ScaledNumber, base);
    const raw = sum(growth);
    const own = rounded(growth, roundTactic(raw, growsFinely(ability, path as ScaledNumber)));
    const parts = path === "range" ? [...own, ...rangeHeldParts(unit, grown)] : own;
    if (parts.length <= 1) continue;
    const total = path === "range" ? held.range : sum(parts);
    out.push({ label: numberName(path), value: numberValue(path, total), parts });
  }

  // What it leaves: the turns of a condition, or what each stack of Bleeding or Burning takes a turn, where they grow.
  const leaves: [prefix: "save_or" | "target_effect", on: Inflict | undefined, now: Inflict | undefined][] = [
    ["save_or", def.saveOr, saveOrFor(unit, def)],
    ["target_effect", def.targetEffect, targetEffectFor(unit, def)],
  ];
  for (const [prefix, on, now] of leaves) {
    if (!on || !now) continue;
    const name = conditionName(on.effect);
    if ("turns" in on && "turns" in now) {
      const parts = grownParts(unit, ability, `${prefix}.turns`, on.turns);
      if (parts.length > 1) out.push({ label: `${name}: turns`, value: numberValue("turns", now.turns), parts: rounded(parts, now.turns) });
    } else if (isStacking(on.effect)) {
      const base = ("tick" in on ? on.tick : undefined) ?? EFFECT_TICK[on.effect];
      const total = ("tick" in now ? now.tick : undefined) ?? base;
      const parts = grownParts(unit, ability, `${prefix}.tick`, base);
      if (parts.length > 1) out.push({ label: `${name}: damage a turn`, value: fmt(total), parts: rounded(parts, total), note: "For each stack it leaves" });
    }
  }
  return out;
}

/** One creature a summoning ability calls, as a breakdown shows it: what it is, how many come, its numbers and its attacks'. */
export interface SummonedBreakdown {
  kind: string;
  name: string;
  /** How many of it one use calls (Summon Seagulls: 2). */
  count: number;
  lines: BreakdownLine[];
  abilities: { id: string; name: string; lines: BreakdownLine[] }[];
}

/**
 * The creatures hero ability `ability` calls (a `callAlly` effect), as `caller` would call them now (summon.ts calledAs):
 * each one's HP and what it is made of, its Defence, how it moves, its stats (which are its caller's), and each of its
 * attacks broken down as the caller's own are (abilityBreakdown), with what the caller's gear adds to its blows. None
 * for an ability that calls nothing.
 */
export function summonBreakdown(caller: Unit, ability: string): SummonedBreakdown[] {
  const effect = effectOf(tacticOf(ability), "callAlly");
  if (!effect) return [];
  const kinds = SUMMON_CALLS[effect.call];
  return [...new Set(kinds)].flatMap((kind): SummonedBreakdown[] => {
    const def = SUMMONS[kind];
    if (!def) return [];
    const as = calledAs(caller, kind, effect.calls?.[kind]);
    const hpParts: NumberPart[] =
      as.ofCaller !== undefined
        ? [{ name: `Your max HP ${caller.maxHp} ×${fmt(as.ofCaller)}`, n: caller.maxHp * as.ofCaller }]
        : [{ name: "Base", n: def.hp }, ...as.growth.map((g) => ({ name: scaleName(g.scale, caller), n: g.n }))];
    if (as.summonPct) hpParts.push({ name: `Your gear: Summoner (+${fmt(as.summonPct)}%)`, n: (as.own * as.summonPct) / 100 });
    const lines: BreakdownLine[] = [
      { label: "HP", value: String(as.hp), parts: rounded(hpParts, as.hp) },
      { label: "Defence", value: String(def.defence), parts: [], note: "Its own, whatever yours is" },
      {
        label: "Moves",
        value: `${def.move} ${def.move === 1 ? "hex" : "hexes"} an AP`,
        parts: [],
        note: [`${SUMMON_AP_TURN} AP a turn, right after yours`, def.swim ? `${def.swim} more an AP over water` : "", def.fly ? "flies" : "", def.size ? `stands on ${def.size} hexes` : ""].filter(Boolean).join(" · "),
      },
      ...(def.saves ? [{ label: "Save bonus", value: `+${def.saves}`, parts: [], note: "Its own, on every save it makes" }] : []),
      {
        label: "Stats",
        value: as.passed.length > 0 ? `${as.passed.map((k) => STAT_LABEL[k]).join(", ")} yours` : "its own",
        parts: STAT_KEYS.map((k) => ({ name: `${STAT_LABEL[k]}${as.passed.includes(k) ? " (yours)" : ""}`, n: as.stats[k] })),
        plain: true,
      },
    ];
    // The creature as it stands once called, for its attacks: its stats, its caller's level, and the save DC its caller's gear gives.
    const creature: Unit = {
      id: `${caller.id}:${kind}`, side: caller.side, name: def.name, kind, level: caller.level, pos: caller.pos, hp: as.hp, maxHp: as.hp, stats: as.stats,
      defence: def.defence, abilities: [...def.abilities], conditions: [], down: false, cooldowns: {}, items: {},
      ...(caller.extras?.save_dc ? { extras: { save_dc: caller.extras.save_dc } } : {}), summon: { by: caller.id },
    };
    const shares: Share[] = as.summonPct ? [{ name: "Your gear: Summoner", pct: as.summonPct }] : [];
    const sources: ExtraSource[] = caller.extras?.save_dc ? [{ name: "Your gear", extras: { save_dc: caller.extras.save_dc } }] : [];
    const abilities = def.abilities.flatMap((id) => (ABILITIES[id] ? [{ id, name: ABILITIES[id].name, lines: abilityBreakdown(creature, id, { shares, sources }) }] : []));
    return [{ kind, name: def.name, count: kinds.filter((k) => k === kind).length, lines, abilities }];
  });
}
