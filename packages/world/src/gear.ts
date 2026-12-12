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
import type { StatKey, Stats } from "@heylets/core";
import { HERO_CLASSES, WEAPONS, heroClass, type Element } from "./content";
import type { ResourceKind } from "./hut";
import type { Condition } from "./zone/types";
import { STAT_KEYS, STAT_LABEL, atMaxLevel } from "./progression";
import { makeRng, seedFromString, type Rng } from "./rng";
import { expectedSplit, profileStats, GEAR_TRAITS, GEAR_TUNING, profileRating, SHAPE_TRAIT_ROLE, comesAt, TRAITS, TRAIT_ROLES, extraText, traitPool, gearRating, traitAt, traitName, pickFavoured, ratingSpent, shaped, spendRating, sumExtras, typeBonusAt, type Extras, type GearProfile, type GearRoll, type GearTrait, type TraitReaction, type Traits } from "./gearstats";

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
  /** Set once the smith has raised its rarity (smithy.ts upgradeRarity): it can be done to a piece only once. Absent for any other piece. */
  rarityRaised?: true;
  /** Worn but not drawn: it still counts for everything, but the hero is shown without it. */
  hidden?: boolean;
  /** Its trait, with its strength (gearstats.ts TRAITS): one at most, none on a common piece. Absent when none. */
  traits?: Traits;
}

export const rarityIndex = (r: Rarity) => RARITIES.indexOf(r);

/**
 * Runs of consecutive rarities that share a value, so a list per rarity can show "Common–Rare" once instead of three
 * identical lines. `key` says when two values are the same. `toEnd` is set on a run of two or more that reaches the last
 * entry given ("Rare+"); a lone last entry is not one.
 */
export function groupRarities<T>(entries: readonly (readonly [Rarity, T])[], key: (value: T) => string): { from: Rarity; to: Rarity; value: T; toEnd: boolean }[] {
  const runs: { from: Rarity; to: Rarity; value: T; toEnd: boolean; k: string; n: number }[] = [];
  for (const [rarity, value] of entries) {
    const k = key(value);
    const last = runs[runs.length - 1];
    if (last && last.k === k) { last.to = rarity; last.n++; } else runs.push({ from: rarity, to: rarity, value, toEnd: false, k, n: 1 });
  }
  const end = runs[runs.length - 1];
  if (end && end.n > 1) end.toEnd = true;
  return runs.map(({ from, to, value, toEnd }) => ({ from, to, value, toEnd }));
}
export const statPoints = (item: Pick<ItemDef, "statBonus">) => Object.values(item.statBonus).reduce((a, n) => a + (n ?? 0), 0);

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

/**
 * The material a piece of gear is made of, which the smith asks for when she works on it (smithy.ts): the resource
 * kinds that name a thing gear is made from. Every weapon (WeaponGear), base (Base) and piece of starting clothes
 * (GARB) names one.
 */
export type GearMaterial = Extract<ResourceKind, "iron" | "fur" | "wood" | "cloth" | "bone" | "glass" | "precious_metal">;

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

/** What pieces of a weapon can be made with (GearProfile), and how it is held. */
export interface WeaponGear extends GearProfile {
  /** What it is made of (GearMaterial). */
  material: GearMaterial;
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
  | "off_balance"
  | "lamplight"
  | "man_overboard"
  | "hard_shell"
  | "far_sight"
  | "static_charge"
  | "davy_jones"
  | "second_wind"
  | "keep_the_beat";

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
  /** Lamplight (Signal Lantern): the hexes of light round the holder in the dark, and what allies beside them get to saves. */
  lamplight: { light: 2, saves: 1 },
  /** Man Overboard (Lifebuoy): the AP off a Help, and how far it reaches. */
  manOverboard: { ap: 1, range: 3 },
  /** Hard Shell (Conch Shell): the share of each heal kept, and the shield given as a share of what is kept. */
  hardShell: { heal: 0.5, shield: 1.1 },
  /** Far Sight (Spyglass): the hexes further every ability that reaches past arm's length goes. */
  farSight: 1,
  /** Static Charge (Bottled Storm): the damage an enemy that steps beside the holder saves against, grown evenly with Dexterity and Intelligence. */
  staticCharge: { base: 2, by: ["dex", "int"] },
  /** Davy Jones' Due (Cursed Doubloon): the stacks of Drowning an enemy gets for critically failing a save the holder asked for. */
  davyJones: 1,
  /** Second Wind (Message in a Bottle): the heal the holder gets when an enemy critically fails a save they asked for, grown evenly with Intelligence and Vitality. */
  secondWind: { base: 2, by: ["int", "vit"] },
  /** Keep the Beat (Tambourine, Hand Drum): hexes more each AP of walking takes the holder, and what allies beside them get to saves. */
  keepTheBeat: { stride: 1, saves: 1 },
} as const;

/**
 * A number that grows with two stats, as an ability's does (kit.ts growsWith): `base` and what it grows by. Evenly
 * between the two, or (`weighted`) mostly with the first, as an ability's main stat and its second share it (MAIN_SHARE).
 */
export interface PassiveGrows {
  base: number;
  /** One stat, or two (`weighted`: the first counts more; else evenly). */
  by: readonly [StatKey, StatKey?];
  weighted?: true;
}

/**
 * What a passive does, as data the rules read, for one whose whole effect is of a kind others can share. A passive
 * with none of these does what the rules say for it by name (Flanking, Hooked and the rest).
 */
export interface PassiveDef {
  name: string;
  blurb: string;
  /** What it adds to the hero's gear bonuses while it is held (summed into the Loadout's extras with the pieces' own). */
  extras?: Extras;
  /** Hexes of light it gives round its holder in the dark (light.ts lightSources). */
  light?: number;
  /** What every ally within `range` of its holder (not the holder, unless `self`) gets while it is held: to saves (engine.ts saveMods). */
  aura?: { range: number; saves: number; self?: true };
  /** Hexes more each AP of walking takes its holder (zone.ts, a turn's stride). */
  stride?: number;
  /** Hexes further the holder's abilities that reach past arm's length go: every one, or only those aimed at a target or a hex (`aimed`). */
  range?: { add: number; aimed?: true };
  /** A Help: the AP off its cost, and how far it reaches (a buoy thrown, kit.ts commonCostFor, combat.ts checkCommon). */
  help?: { ap: number; range: number };
  /** Every heal the holder gives: `heal` of it is kept, and it adds a shield of `shield` times what is kept to any already there (engine.ts heal). */
  healShield?: { heal: number; shield: number };
  /** An enemy critically fails a save the holder asked for (engine.ts saveRoll): stacks of Drowning on it, a heal for the holder. */
  critFailed?: { drowning?: number; heal?: PassiveGrows };
  /** The first time each round an enemy steps beside the holder: it saves against the holder's save DC, or takes this damage (combat.ts walk). */
  foeBeside?: { damage: PassiveGrows };
  /** Hexes further every aura of the holder's reaches: their abilities' (Beacon, Healing Aura) and their gear's (`aura`). */
  auraReach?: number;
  /**
   * The holder's abilities of `element` do `pct`% more to anyone with `condition`: of what they roll, on top of what
   * the ability itself does against it (an `against` effect) (zone/combat.ts againstMods).
   */
  against?: { element: Element; condition: Condition; pct: number };
  /**
   * The holder and every ally standing with `condition` get `defence` to their Defence while the holder stands: one
   * holder's worth of it, however many hold it (zone/engine.ts defenceMods).
   */
  sideDefence?: { condition: Condition; defence: number };
  /**
   * Hexes further every ability of the holder's that moves them goes: a `blink` (Smuggler's Route, Tactical Retreat)
   * and a `stride` (Slicing Wind) (zone/abilityscale.ts tacticFor).
   */
  moveReach?: number;
  /** What the holder gets against a blow of opportunity: to their Defence and to their saves (zone/engine.ts attackRoll, saveRoll). */
  vsOpportunity?: { defence: number; saves: number };
  /**
   * The holder heals `pct`% of what their healing abilities give others (zone/engine.ts heal, combat.ts useAbility): of
   * the largest heal rolled for anyone else each use, and nothing for a use that heals the holder too; of each heal one
   * of them brings back later (Rejuvenate's second) on anyone else, as it comes. Not of regeneration (Aqueous Regeneration's).
   */
  healsBack?: { pct: number };
  /**
   * Advantage on the holder's attacks while an ally of theirs stands beside them; with `summons`, on the attacks of the
   * creatures they call too, each while an ally stands beside it (zone/engine.ts attackContext).
   */
  allyBeside?: { summons: boolean };
  /**
   * What every enemy of the holder's with `condition` suffers, the holder up or down: it gives `light` hexes of light
   * round it in the dark (zone/light.ts lightSources), and with `attacks`, it makes every attack with disadvantage while
   * the holder is in its fight (zone/engine.ts attackContext).
   */
  foesWith?: { condition: Condition; light?: number; attacks?: "disadvantage" };
  /**
   * Against anyone of the other side with `condition`: the holder's attacks have advantage (`advantage`), and their saves
   * against what the holder asks of them are made with disadvantage (`saves`); with `summons`, the same for the
   * creatures the holder calls (zone/engine.ts attackContext, saveRoll).
   */
  vsCondition?: { condition: Condition; advantage?: true; saves?: "disadvantage"; summons?: true };
  /**
   * An enemy of the holder's falls with `condition` on it, the holder up or down: the nearest other of its side within
   * `within` hexes of it gets `stacks` stacks of it (zone/engine.ts fall). Only Drowning so far, laid at the holder's
   * save DC; another condition needs its own line there.
   */
  passesOn?: { condition: "drowning"; within: number; stacks: number };
  /**
   * As the holder comes into a fight, they do this effect of the first of their abilities that has one, free and with
   * no cooldown: `shanty`, a shanty struck up as that ability grows it (zone/zone.ts enter). Only `shanty` so far; another
   * effect kind needs its own line there.
   */
  opensWith?: "shanty";
  /**
   * The holder and every ally standing within `within` hexes of them, or within the shanty they sing, do `pct`% more
   * damage, of what they roll: the most any holder in reach gives, not added up (zone/numbers.ts damageShares).
   */
  presence?: { pct: number; within: number };
  /** What the holder gets to their Defence while they have a shield, any (zone/engine.ts defenceMods, shieldOf). */
  shieldedDefence?: number;
  /** Nothing moves the holder by force: a shove, a pull, a sweep (zone/combat.ts tooHeavy), as nothing moves a big one. */
  unmoved?: true;
  /**
   * The holder's Shove: it reaches `range` hexes, in sight (a ranged attack past arm's length), and what it knocks into
   * a wall or over a drop is hurt more with `stat` in place of Strength (zone/combat.ts shoveOf).
   */
  shove?: { range: number; stat: StatKey };
  /** Saves against the holder laying `condition` are made against `dc` more (zone/engine.ts saveRoll). */
  dcAgainst?: { condition: Condition; dc: number };
  /**
   * The gold the holder's abilities cost (zone/kit.ts Tactic `price`) is `pct`% less, rounded down: every one's, or
   * only those in `abilities` (zone/combat.ts goldPrice).
   */
  priceCut?: { pct: number; abilities?: readonly string[] };
  /**
   * The first attack or save the holder makes with advantage each `per` (round, or turn of their own) is rolled with
   * `dice` d20s, the highest kept, in place of two (zone/engine.ts moreDice).
   */
  advantageDice?: { dice: number; per: "round" | "turn" };
  /**
   * Each of the holder's side (not a creature someone called) starts each fight with one of `oneOf`, at random, for
   * `rounds` turns (zone/zone.ts sideOpening).
   */
  sideOpensWith?: { oneOf: readonly Condition[]; rounds: number };
  /**
   * Anyone of the holder's side, the holder too, whose ability damages an enemy with `condition` gets a shield of
   * `shield`, grown with the holder's stats: once a use of the ability (zone/engine.ts shieldHitter).
   */
  shieldsHitters?: { condition: Condition; shield: PassiveGrows };
  /** Hexes further the holder knocks, drives or drags an enemy, whatever does it (zone/combat.ts knockBack, overwhelm, pull). */
  forceFurther?: number;
  /** Each time the holder gains shield, every ally within `within` hexes gets `pct`% of what they gained, on top of their own (zone/engine.ts shareShield). */
  shieldShare?: { pct: number; within: number };
  /** Anyone of the holder's side (not a creature someone called) who fells an enemy heals this, grown with the holder's stats (zone/engine.ts felled). */
  fellHeal?: PassiveGrows;
  /**
   * What the holder's `abilities` lay lasts `turns` turns longer (zone/combat.ts cursesLonger); and one carrying any of
   * `breath` the holder laid holds its breath against Drowning with disadvantage (zone/drowning.ts holdBreath).
   */
  curses?: { abilities: readonly string[]; turns: number; breath?: readonly Condition[] };
  /**
   * What the holder does when something happens in a fight, as a gear trait's reactions are written (gearstats.ts
   * TraitReaction, zone/traitreactions.ts), at `strength`: the `n` of its deeds, grown with the holder's stats.
   */
  reactions?: readonly TraitReaction[];
  strength?: PassiveGrows;
}

/** "evenly with Dexterity and Intelligence", for a blurb. */
const evenly = (g: PassiveGrows): string => `${g.base}, growing ${g.by[1] ? `evenly with ${STAT_LABEL[g.by[0]]} and ${STAT_LABEL[g.by[1]]}` : `with ${STAT_LABEL[g.by[0]]}`}`;
/** Saves for allies beside the holder, for a blurb. */
const besideSaves = (n: number): string => `allies beside you get +${n} to saves`;

/**
 * Each passive, as it reads on its piece. `extras`: what it adds to the hero's gear bonuses while it is held (summed
 * into the Loadout's extras with the pieces' own), for one whose whole effect is a bonus of that kind.
 */
export const GEAR_PASSIVES: Record<GearPassive, PassiveDef> = {
  shield: { name: "Shield", blurb: `Take ${SHIELD_CUT}% less damage from everything` },
  drenched_mending: { name: "Drenched Mending", blurb: `Your heals do ${PASSIVE_TUNING.drenchedPct}% more on anyone (you too) who is Wet or standing in water` },
  flanking: { name: "Flanking", blurb: "Your attacks have advantage against an enemy beside one of your allies" },
  long_shot: {
    name: "Long Shot",
    blurb: `Your throws, and your abilities aimed at a target or a hex, reach ${PASSIVE_TUNING.longShot} hex further`,
    extras: { throw_range: PASSIVE_TUNING.longShot },
    range: { add: PASSIVE_TUNING.longShot, aimed: true },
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
  rousing_air: { name: "Rousing Air", blurb: "Anyone you heal who is not Inspired already, you too, gets a stack of Inspired" },
  starlit: { name: "Starlit", blurb: `You and your allies do ${PASSIVE_TUNING.starlitPct}% more damage to whatever is lit by Guiding Light` },
  long_reach: { name: "Long Reach", blurb: `Your blows by hand at one target reach ${PASSIVE_TUNING.longReach} hex further` },
  undertow: { name: "Undertow", blurb: `You do ${PASSIVE_TUNING.undertowPct}% more damage for each stack of Drowning on your enemies, all told` },
  point_blank: { name: "Point Blank", blurb: `Your abilities that reach past arm's length do ${PASSIVE_TUNING.pointBlankPct}% more damage to an enemy beside you` },
  off_balance: { name: "Off Balance", blurb: "An enemy you move by force gets a stack of Fumbling" },
  lamplight: {
    name: "Lamplight",
    blurb: `Lights ${PASSIVE_TUNING.lamplight.light} hexes round you in the dark, and ${besideSaves(PASSIVE_TUNING.lamplight.saves)}`,
    light: PASSIVE_TUNING.lamplight.light,
    aura: { range: 1, saves: PASSIVE_TUNING.lamplight.saves },
  },
  man_overboard: {
    name: "Man Overboard",
    blurb: `Help costs ${PASSIVE_TUNING.manOverboard.ap} AP less, and reaches a fallen ally up to ${PASSIVE_TUNING.manOverboard.range} hexes away: you throw them the buoy`,
    help: PASSIVE_TUNING.manOverboard,
  },
  hard_shell: {
    name: "Hard Shell",
    blurb: `Your heals do half as much, but leave a shield of ${Math.round(PASSIVE_TUNING.hardShell.shield * 100)}% of what they heal, on top of any shield they have`,
    healShield: PASSIVE_TUNING.hardShell,
  },
  far_sight: {
    name: "Far Sight",
    blurb: `Every ability of yours that reaches past arm's length reaches ${PASSIVE_TUNING.farSight} hex further`,
    range: { add: PASSIVE_TUNING.farSight },
  },
  static_charge: {
    name: "Static Charge",
    blurb: `The first time each round an enemy comes beside you, it saves against your save DC or takes ${evenly(PASSIVE_TUNING.staticCharge)} damage`,
    foeBeside: { damage: PASSIVE_TUNING.staticCharge },
  },
  davy_jones: {
    name: "Davy Jones' Due",
    blurb: `An enemy that critically fails a save against you gets ${PASSIVE_TUNING.davyJones} ${PASSIVE_TUNING.davyJones === 1 ? "stack" : "stacks"} of Drowning`,
    critFailed: { drowning: PASSIVE_TUNING.davyJones },
  },
  second_wind: {
    name: "Second Wind",
    blurb: `When an enemy critically fails a save against you, you heal ${evenly(PASSIVE_TUNING.secondWind)}`,
    critFailed: { heal: PASSIVE_TUNING.secondWind },
  },
  keep_the_beat: {
    name: "Keep the Beat",
    blurb: `Each AP of walking takes you ${PASSIVE_TUNING.keepTheBeat.stride} hex further, and ${besideSaves(PASSIVE_TUNING.keepTheBeat.saves)}`,
    stride: PASSIVE_TUNING.keepTheBeat.stride,
    aura: { range: 1, saves: PASSIVE_TUNING.keepTheBeat.saves },
  },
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

/**
 * What `item` is measured against before it goes on (gearVerdict, the item card): what is in its slot, and, for a
 * two-handed weapon, the off hand's piece too, since both come off for it. `worn` gives what is in a slot.
 */
export function comparedWith<T extends Pick<ItemDef, "ref" | "slot">>(item: Pick<ItemDef, "ref" | "slot">, worn: (slot: Slot) => T | null | undefined): T[] {
  const slots: Slot[] = item.slot === "main_hand" && isTwoHanded(item.ref) ? ["main_hand", "off_hand"] : [item.slot];
  return slots.flatMap((s) => worn(s) ?? []);
}

/** What a piece's type bonus comes to (GearProfile.typeBonus, by its kind and rarity). Empty for none. */
export function typeBonusOf(item: Pick<ItemDef, "ref" | "rarity">): Extras {
  return typeBonusAt(profileOfRef(item.ref)?.typeBonus, item.rarity);
}

// ---------- traits ----------

/** The traits a piece has, each as it reads on it ("Spring heels: Jump reaches 2 hexes farther…"), in TRAITS order, at its tier (traitAt; tier 1 if not given). */
export function traitLines(item: Pick<ItemDef, "traits" | "rarity"> & Partial<Pick<ItemDef, "tier">>): { trait: GearTrait; name: string; blurb: string }[] {
  return GEAR_TRAITS.filter((t) => item.traits?.[t] !== undefined).map((t) => ({ trait: t, name: traitName(t, item.rarity), blurb: TRAITS[t].blurb(traitAt(t, item.traits![t]!, item.tier ?? 1)) }));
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

/**
 * Body armor: +2 Defence, a point more from epic up. Armor and clothing differ only in their type bonus: which classes
 * a piece favours comes from its shape (gearstats.ts shaped), and the shapes worn by the Paladin and the Warden are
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
 * Every armor and trinket base, by slot. Each is made in one of the shapes (gearstats.ts GEAR_SHAPES), which sets its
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
    { ref: "miners_lamp", material: "glass", name: "Miner's Lamp", icon: "miners-lamp", min: "rare", shape: "str_vit", ...HELMET, trait: "lamp" },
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
 * What a base in each slot can have on top of its shape's trait pool (gearstats.ts SHAPE_TRAIT_ROLE): the traits the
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

/** BASE_DEFS with each base's shape worked out into its stats, the classes it favours (gearstats.ts shaped) and its trait pool (baseTraits). */
const BASES = Object.fromEntries(Object.entries(BASE_DEFS).map(([slot, bases]) => [slot, bases.map((b) => shaped(baseTraits(slot as Exclude<Slot, "main_hand">, b)))])) as Record<Exclude<Slot, "main_hand">, Base[]>;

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
const GARB: { slot: "helmet" | "body" | "legs" | "boots"; ref: string; name: string; piece: GarbPiece; icon: string; material: GearMaterial }[] = [
  { slot: "helmet", ref: GARB_HAT, name: "Hat", piece: "hat", icon: "knit-cap", material: "cloth" },
  { slot: "body", ref: "garb_tunic", name: "Tunic", piece: "tunic", icon: "naval-tunic", material: "cloth" },
  { slot: "legs", ref: "garb_trousers", name: "Trousers", piece: "trousers", icon: "armored-pants", material: "cloth" },
  { slot: "boots", ref: "garb_shoes", name: "Shoes", piece: "shoes", icon: "deck-boots", material: "cloth" },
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
 * The icon of a class's own piece of starting clothes, "garb-tunic:sage": pictured in that class's look, as
 * it is drawn on a hero of that class. Read back with parseGarbIcon.
 */
export const garbIcon = (piece: GarbPiece, classId: string) => `garb-${piece}:${classId}`;
export function parseGarbIcon(icon: string): { piece: GarbPiece; classId: string } | null {
  const m = /^garb-(hat|tunic|trousers|shoes):([a-z_]+)$/.exec(icon);
  return m ? { piece: m[1] as GarbPiece, classId: m[2] } : null;
}

/** The class whose own hat is a lantern helm: a steel helm with a little lantern burning on top. */
export const LANTERN_HELM_CLASS = "paladin";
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
const STATS: StatKey[] = ["str", "int", "vit", "agi", "dex", "wis"];

export function kindOfSlot(slot: Slot): ItemKind {
  return slot === "main_hand" ? "weapon" : ARMOR_SLOTS.includes(slot) ? "armor" : "trinket";
}

/**
 * Where each rarity above common begins on a roll of 0..1, rarest first (rollRarity): at `from` less `quality` times
 * `shift`, so a better quality moves every threshold down and the rarer tiers come likelier.
 */
const RARITY_ROLL: readonly { rarity: Rarity; from: number; shift: number }[] = [
  { rarity: "legendary", from: 0.985, shift: 0.06 },
  { rarity: "epic", from: 0.93, shift: 0.15 },
  { rarity: "rare", from: 0.75, shift: 0.25 },
  { rarity: "uncommon", from: 0.45, shift: 0.25 },
];

/** `quality` 0..1 shifts the odds toward the rarer tiers. */
export function rollRarity(rng: Rng, quality: number): Rarity {
  const r = rng.next();
  return RARITY_ROLL.find((t) => r > t.from - quality * t.shift)?.rarity ?? "common";
}

/**
 * The chance of each rarity (0..1, adding to 1) from rollRarity at this quality, from the same thresholds. With `cap`,
 * the share of every rarer rarity goes to it, as when a roll is held to the rarest a shop sells.
 */
export function rarityOdds(quality: number, cap?: Rarity): Record<Rarity, number> {
  const odds = Object.fromEntries(RARITIES.map((r) => [r, 0])) as Record<Rarity, number>;
  let above = 1;
  for (const t of RARITY_ROLL) {
    const at = t.from - quality * t.shift;
    odds[t.rarity] = above - at;
    above = at;
  }
  odds.common = above;
  if (cap) for (const r of RARITIES) if (rarityIndex(r) > rarityIndex(cap)) {
    odds[cap] += odds[r];
    odds[r] = 0;
  }
  return odds;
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
 * What pieces of each weapon can be made with (gearstats.ts GearProfile), by weapon id, over what every weapon has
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

/** What a piece with this ref is made of (GearMaterial): its weapon's, its base's or its starting clothes'. Undefined for anything else. */
export function materialOfRef(ref: string): GearMaterial | undefined {
  if (Object.hasOwn(WEAPON_GEAR, ref)) return WEAPON_GEAR[ref].material;
  return GEAR_BASES.find((b) => b.ref === ref)?.material ?? GARB.find((g) => g.ref === ref)?.material;
}

/**
 * The stats a piece made from `profile` can roll, and the share of its points each comes to on average (they add to 1),
 * in STAT_KEYS order; a stat it can never roll is left out. This is expectedSplit of its ranks, and it is exact for
 * the share of the points drawn: each draw (spendStats) is weighted by rank alone. The one thing that can move it is a
 * stat costing more than what is left to spend (GEAR_TUNING.stats), which drops out of the last draws; while every stat
 * costs a whole point, as now, that never happens.
 */
export function statSpread(profile: GearProfile): { stat: StatKey; share: number }[] {
  const split = expectedSplit(profileStats(profile));
  return STAT_KEYS.filter((k) => (split[k] ?? 0) > 0).map((stat) => ({ stat, share: split[stat]! }));
}

/** statSpread of the piece with this ref; empty for a ref that makes nothing. */
export const statSpreadOfRef = (ref: string): { stat: StatKey; share: number }[] => {
  const profile = profileOfRef(ref);
  return profile ? statSpread(profile) : [];
};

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
export function savedGear(row: { traits_json?: string | null; rarity_raised?: number | null }): Pick<ItemDef, "traits" | "rarityRaised"> {
  const raised = row.rarity_raised ? { rarityRaised: true as const } : {};
  if (!row.traits_json) return raised;
  const all = JSON.parse(row.traits_json) as Record<string, number>;
  return { ...madeOf({ traits: Object.fromEntries(Object.entries(all).filter(([k]) => (GEAR_TRAITS as readonly string[]).includes(k))) }), ...raised };
}

/** An item's trait, and whether the smith has raised its rarity, as a row is saved with it (savedGear reads them back): JSON or null for none, and 1 or 0. */
export function gearColumns(item: Pick<ItemDef, "traits" | "rarityRaised">): { traits_json: string | null; rarity_raised: number } {
  const { traits } = madeOf(item);
  return { traits_json: traits ? JSON.stringify(traits) : null, rarity_raised: item.rarityRaised ? 1 : 0 };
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
export function makeWeapon(rng: Rng, weaponId: string, rarity: Rarity, tier: number): ItemDef {
  const made = spendRating(rng, weaponProfile(weaponId), profileRating(weaponProfile(weaponId), rarityIndex(rarity), tier), rarity);
  return weaponItem(weaponId, rarity, tier, made.statBonus, made);
}

/** What a roll of gear may be held to: its rarity between `minRarity` and `maxRarity`, and (`guns: false`) no ship's gun. */
export interface RollLimits {
  minRarity?: Rarity;
  maxRarity?: Rarity;
  guns?: boolean;
}

/** The rarest gear any shop sells: never a legendary piece. */
export const SHOP_TOP_RARITY: Rarity = "epic";

/**
 * Roll one item of `tier` for a hero of `classId`. Pass `slot` to force where it goes (the shop does, to stock one of
 * everything). `minRarity` lifts anything rolled below it, and `maxRarity` lowers anything rolled above it. Which
 * weapon or base it is: pickFavoured, among those made in its rarity; a weapon is always one the class can use, a
 * ship's gun included unless `guns` is false (the shop sells only class weapons). What it carries: spent from its gear
 * rating on what its profile allows (spendRating). Gear has no tier below 1 (tierOf): asked for less (a hero whose island
 * tier is 0, a tier-0 island's spoils), it is tier 1.
 */
export function rollItem(rng: Rng, classId: string, quality: number, tier: number, slot?: Slot, { minRarity, maxRarity, guns = true }: RollLimits = {}): ItemDef {
  tier = tierOf(tier);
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
  // A floor or a cap on the rarity moves the roll without drawing again, so it never changes what follows.
  const capped = maxRarity && rarityIndex(rolled) > rarityIndex(maxRarity) ? maxRarity : rolled;
  const rarity = minRarity && rarityIndex(capped) < rarityIndex(minRarity) ? minRarity : capped;

  if (slot === "main_hand") {
    const cls = heroClass(classId);
    const usable = (cls ? [...cls.weapons, ...SHIPS_GUNS] : Object.keys(WEAPONS)).filter((id) => guns || !SHIPS_GUNS.includes(id));
    return makeWeapon(rng, pickFavoured(rng, usable.map(weaponProfile), classId).id, rarity, tier);
  }
  const base = pickFavoured(rng, BASES[slot].filter((b) => madeIn(b, rarity)), classId);
  return baseItem(slot, base, rarity, tier, spendRating(rng, base, profileRating(base, rarityIndex(rarity), tier), rarity));
}

/** Whether a base is ever made in this rarity: from its floor (`min`), and for one named for a trait, only where that trait comes (gearstats.ts comesAt). */
export const madeIn = (b: Base, rarity: Rarity) => rarityIndex(rarity) >= rarityIndex(b.min ?? "common") && (!b.trait || comesAt(b.trait, rarity));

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
  // Starting clothes are never made this way; a base is never made below its floor, or above its trait's rarest (upTo).
  if (!base) return undefined;
  if (!madeIn(base, rarity)) rarity = rarityIndex(rarity) < rarityIndex(base.min ?? "common") ? base.min! : (TRAITS[base.trait!].upTo ?? "legendary");
  return baseItem(slot, base, rarity, tier, spendRating(rng, base, profileRating(base, rarityIndex(rarity), tier), rarity));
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
  traits?: Traits;
  hidden?: boolean;
}

/** Every piece a hero wears, shown or hidden. */
export const wornOf = (equipped: readonly ItemDef[]): WornPiece[] =>
  equipped.map((i) => ({
    slot: i.slot, ref: i.ref, name: i.name, rarity: i.rarity, tier: i.tier, stats: { ...i.statBonus },
    ...(i.traits ? { traits: { ...i.traits } } : {}), ...(i.hidden ? { hidden: true } : {}),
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

/**
 * The tier a hero is geared for, from every piece they own: the best they have for each slot, averaged over the slots
 * they have anything for (so it may be a fraction). 1 with nothing. What a price that keeps up with a hero goes by:
 * it counts what is owned, not worn, so taking gear off changes nothing.
 */
export function ownedTier(pieces: readonly Pick<ItemDef, "slot" | "tier">[]): number {
  const best = new Map<Slot, number>();
  for (const p of pieces) best.set(p.slot, Math.max(best.get(p.slot) ?? 1, tierOf(p.tier)));
  return best.size > 0 ? [...best.values()].reduce((a, n) => a + n, 0) / best.size : 1;
}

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

/** A piece's gear budget: the rating it spends on its stats for its kind, rarity and tier (profileRating). */
export const gearBudget = (item: Pick<ItemDef, "ref" | "rarity" | "tier">): number => profileRating(profileOfRef(item.ref), rarityIndex(item.rarity), item.tier);

/** How a piece stands against what is in its slot now (gearVerdict). */
export type GearVerdict = "UPGRADE" | "DOWNGRADE" | "SIDEGRADE" | "SAME";

/**
 * How `candidate` stands against `current` (what would come off for it: comparedWith; a piece, or none), by their gear
 * budgets (gearBudget, added together for more than one) and rarities (the rarest of them): better in one and worse in
 * neither is an upgrade, worse in one and better in neither a downgrade, better in one and worse in the other a
 * sidegrade. Alike in both: the same piece, or else a sidegrade (other stats, another trait). Anything is an upgrade on
 * an empty slot.
 */
export function gearVerdict(candidate: ItemDef, current: ItemDef | readonly ItemDef[] | null): GearVerdict {
  const off = current === null ? [] : Array.isArray(current) ? (current as readonly ItemDef[]) : [current as ItemDef];
  if (off.length === 0) return "UPGRADE";
  const budget = Math.sign(gearBudget(candidate) - off.reduce((n, i) => n + gearBudget(i), 0));
  const rarity = Math.sign(rarityIndex(candidate.rarity) - Math.max(...off.map((i) => rarityIndex(i.rarity))));
  if (budget >= 0 && rarity >= 0 && budget + rarity > 0) return "UPGRADE";
  if (budget <= 0 && rarity <= 0 && budget + rarity < 0) return "DOWNGRADE";
  if (budget !== 0 || rarity !== 0) return "SIDEGRADE";
  const alike = (item: ItemDef) => JSON.stringify([item.ref, item.slot, STAT_KEYS.map((k) => item.statBonus[k] ?? 0), Object.entries(item.traits ?? {}).sort()]);
  return off.length === 1 && alike(candidate) === alike(off[0]) ? "SAME" : "SIDEGRADE";
}

/** The stall's price for a piece of `rarity` carrying `rating` points of gear rating: the rarity's base, and 10 for each point. */
export function listPrice(rarity: Rarity, rating: number): number {
  return Math.round(RARITY_PRICE[rarityIndex(rarity)] + rating * 10);
}

/** What a piece costs at the stall: by its rarity, and 10 for each point of gear rating it carries (ratingSpent). */
export function itemPrice(item: ItemDef): number {
  return listPrice(item.rarity, ratingSpent(item));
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
 * The market stall's stock for one player on one day: one item per slot, none legendary, at the buyer's island tier (the highest tier
 * of island they have helped clear: world zone/clearing.ts). Deterministic in the seed, so the server can re-derive it
 * to check a purchase instead of storing it.
 */
export function shopStock(seed: string, classId: string, tier: number): ShopEntry[] {
  const rng = makeRng(seedFromString(`shop|${seed}`));
  return SLOTS.map((slot, index) => {
    const item = rollItem(rng, classId, 0.3, tier, slot, { guns: false, maxRarity: SHOP_TOP_RARITY });
    return { index, item, price: itemPrice(item) };
  });
}
