// Where each number of a hero's ability comes from: its damage, its heal, its roll to hit, the save it asks for, its
// range and every other number of it that grows, each as a list of named parts that add up to what the hero has
// now. What a tooltip shows when the player asks for more (holding Alt over an ability). Every part is worked out by
// the functions a fight uses (zone/abilityscale.ts, zone/numbers.ts, zone/engine.ts), so it says what a fight does.

import type { StatKey } from "@heylets/core";
import { ABILITIES, CHORUS_PCT, EFFECT_TICK, GUARDED_CUT_PCT, isStacking, type AbilityDef, type ByLanding, type Inflict } from "./content";
import { passiveDef, type PassiveId } from "./classpassives";
import { GEAR_PASSIVES } from "./gear/passives";
import { isTwoHanded } from "./gear/weapons";
import { passiveOf } from "./gear/refs";
import { typeBonusOf } from "./gear/wear";
import { type ItemDef } from "./gear/item";
import { GEAR_TRAITS, TRAITS } from "./gear/traits";
import { type Extras, type GearExtra } from "./gear/extras";
import { STAT_LABEL } from "./progression";
import { damageRange, grownRange, grower, growsFinely, growthParts, grownTactic, healAmount, hitLeaves, numberIn, rangeHeldParts, roundTactic, saveLeaves, saveOrFor, scalesOf, sourceOf, tacticBase, tacticFor, targetEffectFor, type AbilityScale, type NumberPart, type ScaledNumber, type TacticNumber } from "./zone/abilityscale";
import { abilityChecks, damageRoll, healRoll } from "./zone/combat";
import { bonusMods } from "./zone/unitstate";
import { AP_MAX, AURA_GIVES, AURAS, CHAIN_HOP, RAIN_HEXES, RESTLESS, SHANTY, STONE_WALL, SUMMON_AP_TURN, SUMMONS, SUMMON_CALLS, tacticOf, weatherRule, type Tactic } from "./zone/kit";
import { CONDITION_INFO } from "./zone/conditiontext";
import { SURFACE_INFO } from "./zone/surfaces";
import { effectOf, type Effect } from "./zone/spec";
import { calledAs, calledExtras } from "./zone/summon";
import { damageShares, withShares, type Share } from "./zone/numbers";
import { CONDITION_STATS, HERO_ROLLS, RANGE_SPREAD, rangeFor, rangeText, type RollRange } from "./zone/rules";
import { songHit } from "./zone/song";
import type { Condition, Landed, Unit, ZoneState } from "./zone/types";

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
  // Several stats sharing one growth: each one's own rate (a share of base, its weight of the whole), as a player reads it.
  if (scale.share !== undefined && typeof scale.by !== "string") {
    const each = (Object.entries(weights) as [StatKey | "level", number][]).map(([src, w]) => `${src === "level" ? "Level" : STAT_LABEL[src]} ${sourceOf(unit, src)} (+${fmt(w * scale.share! * 100)}% of base a point)`);
    return `${each.join(" + ")}${scale.from ? `, counted over ${scale.from}` : ""}`;
  }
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

  // Every other number it has, grown or not: its tactic's own, then each of its effects', then what it leaves.
  out.push(...tacticLines(unit, ability, grown, held));
  out.push(...leaveLines(unit, def));
  return out;
}

/** What a number counts, for how its value reads: "3 turns", "+2", "10%", "×2", "4 shield". None: a bare number. */
export type NumberUnit = "hexes" | "turns" | "AP" | "%" | "HP" | "gold" | "shield" | "plus" | "times" | "stacks" | "uses";

/** What a number of an ability is called in its breakdown, and what it counts. */
export interface NumberName {
  label: string;
  unit?: NumberUnit;
}

/** How a number reads with its unit. */
export function unitText(n: number, unit?: NumberUnit): string {
  const v = fmt(n);
  const one = Math.abs(n) === 1;
  switch (unit) {
    case "hexes": return `${v} ${one ? "hex" : "hexes"}`;
    case "turns": return `${v} ${one ? "turn" : "turns"}`;
    case "stacks": return `${v} ${one ? "stack" : "stacks"}`;
    case "uses": return `${v} ${one ? "use" : "uses"}`;
    case "AP": return `${v} AP`;
    case "%": return `${v}%`;
    case "HP": return `${v} HP`;
    case "gold": return `${v} gold`;
    case "shield": return `${v} shield`;
    case "plus": return `${n < 0 ? "−" : "+"}${fmt(Math.abs(n))}`;
    case "times": return `×${v}`;
    default: return v;
  }
}

/**
 * The numbers of an ability's tactic (kit.ts Tactic), by path, as its breakdown names them. A number it has that is not
 * here is shown by its path made readable (numberName); `null` keeps one off the breakdown (what is not a player's number).
 * Its roll to hit is shown on its own line (abilityBreakdown).
 */
export const TACTIC_NUMBERS: Record<string, NumberName | null> = {
  cost: { label: "AP cost", unit: "AP" },
  cooldown: { label: "Cooldown", unit: "turns" },
  range: { label: "Range", unit: "hexes" },
  radius: { label: "Area: radius", unit: "hexes" },
  length: { label: "Length", unit: "hexes" },
  width: { label: "Width", unit: "hexes" },
  places: { label: "Hexes you place" },
  clumps: { label: "Clumps" },
  jumps: { label: "Jumps" },
  cluster: { label: "Hexes covered", unit: "hexes" },
  apart: { label: "Hexes apart", unit: "hexes" },
  toHit: null,
  "price.gold": { label: "Gold it costs", unit: "gold" },
  "ground.damage": { label: "Ground: damage" },
  "ground.tick": { label: "Ground: Burning a turn" },
  "ground.dc": { label: "Ground: save DC" },
};

/**
 * The numbers of each kind of effect (spec.ts Effect), by field (and a field of an object in it, as "knock.pct"), as an
 * ability's breakdown names them. A field that is not here is shown by its name made readable; `null` keeps one off.
 * Add a kind's fields here as it is written.
 */
export const EFFECT_NUMBERS: Partial<Record<Effect["kind"], Record<string, NumberName | null>>> = {
  stride: { hexes: { label: "Move after", unit: "hexes" } },
  brace: { shield: { label: "Shield first", unit: "shield" } },
  overwhelm: { hexes: { label: "Driven back", unit: "hexes" }, stun: { label: "Stunned against a wall", unit: "turns" }, "byLanding.crit": { label: "Driven back on a critical", unit: "hexes" }, "byLanding.weak": { label: "Driven back on a weak hit", unit: "hexes" } },
  bind: { slowed: { label: "Slowed", unit: "turns" }, stunned: { label: "Stunned in water", unit: "turns" } },
  vsWet: { n: { label: "Damage against the Wet", unit: "plus" } },
  edge: { n: { label: "Damage with advantage", unit: "plus" }, pct: { label: "More damage with advantage", unit: "%" } },
  wading: { n: { label: "Damage standing in water", unit: "plus" } },
  against: { pct: null },
  bulwark: { perShield: { label: "Damage a point of your shield" }, upTo: { label: "At most, of its top roll", unit: "times" } },
  "drain": { "drain.share": { label: "Healed, of the damage", unit: "times" } },
  guide: { turns: { label: "Guiding Light", unit: "turns" } },
  drown: { n: { label: "Drowning", unit: "stacks" } },
  goad: { rounds: { label: "Taunted", unit: "turns" } },
  kindle: { tick: { label: "Burning on the lit, a turn" } },
  // Its numbers are a damage of its own, grown: EFFECT_TABLES `spray`.
  spray: { share: null, growth: null },
  chorus: { n: { label: "Damage per ally caught", unit: "plus" } },
  splash: { share: { label: "Shock beside, of its damage", unit: "times" }, minGap: null },
  tether: { reach: { label: "Tether reach", unit: "hexes" }, turns: { label: "Fettered", unit: "turns" } },
  ground: { rounds: { label: "Ground lasts", unit: "turns" }, aroundUser: { label: "Ground around you", unit: "hexes" } },
  push: { hexes: { label: "Pushed", unit: "hexes" }, critFail: { label: "Pushed on a natural 1", unit: "hexes" }, onSave: { label: "Pushed on a save", unit: "hexes" }, "knock.pct": { label: "More from a knock", unit: "%" } },
  launch: { range: { label: "Lands within", unit: "hexes" }, levels: { label: "Fall, in levels" } },
  pull: { hexes: { label: "Pulled", unit: "hexes" } },
  steal: { gold: { label: "Gold stolen", unit: "gold" } },
  laugh: { range: { label: "Laughter reach", unit: "hexes" } },
  curse: { rounds: { label: "Curse lasts", unit: "turns" } },
  blink: { range: { label: "Blink reach", unit: "hexes" }, shieldPerHex: { label: "Shield a hex moved", unit: "shield" } },
  rouse: { range: { label: "Allies within", unit: "hexes" }, tailwind: { label: "Tailwind: move an AP", unit: "plus" } },
  heal: { hp: { label: "Heal" } },
  frenzy: { attacks: { label: "Frenzied attacks" } },
  field: { rounds: { label: "Field lasts", unit: "turns" }, radius: { label: "Field radius", unit: "hexes" } },
  hull: { hp: { label: "Hull damage" }, range: { label: "Reach of the ship", unit: "hexes" }, grip: { label: "Holds a mast", unit: "turns" } },
  lure: { rounds: { label: "Lured", unit: "turns" } },
  mark: { rounds: { label: "Marked", unit: "turns" } },
  unholy: { water: { label: "Water lasts", unit: "turns" }, fire: { label: "Fire lasts", unit: "turns" } },
  mendSplash: { water: { label: "Water lasts", unit: "turns" } },
  starStrike: { guide: { label: "Guiding Light", unit: "turns" } },
  chart: { rounds: { label: "Course lasts", unit: "turns" } },
  mend: { wet: { label: "More heal in water", unit: "plus" }, echo: { label: "Heals again", unit: "turns" } },
  ripple: { base: { label: "Heal beside" }, growth: null },
  soothe: { range: { label: "Allies within", unit: "hexes" } },
  northStar: { rounds: { label: "North Star lasts", unit: "turns" }, guide: { label: "Guiding Light", unit: "turns" }, tick: { label: "Burning a turn" } },
  regen: { rounds: { label: "Regenerates", unit: "turns" } },
  starlit: { rounds: { label: "North Star lasts", unit: "turns" }, tick: { label: "Burning a turn" } },
  sicken: { rounds: { label: "You are Poisoned", unit: "turns" } },
  standStrong: { shield: { label: "Shield", unit: "shield" }, perFoePct: { label: "More shield a foe beside", unit: "%" } },
  coralArmor: { rounds: { label: "Coral Armor lasts", unit: "turns" }, defence: { label: "Defence", unit: "plus" }, thorns: { label: "Thorns damage" } },
  shanty: { heal: { label: "Heals each turn" }, join: { label: "Heals whoever joins" }, "song.hit": { label: "More to hit", unit: "plus" }, "song.damage": { label: "More damage", unit: "%" }, "song.defence": { label: "More Defence", unit: "plus" } },
  aura: { rounds: { label: "Aura lasts", unit: "turns" }, heal: { label: "Heals each turn" } },
  steady: { uses: { label: "Inspired", unit: "uses" } },
  tailwind: { n: { label: "Move an AP", unit: "plus" } },
  vigor: { ap: { label: "AP more a turn", unit: "plus" }, turns: { label: "For", unit: "turns" } },
  motes: { uses: { label: "Motes", unit: "uses" }, damage: { label: "Damage a mote", unit: "plus" } },
  form: { rounds: { label: "Form lasts", unit: "turns" }, hp: { label: "Form's own HP", unit: "HP" }, defence: { label: "Form's Defence" }, saves: { label: "Form's save bonus", unit: "plus" } },
  ward: { shield: { label: "Shield", unit: "shield" }, saves: { label: "Saves with advantage" } },
  shieldAllies: { range: { label: "Allies within", unit: "hexes" }, shield: { label: "Shield", unit: "shield" }, water: { label: "More shield in water", unit: "plus" }, waterPct: { label: "More shield in water", unit: "%" } },
  taunt: { range: { label: "Foes within", unit: "hexes" }, rounds: { label: "Taunted", unit: "turns" } },
  rally: { range: { label: "Allies within", unit: "hexes" }, rounds: { label: "Rallied", unit: "turns" }, pct: { label: "More to their next harm", unit: "%" } },
  hide: { range: { label: "Allies within", unit: "hexes" }, rounds: { label: "Unseen", unit: "turns" } },
  smuggle: { rounds: { label: "Kept for", unit: "turns" }, count: { label: "How many" } },
  quake: { "aftershock.damage": { label: "Aftershock damage" } },
};

/** One number an ability reads from a shared table rather than its own data (a shanty's to hit, from SHANTY): its name and how it reads. */
export interface TableNumber {
  label: string;
  value: string;
  /** A few words on it, shown under the line. */
  note?: string;
  /** It grows with its user's stats as the ability's own `what` does (a weather's heal or damage): its value is the range they would roll, and its parts are what it is made of. */
  grows?: { what: ScaledNumber; base: number; /** How much of the ability's growth it keeps (a splash's half): all unless said. */ share?: number };
}

/**
 * Numbers an effect reads from shared tables (kit.ts SHANTY and the like) rather than from the ability, shown with its own.
 * One for each kind whose numbers live elsewhere: a number a player reads in its description belongs on its breakdown.
 */
export const EFFECT_TABLES: { [K in Effect["kind"]]?: (effect: Extract<Effect, { kind: K }>, tactic: Tactic) => TableNumber[] } = {
  // What a blow that gets through does to whoever stands beside its target: its `share` is that damage's base, grown by `growth` of the ability's growth (Numbers `part`).
  spray: (e) => [{ label: "Damage beside the target", value: "", grows: { what: "damage", base: e.share, share: e.growth ?? 1 } }],
  shanty: (e) => {
    const lines: TableNumber[] = [
      { label: "Lasts", value: unitText(SHANTY.rounds, "turns") },
      { label: "Radius", value: unitText(SHANTY.radius, "hexes") },
      { label: "Joining it", value: unitText(1, "AP") },
      { label: "Each who joins widens it", value: unitText(1, "hexes") },
    ];
    if (e.shanty === "lively_shanty") lines.push({ label: "To hit", value: unitText(SHANTY.lively.hit, "plus") }, { label: "More damage", value: unitText(SHANTY.lively.damagePct, "%") }, { label: "To hit, for each who joins", value: unitText(SHANTY.lively.surge, "plus") });
    if (e.shanty === "dour_shanty") lines.push({ label: "Defence", value: unitText(SHANTY.dour.defence, "plus") }, { label: "Defence, for each who joins", value: unitText(SHANTY.dour.perJoin, "plus") });
    if (e.shanty === "windgod_shanty") lines.push({ label: "Move an AP", value: unitText(SHANTY.windgod.move, "plus") }, { label: "Move, for each who joins", value: unitText(SHANTY.windgod.perJoin, "plus") });
    if (e.shanty === "revitalizing_shanty") lines.push({ label: "Heal each turn, for each who joins", value: unitText(SHANTY.revitalizing.perJoin, "plus") });
    return lines;
  },
  // An aura: how far it reaches, and what those it reaches have (Beacon's light and to hit, what a Might Aura's Mighty adds to their stats).
  aura: (e) => {
    const lines: TableNumber[] = [{ label: "Reaches allies within", value: unitText(AURAS.range, "hexes") }];
    if (e.condition === "beacon") lines.push({ label: "Light", value: unitText(AURAS.beaconLight, "hexes") }, { label: "To hit", value: unitText(AURAS.beaconHit, "plus") });
    const gives = AURA_GIVES[e.condition];
    for (const [stat, pct] of Object.entries((gives && CONDITION_STATS[gives]) || {}) as [StatKey, number][]) lines.push({ label: `More ${STAT_LABEL[stat]}`, value: unitText(pct, "%") });
    return lines;
  },
  // A weather: what it does each turn, from the table of weathers (kit.ts WEATHER), a heal or harm grown as the ability's own are.
  weather: (e) => {
    const rule = weatherRule(e.weather);
    const lines: TableNumber[] = [];
    lines.push(rule.lasts === "fight" ? { label: "Lasts", value: "Until the fight is over" } : { label: "Lasts", value: unitText(rule.rounds, "turns") });
    if (e.weather === "rain") lines.push({ label: "Hexes covered", value: unitText(RAIN_HEXES, "hexes") });
    if (rule.heal) lines.push({ label: "Heals a turn", value: "", grows: { what: "heal", base: rule.heal } });
    if (rule.damage) lines.push({ label: rule.bursts ? "Blast damage" : "Damage a turn", value: "", grows: { what: "damage", base: rule.damage } });
    if (rule.water) lines.push({ label: "Water lasts", value: unitText(rule.water, "turns") });
    if (rule.drifts) lines.push({ label: "Moves on each of your turns", value: unitText(rule.drifts, "hexes") });
    if (rule.most) lines.push({ label: "Out at once", value: String(rule.most), note: "A new one past that takes the place of the oldest" });
    if (rule.saves) lines.push({ label: "More to saves", value: unitText(rule.saves, "plus") });
    if (e.weather === "wall") lines.push({ label: "Defence beside it", value: unitText(STONE_WALL.defence, "plus") });
    if (rule.claim) lines.push({ label: "Destined for", value: unitText(rule.claim.rounds, "turns") }, { label: "More damage for every hex from it", value: unitText(rule.claim.perHex, "%") });
    return lines;
  },
  against: (e) => [{ label: e.condition ? `More damage against the ${CONDITION_INFO[e.condition]?.name ?? e.condition}` : `More damage to those on ${SURFACE_INFO[e.surface].name.toLowerCase()}`, value: unitText(e.pct, "%") }],
  chorus: () => [{ label: "Each ally singing along adds", value: `${unitText(CHORUS_PCT, "%")} of its base damage` }],
  vigor: () => [{ label: "AP a turn, at most", value: unitText(AP_MAX, "AP") }],
  curse: (e) => (e.condition === "restless" ? [{ label: "Walks a random way each turn", value: unitText(RESTLESS.ap, "AP") }] : []),
  // A push by a save: what is left to say of the roll's ends, a natural 20 keeping its feet.
  push: (e) => (e.save && e.onSave !== undefined ? [{ label: "Pushed on a natural 20", value: unitText(0, "hexes") }] : []),
};

/**
 * Numbers an ability's shape gives it, by shape, where they are not in its tactic: how many hexes a blast or a cone covers,
 * how far a chain leaps. (A rain cloud is its own clump of hexes, whatever radius it is aimed with: its weather says so.)
 */
export const SHAPE_TABLES: Partial<Record<NonNullable<Tactic["shape"]>, (tactic: Tactic) => TableNumber[]>> = {
  blast: (t) => (t.cluster === undefined && t.radius && effectOf(t, "weather")?.weather !== "rain" ? [{ label: "Hexes covered", value: unitText(1 + 3 * t.radius * (t.radius + 1), "hexes") }] : []),
  cone: (t) => {
    const rows = Array.from({ length: t.length ?? 0 }, (_, i) => i + 1);
    return rows.length > 0 ? [{ label: "Hexes covered", value: unitText(rows.reduce((n, r) => n + r, 0), "hexes"), note: `Rows of ${rows.join(", ")} hexes, widening as it goes` }] : [];
  },
  chain: () => [{ label: "Leaps to the nearest foe within", value: unitText(CHAIN_HOP, "hexes") }],
};

/** The name a number of an ability goes by: its own (TACTIC_NUMBERS, EFFECT_NUMBERS), or its path made readable. Null: not shown. */
function nameOf(path: string): NumberName | null {
  const dot = path.indexOf(".");
  if (Object.hasOwn(TACTIC_NUMBERS, path)) return TACTIC_NUMBERS[path];
  if (dot > 0) {
    const kind = path.slice(0, dot) as Effect["kind"];
    const table = EFFECT_NUMBERS[kind];
    const field = path.slice(dot + 1);
    if (table && Object.hasOwn(table, field)) return table[field];
  }
  return { label: numberName(path) };
}

/**
 * Every number of `ability`'s tactic and its effects, a line each: its value as `unit` has it now (`held`: tacticFor),
 * and, where it grows or what they hold and wear changes it, what it is made of. One with nothing added has no parts.
 * Then what its effects read from shared tables (EFFECT_TABLES).
 */
function tacticLines(unit: Unit, ability: string, grown: Tactic, held: Tactic): BreakdownLine[] {
  const own = tacticOf(ability);
  const out: BreakdownLine[] = [];
  const line = (path: string, base: number, growable: boolean, heldValue: number | undefined) => {
    const name = nameOf(path);
    // Not a number a player reads: one that is nothing (a self-cast's 0 hexes of reach, a chain's endless jumps), a rain's radius (it covers its own clump).
    if (!name || !Number.isFinite(base) || (name.unit === "hexes" && (heldValue ?? base) === 0)) return;
    if (path === "radius" && effectOf(own, "weather")?.weather === "rain") return;
    const growth = growable ? grownParts(unit, ability, path as ScaledNumber, base) : [{ name: "Base", n: base }];
    const value = growable ? roundTactic(sum(growth), growsFinely(ability, path as ScaledNumber)) : base;
    let parts = rounded(growth, value);
    if (path === "range") parts = [...parts, ...rangeHeldParts(unit, grown)];
    const total = heldValue ?? value;
    if (Math.abs(total - sum(parts)) > 1e-9) parts = [...parts, { name: "What you hold and wear", n: total - sum(parts) }];
    // The numbers its tooltip's own line already shows (ON_THE_LINE) only where something changes them.
    if (parts.length <= 1 && ON_THE_LINE.has(path)) return;
    out.push({ label: name.label, value: unitText(total, name.unit), parts: parts.length > 1 ? parts : [] });
  };
  for (const [key, v] of Object.entries(own)) {
    if (typeof v === "number") line(key, v, true, path(held, key));
    else if (key !== "effects" && key !== "scales" && v && typeof v === "object" && !Array.isArray(v)) {
      for (const [sub, n] of Object.entries(v)) if (typeof n === "number") line(`${key}.${sub}`, n, true, path(held, `${key}.${sub}`));
    }
  }
  const seen = new Set<string>();
  for (const e of own.effects ?? []) {
    // Only the first effect of a kind grows (a scale's path names the kind): any after it are as they are written.
    const first = !seen.has(e.kind);
    seen.add(e.kind);
    for (const [key, v] of Object.entries(e)) {
      if (key === "kind") continue;
      if (typeof v === "number") line(`${e.kind}.${key}`, v, first, first ? path(held, `${e.kind}.${key}`) : undefined);
      else if (key !== "by" && v && typeof v === "object" && !Array.isArray(v) && !("effect" in v)) {
        for (const [sub, n] of Object.entries(v)) if (typeof n === "number") line(`${e.kind}.${key}.${sub}`, n, false, undefined);
      }
    }
    const table = EFFECT_TABLES[e.kind] as ((effect: Effect, tactic: Tactic) => TableNumber[]) | undefined;
    for (const t of table?.(e, own) ?? []) out.push(tableLine(unit, ability, t));
  }
  for (const t of (own.shape && SHAPE_TABLES[own.shape])?.(held) ?? []) out.push(tableLine(unit, ability, t));
  // Its own roll to hit and its AP cost are first among them, as the tooltip's line has them: cost first.
  return out.sort((a, b) => Number(b.label === "AP cost") - Number(a.label === "AP cost"));
}

/** A number read from a shared table, as a line: one that grows is the range it would roll for `unit`, made of its base and what their stats add. */
function tableLine(unit: Unit, ability: string, t: TableNumber): BreakdownLine {
  if (!t.grows) return { label: t.label, value: t.value, parts: [], ...(t.note ? { note: t.note } : {}) };
  const share = t.grows.share ?? 1;
  const parts = grownParts(unit, ability, t.grows.what, t.grows.base).map((p, i) => (i === 0 || share === 1 ? p : { name: `${p.name}, ${fmt(share * 100)}% of it`, n: p.n * share }));
  const range = share === 1 ? grownRange(unit, ability, t.grows.what, t.grows.base) : rangeFor(sum(parts));
  return { label: t.label, value: rangeText(range), parts: parts.length > 1 ? parts : [], note: rollNote(range) };
}

/**
 * The numbers an ability's tooltip shows on its own line, over its description (its AP cost, its cooldown, its range):
 * its breakdown lists them only where something changes them (a stat, a trait, what is held), to say what.
 */
const ON_THE_LINE: ReadonlySet<string> = new Set(["cost", "cooldown", "range"]);

/** The number at `p` of `tactic`, if it has one. */
const path = (tactic: Tactic, p: string): number | undefined => numberIn(tactic, p as TacticNumber);

/** Numbers a condition an ability leaves has of its own (content.ts), by the condition: what a Guarded unit takes off every blow. */
export const CONDITION_NUMBERS: Partial<Record<Inflict["effect"], () => TableNumber[]>> = {
  guarded: () => [{ label: "Guarded: less damage taken", value: unitText(GUARDED_CUT_PCT, "%") }],
};

/** How what an ability leaves reads: its condition, and how long or how many (grown: `now`). */
function inflictText(now: Inflict): string {
  const name = conditionName(now.effect);
  if ("turns" in now) {
    // How much of it (Reeling 2, Blinded 1) and the second save some ask before they take hold ("then a save against DC 1").
    const much = now.amount !== undefined ? ` ${fmt(now.amount)}` : "";
    const resist = now.resist !== undefined ? `, then a save against DC ${fmt(now.resist)}` : "";
    return `${name}${much}, ${unitText(now.turns, "turns")}${resist}`;
  }
  const stacks = now.stacks ?? 1;
  const tick = isStacking(now.effect) ? (now.tick ?? EFFECT_TICK[now.effect]) : undefined;
  return `${name}${stacks !== 1 ? `, ${unitText(stacks, "stacks")}` : ""}${tick !== undefined ? `, ${fmt(tick)} a turn` : ""}`;
}

/**
 * Everything an ability leaves, as `unit` would leave it now (grown): by a save (its `saveOr`, `bySave`) and by a hit
 * (`targetEffect`, `byHit`), a line for each way it can come out that leaves something different, and on its user
 * (`selfEffect`). A failed save or a hit comes first; a natural 1 or a critical only where it leaves something else; a
 * kept save or a weak hit, where it leaves anything, on the first line when that is the same. Where the turns of what a
 * failed save or a hit leaves, or its Bleeding's or Burning's damage, grow, what they are made of.
 */
function leaveLines(unit: Unit, def: AbilityDef): BreakdownLine[] {
  const out: BreakdownLine[] = [];
  /** What `on` (its own) grown to `now` is made of, for a line's parts: none where it does not grow. */
  const grownOf = (prefix: "save_or" | "target_effect", on: Inflict | undefined, now: Inflict | undefined): NumberPart[] => {
    if (!on || !now) return [];
    let parts: NumberPart[] = [];
    if ("turns" in on && "turns" in now) parts = rounded(grownParts(unit, def.id, `${prefix}.turns`, on.turns), now.turns);
    else if (isStacking(on.effect)) {
      const base = ("tick" in on ? on.tick : undefined) ?? EFFECT_TICK[on.effect];
      const total = ("tick" in now ? now.tick : undefined) ?? base;
      parts = rounded(grownParts(unit, def.id, `${prefix}.tick`, base), total);
    }
    return parts.length > 1 ? parts : [];
  };
  const ways = [
    { has: !!(def.saveOr || def.bySave), leaves: (l: Landed) => saveLeaves(unit, def, l), prefix: "save_or" as const, own: def.saveOr, labels: { full: "On a failed save", crit: "On a natural 1 save", weak: "On a kept save", both: "Whether they save or not" } },
    { has: !!(def.targetEffect || def.byHit), leaves: (l: Landed) => hitLeaves(unit, def, l), prefix: "target_effect" as const, own: def.targetEffect, labels: { full: "On a hit", crit: "On a critical", weak: "On a weak hit", both: "On a hit, even a weak one" } },
  ];
  for (const way of ways) {
    if (!way.has) continue;
    const text = (l: Landed) => way.leaves(l).map(inflictText).join(" and ");
    const [full, crit, weak] = [text("full"), text("crit"), text("weak")];
    const own = way.leaves("full").find((x) => x.effect === way.own?.effect);
    if (full) out.push({ label: weak === full ? way.labels.both : way.labels.full, value: full, parts: grownOf(way.prefix, way.own, own) });
    if (crit && crit !== full) out.push({ label: way.labels.crit, value: crit, parts: [] });
    if (weak && weak !== full) out.push({ label: way.labels.weak, value: weak, parts: [] });
  }
  if (def.selfEffect) out.push({ label: "On you", value: inflictText(def.selfEffect), parts: [] });
  // What each condition it leaves does by a number of its own.
  const left = [def.saveOr, def.targetEffect, def.selfEffect, ...[def.bySave, def.byHit].flatMap((by) => Object.values(by ?? {}).flat())].flatMap((i) => (i ? [i.effect] : []));
  for (const effect of new Set(left)) for (const t of CONDITION_NUMBERS[effect]?.() ?? []) out.push({ label: t.label, value: t.value, parts: [] });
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
        label: "Grows with",
        value: as.passed.length > 0 ? `your ${as.passed.map((k) => STAT_LABEL[k]).join(", ")}` : "nothing",
        parts: as.passed.map((k) => ({ name: `Your ${STAT_LABEL[k]}`, n: as.stats[k] })),
        plain: true,
        note: "No stats of its own: yours grow its attacks and HP, and nothing else",
      },
    ];
    // The creature as it stands once called, for its attacks: what it grows with, its caller's level, and what its caller's gear gives it (calledExtras).
    const creature: Unit = {
      id: `${caller.id}:${kind}`, side: caller.side, name: def.name, kind, level: caller.level, pos: caller.pos, hp: as.hp, maxHp: as.hp, stats: as.stats,
      defence: def.defence, abilities: [...def.abilities], conditions: [], down: false, cooldowns: {}, items: {},
      ...calledExtras(caller), summon: { by: caller.id },
    };
    const shares: Share[] = as.summonPct ? [{ name: "Your gear: Summoner", pct: as.summonPct }] : [];
    const sources: ExtraSource[] = creature.extras ? [{ name: "Your gear", extras: creature.extras }] : [];
    const abilities = def.abilities.flatMap((id) => (ABILITIES[id] ? [{ id, name: ABILITIES[id].name, lines: abilityBreakdown(creature, id, { shares, sources }) }] : []));
    return [{ kind, name: def.name, count: kinds.filter((k) => k === kind).length, lines, abilities }];
  });
}
