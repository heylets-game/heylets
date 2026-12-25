// What an ability does, for either side (docs/combat-effects-design.md): who or where it reaches, how it lands on each,
// and what it does then. combat.ts useAbility carries out any spec for any user, whichever side wrote it (decision R8):
// it finds foes by the user's side, never the ability's. How big its numbers are is the user's side's own (numbers.ts).
//
// An enemy's ability is written as a spec (enemyabilities.ts, kept on its strike: kit.ts EnemyStrike `spec`). A hero's
// is its AbilityDef (its numbers and how they grow) and its Tactic (how it is aimed, how it lands and its effects), and
// specOfTactic builds a spec from them for each use, the hero's numbers grown. When a new thing an ability can do is
// wanted, it is an Effect here, carried out once in useAbility, for both sides.

import type { AbilityDef, Inflict } from "../content";
import type { Spread } from "./geometry";
import type { Drain } from "./unless";
import type { KinCall, TetherLook } from "./enemyabilities";
import type { ShantySong, SummonCall, SummonCalls, Tactic } from "./kit";
import type { Condition, CurseKind, FieldKind, FormKind, ShantyKind, SurfaceKind, Throwable, WeatherKind } from "./types";
import type { StatKey } from "@heylets/core";

/** An ability, as useAbility carries it out. */
export interface AbilitySpec {
  id: string;
  name: string;
  /** The AP it takes (decision C5: one field, either side's; ACTION_AP when its data does not say). */
  cost: number;
  /** Its user's turns it is not ready for after (0: whenever the AP allow). */
  cooldown: number;
  /** Who or where it reaches, and so who it lands on. */
  reach: Reach;
  /** How it lands on each it reaches. */
  lands: Landing;
  /** What it does besides its damage and what it leaves (Numbers), each at its own moment of the use (useAbility). */
  effects: Effect[];
  /** Using it is an attack that does harm: it spends a use of each spur its user carries (engine.ts attackMade; decision R4). */
  attack: boolean;
  /** Its user stays Unseen for it (going Unseen again, a pocket picked unseen): any other ability gives them away once it is done. */
  keepsUnseen?: boolean;
}

/**
 * Who or where an ability reaches. Of those it reaches, it lands only on foes of its user, unless it says it catches
 * allies (decision R6): ground it leaves hurts whoever stands on it all the same. Nobody `away` is ever caught.
 */
export type Reach =
  /** Nobody but its user, or nobody at all (a field round it, a dive, a strike at the ship, a call for help). */
  | { kind: "self" }
  /** One of its user's side (`range` away at most), or its user if none is named: what it does is for them. */
  | { kind: "ally"; range: number }
  /** Anyone but its user, of either side (`range` away at most): what it does is for them, with no roll. */
  | { kind: "one"; range: number }
  /** Every ally of its user standing in the fight within `range`, itself left out: heard round corners, needing no line (alliesReached). */
  | { kind: "allies"; range: number }
  /**
   * One target, `range` away at most: by hand if `melee`, after a leap to beside them first if `leap`. A `leap` of
   * "blink" is no leap but a vanishing and a coming back beside them (a Cutthroat's Shadowstep, combat.ts blinkLanding):
   * nothing between or below counts, and it draws no blows from whoever it leaves.
   */
  | { kind: "single"; range: number; melee: boolean; leap?: true | "blink" }
  /** A blow at every foe its user reaches from where it stands (and every crate beside it). */
  | { kind: "adjacent"; melee: boolean }
  /** A swing through the three hexes before its user, toward the hex aimed at: a blow at each one in them. */
  | { kind: "arc"; melee: boolean }
  /**
   * From its target to the next nearest foe within 2 and in sight of the last, `jumps` more times: a blow at each until
   * one does not get through, or, landing by a save, one blast on them all.
   */
  | { kind: "chain"; range: number; jumps: number; melee: boolean }
  /**
   * A burst: every foe within `range` of any hex of its user, at once, hidden or out of the fight. It reaches round
   * corners unless it says it needs `sight` of them (decision C4: one burst for both sides).
   */
  | { kind: "around"; range: number; sight?: boolean }
  /**
   * Everyone on the hexes of `spread`, aimed at a hex (combat.ts spreadOn): foes; or (`own`) its user's own side in the
   * fight, itself too; or (`all`) both, which an ability must say it does (decision R6: none does yet). With no
   * `spread`, the hex aimed at alone.
   */
  | {
      kind: "spread";
      spread?: Spread;
      catches: "foes" | "own" | "all";
      /** How far off the hex aimed at may be (an enemy's; a hero's is its Tactic's). */
      range?: number;
      /** On the hexes its user picked one by one (the aim's `hexes`: Star Cluster), in place of a `spread` round one hex. */
      picked?: true;
      /** Picked hexes, each the middle of a clump of this many (Tactic `clumps`: Meteor Shower). */
      clumps?: number;
    }
  /**
   * Hexes alone (`spread`, a rain's: weather.ts rainHexes, those its user laid one by one: `placed`, the aim's
   * `hexes`, or a constellation's: stars.ts constellationHexes), landing on nobody: what it does is laid on them, or on
   * whoever stands there, by its effects, with no roll and no save.
   */
  | { kind: "hexes"; spread?: Spread | "rain" | "placed" | "stars" }
  /**
   * A dash `range` hexes long through everyone in the way, its user coming to rest beyond (dashWay). `wide`: it sweeps a
   * band, catching everyone within that many hexes either side of the line too (1: a band three hexes wide).
   */
  | { kind: "dash"; range: number; wide?: number };


/** How an ability lands on each it reaches. */
export type Landing =
  /** A roll to hit against their defence. */
  | { kind: "hit" }
  /** Their save against it (against what it leaves, if it leaves anything), a success taking a weak hit. A blow at one rolls its damage after the save; a blast, once for all, before. */
  | { kind: "save" }
  /** It lands, with no roll. */
  | { kind: "sure" };

/** Something an ability does, besides its damage and what it leaves (both Numbers'). */
/** A knock harder than most (a push `knock`): `pct` percent more damage, and what it leaves on whoever takes it. */
export interface HardKnock {
  pct: number;
  leaves?: Inflict;
}

/** What moving someone by force grows with: one stat, or several, each point of one counting for its weight (combat.ts forceDamage). */
export type MovedBy = StatKey | Partial<Record<StatKey, number>>;

/** Whose side one an effect is for is on, from its user's: their `own`, or a `foe`. */
export type SideOf = "own" | "foe";

export type Effect =
  /**
   * Its user cuts into itself first, before anything it reaches is struck: `pct` per cent of its most HP (rounded, at
   * least 1), so the price keeps pace with it at every tier. Taken from no shield and no guard, never enough to fell it
   * (it is left on 1 at the least). Told as a hit on its user, from the ability itself (combat.ts useAbility: a
   * Fanatic's Blood Rite).
   */
  | { kind: "selfHarm"; pct: number }
  /** Left on its user once it has landed (AbilityDef `selfEffect`). */
  | { kind: "self"; inflict: Inflict }
  /** Its user may move `hexes` more this turn once it is done (a `stride` effect). */
  | { kind: "stride"; hexes: number }
  /** A shield its user sets before the blow, which counts toward it (a Bulwark Strike's, a Sturdy Blow's). */
  | { kind: "brace"; shield: number }
  /**
   * In place of a blow: a shove with Strength that drives them straight back up to `hexes`, Stunned against what nobody can
   * pass (combat.ts overwhelm). `byLanding` sets the hexes for a critical (`crit`) or a weak hit (`weak`: a miss short of a
   * natural 1, which without it is just a miss); one it leaves out is `hexes`, or for a weak hit nothing.
   */
  | { kind: "overwhelm"; hexes: number; stun: number; stat?: StatKey; byLanding?: { crit?: number; weak?: number } }
  /** In place of a blow: they save or are held, Slowed, or Stunned standing in water (Binding Kelp). */
  | { kind: "bind"; slowed: number; stunned: number }
  /** `n` more damage on one who is Wet. */
  | { kind: "vsWet"; n: number }
  /** Made with advantage: `n` more damage, and `pct` percent more of what it came to. */
  | { kind: "edge"; n?: number; pct?: number }
  /** `n` more damage while its user stands in water. */
  | { kind: "wading"; n: number }
  /** `pct` percent more of what it came to, on one who has `condition`, or who stands on a `surface` (a Webweaver's bite, on web). */
  | { kind: "against"; condition: Condition; surface?: undefined; pct: number }
  | { kind: "against"; surface: SurfaceKind; condition?: undefined; pct: number }
  /** More for the shield its user carries, `perShield` a point, but no more than `upTo` of the most the blow could roll without it (Bulwark Strike). */
  | { kind: "bulwark"; perShield: number; upTo: number }
  /** Its user grows back a share of what its blow tore off (unless.ts Drain). */
  | { kind: "drain"; drain: Drain }
  /** Lit by Guiding Light for `turns`, by a blow that gets through; with `save`, unless they save. */
  | { kind: "guide"; turns: number; save?: boolean }
  /** Dragged under (drowning.ts drown), by a blow that gets through, unless they save. */
  | { kind: "drown"; n: number }
  /** Taunted by its user for `rounds`, by a blow that gets through, unless they save. */
  | { kind: "goad"; rounds: number }
  /** One who is lit (Guiding Light), struck by a blow that gets through, catches a stack of Burning at `tick`. */
  | { kind: "kindle"; tick: number }
  /** A blow that gets through drenches whoever stands beside its target too: `share` of its damage (Numbers `part`), no roll to hit. */
  | { kind: "spray"; share: number; growth?: number }
  /** Fire is set where a blow that gets through struck, on every hex of a spread, and where it lands on a crate. */
  | { kind: "ignite" }
  /** `n` more damage for each of its user's side caught in it, itself aside (a Chorus). */
  | { kind: "chorus"; n: number }
  /** Whoever it gets through to is swept along its hexes, the far ones first, so the near ones have somewhere to go (a Tidal Wave). */
  | { kind: "sweep"; stat?: StatKey }
  /** The shock of a blow that gets through pulses out onto every other foe beside its target, `share` of it (a critical's too); a save makes it weak. */
  | { kind: "splash"; share: number; minGap: 0 | 1 }
  /** Fettered where they stand, on a save against it that fails (combat.ts fetter). */
  | { kind: "tether"; reach: number; turns: number; look?: TetherLook }
  /** Ground left where it lands: every hex of a spread, or where a blow that gets through struck (and, `underUser`, under its user too). */
  /** `aroundUser`: over an area, laid on its user's hex and every hex within that many of it, in place of the area (Low Tide). */
  | { kind: "ground"; surface: SurfaceKind; rounds: number; underUser?: boolean; aroundUser?: number }
  /**
   * Takes these surfaces off the ground it covers: every hex of an area (its user's own too, `underUser`), or where a blow
   * that gets through struck. Water a map was made with goes as well (a Grave Hulk's Desiccation dries it up).
   */
  | { kind: "clearGround"; surfaces: SurfaceKind[]; underUser?: true }
  /** Water freezes where a blow that gets through struck, or over every hex of a spread (surfaces.ts chill: Great Comet). */
  | { kind: "chill" }
  /**
   * Pushed `hexes` straight away from its user once it has landed (`save`: unless they save), `critFail` on a save
   * failed with a natural 1 (`hexes` unless said), and `onSave` on a save kept, bar a natural 20 (Stay Back!).
   * `aimed`: the way is picked by its user, along the straight line from the target through the hex aimed at (any
   * way round, between the six too, as a line ability's is: geometry.ts lineThrough), not away from them (Dashed Upon
   * the Rocks). `knock`: one that failed (or had no save to make) and is knocked into something on the way takes `pct`
   * percent more from the knock, and is left `leaves`.
   */
  | { kind: "push"; hexes: number; save?: boolean; critFail?: number; onSave?: number; stat?: StatKey; aimed?: boolean; knock?: HardKnock }
  /**
   * Thrown up into the air once it has landed (combat.ts launchUp), to come down on a hex within `range` of the middle of
   * the area, picked at random from those it could stand on, never the one it left: a fall of `levels` levels as it lands,
   * grown by its user's stats by `by` (each point of one worth its weight: forceDamage). One too heavy to move stays put.
   */
  | { kind: "launch"; range: number; levels: number; by?: MovedBy }
  /**
   * Dragged up to `hexes` straight toward its user once it has landed (combat.ts pull). `all`: as close to its user as the
   * way is open, whatever that is (a Dark Knight's Binding Chains), `hexes` then only what it is worth on a card.
   */
  | { kind: "pull"; hexes: number; stat?: StatKey; all?: boolean }
  /**
   * Once it has landed, its user backs away up to `hexes` hexes (a Giant Tarantula's Drag) and takes the one it landed on with
   * it, the two moving together and the target left beside them: each step the user takes, the target takes into the hex the
   * user has just left. No blows are drawn for either. It goes along whichever straight line of the six lets it go furthest
   * and leaves the target furthest from its own side's others (combat.ts dragLine), and stops at anything that bars either of
   * them (rock, a wall, someone in the way, an edge, a pit); one too heavy to be moved (`tooHeavy`) is not dragged at all.
   */
  | { kind: "drag"; hexes: number }
  /** Their pocket picked, once it has landed, for `gold`; used Unseen, there is no blow at all. */
  | { kind: "steal"; gold: number }
  /** Its user's side is inspired by it landing (engine.ts inspireNearest). */
  | { kind: "inspire" }
  /**
   * If it leaves `when` on the one it lands on, who did not have it before, every hero of its user's side (its user
   * too, never a creature called into the fight) within `range` of them who can see them laughs: a stack of `uses` on
   * them for each one who does (Tomfoolery: combat.ts laughAt).
   */
  | { kind: "laugh"; when: Condition; range: number; uses: "fumbling" | "inspired" }
  /** A curse laid on them once it has landed, for `rounds` (drowning.ts layCurse); `always`: whether it landed or not, a save made or a miss (Curse of Drowning). */
  | { kind: "curse"; condition: CurseKind; rounds: number; always?: boolean }
  /** Its user blinks to the hex aimed at once it is done, landed or not, if they can stand there. */
  /**
   * `leap`: not a blink but a leap through the air, as a Jump is (combat.ts leapTo): it lands only where a Jump could,
   * reaching `range`, and draws blows from whoever it leaps out of reach of (Momentum). `shieldPerHex`: its user is given
   * that much shield, added to any they have, for each hex it carried them (grown: "blink.shieldPerHex").
   */
  | { kind: "blink"; range: number; carry?: boolean; leap?: boolean; shieldPerHex?: number }
  /**
   * Its user runs to the hex aimed at, up to `hexes` of open ground away, by the way a walk would take (combat.ts scuttleWay):
   * across the ground, never over a wall or a drop as a blink goes, and it draws no blows from whoever it leaves the reach of
   * on the way (a Huntsman Spider's Skitter). `through`: nor does anyone in the way bar it. A walk like any other for what lies on the ground it crosses.
   */
  | {
      kind: "scuttle";
      hexes: number;
      /** It passes through hexes held by anyone, or full, never ending on one it has no room on. */
      through?: boolean;
      /**
       * It goes as one leap through the air, not a walk (told as a jump): the ground it passes over costs it nothing and does
       * nothing to it, and only where it lands is met (a Spitting Spider's Spring Back). It still draws no blows.
       */
      hop?: boolean;
      /** Ground left on every hex it passes over, from where it stood up to but not including where it comes down (placeSurface). */
      trail?: { surface: SurfaceKind; rounds: number };
      /** It is a retreat: the AI aims it at somewhere out of reach of whoever is beside its user, from where it can still strike (behaviours.ts retreat). */
      away?: boolean;
    }
  /** Its user and the one it is for trade places, drawing no blows (combat.ts swapPlaces); only one of `side`, if it says. */
  | { kind: "swap"; side?: SideOf }
  /** Its user blinks to the open hex beside the one it is for nearest where it stood (combat.ts besideSpot); only one of `side`, if it says. */
  | { kind: "beside"; side?: SideOf }
  /**
   * Every one of its user's side within `range` of where its user stood as they used it (before a leap took them off),
   * themselves aside, hit or miss: healed by its heal (Numbers `heals`, rolled for each) if it has one, and given
   * `tailwind` more movement for each AP on their next turn (Lead the Charge). `healsUser`: its user is healed too
   * (but given no Tailwind).
   */
  | { kind: "rouse"; range: number; tailwind?: number; healsUser?: boolean }
  /** Healed by `hp` at tier 1 (grown: Numbers `heals`), rolled for each. */
  | { kind: "heal"; hp: number }
  /** Frenzied for `attacks` attacks. */
  | { kind: "frenzy"; attacks: number }
  /** Its user carries a field round it (combat.ts raiseField). */
  | { kind: "field"; rounds: number; radius: number; field: FieldKind; /** It leaves whoever it catches Slowed for that turn. */ slows?: boolean }
  /** More of its kind come to stand beside it (summon.ts callKin). */
  | { kind: "summon"; call: KinCall }
  /**
   * It strikes the ship it is beside, from within `range` hexes of her deck: `hp` off her hull at tier 1 (grown: Numbers
   * `hull`), taking hold of her nearest mast for `grip` rounds.
   */
  | { kind: "hull"; hp: number; range: number; grip?: number }
  /** Weather laid over its hexes (weather.ts makeWeather). */
  | { kind: "weather"; weather: WeatherKind }
  /**
   * Once it has landed, a weather that blocks (WeatherRule `blocks`: a wall) is raised on hexes round the one it landed on
   * (combat.ts raiseBehind), as many of them as can hold it. `behind-arc`: the hex straight behind them, on the far side from
   * the one who used it, and the one either side of that which also touches them (`hexes` 3; 1: only the one behind). Whoever
   * stands on one is shoved a hex straight on, or, if that hex is not open, to a random open hex beside theirs; with no open
   * hex to go to (or too heavy to move) that hex gets no wall. `weak`: raised on a weak hit too, not only one that gets through.
   */
  | { kind: "raise"; weather: WeatherKind; shape: "behind-arc"; hexes: 1 | 3; weak?: true }
  /**
   * Every foe on its hexes saves, and whoever fails is Lured to its middle for `rounds` (their next turn starts with a
   * walk as near it as they can get: ai.ts luredStep). `image`: a weather left on its middle hex to show where (a siren).
   */
  | { kind: "lure"; rounds: number; image?: WeatherKind }
  /** Every foe on its hexes is marked with `condition` for `rounds` (Red Sky's omen); with `save`, only those that fail a save. */
  | { kind: "mark"; condition: Condition; rounds: number; save?: boolean }
  /** Water over its hexes, bar where a foe stands: that hex comes up burning (Unholy Waters). */
  | { kind: "unholy"; water: number; fire: number }
  /** Everyone of its user's side on its hexes healed by one roll (Numbers `heals`), the fallen got up with it; then water left for `water` rounds (Revitalizing Splash). */
  | { kind: "mendSplash"; water: number }
  /** Every foe on its hexes saves against one roll of its damage for a weak hit, with no roll to hit, and those that fail are lit for `guide` (the Constellation). */
  | { kind: "starStrike"; guide: number }
  /** Every lit foe struck by one roll of its damage, the lights put out first (New Moon: stars.ts litFoes). */
  | { kind: "newMoon" }
  /** Help called to the hex aimed at (summon.ts summonCall). */
  | { kind: "callAlly"; call: SummonCall; calls?: SummonCalls }
  /** A course charted to the hex aimed at, for `rounds`: the mark, and movement toward it for its user's side. */
  | { kind: "chart"; rounds: number }
  /** Healed by its user's heal (Numbers `healAmount`), `wet` more standing in water; `echo`: the same heal again as their next `echo` turns start. */
  | { kind: "mend"; wet?: number; echo?: number }
  /** Every other ally beside the one it is for healed by `base`, grown (`growth`: how much of the growth it keeps). */
  | { kind: "ripple"; base: number; growth?: number }
  /** Every ally within `range` of its user healed by its heal. */
  | { kind: "soothe"; range: number }
  /** Every foe beside the one it is for struck by one roll of its damage and lit for `guide`; then Starfire (`north_star`) on them for `rounds`, its Burning at `tick`. */
  | { kind: "northStar"; rounds: number; guide: number; tick?: number }
  /** Its heal over again each turn for `rounds`, as regeneration, not a heal (Aqueous Regeneration). */
  | { kind: "regen"; rounds: number }
  /** Starfire (`north_star`) on the one it is for, for `rounds`, its Burning at `tick` (St. Elmo's Fire). */
  | { kind: "starlit"; rounds: number; tick?: number }
  /** Its user Poisoned for `rounds` (Drink Deeply). */
  | { kind: "sicken"; rounds: number }
  /** A shield on its user, `perFoePct` percent more of it for each foe beside them (Stand Strong). */
  | { kind: "standStrong"; shield: number; perFoePct: number }
  /** Coral Armor on the one it is for. */
  | { kind: "coralArmor"; rounds: number; defence: number; thorns: number }
  /**
   * A shanty struck up by its user (song.ts), what it does for those who join it as `song`. `heal`: what it mends
   * everyone in it by as its user's turn starts; `join`: what it mends whoever joins it by, there and then (a
   * Revitalizing Shanty's, carried on the song).
   */
  | { kind: "shanty"; shanty: ShantyKind; song?: ShantySong; heal?: number; join?: number }
  /** A condition round its user (`heal`: what it heals by). */
  | { kind: "aura"; condition: Condition; rounds: number; heal?: number }
  /** Inspired, for `uses` rolls. */
  | { kind: "steady"; uses: number }
  /** `n` more movement for each AP, now for one mid-turn, else on their next. */
  | { kind: "tailwind"; n: number }
  /** Vigor on the one it is for: `ap` more AP as each of their next `turns` turns starts (AP_MAX at most, as ever), alongside any Vigor they have (Go for it!, Imbue Vigor). */
  | { kind: "vigor"; ap: number; turns: number }
  /**
   * Motes of Light: `uses` of them on the one it is for and on its user, in place of any they have left. Each is spent
   * on the first foe an ability of its bearer's damages, `damage` more to that one (engine.ts BLOW_BONUSES).
   */
  | { kind: "motes"; uses: number; damage: number }
  /**
   * The one it is for is changed into `form` (kit.ts FORMS) for `rounds` of their turns: `hp` of its own that blows take
   * first, Defence `defence` in place of their own and `saves` more on saves, and the form's abilities in place of their
   * own (forms.ts takeForm).
   */
  | { kind: "form"; form: FormKind; rounds: number; hp: number; defence: number; saves: number }
  /** A shield on the one it is for, and Resolute (advantage) for `saves` of their saves (Ice Armor). */
  | { kind: "ward"; shield: number; saves?: number }
  /** A shield on every ally within `range` of its user (itself too), more standing in water. */
  | { kind: "shieldAllies"; range: number; shield: number; water?: number; waterPct?: number }
  /** Every debuff lifted off the one it is for (engine.ts DEBUFFS). */
  | { kind: "cleanse" }
  /** Every debuff lifted, and the ground that hinders cleared between its user and them (Show the Way). */
  | { kind: "clearWay" }
  /** Every foe within `range` of its user Taunted by them for `rounds`. */
  | { kind: "taunt"; range: number; rounds: number }
  /** Every ally within `range` of its user Rallied for `rounds`, `pct` percent more to their next harm. */
  | { kind: "rally"; range: number; rounds: number; pct: number }
  /** Every ally within `range` of its user Unseen for `rounds`. */
  | { kind: "hide"; range: number; rounds: number }
  /** `count` of `item` put in the pack of the one it is for, for `rounds` of their turns: used before their own, and thrown with its user's numbers (Contraband). */
  | { kind: "smuggle"; item: Throwable; rounds: number; count: number }
  /** It goes under and comes up across the ship (voyage.ts diveSpot). */
  | { kind: "dive" }
  /**
   * The ground round it shakes by its damage, and heaves again as its next turn begins (weather.ts makeQuake): by
   * `aftershock.damage` at tier 1 (grown: Numbers `aftershock`), leaving its `saveOr`.
   */
  | { kind: "quake"; aftershock: { damage: number; saveOr?: Inflict } };

/** The shape an ability (its spec, or an enemy's as written) covers round the hex it is aimed at (a `spread` reach), if it has one. */
export const spreadOf = (spec: { readonly reach: Reach } | undefined): Spread | undefined => (spec?.reach.kind === "spread" ? spec.reach.spread : undefined);

/** Whether an ability is a dash through whoever is in the way (a `dash` reach). */
export const dashes = (spec: { readonly reach: Reach }): boolean => spec.reach.kind === "dash";

/** How many hexes either side of its line a dash also catches (a `dash` reach's `wide`): 0 for a plain line, or an ability that does not dash. */
export const dashWide = (spec: { readonly reach: Reach }): number => (spec.reach.kind === "dash" ? spec.reach.wide ?? 0 : 0);

/** The hexes an ability runs its user (a `scuttle` effect), or 0 for one that does not: how far it may be aimed. */
export const scuttleHexes = (spec: { readonly effects?: readonly Effect[] }): number => effectOf(spec, "scuttle")?.hexes ?? 0;

/** Whether an ability is a leap at one target, to beside them, before the blow (a `single` reach with `leap`). */
export const leapsAt = (spec: { readonly reach: Reach }): boolean => spec.reach.kind === "single" && !!spec.reach.leap;
/** Whether that leap is a blink: gone and back beside them, crossing nothing (Reach `single` `leap` "blink"). */
export const blinksAt = (spec: { readonly reach: Reach }): boolean => spec.reach.kind === "single" && spec.reach.leap === "blink";

/** The effect of `kind` an ability has (its spec, or an enemy's as written), if it has one. */
export const effectOf = <K extends Effect["kind"]>(spec: { readonly effects?: readonly Effect[] } | null | undefined, kind: K): Extract<Effect, { kind: K }> | undefined =>
  spec?.effects?.find((e): e is Extract<Effect, { kind: K }> => e.kind === kind);

/**
 * The order an ability's effects are kept in, whatever order its data writes them in: what comes before the blow and in
 * place of one, what the moment adds to it, what a blow that gets through does, what it does once it has landed, the
 * one-offs, what it does for its own side, and last what it does to its user. Two effects of a kind keep their order.
 */
export const EFFECT_ORDER: readonly Effect["kind"][] = [
  "selfHarm", "brace", "overwhelm", "bind", "vsWet", "edge", "wading", "against", "bulwark", "drain",
  "guide", "drown", "goad", "kindle", "spray", "splash", "tether", "ignite", "weather", "raise", "mark", "unholy", "mendSplash", "chorus", "sweep", "ground", "chill", "clearGround",
  "push", "launch", "pull", "drag", "lure", "steal", "inspire", "laugh", "curse", "rouse", "scuttle", "blink", "swap", "beside",
  "starStrike", "newMoon", "callAlly", "chart", "frenzy", "field", "summon", "heal", "hull", "dive", "quake",
  "mend", "ripple", "soothe", "northStar", "regen", "starlit", "sicken", "standStrong", "coralArmor", "shanty", "aura", "steady", "tailwind", "vigor", "motes",
  "form", "ward", "shieldAllies", "cleanse", "clearWay", "taunt", "rally", "hide", "smuggle",
  "self", "stride",
];
const ORDER_AT = new Map(EFFECT_ORDER.map((k, i) => [k, i]));

/** The effects that move someone: with the stat of the ability that does it, which a contest of it, or its knock, grows with. */
const MOVED_BY_STAT: ReadonlySet<Effect["kind"]> = new Set(["overwhelm", "sweep", "push", "pull"]);

/** The shape a hero's ability lands on, as it is aimed (Tactic `shape`, `radius`, `length`, `cluster`), if it is one of those every side's can take (Spread). */
export function aimSpread(tactic: Tactic): Spread | undefined {
  if (tactic.cluster) return { shape: "cluster", size: tactic.cluster };
  switch (tactic.shape) {
    case "blast":
      return { shape: "blast", radius: tactic.radius ?? 1 };
    // Round the user, their own hex left out: it is thrown at the enemy, and no enemy ever stands there.
    case "burst":
      return { shape: "burst", radius: tactic.radius ?? 1 };
    case "line":
      return { shape: "line", length: tactic.length ?? 3, ...((tactic.width ?? 1) > 1 ? { width: tactic.width } : {}) };
    case "adjacent":
      return { shape: "adjacent" };
    case "arc":
      return { shape: "arc" };
    case "cone":
      return { shape: "cone", rows: tactic.length ?? 3 };
  }
  return undefined;
}

/** What is laid over the hexes a hero aims at, landing on nobody: its reach is those hexes (a `hexes` reach). */
const LAID_ON_HEXES: readonly Effect["kind"][] = ["mendSplash", "mark", "unholy"];
/** What its user does where they aim, landing on nobody: its reach is its user (a `self` reach), whatever its aim. */
const DONE_BY_USER: readonly Effect["kind"][] = ["callAlly", "chart", "newMoon"];

/**
 * Who or where a hero's ability reaches, from how it is aimed (its Tactic `shape` and the rest) and what it does. A
 * hero aims at a hex for some that reach nobody there: weather, a splash, Red Sky and Unholy Waters lay something on
 * the hexes, the Constellation on the stars it links, and a summon, a chart and New Moon are done by their user. Every
 * area catches foes only (decision R6).
 *
 * How a hero aims (Tactic `shape`, `range` and the rest: what the fight screen lights up and lets them pick) is not
 * the same as what it reaches: a summon is aimed at a hex but done by its user. So a hero's tactic keeps its aim, and
 * its reach is worked out from it here.
 */
export function reachOfTactic(t: Tactic): Reach {
  // Foes picked one by one (Star Cluster): each saves, as in any area; hexes laid one by one (Stone Wall): laid on.
  if (t.shape === "placed") {
    if (t.clumps) return { kind: "spread", catches: "foes", picked: true, clumps: t.clumps };
    return t.picks === "foes" ? { kind: "spread", catches: "foes", picked: true } : { kind: "hexes", spread: "placed" };
  }
  const weather = effectOf(t, "weather")?.weather;
  if (weather) return { kind: "hexes", spread: weather === "rain" ? "rain" : aimSpread(t) };
  if (effectOf(t, "starStrike")) return { kind: "hexes", spread: "stars" };
  if (LAID_ON_HEXES.some((k) => effectOf(t, k))) return { kind: "hexes", spread: aimSpread(t) };
  if (DONE_BY_USER.some((k) => effectOf(t, k))) return { kind: "self" };
  const melee = t.reach === "melee";
  if (t.shape === "single") return { kind: "single", range: t.range, melee, ...(melee && t.leap ? { leap: true } : {}) };
  if (effectOf(t, "sweep")) return { kind: "spread", spread: aimSpread(t), catches: "foes" };
  switch (t.shape) {
    case "adjacent":
      return { kind: "adjacent", melee };
    case "arc":
      return { kind: "arc", melee };
    case "chain":
      return { kind: "chain", range: t.range, jumps: t.jumps ?? 0, melee };
    case "burst":
      return { kind: "around", range: t.radius ?? 1, ...(t.sight ? { sight: true } : {}) };
    case "blast":
    case "line":
    case "cone":
      return { kind: "spread", spread: aimSpread(t), catches: "foes" };
    case "ally":
      return { kind: "ally", range: t.range };
    case "unit":
      return { kind: "one", range: t.range };
  }
  return { kind: "self" };
}

/**
 * A hero's ability, as a spec: built for each use, from the hero's own tactic (grown: abilityscale.ts tacticFor), and
 * reaching as `reach` says (reachOfTactic, unless it is aimed at a crate). Its effects are its tactic's, with its AbilityDef's own (a `drain`, a `selfEffect`, the
 * `stat` what it moves someone with goes by), in EFFECT_ORDER.
 */
export function specOfTactic(def: AbilityDef, tactic: Tactic, reach: Reach = reachOfTactic(tactic)): AbilitySpec {
  const own: Effect[] = [];
  if (def.drain) own.push({ kind: "drain", drain: def.drain });
  if (def.selfEffect) own.push({ kind: "self", inflict: def.selfEffect });
  const effects = [...(tactic.effects ?? []), ...own]
    .map((e): Effect => (def.stat && MOVED_BY_STAT.has(e.kind) ? ({ ...e, stat: def.stat } as Effect) : e))
    .sort((x, y) => (ORDER_AT.get(x.kind) ?? 0) - (ORDER_AT.get(y.kind) ?? 0));
  return {
    id: def.id,
    name: def.name,
    cost: tactic.cost,
    cooldown: tactic.cooldown ?? 0,
    reach,
    lands: { kind: tactic.lands ?? "hit" },
    effects,
    attack: !!def.damage,
    ...(effects.some((e) => e.kind === "hide" || e.kind === "steal") ? { keepsUnseen: true } : {}),
  };
}
