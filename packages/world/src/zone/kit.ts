// What each thing a hero or an enemy can do means on the tiles: what it
// costs (in Action Points), how far it reaches, what shape it
// takes and what it leaves on the ground. The abilities themselves, their
// names and their numbers, are still content.ts: this is the layer that
// puts them on a map. A test fails if an ability or an enemy has no entry.

import type { StatKey, Stats } from "@heylets/core";
import { ABILITIES, CHORUS_PCT, EFFECT_INFO, EFFECT_TICK, ENEMIES, FROZEN_MORE_PCT, OMEN_BONUS, GUARDED_CUT_PCT, STACK_TURNS, SUNDERED_DEFENCE, REELING_AP, WEAKENED_SAVES, BLINDED_REACH, FESTERING_HEAL_PCT, DEEP_CUTS_DAMAGE, VENOM_PCT, VENOM_TURNS, isStacking, type ByLanding, type EffectKind, type Element, type EnemyDef, type Inflict, type Retort, type StackingEffect } from "../content";
import type { AbilityScale, ScaleBy } from "./abilityscale";
import { ENEMY_ABILITIES, ENEMY_BURST, type EnemyAbilityDef } from "./enemyabilities";
import type { AbilitySpec, Effect } from "./spec";
import { BLINK_AP, GEAR_TRAITS, TRAITS, traitAdds } from "../gear/traits";
import { passiveDefs } from "../classpassives";
import { modsOf } from "./mods";
import { HERO_ROLLS, STAT_GROWTH, rangeFor, rangeText, reachBlinded, scaled, type RollRange } from "./rules";
import type { CommonAction, Condition, DotStack, FormKind, GroundPower, ShantyKind, Smuggled, SurfaceKind, Throwable, Unit, UnitCondition, WeatherKind, ZoneState } from "./types";

/**
 * - `single`: one enemy, an attack roll.
 * - `adjacent`: every enemy next to you, an attack roll each.
 * - `cone`: a fan of hexes ahead of you, 1 hex, then 2, then 3, leaning toward the side aimed at. Only the other side is struck: it saves for a weak hit.
 * - `arc`: three hexes next to you, around the one swung at (any hex that way will do), an attack roll for each enemy in them.
 * - `chain`: one enemy, then on to others nearby, an attack roll each.
 * - `blast`: a hex you pick and all around it. Everyone there saves for a weak hit, friend and foe.
 * - `burst`: all around yourself. Enemies save for a weak hit.
 * - `line`: a straight run of hexes from you. Everyone on it saves for a weak hit.
 * - `ally`: one friend (or yourself). No roll.
 * - `self`: yourself.
 */
/** `unit`: anyone but its user, ally or enemy, in range and in sight; what it does is for them, with no roll (Bait and Switch). */
export type Shape = "single" | "adjacent" | "arc" | "cone" | "chain" | "blast" | "burst" | "line" | "ally" | "unit" | "self" | "placed";

/**
 * Action Points (AP): every unit gets AP_TURN at the start of its turn, on top of what it saved (AP_MAX at most), and spends
 * them on anything in any order. What was once an Action costs ACTION_AP, a Bonus action BONUS_AP; 1 AP buys a unit's
 * stride of movement (heroMove in rules.ts; enemyMove below, of which an enemy spends ENEMY_MOVE_AP a turn at most).
 */
export const AP_TURN = 4;
/** A summoned creature gets fewer fresh AP each turn than a hero or an enemy. */
export const SUMMON_AP_TURN = 3;
export const AP_MAX = 6;
export const ACTION_AP = 2;
export const BONUS_AP = 1;

/**
 * What a summon gives each creature it calls, by the creature's kind (a `callAlly` effect's `calls`). `passes`: the
 * caller's stats it takes in place of its own, for its abilities to grow with (its attacks' `scales`) and everything
 * else of it that reads them; `grows`: its "hp", grown with the caller's stats (abilityscale.ts summonHp); `ofCaller`: its
 * HP that share of its caller's max HP instead, its own `hp` and `grows` aside.
 */
export type SummonCalls = Partial<Record<string, { passes: readonly StatKey[]; grows?: readonly AbilityScale[]; ofCaller?: number }>>;

/** What a shanty gives over its kind's own (SHANTY), the Bard's, grown and carried on the song: `hit` and `damage` (Lively), `defence` (Dour). */
export type ShantySong = { hit?: number; damage?: number; defence?: number };

export interface Tactic {
  /** Action Points it takes: ACTION_AP for what was an Action, BONUS_AP for what was a Bonus action. */
  cost: number;
  /** `melee` needs the target next to you. `ranged` and `spell` reach `range` hexes and need a clear line. */
  reach: "melee" | "ranged" | "spell";
  range: number;
  shape: Shape;
  /**
   * `throw`: it reaches as far as its user can throw (throwReach, with all their gear and traits add to that), in place
   * of `range`, which then only stands for an ungeared hero's (Throwing Knife). Blinded still brings it in.
   */
  rangeIs?: "throw";
  /** Blast and burst: how far out from the middle. */
  radius?: number;
  /** An `ally` shape for another of its user's side, never its user (Go for it!). Left out, its user may be the one it is for. */
  others?: boolean;
  /** A burst that catches only those its user can see. Left out, a burst reaches round corners, as every one does today. */
  sight?: boolean;
  /**
   * A melee `single` that leaps first (Lead the Charge): at anyone within `range`, its user springs to the open hex
   * beside them nearest where they stand, as a Dire Wolf's Lunge does (combat.ts leapLanding), and strikes from there.
   */
  leap?: boolean;
  /** Line, cone: how many hexes. */
  length?: number;
  /** Line: how many hexes wide, side by side (lineFrom), 1 left out: a wave or a shove aimed any way (Stay Back!: 3). */
  width?: number;
  /**
   * Placed: how many hexes its user lays down one at a time, each in reach and touching one laid before (Stone Wall).
   * It goes off when the last is laid, or with fewer if its user says so (combat.ts placedWrong).
   */
  places?: number;
  /**
   * Placed: `foes` makes each hex one an enemy of its user's stands on, picked one at a time, apart or together, the
   * ability landing on each as on everyone in an area (Star Cluster). Left out, they are ground it lays (Stone Wall).
   */
  picks?: "foes";
  /**
   * Placed: each hex laid is the middle of a clump of this many hexes about it (weather.ts clusterHexes, turned toward
   * its user), laid anywhere in reach, apart or overlapping; it lands once on everyone in any of them (Meteor Shower).
   */
  clumps?: number;
  /** Chain: how many more targets after the first. */
  jumps?: number;
  /**
   * The user's turns it is not ready for, counted from the one it is used in, each ticking off as that turn ends: 1 is
   * once a turn, 3 is not again until the third turn after. None (0): as often as the AP allow (a weapon's basic attack).
   */
  cooldown?: number;
  /** Added to the attack roll. */
  toHit?: number;
  /**
   * How the ability grows with the user's stats, level and weapon: which of its numbers, with what, and how fast
   * (abilityscale.ts). Left out, it grows as every ability does (abilityscale.ts defaultScales); empty, it never grows.
   */
  scales?: readonly AbilityScale[];
  /**
   * What every hex of ground it lays is grown by (types.ts GroundPower: more damage, hotter Burning, a harder
   * save), carried on the ground. Its numbers can grow (`scales`: "ground.damage", "ground.tick", "ground.dc"); one
   * left out counts from 0. None: ground as its kind always is.
   */
  ground?: GroundPower;
  /** The kinds of ground `ground` is for, of those it lays: the rest are as their kind always is (Unholy Waters: its fire, not its water). Every kind unless said. */
  groundKinds?: readonly SurfaceKind[];
  /** Blast: covers this many hexes in a clump about the one aimed at, in place of a radius (Rust Armor). */
  cluster?: number;
  /** Blast or line: strikes only the other side (Blasting Tone, Rust Armor). */
  foesOnly?: boolean;
  /** Blast: the hex aimed at has to be further than this many hexes from its user and every ally of theirs (Destiny: not beside one). */
  apart?: number;
  /**
   * What using it costs besides AP: `gold` (which grows: "price.gold"), rounded down. The rules only say what is owed
   * (ZoneStep `owed`): the server takes it from the user's own gold, then their party's, and refuses the ability if
   * there is not enough.
   */
  price?: { gold: number };
  /** How it lands on each it reaches: a roll to hit unless it says (spec.ts Landing): their save (Vile Splash, Chain Lightning) or sure. */
  lands?: "save" | "sure";
  /**
   * What it does besides its damage and what it leaves (spec.ts Effect), as either side's ability says it. Its numbers
   * can grow, by "kind.number" (`scales`: "shieldAllies.shield", "steal.gold"). An ability's own `drain` and
   * `selfEffect` (content.ts AbilityDef), and its stat for what it shoves or drags, are added to them as it is used.
   */
  effects?: readonly Effect[];
}

/** How an ability that grows with a main stat and a second one shares its growth between them. They add up to 1. */
export const MAIN_SHARE = 0.7;
export const SECOND_SHARE = 0.3;

/**
 * `what` (a damage, a heal, a shield) growing by a share of its base for every point of `main`: STAT_GROWTH. With a
 * `second` stat, the same growth shared between the two, most of it the main one's; `even` halves it.
 */
export const growsWith = (what: AbilityScale["what"], main: StatKey, second?: StatKey, even = false): AbilityScale => ({
  what,
  by: second ? { [main]: even ? 0.5 : MAIN_SHARE, [second]: even ? 0.5 : SECOND_SHARE } : main,
  share: STAT_GROWTH,
});

/** How much more each stack of Bleeding or Burning a hero leaves takes, as a share of EFFECT_TICK, for every point of the stats it grows with (shared out between them: dotScales). */
export const DOT_PER_POINT = 0.05;
/**
 * What each stack of `kind` an ability leaves takes a turn, grown with these stats: DOT_PER_POINT of EFFECT_TICK a point,
 * split evenly between them (two stats: 2% a point of either). Set to keep pace with enemies' HP (ENEMY_TIER_GROWTH.hp)
 * for a hero in common gear of their tier with its stats evenly spread. `what`: the number it is (ScaledNumber).
 */
export const dotScales = (what: AbilityScale["what"], kind: StackingEffect, ...stats: StatKey[]): AbilityScale[] =>
  stats.map((by) => ({ what, by, add: (EFFECT_TICK[kind] * DOT_PER_POINT) / stats.length, per: 1 }));
/** The same growth from several stats pooled by weight (`{ str: 0.7, wis: 0.3 }`), each point of the pool counting as one stat's point would. */
export const dotScaleBy = (what: AbilityScale["what"], kind: StackingEffect, by: ScaleBy): AbilityScale => ({ what, by, add: EFFECT_TICK[kind] * DOT_PER_POINT, per: 1 });

/** The Mage's lightning against the Wet (an `against` effect). */
const VS_WET = { kind: "against", condition: "wet", pct: 20 } as const satisfies Effect;

const melee = (extra: Partial<Tactic> = {}): Tactic => ({ cost: 2, reach: "melee", range: 1, shape: "single", ...extra });
const shot = (range: number, extra: Partial<Tactic> = {}): Tactic => ({ cost: 2, reach: "ranged", range, shape: "single", ...extra });
const spell = (range: number, extra: Partial<Tactic> = {}): Tactic => ({ cost: 2, reach: "spell", range, shape: "single", ...extra });
const guard = (): Tactic => ({ cost: 1, reach: "spell", range: 0, shape: "self" });
const mend = (range: number, extra: Partial<Tactic> = {}): Tactic => ({ cost: 2, reach: "spell", range, shape: "ally", ...extra });

/** Ice Armor: a shield of `shield` (grown by the Mage's Intelligence) on the one it is for, and Resolute for `saves` of their saves. */
export const ICE_ARMOR = { shield: 5, saves: 1 };

/** Whirlwind: those it throws up come down within `range` hexes of its middle, from a fall of `levels` levels. */
export const WHIRLWIND = { range: 3, levels: 2 };

/** Bolster: a shield of `shield` points (grown by the Paladin's Vitality and Wisdom) on them and every ally within `range`. */
export const BOLSTER = { range: 2, shield: 10 };

/**
 * The Warden's. Endure: a shield of `shield` (grown by Vitality) on themselves (and they are Guarded: content.ts).
 * Overwhelm drives an enemy `hexes` back (`weak` on a weak hit, `crit` on a critical), and Stuns it `stun` of its turns if it is driven into a wall. Stone Wall raises a wall of
 * `hexes` hexes for `rounds` rounds; the user's side gets `defence` more Defence beside it. Bulwark Strike shields the Warden
 * `shield` (grown by Vitality) first, then adds `perShield` of their shield to the damage, but never more than `upTo` times
 * the most the blow could roll without it. Taunt reaches `range` hexes, for `rounds`.
 */
export const ENDURE = { range: 0, shield: 5 };
export const OVERWHELM = { hexes: 2, weak: 1, crit: 3, stun: 1 };
/** How long the water anything leaves lasts, whatever left it (abilities, a water skin, rain, ice melting). */
export const WATER_ROUNDS = 3;
export const STONE_WALL = { hexes: 3, rounds: 3, defence: 1 };
export const BULWARK = { shield: 2, perShield: 0.5, upTo: 1 };
export const TAUNT = { range: 2, rounds: 2 };
/** Sturdy Blow (the maul): a shield of `shield` (grown by the user's Vitality), on top of any they have, hit or miss. */
export const STURDY = { shield: 2 };
/**
 * Stand Strong (the maul): a shield of `shield` (grown by the user's Vitality), and `perFoePct`% of it more for each
 * enemy beside them (rounded down), on top of any they have.
 */
export const STAND_STRONG = { shield: 2, perFoePct: 50 };
/** Against the Waves (the axe): a shield of `shield` (grown by the user's Vitality), `waterPct`% more standing in water. */
export const AGAINST_WAVES = { range: 0, shield: 4, waterPct: 40 };

/**
 * Weather (weather.ts), by kind: how many rounds of a fight it hangs on after the one it is made in. Rain heals
 * `heal` (once a turn) and keeps `water` rounds of water under itself; the winds Haste the caster's side and Slow the other.
 */
export const WEATHER = {
  rain: { rounds: 3, heal: 4.5, water: WATER_ROUNDS, keepsWet: true },
  wind: { rounds: 3 },
  // Coral Field: cuts and Slows the other side, once a turn, as one starts a turn in it or walks into it on its turn.
  coral: { rounds: 4, damage: 1 },
  // Snowstorm: ice damage to the other side, once a turn, as one starts a turn in it or walks into it on its turn,
  // saved against (`save`) for a weak hit; a failed save leaves what the ability's `bySave` says (a chance of Frozen).
  snow: { rounds: 3, damage: 2, save: true, pelts: true },
  // Hurricane: pelts the other side as a Snowstorm does (its harm, and a failed save's Reeling, the ability's), lays water
  // under itself as it is made, and moves a hex at the start of each of its maker's turns, away from where they stood.
  hurricane: { rounds: 3, damage: 4, save: true, pelts: true, water: WATER_ROUNDS, drifts: 1 },
  // A Sea Anemone, on one hex: heals (`heal`) its maker's side standing on it as each starts a turn there, and gives them
  // `saves` more on saves; every one of the other side that ends a turn on it or beside it saves against its sting (`damage`).
  anemone: { rounds: 3, heal: 3, damage: 2, save: true, saves: 2, stings: 1 },
  // Stone Wall: a wall, standing where it was raised. Its own side sees over it.
  wall: { rounds: STONE_WALL.rounds, blocks: true, blinds: "foes" },
  // Depth Charge: a mine on one hex, in everyone's way and sight, until the fight is over (`lasts`), `most` of them a
  // maker. Whoever is moved into it by force sets it off: every foe of its maker's beside it saves against `damage`.
  mine: { rounds: 1, blocks: true, blinds: "all", lasts: "fight", most: 2, damage: 6, save: true, bursts: 1 },
  // An Earthquake's cracked ground: it heaves as its maker's next turn begins, and is gone (weather.ts quakeAtTurn).
  // Should that turn not come in the next round, it settles at the round's end.
  quake: { rounds: 1 },
  // Siren's Call: the siren's image on the hex those Lured to it are drawn to. It does nothing itself, blocks no one and
  // hides nothing; it stays while any of them has still to go to it (`holds`).
  siren: { rounds: 1, lasts: "fight", image: true, holds: "lured" },
  // Smoke Bomb: a cloud of smoke. Its maker's side in it is Obscured (attacks on them have disadvantage, theirs have
  // advantage); the other side in it is Blinded. Each only while they stand in it (`keeps`).
  smoke: { rounds: 2, keeps: { own: "obscured", foes: "blinded" } },
  // Destiny: a mark on one hex for the round. The first of its maker's side to walk onto it on their turn is Destined
  // for 3 rounds, 5% more damage for every hex they were from it as it was made, and it is gone.
  destiny: { rounds: 1, claim: { condition: "destined", rounds: 3, perHex: 5 } },
  // Vines: a wall of thorny roots, standing where it was raised for as long as a Stone Wall does. Nobody passes it, but it hides nothing.
  vines: { rounds: STONE_WALL.rounds, blocks: true },
} satisfies Record<WeatherKind, WeatherRule>;

/**
 * What any weather may be, besides how long it lasts: what it heals or hurts with, and how it stands in the way.
 * `blocks`: nobody walks, lands, is moved or leaps onto or over its hexes (geometry.ts blockerAt, leapCrosses).
 * `blinds`: who cannot see through it, the other side of its maker's or everyone. `lasts: "fight"`: it does not wear
 * away with the rounds but stays until the fight is over (and goes out of one at the next round). `most`: how many of
 * it one maker can have out at once; a new one past that takes the place of their oldest. `bursts`: it goes off when
 * someone is moved into it by force, every foe of its maker's within that many hexes saving against its `damage`.
 * `image`: it does nothing to anyone, only shows something (a siren). `holds`: it stays only while someone has this
 * condition from its maker, and goes at the end of a turn that leaves nobody with it (weather.ts weatherAtTurnEnd).
 * `water`: it lays that many rounds of water under itself as it is made and wherever it drifts to; `keepsWet`: and again
 * as each turn starts (a rain cloud). `pelts`: it acts on the other side of its maker's, once a turn, as it is made, as
 * one starts a turn in it or walks into it on its turn: a save against its `damage` for a weak hit, and a failed save
 * leaves what the ability that made it says (`saveOr`, `bySave`). `drifts`: it moves that many hexes at the start of
 * each of its maker's turns, straight away from where they stood as they made it; nothing stops it, and it is gone
 * once it has gone off the map (weather.ts driftAtTurn). `keeps`: a condition on each of its maker's side (`own`) and of
 * the other side (`foes`) standing in it, for as long as they do and no longer (engine.ts syncAuras): it does nothing else.
 * `claim`: the first of its maker's side to walk into it on their turn takes its `condition` for `rounds`, its number
 * `perHex` for every hex they were from it as it was made (Weather `far`), and it is gone. Nobody else
 * claims it, and it does nothing to the other side. Its hexes have to be ground somebody could stand on.
 */
export interface WeatherRule {
  rounds: number;
  heal?: number;
  damage?: number;
  water?: number;
  keepsWet?: boolean;
  pelts?: boolean;
  drifts?: number;
  save?: boolean;
  saves?: number;
  stings?: number;
  blocks?: boolean;
  blinds?: "foes" | "all";
  lasts?: "fight";
  most?: number;
  bursts?: number;
  image?: boolean;
  holds?: Condition;
  keeps?: { own?: Condition; foes?: Condition };
  claim?: { condition: Condition; rounds: number; perHex: number };
}

/** The rule for one kind of weather (WEATHER, read as a WeatherRule). */
export const weatherRule = (kind: WeatherKind): WeatherRule => WEATHER[kind];

/**
 * Aqueous Regeneration: a heal now, and the ally regenerates as much (not a heal) at the start of each of their turns for
 * `rounds` (its amount as the Druid grew it when they laid it on, rolled afresh each time); `water` more on each for one standing in water.
 */
export const AQUEOUS = { rounds: 3, water: 2 };
/** Coral Armor: `defence` more for `rounds`, and `thorns` (grown with the Druid's Wisdom and Vitality) to whoever lands a blow on it up close. */
export const CORAL_ARMOR = { defence: 2, rounds: 3, thorns: 2 };
/**
 * The Bard's shanties (song.ts): sung for `rounds` of the Bard's turns, reaching `radius` hexes and a hex more for each
 * ally who joins. Lively: `hit` to hit and `damagePct`% more damage (a share of each blow, as Rallied's). Dour: `defence`. Wind-god's: `move`
 * more movement and no Slowing. Revitalizing: everyone in it regenerates `heal` as their turn starts (not a heal), and whoever
 * joins it is healed `join` there and then (both grown with the Bard's Agility). Each joining adds `surge` (Lively) or `perJoin` more of
 * it, until the Bard's next turn.
 */
export const SHANTY = {
  rounds: 4,
  radius: 2,
  lively: { hit: 2, damagePct: 10, surge: 1 },
  dour: { defence: 2, perJoin: 1 },
  windgod: { move: 1, perJoin: 1 },
  revitalizing: { heal: 1, join: 5, perJoin: 1 },
};

/** Tomfoolery: how near the one it knocks flat each hero who laughs at them must be, in hexes, and in sight of them. */
export const TOMFOOLERY = { range: 2 };

/** Go for it!: how far off the ally may be, and the Vigor it gives: AP more for each of so many of their turns (AP_MAX at most, as ever). */
export const GO_FOR_IT = { range: 6, ap: 2, turns: 1 };
/** Imbue Vigor: how far off the ally may be, and the Vigor it gives. */
export const IMBUE_VIGOR = { range: 5, ap: 1, turns: 3 };

/**
 * Hornpipe: everyone of the Bard's side within `range` is Rallied for `rounds`, their next attack `pct`% harder, and never by less than `atLeast`.
 */
export const RALLY = { range: 2, rounds: 1, pct: 20, atLeast: 1 };

/** Revitalizing Splash: how many hexes it covers, and the rounds of water it leaves on them. */
export const SPLASH = { hexes: 4, water: WATER_ROUNDS };

/** A creature a hero can call into a fight (summon.ts): played by the hero's player, on the hero's initiative. */
export interface SummonDef {
  name: string;
  /** Its HP before the spell that calls it grows it (a `callAlly` effect's `calls`): any number, the HP it is called with rounded down. */
  hp: number;
  /** Hexes more it covers for each AP of movement over water (a sea turtle's 1), on top of its `move` (Unit `waterStep`). */
  swim?: number;
  move: number;
  /** Its Defence: its own, whatever its caller's is. */
  defence: number;
  /**
   * What it fights with. It has no stats of its own: its attacks and its HP grow with the stats its spell passes from its
   * caller (a `callAlly` effect's `calls`), and nothing else of it reads a stat (summon.ts calledAs).
   */
  abilities: string[];
  /** How many hexes it stands on (geometry.ts bulk): 3 for one as big as a great enemy, its hexes laid as theirs are. One unless said. */
  size?: 3;
  /** It flies, as a bat does (geometry.ts flies): over water, cliffs, rough going and what lies on the ground. */
  fly?: boolean;
  /** What it adds to every save it makes (engine.ts saveBonus). None unless said. */
  saves?: number;
}

/**
 * The Druid's sea turtle: slow, hard to hurt and hard to get through, with a light bite.
 * It lasts until it falls, another is called, or the fight is over.
 */
export const SEA_TURTLE: SummonDef = {
  name: "Sea Turtle",
  hp: 13.6,
  swim: 1,
  move: 1,
  defence: 15,
  abilities: ["turtle_bite"],
};

/**
 * The Druid's sea snake: a little less HP than a sea turtle, far easier to hit, quicker on land and in the water, with
 * a bite that may leave its target Poisoned. It lasts until it falls, another snake is called, or the fight is over.
 */
export const SEA_SNAKE: SummonDef = {
  name: "Sea Snake",
  hp: 12.75,
  swim: 1,
  move: 2,
  defence: 10,
  abilities: ["snake_bite"],
};

/**
 * The Warlock's sunken sailors, called up two at a time: a gunner with a light pistol that reaches 4 hexes, and a cutlass
 * who stands up to more and hits the harder of the two. Between them about as much to get through as a sea turtle.
 */
export const DROWNED_GUNNER: SummonDef = {
  name: "Drowned Gunner",
  hp: 1.6,
  move: 2,
  defence: 13,
  abilities: ["sailor_pistol"],
};
export const DROWNED_CUTLASS: SummonDef = {
  name: "Drowned Cutlass",
  hp: 2.4,
  move: 2,
  defence: 15,
  abilities: ["sailor_scimitar"],
};

/**
 * The Warlock's sea monster: three hexes of eyes and tentacles, slow, lashing two enemies beside it at once. Its HP is
 * grown with its caller's Intelligence as the sunken sailors' is, from 1.6 times a drowned cutlass's: about a fifth more
 * than the Warlock's own HP, as a Warlock in gear of Intelligence has.
 */
export const SEA_MONSTER: SummonDef = {
  name: "Sea Monster",
  hp: DROWNED_CUTLASS.hp * 1.6,
  move: 2,
  defence: 13,
  abilities: ["monster_lash"],
  size: 3,
};

/**
 * The Druid's seagulls, called two at a time: they fly, and are hard to hit and quick to shake things off, but frail,
 * each with about a third of the Druid's HP (grown with their Wisdom: Summon Seagulls), and a sharp peck.
 */
export const SEAGULL: SummonDef = {
  name: "Seagull",
  hp: 4.7,
  move: 2,
  defence: 14,
  saves: 2,
  fly: true,
  abilities: ["gull_peck"],
};

/** Every creature that can be called, by its kind (the unit's `kind`). */
export const SUMMONS: Record<string, SummonDef> = { sea_turtle: SEA_TURTLE, sea_snake: SEA_SNAKE, seagull: SEAGULL, drowned_cutlass: DROWNED_CUTLASS, drowned_gunner: DROWNED_GUNNER, sea_monster: SEA_MONSTER };

/**
 * What a summoning ability calls: the creatures' kinds, the first on the hex aimed at and the rest beside it. A call
 * sends away only what its caller called before by the same call: a Druid's snake and turtle can be out together.
 */
export type SummonCall = "sea_turtle" | "sea_snake" | "seagulls" | "sunken_sailors" | "sea_monster";
export const SUMMON_CALLS: Record<SummonCall, string[]> = { sea_turtle: ["sea_turtle"], sea_snake: ["sea_snake"], seagulls: ["seagull", "seagull"], sunken_sailors: ["drowned_cutlass", "drowned_gunner"], sea_monster: ["sea_monster"] };

/**
 * A form a unit is changed into for a while (a `form` effect): a condition by the form's name. Its `abilities` are all
 * it can use while it lasts, in place of its own (its items and the common actions are still its own). It has an HP of
 * its own that blows take from first, a Defence in place of its own and more on its saves, as the effect that changes it
 * says. `lends`: its maker's stats that its abilities grow with, whoever wears it (abilityscale.ts grower).
 */
export interface FormDef {
  name: string;
  abilities: readonly string[];
  lends: readonly StatKey[];
}
export const FORMS: Record<FormKind, FormDef> = {
  water_elemental: { name: "Water Elemental", abilities: ["water_slam", "gush", "whirlpool", "water_whip"], lends: ["wis"] },
};

/** Water Elemental Form: for `rounds` of the wearer's turns, `hp` of its own (grown by the Druid's Vitality), Defence `defence` and `saves` more on saves. */
export const WATER_FORM = { rounds: 3, hp: 20, defence: 15, saves: 3 };
/** Gush and Water Whip: a failed save pushes `hexes`, a critical fail `critFail`. */
export const WATER_PUSH = { hexes: 1, critFail: 2 };

/**
 * Pickpocket's gold, and what it grows by a point of Dexterity and Agility (0.7 and 0.3), as a share of it: set on
 * 2026-12-02 so that a Rogue in common gear of the map's tier takes about what an enemy there drops when it drops gold
 * (spoils.ts: about 4 at tier 1, 14 at tier 20, 34 at tier 60), within 3% from tier 1 to 60.
 */
export const PICKPOCKET_GOLD = 3.1;
export const PICKPOCKET_GROWTH = 0.016;
/** How far a chain of lightning (the `chain` shape) leaps from one foe to the nearest one it has not struck, in hexes (combat.ts). */
export const CHAIN_HOP = 2;
/** How many hexes a rain cloud covers: the one aimed at and the nearest ones beside it (weather.ts rainHexes). */
export const RAIN_HEXES = 3;
/** How far any hero can throw, in hexes, before what their gear adds (the throw_range extra). */
export const THROW_RANGE = 6;
/** How far Smuggler's Route takes the Rogue (and whoever comes along), and how far Tactical Retreat does. */
export const ROUTE_RANGE = 3;
export const RETREAT_RANGE = 4;
/** Bait and Switch: how far off the ally or enemy may be. */
export const SWITCH_RANGE = 6;
/** Sneak: everyone beside the Rogue goes Unseen with them, for this many of their turns. */
export const SNEAK = { range: 1, rounds: 3 };
/** Contraband (each of them): how many of its thing it slips into one pack (the user's or an ally's), and for how many of its holder's turns they are good. */
export const CONTRABAND = { rounds: 3, count: 1 };
/**
 * What each Contraband costs in gold with no stats, by the thing it smuggles, and what that grows by a point of Dexterity
 * and Agility (0.7 and 0.3), as a share of it. The fire bomb's was set on 2026-12-03 to grow as fast as what a map pays a
 * hero alone, its coin and half its gear sold: for a Rogue in common gear of the map's tier, about 15% of that at every
 * tier from 1 to 60 (15 gold at tier 1, 122 at tier 20, 330 at tier 60). The others are the fire bomb's, in the measure
 * the apothecary's own are to his fire bomb (keepers.ts SHELF_PRICES: poison 9 and healing 10 to fire's 11), so each of
 * his is about 30% cheaper than its Contraband: change them together.
 */
export const CONTRABAND_PRICE: Partial<Record<Throwable, number>> = { fire: 6.5, poison: 5.3, healing: 5.9 };
export const CONTRABAND_GROWTH = 0.07;
/** The condition that holds what Contraband has smuggled of `item` into a pack, its `amount` how many. */
export const smuggledKind = (item: Throwable): Smuggled => `smuggled_${item}`;
/** A Contraband that smuggles `item`: priced CONTRABAND_PRICE[item], grown as all of them are. */
const contraband = (item: Throwable): Tactic =>
  mend(5, {
    cost: 1,
    cooldown: 4,
    price: { gold: CONTRABAND_PRICE[item]! },
    scales: [{ what: "price.gold", by: { dex: 0.7, agi: 0.3 }, share: CONTRABAND_GROWTH }],
    effects: [{ kind: "smuggle", item, rounds: CONTRABAND.rounds, count: CONTRABAND.count }],
  });

/**
 * The Sage's stars (stars.ts). Guiding Light lasts `rounds` of the enemy's turns. Constellation puts a star on a hex
 * up to the ability's range off, and links from it an ally at most `link` hexes from the last one linked, in clear sight. Chart a Course gives `speed` movement for each AP of movement toward a mark up to
 * `range` hexes off, for `rounds` of the Sage's turns. North Star lasts `rounds` of the ally's turns, and each blow of theirs
 * leaves `burn` rounds of Burning.
 */
export const GUIDING_LIGHT = { rounds: 3 };
export const CONSTELLATION = { link: 4 };
export const CHART = { range: 8, speed: 1, rounds: 4 };
export const NORTH_STAR = { rounds: 3 };
/** Star Cluster: up to `picks` enemies, each in range and in sight. */
export const STAR_CLUSTER = { picks: 3 };
/** Meteor Shower: `areas` clumps of `hexes` hexes each, laid one at a time. */
export const METEOR_SHOWER = { areas: 3, hexes: 3 };
/** Great Comet: a line `length` hexes long, from the Sage. */
export const GREAT_COMET = { length: 6 };
/** Motes of Light: `uses` motes each on the ally and the Sage, each spent for `damage` more (grown with the Sage's Wisdom). */
export const MOTES = { uses: 3, damage: 2 };

/**
 * The Warlock's (drowning.ts). Drowning is stacks on an enemy, for `rounds` of its turns, each stack laid on starting the count
 * again for all of them. At the start of each of its turns it takes `tickPct`% of its max HP for every stack (drowningDamage), then saves (Vitality) against the save DC of
 * whoever laid it, less `under`, and `perStack` more for every stack (breathDc), or loses ACTION_AP of its AP. Curse of Drowning lasts `rounds` of the enemy's turns. The Black Spot lasts
 * `rounds`. Red Sky at Morning lasts `rounds`. Unholy Waters leaves `water` rounds of water and `fire` rounds of fire.
 */
export const DROWNING = { rounds: 3, tickPct: 5, under: 9, perStack: 2 };

/** The save to hold its breath with `stacks` of Drowning on it, laid by one whose save DC is `dc` (HERO_ROLLS.saveDc when not known). */
export const breathDc = (stacks: number, dc: number = HERO_ROLLS.saveDc): number => dc - DROWNING.under + DROWNING.perStack * stacks;

/** What Drowning takes at the start of a turn: DROWNING.tickPct% of the unit's max HP for each stack, rounded down, never less than 1 a stack. */
export const drowningDamage = (unit: Pick<Unit, "maxHp">, stacks: number): number =>
  stacks <= 0 ? 0 : Math.max(stacks, Math.floor((unit.maxHp * DROWNING.tickPct * stacks) / 100 + 1e-9));
export const DROWNING_CURSE = { rounds: 3 };
export const BLACK_SPOT = { rounds: 4 };
export const RED_SKY = { rounds: 3 };
/** Curse of Restlessness: for `rounds` of its turns, the enemy cursed spends `ap` AP of each on a walk a random way (ai.ts restlessStep). */
export const RESTLESS = { rounds: 3, ap: 1 };
/**
 * Siren's Call: every enemy within `radius` of the siren saves or is Lured to it, its next turn starting with a walk as
 * near it as it can get (`rounds`: that one turn).
 */
export const SIREN = { radius: 3, rounds: 1 };
export const UNHOLY_WATERS = { water: WATER_ROUNDS, fire: 2 };

/** Block (the greatsword): a shield of `shield` points (grown by the user's Vitality and Wisdom) on themselves. */
export const BLOCK = { range: 0, shield: 6 };

export const AURAS = {
  range: 2,
  beaconLight: 2,
  beaconHit: 2,
  heal: 2,
};

/**
 * Auras that lift those near their bearer by a condition: while the bearer stands with the aura on, every one of its
 * side within AURAS.range (and what reaches it further: classpassives.ts auraReachOf) has the condition, and loses it
 * the moment they are out of reach or the aura is gone (engine.ts syncAuras). Might Aura: Mighty.
 */
/** Conditions whose number is how much more damage, in percent, their bearer deals (numbers.ts damageShares): Destined. */
export const DAMAGE_PCT_CONDITIONS: ReadonlySet<Condition> = new Set<Condition>(["destined"]);

export const AURA_GIVES: Partial<Record<Condition, Condition>> = { might: "mighty" };

/** The flat bonuses a condition gives its bearer while it lasts, by what they go to (CONDITION_BONUS). */
export type ConditionBonus = "stride" | "toHit" | "defence" | "saves" | "dc";
/**
 * What a condition adds to its bearer's numbers while it lasts, for any condition whose whole effect is a flat bonus:
 * hexes more for each AP of walking (`stride`), to hit, to Defence, to saves, and to the DC of saves against them
 * (zone.ts a turn's stride, engine.ts attackContext, defenceMods, saveMods, saveDcOf).
 */
export const CONDITION_BONUS: Partial<Record<Condition, Partial<Record<ConditionBonus, number>>>> = {
  omen_stride: { stride: OMEN_BONUS },
  omen_hit: { toHit: OMEN_BONUS },
  omen_defence: { defence: OMEN_BONUS },
  omen_saves: { saves: OMEN_BONUS },
  omen_dc: { dc: OMEN_BONUS },
};

export const TACTICS: Record<string, Tactic> = {
  punch: melee({ scales: [growsWith("damage", "str")] }),
  // Paladin
  bash: melee({
    scales: [growsWith("damage", "str")],
  }),
  recover: { ...guard(), cooldown: 1, scales: [growsWith("heal", "vit", "wis")], effects: [{ kind: "mend" }] },
  // Block: its shield grows at STAT_GROWTH with Vitality and Wisdom added together, three parts Vitality to one of Wisdom.
  block: { ...guard(), cooldown: 1, scales: [{ what: "shieldAllies.shield", by: { vit: 0.75, wis: 0.25 }, share: STAT_GROWTH }], effects: [{ kind: "shieldAllies", range: BLOCK.range, shield: BLOCK.shield }] },
  flail_strike: melee({ scales: [growsWith("damage", "str")] }),
  armor_crush: melee({ cost: 1, cooldown: 1, scales: [growsWith("damage", "str")] }),
  cleave: melee({ shape: "arc", scales: [growsWith("damage", "str")] }),
  // Paladin class abilities
  beacon_aura: { cost: 1, reach: "spell", range: 0, shape: "self", cooldown: 1, effects: [{ kind: "aura", condition: "beacon", rounds: 4 }] },
  // Its heal each turn: AURAS.heal, grown by Vitality and Wisdom as any heal is, carried on the aura.
  healing_aura: { cost: 1, reach: "spell", range: 0, shape: "self", cooldown: 1, scales: [growsWith("aura.heal", "vit", "wis")], effects: [{ kind: "aura", condition: "healing_aura", rounds: 4, heal: AURAS.heal }] },
  might_aura: { cost: 1, reach: "spell", range: 0, shape: "self", cooldown: 1, effects: [{ kind: "aura", condition: "might", rounds: 4 }] },
  // A cone of light from the Paladin, its damage seven parts Strength to three of Wisdom: Blinded on a failed save (content.ts bySave).
  // Its damage and its Burning grow alike, with the Paladin's Strength and Wisdom pooled (as Blinding Light's damage does).
  lighthouse_beam: spell(5, { shape: "line", length: 5, cooldown: 3, scales: [{ what: "damage", by: { str: 0.7, wis: 0.3 }, share: STAT_GROWTH }, dotScaleBy("save_or.tick", "burning", { str: 0.7, wis: 0.3 })] }),
  blinding_light: spell(3, { shape: "cone", length: 3, cooldown: 3, scales: [{ what: "damage", by: { str: 0.7, wis: 0.3 }, share: STAT_GROWTH }] }),
  // A leap at one up to 3 off (2 hexes of leap, then a blow by hand); those of its side round where the Paladin set off from are healed and given a Tailwind, and the Paladin healed with them.
  lead_the_charge: melee({ range: 3, leap: true, cooldown: 3, scales: [growsWith("damage", "str"), growsWith("heal", "wis")], effects: [{ kind: "rouse", range: 2, tailwind: 1, healsUser: true }] }),
  branding_strike: melee({ cooldown: 3, scales: [growsWith("damage", "str"), ...dotScales("target_effect.tick", "burning", "wis")] }),
  // A burst round the user that everyone in it saves against for a weak hit, Burning only on a failed save.
  stoke_the_fire: spell(0, {
    shape: "burst",
    radius: 1,
    cooldown: 3,
    scales: [
      growsWith("damage", "str"),
      ...dotScales("save_or.tick", "burning", "wis"),
    ],
  }),
  bolster: {
    cost: 2,
    reach: "spell",
    range: 0,
    shape: "self",
    cooldown: 4,
    scales: [growsWith("shieldAllies.shield", "vit", "wis", true)],
    effects: [
      { kind: "shieldAllies", range: BOLSTER.range, shield: BOLSTER.shield },
    ],
  },
  show_the_way: mend(5, { cost: 1, cooldown: 3, scales: [growsWith("heal", "vit", "wis", true)], effects: [{ kind: "mend" }, { kind: "clearWay" }] }),
  // Mage
  shock: spell(6, {
    scales: [growsWith("damage", "int")],
    effects: [
      VS_WET,
    ],
  }),
  mend: mend(5, { cooldown: 1, scales: [growsWith("heal", "int")], effects: [{ kind: "mend" }] }),
  stab: melee({ scales: [growsWith("damage", "dex")], effects: [{ kind: "edge", pct: 20 }] }),
  eviscerate: melee({
    cooldown: 3,
    scales: [
      growsWith("damage", "dex"),
      ...dotScales("save_or.tick", "bleeding", "dex", "agi"),
    ],
  }),
  bow_shot: shot(7, { scales: [growsWith("damage", "dex")] }),
  take_aim: { ...guard(), cooldown: 1, effects: [{ kind: "steady", uses: 1 }] },
  tear: melee({
    scales: [
      growsWith("damage", "dex"),
      ...dotScales("save_or.tick", "bleeding", "int", "agi"),
    ],
  }),
  snag: shot(3, {
    cooldown: 1,
    scales: [growsWith("damage", "dex")],
  }),
  // Ship's guns
  pistol_shot: shot(6, { scales: [growsWith("damage", "dex")] }),
  pistol_whip: melee({ cost: 1, cooldown: 1, scales: [growsWith("damage", "dex", "str")] }),
  scattershot: shot(3, { shape: "cone", length: 3, cooldown: 2, scales: [growsWith("damage", "dex", "str", true)] }),
  bludgeon: melee({ scales: [growsWith("damage", "str")] }),
  harpoon_shot: shot(6, { cooldown: 3, scales: [growsWith("damage", "str", "dex", true)], effects: [{ kind: "pull", hexes: 2 }] }),
  barbed_line: shot(3, {
    scales: [growsWith("damage", "str", "dex", true)],
  }),
  slicing_wind: spell(6, { scales: [growsWith("damage", "int")], effects: [{ kind: "stride", hexes: 1 }] }),
  winds_blessing: mend(5, { cost: 1, cooldown: 1, scales: [growsWith("heal", "int", "dex")], effects: [{ kind: "mend" }, { kind: "tailwind", n: 1 }] }),
  waterbolt: spell(6, { scales: [growsWith("damage", "int")], effects: [{ kind: "ground", surface: "water", rounds: WATER_ROUNDS }] }),
  lightning_strike: spell(5, {
    cooldown: 2,
    scales: [growsWith("damage", "int")],
    effects: [
      VS_WET,
    ],
  }),
  // Mage class abilities
  soothing_rain: spell(5, { shape: "blast", radius: 1, cooldown: 4, scales: [growsWith("heal", "int")], effects: [{ kind: "weather", weather: "rain" }] }),
  chain_lightning: spell(5, { cost: 3, shape: "chain", jumps: Infinity, cooldown: 3, scales: [growsWith("damage", "int")], lands: "save", effects: [VS_WET] }),
  // It never misses; the save is only for what it leaves: Reeling 2 on a save made, Stunned on one failed (content.ts bySave).
  roar_of_thunder: spell(5, { cooldown: 2, lands: "sure", effects: [{ kind: "push", hexes: 1 }] }),
  trade_winds: spell(5, { shape: "blast", radius: 2, cooldown: 4, effects: [{ kind: "weather", weather: "wind" }] }),
  // A blast whose damage and fall grow seven parts with Intelligence to three with Dexterity; the fall is one of WHIRLWIND.levels (combat.ts launchUp).
  whirlwind: spell(5, {
    shape: "blast",
    radius: 1,
    cooldown: 3,
    scales: [{ what: "damage", by: { int: 0.7, dex: 0.3 }, share: STAT_GROWTH }],
    effects: [{ kind: "launch", range: WHIRLWIND.range, levels: WHIRLWIND.levels, by: { int: 0.7, dex: 0.3 } }],
  }),
  tidal_wave: spell(5, { shape: "line", length: 5, cooldown: 3, scales: [growsWith("damage", "int")], effects: [{ kind: "sweep" }, { kind: "ground", surface: "water", rounds: WATER_ROUNDS }] }),
  // Its harm is the weather's (WEATHER.snow), grown with Intelligence as a blow of its would be (weather.ts makeWeather).
  snowstorm: spell(5, { cost: 3, shape: "blast", radius: 1, cooldown: 4, scales: [growsWith("damage", "int")], effects: [{ kind: "weather", weather: "snow" }] }),
  // Its harm is the weather's (WEATHER.hurricane), grown with Intelligence; it drifts off away from where it was cast.
  hurricane: spell(3, { cost: 4, shape: "blast", radius: 1, cooldown: 4, scales: [growsWith("damage", "int")], effects: [{ kind: "weather", weather: "hurricane" }] }),
  sleet: spell(5, { shape: "blast", cluster: 3, foesOnly: true, cooldown: 3, scales: [growsWith("damage", "int")], effects: [{ kind: "ground", surface: "ice", rounds: 3 }] }),
  ice_armor: mend(6, { cooldown: 3, scales: [growsWith("ward.shield", "int")], effects: [{ kind: "ward", shield: ICE_ARMOR.shield, saves: ICE_ARMOR.saves }] }),
  // Rogue
  // Rogue class abilities
  smugglers_route: { cost: 1, reach: "spell", range: ROUTE_RANGE, shape: "self", cooldown: 4, effects: [{ kind: "blink", range: ROUTE_RANGE, carry: true }] },
  sneak: { cost: 2, reach: "spell", range: 0, shape: "self", cooldown: 5, effects: [{ kind: "hide", range: SNEAK.range, rounds: SNEAK.rounds }] },
  pickpocket: melee({
    cost: 1,
    cooldown: 1,
    // Its gold: PICKPOCKET_GOLD, grown PICKPOCKET_GROWTH a point of Dexterity and Agility (0.7 and 0.3): about what a
    // fallen enemy of the map's tier drops (spoils.ts: its table's gold and half the tier more).
    scales: [growsWith("damage", "dex"), { what: "steal.gold", by: { dex: 0.7, agi: 0.3 }, share: PICKPOCKET_GROWTH }],
    effects: [
      { kind: "steal", gold: PICKPOCKET_GOLD },
    ],
  }),
  tactical_retreat: melee({ cooldown: 3, scales: [growsWith("damage", "dex")], effects: [{ kind: "blink", range: RETREAT_RANGE }] }),
  // An ally: the two trade places. An enemy: its user is beside them, on the open hex nearest where it stood.
  bait_and_switch: { cost: 2, reach: "spell", range: SWITCH_RANGE, shape: "unit", cooldown: 3, effects: [{ kind: "swap", side: "own" }, { kind: "beside", side: "foe" }] },
  // As far as its user throws (`rangeIs`); a stack of Bleeding at the base tick, on a failed save.
  throwing_knife: shot(THROW_RANGE, { rangeIs: "throw", cooldown: 1, scales: [growsWith("damage", "dex")] }),
  contraband_firebomb: contraband("fire"),
  contraband_poison: contraband("poison"),
  contraband_healing: contraband("healing"),
  // A cloud of smoke (WEATHER.smoke) as far off as its user throws (`rangeIs`).
  smoke_bomb: spell(THROW_RANGE, { rangeIs: "throw", shape: "blast", radius: 1, cooldown: 4, effects: [{ kind: "weather", weather: "smoke" }] }),
  // Druid
  thornlash: spell(5, { scales: [growsWith("damage", "wis")] }),
  rejuvenate: mend(5, { cooldown: 1, scales: [growsWith("heal", "wis", "vit")], effects: [{ kind: "mend", echo: 1 }] }),
  sea_slash: melee({ scales: [growsWith("damage", "wis")], effects: [{ kind: "ground", surface: "water", rounds: WATER_ROUNDS, underUser: true }] }),
  binding_kelp: spell(4, { cost: 1, cooldown: 1, effects: [{ kind: "bind", slowed: 1, stunned: 1 }] }),
  coral_burst: spell(3, {
    shape: "cone",
    length: 3,
    scales: [
      ...dotScales("save_or.tick", "bleeding", "wis", "vit", "agi"),
    ],
  }),
  restore: mend(5, { cost: 1, cooldown: 2, scales: [growsWith("heal", "wis", "vit", true)], effects: [{ kind: "mend" }, { kind: "cleanse" }] }),
  // Druid class abilities
  coral_field: spell(5, { shape: "blast", radius: 1, cooldown: 4, scales: [growsWith("damage", "wis", "vit", true)], effects: [{ kind: "weather", weather: "coral" }] }),
  aqueous_regeneration: mend(5, { cost: 1, cooldown: 4, scales: [growsWith("heal", "wis", "vit")], effects: [{ kind: "mend", wet: AQUEOUS.water }, { kind: "regen", rounds: AQUEOUS.rounds }] }),
  // Its Defence is a buff and stays as it is: only the cut grows.
  // Its cut grows at STAT_GROWTH with Wisdom and Vitality added together, three parts Wisdom to one of Vitality.
  coral_armor: mend(3, { cost: 1, cooldown: 4, scales: [{ what: "coralArmor.thorns", by: { wis: 0.75, vit: 0.25 }, share: STAT_GROWTH }], effects: [{ kind: "coralArmor", rounds: CORAL_ARMOR.rounds, defence: CORAL_ARMOR.defence, thorns: CORAL_ARMOR.thorns }] }),
  revitalizing_splash: spell(5, { shape: "blast", cooldown: 3, scales: [growsWith("heal", "wis", "vit")], cluster: SPLASH.hexes, effects: [{ kind: "mendSplash", water: SPLASH.water }, { kind: "mend" }] }),
  summon_sea_turtle: {
    cost: 3,
    reach: "spell",
    range: 3,
    shape: "self",
    cooldown: 5,
    // The Druid's Vitality and Wisdom: its bite grows with the Wisdom (turtle_bite), its HP with the Vitality.
    // Its HP grows 13% a point of Vitality: about four fifths of the Druid's own HP at every tier, as a Druid in gear of it has.
    effects: [
      { kind: "callAlly", call: "sea_turtle", calls: { sea_turtle: { passes: ["vit", "wis"], grows: [{ what: "hp", by: "vit", share: 0.13 }] } } },
    ],
  },
  // The sea turtle's own
  turtle_bite: melee({ scales: [growsWith("damage", "wis")] }),
  // As the turtle is called, its HP grown at the same rate, so in the same measure to the turtle's at every Vitality.
  summon_sea_snake: {
    cost: 3,
    reach: "spell",
    range: 3,
    shape: "self",
    cooldown: 4,
    effects: [{ kind: "callAlly", call: "sea_snake", calls: { sea_snake: { passes: ["vit", "wis"], grows: [{ what: "hp", by: "vit", share: 0.13 }] } } }],
  },
  // The sea snake's own: its Wisdom is the Druid's (summon_sea_snake), and its save DC too (summon.ts).
  snake_bite: melee({ scales: [growsWith("damage", "wis")] }),
  // Two seagulls; their pecks grow with the Druid's Wisdom, and their HP too: 16% a point of it, about a third of the
  // Druid's own HP at every tier, as a Druid in gear of it has (their Wisdom runs about 3 ahead of their Vitality).
  summon_seagulls: {
    cost: 3,
    reach: "spell",
    range: 3,
    shape: "self",
    cooldown: 4,
    effects: [{ kind: "callAlly", call: "seagulls", calls: { seagull: { passes: ["wis"], grows: [{ what: "hp", by: "wis", share: 0.16 }] } } }],
  },
  // A clump of 3 hexes: every enemy there saves against its damage, a failed save leaving them Reeling; water is left on all 3.
  deluge: spell(5, { shape: "blast", cluster: 3, foesOnly: true, lands: "save", cooldown: 3, scales: [growsWith("damage", "wis")], effects: [{ kind: "ground", surface: "water", rounds: WATER_ROUNDS }] }),
  // A seagull's own: its Wisdom is the Druid's (summon_seagulls).
  gull_peck: melee({ scales: [growsWith("damage", "wis")] }),
  sea_anemone: spell(5, { shape: "blast", radius: 0, cooldown: 3, scales: [growsWith("heal", "wis", "vit"), growsWith("damage", "wis")], effects: [{ kind: "weather", weather: "anemone" }] }),
  water_elemental_form: mend(3, {
    cost: 3,
    cooldown: 4,
    scales: [growsWith("form.hp", "vit")],
    effects: [{ kind: "form", form: "water_elemental", rounds: WATER_FORM.rounds, hp: WATER_FORM.hp, defence: WATER_FORM.defence, saves: WATER_FORM.saves }],
  }),
  // Water Elemental Form's own: each grows with the Druid's Wisdom (FORMS `lends`), whoever is in the form.
  water_slam: melee({ scales: [growsWith("damage", "wis")] }),
  gush: spell(5, { cooldown: 1, scales: [growsWith("damage", "wis")], effects: [{ kind: "push", hexes: WATER_PUSH.hexes, critFail: WATER_PUSH.critFail, save: true }] }),
  whirlpool: { cost: 3, reach: "spell", range: 0, shape: "burst", radius: 2, cooldown: 4, scales: [growsWith("damage", "wis")] },
  water_whip: spell(3, { cost: 1, shape: "cone", length: 3, cooldown: 2, scales: [growsWith("damage", "wis")], effects: [{ kind: "push", hexes: WATER_PUSH.hexes, critFail: WATER_PUSH.critFail }] }),
  // Bard
  dissonance: spell(5, { scales: [growsWith("damage", "int")] }),
  encore: mend(5, { cost: 1, cooldown: 1, scales: [growsWith("heal", "agi", "int")], effects: [{ kind: "mend" }, { kind: "steady", uses: 1 }] }),
  blasting_tone: spell(4, { shape: "line", length: 4, foesOnly: true, scales: [growsWith("damage", "int")] }),
  soothing_tone: { cost: 2, reach: "spell", range: 0, shape: "self", cooldown: 2, scales: [growsWith("heal", "agi", "int")], effects: [{ kind: "soothe", range: 2 }] },
  peal: spell(4, { scales: [growsWith("damage", "int")], effects: [{ kind: "push", hexes: 1, save: true }] }),
  clarion_call: mend(5, { cooldown: 2, scales: [growsWith("heal", "int", "agi")], effects: [{ kind: "mend" }, { kind: "ripple", base: 5, growth: 0.5 }] }),
  bellows_blast: spell(0, { shape: "burst", radius: 1, cooldown: 1, scales: [growsWith("damage", "int")], effects: [{ kind: "push", hexes: 1 }] }),
  hornpipe: { cost: 2, reach: "spell", range: 0, shape: "self", cooldown: 2, effects: [{ kind: "rally", range: RALLY.range, rounds: RALLY.rounds, pct: RALLY.pct }] },
  // Bard class abilities
  // Its to-hit is a buff and stays as it is: only the damage grows.
  lively_shanty: { ...guard(), cooldown: 5, effects: [{ kind: "shanty", shanty: "lively_shanty", song: {} }] },
  dour_shanty: { ...guard(), cooldown: 5, effects: [{ kind: "shanty", shanty: "dour_shanty" }] },
  windgod_shanty: { ...guard(), cooldown: 5, effects: [{ kind: "shanty", shanty: "windgod_shanty" }] },
  // Both its heals grow with the Bard's Agility: what it mends a turn, and what it mends whoever joins it.
  revitalizing_shanty: {
    ...guard(),
    cooldown: 5,
    scales: [growsWith("shanty.heal", "agi"), growsWith("shanty.join", "agi")],
    effects: [{ kind: "shanty", shanty: "revitalizing_shanty", heal: SHANTY.revitalizing.heal, join: SHANTY.revitalizing.join }],
  },
  // What each ally singing along adds: CHORUS_PCT of its base damage, grown by Agility as damage is.
  chorus: spell(5, { shape: "blast", radius: 1, cooldown: 4, scales: [growsWith("damage", "int"), growsWith("chorus.n", "agi")], effects: [{ kind: "chorus", n: ((ABILITIES.chorus.damage ?? 0) * CHORUS_PCT) / 100 }] }),
  lead_by_example: spell(5, { cooldown: 3, scales: [growsWith("damage", "int")], effects: [{ kind: "inspire" }] }),
  // Saved against, a failed save knocking them Prone (its AbilityDef `saveOr`): then every hero near enough to see it laughs.
  tomfoolery: spell(5, { lands: "save", cooldown: 3, scales: [growsWith("damage", "agi", "int")], effects: [{ kind: "laugh", when: "prone", range: TOMFOOLERY.range, uses: "fumbling" }] }),
  go_for_it: mend(GO_FOR_IT.range, { others: true, cooldown: 1, effects: [{ kind: "vigor", ap: GO_FOR_IT.ap, turns: GO_FOR_IT.turns }] }),
  imbue_vigor: mend(IMBUE_VIGOR.range, { others: true, cooldown: 4, effects: [{ kind: "vigor", ap: IMBUE_VIGOR.ap, turns: IMBUE_VIGOR.turns }] }),
  // A band of sound 3 wide and 5 long (an arc 5 rows deep, a sweep): each foe in it saves, and one that fails is Weakened for a turn.
  wave_of_mutilation: { cost: 3, reach: "spell", range: 1, shape: "line", length: 5, width: 3, cooldown: 4, scales: [growsWith("damage", "agi")] },
  // Sage
  moonlight: spell(7, { shape: "blast", cluster: 3, foesOnly: true, scales: [growsWith("damage", "wis")], effects: [{ kind: "guide", turns: GUIDING_LIGHT.rounds }] }),
  focus_light: spell(5, {
    cost: 1,
    cooldown: 1,
    scales: [
      growsWith("damage", "wis"),
      ...dotScales("kindle.tick", "burning", "wis", "int"),
    ],
    effects: [
      { kind: "kindle", tick: EFFECT_TICK.burning },
    ],
  }),
  starbeam: spell(6, { scales: [growsWith("damage", "wis")], effects: [{ kind: "guide", turns: GUIDING_LIGHT.rounds, save: true }] }),
  st_elmos_fire: mend(4, { cost: 1, cooldown: 3, scales: [...dotScales("starlit.tick", "burning", "wis", "int")], effects: [{ kind: "starlit", rounds: NORTH_STAR.rounds, tick: EFFECT_TICK.burning }] }),
  water_burst: spell(5, { scales: [growsWith("damage", "wis")], effects: [{ kind: "spray", share: 2, growth: 0.5 }] }),
  rust_armor: spell(5, { shape: "blast", cluster: 3, cooldown: 2, foesOnly: true, scales: [growsWith("damage", "wis")] }),
  // Sage class abilities
  falling_star: spell(7, { cooldown: 4, scales: [growsWith("damage", "wis"), ...dotScales("target_effect.tick", "burning", "wis", "int")], effects: [{ kind: "guide", turns: GUIDING_LIGHT.rounds }, { kind: "ignite" }] }),
  constellation: { cost: 2, reach: "spell", range: 5, shape: "blast", radius: 0, cooldown: 3, scales: [growsWith("damage", "wis")], effects: [{ kind: "guide", turns: GUIDING_LIGHT.rounds }, { kind: "starStrike", guide: GUIDING_LIGHT.rounds }] },
  new_moon: { cost: 3, reach: "spell", range: 0, shape: "self", cooldown: 5, scales: [growsWith("damage", "wis", "int")], effects: [{ kind: "newMoon" }] },
  chart_a_course: { cost: 1, reach: "spell", range: CHART.range, shape: "blast", radius: 0, cooldown: 3, effects: [{ kind: "chart", rounds: CHART.rounds }] },
  north_star: mend(6, { cooldown: 4, scales: [growsWith("damage", "wis"), ...dotScales("northStar.tick", "burning", "wis", "int")], effects: [{ kind: "guide", turns: GUIDING_LIGHT.rounds }, { kind: "northStar", rounds: NORTH_STAR.rounds, guide: GUIDING_LIGHT.rounds, tick: EFFECT_TICK.burning }] }),
  star_cluster: spell(4, { shape: "placed", places: STAR_CLUSTER.picks, picks: "foes", lands: "save", cooldown: 3, scales: [growsWith("damage", "wis", "int", true)], effects: [{ kind: "guide", turns: GUIDING_LIGHT.rounds }] }),
  // Three clumps of 3 hexes up to 6 off, laid one at a time: every enemy in any of them saves once, a failed save leaving
  // them lit with Guiding Light. Its damage grows seven parts with Wisdom to three with Intelligence.
  meteor_shower: spell(6, {
    cost: 4,
    shape: "placed",
    places: METEOR_SHOWER.areas,
    clumps: METEOR_SHOWER.hexes,
    lands: "save",
    cooldown: 5,
    scales: [{ what: "damage", by: { wis: 0.7, int: 0.3 }, share: STAT_GROWTH }],
    effects: [{ kind: "guide", turns: GUIDING_LIGHT.rounds }],
  }),
  great_comet: spell(GREAT_COMET.length, { shape: "line", length: GREAT_COMET.length, foesOnly: true, cooldown: 2, scales: [growsWith("damage", "wis", "int")], effects: [{ kind: "chill" }] }),
  // A mark on one hex up to 6 off, not beside its user or any ally (`apart`): the first ally onto it is Destined (WEATHER.destiny).
  destiny: spell(6, { shape: "blast", radius: 0, apart: 1, cooldown: 4, effects: [{ kind: "weather", weather: "destiny" }] }),
  motes_of_light: mend(6, { cost: 1, cooldown: 4, others: true, scales: [growsWith("motes.damage", "wis")], effects: [{ kind: "motes", uses: MOTES.uses, damage: MOTES.damage }] }),
  // Warden
  // Warden class abilities
  sturdy_blow: melee({ scales: [growsWith("damage", "str"), growsWith("brace.shield", "vit")], effects: [{ kind: "brace", shield: STURDY.shield }] }),
  stand_strong: { ...guard(), cooldown: 1, scales: [growsWith("standStrong.shield", "vit")], effects: [{ kind: "standStrong", shield: STAND_STRONG.shield, perFoePct: STAND_STRONG.perFoePct }] },
  disarming_chop: melee({ scales: [growsWith("damage", "str")] }),
  against_the_waves: {
    ...guard(),
    cooldown: 2,
    scales: [growsWith("shieldAllies.shield", "vit")],
    effects: [
      { kind: "shieldAllies", range: AGAINST_WAVES.range, shield: AGAINST_WAVES.shield, waterPct: AGAINST_WAVES.waterPct },
    ],
  },
  goading_strike: melee({ scales: [growsWith("damage", "str")], effects: [{ kind: "goad", rounds: TAUNT.rounds }] }),
  throw_pike: shot(4, { cooldown: 3, scales: [growsWith("damage", "str")], effects: [{ kind: "pull", hexes: 2 }] }),
  endure: { ...guard(), cooldown: 3, scales: [growsWith("shieldAllies.shield", "vit")], effects: [{ kind: "shieldAllies", range: ENDURE.range, shield: ENDURE.shield }] },
  overwhelm: melee({ cost: 1, cooldown: 3, effects: [{ kind: "overwhelm", hexes: OVERWHELM.hexes, stun: OVERWHELM.stun, byLanding: { weak: OVERWHELM.weak, crit: OVERWHELM.crit } }] }),
  stay_back: melee({ cost: 3, cooldown: 3, shape: "line", length: 2, width: 3, effects: [{ kind: "push", hexes: 2, critFail: 3, onSave: 1, save: true }] }),
  // Momentum: a leap up to 3 hexes, as a Jump lands, and 2 shield (grown with Vitality) for each hex of it.
  momentum: { cost: 2, reach: "spell", range: 3, shape: "self", cooldown: 4, scales: [growsWith("blink.shieldPerHex", "vit")], effects: [{ kind: "blink", range: 3, leap: true, shieldPerHex: 2 }] },
  deflect: { ...guard(), cooldown: 3, effects: [{ kind: "aura", condition: "deflecting", rounds: 4 }] },
  low_tide: { cost: 2, reach: "spell", range: 0, shape: "burst", radius: 2, cooldown: 3, scales: [growsWith("damage", "str")], effects: [{ kind: "pull", hexes: 2 }, { kind: "ground", surface: "water", rounds: WATER_ROUNDS, aroundUser: 1 }] },
  stone_wall: spell(5, { shape: "placed", places: STONE_WALL.hexes, cooldown: 4, effects: [{ kind: "weather", weather: "wall" }] }),
  depth_charge: spell(5, { shape: "blast", radius: 0, cooldown: 2, scales: [growsWith("damage", "str")], effects: [{ kind: "weather", weather: "mine" }] }),
  bulwark_strike: melee({ cooldown: 3, scales: [growsWith("damage", "str"), growsWith("brace.shield", "vit")], effects: [{ kind: "brace", shield: BULWARK.shield }, { kind: "bulwark", perShield: BULWARK.perShield, upTo: BULWARK.upTo }] }),
  taunt: { ...guard(), cost: 2, cooldown: 4, effects: [{ kind: "taunt", range: TAUNT.range, rounds: TAUNT.rounds }] },
  // Warlock
  hex: spell(6, { scales: [growsWith("damage", "int")] }),
  soul_drain: spell(5, { cooldown: 3, scales: [growsWith("damage", "int")] }),
  sink: spell(6, { scales: [growsWith("damage", "int")], effects: [{ kind: "drown", n: 1 }, { kind: "ground", surface: "water", rounds: WATER_ROUNDS }] }),
  vile_splash: spell(5, { scales: [growsWith("damage", "int")], lands: "save", effects: [{ kind: "ground", surface: "poison", rounds: 3 }] }),
  drink_deeply: { ...guard(), cooldown: 3, scales: [growsWith("heal", "dex", "int")], effects: [{ kind: "mend" }, { kind: "sicken", rounds: 2 }] },
  pull_of_the_deep: spell(5, { shape: "blast", cluster: 3, foesOnly: true, cooldown: 3, scales: [growsWith("damage", "int")], effects: [{ kind: "drown", n: 1 }, { kind: "ground", surface: "water", rounds: WATER_ROUNDS }] }),
  // Warlock class abilities
  // Its blow and its Slow are saved against; the curse is laid whatever the save (`always`).
  curse_of_drowning: spell(5, { cost: 1, cooldown: 4, scales: [growsWith("damage", "int")], lands: "save", effects: [{ kind: "curse", condition: "drowning_curse", rounds: DROWNING_CURSE.rounds, always: true }] }),
  summon_sunken_sailors: {
    cost: 3,
    reach: "spell",
    range: 3,
    shape: "self",
    cooldown: 5,
    effects: [
      {
        kind: "callAlly",
        call: "sunken_sailors",
        // The Warlock's Intelligence (and the gunner their Dexterity too): their blows grow with it, their HP too.
        calls: {
          // Their HP grows 74% a point of Intelligence: the cutlass about three quarters of the Warlock's own HP, the
          // gunner about half, at every tier, as a Warlock in gear of it has.
          drowned_cutlass: { passes: ["int"], grows: [{ what: "hp", by: "int", share: 0.74 }] },
          drowned_gunner: { passes: ["int", "dex"], grows: [{ what: "hp", by: "int", share: 0.74 }] },
        },
      },
    ],
  },
  summon_sea_monster: {
    cost: 5,
    reach: "spell",
    range: 3,
    shape: "self",
    cooldown: 5,
    // The Warlock's Intelligence: its lash grows with it, and its HP too, 74% a point as the sunken sailors' does.
    effects: [{ kind: "callAlly", call: "sea_monster", calls: { sea_monster: { passes: ["int"], grows: [{ what: "hp", by: "int", share: 0.74 }] } } }],
  },
  curse_of_restlessness: spell(5, { cooldown: 3, lands: "sure", effects: [{ kind: "curse", condition: "restless", rounds: RESTLESS.rounds }] }),
  // Saved against for a weak hit; a failed save leaves the target Poisoned and Reeling (content.ts bySave).
  mano_wars_sting: spell(5, { cooldown: 3, lands: "save", scales: [growsWith("damage", "int")] }),
  // No harm of its own: the target saves, and is pushed the way the Warlock picks, the further the worse they did.
  // One that failed and is dashed into something takes half as much again from it, and bleeds.
  dashed_upon_the_rocks: spell(5, { cooldown: 3, lands: "sure", effects: [{ kind: "push", hexes: 2, critFail: 3, onSave: 1, save: true, aimed: true, knock: { pct: 50, leaves: { effect: "bleeding" } } }] }),
  sirens_call: spell(6, { shape: "blast", radius: SIREN.radius, cooldown: 3, lands: "save", effects: [{ kind: "lure", rounds: SIREN.rounds, image: "siren" }] }),
  red_sky_at_morning: spell(5, { shape: "blast", radius: 2, cooldown: 6, effects: [{ kind: "mark", condition: "red_sky", rounds: RED_SKY.rounds, save: true }] }),
  unholy_waters: spell(5, {
    shape: "blast",
    radius: 1,
    cooldown: 3,
    // It does no harm itself: its fire does, grown as a blow of its would (combat.ts abilityGround), by Intelligence and
    // Dexterity: its hex's damage and its Burning, a share of each a point. The water it lays is as water always is.
    scales: [growsWith("damage", "int", "dex")],
    effects: [
      { kind: "unholy", water: UNHOLY_WATERS.water, fire: UNHOLY_WATERS.fire },
    ],
  }),
  the_black_spot: spell(5, { cooldown: 5, lands: "sure", effects: [{ kind: "curse", condition: "black_spot", rounds: BLACK_SPOT.rounds }] }),
  // The sunken sailors' own
  sailor_pistol: shot(4, { scales: [growsWith("damage", "int", "dex", true)] }),
  sailor_scimitar: melee({ scales: [growsWith("damage", "int")] }),
  // Up to two enemies beside it, picked one at a time, a roll to hit each.
  monster_lash: melee({ shape: "placed", places: 2, picks: "foes", scales: [growsWith("damage", "int")] }),
};

export const tacticOf = (ability: string): Tactic => TACTICS[ability] ?? TACTICS.punch;

/** What a hero strikes with when an enemy walks out of reach: their first melee ability, or bare hands. */
export function reactionStrike(abilities: string[]): string {
  return abilities.find((a) => ABILITIES[a]?.damage && tacticOf(a).reach === "melee" && (tacticOf(a).shape === "single" || tacticOf(a).shape === "arc") && tacticOf(a).cost === ACTION_AP) ?? "punch";
}

// ---------- conditions ----------

/**
 * What the aura conditions reach and do. Beacon: the bearer gives light, and the bearer and every ally within
 * `range` get `beaconHit` on their rolls to hit. Mending: at the start of each of the bearer's turns, the bearer and every ally
 * standing within `range` heal `heal` (the fallen are not got up).
 */



const info = (kind: EffectKind, blurb: string) => ({ name: EFFECT_INFO[kind].name, color: EFFECT_INFO[kind].color, blurb });

/** Every condition but what is smuggled, as it works on the tiles (CONDITION_INFO, which adds those once THROWABLES is made). */
const CONDITIONS: Record<Exclude<Condition, Smuggled>, { name: string; blurb: string; color: string }> = {
  bleeding: info("bleeding", `Loses HP for each stack at the start of each of its turns: ${EFFECT_TICK.bleeding}, or more from a stronger source. Lasts ${STACK_TURNS.bleeding} turns; a new stack starts them all over. Any healing closes its worst stack.`),
  burning: info("burning", `Loses HP for each stack at the start of each of its turns: ${EFFECT_TICK.burning}, or more from a stronger source. Each stack burns out ${STACK_TURNS.burning} turns after it caught. Water puts it all out.`),
  stunned: info("stunned", "Loses its next turn, and cannot strike at anyone passing it until then. Attacks against it have advantage."),
  guarded: info("guarded", `Takes ${GUARDED_CUT_PCT}% less damage until its next turn.`),
  frozen: info("frozen", `Frozen solid: loses its next turn, and cannot strike at anyone passing it until then. Takes ${FROZEN_MORE_PCT}% more damage, and attacks against it have advantage.`),
  taunting: info("taunting", "Draws the enemy: they would far sooner attack it than anyone else, until its next turn."),
  slowed: info("slowed", "Half movement for each AP."),
  hasted: info("hasted", "Double movement for each AP."),
  // Its stacks are the rolls to hit left to fumble: they do not run down with the turns, only with the rolls.
  fumbling: info("fumbling", "Each of its next rolls to hit, one for each stack, is made with disadvantage. Gone when the fight ends."),
  exposed: info("exposed", "Attacks against it have advantage."),
  poisoned: info("poisoned", EFFECT_INFO.poisoned.blurb),
  prone: info("prone", "Flat on the ground: getting up takes 1 AP of its next turn, and it cannot strike at anyone passing it until then. Melee attacks against it have advantage, ranged attacks disadvantage."),
  sundered: info("sundered", `Its armor is dented: ${SUNDERED_DEFENCE} less Defence.`),
  memento_mori: info("memento_mori", "Each time it takes damage it starts Fumbling, unless it is Fumbling already."),
  reeling: info("reeling", `Shaken by a heavy blow: as much less AP on each of its turns while it lasts as its number says (${REELING_AP} unless said).`),
  weakened: info("weakened", `Hexed: as much less on every save while it lasts as its number says (${WEAKENED_SAVES} unless said).`),
  festering: info("festering", EFFECT_INFO.festering.blurb),
  deep_cuts: info("deep_cuts", EFFECT_INFO.deep_cuts.blurb),
  venom: info("venom", EFFECT_INFO.venom.blurb),
  blinded: info("blinded", `Dazzled: its attacks have disadvantage, and its abilities reach as many hexes less as its number says (${BLINDED_REACH} unless said), never under 1.`),
  fettered: { name: "Fettered", blurb: "Chained to a spot: it cannot go more than a hex from it by its own doing.", color: "#8fa8c8" },
  wet: { name: "Wet", blurb: "Soaked through: lightning hits it harder, and it cannot catch fire.", color: "#7dd3fc" },
  beacon: { name: "Beacon", blurb: `Gives light, and it and allies within 2 hexes get +${AURAS.beaconHit} to hit.`, color: "#fff7d6" },
  healing_aura: { name: "Healing Aura", blurb: "At the start of each of its turns, it and every ally within 2 hexes heal a little.", color: "#5dffa0" },
  might: { name: "Might Aura", blurb: `It and allies within ${AURAS.range} hexes are Mighty.`, color: "#ffb35c" },
  mighty: { name: "Mighty", blurb: "Roused by a Might Aura: 20% more Strength and Intelligence while it stays near.", color: "#ffb35c" },
  bolstered: { name: "Bolstered", blurb: "A shield takes the damage of blows before its HP does, until it is spent or the fight ends.", color: "#9ec9ff" },
  destined: { name: "Destined", blurb: "Fate is with it: more damage, as its number says, for as long as it lasts.", color: "#c4b5fd" },
  obscured: { name: "Obscured", blurb: "Hidden in smoke: attacks against it have disadvantage, and its own attacks have advantage, while it stays in the smoke.", color: "#a8b0ba" },
  unseen: { name: "Unseen", blurb: "Enemies cannot see it to attack it. Its next roll to hit has advantage, and using any ability (or throwing, or shoving) gives it away.", color: "#b8c4d6" },
  regenerating: { name: "Regenerating", blurb: "Regenerates at the start of each of its turns, more when it stands in water.", color: "#5eead4" },
  rejuvenating: { name: "Rejuvenating", blurb: "Heals again at the start of its next turn.", color: "#8be38f" },
  rallied: { name: "Rallied", blurb: `${RALLY.pct}% more damage on its next attack.`, color: "#facc15" },
  coral_armor: { name: "Coral Armor", blurb: `+${CORAL_ARMOR.defence} Defence, and whoever lands a blow on it up close is cut.`, color: "#ff8f7a" },
  lively_shanty: { name: "Lively Shanty", blurb: `Singing: allies within reach get +${SHANTY.lively.hit} to hit and ${SHANTY.lively.damagePct}% more damage. Each who joins widens it a hex and adds +${SHANTY.lively.surge} to hit until the Bard's next turn.`, color: "#ffb020" },
  dour_shanty: { name: "Dour Shanty", blurb: `Singing: allies within reach get +${SHANTY.dour.defence} Defence. Each who joins widens it a hex and adds +${SHANTY.dour.perJoin} Defence until the Bard's next turn.`, color: "#6f8fff" },
  windgod_shanty: { name: "Wind-god's Shanty", blurb: `Singing: allies within reach move ${SHANTY.windgod.move} further for each AP of movement and cannot be Slowed. Each who joins widens it a hex and adds ${SHANTY.windgod.perJoin} more for each AP until the Bard's next turn.`, color: "#3fe0c5" },
  revitalizing_shanty: { name: "Revitalizing Shanty", blurb: `Singing: allies within reach regenerate ${SHANTY.revitalizing.heal} at the start of each of their turns. Each who joins widens it a hex, heals at once, and adds ${SHANTY.revitalizing.perJoin} to the regeneration until the Bard's next turn.`, color: "#7dff9a" },
  deflecting: { name: "Deflecting", blurb: "A shot or spell from afar that only grazes it is turned aside, as a graze, onto the enemy nearest it as well; one that misses it with a natural 1 lands on that enemy in full.", color: "#c9b48a" },
  vigor: { name: "Vigor", blurb: `Each of its turns, while it lasts, starts with that many AP more (${AP_MAX} at most).`, color: "#ffcf5a" },
  // Its stacks are the inspired rolls left: they do not run down with the turns, only with the rolls.
  inspired: { name: "Inspired", blurb: "Each of its next rolls to hit, one for each stack, has advantage. Gone when the fight ends.", color: "#ffe08a" },
  // Its stacks are the lucky rolls left: they do not run down with the turns, only with the rolls.
  lucky: { name: "Lucky", blurb: "A coin in the town well: each of its next rolls to hit, one for each coin, has advantage.", color: "#f6d365" },
  slowing_field: { name: "Slowing Field", blurb: "Every foe within 2 hexes of it is Slowed: as their turn starts in it, or as they step into it.", color: "#7fe3ff" },
  blizzard_aura: { name: "Blizzard Aura", blurb: "A blizzard whirls round it: every foe beside it is cut by the ice as their turn starts there or the first time in a turn they step in, and must save or be Reeling.", color: "#e4f4ff" },
  lashing_tendrils: { name: "Lashing Tendrils", blurb: "Tendrils whip round it: every foe beside it must save against their lash as their turn starts there or the first time in a turn they step in.", color: "#6fa14b" },
  // Its stacks are the attacks it has left: they do not run down with the turns, only with the attacks (engine.ts SPURS).
  frenzied: { name: "Frenzied", blurb: "Driven on by a howl: each of its next attacks, one for each stack, has advantage, and every one that draws blood leaves a stack of Bleeding.", color: "#e0322b" },
  guiding_light: { name: "Guiding Light", blurb: "Lit up by a star: every attack against it has advantage.", color: "#fff3a8" },
  // Its stacks are the motes left: they do not run down with the turns, only as its abilities hurt (engine.ts BLOW_BONUSES).
  motes: { name: "Motes of Light", blurb: `Each of its next abilities to hurt an enemy, one for each mote, does ${MOTES.damage} more damage to the first it hurts. Gone when the fight ends.`, color: "#fff7c2" },
  north_star: { name: "North Star", blurb: "Every blow it lands sets the target Burning, one stack more if the blow would have set it Burning anyway.", color: "#ffd166" },
  taunted: { name: "Taunted", blurb: "Goaded: it attacks no one but the one who taunted it, and comes at them if it cannot reach them yet.", color: "#ff5a3c" },
  charted: { name: "Course Charted", blurb: `A mark on the map: it and its allies move ${CHART.speed} further each turn, on steps that bring them nearer the mark.`, color: "#ff4d4d" },
  drowning: { name: "Drowning", blurb: `Loses ${DROWNING.tickPct}% of its max HP a stack at the start of each of its turns, then must hold its breath (harder for every stack) or lose ${ACTION_AP} AP. A new stack keeps them all going ${DROWNING.rounds} more turns.`, color: "#2fa4c9" },
  drowning_curse: { name: "Curse of Drowning", blurb: "Takes a stack of Drowning each time it starts or ends a turn standing in water.", color: "#1f7fa0" },
  black_spot: { name: "The Black Spot", blurb: "Its attacks are rolled with disadvantage, and it takes a stack of Drowning at the end of each of its turns. If it falls with the Spot still on it, the Spot passes to the nearest of its side.", color: "#7a6a8f" },
  tailwind: { name: "Tailwind", blurb: "The wind at its back: more movement for each AP on its next turn.", color: "#bfe8ff" },
  restless: { name: "Restless", blurb: `Cannot keep still: it spends ${RESTLESS.ap} AP of each of its turns walking a random way, blows or no blows.`, color: "#9b7ad8" },
  lured: { name: "Lured", blurb: "Its next turn starts with a walk as near the siren as it can get, blows or no blows. Then it goes on as it likes.", color: "#7fd6e8" },
  red_sky: { name: "Red Sky at Morning", blurb: "A bad omen: its attacks are rolled with disadvantage.", color: "#e2483d" },
  // Its stack is the attack it is kept for: it does not run down with the turns, only with the attack (engine.ts SPURS).
  heartwood: { name: "Heartwood", blurb: "Its next attack does more damage. Kept until it attacks or the fight ends.", color: "#c99a5b" },
  coral_ward: { name: "Coral Ward", blurb: "+1 Defence and +1 to saves, until the turn of the one who healed it comes round.", color: "#ff9e8a" },
  // Its stacks are the saves left: they do not run down with the turns, only with the saves.
  resolute: { name: "Resolute", blurb: "Each of its next saves, one for each stack, has advantage. Gone when the fight ends.", color: "#bfe6ff" },
  omen_stride: { name: "Swift Omen", blurb: `${OMEN_BONUS} more hex of movement for each AP.`, color: "#c9b8ff" },
  omen_hit: { name: "Keen Omen", blurb: `+${OMEN_BONUS} to hit.`, color: "#c9b8ff" },
  omen_defence: { name: "Sheltering Omen", blurb: `+${OMEN_BONUS} Defence.`, color: "#c9b8ff" },
  omen_saves: { name: "Warding Omen", blurb: `+${OMEN_BONUS} to saves.`, color: "#c9b8ff" },
  omen_dc: { name: "Commanding Omen", blurb: `+${OMEN_BONUS} to the DC of saves against it.`, color: "#c9b8ff" },
  water_elemental: { name: "Water Elemental", blurb: `A body of living water: HP of its own that blows take first, Defence ${WATER_FORM.defence} and +${WATER_FORM.saves} to saves, and the elemental's abilities in place of its own. Its items are still its own.`, color: "#4fc3f7" },
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** The next `n` of something: "its next roll to hit", "each of its next 3 rolls to hit". */
const nextOf = (n: number, one: string, many: string) => (n === 1 ? `its next ${one}` : `each of its next ${n} ${many}`);

/**
 * Each stack of a Bleeding or Burning. One with none of its own yet (from before stacks had them, or put on by hand)
 * is read as its `amount` of them, each as a stack always is.
 */
export const dotStacks = (c: UnitCondition): DotStack[] =>
  c.stacks?.map((s, i) => ({ ...s, id: s.id ?? i + 1, tick: s.tick ?? EFFECT_TICK[c.kind as StackingEffect] })) ??
  Array.from({ length: c.amount ?? 1 }, (_, i) => ({ id: i + 1, rounds: c.rounds, tick: EFFECT_TICK[c.kind as StackingEffect], ...(c.fresh ? { fresh: true } : {}) }));

/** "Loses 11 HP at the start of each of its turns (2 stacks: 7 and 4)": what a Bleeding or Burning takes, all its stacks together. */
function dotText(c: UnitCondition): string {
  const ticks = dotStacks(c).map((s) => s.tick).sort((a, b) => b - a);
  const all = ticks.reduce((n, t) => n + t, 0);
  const each = ticks.every((t) => t === ticks[0])
    ? `${ticks[0]} for each of its ${plural(ticks.length, "stack")}`
    : `${plural(ticks.length, "stack")}: ${ticks.slice(0, -1).join(", ")} and ${ticks[ticks.length - 1]}`;
  return `Loses ${all} HP at the start of each of its turns (${each})`;
}

/**
 * What one condition does, told with the numbers it has on the unit that bears it (its stacks, its AP, its reach),
 * for the closer look at a unit (holding Alt over it). `by` is the name of whoever laid it (Taunted, the Black Spot).
 * A condition with no numbers of its own is not here: CONDITION_INFO's blurb says all it does.
 */
const CONDITION_DETAIL: Partial<Record<Condition, (c: UnitCondition, by?: string) => string>> = {
  heartwood: (c) => `Its next attack does ${rangeText(rangeFor(c.carried?.damage ?? 1))} more damage. Kept until it attacks or the fight ends.`,
  bleeding: (c) => `${dotText(c)}, for ${plural(c.rounds, "more turn")}. A new stack starts them all over. Any healing closes the worst one.`,
  burning: (c) => {
    const turns = dotStacks(c).map((s) => s.rounds).sort((a, b) => b - a);
    const n = turns.length;
    const left = n === 1 ? `It burns out in ${plural(turns[0], "turn")}` : `Each stack burns out on its own: in ${turns.join(", ")} turns`;
    return `${dotText(c)}. ${left}. Water puts it all out.`;
  },
  reeling: (c) => `Shaken by a heavy blow: ${c.amount ?? REELING_AP} AP less to spend on ${c.rounds > 1 ? `each of its next ${c.rounds} turns` : "its next turn"}.`,
  weakened: (c) => `Hexed: ${c.amount ?? WEAKENED_SAVES} less on every save, for ${plural(c.rounds, "more turn")}.`,
  festering: (c) => `A wound that will not close: ${FESTERING_HEAL_PCT}% less healing from every source, for ${plural(c.rounds, "more turn")}.`,
  deep_cuts: (c, by) => `Opened up${by ? ` by ${by}` : ""}: ${plural(c.amount ?? 1, "stack")}, each adding ${c.carried?.each ?? DEEP_CUTS_DAMAGE} damage to every blow ${by ? "from them" : "from whoever cut it"}, until the fight ends.`,
  venom: (c) => `${plural(c.amount ?? 1, "stack")} of venom: it loses ${(c.amount ?? 1) * VENOM_PCT}% of its most HP at the start of each of its turns (${VENOM_PCT}% for each stack), for ${plural(c.rounds, "more turn")}. A new stack starts them all over (${VENOM_TURNS} turns).`,
  destined: (c) => `Fate is with it: ${c.amount ?? 0}% more damage, for ${plural(c.rounds, "more turn")}.`,
  blinded: (c) => `Dazzled: its attacks have disadvantage, and its abilities reach ${plural(c.amount ?? BLINDED_REACH, "hex", "hexes")} less (never under 1), ${c.kept ? "while it stays where it is" : `for ${plural(c.rounds, "more turn")}`}.`,
  fettered: (c) => `Chained to a spot: it cannot go more than ${plural(c.amount ?? 1, "hex", "hexes")} from it by its own doing, for ${plural(c.rounds, "more turn")}.`,
  fumbling: (c) => `${nextOf(c.amount ?? c.rounds, "roll to hit is", "rolls to hit is")} made with disadvantage. Gone when the fight ends.`.replace(/^./, (x) => x.toUpperCase()),
  inspired: (c) => `${nextOf(c.amount ?? c.rounds, "roll to hit has", "rolls to hit has")} advantage. Gone when the fight ends.`.replace(/^./, (x) => x.toUpperCase()),
  water_elemental: (c) =>
    `A body of living water, for ${plural(c.rounds, "more turn")}: ${c.amount ?? 0} HP of its own that blows take first (it ends when that is gone), Defence ${c.carried?.defence ?? WATER_FORM.defence} and +${c.carried?.saves ?? WATER_FORM.saves} to saves, and the elemental's abilities in place of its own. Its items are still its own.`,
  resolute: (c) => `${nextOf(c.amount ?? c.rounds, "save has", "saves has")} advantage. Gone when the fight ends.`.replace(/^./, (x) => x.toUpperCase()),
  lucky: (c) => `A coin in the town well: ${nextOf(c.amount ?? c.rounds, "roll to hit has", "rolls to hit, one for each coin, has")} advantage.`,
  healing_aura: (c) => `At the start of each of its turns, it and every ally within ${plural(AURAS.range, "hex", "hexes")} heal ${rangeText(rangeFor(c.amount ?? AURAS.heal))}.`,
  frenzied: (c) => `Driven on by a howl: ${nextOf(c.amount ?? c.rounds, "attack has", "attacks has")} advantage, and every one that draws blood leaves a stack of Bleeding.`,
  drowning: (c) => {
    const n = c.amount ?? 1;
    return `Loses ${DROWNING.tickPct * n}% of its max HP at the start of each of its turns (${DROWNING.tickPct}% for each of its ${plural(n, "stack")}), then must hold its breath (a save of ${breathDc(n, c.carried?.dc)} or better) or lose ${ACTION_AP} AP. A new stack keeps them all going ${DROWNING.rounds} more turns.`;
  },
  tailwind: (c) => `The wind at its back: ${c.amount ?? 1} more movement for each AP on its next turn.`,
  slowing_field: (c) => `Every foe within ${plural(c.amount ?? 2, "hex", "hexes")} of it is Slowed: as their turn starts in it, or as they step into it.`,
  blizzard_aura: (c) => `A blizzard whirls round it: every foe within ${plural(c.amount ?? 1, "hex", "hexes")} of it is cut by the ice as their turn starts there or the first time in a turn they step in, and must save or be Reeling.`,
  lashing_tendrils: (c) => `Tendrils whip round it: every foe within ${plural(c.amount ?? 1, "hex", "hexes")} of it must save against their lash as their turn starts there or the first time in a turn they step in.`,
  rallied: (c) => `${c.amount ?? RALLY.pct}% more damage on its next attack.`,
  coral_armor: (c) => `+${c.carried?.defence ?? CORAL_ARMOR.defence} Defence, and whoever lands a blow on it up close is cut for ${rangeText(rangeFor(c.carried?.thorns ?? CORAL_ARMOR.thorns))}.`,
  taunted: (_c, by) => `Goaded${by ? ` by ${by}` : ""}: it attacks no one but ${by ?? "the one who taunted it"}, and comes at them if it cannot reach them yet.`,
  black_spot: (_c, by) => `${CONDITION_INFO.black_spot.blurb}${by ? ` Laid by ${by}.` : ""}`,
  drowning_curse: (_c, by) => `${CONDITION_INFO.drowning_curse.blurb}${by ? ` Laid by ${by}.` : ""}`,
  lively_shanty: (c) => `Singing, to every ally within ${plural(SHANTY.radius + (c.joined?.length ?? 0), "hex", "hexes")}: +${SHANTY.lively.hit + (c.carried?.hit ?? 0) + (c.surge ?? 0) * SHANTY.lively.surge} to hit and ${SHANTY.lively.damagePct}% more damage. Each who joins widens it a hex and adds +${SHANTY.lively.surge} to hit until the Bard's next turn.`,
  dour_shanty: (c) => `Singing, to every ally within ${plural(SHANTY.radius + (c.joined?.length ?? 0), "hex", "hexes")}: +${SHANTY.dour.defence + (c.carried?.defence ?? 0) + (c.surge ?? 0) * SHANTY.dour.perJoin} Defence. Each who joins widens it a hex and adds +${SHANTY.dour.perJoin} Defence until the Bard's next turn.`,
  windgod_shanty: (c) => `Singing, to every ally within ${plural(SHANTY.radius + (c.joined?.length ?? 0), "hex", "hexes")}: ${SHANTY.windgod.move + (c.surge ?? 0) * SHANTY.windgod.perJoin} more movement for each AP, and none of them can be Slowed. Each who joins widens it a hex and adds ${SHANTY.windgod.perJoin} more until the Bard's next turn.`,
  // What it heals by is song.ts songHeal's, written out here: song.ts reads kit.ts, not the other way round.
  revitalizing_shanty: (c) =>
    `Singing, to every ally within ${plural(SHANTY.radius + (c.joined?.length ?? 0), "hex", "hexes")}: each regenerates ${rangeText(rangeFor((c.carried?.heal ?? SHANTY.revitalizing.heal) + (c.surge ?? 0) * SHANTY.revitalizing.perJoin))} at the start of each of their turns. Each who joins widens it a hex, heals ${rangeText(rangeFor(c.carried?.join ?? SHANTY.revitalizing.join))} at once, and adds ${SHANTY.revitalizing.perJoin} to the regeneration until the Bard's next turn.`,
  motes: (c) => `${nextOf(c.amount ?? c.rounds, "ability", "abilities")} to hurt an enemy does ${c.carried?.damage ?? MOTES.damage} more damage to the first it hurts. Gone when the fight ends.`.replace(/^./, (x) => x.toUpperCase()),
  deflecting: (c) => `For ${c.rounds} more ${c.rounds === 1 ? "turn" : "turns"}: a shot or spell from afar that only grazes it also grazes the enemy nearest it, and one that misses it with a natural 1 lands on that enemy in full.`,
  vigor: (c) => `${c.rounds > 1 ? `Each of its next ${c.rounds} turns starts` : "Its next turn starts"} with ${c.amount ?? 1} AP more (${AP_MAX} at most).`,
};

/** What a condition on a unit does, in full, with its own numbers (CONDITION_DETAIL), or what CONDITION_INFO says of its kind. */
export const conditionText = (c: UnitCondition, nameOf?: (id: string) => string | undefined): string => {
  const item = smuggledItem(c.kind);
  if (item) return `${smuggledText(item, c.amount ?? 1)}, for ${plural(c.rounds, "more turn")}.`;
  return CONDITION_DETAIL[c.kind]?.(c, c.by ? nameOf?.(c.by) : undefined) ?? CONDITION_INFO[c.kind].blurb;
};

/** The thing a Smuggled condition holds (smuggledKind turned back), or undefined for any other condition. */
export const smuggledItem = (kind: Condition): Throwable | undefined =>
  kind.startsWith("smuggled_") && kind.slice("smuggled_".length) in THROWABLES ? (kind.slice("smuggled_".length) as Throwable) : undefined;

/** "2 smuggled fire bombs in the pack, to throw before they are found out": what `n` of `item` smuggled in are. */
function smuggledText(item: Throwable, n: number): string {
  const one = THROWABLES[item].name.toLowerCase();
  const many = manyOf(item).toLowerCase();
  return `${plural(n, `smuggled ${one}`, `smuggled ${many}`)} in the pack, to ${useOf(item)} before ${n === 1 ? "it is" : "they are"} found out`;
}

/** A thing's name, for more than one: "Fire bombs", "Torches". */
const manyOf = (item: Throwable): string => THROWABLES[item].name.replace(/(ch|sh|s|x)$/, "$1e") + "s";

/** What is done with one of these: thrown, or drunk too. */
const useOf = (item: Throwable): string => (THROWABLES[item].drink ? "drink or throw" : "throw");

// ---------- common actions ----------

export const COMMON_ACTIONS: Record<CommonAction, { name: string; cost: number; blurb: string }> = {
  disengage: { name: "Disengage", cost: 2, blurb: "Moving away from enemies draws no opportunity attacks this turn. Once a fight." },
  help: { name: "Help", cost: 2, blurb: "Get a fallen ally beside you back on their feet with 1 HP." },
  shove: { name: "Shove", cost: 1, blurb: "An attack that does no harm: on a hit, push an enemy beside you one hex away (further with gear that adds to Shove distance): into fire, out of reach, off a height (they fall: 2 or 3 damage for each level past the first, 5% more for each point of your Strength, and land flat), or into deep water, lava or off the edge of the land, where they are lost. Toward a drop or a pit they roll to catch the edge. Into a wall or someone in the way, they are knocked down for 2 or 3 damage, 5% more for each point of your Strength." },
  jump: { name: "Jump", cost: 2, blurb: "Leap up to two hexes, over whatever lies between: up a ledge two levels high, or down one. Further down than two levels is a fall." },
  join: { name: "Join the Song", cost: 1, blurb: "Join an ally's shanty you are standing in, once a shanty: it reaches a hex further, and you get its joining lift (Lively: advantage on your next attack; Dour: Guarded; Wind-god's: Disengaged), and everyone in it gets a little more of what it gives until the Bard's next turn." },
  flee: { name: "Flee", cost: 2, blurb: "Get out of the fight, once no enemy in it is within 2 hexes of you. You walk free and it goes on without you; an enemy coming that close again brings you back into it." },
};

/** How far clear of every enemy in a fight a hero must be to flee it, and how near one must come to draw them back in. */
export const FLEE_RANGE = 2;

/** The AP a common action costs (COMMON_ACTIONS), the same for every class. */
export const commonCost = (what: CommonAction): number => COMMON_ACTIONS[what].cost;

/** AP each of these takes in a fight (out of one they are free). */
export const ITEM_AP = { drink: BONUS_AP, throw: ACTION_AP, light: BONUS_AP, stow: BONUS_AP, pickup: BONUS_AP, open: ACTION_AP, forage: ACTION_AP, unlock: ACTION_AP, attack: ACTION_AP };
/** How many levels a jump can go up, and how many it can come down before it is a fall (combat.ts FALL_DAMAGE a level past that, and landing flat). */
export const JUMP_UP = 2;
export const JUMP_DOWN = 2;
/** What a healing potion heals: all of it when drunk or at the heart of where it lands, half of it on the hexes around. */
/** A healing potion thrown: the share of each one's own max HP it heals, as a percentage (ThrowableDef `healPct`). */
export const POTION_PCT = 20;
/** A healing potion drunk: the share of the drinker's own max HP it heals, as a percentage (ThrowableDef `drinkPct`). */
export const POTION_DRINK_PCT = 33;

// ---------- throwables ----------

export interface ThrowableDef {
  name: string;
  /** The colour it is shown in where the fight tells of it (its Smuggled condition). */
  color: string;
  /** What its hits are made of, if more than a blow (content.ts Element). */
  element?: Element;
  blurb: string;
  /** How far from where it lands it reaches. */
  radius: number;
  surface?: { kind: SurfaceKind; rounds: number };
  /** Damage to everyone caught in it; a save against the thrower's save DC (as their abilities ask) makes it a weak hit. */
  damage?: number;
  /** Healing to everyone caught in it: in full on the hex it lands on, and half of that on the hexes around. */
  heal?: number;
  /**
   * Healing as a share of each one's own max HP, a percentage (rounded down, never less than 1): the drinker's, or each
   * caught in it's, wherever they stand in it. It grows with nobody.
   */
  healPct?: number;
  /** Healing when drunk, as a share of the drinker's own max HP, a percentage: `healPct` unless said. */
  drinkPct?: number;
  /** Can be drunk instead of thrown, for 1 AP: its healing, in full, for the drinker alone. */
  drink?: boolean;
  /** Left on everyone caught in it who fails the save. */
  condition?: { kind: Condition; rounds: number };
  /** A torch: lit and held in the off hand instead of drunk, and thrown it lies burning where it lands (light.ts). */
  light?: boolean;
  /** What the ground it leaves is grown by, before `scales` grow it (Tactic `ground`). */
  ground?: GroundPower;
  /**
   * How it grows with whoever throws it, as an ability does (abilityscale.ts): "damage" its blast,
   * "heal" a potion's, and "ground.damage", "ground.tick", "ground.dc" the ground it
   * leaves (throwableFor).
   */
  scales?: readonly AbilityScale[];
}

export const THROWABLES: Record<Throwable, ThrowableDef> = {
  healing: { name: "Healing potion", color: "#e0453a", blurb: `Drink it to heal ${POTION_DRINK_PCT}% of your max HP, or throw it to heal everyone on the hexes it splashes ${POTION_PCT}% of their own.`, radius: 1, healPct: POTION_PCT, drinkPct: POTION_DRINK_PCT, drink: true },
  poison: {
    name: "Poison flask",
    color: "#84cc16",
    blurb: "Toadstool venom: leaves a pool of poison for 4 rounds that hurts and Poisons whoever stands in it, more with your Dexterity. Fire sets it off.",
    radius: 1,
    surface: { kind: "poison", rounds: 4 },
    ground: {},
    scales: [{ what: "ground.damage", by: "dex", share: STAT_GROWTH }],
  },
  fire: {
    name: "Fire bomb",
    color: "#ff8a3a",
    element: "fire",
    blurb: "Bursts into flame: damage to everyone near, and fire left burning for 2 rounds.",
    radius: 1,
    damage: 3.5,
    surface: { kind: "fire", rounds: 2 },
    // Its blast, its fire's hex and that fire's Burning: each grown by Dexterity and Agility, as any two-stat number is.
    scales: [growsWith("damage", "dex", "agi"), growsWith("ground.damage", "dex", "agi"), growsWith("ground.tick", "dex", "agi")],
  },
  oil: { name: "Oil flask", color: "#57534e", blurb: "Slick ground that slows whoever crosses it, and goes up at a spark.", radius: 1, surface: { kind: "oil", rounds: 4 } },
  water: { name: "Water skin", color: "#38bdf8", blurb: "Douses fire and leaves the ground wet for 3 rounds.", radius: 1, surface: { kind: "water", rounds: WATER_ROUNDS } },
  acid: { name: "Acid flask", color: "#e8dc2c", blurb: "Slime acid that burns on contact and is gone: a little damage to everyone near, and leaves them Exposed for 2 rounds unless they dodge it. It hurts more with your Agility. No pool is left behind.", radius: 1, damage: 3.5, condition: { kind: "exposed", rounds: 2 }, scales: [{ what: "damage", by: "agi", share: STAT_GROWTH }] },
  slime: { name: "Slime flask", color: "#4d7c0f", blurb: "Leaves a sticky slick for 3 rounds: it costs a step more to cross and slows whoever walks into it.", radius: 1, surface: { kind: "slime", rounds: 3 } },
  torch: { name: "Torch", color: "#ffb070", blurb: "Light it to hold in your off hand (1 AP) and see in the dark, with your shield set aside. Thrown, it lies burning where it lands, and sets oil alight.", radius: 0, light: true },
};

/** Every condition as it works on the tiles: CONDITIONS, and a Smuggled one for each thing a pack holds. Names and colours are the old ones where there was one. */
export const CONDITION_INFO: Record<Condition, { name: string; blurb: string; color: string }> = {
  ...CONDITIONS,
  ...(Object.fromEntries(
    (Object.keys(THROWABLES) as Throwable[]).map((item) => [
      smuggledKind(item),
      { name: `Smuggled ${THROWABLES[item].name}`, blurb: `${manyOf(item)} smuggled into the pack, to ${useOf(item)} before they are found out.`, color: THROWABLES[item].color },
    ]),
  ) as Record<Smuggled, { name: string; blurb: string; color: string }>),
};

/** How far a torch lights, held or lying burning, and how far a burning hex does. */
export const LIGHT_RADIUS = 4;
export const FIRE_GLOW = 1;
/** Rounds of a fight a torch burns: lit to hold, and one lit from the pack and thrown straight down. */
export const TORCH_HELD_ROUNDS = 10;
export const TORCH_GROUND_ROUNDS = 8;
/**
 * Out of a fight time passes as in real life (zone/clock.ts): every EXPLORE_ROUND_MS counts as a round for the
 * ground and for conditions. Torches are given a far kinder clock out there, a round every TORCH_ROUND_MS: a
 * held torch lights some fifteen minutes of exploring.
 */
export const EXPLORE_ROUND_MS = 3_000;

/** A step of a walk as the client plays it, in ms (ZoneView WALK_MS). A walk can be called off part of the way along while it would still be playing (zone.ts). */
export const STROLL_STEP_MS = 400;
/** Time allowed on top of that, for the click to reach the server. */
export const STROLL_GRACE_MS = 2_000;
export const TORCH_ROUND_MS = 90_000;
/** Defence lost while a torch is held in the hand a shield would be on. */
export const SHIELD_SET_ASIDE = 2;

/** The kit every hero starts out with in their pack (and a stand-in is given on each map). */
export const STARTING_ITEMS: Partial<Record<Throwable, number>> = { healing: 2, poison: 2, fire: 1, oil: 1, water: 1, torch: 2 };

/** Every kind of thing carried to drink or throw, in the order they are listed. */
export const THROWABLE_KINDS = Object.keys(THROWABLES) as Throwable[];

/** What is really carried, out of whatever was read: the kinds there are, in whole numbers, and none of what there is none of. */
export function cleanItems(raw: Partial<Record<string, number>> | undefined): Partial<Record<Throwable, number>> {
  const out: Partial<Record<Throwable, number>> = {};
  for (const kind of THROWABLE_KINDS) {
    const n = raw?.[kind];
    if (typeof n === "number" && Number.isFinite(n) && n >= 1) out[kind] = Math.floor(n);
  }
  return out;
}

export const throwRange = (extra = 0): number => THROW_RANGE + extra;
/** How far this unit can throw: THROW_RANGE, what their gear adds (the throw_range extra) and their traits (TraitDef `adds`: Throwing Arm). */
export const throwReach = (unit: Pick<Unit, "extras" | "traits">): number => throwRange((unit.extras?.throw_range ?? 0) + traitAdds(unit, "throw_range"));
/** How far anyone can jump, in hexes, whatever their Strength (further in Springheel Boots: jumpRange). */
export const JUMP_RANGE = 2;
/** How far this unit can jump: Springheel Boots add their reach. */
export const jumpRange = (unit: Pick<Unit, "traits">): number => JUMP_RANGE + (unit.traits?.spring_heels ?? 0);
/** How far this unit can blink in place of a jump (Phase Treads), or 0. */
export const blinkRange = (unit: Pick<Unit, "traits">): number => unit.traits?.blink ?? 0;

/**
 * The AP a common action costs this unit: as commonCost, but a Jump is 1 AP less in Springheel Boots, and a blink
 * (`blink`: a Jump made as one in Phase Treads, isBlink) is BLINK_AP.
 */
/**
 * What a Help is for what `unit` holds (PassiveDef `help`: the Lifebuoy's Man Overboard): the AP off its cost, and how
 * far it reaches (1: beside them). The best of each, of all they hold.
 */
export function helpOf(unit: Pick<Unit, "passives">): { ap: number; range: number } {
  const helps = passiveDefs(unit.passives).flatMap((d) => (d.help ? [d.help] : []));
  return { ap: Math.max(0, ...helps.map((h) => h.ap)), range: Math.max(1, ...helps.map((h) => h.range)) };
}

/**
 * A unit's Shove, for what it holds (PassiveDef `shove`: Gale): how far it reaches (in sight past arm's length), and
 * the stat what it knocks into a wall or over a drop is hurt more with. The furthest reach any gives, and its stat.
 */
export function shoveOf(unit: Pick<Unit, "passives">): { range: number; stat: StatKey } {
  const best = passiveDefs(unit.passives).flatMap((d) => (d.shove ? [d.shove] : [])).sort((a, b) => b.range - a.range)[0];
  return best ?? { range: 1, stat: "str" };
}

export function commonCostFor(unit: Pick<Unit, "kind" | "traits" | "passives">, what: CommonAction, blink = false): number {
  // A trait that sets what it costs (TraitDef `costs`: Evasive's Disengage): the cheapest of them, if cheaper.
  const set = GEAR_TRAITS.flatMap((t) => (TRAITS[t].costs?.action === what && (unit.traits?.[t] ?? 0) > 0 ? [TRAITS[t].costs!.ap] : []));
  if (set.length > 0 && what !== "jump") return Math.min(commonCost(what), ...set);
  if (what === "help") return Math.max(1, commonCost(what) - helpOf(unit).ap);
  if (what !== "jump") return commonCost(what);
  if (blink) return BLINK_AP;
  return COMMON_ACTIONS.jump.cost - (unit.traits?.spring_heels ? 1 : 0);
}

// ---------- enemies ----------

export { ENEMY_BURST, SPLASH_SHARE } from "./enemyabilities";

/**
 * How an enemy likes to fight, whatever it carries: what the turn (ai.ts) and its abilities' behaviours
 * (behaviours.ts) weigh, beside what an ability would do. Each kind's is DEFAULT_MIND with its own changes
 * (EnemyKit `mind`).
 */
export interface Mind {
  /** What each hex between it and the nearest hero is worth, up to 4 of them: room to shoot in. 0 does not care. */
  spacing: number;
  /** What each level it stands above its target is worth, up to 3: a shot looks down on what it is aimed at. */
  height: number;
  /** How much it minds harm on the way: fire and poison underfoot, and blows drawn by walking out of reach. 1 is the usual; 0 does not care. */
  caution: number;
  /**
   * What ending its move beside the one that called it into the fight costs it, while that one can call more of its side
   * (a Spiderling and its Broodmother): it leaves the hexes round its caller free for more to come. 0 does not care.
   */
  clear: number;
  /**
   * How much more it wants a hero the further they stand behind their crew's front: for each hex past the first between
   * them and the nearest of its own side in the fight (itself left out), up to BACKLINE_MOST, this share again on
   * anything it does to them (behaviours.ts bestOf). A Cutthroat's, slipping past the front for whoever hangs back.
   * 0 does not care. With none of its own side in the fight, nobody is behind anything.
   */
  backline: number;
}

export const DEFAULT_MIND: Mind = { spacing: 0, height: 0, caution: 1, clear: 0, backline: 0 };

/** The most hexes behind their crew's front a hero counts as standing, for a Mind's `backline`. */
export const BACKLINE_MOST = 4;

/**
 * How much more an ability that prefers the far (EnemyAbilityDef `prefers: "far"`) is worth on a hero for each hex they stand
 * from its user beyond the first, up to FAR_MOST hexes: a share of the plain worth, added on (behaviours.ts).
 */
export const FAR_SHARE = 0.5;

/** The most hexes past the first that count for `prefers: "far"`. */
export const FAR_MOST = 3;

/** What a creature called into a fight minds about standing beside its caller (Mind `clear`): less than a blow, so it still strikes from there if that is the only place it can. */
export const CLEAR_OF_CALLER = 2;

/** Those that shoot: they like room, and to look down on what they shoot at. */
const SHOOTER: Partial<Mind> = { spacing: 0.4, height: 0.5 };

export interface EnemyKit {
  /** How it likes to fight, where that is not as DEFAULT_MIND says. */
  mind?: Partial<Mind>;
  /** Ignores the ground: surfaces, rough going, water and cliffs. */
  fly?: boolean;
  /** Advantage on an attack when one of its own is next to the target. */
  pack?: boolean;
}

export const ENEMY_KIT: Record<string, EnemyKit> = {
  dummy: {},
  bandit: {},
  wolf: { pack: true },
  bear: {},
  giant_wolverine: {},
  // Its Slam, like anything that strikes the whole crew, is a burst around it.
  ogre: {},
  // It rakes and chomps up close, and will throw a rock at whoever keeps away. (Its wounds closing is in zone.ts, at the start of its turn.)
  troll: {},
  // As a troll: it comes at whoever is nearest, slams up close and walls off a hero further out.
  shambler: {},
  cultist: { mind: SHOOTER },
  acolyte: { mind: SHOOTER },
  // Called up out of the brine like a Broodmother's young: it keeps off the hexes round its caller, so there is room for more.
  sea_imp: { pack: true, mind: { clear: CLEAR_OF_CALLER } },
  brute: {},
  archer: { mind: SHOOTER },
  // It looks past whoever is in front of it for the hero furthest behind its own side's front.
  cutthroat: { mind: { backline: 0.35 } },
  gunner: { mind: SHOOTER },
  fanatic: {},
  scarred_wolf: { pack: true },
  dark_knight: {},
  pack_leader: { pack: true },
  great_bear: {},
  guardian: {},
  shade: {},
  bat: { fly: true },
  // It never moves: it stays where it surfaced, and shoots from there.
  squid: { mind: SHOOTER },
  // A kraken and its arms never move: what each can reach from where it came up is all it does.
  kraken: { mind: SHOOTER },
  kraken_arm: { mind: SHOOTER },
  skeleton: {},
  slime: {},
  haunt: {},
  spider: { pack: true },
  huntsman_spider: { pack: true },
  // A spitting spider keeps its distance and shoots; it hunts with the nest as the rest of the spiders do.
  spitting_spider: { pack: true, mind: SHOOTER },
  giant_tarantula: {},
  // An artillery heavy: it keeps its distance and bombards.
  orbweaver: { mind: SHOOTER },
  broodmother: {},
  // A Broodmother's young: they keep off the hexes round her, so she has room to call more.
  spiderling: { pack: true, mind: { clear: CLEAR_OF_CALLER } },
  frost_wolf: { pack: true },
  ember_hound: { pack: true },
  snow_bear: {},
  wraith: { mind: SHOOTER },
  witch: { mind: SHOOTER },
  hag: { mind: SHOOTER },
};

const minds = new Map<string, Mind>();
/** How an enemy of this kind likes to fight (worked out once a kind: it is asked of every hex an enemy looks at). */
export function mindOf(kind: string): Mind {
  let mind = minds.get(kind);
  if (!mind) minds.set(kind, (mind = Object.freeze({ ...DEFAULT_MIND, ...ENEMY_KIT[kind]?.mind })));
  return mind;
}

export interface EnemyStrike {
  /** The ability's id (enemyabilities.ts). */
  id: string;
  name: string;
  /**
   * How far it reaches (its spec's reach): 1 for a blow; more needs a clear line. A burst round the enemy (and a quake,
   * ENEMY_BURST), this far round it; a strike at the ship, as far as her deck may be.
   */
  range: number;
  /** It lands on everyone round its user at once (an `around` reach, or a quake). */
  burst: boolean;
  dice: RollRange;
  /** It does no harm when it lands (a shove): only what it does besides. */
  harmless: boolean;
  /** Its potency, with edge: added to its roll to hit, and the DC of saves against it is ENEMY_SAVE_DC + this (strikeDc). */
  potency: number;
  saveOr?: EnemyAbilityDef["saveOr"];
  /** What it leaves by how its roll to hit landed, or how the hero saved (EnemyAbilityDef), their stacks grown with tier. */
  byHit?: ByLanding;
  bySave?: ByLanding;
  weight: number;
  /** Action Points it takes, and the turns it is not ready for after. */
  cost: number;
  cooldown: number;
  /** The ability as written (enemyabilities.ts), for whatever of it the numbers here do not carry. */
  def: EnemyAbilityDef;
  /** What it does (spec.ts): as written, its numbers below. */
  spec: AbilitySpec;
  /** What a mending heals each of its side it lands on (a `heal` effect's `hp`), grown with tier. */
  heal?: RollRange;
  /** What a strike at the ship takes off her hull (a `hull` effect's `hp`), grown with tier. */
  hull?: RollRange;
  /** A quake's second shaking (a `quake` effect's `aftershock`), its damage grown with tier as the first's is. */
  aftershock?: { dice: RollRange; saveOr?: Inflict };
}

/** Effects that make an ability something other than an attack: what it does is for its own side, the ship or itself. */
const NOT_ATTACKS: ReadonlySet<Effect["kind"]> = new Set(["frenzy", "field", "summon", "heal", "hull", "dive"]);

/**
 * How far an enemy's fancy sways what it does: each time it picks an attack, what each ability on each target is worth
 * to it is taken up or down by as much as this share, at random, so it does not do the same thing every time.
 */
export const ENEMY_WHIM = 0.35;

/**
 * What every enemy has on top of its abilities, as the map's modifiers add to it (zone/mods.ts `edge`): a point is
 * one more to hit and to the saves against what it does, and EDGE_DAMAGE_SHARE more damage. Left at 0, as a knob for
 * tuning (it was the old threat's step).
 */
export const ENEMY_EDGE = 0;

/** What a point of edge adds to an enemy's damage: a share of it as it is at the enemy's tier (edgedDamage). */
export const EDGE_DAMAGE_SHARE = 0.1;

/** `damage` (already grown with tier) with `edge` points of edge on it: a share more each (EDGE_DAMAGE_SHARE), never below nothing. */
export const edgedDamage = (damage: number, edge: number): number => Math.max(0, damage * (1 + EDGE_DAMAGE_SHARE * edge));

/**
 * What the save against an enemy's ability must reach before its potency is added: a hero saves with what their gear
 * adds alone, 4 to 6 in common gear (2026-12-02: lowered by 2 as heroes' own flat +2 to saves went).
 */
export const ENEMY_SAVE_DC = 11;

/** What a hero must reach to save against an enemy's ability. */
export const strikeDc = (strike: { potency: number }): number => ENEMY_SAVE_DC + strike.potency;

/**
 * How an enemy grows with its tier, past what its abilities do (rules.ts TIER_GROWTH): a straight line, the same
 * amount added every tier past the first, with no top, to keep pace with heroes in gear of the same tier (gear/tuning.ts
 * gearRating). What goes on a d20 or is rolled against (its Defence, saves and potency) never grows, as a hero's never
 * does (rules.ts HERO_ROLLS).
 *
 * `hp`: a share of its tier-1 HP, added a tier (an EnemyDef's own `hpGrowth` in its place), so it takes about as
 * many blows at every tier. `xp`: on a map the atlas made, a share more of its XP for every tier past the first
 * (enemyXpShare).
 */
export const ENEMY_TIER_GROWTH = { hp: 0.3, xp: 0.15 };

/** The lowest tier an enemy can be: a step below anything the atlas puts out (tier 1 at the Harbor's door), for weaker still. */
export const MIN_ENEMY_TIER = 0;

/** A tier as an enemy has it: a whole number, MIN_ENEMY_TIER at the least. */
export const enemyTierOf = (tier: number): number => Math.max(MIN_ENEMY_TIER, Math.floor(Number.isFinite(tier) ? tier : 1));

/**
 * Enemy abilities (by id) as they work on the tiles, for an enemy of this tier. `more` is the edge
 * the map's modifiers add (zone/mods.ts): to every attack's potency, and a share more to its damage (edgedDamage). An id the pool does not
 * have is passed over, and so is a passive one (an `aura`): it is never used, only had (engine.ts saveRoll).
 */
export function abilityStrikes(ids: readonly string[], tier: number, more = 0): EnemyStrike[] {
  return ids.flatMap((id) => {
    const key = `${id}|${tier}|${more}`;
    const def = ENEMY_ABILITIES[id];
    let kept = strikeMemo.get(key);
    // An ability's entry replaced since (a test puts its own in the pool) is worked out afresh.
    if (!kept || kept.def !== def) {
      const strike = buildStrike(id, tier, more);
      kept = strike ? { def, strike } : undefined;
      if (kept) strikeMemo.set(key, kept);
      else strikeMemo.delete(key);
    }
    return kept ? [kept.strike] : [];
  });
}

// Each ability's numbers at a tier, worked out once and kept: they are asked for on every step an enemy takes, and
// by every enemy weighing what to do. Frozen, as they are shared: nobody may change one.
const strikeMemo = new Map<string, { def: EnemyAbilityDef; strike: EnemyStrike }>();

/** What each stack of Bleeding or Burning an enemy of this tier leaves takes a turn: grown as its blows are, so it keeps up with heroes' HP. */
export const enemyTick = (kind: StackingEffect, tier: number): number => Math.max(1, Math.round(scaled(EFFECT_TICK[kind], tier)));

/** What an enemy's ability leaves, at this tier: as many stacks as it says, each taking more a turn (enemyTick). Anything but Bleeding and Burning is as written. */
function grownLeft(left: Inflict | undefined, tier: number): Inflict | undefined {
  if (!left || !isStacking(left.effect)) return left;
  const tick = enemyTick(left.effect, tier);
  return tick === EFFECT_TICK[left.effect] ? left : (Object.freeze({ ...left, tick }) as Inflict);
}

function buildStrike(id: string, tier: number, more: number): EnemyStrike | undefined {
  const edge = ENEMY_EDGE + more;
  const a = ENEMY_ABILITIES[id];
  if (!a || a.aura) return undefined;
  // A shield it sets on itself (`brace`) is grown with tier as its blows are, so it stays worth the same against them.
  const effects = (a.effects ?? []).map((e) => (e.kind === "brace" ? Object.freeze({ ...e, shield: Math.max(1, Math.round(scaled(e.shield, tier))) }) : e));
  const of = <K extends Effect["kind"]>(kind: K) => effects.find((e): e is Extract<Effect, { kind: K }> => e.kind === kind);
  const mend = of("heal");
  const ship = of("hull");
  const quake = of("quake");
  const burst = a.reach.kind === "around" || !!quake;
  // What it does is as written; the numbers that grow with tier are worked out here.
  const heal = mend ? Object.freeze(rangeFor(scaled(mend.hp, tier))) : undefined;
  const hull = ship ? Object.freeze(rangeFor(scaled(ship.hp, tier))) : undefined;
  const left = (what: Inflict | undefined) => grownLeft(what, tier);
  const leftBy = (by: ByLanding): ByLanding => Object.freeze(Object.fromEntries((Object.entries(by) as [keyof ByLanding, Inflict | Inflict[]][]).map(([k, v]) => [k, [v].flat().map((x) => left(x)!)])));
  const saveOr = left(a.saveOr);
  const aftershock = quake ? Object.freeze({ dice: Object.freeze(rangeFor(edgedDamage(scaled(quake.aftershock.damage, tier), edge))), saveOr: left(quake.aftershock.saveOr) }) : undefined;
  const harmless = a.damage <= 0;
  const cost = a.cost ?? ACTION_AP;
  const cooldown = a.cooldown ?? 0;
  const { reach } = a;
  const range = "range" in reach && reach.range !== undefined ? reach.range : ship ? ship.range : quake ? ENEMY_BURST : 1;
  return Object.freeze({
    id,
    name: a.name,
    range,
    burst,
    dice: Object.freeze(rangeFor(edgedDamage(scaled(a.damage, tier), edge))),
    harmless,
    potency: a.potency + edge,
    saveOr,
    ...(a.byHit ? { byHit: leftBy(a.byHit) } : {}),
    ...(a.bySave ? { bySave: leftBy(a.bySave) } : {}),
    weight: a.weight,
    cost,
    cooldown,
    def: a,
    // An attack that does harm spends a spur (decision R4); a harmless one (a shove, a Spin Web) does not, nor anything
    // for its own side, the ship or itself.
    spec: Object.freeze({ id, name: a.name, cost, cooldown, reach, lands: a.lands, effects, attack: !harmless && !effects.some((e) => NOT_ATTACKS.has(e.kind)) }),
    ...(heal ? { heal } : {}),
    ...(hull ? { hull } : {}),
    ...(aftershock ? { aftershock } : {}),
  });
}

/** What an enemy's retort (EnemyDef `retort`: a slime's Acid Armor) hurts with at this tier, with the edge (ENEMY_EDGE and the map's `more`) on it as on an ability's damage (edgedDamage). */
export const retortDamage = (retort: Retort, tier: number, more = 0): RollRange => rangeFor(edgedDamage(scaled(retort.damage, tier), ENEMY_EDGE + more));

/** What an enemy kind starts with, as abilityStrikes makes them. */
export const enemyStrikes = (kind: string, tier: number, more = 0): EnemyStrike[] => abilityStrikes(ENEMIES[kind]?.abilities ?? [], tier, more);

/** One of this enemy's own abilities as it works on this map, ready or not (a dev order uses it either way). */
export const unitStrike = (state: Pick<ZoneState, "options">, unit: Unit, id: string): EnemyStrike | undefined =>
  unit.abilities.includes(id) ? abilityStrikes([id], unitTier(unit), modsOf(state.options).edge)[0] : undefined;

/** Whether this unit has hold of the ship just now (Mast Grip, its `hull` effect's `grip`): it took hold this fight and has not let go. */
export const gripping = (state: Pick<ZoneState, "encounter">, unit: Unit): boolean => !!unit.grip && !unit.down && !!state.encounter && state.encounter.round <= unit.grip.until;

/** Whether this unit, or any of its own group (a Kraken's arms), has hold of the ship just now (`gripping`). */
export const holdsShip = (state: Pick<ZoneState, "units" | "encounter">, unit: Unit): boolean =>
  state.units.some((u) => u.side === unit.side && (u.id === unit.id || (!!unit.group && u.group === unit.group)) && gripping(state, u));

/**
 * What this enemy can do just now: its own abilities, those that are ready, on this map. While its own have hold of
 * the ship (EnemyAbilityDef `whileGripping`), one kept back waits until they let go ("never"), and one that reaches
 * further then (`range`) does.
 */
export const unitStrikes = (state: Pick<ZoneState, "options" | "units" | "encounter">, unit: Unit): EnemyStrike[] => {
  const held = holdsShip(state, unit);
  return abilityStrikes(unit.abilities, unitTier(unit), modsOf(state.options).edge)
    .filter((s) => !(unit.cooldowns[s.id] > 0) && !(ENEMY_ABILITIES[s.id]?.whileGripping === "never" && held))
    .map((s) => {
      const gripping = ENEMY_ABILITIES[s.id]?.whileGripping;
      const got = held && typeof gripping === "object" ? { ...s, range: gripping.range } : s;
      // Blinded: one aimed at a target or a hex reaches less (rules.ts reachBlinded); a burst round it does not.
      const range = got.burst || got.spec.reach.kind === "around" ? got.range : reachBlinded(unit, got.range);
      return range === got.range ? got : { ...got, range };
    });
};

/** What a hero's attack has to roll to hit this kind, at any tier: its entry's. */
export const enemyDefence = (kind: string): number => ENEMIES[kind]?.defence ?? 9;

/**
 * Steps 1 AP buys an enemy, as its entry sets it, and `more` for what the map's modifiers add. One whose entry says 0
 * (a training dummy) stays put whatever the map says.
 */
export const enemyMove = (kind: string, more = 0): number => {
  const move = ENEMIES[kind]?.move ?? 2;
  return move > 0 ? move + more : 0;
};

/**
 * The most AP an enemy puts into movement in one turn, whether or not it also strikes: two strides, so 4 hexes of open
 * ground for a bandit and 6 for a wolf, where an ordinary hero who does nothing but walk covers 8. What it does not
 * spend it keeps for its next turn, as anyone does. A hero has no such limit. Being shoved or dragged is not its own
 * movement, and what lengthens a stride (Hasted, a Swift map) still does. Held in each turn's budget (Budget.walk,
 * set in zone.ts beginTurn), so the walk itself keeps to it and the enemy's planning (ai.ts) reckons with the same number.
 */
export const ENEMY_MOVE_AP = 2;


/** What an enemy of this kind adds to a saving throw, and to the DC of catching the edge when it shoves, at any tier: its entry's. */
export const enemySave = (kind: string): number => ENEMIES[kind]?.save ?? 0;

/**
 * Hit points at this tier: its entry's at tier 1, and a share of them more for every tier after (its `hpGrowth`, or
 * ENEMY_TIER_GROWTH.hp), fewer at tier 0. Never below 1.
 */
export const enemyHp = (kind: string, tier: number): number => Math.max(1, Math.round((ENEMIES[kind]?.hp ?? 1) * hpScale(ENEMIES[kind], tier)));

/** How many times its tier-1 HP an enemy of this entry has at `tier` (its `hpGrowth`, or ENEMY_TIER_GROWTH.hp, a tier). */
export const hpScale = (def: Pick<EnemyDef, "hpGrowth"> | undefined, tier: number): number => Math.max(0, 1 + (def?.hpGrowth ?? ENEMY_TIER_GROWTH.hp) * (enemyTierOf(tier) - 1));

/**
 * What an enemy of this entry grows back a turn at `tier` (EnemyDef `regen`): its entry's amount, grown with the tier
 * as its HP is (hpScale), so it is the same share of its health at every tier. At least 1.
 */
export const enemyRegen = (def: Pick<EnemyDef, "hpGrowth" | "regen">, tier: number): number => Math.max(1, Math.round((def.regen?.amount ?? 0) * hpScale(def, tier)));

/** What an enemy of this tier is worth, as a multiple of its entry's XP, on a map the atlas made (ENEMY_TIER_GROWTH.xp). */
export const enemyXpShare = (tier: number): number => Math.max(0, 1 + ENEMY_TIER_GROWTH.xp * (enemyTierOf(tier) - 1));

/** An enemy unit's tier (Unit `tier`): 1 for one that has none set. */
export const unitTier = (unit: Pick<Unit, "tier">): number => unit.tier ?? 1;

/** How many more stand with a group than its leader would bring. */
export const GROUP_EXTRAS = 0;
