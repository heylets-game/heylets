// What an enemy is like beyond its abilities, in a line each for a player to read: what it is weak to, and how it
// mends itself (EnemyDef `weakTo`, `regen`). Read off its catalogue entry, so a new weakness or a new kind of
// regeneration is shown wherever these are, with no line written for that enemy: on its card in a fight
// (ZoneView.tsx) and, where the game has one, in the bestiary.

import { EFFECT_INFO, ELEMENT_NAME, type EnemyDef } from "./content";
import { enemyRegen } from "./zone/enemystats";

export interface EnemyTrait {
  id: string;
  name: string;
  text: string;
}

/** How much more a weakness of `times` hurts, in words: "half again", "twice". */
const howMuch = (times: number) => (times === 1.5 ? "half again as much" : times === 2 ? "twice as much" : `${times} times as much`);

/** `tier`: what its numbers are given at (how much it grows back grows with it, zone/kit.ts enemyRegen); 1 when not said. */
export function enemyTraits(def: Pick<EnemyDef, "weakTo" | "regen" | "hpGrowth">, tier = 1): EnemyTrait[] {
  const traits: EnemyTrait[] = [];
  const weak = Object.entries(def.weakTo ?? {}).filter(([, times]) => (times ?? 1) > 1) as [keyof typeof ELEMENT_NAME, number][];
  // One line for every element it is weak to by the same amount.
  const byAmount = new Map<number, string[]>();
  for (const [element, times] of weak) byAmount.set(times, [...(byAmount.get(times) ?? []), ELEMENT_NAME[element]]);
  for (const [times, names] of byAmount) {
    const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
    traits.push({ id: `weak_${names.join("_")}`, name: `Weak to ${list}`, text: `Takes ${howMuch(times)} from ${list}` });
  }
  if (def.regen) {
    const where = def.regen.where === "water" ? " while it is in water" : "";
    traits.push({ id: "regen", name: def.regen.where === "water" ? "Mends in water" : def.regen.name, text: `Grows back ${enemyRegen(def, tier)} HP at the start of each of its turns${where}, unless it is ${EFFECT_INFO[def.regen.unless].name}` });
  }
  return traits;
}
