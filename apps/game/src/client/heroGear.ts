// The hero this player is, and what they wear, for anything that works out what a piece of gear would do for them
// (an item's card, held Alt over: ItemDetail). Set once at the top (App), from `me`, so every card in every window
// reads it without being handed it; a card about another hero's gear (a crewmate's pack) is told so and shows none.

import { createContext, useContext } from "react";
import { mealBonus, parseAbilityLoadout, parsePassiveLoadout, unlockLevelOf, type HeroBasis } from "@heylets/world";
import type { Me } from "./api";
import { toOwned, type OwnedItem } from "./items";

export interface HeroGear {
  basis: HeroBasis;
  /** What they wear now. */
  worn: OwnedItem[];
}

export const HeroGearContext = createContext<HeroGear | null>(null);

/** The hero this player is, and what they wear: null with no hero. Today's meal as it is now. */
export function heroGearOf(me: Me): HeroGear | null {
  const c = me.character;
  if (!c) return null;
  return {
    basis: {
      classId: c.class_id,
      base: { str: c.str, int: c.int, vit: c.vit, agi: c.agi, dex: c.dex, wis: c.wis },
      meal: mealBonus(c, Date.now()),
      level: c.level,
      opened: unlockLevelOf(c.level, !!c.dev_unlock_all),
      abilityLoadout: parseAbilityLoadout(c.ability_loadout),
      passiveLoadout: parsePassiveLoadout(c.passive_loadout),
    },
    worn: me.inventory.map(toOwned).filter((i) => i.equipped),
  };
}

/** The hero this player is, and what they wear (HeroGearContext). */
export const useHeroGear = (): HeroGear | null => useContext(HeroGearContext);
