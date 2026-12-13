// Class passives: at each of PASSIVE_LEVELS a class offers a choice of passives
// (two, as the pools are written, though the rules take any number), and a hero
// holds one from each level they have reached. Until they pick, a level's first
// option is theirs, so nobody goes without one. Picks are changed in the Harbor,
// never mid-adventure (the server checks; see apps/game db.ts `setPassiveSlot`),
// just as class abilities are (classabilities.ts).
//
// A passive is a PassiveDef, the shape gear passives already have (gear/passives.ts
// GEAR_PASSIVES), so whatever the rules do for a passive held in the hand they
// do for one a class gives: a hero's chosen class passives join their gear's in
// `passives` (withClassPassives), and the fight reads them all alike. A pool
// can name a gear passive as well as one of CLASS_PASSIVES.

import { GEAR_PASSIVES, type GearPassive, type PassiveDef, type PassiveGrows } from "./gear/passives";
import { FROZEN_MORE_PCT, OMEN_BONUS } from "./content";
import { LOW_ALLY_SHARE } from "./gear/traits";
import { sumExtras, type Extras } from "./gear/extras";

/** The hero levels a class passive opens at: one slot each, in this order. */
export const PASSIVE_LEVELS = [10, 20] as const;

/** How many class passives a hero can hold at once: one for each of PASSIVE_LEVELS. */
export const PASSIVE_SLOTS = PASSIVE_LEVELS.length;

/** The numbers of what the class passives do (the rules read them through each passive's PassiveDef, and the blurbs say them). */
export const CLASS_PASSIVE_TUNING = {
  /** Greater Auras: hexes further every aura of the holder's reaches. */
  greaterAuras: 1,
  /** Misty Armor: what the holder and their allies get to Defence while Wet. */
  mistyArmor: 1,
  /** Hydroconductivity: how much more the holder's lightning does to the Wet, in percent, on top of lightning's own. */
  hydroconductivity: 20,
  /** Mobile: hexes further the holder's abilities that move them go. */
  mobile: 1,
  /** Evasive Maneuvers: what the holder gets to Defence and to saves against a blow of opportunity. */
  evasiveManeuvers: { defence: 2, saves: 2 },
  /** Symbiosis: the share of a heal the holder's healing abilities give someone else that heals the holder, in percent. */
  symbiosis: 50,
  /** Strengthening Presence: how far from the holder (if their shanty reaches less) allies do more damage, and how much more, in percent. */
  strengtheningPresence: { within: 2, pct: 10 },
  /** Thick Shields: what the holder gets to Defence while they have a shield. */
  thickShields: 2,
  /** Holy Strikes: how far from the holder the ally it heals may be, and the heal, grown with Vitality and (less) Wisdom. */
  holyStrikes: { within: 3, heal: { base: 1, by: ["vit", "wis"], weighted: true } },
  /** Light of Rebuke: the turns of Guiding Light an enemy that damages the holder is lit with if it fails its save (as long as it always lasts: zone/kit.ts GUIDING_LIGHT). */
  lightOfRebuke: 3,
  /** Bright Beacons: the hexes of light every enemy lit by Guiding Light gives off in the dark. */
  brightBeacons: 1,
  /** Pulled Down Together: how near the one who falls Drowning the enemy that gets its stacks must be, and how many. */
  pulledDownTogether: { within: 2, stacks: 1 },
  /** Protective Aura: how far from the holder allies (and the holder) get it, and what they get to saves. */
  protectiveAura: { within: 2, saves: 1 },
  /** Burning Fury: the stacks of Burning a critical lays (each as hot as a Paladin's own, grown with Wisdom). */
  burningFury: 1,
  /** Gale: how far the holder's Shove reaches, in sight. */
  gale: 5,
  /** Sheer Cold: what it adds to the DC of saves against being Frozen by the holder. */
  sheerCold: 2,
  /** Discount: how much less the holder's Contraband (each of these abilities) costs in gold, in percent. */
  discount: { pct: 25, abilities: ["contraband_firebomb", "contraband_poison", "contraband_healing"] },
  /** Entangle: how near the holder an enemy that ends its turn is Slowed, and for how many turns. */
  entangle: { within: 1, turns: 2 },
  /** Natural Regeneration: what the holder regenerates as each turn of theirs starts, grown with Vitality. */
  naturalRegeneration: { base: 1, by: ["vit"] },
  /** Read the Stars: the omens a hero of the holder's side may start a fight with, one at random, and for how many turns. */
  readTheStars: { oneOf: ["omen_stride", "omen_hit", "omen_defence", "omen_saves", "omen_dc"], rounds: 2 },
  /** Protective Guidance: the shield anyone of the holder's side gets for hurting an enemy lit by Guiding Light, grown with the holder's Wisdom. */
  protectiveGuidance: { base: 2, by: ["wis"] },
  /** Excessive Force: hexes further the holder knocks, drives or drags an enemy. */
  excessiveForce: 1,
  /** Phalanx: the share of each shield the holder gains that allies near them get, in percent, and how near. */
  phalanx: { pct: 30, within: 1 },
  /** Dark Rituals: what a hero of the holder's side heals for felling an enemy, grown with the holder's Intelligence. */
  darkRituals: { base: 2, by: ["int"] },
  /** Potent Curses: the holder's curses, the turns more what they lay lasts, and the curses that make holding a breath harder. */
  potentCurses: {
    abilities: ["curse_of_drowning", "curse_of_restlessness", "red_sky_at_morning", "mano_wars_sting", "the_black_spot"],
    turns: 1,
    breath: ["drowning_curse", "restless", "red_sky", "black_spot", "poisoned", "reeling"],
  },
  /** Insurmountable Advantage: the dice the holder's first roll with advantage each round is made with, the highest kept. */
  insurmountableAdvantage: 3,
} as const satisfies { holyStrikes: { within: number; heal: PassiveGrows }; naturalRegeneration: PassiveGrows; protectiveGuidance: PassiveGrows; darkRituals: PassiveGrows } & Record<string, unknown>;

const hexes = (n: number): string => `${n} ${n === 1 ? "hex" : "hexes"}`;

/** The passives only classes give, by id. Written as PassiveDefs, so the rules read them as they do gear passives. */
export const CLASS_PASSIVES = {
  // Paladin, level 10.
  greater_auras: {
    name: "Greater Auras",
    blurb: `Every aura of yours reaches ${hexes(CLASS_PASSIVE_TUNING.greaterAuras)} further: your abilities' and your gear's`,
    auraReach: CLASS_PASSIVE_TUNING.greaterAuras,
  },
  holy_strikes: {
    name: "Holy Strikes",
    blurb: `Each time an ability of yours hurts an enemy (once a use, however many it hits), the ally within ${hexes(CLASS_PASSIVE_TUNING.holyStrikes.within)} of you with the least HP heals ${CLASS_PASSIVE_TUNING.holyStrikes.heal.base}, more with Vitality and a little with Wisdom. One at ${Math.round(LOW_ALLY_SHARE * 100)}% of their max HP or more is passed over while there is anyone else`,
    strength: CLASS_PASSIVE_TUNING.holyStrikes.heal,
    reactions: [{ on: "ability_hurt", once: "ability", does: [{ kind: "heal", to: "low_ally", within: CLASS_PASSIVE_TUNING.holyStrikes.within }] }],
  },
  // Paladin, level 20.
  protective_aura: {
    name: "Protective Aura",
    blurb: `You and every ally within ${hexes(CLASS_PASSIVE_TUNING.protectiveAura.within)} of you get +${CLASS_PASSIVE_TUNING.protectiveAura.saves} to saves`,
    aura: { range: CLASS_PASSIVE_TUNING.protectiveAura.within, saves: CLASS_PASSIVE_TUNING.protectiveAura.saves, self: true },
  },
  burning_fury: {
    name: "Burning Fury",
    blurb: `Each time you critically hit an enemy, or one critically fails a save against you, on a roll that decides damage (not a save against what a blow leaves, as Prone), it gets ${CLASS_PASSIVE_TUNING.burningFury === 1 ? "a stack" : `${CLASS_PASSIVE_TUNING.burningFury} stacks`} of Burning, hotter the more Wisdom you have`,
    reactions: [{ on: "my_crit", harming: true, does: [{ kind: "stacks", to: "them", effect: "burning", stacks: CLASS_PASSIVE_TUNING.burningFury, grows: ["wis"] }] }],
  },
  // Mage, level 10.
  misty_armor: {
    name: "Misty Armor",
    blurb: `You and your allies get +${CLASS_PASSIVE_TUNING.mistyArmor} Defence while Wet`,
    sideDefence: { condition: "wet", defence: CLASS_PASSIVE_TUNING.mistyArmor },
  },
  hydroconductivity: {
    name: "Hydroconductivity",
    blurb: `Your lightning abilities do ${CLASS_PASSIVE_TUNING.hydroconductivity}% more damage to anything Wet, on top of what lightning already does to it`,
    against: { element: "lightning", condition: "wet", pct: CLASS_PASSIVE_TUNING.hydroconductivity },
  },
  // Mage, level 20.
  gale: {
    name: "Gale",
    blurb: `Your Shove reaches any enemy within ${hexes(CLASS_PASSIVE_TUNING.gale)} you can see, and what it knocks into a wall or over a drop is hurt more with your Intelligence, not your Strength`,
    shove: { range: CLASS_PASSIVE_TUNING.gale, stat: "int" },
  },
  sheer_cold: {
    name: "Sheer Cold",
    blurb: `Saves against being Frozen by you are made against your save DC +${CLASS_PASSIVE_TUNING.sheerCold}. Frozen: it loses its next turn and takes ${FROZEN_MORE_PCT}% more damage until then`,
    dcAgainst: { condition: "frozen", dc: CLASS_PASSIVE_TUNING.sheerCold },
  },
  // Rogue, level 10.
  mobile: {
    name: "Mobile",
    blurb: `Your abilities that move you or put you somewhere else reach ${hexes(CLASS_PASSIVE_TUNING.mobile)} further`,
    moveReach: CLASS_PASSIVE_TUNING.mobile,
  },
  evasive_maneuvers: {
    name: "Evasive Maneuvers",
    blurb: `+${CLASS_PASSIVE_TUNING.evasiveManeuvers.defence} Defence and +${CLASS_PASSIVE_TUNING.evasiveManeuvers.saves} to saves against blows of opportunity`,
    vsOpportunity: CLASS_PASSIVE_TUNING.evasiveManeuvers,
  },
  // Rogue, level 20.
  discount: {
    name: "Discount",
    blurb: `Your Contraband costs ${CLASS_PASSIVE_TUNING.discount.pct}% less gold`,
    priceCut: CLASS_PASSIVE_TUNING.discount,
  },
  insurmountable_advantage: {
    name: "Insurmountable Advantage",
    blurb: `The first time each round you roll with advantage, you roll ${CLASS_PASSIVE_TUNING.insurmountableAdvantage} dice and keep the highest, not 2`,
    advantageDice: { dice: CLASS_PASSIVE_TUNING.insurmountableAdvantage, per: "round" },
  },
  // Druid, level 10.
  symbiosis: {
    name: "Symbiosis",
    blurb: `Your healing abilities heal you too, for ${CLASS_PASSIVE_TUNING.symbiosis === 50 ? "half" : `${CLASS_PASSIVE_TUNING.symbiosis}%`} of the largest heal they give someone else, when they don't heal you. Their heals that come again each turn do the same`,
    healsBack: { pct: CLASS_PASSIVE_TUNING.symbiosis },
  },
  schooling: {
    name: "Schooling",
    blurb: "You and the creatures you summon have advantage on attacks while an ally stands beside the one attacking",
    allyBeside: { summons: true },
  },
  // Druid, level 20.
  entangle: {
    name: "Entangle",
    blurb: `An enemy that ends its turn ${CLASS_PASSIVE_TUNING.entangle.within === 1 ? "beside you" : `within ${hexes(CLASS_PASSIVE_TUNING.entangle.within)} of you`} is Slowed for ${CLASS_PASSIVE_TUNING.entangle.turns} turns`,
    reactions: [{ on: "foe_turn_ended", within: CLASS_PASSIVE_TUNING.entangle.within, does: [{ kind: "condition", effect: "slowed", turns: CLASS_PASSIVE_TUNING.entangle.turns }] }],
  },
  natural_regeneration: {
    name: "Natural Regeneration",
    blurb: `You regenerate ${CLASS_PASSIVE_TUNING.naturalRegeneration.base} as each of your turns starts, more with Vitality`,
    strength: CLASS_PASSIVE_TUNING.naturalRegeneration,
    reactions: [{ on: "turn_started", does: [{ kind: "regen" }] }],
  },
  // Bard, level 10.
  quick_with_a_tune: {
    name: "Quick with a Tune",
    blurb: "You start every fight singing the first shanty among your chosen abilities, free and with no cooldown",
    opensWith: "shanty",
  },
  strengthening_presence: {
    name: "Strengthening Presence",
    blurb: `You and every ally within ${hexes(CLASS_PASSIVE_TUNING.strengtheningPresence.within)} of you, or within your shanty, do ${CLASS_PASSIVE_TUNING.strengtheningPresence.pct}% more damage`,
    presence: CLASS_PASSIVE_TUNING.strengtheningPresence,
  },
  // Bard, level 20.
  never_forget: {
    name: "Never Forget",
    blurb: "The first time in a fight an ally goes down, you and every ally who can see them get a stack of Inspired",
    reactions: [{ on: "ally_downed", once: "fight", does: [{ kind: "uses", to: "self", condition: "inspired", seen: "them" }, { kind: "uses", to: "allies", condition: "inspired", seen: "them" }] }],
  },
  youre_going_down: {
    name: "You're Going Down",
    blurb: "The first time in a fight an enemy falls, every enemy who can see it gets a stack of Fumbling",
    reactions: [{ on: "foe_downed", once: "fight", does: [{ kind: "uses", to: "foes", condition: "fumbling", seen: "them" }] }],
  },
  // Sage, level 10.
  light_of_rebuke: {
    name: "Light of Rebuke",
    blurb: `An enemy that damages you must save against your save DC or be lit with Guiding Light for ${CLASS_PASSIVE_TUNING.lightOfRebuke} turns: every attack on it has advantage`,
    reactions: [{ on: "hurt_by", does: [{ kind: "save_or", effect: "guiding_light", turns: CLASS_PASSIVE_TUNING.lightOfRebuke }] }],
  },
  bright_beacons: {
    name: "Bright Beacons",
    blurb: `Enemies lit by Guiding Light glow, lighting ${hexes(CLASS_PASSIVE_TUNING.brightBeacons)} round them in the dark, and make every attack with disadvantage`,
    foesWith: { condition: "guiding_light", light: CLASS_PASSIVE_TUNING.brightBeacons, attacks: "disadvantage" },
  },
  // Sage, level 20.
  read_the_stars: {
    name: "Read the Stars",
    blurb: `Every hero of your side starts each fight with one of these at random, for ${CLASS_PASSIVE_TUNING.readTheStars.rounds} turns: +${OMEN_BONUS} hex of movement for each AP, +${OMEN_BONUS} to hit, +${OMEN_BONUS} Defence, +${OMEN_BONUS} to saves, or +${OMEN_BONUS} to their save DC`,
    sideOpensWith: CLASS_PASSIVE_TUNING.readTheStars,
  },
  protective_guidance: {
    name: "Protective Guidance",
    blurb: `You, or any ally, whose ability damages an enemy lit by Guiding Light gets a shield of ${CLASS_PASSIVE_TUNING.protectiveGuidance.base}, more with your Wisdom: once a use of the ability`,
    shieldsHitters: { condition: "guiding_light", shield: CLASS_PASSIVE_TUNING.protectiveGuidance },
  },
  // Warden, level 10.
  thick_shields: {
    name: "Thick Shields",
    blurb: `+${CLASS_PASSIVE_TUNING.thickShields} Defence while you have any shield`,
    shieldedDefence: CLASS_PASSIVE_TUNING.thickShields,
  },
  sturdy: {
    name: "Sturdy",
    blurb: "Nothing can move you by force: no shove, pull or sweep",
    unmoved: true,
  },
  // Warden, level 20.
  excessive_force: {
    name: "Excessive Force",
    blurb: `Whatever you push or pull an enemy with moves it ${hexes(CLASS_PASSIVE_TUNING.excessiveForce)} further (a pull still stops beside you)`,
    forceFurther: CLASS_PASSIVE_TUNING.excessiveForce,
  },
  phalanx: {
    name: "Phalanx",
    blurb: `Whenever you gain shield, every ally within ${hexes(CLASS_PASSIVE_TUNING.phalanx.within)} of you gains ${CLASS_PASSIVE_TUNING.phalanx.pct}% of it too`,
    shieldShare: CLASS_PASSIVE_TUNING.phalanx,
  },
  // Warlock, level 10.
  hit_them_while_they_drown: {
    name: "Hit Them While They Drown",
    blurb: "You and the creatures you summon have advantage on attacks against anyone Drowning, and they make their saves against your abilities, and your creatures', with disadvantage",
    vsCondition: { condition: "drowning", advantage: true, saves: "disadvantage", summons: true },
  },
  pulled_down_together: {
    name: "Pulled Down Together",
    blurb: `When an enemy dies Drowning, the nearest other enemy within ${hexes(CLASS_PASSIVE_TUNING.pulledDownTogether.within)} of it gets ${CLASS_PASSIVE_TUNING.pulledDownTogether.stacks === 1 ? "a stack" : `${CLASS_PASSIVE_TUNING.pulledDownTogether.stacks} stacks`} of Drowning`,
    passesOn: { condition: "drowning", ...CLASS_PASSIVE_TUNING.pulledDownTogether },
  },
  // Warlock, level 20.
  dark_rituals: {
    name: "Dark Rituals",
    blurb: `Whenever a hero of your side fells an enemy, they heal ${CLASS_PASSIVE_TUNING.darkRituals.base}, more with your Intelligence`,
    fellHeal: CLASS_PASSIVE_TUNING.darkRituals,
  },
  potent_curses: {
    name: "Potent Curses",
    blurb: `What your curses lay (the Curses, Red Sky at Morning, Man-o'-War's Sting and the Black Spot) lasts ${CLASS_PASSIVE_TUNING.potentCurses.turns === 1 ? "a turn" : `${CLASS_PASSIVE_TUNING.potentCurses.turns} turns`} longer, and anyone carrying something one of them laid holds their breath against Drowning with disadvantage`,
    curses: CLASS_PASSIVE_TUNING.potentCurses,
  },
} satisfies Record<string, PassiveDef>;

/** A passive only a class gives (CLASS_PASSIVES). */
export type ClassPassive = keyof typeof CLASS_PASSIVES;

/** Any passive a hero can hold: from their gear (GEAR_PASSIVES) or their class (CLASS_PASSIVES). */
export type PassiveId = GearPassive | ClassPassive;

/** What a passive does, gear's or a class's. Undefined for an id that is neither. */
export function passiveDef(id: string): PassiveDef | undefined {
  if (Object.hasOwn(GEAR_PASSIVES, id)) return GEAR_PASSIVES[id as GearPassive];
  if (Object.hasOwn(CLASS_PASSIVES, id)) return (CLASS_PASSIVES as Record<string, PassiveDef>)[id];
  return undefined;
}

/** What each passive a unit holds does, as data (PassiveDef). */
export const passiveDefs = (passives: readonly PassiveId[] | undefined): PassiveDef[] => (passives ?? []).flatMap((p) => passiveDef(p) ?? []);

/** Hexes further every aura `unit` gives reaches, for the passives it holds (PassiveDef `auraReach`: Greater Auras). */
export const auraReachOf = (unit: { passives?: readonly PassiveId[] }): number => passiveDefs(unit.passives).reduce((n, d) => n + (d.auraReach ?? 0), 0);

export interface PassivePoolEntry {
  /** An id in GEAR_PASSIVES or CLASS_PASSIVES. */
  id: PassiveId;
  /** The hero level it opens at: one of PASSIVE_LEVELS, which also says the slot it goes in. */
  level: (typeof PASSIVE_LEVELS)[number];
}

export type PassivePools = Record<string, PassivePoolEntry[]>;

/** What each class can choose from, by class id. A class with no entries has no class passives yet. */
export const PASSIVE_POOLS: PassivePools = {
  paladin: [
    { id: "greater_auras", level: 10 },
    { id: "holy_strikes", level: 10 },
    { id: "protective_aura", level: 20 },
    { id: "burning_fury", level: 20 },
  ],
  mage: [
    { id: "misty_armor", level: 10 },
    { id: "hydroconductivity", level: 10 },
    { id: "gale", level: 20 },
    { id: "sheer_cold", level: 20 },
  ],
  rogue: [
    { id: "mobile", level: 10 },
    { id: "evasive_maneuvers", level: 10 },
    { id: "discount", level: 20 },
    { id: "insurmountable_advantage", level: 20 },
  ],
  druid: [
    { id: "symbiosis", level: 10 },
    { id: "schooling", level: 10 },
    { id: "entangle", level: 20 },
    { id: "natural_regeneration", level: 20 },
  ],
  bard: [
    { id: "quick_with_a_tune", level: 10 },
    { id: "strengthening_presence", level: 10 },
    { id: "never_forget", level: 20 },
    { id: "youre_going_down", level: 20 },
  ],
  sage: [
    { id: "light_of_rebuke", level: 10 },
    { id: "bright_beacons", level: 10 },
    { id: "read_the_stars", level: 20 },
    { id: "protective_guidance", level: 20 },
  ],
  warden: [
    { id: "thick_shields", level: 10 },
    { id: "sturdy", level: 10 },
    { id: "excessive_force", level: 20 },
    { id: "phalanx", level: 20 },
  ],
  warlock: [
    { id: "hit_them_while_they_drown", level: 10 },
    { id: "pulled_down_together", level: 10 },
    { id: "dark_rituals", level: 20 },
    { id: "potent_curses", level: 20 },
  ],
};

/** A hero's picks, one per slot (PASSIVE_LEVELS order), or null for a slot left at its first option. */
export type PassiveLoadout = (string | null)[];

/** The options at one slot's level, in the order they are shown: the first is the one held until another is picked. */
export function passiveOptions(classId: string, slot: number, pools: PassivePools = PASSIVE_POOLS): PassivePoolEntry[] {
  const level = PASSIVE_LEVELS[slot];
  return level === undefined ? [] : (pools[classId] ?? []).filter((e) => e.level === level);
}

/** Parse a stored loadout into exactly PASSIVE_SLOTS slots, dropping anything malformed. Whether a pick is still an option is decided by `classPassivesOf`. */
export function parsePassiveLoadout(json: string | null | undefined): PassiveLoadout {
  let raw: unknown;
  try {
    raw = JSON.parse(json ?? "[]");
  } catch {
    raw = [];
  }
  const list = Array.isArray(raw) ? raw : [];
  return Array.from({ length: PASSIVE_SLOTS }, (_, i) => (typeof list[i] === "string" && passiveDef(list[i]) ? (list[i] as string) : null));
}

/**
 * The passive each slot gives a hero of `level`, by slot: their pick if it is still one of that slot's options,
 * else the slot's first option. Null for a slot whose level they have not reached, or that has no options.
 */
export function passiveSlotsOf(classId: string, level: number, loadout: readonly (string | null)[] | undefined, pools: PassivePools = PASSIVE_POOLS): (PassiveId | null)[] {
  return PASSIVE_LEVELS.map((at, slot) => {
    if (level < at) return null;
    const options = passiveOptions(classId, slot, pools);
    return options.find((e) => e.id === loadout?.[slot])?.id ?? options[0]?.id ?? null;
  });
}

/** The class passives a hero holds (passiveSlotsOf), each once, in slot order. */
export function classPassivesOf(classId: string, level: number, loadout: readonly (string | null)[] | undefined, pools: PassivePools = PASSIVE_POOLS): PassiveId[] {
  return [...new Set(passiveSlotsOf(classId, level, loadout, pools).filter((p): p is PassiveId => p !== null))];
}

/** Why `id` can't be picked for `slot` now, or null if it can. */
export function passiveSlotError(classId: string, level: number, slot: number, id: string, pools: PassivePools = PASSIVE_POOLS): string | null {
  if (!Number.isInteger(slot) || slot < 0 || slot >= PASSIVE_SLOTS) return "There is no such slot.";
  if (!passiveOptions(classId, slot, pools).some((e) => e.id === id)) return "That isn't one of the passives for that level.";
  if (level < PASSIVE_LEVELS[slot]) return `That opens at level ${PASSIVE_LEVELS[slot]}.`;
  return null;
}

/** The loadout with `id` picked for `slot`. */
export function withPassiveInSlot(loadout: readonly (string | null)[], slot: number, id: string): PassiveLoadout {
  return Array.from({ length: PASSIVE_SLOTS }, (_, i) => (i === slot ? id : (loadout[i] ?? null)));
}

/**
 * A hero's sheet with their class passives held as their gear's are: added to `passives`, and what they add to the
 * hero's bonuses (PassiveDef `extras`) added to `extras`. Anything that reads a hero's passives or extras (a fight, the
 * hero's figures) takes the sheet through here first.
 */
export function withClassPassives<T extends { classId: string; level: number; passives?: readonly PassiveId[]; extras?: Extras; passiveLoadout?: readonly (string | null)[] }>(
  sheet: T,
  pools: PassivePools = PASSIVE_POOLS,
): T & { passives?: PassiveId[] } {
  const mine = classPassivesOf(sheet.classId, sheet.level, sheet.passiveLoadout, pools).filter((p) => !sheet.passives?.includes(p));
  if (mine.length === 0) return sheet as T & { passives?: PassiveId[] };
  const extras = sumExtras(sheet.extras, ...mine.map((p) => passiveDef(p)?.extras));
  return { ...sheet, passives: [...(sheet.passives ?? []), ...mine], ...(Object.keys(extras).length > 0 ? { extras } : {}) };
}

/**
 * What a hero's gear (`gear`: its Loadout, gear/wear.ts loadoutOf) and their class passives add to besides their stats: the
 * extras anything working out their figures away from a fight (max HP in the sea bag, the hero's detailed stats) reads.
 */
export function heroExtras(classId: string, level: number, gear: { extras: Extras; passives: readonly PassiveId[] }, passiveLoadout: readonly (string | null)[] | undefined): Extras {
  return withClassPassives({ classId, level, extras: gear.extras, passives: gear.passives, passiveLoadout }).extras ?? {};
}
