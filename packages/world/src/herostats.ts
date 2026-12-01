// A hero's numbers as the rules work them out, each with what it is made of: their stats (from the hero, their gear
// and today's meal), and what those come to in a fight (hit points, Defence, initiative, saves, critical hits, how
// far they throw) and in each of their abilities (to hit, the save it asks for, its dice). For a window that shows a
// hero's full sheet; every number is worked out by the same functions the fights use, so it says what a fight does.

import type { StatKey, Stats } from "@gantt-quest/core";
import { ABILITIES } from "./content";
import type { Extras } from "./gearstats";
import { HP_BASE, HP_PER_LEVEL, HP_PER_VIT, STAT_KEYS, STAT_LABEL, maxHpFor } from "./progression";
import { abilitySaveDc, abilityToHit, damageDice, healDiceFor, scalesOf } from "./zone/abilityscale";
import { abilityChecks } from "./zone/combat";
import { tacticOf, throwRange } from "./zone/kit";
import { CRIT_BASE, CRIT_PER_DEX, HERO_STRIDE, diceText, heroDefence, heroInitiative, heroSave, statBonus } from "./zone/rules";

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
  /** What a critical hit multiplies its damage dice by. */
  crit: Figure;
  /** Added to every heal the hero makes. */
  healing: Figure;
  /** Hexes a thing can be thrown. */
  throwRange: Figure;
  /** Hexes a shove that lands pushes. */
  shove: Figure;
  /** Hexes of open ground 1 AP takes them. */
  move: Figure;
  abilities: AbilityFigures[];
}

const figure = (parts: Part[]): Figure => {
  const shown = parts.filter((p, i) => i === 0 || p.n !== 0);
  return { total: shown.reduce((n, p) => n + p.n, 0), parts: shown };
};

/** The stats that grow an ability's `what` (its to hit, its save), by name: "Strength and Wisdom". */
function grownBy(ability: string, what: string): string {
  const stats = STAT_KEYS.filter((k) => scalesOf(ability).some((s) => s.what === what && (s.by === k || (typeof s.by === "object" && k in s.by))));
  return stats.length > 0 ? stats.map((k) => STAT_LABEL[k]).join(" and ") : "Stats";
}

/**
 * Every number of a hero's, and what each is made of. `base`: the hero's own stats (as levelling and their points
 * made them); `gear` and `meal`: what their gear and today's meal add to each; `extras`: their gear's type bonuses and
 * the passives of what they hold (gear.ts loadoutOf); `abilities`: those they fight with (their weapon's, then their
 * class abilities).
 */
export function heroFigures(o: { base: Stats; gear: Partial<Stats>; meal: Partial<Stats>; level: number; extras: Extras; abilities: string[] }): HeroFigures {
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
    const tactic = tacticOf(id);
    const out: AbilityFigures = { id, name: def.name };
    const checks = abilityChecks(id);
    if (checks.toHit) {
      out.toHit = figure([{ name: grownBy(id, "to_hit"), n: abilityToHit(unit, id) }, { name: "Ability", n: tactic.toHit ?? 0 }, gearPart("to_hit")]);
    }
    if (checks.save) {
      out.saveDc = figure([{ name: "Base", n: 8 }, { name: grownBy(id, "save_dc"), n: abilitySaveDc(unit, id) }, gearPart("save_dc")]);
    }
    if (def.damage || tactic.dice) out.damage = diceText(damageDice(unit, def));
    if (def.heal) out.heal = diceText(healDiceFor(unit, def)) + (ex("healing") ? ` +${ex("healing")}` : "");
    return [out];
  });

  return {
    stats,
    maxHp,
    defence: figure([{ name: "Base", n: heroDefence({ ...total, agi: 0 }, 0) }, { name: "Agility", n: statBonus(total.agi) }, gearPart("defence")]),
    initiative: figure([{ name: "Intelligence", n: heroInitiative(total) }, gearPart("initiative")]),
    saves: figure([{ name: "Wisdom", n: heroSave(total) }, gearPart("saves")]),
    crit: figure([{ name: "Base", n: CRIT_BASE }, { name: "Dexterity", n: CRIT_PER_DEX * Math.max(0, total.dex) }, gearPart("crit")]),
    healing: figure([gearPart("healing")]),
    throwRange: { total: throwRange(statBonus(total.str), ex("throw_range")), parts: figure([{ name: "Base", n: 5 }, { name: "Strength", n: statBonus(total.str) }, gearPart("throw_range")]).parts },
    shove: figure([{ name: "Base", n: 1 }, gearPart("shove")]),
    move: figure([{ name: "Base", n: HERO_STRIDE }]),
    abilities,
  };
}
