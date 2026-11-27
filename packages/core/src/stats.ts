// The six primary stats, what each class starts with, and how a hero levels.
//
// Class ids are the ones stored on character rows. They keep the names they
// were given in the original game (the Harbor shows its own class names: see
// `CLASSES` in packages/world/src/progression.ts).

export type StatKey = "str" | "int_stat" | "vit" | "agi" | "dex" | "wis";

export interface Stats {
  str: number;
  int_stat: number;
  vit: number;
  agi: number;
  dex: number;
  wis: number;
}

// Mid-range stats: the fallback for a class id nobody knows.
export const DEFAULT_STATS: Stats = { str: 5, int_stat: 5, vit: 5, agi: 5, dex: 5, wis: 5 };

// Class starting allocations. Sum = 30 across the first five stats; Wisdom is on top of that.
export const STARTING_STATS: Record<string, Stats> = {
  devops_mage:    { str: 4, int_stat: 9,  vit: 5,  agi: 6, dex: 6, wis: 4 },
  qa_paladin:     { str: 9, int_stat: 4,  vit: 9,  agi: 4, dex: 4, wis: 6 },
  backend_druid:  { str: 6, int_stat: 7,  vit: 6,  agi: 5, dex: 6, wis: 9 },
  frontend_bard:  { str: 4, int_stat: 9,  vit: 5,  agi: 6, dex: 6, wis: 5 },
  staff_sage:     { str: 4, int_stat: 10, vit: 6,  agi: 5, dex: 5, wis: 10 },
  refactor_rogue: { str: 4, int_stat: 7,  vit: 4,  agi: 7, dex: 8, wis: 4 },
  sre_warden:     { str: 9, int_stat: 4,  vit: 10, agi: 4, dex: 3, wis: 5 },
  data_warlock:   { str: 4, int_stat: 10, vit: 5,  agi: 5, dex: 6, wis: 4 },
};

// What each class grows as it levels: a list of stats, as many as the class likes, in order. Every level past 1
// gives +1 to one of them, going round the list: level 2 the first, level 3 the second, and so on, back to the
// first after the last (levelUpStat). A stat named twice comes round twice as often.
export const LEVELUP_AUTO_ALLOC: Record<string, StatKey[]> = {
  devops_mage:    ["int_stat", "dex"],
  qa_paladin:     ["str", "vit", "wis"],
  backend_druid:  ["wis", "vit"],
  frontend_bard:  ["int_stat", "agi"],
  staff_sage:     ["int_stat", "wis"],
  refactor_rogue: ["dex", "agi"],
  sre_warden:     ["vit", "str"],
  data_warlock:   ["int_stat", "agi"],
};

// Free points awarded on a level that gives them (in addition to the auto-allocation above): every
// FREE_POINTS_EVERY levels, so on the even ones (freePointsAt).
export const FREE_POINTS_PER_LEVEL = 1;
export const FREE_POINTS_EVERY = 2;

// Free points a new hero places as they are made, on top of their class's starting stats. There is no rolling.
export const CREATION_FREE_POINTS = 2;

/** The free points a hero gets on reaching `level`: FREE_POINTS_PER_LEVEL on every FREE_POINTS_EVERY-th level (2, 4, 6…), none on the rest. */
export function freePointsAt(level: number): number {
  return level >= 2 && Math.floor(level) % FREE_POINTS_EVERY === 0 ? FREE_POINTS_PER_LEVEL : 0;
}

/** The stat a hero of `classId` gets +1 to on reaching `level` (2 or more), going round LEVELUP_AUTO_ALLOC; none for level 1 or a class that grows nothing. */
export function levelUpStat(classId: string, level: number): StatKey | undefined {
  const grows = LEVELUP_AUTO_ALLOC[classId] ?? [];
  if (grows.length === 0 || level < 2) return undefined;
  return grows[(Math.floor(level) - 2) % grows.length];
}

// XP threshold to reach a given level. Curve is gentle early, steeper later.
export function xpForLevel(level: number): number {
  if (level <= 1) return 0;
  return Math.floor(100 * Math.pow(level - 1, 1.8));
}
