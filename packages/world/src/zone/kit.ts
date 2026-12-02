// What each thing a hero or an enemy can do means on the tiles: what it
// costs (in Action Points), how far it reaches, what shape it
// takes and what it leaves on the ground. The abilities themselves, their
// names and their numbers, are still content.ts: this is the layer that
// puts them on a map. A test fails if an ability or an enemy has no entry.

import type { StatKey, Stats } from "@gantt-quest/core";
import { ABILITIES, EFFECT_INFO, EFFECT_TICK, ENEMIES, STACK_TURNS, SUNDERED_DEFENCE, REELING_AP, WEAKENED_SAVES, isStacking, type AbilityDef, type EffectKind, type Element, type EnemyDef, type Inflict, type Retort, type StackingEffect } from "../content";
import type { AbilityScale } from "./abilityscale";
import type { BehaviourId } from "./behaviours";
import { ENEMY_ABILITIES, type EnemyAbilityDef } from "./enemyabilities";
import { BLINK_AP } from "../gearstats";
import { modsOf } from "./mods";
import { DEFAULT_SCALE, diceFor, diceText, scaled, type Dice, type ScaleRate } from "./rules";
import type { CommonAction, Condition, DotStack, GroundPower, ShantyKind, SurfaceKind, Throwable, Unit, UnitCondition, WeatherKind, ZoneState } from "./types";

/**
 * - `single`: one enemy, an attack roll.
 * - `adjacent`: every enemy next to you, an attack roll each.
 * - `cone`: a fan of hexes ahead of you, 1 hex, then 2, then 3, leaning toward the side aimed at. Only the other side is struck: it saves for half.
 * - `arc`: three hexes next to you, around the one swung at (any hex that way will do), an attack roll for each enemy in them.
 * - `chain`: one enemy, then on to others nearby, an attack roll each.
 * - `blast`: a hex you pick and all around it. Everyone there saves for half, friend and foe.
 * - `burst`: all around yourself. Enemies save for half.
 * - `line`: a straight run of hexes from you. Everyone on it saves for half.
 * - `ally`: one friend (or yourself). No roll.
 * - `self`: yourself.
 */
export type Shape = "single" | "adjacent" | "arc" | "cone" | "chain" | "blast" | "burst" | "line" | "ally" | "self";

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

export interface Tactic {
  /** Action Points it takes: ACTION_AP for what was an Action, BONUS_AP for what was a Bonus action. */
  cost: number;
  /** `melee` needs the target next to you. `ranged` and `spell` reach `range` hexes and need a clear line. */
  reach: "melee" | "ranged" | "spell";
  range: number;
  shape: Shape;
  /** Blast and burst: how far out from the middle. */
  radius?: number;
  /** Line: how many hexes. */
  length?: number;
  /** Chain: how many more targets after the first. */
  jumps?: number;
  /** Chain: no roll to hit, and no miss to break it: everyone it reaches saves (Agility) for half (Chain Lightning). */
  chainSave?: boolean;
  /**
   * The user's turns it is not ready for, counted from the one it is used in, each ticking off as that turn ends: 1 is
   * once a turn, 3 is not again until the third turn after. None (0): as often as the AP allow (a weapon's basic attack).
   */
  cooldown?: number;
  /** Added to the attack roll. */
  toHit?: number;
  /**
   * Damage dice set outright, in place of those worked out from the ability's `damage` (abilityDice). They grow as the
   * ability's damage does (`scales`): then they are made again from their average and what it grows by (Pickpocket).
   */
  dice?: Dice;
  /**
   * How the ability grows with the user's stats, level and weapon: which of its numbers, with what, and how fast
   * (abilityscale.ts). Left out, it grows as every ability does (abilityscale.ts defaultScales); empty, it never grows.
   */
  scales?: readonly AbilityScale[];
  /** Left on the hexes it covers (or under a single target). `self`: also under the user, when it lands (Sea Slash). */
  surface?: { kind: SurfaceKind; rounds: number; self?: boolean };
  /** Fire: sets light to oil or poison under whatever it hits. */
  ignites?: boolean;
  /** Extra damage against something Wet. */
  vsWet?: number;
  /**
   * What every hex of ground it lays is grown by (types.ts GroundPower: more damage, hotter Burning, a harder
   * save), carried on the ground. Its numbers can grow (`scales`: "ground.damage", "ground.tick", "ground.dc"); one
   * left out counts from 0. None: ground as its kind always is.
   */
  ground?: GroundPower;
  /** The kinds of ground `ground` is for, of those it lays: the rest are as their kind always is (Unholy Waters: its fire, not its water). Every kind unless said. */
  groundKinds?: readonly SurfaceKind[];
  /**
   * More damage against one with this condition, as a percentage of what the blow does (`pct`: 10 is a tenth more,
   * rounded down). Its `against.pct` can grow (`scales`), as Shock's does with Dexterity.
   */
  against?: { condition: Condition; pct: number };
  /** Self: leaves the user Poisoned for this many of their turns (Drink Deeply). */
  sicken?: number;
  /** Leaves this many stacks of Drowning on an enemy it gets through to that fails its save (Sink, Pull of the Deep). */
  drowns?: number;
  /** Single: shields the user before the blow, hit or miss, on top of any shield they have (Sturdy Blow). */
  ward?: typeof STURDY;
  /** Self: a shield on top of any the user has, bigger for each enemy beside them (Stand Strong). */
  standStrong?: typeof STAND_STRONG;
  /** Single: a hit leaves the target Taunted by the user for this many of its turns, unless it saves (Goading Strike). */
  goad?: number;
  /** Single: a hit also adds a stack of Burning to the target if it is lit by Guiding Light, taking this much a turn (Focus Light). It can grow. */
  kindleLit?: number;
  /** With `guide`: the enemy saves against being lit (Starbeam). */
  guideSave?: boolean;
  /** Ally: leaves the ally with North Star for this many of their turns, no strike (St. Elmo's Fire). */
  starlit?: number;
  /** With `starlit` or `northStar`: what the stack of Burning each blow of theirs leaves takes a turn, carried on their North Star (EFFECT_TICK unless said; it can grow). */
  starlitTick?: number;
  /** Single: landed, every other enemy beside the target takes a little damage too, no roll, this much before bonuses (Water Burst). */
  spray?: number;
  /** Blast: covers this many hexes in a clump about the one aimed at, in place of a radius (Rust Armor). */
  cluster?: number;
  /** Blast or line: strikes only the other side (Blasting Tone, Rust Armor). */
  foesOnly?: boolean;
  /** Self: Rallies the user and every ally within `range` of them: `damage` more on each one's next attack, for `rounds` of their turns (Hornpipe). */
  rally?: typeof RALLY;
  /** Self: heals the user and every ally within `range` of them, as much as the ability heals (Soothing Tone). */
  soothe?: { range: number };
  /** Ally: every other ally beside the target heals this much too, scaled as a heal is (Clarion Call). */
  ripple?: number;
  /**
   * The share of the ability's growth what it does to those beside its target gets: a Clarion Call's ripple, a Water
   * Burst's spray. 0.5 is half as much. All of it unless said.
   */
  besideGrowth?: number;
  /**
   * With `knockback`: what a knock into a wall, a cliff or someone in the way does over its 1d4 (combat.ts push). It
   * can grow, by the ability's stat (`scales` "knock"), as a Shove's does by Strength.
   */
  knock?: number;
  /** With `knockback`: the target saves (Strength) against being knocked back (Peal). */
  knockSave?: boolean;
  /** Single: no blow, but the enemy saves or is held for these turns: Slowed, or Stunned if it stands in water (Binding Kelp). */
  bind?: { slowed: number; stunned: number };
  /** Ally: takes every harmful condition off them (Restore). */
  cleanse?: boolean;
  /** A share of what the blow dealt, as a percentage, that heals its user (Soul Drain: 40, growing with no top). Over its AbilityDef `drain`. */
  drainPct?: number;
  /** Extra damage when the roll to hit had advantage. */
  edge?: number;
  /** A share more damage when the roll to hit had advantage, as a percentage of what the blow does (Stab: 10, growing with Dexterity). */
  edgePct?: number;
  /** Leaves the target (the user, for a self ability) this many stacks of Inspired, each a roll to hit with advantage (Take Aim, Second Wind). */
  steady?: number;
  /** Single: landed, drags the target this many hexes straight toward the user, as far as the way is open (Throw Pike). */
  pull?: number;
  /** Adds this much to each AP of the user's movement for the rest of their turn (Slicing Wind). */
  stride?: number;
  /** Adds this much to each AP of the ally's movement: for the rest of their turn if it is theirs, else their next (Wind's Blessing). */
  tailwind?: number;
  /** Extra damage while the user stands in water (the sea turtle's Bite). */
  wading?: number;
  /** Puts this condition on the user for `rounds` of their own turns: an aura, worked by the condition itself (see AURAS). */
  /**
   * Self: leaves the user with `kind` for `rounds`. `heal`: what a healing aura adds to every heal it gives (AURAS.heal),
   * carried on the condition from the user's grown tactic, so it can grow.
   */
  aura?: { kind: Condition; rounds: number; heal?: number };
  /**
   * Shields the user, and every ally within `range` of them, with `shield` points plus the user's level (Bolstered), and `water`
   * more for each one standing in water. A shield lasts until blows spend it or the fight ends.
   */
  shield?: { range: number; shield: number; water?: number; /** A share more, as a percentage of `shield`, standing in water (rounded down). */ waterPct?: number };
  /** Leaves this weather over the hexes it covers (weather.ts), instead of striking them. */
  weather?: WeatherKind;
  /** Single: lands without an attack roll. */
  sure?: boolean;
  /** Single: pushes the target this many hexes away from the user. Burst: pushes whoever fails to brace (Bellows Blast). */
  knockback?: number;
  /** Line: strikes only the other side; whoever fails to save is swept to the far end of the line. */
  sweep?: boolean;
  /** Takes every harmful condition off the ally, and the ground that hurts or hinders (surfaces.ts HINDERING) off the way you would walk to them. */
  clearWay?: boolean;
  /**
   * Moves the user to a hex they pick (`at`) up to `range` hexes off, over anything between and drawing no blows:
   * a self ability goes there, and with `carry` takes an ally beside the user (`target`) along to a hex beside it;
   * a blow lands first, and the move after it is the user's choice (no `at`, no move).
   */
  blink?: { range: number; carry?: boolean };
  /**
   * Pickpocket: gold equal to the user's level and `gold` more (which can grow: "steal.gold") from an enemy whose
   * pockets are not picked yet. Used Unseen it is no blow, just the gold, and does not give the user away.
   */
  steal?: { gold: number };
  /** Makes the user and every ally within `range` of them Unseen for `rounds` of each one's turns. */
  hide?: { range: number; rounds: number };
  /**
   * Contraband: slips `bombs` fire bombs to whoever it is used on (the user or an ally), good for `rounds` of their
   * turns. Each is thrown with the stats of whoever smuggled it, carried on the Contraband (UnitCondition `carried`), so
   * it grows with them (THROWABLES[SMUGGLED] `scales`), whoever throws it.
   */
  smuggle?: { rounds: number; bombs: number };
  /** Ally: heals again at the start of the ally's next turns, this many of them: the same dice and the same bonus as the heal now (Rejuvenate). */
  echo?: number;
  /** Heals at once, then again at the start of each of the ally's turns for some rounds, more for one standing in water (Aqueous Regeneration). */
  regen?: typeof AQUEOUS;
  /** A shanty: what it gives over its kind's own (SHANTY), the Bard's, grown and carried on the song: `hit` and `damage` (Lively), `defence` (Dour). */
  song?: { hit?: number; damage?: number; defence?: number };
  /** Raises the ally's Defence, and cuts whoever lands a blow on them up close, for some rounds of their turns (Coral Armor). */
  armor?: typeof CORAL_ARMOR;
  /** Heals the caster's side on a cluster of `hexes` hexes about the one aimed at, and leaves water there (Revitalizing Splash). No harm to anyone. */
  splash?: typeof SPLASH;
  /** Calls creatures onto an open hex in range (`at`) and beside it (summon.ts), and sends away those this hero called before, if they are still there. */
  summon?: SummonCall;
  /**
   * Summon: what it gives each creature it calls, by the creature's kind. `passes`: the caller's stats it takes in
   * place of its own, for its abilities to grow with (its attacks' `scales`) and everything else of it that reads
   * them; `grows`: its "hp" and "defence", grown with the caller's stats (abilityscale.ts summonGrowth).
   */
  calls?: Partial<Record<string, { passes: readonly StatKey[]; grows?: readonly AbilityScale[] }>>;
  /** Strikes up a shanty around the Bard (song.ts), in place of the one they were singing. */
  shanty?: ShantyKind;
  /** Blast: strikes only the other side, and hits this much harder for each of the user's allies standing in it (Chorus). */
  chorus?: number;
  /** Single: landed, it leaves the user's ally nearest the target Inspired, with advantage on their next roll to hit (Lead by Example). */
  inspire?: boolean;
  /** Leaves Guiding Light on each enemy it gets through to, for this many of its turns: whoever attacks it has advantage. */
  guide?: number;
  /** Links the user to their allies, one to the next (stars.ts), and strikes the enemies the links cross (Constellation). */
  constellation?: typeof CONSTELLATION;
  /** Takes Guiding Light off every enemy that has it, and strikes each of them, no roll (New Moon). */
  newMoon?: boolean;
  /** Marks a hex (`at`) the user's side moves faster toward, in place of the user's last mark (Chart a Course). */
  chart?: typeof CHART;
  /** Ally: strikes every enemy beside them, no roll, lighting them with Guiding Light, and leaves the ally's blows setting fires (North Star). */
  northStar?: typeof NORTH_STAR;
  /** Single: no blow, but a contest of Strength: won, the enemy is driven back some hexes, and Stunned if it is driven into a wall (Overwhelm). */
  overwhelm?: typeof OVERWHELM;
  /** Blast: raises a short wall on the hex aimed at (weather.ts), the user's side seeing over it and steadier beside it (Fortify). */
  fortify?: typeof FORTIFY;
  /** Single: shields the user first, a little, then the blow lands harder for every point of shield they have (Bulwark Strike). */
  bulwark?: typeof BULWARK;
  /** Taunts every enemy within `range` of the user for `rounds` of its turns: it must go for the user if it can (Taunt). */
  taunt?: typeof TAUNT;
  /** Single: lays the Curse of Drowning on the enemy (drowning.ts): a stack of Drowning each time it starts or ends a turn in water. */
  curse?: typeof DROWNING_CURSE;
  /** Single: lays the Black Spot on the enemy (drowning.ts): its attacks are worse, it drowns a little more each turn, and it is passed on when it falls. */
  blackSpot?: typeof BLACK_SPOT;
  /** Blast: no blow, but every enemy in it attacks with disadvantage for some of its turns (Red Sky at Morning). */
  redSky?: typeof RED_SKY;
  /** Blast: water over the hexes it covers, and fire under every enemy standing in it (Unholy Waters). */
  unholy?: typeof UNHOLY_WATERS;
}

/**
 * Standard scaling on a stat: +1 damage for every 3 points of it, +1 to hit for every 5. What a weapon's abilities
 * grow by unless they are given something of their own.
 */
export const standardScaling = (stat: StatKey): AbilityScale[] => [
  { what: "damage", by: stat, add: 1, per: 3 },
  { what: "to_hit", by: stat, add: 1, per: 5 },
];
/** How much more each stack of Bleeding or Burning a hero leaves takes, as a share of EFFECT_TICK, for every point of the stats it grows with (shared out between them: dotScales). */
export const DOT_PER_POINT = 0.04;
/**
 * What each stack of `kind` an ability leaves takes a turn, grown with these stats: DOT_PER_POINT of EFFECT_TICK a point,
 * split evenly between them (two stats: 2% a point of either). Set to keep pace with enemies' HP (ENEMY_TIER_GROWTH.hp)
 * for a hero in common gear of their tier with its stats evenly spread. `what`: the number it is (ScaledNumber).
 */
export const dotScales = (what: AbilityScale["what"], kind: StackingEffect, ...stats: StatKey[]): AbilityScale[] =>
  stats.map((by) => ({ what, by, add: (EFFECT_TICK[kind] * DOT_PER_POINT) / stats.length, per: 1 }));
/** Half of standardScaling: +1 damage per 6 of `stat`, +1 to hit per 10. Give it two stats and they count together (pooled). */
export const halfStandardScaling = (stat: StatKey): AbilityScale[] => [
  { what: "damage", by: stat, add: 1, per: 6 },
  { what: "to_hit", by: stat, add: 1, per: 10 },
];

/** The Mage's lightning against the Wet: 10% more damage (Tactic `against`), and half a percent more for each point of Dexterity (WET_GROWTH). */
const VS_WET = { condition: "wet", pct: 10 } as const satisfies Tactic["against"];
const WET_GROWTH: AbilityScale = { what: "against.pct", by: "dex", add: 1, per: 2 };

const melee = (extra: Partial<Tactic> = {}): Tactic => ({ cost: 2, reach: "melee", range: 1, shape: "single", ...extra });
const shot = (range: number, extra: Partial<Tactic> = {}): Tactic => ({ cost: 2, reach: "ranged", range, shape: "single", ...extra });
const spell = (range: number, extra: Partial<Tactic> = {}): Tactic => ({ cost: 2, reach: "spell", range, shape: "single", ...extra });
const guard = (): Tactic => ({ cost: 1, reach: "spell", range: 0, shape: "self" });
const mend = (range: number, extra: Partial<Tactic> = {}): Tactic => ({ cost: 2, reach: "spell", range, shape: "ally", ...extra });

/** Bolster: a shield of `shield` points (grown by the Paladin's Vitality and Wisdom) on them and every ally within `range`. */
export const BOLSTER = { range: 2, shield: 10 };

/**
 * The Warden's. Endure: a shield of `shield` plus the Warden's level on themselves (and they are Guarded: content.ts).
 * Overwhelm drives an enemy `hexes` back, and Stuns it `stun` of its turns if it is driven into a wall. Fortify raises a wall of
 * `hexes` hexes for `rounds` rounds; the user's side gets `defence` more Defence beside it. Bulwark Strike shields the Warden
 * `shield` plus their level first, then adds `perShield` of their shield to the damage, but never more than `upTo` times
 * the most the blow could roll without it (1d8 + 2: 10). Taunt reaches `range` hexes, for `rounds`.
 */
export const ENDURE = { range: 0, shield: 5 };
export const OVERWHELM = { hexes: 2, stun: 1 };
export const FORTIFY = { hexes: 3, rounds: 3, defence: 1 };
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
export const AGAINST_WAVES = { range: 0, shield: 2, waterPct: 20 };

/**
 * Weather (weather.ts), by kind: how many rounds of a fight it hangs on after the one it is made in. Rain heals
 * `heal` (once a turn) and keeps `water` rounds of water under itself; the winds Haste the caster's side and Slow the other.
 */
export const WEATHER = {
  rain: { rounds: 3, heal: { n: 1, d: 4, plus: 2 } satisfies Dice, water: 2 },
  wind: { rounds: 3 },
  // Coral Field: cuts and Slows the other side, once a turn, as one starts a turn in it or walks into it on its turn.
  coral: { rounds: 4, damage: { n: 0, d: 1, plus: 1 } satisfies Dice },
  // Fortify: a wall, standing where it was raised.
  wall: { rounds: FORTIFY.rounds },
  // An Earthquake's cracked ground: it heaves as its maker's next turn begins, and is gone (weather.ts quakeAtTurn).
  // Should that turn not come in the next round, it settles at the round's end.
  quake: { rounds: 1 },
};

/**
 * Aqueous Regeneration: the same heal again at the start of each of the ally's turns for `rounds` (its amount as the
 * Druid grew it when they laid it on, rolled afresh each time), and `water` more on each heal for one standing in water.
 */
export const AQUEOUS = { rounds: 3, water: 2 };
/** Coral Armor: `defence` more, for `rounds` of the wearer's turns; whoever lands a blow on them up close takes `thorns`. */
/** Coral Armor: `defence` more for `rounds`, and `thorns` (and `cut` more: the Druid's, grown) to whoever lands a blow on it up close. */
export const CORAL_ARMOR = { defence: 2, rounds: 3, thorns: { n: 1, d: 4, plus: 1 } satisfies Dice, cut: 0 };
/**
 * The Bard's shanties (song.ts): sung for `rounds` of the Bard's turns, reaching `radius` hexes and a hex more for each
 * ally who joins. Lively: `hit` to hit and `damage` more damage (and what the Bard grows it by). Dour: `defence`. Wind-god's: `move`
 * more movement and no Slowing. Each joining adds `surge` (Lively) or `perJoin` more of it, until the Bard's next turn.
 */
export const SHANTY = {
  rounds: 4,
  radius: 2,
  lively: { hit: 2, damage: 1, surge: 1 },
  dour: { defence: 2, perJoin: 1 },
  windgod: { move: 1, perJoin: 1 },
};

/** Chorus: extra damage for each of the Bard's allies standing in it. */
export const CHORUS_PER_ALLY = 3;
/** Hornpipe: who it reaches round the Bard, how long a Rally waits to be used, and what it adds to the blow that uses it. */
/**
 * Hornpipe: everyone of the Bard's side within `range` is Rallied for `rounds`, their next attack `pct`% harder (the
 * Bard's own, grown: its `rally.pct`), and never by less than `atLeast`.
 */
export const RALLY = { range: 2, rounds: 1, pct: 10, atLeast: 1 };

/** Revitalizing Splash: how many hexes it covers, and the rounds of water it leaves on them. */
export const SPLASH = { hexes: 4, water: 3 };

/** A creature a hero can call into a fight (summon.ts): played by the hero's player, on the hero's initiative. Defence is 10, its Agility, and half its natural armor (rules.ts heroDefence). */
export interface SummonDef {
  name: string;
  /** Its HP before the spell that calls it grows it (Tactic `calls`). */
  hp: number;
  /** Hexes more it covers for each AP of movement over water (a sea turtle's 1), on top of its `move` (Unit `waterStep`). */
  swim?: number;
  move: number;
  armor: number;
  stats: Stats;
  abilities: string[];
}

/**
 * The Druid's sea turtle: slow, hard to hurt and hard to get through, with a fair bite that is worse from the water.
 * It lasts until it falls, another is called, or the fight is over.
 */
export const SEA_TURTLE: SummonDef = {
  name: "Sea Turtle",
  hp: 38,
  swim: 1,
  move: 1,
  armor: 12,
  stats: { str: 7, int_stat: 3, vit: 10, agi: 5, dex: 3, wis: 5 },
  abilities: ["turtle_bite"],
};

/**
 * The Warlock's sunken sailors, called up two at a time: a gunner with a light pistol that reaches 4 hexes, and a cutlass
 * who stands up to more and hits the harder of the two. Between them about as much to get through as a sea turtle.
 */
export const DROWNED_GUNNER: SummonDef = {
  name: "Drowned Gunner",
  hp: 17,
  move: 2,
  armor: 4,
  stats: { str: 4, int_stat: 3, vit: 5, agi: 6, dex: 9, wis: 5 },
  abilities: ["sailor_pistol"],
};
export const DROWNED_CUTLASS: SummonDef = {
  name: "Drowned Cutlass",
  hp: 26,
  move: 2,
  armor: 8,
  stats: { str: 8, int_stat: 3, vit: 8, agi: 5, dex: 4, wis: 5 },
  abilities: ["sailor_scimitar"],
};

/** Every creature that can be called, by its kind (the unit's `kind`). */
export const SUMMONS: Record<string, SummonDef> = { sea_turtle: SEA_TURTLE, drowned_cutlass: DROWNED_CUTLASS, drowned_gunner: DROWNED_GUNNER };

/** What a summoning ability calls: the creatures' kinds, the first on the hex aimed at and the rest beside it. */
export type SummonCall = "sea_turtle" | "sunken_sailors";
export const SUMMON_CALLS: Record<SummonCall, string[]> = { sea_turtle: ["sea_turtle"], sunken_sailors: ["drowned_cutlass", "drowned_gunner"] };

/** How far Smuggler's Route takes the Rogue (and whoever comes along), and how far Tactical Retreat does. */
export const ROUTE_RANGE = 3;
export const RETREAT_RANGE = 4;
/** Sneak: everyone beside the Rogue goes Unseen with them, for this many of their turns. */
export const SNEAK = { range: 1, rounds: 3 };
/** Contraband: how many fire bombs it slips into one pack (the user's or an ally's), and for how many of its holder's turns they are good. */
export const CONTRABAND = { rounds: 3, bombs: 1 };
/** The item Contraband slips into a pack. */
export const SMUGGLED: Throwable = "fire";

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

/**
 * The Warlock's (drowning.ts). Drowning is stacks on an enemy, for `rounds` of its turns, each stack laid on starting the count
 * again for all of them. At the start of each of its turns it takes `tickPct`% of its max HP for every stack (drowningDamage), then saves (Vitality) against `dc` and
 * `perStack` more for every stack, or loses ACTION_AP of its AP. Curse of Drowning lasts `rounds` of the enemy's turns. The Black Spot lasts
 * `rounds`. Red Sky at Morning lasts `rounds`. Unholy Waters leaves `water` rounds of water and `fire` rounds of fire.
 */
export const DROWNING = { rounds: 3, tickPct: 5, dc: 2, perStack: 2 };

/** What Drowning takes at the start of a turn: DROWNING.tickPct% of the unit's max HP for each stack, rounded down, never less than 1 a stack. */
export const drowningDamage = (unit: Pick<Unit, "maxHp">, stacks: number): number =>
  stacks <= 0 ? 0 : Math.max(stacks, Math.floor((unit.maxHp * DROWNING.tickPct * stacks) / 100 + 1e-9));
export const DROWNING_CURSE = { rounds: 3 };
export const BLACK_SPOT = { rounds: 4 };
export const RED_SKY = { rounds: 3 };
export const UNHOLY_WATERS = { water: 3, fire: 2 };

/** Block (the greatsword): a shield of `shield` points plus the user's level on themselves. */
export const BLOCK = { range: 0, shield: 8 };

export const TACTICS: Record<string, Tactic> = {
  punch: melee({ scales: standardScaling("str") }),
  // Paladin
  bash: melee({
    scales: [...standardScaling("str"), { what: "save_dc", by: { str: 1, wis: 1 }, add: 1, per: 10 }],
  }),
  recover: { ...guard(), cooldown: 1, scales: [{ what: "heal", by: { vit: 2, wis: 1 }, add: 1, per: 4 }] },
  block: { ...guard(), shield: BLOCK, cooldown: 1, scales: [{ what: "shield.shield", by: "vit", add: 1 }, { what: "shield.shield", by: "wis", add: 1, per: 3 }] },
  flail_strike: melee({ scales: [...standardScaling("str"), { what: "save_dc", by: "wis", add: 1, per: 10 }, { what: "save_dc", by: "str", add: 1, per: 10 }] }),
  armor_crush: melee({ cost: 1, cooldown: 1, scales: [...standardScaling("str"), { what: "save_dc", by: "wis", add: 1, per: 10 }, { what: "save_dc", by: "str", add: 1, per: 10 }] }),
  cleave: melee({ shape: "arc", scales: standardScaling("str") }),
  // Paladin class abilities
  beacon_aura: { cost: 1, reach: "spell", range: 0, shape: "self", aura: { kind: "beacon", rounds: 4 }, cooldown: 1 },
  healing_aura: { cost: 1, reach: "spell", range: 0, shape: "self", aura: { kind: "mending", rounds: 4, heal: 0 }, cooldown: 1, scales: [{ what: "aura.heal", by: "vit", add: 1, per: 8 }, { what: "aura.heal", by: "wis", add: 1, per: 8 }] },
  branding_strike: melee({ cooldown: 3, scales: [...standardScaling("str"), ...dotScales("target_effect.tick", "burning", "wis")] }),
  // A burst round the user that everyone in it saves against for half, Burning only on a failed save.
  stoke_the_fire: spell(0, {
    shape: "burst",
    radius: 1,
    cooldown: 3,
    scales: [
      { what: "damage", by: "str", add: 1, per: 4 },
      ...dotScales("save_or.tick", "burning", "wis"),
      { what: "save_dc", by: "vit", add: 1, per: 10 },
      { what: "save_dc", by: "wis", add: 1, per: 10 },
    ],
  }),
  bolster: {
    cost: 2,
    reach: "spell",
    range: 0,
    shape: "self",
    cooldown: 4,
    shield: BOLSTER,
    scales: [{ what: "shield.shield", by: "vit", add: 1, per: 4 }, { what: "shield.shield", by: "wis", add: 1, per: 4 }],
  },
  show_the_way: mend(5, { cost: 1, cooldown: 3, clearWay: true, scales: [{ what: "heal", by: "vit", add: 1, per: 6 }, { what: "heal", by: "wis", add: 1, per: 6 }] }),
  // Mage
  shock: spell(6, {
    against: VS_WET,
    scales: [...standardScaling("int_stat"), WET_GROWTH],
  }),
  mend: mend(5, { cooldown: 1, scales: [{ what: "heal", by: "int_stat", add: 1, per: 2 }] }),
  stab: melee({ edgePct: 10, scales: [...standardScaling("dex"), { what: "edgePct", by: "dex", add: 1, per: 2 }] }),
  eviscerate: melee({
    cooldown: 3,
    scales: [
      { what: "damage", by: "dex", add: 1 },
      { what: "to_hit", by: "dex", add: 1, per: 5 },
      { what: "save_dc", by: "agi", add: 1, per: 10 },
      { what: "save_dc", by: "int_stat", add: 1, per: 10 },
      ...dotScales("save_or.tick", "bleeding", "dex", "agi"),
    ],
  }),
  bow_shot: shot(7, { scales: standardScaling("dex") }),
  take_aim: { ...guard(), steady: 1, cooldown: 1 },
  tear: melee({
    scales: [
      ...standardScaling("dex"),
      { what: "save_dc", by: "agi", add: 1, per: 5 },
      ...dotScales("save_or.tick", "bleeding", "int_stat", "agi"),
    ],
  }),
  snag: shot(3, {
    cooldown: 1,
    scales: [...standardScaling("dex"), { what: "save_dc", by: "int_stat", add: 1, per: 10 }, { what: "save_dc", by: "agi", add: 1, per: 10 }],
  }),
  // Ship's guns
  pistol_shot: shot(6, { scales: standardScaling("dex") }),
  pistol_whip: melee({ cost: 1, cooldown: 1, scales: [...standardScaling("dex"), { what: "damage", by: "str", add: 1, per: 4 }] }),
  scattershot: shot(3, { shape: "cone", length: 3, cooldown: 2, scales: [{ what: "damage", by: "dex", add: 1, per: 4 }, { what: "damage", by: "str", add: 1, per: 4 }, { what: "save_dc", by: "dex", add: 1, per: 10 }, { what: "save_dc", by: "vit", add: 1, per: 10 }] }),
  butt_stroke: melee({ scales: [...standardScaling("str"), { what: "save_dc", by: "str", add: 1, per: 10 }, { what: "save_dc", by: "vit", add: 1, per: 10 }] }),
  harpoon_shot: shot(6, { pull: 2, cooldown: 3, scales: [...halfStandardScaling("str"), ...halfStandardScaling("dex")] }),
  barbed_line: shot(3, {
    scales: [...halfStandardScaling("str"), ...halfStandardScaling("dex"), ...(["str", "dex", "vit"] as const).map((by) => ({ what: "save_dc" as const, by, add: 1, per: 12 }))],
  }),
  slicing_wind: spell(6, { stride: 1, scales: standardScaling("int_stat") }),
  winds_blessing: mend(5, { cost: 1, tailwind: 1, cooldown: 1, scales: [{ what: "heal", by: "int_stat", add: 1, per: 2 }, { what: "heal", by: "dex", add: 1, per: 4 }] }),
  waterbolt: spell(6, { surface: { kind: "water", rounds: 3 }, scales: standardScaling("int_stat") }),
  lightning_strike: spell(5, {
    against: VS_WET,
    cooldown: 2,
    scales: [...standardScaling("int_stat"), WET_GROWTH, { what: "save_dc", by: "int_stat", add: 1, per: 10 }, { what: "save_dc", by: "wis", add: 1, per: 10 }],
  }),
  // Mage class abilities
  soothing_rain: spell(5, { shape: "blast", radius: 1, cooldown: 4, weather: "rain", scales: [{ what: "heal", by: "int_stat", add: 1, per: 10 }] }),
  chain_lightning: spell(5, { shape: "chain", jumps: Infinity, chainSave: true, cooldown: 3, against: VS_WET, scales: [{ what: "damage", by: "int_stat", add: 1, per: 6 }, { what: "save_dc", by: "int_stat", add: 1, per: 5 }, WET_GROWTH] }),
  roar_of_thunder: spell(5, { cooldown: 2, sure: true, knockback: 1, knock: 0, scales: [{ what: "knock", by: "int_stat", add: 1, per: 5 }, { what: "save_dc", by: "int_stat", add: 1, per: 5 }] }),
  trade_winds: spell(5, { shape: "blast", radius: 2, cooldown: 4, weather: "wind" }),
  tidal_wave: spell(5, { shape: "line", length: 5, cooldown: 3, sweep: true, surface: { kind: "water", rounds: 2 }, scales: [{ what: "damage", by: "int_stat", add: 1, per: 3 }, { what: "save_dc", by: "int_stat", add: 1, per: 5 }] }),
  // Rogue
  // Rogue class abilities
  smugglers_route: { cost: 1, reach: "spell", range: ROUTE_RANGE, shape: "self", cooldown: 4, blink: { range: ROUTE_RANGE, carry: true } },
  sneak: { cost: 2, reach: "spell", range: 0, shape: "self", cooldown: 5, hide: SNEAK },
  pickpocket: melee({
    cost: 1,
    steal: { gold: 0 },
    cooldown: 1,
    dice: { n: 1, d: 6, plus: 0 },
    scales: [
      { what: "damage", by: "dex", add: 1, per: 4 },
      { what: "to_hit", by: "dex", add: 1, per: 5 },
      { what: "steal.gold", by: "dex", add: 1, per: 5 },
      { what: "steal.gold", by: "agi", add: 1, per: 10 },
    ],
  }),
  tactical_retreat: melee({ cooldown: 3, blink: { range: RETREAT_RANGE }, dice: { n: 2, d: 6, plus: 0 }, scales: standardScaling("dex") }),
  contraband: mend(5, { cost: 1, cooldown: 4, smuggle: CONTRABAND }),
  // Druid
  thornlash: spell(5, { scales: [...standardScaling("wis"), { what: "save_dc", by: "wis", add: 1, per: 10 }, { what: "save_dc", by: "vit", add: 1, per: 10 }] }),
  rejuvenate: mend(5, { cooldown: 1, echo: 1, scales: [{ what: "heal", by: "wis", add: 1, per: 2 }, { what: "heal", by: "vit", add: 1, per: 4 }] }),
  sea_slash: melee({ surface: { kind: "water", rounds: 3, self: true }, scales: standardScaling("wis") }),
  binding_kelp: spell(4, { cost: 1, bind: { slowed: 1, stunned: 1 }, cooldown: 1, scales: [{ what: "save_dc", by: "wis", add: 1, per: 10 }, { what: "save_dc", by: "vit", add: 1, per: 10 }] }),
  coral_burst: spell(3, {
    shape: "cone",
    length: 3,
    scales: [
      { what: "save_dc", by: "wis", add: 1, per: 10 },
      { what: "save_dc", by: "vit", add: 1, per: 10 },
      ...dotScales("save_or.tick", "bleeding", "wis", "vit", "agi"),
    ],
  }),
  restore: mend(5, { cost: 1, cooldown: 2, cleanse: true, scales: [{ what: "heal", by: "wis", add: 1, per: 4 }, { what: "heal", by: "vit", add: 1, per: 4 }] }),
  // Druid class abilities
  coral_field: spell(5, { shape: "blast", radius: 1, cooldown: 4, weather: "coral", scales: [{ what: "damage", by: "wis", add: 1, per: 15 }, { what: "damage", by: "vit", add: 1, per: 15 }] }),
  aqueous_regeneration: mend(5, { cost: 1, cooldown: 4, regen: AQUEOUS, scales: [{ what: "heal", by: "wis", add: 1, per: 2 }, { what: "heal", by: "vit", add: 1, per: 4 }] }),
  // Its Defence is a buff and stays as it is: only the cut grows.
  coral_armor: mend(3, { cost: 1, cooldown: 4, armor: CORAL_ARMOR, scales: [{ what: "armor.cut", by: "wis", add: 1, per: 4 }, { what: "armor.cut", by: "vit", add: 1, per: 8 }] }),
  revitalizing_splash: spell(5, { shape: "blast", cooldown: 3, splash: SPLASH, scales: [{ what: "heal", by: "wis", add: 1, per: 3 }, { what: "heal", by: "vit", add: 1, per: 6 }] }),
  summon_sea_turtle: {
    cost: 3,
    reach: "spell",
    range: 3,
    shape: "self",
    cooldown: 5,
    summon: "sea_turtle",
    // The Druid's Vitality and Wisdom: its bite grows with the Wisdom (turtle_bite), its HP and Defence with the Vitality.
    calls: { sea_turtle: { passes: ["vit", "wis"], grows: [{ what: "hp", by: "vit", add: 1 }, { what: "defence", by: "vit", add: 1, per: 5 }] } },
  },
  // The sea turtle's own
  turtle_bite: melee({ scales: [{ what: "damage", by: "wis", add: 1, per: 4 }, { what: "to_hit", by: "wis", add: 1, per: 5 }] }),
  // Bard
  dissonance: spell(5, { scales: [...standardScaling("int_stat"), { what: "save_dc", by: "int_stat", add: 1, per: 10 }, { what: "save_dc", by: "agi", add: 1, per: 10 }] }),
  encore: mend(5, { cost: 1, steady: 1, cooldown: 1, scales: [{ what: "heal", by: "agi", add: 1, per: 4 }, { what: "heal", by: "int_stat", add: 1, per: 6 }] }),
  blasting_tone: spell(4, { shape: "line", length: 4, foesOnly: true, scales: [...standardScaling("int_stat"), { what: "save_dc", by: "int_stat", add: 1, per: 10 }, { what: "save_dc", by: "agi", add: 1, per: 10 }] }),
  soothing_tone: { cost: 2, reach: "spell", range: 0, shape: "self", cooldown: 2, soothe: { range: 2 }, scales: [{ what: "heal", by: "agi", add: 1, per: 2 }, { what: "heal", by: "int_stat", add: 1, per: 4 }] },
  peal: spell(4, { knockback: 1, knock: 0, knockSave: true, scales: [{ what: "knock", by: "int_stat", add: 1, per: 5 }, ...standardScaling("int_stat"), { what: "save_dc", by: "int_stat", add: 1, per: 10 }, { what: "save_dc", by: "agi", add: 1, per: 10 }] }),
  clarion_call: mend(5, { cooldown: 2, ripple: 6, besideGrowth: 0.5, scales: [{ what: "heal", by: "int_stat", add: 1, per: 2 }, { what: "heal", by: "agi", add: 1, per: 3 }] }),
  bellows_blast: spell(0, { shape: "burst", radius: 1, cooldown: 2, knockback: 1, knock: 0, scales: [{ what: "knock", by: "int_stat", add: 1, per: 5 }, ...standardScaling("int_stat"), { what: "save_dc", by: "int_stat", add: 1, per: 10 }, { what: "save_dc", by: "agi", add: 1, per: 10 }] }),
  hornpipe: { cost: 2, reach: "spell", range: 0, shape: "self", cooldown: 2, rally: RALLY, scales: [{ what: "rally.pct", by: "int_stat", add: 0.5, per: 5 }, { what: "rally.pct", by: "agi", add: 0.5, per: 5 }] },
  // Bard class abilities
  // Its to-hit is a buff and stays as it is: only the damage grows.
  lively_shanty: { ...guard(), cooldown: 5, shanty: "lively_shanty", song: {}, scales: [{ what: "song.damage", by: "int_stat", add: 1, per: 5 }] },
  dour_shanty: { ...guard(), cooldown: 5, shanty: "dour_shanty" },
  windgod_shanty: { ...guard(), cooldown: 5, shanty: "windgod_shanty" },
  chorus: spell(5, { shape: "blast", radius: 1, cooldown: 4, chorus: CHORUS_PER_ALLY, scales: [{ what: "damage", by: "int_stat", add: 1, per: 3 }, { what: "save_dc", by: "int_stat", add: 1, per: 10 }, { what: "save_dc", by: "agi", add: 1, per: 10 }, { what: "chorus", by: "agi", add: 1, per: 10 }] }),
  lead_by_example: spell(5, { cooldown: 3, inspire: true, scales: standardScaling("int_stat") }),
  // Sage
  moonlight: spell(7, { shape: "blast", cluster: 3, foesOnly: true, guide: GUIDING_LIGHT.rounds, scales: [{ what: "damage", by: "wis", add: 1, per: 3 }, { what: "save_dc", by: "wis", add: 1, per: 10 }, { what: "save_dc", by: "int_stat", add: 1, per: 10 }] }),
  focus_light: spell(5, {
    cost: 1,
    kindleLit: EFFECT_TICK.burning,
    cooldown: 1,
    scales: [
      { what: "to_hit", by: "wis", add: 1, per: 5 },
      { what: "damage", by: "wis", add: 1, per: 3 },
      ...dotScales("kindleLit", "burning", "wis", "int_stat"),
    ],
  }),
  starbeam: spell(6, { guide: GUIDING_LIGHT.rounds, guideSave: true, scales: [...standardScaling("wis"), { what: "save_dc", by: "int_stat", add: 1, per: 10 }, { what: "save_dc", by: "wis", add: 1, per: 10 }] }),
  st_elmos_fire: mend(4, { cost: 1, cooldown: 3, starlit: NORTH_STAR.rounds, starlitTick: EFFECT_TICK.burning, scales: [...dotScales("starlitTick", "burning", "wis", "int_stat")] }),
  water_burst: spell(5, { spray: 4, besideGrowth: 0.5, scales: standardScaling("wis") }),
  rust_armor: spell(5, { shape: "blast", cluster: 3, cooldown: 2, foesOnly: true, scales: [{ what: "damage", by: "wis", add: 1, per: 3 }, { what: "save_dc", by: "int_stat", add: 1, per: 10 }, { what: "save_dc", by: "wis", add: 1, per: 10 }] }),
  // Sage class abilities
  falling_star: spell(7, { cooldown: 4, ignites: true, guide: GUIDING_LIGHT.rounds, scales: [...standardScaling("wis"), ...dotScales("target_effect.tick", "burning", "wis", "int_stat")] }),
  constellation: { cost: 2, reach: "spell", range: 5, shape: "blast", radius: 0, cooldown: 3, guide: GUIDING_LIGHT.rounds, constellation: CONSTELLATION, scales: [{ what: "damage", by: "wis", add: 1, per: 3 }] },
  new_moon: { cost: 2, reach: "spell", range: 0, shape: "self", cooldown: 5, newMoon: true, scales: [{ what: "damage", by: "wis", add: 1, per: 3 }, { what: "damage", by: "int_stat", add: 1, per: 6 }] },
  chart_a_course: { cost: 1, reach: "spell", range: CHART.range, shape: "blast", radius: 0, cooldown: 3, chart: CHART },
  north_star: mend(6, { cooldown: 4, guide: GUIDING_LIGHT.rounds, northStar: NORTH_STAR, starlitTick: EFFECT_TICK.burning, scales: [{ what: "damage", by: "wis", add: 1, per: 3 }, ...dotScales("starlitTick", "burning", "wis", "int_stat")] }),
  // Warden
  // Warden class abilities
  sturdy_blow: melee({ ward: STURDY, scales: [...standardScaling("str"), { what: "ward.shield", by: "vit", add: 1, per: 8 }] }),
  stand_strong: { ...guard(), standStrong: STAND_STRONG, cooldown: 1, scales: [{ what: "standStrong.shield", by: "vit", add: 1, per: 4 }] },
  disarming_chop: melee({ scales: [...standardScaling("str"), { what: "save_dc", by: "str", add: 1, per: 10 }, { what: "save_dc", by: "vit", add: 1, per: 10 }] }),
  raise_guard: {
    ...guard(),
    cooldown: 2,
    shield: AGAINST_WAVES,
    scales: [{ what: "shield.shield", by: "vit", add: 1, per: 8 }, { what: "shield.waterPct", by: "str", add: 1, per: 10 }, { what: "shield.waterPct", by: "vit", add: 1, per: 5 }],
  },
  goading_strike: melee({ goad: TAUNT.rounds, scales: [...standardScaling("str"), { what: "save_dc", by: "str", add: 1, per: 10 }, { what: "save_dc", by: "vit", add: 1, per: 10 }] }),
  throw_pike: shot(4, { pull: 2, cooldown: 3, scales: standardScaling("str") }),
  against_the_waves: { ...guard(), cooldown: 3, shield: ENDURE, scales: [{ what: "shield.shield", by: "vit", add: 1, per: 4 }] },
  overwhelm: melee({ cost: 1, cooldown: 3, overwhelm: OVERWHELM, scales: [{ what: "to_hit", by: "str", add: 1, per: 5 }] }),
  fortify: spell(5, { shape: "blast", radius: 0, cooldown: 4, weather: "wall", fortify: FORTIFY }),
  bulwark_strike: melee({ cooldown: 3, bulwark: BULWARK, scales: [...standardScaling("str"), { what: "bulwark.shield", by: "vit", add: 1, per: 8 }] }),
  taunt: { ...guard(), cost: 2, cooldown: 4, taunt: TAUNT },
  // Warlock
  hex: spell(6, { scales: [...standardScaling("int_stat"), { what: "save_dc", by: "int_stat", add: 1, per: 10 }, { what: "save_dc", by: "dex", add: 1, per: 10 }] }),
  soul_drain: spell(5, { cooldown: 3, drainPct: 40, scales: [...standardScaling("int_stat"), { what: "drainPct", by: "dex", add: 1, per: 4 }, { what: "drainPct", by: "int_stat", add: 1, per: 8 }] }),
  sink: spell(6, { drowns: 1, scales: [...standardScaling("int_stat"), { what: "save_dc", by: "dex", add: 1, per: 10 }, { what: "save_dc", by: "int_stat", add: 1, per: 10 }] }),
  vile_splash: spell(5, { surface: { kind: "poison", rounds: 3 }, scales: standardScaling("int_stat") }),
  drink_deeply: { ...guard(), cooldown: 3, sicken: 2, scales: [{ what: "heal", by: "dex", add: 1, per: 2 }, { what: "heal", by: "int_stat", add: 1, per: 4 }] },
  pull_of_the_deep: spell(5, { shape: "blast", cluster: 3, foesOnly: true, cooldown: 3, drowns: 1, scales: [{ what: "damage", by: "int_stat", add: 1, per: 3 }, { what: "save_dc", by: "dex", add: 1, per: 10 }, { what: "save_dc", by: "int_stat", add: 1, per: 10 }] }),
  // Warlock class abilities
  curse_of_drowning: spell(5, { cost: 1, cooldown: 4, sure: true, curse: DROWNING_CURSE, scales: [{ what: "damage", by: "int_stat", add: 1, per: 3 }] }),
  summon_sunken_sailors: {
    cost: 3,
    reach: "spell",
    range: 3,
    shape: "self",
    cooldown: 5,
    summon: "sunken_sailors",
    // The Warlock's Intelligence (and the gunner their Dexterity too): their blows grow with it, their HP and Defence too.
    calls: {
      drowned_cutlass: { passes: ["int_stat"], grows: [{ what: "hp", by: "int_stat", add: 1 }, { what: "defence", by: "int_stat", add: 1, per: 5 }] },
      drowned_gunner: { passes: ["int_stat", "dex"], grows: [{ what: "hp", by: "int_stat", add: 1, per: 2 }, { what: "defence", by: "int_stat", add: 1, per: 5 }] },
    },
  },
  red_sky_at_morning: spell(5, { shape: "blast", radius: 2, cooldown: 6, redSky: RED_SKY }),
  unholy_waters: spell(5, {
    cost: 1,
    shape: "blast",
    radius: 1,
    cooldown: 3,
    unholy: UNHOLY_WATERS,
    // Its fire grows with the Warlock: the water it lays is as water always is.
    ground: {},
    groundKinds: ["fire"],
    scales: [
      { what: "ground.damage", by: "int_stat", add: 1, per: 4 },
      { what: "ground.damage", by: "dex", add: 1, per: 6 },
      ...dotScales("ground.tick", "burning", "int_stat", "dex"),
    ],
  }),
  the_black_spot: spell(5, { cooldown: 5, sure: true, blackSpot: BLACK_SPOT }),
  // The sunken sailors' own
  sailor_pistol: shot(4, { scales: [{ what: "damage", by: "int_stat", add: 1, per: 4 }, { what: "damage", by: "dex", add: 1, per: 4 }, { what: "to_hit", by: "int_stat", add: 1, per: 5 }] }),
  sailor_scimitar: melee({ scales: [{ what: "damage", by: "int_stat", add: 1, per: 4 }, { what: "to_hit", by: "int_stat", add: 1, per: 5 }] }),
};

export const tacticOf = (ability: string): Tactic => TACTICS[ability] ?? TACTICS.punch;

/**
 * An ability's damage dice before anything of the user's grows them: a little under its number, or what its tactic sets
 * outright. What a hero rolls is these grown by their stat, level and weapon (abilityscale.ts damageDice).
 */
export const abilityDice = (def: AbilityDef): Dice => TACTICS[def.id]?.dice ?? diceFor(Math.max(2, (def.damage ?? 0) - 2));
export const healDice = (def: AbilityDef): Dice => diceFor(Math.max(2, (def.heal ?? 0) - 1));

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
export const AURAS = {
  range: 2,
  beaconLight: 2,
  beaconHit: 2,
  heal: { n: 1, d: 4, plus: 1 } satisfies Dice,
};


/** The stat that shrugs off each condition. */
export const SAVE_STAT: Record<Condition, StatKey> = {
  bleeding: "vit",
  burning: "agi",
  stunned: "vit",
  guarded: "vit",
  taunting: "vit",
  slowed: "str",
  hasted: "agi",
  fumbling: "int_stat",
  exposed: "agi",
  sundered: "str",
  memento_mori: "int_stat",
  reeling: "vit",
  weakened: "vit",
  poisoned: "vit",
  prone: "agi",
  wet: "agi",
  beacon: "vit",
  mending: "vit",
  bolstered: "vit",
  invisible: "agi",
  contraband: "agi",
  regenerating: "vit",
  rejuvenating: "vit",
  rallied: "int_stat",
  coral_armor: "vit",
  lively_shanty: "int_stat",
  dour_shanty: "int_stat",
  windgod_shanty: "int_stat",
  inspired: "int_stat",
  guiding_light: "int_stat",
  north_star: "int_stat",
  charted: "int_stat",
  taunted: "int_stat",
  drowning: "vit",
  drowning_curse: "vit",
  black_spot: "int_stat",
  red_sky: "int_stat",
  tailwind: "agi",
  lucky: "dex",
  frenzied: "int_stat",
  slowing_field: "vit",
  blizzard_aura: "vit",
  fettered: "str",
  heartwood: "str",
  coral_ward: "vit",
};

const info = (kind: EffectKind, blurb: string) => ({ name: EFFECT_INFO[kind].name, color: EFFECT_INFO[kind].color, blurb });

/** Every condition as it works on the tiles. Names and colours are the old ones where there was one. */
export const CONDITION_INFO: Record<Condition, { name: string; blurb: string; color: string }> = {
  bleeding: info("bleeding", `Loses HP for each stack at the start of each of its turns: ${EFFECT_TICK.bleeding}, or more from a stronger source. Lasts ${STACK_TURNS.bleeding} turns; a new stack starts them all over. Any healing closes its worst stack.`),
  burning: info("burning", `Loses HP for each stack at the start of each of its turns: ${EFFECT_TICK.burning}, or more from a stronger source. Each stack burns out ${STACK_TURNS.burning} turns after it caught. Water puts it all out.`),
  stunned: info("stunned", "Loses its next turn, and cannot strike at anyone passing it until then. Attacks against it have advantage."),
  guarded: info("guarded", "Takes half damage until its next turn."),
  taunting: info("taunting", "Draws the enemy: they would far sooner attack it than anyone else, until its next turn."),
  slowed: info("slowed", "Half movement for each AP."),
  hasted: info("hasted", "Double movement for each AP."),
  // Its stacks are the rolls to hit left to fumble: they do not run down with the turns, only with the rolls.
  fumbling: info("fumbling", "Each of its next rolls to hit, one for each stack, is made with disadvantage. Gone when the fight ends."),
  exposed: info("exposed", "Attacks against it have advantage."),
  poisoned: { name: "Poisoned", blurb: "Its attacks are rolled with disadvantage.", color: "#a3e635" },
  prone: info("prone", "Flat on the ground: getting up takes 1 AP of its next turn, and it cannot strike at anyone passing it until then. Melee attacks against it have advantage, ranged attacks disadvantage."),
  sundered: info("sundered", `Its armor is dented: ${SUNDERED_DEFENCE} less Defence.`),
  memento_mori: info("memento_mori", "Each time it takes damage it starts Fumbling, unless it is Fumbling already."),
  reeling: info("reeling", `Shaken by a heavy blow: as much less AP on each of its turns while it lasts as its number says (${REELING_AP} unless said).`),
  weakened: info("weakened", `Hexed: as much less on every save while it lasts as its number says (${WEAKENED_SAVES} unless said).`),
  fettered: { name: "Fettered", blurb: "Chained to a spot: it cannot go more than a hex from it by its own doing.", color: "#8fa8c8" },
  wet: { name: "Wet", blurb: "Soaked through: lightning hits it harder, and it cannot catch fire.", color: "#7dd3fc" },
  beacon: { name: "Beacon", blurb: `Gives light, and it and allies within 2 hexes get +${AURAS.beaconHit} to hit.`, color: "#fff7d6" },
  mending: { name: "Healing Aura", blurb: "At the start of each of its turns, it and every ally within 2 hexes heal a little.", color: "#5dffa0" },
  bolstered: { name: "Bolstered", blurb: "A shield takes the damage of blows before its HP does, until it is spent or the fight ends.", color: "#9ec9ff" },
  invisible: { name: "Unseen", blurb: "Enemies cannot see it to attack it. Its next roll to hit has advantage, and using any ability (or throwing, or shoving) gives it away.", color: "#b8c4d6" },
  contraband: { name: "Contraband", blurb: "Smuggled fire bombs in the pack, to throw before they are found out.", color: "#ff8a3a" },
  regenerating: { name: "Regenerating", blurb: "Heals at the start of each of its turns, more when it stands in water.", color: "#5eead4" },
  rejuvenating: { name: "Rejuvenating", blurb: "Heals again at the start of its next turn.", color: "#8be38f" },
  rallied: { name: "Rallied", blurb: `${RALLY.pct}% more damage on its next attack.`, color: "#facc15" },
  coral_armor: { name: "Coral Armor", blurb: `+${CORAL_ARMOR.defence} Defence, and whoever lands a blow on it up close is cut.`, color: "#ff8f7a" },
  lively_shanty: { name: "Lively Shanty", blurb: `Singing: allies within reach get +${SHANTY.lively.hit} to hit and a little more damage. Each who joins widens it a hex and adds +${SHANTY.lively.surge} to hit until the Bard's next turn.`, color: "#ffb020" },
  dour_shanty: { name: "Dour Shanty", blurb: `Singing: allies within reach get +${SHANTY.dour.defence} Defence. Each who joins widens it a hex and adds +${SHANTY.dour.perJoin} Defence until the Bard's next turn.`, color: "#6f8fff" },
  windgod_shanty: { name: "Wind-god's Shanty", blurb: `Singing: allies within reach move ${SHANTY.windgod.move} further for each AP of movement and cannot be Slowed. Each who joins widens it a hex and adds ${SHANTY.windgod.perJoin} more for each AP until the Bard's next turn.`, color: "#3fe0c5" },
  // Its stacks are the inspired rolls left: they do not run down with the turns, only with the rolls.
  inspired: { name: "Inspired", blurb: "Each of its next rolls to hit, one for each stack, has advantage. Gone when the fight ends.", color: "#ffe08a" },
  // Its stacks are the lucky rolls left: they do not run down with the turns, only with the rolls.
  lucky: { name: "Lucky", blurb: "A coin in the town well: each of its next rolls to hit, one for each coin, has advantage.", color: "#f6d365" },
  slowing_field: { name: "Slowing Field", blurb: "Every foe within 2 hexes of it is Slowed: as their turn starts in it, or as they step into it.", color: "#7fe3ff" },
  blizzard_aura: { name: "Blizzard Aura", blurb: "A blizzard whirls round it: every foe beside it is cut by the ice as their turn starts there or the first time in a turn they step in, and must save or be Reeling.", color: "#e4f4ff" },
  // Its stacks are the attacks it has left: they do not run down with the turns, only with the attacks (engine.ts SPURS).
  frenzied: { name: "Frenzied", blurb: "Driven on by a howl: each of its next attacks, one for each stack, has advantage, and every one that draws blood leaves a stack of Bleeding.", color: "#e0322b" },
  guiding_light: { name: "Guiding Light", blurb: "Lit up by a star: every attack against it has advantage.", color: "#fff3a8" },
  north_star: { name: "North Star", blurb: "Every blow it lands sets the target Burning, one stack more if the blow would have set it Burning anyway.", color: "#ffd166" },
  taunted: { name: "Taunted", blurb: "Goaded: it attacks no one but the one who taunted it, and comes at them if it cannot reach them yet.", color: "#ff5a3c" },
  charted: { name: "Course Charted", blurb: `A mark on the map: it and its allies move ${CHART.speed} further each turn, on steps that bring them nearer the mark.`, color: "#ff4d4d" },
  drowning: { name: "Drowning", blurb: `Loses ${DROWNING.tickPct}% of its max HP a stack at the start of each of its turns, then must hold its breath (harder for every stack) or lose ${ACTION_AP} AP. A new stack keeps them all going ${DROWNING.rounds} more turns.`, color: "#2fa4c9" },
  drowning_curse: { name: "Curse of Drowning", blurb: "Takes a stack of Drowning each time it starts or ends a turn standing in water.", color: "#1f7fa0" },
  black_spot: { name: "The Black Spot", blurb: "Its attacks are rolled with disadvantage, and it takes a stack of Drowning at the end of each of its turns. If it falls with the Spot still on it, the Spot passes to the nearest of its side.", color: "#7a6a8f" },
  tailwind: { name: "Tailwind", blurb: "The wind at its back: more movement for each AP on its next turn.", color: "#bfe8ff" },
  red_sky: { name: "Red Sky at Morning", blurb: "A bad omen: its attacks are rolled with disadvantage.", color: "#e2483d" },
  // Its stack is the attack it is kept for: it does not run down with the turns, only with the attack (engine.ts SPURS).
  heartwood: { name: "Heartwood", blurb: "Its next attack does more damage. Kept until it attacks or the fight ends.", color: "#c99a5b" },
  coral_ward: { name: "Coral Ward", blurb: "+1 Defence and +1 to saves, until the turn of the one who healed it comes round.", color: "#ff9e8a" },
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
  heartwood: (c) => `Its next attack does ${diceText(diceFor(c.carried?.damage ?? 1))} more damage. Kept until it attacks or the fight ends.`,
  bleeding: (c) => `${dotText(c)}, for ${plural(c.rounds, "more turn")}. A new stack starts them all over. Any healing closes the worst one.`,
  burning: (c) => {
    const turns = dotStacks(c).map((s) => s.rounds).sort((a, b) => b - a);
    const n = turns.length;
    const left = n === 1 ? `It burns out in ${plural(turns[0], "turn")}` : `Each stack burns out on its own: in ${turns.join(", ")} turns`;
    return `${dotText(c)}. ${left}. Water puts it all out.`;
  },
  reeling: (c) => `Shaken by a heavy blow: ${c.amount ?? REELING_AP} AP less to spend on ${c.rounds > 1 ? `each of its next ${c.rounds} turns` : "its next turn"}.`,
  weakened: (c) => `Hexed: ${c.amount ?? WEAKENED_SAVES} less on every save, for ${plural(c.rounds, "more turn")}.`,
  fettered: (c) => `Chained to a spot: it cannot go more than ${plural(c.amount ?? 1, "hex", "hexes")} from it by its own doing, for ${plural(c.rounds, "more turn")}.`,
  fumbling: (c) => `${nextOf(c.amount ?? c.rounds, "roll to hit is", "rolls to hit is")} made with disadvantage. Gone when the fight ends.`.replace(/^./, (x) => x.toUpperCase()),
  inspired: (c) => `${nextOf(c.amount ?? c.rounds, "roll to hit has", "rolls to hit has")} advantage. Gone when the fight ends.`.replace(/^./, (x) => x.toUpperCase()),
  lucky: (c) => `A coin in the town well: ${nextOf(c.amount ?? c.rounds, "roll to hit has", "rolls to hit, one for each coin, has")} advantage.`,
  mending: (c) => `At the start of each of its turns, it and every ally within ${plural(AURAS.range, "hex", "hexes")} heal ${diceText({ ...AURAS.heal, plus: AURAS.heal.plus + (c.amount ?? 0) })}.`,
  frenzied: (c) => `Driven on by a howl: ${nextOf(c.amount ?? c.rounds, "attack has", "attacks has")} advantage, and every one that draws blood leaves a stack of Bleeding.`,
  drowning: (c) => {
    const n = c.amount ?? 1;
    return `Loses ${DROWNING.tickPct * n}% of its max HP at the start of each of its turns (${DROWNING.tickPct}% for each of its ${plural(n, "stack")}), then must hold its breath (a save of ${DROWNING.dc + DROWNING.perStack * n} or better) or lose ${ACTION_AP} AP. A new stack keeps them all going ${DROWNING.rounds} more turns.`;
  },
  tailwind: (c) => `The wind at its back: ${c.amount ?? 1} more movement for each AP on its next turn.`,
  slowing_field: (c) => `Every foe within ${plural(c.amount ?? 2, "hex", "hexes")} of it is Slowed: as their turn starts in it, or as they step into it.`,
  blizzard_aura: (c) => `A blizzard whirls round it: every foe within ${plural(c.amount ?? 1, "hex", "hexes")} of it is cut by the ice as their turn starts there or the first time in a turn they step in, and must save or be Reeling.`,
  rallied: (c) => `${c.amount ?? RALLY.pct}% more damage on its next attack.`,
  coral_armor: (c) => `+${c.carried?.defence ?? CORAL_ARMOR.defence} Defence, and whoever lands a blow on it up close is cut for ${diceText({ ...CORAL_ARMOR.thorns, plus: CORAL_ARMOR.thorns.plus + (c.carried?.cut ?? 0) })}.`,
  contraband: (c) => `${plural(c.amount ?? 1, "smuggled fire bomb")} in the pack, to throw before they are found out.`,
  taunted: (_c, by) => `Goaded${by ? ` by ${by}` : ""}: it attacks no one but ${by ?? "the one who taunted it"}, and comes at them if it cannot reach them yet.`,
  black_spot: (_c, by) => `${CONDITION_INFO.black_spot.blurb}${by ? ` Laid by ${by}.` : ""}`,
  drowning_curse: (_c, by) => `${CONDITION_INFO.drowning_curse.blurb}${by ? ` Laid by ${by}.` : ""}`,
  lively_shanty: (c) => `Singing, to every ally within ${plural(SHANTY.radius + (c.joined?.length ?? 0), "hex", "hexes")}: +${SHANTY.lively.hit + (c.carried?.hit ?? 0) + (c.surge ?? 0) * SHANTY.lively.surge} to hit and a little more damage. Each who joins widens it a hex and adds +${SHANTY.lively.surge} to hit until the Bard's next turn.`,
  dour_shanty: (c) => `Singing, to every ally within ${plural(SHANTY.radius + (c.joined?.length ?? 0), "hex", "hexes")}: +${SHANTY.dour.defence + (c.carried?.defence ?? 0) + (c.surge ?? 0) * SHANTY.dour.perJoin} Defence. Each who joins widens it a hex and adds +${SHANTY.dour.perJoin} Defence until the Bard's next turn.`,
  windgod_shanty: (c) => `Singing, to every ally within ${plural(SHANTY.radius + (c.joined?.length ?? 0), "hex", "hexes")}: ${SHANTY.windgod.move + (c.surge ?? 0) * SHANTY.windgod.perJoin} more movement for each AP, and none of them can be Slowed. Each who joins widens it a hex and adds ${SHANTY.windgod.perJoin} more until the Bard's next turn.`,
};

/** What a condition on a unit does, in full, with its own numbers (CONDITION_DETAIL), or what CONDITION_INFO says of its kind. */
export const conditionText = (c: UnitCondition, nameOf?: (id: string) => string | undefined): string =>
  CONDITION_DETAIL[c.kind]?.(c, c.by ? nameOf?.(c.by) : undefined) ?? CONDITION_INFO[c.kind].blurb;

// ---------- common actions ----------

export const COMMON_ACTIONS: Record<CommonAction, { name: string; cost: number; blurb: string }> = {
  disengage: { name: "Disengage", cost: 2, blurb: "Moving away from enemies draws no opportunity attacks this turn. Once a fight." },
  help: { name: "Help", cost: 2, blurb: "Get a fallen ally beside you back on their feet with 1 HP." },
  shove: { name: "Shove", cost: 1, blurb: "An attack that does no harm: on a hit, push an enemy beside you one hex away (further with gear that adds to Shove distance): into fire, out of reach, off a height (they fall: a d4 for each level past the first, and land flat), or into deep water, lava or off the edge of the land, where they are lost. Toward a drop or a pit they roll to catch the edge. Into a wall or someone in the way, they are knocked down for a d4, 1 more for every 5 of your Strength." },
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
/** How many levels a jump can go up, and how many it can come down before it is a fall (a d4 a level past that, and landing flat). */
export const JUMP_UP = 2;
export const JUMP_DOWN = 2;
/** What a healing potion heals: all of it when drunk or at the heart of where it lands, half of it on the hexes around. */
/** A healing potion: the share of each one's own max HP it heals, as a percentage (ThrowableDef `healPct`). */
export const POTION_PCT = 25;

// ---------- throwables ----------

export interface ThrowableDef {
  name: string;
  /** What its hits are made of, if more than a blow (content.ts Element). */
  element?: Element;
  blurb: string;
  /** How far from where it lands it reaches. */
  radius: number;
  surface?: { kind: SurfaceKind; rounds: number };
  /** Damage to everyone caught in it; an Agility save halves it. */
  damage?: Dice;
  /** Healing to everyone caught in it: in full on the hex it lands on, and half of that on the hexes around. */
  heal?: Dice;
  /**
   * Healing as a share of each one's own max HP, a percentage (rounded down, never less than 1): the drinker's, or each
   * caught in it's, wherever they stand in it. It grows with nobody.
   */
  healPct?: number;
  /** Can be drunk instead of thrown, for 1 AP: its healing, in full, for the drinker alone. */
  drink?: boolean;
  /** Left on everyone caught in it who fails the Agility save. */
  condition?: { kind: Condition; rounds: number };
  /** A torch: lit and held in the off hand instead of drunk, and thrown it lies burning where it lands (light.ts). */
  light?: boolean;
  /** What the save against it starts at, before its `scales` grow it (THROW_SAVE unless said: an acid flask's 10). */
  save?: number;
  /** What the ground it leaves is grown by, before `scales` grow it (Tactic `ground`). */
  ground?: GroundPower;
  /**
   * How it grows with whoever throws it, as an ability does (abilityscale.ts): "damage" its blast's dice, "save_dc" the
   * save against it (THROW_SAVE), "heal" a potion's, and "ground.damage", "ground.tick", "ground.dc" the ground it
   * leaves (throwableFor).
   */
  scales?: readonly AbilityScale[];
}

export const THROWABLES: Record<Throwable, ThrowableDef> = {
  healing: { name: "Healing potion", blurb: `Drink it, or throw it: it heals ${POTION_PCT}% of the max HP of whoever drinks it, or of everyone on the hexes it splashes, each their own.`, radius: 1, healPct: POTION_PCT, drink: true },
  poison: {
    name: "Poison flask",
    blurb: "Toadstool venom: leaves a pool of poison for 4 rounds that hurts and Poisons whoever stands in it, more for every 10 of your Dexterity. Fire sets it off.",
    radius: 1,
    surface: { kind: "poison", rounds: 4 },
    ground: {},
    scales: [{ what: "ground.damage", by: "dex", add: 1, per: 10 }],
  },
  fire: {
    name: "Fire bomb",
    element: "fire",
    blurb: "Bursts into flame: damage to everyone near, and fire left burning for 2 rounds.",
    radius: 1,
    damage: { n: 1, d: 6, plus: 0 },
    surface: { kind: "fire", rounds: 2 },
    save: 10,
    scales: [
      { what: "damage", by: "dex", add: 1, per: 20 },
      { what: "damage", by: "agi", add: 1, per: 20 },
      { what: "save_dc", by: "agi", add: 1, per: 10 },
      { what: "save_dc", by: "dex", add: 1, per: 10 },
      ...dotScales("ground.tick", "burning", "int_stat", "agi"),
      { what: "ground.damage", by: "dex", add: 1, per: 16 },
      { what: "ground.damage", by: "agi", add: 1, per: 16 },
    ],
  },
  oil: { name: "Oil flask", blurb: "Slick ground that slows whoever crosses it, and goes up at a spark.", radius: 1, surface: { kind: "oil", rounds: 4 } },
  water: { name: "Water skin", blurb: "Douses fire and leaves the ground wet for 3 rounds.", radius: 1, surface: { kind: "water", rounds: 3 } },
  acid: { name: "Acid flask", blurb: "Slime acid that burns on contact and is gone: a little damage to everyone near, and leaves them Exposed for 2 rounds unless they dodge it, both harder for every 5 of your Agility. No pool is left behind.", radius: 1, damage: { n: 1, d: 6, plus: 0 }, condition: { kind: "exposed", rounds: 2 }, save: 10, scales: [{ what: "damage", by: "agi", add: 1, per: 5 }, { what: "save_dc", by: "agi", add: 1, per: 5 }] },
  slime: { name: "Slime flask", blurb: "Leaves a sticky slick for 3 rounds: it costs a step more to cross and slows whoever walks into it.", radius: 1, surface: { kind: "slime", rounds: 3 } },
  torch: { name: "Torch", blurb: "Light it to hold in your off hand (1 AP) and see in the dark, with your shield set aside. Thrown, it lies burning where it lands, and sets oil alight.", radius: 0, light: true },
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

/** How far a hero can throw: 5 hexes, and their Strength's statBonus further (`strBonus`), never under 3; then what their gear adds (`extra`, the throw_range extra). */
export const throwRange = (strBonus: number, extra = 0): number => Math.max(3, 5 + strBonus) + extra;
/** How far anyone can jump, in hexes, whatever their Strength (further in Springheel Boots: jumpRange). */
export const JUMP_RANGE = 2;
/** How far this unit can jump: Springheel Boots add their reach. */
export const jumpRange = (unit: Pick<Unit, "traits">): number => JUMP_RANGE + (unit.traits?.long_jump ?? 0);
/** How far this unit can blink in place of a jump (Phase Treads), or 0. */
export const blinkRange = (unit: Pick<Unit, "traits">): number => unit.traits?.blink ?? 0;

/**
 * The AP a common action costs this unit: as commonCost, but a Jump is 1 AP less in Springheel Boots, and a blink
 * (`blink`: a Jump made as one in Phase Treads, isBlink) is BLINK_AP.
 */
export function commonCostFor(unit: Pick<Unit, "kind" | "traits">, what: CommonAction, blink = false): number {
  if (what !== "jump") return commonCost(what);
  if (blink) return BLINK_AP;
  return COMMON_ACTIONS.jump.cost - (unit.traits?.long_jump ? 1 : 0);
}

// ---------- enemies ----------

/** What an enemy's ability does besides its damage, when it lands. */
export type EnemyAttackKit = Omit<EnemyAbilityDef, "id" | "name" | "damage" | "potency" | "weight" | "cost" | "cooldown" | "behaviour" | "heal" | "aftershock" | "scales" | "shape" | "range" | "hull"> & {
  /** What it heals each of its side it lands on (EnemyAbilityDef `heal`), grown with tier. */
  heal?: Dice;
  /** What it takes off the hull of the ship it is beside (EnemyAbilityDef `hull`), grown with tier. */
  hull?: Dice;
  /** Its second shaking (EnemyAbilityDef `aftershock`), its damage grown with tier as the first's is. */
  aftershock?: { dice: Dice; saveOr?: Inflict };
};

/** The share of a blow that splashes onto each other hero beside its target (EnemyAbilityDef `splash`). */
export const SPLASH_SHARE = 0.5;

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
}

export const DEFAULT_MIND: Mind = { spacing: 0, height: 0, caution: 1, clear: 0 };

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
  // Its Slam, like anything that strikes the whole crew, is a burst around it.
  ogre: {},
  // It rakes and chomps up close, and will throw a rock at whoever keeps away. (Its wounds closing is in zone.ts, at the start of its turn.)
  troll: {},
  cultist: { mind: SHOOTER },
  brute: {},
  archer: { mind: SHOOTER },
  alpha: { pack: true },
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
  broodmother: {},
  // A Broodmother's young: they keep off the hexes round her, so she has room to call more.
  spiderling: { pack: true, mind: { clear: CLEAR_OF_CALLER } },
  frost_wolf: { pack: true },
  ember_hound: { pack: true },
  snow_bear: {},
  wraith: { mind: SHOOTER },
  witch: { mind: SHOOTER },
};

const minds = new Map<string, Mind>();
/** How an enemy of this kind likes to fight (worked out once a kind: it is asked of every hex an enemy looks at). */
export function mindOf(kind: string): Mind {
  let mind = minds.get(kind);
  if (!mind) minds.set(kind, (mind = Object.freeze({ ...DEFAULT_MIND, ...ENEMY_KIT[kind]?.mind })));
  return mind;
}

/** How far an attack on every hero reaches out from the enemy making it, unless it says (EnemyAbilityDef `range`). */
export const ENEMY_BURST = 2;

export interface EnemyStrike {
  /** The ability's id (enemyabilities.ts). */
  id: string;
  name: string;
  /** 1 for a blow; more needs a clear line. An attack on every hero is a burst around the enemy, reaching this far. */
  range: number;
  burst: boolean;
  dice: Dice;
  /** It does no harm when it lands (a shove): only what it does besides. */
  harmless: boolean;
  /** Its potency at this tier, with edge: added to its roll to hit, and the DC of saves against it is 8 + this. */
  potency: number;
  saveOr?: EnemyAbilityDef["saveOr"];
  weight: number;
  /** Which behaviour weighs it up (behaviours.ts BEHAVIOURS). */
  behaviour: BehaviourId;
  /** Action Points it takes, and the turns it is not ready for after. */
  cost: number;
  cooldown: number;
  /** The ability as written (enemyabilities.ts), for whatever of it the numbers here do not carry. */
  def: EnemyAbilityDef;
  kit: EnemyAttackKit;
}

/**
 * How far an enemy's fancy sways what it does: each time it picks an attack, what each ability on each target is worth
 * to it is taken up or down by as much as this share, at random, so it does not do the same thing every time.
 */
export const ENEMY_WHIM = 0.35;

/** What every enemy adds to the damage and the to-hit of its abilities, and to the saves against what it does. */
export const ENEMY_EDGE = 0;

/**
 * How an enemy grows with its tier, past what its abilities do (rules.ts SCALE_RATES): a straight line, the same
 * amount added every tier past the first, to keep pace with heroes in gear of the same tier (gearstats.ts gearRating).
 * Set from what heroes in common gear of the tier were measured to gain a tier on 2026-12-01: about +3.5 damage a
 * blow (29% of their tier-1 blow), +2.1 to hit, +1.7 defence, and +2 on the saves they ask for.
 *
 * `hp`: a share of its tier-1 HP, added a tier (an EnemyDef's own `hpGrowth` in its place), so it takes about as
 * many blows at every tier. `defence`, `potency` and `save`: added outright a tier, rounded down. Potency is the roll
 * of its attacks and the DC of saves against them (enemyabilities.ts), so it keeps up with a hero's defence and saves.
 * `xp`: on a map the atlas made, a share more of its XP for every tier past the first (enemyXpShare).
 */
export const ENEMY_TIER_GROWTH = { hp: 0.3, defence: 2, potency: 1.75, save: 2, xp: 0.15 };

/** The lowest tier an enemy can be: a step below anything the atlas puts out (tier 1 at the Harbor's door), for weaker still. */
export const MIN_ENEMY_TIER = 0;

/** A tier as an enemy has it: a whole number, MIN_ENEMY_TIER at the least. */
export const enemyTierOf = (tier: number): number => Math.max(MIN_ENEMY_TIER, Math.floor(Number.isFinite(tier) ? tier : 1));

/** What a flat per-tier growth (ENEMY_TIER_GROWTH) adds at `tier`: nothing at tier 1, less than nothing below it. */
export const tierAdd = (perTier: number, tier: number): number => Math.floor(perTier * (enemyTierOf(tier) - 1));

/**
 * Enemy abilities (by id) as they work on the tiles, for an enemy of this tier. `more` is what
 * the map's modifiers add to every attack's damage and its potency (zone/mods.ts). An id the pool does not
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
export const enemyTick = (kind: StackingEffect, tier: number, rate: ScaleRate = DEFAULT_SCALE): number => Math.max(1, Math.round(scaled(EFFECT_TICK[kind], rate, tier)));

/** What an enemy's ability leaves, at this tier: as many stacks as it says, each taking more a turn (enemyTick). Anything but Bleeding and Burning is as written. */
function grownLeft(left: Inflict | undefined, rate: ScaleRate | undefined, tier: number): Inflict | undefined {
  if (!left || !isStacking(left.effect)) return left;
  const tick = enemyTick(left.effect, tier, rate);
  return tick === EFFECT_TICK[left.effect] ? left : (Object.freeze({ ...left, tick }) as Inflict);
}

function buildStrike(id: string, tier: number, more: number): EnemyStrike | undefined {
  const edge = ENEMY_EDGE + more;
  const a = ENEMY_ABILITIES[id];
  if (!a || a.aura) return undefined;
  const burst = a.shape === "burst";
  // What the ability says besides its numbers goes into its kit as written; the numbers that grow with tier are worked out here.
  const { id: _id, name: _name, damage: _damage, potency: _potency, weight: _weight, cost: _cost, cooldown: _cooldown, behaviour: _behaviour, heal: _heal, aftershock: _aftershock, scales: _scales, shape: _shape, range: _range, hull: _hull, ...rest } = a;
  const heal = a.heal ? Object.freeze(diceFor(scaled(a.heal, a.scales?.heal ?? DEFAULT_SCALE, tier))) : undefined;
  const hull = a.hull ? Object.freeze(diceFor(scaled(a.hull, a.scales?.damage ?? DEFAULT_SCALE, tier))) : undefined;
  const left = (what: Inflict | undefined) => grownLeft(what, a.scales?.tick, tier);
  const saveOr = left(a.saveOr);
  const aftershock = a.aftershock ? Object.freeze({ dice: Object.freeze(diceFor(scaled(a.aftershock.damage, a.scales?.damage ?? DEFAULT_SCALE, tier) + edge)), saveOr: left(a.aftershock.saveOr) }) : undefined;
  return Object.freeze({
    id,
    name: a.name,
    range: burst ? (a.range ?? ENEMY_BURST) : (a.range ?? 1),
    burst,
    dice: Object.freeze(diceFor(scaled(a.damage, a.scales?.damage ?? DEFAULT_SCALE, tier) + edge)),
    harmless: a.damage <= 0,
    potency: a.potency + tierAdd(ENEMY_TIER_GROWTH.potency, tier) + edge,
    saveOr,
    weight: a.weight,
    behaviour: (a.behaviour ?? (a.summon ? "summon" : burst ? "burst" : "strike")) as BehaviourId,
    cost: a.cost ?? ACTION_AP,
    cooldown: a.cooldown ?? 0,
    def: a,
    kit: Object.freeze({
      ...rest,
      ...(saveOr ? { saveOr } : {}),
      ...(a.onSave ? { onSave: left(a.onSave) } : {}),
      ...(heal ? { heal } : {}),
      ...(hull ? { hull } : {}),
      ...(aftershock ? { aftershock } : {}),
    }),
  });
}

/** The dice an enemy's retort (EnemyDef `retort`: a slime's Acid Armor) hurts with at this tier, with the map's `more` and the edge added, as an ability's damage is. */
export const retortDice = (retort: Retort, tier: number, more = 0): Dice => diceFor(scaled(retort.damage, retort.scale ?? DEFAULT_SCALE, tier) + ENEMY_EDGE + more);

/** What an enemy kind starts with, as abilityStrikes makes them. */
export const enemyStrikes = (kind: string, tier: number, more = 0): EnemyStrike[] => abilityStrikes(ENEMIES[kind]?.abilities ?? [], tier, more);

/** One of this enemy's own abilities as it works on this map, ready or not (a dev order uses it either way). */
export const unitStrike = (state: Pick<ZoneState, "options">, unit: Unit, id: string): EnemyStrike | undefined =>
  unit.abilities.includes(id) ? abilityStrikes([id], unitTier(unit), modsOf(state.options).edge)[0] : undefined;

/** Whether this unit has hold of the ship just now (Mast Grip, EnemyAbilityDef `grip`): it took hold this fight and has not let go. */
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
      return held && typeof gripping === "object" ? { ...s, range: gripping.range } : s;
    });
};

/** What a hero's attack has to roll to hit this kind at this tier: its entry's, grown with the tier (ENEMY_TIER_GROWTH). */
export const enemyDefence = (kind: string, tier: number): number => (ENEMIES[kind]?.defence ?? 7) + tierAdd(ENEMY_TIER_GROWTH.defence, tier);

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


/** What an enemy of this kind and tier adds to a saving throw, and to the DC of catching the edge when it shoves: its entry's, grown with the tier (ENEMY_TIER_GROWTH). */
export const enemySave = (kind: string, tier: number): number => (ENEMIES[kind]?.save ?? 0) + tierAdd(ENEMY_TIER_GROWTH.save, tier);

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
