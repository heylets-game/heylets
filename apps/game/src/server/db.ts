// D1 access for the game. D1 is the system of record for players,
// characters, inventory, crews and huts.
//
// The code is in db/, a module to each of those; this file only passes on
// what they export, so an import from "./db" works from anywhere. A new
// function goes in the module it belongs with and is named in that module's
// line here. The modules in db/ import from each other directly, never from
// this file.

export { getItem, insertItem, paidItemStatement, rowToItem, statsOf, type CharacterRow, type Env, type InventoryRow, type Player } from "./db/rows";
export {
  classAppearance,
  cleanHeroName,
  confirmCharacter,
  retireHero,
  RETIRE_IN_TOWN,
  dressInGarb,
  ensureLook,
  fillAbilitySlots,
  getCharacter,
  islandTierStatements,
  renameCharacter,
  saveAppearance,
  saveDraft,
  setAbilitySlot,
  setPassiveSlot,
  spendPoint,
} from "./db/characters";
export { CELLS_SQL, carriedSql, carryState, equipItem, getInventory, packHasRoomSql, setGearHidden, storeItem, unequipItem } from "./db/inventory";
export { buyShopItem, getShop, sellItem, sellMaterial, type ShopView } from "./db/stall";
export { heroInitFor, publicHero } from "./db/heroes";
export { rerollOldGear } from "./db/reroll";
export { orderAtPub } from "./db/pub";
export { crewShipState, mendShip, shipOf, wearShip, wearStatements } from "./db/ships";
export { grantStatements, type Granted, type HeroGrant } from "./db/rewards";
export { createCrew, crewFor, getCrew, harborBoard, joinCrew, leaveCrew, refreshHarbor, worldsOfAccount, type AccountWorld, type Crew } from "./db/crews";
export { buyPlot, fillBin, hasShack, homeOf, plotOf } from "./db/plots";
export { blueprintStatement, furnishingStatement, getHut, homeCrewOf, hutHeaders, hutRoomOf, refreshHut, resourceStatements } from "./db/huts";
export { containerUsed, stashMaterial, stowGear, unstowGear } from "./db/containers";
export { atHome, atHomeWithParty, buyFurniture, craftFurnishing, goldRefusal, orNothing, paidFurnishingStatement, payStatements, sellFromParty, sellFromPartyStatements, sellFurniture, sharesHeldSql, spendStatements, takeSharesStatements, upgradeHut } from "./db/spending";
