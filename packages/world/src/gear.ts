// Gear: equipment slots, rarities, item generation and prices.
//
// An item is one of three kinds. A weapon goes in the main hand and decides
// which abilities a hero has. Armor goes in the off hand, body, helmet and
// legs; trinkets in the boots, ring and amulet slots. Whatever the kind, what
// a piece gives is stat points (and, for some bases, a power of its own):
// gear has no numbers of its own that are not stats. Rarity and its tier set
// how many points it carries (gearPoints). A piece's tier is the level it was
// made for, with no top to it; a hero wears gear up to TIER_REACH tiers above
// their level, and any tier at all once they are as high as heroes go.

import { appearanceKey, type Appearance } from "./appearance";
import { LEVELUP_AUTO_ALLOC, type StatKey, type Stats } from "@gantt-quest/core";
import { WEAPONS, heroClass } from "./content";
import { atMaxLevel } from "./progression";
import { makeRng, seedFromString, type Rng } from "./rng";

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
   * How strong a piece it is: the level it was made for (a drop takes the finder's level, the market a buyer's), 1
   * and up with no top. It sets its stat points (gearPoints) and who can wear it (equipProblem, TIER_REACH).
   */
  tier: number;
  icon: string;
  /** Steps of work at the smithy, each already counted in `statBonus` (smithyStat). Absent or 0 for untouched gear. */
  upgrades?: number;
  /** Worn but not drawn: it still counts for everything, but the hero is shown without it. */
  hidden?: boolean;
  /**
   * How strong this piece's power is (GearPerk, from its base), rolled when it was made: "Jump reaches 2 hexes
   * farther". Only for a base whose power has a number (PERK_RANGE); absent for every other item.
   */
  perkAmount?: number;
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
  // Signature weapons, each with an icon of its own (saved items were moved over by migration 0031).
  ballast_flail: "ballast-flail",
  barometer_rod: "barometer-rod",
  gaff_hook: "gaff-hook",
  coral_staff: "coral-staff",
  ships_bell: "ships-bell",
  astrolabe: "astrolabe",
  boarding_pike: "boarding-pike",
  bilge_chalice: "bilge-chalice",
};

export interface Base {
  ref: string;
  name: string;
  icon: string;
  /** The lowest rarity it is ever made in: a piece with a power is only found rare or better. */
  min?: Rarity;
  /** What it does besides its stats, the same for every piece of this base (how strong is rolled: perkAmount). */
  perk?: GearPerk;
}

// ---------- powers of gear ----------

/**
 * What a piece of gear can do besides carrying stats. It belongs to the base (every pair of Cloudstep Boots
 * hovers), so it is looked up from the item's ref and never saved; how strong it is, for the powers that have a
 * number, is rolled per item and saved (ItemDef.perkAmount).
 */
export type GearPerk =
  | "hover" | "sure_footed" | "long_jump" | "blink" | "swift" | "light_step"
  | "quick" | "lamp" | "clear_head"
  | "fireproof" | "thorns" | "ghostly"
  | "steady" | "trailblazer" | "fleet";

/** The strength of each power that has one, by rarity index: the lowest and highest a piece can roll. */
const PERK_RANGE: Partial<Record<GearPerk, (ri: number) => [number, number]>> = {
  // Extra hexes of jump reach.
  long_jump: (ri) => (ri >= 4 ? [2, 2] : ri === 3 ? [1, 2] : [1, 1]),
  // Extra hexes per AP of walking.
  swift: (ri) => (ri >= 4 ? [1, 2] : [1, 1]),
  // How far a blink reaches.
  blink: () => [5, 7],
  // Added to going first.
  quick: (ri) => [Math.min(3, ri), Math.min(4, ri + 1)],
  // Damage dealt back to whoever hits in melee.
  thorns: (ri) => (ri >= 4 ? [3, 4] : [2, 3]),
  // Attacks that miss at the start of each fight.
  ghostly: () => [1, 2],
  // Free hexes of walking at the start of each turn.
  fleet: () => [1, 2],
};

/** What each power is called and says on an item, with the piece's own number in it. Plain words for players. */
export const PERK_INFO: Record<GearPerk, { name: string; blurb: (n: number) => string }> = {
  hover: { name: "Hover", blurb: () => "Floats above the ground: nothing on it touches you but fire, and oil and slime don't slow you" },
  sure_footed: { name: "Sure-footed", blurb: () => "Never slip on ice, and oil and slime don't slow you" },
  long_jump: { name: "Spring heels", blurb: (n) => `Jump reaches ${n} ${n === 1 ? "hex" : "hexes"} farther and costs 1 AP less` },
  blink: { name: "Blink", blurb: (n) => `Jump can teleport you up to ${n} hexes for ${BLINK_AP} AP, past anything in the way` },
  swift: { name: "Swift", blurb: (n) => `Each AP of walking carries you ${n} ${n === 1 ? "hex" : "hexes"} farther` },
  light_step: { name: "Light step", blurb: () => "Walking away from an enemy draws no free attack" },
  quick: { name: "Quick off the mark", blurb: (n) => `+${n} to going first in a fight` },
  lamp: { name: "Lamp", blurb: () => "Lights the dark around you, like a lantern that never burns down" },
  clear_head: { name: "Clear head", blurb: () => "Can't be Stunned" },
  fireproof: { name: "Fireproof", blurb: () => "Can't be set Burning (fire on the ground still scorches as you cross)" },
  thorns: { name: "Thorns", blurb: (n) => `Enemies that hit you in melee take ${n} damage` },
  ghostly: { name: "Ghostly", blurb: (n) => (n === 1 ? "The first attack against you each fight misses" : `The first ${n} attacks against you each fight miss`) },
  steady: { name: "Steady", blurb: () => "Can't be knocked Prone" },
  trailblazer: { name: "Trailblazer", blurb: () => "Forest and hills cost no extra walking" },
  fleet: { name: "Fleet", blurb: (n) => `Can't be Slowed, and each turn starts with ${n} free ${n === 1 ? "hex" : "hexes"} of walking` },
};

/** What a blink through Phase Treads costs. */
export const BLINK_AP = 3;

/** The power gear of this ref has, if any. */
export function perkOfRef(ref: string): GearPerk | undefined {
  return BASE_BY_REF.get(ref)?.perk;
}

/** The strength of a piece's power: its rolled amount, or the lowest it could be for an item saved without one. 1 for a power with no number. */
export function perkAmount(item: Pick<ItemDef, "ref" | "rarity" | "perkAmount">): number {
  const perk = perkOfRef(item.ref);
  const range = perk && PERK_RANGE[perk];
  if (!range) return 1;
  return item.perkAmount ?? range(rarityIndex(item.rarity))[0];
}

/** The power a piece has and how it reads on it ("Spring heels: Jump reaches 2 hexes farther…"), or null. */
export function perkLine(item: Pick<ItemDef, "ref" | "rarity" | "perkAmount">): { perk: GearPerk; name: string; blurb: string } | null {
  const perk = perkOfRef(item.ref);
  if (!perk) return null;
  return { perk, name: PERK_INFO[perk].name, blurb: PERK_INFO[perk].blurb(perkAmount(item)) };
}

/** Powers a hero has from what they wear, with each one's strength (1 for a power with no number). Hidden gear counts: it is worn for what it does. */
export type Perks = Partial<Record<GearPerk, number>>;

export function perksOf(worn: ItemDef[]): Perks {
  const out: Perks = {};
  for (const item of worn) {
    const perk = perkOfRef(item.ref);
    if (perk) out[perk] = Math.max(out[perk] ?? 0, perkAmount(item));
  }
  return out;
}

const BASES: Record<Exclude<Slot, "main_hand">, Base[]> = {
  off_hand: [
    { ref: "buckler", name: "Barrel-Lid Buckler", icon: "round-shield" },
    { ref: "firewall", name: "Seawall Shield", icon: "shield" },
  ],
  body: [
    { ref: "hauberk", name: "Hauberk of Calm Seas", icon: "chest-armor" },
    { ref: "greatcoat", name: "Oilskin Greatcoat", icon: "oilskin-coat" },
    // The diving set (with the Diving Helm): riveted iron and brass, as worn on the sea floor.
    { ref: "diving_plate", name: "Diver's Plate", icon: "diving-plate" },
    { ref: "jersey", name: "Striped Jersey", icon: "striped-jersey" },
    { ref: "jerkin", name: "Leather Jerkin", icon: "leather-jerkin" },
    { ref: "gambeson", name: "Quilted Gambeson", icon: "gambeson" },
    { ref: "stoker_apron", name: "Stoker's Apron", icon: "stoker-apron", min: "rare", perk: "fireproof" },
    { ref: "barnacle_mail", name: "Barnacle Mail", icon: "barnacle-mail", min: "epic", perk: "thorns" },
    { ref: "ghostsail", name: "Ghostsail Cloak", icon: "ghostsail-cloak", min: "legendary", perk: "ghostly" },
  ],
  helmet: [
    { ref: "hardhat", name: "Diving Helm", icon: "heavy-helm" },
    { ref: "hood", name: "Squall Hood", icon: "hood" },
    { ref: "visor", name: "Spyglass Visor", icon: "brutal-helm" },
    { ref: "tricorn", name: "Tricorn", icon: "tricorn" },
    { ref: "sun_hat", name: "Straw Sun Hat", icon: "sun-hat" },
    { ref: "bandana", name: "Bandana", icon: "bandana" },
    { ref: "lookout_cap", name: "Lookout's Cap", icon: "lookout-cap", min: "uncommon", perk: "quick" },
    { ref: "miners_lamp", name: "Miner's Lamp", icon: "miners-lamp", min: "rare", perk: "lamp" },
    { ref: "storm_crown", name: "Storm Crown", icon: "storm-crown", min: "legendary", perk: "clear_head" },
  ],
  legs: [
    { ref: "greaves", name: "Deckhand Greaves", icon: "armored-pants" },
    { ref: "trousers", name: "Sailcloth Trousers", icon: "sailcloth-trousers" },
    { ref: "diving_legs", name: "Riveted Leggings", icon: "riveted-leggings" },
    { ref: "breeches", name: "Striped Breeches", icon: "striped-breeches" },
    { ref: "chaps", name: "Leather Chaps", icon: "leather-chaps" },
    { ref: "kilt", name: "Kilt", icon: "kilt" },
    { ref: "sea_legs", name: "Sea-Legs Slops", icon: "sea-legs", min: "uncommon", perk: "steady" },
    { ref: "pathfinders", name: "Pathfinder's Breeches", icon: "pathfinder-breeches", min: "rare", perk: "trailblazer" },
    { ref: "windrunners", name: "Windrunner Leggings", icon: "windrunner-leggings", min: "legendary", perk: "fleet" },
  ],
  boots: [
    { ref: "boots", name: "Sea Boots", icon: "boots" },
    { ref: "treads", name: "Gangplank Treads", icon: "treads" },
    { ref: "lead_boots", name: "Lead Boots", icon: "lead-boots" },
    { ref: "clogs", name: "Cork Clogs", icon: "cork-clogs" },
    { ref: "sandals", name: "Rope Sandals", icon: "rope-sandals" },
    { ref: "buckled_shoes", name: "Buckled Shoes", icon: "buckled-shoes" },
    { ref: "cleats", name: "Ice Cleats", icon: "ice-cleats", min: "uncommon", perk: "sure_footed" },
    { ref: "springheels", name: "Springheel Boots", icon: "springheel-boots", min: "rare", perk: "long_jump" },
    { ref: "couriers", name: "Courier's Shoes", icon: "courier-shoes", min: "rare", perk: "swift" },
    { ref: "sneaks", name: "Soft-Sole Sneaks", icon: "soft-sneaks", min: "epic", perk: "light_step" },
    { ref: "cloudsteps", name: "Cloudstep Boots", icon: "cloudstep-boots", min: "legendary", perk: "hover" },
    { ref: "phase_treads", name: "Phase Treads", icon: "phase-treads", min: "legendary", perk: "blink" },
  ],
  ring: [
    { ref: "ring", name: "Ring of Steady Tides", icon: "ring" },
    { ref: "bands", name: "Mooring Bands", icon: "linked-rings" },
  ],
  amulet: [
    { ref: "lanyard", name: "Lucky Lanyard", icon: "gem-chain" },
    { ref: "keystone", name: "Lighthouse Key", icon: "key" },
    { ref: "badge", name: "Harbormaster's Badge", icon: "crowned-heart" },
  ],
};

/** Every armor and trinket base, for the content catalogue. Read-only: the rules use BASES. */
export const GEAR_BASES: readonly Base[] = Object.values(BASES).flat();
const BASE_BY_REF = new Map(GEAR_BASES.map((b) => [b.ref, b]));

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

/** A new hero's starting clothes, named for their class ("Lighthouse Paladin Tunic"); the Paladin's hat is their Lantern Helm. */
export function starterGarb(classId: string): ItemDef[] {
  const cls = heroClass(classId);
  const lantern = classId === LANTERN_HELM_CLASS;
  return GARB.map((g) => ({
    kind: kindOfSlot(g.slot),
    ref: g.ref,
    name: lantern && g.ref === GARB_HAT ? "Lantern Helm" : `${cls?.name ?? "Plain"} ${g.name}`,
    rarity: "common",
    slot: g.slot,
    statBonus: {},
    tier: 1,
    icon: lantern && g.ref === GARB_HAT ? LANTERN_HELM_ICON : cls ? garbIcon(g.piece, cls.id) : g.icon,
  }));
}

/** Word put in front of a base name for each rarity: "Fine Anchor Mace". */
export const RARITY_PREFIX: Record<Rarity, string> = { common: "", uncommon: "Sturdy ", rare: "Fine ", epic: "Masterwork ", legendary: "Mythic " };
const ARMOR_SLOTS: Slot[] = ["off_hand", "body", "helmet", "legs"];
const SLOT_WEIGHT: [Slot, number][] = [
  ["main_hand", 2], ["off_hand", 1], ["body", 2], ["helmet", 1.5], ["legs", 1.5], ["boots", 1], ["ring", 1], ["amulet", 1],
];
/** Every stat gear can add to: what is worn is added up over them, and a random drop's bonus can land on any of them. */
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

/** Weapons with no class: any hero can use them. */
export const SHIPS_GUNS: string[] = Object.values(WEAPONS).filter((w) => !w.classId).map((w) => w.id);
/** The share of weapon drops that are a ship's gun. */
export const GUN_CHANCE = 0.2;

/**
 * A class's weapon as an item of `tier`, carrying `statBonus` (none for the starting kit: a common one of tier 1 is
 * what a hero starts with).
 */
export function weaponItem(weaponId: string, rarity: Rarity = "common", tier = 1, statBonus: Partial<Stats> = {}): ItemDef {
  const w = WEAPONS[weaponId];
  return {
    kind: "weapon",
    ref: w.id,
    name: `${RARITY_PREFIX[rarity]}${w.name}`,
    rarity,
    slot: "main_hand",
    statBonus,
    tier: tierOf(tier),
    icon: WEAPON_ICON[w.id] ?? "broadsword",
  };
}

/**
 * Roll one item of `tier` for a hero of `classId`. Weapons are always ones
 * the class can use. Pass `slot` to force where it goes (the shop does, to
 * stock one of everything). `minRarity` lifts anything rolled below it.
 * A weapon can also be a ship's gun, which no class owns, unless `guns` is false (the shop sells only class weapons).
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
  const kind = kindOfSlot(slot);
  const statBonus = rollStatBonus(rng, classId, rarity, tier);

  if (kind === "weapon") {
    // Good loot (lairs and bosses) can also be the class's signature weapon. Same one draw either way.
    const cls = heroClass(classId);
    const own = cls ? (quality >= 0.5 ? [...cls.weapons, cls.signature] : cls.weapons) : Object.keys(WEAPONS);
    // A ship's gun turns up about one weapon drop in five, whatever the class.
    const gun = rng.chance(GUN_CHANCE) && guns;
    const pick = rng.pick(gun ? SHIPS_GUNS : own);
    return weaponItem(pick, rarity, tier, statBonus);
  }
  // Only the bases that are made in this rarity: a piece with a power is never found below its floor. Still one draw.
  const base = rng.pick(BASES[slot as Exclude<Slot, "main_hand">].filter((b) => madeIn(b, rarity)));
  return withPerk(rng, baseItem(slot as Exclude<Slot, "main_hand">, base, rarity, tier, statBonus), "roll");
}

/** Whether a base is ever made in this rarity. */
const madeIn = (b: Base, rarity: Rarity) => rarityIndex(rarity) >= rarityIndex(b.min ?? "common");

/** A base piece with its power's strength rolled (or, for "best", the strongest it can be). Draws only for a base whose power has a number. */
function withPerk(rng: Rng, item: ItemDef, how: "roll" | "best"): ItemDef {
  const perk = perkOfRef(item.ref);
  const range = perk && PERK_RANGE[perk];
  if (!range) return item;
  const [lo, hi] = range(rarityIndex(item.rarity));
  return { ...item, perkAmount: how === "best" ? hi : rng.int(lo, hi) };
}

/** Tiers a piece takes for each stat point more it carries (gearPoints). */
export const GEAR_LEVELS_PER_POINT = 4;

/**
 * The stat points a piece of gear carries, of any kind: 1, one more for each rarity above common, and one more for
 * every GEAR_LEVELS_PER_POINT tiers. A common one of tier 1 carries 1; a legendary of tier 20, 10.
 */
export const gearPoints = (rarity: Rarity, tier: number): number =>
  1 + rarityIndex(rarity) + Math.floor(Math.max(0, tier) / GEAR_LEVELS_PER_POINT);

/** The stat points an item of this rarity and tier carries (gearPoints). They lean toward what the class levels up in. */
function rollStatBonus(rng: Rng, classId: string, rarity: Rarity, tier: number): Partial<Stats> {
  const favoured = LEVELUP_AUTO_ALLOC[classId] ?? [];
  const points = gearPoints(rarity, tier);
  const statBonus: Partial<Stats> = {};
  for (let i = 0; i < points; i++) {
    const stat = favoured.length > 0 && rng.chance(0.5) ? rng.pick(favoured) : rng.pick(STATS);
    statBonus[stat] = (statBonus[stat] ?? 0) + 1;
  }
  return statBonus;
}

/** A piece of armor or a trinket made from one base. */
function baseItem(slot: Exclude<Slot, "main_hand">, base: Base, rarity: Rarity, tier: number, statBonus: Partial<Stats>): ItemDef {
  return {
    kind: kindOfSlot(slot),
    ref: base.ref,
    name: `${RARITY_PREFIX[rarity]}${base.name}`,
    rarity,
    slot,
    statBonus,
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
 * One chosen piece of gear, made as a drop would be: `ref` names the weapon
 * or the base, and the stat points for its rarity are rolled for a hero of
 * `classId`. Undefined for a ref that is not gear. For the dev toolbox.
 */
export function itemOfRef(rng: Rng, classId: string, ref: string, rarity: Rarity, tier: number): ItemDef | undefined {
  const slot = slotOfRef(ref);
  if (!slot) return undefined;
  if (slot === "main_hand") return weaponItem(ref, rarity, tier, rollStatBonus(rng, classId, rarity, tier));
  const base = BASES[slot].find((b) => b.ref === ref);
  // Starting clothes are never made this way; a base with a power is never made below its floor.
  if (!base) return undefined;
  if (!madeIn(base, rarity)) rarity = base.min!;
  const statBonus = rollStatBonus(rng, classId, rarity, tier);
  return withPerk(rng, baseItem(slot, base, rarity, tier, statBonus), "best");
}

// ---------- what gear does ----------

export interface Loadout {
  /** Weapon id in the main hand, or null if none is equipped. */
  weapon: string | null;
  bonus: Partial<Stats>;
}

/** Add up everything a set of equipped items gives: the weapon in hand, and their stat points. */
export function loadoutOf(equipped: ItemDef[]): Loadout {
  const out: Loadout = { weapon: null, bonus: {} };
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

export function itemPrice(item: ItemDef): number {
  const price = RARITY_PRICE[rarityIndex(item.rarity)] + statPoints(item) * 10;
  // A piece with a power of its own costs a quarter more.
  return perkOfRef(item.ref) ? Math.round(price * 1.25) : price;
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
