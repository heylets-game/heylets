// Character creation and levelling. Uses the stat set and per-class
// tables from packages/core/src/stats.ts so characters grow the way they do
// in the existing game.

import {
  CREATION_FREE_POINTS,
  DEFAULT_STATS,
  freePointsAt,
  levelUpStat,
  STARTING_STATS,
  xpForLevel,
  type StatKey,
  type Stats,
} from "@gantt-quest/core";
import { STAT_EDGES, type StatEdge } from "./zone/rules";
import type { Extras } from "./gearstats";

export const STAT_KEYS: StatKey[] = ["str", "int_stat", "vit", "agi", "dex", "wis"];

export const STAT_LABEL: Record<StatKey, string> = {
  str: "Strength",
  int_stat: "Intelligence",
  vit: "Vitality",
  agi: "Agility",
  dex: "Dexterity",
  wis: "Wisdom",
};

/** Hit points every hero has before Vitality and level. */
export const HP_BASE = 20;
/** Hit points each point of Vitality gives a hero. */
export const HP_PER_VIT = 2;
/** Hit points each level gives a hero. */
export const HP_PER_LEVEL = 3;

/** "2% of the ability's base damage for each point": what a point of the stat this goes by gives (zone/rules.ts STAT_EDGES). */
const per = (edge: StatEdge): string => `${STAT_EDGES[edge].pct}% of the ability's base damage for each point`;

/**
 * What each stat does in this game besides the abilities that grow with it, in a line. Shown wherever stats are
 * listed. Which abilities grow with a stat is each ability's own (abilityStats), so a list of them is not kept here:
 * the logbook lists the hero's own beside each stat.
 */
export const STAT_BLURB: Record<StatKey, string> = {
  str: `Your attacks' weak hits do ${per("weakHit")} more, up to the attack's lowest full roll. Also felling trees, reeling in a hooked fish, and how much your creel holds.`,
  int_stat: `Enemies that save against your damage take ${per("weakSave")} more.`,
  vit: `+${HP_PER_VIT} max HP per point. Breaking rock at the quarry.`,
  agi: `Weak hits against you do ${per("dodge")} less (the enemy's), down to none.`,
  dex: `Your critical hits, and what enemies critically fail to save against, do ${per("crit")} more. Also hooking a fish when it bites.`,
  wis: `Damage you save against does ${per("brace")} less (the enemy's), down to none.`,
};

/** Starting stats for a new character: their class's, as they are. There is no rolling; they place CREATION_FREE_POINTS on top. */
export function startingStats(classId: string): Stats {
  return { ...(STARTING_STATS[classId] ?? DEFAULT_STATS) };
}

/**
 * A hero of `classId` at `level` as levelling alone makes them: their class's starting stats, +1 to the class stat
 * whose turn it was at every level past 1 (levelUpStat), and every free point they would have had to place, none
 * placed: CREATION_FREE_POINTS and those of every level reached (freePointsAt). What a reset of a hero's stats
 * rebuilds them from.
 */
export function heroAtLevel(classId: string, level: number): { stats: Stats; unspent: number } {
  const stats = startingStats(classId);
  let unspent = CREATION_FREE_POINTS;
  for (let l = 2; l <= Math.min(MAX_LEVEL, Math.floor(level)); l++) {
    const grows = levelUpStat(classId, l);
    if (grows) stats[grows] += 1;
    unspent += freePointsAt(l);
  }
  return { stats, unspent };
}

/**
 * The free points a new hero asks to place as they are made, checked: each a stat by name and a whole number of
 * points not under 0, CREATION_FREE_POINTS at most in all. Null if it is not that.
 */
export function creationPicks(raw: unknown): Partial<Stats> | null {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Partial<Stats> = {};
  let total = 0;
  for (const [key, n] of Object.entries(raw as Record<string, unknown>)) {
    if (!STAT_KEYS.includes(key as StatKey) || typeof n !== "number" || !Number.isInteger(n) || n < 0) return null;
    if (n > 0) out[key as StatKey] = n;
    total += n;
  }
  return total <= CREATION_FREE_POINTS ? out : null;
}

/** A full set of stats, each one `of` it: from a character row, say, or a base plus what is worn. */
export const statsFrom = (of: (key: StatKey) => number): Stats =>
  Object.fromEntries(STAT_KEYS.map((k) => [k, of(k)])) as unknown as Stats;

export function addStats(base: Stats, ...bonuses: Partial<Stats>[]): Stats {
  const out = { ...base };
  for (const b of bonuses) {
    for (const key of STAT_KEYS) out[key] += b[key] ?? 0;
  }
  return out;
}

/** Stat bonuses added together (gear and a meal, say), keeping only the stats that come to something. */
export function sumBonuses(...bonuses: Partial<Stats>[]): Partial<Stats> {
  const out: Partial<Stats> = {};
  for (const key of STAT_KEYS) {
    const n = bonuses.reduce((t, b) => t + (b[key] ?? 0), 0);
    if (n !== 0) out[key] = n;
  }
  return out;
}

/** The highest level a hero can reach. XP earned there is not kept: there is no level beyond it to spend it on. */
export const MAX_LEVEL = 20;

/** Whether a hero is as high as heroes go (MAX_LEVEL). */
export const atMaxLevel = (level: number): boolean => level >= MAX_LEVEL;

/**
 * XP needed to go from `level` to `level + 1`, on the original game's curve
 * (`xpForLevel`): 100, 248, 374, 490, 599… Each level takes longer than the
 * last. 0 at MAX_LEVEL: there is no next level.
 */
export function xpToNext(level: number): number {
  if (atMaxLevel(level)) return 0;
  return xpForLevel(level + 1) - xpForLevel(level);
}

export interface Progress {
  classId: string;
  level: number;
  xp: number;
  stats: Stats;
  unspent: number;
}

/** Add XP and apply any level-ups: +1 to the class stat whose turn it is (levelUpStat), and a free point on an even level (freePointsAt). Levelling stops at MAX_LEVEL, and XP is not kept there. */
export function applyXp(p: Progress, amount: number): Progress & { levelsGained: number } {
  const out = { ...p, stats: { ...p.stats }, xp: p.xp + Math.max(0, Math.floor(amount)) };
  let levelsGained = 0;
  while (!atMaxLevel(out.level) && out.xp >= xpToNext(out.level)) {
    out.xp -= xpToNext(out.level);
    out.level += 1;
    levelsGained += 1;
    const grows = levelUpStat(out.classId, out.level);
    if (grows) out.stats[grows] += 1;
    out.unspent += freePointsAt(out.level);
  }
  if (atMaxLevel(out.level)) out.xp = 0;
  return { ...out, levelsGained };
}

/**
 * A hero taken straight to `level` (1 to MAX_LEVEL), with no XP into it: for trying things at a level (the dev toolbox).
 * Up, each level on the way gives what it always does (applyXp: its class stat, its free points), and what they have
 * placed stays. Down, the same is taken back off. Should they have placed more of their free points than the level
 * they come down to gives, their stats are reset to it instead (heroAtLevel: every free point back to place).
 */
export function toLevel(p: Progress, level: number): Progress {
  const to = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level)));
  const from = heroAtLevel(p.classId, p.level);
  const want = heroAtLevel(p.classId, to);
  const stats = statsFrom((k) => p.stats[k] - from.stats[k] + want.stats[k]);
  const unspent = p.unspent - from.unspent + want.unspent;
  if (unspent < 0 || STAT_KEYS.some((k) => stats[k] < want.stats[k])) return { ...p, level: to, xp: 0, stats: want.stats, unspent: want.unspent };
  return { ...p, level: to, xp: 0, stats, unspent };
}

/**
 * A hero's hit points: 20, 2 a point of Vitality, 3 a level, and what their gear adds to max HP (`extras`). (The old
 * game keeps its own formula in packages/core.)
 */
export function maxHpFor(stats: Stats, level: number, extras?: Extras): number {
  return HP_BASE + HP_PER_VIT * stats.vit + HP_PER_LEVEL * level + Math.floor(extras?.max_hp ?? 0);
}

/** How far through the current level a hero is, 0 to 1. For the XP bar over their head. */
export function xpProgress(level: number, xp: number): number {
  // As high as heroes go: the bar stays full.
  if (atMaxLevel(level)) return 1;
  const need = xpToNext(level);
  if (!(need > 0) || !Number.isFinite(xp)) return 0;
  return Math.max(0, Math.min(1, xp / need));
}

/** Which colour a health bar is: green above half, yellow above a quarter, red below. */
export type HealthBand = "good" | "hurt" | "low";

export function healthBand(fraction: number): HealthBand {
  return fraction > 0.5 ? "good" : fraction > 0.25 ? "hurt" : "low";
}

/** Where an HP or XP bar `width` pixels long ends: whole pixels, never empty while anything is left, never full until it is. */
export function barPixels(fraction: number, width: number): number {
  const f = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  if (f <= 0) return 0;
  if (f >= 1) return width;
  return Math.max(1, Math.min(width - 1, Math.round(f * width)));
}
