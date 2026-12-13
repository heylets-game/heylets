// A hero's numbers as the rules work them out, each with what it is made of: their stats (from the hero, their gear
// and today's meal), and what those come to in a fight (hit points, Defence, initiative, saves, critical hits, how
// far they throw) and in each of their abilities (to hit, the save it asks for, its damage). For a window that shows a
// hero's full sheet; every number is worked out by the same functions the fights use, so it says what a fight does.

import type { StatKey, Stats } from "@heylets/core";
import { ABILITIES, abilitiesFor } from "./content";
import { summonBreakdown, type BreakdownLine } from "./breakdown";
import { classAbilitiesOf } from "./classabilities";
import { heroExtras } from "./classpassives";
import { loadoutOf, traitsOf } from "./gear/wear";
import { type ItemDef } from "./gear/item";
import { traitAdds, type TraitAdds, type Traits } from "./gear/traits";
import { type Extras } from "./gear/extras";
import { HP_BASE, HP_PER_LEVEL, HP_PER_VIT, STAT_KEYS, STAT_LABEL, maxHpFor } from "./progression";
import { damageRange, grownTactic, healAmount, healRangeFor } from "./zone/abilityscale";
import { abilityChecks } from "./zone/combat";
import { THROW_RANGE } from "./zone/kit";
import type { Unit } from "./zone/types";
import { CRIT_BASE, HERO_ROLLS, HERO_STRIDE, STAT_EDGES, rangeText, heroDefence, statEdgePct, type StatEdge } from "./zone/rules";

/** One thing a number is made of, by name: "Agility +2", "Gear +1". */
export interface Part {
  name: string;
  n: number;
}

/** A number and what it is made of. `parts` add up to `total` (a critical hit's multiplier's add up to its ×). */
export interface Figure {
  total: number;
  parts: Part[];
}

/** A stat: what the hero has of it, and what their gear and today's meal add. */
export interface StatFigure extends Figure {
  stat: StatKey;
}

/** One of the hero's abilities in numbers. A part a fight would not roll is left out (no save on one that asks none). */
export interface AbilityFigures {
  id: string;
  name: string;
  /** Added to the d20 to hit: what is the ability's own (its stats, how it is made), and the gear's. */
  toHit?: Figure;
  /** What a target's save against it has to reach. */
  saveDc?: Figure;
  damage?: string;
  /** Its heal's dice, and what the hero's gear adds to every heal on top. */
  heal?: string;
}

export interface HeroFigures {
  stats: StatFigure[];
  maxHp: Figure;
  defence: Figure;
  /** Added to the d20 for initiative. */
  initiative: Figure;
  /** Added to the d20 of every save the hero makes. */
  saves: Figure;
  /** What a critical hit multiplies its damage by. */
  crit: Figure;
  /** Added to every heal the hero makes. */
  healing: Figure;
  /** Hexes a thing can be thrown. */
  throwRange: Figure;
  /** Hexes a shove that lands pushes. */
  shove: Figure;
  /** What each stat does on how blows land (zone/rules.ts STAT_EDGES): a percentage of the blow's base damage, to a tenth. */
  edges: Record<StatEdge, Figure>;
  /** Hexes of open ground 1 AP takes them. */
  move: Figure;
  /** What the traits of their gear add to (gear/traits.ts TraitAdds), together: Far range's hexes, Healer's percent. */
  adds: Record<TraitAdds, number>;
  abilities: AbilityFigures[];
}

const figure = (parts: Part[]): Figure => {
  const shown = parts.filter((p, i) => i === 0 || p.n !== 0);
  return { total: shown.reduce((n, p) => n + p.n, 0), parts: shown };
};

/**
 * Every number of a hero's, and what each is made of. `base`: the hero's own stats (as levelling and their points
 * made them); `gear` and `meal`: what their gear and today's meal add to each; `extras`: their gear's type bonuses and
 * the passives of what they hold (gear/wear.ts loadoutOf); `abilities`: those they fight with (their weapon's, then their
 * class abilities).
 */
export function heroFigures(o: { base: Stats; gear: Partial<Stats>; meal: Partial<Stats>; level: number; extras: Extras; abilities: string[]; traits?: Traits }): HeroFigures {
  const stats = STAT_KEYS.map((stat): StatFigure => ({
    stat,
    ...figure([{ name: "Hero", n: o.base[stat] }, { name: "Gear", n: o.gear[stat] ?? 0 }, { name: "Meal", n: o.meal[stat] ?? 0 }]),
  }));
  const total = Object.fromEntries(stats.map((s) => [s.stat, s.total])) as unknown as Stats;
  const ex = (k: keyof Extras): number => o.extras[k] ?? 0;
  const unit = { stats: total, level: o.level };
  const gearPart = (k: keyof Extras): Part => ({ name: "Gear", n: ex(k) });

  const maxHp = figure([
    { name: "Base", n: HP_BASE },
    { name: `Vitality (${HP_PER_VIT} a point)`, n: HP_PER_VIT * total.vit },
    { name: `Level (${HP_PER_LEVEL} a level)`, n: HP_PER_LEVEL * o.level },
    { name: "Gear", n: Math.floor(ex("max_hp")) },
  ]);
  // Checked against what a fight works out, so the parts never drift from the rule.
  maxHp.total = maxHpFor(total, o.level, o.extras);

  const abilities = [...new Set(o.abilities)].flatMap((id): AbilityFigures[] => {
    const def = ABILITIES[id];
    if (!def) return [];
    const tactic = grownTactic(unit, id);
    const out: AbilityFigures = { id, name: def.name };
    const checks = abilityChecks(id);
    if (checks.toHit) {
      out.toHit = figure([{ name: "Base", n: HERO_ROLLS.toHit }, { name: "Ability", n: tactic.toHit ?? 0 }, gearPart("to_hit")]);
    }
    if (checks.save) {
      out.saveDc = figure([{ name: "Base", n: HERO_ROLLS.saveDc }, gearPart("save_dc")]);
    }
    if (def.damage) out.damage = rangeText(damageRange(unit, def));
    if (def.heal) out.heal = rangeText(healRangeFor(unit, def)) + (ex("healing") ? ` +${ex("healing")}` : "");
    return [out];
  });

  return {
    stats,
    maxHp,
    defence: figure([{ name: "Base", n: heroDefence() }, gearPart("defence")]),
    initiative: figure([{ name: "Base", n: HERO_ROLLS.initiative }, gearPart("initiative")]),
    saves: figure([gearPart("saves")]),
    crit: figure([{ name: "Base", n: CRIT_BASE }, gearPart("crit")]),
    healing: figure([gearPart("healing")]),
    throwRange: figure([{ name: "Base", n: THROW_RANGE }, gearPart("throw_range"), { name: "Traits", n: traitAdds(o, "throw_range") }]),
    shove: figure([{ name: "Base", n: 1 }, gearPart("shove")]),
    edges: Object.fromEntries((Object.keys(STAT_EDGES) as StatEdge[]).map((e) => [e, figure([{ name: STAT_LABEL[STAT_EDGES[e].stat], n: Math.round(statEdgePct(unit, e) * 10) / 10 }])])) as Record<StatEdge, Figure>,
    move: figure([{ name: "Base", n: HERO_STRIDE }]),
    adds: Object.fromEntries(ADDS.map((k) => [k, traitAdds(o, k)])) as Record<TraitAdds, number>,
    abilities,
  };
}

const ADDS: readonly TraitAdds[] = ["range", "healing_pct", "throw_range", "over_time_cut_pct", "damage_pct", "lifesteal_pct", "summon_pct"];

/** A hero apart from what they wear: what heroFiguresWearing needs to work out their figures in any gear. */
export interface HeroBasis {
  classId: string;
  /** Their own stats, as levelling and their points made them. */
  base: Stats;
  /** What today's meal adds (pub.ts mealBonus). */
  meal: Partial<Stats>;
  level: number;
  /** The level their class abilities and passives are opened to (Logbook's openedLevel): their level, unless held back. */
  opened: number;
  abilityLoadout?: readonly (string | null)[];
  passiveLoadout?: readonly (string | null)[];
}

/** Every figure of the hero `basis` describes, wearing `worn` (heroFigures): their gear's stats, extras, traits and weapon's abilities, and their class's. */
export function heroFiguresWearing(basis: HeroBasis, worn: ItemDef[]): HeroFigures {
  const loadout = loadoutOf(worn);
  return heroFigures({
    base: basis.base,
    gear: loadout.bonus,
    meal: basis.meal,
    level: basis.level,
    extras: heroExtras(basis.classId, basis.opened, loadout, basis.passiveLoadout),
    abilities: [...abilitiesFor(loadout.weapon), ...classAbilitiesOf(basis.classId, basis.opened, basis.abilityLoadout)],
    traits: traitsOf(worn),
  });
}

/** One figure as two sets of gear give it: its name, both values as they read (signed where it is a bonus), and which way is better. */
export interface FigureChange {
  label: string;
  from: number;
  to: number;
  /** How the values read after the number: "%", " hexes", "×" goes before. */
  unit: "" | "%" | "×" | " hexes";
  /** Whether more is better for the hero (a bigger number taken off their damage taken is shown as a more negative one, so less is better there). */
  higherIsBetter: boolean;
  /** An ability's damage or heal, given as its range: shown as those, with `from` and `to` its averages. */
  range?: { from: string; to: string };
  /** A percentage of the base damage of each blow it is on (a stat edge: zone/rules.ts STAT_EDGES). */
  ofBase?: boolean;
  /** The heading it is listed under, for a figure not the hero's own: a creature they call ("Called by Summon Sea Turtle"). */
  group?: string;
}

/**
 * What changes for the hero `basis` describes between wearing `before` and wearing `after` (heroFiguresWearing): every
 * figure that moves, in the order the detailed stats list them, and the damage and heals of each ability they have in
 * both. For a piece of gear's card: what it gives them (without it, then with it), or would give in place of what it
 * would take off.
 */
export function figureChanges(basis: HeroBasis, before: ItemDef[], after: ItemDef[]): FigureChange[] {
  const a = heroFiguresWearing(basis, before);
  const b = heroFiguresWearing(basis, after);
  const out: FigureChange[] = [];
  const row = (label: string, from: number, to: number, unit: FigureChange["unit"] = "", higherIsBetter = true, ofBase = false) => {
    if (Math.abs(to - from) > 1e-9) out.push({ label, from: Math.round(from * 100) / 100, to: Math.round(to * 100) / 100, unit, higherIsBetter, ...(ofBase ? { ofBase } : {}) });
  };
  row("Max HP", a.maxHp.total, b.maxHp.total);
  row("Defence", a.defence.total, b.defence.total);
  row("Initiative", a.initiative.total, b.initiative.total);
  row("Save bonus", a.saves.total, b.saves.total);
  row("Critical hit", a.crit.total, b.crit.total, "×");
  for (const [edge, label, sign] of EDGE_CHANGES) row(label, sign * a.edges[edge].total, sign * b.edges[edge].total, "%", sign > 0, true);
  row("Healing", a.healing.total, b.healing.total);
  row("Heals", a.adds.healing_pct, b.adds.healing_pct, "%");
  row("Reach of aimed abilities", a.adds.range, b.adds.range, " hexes");
  row("Throw", a.throwRange.total, b.throwRange.total, " hexes");
  row("Shove", a.shove.total, b.shove.total, " hexes");
  row("Damage when low", a.adds.damage_pct, b.adds.damage_pct, "%");
  row("Lifesteal", a.adds.lifesteal_pct, b.adds.lifesteal_pct, "%");
  row("Damage over time taken", -a.adds.over_time_cut_pct, -b.adds.over_time_cut_pct, "%", false);
  row("Called creatures", a.adds.summon_pct, b.adds.summon_pct, "%");
  // What every ability they keep either way comes to, where its range moves: shown as ranges, compared by their averages.
  const statsOf = (f: HeroFigures) => ({ stats: Object.fromEntries(f.stats.map((s) => [s.stat, s.total])) as unknown as Stats, level: basis.level });
  const avg = (r: { min: number; max: number }) => (r.min + r.max) / 2;
  for (const now of b.abilities) {
    const was = a.abilities.find((x) => x.id === now.id);
    const def = ABILITIES[now.id];
    if (!was || !def) continue;
    if (now.damage && was.damage && now.damage !== was.damage) {
      out.push({ label: `${now.name}: damage`, from: avg(damageRange(statsOf(a), def)), to: avg(damageRange(statsOf(b), def)), unit: "", higherIsBetter: true, range: { from: was.damage, to: now.damage } });
    }
    if (now.heal && was.heal && now.heal !== was.heal) {
      out.push({ label: `${now.name}: heal`, from: healAmount(statsOf(a), def) + a.healing.total, to: healAmount(statsOf(b), def) + b.healing.total, unit: "", higherIsBetter: true, range: { from: was.heal, to: now.heal } });
    }
  }
  out.push(...calledChanges(basis, before, after, a, b));
  return out;
}

/**
 * The hero `basis` describes wearing `worn`, standing as they would in a fight, for what they call (summon.ts calledAs):
 * their stats and max HP as `f` gives them, and their gear's traits and extras.
 */
function callerWearing(basis: HeroBasis, worn: ItemDef[], f: HeroFigures): Unit {
  const loadout = loadoutOf(worn);
  const traits = traitsOf(worn);
  return {
    id: "you", side: "hero", name: "You", kind: basis.classId, level: basis.level, pos: { q: 0, r: 0 }, hp: f.maxHp.total, maxHp: f.maxHp.total,
    stats: Object.fromEntries(f.stats.map((s) => [s.stat, s.total])) as unknown as Stats, abilities: f.abilities.map((x) => x.id),
    extras: heroExtras(basis.classId, basis.opened, loadout, basis.passiveLoadout), ...(Object.keys(traits).length > 0 ? { traits } : {}),
    conditions: [], down: false, cooldowns: {}, items: {},
  };
}

/** The numbers of a breakdown line a change is made of: its value's numbers, averaged ("3–7" is 5, "+4" is 4). Null for one with none. */
function lineAverage(line: BreakdownLine): number | null {
  const ns = [...line.value.matchAll(/[−-]?\d+(?:\.\d+)?/g)].map((m) => Number(m[0].replace("−", "-")));
  return ns.length > 0 ? ns.reduce((n, x) => n + x, 0) / ns.length : null;
}

/** The lines of a called creature, and of its attacks, a change in gear can move, and what each is called on a piece's card. */
const CALLED_LINES: Record<string, string> = { HP: "HP", Damage: "damage", Heal: "heal", "To hit": "to hit", "Save DC": "save DC" };

/**
 * What changes for the creatures the hero calls between wearing `before` and wearing `after` (summonBreakdown): each
 * one's HP, and its attacks' damage, heals, rolls to hit and save DCs, for every ability they have either way that
 * calls one. The stats a spell passes them, and what the hero's gear adds to their blows, to-hit and DCs, move these.
 */
function calledChanges(basis: HeroBasis, before: ItemDef[], after: ItemDef[], a: HeroFigures, b: HeroFigures): FigureChange[] {
  const callers = [callerWearing(basis, before, a), callerWearing(basis, after, b)] as const;
  const out: FigureChange[] = [];
  for (const { id } of b.abilities) {
    if (!a.abilities.some((x) => x.id === id) || !ABILITIES[id]) continue;
    const [was, now] = callers.map((c) => summonBreakdown(c, id));
    const group = `Called by ${ABILITIES[id].name}`;
    const compare = (prefix: string, from: BreakdownLine[], to: BreakdownLine[]) => {
      for (const line of to) {
        const name = CALLED_LINES[line.label];
        const old = from.find((l) => l.label === line.label);
        if (!name || !old || old.value === line.value) continue;
        const [x, y] = [lineAverage(old), lineAverage(line)];
        if (x === null || y === null) continue;
        const ranged = line.label === "Damage" || line.label === "Heal";
        out.push({ label: `${prefix}: ${name}`, from: x, to: y, unit: "", higherIsBetter: true, group, ...(ranged ? { range: { from: old.value, to: line.value } } : { from: Math.round(x * 100) / 100, to: Math.round(y * 100) / 100 }) });
      }
    };
    for (const c of now) {
      const o = was.find((w) => w.kind === c.kind);
      if (!o) continue;
      compare(c.name, o.lines, c.lines);
      for (const atk of c.abilities) {
        const p = o.abilities.find((x) => x.id === atk.id);
        if (p) compare(`Its ${atk.name}`, p.lines, atk.lines);
      }
    }
  }
  return out;
}

/** What each stat edge is called on a piece's card, and whether it is shown as more (+) or less (−). */
const EDGE_CHANGES: [edge: StatEdge, label: string, sign: 1 | -1][] = [
  ["crit", "Critical damage", 1],
  ["weakHit", "Weak hit damage", 1],
  ["weakSave", "Damage when saved against", 1],
  ["dodge", "Weak hits taken", -1],
  ["brace", "Saved damage taken", -1],
];
