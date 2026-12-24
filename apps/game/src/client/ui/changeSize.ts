// How big a change to a number is, for showing it: more arrows and a stronger colour the bigger it is beside what it
// was (ui/ChangeMark.tsx). Used by the item card's comparison, and by anything else that shows one number becoming another.

/** What a number is counted in, as FigureChange (@heylets/world) has it. */
export type ChangeUnit = "" | "%" | "×" | " hexes";

/** A change of this share of what it was gets two arrows; of the larger, three. */
export const BIG_CHANGE = 0.3;
export const HUGE_CHANGE = 0.75;

/**
 * The least a change is measured against, by unit. A number that was nothing, or next to it, would otherwise make any
 * change at all a huge one: +1 to a stat the worn piece does not have is a small gain, +3 a big one.
 */
export const LEAST_BASE: Record<ChangeUnit, number> = { "": 4, "%": 20, "×": 1, " hexes": 2 };

export interface ChangeSize {
  /** Whether it is better or worse for whoever has it, whichever way the number went. */
  tone: "good" | "bad" | "same";
  /** Which way the number itself went. */
  way: "up" | "down" | "none";
  arrows: 0 | 1 | 2 | 3;
  /** 0 (hardly any) to 1 (HUGE_CHANGE or more): how strong its colour is. */
  strength: number;
}

export function changeSize(from: number, to: number, { unit = "", higherIsBetter = true }: { unit?: ChangeUnit; higherIsBetter?: boolean } = {}): ChangeSize {
  if (from === to) return { tone: "same", way: "none", arrows: 0, strength: 0 };
  const up = to > from;
  // (Rounded, so a share that is a threshold exactly is not a hair under it: 0.1 + 0.2.)
  const share = Math.round((Math.abs(to - from) / Math.max(Math.abs(from), LEAST_BASE[unit])) * 1e6) / 1e6;
  return {
    tone: up === higherIsBetter ? "good" : "bad",
    way: up ? "up" : "down",
    arrows: share >= HUGE_CHANGE ? 3 : share >= BIG_CHANGE ? 2 : 1,
    strength: Math.min(1, share / HUGE_CHANGE),
  };
}
