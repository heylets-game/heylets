// Which rig each kind of figure gets (rigFor), and the sets of kinds that share a property.

import * as THREE from "three";
import { type Outfit } from "@heylets/world";
import type { Look } from "../looks";
import { anchorsForKind } from "../fx/anchors";
import { bear, wolf, wolverine } from "./beasts";
import { dummy } from "./dummy";
import { bat, seagull } from "./flyers";
import { ghost } from "./ghost";
import { golem, ogre, seaImp, troll } from "./giants";
import { huntsman } from "./huntsman";
import { kraken, krakenArm } from "./kraken";
import { person } from "./person";
import { Rig } from "./rig";
import { seaMonster, seaSnake, seaTurtle, squid } from "./sea";
import { shambler } from "./shambler";
import { slime } from "./slime";
import { spider } from "./spider";
import { tarantula } from "./tarantula";
import { skeleton } from "./undead";
import { graveHulk } from "./graveHulk";
import { specter } from "./specter";
import { waterElemental } from "./waterElemental";

export function rigFor(kind: string, top: THREE.Group, look: Look, outfit: Outfit | undefined, asleep: boolean): Rig {
  const rig = rigBody(kind, top, look, outfit, asleep);
  // Every creature declares where effects go on it (CREATURE_ANCHORS); a hero in an outfit is a person.
  rig.anchors = outfit ? anchorsForKind("") : anchorsForKind(kind);
  return rig;
}
function rigBody(kind: string, top: THREE.Group, look: Look, outfit: Outfit | undefined, asleep: boolean): Rig {
  if (outfit) return person(top, look, outfit, asleep);
  switch (kind) {
    case "wolf":
      return wolf(top);
    case "pack_leader":
      return wolf(top, "#4a4f5c", "#2c3039", "#ff4d4d", undefined, true);
    case "bear":
      return bear(top);
    case "giant_wolverine":
      return wolverine(top);
    case "great_bear":
      return bear(top, "#4a3426", "#2a1d15", "#8a7a6a", "#ff4d4d", "#3b291d");
    case "dummy":
      return dummy(top);
    case "squid":
      return squid(top);
    case "kraken":
      return kraken(top);
    case "sea_monster":
      return seaMonster(top);
    case "kraken_arm":
      return krakenArm(top);
    case "shade":
      return ghost(top);
    case "haunt":
      return ghost(top, "#c7b8f0", "#8b74c9", "#2a1838", { crown: "#c9a24a", gem: "#ff4d4d", glare: "#ff4d4d", mantle: "#4b3778", shackles: "#4a4658" });
    case "bat":
      return bat(top);
    case "skeleton":
      return skeleton(top);
    case "grave_hulk":
      return graveHulk(top);
    case "specter":
      return specter(top);
    case "skeleton_archer":
      return skeleton(top, undefined, true);
    case "slime":
      return slime(top);
    case "ogre":
      return ogre(top);
    case "troll":
      return troll(top);
    case "shambler":
      return shambler(top);
    case "guardian":
      return golem(top);
    case "sea_turtle":
      return seaTurtle(top);
    case "sea_snake":
      return seaSnake(top);
    case "seagull":
      return seagull(top);
    case "water_elemental":
      return waterElemental(top, look);
    case "spider":
      // Silk-white, dusky at the joints, a web in grey thread over its back; its eyes the green of its venom.
      return spider(top, "#dad5c9", "#8b8591", "#f3f0e7", "#a29dac", "#86e85a", "weaver");
    case "broodmother":
      return spider(top, "#2b1d3a", "#140d1f", "#3d2857", "#e23a30", "#ff3b3b", "brood");
    case "sea_imp":
      return seaImp(top);
    case "huntsman_spider":
      return huntsman(top);
    case "spitting_spider":
      // Pale tan and spotted dark, a swollen domed head-and-chest over short banded legs, its eyes a venomous yellow-green.
      return spider(top, "#c2ac80", "#3b2d1c", "#d8c79c", "#4a3724", "#d8ff5a", "spitting");
    case "giant_tarantula":
      return tarantula(top);
    case "orbweaver":
      // Deep violet-blue with a glossy lighter orb of an abdomen, runes of pale violet light on it, glowing violet eyes and knees.
      return spider(top, "#241a52", "#0e0a26", "#4a3a9a", "#d8c8ff", "#b48aff", "orbweaver");
    case "spiderling":
      return spider(top, "#1b1b1f", "#0b0b0d", "#232328", "#1b1b1f", "#c8463a", "hatchling");
    case "scarred_wolf":
      // Greyer and darker than a Dire Wolf, its coat matted, scarred pale across flank and snout, one ear torn.
      return wolf(top, "#6d6a66", "#3d3a38", "#e8b33a", undefined, false, { matted: true, scars: "#c9b8a4", tornEar: true });
    case "frost_wolf":
      return wolf(top, "#eaf2f8", "#a9c6dc", "#a8e4ff");
    case "ember_hound":
      return wolf(top, "#34302f", "#1c1a1b", "#ff9a2e", "#ff7a1e");
    case "snow_bear":
      return bear(top, "#eef3f6", "#c9d5de", "#dbe4ea", "#1d2230", undefined, "#2b2f3a");
    case "wraith":
      return ghost(top, "#e4f6ff", "#8fc9e8", "#16384f", { rime: "#7ff1ff" });
    case "drowned_cutlass":
      return skeleton(top, "cutlass");
    case "drowned_gunner":
      return skeleton(top, "pistol");
  }
  return person(top, look, undefined, asleep);
}
/** What is slung too low to show much from the side: in a portrait it is tipped toward the viewer, to show its back. */
export const SEEN_FROM_ABOVE = new Set(["spider", "huntsman_spider", "spitting_spider", "giant_tarantula", "orbweaver", "broodmother", "spiderling"]);
/** The animals that stand side-on in a portrait, as they did in their sprites. */
export const FOUR_LEGGED = new Set(["wolf", "scarred_wolf", "pack_leader", "bear", "giant_wolverine", "great_bear", "frost_wolf", "ember_hound", "snow_bear"]);
