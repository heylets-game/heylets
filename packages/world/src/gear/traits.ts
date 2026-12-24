// Gear traits: the special bonus a piece above common has (Spring heels, Thorns, Riposte...). What each one is and
// does (TRAITS), how strong it is at each rarity and tier, which rarities it comes at, how it is named, and the
// reactions it has in a fight. The rules that read them in a fight are in zone/; which pieces can have which is in
// profile.ts, and the roll that picks one is in roll.ts.

import type { EffectKind, StackingEffect } from "../content";
import type { CommonAction } from "../zone/types";
import type { StatKey } from "@heylets/core";
import { RARITIES, type Rarity, rarityIndex } from "./rarity";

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
 * where the trait comes (gear/bases.ts madeIn).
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
  lamp: { name: "Lamp", min: 1, max: 1, from: "uncommon", upTo: "uncommon", blurb: () => "Lights the dark around you, like a lantern that never burns down" },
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
  for (const [r, v] of Object.entries(TRAIT_STRENGTH[trait] ?? {}) as [Rarity, number][]) if (rarityIndex(r) <= rarityIndex(rarity)) n = Math.max(n, v);
  return Math.min(n, def.max);
}

/** Whether `trait` can come on a piece of `rarity`: at one of its rarities (`at`), or from its least rarity (`from`) to its rarest (`upTo`). */
export const comesAt = (trait: GearTrait, rarity: Rarity): boolean =>
  rarity !== "common" && (TRAITS[trait].at ? TRAITS[trait].at!.includes(rarity) : rarityIndex(TRAITS[trait].from ?? "uncommon") <= rarityIndex(rarity) && rarityIndex(rarity) <= rarityIndex(TRAITS[trait].upTo ?? "legendary"));

/** The rarities `trait` can come at, least to most rare (never common). */
export const traitRarities = (trait: GearTrait): Rarity[] => RARITIES.filter((r) => comesAt(trait, r));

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
  return Object.fromEntries(all.filter((r) => rarityIndex(r) >= rarityIndex(from)).map((r) => [r, pool]));
}

/** A trait pool for every rarity made of these lists together, each trait once (traitsFrom "uncommon"). */
export const traitPool = (...lists: readonly (readonly GearTrait[])[]): Partial<Record<TraitRarity, readonly GearTrait[]>> =>
  traitsFrom("uncommon", [...new Set(lists.flat())]);

