// A hero as a fighter: what a fight on the tiles needs to know about them
// (zone/zone.ts builds its heroes from a HeroSheet).

import type { Stats } from "@heylets/core";
import { isLanternHelm } from "./gear/garb";
import { loadoutOf, traitsOf } from "./gear/wear";
import { outfitOf, wornOf, type Outfit, type WornPiece } from "./gear/outfit";
import { type GearPassive } from "./gear/passives";
import { type ItemDef } from "./gear/item";
import type { Extras } from "./gear/extras";
import type { Traits } from "./gear/traits";

/** The parts of a hero that decide how they fight. */
export interface HeroSheet {
  id: string;
  name: string;
  classId: string;
  level: number;
  /** Base stats, without gear. */
  base: Stats;
  /** Sum of equipped gear bonuses. */
  bonus: Partial<Stats>;
  weapon: string;
  /** What the hero is visibly wearing, for drawing them. */
  outfit?: Outfit;
  /** Every piece they wear, shown or hidden, with its tier, stats and trait: for the combat metrics. */
  worn?: WornPiece[];
  /** A lantern helm on the head, shown or hidden (isLanternHelm): it lights the dark round them in the caves. */
  lantern?: boolean;
  /** Traits from what the hero wears, shown or hidden, each with its strength (gear/wear.ts traitsOf). Absent when there are none. */
  traits?: Traits;
  /** What the hero's gear's type bonuses add to besides their stats (gear/wear.ts loadoutOf), shown or hidden. Absent when nothing. */
  extras?: Extras;
  /** What the pieces they hold do by being held (gear/passives.ts GEAR_PASSIVES: a shield's less damage taken). Absent when none. */
  passives?: GearPassive[];
  /** The class abilities chosen for the hero's slots (classabilities.ts). Fought with on top of the weapon's. They are changed only in the Harbor. */
  abilityLoadout?: (string | null)[];
  /** The class passive picked for each of the hero's passive slots (classpassives.ts), null where none is picked yet. Changed only in the Harbor. */
  passiveLoadout?: (string | null)[];
  /** Dev toolbox: every class ability and passive open to them, whatever their level (classabilities.ts unlockLevelOf). Only a development deployment sets it. */
  unlockAll?: boolean;
  /** The pub meal (PUB_MENU id) the hero ate today, if they did. Its stat points are already in `bonus`. */
  fed?: string;
}

/** What the server knows about a character wherever they turn up: the Harbor, a hut, the pub or a map. */
export interface HeroInit extends HeroSheet {
  xp: number;
  unspent: number;
}

/** What equipped items contribute to a hero. With no weapon in hand the hero is unarmed (`weapon` is ""), and fights with bare hands. */
export function gearSheet(classId: string, worn: ItemDef[]): Pick<HeroSheet, "bonus" | "weapon" | "outfit" | "worn" | "lantern" | "traits" | "extras" | "passives"> {
  const loadout = loadoutOf(worn);
  // The hat as worn, hidden or not: a hidden lantern helm is not drawn, but still lights the way.
  const hat = worn.find((i) => i.slot === "helmet");
  const traits = traitsOf(worn);
  return {
    bonus: loadout.bonus,
    weapon: loadout.weapon ?? "",
    outfit: outfitOf(worn),
    worn: wornOf(worn),
    // A Miner's Lamp lights the way as a lantern helm does.
    ...((hat && isLanternHelm(classId, hat)) || traits.lamp ? { lantern: true } : {}),
    ...(Object.keys(traits).length > 0 ? { traits } : {}),
    ...(Object.keys(loadout.extras).length > 0 ? { extras: loadout.extras } : {}),
    ...(loadout.passives.length > 0 ? { passives: loadout.passives } : {}),
  };
}
