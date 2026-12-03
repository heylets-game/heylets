// Gear: equipment slots, rarities, item generation and prices.
//
// An item is one of three kinds. A weapon goes in the main hand and decides
// which abilities a hero has. Armor goes in the off hand, body, helmet and
// legs; trinkets in the boots, ring and amulet slots. Whatever the kind, what
// a piece gives is stat points and, above common, one trait, made from what its
// weapon or base allows (gearstats.ts); its rarity and tier set how many stat
// points it has (gearRating). Some kinds also have a type bonus, the same on
// every piece of that kind and rarity (typeBonusOf). Whatever goes in the off
// hand has an off-hand passive (a shield's: less damage taken), and a weapon
// held in both hands leaves the off hand empty but has a two-handed passive of
// its own (GEAR_PASSIVES). A piece's
// tier is the level it was made for, with no top to it; a hero wears gear up to
// TIER_REACH tiers above their level, and any tier at all once they are as high as heroes go.

import { appearanceKey, type Appearance } from "./appearance";
import type { StatKey, Stats } from "@gantt-quest/core";
import { HERO_CLASSES, WEAPONS, heroClass } from "./content";
import { STAT_KEYS, atMaxLevel } from "./progression";
import { makeRng, seedFromString, type Rng } from "./rng";
import { GEAR_TRAITS, TRAITS, extraText, gearRating, traitAt, pickFavoured, ratingSpent, spendRating, sumExtras, traitsFrom, typeBonusAt, type Extras, type GearProfile, type GearRoll, type GearTrait, type Traits } from "./gearstats";

export const SLOTS = ["main_hand", "off_hand", "body", "helmet", "legs", "boots", "ring", "amulet"] as const;
export type Slot = (typeof SLOTS)[number];

/** Whether the piece in a slot can be hidden on the hero: worn gear can, what is held in the hands (weapon, shield) cannot. */
export const canHide = (slot: Slot) => slot !== "main_hand" && slot !== "off_hand";

export const SLOT_LABEL: Record<Slot, string> = {
  main_hand: "Main Hand",
  off_hand: "Off Hand",
  body: "Body",
  helmet: "Helmet",
  legs: "Legs",
  boots: "Boots",
  ring: "Ring",
  amulet: "Amulet",
};

/** Icon shown in an empty slot. Names are keys into the client's pixel art (itemArt.ts). */
export const SLOT_ICON: Record<Slot, string> = {
  main_hand: "hand",
  off_hand: "round-shield",
  body: "chest-armor",
  helmet: "heavy-helm",
  legs: "armored-pants",
  boots: "boots",
  ring: "ring",
  amulet: "gem-chain",
};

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

export type ItemKind = "weapon" | "armor" | "trinket";

/** A persistent item: written to the player's inventory when it drops or is bought. */
export interface ItemDef {
  kind: ItemKind;
  /** Weapon id (see WEAPONS) or a base id from the tables below. */
  ref: string;
  name: string;
  rarity: Rarity;
  slot: Slot;
  statBonus: Partial<Stats>;
  /**
   * How strong a piece it is: the level it was made for (a drop takes the tier of the map it is found on, the market a buyer's level), 1
   * and up with no top. It sets its gear rating (gearRating) and who can wear it (equipProblem, TIER_REACH).
   */
  tier: number;
  icon: string;
  /** Steps of work at the smithy, each already counted in `statBonus` (smithyStat). Absent or 0 for untouched gear. */
  upgrades?: number;
  /** Worn but not drawn: it still counts for everything, but the hero is shown without it. */
  hidden?: boolean;
  /** Its trait, with its strength (gearstats.ts TRAITS): one at most, none on a common piece. Absent when none. */
  traits?: Traits;
}

export const rarityIndex = (r: Rarity) => RARITIES.indexOf(r);
export const statPoints = (item: Pick<ItemDef, "statBonus">) => Object.values(item.statBonus).reduce((a, n) => a + (n ?? 0), 0);

/** The icon each weapon is drawn with (the admin page lists which items share an icon). */
export const WEAPON_ICON: Record<string, string> = {
  mace: "hammer-drop",
  greatsword: "cutlass",
  staff: "wizard-staff",
  tome: "scroll-unfurled",
  daggers: "dirks",
  shortbow: "crossbow",
  root_staff: "root-staff",
  sickle: "sickle",
  lute: "lute",
  flute: "flute",
  accordion: "accordion",
  orb: "orb",
  scepter: "scepter",
  pager_axe: "pager-axe",
  maul: "maul",
  grimoire: "grimoire",
  void_staff: "void-staff",
  // Ship's guns (the models are in the client's gearModels).
  pistol: "pistol",
  blunderbuss: "blunderbuss",
  harpoon_gun: "harpoon-gun",
  // Each class's third weapon, with an icon of its own (saved items were moved over by migration 0031).
  ballast_flail: "ballast-flail",
  barometer_rod: "barometer-rod",
  gaff_hook: "gaff-hook",
  coral_staff: "coral-staff",
  ships_bell: "ships-bell",
  astrolabe: "astrolabe",
  boarding_pike: "boarding-pike",
  bilge_chalice: "bilge-chalice",
};

/** An armor or trinket base: what it is called and drawn as, and what pieces of it can be made with (GearProfile). */
export interface Base extends GearProfile {
  ref: string;
  name: string;
  icon: string;
  /** The lowest rarity it is ever made in. */
  min?: Rarity;
  /** What it does held in the off hand (GEAR_PASSIVES). Only for off-hand bases. */
  offhandPassive?: GearPassive;
}

/** What pieces of a weapon can be made with (GearProfile), and how it is held. */
export interface WeaponGear extends GearProfile {
  /** Held in both hands: nothing can be held in the off hand with it. */
  twoHanded?: true;
  /** What it does held in both hands (GEAR_PASSIVES), in place of an off-hand piece's. */
  twoHandedPassive?: GearPassive;
}

// ---------- passives ----------

/** What a piece does by being held: in the off hand (Base.offhandPassive), or a weapon in both hands (WeaponGear.twoHandedPassive). */
export type GearPassive =
  | "shield"
  | "drenched_mending"
  | "flanking"
  | "long_shot"
  | "hooked"
  | "heartwood"
  | "coral_ward"
  | "close_harmony"
  | "pipers_call"
  | "rousing_air"
  | "starlit"
  | "long_reach"
  | "undertow"
  | "point_blank"
  | "off_balance";

/** How much less damage a hero holding a shield takes, from everything, in percent. */
export const SHIELD_CUT = 15;

/** The numbers of what the passives do (zone/engine.ts and zone/combat.ts read them, and the blurbs below say them). */
export const PASSIVE_TUNING = {
  /** Drenched Mending: how much more a heal does on an ally who is Wet or stands in water, in percent. */
  drenchedPct: 50,
  /** Long Shot: how many hexes further the hero's abilities that reach out (and their throws) go. */
  longShot: 1,
  /** Long Reach: how many hexes further the hero's blows by hand at one target reach. */
  longReach: 1,
  /** Hooked: the turns of Slowed a blow of opportunity that lands leaves. */
  hookedTurns: 1,
  /** Heartwood: the share of the healer's Wisdom an ally they heal hurts for more on their next attack (made into a range). */
  heartwoodWis: 0.25,
  /** Coral Ward: what an ally healed gets to Defence and to saves, until the healer's next turn starts. */
  coralDefence: 1,
  coralSaves: 1,
  /** Close Harmony: how near the target must be for a stack of Fumbling or Inspired to be two, in hexes. */
  harmonyRange: 2,
  harmonyStacks: 2,
  /** Starlit: how much more damage the hero's side does to whatever is lit by Guiding Light, in percent. */
  starlitPct: 15,
  /** Undertow: how much more damage the hero does for each stack of Drowning on the other side, in percent. */
  undertowPct: 5,
  /** Point Blank: how much more damage the hero's abilities that reach past arm's length do to an enemy beside them, in percent. */
  pointBlankPct: 25,
} as const;

/**
 * Each passive, as it reads on its piece. `extras`: what it adds to the hero's gear bonuses while it is held (summed
 * into the Loadout's extras with the pieces' own), for one whose whole effect is a bonus of that kind.
 */
export const GEAR_PASSIVES: Record<GearPassive, { name: string; blurb: string; extras?: Extras }> = {
  shield: { name: "Shield", blurb: `Take ${SHIELD_CUT}% less damage from everything` },
  drenched_mending: { name: "Drenched Mending", blurb: `Your heals do ${PASSIVE_TUNING.drenchedPct}% more on anyone (you too) who is Wet or standing in water` },
  flanking: { name: "Flanking", blurb: "Your attacks have advantage against an enemy beside one of your allies" },
  long_shot: {
    name: "Long Shot",
    blurb: `Your throws, and your abilities aimed at a target or a hex, reach ${PASSIVE_TUNING.longShot} hex further`,
    extras: { throw_range: PASSIVE_TUNING.longShot },
  },
  hooked: { name: "Hooked", blurb: "Your blows of opportunity leave an enemy Slowed when they land" },
  heartwood: {
    name: "Heartwood",
    blurb: `Anyone you heal, you too, does more damage on their next attack: ${Math.round(PASSIVE_TUNING.heartwoodWis * 100)}% of your Wisdom, give or take. It does not stack, and keeps until they use it or the fight ends`,
  },
  coral_ward: {
    name: "Coral Ward",
    blurb: `Anyone you heal, you too, gets +${PASSIVE_TUNING.coralDefence} Defence and +${PASSIVE_TUNING.coralSaves} to saves until your next turn starts`,
  },
  close_harmony: {
    name: "Close Harmony",
    blurb: `A stack of Fumbling or Inspired you give to someone within ${PASSIVE_TUNING.harmonyRange} hexes of you who has none of it yet is ${PASSIVE_TUNING.harmonyStacks} stacks`,
  },
  pipers_call: { name: "Piper's Call", blurb: "When one of your abilities hurts an enemy, the ally nearest it gets a stack of Inspired (once an ability)" },
  rousing_air: { name: "Rousing Air", blurb: "Anyone you heal, you too, gets a stack of Inspired" },
  starlit: { name: "Starlit", blurb: `You and your allies do ${PASSIVE_TUNING.starlitPct}% more damage to whatever is lit by Guiding Light` },
  long_reach: { name: "Long Reach", blurb: `Your blows by hand at one target reach ${PASSIVE_TUNING.longReach} hex further` },
  undertow: { name: "Undertow", blurb: `You do ${PASSIVE_TUNING.undertowPct}% more damage for each stack of Drowning on your enemies, all told` },
  point_blank: { name: "Point Blank", blurb: `Your abilities that reach past arm's length do ${PASSIVE_TUNING.pointBlankPct}% more damage to an enemy beside you` },
  off_balance: { name: "Off Balance", blurb: "An enemy you move by force gets a stack of Fumbling" },
};

/** What a piece does by being held, if anything: its off-hand passive, or its two-handed one. */
export function passiveOf(item: Pick<ItemDef, "ref" | "slot">): GearPassive | undefined {
  if (item.slot === "off_hand") return BASES.off_hand.find((b) => b.ref === item.ref)?.offhandPassive;
  if (item.slot === "main_hand") return WEAPON_GEAR[item.ref]?.twoHandedPassive;
  return undefined;
}

/** Whether a weapon is held in both hands (WeaponGear.twoHanded). */
export const isTwoHanded = (ref: string): boolean => !!WEAPON_GEAR[ref]?.twoHanded;

/**
 * Which of what a hero wears comes off for `item` to go on, besides whatever is in its own slot: a two-handed weapon
 * takes the off hand's piece off, and an off-hand piece takes a two-handed weapon off.
 */
export function handsClash<T extends Pick<ItemDef, "ref" | "slot">>(item: Pick<ItemDef, "ref" | "slot">, worn: readonly T[]): T[] {
  if (item.slot === "main_hand" && isTwoHanded(item.ref)) return worn.filter((w) => w.slot === "off_hand");
  if (item.slot === "off_hand") return worn.filter((w) => w.slot === "main_hand" && isTwoHanded(w.ref));
  return [];
}

/** What a piece's type bonus comes to (GearProfile.typeBonus, by its kind and rarity). Empty for none. */
export function typeBonusOf(item: Pick<ItemDef, "ref" | "rarity">): Extras {
  return typeBonusAt(profileOfRef(item.ref)?.typeBonus, item.rarity);
}

// ---------- traits ----------

/** The traits a piece has, each as it reads on it ("Spring heels: Jump reaches 2 hexes farther…"), in TRAITS order, at its tier (traitAt; tier 1 if not given). */
export function traitLines(item: Pick<ItemDef, "traits"> & Partial<Pick<ItemDef, "tier">>): { trait: GearTrait; name: string; blurb: string }[] {
  return GEAR_TRAITS.filter((t) => item.traits?.[t] !== undefined).map((t) => ({ trait: t, name: TRAITS[t].name, blurb: TRAITS[t].blurb(traitAt(t, item.traits![t]!, item.tier ?? 1)) }));
}

/** A piece's type bonus, as it reads: "+2 Defence, +1 to hit". Empty when it has none. */
export const typeBonusSummary = (item: Pick<ItemDef, "ref" | "rarity">): string =>
  Object.entries(typeBonusOf(item)).map(([k, n]) => extraText(k as keyof Extras, n!)).join(", ");

/**
 * Traits a hero has from what they wear, each at the strongest any piece has it, grown with that piece's tier where the
 * trait does (traitAt). Hidden gear counts: it is worn for what it does.
 */
export function traitsOf(worn: ItemDef[]): Traits {
  const out: Traits = {};
  for (const item of worn) for (const [t, n] of Object.entries(item.traits ?? {}) as [GearTrait, number][]) out[t] = Math.max(out[t] ?? 0, traitAt(t, n, item.tier));
  return out;
}

/** The classes that wear armor: the Paladin and the Warden. Every other class favours clothing. */
const ARMOR_CLASSES = ["qa_paladin", "sre_warden"] as const;
const CLOTHING_CLASSES = HERO_CLASSES.map((c) => c.id).filter((id) => !(ARMOR_CLASSES as readonly string[]).includes(id));
/** Body armor: +3 Defence, a point more from epic up, favoured by the armor classes. */
const ARMOR: GearProfile = { typeBonus: { defence: [3, 3, 3, 4, 4] }, favours: ARMOR_CLASSES };
/** Body clothing: +1 Defence, a point more from epic up, and +1 to saves, favoured by every other class. */
const CLOTHING: GearProfile = { typeBonus: { defence: [1, 1, 1, 2, 2], saves: 1 }, favours: CLOTHING_CLASSES };
/** A helmet (armor on the head): +1 Defence and +1 to saves, a point more to saves from epic up, favoured by the armor classes. */
const HELMET: GearProfile = { typeBonus: { defence: 1, saves: [1, 1, 1, 2, 2] }, favours: ARMOR_CLASSES };
/** A hat (clothing on the head): +2 to saves, a point more from epic up. Each hat names the classes it favours itself. */
const HAT: GearProfile = { typeBonus: { saves: [2, 2, 2, 3, 3] } };
/** Greaves (armor on the legs): +2 Defence, a point more from epic up, favoured by the armor classes. */
const GREAVES: GearProfile = { typeBonus: { defence: [2, 2, 2, 3, 3] }, favours: ARMOR_CLASSES };
/** Pants (clothing on the legs): +1 to saves and +1 Initiative, a point more Initiative from epic up. Each pair names
 *  the classes it favours itself. */
const PANTS: GearProfile = { typeBonus: { saves: 1, initiative: [1, 1, 1, 2, 2] } };
/** Heavy boots: +1 to saves and +1 Initiative, a point more Initiative from epic up. */
const HEAVY_BOOTS: GearProfile = { typeBonus: { saves: 1, initiative: [1, 1, 1, 2, 2] } };
/** Shoes: +2 Initiative, a point more from epic up. */
const SHOES: GearProfile = { typeBonus: { initiative: [2, 2, 2, 3, 3] } };
/** A trinket (a ring or an amulet): +2 to saves, a point more from epic up. */
const TRINKET: GearProfile = { typeBonus: { saves: [2, 2, 2, 3, 3] } };
/** A crown: +3 to saves, favoured by every class. */
const CROWN: GearProfile = { typeBonus: { saves: 3 }, favours: HERO_CLASSES.map((c) => c.id) };

const BASES: Record<Exclude<Slot, "main_hand">, Base[]> = {
  off_hand: [
    {
      ref: "buckler",
      name: "Barrel-Lid Buckler",
      icon: "round-shield",
      stats: { vit: "very_high", str: "medium", agi: "low" },
      typeBonus: { defence: 2 },
      offhandPassive: "shield",
      favours: ["qa_paladin", "sre_warden"],
    },
    {
      ref: "firewall",
      name: "Seawall Shield",
      icon: "shield",
      stats: { vit: "very_high", str: "medium" },
      typeBonus: { defence: 2 },
      offhandPassive: "shield",
      favours: ["qa_paladin", "sre_warden"],
    },
  ],
  body: [
    { ref: "hauberk", name: "Hauberk of Calm Seas", icon: "chest-armor", stats: { vit: "very_high", str: "low", agi: "low" }, ...ARMOR },
    { ref: "greatcoat", name: "Oilskin Greatcoat", icon: "oilskin-coat", stats: { vit: "high", int_stat: "medium", agi: "medium" }, ...CLOTHING },
    // The diving set (with the Diving Helm): riveted iron and brass, as worn on the sea floor.
    { ref: "diving_plate", name: "Diver's Plate", icon: "diving-plate", stats: { vit: "very_high", str: "low" }, ...ARMOR },
    { ref: "jersey", name: "Striped Jersey", icon: "striped-jersey", stats: { vit: "medium", agi: "medium", dex: "low", int_stat: "low" }, ...CLOTHING },
    { ref: "jerkin", name: "Leather Jerkin", icon: "leather-jerkin", stats: { vit: "medium", agi: "medium", dex: "medium" }, ...CLOTHING },
    { ref: "gambeson", name: "Quilted Gambeson", icon: "gambeson", stats: { vit: "high", agi: "medium", wis: "low" }, ...ARMOR },
    { ref: "stoker_apron", name: "Stoker's Apron", icon: "stoker-apron", stats: { vit: "high", agi: "low" }, ...CLOTHING, min: "rare", traits: traitsFrom("rare", ["fireproof"]) },
    { ref: "barnacle_mail", name: "Barnacle Mail", icon: "barnacle-mail", stats: { vit: "very_high", str: "medium" }, ...ARMOR, min: "epic", traits: traitsFrom("epic", ["thorns"]) },
    { ref: "ghostsail", name: "Ghostsail Cloak", icon: "ghostsail-cloak", stats: { dex: "high", agi: "high", vit: "low" }, ...CLOTHING, min: "legendary", traits: traitsFrom("legendary", ["ghostly"]) },
  ],
  helmet: [
    { ref: "hardhat", name: "Diving Helm", icon: "heavy-helm", stats: { vit: "high", str: "medium", wis: "low" }, ...HELMET },
    { ref: "hood", name: "Squall Hood", icon: "hood", stats: { int_stat: "high", dex: "medium", agi: "medium", wis: "low" }, ...HAT, favours: ["devops_mage", "staff_sage", "data_warlock", "refactor_rogue"] },
    { ref: "visor", name: "Spyglass Visor", icon: "brutal-helm", stats: { int_stat: "high", dex: "low", agi: "low", wis: "medium" }, ...HAT, favours: ["devops_mage", "staff_sage", "data_warlock", "refactor_rogue", "backend_druid"] },
    { ref: "tricorn", name: "Tricorn", icon: "tricorn", stats: { wis: "high", int_stat: "low", agi: "low" }, ...HAT, favours: ["backend_druid", "staff_sage"] },
    { ref: "sun_hat", name: "Straw Sun Hat", icon: "sun-hat", stats: { wis: "high", agi: "low", str: "low" }, ...HAT, favours: ["qa_paladin", "backend_druid", "staff_sage"] },
    { ref: "bandana", name: "Bandana", icon: "bandana", stats: { dex: "high", agi: "medium" }, ...HAT, favours: ["frontend_bard", "refactor_rogue", "devops_mage", "data_warlock"] },
    // A hat, and Initiative on top: +1 at uncommon, a point more each rarity up.
    { ref: "lookout_cap", name: "Lookout's Cap", icon: "lookout-cap", min: "uncommon", stats: { agi: "high", dex: "medium", wis: "low" }, ...HAT, typeBonus: { ...HAT.typeBonus, initiative: [0, 1, 2, 3, 4] }, favours: ["frontend_bard", "refactor_rogue", "backend_druid"] },
    { ref: "miners_lamp", name: "Miner's Lamp", icon: "miners-lamp", min: "rare", stats: { vit: "medium", str: "medium", wis: "low" }, ...HELMET, traits: traitsFrom("rare", ["lamp"]) },
    { ref: "storm_crown", name: "Storm Crown", icon: "storm-crown", min: "legendary", stats: { str: "medium", int_stat: "medium", vit: "medium", agi: "medium", dex: "medium", wis: "medium" }, ...CROWN, traits: traitsFrom("legendary", ["clear_head"]) },
  ],
  legs: [
    { ref: "greaves", name: "Deckhand Greaves", icon: "armored-pants", stats: { str: "medium", vit: "high", agi: "low", wis: "low" }, ...GREAVES },
    { ref: "trousers", name: "Sailcloth Trousers", icon: "sailcloth-trousers", stats: { vit: "low", int_stat: "medium", agi: "medium", dex: "medium" }, ...PANTS, favours: ["frontend_bard", "devops_mage", "data_warlock"] },
    { ref: "diving_legs", name: "Riveted Leggings", icon: "riveted-leggings", stats: { vit: "low", dex: "medium", int_stat: "low", agi: "low" }, ...PANTS, favours: ["refactor_rogue", "devops_mage", "data_warlock"] },
    { ref: "breeches", name: "Striped Breeches", icon: "striped-breeches", stats: { dex: "high", agi: "medium", vit: "low" }, ...PANTS, favours: ["refactor_rogue", "devops_mage", "data_warlock", "backend_druid"] },
    { ref: "chaps", name: "Leather Chaps", icon: "leather-chaps", stats: { dex: "high", agi: "high", int_stat: "low" }, ...PANTS, favours: ["refactor_rogue", "devops_mage", "data_warlock"] },
    { ref: "kilt", name: "Kilt", icon: "kilt", stats: { agi: "high", int_stat: "medium", vit: "low" }, ...PANTS, favours: ["frontend_bard", "devops_mage", "backend_druid", "staff_sage"] },
    { ref: "sea_legs", name: "Sea-Legs Slops", icon: "sea-legs", min: "uncommon", stats: { vit: "high", wis: "medium", agi: "low" }, ...GREAVES, favours: [...ARMOR_CLASSES, "backend_druid", "staff_sage"], traits: traitsFrom("rare", ["steady"]) },
    { ref: "pathfinders", name: "Pathfinder's Breeches", icon: "pathfinder-breeches", min: "rare", stats: { vit: "high", wis: "low", agi: "low" }, ...PANTS, traits: traitsFrom("rare", ["trailblazer"]) },
    { ref: "windrunners", name: "Windrunner Leggings", icon: "windrunner-leggings", min: "legendary", stats: { agi: "very_high", dex: "medium" }, ...PANTS, traits: traitsFrom("legendary", ["fleet"]) },
  ],
  boots: [
    { ref: "boots", name: "Sea Boots", icon: "boots", stats: { agi: "low", str: "low", wis: "low" }, ...HEAVY_BOOTS, favours: ["sre_warden", "qa_paladin", "backend_druid"] },
    { ref: "treads", name: "Gangplank Treads", icon: "treads", stats: { dex: "medium", agi: "medium", int_stat: "low", wis: "low" }, ...SHOES, favours: ["refactor_rogue", "devops_mage", "frontend_bard", "data_warlock", "backend_druid"] },
    { ref: "lead_boots", name: "Lead Boots", icon: "lead-boots", stats: { vit: "medium", str: "low", agi: "low" }, ...HEAVY_BOOTS, favours: ["sre_warden", "qa_paladin"] },
    { ref: "clogs", name: "Cork Clogs", icon: "cork-clogs", stats: { agi: "high", int_stat: "medium", wis: "low" }, ...SHOES, favours: ["frontend_bard", "devops_mage", "data_warlock", "backend_druid", "staff_sage"] },
    { ref: "sandals", name: "Rope Sandals", icon: "rope-sandals", stats: { int_stat: "high", wis: "high", agi: "low" }, ...SHOES, favours: ["frontend_bard", "devops_mage", "staff_sage"] },
    { ref: "buckled_shoes", name: "Buckled Shoes", icon: "buckled-shoes", stats: { dex: "high", agi: "high", wis: "low" }, ...SHOES, favours: ["refactor_rogue", "frontend_bard", "staff_sage"] },
    { ref: "cleats", name: "Ice Cleats", icon: "ice-cleats", min: "uncommon", traits: traitsFrom("epic", ["sure_footed"]), stats: { str: "medium", vit: "medium", agi: "very_low" }, ...HEAVY_BOOTS, favours: ["sre_warden", "qa_paladin"] },
    { ref: "springheels", name: "Springheel Boots", icon: "springheel-boots", min: "rare", traits: traitsFrom("rare", ["long_jump"]), stats: { agi: "high", dex: "medium", int_stat: "low", wis: "low" }, ...SHOES, favours: ["refactor_rogue", "frontend_bard", "staff_sage", "data_warlock", "backend_druid", "devops_mage"] },
    { ref: "couriers", name: "Courier's Shoes", icon: "courier-shoes", min: "rare", traits: traitsFrom("rare", ["swift"]), stats: { agi: "high", dex: "medium", int_stat: "low", wis: "low" }, ...SHOES, favours: ["refactor_rogue", "frontend_bard", "staff_sage", "data_warlock", "backend_druid", "devops_mage"] },
    { ref: "sneaks", name: "Soft-Sole Sneaks", icon: "soft-sneaks", min: "epic", traits: traitsFrom("legendary", ["light_step"]), stats: { dex: "high", agi: "low" }, ...SHOES, favours: ["refactor_rogue"] },
    { ref: "cloudsteps", name: "Cloudstep Boots", icon: "cloudstep-boots", min: "legendary", traits: traitsFrom("legendary", ["hover"]), stats: { agi: "medium", vit: "medium", wis: "medium" }, ...SHOES, favours: HERO_CLASSES.map((c) => c.id) },
    { ref: "phase_treads", name: "Phase Treads", icon: "phase-treads", min: "legendary", traits: traitsFrom("legendary", ["blink"]), stats: { agi: "high", vit: "low", wis: "low" }, ...SHOES, favours: ["refactor_rogue", "backend_druid", "frontend_bard"] },
  ],
  ring: [
    { ref: "ring", name: "Ring of Steady Tides", icon: "ring", stats: { str: "medium", int_stat: "medium", vit: "medium", agi: "medium", dex: "medium", wis: "medium" }, ...TRINKET, favours: HERO_CLASSES.map((c) => c.id) },
    { ref: "bands", name: "Mooring Bands", icon: "linked-rings", stats: { int_stat: "high", wis: "high", str: "very_low", vit: "very_low", agi: "very_low", dex: "very_low" }, ...TRINKET, favours: ["devops_mage", "backend_druid", "data_warlock", "frontend_bard"] },
  ],
  amulet: [
    { ref: "lanyard", name: "Lucky Lanyard", icon: "gem-chain", stats: { dex: "high", agi: "high", int_stat: "medium" }, ...TRINKET, favours: ["devops_mage", "data_warlock", "frontend_bard", "refactor_rogue"] },
    { ref: "keystone", name: "Lighthouse Key", icon: "key", stats: { wis: "high", vit: "low", agi: "low" }, ...TRINKET, favours: ["qa_paladin", "backend_druid", "staff_sage"] },
    { ref: "badge", name: "Harbormaster's Badge", icon: "crowned-heart", stats: { vit: "medium", str: "medium", wis: "low" }, ...TRINKET, favours: ["qa_paladin", "sre_warden"] },
  ],
};

/** Every armor and trinket base, for the content catalogue. Read-only: the rules use BASES. */
export const GEAR_BASES: readonly Base[] = Object.values(BASES).flat();

/**
 * Starting clothes: a class's own hat, tunic, trousers and shoes as items, worn from the first day. They
 * give no armor and never drop or sell in the shop; they are there so a hero can take them off (and be
 * seen in what is under them) or swap them for armor. Drawn in the wearer's class colours.
 */
export const GARB_PREFIX = "garb_";
/** The starter hat's ref. */
export const GARB_HAT = "garb_hat";
/** The pieces of starting clothes. `piece` names the class's own picture of it (garbIcon); `icon` is the plain one, for a piece with no class. */
const GARB: { slot: "helmet" | "body" | "legs" | "boots"; ref: string; name: string; piece: GarbPiece; icon: string }[] = [
  { slot: "helmet", ref: GARB_HAT, name: "Hat", piece: "hat", icon: "knit-cap" },
  { slot: "body", ref: "garb_tunic", name: "Tunic", piece: "tunic", icon: "naval-tunic" },
  { slot: "legs", ref: "garb_trousers", name: "Trousers", piece: "trousers", icon: "armored-pants" },
  { slot: "boots", ref: "garb_shoes", name: "Shoes", piece: "shoes", icon: "deck-boots" },
];
export type GarbPiece = "hat" | "tunic" | "trousers" | "shoes";

/**
 * What each piece of starting clothes is made with (profileOfRef), as a base is: its stats, type bonus and traits. Each
 * is made as a common piece of tier 1 (starterGarb). None is set yet: a profile with no stats spends evenly over all six
 * (DEFAULT_STATS), and with no type bonus or traits it adds nothing else.
 */
export const GARB_PROFILES: Record<string, GearProfile> = Object.fromEntries(GARB.map((g) => [g.ref, {}]));

/** What a hero starts with is made as a common piece of this tier, a drop's way, from its profile. */
export const STARTER_TIER = 1;

/**
 * The icon of a class's own piece of starting clothes, "garb-tunic:staff_sage": pictured in that class's look, as
 * it is drawn on a hero of that class. Read back with parseGarbIcon.
 */
export const garbIcon = (piece: GarbPiece, classId: string) => `garb-${piece}:${classId}`;
export function parseGarbIcon(icon: string): { piece: GarbPiece; classId: string } | null {
  const m = /^garb-(hat|tunic|trousers|shoes):([a-z_]+)$/.exec(icon);
  return m ? { piece: m[1] as GarbPiece, classId: m[2] } : null;
}

/** The class whose own hat is a lantern helm: a steel helm with a little lantern burning on top. */
export const LANTERN_HELM_CLASS = "qa_paladin";
/** The lantern helm's icon: the Lighthouse Paladin's starter hat is saved with it, and it is what makes a hat one. */
export const LANTERN_HELM_ICON = "lantern-helm";

/**
 * Whether this hat, on someone of this class, is a lantern helm: the Lantern Helm itself (on whoever has it on: it
 * can be passed on through the crew's chest), or any starter hat on a Lighthouse Paladin, whose own hat is the helm.
 */
export function isLanternHelm(classId: string, helmet: { icon: string; ref: string }): boolean {
  return helmet.icon === LANTERN_HELM_ICON || (helmet.ref === GARB_HAT && classId === LANTERN_HELM_CLASS);
}

/**
 * Whether a hero is drawn in a lantern helm, which lights the dark around them as far as a held torch does and
 * never burns down: a hat that is one (isLanternHelm), or a Paladin's own class hat on a figure with nothing on the
 * head and no look of their own chosen. The one rule for what is drawn and what is lit; a helm worn hidden still
 * lights (HeroSheet.lantern), since hidden gear is worn for what it does.
 */
export function wearsLanternHelm(classId: string, outfit: Outfit | undefined): boolean {
  const helmet = outfit?.helmet;
  if (helmet) return isLanternHelm(classId, helmet);
  return classId === LANTERN_HELM_CLASS && !outfit?.appearance;
}

/**
 * A new hero's starting clothes, named for their class ("Lighthouse Paladin Tunic"); the Paladin's hat is their Lantern
 * Helm. Each is made as a common piece of STARTER_TIER, its stats spent from its profile (GARB_PROFILES) with `rng`.
 */
export function starterGarb(classId: string, rng: Rng): ItemDef[] {
  const cls = heroClass(classId);
  const lantern = classId === LANTERN_HELM_CLASS;
  return GARB.map((g) => {
    const made = spendRating(rng, GARB_PROFILES[g.ref], gearRating(rarityIndex("common"), STARTER_TIER), "common");
    return {
      kind: kindOfSlot(g.slot),
      ref: g.ref,
      name: lantern && g.ref === GARB_HAT ? "Lantern Helm" : `${cls?.name ?? "Plain"} ${g.name}`,
      rarity: "common",
      slot: g.slot,
      statBonus: made.statBonus,
      ...madeOf(made),
      tier: STARTER_TIER,
      icon: lantern && g.ref === GARB_HAT ? LANTERN_HELM_ICON : cls ? garbIcon(g.piece, cls.id) : g.icon,
    };
  });
}

/** A new hero's starting weapon: made as a common piece of STARTER_TIER, as a drop of it would be (makeWeapon). */
export function starterWeapon(rng: Rng, weaponId: string): ItemDef {
  return makeWeapon(rng, weaponId, "common", STARTER_TIER);
}

/** Word put in front of a base name for each rarity: "Fine Anchor Mace". */
export const RARITY_PREFIX: Record<Rarity, string> = { common: "", uncommon: "Sturdy ", rare: "Fine ", epic: "Masterwork ", legendary: "Mythic " };
const ARMOR_SLOTS: Slot[] = ["off_hand", "body", "helmet", "legs"];
const SLOT_WEIGHT: [Slot, number][] = [
  ["main_hand", 2], ["off_hand", 1], ["body", 2], ["helmet", 1.5], ["legs", 1.5], ["boots", 1], ["ring", 1], ["amulet", 1],
];
/** Every stat gear can add to: what is worn is added up over them. */
const STATS: StatKey[] = ["str", "int_stat", "vit", "agi", "dex", "wis"];

export function kindOfSlot(slot: Slot): ItemKind {
  return slot === "main_hand" ? "weapon" : ARMOR_SLOTS.includes(slot) ? "armor" : "trinket";
}

/** `quality` 0..1 shifts the odds toward the rarer tiers. */
export function rollRarity(rng: Rng, quality: number): Rarity {
  const r = rng.next();
  if (r > 0.985 - quality * 0.06) return "legendary";
  if (r > 0.93 - quality * 0.15) return "epic";
  if (r > 0.75 - quality * 0.25) return "rare";
  if (r > 0.45 - quality * 0.25) return "uncommon";
  return "common";
}

/** Weapons with no class, the universal weapons: any hero can use them, and they share the "universal" group's drops. */
export const SHIPS_GUNS: string[] = Object.values(WEAPONS).filter((w) => !w.classId).map((w) => w.id);

/**
 * A weapon's type bonus: to hit if its basic attack (the ability on it with no cooldown) rolls to hit, to the save DC
 * its abilities ask for if that one is saved against with no roll to hit (Blasting Tone, Coral Burst, Moonlight; the
 * Squeeze Box, with no basic attack, by Bellows Blast). +1 at uncommon, and a point more each rarity up.
 */
const TO_HIT = { to_hit: [0, 1, 2, 3, 4] } as const;
const SAVE_DC = { save_dc: [0, 1, 2, 3, 4] } as const;

/**
 * What pieces of each weapon can be made with (gearstats.ts GearProfile), by weapon id, over what every weapon has
 * (weaponProfile): the stats of DEFAULT_STATS, the favour of its own class, and for one with no class the
 * "universal" group (GEAR_TUNING.groups: a fifth of the weapons found, between them). One not in it has only those.
 */
export const WEAPON_GEAR: Record<string, WeaponGear> = {
  mace: {
    typeBonus: TO_HIT,
    stats: { str: "very_high", vit: "medium", wis: "medium" },
  },
  ballast_flail: {
    typeBonus: TO_HIT,
    stats: { str: "extreme", vit: "medium", wis: "low" },
  },
  staff: {
    twoHanded: true,
    twoHandedPassive: "drenched_mending",
    typeBonus: TO_HIT,
    stats: { int_stat: "extreme", dex: "very_high", agi: "low", wis: "medium" },
  },
  tome: {
    typeBonus: TO_HIT,
    stats: { int_stat: "very_high", dex: "high", agi: "medium", wis: "low" },
  },
  barometer_rod: {
    typeBonus: TO_HIT,
    stats: { int_stat: "very_high", dex: "medium", agi: "medium", wis: "medium" },
  },
  daggers: {
    twoHanded: true,
    twoHandedPassive: "flanking",
    typeBonus: TO_HIT,
    stats: { dex: "extreme", agi: "very_high", int_stat: "high" },
  },
  shortbow: {
    twoHanded: true,
    twoHandedPassive: "long_shot",
    typeBonus: TO_HIT,
    stats: { dex: "very_high", agi: "high", int_stat: "low" },
  },
  gaff_hook: {
    twoHanded: true,
    twoHandedPassive: "hooked",
    typeBonus: TO_HIT,
    stats: { dex: "very_high", agi: "high", int_stat: "high" },
  },
  root_staff: {
    twoHanded: true,
    twoHandedPassive: "heartwood",
    typeBonus: TO_HIT,
    stats: { wis: "very_high", vit: "high", agi: "low" },
  },
  sickle: {
    typeBonus: TO_HIT,
    stats: { wis: "very_high", vit: "high", agi: "very_low" },
  },
  coral_staff: {
    twoHanded: true,
    twoHandedPassive: "coral_ward",
    typeBonus: SAVE_DC,
    stats: { wis: "very_high", agi: "high", vit: "high" },
  },
  lute: {
    twoHanded: true,
    twoHandedPassive: "close_harmony",
    typeBonus: TO_HIT,
    stats: { int_stat: "very_high", agi: "high", wis: "low", vit: "very_low" },
  },
  flute: {
    twoHanded: true,
    twoHandedPassive: "pipers_call",
    typeBonus: SAVE_DC,
    stats: { int_stat: "very_high", agi: "very_high", vit: "low", wis: "low" },
  },
  accordion: {
    twoHanded: true,
    twoHandedPassive: "rousing_air",
    typeBonus: SAVE_DC,
    stats: { int_stat: "very_high", agi: "very_high", vit: "medium", wis: "low" },
  },
  ships_bell: {
    typeBonus: TO_HIT,
    stats: { int_stat: "very_high", agi: "high", wis: "low" },
  },
  orb: {
    typeBonus: TO_HIT,
    stats: { wis: "very_high", int_stat: "high", dex: "low", agi: "low" },
  },
  scepter: {
    typeBonus: TO_HIT,
    stats: { wis: "very_high", int_stat: "high", agi: "very_low", dex: "low" },
  },
  astrolabe: {
    twoHanded: true,
    twoHandedPassive: "starlit",
    typeBonus: SAVE_DC,
    stats: { wis: "very_high", int_stat: "very_high", agi: "low", dex: "low" },
  },
  pager_axe: {
    typeBonus: TO_HIT,
    stats: { str: "very_high", vit: "high", wis: "low", int_stat: "low" },
  },
  maul: {
    typeBonus: TO_HIT,
    stats: { str: "very_high", vit: "very_high", wis: "low" },
  },
  harpoon_gun: {
    twoHanded: true,
    twoHandedPassive: "off_balance",
    typeBonus: TO_HIT,
    stats: { str: "very_high", dex: "very_high", vit: "high", agi: "low", wis: "low", int_stat: "low" },
  },
  pistol: {
    typeBonus: TO_HIT,
    stats: { dex: "extreme", str: "high", vit: "low", agi: "low", wis: "low", int_stat: "low" },
  },
  bilge_chalice: {
    typeBonus: TO_HIT,
    stats: { int_stat: "very_high", dex: "high", vit: "medium", agi: "low" },
  },
  boarding_pike: {
    twoHanded: true,
    twoHandedPassive: "long_reach",
    typeBonus: TO_HIT,
    stats: { str: "very_high", vit: "high", wis: "low" },
  },
  grimoire: {
    typeBonus: TO_HIT,
    stats: { int_stat: "very_high", dex: "high", agi: "low", vit: "low" },
  },
  void_staff: {
    twoHanded: true,
    twoHandedPassive: "undertow",
    typeBonus: TO_HIT,
    stats: { int_stat: "very_high", dex: "very_high", vit: "very_low", agi: "very_low" },
  },
  blunderbuss: {
    twoHanded: true,
    twoHandedPassive: "point_blank",
    typeBonus: TO_HIT,
    stats: { dex: "very_high", str: "very_high", vit: "medium", agi: "very_low", wis: "very_low", int_stat: "very_low" },
  },
  greatsword: {
    typeBonus: TO_HIT,
    stats: { str: "very_high", vit: "high", wis: "medium" },
  },
};

/** What pieces of a weapon can be made with: its WEAPON_GEAR, over the favour of its class, or the universal group for one with none. */
export function weaponProfile(weaponId: string): WeaponGear & { id: string } {
  const cls = WEAPONS[weaponId]?.classId;
  return { ...(cls ? { favours: [cls] } : { group: "universal" as const }), ...WEAPON_GEAR[weaponId], id: weaponId };
}

/** What a piece with this ref is made from: its weapon's profile, its base, or (starting clothes) GARB_PROFILES. Undefined for anything else. */
export function profileOfRef(ref: string): GearProfile | undefined {
  if (Object.hasOwn(GARB_PROFILES, ref)) return GARB_PROFILES[ref];
  const slot = slotOfRef(ref);
  if (!slot) return undefined;
  return slot === "main_hand" ? weaponProfile(ref) : BASES[slot].find((b) => b.ref === ref);
}

/**
 * An item's trait as a saved row keeps it (`traits_json`, null for none), back on the item. Only traits there still
 * are: one taken out of the game since the row was saved is not read back. (`extras_json`, from when gear rolled
 * extras, is no longer read: what a piece adds besides its stats is its type bonus, read from its kind.)
 */
export function savedGear(row: { traits_json?: string | null }): Pick<ItemDef, "traits"> {
  if (!row.traits_json) return {};
  const all = JSON.parse(row.traits_json) as Record<string, number>;
  return madeOf({ traits: Object.fromEntries(Object.entries(all).filter(([k]) => (GEAR_TRAITS as readonly string[]).includes(k))) });
}

/** An item's trait as a row is saved with it (savedGear reads it back): JSON, or null for none. `extras_json` is always null now. */
export function gearColumns(item: Pick<ItemDef, "traits">): { extras_json: null; traits_json: string | null } {
  const { traits } = madeOf(item);
  return { extras_json: null, traits_json: traits ? JSON.stringify(traits) : null };
}

/** Traits as an item keeps them: only when there are any. */
const madeOf = (made: Partial<Pick<GearRoll, "traits">>): Pick<ItemDef, "traits"> => (made.traits && Object.keys(made.traits).length > 0 ? { traits: made.traits } : {});

/**
 * A class's weapon as an item of `tier`, carrying `statBonus` and `made`'s trait. With nothing given, a bare common
 * one of tier 1 (what a stand-in is drawn holding); a hero's own starting weapon is made with stats (starterWeapon).
 */
export function weaponItem(weaponId: string, rarity: Rarity = "common", tier = 1, statBonus: Partial<Stats> = {}, made: Partial<Pick<GearRoll, "traits">> = {}): ItemDef {
  const w = WEAPONS[weaponId];
  return {
    kind: "weapon",
    ref: w.id,
    name: `${RARITY_PREFIX[rarity]}${w.name}`,
    rarity,
    slot: "main_hand",
    statBonus,
    ...madeOf(made),
    tier: tierOf(tier),
    icon: WEAPON_ICON[w.id] ?? "broadsword",
  };
}

/** A weapon of this rarity and tier, made from its profile (spendRating). */
function makeWeapon(rng: Rng, weaponId: string, rarity: Rarity, tier: number): ItemDef {
  const made = spendRating(rng, weaponProfile(weaponId), gearRating(rarityIndex(rarity), tier), rarity);
  return weaponItem(weaponId, rarity, tier, made.statBonus, made);
}

/**
 * Roll one item of `tier` for a hero of `classId`. Pass `slot` to force where it goes (the shop does, to stock one of
 * everything). `minRarity` lifts anything rolled below it. Which weapon or base it is: pickFavoured, among those made
 * in its rarity; a weapon is always one the class can use, a ship's gun included unless `guns` is false (the shop
 * sells only class weapons). What it carries: spent from its gear rating on what its profile allows (spendRating).
 */
export function rollItem(rng: Rng, classId: string, quality: number, tier: number, slot?: Slot, minRarity?: Rarity, guns = true): ItemDef {
  if (!slot) {
    const total = SLOT_WEIGHT.reduce((a, [, w]) => a + w, 0);
    let r = rng.next() * total;
    slot = "amulet";
    for (const [s, w] of SLOT_WEIGHT) {
      r -= w;
      if (r <= 0) {
        slot = s;
        break;
      }
    }
  }
  const rolled = rollRarity(rng, quality);
  // A floor on the rarity lifts the roll without drawing again, so it never changes what follows.
  const rarity = minRarity && rarityIndex(rolled) < rarityIndex(minRarity) ? minRarity : rolled;

  if (slot === "main_hand") {
    const cls = heroClass(classId);
    const usable = (cls ? [...cls.weapons, ...SHIPS_GUNS] : Object.keys(WEAPONS)).filter((id) => guns || !SHIPS_GUNS.includes(id));
    return makeWeapon(rng, pickFavoured(rng, usable.map(weaponProfile), classId).id, rarity, tier);
  }
  const base = pickFavoured(rng, BASES[slot].filter((b) => madeIn(b, rarity)), classId);
  return baseItem(slot, base, rarity, tier, spendRating(rng, base, gearRating(rarityIndex(rarity), tier), rarity));
}

/** Whether a base is ever made in this rarity. */
const madeIn = (b: Base, rarity: Rarity) => rarityIndex(rarity) >= rarityIndex(b.min ?? "common");

/** A piece of armor or a trinket made from one base, carrying what was made for it. */
function baseItem(slot: Exclude<Slot, "main_hand">, base: Base, rarity: Rarity, tier: number, made: GearRoll): ItemDef {
  return {
    kind: kindOfSlot(slot),
    ref: base.ref,
    name: `${RARITY_PREFIX[rarity]}${base.name}`,
    rarity,
    slot,
    statBonus: made.statBonus,
    ...madeOf(made),
    tier: tierOf(tier),
    icon: base.icon,
  };
}

/** The slot a piece of gear goes in, from its ref: a weapon id (content.ts WEAPONS) or an armor or trinket base. Undefined if it is neither. */
export function slotOfRef(ref: string): Slot | undefined {
  if (Object.hasOwn(WEAPONS, ref)) return "main_hand";
  return (Object.keys(BASES) as Exclude<Slot, "main_hand">[]).find((s) => BASES[s].some((b) => b.ref === ref)) ?? GARB.find((g) => g.ref === ref)?.slot;
}

/**
 * One chosen piece of gear, made as a drop would be: `ref` names the weapon or the base. Undefined for a ref that is not gear. For the dev
 * toolbox. `classId` is whose it is for, and makes no difference to what it is.
 */
export function itemOfRef(rng: Rng, _classId: string, ref: string, rarity: Rarity, tier: number): ItemDef | undefined {
  const slot = slotOfRef(ref);
  if (!slot) return undefined;
  if (slot === "main_hand") return makeWeapon(rng, ref, rarity, tier);
  const base = BASES[slot].find((b) => b.ref === ref);
  // Starting clothes are never made this way; a base is never made below its floor.
  if (!base) return undefined;
  if (!madeIn(base, rarity)) rarity = base.min!;
  return baseItem(slot, base, rarity, tier, spendRating(rng, base, gearRating(rarityIndex(rarity), tier), rarity));
}

// ---------- what gear does ----------

export interface Loadout {
  /** Weapon id in the main hand, or null if none is equipped. */
  weapon: string | null;
  bonus: Partial<Stats>;
  /** What their type bonuses add to besides the stats, all told (gearstats.ts GEAR_EXTRAS). */
  extras: Extras;
  /** What the pieces held do by being held (GEAR_PASSIVES), each once. */
  passives: GearPassive[];
}

/**
 * Add up everything a set of equipped items gives: the weapon in hand, their stat points, their type bonuses and what
 * the pieces held do (passiveOf). An off-hand piece alongside a two-handed weapon counts for nothing (equipping never
 * allows it: handsClash).
 */
export function loadoutOf(worn: ItemDef[]): Loadout {
  const twoHanded = worn.some((i) => i.slot === "main_hand" && isTwoHanded(i.ref));
  const equipped = twoHanded ? worn.filter((i) => i.slot !== "off_hand") : worn;
  const passives = [...new Set(equipped.flatMap((i) => passiveOf(i) ?? []))];
  const out: Loadout = { weapon: null, bonus: {}, extras: sumExtras(...equipped.map(typeBonusOf), ...passives.map((p) => GEAR_PASSIVES[p].extras ?? {})), passives };
  for (const item of equipped) {
    if (item.kind === "weapon") out.weapon = item.ref;
    for (const key of STATS) if (item.statBonus[key]) out.bonus[key] = (out.bonus[key] ?? 0) + item.statBonus[key]!;
  }
  return out;
}

/**
 * What a hero is visibly wearing, slot by slot: enough for a client to draw
 * the items on the hero's sprite, and nothing else. It also carries how the
 * hero chose to look (appearance.ts), so wherever a hero is drawn in their
 * gear they are drawn as themselves.
 */
export type Outfit = Partial<Record<Slot, { icon: string; ref: string; rarity: Rarity }>> & { appearance?: Appearance };

/** One piece a hero wears, as the combat metrics keep it (zone/metrics.ts): what it is, how strong, and what it gives. */
export interface WornPiece {
  slot: Slot;
  ref: string;
  name: string;
  rarity: Rarity;
  tier: number;
  stats: Partial<Stats>;
  upgrades?: number;
  traits?: Traits;
  hidden?: boolean;
}

/** Every piece a hero wears, shown or hidden. */
export const wornOf = (equipped: readonly ItemDef[]): WornPiece[] =>
  equipped.map((i) => ({
    slot: i.slot, ref: i.ref, name: i.name, rarity: i.rarity, tier: i.tier, stats: { ...i.statBonus },
    ...(i.upgrades ? { upgrades: i.upgrades } : {}), ...(i.traits ? { traits: { ...i.traits } } : {}), ...(i.hidden ? { hidden: true } : {}),
  }));

export function outfitOf(equipped: ItemDef[]): Outfit {
  const out: Outfit = {};
  // Hidden gear is worn for what it does, not for how it looks. What is in the hands is always shown.
  for (const item of equipped) if (!(item.hidden && canHide(item.slot))) out[item.slot] = { icon: item.icon, ref: item.ref, rarity: item.rarity };
  return out;
}

/**
 * Stable string for an outfit, for caching whatever is drawn from it. A piece is drawn from its ref (and, for a
 * class's own clothes or a lantern helm, its icon), so both are in it: two bases can share an icon.
 */
export function outfitKey(outfit: Outfit | undefined): string {
  if (!outfit) return "";
  return SLOTS.map((s) => (outfit[s] ? `${outfit[s]!.ref}/${outfit[s]!.icon}:${outfit[s]!.rarity[0]}` : "-")).join(",") + (outfit.appearance ? `|${appearanceKey(outfit.appearance)}` : "");
}

/** How many tiers above their own level a hero can wear gear of. */
export const TIER_REACH = 2;

/** A tier as it is kept: a whole number, 1 at the least. */
export const tierOf = (tier: number): number => Math.max(1, Math.floor(Number.isFinite(tier) ? tier : 1));

/** Whether a hero of `level` can wear gear of `tier`: up to TIER_REACH above their level, any at all at the top level (MAX_LEVEL). */
export const canWearTier = (tier: number, level: number): boolean => atMaxLevel(level) || tier <= level + TIER_REACH;

/** The hero level a piece of `tier` can be worn from. */
export const levelForTier = (tier: number): number => Math.max(1, tier - TIER_REACH);

/** Why a hero cannot equip an item, or null if they can. */
export function equipProblem(item: ItemDef, classId: string, level: number): string | null {
  if (!canWearTier(item.tier, level)) return `Tier ${item.tier}: wearable from level ${levelForTier(item.tier)}`;
  const only = item.kind === "weapon" ? WEAPONS[item.ref]?.classId : undefined;
  if (only && only !== classId) return `Only a ${heroClass(only)?.name ?? "different class"} can use this`;
  return null;
}

// ---------- prices and the shop ----------

const RARITY_PRICE = [20, 45, 100, 220, 500];

/**
 * A piece's gear budget: the rating its rarity and tier give it to spend on its stats (gearRating), and a point more
 * for each step the smithy has taken it (each adds a stat point, smithy.ts).
 */
export const gearBudget = (item: Pick<ItemDef, "rarity" | "tier" | "upgrades">): number => gearRating(rarityIndex(item.rarity), item.tier) + (item.upgrades ?? 0);

/** How a piece stands against what is in its slot now (gearVerdict). */
export type GearVerdict = "UPGRADE" | "DOWNGRADE" | "SIDEGRADE" | "SAME";

/**
 * How `candidate` stands against `current` (what is in its slot now, or null for nothing), by their gear budgets
 * (gearBudget) and rarities: better in one and worse in neither is an upgrade, worse in one and better in neither a
 * downgrade, better in one and worse in the other a sidegrade. Alike in both: the same piece, or else a sidegrade
 * (other stats, another trait). Anything is an upgrade on an empty slot.
 */
export function gearVerdict(candidate: ItemDef, current: ItemDef | null): GearVerdict {
  if (!current) return "UPGRADE";
  const budget = Math.sign(gearBudget(candidate) - gearBudget(current));
  const rarity = Math.sign(rarityIndex(candidate.rarity) - rarityIndex(current.rarity));
  if (budget >= 0 && rarity >= 0 && budget + rarity > 0) return "UPGRADE";
  if (budget <= 0 && rarity <= 0 && budget + rarity < 0) return "DOWNGRADE";
  if (budget !== 0 || rarity !== 0) return "SIDEGRADE";
  const alike = (item: ItemDef) => JSON.stringify([item.ref, item.slot, STAT_KEYS.map((k) => item.statBonus[k] ?? 0), Object.entries(item.traits ?? {}).sort()]);
  return alike(candidate) === alike(current) ? "SAME" : "SIDEGRADE";
}

/** What a piece costs at the stall: by its rarity, and 10 for each point of gear rating it carries (ratingSpent). */
export function itemPrice(item: ItemDef): number {
  return Math.round(RARITY_PRICE[rarityIndex(item.rarity)] + ratingSpent(item) * 10);
}

/** What the market stall pays for an item. */
export function sellPrice(item: ItemDef): number {
  return Math.floor(itemPrice(item) * 0.3);
}

export interface ShopEntry {
  index: number;
  item: ItemDef;
  price: number;
}

/**
 * The market stall's stock for one player on one day: one item per slot,
 * the last two a tier above the buyer's level. Deterministic in the seed, so the
 * server can re-derive it to check a purchase instead of storing it.
 */
export function shopStock(seed: string, classId: string, level: number): ShopEntry[] {
  const rng = makeRng(seedFromString(`shop|${seed}`));
  return SLOTS.map((slot, index) => {
    const item = rollItem(rng, classId, 0.3, index >= SLOTS.length - 2 ? level + 1 : level, slot, undefined, false);
    return { index, item, price: itemPrice(item) };
  });
}
