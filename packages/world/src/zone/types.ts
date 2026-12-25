// A zone: one self-contained map a party walks freely and fights on. The
// fights are played on the tiles themselves: everyone has a hex, a reach
// or a range, and the ground can be set alight, poisoned or frozen.
//
// This file is the shape of it. The rules are in rules.ts (rolls), kit.ts
// (what each ability does on the tiles), surfaces.ts (the ground), ai.ts
// (the enemy's turn) and zone.ts (the reducer that ties them together).

import type { VoyageOptions, VoyageState } from "../voyage/voyage";
import type { Salvage, SeaThingId } from "../voyage/seathings";
import type { HexPos, Stats } from "@heylets/core";
import type { EffectKind, Element, Inflict } from "../content";
import type { RollRange } from "./rules";
import type { ItemDef } from "../gear/item";
import type { Outfit, WornPiece } from "../gear/outfit";
import type { PassiveId } from "../classpassives";
import type { Extras } from "../gear/extras";
import type { GearTrait, Traits } from "../gear/traits";
import type { ResourceKind, Resources } from "../hut";
import type { Clime, WorldMap } from "../map";
import type { FurnishingGrant } from "../drops";
import type { ZoneMod } from "./mods";
import type { Lean } from "./geometry";
import type { FightRecord, FightTally } from "./metrics";

export type Side = "hero" | "enemy";

/**
 * What can be on a unit: the old fights' effects, three the tiles bring, the auras a hero can carry (kit.ts AURAS),
 * what the Rogue's tricks leave: Unseen (Sneak), and something smuggled into the pack for a few turns (Contraband: Smuggled);
 * the Druid's: regeneration each turn (Aqueous Regeneration), and a shell of coral (Coral Armor);
 * the Bard's: a shanty sung (song.ts), Inspired (from joining one, or Lead by Example: the next roll to hit has advantage),
 * and Vigor (Go for it!, Imbue Vigor: AP more as each of its turns starts, `amount` of them, from its `parts`);
 * and the Sage's (stars.ts): Guiding Light on an enemy (whoever attacks it has advantage), North Star on an ally (their blows
 * set what they hit Burning), and a course charted (on the Sage: the mark their allies move faster toward);
 * and the Warden's: Taunted, on an enemy (it attacks no one but the Warden who taunted it);
 * and the Warlock's (drowning.ts), all on an enemy: Drowning (stacks, `amount`), the Curse of Drowning, the Black Spot and Red Sky at Morning.
 */
/** What an enemy's field round it is (a `field` effect): a condition on the one that carries it. */
export const FIELD_KINDS = ["slowing_field", "blizzard_aura", "lashing_tendrils"] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];

/** Something smuggled into the pack by Contraband: a condition of its own for each kind of thing a pack holds (kit.ts smuggledKind), its `amount` how many. */
export type Smuggled = `smuggled_${Throwable}`;

export type Condition = EffectKind | "poisoned" | "wet" | "beacon" | "healing_aura" | "might" | "mighty" | "bolstered" | "unseen" | Smuggled | "regenerating" | "rejuvenating" | "rallied" | "coral_armor" | ShantyKind | "inspired" | "guiding_light" | "north_star" | "charted" | "taunted" | "drowning" | "drowning_curse" | "black_spot" | "restless" | "lured" | "red_sky" | "tailwind" | "vigor" | "deflecting" | "motes" | "lucky" | "frenzied" | FieldKind | "fettered" | "heartwood" | "coral_ward" | "resolute" | "obscured" | "destined" | FormKind | OmenKind;

/** An omen read in the stars (Read the Stars): a condition that gives its bearer a flat bonus while it lasts (kit.ts CONDITION_BONUS). */
export type OmenKind = "omen_stride" | "omen_hit" | "omen_defence" | "omen_saves" | "omen_dc";

/** A form a unit can be changed into for a while (kit.ts FORMS): a condition on it, by the form's name. */
export type FormKind = "water_elemental";

/** The shanties a Bard sings (song.ts): a condition on the Bard, reaching everyone of theirs nearby. */
export type ShantyKind = "lively_shanty" | "dour_shanty" | "windgod_shanty" | "revitalizing_shanty";

/** One part of a condition given in parts (UnitCondition `parts`): its number, and the bearer's turns it has left. */
export interface ConditionPart {
  amount: number;
  rounds: number;
  /** Given during the bearer's own turn: the end of that turn does not count against it. */
  fresh?: boolean;
  /** Who gave it, for what reads that (ConditionRule `whileSeen`: Terrifying Visage). */
  by?: string;
}

export interface UnitCondition {
  kind: Condition;
  /** Turns of the bearer's own it has left. */
  rounds: number;
  /** Put on during the bearer's own turn: the end of that turn does not count against it. */
  fresh?: boolean;
  /** Bolstered: the points of shield left, spent before HP. Bleeding, Burning: its stacks (none said is one), each hurting for the full tick. Drowning: its stacks. Tailwind: the movement it adds. Vigor: the AP it adds (its parts' together). Slowing Field: how many hexes it reaches. Fettered: how far from its spot it may go. */
  amount?: number;
  /** Bleeding, Burning: each stack of it (`rounds` is the longest any has left, `amount` how many there are). */
  stacks?: DotStack[];
  /**
   * A condition given in parts, each with its own number and turns (Vigor: Go for it!'s 2 for a turn, Imbue Vigor's 1
   * for 3): `amount` is theirs added together and `rounds` the longest any has left (engine.ts addPart, countDown).
   */
  parts?: ConditionPart[];
  /** A course charted (Chart a Course): the hex marked. Fettered: the hex it is chained to. Lured: the hex it is drawn to. */
  at?: HexPos;
  /** Fettered: how the hold is drawn (a `tether` effect look; a chain when not said). Who holds them is `by`. */
  look?: "chain" | "coil";
  /** A shanty: the allies who have joined it (each once), each widening it a hex. */
  joined?: string[];
  /** A shanty: the creatures called into the fight who have joined it (each once): only they get the lift of joining. */
  joinedOwn?: string[];
  /** A shanty: how many have joined it since the Bard's turn last began (the extra each joining gives lasts that long). */
  surge?: number;
  /** Taunted: the unit that taunted it. The Curse of Drowning, the Black Spot, the Curse of Restlessness, Red Sky and any timed effect an ability inflicts (engine.ts inflict): who laid it. Fettered: who holds them. Lured: who lured it. */
  by?: string;
  /**
   * Numbers its maker grew, read by what it does in place of its kind's own (kit.ts): Coral Armor's `defence` and
   * `cut`, a shanty's `hit`, `damage` and `defence` (a Revitalizing Shanty's `heal` and `join`), the save DC (`dc`) of whoever laid a Drowning or the curse that lays it. Each one left out is as its kind always is.
   */
  carried?: Record<string, number>;
  /** Lasts until the start of this unit's next turn, whatever the bearer's own turns (a Coral Ward: its healer). */
  until?: string;
  /**
   * Kept on it by where it stands, not by turns (a weather's `keeps`: Smoke Bomb's Obscured and Blinded): it does not
   * count down, and goes the moment it is out (engine.ts syncAuras). One of the same kind it had already stays as it was.
   */
  kept?: true;
}

/** What a hero carries to use in a zone: thrown at a hex, and (a healing potion) drunk. */
export type Throwable = "healing" | "poison" | "fire" | "oil" | "water" | "acid" | "slime" | "torch";

export interface Unit {
  /** Holding fast to something on a ship (a Kraken's arm round her mast: Mast Grip): where, and the last round it holds. */
  grip?: { at: HexPos; until: number };
  /** A hero's player id; `e<n>` for an enemy; `s<n>` for a stand-in crewmate. */
  id: string;
  side: Side;
  name: string;
  /** Class id for heroes, enemy kind for enemies. Drives the figure. */
  kind: string;
  /** A hero's level. An enemy goes by its tier (`tier`) instead, and has 0 here. */
  level: number;
  /**
   * An enemy's tier, as gear has one (kit.ts ENEMY_TIER_GROWTH): what its HP, defence, saves and abilities grow with.
   * Tier 1 is its entry as written; tier 0, weaker still. Left out on a hero, and read as 1 on an enemy (kit.ts unitTier).
   */
  tier?: number;
  pos: HexPos;
  hp: number;
  maxHp: number;
  /**
   * The max HP a Vitality Drain has taken off `maxHp` just now (unitstate.ts syncDrainedHp), given back as it wears off.
   * None: none taken. Whatever sets `maxHp` afresh clears it.
   */
  hpDrained?: number;
  /** With gear, for heroes. Enemies have none: their numbers are derived from their kind (kit.ts). */
  stats?: Stats;
  /**
   * A Defence of its own, in place of its side's (a hero's base and gear, an enemy's kind): a creature a hero calls has
   * one (kit.ts SUMMONS). Left out for everyone else.
   */
  defence?: number;
  /** A hero's ability ids. Enemies attack with what their kind has. In a form (Water Elemental Form), the form's. */
  abilities: string[];
  /** In a form (kit.ts FORMS): its own abilities, put away until the form ends (forms.ts endForm). */
  formerAbilities?: string[];
  outfit?: Outfit;
  /** A hero's lantern helm, shown or hidden (HeroSheet.lantern): it lights the dark round them. */
  lantern?: boolean;
  /** A hero's weapon takes both hands (gear/weapons.ts isTwoHanded), so there is none free to hold a lit torch. */
  bothHands?: boolean;
  /** Traits from a hero's gear, each with its strength (HeroSheet.traits): read with traitOf. */
  traits?: Traits;
  /** What a hero's gear adds to besides their stats (HeroSheet.extras): read with extraOf. */
  extras?: Extras;
  /** What a hero holds passively: their gear's (a shield's less damage taken) and their class's (classpassives.ts). */
  passives?: PassiveId[];
  /** A hero: what they brought (ZoneHero.sheet), kept for the combat metrics and never sent to a client (zoneView). */
  sheet?: UnitSheet;
  conditions: UnitCondition[];
  down: boolean;
  /** Rounds until each ability can be used again. */
  cooldowns: Record<string, number>;
  /** Rounds left on a lit torch held in the off hand, with any shield set aside; none held when missing or 0. It burns only while a fight goes on. */
  torch?: number;
  /** Heroes: the items they carry (potions, flasks, bombs), and how many of each. */
  items: Partial<Record<Throwable, number>>;
  /** Enemies: the group they stand with, and the post they go back to. */
  group?: string;
  home?: HexPos;
  /** A stand-in crewmate: the player who plays its turns. */
  controller?: string;
  /**
   * One of several heroes a single player plays together (their account's party): the party's key, the same for
   * each of them. A party takes one share of the spoils between them, of half a portion a hero (loot.ts partyPortions).
   */
  party?: string;
  /** Enemies: its pockets have been picked (Pickpocket pays once an enemy). */
  picked?: boolean;
  /** Enemies: gone into a pit (deep water, lava, off the edge of the land): it is down for good, and leaves no body to search. */
  lost?: "water" | "lava" | "void";
  /**
   * Heroes: down, and gone into this pit. They still count as on the hex they went over the edge from, to be got up there
   * like anyone who has fallen, but there is no body on it to see. Gone as they get up (unitstate.ts getUp).
   */
  under?: "water" | "lava" | "void";
  /** Given a dev kit (DevOp "kit", the Maps tab): coming back to the map does not put the hero's own sheet back on. */
  devKit?: boolean;
  /**
   * A creature a hero has called into a fight (Summon Sea Turtle): on the hero's side, played by the hero's player
   * (`controller`) on the hero's initiative, and gone when it falls, when another is called in its place, or when the fight ends.
   */
  /** A creature called into the fight: who called it. */
  summon?: { by: string };
  /** What a step onto water costs it, as a share of any other (a sea turtle: half, so 1 AP takes it twice as far there). */
  waterStep?: number;
  /** Who of the other side has caught it in a harmful field this turn of its own (combat.ts fieldsCatch): once a turn each. */
  caughtBy?: string[];
  /**
   * A hero whose player is not on the map (their last connection to it closed): nothing draws them into a
   * fight, and no enemy blow meant for a fight lands on them. A fight they were already in goes on with them in it;
   * out of one they are taken off the map into `ZoneState.parked`. Set by the server; cleared when the player comes back.
   */
  away?: boolean;
}

/** What a spell can leave hanging over (or standing on) some hexes (weather.ts). A wall (Stone Wall) is one too: nobody passes it. */
/** A curse laid on one enemy by who laid it (drowning.ts layCurse): the Curse of Drowning, the Black Spot, the Curse of Restlessness. */
export type CurseKind = "drowning_curse" | "black_spot" | "restless";

export type WeatherKind = "rain" | "wind" | "coral" | "snow" | "hurricane" | "wall" | "quake" | "anemone" | "mine" | "siren" | "smoke" | "destiny" | "vines";

export interface Weather {
  kind: WeatherKind;
  hexes: HexPos[];
  /** Rounds of a fight it has left. */
  rounds: number;
  /** Made this round: the end of it does not count against it. */
  fresh?: boolean;
  /** Who made it, and their side: the side it helps. */
  by: string;
  side: Side;
  /** A weather that drifts (WeatherRule `drifts`: a Hurricane): the way it goes, one hex's step, straight away from where its maker stood as they made it. */
  heading?: HexPos;
  /**
   * An image that has a front (a siren): the point it faces, in hex coordinates (q and r may be fractions: the middle of
   * several hexes). Kept with the weather so the picture faces the same way for everyone and after a reload. None: it faces the default way.
   */
  toward?: HexPos;
  /** Rain, coral and snow: the turn (Encounter.turnNo, or -1 out of a fight) each unit was last healed or cut by it in. */
  touched: Record<string, number>;
  /** A weather one of its side claims (WeatherRule `claim`: Destiny): how far each of them was from it, in hexes, as it was made. */
  far?: Record<string, number>;
  /** A weather that heals (rain): what it heals with, as its maker grew it (abilityscale.ts grownRange). Its WEATHER heal when not set. */
  heal?: RollRange;
  /** A weather that hurts (coral): what it hurts with, as its maker grew it. Its WEATHER damage when not set. */
  damage?: RollRange;
  /** The ability that made it: what its harm is told as, and (a weather saved against) what a failed save leaves (its `saveOr`, `bySave`). */
  ability?: string;
  /** A weather saved against (WEATHER `save`: a Snowstorm, a Sea Anemone's sting): the DC of the save, its maker's as they made it. A save made takes a weak hit. */
  dc?: number;
  /**
   * A quake: the shaking still to come as its maker's next turn begins (weather.ts quakeAtTurn), as the ability that
   * made it (its name, for the log) rolls it, the DC of the save against it, and where its maker stood (its
   * anchor) as it cracked the ground: the middle of it, where the heave is drawn from.
   */
  shock?: { name: string; ability: string; dice: RollRange; dc: number; saveOr?: Inflict; from: HexPos };
}

export type SurfaceKind = "poison" | "fire" | "oil" | "water" | "ice" | "slime" | "web";

/**
 * What laid stacks of a condition when it is not whoever is acting: the ground on a hex (burning ground's Burning), or
 * a condition on the bearer (the Curse of Drowning's and the Black Spot's Drowning). Whoever laid that is their maker.
 */
/** What a hero brought into a map, as the combat metrics keep it: stats without gear, every piece worn, the pub meal eaten today. */
export interface UnitSheet {
  base: Stats;
  worn: WornPiece[];
  fed?: string;
}

/** One stack of Bleeding or Burning, as whoever laid it made it (engine.ts addStacks). */
export interface DotStack {
  /** Which it is of its bearer's stacks of that kind: how the combat metrics know whose it is. */
  id: number;
  rounds: number;
  fresh?: boolean;
  /** What it takes off its bearer a turn: set as it is laid, by how strong its maker is. */
  tick: number;
  /** The ground laid it: a unit has only so many of these at once. */
  ground?: boolean;
}

export type StackSource = { ground: HexPos } | { condition: Condition };

export interface GroundSurface {
  kind: SurfaceKind;
  /** Rounds of a fight it has left. Out of a fight it stays as it is. */
  rounds: number;
  /** Who laid it, for the log. */
  by: string | null;
  /** It does not wear off: the ground a map's modifier put there (zone/mods.ts). Whatever replaces it (water on fire) wears off as usual. */
  lasting?: boolean;
  /** What its maker grew it by, over what ground of its kind does (surfaces.ts GROUND). None: as its kind always is. */
  power?: GroundPower;
}

/**
 * What a hex of ground is grown by, from whoever laid it (an ability's Tactic `ground`, a thrown flask's `ground`):
 * `damage` more to its hurt, `tick` more a turn from each stack of Burning it leaves (rounded as it is laid), `dc` more to the save it asks (ice). Each 0 unless said.
 */
export interface GroundPower {
  damage?: number;
  tick?: number;
  dc?: number;
}

/**
 * What a unit has left to spend on its turn. A turn is Action Points (AP), spent on anything in any order: abilities,
 * common actions, items, and movement, bought `stride` steps at a time. AP left at the end of a turn carry over (AP_MAX at most).
 */
export interface Budget {
  /** Action Points left. */
  ap: number;
  /** Movement already bought this turn and not yet walked, in steps of open ground. Lost when the turn ends. */
  move: number;
  /** Steps of open ground 1 AP buys this turn: the unit's stride (heroMove, enemyMove), with whatever hastens or slows it. 0: it cannot move (knocked flat). */
  stride: number;
  /** Disengaged: moving away from an enemy draws no opportunity attack this turn. */
  disengaged: boolean;
  /** Its walk passes through any hex, whoever holds it or however full (combat.ts walk): only the ground bars it. A `scuttle` effect with `through`. */
  through?: boolean;
  /**
   * How many more AP may go on movement this turn, for one that is held to so many: an enemy, to ENEMY_MOVE_AP (kit.ts).
   * Missing: as many as it has (a hero, and what a hero calls). Each stride bought takes one from it.
   */
  walk?: number;
  /** What a Wind-god's Shanty has added to `stride` this turn, so a shanty widened or begun mid-turn adds only what is still owed. */
  song?: number;
  /**
   * Movement from a course charted (Chart a Course) bought and left this turn: spent, before `move`, only on steps that bring
   * the unit nearer a mark. Each AP spent on movement buys CHART.speed more of it. Missing: no course was charted for it this
   * turn (one charted mid-turn gives it then).
   */
  course?: number;
}

export interface Encounter {
  round: number;
  /** Everyone in the fight, highest initiative first. The down stay in it and are passed over. */
  order: string[];
  init: Record<string, number>;
  /**
   * Nobody shares a place in the order: two who rolled the same initiative roll off against each other (and again,
   * should that be the same too), and this is what each rolled. The higher goes first.
   */
  tie?: Record<string, number>;
  /** Whose turn it is: one, and only ever one (a list from when heroes side by side in the order shared a turn). */
  acting: string[];
  /** Of `acting`, who has ended their turn. */
  done: string[];
  budgets: Record<string, Budget>;
  /** AP each unit ended its last turn with, carried into its next (AP_MAX at most). Missing: none. */
  banked?: Record<string, number>;
  /** Who has used their reaction this round. */
  reacted: string[];
  /** Turns begun so far. Keys the turn timer. */
  turnNo: number;
  /** Epoch ms when the server ends this turn. Set by the server, not the reducer. */
  deadline: number | null;
  /**
   * Heroes who fled this fight (Flee) and have not come back into it. One is drawn back in only by an enemy in
   * it coming within FLEE_RANGE (not by walking within ALERT_RANGE), and cannot reach into it from outside: no
   * blow, flask or help for anyone in it until they are back.
   */
  fled?: string[];
  /** Who has taken Disengage in this fight: once a fight each. Missing: nobody yet. */
  disengaged?: string[];
  /** Who of the other side last damaged each unit, by its id (Revenge: TraitDef `revenge`). Missing: nobody yet. */
  lastHurtBy?: Record<string, string>;
  /** Attacks each hero in a Ghostsail Cloak has had miss them this fight (the Ghostly power). Missing: none yet. */
  ghosted?: Record<string, number>;
  /**
   * When each unit last used each trait of its gear that betters its first roll of a round or a turn (TraitDef
   * `firstRoll`): the round, or for one by the turn the turn's number (`turnNo`). Missing: never yet.
   */
  firsts?: Record<string, Partial<Record<GearTrait | PassiveId | string, number>>>;
  /** The alarm bell (bell.ts): which enemy is going to ring it, and the last round the enemy side rolled for one to. */
  bell?: { goer: string | null; rolled: number };
  /**
   * Heroes who have had their turn this round and fled on it: should they come back into the fight before the
   * round is out, they wait for the next one. Cleared as each round begins.
   */
  waits?: string[];
  /** Set when the one taking a turn flees and nobody else shared it: who came after them in the order (null: they were last), so the next turn goes there. */
  resume?: string | null;
}

export type ZoneSize = "small" | "medium" | "large";
export type ZoneBiome = "meadow" | "woods" | "caves" | "shore";

/** What a map is made from, besides its seed. The atlas will hand these out one day. */
export interface ZoneOptions {
  size: ZoneSize;
  biome: ZoneBiome;
  /** How many enemy groups stand on it. */
  groups: number;
  /** What leads each group, in turn. Empty: whatever suits the biome. */
  kinds: string[];
  /** 0 flat to 3 craggy. */
  elevation: number;
  /** 0 open to 3 cluttered. */
  obstacles: number;
  /** Open, empty ground around the start, in hexes: room to walk before a fight. */
  clear: number;
  /** How many heroes the groups are sized for. */
  party: number;
  /**
   * The tier of what stands on it (kit.ts ENEMY_TIER_GROWTH), 0 and up: on the atlas, its ring (atlas.ts atlasTier). A
   * stand-in brought on with no hero to take a level from is this level, 1 at the least.
   */
  tier: number;
  /** A delve into the caverns (zone/delve.ts): chambers, tunnels, chests and a hoard, not open ground. */
  delve?: boolean;
  /** What makes this map unlike the next (zone/mods.ts): changes to its ground and to whoever stands on it. */
  mods?: ZoneMod[];
  /**
   * Set on a map the atlas made (atlas.ts): how many rings out from the Harbor its bounty is paid as (atlas.ts
   * atlasRings). Clearing such a map pays everyone on it a bounty, and its fights pay by the enemy's tier.
   */
  rings?: number;
  /** What the place is called, on a map the atlas made: its node's name. */
  name?: string;
  /** What kind of place it is: how its ground is laid out and what stands on it (zone/sites.ts). Left out: one that suits its ground and climate. */
  site?: string;
  /**
   * On a map the atlas made with a charter in its slot: how much that stone carried (0 for a plain one, up to 3).
   * The stones found in the place's spoils are reckoned from it (charter.ts `spoilCharters`).
   */
  stone?: number;
  /** The climate it lies in, on a map the atlas made (left out for the greenwood): its ground is painted to suit. */
  clime?: Clime;
  /**
   * An island the party comes to by boat (every place out under the sky on the atlas): the sea lies all round its
   * land, and the party comes ashore on a beach with the boat drawn up behind them (zone/sites.ts `shoreOf`).
   */
  isle?: boolean;
  /**
   * A voyage (voyage/voyage.ts): the map is the deck of this ship with the sea round it, not a place. Nothing
   * else here lays its ground; `tier` is how dangerous the water is, and `party` how many the boarders are sized for.
   */
  voyage?: VoyageOptions;
}

/**
 * One thing lying in something that can be looted (zone/spoils.ts): taken, it goes to the taker's own pack or purse.
 * `uid` is which thing it is among those it was found with: given when they are rolled and never used again, so a
 * `take` can name the thing itself and not its place in a list that others are taking from.
 */
export type LootItem = (
  | { t: "gold"; n: number }
  | { t: "res"; kind: ResourceKind; n: number }
  /** Something to drink or throw. */
  | { t: "use"; kind: Throwable; n: number }
  | { t: "gear"; item: ItemDef }
  /** A charter: what it carries. */
  | { t: "stone"; stone: ZoneMod[] }
  | { t: "blueprint"; id: string }
  | { t: "furnishing"; grant: FurnishingGrant }
) & { uid?: number };

/**
 * Something on the map with things in it to take: a fallen enemy, a chest thrown open, or the spoils of a place
 * cleared (zone/loot.ts). A body and a chest hold one lot of things, the same for everyone, first come first
 * served (`shared`); the spoils hold each hero's own share (`loot`).
 */
export interface LootSpot {
  /** A body keeps the id of whoever fell; a chest or a crate, its place's. */
  id: string;
  /** `crate`: what a crate an enemy broke held, spilt on its hex (crates.ts), rolled as it broke. */
  kind: "body" | "chest" | "spoils" | "crate";
  name: string;
  pos: HexPos;
  /** A body: the enemy kind it was (it drives the figure lying there, and what it carried), and its tier. */
  unit?: string;
  tier?: number;
  /** A chest: which kind. */
  chest?: "chest" | "vault" | "hoard";
  /**
   * The spoils: what is in it, by hero: what is left of what was rolled for them. Missing: they have not looked yet.
   * Empty: they have taken it all. (A body or a chest on a map saved when those too were each hero's own, and
   * already looked into by someone then, keeps its shares here and is taken from as it was.)
   */
  loot: Record<string, LootItem[]>;
  /**
   * A body or a chest: what is left in it, for whoever takes it first. Rolled once, the first time anyone looks.
   * Missing: nobody has looked yet. Empty: it has all been taken (or there was nothing).
   */
  shared?: LootItem[];
  /** A body or a chest: who took each thing that has gone from it, by the thing's `uid`. */
  gone?: Record<number, string>;
  /**
   * The spoils: whose share in `loot` each hero takes from, where it is not their own: a party has one share between
   * them (Unit.party), kept under its key, and every hero in the party when it was rolled is written down here.
   */
  shareOf?: Record<string, string>;
}

export interface ZoneState {
  v: 1;
  code: string;
  seed: string;
  rng: number;
  options: ZoneOptions;
  /**
   * Its `tiles` array is shared by each state with the one before it (stepZone), and what is reckoned from an array
   * is kept with it. So a tile is never changed where it lies: whatever changes one puts a new tile in a new array.
   */
  map: WorldMap;
  /** Where heroes arrive, and wake after a lost fight. */
  start: HexPos;
  units: Unit[];
  /**
   * Heroes (and the stand-ins they play) whose player has left the map, out of a fight (`away`): not on it, so not
   * drawn and in nobody's way, but kept as they stood. Coming back, they are put on the map again where they stood,
   * or as near as there is room (zone.ts park, unpark). Kept only by the server.
   */
  parked?: Unit[];
  /**
   * Enemy groups by id: whether they have noticed the party, and what the group would have been on this map made for a
   * party of one to six (`bands`, index: the party less one), which it grows to as more heroes come (zone.ts growGroups).
   * A map saved before groups knew it has none, and its groups stay as they are.
   */
  groups: Record<string, { alerted: boolean; bands?: string[][] }>;
  /** How many heroes the groups are sized for now, where more have come onto the map than it was made for (options.party). */
  sizedFor?: number;
  /** The ground, by hex key. */
  surfaces: Record<string, GroundSurface>;
  /** Weather spells have left over the ground (weather.ts). */
  weather?: Weather[];
  /** Torches lying lit on the ground, by hex: rounds of a fight left to burn, and who threw them. */
  lights?: Record<string, { rounds: number; by: string | null }>;
  /**
   * Time out of a fight (zone/clock.ts): when the last round of exploring was counted, and the last torch round.
   * Server time, in ms, as the room told it. Missing until the room first tells the time.
   */
  clock?: { at: number; torchAt: number };
  /** On a voyage's map: the sea, the hull and the hold (voyage/voyage.ts). */
  voyage?: VoyageState;
  /**
   * Each hero's last walk out of a fight, while nothing has come of it (zone.ts, move): where it set off, the hexes
   * it went through, and when (server time). A walk clicked while it is still being played on screen may call it off
   * part of the way along and set off from there instead. Kept only by the server.
   */
  strolls?: Record<string, { from: HexPos; path: HexPos[]; at: number }>;
  /** Keys to locked doors the party has found, all on one ring (zone/doors.ts). */
  keys?: number;
  /** The bands that carry a key: it is the party's once the band is beaten. */
  keyHolders?: string[];
  encounter: Encounter | null;
  /** The atlas's bounty for clearing this map has been paid (zone/loot.ts): it is paid once. */
  bounty?: boolean;
  /** What there is to loot (zone/loot.ts): the fallen, the chests that stand open, the spoils of the place. */
  loot?: LootSpot[];
  /** What kind of place it is (zone/sites.ts), and what lies under and round its land: the open sea, or a void it floats over. */
  scene?: { site: string; backdrop: string };
  /** For minting unit ids. */
  seq: number;
  /** Dev switches. */
  aiOff?: boolean;
  /** Dev switch: a hero brought to 0 HP stays on their feet, and goes on fighting at 0. */
  undying?: boolean;
  /** Dev switch: on a voyage no trouble comes aboard (voyage/trouble.ts: no squid, no boarders), even what meets her; rocks and salvage still drift by. */
  calmSea?: boolean;
  /** Dev switch: a turn in a fight has no time limit (the server sets no deadline). */
  timerOff?: boolean;
  /**
   * Dev switch: heroes take no turns. A hero's turn comes as ever, and the player's own screen ends it a moment after all
   * before it has been shown (ZoneView), so the enemy plays on with a short pause for each hero. Not in the sandbox.
   */
  heroesIdle?: boolean;
  /**
   * Dev switch: the combat sandbox (the Maps tab). A fight goes by the dev's hand, not its own flow: no enemy plays its
   * turn, no turn ends of itself, and nothing is timed. Turns still come round, one after another, when the dev moves
   * them on (DevOp "next_turn"), and all that happens as one starts or a round ends happens as ever.
   */
  sandbox?: boolean;
  /**
   * A switch for the tests alone: heroes one after another in the order take their turns together, as fights
   * once went, so what one hero's ability does for another's can be tried within a single turn. Nothing sets
   * it in play: there, a turn is always one fighter's alone.
   */
  shareTurns?: boolean;
  /** The fight on now, tallied for the combat metrics (metrics.ts). Kept only by the server. */
  tally?: FightTally;
  /**
   * Toward who clears the map (zone/clearing.ts): the heroes in the last fight won on it. Kept only by the server.
   * `fell` and `earned` are no longer kept or read: they linger only on maps saved while going down and earning XP
   * still mattered.
   */
  clearing?: { won: string[]; fell?: string[]; earned?: string[] };
}

/** A hero walking in: the parts of their sheet a fight needs. */
export interface ZoneHero {
  id: string;
  name: string;
  classId: string;
  level: number;
  stats: Stats;
  weapon: string;
  outfit?: Outfit;
  /** A lantern helm on the head, shown or hidden (HeroSheet.lantern). */
  lantern?: boolean;
  /** A hero's weapon takes both hands (gear/weapons.ts isTwoHanded), so there is none free to hold a lit torch. */
  bothHands?: boolean;
  /** Traits from their gear (HeroSheet.traits). */
  traits?: Traits;
  /** What their gear adds to besides their stats (HeroSheet.extras). */
  extras?: Extras;
  /** What they hold passively: their gear's (HeroSheet.passives) and their class's (classpassives.ts withClassPassives). */
  passives?: PassiveId[];
  /** What they brought, for the combat metrics: their stats without gear, every piece they wear, the meal they ate. */
  sheet?: UnitSheet;
  maxHp: number;
  /** The class abilities they carry in, already checked against their class and level (classabilities.ts), on top of the weapon's. */
  classAbilities?: string[];
  /** What they carry to drink or throw, out of their own pack. A stand-in has no pack and is given the starting kit. */
  items?: Partial<Record<Throwable, number>>;
  /** Lucky rolls they bring with them: coins tossed in the town well (well.ts), each one attack roll with advantage. */
  luck?: number;
  /** One of a player's party (Unit.party): the party's key. Empty: on their own now. Missing: as they were. */
  party?: string;
}

export type CommonAction = "disengage" | "help" | "shove" | "jump" | "flee" | "join";

export type DevOp =
  /** `tier`: what tier they come at (the map's, left out). */
  | { op: "spawn"; kinds: string[]; at: HexPos; tier?: number }
  /** In the combat sandbox: an enemy in the fight at another tier, as hurt as it was (as a share of its health). */
  | { op: "set_tier"; unit: string; tier: number }
  /** Every hero on the map at this level (a dev kit, as "kit"): class, weapon and abilities as they are, and whole. */
  | { op: "hero_levels"; level: number }
  | { op: "paint"; kind: SurfaceKind | null; hexes: HexPos[] }
  | { op: "standin"; classId: string }
  | { op: "heal" }
  | { op: "end_fight" }
  /** Set the nearest group that has not noticed anyone on whoever asked, wherever they stand. */
  | { op: "start_fight" }
  | { op: "ai"; off: boolean }
  /** The combat sandbox (ZoneState.sandbox), on or off. Off in the middle of an enemy's turn: it plays it. */
  | { op: "sandbox"; on: boolean }
  /**
   * In the combat sandbox: have an enemy in the fight use one of its abilities, aimed by hand (strikes.ts): at
   * `target` (a unit) or `at` (a hex), as the ability takes. `anywhere`: its range and line of sight are not asked.
   */
  | { op: "strike"; unit: string; ability: string; target?: string; at?: HexPos; anywhere?: boolean }
  /** Put anyone standing straight on a hex (one they would have room on), with no walk to it. */
  | { op: "place"; unit: string; at: HexPos }
  /** In the combat sandbox: end whoever's turn it is and start `unit`'s, there and then (those between are passed over, not played). */
  | { op: "set_turn"; unit: string }
  /** In a fight: end whoever's turn it is and start the next one's (`round`: every turn, round to theirs again). */
  | { op: "next_turn"; round?: boolean }
  /** Heroes cannot go down: 0 HP does nothing. */
  | { op: "undying"; on: boolean }
  /** Calm seas on a voyage: none of the sea's trouble comes while it is on (ZoneState calmSea). */
  | { op: "calm_sea"; on: boolean }
  /** On a voyage: she is through her stretch now, as if sailed to its end (the hold shared out, the passage beaten). */
  | { op: "through" }
  /** On a voyage: a trouble the sea sends (voyage/trouble.ts SEA_TROUBLE, by who leads it) meets her hull now, off her starboard side. */
  | { op: "trouble"; lead: string }
  /** On a voyage: spring a leak in her hull, as if something had struck her (to try the hold out). */
  | { op: "leak" }
  /** On a voyage: put so much wood into her hold (to try patching). */
  | { op: "stock"; wood: number }
  /** On a voyage: put a thing of this kind adrift at `x`, `y` in her frame (to try it: a powder keg ahead). */
  | { op: "adrift"; kind: SeaThingId; x: number; y: number }
  /** No time limit on a turn in a fight. */
  | { op: "timer"; off: boolean }
  /** Heroes take no turns (ZoneState.heroesIdle). */
  | { op: "heroes_idle"; on: boolean }
  /** Take every enemy off the map, standing or not (bodies already left stay): a fight with them ends. */
  | { op: "clear_enemies" }
  /** Clear every surface off the ground, and every body and anything else left to loot. */
  | { op: "clear_surfaces" }
  /**
   * A dev kit (the Maps tab): make one of your own heroes (yourself, or a stand-in you play) a hero of this class and level, with
   * this weapon and any of the class's abilities (as many as you like). It holds until changed again, through a reload.
   */
  | { op: "kit"; unit: string; classId: string; weapon: string; level: number; abilities: string[] };

/** `by` is the player an action came from: the server sets it, never the client. */
/**
 * Anything done on a map. `calm`: asked for by one who was not in a fight, as far as their player had heard. If a fight
 * has taken them in by the time it comes (a crewmate's walk, or the lead's of a group walking together, set it off),
 * it is refused rather than done there, where it would spend their turn on something meant for out of it.
 */
export type ZoneAction = ZoneActionOf & { calm?: true };

type ZoneActionOf =
  /**
   * `near`: arrive beside this unit (a crewmate teleported to) and not at the start, unless they are in a fight.
   * `midFight`: a hero here already, in a fight, has their class abilities and passives read again too (the dev
   * toolbox's slotsOnMap; the server sends it on a development deployment only, and no client can send a join).
   */
  | { type: "join"; hero: ZoneHero; near?: string; midFight?: true }
  /**
   * `from`: out of a fight, the hex the hero has got to on their last walk, still being played on screen: that walk is
   * called off there and this one sets off from it, if nothing came of the last (see ZoneState.strolls). `now`: server
   * time, set by the room.
   */
  /** `wary`: out of a fight, the way goes round every hex a band that has not noticed anyone would see them on (fighting.ts watchedHexes). */
  | { type: "move"; by: string; unit: string; to: HexPos; from?: HexPos; now?: number; wary?: boolean }
  /** `target`: a unit's id, or a crate's (it is a poi on the map) for an ability that does damage. */
  /** `lean`: where in `at` it is aimed, for a shape that turns with the pointer (Aim). `hexes`: those laid one by one, for a `placed` shape. */
  | { type: "use"; by: string; unit: string; ability: string; target?: string; at?: HexPos; lean?: Lean; hexes?: HexPos[]; leans?: (Lean | null)[]; targets?: string[] }
  | { type: "common"; by: string; unit: string; what: CommonAction; target?: string; at?: HexPos }
  | { type: "throw"; by: string; unit: string; item: Throwable; at: HexPos }
  | { type: "drink"; by: string; unit: string; item: Throwable }
  /** Open a chest, strongbox or hoard (a cache on the map) from beside it. */
  | { type: "open"; by: string; unit: string; poi: string }
  /** Look into something lootable (a body, an open chest, the spoils) from beside it: what is in it is rolled the first time. */
  | { type: "loot"; by: string; unit: string; spot: string }
  /**
   * Take from it: the thing with this `uid`, or (neither given) all that is there. Out of a fight only. `index`,
   * the place in the list, names a thing only in a share of your own: a body or a chest is everyone's, and
   * what lies at a place in it may have changed since you looked.
   */
  | { type: "take"; by: string; unit: string; spot: string; index?: number; uid?: number }
  /** Light a torch from the pack and hold it in the off hand. */
  | { type: "light"; by: string; unit: string }
  /** Pick up a torch burning on the ground beside you: into a free hand still lit, or put out and into the pack. */
  | { type: "pickup"; by: string; unit: string; at: HexPos }
  /** Put out the lit torch in your hand and stow it in the pack: a shield set aside for it is taken up again. */
  | { type: "stow"; by: string; unit: string }
  /** Pick a cluster of glowing mushrooms from beside it, for a few mushrooms. */
  | { type: "forage"; by: string; unit: string; poi: string }
  /** Unlock a locked door from beside it with a key off the ring, or force it without one. */
  | { type: "unlock"; by: string; unit: string; poi: string }
  /** On a voyage: loose a harpoon from a gun the hero stands at, along `aim` (in the ship's frame: starboard, ahead; any length). */
  | { type: "harpoon"; by: string; unit: string; station: string; aim: { x: number; y: number } }
  /** On a voyage: fire a cannon the hero stands at, at something in the water on its side. In a fight it costs an action. */
  /**
   * At an enemy in the water (`target`, in a fight), at something adrift (`adrift`, its number in the sea, out of one),
   * or at a spot (`aim`, from the gun in her frame): whatever is there, if anything, is what it hits.
   */
  | { type: "cannon"; by: string; unit: string; station: string; target?: string; adrift?: number; aim?: { x: number; y: number } }
  /** Below deck, at the hatch: patch leak `leak` with wood from the hold (voyage.ts patchLeak). */
  | { type: "patch"; by: string; unit: string; leak: number }
  /** On a voyage: put the helm over a lane, to port (-1) or starboard (1), from beside it. */
  | { type: "steer"; by: string; unit: string; dir: -1 | 1 }
  /** The server's own, never a client's: the time now, so time out of a fight can pass (zone/clock.ts). */
  | { type: "time"; now: number }
  | { type: "end_turn"; by: string; unit: string }
  | { type: "timeout" }
  /** The server's own, never a client's: a player has left the map (their last connection closed), or (false) is back. Their hero and stand-ins are `away`. */
  | { type: "away"; player: string; away: boolean }
  /** The server's own, never a client's: what a hero carries to drink or throw, as their pack holds it now. */
  | { type: "stock"; unit: string; items: Partial<Record<Throwable, number>> }
  | { type: "dev"; by: string; dev: DevOp };

/** Action types a player's client may send. `dev` is let through only on a development deployment. */
export const ZONE_CLIENT_ACTIONS: ReadonlySet<ZoneAction["type"]> = new Set(["move", "use", "common", "throw", "drink", "light", "pickup", "stow", "open", "loot", "take", "unlock", "forage", "harpoon", "steer", "cannon", "patch", "end_turn", "dev"]);

/** One d20 roll, as shown on the roll card. */
export interface Roll {
  kind: "attack" | "save" | "shove" | "initiative";
  /** Who rolled, and against whom or what. */
  id: string;
  target?: string;
  label: string;
  /** The dice as they fell: two when rolled with advantage or disadvantage, or more for `bestOf`. */
  d20: number[];
  /** What rolled it with advantage on more than two dice (PassiveDef `advantageDice`), its short name. */
  bestOf?: string;
  /** The one that counted. */
  kept: number;
  bonus: number;
  total: number;
  /** What it had to reach: a Defence, a save's difficulty, or the other side's shove. */
  vs: number;
  /** 1 advantage, -1 disadvantage, 0 neither. */
  adv: -1 | 0 | 1;
  ok: boolean;
  crit: boolean;
  /** An attack that did not make it, but still lands a weak hit (rules.ts landing). */
  weak?: true;
  /**
   * What of `bonus` came from the moment rather than the roller's own skill (high ground, a Beacon, Weakened), each
   * with what it added. The rest of `bonus` is their own. Absent: nothing of the moment, or a roll from before these
   * were kept.
   */
  mods?: RollMod[];
  /** The same for `vs`: what of the number to reach came from the moment (Coral Armor, Sundered, a Dour Shanty). */
  vsMods?: RollMod[];
  /** Why it was rolled with advantage or disadvantage (`adv`), a short name each: "Exposed", "Terror Aura". */
  advWhy?: string[];
  /** It had both advantage and disadvantage: what cancelled one for one, a short name each (engine.ts advantageOf). */
  cancelled?: { adv: string[]; dis: string[] };
}

/** One thing of the moment that moved a roll or the number it had to reach: its short name, and by how much. */
export interface RollMod {
  /** Short enough to sit in a sentence: "High ground", "Trees", "Coral Armor". */
  name: string;
  n: number;
}

/**
 * How an attack or a blast lands on one target, worst for them first: a critical, in full, weakly, or not at all
 * (rules.ts landing).
 */
export type Landed = "crit" | "full" | "weak" | "none";
/** What decided how it landed: the attacker's roll to hit, or the target's save. */
export type LandedBy = "hit" | "save";

/** Damage or healing as it was rolled, for the log: 13, of 9–15, + 3 = 16. */
export interface Rolled {
  /** The range it was rolled from (rules.ts RollRange), and the number in it that came up. */
  min: number;
  max: number;
  n: number;
  /** What was added to it: what the moment adds, and what a critical hit did. */
  plus: number;
  /** What it came to (before a guard or a shield took its share). */
  total: number;
  /** What a critical hit added (in `plus`). Only on one. */
  crit?: number;
  /** It landed weakly (rules.ts landing), and this is what that came to: the attack did not make its roll (`hit`), or the target saved (`save`). */
  weak?: LandedBy;
  /** What of `plus` came from the moment (a Lively Shanty, Rallied, a Wet target), as Roll `mods`. The rest is the roller's own. */
  mods?: RollMod[];
}

/**
 * Why a band that had noticed nobody is now in the fight (zone.ts engage). Each names the unit that set it off:
 * `seen`: a hero walked into its sight. `heard`: someone in the fight (either side) came near enough to hear.
 * `struck`: a hero's blow, shove or throw reached it. `noise`: a hero forced a door, and it heard the crash.
 * `bell`: the enemy that rang the alarm bell.
 */
export type JoinCause = { kind: "seen" | "struck" | "noise" | "bell"; by: string } | { kind: "heard"; near: string };

/**
 * Why a hero is now in a fight already on (zone.ts pullIn, reachIn, engage). `near`: they came within ALERT_RANGE of
 * this one in it (or, having fled it, an enemy in it came within FLEE_RANGE of them). `acted`: they did something,
 * harm or help, to this one in it from outside. `band`: a band they set off came into it, and they with it (its
 * `alert` says why).
 */
export type HeroJoinCause = { kind: "near"; near: string } | { kind: "acted"; on: string } | { kind: "band"; group: string };

/**
 * Anything that happened, in the order it happened. Any event may carry `along`: said while a forced movement was under
 * way (the `shoved` event just before it, in the same update), it happened as the one moved passed the hex `path[along]`
 * of that slide (movement.ts Force), `along.target` being whoever slid (so a slide inside another is not mistaken for it).
 * The client plays it as the figure reaches that hex, not after the whole slide.
 */
export type ZoneEvent = ZoneEventBody & { along?: { target: string; at: number } };

type ZoneEventBody =
  | { t: "joined"; id: string }
  /** `cut`: the walk before this one was called off at this hex, and this one sets off from it. */
  /** `via`: the ability it was walked by, for one that moves its user by a walk of its own (a `scuttle`: told with a gait of its own). */
  | { t: "moved"; id: string; path: HexPos[]; cut?: HexPos; via?: string }
  /** A band has noticed the party and is in the fight: these of it (`units`), and why (`why`). */
  | { t: "alert"; group: string; units: string[]; why: JoinCause; seats?: Seats }
  | { t: "fight_start"; units: string[]; seats?: Seats }
  /** A hero comes into a fight already on, and why. */
  | { t: "fight_join"; id: string; why: HeroJoinCause; seats?: Seats }
  | { t: "roll"; roll: Roll }
  | { t: "round"; n: number }
  | { t: "turn"; ids: string[]; /** Encounter.turnNo. */ turnNo?: number }
  /**
   * A unit's turn begins, before anything its start does to it or round it (a Healing Aura, regrowing, the ground it
   * stands in, Drowning, a stun that skips it), so whose turn those come from can be shown first. Every unit's, an
   * enemy's too; a hero's `turn` follows once their turn is ready to be played.
   */
  | { t: "began"; id: string; /** Encounter.turnNo. */ turnNo?: number }
  /** Something done, said before its rolls: an ability, a common action, a throw, an enemy's attack by name. */
  /** Something tried to move a big unit by force (a shove, a pull, a wave), and it was too heavy to budge. */
  | { t: "heavy"; id: string; /** Not its size but what it holds that keeps it put (PassiveDef `unmoved`), by name. */ why?: string }
  /**
   * `again`: the second part of something used on an earlier turn (an Earthquake's heave), not a new use of it; `at`
   * then is where its user stood (its anchor) when it was first used, where it goes off from.
   */
  | { t: "used"; id: string; /** The ability's id, either side's (decision C1: no two abilities share one), or the action (a throw, a drink; an enemy's Shove has the Shove action's id). */ what: string; name: string; target?: string; at?: HexPos; lean?: Lean; /** The hexes a `placed` ability was laid on, in the order laid. */ hexes?: HexPos[]; /** Where in each of them it was aimed (Aim `leans`). */ leans?: (Lean | null)[]; again?: true; /** A Help given from out of arm's reach: a buoy thrown to them (kit.ts helpOf). */ tossed?: true }
  | { t: "reaction"; id: string; target: string }
  /** A weather goes off (WeatherRule `bursts`: a Depth Charge's mine), `by` its maker, as `what` (the ability that made it). */
  | { t: "detonated"; by: string; what: string; kind: WeatherKind; hexes: HexPos[] }
  /**
   * `dice`: what was rolled for it, where anything was. `splash`: not struck itself, but caught by the shock of the same
   * blow landing on someone beside it (a `splash` effect).
   */
  | { t: "hit"; actor: string | null; target: string; amount: number; /** The ability's id, as the `used` event's, or what else did it (a fall, a retort, a hex of fire). */ what: string; crit: boolean; blocked?: number; /** What took a share off it before it was blocked or hurt (a shield held, Guarded), by name: what each took. */ cut?: RollMod[]; dice?: Rolled; splash?: boolean; /** It was of an element the target is weak to, and hurt the more for it. */ weak?: Element; /** The target cut into itself (Effect `selfHarm`): no blow, no roll, nothing between, so no actor either. */ self?: true }
  /** Nothing of it lands. `saved`: not a miss, but the target's natural 20 on its save. */
  | { t: "miss"; actor: string; target: string; /** The ability's id, as the `used` event's. */ what: string; saved?: true }
  | { t: "heal"; actor: string | null; target: string; amount: number; /** The ability's id, as the `used` event's, or what else did it. */ what: string; dice?: Rolled; /** Regeneration (engine.ts regenerate), not a heal: HP grown back on its own as a turn starts. */ regen?: true }
  /** Someone drops off a height (shoved off it, or leaping from too high): how many levels. The harm follows as a `hit` by "fall". */
  | { t: "fell"; id: string; levels: number }
  /** Someone knocked toward a drop or a pit (`at`) catches the edge, and stays where they are. */
  | { t: "held"; id: string; at: HexPos }
  /** Someone goes into a pit: deep water, lava, or over the edge of the land. An enemy is gone for good. */
  /** `hauled`: they can be got up again, on the brink they went over from (a hero; their `down` event says `into`). */
  | { t: "sunk"; id: string; by: string | null; from: HexPos; into: HexPos; pit: "water" | "lava" | "void"; hauled?: true }
  /**
   * A condition put on, or lengthened; `spent`: one use of an untimed one spent, `amount` what is left (0: it is gone).
   * A stacking one (Bleeding, Burning, Drowning): `added`, how many stacks this laid, and `from`, what laid them when it
   * is not whoever is acting (the ground, a curse on the bearer): so each stack's harm can be credited to its own maker.
   * Bleeding and Burning: `laid`, the ids (DotStack) of the stacks that are this maker's from now on.
   */
  | { t: "condition"; target: string; kind: Condition; rounds: number; amount?: number; spent?: boolean; /** Fettered: the hex it is chained to. */ at?: HexPos; /** What of the moment went into its `amount` (a shield's: standing in water), as Roll `mods`. */ mods?: RollMod[]; added?: number; laid?: number[]; from?: StackSource }
  /** Harm from a condition or the ground. `stacks`: a stacking condition's, how many stacks it came from (an equal share each). */
  | { t: "tick"; target: string; kind: Condition | SurfaceKind; amount: number; weak?: Element; /** What a shield held took off it, as on a hit. */ cut?: RollMod[]; stacks?: number; /** Bleeding, Burning: which stacks it came from, and what each would take. */ parts?: { id: number; tick: number }[] }
  /** Weather made over some hexes, or (`kind` null) cleared from them. */
  | { t: "weather"; kind: WeatherKind | null; hexes: HexPos[]; by: string }
  | { t: "skip"; id: string; kind: Condition }
  /** One lying Prone gets up as its turn begins (for an AP), before it does anything else. */
  | { t: "stood"; id: string }
  /** One Reeling from a heavy blow starts its turn short: `ap` is how much less it has to spend. */
  | { t: "reeled"; id: string; ap: number }
  /** Heroes (`by`) laugh at one an ability brought down (`at`): a `laugh` effect (Tomfoolery). */
  | { t: "laughed"; at: string; by: string[] }
  /** One with Vigor starts its turn with `ap` more (Go for it!, Imbue Vigor). */
  | { t: "vigor"; id: string; ap: number }
  /** Drowning: it failed to hold its breath, and loses 2 of its AP this turn. */
  | { t: "choked"; id: string }
  | { t: "down"; id: string; /** Into this pit: no body lies where they stood (Unit `under`). */ into?: "water" | "lava" | "void" }
  | { t: "up"; id: string }
  | { t: "surface"; kind: SurfaceKind | null; hexes: HexPos[] }
  | { t: "burst"; hexes: HexPos[] }
  /**
   * `id` backs away along `path` (the hexes it goes over in turn, `path` last) and hauls `target` along behind it, the two
   * moving at once and drawing no blows (Effect `drag`): `target` goes over `trail`, as many hexes as `path`, each the hex
   * `id` has just left, so it ends beside `id`. `from` is where each began.
   */
  | { t: "dragged"; id: string; target: string; from: HexPos; targetFrom: HexPos; path: HexPos[]; trail: HexPos[]; via: string }
  /**
   * Driven from `from` to `to`, or flattened where it stands (`to` null). One forced movement, however many hexes
   * (movement.ts Force): `path`, the hexes it went over in turn (`to` last), when there was more than one. What the ground
   * or anyone does to it on the way (fire, poison, a web, a field, a mine) follows this event, each carrying `along`, the
   * mover's id and the index in `path` of the hex it happened at. `pulled`: hauled toward `id` on a line, not struck back (Throw Pike, Harpoon).
   */
  | { t: "shoved"; id: string; target: string; from: HexPos; to: HexPos | null; path?: HexPos[]; pulled?: true; /** Thrown up into the air (Whirlwind), not driven along the ground. */ flung?: true }
  /**
   * `lunge`: not a Jump but the leap of a leaping attack (a Dire Wolf's Lunge) at this target, drawn as part of the blow.
   * `dash`: not a Jump but a dash (a Cave Bat's Fell Swoop, its `name`) in a straight line through these hexes on the way.
   */
  | { t: "jumped"; id: string; from: HexPos; to: HexPos; /** The ability that sprang it (a hopping `scuttle`), if it was one. */ via?: string; lunge?: string; dash?: { name: string; through: HexPos[] } }
  /** One who was Unseen gives themselves away. */
  | { t: "seen"; id: string }
  /** Gone from one hex and there on another, with nothing crossed between (Smuggler's Route, Tactical Retreat). */
  /** `phase`: through Phase Treads, in place of a Jump (drawn as its own shimmer). */
  /** `via`: the ability it blinked by, when one has a look of its own for it (a Cutthroat's Shadowstep). */
  | { t: "blinked"; id: string; from: HexPos; to: HexPos; phase?: true; via?: string }
  /**
   * A creature is called into the fight (Summon Sea Turtle, Brood Swarm) by `by`, standing `at` (it may have moved on by
   * the end of the same step: it is drawn coming in here); or one is gone (it fell, was replaced, or the fight is over).
   */
  | { t: "summoned"; id: string; by: string; at: HexPos; seats?: Seats }
  | { t: "dismissed"; id: string }
  /** A hero gets away from the fight (Flee): out of the order, walking free. */
  | { t: "fled"; id: string }
  /** `fled`: every hero still standing got away, and none is left in it. */
  | { t: "fight_end"; outcome: "victory" | "defeat" | "fled" }
  /** A hero lights a torch to hold; a held torch burns out. */
  | { t: "lit"; id: string }
  | { t: "torch_out"; id: string }
  /** A torch lands burning on the ground (on), or burns out or is put out there (off). */
  | { t: "light"; at: HexPos; on: boolean }
  /** A hero takes up a torch from the ground: still lit in hand, or put out and stowed in the pack. */
  | { t: "took_torch"; id: string; at: HexPos; stowed: boolean }
  /** A hero puts out the torch in their hand and stows it in the pack. */
  | { t: "torch_stowed"; id: string }
  /** What a hero took, from a won fight or a chest: the XP, and whatever else came with it. */
  | { t: "spoils"; id: string; xp: number; resources: Resources; gold?: number; item?: string; blueprint?: string; furnishing?: string; potions?: number; torches?: number; /** A charter, in a bounty: what it carries. It goes to the crew's case. */ stone?: ZoneMod[] }
  /** A hero pays gold for an ability (kit.ts Tactic `price`). */
  | { t: "paid"; id: string; gold: number }
  /** A piece of gear found had no room in the pack: it went home to storage, or into the pack over its limit. Told by the server. */
  | { t: "stowed"; id: string; item: string; place: "storage" | "overfull" }
  /** A key goes on the party's ring: found in a chest (by `id`), or taken from a beaten band. */
  | { t: "key"; keys: number; from: "chest" | "band"; id?: string }
  /** A door is worked: unlocked with a key, forced open, forced and held, or opened by an enemy. */
  | { t: "door"; id: string; poi: string; how: "key" | "forced" | "held" | "opened" }
  /** An enemy is picked to go and ring the alarm bell (bell.ts pickBellGoer); it is marked to the players. */
  | { t: "bell_goer"; id: string }
  /** An enemy rings the alarm bell (bell.ts): the rest of the place is roused next. */
  | { t: "bell"; poi: string; id: string }
  /** A fight in the open rouses the rest of the place: these bands, and everyone in them, are in it and on their way. */
  | { t: "roused"; groups: string[]; units: string[] }
  /** A cluster of glowing mushrooms is picked; what it gave follows as `spoils`. */
  | { t: "foraged"; id: string; poi: string }
  /** A chest, strongbox or hoard is opened. */
  | { t: "opened"; id: string; poi: string; loot: "chest" | "vault" | "hoard" }
  /** A hero looks into something lootable: what is in it (for them, if it is the spoils) is in the state they are sent. */
  | { t: "looked"; id: string; spot: string }
  /** A hero takes things out of it: out of what everyone could have taken, if it is a body or a chest. */
  | { t: "took"; id: string; spot: string; items: LootItem[] }
  /** A crate takes a blow, a blast or the fire under it. `actor` is who did it, if anyone did. */
  | { t: "crate_hit"; poi: string; actor: string | null; amount: number; what: string }
  /** A crate breaks open. `id` is whose blow (or fire) broke it, if anyone's. */
  | { t: "crate_broken"; poi: string; id: string | null }
  /** The last enemy group on the map is gone. */
  | { t: "cleared" }
  /** A map the atlas made has been cleared: its experience is paid (the `spoils` before this), and its spoils lie at `spot` for the taking. */
  | { t: "bounty"; spot?: string }
  /** On a voyage. A harpoon loosed from a station by a hero: what it took (`n`, the thing's number in the sea), if anything, and whether that is aboard (`haul`) or wants another line (`needs`). */
  | { t: "harpooned"; id: string; station: string; aim: { x: number; y: number }; n?: number; kind?: string; haul?: Salvage[]; needs?: number }
  | { t: "steered"; id: string; dir: -1 | 1 }
  /** Something adrift struck the hull, and took so much off it. */
  | { t: "hull_struck"; n: number; kind: string; hull: number }
  /** A body emptied of all it held is cleared away (zone/loot.ts clearsLooted): on a ship, put over the side. */
  | { t: "cleared_body"; spot: string; pos: HexPos }
  /** Powder adrift went up (voyage.ts burst): where, in her frame; what it took off her hull; what went with it, sunk (`caught`) or in pieces (`broke`). */
  | { t: "blew_up"; n: number; kind: string; x: number; y: number; hull: number; caught: number[]; broke?: number[] }
  /** Boarders are over the rail (`what`: "board"), or something has surfaced beside the hull ("surface"). */
  | { t: "boarded"; group: string; units: string[]; what?: "board" | "surface" }
  /** A cannon was fired from a station by a hero, at a unit in the water. */
  | { t: "cannon"; id: string; station: string; target: string }
  /** A cannon fired on something adrift: thing `n` hit, `left` more balls to sink it, or sunk (and what its band was worth to each hero). */
  /** A leak below patched with wood from the hold, by `id`. */
  | { t: "patched"; id: string; leak: number }
  /** A cannon fired out over the water: at `aim` (from the gun, her frame); thing `n` hit (`left` more balls to sink it, or sunk, or broken), or nothing. */
  | { t: "blasted"; id: string; station: string; aim?: { x: number; y: number }; n?: number; kind?: string; left?: number; sunk?: true; broke?: number[]; xp?: number }
  /** The voyage is over: through the stretch (each hero's share of the hold is paid), or sunk. */
  | { t: "voyage_over"; outcome: "through" | "sunk" }
  /** Something beside the ship struck her hull itself (a Kraken's Crushing Hold): so much off it, and by what. */
  | { t: "hull_crushed"; id: string; hull: number; name: string }
  /** It went under and came up again elsewhere in the water (a `dive` effect). */
  | { t: "dived"; id: string; from: HexPos; to: HexPos }
  /** What changed with nothing of its own to tell it (zone/shown.ts `quietly`): the state each thing is now in (null: it is gone). */
  | { t: "changed"; units?: Record<string, Partial<Unit>>; surfaces?: Record<string, GroundSurface | null>; weather?: Weather[]; lights?: Record<string, { rounds: number; by: string | null } | null>; groups?: Record<string, { alerted: boolean }> };

/**
 * The fight's order, and what each rolled for their place in it, as they stood once whoever came in had their places:
 * told with the events that bring them in, so what is shown can put them there (zone/shown.ts).
 */
export interface Seats {
  order: string[];
  init: Record<string, number>;
  tie?: Record<string, number>;
}

/** Gold a hero owes for what a step did (kit.ts Tactic `price`). The server takes it first, and refuses the whole step if it cannot be paid. */
export interface ZoneOwed {
  heroId: string;
  gold: number;
}

/** Things the server must carry out: what a player's own hero earned, from a won fight or a chest. */
export type ZoneEffect = {
  type: "grant";
  heroId: string;
  xp: number;
  resources: Resources;
  gold?: number;
  item?: ItemDef | null;
  blueprint?: string;
  furnishing?: FurnishingGrant;
  /** Put in the pack to drink or throw. */
  items?: Partial<Record<Throwable, number>>;
  /** A charter found in a bounty (charter.ts): it goes into the crew's case, not the hero's pack. */
  stone?: ZoneMod[];
};

/** A map cleared by a step: the heroes who were active in clearing it (zone/clearing.ts), and its tier. */
export interface ZoneCleared {
  heroes: string[];
  tier: number;
}

/**
 * `owed`: gold to take before the step counts. `fights`: each fight the step ended, all that was done in it, for the server to keep for the combat metrics (metrics.ts).
 * `cleared`: the map, if the step cleared it, and who was active in clearing it.
 */
export type ZoneStep = { ok: true; state: ZoneState; events: ZoneEvent[]; effects: ZoneEffect[]; owed?: ZoneOwed; fights: FightRecord[]; cleared?: ZoneCleared } | { ok: false; error: string };

/** What a client is sent: the zone, less its dice. */
/** `dark`: enemies in the fight that stand where the party cannot see them (those out of a fight are not sent at all). */
/** `loot`: of what there is to loot, each thing holds only what is in it for you (and for your party). */
/** `party`: the other heroes the player being told plays as well (their account's party), each a hero of their own. */
export type ZoneView = Omit<ZoneState, "rng" | "seed" | "strolls" | "tally" | "parked" | "clearing"> & { you: string; party?: string[]; dark?: string[] };
