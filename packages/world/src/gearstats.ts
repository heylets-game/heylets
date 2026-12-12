// What a piece of gear can be made with, and how it is made from that.
//
// Every weapon and every armor or trinket base has a profile (GearProfile): a rank for each stat (GEAR_RANKS: how
// likely the roll is to spend on it, never how much it may have), the traits it can have at each rarity, its type
// bonus, the classes it favours, and for some a group with a share of the drops of its own (the universal weapons,
// which any class can use, are a fifth of the weapons found). An off-hand piece has an off-hand passive, and a
// two-handed weapon a two-handed passive (gear.ts).
//
// A piece is made by spending its gear rating (from its rarity and tier) point by point on its stats, each draw
// weighted by rank. Every piece above common has one trait, drawn evenly from its profile's pool for its rarity, at
// the strength that rarity gives it (TRAIT_STRENGTH). Its type bonus is not rolled: it is the same on every piece of
// its kind and rarity, so it is read from the profile (typeBonusOf), never kept on the piece.
//
// The numbers it is all made with are in one table, GEAR_TUNING.

import type { StatKey, Stats } from "@heylets/core";
import type { EffectKind, StackingEffect } from "./content";
import type { Rarity } from "./gear";
import type { Rng } from "./rng";
import type { CommonAction } from "./zone/types";

// ---------- ranks ----------

/** How likely a piece is to spend its rating on a stat. "none": never. */
export const GEAR_RANKS = ["none", "very_low", "low", "medium", "high", "very_high", "extreme"] as const;
export type GearRank = (typeof GEAR_RANKS)[number];

// ---------- type bonuses ----------

/**
 * Numbers a piece's type bonus can add to besides the six stats: each one of the numbers the stats add to in a fight,
 * directly. What everything a hero wears adds to them, all told, is their `extras` (HeroSheet, Unit).
 */
export const GEAR_EXTRAS = ["defence", "to_hit", "saves", "healing", "max_hp", "initiative", "crit", "save_dc", "throw_range", "shove"] as const;
export type GearExtra = (typeof GEAR_EXTRAS)[number];
/** What a piece's type bonus (or all a hero wears) adds to each of GEAR_EXTRAS. */
export type Extras = Partial<Record<GearExtra, number>>;

/** How each reads on a piece, after its number ("+2 Defence"). */
export const EXTRA_LABEL: Record<GearExtra, string> = {
  defence: "Defence",
  to_hit: "to hit",
  saves: "to saves",
  healing: "healing",
  max_hp: "max HP",
  initiative: "Initiative",
  crit: "critical hit multiplier",
  save_dc: "to the saves your abilities ask for",
  throw_range: "throw range",
  shove: "Shove distance",
};

/** One as it reads on a piece: "+2 Defence", "+0.1 critical hit multiplier". */
export const extraText = (extra: GearExtra, n: number): string => `${n < 0 ? "-" : "+"}${Math.abs(n)} ${EXTRA_LABEL[extra]}`;

/** Added up over everything worn, with no cap on any of them. */
export function sumExtras(...all: (Extras | undefined)[]): Extras {
  const out: Extras = {};
  for (const one of all) for (const k of GEAR_EXTRAS) if (one?.[k]) out[k] = tidy((out[k] ?? 0) + one[k]!);
  return out;
}

/** Fractions kept to two places, so that steps of 0.05 add up to what they should. */
const tidy = (n: number): number => Math.round(n * 100) / 100;

/**
 * A piece's type bonus as its profile sets it: for each number, either one amount at every rarity, or one for each
 * rarity in turn (common, uncommon, rare, epic, legendary).
 */
export type TypeBonus = Partial<Record<GearExtra, number | readonly [number, number, number, number, number]>>;

/** The rarities in order, for comparing and for reading a TypeBonus (gear.ts RARITIES, which this can't import without a loop). */
const RARITY_RANK: Record<Rarity, number> = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };

/** What a type bonus comes to on a piece of `rarity`: only the numbers it adds to. */
export function typeBonusAt(bonus: TypeBonus | undefined, rarity: Rarity): Extras {
  const out: Extras = {};
  for (const [k, v] of Object.entries(bonus ?? {}) as [GearExtra, number | readonly number[]][]) {
    const n = typeof v === "number" ? v : v[RARITY_RANK[rarity]];
    if (n) out[k] = n;
  }
  return out;
}

// ---------- traits ----------

/** A special bonus a piece of gear can have besides its numbers (Spring heels, Thorns). */
export type GearTrait =
  | "hover" | "sure_footed" | "spring_heels" | "blink" | "swift" | "light_step"
  | "lamp" | "clear_head"
  | "fireproof" | "thorns" | "ghostly"
  | "steady" | "trailblazer" | "freedom_of_movement"
  | "healer" | "far_range" | "wary" | "first_strike" | "resolute"
  | "spellcraft" | "throwing_arm" | "riposte" | "confidence" | "schadenfreude" | "strike_fear" | "mocking_words"
  | "arc_lightning" | "group_therapy" | "constitution" | "joyful_altruist" | "regret" | "evasive" | "no_escape"
  | "martyr" | "resurrection"
  | "alert" | "close_shot" | "revenge" | "last_stand" | "rest" | "immolate" | "secret_entrance" | "lifesteal" | "stony_skin"
  | "summoner";
/** The traits a piece (or all a hero wears) has, each with its strength (1 for a trait with no number). */
export type Traits = Partial<Record<GearTrait, number>>;

/** What a blink through Phase Treads costs. */
export const BLINK_AP = 3;

/**
 * A gear trait. Each strength it has comes at one rarity only: one that is the same at every strength (min = max)
 * comes at a single rarity (`from` = `upTo`), and one that grows has a strength of its own at each rarity it comes at
 * (TRAIT_STRENGTH). A trait a base is named for comes from that base's floor (its `min`), and the base is made only
 * where the trait comes (gear.ts madeIn).
 */
export interface TraitDef {
  name: string;
  /** What it does, with the piece's own strength in it. Plain words for players. */
  blurb: (n: number) => string;
  /** The strength it comes at on the least rare piece that has it, and the most it can be. Both 1 for a trait with no number. */
  min: number;
  max: number;
  /** Conditions its wearer saves against with advantage, the trait's name given as why (zone/engine.ts saveRoll). */
  advantageAgainst?: readonly EffectKind[];
  /**
   * The first roll of a kind its wearer makes, or has made against them, `per` round or `per` of their own turns, is
   * better for them (zone/engine.ts firstRollTraits): their first `attack` and their first `save` with advantage, the
   * first attack `attacked` at them with disadvantage. Only in a fight.
   */
  firstRoll?: { roll: FirstRoll; per: "round" | "turn" };
  /**
   * What its strength adds to (traitAdds): `range`, hexes onto every ability aimed at a target or a hex some way off, as
   * Long Shot does (zone/abilityscale.ts reachHeld); `healing_pct`, a percentage onto every heal its wearer gives
   * (zone/engine.ts heal); `throw_range`, hexes onto how far its wearer throws (zone/kit.ts throwReach);
   * `over_time_cut_pct`, a percentage off the damage its wearer takes from conditions that hurt them turn by turn,
   * Bleeding, Burning, Drowning and the rest, not the ground (zone/engine.ts tick); `damage_pct`, a percentage onto
   * the damage its wearer deals (zone/engine.ts passiveShares), while `whileHpAtMost` holds if it is set; `lifesteal_pct`,
   * a percentage of the damage its wearer deals the other side healed back to them (zone/engine.ts damage);
   * `summon_pct`, a percentage onto the max HP of the creatures its wearer calls (zone/summon.ts summonCall) and onto
   * the damage they deal (passiveShares).
   */
  adds?: TraitAdds;
  /**
   * The rarities it comes at, where they are not one run from `from` to `upTo` (Revenge: uncommon and legendary, a
   * strength for each). In place of `from` and `upTo`.
   */
  at?: readonly TraitRarity[];
  /** Rolls its wearer makes with advantage, the trait's name given as why: `initiative` (zone/zone.ts enter). */
  advantageOn?: "initiative";
  /** Its wearer's ranged attacks have no disadvantage for an enemy beside them (zone/engine.ts attackContext). */
  shootsClose?: true;
  /**
   * Its wearer's attacks at the last enemy to damage them have advantage (zone/engine.ts attackContext): at strength 1
   * only the next one, used up by it until another blow lands; from 2, every one.
   */
  revenge?: true;
  /** For a trait that `adds` damage_pct: only while its wearer is at or below this share (%) of their max HP. */
  whileHpAtMost?: number;
  /** What its wearer has on them from the moment they come into a fight (zone/zone.ts enter): Secret entrance's Unseen. */
  startsFightWith?: { condition: "unseen"; rounds: number };
  /** The least rare piece it can come on. Absent: any above common. A pool that names it for a rarer piece is passed over (rollTrait). */
  from?: TraitRarity;
  /** The rarest piece it can come on. Absent: any from `from` up. A pool that names it for a rarer piece is passed over (rollTrait). */
  upTo?: TraitRarity;
  /** A common action its wearer pays this many AP for, in place of its usual cost (zone/kit.ts commonCostFor): Evasive's Disengage. */
  costs?: { action: CommonAction; ap: number };
  /**
   * Its wearer's blows of opportunity are better (zone/engine.ts attackContext, saveRoll): an attack is made with
   * advantage, and a save the blow asks for is made with disadvantage.
   */
  opportunity?: true;
  /** What it does when something happens to its wearer in a fight (zone/traitreactions.ts react). */
  reactions?: readonly TraitReaction[];
  /**
   * Its strength is its tier-1 amount, and grows with the tier of the piece it is on, as heroes' abilities do
   * (TRAIT_TIER_GROWTH, traitAt): for a trait whose number is damage, so it keeps up with what it is set against.
   */
  growsWithTier?: boolean;
}

/**
 * The rolls a trait can make the first of better (TraitDef `firstRoll`): `forced` is a save someone of the other side
 * makes against its wearer's abilities, made with disadvantage.
 */
export type FirstRoll = "attack" | "attacked" | "save" | "forced";

/** What a trait's strength can add to (TraitDef `adds`). */
export type TraitAdds = "range" | "healing_pct" | "throw_range" | "over_time_cut_pct" | "damage_pct" | "lifesteal_pct" | "summon_pct";

/**
 * What sets off a trait's reaction (TraitReaction `on`), and who "them" is for it. Every one is in a fight, and only
 * between the two sides.
 * - `my_crit`: its wearer critically hits someone, or someone critically fails (a natural 1) a save its wearer asked of them. Them: that one.
 * - `their_fumble`: someone critically fails (a natural 1) an attack at its wearer, or its wearer critically succeeds (a natural 20) at a save they asked of them. Them: that one.
 * - `missed_me`: someone's blow at its wearer up close, one that does harm, misses or lands weakly. Them: who struck.
 * - `hurt_by`: someone damages its wearer. Them: that one.
 * - `struck_one`: its wearer damages someone with an ability aimed at one target alone (not the shock of it beside them). Them: that one.
 * - `ability_hurt`: its wearer damages someone with an ability of any shape: each one it hurts. Them: that one. (`once: "ability"` makes it one go a use.)
 * - `healed_ally`: its wearer heals an ally, not themselves, with an ability, there and then (not a heal over time). Them: that ally.
 * - `mended_ally`: its wearer heals an ally, not themselves, in any way, heals over time they laid too. Them: that ally.
 * - `downed`: its wearer is about to go down. What it does happens first: healed above 0, they stay up.
 * - `turn_ended`: its wearer's turn ends (what AP they have left is still theirs). No them.
 * - `foe_turn_ended`: the turn of someone of the other side ends. Them: that one.
 */
export type TraitTrigger = "my_crit" | "their_fumble" | "missed_me" | "hurt_by" | "struck_one" | "ability_hurt" | "healed_ally" | "mended_ally" | "downed" | "turn_ended" | "foe_turn_ended" | "turn_started" | "ally_downed" | "foe_downed";

/**
 * One thing a reaction does (zone/traitreactions.ts). `n` in a blurb is the trait's strength on its wearer (grown with
 * the piece's tier, for one that grows: traitAt).
 * - `uses`: a stack of Inspired or Fumbling, to its wearer (`self`), to them, or to every ally (`allies`) or every
 *   enemy (`foes`) of the wearer's in the fight; with `seen`, only those in line of sight of the wearer (`me`) or of
 *   them (`them`: Never Forget, of the one who went down).
 * - `damage`: about `n` damage, to them, or (`next_foe`) to the nearest other of their side `within` hexes of them.
 * - `heal`: about `n` healing, to its wearer, or (`next_ally`) to the nearest other ally of the wearer's `within` hexes of them,
 *   or (`low_ally`) to the ally (not the wearer) `within` hexes of the wearer with the least HP, passing over any at
 *   LOW_ALLY_SHARE of their max HP or more while there is anyone else in reach.
 * - `heal_share`: `pct` of the healed one's max HP, to its wearer or to every ally in the fight.
 * - `push`: every one of the other side beside its wearer is knocked back `hexes`.
 * - `heal_spare_ap`: `n` healing to its wearer for each AP they have left past `over` (grown with tier, not rolled).
 * - `save_or`: them saves against its wearer's save DC, or has `effect` for `turns` turns, at `n` (Reeling: `n` AP less;
 *   Guiding Light takes no strength).
 * - `condition`: them has `effect` for `turns` turns, no save (Entangle: Slowed).
 * - `regen`: about `n` regeneration (not a heal: zone/engine.ts regenerate) to its wearer.
 * - `stacks`: `stacks` stacks of `effect` on them, no save, each taking what an ability's does a turn, grown with the
 *   wearer's `grows` stats as an ability's are (zone/kit.ts dotScales).
 */
export type TraitDeed =
  | { kind: "uses"; to: "self" | "them" | "allies" | "foes"; condition: "inspired" | "fumbling"; seen?: "me" | "them" }
  | { kind: "damage"; to: "them" | "next_foe"; within?: number }
  | { kind: "heal"; to: "self" | "next_ally" | "low_ally"; within?: number }
  | { kind: "heal_share"; to: "self" | "allies"; pct: number }
  | { kind: "push"; to: "foes_beside"; hexes: number }
  | { kind: "heal_spare_ap"; over: number }
  | { kind: "save_or"; effect: "reeling" | "guiding_light"; turns: number }
  | { kind: "condition"; effect: EffectKind; turns: number }
  | { kind: "regen" }
  | { kind: "stacks"; to: "them"; effect: StackingEffect; stacks: number; grows?: readonly StatKey[] };

/** A heal to the `low_ally` (TraitDeed) passes over an ally with this share of their max HP or more, while there is anyone else. */
export const LOW_ALLY_SHARE = 0.9;

/**
 * Something a trait does when `on` happens (TraitTrigger). `once`: how often at most: once a round, once a round for
 * each of them (`round_each`), once each use of an ability (`ability`), or once a fight. Absent: every time. `within`: only when them is that many hexes of its
 * wearer or nearer (1: beside them). `harming`: only for a roll that decides damage: the roll to hit with a blow that
 * does damage, or a save against a blast or a blow (not one against what a blow leaves, as Bash's Prone, nor a Shove).
 */
export interface TraitReaction {
  on: TraitTrigger;
  within?: number;
  harming?: true;
  once?: "round" | "round_each" | "ability" | "fight";
  does: readonly TraitDeed[];
}

export const TRAITS: Record<GearTrait, TraitDef> = {
  hover: { name: "Hover", min: 1, max: 1, from: "legendary", upTo: "legendary", blurb: () => "Floats above the ground: nothing on it touches you but fire, and oil and slime don't slow you" },
  sure_footed: { name: "Sure-footed", min: 1, max: 1, from: "epic", upTo: "epic", blurb: () => "Never slip on ice, and oil and slime don't slow you" },
  spring_heels: { name: "Spring heels", min: 1, max: 4, from: "rare", blurb: (n) => `Jump reaches ${n} ${n === 1 ? "hex" : "hexes"} farther and costs 1 AP less` },
  blink: { name: "Blink", min: 5, max: 5, from: "legendary", upTo: "legendary", blurb: (n) => `Jump can teleport you up to ${n} hexes for ${BLINK_AP} AP, past anything in the way` },
  swift: { name: "Swift", min: 1, max: 3, from: "rare", blurb: (n) => `Each AP of walking carries you ${n} ${n === 1 ? "hex" : "hexes"} farther` },
  light_step: { name: "Light step", min: 1, max: 1, from: "legendary", upTo: "legendary", blurb: () => "Walking away from an enemy draws no free attack" },
  lamp: { name: "Lamp", min: 1, max: 1, from: "rare", upTo: "rare", blurb: () => "Lights the dark around you, like a lantern that never burns down" },
  clear_head: { name: "Clear head", min: 1, max: 1, from: "legendary", upTo: "legendary", advantageAgainst: ["stunned", "reeling"], blurb: () => "Advantage on saves against being Stunned or Reeling" },
  fireproof: { name: "Fireproof", min: 1, max: 1, from: "rare", upTo: "rare", blurb: () => "Can't be set Burning (fire on the ground still scorches as you cross)" },
  thorns: { name: "Thorns", min: 2, max: 4, from: "epic", growsWithTier: true, blurb: (n) => `Enemies that hit you in melee take about ${Math.round(n * 10) / 10} damage` },
  ghostly: { name: "Ghostly", min: 1, max: 2, from: "legendary", upTo: "legendary", blurb: (n) => (n === 1 ? "The first attack against you each fight misses" : `The first ${n} attacks against you each fight miss`) },
  steady: { name: "Steady", min: 1, max: 1, from: "rare", upTo: "rare", blurb: () => "Can't be knocked Prone" },
  trailblazer: { name: "Trailblazer", min: 1, max: 1, from: "uncommon", upTo: "uncommon", blurb: () => "Thick undergrowth costs no extra walking" },
  freedom_of_movement: { name: "Freedom of Movement", min: 1, max: 1, from: "legendary", upTo: "legendary", blurb: (n) => `Can't be Slowed, and each turn starts with ${n} free ${n === 1 ? "hex" : "hexes"} of walking` },
  healer: { name: "Healer", min: 15, max: 30, from: "uncommon", adds: "healing_pct", blurb: (n) => `Your heals do ${n}% more` },
  far_range: { name: "Far range", min: 1, max: 3, from: "rare", adds: "range", blurb: (n) => `What you aim at a target or a hex some way off reaches ${n} ${n === 1 ? "hex" : "hexes"} further` },
  wary: { name: "Wary", min: 1, max: 1, from: "uncommon", upTo: "uncommon", firstRoll: { roll: "attacked", per: "round" }, blurb: () => "The first attack against you each round has disadvantage" },
  first_strike: { name: "First strike", min: 1, max: 1, from: "epic", upTo: "epic", firstRoll: { roll: "attack", per: "turn" }, blurb: () => "Your first attack on each of your turns has advantage" },
  resolute: { name: "Resolute", min: 1, max: 1, from: "uncommon", upTo: "uncommon", firstRoll: { roll: "save", per: "round" }, blurb: () => "Your first save each round has advantage" },
  spellcraft: { name: "Spellcraft", min: 1, max: 1, from: "epic", upTo: "epic", firstRoll: { roll: "forced", per: "round" }, blurb: () => "The first save an enemy makes against your abilities each round has disadvantage" },
  throwing_arm: { name: "Throwing Arm", min: 1, max: 2, from: "rare", upTo: "epic", adds: "throw_range", blurb: (n) => `You throw ${n} ${n === 1 ? "hex" : "hexes"} farther` },
  riposte: {
    name: "Riposte", min: 2, max: 4, from: "rare", growsWithTier: true,
    reactions: [{ on: "missed_me", does: [{ kind: "damage", to: "them" }] }],
    blurb: (n) => `An enemy that misses you up close, or only grazes you, takes about ${Math.round(n * 10) / 10} damage`,
  },
  confidence: {
    name: "Confidence", min: 1, max: 1, from: "rare", upTo: "rare",
    reactions: [{ on: "my_crit", once: "round", does: [{ kind: "uses", to: "self", condition: "inspired" }] }],
    blurb: () => "The first time each round you critically hit an enemy, or one critically fails a save against you, you are Inspired",
  },
  schadenfreude: {
    name: "Schadenfreude", min: 1, max: 1, from: "rare", upTo: "rare",
    reactions: [{ on: "their_fumble", once: "round", does: [{ kind: "uses", to: "self", condition: "inspired" }] }],
    blurb: () => "The first time each round an enemy critically fails an attack on you, or you critically succeed at a save against one, you are Inspired",
  },
  strike_fear: {
    name: "Strike Fear", min: 1, max: 1, from: "rare", upTo: "rare",
    reactions: [{ on: "my_crit", once: "round", does: [{ kind: "uses", to: "them", condition: "fumbling" }] }],
    blurb: () => "The first time each round you critically hit an enemy, or one critically fails a save against you, it is Fumbling",
  },
  mocking_words: {
    name: "Mocking Words", min: 1, max: 1, from: "rare", upTo: "rare",
    reactions: [{ on: "their_fumble", once: "round", does: [{ kind: "uses", to: "them", condition: "fumbling" }] }],
    blurb: () => "The first time each round an enemy critically fails an attack on you, or you critically succeed at a save against one, it is Fumbling",
  },
  arc_lightning: {
    name: "Arc of Lightning", min: 1, max: 3, from: "rare", growsWithTier: true,
    reactions: [{ on: "struck_one", does: [{ kind: "damage", to: "next_foe", within: 2 }] }],
    blurb: (n) => `When an ability aimed at one enemy hurts it, the nearest other enemy within 2 hexes of it takes about ${Math.round(n * 10) / 10} damage`,
  },
  group_therapy: {
    name: "Group Therapy", min: 1, max: 4, from: "uncommon", growsWithTier: true,
    reactions: [{ on: "healed_ally", does: [{ kind: "heal", to: "next_ally", within: 2 }] }],
    blurb: (n) => `When an ability of yours heals an ally, the nearest other ally within 2 hexes of them is healed about ${Math.round(n * 10) / 10}`,
  },
  constitution: { name: "Constitution", min: 20, max: 40, from: "rare", adds: "over_time_cut_pct", blurb: (n) => `You take ${n}% less damage from Bleeding, Burning and everything else that hurts you turn by turn` },
  joyful_altruist: {
    name: "Joyful Altruist", min: 1, max: 3, from: "rare", growsWithTier: true,
    reactions: [{ on: "mended_ally", does: [{ kind: "heal", to: "self" }] }],
    blurb: (n) => `Whenever you heal an ally, heals over time too, you are healed about ${Math.round(n * 10) / 10}`,
  },
  regret: {
    name: "Regret", min: 1, max: 1, from: "epic", upTo: "epic",
    reactions: [{ on: "hurt_by", once: "round_each", does: [{ kind: "uses", to: "them", condition: "fumbling" }] }],
    blurb: () => "The first time each enemy damages you each round, it is Fumbling",
  },
  evasive: { name: "Evasive", min: 1, max: 1, from: "rare", upTo: "rare", costs: { action: "disengage", ap: 1 }, blurb: () => "Disengage costs 1 AP" },
  no_escape: { name: "No Escape", min: 1, max: 1, from: "epic", upTo: "epic", opportunity: true, blurb: () => "Your blows of opportunity have advantage, and a save one asks for is made with disadvantage" },
  martyr: {
    name: "Martyr", min: 1, max: 1, from: "epic", upTo: "epic",
    reactions: [{ on: "downed", once: "fight", does: [{ kind: "heal_share", to: "allies", pct: 15 }, { kind: "uses", to: "allies", condition: "inspired" }] }],
    blurb: () => "The first time you go down in a fight, every ally is healed 15% of their max HP and Inspired",
  },
  resurrection: {
    name: "Resurrection", min: 1, max: 1, from: "legendary", upTo: "legendary",
    reactions: [{ on: "downed", once: "fight", does: [{ kind: "heal_share", to: "self", pct: 10 }, { kind: "push", to: "foes_beside", hexes: 2 }] }],
    blurb: () => "The first time you would go down in a fight, you are healed to 10% of your max HP instead, and every enemy beside you is knocked back 2 hexes",
  },  alert: { name: "Alert", min: 1, max: 1, from: "uncommon", upTo: "uncommon", advantageOn: "initiative", blurb: () => "Advantage on initiative rolls" },
  // Its id is not point_blank: that is the Blunderbuss's passive (GEAR_PASSIVES), and the two would be told apart by id.
  close_shot: { name: "Point blank", min: 1, max: 1, from: "epic", upTo: "epic", shootsClose: true, blurb: () => "No disadvantage on ranged attacks with an enemy beside you" },
  revenge: {
    name: "Revenge", min: 1, max: 2, at: ["uncommon", "legendary"], revenge: true,
    blurb: (n) => (n >= 2 ? "Advantage on attacks against the last enemy to damage you" : "Advantage on your next attack against the last enemy to damage you"),
  },
  last_stand: { name: "Last stand", min: 20, max: 40, from: "rare", adds: "damage_pct", whileHpAtMost: 25, blurb: (n) => `You deal ${n}% more damage while you are at or below 25% of your max HP` },
  rest: {
    name: "Rest", min: 2, max: 2, from: "rare", upTo: "rare", growsWithTier: true,
    reactions: [{ on: "turn_ended", does: [{ kind: "heal_spare_ap", over: 2 }] }],
    blurb: (n) => `End your turn with more than 2 AP unspent and you heal ${Math.round(n * 10) / 10} for each AP past 2`,
  },
  immolate: {
    name: "Immolate", min: 3, max: 3, from: "legendary", upTo: "legendary", growsWithTier: true,
    reactions: [{ on: "foe_turn_ended", within: 1, does: [{ kind: "damage", to: "them" }] }],
    blurb: (n) => `Enemies that end their turn beside you take about ${Math.round(n * 10) / 10} damage`,
  },
  // Unseen for as long as Sneak leaves it (kit.ts SNEAK.rounds), and given away the same way.
  secret_entrance: { name: "Secret entrance", min: 1, max: 1, from: "legendary", upTo: "legendary", startsFightWith: { condition: "unseen", rounds: 3 }, blurb: () => "You start every fight Unseen" },
  lifesteal: { name: "Lifesteal", min: 10, max: 30, from: "rare", adds: "lifesteal_pct", blurb: (n) => `You heal for ${n}% of the damage you deal` },
  stony_skin: {
    name: "Stony Skin", min: 1, max: 2, from: "epic",
    reactions: [{ on: "hurt_by", within: 1, does: [{ kind: "save_or", effect: "reeling", turns: 1 }] }],
    blurb: (n) => `An enemy beside you that damages you must save against your save DC or be Reeling ${n}`,
  },
  summoner: { name: "Summoner", min: 10, max: 30, from: "rare", adds: "summon_pct", blurb: (n) => `The creatures you call have ${n}% more HP and deal ${n}% more damage` },

};

/** What the traits of `unit`'s gear add to `what` together (TraitDef `adds`), or 0. */
export const traitAdds = (unit: { traits?: Traits }, what: TraitAdds): number =>
  GEAR_TRAITS.reduce((n, t) => n + (TRAITS[t].adds === what ? (unit.traits?.[t] ?? 0) : 0), 0);

export const GEAR_TRAITS = Object.keys(TRAITS) as GearTrait[];

/**
 * How strong a trait is on a piece of each rarity, where that is more than its `min`: a rarity not named has the
 * strength of the one below it. Never past its `max`.
 */
export const TRAIT_STRENGTH: Partial<Record<GearTrait, Partial<Record<Rarity, number>>>> = {
  spring_heels: { rare: 2, epic: 3, legendary: 4 },
  swift: { epic: 2, legendary: 3 },
  thorns: { epic: 3, legendary: 4 },
  ghostly: { legendary: 2 },
  healer: { rare: 20, epic: 25, legendary: 30 },
  far_range: { epic: 2, legendary: 3 },
  throwing_arm: { epic: 2 },
  riposte: { epic: 3, legendary: 4 },
  arc_lightning: { epic: 2, legendary: 3 },
  group_therapy: { rare: 2, epic: 3, legendary: 4 },
  constitution: { epic: 30, legendary: 40 },
  joyful_altruist: { epic: 2, legendary: 3 },
  revenge: { legendary: 2 },
  last_stand: { epic: 30, legendary: 40 },
  lifesteal: { epic: 20, legendary: 30 },
  stony_skin: { legendary: 2 },
  summoner: { epic: 20, legendary: 30 },
};

/**
 * What a trait that grows with tier (TraitDef `growsWithTier`) gains for every tier of its piece past the first, as a
 * share of its tier-1 strength. Set to how fast heroes' basic attacks grow a tier in gear of their tier: measured on
 * 2026-12-02 over the eight classes in common gear, 0.23 to 0.24 of their tier-1 damage a tier from tier 5 to 60.
 */
export const TRAIT_TIER_GROWTH = 0.24;

/** What a trait of `strength` (its tier-1 amount) comes to on a piece of `tier`: grown if it grows with tier (TRAIT_TIER_GROWTH), as it is if not. */
export function traitAt(trait: GearTrait, strength: number, tier: number): number {
  if (!TRAITS[trait].growsWithTier) return strength;
  return Math.round(strength * (1 + TRAIT_TIER_GROWTH * (Math.max(1, Math.floor(tier)) - 1)) * 100) / 100;
}

/** How strong `trait` is on a piece of `rarity` (TRAIT_STRENGTH), at tier 1 (traitAt grows it with the piece's tier). */
export function traitStrength(trait: GearTrait, rarity: Rarity): number {
  const def = TRAITS[trait];
  let n = def.min;
  for (const [r, v] of Object.entries(TRAIT_STRENGTH[trait] ?? {}) as [Rarity, number][]) if (RARITY_RANK[r] <= RARITY_RANK[rarity]) n = Math.max(n, v);
  return Math.min(n, def.max);
}

/** Whether `trait` can come on a piece of `rarity`: at one of its rarities (`at`), or from its least rarity (`from`) to its rarest (`upTo`). */
export const comesAt = (trait: GearTrait, rarity: Rarity): boolean =>
  rarity !== "common" && (TRAITS[trait].at ? TRAITS[trait].at!.includes(rarity) : RARITY_RANK[TRAITS[trait].from ?? "uncommon"] <= RARITY_RANK[rarity] && RARITY_RANK[rarity] <= RARITY_RANK[TRAITS[trait].upTo ?? "legendary"]);

/** The rarities `trait` can come at, least to most rare (never common). */
export const traitRarities = (trait: GearTrait): Rarity[] => (Object.keys(RARITY_RANK) as Rarity[]).filter((r) => comesAt(trait, r));

const NUMERALS = ["I", "II", "III", "IV", "V"];

/**
 * A trait as it is named on a piece of `rarity`: a trait that comes at more than one rarity has a Roman numeral for
 * its level, the place of `rarity` among the ones it comes at ("Group Therapy II"). One that comes at a single rarity,
 * or at none that `rarity` is, has its plain name.
 */
export function traitName(trait: GearTrait, rarity: Rarity): string {
  const all = traitRarities(trait);
  const at = all.indexOf(rarity);
  return all.length > 1 && at >= 0 ? `${TRAITS[trait].name} ${NUMERALS[at]}` : TRAITS[trait].name;
}

/** The rarities that can have a trait: all but common, which never has one. */
export type TraitRarity = Exclude<Rarity, "common">;

/** A trait pool for every rarity from `from` up: `traitsFrom("rare", ["lamp"])`. */
export function traitsFrom(from: TraitRarity, pool: readonly GearTrait[]): Partial<Record<TraitRarity, readonly GearTrait[]>> {
  const all: TraitRarity[] = ["uncommon", "rare", "epic", "legendary"];
  return Object.fromEntries(all.filter((r) => RARITY_RANK[r] >= RARITY_RANK[from]).map((r) => [r, pool]));
}

/**
 * Trait pools by what a piece is for, given as one list for every rarity (traitsFrom "uncommon"): a trait comes only
 * at the rarities it can (comesAt), so each rarity draws from the ones in it that fit. Each has at least one trait
 * that comes at uncommon (Healer, Wary, Resolute, Group Therapy), so every piece above common has one.
 *
 * The traits a base is named for (Spring heels, Lamp, Thorns and the rest) come with the slot instead (gear.ts
 * SLOT_TRAITS), so any piece in that slot may have them.
 */
export const TRAIT_ROLES = {
  /** Front-liners who take the blows: Paladin, Warden. */
  guard: ["wary", "resolute", "riposte", "constitution", "regret", "martyr", "revenge", "last_stand", "stony_skin", "immolate"],
  /** Healers who stand in the fight: Paladin, Druid. */
  mender: ["healer", "group_therapy", "resolute", "joyful_altruist", "constitution", "martyr", "rest"],
  /** Healers and spellcasters at once: Sage. */
  seer: ["healer", "group_therapy", "resolute", "joyful_altruist", "far_range", "spellcraft", "rest"],
  /** Casters who hurt: Mage, Warlock. */
  storm: ["resolute", "wary", "far_range", "arc_lightning", "spellcraft", "strike_fear", "close_shot"],
  /** Those who lift the party and needle the enemy: Bard. */
  minstrel: ["group_therapy", "wary", "mocking_words", "confidence", "schadenfreude", "spellcraft", "alert"],
  /** Quick, precise fighters: Rogue. */
  skirmisher: ["wary", "evasive", "schadenfreude", "strike_fear", "first_strike", "constitution", "alert", "revenge", "secret_entrance"],
} as const satisfies Record<string, readonly GearTrait[]>;
export type TraitRole = keyof typeof TRAIT_ROLES;

/** The trait pool a base of each shape draws from (TRAIT_ROLES), for the classes the shape is made for. */
export const SHAPE_TRAIT_ROLE: Record<GearShape, TraitRole> = {
  str_vit: "guard",
  vit_str: "guard",
  str_vit_even: "guard",
  wis_vit: "mender",
  vit_wis: "mender",
  wis_agi: "mender",
  wis_int: "seer",
  int_wis: "seer",
  int_dex: "storm",
  dex_int: "storm",
  int_vit: "storm",
  int_agi: "minstrel",
  agi_int: "minstrel",
  dex_agi: "skirmisher",
  agi_dex: "skirmisher",
};

/** A trait pool for every rarity made of these lists together, each trait once (traitsFrom "uncommon"). */
export const traitPool = (...lists: readonly (readonly GearTrait[])[]): Partial<Record<TraitRarity, readonly GearTrait[]>> =>
  traitsFrom("uncommon", [...new Set(lists.flat())]);

// ---------- profiles ----------

/** What a piece of gear can be made with. Set per weapon (gear.ts WEAPON_GEAR) and per base (gear.ts BASES). */
export interface GearProfile {
  /** How likely each stat is to be spent on. A stat left out is never. Absent: its shape's, or DEFAULT_STATS. */
  stats?: Partial<Record<StatKey, GearRank>>;
  /** The stat mix it is made in (GEAR_SHAPES), in place of `stats`: also what it favours, unless `favours` is given (shaped). */
  shape?: GearShape;
  /** What every piece of it adds besides its stats, by rarity (typeBonusAt). Absent: nothing. */
  typeBonus?: TypeBonus;
  /** The traits a piece of each rarity can have, one drawn evenly. A rarity not named, or an empty pool, has none. */
  traits?: Partial<Record<TraitRarity, readonly GearTrait[]>>;
  /**
   * Its own trait, the one it is named for (the Springheel Boots' Spring heels): every piece of it above common has
   * it, in place of a draw from `traits`. Its least rarity (`min` on the base) is never below the trait's `from`.
   */
  trait?: GearTrait;
  /**
   * How many times the gear rating of its rarity and tier it spends on its stats (profileRating): a two-handed weapon's
   * is GEAR_TUNING.twoHandedRating. Absent: 1.
   */
  ratingScale?: number;
  /** The classes it favours: a drop for a hero of one is that much likelier to be it (GEAR_TUNING.favoured). */
  favours?: readonly string[];
  /**
   * A group with a share of the drops of its own (GEAR_TUNING.groups): that share of the drops for a slot is one of
   * the group's pieces there, evenly, before the favoured ones are chosen from. A piece added to the group shares it.
   */
  group?: GearGroup;
}

// ---------- shapes ----------

/**
 * The stat mixes armor and trinkets are made in, each a lead stat, a second and a little of a third. "Led": very high,
 * high, low (about 62 / 31 / 8 of a piece's points); "even": high, high, low (44 / 44 / 11). A base names its shape
 * (GearProfile.shape) in place of ranks of its own, and the classes it favours are the ones the shape is built for
 * (CLASS_BUILDS, fitsBuild), so a new base needs only a shape to drop for the right heroes.
 *
 * The set is the fewest that give every class at least three pieces in every slot that fit its build: each slot has a
 * base in each, but for the Sage's pair (Wisdom-led or Intelligence-led) and the Rogue's (Dexterity-led or
 * Agility-led), of which a slot needs one. The Rogue holds no off-hand piece (its weapons are all two-handed), so the
 * off hand has neither of its own two.
 */
export const GEAR_SHAPES = {
  /** Paladin, Warden. */
  str_vit: { str: "very_high", vit: "high", wis: "low" },
  /** Paladin, Warden. */
  vit_str: { vit: "very_high", str: "high", agi: "low" },
  /** Paladin, Warden. */
  str_vit_even: { str: "high", vit: "high", wis: "low" },
  /** Paladin, Druid, Sage. */
  wis_vit: { wis: "very_high", vit: "high", str: "low" },
  /** Paladin, Druid. */
  vit_wis: { vit: "very_high", wis: "high", agi: "low" },
  /** Druid. */
  wis_agi: { wis: "very_high", agi: "high", vit: "low" },
  /** Sage. */
  wis_int: { wis: "very_high", int: "high", vit: "low" },
  /** Sage. */
  int_wis: { int: "very_high", wis: "high", vit: "low" },
  /** Mage, Warlock. */
  int_dex: { int: "very_high", dex: "high", vit: "low" },
  /** Mage, Warlock, Rogue. */
  dex_int: { dex: "very_high", int: "high", agi: "low" },
  /** Mage, Warlock, Bard, Sage. */
  int_vit: { int: "very_high", vit: "high", agi: "low" },
  /** Bard. */
  int_agi: { int: "very_high", agi: "high", vit: "low" },
  /** Bard, Rogue. */
  agi_int: { agi: "very_high", int: "high", dex: "low" },
  /** Rogue. */
  dex_agi: { dex: "very_high", agi: "high", vit: "low" },
  /** Rogue. */
  agi_dex: { agi: "very_high", dex: "high", int: "low" },
} as const satisfies Record<string, Partial<Record<StatKey, GearRank>>>;
export type GearShape = keyof typeof GEAR_SHAPES;

/**
 * What each class builds on, by class id: `leads`, the stats a piece of theirs may have most of; `uses`, every stat
 * their abilities grow with (abilityscale.ts abilityStats), the leads among them. Vitality is good for everyone
 * (BUILD_FIT.always).
 */
export const CLASS_BUILDS: Record<string, { leads: readonly StatKey[]; uses: readonly StatKey[] }> = {
  paladin: { leads: ["str", "wis", "vit"], uses: ["str", "wis", "vit"] },
  mage: { leads: ["int", "dex"], uses: ["int", "dex"] },
  rogue: { leads: ["dex", "agi"], uses: ["dex", "agi", "int"] },
  druid: { leads: ["wis", "vit"], uses: ["wis", "vit", "agi"] },
  bard: { leads: ["int", "agi"], uses: ["int", "agi"] },
  sage: { leads: ["wis", "int"], uses: ["wis", "int"] },
  warden: { leads: ["str", "vit"], uses: ["str", "vit"] },
  warlock: { leads: ["int", "dex"], uses: ["int", "dex"] },
};

/** When a piece fits a class's build (fitsBuild): `share` of its points, all told, on what the class uses or on `always`. */
export const BUILD_FIT = { share: 0.85, always: ["vit"] as readonly StatKey[] };

/** The share of a piece's points each stat comes to, as many pieces made from these ranks would average out (GEAR_TUNING.weight). */
export function expectedSplit(stats: Partial<Record<StatKey, GearRank>>): Partial<Record<StatKey, number>> {
  const entries = Object.entries(stats) as [StatKey, GearRank][];
  const total = entries.reduce((n, [, r]) => n + GEAR_TUNING.weight[r], 0);
  return total > 0 ? Object.fromEntries(entries.map(([k, r]) => [k, GEAR_TUNING.weight[r] / total])) : {};
}

/**
 * Whether pieces made from these ranks fit a class's build (CLASS_BUILDS): the stat they have most of is one the class
 * leads with, and BUILD_FIT.share of their points are on what it uses or on Vitality.
 */
export function fitsBuild(stats: Partial<Record<StatKey, GearRank>>, classId: string): boolean {
  const build = CLASS_BUILDS[classId];
  const split = expectedSplit(stats);
  const keys = Object.keys(split) as StatKey[];
  if (!build || keys.length === 0) return false;
  const top = keys.reduce((a, k) => (split[k]! > split[a]! ? k : a));
  const on = keys.filter((k) => build.uses.includes(k) || BUILD_FIT.always.includes(k)).reduce((n, k) => n + split[k]!, 0);
  return build.leads.includes(top) && on >= BUILD_FIT.share - 1e-9;
}

/** The ranks a profile makes pieces with: its own, its shape's (GEAR_SHAPES), or DEFAULT_STATS. */
export const profileStats = (profile: GearProfile): Partial<Record<StatKey, GearRank>> => profile.stats ?? (profile.shape ? GEAR_SHAPES[profile.shape] : DEFAULT_STATS);

/** A profile with its shape worked out: its ranks, and (unless it names its own) the classes whose build they fit. */
export function shaped<T extends GearProfile>(profile: T): T {
  if (!profile.shape) return profile;
  const stats = profileStats(profile);
  return { ...profile, stats, favours: profile.favours ?? Object.keys(CLASS_BUILDS).filter((c) => fitsBuild(stats, c)) };
}

/** Groups of pieces with a share of the drops of their own (GearProfile.group). */
export type GearGroup = "universal";

/** The stats of a piece whose profile sets none: all six alike. Stands in until each item has its own. */
export const DEFAULT_STATS: Readonly<Partial<Record<StatKey, GearRank>>> = { str: "medium", int: "medium", vit: "medium", agi: "medium", dex: "medium", wis: "medium" };

// ---------- the numbers ----------

/** Every number gear is made with. PLACEHOLDERS for now, to be set. */
export const GEAR_TUNING = {
  /**
   * A piece's gear rating, what it spends on its stats: its tier × `perTier` × (1 + its rarity's multiplier in
   * `rarityMult`: common, uncommon, rare, epic, legendary), rounded to the nearest whole number (a half up). At low
   * tiers some rarities come out the same.
   */
  rating: { perTier: 5, rarityMult: [0, 0.05, 0.1, 0.15, 0.2] },
  /** How many times a one-handed weapon's rating a two-handed weapon spends (GearProfile.ratingScale). */
  twoHandedRating: 2,
  /** How much each rank weighs in a draw. */
  weight: { none: 0, very_low: 2, low: 4, medium: 8, high: 16, very_high: 32, extreme: 64 } as Record<GearRank, number>,
  /** What a point of each stat costs. */
  stats: { str: 1, int: 1, vit: 1, agi: 1, dex: 1, wis: 1 } as Record<StatKey, number>,
  /** Each group's share of the drops for a slot (GearProfile.group): the universal weapons, a fifth of the weapons found. */
  groups: { universal: 0.2 } as Record<GearGroup, number>,
  /** The chance a drop is one of the pieces that favour the hero it is for, when there are any (and any others). */
  favoured: 0.75,
};

/** The rating a piece of this rarity (its index, 0 for common) and tier has to spend on its stats (GEAR_TUNING.rating). */
export function gearRating(rarityIndex: number, tier: number): number {
  const r = GEAR_TUNING.rating;
  const mult = r.rarityMult[Math.min(Math.max(0, rarityIndex), r.rarityMult.length - 1)];
  return Math.round(tidy(Math.max(0, tier) * r.perTier * (1 + mult)));
}

/** The rating a piece made from `profile` at this rarity (its index) and tier spends on its stats: gearRating, times its `ratingScale`. */
export const profileRating = (profile: GearProfile | undefined, rarityIndex: number, tier: number): number =>
  Math.round(gearRating(rarityIndex, tier) * (profile?.ratingScale ?? 1));

// ---------- making a piece ----------

/** What a piece is made with: its stat points and its trait. */
export interface GearRoll {
  statBonus: Partial<Stats>;
  traits: Traits;
}

/** Room for the error in adding fractions: a cost of 0.3 is paid out of 0.3 left. */
const EPS = 1e-9;

/**
 * The trait a piece of `rarity` made from `profile` has, at the strength the rarity gives it (traitStrength): the
 * profile's own trait (GearProfile `trait`) if it has one, else one drawn evenly from its pool for that rarity. None for
 * common, or for a rarity with no pool. `kept`: a trait the piece has already, which it keeps in place of drawing one
 * (reroll.ts), at the strength its rarity gives it now; a profile's own trait still comes first, and a piece whose pool
 * for its rarity is empty (an off-hand piece's) loses it.
 */
export function rollTrait(rng: Rng, profile: GearProfile, rarity: Rarity, kept?: GearTrait): Traits {
  if (rarity === "common") return {};
  const pool = (profile.traits?.[rarity] ?? []).filter((t) => comesAt(t, rarity));
  const trait = profile.trait ?? (pool.length > 0 ? (kept ?? rng.pick(pool)) : undefined);
  return trait ? { [trait]: traitStrength(trait, rarity) } : {};
}

/**
 * A piece of `rarity` made from `profile` with `rating` to spend: point by point on the stats it allows, each draw
 * weighted by rank, until nothing left can be paid for; and its trait (rollTrait). `keptTrait`: see rollTrait.
 */
export function spendRating(rng: Rng, profile: GearProfile, rating: number, rarity: Rarity, keptTrait?: GearTrait): GearRoll {
  const traits = rollTrait(rng, profile, rarity, keptTrait);
  return { statBonus: spendStats(rng, profile, rating), traits };
}

/**
 * The stat points of a piece made from `profile` with `rating` to spend in all, drawn as spendRating draws them. With
 * `from`, the stats it has already: they are kept, and only what the rating has left over after paying for them
 * (ratingSpent) is spent on top. A piece that has already spent as much as `rating`, or more, gets nothing added.
 */
export function spendStats(rng: Rng, profile: GearProfile, rating: number, from: Partial<Stats> = {}): Partial<Stats> {
  const t = GEAR_TUNING;
  const statBonus: Partial<Stats> = { ...from };
  let left = rating - ratingSpent({ statBonus });
  const stats = Object.entries(profileStats(profile)) as [StatKey, GearRank][];
  for (;;) {
    const buys = stats.filter(([stat, rank]) => t.weight[rank] > 0 && t.stats[stat] <= left + EPS);
    if (buys.length === 0) break;
    let r = rng.next() * buys.reduce((a, [, rank]) => a + t.weight[rank], 0);
    const [stat] = buys.find(([, rank]) => (r -= t.weight[rank]) < 0) ?? buys[buys.length - 1];
    statBonus[stat] = (statBonus[stat] ?? 0) + 1;
    left -= t.stats[stat];
  }
  return statBonus;
}

/** What a piece's stats cost to make (GEAR_TUNING.stats), all told: what it is worth (gear.ts itemPrice). */
export function ratingSpent(item: { statBonus: Partial<Stats> }): number {
  let n = 0;
  for (const [stat, v] of Object.entries(item.statBonus) as [StatKey, number][]) n += (v ?? 0) * GEAR_TUNING.stats[stat];
  return tidy(n);
}

/**
 * One of `candidates` for a drop for a hero of `classId`: first, each group among them (GearProfile.group) on its share
 * (GEAR_TUNING.groups), one of its pieces evenly; else, on GEAR_TUNING.favoured, one of the rest that favours the
 * class (when some do and some don't), or one of those that don't. Evenly within each.
 */
export function pickFavoured<T extends GearProfile>(rng: Rng, candidates: readonly T[], classId: string): T {
  const groups = [...new Set(candidates.flatMap((c) => (c.group ? [c.group] : [])))];
  if (groups.length > 0) {
    let r = rng.next();
    for (const g of groups) if ((r -= GEAR_TUNING.groups[g]) < 0) return rng.pick(candidates.filter((c) => c.group === g));
  }
  const rest = candidates.filter((c) => !c.group);
  const pool = rest.length > 0 ? rest : candidates;
  const fav = pool.filter((c) => c.favours?.includes(classId));
  const other = pool.filter((c) => !c.favours?.includes(classId));
  if (fav.length === 0 || other.length === 0) return rng.pick(pool);
  return rng.pick(rng.chance(GEAR_TUNING.favoured) ? fav : other);
}
