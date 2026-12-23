// Class abilities: each class has a pool of abilities only it can use, and a
// hero carries ABILITY_SLOTS of them into a fight, chosen from the pool. They
// come on top of what the weapon in hand gives (content.ts `abilitiesFor`).
// Pools are data: an entry names an ability in ABILITIES (which must also have
// a TACTICS entry in zone/kit.ts, and a test checks that) and the level it
// opens at. Loadouts are changed in the Harbor, never mid-adventure (the
// server checks; see apps/game db.ts `setAbilitySlot`).

import { ABILITIES } from "./content";
import { MAX_LEVEL } from "./progression";

/** How many class abilities a hero carries at once. */
export const ABILITY_SLOTS = 3;

export interface PoolEntry {
  /** An id in ABILITIES. */
  id: string;
  /** The hero level it opens at. Each class starts with three, then opens one every three levels from 2 (2, 5, 8 … 20). */
  level: number;
}

export type AbilityPools = Record<string, PoolEntry[]>;

/** What each class can choose from, by class id, in the order they open. Classes with no entries have no class abilities yet. */
export const ABILITY_POOLS: AbilityPools = {
  paladin: [
    { id: "beacon_aura", level: 1 },
    { id: "branding_strike", level: 1 },
    { id: "lead_the_charge", level: 1 },
    { id: "blinding_light", level: 2 },
    { id: "healing_aura", level: 5 },
    { id: "stoke_the_fire", level: 8 },
    { id: "bolster", level: 11 },
    { id: "show_the_way", level: 14 },
    { id: "might_aura", level: 17 },
    { id: "lighthouse_beam", level: 20 },
  ],
  mage: [
    { id: "soothing_rain", level: 1 },
    { id: "chain_lightning", level: 1 },
    { id: "whirlwind", level: 1 },
    { id: "ice_armor", level: 2 },
    { id: "trade_winds", level: 5 },
    { id: "snowstorm", level: 8 },
    { id: "tidal_wave", level: 11 },
    { id: "sleet", level: 14 },
    { id: "roar_of_thunder", level: 17 },
    { id: "hurricane", level: 20 },
  ],
  rogue: [
    { id: "smugglers_route", level: 1 },
    { id: "sneak", level: 1 },
    { id: "pickpocket", level: 1 },
    { id: "contraband_poison", level: 2 },
    { id: "tactical_retreat", level: 5 },
    { id: "contraband_healing", level: 8 },
    { id: "bait_and_switch", level: 11 },
    { id: "contraband_firebomb", level: 14 },
    { id: "throwing_knife", level: 17 },
    { id: "smoke_bomb", level: 20 },
  ],
  druid: [
    { id: "coral_field", level: 1 },
    { id: "aqueous_regeneration", level: 1 },
    { id: "summon_sea_turtle", level: 1 },
    { id: "revitalizing_splash", level: 2 },
    { id: "summon_sea_snake", level: 5 },
    { id: "coral_armor", level: 8 },
    { id: "summon_seagulls", level: 11 },
    { id: "deluge", level: 14 },
    { id: "sea_anemone", level: 17 },
    { id: "water_elemental_form", level: 20 },
  ],
  bard: [
    { id: "lively_shanty", level: 1 },
    { id: "chorus", level: 1 },
    { id: "tomfoolery", level: 1 },
    { id: "revitalizing_shanty", level: 2 },
    { id: "go_for_it", level: 5 },
    { id: "lead_by_example", level: 8 },
    { id: "windgod_shanty", level: 11 },
    { id: "imbue_vigor", level: 14 },
    { id: "dour_shanty", level: 17 },
    { id: "wave_of_mutilation", level: 20 },
  ],
  sage: [
    { id: "falling_star", level: 1 },
    { id: "north_star", level: 1 },
    { id: "new_moon", level: 1 },
    { id: "star_cluster", level: 2 },
    { id: "great_comet", level: 5 },
    { id: "chart_a_course", level: 8 },
    { id: "motes_of_light", level: 11 },
    { id: "destiny", level: 14 },
    { id: "constellation", level: 17 },
    { id: "meteor_shower", level: 20 },
  ],
  warden: [
    { id: "endure", level: 1 },
    { id: "overwhelm", level: 1 },
    { id: "stone_wall", level: 1 },
    { id: "taunt", level: 2 },
    { id: "bulwark_strike", level: 5 },
    { id: "low_tide", level: 8 },
    { id: "depth_charge", level: 11 },
    { id: "momentum", level: 14 },
    { id: "stay_back", level: 17 },
    { id: "deflect", level: 20 },
  ],
  warlock: [
    { id: "curse_of_drowning", level: 1 },
    { id: "summon_sunken_sailors", level: 1 },
    { id: "mano_wars_sting", level: 1 },
    { id: "unholy_waters", level: 2 },
    { id: "the_black_spot", level: 5 },
    { id: "red_sky_at_morning", level: 8 },
    { id: "sirens_call", level: 11 },
    { id: "curse_of_restlessness", level: 14 },
    { id: "dashed_upon_the_rocks", level: 17 },
    { id: "summon_sea_monster", level: 20 },
  ],
};

/**
 * The level a hero's class abilities and passives open as: their own, or as if at MAX_LEVEL, every one open, when
 * `unlockAll` (the dev toolbox's switch for that hero, which only a development deployment sets: HeroSheet.unlockAll).
 * Everything that asks what a hero has opened passes its level through here.
 */
export const unlockLevelOf = (level: number, unlockAll?: boolean): number => (unlockAll ? MAX_LEVEL : level);

/** A hero's chosen abilities, one per slot, or null for an empty slot. */
export type AbilityLoadout = (string | null)[];

/** A class's pool, in the order it is shown. */
export function poolFor(classId: string, pools: AbilityPools = ABILITY_POOLS): PoolEntry[] {
  return pools[classId] ?? [];
}

/** The pool entries a hero of this level has opened. */
export function unlockedFor(classId: string, level: number, pools: AbilityPools = ABILITY_POOLS): PoolEntry[] {
  return poolFor(classId, pools).filter((e) => e.level <= level);
}

/**
 * Parse a stored loadout into exactly ABILITY_SLOTS slots, dropping anything malformed.
 * Whether an id is still in the class's pool is not decided here: `classAbilitiesOf` does that.
 */
export function parseAbilityLoadout(json: string | null | undefined): AbilityLoadout {
  let raw: unknown;
  try {
    raw = JSON.parse(json ?? "[]");
  } catch {
    raw = [];
  }
  const list = Array.isArray(raw) ? raw : [];
  return Array.from({ length: ABILITY_SLOTS }, (_, i) => (typeof list[i] === "string" && list[i] in ABILITIES ? (list[i] as string) : null));
}

/**
 * The abilities a hero's loadout actually gives: what is in the pool and opened at their level,
 * each once, in slot order. A pick that has since left the pool, or that the hero's level no
 * longer reaches, gives nothing.
 */
export function classAbilitiesOf(classId: string, level: number, loadout: readonly (string | null)[] | undefined, pools: AbilityPools = ABILITY_POOLS): string[] {
  const open = new Set(unlockedFor(classId, level, pools).map((e) => e.id));
  const out: string[] = [];
  for (const id of (loadout ?? []).slice(0, ABILITY_SLOTS)) if (id && open.has(id) && !out.includes(id)) out.push(id);
  return out;
}

/**
 * The loadout with every empty slot filled from the abilities the hero has opened, in pool order,
 * skipping any already slotted. What is already there stays where it is. A new hero starts with
 * this, so they have their class's first abilities without having to pick them.
 */
export function filledLoadout(classId: string, level: number, loadout: readonly (string | null)[], pools: AbilityPools = ABILITY_POOLS): AbilityLoadout {
  const next = Array.from({ length: ABILITY_SLOTS }, (_, i) => loadout[i] ?? null);
  const spare = unlockedFor(classId, level, pools).map((e) => e.id).filter((id) => !next.includes(id));
  return next.map((id) => id ?? spare.shift() ?? null);
}

/** Why `id` (or nothing, `null`, to empty the slot) can't go in `slot` now, or null if it can. */
export function abilitySlotError(classId: string, level: number, slot: number, id: string | null, pools: AbilityPools = ABILITY_POOLS): string | null {
  if (!Number.isInteger(slot) || slot < 0 || slot >= ABILITY_SLOTS) return "There is no such slot.";
  if (id === null) return null;
  const entry = poolFor(classId, pools).find((e) => e.id === id);
  if (!entry) return "That isn't one of your class's abilities.";
  if (level < entry.level) return `That opens at level ${entry.level}.`;
  return null;
}

/**
 * The loadout with `id` put in `slot` (null empties it). An ability already in another slot
 * trades places with whatever was here, so it is never in two slots at once.
 */
export function withAbilityInSlot(loadout: readonly (string | null)[], slot: number, id: string | null): AbilityLoadout {
  const next = Array.from({ length: ABILITY_SLOTS }, (_, i) => loadout[i] ?? null);
  const was = id === null ? -1 : next.indexOf(id);
  if (was >= 0) next[was] = next[slot];
  next[slot] = id;
  return next;
}

/** What a hero can use in a fight: the weapon's abilities, then the class abilities they have chosen. */
export function withClassAbilities(weaponAbilities: readonly string[], classAbilities: readonly string[] | undefined): string[] {
  return [...new Set([...weaponAbilities, ...(classAbilities ?? [])])];
}
