// The armor and trinket bases that can be made, slot by slot: what each is called, drawn as and made of, its profile, and
// what it does held in the off hand. The slot's own traits (the ones the named pieces are named for) are added to each
// base's shape's pool here.

import { HERO_CLASSES } from "../content";
import type { GearMaterial, Slot } from "./item";
import type { GearPassive } from "./passives";
import { type GearProfile, SHAPE_TRAIT_ROLE, shaped, TRAIT_ROLES } from "./profile";
import { type Rarity, rarityIndex } from "./rarity";
import { comesAt, type GearTrait, traitPool } from "./traits";

/** An armor or trinket base: what it is called and drawn as, and what pieces of it can be made with (GearProfile). */
export interface Base extends GearProfile {
  ref: string;
  /** What it is made of (GearMaterial). */
  material: GearMaterial;
  name: string;
  icon: string;
  /** The lowest rarity it is ever made in. */
  min?: Rarity;
  /** What it does held in the off hand (GEAR_PASSIVES). Only for off-hand bases. */
  offhandPassive?: GearPassive;
}

/**
 * Body armor: +2 Defence, a point more from epic up. Armor and clothing differ only in their type bonus: which classes
 * a piece favours comes from its shape (gear/profile.ts shaped), and the shapes worn by the Paladin and the Warden are
 * made as armor in the body, head and legs.
 */
const ARMOR: GearProfile = { typeBonus: { defence: [2, 2, 2, 3, 3] } };

/** Body clothing: +1 Defence, a point more from epic up, and +1 to saves. */
const CLOTHING: GearProfile = { typeBonus: { defence: [1, 1, 1, 2, 2], saves: 1 } };

/** A helmet (armor on the head): +1 Defence, and +1 to saves from epic up. */
const HELMET: GearProfile = { typeBonus: { defence: 1, saves: [0, 0, 0, 1, 1] } };

/** A hat (clothing on the head): +1 to saves, a point more from epic up. */
const HAT: GearProfile = { typeBonus: { saves: [1, 1, 1, 2, 2] } };

/** Greaves (armor on the legs): +1 Defence, a point more from epic up. */
const GREAVES: GearProfile = { typeBonus: { defence: [1, 1, 1, 2, 2] } };

/** Pants (clothing on the legs): +1 to saves and +1 Initiative, a point more Initiative from epic up. */
const PANTS: GearProfile = { typeBonus: { saves: 1, initiative: [1, 1, 1, 2, 2] } };

/** Heavy boots: +1 to saves and +1 Initiative, a point more Initiative from epic up. */
const HEAVY_BOOTS: GearProfile = { typeBonus: { saves: 1, initiative: [1, 1, 1, 2, 2] } };

/** Shoes: +2 Initiative, a point more from epic up. */
const SHOES: GearProfile = { typeBonus: { initiative: [2, 2, 2, 3, 3] } };

/** A trinket (a ring or an amulet): +1 to saves from epic up, nothing below. */
const TRINKET: GearProfile = { typeBonus: { saves: [0, 0, 0, 1, 1] } };

/** A crown: +2 to saves, favoured by every class. */
const CROWN: GearProfile = { typeBonus: { saves: 2 }, favours: HERO_CLASSES.map((c) => c.id) };

/** A shield: +2 Defence, and its passive (GEAR_PASSIVES shield). */
const SHIELD: Partial<Base> = { typeBonus: { defence: 2 }, offhandPassive: "shield" };

/**
 * Every armor and trinket base, by slot. Each is made in one of the shapes (gear/profile.ts GEAR_SHAPES), which sets its
 * stats and the classes it favours; every slot has a base of every shape that can be worn there (gear.test.ts checks
 * each class has three it can find from common). The pieces that come only at a rarer floor, with the trait they are
 * named for, are on top of those.
 */
const BASE_DEFS: Record<Exclude<Slot, "main_hand">, Base[]> = {
  off_hand: [
    { ref: "seawall_shield", material: "iron", name: "Seawall Shield", icon: "shield", shape: "str_vit", ...SHIELD },
    { ref: "buckler", material: "wood", name: "Barrel-Lid Buckler", icon: "round-shield", shape: "vit_str", ...SHIELD },
    { ref: "hatch_shield", material: "wood", name: "Hatch-Cover Shield", icon: "hatch-shield", shape: "str_vit_even", ...SHIELD },
    { ref: "signal_lantern", material: "glass", name: "Signal Lantern", icon: "signal-lantern", shape: "wis_vit", offhandPassive: "lamplight", typeBonus: { saves: [2, 2, 2, 3, 3] } },
    { ref: "lifebuoy", material: "cloth", name: "Lifebuoy", icon: "lifebuoy", shape: "vit_wis", offhandPassive: "man_overboard", typeBonus: { throw_range: 1 } },
    { ref: "conch", material: "bone", name: "Conch Shell", icon: "conch", shape: "wis_agi", offhandPassive: "hard_shell", typeBonus: { saves: [2, 2, 2, 3, 3] } },
    { ref: "spyglass", material: "glass", name: "Spyglass", icon: "spyglass", shape: "wis_int", offhandPassive: "far_sight", typeBonus: { throw_range: 1 } },
    { ref: "bottled_storm", material: "glass", name: "Bottled Storm", icon: "bottled-storm", shape: "int_dex", offhandPassive: "static_charge", typeBonus: { save_dc: [2, 2, 2, 3, 3] } },
    { ref: "doubloon", material: "precious_metal", name: "Cursed Doubloon", icon: "cursed-doubloon", shape: "dex_int", offhandPassive: "davy_jones", typeBonus: { save_dc: [2, 2, 2, 3, 3] } },
    { ref: "message_bottle", material: "glass", name: "Message in a Bottle", icon: "message-bottle", shape: "int_vit", offhandPassive: "second_wind", typeBonus: { save_dc: [2, 2, 2, 3, 3] } },
    { ref: "tambourine", material: "wood", name: "Tambourine", icon: "tambourine", shape: "int_agi", offhandPassive: "keep_the_beat", typeBonus: { saves: [1, 1, 1, 2, 2], save_dc: [1, 1, 1, 2, 2] } },
    { ref: "hand_drum", material: "wood", name: "Hand Drum", icon: "hand-drum", shape: "agi_int", offhandPassive: "keep_the_beat", typeBonus: { saves: [1, 1, 1, 2, 2], save_dc: [1, 1, 1, 2, 2] } },
  ],
  body: [
    { ref: "hauberk", material: "iron", name: "Hauberk of Calm Seas", icon: "chest-armor", shape: "str_vit", ...ARMOR },
    // The diving set (with the Diving Helm): riveted iron and brass, as worn on the sea floor.
    { ref: "diving_plate", material: "iron", name: "Diver's Plate", icon: "diving-plate", shape: "vit_str", ...ARMOR },
    { ref: "brigandine", material: "fur", name: "Boarding Brigandine", icon: "brigandine", shape: "str_vit_even", ...ARMOR },
    { ref: "keepers_coat", material: "cloth", name: "Lightkeeper's Coat", icon: "keepers-coat", shape: "wis_vit", ...CLOTHING },
    { ref: "gambeson", material: "cloth", name: "Quilted Gambeson", icon: "gambeson", shape: "vit_wis", ...ARMOR },
    { ref: "kelp_robe", material: "cloth", name: "Kelpweave Robe", icon: "kelp-robe", shape: "wis_agi", ...CLOTHING },
    { ref: "star_robe", material: "cloth", name: "Stargazer's Robe", icon: "star-robe", shape: "int_wis", ...CLOTHING },
    { ref: "storm_mantle", material: "cloth", name: "Stormcaller's Mantle", icon: "storm-mantle", shape: "int_dex", ...CLOTHING },
    { ref: "frock_coat", material: "cloth", name: "Smuggler's Frock Coat", icon: "frock-coat", shape: "dex_int", ...CLOTHING },
    { ref: "greatcoat", material: "cloth", name: "Oilskin Greatcoat", icon: "oilskin-coat", shape: "int_vit", ...CLOTHING },
    { ref: "doublet", material: "cloth", name: "Minstrel's Doublet", icon: "doublet", shape: "int_agi", ...CLOTHING },
    { ref: "jersey", material: "cloth", name: "Striped Jersey", icon: "striped-jersey", shape: "agi_int", ...CLOTHING },
    { ref: "jerkin", material: "fur", name: "Leather Jerkin", icon: "leather-jerkin", shape: "dex_agi", ...CLOTHING },
    { ref: "stoker_apron", material: "fur", name: "Stoker's Apron", icon: "stoker-apron", shape: "vit_wis", ...CLOTHING, min: "rare", trait: "fireproof" },
    { ref: "barnacle_mail", material: "iron", name: "Barnacle Mail", icon: "barnacle-mail", shape: "vit_str", ...ARMOR, min: "epic", trait: "thorns" },
    { ref: "ghostsail", material: "cloth", name: "Ghostsail Cloak", icon: "ghostsail-cloak", shape: "agi_dex", ...CLOTHING, min: "legendary", trait: "ghostly" },
  ],
  helmet: [
    { ref: "boarding_helm", material: "iron", name: "Boarding Helm", icon: "boarding-helm", shape: "str_vit", ...HELMET },
    { ref: "diving_helm", material: "iron", name: "Diving Helm", icon: "heavy-helm", shape: "vit_str", ...HELMET },
    { ref: "kettle_helm", material: "iron", name: "Kettle Helm", icon: "kettle-helm", shape: "str_vit_even", ...HELMET },
    { ref: "keepers_cap", material: "cloth", name: "Lightkeeper's Cap", icon: "keepers-cap", shape: "wis_vit", ...HAT },
    { ref: "souwester", material: "cloth", name: "Sou'wester", icon: "souwester", shape: "vit_wis", ...HAT },
    { ref: "sun_hat", material: "cloth", name: "Straw Sun Hat", icon: "sun-hat", shape: "wis_agi", ...HAT },
    { ref: "tricorn", material: "fur", name: "Tricorn", icon: "tricorn", shape: "wis_int", ...HAT },
    { ref: "visor", material: "glass", name: "Spyglass Visor", icon: "brutal-helm", shape: "int_wis", ...HAT },
    { ref: "hood", material: "cloth", name: "Squall Hood", icon: "hood", shape: "int_dex", ...HAT },
    { ref: "cowl", material: "cloth", name: "Smuggler's Cowl", icon: "smugglers-cowl", shape: "dex_int", ...HAT },
    { ref: "watch_cap", material: "cloth", name: "Watch Cap", icon: "watch-cap", shape: "int_vit", ...HAT },
    { ref: "feathered_cap", material: "cloth", name: "Feathered Cap", icon: "feathered-cap", shape: "int_agi", ...HAT },
    { ref: "beret", material: "cloth", name: "Shanty Beret", icon: "shanty-beret", shape: "agi_int", ...HAT },
    { ref: "bandana", material: "cloth", name: "Bandana", icon: "bandana", shape: "dex_agi", ...HAT },
    // A hat, and Initiative on top: +1 at uncommon, a point more each rarity up.
    { ref: "lookout_cap", material: "cloth", name: "Lookout's Cap", icon: "lookout-cap", min: "uncommon", shape: "agi_dex", ...HAT, typeBonus: { ...HAT.typeBonus, initiative: [0, 1, 2, 3, 4] } },
    { ref: "miners_lamp", material: "glass", name: "Miner's Lamp", icon: "miners-lamp", min: "uncommon", shape: "str_vit", ...HELMET, trait: "lamp" },
    { ref: "storm_crown", material: "precious_metal", name: "Storm Crown", icon: "storm-crown", min: "legendary", stats: { str: "medium", int: "medium", vit: "medium", agi: "medium", dex: "medium", wis: "medium" }, ...CROWN, trait: "clear_head" },
  ],
  legs: [
    { ref: "tassets", material: "iron", name: "Plated Tassets", icon: "plated-tassets", shape: "str_vit", ...GREAVES },
    { ref: "greaves", material: "iron", name: "Deckhand Greaves", icon: "armored-pants", shape: "vit_str", ...GREAVES },
    { ref: "chausses", material: "iron", name: "Mail Chausses", icon: "mail-chausses", shape: "str_vit_even", ...GREAVES },
    { ref: "oilskin_trousers", material: "cloth", name: "Oilskin Trousers", icon: "oilskin-trousers", shape: "wis_vit", ...PANTS },
    { ref: "sea_legs", material: "cloth", name: "Sea-Legs Slops", icon: "sea-legs", min: "rare", shape: "vit_wis", ...GREAVES, trait: "steady" },
    { ref: "kelp_greaves", material: "cloth", name: "Kelpwoven Greaves", icon: "kelpwoven-greaves", shape: "vit_wis", ...GREAVES },
    { ref: "waders", material: "fur", name: "Tidepool Waders", icon: "tidepool-waders", shape: "wis_agi", ...PANTS },
    { ref: "star_hose", material: "cloth", name: "Astronomer's Hose", icon: "star-hose", shape: "int_wis", ...PANTS },
    { ref: "storm_trousers", material: "cloth", name: "Stormcloth Trousers", icon: "stormcloth-trousers", shape: "int_dex", ...PANTS },
    { ref: "diving_legs", material: "iron", name: "Riveted Leggings", icon: "riveted-leggings", shape: "dex_int", ...PANTS },
    { ref: "padded_trousers", material: "cloth", name: "Padded Trousers", icon: "padded-trousers", shape: "int_vit", ...PANTS },
    { ref: "trousers", material: "cloth", name: "Sailcloth Trousers", icon: "sailcloth-trousers", shape: "int_agi", ...PANTS },
    { ref: "kilt", material: "cloth", name: "Kilt", icon: "kilt", shape: "agi_int", ...PANTS },
    { ref: "breeches", material: "cloth", name: "Striped Breeches", icon: "striped-breeches", shape: "dex_agi", ...PANTS },
    { ref: "chaps", material: "fur", name: "Leather Chaps", icon: "leather-chaps", shape: "agi_dex", ...PANTS },
    { ref: "pathfinders", material: "cloth", name: "Pathfinder's Breeches", icon: "pathfinder-breeches", min: "uncommon", shape: "vit_wis", ...PANTS, trait: "trailblazer" },
    { ref: "windrunners", material: "cloth", name: "Windrunner Leggings", icon: "windrunner-leggings", min: "legendary", shape: "agi_dex", ...PANTS, trait: "freedom_of_movement" },
  ],
  boots: [
    { ref: "boots", material: "fur", name: "Sea Boots", icon: "boots", shape: "str_vit", ...HEAVY_BOOTS },
    { ref: "lead_boots", material: "iron", name: "Lead Boots", icon: "lead-boots", shape: "vit_str", ...HEAVY_BOOTS },
    { ref: "cleats", material: "iron", name: "Ice Cleats", icon: "ice-cleats", min: "epic", trait: "sure_footed", shape: "str_vit_even", ...HEAVY_BOOTS },
    { ref: "dock_boots", material: "fur", name: "Dockhand's Boots", icon: "dockhands-boots", shape: "str_vit_even", ...HEAVY_BOOTS },
    { ref: "wading_boots", material: "fur", name: "Wading Boots", icon: "wading-boots", shape: "wis_vit", ...HEAVY_BOOTS },
    { ref: "hobnails", material: "fur", name: "Hobnail Boots", icon: "hobnail-boots", shape: "vit_wis", ...HEAVY_BOOTS },
    { ref: "reef_walkers", material: "fur", name: "Reef Walkers", icon: "reef-walkers", shape: "wis_agi", ...SHOES },
    { ref: "sandals", material: "cloth", name: "Rope Sandals", icon: "rope-sandals", shape: "int_wis", ...SHOES },
    { ref: "slippers", material: "cloth", name: "Storm Slippers", icon: "storm-slippers", shape: "int_dex", ...SHOES },
    { ref: "treads", material: "fur", name: "Gangplank Treads", icon: "treads", shape: "dex_int", ...SHOES },
    { ref: "felt_boots", material: "cloth", name: "Felt Boots", icon: "felt-boots", shape: "int_vit", ...SHOES },
    { ref: "dancing_shoes", material: "fur", name: "Dancing Shoes", icon: "dancing-shoes", shape: "int_agi", ...SHOES },
    { ref: "clogs", material: "wood", name: "Cork Clogs", icon: "cork-clogs", shape: "agi_int", ...SHOES },
    { ref: "buckled_shoes", material: "fur", name: "Buckled Shoes", icon: "buckled-shoes", shape: "dex_agi", ...SHOES },
    { ref: "springheels", material: "fur", name: "Springheel Boots", icon: "springheel-boots", min: "rare", trait: "spring_heels", shape: "agi_int", ...SHOES },
    { ref: "couriers", material: "fur", name: "Courier's Shoes", icon: "courier-shoes", min: "rare", trait: "swift", shape: "agi_dex", ...SHOES },
    { ref: "sneaks", material: "fur", name: "Soft-Sole Sneaks", icon: "soft-sneaks", min: "legendary", trait: "light_step", shape: "dex_agi", ...SHOES },
    { ref: "cloudsteps", material: "cloth", name: "Cloudstep Boots", icon: "cloudstep-boots", min: "legendary", trait: "hover", stats: { agi: "medium", vit: "medium", wis: "medium" }, ...SHOES, favours: HERO_CLASSES.map((c) => c.id) },
    { ref: "phase_treads", material: "fur", name: "Phase Treads", icon: "phase-treads", min: "legendary", trait: "blink", shape: "agi_dex", ...SHOES },
  ],
  ring: [
    { ref: "chain_ring", material: "iron", name: "Anchor-Chain Ring", icon: "chain-ring", shape: "str_vit", ...TRINKET },
    { ref: "hawser_ring", material: "iron", name: "Hawser Ring", icon: "hawser-ring", shape: "vit_str", ...TRINKET },
    { ref: "signet", material: "precious_metal", name: "Bosun's Signet", icon: "signet-ring", shape: "str_vit_even", ...TRINKET },
    { ref: "ring", material: "precious_metal", name: "Ring of Steady Tides", icon: "ring", shape: "wis_vit", ...TRINKET },
    { ref: "whalebone_ring", material: "bone", name: "Whalebone Ring", icon: "whalebone-ring", shape: "vit_wis", ...TRINKET },
    { ref: "coral_ring", material: "bone", name: "Coral Ring", icon: "coral-ring", shape: "wis_agi", ...TRINKET },
    { ref: "bands", material: "iron", name: "Mooring Bands", icon: "linked-rings", shape: "int_wis", ...TRINKET },
    { ref: "stormglass_ring", material: "glass", name: "Storm-Glass Ring", icon: "stormglass-ring", shape: "int_dex", ...TRINKET },
    { ref: "cutpurse_ring", material: "precious_metal", name: "Cutpurse's Ring", icon: "cutpurse-ring", shape: "dex_int", ...TRINKET },
    { ref: "seaglass_ring", material: "glass", name: "Sea-Glass Ring", icon: "seaglass-ring", shape: "int_vit", ...TRINKET },
    { ref: "fiddlers_ring", material: "precious_metal", name: "Fiddler's Ring", icon: "fiddlers-ring", shape: "int_agi", ...TRINKET },
    { ref: "hornpipe_band", material: "precious_metal", name: "Hornpipe Band", icon: "hornpipe-bands", shape: "agi_int", ...TRINKET },
    { ref: "knot_ring", material: "precious_metal", name: "Sailor's Knot Ring", icon: "knot-ring", shape: "dex_agi", ...TRINKET },
  ],
  amulet: [
    { ref: "badge", material: "precious_metal", name: "Harbormaster's Badge", icon: "crowned-heart", shape: "str_vit", ...TRINKET },
    { ref: "ballast_pendant", material: "iron", name: "Ballast-Stone Pendant", icon: "ballast-stone", shape: "vit_str", ...TRINKET },
    { ref: "anchor_pendant", material: "iron", name: "Anchor Pendant", icon: "anchor-pendant", shape: "str_vit_even", ...TRINKET },
    { ref: "lighthouse_key", material: "iron", name: "Lighthouse Key", icon: "key", shape: "wis_vit", ...TRINKET },
    { ref: "shell_necklace", material: "bone", name: "Shell Necklace", icon: "shell-necklace", shape: "vit_wis", ...TRINKET },
    { ref: "driftwood_charm", material: "wood", name: "Driftwood Charm", icon: "driftwood-charm", shape: "wis_agi", ...TRINKET },
    { ref: "star_locket", material: "precious_metal", name: "Star-Chart Locket", icon: "star-locket", shape: "wis_int", ...TRINKET },
    { ref: "storm_pendant", material: "glass", name: "Storm Pendant", icon: "storm-pendant", shape: "int_dex", ...TRINKET },
    { ref: "compass", material: "precious_metal", name: "Smuggler's Compass", icon: "compass", shape: "dex_int", ...TRINKET },
    { ref: "scrimshaw", material: "bone", name: "Scrimshaw Pendant", icon: "scrimshaw", shape: "int_vit", ...TRINKET },
    { ref: "tin_whistle", material: "iron", name: "Tin Whistle", icon: "tin-whistle", shape: "int_agi", ...TRINKET },
    { ref: "medallion", material: "precious_metal", name: "Sailor's Medallion", icon: "medallion", shape: "agi_int", ...TRINKET },
    { ref: "lanyard", material: "cloth", name: "Lucky Lanyard", icon: "gem-chain", shape: "agi_dex", ...TRINKET },
  ],
};

/**
 * What a base in each slot can have on top of its shape's trait pool (gear/profile.ts SHAPE_TRAIT_ROLE): the traits the
 * named pieces of that slot are named for (any boots may have Spring heels, any hat Lamp), and Resurrection on the
 * body and the neck, Martyr on the neck, Resolute on the head, Evasive on the feet, Throwing Arm on a ring. A slot set
 * to `null` has no traits at all, not even its shape's: an off-hand piece's passive is what it adds instead.
 */
const SLOT_TRAITS: Record<Exclude<Slot, "main_hand">, readonly GearTrait[] | null> = {
  off_hand: null,
  body: ["fireproof", "thorns", "ghostly", "resurrection"],
  helmet: ["lamp", "clear_head", "resolute"],
  legs: ["steady", "trailblazer", "freedom_of_movement"],
  boots: ["spring_heels", "swift", "light_step", "sure_footed", "hover", "blink", "evasive", "alert"],
  ring: ["throwing_arm"],
  amulet: ["resurrection", "martyr"],
};

/** A base's trait pool: its own `traits` if it names them, else its shape's pool and its slot's (SLOT_TRAITS). None for a base with no shape, or in a slot with none. */
function baseTraits(slot: Exclude<Slot, "main_hand">, base: Base): Base {
  if (SLOT_TRAITS[slot] === null) return { ...base, traits: {} };
  if (base.traits || !base.shape) return base;
  return { ...base, traits: traitPool(TRAIT_ROLES[SHAPE_TRAIT_ROLE[base.shape]], SLOT_TRAITS[slot]) };
}

/** BASE_DEFS with each base's shape worked out into its stats, the classes it favours (gear/profile.ts shaped) and its trait pool (baseTraits). */
export const BASES = Object.fromEntries(Object.entries(BASE_DEFS).map(([slot, bases]) => [slot, bases.map((b) => shaped(baseTraits(slot as Exclude<Slot, "main_hand">, b)))])) as Record<Exclude<Slot, "main_hand">, Base[]>;

/** Every armor and trinket base, for the content catalogue. Read-only: the rules use BASES. */
export const GEAR_BASES: readonly Base[] = Object.values(BASES).flat();

/** Whether a base is ever made in this rarity: from its floor (`min`), and for one named for a trait, only where that trait comes (gear/traits.ts comesAt). */
export const madeIn = (b: Base, rarity: Rarity) => rarityIndex(rarity) >= rarityIndex(b.min ?? "common") && (!b.trait || comesAt(b.trait, rarity));
