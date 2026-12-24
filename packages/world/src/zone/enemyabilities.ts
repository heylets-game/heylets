// What an enemy can do in a fight: its abilities, a pool of their own, apart from the heroes' (content.ts
// ABILITIES). An enemy kind starts with a list of them (content.ts ENEMIES `abilities`), and each enemy carries its
// own copy (`Unit.abilities`), so one enemy can be given more, or fewer, than the rest of its kind.
//
// An ability's numbers are its own: how hard it hits and its potency at tier 1, how its numbers grow with tier
// (`scales`), before the edge every enemy has (kit.ts ENEMY_EDGE) and the map's modifiers are added (kit.ts
// enemyStrikes). Nothing about it is tied to a kind, so any enemy can be given any of them.

import { DRAIN_TURNS, VENOM_TURNS, VISAGE_TURNS, type Element, type ByLanding, type Inflict } from "../content";
import type { Effect, Landing, Reach } from "./spec";
import type { Spread } from "./geometry";

/**
 * A call for more of its side (a `summon` effect): how many of what kind, the most it has out at once (none: no
 * limit), and how many of that kind may already stand on a hex it calls one onto (none: it must be empty), so long as
 * there is room on it (geometry.ts HEX_ROOM). Empty hexes are used first.
 */
export interface KinCall {
  kind: string;
  count: number;
  most?: number;
  share?: number;
  /**
   * Flung, not called beside it: each lands on an open hex of dry ground within `reach` hexes of it, picked at random
   * (a Kraken tossing a squid up onto her deck, anywhere on it). `most` still holds: no more than that out at once.
   */
  onto?: { reach: number };
  /** What each one that would come is worth to its caller's mind (behaviours.ts `summon`): KIN_WORTH when not said. More for a call that is dear or rare, so it is made whenever it can be. */
  worth?: number;
}

/**
 * How a hold that fetters someone is drawn (a `tether` effect): a chain to a stake driven in where they stand
 * (a Haunt's Ghastly Fetter, the default), or the arm of whoever holds them coiled round them (a Kraken's Constrict).
 */
export type TetherLook = "chain" | "coil";

/**
 * An enemy's ability, written as what it does (a spec, spec.ts: who or where it reaches, how it lands, its effects)
 * with its numbers beside it: how hard it hits and how sure it is at tier 1, what it leaves, and how they grow with
 * tier (`scales`). kit.ts abilityStrikes grows the numbers for each enemy's tier, and the effects that carry one (a
 * mending's `hp`, a strike at the hull's, an aftershock's `damage`) are grown there too (kit.ts EnemyStrike).
 */
export interface EnemyAbilityDef {
  id: string;
  /** What its hits are made of, if more than a blow (content.ts Element). */
  element?: Element;
  /** What it is called in the fight's log and on the enemy's card. */
  name: string;
  /**
   * Who or where it reaches (spec.ts Reach): one hero by hand (BY_HAND), a shot (`shot`), a leap at one (`leapAt`),
   * everyone round it (`around`), the hexes of a shape it is aimed at (`onto`; its own side's, `ownOnto`), a dash
   * (`dashUpTo`), its own side round it (`allies`), or nobody (ALONE: a field, a call for more, a dive, a quake, a
   * strike at the ship).
   */
  reach: Reach;
  /** How it lands on each it reaches: a roll to hit (HIT), their save (SAVE: a weak hit on a success), or sure (SURE). */
  lands: Landing;
  /** What it does besides its damage and what it leaves (spec.ts Effect), in order. None: nothing more. */
  effects?: Effect[];
  /** How hard it hits at tier 1, before edge: grown by `scales.damage`, then turned into a range (rules.ts rangeFor). 0: it does no harm (a shove). */
  damage: number;
  /**
   * How sure and how strong it is, before tier and edge: added to its roll to hit, and what saves against what it
   * leaves are made against (kit.ts strikeDc).
   */
  potency: number;
  /**
   * Whom it would rather aim at, where it has a choice (behaviours.ts): "far", the hero furthest from its user, each hex past
   * the first worth FAR_SHARE more (a Dark Knight's Binding Chains, for hauling in whoever stands back).
   */
  prefers?: "far";
  /** Action Points it takes: ACTION_AP (kit.ts) when not said. */
  cost?: number;
  /** Its user's turns it is not ready for after it is used, as a hero's cooldowns are (kit.ts Tactic). None: every turn. */
  cooldown?: number;
  /** Left on a hero it gets through to, unless they save (a burst: on one who fails to brace). */
  saveOr?: Inflict;
  /** What it leaves by how its roll to hit landed, besides `saveOr` (content.ts ByLanding). */
  byHit?: ByLanding;
  /** What it leaves by how the hero saved, in place of `saveOr`: a lesser share of it on one who made it (Savage Bite), a worse one on a natural 1. */
  bySave?: ByLanding;
  /**
   * Not something it does but something it is (a Haunt's Terror Aura): every one of the other side within `radius` hexes
   * of it, while it stands in a fight, makes every save with disadvantage (engine.ts saveRoll). It is never used, takes no
   * turn and no AP, and nothing else of the ability counts.
   */
  aura?: { radius: number; saves: "disadvantage" };
  /**
   * What becomes of it while it, or any of its own group (a Kraken's arms), has hold of the ship (a `hull` effect's
   * `grip`, while it lasts): "never", not used at all; "rail", used only at someone at her rail (a deck hex beside the
   * sea); or `range`, reaching that far instead, as a Kraken hauled up onto her rail by its arms on her mast bites right
   * across her deck (EnemyDef `climbs`).
   */
  whileGripping?: "never" | "rail" | { range: number };
  /**
   * How much its user favours it, beside its other abilities: a multiplier on what it is worth (ai.ts bestAttack). What it
   * is worth is flat for each one it lands on (behaviours.ts HIT_WORTH), so this alone says how it compares with the
   * others: a harder blow that should be favoured for it has to have a higher weight. The same at every tier.
   */
  weight: number;
}

/** How far an attack on every hero reaches out from the enemy making it, unless it says (`around`). */
export const ENEMY_BURST = 2;

/** The share of a blow that splashes onto each other hero beside its target (the SPLASH effect). */
export const SPLASH_SHARE = 0.5;

/** A blow by hand at one hero beside it. */
export const BY_HAND: Reach = { kind: "single", range: 1, melee: true };
/** A shot at one hero up to `range` off: it needs a clear line. */
export const shot = (range: number): Reach => ({ kind: "single", range, melee: false });
/**
 * A leap at one hero up to `range` off: one beyond arm's reach (but in range, and in sight) it springs at, landing on an
 * open hex beside them, and then it strikes as a blow by hand (combat.ts lungeLanding).
 */
export const leapAt = (range: number): Reach => ({ kind: "single", range, melee: true, leap: true });
/**
 * A blink at one hero up to `range` off, in sight: it is gone, and back on an open hex beside them, then strikes as a
 * blow by hand. As a leap, but nothing in between or below counts, and it draws no blows going (combat.ts blinkLanding).
 */
export const blinkAt = (range: number): Reach => ({ kind: "single", range, melee: true, leap: "blink" });
/**
 * Every hero round it within `range` (ENEMY_BURST when not said), each saving for a weak hit; one that does no harm
 * (`damage` 0) has them save against its `saveOr` instead. It reaches round corners, unless it needs `sight` of them.
 */
export const around = (range = ENEMY_BURST, sight?: boolean): Reach => ({ kind: "around", range, ...(sight ? { sight } : {}) });
/**
 * The hexes of `spread`, aimed at a hex up to `range` off (combat.ts spreadOver), not at anyone: no roll to hit, but
 * everyone of the other side on them saves, taking a weak hit on a success and its `saveOr` on a failure. Ground it
 * leaves is left on all of them. The shapes: `cluster`, that many hexes together round the hex aimed at (7: it and the
 * ring round it); `blast`, every hex within `radius` of it; `sweep`, a wide swing at the hero beside it, carrying on
 * through `rows` rows of three hexes; `cone`, `rows` rows long, out from its user toward the hex aimed at; `line`, a
 * straight line `length` hexes long from its user toward it (stopped by rock and the map's edge, on through whoever
 * is on it).
 */
export const onto = (spread: Extract<Spread, { shape: "cluster" | "blast" | "sweep" | "cone" | "line" }>, range?: number): Reach => ({ kind: "spread", spread, catches: "foes", ...(range !== undefined ? { range } : {}) });
/** The hexes of `spread`, aimed at a hex up to `range` off with a clear line: every one of its own side standing on them, itself too. */
export const ownOnto = (spread: Spread | undefined, range: number): Reach => ({ kind: "spread", ...(spread ? { spread } : {}), catches: "own", range });
/**
 * A dash: it throws itself straight at the hex it is aimed at, up to `range` hexes (combat.ts dashWay), on through
 * whoever is in the way, and comes to rest on the furthest hex of that line it can stand on. Every one of the other side
 * it passes through saves. It is too quick to draw blows from whoever it leaves the reach of. `wide`: a band, not a line:
 * everyone within that many hexes either side of the line saves too (`dashUpTo(4, { wide: 1 })`: four long, three wide).
 */
export const dashUpTo = (range: number, opts: { wide?: number } = {}): Reach => ({ kind: "dash", range, ...(opts.wide ? { wide: opts.wide } : {}) });
/** Every ally of its user in the fight (not itself) within `range` hexes of it, heard round corners: aimed at nobody. */
export const allies = (range: number): Reach => ({ kind: "allies", range });
/** Nobody: what it does is its user's own, or the ground's, or the ship's (a field, a call for more, a dive, a quake). */
export const ALONE: Reach = { kind: "self" };
/** A roll to hit. */
export const HIT: Landing = { kind: "hit" };
/** Their save, a success taking a weak hit. */
export const SAVE: Landing = { kind: "save" };
/** No roll: it lands. */
export const SURE: Landing = { kind: "sure" };
/** When it lands, its shock pulses out: every other hero beside the target takes SPLASH_SHARE of the blow too, or a weak share if they save. */
export const SPLASH: Effect = { kind: "splash", share: SPLASH_SHARE, minGap: 1 };

export const ENEMY_ABILITIES: Record<string, EnemyAbilityDef> = {
  // An attack that does no harm: on a hit, the hero beside it goes a hex back, over a drop or into a pit if that is
  // what is behind them (they roll to catch the edge). It is only worth it to an enemy where there is an edge. Once a turn.
  shove: { id: "shove", name: "Shove", reach: BY_HAND, lands: HIT, effects: [{ kind: "push", hexes: 1 }], damage: 0, potency: 3, cost: 1, cooldown: 1, weight: 1 },
  wobble: { id: "wobble", name: "Wobble", reach: BY_HAND, lands: HIT, damage: 1, potency: 0, weight: 0.3 },
  slash: { id: "slash", name: "Slash", reach: BY_HAND, lands: HIT, damage: 8, potency: 3, weight: 1.05 },
  cheap_shot: { id: "cheap_shot", name: "Cheap Shot", reach: BY_HAND, lands: HIT, damage: 8, potency: 3, saveOr: { effect: "bleeding" }, cooldown: 3, weight: 2.15 },
  wolf_bite: { id: "wolf_bite", name: "Bite", reach: BY_HAND, lands: HIT, damage: 6, potency: 3, weight: 0.8 },
  // A dire wolf's opener: it throws its whole weight at one hero, jaws first, to bring them down. It springs again
  // once it has its breath back, and bites in between. It springs from up to 3 hexes off, landing beside its target.
  wolf_lunge: { id: "wolf_lunge", name: "Lunge", reach: leapAt(3), lands: HIT, damage: 6, potency: 3, saveOr: { effect: "prone", turns: 1 }, cooldown: 2, weight: 1.65 },
  rending_swipe: { id: "rending_swipe", name: "Rending Swipe", reach: BY_HAND, lands: HIT, damage: 15, potency: 4, saveOr: { effect: "bleeding" }, weight: 1.9 },
  // A cave bear's favourite: it rears and comes down with its whole weight. Slow to wind up (most of its turn), but
  // whoever it lands on is left reeling, with less to do on their next turn.
  bear_maul: { id: "bear_maul", name: "Maul", reach: BY_HAND, lands: HIT, damage: 15, potency: 4, saveOr: { effect: "reeling", turns: 1, amount: 2 }, cost: 3, cooldown: 3, weight: 3.75 },
  // A Snow Bear's blizzard: for three of its turns a storm of snow whirls round it, a hex deep. Whoever starts a turn in
  // it, or first steps into it in a turn, is cut by the ice in it, and must save or be left reeling (an AP short).
  blizzard_aura: { id: "blizzard_aura", name: "Blizzard Aura", reach: ALONE, lands: SURE, effects: [{ kind: "field", rounds: 3, radius: 1, field: "blizzard_aura" }], damage: 3, potency: 3, saveOr: { effect: "reeling", turns: 1, amount: 1 }, cooldown: 4, weight: 2 },
  // An ogre's everyday blow: the club comes down on one hero so hard that whoever stands beside them is battered too.
  club_smash: { id: "club_smash", name: "Club Smash", reach: BY_HAND, lands: HIT, effects: [SPLASH], damage: 16, potency: 3, weight: 2 },
  // An ogre's favourite: it stamps the ground and the whole crew round it is thrown about and left slow on their feet.
  // It needs a few turns to gather itself for another.
  slam: { id: "slam", name: "Slam", reach: around(), lands: SAVE, damage: 13, potency: 3, saveOr: { effect: "slowed", turns: 2 }, cooldown: 4, weight: 2.45 },
  rake: { id: "rake", name: "Rake", reach: BY_HAND, lands: HIT, damage: 9, potency: 4, saveOr: { effect: "bleeding" }, weight: 1.15 },
  // A troll's throw at whoever keeps away: a rock heavy enough to leave them reeling. It has to find another first.
  hurl_rock: { id: "hurl_rock", name: "Hurl Rock", reach: shot(5), lands: HIT, damage: 8, potency: 3, saveOr: { effect: "reeling", turns: 1, amount: 2 }, cooldown: 2, weight: 1.05 },
  // A troll's quick bite, its teeth in whoever is beside it: what it tears off, it grows back half of.
  chomp: { id: "chomp", name: "Chomp", reach: BY_HAND, lands: HIT, effects: [{ kind: "drain", drain: { share: 0.5, unless: [{ has: "burning" }] } }], damage: 8, potency: 3, cost: 1, cooldown: 2, weight: 1.05 },
  // A Shambler's slam: both root-club arms come down together on one hero, hard enough to knock them off their feet.
  root_slam: { id: "root_slam", name: "Root Slam", reach: BY_HAND, lands: HIT, damage: 15, potency: 4, saveOr: { effect: "prone", turns: 1 }, weight: 1.9 },
  // A Shambler's wall: a vine lashes out at a hero up to 3 hexes off, and on a hit (a weak one too) roots burst up in an arc behind them,
  // three hexes that nobody can pass for a few rounds, to bar their way back. Anyone standing where the wall rises is shoved clear.
  wall_of_vines: { id: "wall_of_vines", name: "Wall of Vines", reach: shot(3), lands: HIT, effects: [{ kind: "raise", weather: "vines", shape: "behind-arc", hexes: 3, weak: true }], damage: 8, potency: 3, cost: 2, cooldown: 3, weight: 1.9 },
  // A Shambler's tendrils: for three of its turns they writhe out round it, a hex deep. Whoever starts a turn in them, or
  // first steps into them in a turn, must save against their lash.
  lashing_tendrils: { id: "lashing_tendrils", name: "Lashing Tendrils", reach: ALONE, lands: SAVE, effects: [{ kind: "field", rounds: 3, radius: 1, field: "lashing_tendrils" }], damage: 6, potency: 4, cost: 2, cooldown: 4, weight: 2 },
  dark_bolt: { id: "dark_bolt", name: "Dark Bolt", reach: shot(5), lands: HIT, damage: 9, potency: 4, weight: 2.25 },
  immolate: { id: "immolate", element: "fire", name: "Immolate", reach: onto({ shape: "cluster", size: 4 }, 5), lands: SAVE, effects: [{ kind: "ground", surface: "fire", rounds: 2 }], damage: 9, potency: 2, saveOr: { effect: "burning" }, cooldown: 3, weight: 1.7 },
  beatdown: { id: "beatdown", name: "Beatdown", reach: BY_HAND, lands: HIT, damage: 14, potency: 3, saveOr: { effect: "prone", turns: 1 }, weight: 1.75 },
  great_cleave: { id: "great_cleave", name: "Great Cleave", reach: onto({ shape: "sweep", rows: 2 }), lands: SAVE, damage: 11, potency: 3, cooldown: 4, weight: 2.05 },
  battering_ram: { id: "battering_ram", name: "Battering Ram", reach: BY_HAND, lands: HIT, effects: [{ kind: "push", hexes: 3 }], damage: 8, potency: 4, cooldown: 2, weight: 2.15 },
  // A squid's (content.ts): from the water, at whoever is on deck within reach. It leaves them Fumbling.
  ink_spit: { id: "ink_spit", name: "Ink Spit", reach: shot(5), lands: HIT, damage: 6, potency: 3, saveOr: { effect: "fumbling" }, weight: 1.65 },
  // And at anyone beside it at the rail: a tentacle across the deck.
  lash: { id: "lash", name: "Lash", reach: BY_HAND, lands: HIT, damage: 8, potency: 3, weight: 1.05 },
  // ---- the kraken ----
  // Its beak, at whoever stands nearest the rail it has hold of: a terrible bite that tears.
  crushing_beak: { id: "crushing_beak", name: "Crushing Beak", reach: shot(4), lands: HIT, damage: 16, potency: 5, saveOr: { effect: "bleeding", stacks: 2 }, bySave: { weak: { effect: "bleeding" } }, whileGripping: { range: 6 }, weight: 4 },
  // A cloud of ink blown across the deck: everyone under it saves or fumbles their next blows.
  ink_cloud: { id: "ink_cloud", name: "Ink Cloud", reach: onto({ shape: "cluster", size: 7 }, 6), lands: SAVE, damage: 5, potency: 4, saveOr: { effect: "fumbling" }, cooldown: 3, weight: 1.05 },
  // Its arms tighten round her: her timbers groan and give. Nobody aboard is struck, but the ship is.
  crushing_hold: { id: "crushing_hold", name: "Crushing Hold", reach: ALONE, lands: SURE, effects: [{ kind: "hull", hp: 6, range: 4 }], damage: 0, potency: 0, cooldown: 2, weight: 2.25 },
  // An arm across the deck at whoever is within its reach.
  arm_lash: { id: "arm_lash", name: "Lash", reach: shot(4), lands: HIT, damage: 9, potency: 4, weight: 1.15 },
  // An arm lands across her deck and wraps round her mast, her timbers groaning: and there it is, in reach of anyone
  // beside the mast, until it lets go.
  mast_grip: { id: "mast_grip", name: "Mast Grip", reach: ALONE, lands: SURE, effects: [{ kind: "hull", hp: 2, range: 4, grip: 2 }], damage: 0, potency: 0, cooldown: 4, weight: 1.3 },
  // An arm wraps round a hero and holds them where they stand.
  constrict: { id: "constrict", name: "Constrict", reach: shot(3), lands: HIT, effects: [{ kind: "tether", reach: 0, turns: 2, look: "coil" }], damage: 6, potency: 4, saveOr: { effect: "slowed", turns: 1 }, cooldown: 2, weight: 1.65 },
  volley: { id: "volley", name: "Volley", reach: shot(6), lands: HIT, damage: 8, potency: 4, weight: 1.05 },
  // ---- the cutthroat ----
  // Its everyday blow: a knife in, quick and close, as hard as a Bandit's Slash.
  stab: { id: "stab", name: "Stab", reach: BY_HAND, lands: HIT, damage: 8, potency: 3, weight: 1.05 },
  // It is gone, and back beside someone up to 3 hexes off with the knife already going in. It needs a few turns to slip
  // away again. As hard as its Stab.
  shadowstep: { id: "shadowstep", name: "Shadowstep", reach: blinkAt(3), lands: HIT, damage: 8, potency: 3, cooldown: 3, weight: 2.15 },
  // ---- the scarred wolf ----
  // Its Bite worrying the target open: harder than a Dire Wolf's, and every hit leaves the wound Festering for 2 turns
  // (no save), so the target gets half the healing.
  festering_bite: { id: "festering_bite", name: "Festering Bite", reach: BY_HAND, lands: HIT, damage: 10, potency: 3, byHit: { full: { effect: "festering", turns: 2 }, crit: { effect: "festering", turns: 2 } }, cooldown: 3, weight: 1.65 },
  // ---- the giant wolverine ----
  // A crushing bite, heavier than a Cave Bear's maul but not as heavy: whoever it hits saves or is Slowed for 2 turns.
  wolverine_maul: { id: "wolverine_maul", name: "Crushing Maul", reach: BY_HAND, lands: HIT, damage: 13, potency: 4, saveOr: { effect: "slowed", turns: 2 }, weight: 1.9 },
  // A quick rake that does only a little harm (as light as the Dark Knight's Binding Chains): each hit does its damage first, then
  // leaves a stack of Deep Cuts (no save), so the rake that lays a stack does not yet count it. The stack lasts the fight and adds
  // a share more damage to every blow of the wolverine on them. Cheap: 1 AP, ready again after a turn.
  deep_cuts: { id: "deep_cuts", name: "Deep Cuts", reach: BY_HAND, lands: HIT, damage: 5, potency: 4, byHit: { full: { effect: "deep_cuts", turns: 1 }, crit: { effect: "deep_cuts", turns: 1 } }, cost: 1, cooldown: 1, weight: 1.2 },
  // It lowers its head and charges 4 hexes on: everyone of the other side in the line, or a hex either side of it (a band three
  // hexes wide), saves against a moderate hit and, failing, Bleeds. Three turns before it can again.
  barrel_through: { id: "barrel_through", name: "Barrel Through", reach: dashUpTo(4, { wide: 1 }), lands: SAVE, damage: 9, potency: 4, saveOr: { effect: "bleeding" }, cost: 3, cooldown: 3, weight: 2.2 },
  // ---- the fanatic ----
  // Its everyday blow: a ceremonial dagger, as hard as a Bandit's Slash.
  ritual_cut: { id: "ritual_cut", name: "Ritual Cut", reach: BY_HAND, lands: HIT, damage: 8, potency: 3, weight: 1.05 },
  // It opens its own arm (15% of its most HP, never to its last) and the rite bursts out of it on every hero beside it, each saving for
  // a weak hit, and whoever fails is left Bleeding. It needs a few turns to bleed for another.
  blood_rite: { id: "blood_rite", name: "Blood Rite", reach: around(1), lands: SAVE, effects: [{ kind: "selfHarm", pct: 15 }], damage: 14, potency: 3, saveOr: { effect: "bleeding" }, cooldown: 3, weight: 1.8 },
  // ---- the dark knight ----
  // Its everyday blow: a spiked gauntlet's heavy swing, a little harder than a Rake, and the spikes tear: a save or Bleeding.
  spiked_blow: { id: "spiked_blow", name: "Spiked Blow", reach: BY_HAND, lands: HIT, damage: 9, potency: 4, saveOr: { effect: "bleeding" }, weight: 1.15 },
  // It braces behind its shield (a small shield on itself) and the serrated rim bites everyone beside it, each saving for a
  // weak hit, and whoever fails is left Bleeding. Cheap, so it uses it again the turn after.
  serrated_shield: { id: "serrated_shield", name: "Serrated Shield", reach: around(1), lands: SAVE, effects: [{ kind: "brace", shield: 3 }], damage: 4, potency: 3, saveOr: { effect: "bleeding" }, cost: 1, cooldown: 1, weight: 1 },
  // A hook on a chain, thrown at one hero up to 4 hexes off in a clear line: a light hit, and if it lands the hero is hauled
  // in as close to it as they can get. It would rather throw it at whoever stands furthest back.
  binding_chains: { id: "binding_chains", name: "Binding Chains", reach: shot(4), lands: HIT, effects: [{ kind: "pull", hexes: 3, all: true }], damage: 5, potency: 4, cost: 2, cooldown: 4, prefers: "far", weight: 1.25 },
  // ---- the gunner ----
  // Its everyday shot, a pistol ball from as far off as an Archer's arrow and as hard.
  pistol_shot: { id: "pistol_shot", name: "Pistol Shot", reach: shot(6), lands: HIT, damage: 8, potency: 4, weight: 1.05 },
  // A careful shot at one hero's head: a little harder than its Pistol Shot, and whoever it gets through to is left
  // reeling (an AP short on their next turn) unless they shake it off. It has to reload with care for another.
  headshot: { id: "headshot", name: "Headshot", reach: shot(6), lands: HIT, damage: 10, potency: 4, saveOr: { effect: "reeling", turns: 1, amount: 1 }, cost: 2, cooldown: 2, weight: 1.6 },
  // An archer's favourite: a sheaf of arrows loosed high, to come down on a hex and every hex round it. Nobody is
  // aimed at, so there is no roll to hit: everyone under it makes a save for a weak hit. It takes all a turn's
  // AP, and a few turns to ready again.
  rain_of_arrows: { id: "rain_of_arrows", name: "Rain of Arrows", reach: onto({ shape: "cluster", size: 7 }, 6), lands: SAVE, damage: 6, potency: 3, cost: 4, cooldown: 3, weight: 1.2 },
  // A Pack Leader's bite tears deep: two stacks of Bleeding, or one for whoever pulls clear in time.
  savage_bite: { id: "savage_bite", name: "Savage Bite", reach: BY_HAND, lands: HIT, damage: 11, potency: 5, saveOr: { effect: "bleeding", stacks: 2 }, bySave: { weak: { effect: "bleeding" } }, weight: 2.75 },
  // A Pack Leader's leap: a Dire Wolf's Lunge with more weight behind it, that leaves whoever it lands on stunned.
  great_lunge: { id: "great_lunge", name: "Great Lunge", reach: leapAt(3), lands: HIT, damage: 10, potency: 4, saveOr: { effect: "stunned", turns: 1 }, cooldown: 2, weight: 2.5 },
  // A Pack Leader's favourite, quick to give: it howls its pack on. Every ally within 3 hexes is Frenzied for two attacks
  // (advantage, and each that draws blood leaves Bleeding). It does no harm itself, and has to get its wind back after.
  howl: { id: "howl", name: "Howl", reach: allies(3), lands: SURE, effects: [{ kind: "frenzy", attacks: 2 }], damage: 0, potency: 0, cost: 1, cooldown: 3, weight: 3 },
  // A Great Bear's everyday blow: one great rake of a forepaw across the three hexes in front of it. Nobody is singled
  // out, so there is no roll to hit: everyone in its path makes a save, taking a weak hit and no wound on a success.
  rending_cleave: { id: "rending_cleave", name: "Rending Cleave", reach: onto({ shape: "sweep", rows: 1 }), lands: SAVE, damage: 13, potency: 5, saveOr: { effect: "bleeding" }, weight: 2.45 },
  // A Great Bear's roar: everyone round it is shaken, and slow to act on their next turn unless they save (and then
  // take half). It needs a few turns to get its breath back for another.
  thunderous_roar: { id: "thunderous_roar", name: "Thunderous Roar", reach: around(), lands: SAVE, damage: 10, potency: 3, saveOr: { effect: "reeling", turns: 1, amount: 2 }, cooldown: 3, weight: 1.9 },
  // A guardian's fist of stone: whoever it lands on is knocked back a hex, and off their feet unless they stand firm.
  stone_fist: { id: "stone_fist", name: "Stone Fist", reach: BY_HAND, lands: HIT, effects: [{ kind: "push", hexes: 1 }], damage: 19, potency: 5, saveOr: { effect: "prone", turns: 1 }, weight: 4.75 },
  // A guardian pounds the ground and it starts to shake all round it: small tremors now, and the ground cracking,
  // then on its next turn the whole of it heaves, throwing whoever is still on it off their feet. Most of its turn,
  // and it needs a few to gather itself for another.
  earthquake: { id: "earthquake", name: "Earthquake", reach: ALONE, lands: SAVE, effects: [{ kind: "quake", aftershock: { damage: 19, saveOr: { effect: "prone", turns: 1 } } }], damage: 9, potency: 3, cost: 4, cooldown: 4, weight: 3.45 },
  // A guardian's hum: the air round it thickens, and whoever comes near wades through it, too slow to get away from
  // what it does next. It moves with it.
  slowing_field: { id: "slowing_field", name: "Slowing Field", reach: ALONE, lands: SURE, effects: [{ kind: "field", rounds: 3, radius: 2, field: "slowing_field", slows: true }], damage: 0, potency: 0, cost: 2, cooldown: 4, weight: 2 },
  chill_touch: { id: "chill_touch", element: "ice", name: "Chill Touch", reach: BY_HAND, lands: HIT, effects: [{ kind: "chill" }], damage: 6, potency: 3, saveOr: { effect: "slowed", turns: 2 }, weight: 1.65 },
  // A scream all round it: anyone it gets through to fumbles their next attack.
  wail: { id: "wail", name: "Wail", reach: around(), lands: SAVE, damage: 4, potency: 3, saveOr: { effect: "fumbling", stacks: 1 }, cooldown: 3, weight: 1.25 },
  bat_bite: { id: "bat_bite", name: "Bite", reach: BY_HAND, lands: HIT, damage: 8, potency: 4, weight: 2.15 },
  // A cave bat's dive: it drops on the crew and tears straight through them in a line, raking everyone it passes, and
  // comes to rest beyond. Whoever twists aside takes half and is not cut.
  fell_swoop: { id: "fell_swoop", name: "Fell Swoop", reach: dashUpTo(4), lands: SAVE, damage: 5, potency: 3, saveOr: { effect: "bleeding" }, cooldown: 2, weight: 1.8 },
  rusted_cutlass: { id: "rusted_cutlass", name: "Rusted Cutlass", reach: BY_HAND, lands: HIT, damage: 9, potency: 4, weight: 2.25 },
  // A skeleton's reminder that all must die, to everyone beside it: whoever it gets to is shaken by every wound after
  // (Memento Mori, engine.ts ON_HURT). No harm of its own: those beside it save against the condition, not for a weak hit.
  // ---- the grave hulk ----
  // Its everyday blow, a great two-fisted slam at whoever is beside it, as hard as a Tarantula Bite: whoever it hits then saves,
  // and on a failure is left a stack of Fumbling (their next roll to hit with disadvantage).
  grave_slam: { id: "grave_slam", name: "Grave Slam", reach: BY_HAND, lands: HIT, damage: 15, potency: 4, saveOr: { effect: "fumbling", stacks: 1 }, weight: 2.2 },
  // A roar down a line 4 hexes long and over every hex beside it: each hero there saves against moderate damage, and whoever
  // fails is left a stack of Rattled (their next save with disadvantage). Two AP, ready again in 3 turns.
  grave_roar: { id: "grave_roar", name: "Grave Roar", reach: onto({ shape: "line", length: 4, around: 1 }), lands: SAVE, damage: 9, potency: 4, saveOr: { effect: "rattled", stacks: 1 }, cost: 2, cooldown: 3, weight: 2.3 },
  // Every drop of water within 2 hexes of it (under it too) is dried up, and each hero there saves against high damage.
  // Three AP, ready again in 4 turns.
  desiccation: { id: "desiccation", name: "Desiccation", reach: around(2), lands: SAVE, effects: [{ kind: "clearGround", surfaces: ["water"], underUser: true }], damage: 15, potency: 4, cost: 3, cooldown: 4, weight: 2.4 },
  // ---- the specter ----
  // Its everyday touch, a cold hand laid on whoever is beside it, rolled to hit: whoever it touches then saves, and on a failure
  // is left a stack of Vitality Drain, 2 Vitality at tier 1 (grown with its tier) for 3 turns. Stacks add up, each on its own count.
  ghastly_touch: { id: "ghastly_touch", name: "Ghastly Touch", reach: BY_HAND, lands: HIT, damage: 9, potency: 4, saveOr: { effect: "vit_drain", turns: DRAIN_TURNS, amount: 2 }, weight: 2.2 },
  // A curse at one hero up to 5 hexes off, in sight, never aimed with a roll to hit: they save against moderate damage, and
  // whoever fails is left a stack of Strength Drain, 3 Strength at tier 1 (grown with its tier) for 3 turns. Two AP, ready again in 2 turns.
  enfeebling_curse: { id: "enfeebling_curse", name: "Enfeebling Curse", reach: shot(5), lands: SAVE, damage: 11, potency: 4, saveOr: { effect: "str_drain", turns: DRAIN_TURNS, amount: 3 }, cost: 2, cooldown: 2, weight: 2.3 },
  // Its true face, shown down a cone 5 hexes long: no harm of its own, but each hero in it saves, and whoever fails is left a
  // stack of Terrifying Visage for 3 turns (15% of their most HP at the start of each of their turns while it can see them).
  // Three AP, ready again in 4 turns.
  terrifying_visage: { id: "terrifying_visage", name: "Terrifying Visage", reach: onto({ shape: "cone", rows: 5 }), lands: SAVE, damage: 0, potency: 4, saveOr: { effect: "terrifying_visage", turns: VISAGE_TURNS }, cost: 3, cooldown: 4, weight: 2.6 },
  // A Skeleton Archer's everyday shot, as an Archer's Volley: one arrow of bone at a hero up to 6 hexes off, rolled to hit.
  bone_arrow: { id: "bone_arrow", name: "Bone Arrow", reach: shot(6), lands: HIT, damage: 8, potency: 4, weight: 1.05 },
  // A Skeleton Archer's arrow loosed down a line 6 hexes long, through everyone in it (as a Star Lance goes): each saves
  // against high damage, and whoever fails is Weakened (worse at every save) for 2 turns. Two AP, ready again in 3 turns.
  piercing_arrow: { id: "piercing_arrow", name: "Piercing Arrow", reach: onto({ shape: "line", length: 6 }), lands: SAVE, damage: 13, potency: 4, saveOr: { effect: "weakened", turns: 2 }, cost: 2, cooldown: 3, weight: 2.3 },
  memento_mori: { id: "memento_mori", name: "Memento Mori", reach: around(1), lands: SAVE, damage: 0, potency: 3, saveOr: { effect: "memento_mori", turns: 4 }, cooldown: 4, weight: 3 },
  engulf: { id: "engulf", name: "Engulf", reach: BY_HAND, lands: HIT, damage: 8, potency: 3, saveOr: { effect: "slowed", turns: 2 }, weight: 2.15 },
  // A slime's gob of acid, spat onto a clump of 3 hexes: it eats into the armor of whoever fails to get clear (2 less
  // Defence), and is spent: it leaves no pool behind (that is poison's way).
  acid_splash: { id: "acid_splash", name: "Acid Splash", reach: onto({ shape: "cluster", size: 3 }, 3), lands: SAVE, damage: 5, potency: 3, saveOr: { effect: "sundered", turns: 2 }, cooldown: 3, weight: 1.05 },
  // A Haunt's everyday blow: an icy hand reaches out of it across the three rows in front of it and drags at everyone
  // there. Nobody is singled out: each makes a save, taking a weak hit and keeping their pace on a success.
  grave_grasp: { id: "grave_grasp", name: "Grave Grasp", reach: onto({ shape: "cone", rows: 3 }), lands: SAVE, damage: 13, potency: 5, saveOr: { effect: "slowed", turns: 2 }, weight: 2.45 },
  // A Haunt's spear of ice, flung straight through five hexes and everyone on them, each saving for a weak hit. It has to
  // freeze another before it can throw again.
  ice_spear: { id: "ice_spear", element: "ice", name: "Ice Spear", reach: onto({ shape: "line", length: 5 }), lands: SAVE, damage: 16, potency: 4, cooldown: 2, weight: 3 },
  // A Haunt's chain of grave-iron, flung at one hero from afar, with no missing them: whoever fails to shake it off is left reeling (an AP short
  // on each of their next three turns) and held within a hex of where it caught them while it holds. Quick to throw.
  ghastly_fetter: { id: "ghastly_fetter", name: "Ghastly Fetter", reach: shot(5), lands: SAVE, effects: [{ kind: "tether", reach: 1, turns: 3 }], damage: 6, potency: 4, saveOr: { effect: "reeling", turns: 3, amount: 1 }, cost: 1, cooldown: 3, weight: 1.65 },
  // The dread round a Haunt: every hero within 2 hexes of it makes every save with disadvantage. Always on, never used.
  terror_aura: { id: "terror_aura", name: "Terror Aura", reach: ALONE, lands: SURE, damage: 0, potency: 0, aura: { radius: 2, saves: "disadvantage" }, weight: 0 },
  // A Webweaver's bite: harder on whoever stands in web, so its Web Spit sets it up.
  venomous_bite: { id: "venomous_bite", name: "Snarebite", reach: BY_HAND, lands: HIT, effects: [{ kind: "against", surface: "web", pct: 20 }], damage: 9, potency: 4, weight: 2.25 },
  // Silk thrown over a clump of three hexes: what it leaves on the ground is web (slowing whoever is not a spider, speeding whoever is), for 2 rounds.
  spider_web_spit: { id: "spider_web_spit", name: "Web Spit", reach: onto({ shape: "cluster", size: 3 }, 4), lands: SAVE, effects: [{ kind: "ground", surface: "web", rounds: 2 }], damage: 8, potency: 3, saveOr: { effect: "slowed", turns: 2 }, cooldown: 3, weight: 2.4 },
  // ---- the huntsman spider ----
  // Its bite: as hard as a Webweaver's Snarebite. Whoever it hits saves, and on a
  // failure is left a stack of Venom (5% of their most HP at the start of each of their turns, 3 turns) and Slowed for 2 turns.
  huntsman_bite: { id: "huntsman_bite", name: "Huntsman's Bite", reach: BY_HAND, lands: HIT, damage: 9, potency: 4, bySave: { full: [{ effect: "venom", turns: VENOM_TURNS }, { effect: "slowed", turns: 2 }] }, weight: 2.25 },
  // It runs up to 4 hexes over the ground, through whoever stands in the way (never ending on a hex with no room for it), and
  // draws no blows from whoever it leaves. It does no harm itself: it is for getting to someone else. Two AP, ready again in 3 turns.
  skitter: { id: "skitter", name: "Skitter", reach: ALONE, lands: SURE, effects: [{ kind: "scuttle", hexes: 4, through: true }], damage: 0, potency: 0, cost: 2, cooldown: 3, weight: 2 },
  // ---- the spitting spider ----
  // Its spit, from up to 5 hexes: rolled to hit for a moderate blow, and whoever it hits then saves against Venom (a stack of it,
  // VENOM_PCT of their most HP at the start of each of their turns), and against nothing else.
  venom_spit: { id: "venom_spit", name: "Venom Spit", reach: shot(5), lands: HIT, damage: 8, potency: 4, saveOr: { effect: "venom", turns: VENOM_TURNS }, weight: 2.15 },
  // It springs back up to 3 hexes in one leap, drawing no blows from whoever it leaves, and the ground it passes over (from where it stood
  // up to the hex before where it lands) is left webbed for 4 rounds, as Spin Web leaves it. For getting out of someone's face (the AI
  // takes it only with a hero beside it, to where it can still spit: behaviours.ts retreat). Two AP, ready again in 4 turns.
  spring_back: { id: "spring_back", name: "Spring Back", reach: ALONE, lands: SURE, effects: [{ kind: "scuttle", hexes: 3, through: true, hop: true, away: true, trail: { surface: "web", rounds: 4 } }], damage: 0, potency: 0, cost: 2, cooldown: 4, weight: 2 },
  // ---- the giant tarantula ----
  // Its everyday bite: as hard as a Cave Bear's Rending Swipe, with nothing left in the wound.
  tarantula_bite: { id: "tarantula_bite", name: "Tarantula Bite", reach: BY_HAND, lands: HIT, damage: 15, potency: 4, weight: 1.9 },
  // It rubs its hind legs over its back and flicks a cloud of barbed hairs over a cone three hexes long, as hard as a Frost Breath:
  // each hero in it saves against moderate damage, and whoever fails is Blinded (disadvantage on their attacks) for 2 turns. Ready again in 3 turns.
  irritating_hairs: { id: "irritating_hairs", name: "Irritating Hairs", reach: onto({ shape: "cone", rows: 3 }), lands: SAVE, damage: 9, potency: 4, saveOr: { effect: "blinded", turns: 2 }, cost: 2, cooldown: 3, weight: 2.1 },
  // A strong bite (as the bite's), and if it lands the spider backs away up to 3 hexes with the hero hauled along beside it,
  // away from the hero's friends (spec.ts `drag`), neither drawing a blow. Three AP, ready again in 4 turns.
  tarantula_drag: { id: "tarantula_drag", name: "Drag", reach: BY_HAND, lands: HIT, effects: [{ kind: "drag", hexes: 3 }], damage: 15, potency: 4, cost: 3, cooldown: 4, weight: 2.4 },
  // ---- the orbweaver ----
  // Its everyday spell: a bolt of magic that bursts over a clump of three hexes up to 6 hexes off. Each hero in it saves against
  // moderate damage (as Web Spit's), and that is all it does.
  arcane_bolt: { id: "arcane_bolt", name: "Arcane Bolt", reach: onto({ shape: "cluster", size: 3 }, 6), lands: SAVE, damage: 8, potency: 4, weight: 2.15 },
  // A bomb of venom lobbed up to 6 hexes: it bursts over the hex aimed at and the ring round it (a blast of radius 1), leaving poison on
  // all seven for 2 rounds. Each hero in it saves against moderate damage, and whoever fails is left a
  // stack of Venom. Three AP, ready again in 4 turns.
  venom_orb: { id: "venom_orb", name: "Venom Orb", reach: onto({ shape: "blast", radius: 1 }, 6), lands: SAVE, effects: [{ kind: "ground", surface: "poison", rounds: 2 }], damage: 8, potency: 4, saveOr: { effect: "venom", turns: VENOM_TURNS }, cost: 3, cooldown: 4, weight: 2.4 },
  // A great projectile of magic loosed down a line 6 hexes long, through everyone in it: each saves against high damage, and whoever
  // fails is Slowed for 2 turns. Two AP, ready again in 3 turns.
  star_lance: { id: "star_lance", name: "Star Lance", reach: onto({ shape: "line", length: 6 }), lands: SAVE, damage: 13, potency: 4, saveOr: { effect: "slowed", turns: 2 }, cost: 2, cooldown: 3, weight: 2.3 },
  // Both fangs driven in: whoever it hits saves, and on a failure is Sundered for 2 turns and left a stack of Venom.
  impaling_fang: { id: "impaling_fang", name: "Impaling Fang", reach: BY_HAND, lands: HIT, damage: 14, potency: 5, bySave: { full: [{ effect: "sundered", turns: 2 }, { effect: "venom", turns: VENOM_TURNS }] }, weight: 3.5 },
  // Silk thrown over a wide patch of ground, hurting nobody: the web it leaves slows whoever is not a spider and speeds
  // whoever is (surfaces.ts).
  spin_web: { id: "spin_web", name: "Spin Web", reach: onto({ shape: "blast", radius: 2 }, 3), lands: SAVE, effects: [{ kind: "ground", surface: "web", rounds: 4 }], damage: 0, potency: 4, cooldown: 4, weight: 2 },
  // Its young, called out of the nest to its side.
  // It goes under, and comes up on her other side: away from whoever had squared up to it, and at whoever had not.
  deep_dive: { id: "deep_dive", name: "Dive", reach: ALONE, lands: SURE, effects: [{ kind: "dive" }], damage: 0, potency: 0, cooldown: 4, weight: 2 },
  // It flings one of the squid that cling to it up onto her deck, among the crew: one more to deal with, spitting ink.
  squid_toss: { id: "squid_toss", name: "Squid Toss", reach: ALONE, lands: SURE, effects: [{ kind: "summon", call: { kind: "squid", count: 1, most: 2, onto: { reach: 7 } } }], damage: 0, potency: 0, cost: 1, cooldown: 3, weight: 2 },
  brood_swarm: { id: "brood_swarm", name: "Brood Swarm", reach: ALONE, lands: SURE, effects: [{ kind: "summon", call: { kind: "spiderling", count: 2, most: 14, share: 1 } }], damage: 0, potency: 0, cost: 1, cooldown: 2, weight: 2 },
  // ---- the acolyte ----
  // Its everyday curse, from across the field: it is never aimed with a roll to hit. The hero makes a save, taking a weak
  // hit on a success; whoever fails is hit in full and their guard is cracked (2 less Defence for two turns).
  sundering_curse: { id: "sundering_curse", name: "Sundering Curse", reach: shot(5), lands: SAVE, damage: 8, potency: 4, saveOr: { effect: "sundered", turns: 2 }, weight: 2.15 },
  // Its rite: a Sea Imp is called up out of the brine onto an open hex of dry ground within 3 hexes of it. Only one at a
  // time for each Acolyte (`most` counts what that caller has called), and it takes 4 AP and a long while to ready again.
  // Worth far more to it than a curse, for all it costs: it calls one whenever it can.
  call_sea_imp: { id: "call_sea_imp", name: "Call Sea Imp", reach: ALONE, lands: SURE, effects: [{ kind: "summon", call: { kind: "sea_imp", count: 1, most: 1, onto: { reach: 3 }, worth: 60 } }], damage: 0, potency: 0, cost: 4, cooldown: 6, weight: 2 },
  // A Sea Imp's claw: a scratch, weaker than a Spiderling's bite is quick.
  imp_claw: { id: "imp_claw", name: "Claw", reach: BY_HAND, lands: HIT, damage: 5, potency: 3, weight: 0.8 },
  spiderling_bite: { id: "spiderling_bite", name: "Bite", reach: BY_HAND, lands: HIT, damage: 6, potency: 2, weight: 0.8 },
  rime_bite: { id: "rime_bite", element: "ice", name: "Rime Bite", reach: BY_HAND, lands: HIT, effects: [{ kind: "chill" }], damage: 6, potency: 5, saveOr: { effect: "slowed", turns: 2 }, weight: 0.8 },
  // A Frost Wolf's breath: a cold blast over the three rows of a cone in front of it. Nobody is singled out, so there is
  // no roll to hit: everyone in it makes a save, taking a weak hit and no Slowing on a success. It needs a few turns
  // to draw the cold back up.
  frost_breath: { id: "frost_breath", element: "ice", name: "Frost Breath", reach: onto({ shape: "cone", rows: 3 }), lands: SAVE, damage: 9, potency: 4, saveOr: { effect: "slowed", turns: 2 }, cooldown: 3, weight: 2.1 },
  // An Ember Hound's pulse of fire round it: every hero beside it makes a save, taking a weak hit on
  // a success, and the lot and a stack of Burning on a failure.
  ember_burst: { id: "ember_burst", element: "fire", name: "Ember Burst", reach: around(1), lands: SAVE, damage: 9, potency: 4, saveOr: { effect: "burning" }, cooldown: 3, weight: 1.7 },
  searing_bite: { id: "searing_bite", name: "Searing Bite", reach: BY_HAND, lands: HIT, damage: 6, potency: 5, saveOr: { effect: "burning" }, weight: 0.8 },
  // A Rime Wraith's everyday shot: a mote of frost sent drifting at its target from afar, slowing whoever it gets to.
  frost_mote: { id: "frost_mote", element: "ice", name: "Frost Mote", reach: shot(5), lands: HIT, effects: [{ kind: "chill" }], damage: 8, potency: 4, saveOr: { effect: "slowed", turns: 2 }, weight: 2.15 },
  // A Rime Wraith's bomb of ice, thrown onto a clump of 3 hexes: everyone there saves for a weak hit, and the ground is
  // left iced over whether they get clear or not.
  icy_bomb: { id: "icy_bomb", element: "ice", name: "Icy Bomb", reach: onto({ shape: "cluster", size: 3 }, 5), lands: SAVE, effects: [{ kind: "ground", surface: "ice", rounds: 3 }], damage: 10, potency: 4, cooldown: 3, weight: 1.9 },
  // A Hedge Witch's everyday hex, from across the clearing: whoever it lands on is the worse at shaking off whatever
  // comes next (2 less on every save) until their next turn is over, unless they shake this off first.
  weakening_hex: { id: "weakening_hex", name: "Weakening Hex", reach: shot(5), lands: HIT, damage: 8, potency: 4, saveOr: { effect: "weakened", turns: 1, amount: 2 }, weight: 2.15 },
  // ---- the hag ----
  // A Hag's everyday curse, from across the clearing: as an Acolyte's, never aimed with a roll to hit. The hero makes a save,
  // taking a weak hit on a success; whoever fails is hit in full and has their guard sapped (2 less Defence for two turns).
  withering_curse: { id: "withering_curse", name: "Withering Curse", reach: shot(5), lands: SAVE, damage: 8, potency: 4, saveOr: { effect: "sundered", turns: 2 }, weight: 2.15 },
  // A Hag's stare, from 6 hexes: a harder blow than her curse, rolled to hit. On a hit the hero is left Exposed for two
  // turns, so every attack on them, her own and her allies', has advantage. It takes 2 AP and three turns to ready again.
  evil_eye: { id: "evil_eye", name: "Evil Eye", reach: shot(6), lands: HIT, damage: 10, potency: 4, byHit: { full: { effect: "exposed", turns: 2 }, crit: { effect: "exposed", turns: 2 } }, cost: 2, cooldown: 3, weight: 2 },
  // A Hedge Witch's brew, flung over its own up to 5 hexes off: it splashes over a clump of 3 hexes there, and every
  // one of its side on them (itself too) is mended. It has to brew another before it can throw again.
  witches_brew: { id: "witches_brew", name: "Witches' Brew", reach: ownOnto({ shape: "cluster", size: 3 }, 5), lands: SURE, effects: [{ kind: "heal", hp: 6 }], damage: 0, potency: 0, cooldown: 3, weight: 2 },
};
