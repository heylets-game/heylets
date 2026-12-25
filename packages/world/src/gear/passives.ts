// Passives: what a piece does by being held rather than worn. A shield's, in the off hand; a two-handed weapon's, in both
// hands. The data the rules in zone/ read (GEAR_PASSIVES), and the numbers of them (PASSIVE_TUNING). Which piece has which is
// in bases.ts and weapons.ts; classpassives.ts holds the same shapes for a class's own.

import type { Element } from "../content";
import { STAT_LABEL } from "../progression";
import type { Condition } from "../zone/types";
import type { StatKey } from "@heylets/core";
import type { Extras } from "./extras";
import type { TraitReaction } from "./traits";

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
   * `rounds` turns (zone/fighting.ts sideOpening).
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
   * What the holder does when something happens in a fight, as a gear trait's reactions are written (gear/traits.ts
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
