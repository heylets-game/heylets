// Rarities: the five of them, their colours and names, and the odds of rolling each.
//
// Gear's lowest layer. The order of the gear rules, each file using only those above it:
//   rarity, round, extras, tuning, traits, profile, roll, item, outfit, passives, weapons, bases, garb, refs, make,
//   wear, compare, shop, smithy, reroll (apps/game/README.md says what each does).

import type { Rng } from "../rng";

export const RARITIES = ["common", "uncommon", "rare", "epic", "legendary"] as const;

export type Rarity = (typeof RARITIES)[number];

/** Same colours as the original game. */
export const RARITY_COLOR: Record<Rarity, string> = {
  common: "#8a8f98",
  uncommon: "#16a34a",
  rare: "#3b82f6",
  epic: "#a855f7",
  legendary: "#f59e0b",
};

export const rarityIndex = (r: Rarity) => RARITIES.indexOf(r);

/**
 * Runs of consecutive rarities that share a value, so a list per rarity can show "Common–Rare" once instead of three
 * identical lines. `key` says when two values are the same. `toEnd` is set on a run of two or more that reaches the last
 * entry given ("Rare+"); a lone last entry is not one.
 */
export function groupRarities<T>(entries: readonly (readonly [Rarity, T])[], key: (value: T) => string): { from: Rarity; to: Rarity; value: T; toEnd: boolean }[] {
  const runs: { from: Rarity; to: Rarity; value: T; toEnd: boolean; k: string; n: number }[] = [];
  for (const [rarity, value] of entries) {
    const k = key(value);
    const last = runs[runs.length - 1];
    if (last && last.k === k) { last.to = rarity; last.n++; } else runs.push({ from: rarity, to: rarity, value, toEnd: false, k, n: 1 });
  }
  const end = runs[runs.length - 1];
  if (end && end.n > 1) end.toEnd = true;
  return runs.map(({ from, to, value, toEnd }) => ({ from, to, value, toEnd }));
}

/** Word put in front of a base name for each rarity: "Fine Anchor Mace". */
export const RARITY_PREFIX: Record<Rarity, string> = { common: "", uncommon: "Sturdy ", rare: "Fine ", epic: "Masterwork ", legendary: "Mythic " };

/**
 * Where each rarity above common begins on a roll of 0..1, rarest first (rollRarity): at `from` less `quality` times
 * `shift`, so a better quality moves every threshold down and the rarer tiers come likelier.
 */
const RARITY_ROLL: readonly { rarity: Rarity; from: number; shift: number }[] = [
  { rarity: "legendary", from: 0.985, shift: 0.06 },
  { rarity: "epic", from: 0.93, shift: 0.15 },
  { rarity: "rare", from: 0.75, shift: 0.25 },
  { rarity: "uncommon", from: 0.45, shift: 0.25 },
];

/** `quality` 0..1 shifts the odds toward the rarer tiers. */
export function rollRarity(rng: Rng, quality: number): Rarity {
  const r = rng.next();
  return RARITY_ROLL.find((t) => r > t.from - quality * t.shift)?.rarity ?? "common";
}

/**
 * The chance of each rarity (0..1, adding to 1) from rollRarity at this quality, from the same thresholds. With `cap`,
 * the share of every rarer rarity goes to it, as when a roll is held to the rarest a shop sells.
 */
export function rarityOdds(quality: number, cap?: Rarity): Record<Rarity, number> {
  const odds = Object.fromEntries(RARITIES.map((r) => [r, 0])) as Record<Rarity, number>;
  let above = 1;
  for (const t of RARITY_ROLL) {
    const at = t.from - quality * t.shift;
    odds[t.rarity] = above - at;
    above = at;
  }
  odds.common = above;
  if (cap) for (const r of RARITIES) if (rarityIndex(r) > rarityIndex(cap)) {
    odds[cap] += odds[r];
    odds[r] = 0;
  }
  return odds;
}
