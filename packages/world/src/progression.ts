// Character creation rolls and levelling. Uses the stat set and per-class
// tables from packages/core/src/stats.ts so characters grow the way they do
// in the existing game.

import {
  DEFAULT_STATS,
  freePointsAt,
  levelUpStat,
  STARTING_STATS,
  xpForLevel,
  type StatKey,
  type Stats,
} from "@gantt-quest/core";
import type { Rng } from "./rng";
import { CRIT_PER_DEX, POINTS_PER_BONUS } from "./zone/rules";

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

/** What each stat does in this game, in a line. Shown wherever stats are listed. */
export const STAT_BLURB: Record<StatKey, string> = {
  str: "Heavy weapon abilities (Paladins and Wardens): Bash, Cleave, Strike, Sturdy Blow, Disarming Chop, Goading Strike, Throw Pike, Bulwark Strike, Taunt.",
  int_stat: `The spells, songs and heals of Mages, Bards and Warlocks, and persuading islanders. +1 to initiative for every ${POINTS_PER_BONUS} points.`,
  vit: `+${HP_PER_VIT} max HP per point. Also powers Recover, Block, Guard and Stand Strong.`,
  agi: "Defence: how hard you are to hit.",
  dex: `Dagger and bow abilities, and searching caches. Each point adds ${Math.round(CRIT_PER_DEX * 100)}% to the dice of a critical hit, on top of the usual double.`,
  wis: `The spells and heals of Druids and Sages, and every save you make: +1 for every ${POINTS_PER_BONUS} points.`,
};

/**
 * Starting stats for a new character: the class baseline with each stat
 * nudged by -1..+1, so a lucky roll is worth about a level, not three.
 * Re-rolling just calls this again.
 */
export function rollStartingStats(rng: Rng, classId: string): Stats {
  const base = STARTING_STATS[classId] ?? DEFAULT_STATS;
  const out = { ...base };
  for (const key of STAT_KEYS) {
    out[key] = Math.max(2, base[key] + rng.pick([-1, 0, 0, 1]));
  }
  return out;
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

/** A hero's hit points: 20, 2 a point of Vitality and 3 a level. (The old game keeps its own formula in packages/core.) */
export function maxHpFor(stats: Stats, level: number): number {
  return HP_BASE + HP_PER_VIT * stats.vit + HP_PER_LEVEL * level;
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
