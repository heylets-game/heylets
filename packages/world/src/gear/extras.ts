// The numbers a piece of gear adds besides stats (Defence, to hit, saves...): what they are called, how they add up,
// and the type bonus a piece has, the same on every piece of its kind and rarity.

import { type Rarity, rarityIndex } from "./rarity";
import { tidy } from "./round";

/**
 * Numbers a piece's type bonus can add to besides the six stats: each one of the numbers the stats add to in a fight,
 * directly. What everything a hero wears adds to them, all told, is their `extras` (HeroSheet, Unit).
 */
export const GEAR_EXTRAS = ["defence", "to_hit", "saves", "healing", "max_hp", "initiative", "crit", "save_dc", "throw_range", "shove"] as const;

export type GearExtra = (typeof GEAR_EXTRAS)[number];

/** What a piece's type bonus (or all a hero wears) adds to each of GEAR_EXTRAS. */
export type Extras = Partial<Record<GearExtra, number>>;

/** How each reads on a piece, after its number ("+2 Defence"). */
export const EXTRA_LABEL: Record<GearExtra, string> = {
  defence: "Defence",
  to_hit: "to hit",
  saves: "to saves",
  healing: "healing",
  max_hp: "max HP",
  initiative: "Initiative",
  crit: "critical hit multiplier",
  save_dc: "to the saves your abilities ask for",
  throw_range: "throw range",
  shove: "Shove distance",
};

/** One as it reads on a piece: "+2 Defence", "+0.1 critical hit multiplier". */
export const extraText = (extra: GearExtra, n: number): string => `${n < 0 ? "-" : "+"}${Math.abs(n)} ${EXTRA_LABEL[extra]}`;

/** Added up over everything worn, with no cap on any of them. */
export function sumExtras(...all: (Extras | undefined)[]): Extras {
  const out: Extras = {};
  for (const one of all) for (const k of GEAR_EXTRAS) if (one?.[k]) out[k] = tidy((out[k] ?? 0) + one[k]!);
  return out;
}

/**
 * A piece's type bonus as its profile sets it: for each number, either one amount at every rarity, or one for each
 * rarity in turn (common, uncommon, rare, epic, legendary).
 */
export type TypeBonus = Partial<Record<GearExtra, number | readonly [number, number, number, number, number]>>;

/** What a type bonus comes to on a piece of `rarity`: only the numbers it adds to. */
export function typeBonusAt(bonus: TypeBonus | undefined, rarity: Rarity): Extras {
  const out: Extras = {};
  for (const [k, v] of Object.entries(bonus ?? {}) as [GearExtra, number | readonly number[]][]) {
    const n = typeof v === "number" ? v : v[rarityIndex(rarity)];
    if (n) out[k] = n;
  }
  return out;
}

