// The weapons that can be made: what each is made of, its type bonus, its stats and whether it is held in two hands
// (WEAPON_GEAR), the trait pool of every class's weapons, and the ship's guns. A weapon's own abilities are in content.ts.

import { WEAPONS } from "../content";
import type { GearMaterial } from "./item";
import type { GearPassive } from "./passives";
import type { GearProfile } from "./profile";
import { type GearTrait, traitPool } from "./traits";
import { GEAR_TUNING } from "./tuning";

/** The icon each weapon is drawn with (the admin page lists which items share an icon). */
export const WEAPON_ICON: Record<string, string> = {
  mace: "hammer-drop",
  cutlass: "cutlass",
  staff: "wizard-staff",
  logbook: "scroll-unfurled",
  gutting_knives: "dirks",
  shortbow: "crossbow",
  driftwood_staff: "driftwood-staff",
  sickle: "sickle",
  lute: "lute",
  bosuns_pipe: "bosuns_pipe",
  squeeze_box: "squeeze_box",
  orb: "orb",
  scepter: "scepter",
  foghorn_axe: "foghorn-axe",
  ships_anchor: "ships_anchor",
  grimoire: "grimoire",
  undertow_staff: "undertow-staff",
  // Ship's guns (the models are in the client's gearModels).
  pistol: "pistol",
  blunderbuss: "blunderbuss",
  harpoon_gun: "harpoon-gun",
  // Each class's third weapon, with an icon of its own (saved items were moved over by migration 0031).
  chainshot_flail: "chainshot-flail",
  barometer_rod: "barometer-rod",
  gaff_hook: "gaff-hook",
  coral_staff: "coral-staff",
  ships_bell: "ships-bell",
  astrolabe: "astrolabe",
  boarding_pike: "boarding-pike",
  bilge_chalice: "bilge-chalice",
};

/** What pieces of a weapon can be made with (GearProfile), and how it is held. */
export interface WeaponGear extends GearProfile {
  /** What it is made of (GearMaterial). */
  material: GearMaterial;
  /** Held in both hands: nothing can be held in the off hand with it. */
  twoHanded?: true;
  /** What it does held in both hands (GEAR_PASSIVES), in place of an off-hand piece's. */
  twoHandedPassive?: GearPassive;
}

/** Weapons with no class, the universal weapons: any hero can use them, and they share the "universal" group's drops. */
export const SHIPS_GUNS: string[] = Object.values(WEAPONS).filter((w) => !w.classId).map((w) => w.id);

/**
 * A weapon's type bonus: to hit if its basic attack (the ability on it with no cooldown) rolls to hit, to the save DC
 * its abilities ask for if that one is saved against with no roll to hit (Blasting Tone, Coral Burst, Moonlight, Vile Splash; the
 * Squeeze Box, with no basic attack, by Bellows Blast). +1 at uncommon, and a point more each rarity up.
 */
const TO_HIT = { to_hit: [0, 1, 2, 3, 4] } as const;

const SAVE_DC = { save_dc: [0, 1, 2, 3, 4] } as const;

/**
 * What pieces of each weapon can be made with (gear/profile.ts GearProfile), by weapon id, over what every weapon has
 * (weaponProfile): the stats of DEFAULT_STATS, the favour of its own class, and for one with no class the
 * "universal" group (GEAR_TUNING.groups: a fifth of the weapons found, between them). One not in it has only those.
 */
export const WEAPON_GEAR: Record<string, WeaponGear> = {
  mace: {
    material: "iron",
    typeBonus: TO_HIT,
    stats: { str: "very_high", vit: "medium", wis: "medium" },
  },
  chainshot_flail: {
    material: "iron",
    typeBonus: TO_HIT,
    stats: { str: "extreme", vit: "medium", wis: "low" },
  },
  staff: {
    material: "wood",
    twoHanded: true,
    twoHandedPassive: "drenched_mending",
    typeBonus: TO_HIT,
    stats: { int: "extreme", dex: "very_high", agi: "low", wis: "medium" },
  },
  logbook: {
    material: "fur",
    typeBonus: TO_HIT,
    stats: { int: "very_high", dex: "high", agi: "medium", wis: "low" },
  },
  barometer_rod: {
    material: "glass",
    typeBonus: TO_HIT,
    stats: { int: "very_high", dex: "medium", agi: "medium", wis: "medium" },
  },
  gutting_knives: {
    material: "iron",
    twoHanded: true,
    twoHandedPassive: "flanking",
    typeBonus: TO_HIT,
    stats: { dex: "extreme", agi: "very_high", int: "high" },
  },
  shortbow: {
    material: "wood",
    twoHanded: true,
    twoHandedPassive: "long_shot",
    typeBonus: TO_HIT,
    // The Rogue's pool, with Far range and Point blank for its one bow in place of what is for blows up close.
    traits: traitPool(["wary", "first_strike", "confidence", "strike_fear", "schadenfreude", "far_range", "close_shot", "secret_entrance", "lifesteal", "last_stand"]),
    stats: { dex: "very_high", agi: "high", int: "low" },
  },
  gaff_hook: {
    material: "iron",
    twoHanded: true,
    twoHandedPassive: "hooked",
    typeBonus: TO_HIT,
    stats: { dex: "very_high", agi: "high", int: "high" },
  },
  driftwood_staff: {
    material: "wood",
    twoHanded: true,
    twoHandedPassive: "heartwood",
    typeBonus: TO_HIT,
    stats: { wis: "very_high", vit: "high", agi: "low" },
  },
  sickle: {
    material: "iron",
    typeBonus: TO_HIT,
    stats: { wis: "very_high", vit: "high", agi: "very_low" },
  },
  coral_staff: {
    material: "bone",
    twoHanded: true,
    twoHandedPassive: "coral_ward",
    typeBonus: SAVE_DC,
    stats: { wis: "very_high", agi: "high", vit: "high" },
  },
  lute: {
    material: "wood",
    twoHanded: true,
    twoHandedPassive: "close_harmony",
    typeBonus: TO_HIT,
    stats: { int: "very_high", agi: "high", wis: "low", vit: "very_low" },
  },
  bosuns_pipe: {
    material: "precious_metal",
    twoHanded: true,
    twoHandedPassive: "pipers_call",
    typeBonus: SAVE_DC,
    stats: { int: "very_high", agi: "very_high", vit: "low", wis: "low" },
  },
  squeeze_box: {
    material: "wood",
    twoHanded: true,
    twoHandedPassive: "rousing_air",
    typeBonus: SAVE_DC,
    stats: { int: "very_high", agi: "very_high", vit: "medium", wis: "low" },
  },
  ships_bell: {
    material: "iron",
    typeBonus: TO_HIT,
    stats: { int: "very_high", agi: "high", wis: "low" },
  },
  orb: {
    material: "glass",
    typeBonus: TO_HIT,
    stats: { wis: "very_high", int: "high", dex: "low", agi: "low" },
  },
  scepter: {
    material: "precious_metal",
    typeBonus: TO_HIT,
    stats: { wis: "very_high", int: "high", agi: "very_low", dex: "low" },
  },
  astrolabe: {
    material: "precious_metal",
    twoHanded: true,
    twoHandedPassive: "starlit",
    typeBonus: SAVE_DC,
    stats: { wis: "very_high", int: "very_high", agi: "low", dex: "low" },
  },
  foghorn_axe: {
    material: "iron",
    typeBonus: TO_HIT,
    stats: { str: "very_high", vit: "high", wis: "low", int: "low" },
  },
  ships_anchor: {
    material: "iron",
    typeBonus: TO_HIT,
    stats: { str: "very_high", vit: "very_high", wis: "low" },
  },
  harpoon_gun: {
    material: "iron",
    twoHanded: true,
    twoHandedPassive: "off_balance",
    typeBonus: TO_HIT,
    stats: { str: "very_high", dex: "very_high", vit: "high", agi: "low", wis: "low", int: "low" },
  },
  pistol: {
    material: "iron",
    typeBonus: TO_HIT,
    stats: { dex: "extreme", str: "high", vit: "low", agi: "low", wis: "low", int: "low" },
  },
  bilge_chalice: {
    material: "iron",
    typeBonus: SAVE_DC,
    stats: { int: "very_high", dex: "high", vit: "medium", agi: "low" },
  },
  boarding_pike: {
    material: "wood",
    twoHanded: true,
    twoHandedPassive: "long_reach",
    typeBonus: TO_HIT,
    stats: { str: "very_high", vit: "high", wis: "low" },
  },
  grimoire: {
    material: "fur",
    typeBonus: TO_HIT,
    stats: { int: "very_high", dex: "high", agi: "low", vit: "low" },
  },
  undertow_staff: {
    material: "wood",
    twoHanded: true,
    twoHandedPassive: "undertow",
    typeBonus: TO_HIT,
    stats: { int: "very_high", dex: "very_high", vit: "very_low", agi: "very_low" },
  },
  blunderbuss: {
    material: "iron",
    twoHanded: true,
    twoHandedPassive: "point_blank",
    typeBonus: TO_HIT,
    stats: { dex: "very_high", str: "very_high", vit: "medium", agi: "very_low", wis: "very_low", int: "very_low" },
  },
  cutlass: {
    material: "iron",
    typeBonus: TO_HIT,
    stats: { str: "very_high", vit: "high", wis: "medium" },
  },
};

/**
 * The trait pool of every weapon of each class, by class id, and of the ship's guns (no class) under "": one list for
 * every rarity (traitPool), each with a trait that comes at uncommon. A weapon with `traits` of its own in WEAPON_GEAR
 * has those instead.
 */
const WEAPON_TRAITS: Record<string, readonly GearTrait[]> = {
  paladin: ["healer", "group_therapy", "first_strike", "confidence", "strike_fear", "riposte", "no_escape", "revenge", "last_stand"],
  mage: ["healer", "resolute", "spellcraft", "arc_lightning", "far_range", "confidence", "strike_fear", "close_shot"],
  rogue: ["wary", "first_strike", "confidence", "strike_fear", "schadenfreude", "no_escape", "riposte", "secret_entrance", "lifesteal", "last_stand"],
  druid: ["healer", "group_therapy", "joyful_altruist", "spellcraft", "far_range", "martyr", "rest", "summoner"],
  bard: ["group_therapy", "healer", "mocking_words", "confidence", "schadenfreude", "spellcraft", "far_range", "alert"],
  sage: ["resolute", "wary", "spellcraft", "arc_lightning", "far_range", "first_strike", "confidence", "strike_fear", "close_shot"],
  warden: ["wary", "resolute", "riposte", "regret", "no_escape", "strike_fear", "first_strike", "revenge", "last_stand"],
  warlock: ["resolute", "spellcraft", "arc_lightning", "strike_fear", "mocking_words", "regret", "far_range", "lifesteal", "summoner", "close_shot"],
  "": ["wary", "first_strike", "confidence", "strike_fear", "far_range", "close_shot", "alert"],
};

/** What pieces of a weapon can be made with: its WEAPON_GEAR, over the favour of its class (or the universal group for one with none), its class's trait pool (WEAPON_TRAITS) and, held in both hands, GEAR_TUNING.twoHandedRating times the stats. */
export function weaponProfile(weaponId: string): WeaponGear & { id: string } {
  const cls = WEAPONS[weaponId]?.classId;
  const gear = WEAPON_GEAR[weaponId];
  return { ...(cls ? { favours: [cls] } : { group: "universal" as const }), traits: traitPool(WEAPON_TRAITS[cls ?? ""] ?? []), ...(gear?.twoHanded ? { ratingScale: GEAR_TUNING.twoHandedRating } : {}), ...gear, id: weaponId };
}

/** Whether a weapon is held in both hands (WeaponGear.twoHanded). */
export const isTwoHanded = (ref: string): boolean => !!WEAPON_GEAR[ref]?.twoHanded;
