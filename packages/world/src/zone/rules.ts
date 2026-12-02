// The dice. An attack is one d20 plus a bonus against the target's Defence;
// advantage and disadvantage roll two and keep the better or the worse; a
// natural 20 is a critical hit and rolls its damage dice twice (more for a
// deft hand: critMultiplier). Damage and
// healing are dice too. Everything here is plain arithmetic on a seeded Rng.

import type { StatKey, Stats } from "@gantt-quest/core";
import type { Rng } from "../rng";
import type { Roll, RollMod, Rolled, Unit } from "./types";

export interface Dice {
  n: number;
  d: number;
  plus: number;
}

/** Points of a stat for each +1 it gives, wherever a stat adds to something (statBonus). */
export const POINTS_PER_BONUS = 5;

/**
 * What a stat adds wherever one adds to a number (a roll to hit, damage, a heal, a save, Defence, initiative): +1 for
 * every POINTS_PER_BONUS points, never less than nothing. The one rule for every stat; there is no other "modifier".
 */
export const statBonus = (stat: number): number => Math.floor(Math.max(0, stat) / POINTS_PER_BONUS);


export const statOf = (unit: Pick<Unit, "stats">, stat: StatKey): number => unit.stats?.[stat] ?? 5;

/** What a hero adds to initiative for their stats: their Intelligence's statBonus. */
export const heroInitiative = (stats: Pick<Stats, "int_stat">): number => statBonus(stats.int_stat);

/**
 * What a hero adds to every save, whatever it is made with: their Wisdom's statBonus. It stands in for the save's own
 * stat (an Agility save, a Vitality save), which a hero's saves do not use.
 */
export const heroSave = (stats: Pick<Stats, "wis">): number => statBonus(stats.wis);

/** What a critical hit multiplies its damage dice by, with no stat to raise it: they are rolled twice. */
export const CRIT_BASE = 2;

/** What each point of Dexterity adds to a critical hit's multiplier on its dice (CRIT_BASE). */
export const CRIT_PER_DEX = 0.01;

/**
 * What a critical hit by `unit` multiplies its damage dice by: CRIT_BASE, CRIT_PER_DEX more for each point of
 * Dexterity, and what a hero's gear adds to it (Unit `extras`). Only one with stats (a hero, a creature one called) has
 * Dexterity to add; the rest crit at CRIT_BASE.
 */
export const critMultiplier = (unit: Pick<Unit, "stats" | "extras">): number =>
  CRIT_BASE + (unit.stats ? CRIT_PER_DEX * Math.max(0, unit.stats.dex) : 0) + (unit.extras?.crit ?? 0);

/** Steps of open ground 1 AP buys a hero, whatever their stats. */
export const HERO_STRIDE = 2;

/**
 * Steps of open ground 1 AP buys a hero: HERO_STRIDE. No stat moves it (Agility once did); it takes the stats so
 * that one could again without its callers changing.
 */
export function heroMove(_stats: Stats): number {
  return HERO_STRIDE;
}

/**
 * A hero's Defence: 10, plus their Agility's bonus, plus half their armor (6 at most). Armor is natural armor: only a
 * creature a hero calls has any (kit.ts SUMMONS); gear gives stats, not armor, so a hero's is 0.
 */
export function heroDefence(stats: Stats, armor: number): number {
  return 10 + statBonus(stats.agi) + Math.min(6, Math.floor(armor / 2));
}

/**
 * Dice that average about `amount`: one die up to 8, two beyond, and whatever is left over as a flat bonus.
 * 6 is 1d8+2; 12 is 2d8+3.
 */
export function diceFor(amount: number): Dice {
  const want = Math.max(1, amount);
  const n = want <= 8 ? 1 : 2;
  const sizes = [4, 6, 8, 10, 12];
  const ideal = (want / n) * 1.3;
  const d = sizes.reduce((best, s) => (Math.abs(s - ideal) < Math.abs(best - ideal) ? s : best), sizes[0]);
  const plus = Math.max(0, Math.round(want - (n * (d + 1)) / 2));
  return { n, d, plus };
}

/**
 * How fast a number on an enemy's ability grows with its tier: its share more for every tier past the first
 * (SCALE_RATES). Growth is a straight line, as gear's is (gearstats.ts gearRating): the same amount added every tier,
 * that amount a share of the number at tier 1, so a strong blow stays stronger than a weak one at every tier.
 */
export type ScaleRate = "none" | "low" | "standard" | "high" | "extreme";

/**
 * What each rate adds, per tier past the first, as a share of the number at tier 1. "standard" is set to keep pace
 * with a hero's HP in common gear of the same tier: measured on 2026-12-01, it grows by about 44% of their tier-1 HP
 * a tier (gearstats.ts GEAR_TUNING), so an enemy takes about as many blows to bring them down at every tier.
 */
export const SCALE_RATES: Record<ScaleRate, number> = { none: 0, low: 0.2, standard: 0.4, high: 0.6, extreme: 0.8 };

/** The rate a number grows at when an ability does not say. */
export const DEFAULT_SCALE: ScaleRate = "standard";

/**
 * `base` (its tier-1 value) at `tier`, growing at `rate`: 6 at standard is 6 at tier 1, 27.6 at 10, 51.6 at 20. Tier 0
 * is a step below tier 1 (3.6 there), never below nothing.
 */
export const scaled = (base: number, rate: ScaleRate, tier: number): number => Math.max(0, base * (1 + SCALE_RATES[rate] * (Math.max(0, tier) - 1)));

/**
 * What a hero's stats add to an ability's damage, heal or shield: this share of its base for every point. An ability that
 * grows with two stats shares it out between them (kit.ts growsWith), so it is never worth more than one that grows with one.
 */
export const STAT_GROWTH = 0.05;

export const diceAverage = (dice: Dice): number => (dice.n * (dice.d + 1)) / 2 + dice.plus;

/** "2d6+1"; a flat number with no dice ({ n: 0 }) as just that number. */
export const diceText = (dice: Dice): string => (dice.n === 0 ? `${dice.plus}` : `${dice.n}d${dice.d}${dice.plus > 0 ? `+${dice.plus}` : dice.plus < 0 ? `${dice.plus}` : ""}`);

/**
 * How a critical hit is rolled: `true`, its dice twice (CRIT_BASE); or `times` the dice, rolled twice and scaled up to
 * that, with what the scaling added shown as a mod named `why` (Dexterity: critMultiplier).
 */
export type Crit = boolean | { times: number; why: string };

/** Roll damage or healing. A critical hit rolls the dice (not the flat part) twice. */
export function rollDice(rng: Rng, dice: Dice, crit: Crit = false): number {
  return rollShown(rng, dice, 0, crit).total;
}

/**
 * Roll damage or healing and keep what each die showed, for the log: the dice, `more` added to their flat
 * part (a hero's stat, weapon and level; whatever else the blow adds), and what it all came to. `mods`: what of
 * `more` came from the moment (Rolled `mods`), kept to be shown; those that add nothing are left out.
 */
export function rollShown(rng: Rng, dice: Dice, more = 0, crit: Crit = false, mods: RollMod[] = []): Rolled {
  const faces: number[] = [];
  for (let i = 0; i < dice.n * (crit ? CRIT_BASE : 1); i++) faces.push(rng.int(1, dice.d));
  // A critical hit past CRIT_BASE: the dice it rolled scaled up to its multiplier, rounded down, added to the flat part.
  const sum = faces.reduce((n, f) => n + f, 0);
  const extra = typeof crit === "object" ? Math.floor(sum * (crit.times / CRIT_BASE - 1) + 1e-9) : 0;
  const plus = dice.plus + more + extra;
  const shown = [...mods, ...(typeof crit === "object" ? [{ name: crit.why, n: extra }] : [])].filter((m) => m.n !== 0);
  return { d: dice.d, faces, plus, total: Math.max(0, sum + plus), ...(crit ? { crit: true } : {}), ...(shown.length > 0 ? { mods: shown } : {}) };
}

/** Advantage and disadvantage cancel: any of each leaves a plain roll. */
export const netAdvantage = (advantage: boolean, disadvantage: boolean): -1 | 0 | 1 => (advantage === disadvantage ? 0 : advantage ? 1 : -1);

/**
 * One d20 against a number to reach. A natural 20 always makes it and a natural 1 never does, on attacks;
 * saves and shoves just add up.
 */
export function d20(rng: Rng, opts: Pick<Roll, "kind" | "id" | "target" | "label" | "bonus" | "vs" | "adv" | "mods" | "vsMods" | "advWhy" | "cancelled">): Roll {
  const dice = opts.adv === 0 ? [rng.int(1, 20)] : [rng.int(1, 20), rng.int(1, 20)];
  const kept = opts.adv === 1 ? Math.max(...dice) : opts.adv === -1 ? Math.min(...dice) : dice[0];
  const total = kept + opts.bonus;
  const crit = opts.kind === "attack" && kept === 20;
  return { ...opts, d20: dice, kept, total, ok: reaches(opts.kind, kept, total, opts.vs), crit };
}

/** Whether a d20 that showed `kept` and came to `total` makes it against `vs`: on an attack a 20 always does and a 1 never. */
const reaches = (kind: Roll["kind"], kept: number, total: number, vs: number): boolean =>
  kind === "attack" && kept === 20 ? true : kind === "attack" && kept === 1 ? false : total >= vs;

/** Something that made the difference to a roll (swingsOf). */
export interface Swing {
  /** Short names of what did it: the RollMods' names, or for advantage its reasons (Roll `advWhy`, maybe none). */
  names: string[];
  /** It went the roller's way: what did it helped them make the roll. False: it cost them the roll. */
  helped: boolean;
  /** No one of `names` would have turned it alone, but all of them together did. */
  between?: boolean;
  /** It was advantage or disadvantage: the die it dropped would have turned it. */
  adv?: boolean;
  /**
   * What it turned was a critical hit: advantage kept a 20 over a die that was not one (`helped`), or disadvantage
   * dropped a 20 (not), whether or not the blow would have landed all the same.
   */
  crit?: boolean;
}

/**
 * What made the difference to a roll: what of the moment (Roll `mods`, `vsMods`, `adv`) the roll would have come out
 * the other way without.
 *
 * Only what pushed the way it came out counts: on a roll made, what helped (its bonuses, and what lowered the number to
 * reach); on one missed, what hurt. Each is first taken away alone, and any that turns it on its own is named. Should
 * none, they are taken away all at once, and if that turns it they are named together (`between`): a 10 + 2 + 1
 * against 11 was made by the two between them, neither alone. Advantage or disadvantage made the difference if the die
 * it dropped would have, or if it was the difference between a critical hit and none (`crit`): that one can go the
 * other way from the rest, disadvantage costing a critical on a blow a bonus landed. Nothing for initiative, nor for a roll whose outcome was not its sum's (a Ghostsail Cloak's).
 */
export function swingsOf(roll: Roll): Swing[] {
  if (roll.kind === "initiative" || reaches(roll.kind, roll.kept, roll.total, roll.vs) !== roll.ok) return [];
  const turns = (kept: number, total: number, vs: number) => reaches(roll.kind, kept, total, vs) !== roll.ok;
  const out: Swing[] = [];
  // The numbers: each that pushed the way it went, as what taking it away would do to the total and to what was reached for.
  const way = roll.ok ? 1 : -1;
  const parts = [
    ...(roll.mods ?? []).filter((m) => m.n * way > 0).map((m) => ({ name: m.name, total: -m.n, vs: 0 })),
    ...(roll.vsMods ?? []).filter((m) => m.n * way < 0).map((m) => ({ name: m.name, total: 0, vs: -m.n })),
  ];
  const alone = parts.filter((p) => turns(roll.kept, roll.total + p.total, roll.vs + p.vs));
  if (alone.length > 0) out.push({ names: alone.map((p) => p.name), helped: roll.ok });
  else if (parts.length > 1 && turns(roll.kept, roll.total + parts.reduce((n, p) => n + p.total, 0), roll.vs + parts.reduce((n, p) => n + p.vs, 0))) {
    out.push({ names: parts.map((p) => p.name), helped: roll.ok, between: true });
  }
  // Advantage or disadvantage: the other die, had it been the one kept.
  if (roll.adv !== 0 && roll.d20.length === 2) {
    const other = roll.adv === 1 ? Math.min(...roll.d20) : Math.max(...roll.d20);
    const turned = turns(other, roll.total - roll.kept + other, roll.vs);
    // To hit, a 20 is a critical hit: one kept over a die that was not, or one dropped, turned that, if nothing else.
    const crit = roll.kind === "attack" && (other === 20) !== (roll.kept === 20);
    if (turned || crit) out.push({ names: roll.advWhy ?? [], helped: turned ? roll.ok : roll.kept === 20, adv: true, ...(crit ? { crit: true } : {}) });
  }
  return out;
}

/** The chance, 0 to 1, that an attack with this bonus reaches this Defence. For the tooltip, and for the enemy weighing its moves. */
export function hitChance(bonus: number, vs: number, adv: -1 | 0 | 1): number {
  // Faces that hit: a 20 always, a 1 never, the rest by the sum.
  let faces = 0;
  for (let face = 1; face <= 20; face++) if (face === 20 || (face !== 1 && face + bonus >= vs)) faces++;
  const p = faces / 20;
  return adv === 1 ? 1 - (1 - p) ** 2 : adv === -1 ? p ** 2 : p;
}
