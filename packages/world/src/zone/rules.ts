// The rolls. An attack is one d20 plus a bonus against the target's Defence;
// advantage and disadvantage roll two and keep the better or the worse; a
// natural 20 is a critical hit and does CRIT_BASE times the damage (more
// with some gear: critMultiplier). Damage and healing are ranges (RollRange): any whole
// number in one is as likely as the next. Everything here is plain arithmetic on a seeded Rng.

import type { StatKey, Stats } from "@gantt-quest/core";
import type { Rng } from "../rng";
import type { Roll, RollMod, Rolled, Unit } from "./types";

/** What damage or healing is rolled from: any whole number from `min` to `max`, each as likely. */
export interface RollRange {
  min: number;
  max: number;
}

/** Points of a stat for each +1 it gives, wherever a stat adds to something (statBonus). */
export const POINTS_PER_BONUS = 5;

/**
 * What a stat adds wherever one adds to a number (initiative, how far one throws): +1 for
 * every POINTS_PER_BONUS points, never less than nothing. The one rule for every stat; there is no other "modifier".
 */
export const statBonus = (stat: number): number => Math.floor(Math.max(0, stat) / POINTS_PER_BONUS);


export const statOf = (unit: Pick<Unit, "stats">, stat: StatKey): number => unit.stats?.[stat] ?? 5;

/** What a hero adds to initiative for their stats: their Intelligence's statBonus. */
export const heroInitiative = (stats: Pick<Stats, "int_stat">): number => statBonus(stats.int_stat);

/**
 * What every hero has in a fight before their gear, whatever their stats, level or tier: no stat and no tier moves a
 * number that goes on a d20 or is rolled against, on either side, so the chances stay the same at any tier. What gear
 * adds is its type bonuses (gearstats.ts GEAR_EXTRAS), which do not grow with its tier either.
 *
 * `toHit`: added to every attack roll. `saveDc`: what a target's save against what they do must reach. `defence`: what
 * an attack on them must reach. `saves`: added to every save they make. Set to what a tier 1 hero had
 * of each, on average, when stats still gave them.
 */
export const HERO_ROLLS = { toHit: 4, saveDc: 11, defence: 12, saves: 2 } as const;

/** What a critical hit multiplies its damage by, before gear. */
export const CRIT_BASE = 1.75;

/** What a critical hit by `unit` multiplies its damage by: CRIT_BASE, and what a hero's gear adds to it (Unit `extras`). No stat moves it. */
export const critMultiplier = (unit: Pick<Unit, "extras">): number => CRIT_BASE + (unit.extras?.crit ?? 0);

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
 * A hero's Defence before their gear: HERO_ROLLS.defence, plus half their armor (6 at most). Armor is natural armor:
 * only a creature a hero calls has any (kit.ts SUMMONS); gear adds to Defence by its type bonuses, so a hero's is 0.
 */
export const heroDefence = (armor = 0): number => HERO_ROLLS.defence + Math.min(6, Math.floor(armor / 2));

/** How far a range reaches either side of its average, as a share of it, unless one is given (rangeFor). */
export const RANGE_SPREAD = 0.25;

/**
 * The range that averages `amount` (to the nearest half; never under 1), reaching `spread` of it either way: 12 is
 * 9–15, 80 is 60–100. Nothing caps it, so it keeps its shape however big `amount` gets.
 */
export function rangeFor(amount: number, spread = RANGE_SPREAD): RollRange {
  const want = Math.max(1, amount);
  const min = Math.max(1, Math.round(want * (1 - spread)));
  return { min, max: Math.max(min, Math.round(want * 2) - min) };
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

export const rangeAverage = (range: RollRange): number => (range.min + range.max) / 2;

/** "9–15"; a range of one number as just that number. `more`: added to both ends. */
export const rangeText = (range: RollRange, more = 0): string => (range.min === range.max ? `${range.min + more}` : `${range.min + more}–${range.max + more}`);

/** How a critical hit multiplies what is rolled: `true` by CRIT_BASE, or by the number given (critMultiplier). */
export type Crit = boolean | number;

/** Roll damage or healing, as rollShown does: just what it came to. */
export function rollRange(rng: Rng, range: RollRange, crit: Crit = false): number {
  return rollShown(rng, range, 0, crit).total;
}

/**
 * Roll damage or healing and keep what came up, for the log: a number in `range`, `more` added to it (whatever else the
 * blow adds), and what it all came to. A critical hit multiplies the lot. `mods`: what of `more` came from the moment
 * (Rolled `mods`), kept to be shown; those that add nothing are left out.
 */
export function rollShown(rng: Rng, range: RollRange, more = 0, crit: Crit = false, mods: RollMod[] = []): Rolled {
  const n = rng.int(range.min, range.max);
  const times = crit === true ? CRIT_BASE : crit || 1;
  const extra = crit ? Math.max(1, Math.round((n + more) * (times - 1))) : 0;
  const plus = more + extra;
  const shown = mods.filter((m) => m.n !== 0);
  return { min: range.min, max: range.max, n, plus, total: Math.max(0, n + plus), ...(extra > 0 ? { crit: extra } : {}), ...(shown.length > 0 ? { mods: shown } : {}) };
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
