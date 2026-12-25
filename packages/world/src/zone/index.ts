// Zones: maps a party walks freely and fights on, turn by turn, on the
// tiles themselves. What the server and the client need is named here;
// the rest (the small moves in engine.ts, the enemy's reasoning in ai.ts)
// stays inside.

export * from "./types";
export { TALLY_VERSION, tallyStep, type AbilityTally, type CrewMember, type FightRecord, type FightRow, type FightTally, type TurnBegun, type UnitTally } from "./metrics";
export type { Unless, Drain } from "./unless";
export { stopped } from "./unless";
export { createZone, ensureEnemyAbilities, ensureMouth, loadZone, stepZone, zoneView, zoneAwaiting, zoneUntimed, zoneHero, standInHero, growGroups, MAX_PARTY, MAP_FULL } from "./zone";
export { ZONE_GRIDS, ALERT_RANGE, DEFAULT_ZONE_OPTIONS, MAX_MAP_TIER, BIOME_LEADS, zoneOptions, generateZone, groupKinds, type ZonePlan } from "./gen";
export {
  FREE_WALK, MAX_ELEV, HEX_ROOM,
  zoneReach, pathIn, sees, sameHex, directionToward, elevOf, inFight, flies, hovers, traitOf, extraOf, unitAt, unitsAt, roomAt, heldAgainst, unitById, isDead, lineFrom, lineThrough, stepCost, blockerAt, seesFor, wallAt, ladderBetween, strikes, inArmsReach, pitAt, solid as zoneSolid,
  blast as zoneBlast, big, bulk, span, spanAt, covers, noWayThere, fetterBars, roomFor, nearOf, gap, gapTo, meet, reaches, SPAN3, leanWithin, nearestHexes, type Lean, type Reached, type Course, type Pit,
} from "./geometry";
export { PROPS, PROP_KINDS, propOf, type PropKind, type PropDef } from "./props";
export { SITES, SITE_IDS, FACTIONS, siteInside, siteOpen, siteFor, placeName, SITE_GROUNDS, LOOKOUT_INSIDE, LAIR_INSIDE, backdropOf, factionsOf, bandOf, bandKinds, slotPick, type RoamerLead, type SiteId, type SiteGround, type SiteDef, type Backdrop, type PieceKind, type FactionId } from "./sites";
export { LAY_GRIDS, layZone } from "./lay";
export { abilityStats, countOf, pooled, hitLeaves, leavesOn, saveLeaves, savesAgainst, saveOrFor, summonHp, throwableFor, type ThrownAs, damageRange, defaultScales, growthOf, grown, healAmount, healRangeFor, scalesOf, sourceOf, tacticFor, targetEffectFor, type AbilityScale, type ScaleBy, type ScaleSource, type ScaledNumber, type TacticNumber } from "./abilityscale";
export { TACTICS, tacticOf, COMMON_ACTIONS, commonCost, commonCostFor, helpOf, shoveOf, jumpRange, blinkRange, FLEE_RANGE, THROWABLES, STARTING_ITEMS, THROWABLE_KINDS, LIGHT_RADIUS, TORCH_HELD_ROUNDS, TORCH_GROUND_ROUNDS, EXPLORE_ROUND_MS, TORCH_ROUND_MS, SHIELD_SET_ASIDE, smuggledKind, smuggledItem, CONTRABAND_PRICE, SEA_TURTLE, DROWNED_GUNNER, DROWNED_CUTLASS, SUMMONS, SUMMON_CALLS, DROWNING, breathDc, DROWNING_CURSE, BLACK_SPOT, RED_SKY, UNHOLY_WATERS, AQUEOUS, CORAL_ARMOR, SPLASH, SHANTY, AURAS, GUIDING_LIGHT, CONSTELLATION, CHART, NORTH_STAR, AGAINST_WAVES, ENDURE, OVERWHELM, STONE_WALL, weatherRule, type WeatherRule, BULWARK, TAUNT, cleanItems, THROW_RANGE, throwRange, throwReach, JUMP_RANGE, JUMP_UP, JUMP_DOWN, AP_TURN, SUMMON_AP_TURN, AP_MAX, ACTION_AP, BONUS_AP, ITEM_AP, POTION_PCT, POTION_DRINK_PCT, ENEMY_KIT, ENEMY_BURST, mindOf, DEFAULT_MIND, type Mind, GROUP_EXTRAS, STROLL_STEP_MS, type Tactic, type SummonDef, type SummonCall, type Shape, type ThrowableDef } from "./kit";
export { CONDITION_INFO, conditionText } from "./conditiontext";
export { abilityStrikes, enemyStrikes, retortDamage, unitStrikes, unitStrike, enemyDefence, enemyMove, ENEMY_MOVE_AP, enemyHp, enemyRegen, hpScale, enemyTierOf, enemyXpShare, unitTier, ENEMY_TIER_GROWTH, MIN_ENEMY_TIER, ENEMY_EDGE, type EnemyStrike } from "./enemystats";
export { heroMove, heroDefence, WEAK_SHARE, STAT_EDGES, statEdge, statEdgePct, type StatEdge, landing, gotThrough, rollLanded, fixedRoll, HERO_ROLLS, rangeFor, rangeText, rangeAverage, hitChance, rollShown, swingsOf, scaled, TIER_GROWTH, type RollRange, type Swing } from "./rules";
export { SPURS, UNTIMED } from "./conditions";
export { attackContext, defenceOf, has as hasCondition, shieldOf, unseen, usesLeft, type AttackContext } from "./unitstate";
export { FIGHTS_ONLY, abilityArea, besideSpot, heroLeapLanding, carrySpot, checkAbility, checkCommon, checkDrink, checkLight, itemsHeld, checkThrow, isBlink, type Aim } from "./aim";
export { abilityChecks, damageRoll, healRoll, crateBlow, previewAttack } from "./combat";
export { goldPrice, courseFor, moveLeft, walkAp, apForMove, payMove, leavesReach, slipsAway, strikesAsLeaving, shiftInto, shoveDest, shoveStep, edgeDc, EDGE_DC, type Shift } from "./movement";
export { chartOf, constellationHexes, constellationLinks, courseMarks, litFoes } from "./stars";
export { GROUND } from "./kit";
export { SURFACE_INFO, groundBonusText, groundQuiet } from "./surfaces";
export { HARMFUL as HARMFUL_SURFACES } from "./aim";
export { WEATHER_INFO } from "./weather";
export { clusterHexes } from "./aim";
export { summonsOf } from "./aim";
export { summonSpots } from "./aim";
export { formOf, isForm } from "./forms";
export { drowningStacks } from "./drowning";
export { SHANTIES, isShanty, joinable, shantyOf, shantyRadius, songsOn, type Song } from "./song";
export { carriesLantern, isDark, litHexes, inDark, seenByHeroes, lightSources, hiddenEnemies } from "./light";
export { MAX_CATCHUP_ROUNDS, nextTick } from "./clock";
export { CHEST_PAY, PARTY_SPOILS_PER_HERO, SPOILS_ID, bountyPay, checkOpen, checkLoot, lootGroup, lootIn, partyPortions, sharedLoot, unopened, unlooted, zoneCleared } from "./loot";
export { ENEMY_FAMILY, FAMILY_LOOT, BOSS_LOOT, rollBody, rollChest, rollSpoils, type Family } from "./spoils";
export { ENEMY_DEV_MAX_TIER, KIT_MAX_LEVEL } from "./zone";
export { packUsedBy, zoneActionFrom } from "./actions";
export { FALLEN_INIT, watchedHexes } from "./fighting";
export { HAUL_XP, troubleBand } from "./sea";
export { onlyWalked } from "./strolls";
export { FORCE_DC, NOISE_RANGE, checkUnlock, doorAt, tilesShown } from "./doors";
export { GLOWCAP_LIGHT, GLOWCAP_MUSHROOMS, checkForage } from "./forage";
export { CRATE_HP, CRATE_PAY, crateAt, crateById, crateHp, isCrateId } from "./crates";
export { ENEMY_ABILITIES, type EnemyAbilityDef } from "./enemyabilities";
export { dashes, effectOf, leapsAt, spreadOf, type AbilitySpec, type Effect, type Landing, type Reach } from "./spec";
export { TURN_STEPS, type Turn, type TurnStep } from "./ai";
export { checkStrike, strikeAim, strikeHexes, type StrikeAim } from "./strikes";
export { BEHAVIOURS, behaviourOf, type Behaviour, type Look, type Use } from "./behaviours";
export { BELL_AP, BELL_CHANCE, BELL_RUSH, liveBell } from "./bell";
export { DELVE_GRID, DELVE_CRATES, generateDelve } from "./delve";
export { ZONE_MODS, ZONE_MOD_IDS, PERIL_IDS, BOON_IDS, MAX_MODS, MAX_BOONS, cleanMods, modsOf, modOf, modToken, modEffect, modName, modSide, modRanks, rollMod, type ZoneMod, type ZoneModId, type ZoneModDef, type ModSum } from "./mods";
export { shownOf, applyEvent, shownDiff, eventsSent, type Shown } from "./shown";
