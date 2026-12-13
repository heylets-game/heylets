// Static game content: hero classes, weapons and their abilities, and
// enemies. Data only; the fights on the tiles (zone/) give it meaning.

import type { StatKey } from "@heylets/core";
import type { Drain } from "./zone/unless";
import type { SurfaceKind } from "./zone/types";

/** What an ability or an enemy's attack can leave on whoever it lands on. A fight on the tiles has more conditions of its own (zone/types.ts). */
/** What each ally singing along in a Chorus adds to its damage: this percentage of its base, grown by the Bard's Agility (zone/kit.ts). */
export const CHORUS_PCT = 40;

/** What Guarded takes off every hit its bearer takes, as a percentage (zone/engine.ts damage). */
export const GUARDED_CUT_PCT = 30;
/** Frozen targets take this much more damage, in percent, of every hit, until their turn is lost. */
export const FROZEN_MORE_PCT = 20;
/** What each omen Read the Stars gives (zone/kit.ts CONDITION_BONUS). */
export const OMEN_BONUS = 1;

/** The share of every heal a Festering unit does not get: abilities, potions, regeneration, drains, all of it (zone/engine.ts festered). */
export const FESTERING_HEAL_PCT = 50;

/**
 * What each stack of Deep Cuts adds to every blow its maker lands on the bearer, at the maker's tier 1 (it grows with their
 * tier as enemy damage does: zone/engine.ts PILING_EACH). The stacks last the whole fight (engine.ts UNTIMED).
 */
export const DEEP_CUTS_PCT = 5;

/**
 * What each stack of Venom takes off its bearer at the start of each of its turns, as a percentage of its most HP (rounded,
 * at least 1 a stack: zone/engine.ts pctTickOf, from zone/conditions.ts `ticksPct`). The same at every tier: it is a share of whatever HP the bearer has.
 */
export const VENOM_PCT = 5;
/** The turns Venom lasts, the same as a stack of Bleeding does (STACK_TURNS): a new stack starts every stack's count over. */
export const VENOM_TURNS = 3;

/**
 * A Specter's drains (Vitality Drain, Strength Drain): how many turns each stack lasts, on its own count. What a stack takes
 * off the stat is the ability's own number, grown with its maker's tier (zone/conditions.ts `growsWithTier`).
 */
export const DRAIN_TURNS = 3;

/**
 * Terrifying Visage: what each stack takes off its bearer at the start of each of its turns, as a percentage of its most HP,
 * and only while whoever laid it stands and can see the bearer (zone/conditions.ts `whileSeen`); and the turns a stack lasts.
 */
export const VISAGE_PCT = 15;
export const VISAGE_TURNS = 3;

export type EffectKind = "bleeding" | "burning" | "stunned" | "guarded" | "taunting" | "slowed" | "hasted" | "fumbling" | "exposed" | "prone" | "sundered" | "reeling" | "memento_mori" | "weakened" | "frozen" | "blinded" | "poisoned" | "festering" | "deep_cuts" | "venom" | "rattled" | "vit_drain" | "str_drain" | "terrifying_visage";

export const EFFECT_INFO: Record<EffectKind, { name: string; blurb: string; color: string }> = {
  bleeding: { name: "Bleeding", blurb: "Loses HP at the start of each turn.", color: "#f87171" },
  burning: { name: "Burning", blurb: "Loses HP at the start of each turn.", color: "#fb923c" },
  stunned: { name: "Stunned", blurb: "Skips the next turn.", color: "#a78bfa" },
  guarded: { name: "Guarded", blurb: `Takes ${GUARDED_CUT_PCT}% less damage until its next turn.`, color: "#93c5fd" },
  taunting: { name: "Taunting", blurb: "Every enemy attack aimed at one hero goes to it instead, until its next turn.", color: "#fbbf24" },
  slowed: { name: "Slowed", blurb: "Its next turns come half again later on the timeline.", color: "#4ade80" },
  hasted: { name: "Hasted", blurb: "Its next turn comes a third sooner on the timeline.", color: "#67e8f9" },
  fumbling: { name: "Fumbling", blurb: "Its next roll to hit, one for each stack, is made with disadvantage.", color: "#e879f9" },
  exposed: { name: "Exposed", blurb: "Every attack against it has advantage.", color: "#facc15" },
  prone: { name: "Prone", blurb: "Knocked flat: standing up costs 1 AP.", color: "#cbd5e1" },
  sundered: { name: "Sundered", blurb: "Its armor is dented: 2 less Defence.", color: "#b0a48a" },
  memento_mori: { name: "Memento Mori", blurb: "Each time it takes damage it starts Fumbling, unless it is Fumbling already.", color: "#c4b5fd" },
  reeling: { name: "Reeling", blurb: "Shaken by a heavy blow: as much less AP on its next turn as its number says.", color: "#c084fc" },
  weakened: { name: "Weakened", blurb: "Hexed: as much less on every save as its number says.", color: "#9bbf3a" },
  frozen: { name: "Frozen", blurb: `Skips the next turn, and takes ${FROZEN_MORE_PCT}% more damage until then.`, color: "#7dd3fc" },
  blinded: { name: "Blinded", blurb: "Dazzled: its attacks have disadvantage, and its abilities reach as many hexes less as its number says (never under 1).", color: "#fde68a" },
  poisoned: { name: "Poisoned", blurb: "Its attacks are rolled with disadvantage.", color: "#a3e635" },
  festering: { name: "Festering", blurb: `A wound that will not close: it gets ${FESTERING_HEAL_PCT}% less healing, from every source.`, color: "#7a8f2a" },
  deep_cuts: { name: "Deep Cuts", blurb: `Opened up by claws: every blow from whoever cut it hurts more for each stack of this it bears (${DEEP_CUTS_PCT}% more damage per stack). It lasts as long as the fight does.`, color: "#c2403a" },
  rattled: { name: "Rattled", blurb: "Shaken to the bone: its next save, one for each stack, is made with disadvantage.", color: "#cfc6a8" },
  vit_drain: { name: "Vitality Drain", blurb: `Its life drawn out of it: each stack takes Vitality off it, and the max HP that Vitality gives, for ${DRAIN_TURNS} turns. Stacks add up, each lasting on its own.`, color: "#8fd1b8" },
  str_drain: { name: "Strength Drain", blurb: `Its strength drawn out of it: each stack takes Strength off it for ${DRAIN_TURNS} turns. Stacks add up, each lasting on its own.`, color: "#d1a98f" },
  terrifying_visage: { name: "Terrifying Visage", blurb: `Haunted by a face it cannot forget: at the start of each of its turns, each stack takes ${VISAGE_PCT}% of its most HP, if whoever laid it can see it then. Each stack lasts ${VISAGE_TURNS} turns.`, color: "#b9a6e0" },
  venom: { name: "Venom", blurb: `A venom that eats at it: it loses ${VENOM_PCT}% of its most HP for each stack at the start of each of its turns. A new stack starts them all over, and they last ${VENOM_TURNS} turns.`, color: "#9be15d" },
};

/** Sundered targets have this much less Defence. */
export const SUNDERED_DEFENCE = 2;

/** AP a Reeling unit goes without on its next turn, when what left it Reeling does not say. */
export const REELING_AP = 2;

/** What a Weakened unit takes off every save it makes, when what Weakened it does not say (its `amount`). */
export const WEAKENED_SAVES = 2;

/** How many hexes less Blinded takes off the reach of its bearer's abilities, unless its number says otherwise. */
export const BLINDED_REACH = 1;

/** The effects that stack, each stack hurting for its tick at the start of the bearer's turn. */
export type StackingEffect = "bleeding" | "burning";
export const STACKING: readonly StackingEffect[] = ["bleeding", "burning"];
export const isStacking = (kind: string): kind is StackingEffect => (STACKING as readonly string[]).includes(kind);

/**
 * What each stack takes off its bearer at the start of each of its turns, before whoever lays it makes it stronger: an
 * enemy with its tier (zone/kit.ts enemyTick), a hero with the ability's stats (zone/kit.ts dotScales), the map's own
 * ground with the map's tier. Each stack keeps what it was laid with. How many stacks an ability leaves never grows.
 */
export const EFFECT_TICK: Record<StackingEffect, number> = { bleeding: 2, burning: 3 };

/**
 * The turns a stack lasts, the same wherever it comes from. A new stack of Bleeding starts every stack's count over;
 * each stack of Burning keeps its own count, and goes out on its own (engine.ts addStacks).
 */
export const STACK_TURNS: Record<StackingEffect, number> = { bleeding: 3, burning: 2 };

/**
 * The effects held as stacks that are spent, one a use, and do not wear off with turns (Fumbling: one roll to hit
 * each). They are untimed conditions (zone/engine.ts UNTIMED); a new one adds its stacks to what is there.
 */
export type SpentEffect = "fumbling" | "rattled";
export const SPENT: readonly SpentEffect[] = ["fumbling", "rattled"];
export const isSpent = (kind: string): kind is SpentEffect => (SPENT as readonly string[]).includes(kind);

/**
 * An effect an ability leaves: a stacking one (a stack of it, lasting STACK_TURNS), a spent one (stacks, used up one
 * a use: SPENT), or any other for the turns it says.
 */
export type Inflict =
  | { effect: StackingEffect | SpentEffect; /** How many stacks: 1 when not said. */ stacks?: number; /** Bleeding, Burning: what each stack takes a turn, as its maker grew it (EFFECT_TICK when not said). */ tick?: number }
  | {
      effect: Exclude<EffectKind, StackingEffect | SpentEffect>;
      turns: number;
      /** Reeling: the AP it takes off each turn (REELING_AP when not said). Weakened: what it takes off every save (WEAKENED_SAVES). */
      amount?: number;
      /**
       * A second save, against this DC, before it takes hold, made only once the first has failed (zone/engine.ts inflict). Asked by
       * whoever left it, so what they hold against the condition counts (PassiveDef `dcAgainst`: Sheer Cold). The Mage's
       * ice: DC 1, so it takes hold on a natural 1 alone for most; a critical failure of the first save leaves DC 2.
       */
      resist?: number;
    };

// ---------- classes ----------

export interface HeroClass {
  id: string;
  name: string;
  blurb: string;
  /** Every weapon the class can use, each as likely as the next to drop. The first is the one a new hero starts with. */
  weapons: string[];
  /** Something the class always does in a fight, if it has one. Shown when choosing a class. */
  passive?: string;
}


export const HERO_CLASSES: HeroClass[] = [
  {
    id: "paladin",
    name: "Lighthouse Paladin",
    blurb: "Tough front-liner. Hits hard with Strength and shrugs off blows.",
    weapons: ["mace", "cutlass", "chainshot_flail"],
  },
  {
    id: "mage",
    name: "Stormcall Mage",
    blurb: "Fragile caster. Burns enemies and patches up allies with Intelligence.",
    weapons: ["staff", "logbook", "barometer_rod"],
  },
  {
    id: "rogue",
    name: "Smuggler Rogue",
    blurb: "Fast and precise. Opens wounds with Dexterity.",
    weapons: ["gutting_knives", "shortbow", "gaff_hook"],
  },
  {
    id: "druid",
    name: "Reef Druid",
    blurb: "Hardy healer. Mends allies and tangles enemies with Wisdom.",
    weapons: ["driftwood_staff", "sickle", "coral_staff"],
  },
  {
    id: "bard",
    name: "Shanty Bard",
    blurb: "Makes everyone better. Plays the party up and the enemy down with Intelligence.",
    weapons: ["lute", "bosuns_pipe", "squeeze_box", "ships_bell"],
  },
  {
    id: "sage",
    name: "Starchart Sage",
    blurb: "Raw power. The hardest-hitting spells of any class, and little else to fall back on.",
    weapons: ["orb", "scepter", "astrolabe"],
  },
  {
    id: "warden",
    name: "Tidewall Warden",
    blurb: "The wall. Draws every blow onto itself and hits back with Strength and the weight of its armor.",
    weapons: ["ships_anchor", "foghorn_axe", "boarding_pike"],
  },
  {
    id: "warlock",
    name: "Wreck Warlock",
    blurb: "Curses, drowns and drains with Intelligence.",
    weapons: ["grimoire", "undertow_staff", "bilge_chalice"],
  },
];

export function heroClass(id: string): HeroClass | undefined {
  return HERO_CLASSES.find((c) => c.id === id);
}

// ---------- abilities ----------

/** `unit`: one other, of either side (Bait and Switch). */
export type AbilityTarget = "enemy" | "all_enemies" | "ally" | "unit" | "self";

/**
 * Whether an ability can be used only in a fight: one aimed at the user, an ally, or either side. Out of one, a hero's abilities are
 * the ones aimed at enemies, and using one starts the fight.
 */
export const onlyInFights = (def: Pick<AbilityDef, "target">): boolean => def.target === "self" || def.target === "ally" || def.target === "unit";

/**
 * What a hit is made of, where it is more than a blow: fire (a torch, a fire bomb, Burning, burning ground) or ice
 * (frost, ice on the ground). An enemy may be weak to one (EnemyDef `weakTo`). Nothing else reads it yet.
 */
export type Element = "fire" | "ice" | "lightning";
export const ELEMENT_NAME: Record<Element, string> = { fire: "fire", ice: "ice", lightning: "lightning" };

/**
 * What an ability leaves on a target by how it landed (zone/rules.ts landing): each said for one is left in place of
 * what is left otherwise. `crit`: a natural 20 to hit, or a natural 1 on the save. `full`: a hit, or a failed save.
 * `weak`: a weak hit, or a save made. Nothing said for a critical leaves what `full` does; for a weak one, nothing. A
 * natural 1 to hit, or a natural 20 on the save, never leaves anything.
 */
export type ByLanding = Partial<Record<"crit" | "full" | "weak", Inflict | Inflict[]>>;

export interface AbilityDef {
  id: string;
  name: string;
  /** What its hits are made of, if more than a blow (see Element). */
  element?: Element;
  /** The stat it goes by: what it grows with unless it says otherwise (zone/abilityscale.ts). None for one that grows with nothing (Take Aim). */
  stat?: StatKey;
  target: AbilityTarget;
  /**
   * Its base damage: exactly what it does on average with no stats at all, any number (2.4 as well as 6). Its growth is
   * a share of this, and only what that comes to is made into a range (zone/abilityscale.ts damageRange).
   */
  damage?: number;
  /** Its base heal, any number, grown and made into a range the same way (abilityscale.ts healRangeFor). */
  heal?: number;
  /** Applied to the user when the ability lands. */
  selfEffect?: Inflict;
  /** Applied to a target it gets through to, unless the target makes its save (where the ability allows one). */
  saveOr?: Inflict;
  /** Applied to each target it gets through to, with no save. */
  targetEffect?: Inflict;
  /** What it leaves by how its roll to hit landed, in place of `targetEffect` (ByLanding). */
  byHit?: ByLanding;
  /** What it leaves by how the target saved, in place of `saveOr` (ByLanding). */
  bySave?: ByLanding;
  /** Heals the user a share of the damage it deals, unless something stops it (zone/unless.ts). */
  drain?: Drain;
  blurb: string;
}

export const ABILITIES: Record<string, AbilityDef> = {
  // Bare hands: what a hero has with no weapon. Weak on purpose, and never on a weapon.
  // Paladin weapons. Mace: Bash and Recover. Greatsword: Cleave and Block. Flail: Strike and Armor Crush.
  bash: { id: "bash", name: "Bash", stat: "str", target: "enemy", damage: 6, saveOr: { effect: "prone", turns: 1 }, blurb: "A heavy blow with the mace. On a hit, the target must save or be knocked Prone." },
  recover: { id: "recover", name: "Recover", stat: "vit", target: "self", heal: 6, blurb: "Catch your breath and heal yourself a fair amount." },
  block: { id: "block", name: "Block", stat: "vit", target: "self", blurb: "Set the flat of the blade before you for a shield that takes the damage of blows before HP does, bigger with your Vitality and a little with your Wisdom, until it is spent or the fight ends." },
  flail_strike: { id: "flail_strike", name: "Strike", stat: "str", target: "enemy", damage: 6, saveOr: { effect: "slowed", turns: 2 }, blurb: "A swing of the flail. On a hit, the target must save or be Slowed." },
  armor_crush: { id: "armor_crush", name: "Armor Crush", stat: "str", target: "enemy", damage: 3, saveOr: { effect: "sundered", turns: 2 }, blurb: "A quick blow at the joints of its armor. On a hit, the target must save or be Sundered, its Defence lowered for a time." },
  // Mage weapons. Staff: Shock and Mend. Logbook: Slicing Wind and Wind's Blessing. Rod: Waterbolt and Lightning Strike.
  shock: { id: "shock", element: "lightning", name: "Shock", stat: "int", target: "enemy", damage: 5, blurb: "A bolt of lightning. Does more to anything Wet." },
  mend: { id: "mend", name: "Mend", stat: "int", target: "ally", heal: 6, blurb: "Heal an ally (or yourself) a good amount." },
  slicing_wind: { id: "slicing_wind", name: "Slicing Wind", stat: "int", target: "enemy", damage: 5, blurb: "A blade of wind at an enemy, and the gust carries you: more movement for each AP for the rest of this turn." },
  winds_blessing: { id: "winds_blessing", name: "Wind's Blessing", stat: "int", target: "ally", heal: 3, blurb: "Heal an ally (or yourself) a little, and put the wind at their back: more movement for each AP, this turn if they are taking it, else their next." },
  waterbolt: { id: "waterbolt", name: "Waterbolt", stat: "int", target: "enemy", damage: 5, blurb: "A bolt of seawater. On a hit, it leaves water under the target, soaking it Wet." },
  lightning_strike: { id: "lightning_strike", element: "lightning", name: "Lightning Strike", stat: "int", target: "enemy", damage: 10, saveOr: { effect: "stunned", turns: 1 }, blurb: "Lightning out of the sky: a heavy blow, harder on anything Wet. On a hit, the target must save or be Stunned." },
  // Rogue weapons. Knives: Stab and Eviscerate. Shortbow: Shot and Take Aim. Gaff Hook: Tear and Snag.
  stab: { id: "stab", name: "Stab", stat: "dex", target: "enemy", damage: 6, blurb: "A quick stab with the knives. Made with advantage, it finds a gap and does more damage." },
  eviscerate: { id: "eviscerate", name: "Eviscerate", stat: "dex", target: "enemy", damage: 8, saveOr: { effect: "bleeding" }, blurb: "Open them up with both knives: a heavy blow, and on a hit the target must save or start Bleeding, harder the more Dexterity and Agility you have." },
  bow_shot: { id: "bow_shot", name: "Shot", stat: "dex", target: "enemy", damage: 5, blurb: "An arrow from the shortbow." },
  take_aim: { id: "take_aim", name: "Take Aim", target: "self", blurb: "Steady your hand. Your next roll to hit has advantage." },
  // Ship's guns, for anyone. Pistol: Pistol Shot and Pistol Whip. Blunderbuss: Scattershot and Butt Stroke. Harpoon gun: Harpoon and Barbed Line.
  pistol_shot: { id: "pistol_shot", name: "Pistol Shot", stat: "dex", target: "enemy", damage: 6, blurb: "A shot from the pistol." },
  pistol_whip: { id: "pistol_whip", name: "Pistol Whip", stat: "str", target: "enemy", damage: 3, blurb: "Crack the butt across an enemy beside you." },
  scattershot: { id: "scattershot", name: "Scattershot", stat: "dex", target: "enemy", damage: 8, blurb: "A blast of shot in a cone that catches every enemy in it." },
  bludgeon: { id: "bludgeon", name: "Bludgeon", stat: "str", target: "enemy", damage: 5, saveOr: { effect: "prone", turns: 1 }, blurb: "Swing the stock at an enemy beside you. On a hit, the target must save or be knocked Prone." },
  harpoon_shot: { id: "harpoon_shot", name: "Harpoon", stat: "dex", target: "enemy", damage: 6, blurb: "Fire the harpoon from afar. On a hit, the line hauls the target toward you." },
  barbed_line: { id: "barbed_line", name: "Barbed Line", stat: "dex", target: "enemy", damage: 5, saveOr: { effect: "slowed", turns: 2 }, blurb: "A barb on a short line. On a hit, the target must save or be Slowed." },
  tear: { id: "tear", name: "Tear", stat: "dex", target: "enemy", damage: 6, saveOr: { effect: "bleeding" }, blurb: "A tearing swing of the hook. On a hit, the target must save or start Bleeding, harder the more Intelligence and Agility you have." },
  snag: { id: "snag", name: "Snag", stat: "dex", target: "enemy", damage: 6, saveOr: { effect: "slowed", turns: 2 }, blurb: "Throw the hook at an enemy a little way off. On a hit, the target must save or be Slowed." },
  // Druid weapons. Driftwood Staff: Thornlash and Rejuvenate. Sickle: Sea Slash and Binding Kelp. Coral Staff: Coral Burst and Restore.
  sea_slash: { id: "sea_slash", name: "Sea Slash", stat: "wis", target: "enemy", damage: 6, blurb: "A slash of the sickle with the sea behind it. On a hit, water pools under the target and under you." },
  binding_kelp: { id: "binding_kelp", name: "Binding Kelp", stat: "wis", target: "enemy", blurb: "Kelp lashes round an enemy some way off, no roll to hit. It must save or be Slowed. Standing in water, it must instead save against being Stunned." },
  coral_burst: { id: "coral_burst", name: "Coral Burst", stat: "wis", target: "all_enemies", damage: 2, saveOr: { effect: "bleeding" }, blurb: "Coral bursts out in a cone that widens as it goes. Every enemy in it takes a little damage (less if they brace), and those that fail to brace are cut and start Bleeding, harder the more Wisdom, Vitality and Agility you have." },
  restore: { id: "restore", name: "Restore", stat: "wis", target: "ally", heal: 3, blurb: "Heal an ally (or yourself) a little and lift every harmful condition off them." },
  // Bard weapons. Lute: Dissonance and Second Wind. Bosun's Pipe: Blasting Tone and Soothing Tone. Squeeze Box: Bellows Blast and Hornpipe. Ship's Bell: Peal and Clarion Call.
  dissonance: { id: "dissonance", name: "Dissonance", stat: "int", target: "enemy", damage: 5, saveOr: { effect: "fumbling", stacks: 1 }, blurb: "A note nobody can think through. On a hit, the target must save or make its next roll to hit with disadvantage." },
  encore: { id: "encore", name: "Second Wind", stat: "int", target: "ally", heal: 3, blurb: "A tune that gets an ally (or yourself) back on their feet. Heal a little, and their next roll to hit has advantage." },
  blasting_tone: { id: "blasting_tone", name: "Blasting Tone", stat: "int", target: "all_enemies", damage: 4, blurb: "A blast of sound in a line. Every enemy on it takes a little damage (less if they brace). Your allies on the line are spared." },
  soothing_tone: { id: "soothing_tone", name: "Soothing Tone", stat: "int", target: "self", heal: 5, blurb: "A calming tone: you and every ally near you heal a fair amount." },
  bellows_blast: { id: "bellows_blast", name: "Bellows Blast", stat: "int", target: "all_enemies", damage: 4, blurb: "Squeeze the bellows shut on a great blare of a chord. Every enemy beside you takes a little damage (less if they brace), and those that fail to brace are pushed back." },
  hornpipe: { id: "hornpipe", name: "Hornpipe", target: "self", blurb: "A rousing jig: you and every ally near you are Rallied, so your next attack does more damage." },
  peal: { id: "peal", name: "Peal", stat: "int", target: "enemy", damage: 5, blurb: "A ringing blow of sound at an enemy a little way off. On a hit, the target must save or be pushed back." },
  clarion_call: { id: "clarion_call", name: "Clarion Call", stat: "int", target: "ally", heal: 6.5, blurb: "A call that carries: heal an ally (or yourself) a good amount, and every ally beside them heals a fair amount too." },
  // Sage weapons. Orb: Starbeam and St. Elmo's Fire. Scepter: Water Burst and Rust Armor. Astrolabe: Moonlight and Focus Light.
  starbeam: { id: "starbeam", name: "Starbeam", stat: "wis", target: "enemy", damage: 7, blurb: "A beam of raw starlight. On a hit, the target must save or be lit with Guiding Light for a few turns: every attack on it has advantage." },
  st_elmos_fire: { id: "st_elmos_fire", name: "St. Elmo's Fire", stat: "wis", target: "ally", blurb: "Fire dances over an ally (or yourself) some way off for a few turns. Every blow they land sets its target Burning, hotter the more Wisdom and Intelligence you have, and one stack more if it would have anyway." },
  water_burst: { id: "water_burst", name: "Water Burst", stat: "wis", target: "enemy", damage: 5, blurb: "A burst of seawater at an enemy some way off. On a hit, every other enemy beside the target is drenched for a little damage too." },
  rust_armor: { id: "rust_armor", name: "Rust Armor", stat: "wis", target: "all_enemies", damage: 5, saveOr: { effect: "sundered", turns: 3 }, blurb: "Rust spreads over a small patch some way off. Every enemy in it takes damage (less if they brace), and those that fail to brace are Sundered: less Defence for a few turns." },
  // Astrolabe: Moonlight and Focus Light.
  moonlight: { id: "moonlight", name: "Moonlight", stat: "wis", target: "all_enemies", damage: 5, blurb: "Moonlight pours over a small patch far off. Every enemy in it takes damage (less if they brace), and those that fail to brace are lit with Guiding Light for a few turns: every attack on them has advantage." },
  focus_light: { id: "focus_light", name: "Focus Light", stat: "wis", target: "enemy", damage: 3, blurb: "A thin focused beam at an enemy some way off. If it is lit by Guiding Light, a hit also sets it Burning, hotter the more Wisdom and Intelligence you have." },
  // Warden weapons. Bell-Buoy Maul: Sturdy Blow and Stand Strong. Foghorn Axe: Disarming Chop and Guard. Boarding Pike: Goading Strike and Throw Pike.
  sturdy_blow: { id: "sturdy_blow", name: "Sturdy Blow", stat: "str", target: "enemy", damage: 6, blurb: "A heavy, careful blow with the maul. Hit or miss, you gain a shield, bigger with your Vitality, on top of any you have, until it is spent or the fight ends." },
  stand_strong: { id: "stand_strong", name: "Stand Strong", stat: "vit", target: "self", blurb: "Plant your feet. A shield, bigger with your Vitality and bigger again for each enemy beside you, on top of any you have, until it is spent or the fight ends." },
  disarming_chop: { id: "disarming_chop", name: "Disarming Chop", stat: "str", target: "enemy", damage: 6, saveOr: { effect: "fumbling", stacks: 1 }, blurb: "A chop at the weapon arm. On a hit, the target must save or its next attack is rolled with disadvantage." },
  against_the_waves: { id: "against_the_waves", name: "Against the Waves", stat: "vit", target: "self", blurb: "Set yourself behind the axe as the sea breaks on you: a shield, bigger with your Vitality and bigger again if you stand in water, until it is spent or the fight ends." },
  goading_strike: { id: "goading_strike", name: "Goading Strike", stat: "str", target: "enemy", damage: 6, blurb: "A jab with the pike to get its attention. On a hit, the target must save or be Taunted: it attacks no one but you, and comes at you if it cannot reach you yet." },
  throw_pike: { id: "throw_pike", name: "Throw Pike", stat: "str", target: "enemy", damage: 5, blurb: "Hurl the pike at an enemy some way off. On a hit, it is dragged straight toward you, as far as beside you." },
  // Warlock weapons. Grimoire: Hex and Soul Drain. Undertow Staff: Sink and Pull of the Deep. Bilge Chalice: Vile Splash and Drink Deeply.
  sink: { id: "sink", name: "Sink", stat: "int", target: "enemy", damage: 5, blurb: "A weight of black water on an enemy. On a hit, it leaves water under the target, and it must save or take a stack of Drowning." },
  pull_of_the_deep: { id: "pull_of_the_deep", name: "Pull of the Deep", stat: "int", target: "all_enemies", damage: 4, blurb: "The sea drags at a small patch some way off. Every enemy in it takes a little damage (less if they brace), and those that fail to brace take a stack of Drowning. It leaves the patch under water." },
  vile_splash: { id: "vile_splash", name: "Vile Splash", stat: "int", target: "enemy", damage: 5, blurb: "A splash of foul bilge at an enemy some way off: it takes damage (less if it braces), and if it fails to brace, poison is left on the ground under it: whoever stands in it is hurt and Poisoned." },
  drink_deeply: { id: "drink_deeply", name: "Drink Deeply", stat: "int", target: "self", heal: 13, blurb: "Drink deep from the chalice. Heal yourself a great deal, but you are Poisoned for a time: your attacks are rolled with disadvantage." },
  punch: { id: "punch", name: "Punch", stat: "str", target: "enemy", damage: 2, blurb: "Bare knuckles. All you have without a weapon in hand." },
  cleave: { id: "cleave", name: "Cleave", stat: "str", target: "all_enemies", damage: 4, blurb: "A wide swing through the hexes beside you, an attack on each enemy in them." },
  thornlash: { id: "thornlash", name: "Thornlash", stat: "wis", target: "enemy", damage: 5, saveOr: { effect: "slowed", turns: 2 }, blurb: "Thorns that dig in. On a hit, the target must save or be Slowed." },
  rejuvenate: { id: "rejuvenate", name: "Rejuvenate", stat: "wis", target: "ally", heal: 6, blurb: "Heal an ally (or yourself) now, and the same again at the start of their next turn." },
  hex: { id: "hex", name: "Hex", stat: "int", target: "enemy", damage: 5, saveOr: { effect: "fumbling", stacks: 1 }, blurb: "A slow curse on the target. On a hit, it must save or be Fumbling: its next attack is rolled with disadvantage." },
  soul_drain: { id: "soul_drain", name: "Soul Drain", stat: "int", target: "enemy", damage: 9, drain: { share: 0.5 }, blurb: "Takes some of their life for yours: heals you for a share of the damage dealt." },
  // Class abilities: chosen for a hero's slots from their class's pool (classabilities.ts), not given by a weapon.
  // Paladin. The two auras are conditions on the Paladin in a fight (zone/kit.ts AURAS).
  beacon_aura: { id: "beacon_aura", name: "Beacon Aura", target: "self", blurb: "For a time you shine: you light the dark around you, and you and allies near you hit more often." },
  healing_aura: { id: "healing_aura", name: "Healing Aura", stat: "vit", target: "self", blurb: "For a time, at the start of each of your turns, you and every ally near you heal a little, more with your Vitality and a little with your Wisdom." },
  might_aura: { id: "might_aura", name: "Might Aura", target: "self", blurb: "For a time you rouse your side: you and allies near you grow stronger in Strength and Intelligence." },
  lighthouse_beam: {
    id: "lighthouse_beam",
    name: "Lighthouse Beam",
    stat: "str",
    target: "all_enemies",
    damage: 6,
    saveOr: { effect: "burning" },
    blurb: "A lighthouse's beam, out from you in a line: every enemy in it takes damage (less if they brace). Those that fail are set Burning. Both grow with your Strength, and a little with your Wisdom.",
  },
  blinding_light: {
    id: "blinding_light",
    name: "Blinding Light",
    stat: "str",
    target: "all_enemies",
    damage: 8,
    bySave: { full: { effect: "blinded", turns: 2, amount: 1 }, crit: { effect: "blinded", turns: 2, amount: 2 } },
    blurb: "A blaze of light in a cone: every enemy in it takes damage (less if they brace). Those that fail are Blinded, worse on a critical fail: their attacks have disadvantage, and their abilities reach less far.",
  },
  lead_the_charge: { id: "lead_the_charge", name: "Lead the Charge", stat: "str", target: "enemy", damage: 5, heal: 3, blurb: "Leap at an enemy and strike them (more with Strength). You, and every ally near where you set off from, heal a little (more with Wisdom), and those allies move further for each AP on their next turn." },
  branding_strike: { id: "branding_strike", element: "fire", name: "Branding Strike", stat: "str", target: "enemy", damage: 7, targetEffect: { effect: "burning" }, blurb: "A searing blow that hits harder than most, and sets the target Burning, hotter the more Wisdom you have." },
  soothing_rain: { id: "soothing_rain", name: "Soothing Rain", stat: "int", target: "ally", blurb: "A rain cloud over a small patch for a few turns. It lays water under itself, and heals your side a little as it comes (more with Intelligence), as each of you starts a turn in it, and the first time on a turn each of you walks into it." },
  chain_lightning: { id: "chain_lightning", element: "lightning", name: "Chain Lightning", stat: "int", target: "enemy", damage: 4.5, blurb: "Lightning strikes an enemy, then leaps to the nearest enemy it has not struck yet, and on, to every one it can reach. Each braces for less. More to anything Wet." },
  roar_of_thunder: { id: "roar_of_thunder", name: "Roar of Thunder", stat: "int", target: "enemy", bySave: { weak: { effect: "reeling", turns: 1, amount: 2 }, full: { effect: "stunned", turns: 1 }, crit: { effect: "stunned", turns: 1 } }, blurb: "A thunderclap that never misses: the enemy is thrown back from you, and saves: Reeling if it makes it (less AP on its next turn), Stunned if it fails." },
  snowstorm: {
    id: "snowstorm",
    element: "ice",
    name: "Snowstorm",
    stat: "int",
    target: "all_enemies",
    bySave: { full: { effect: "frozen", turns: 1, resist: 1 }, crit: { effect: "frozen", turns: 1, resist: 2 } },
    blurb: "Heavy snow and wind over an area for a few turns. Every enemy in it as you cast it, as it starts a turn in it, or the first time on a turn it walks in, saves against a little ice damage (more with Intelligence; less if it braces). One that fails must save again or be Frozen.",
  },
  sleet: {
    id: "sleet",
    element: "ice",
    name: "Sleet",
    stat: "int",
    target: "all_enemies",
    damage: 6,
    bySave: { full: { effect: "frozen", turns: 1, resist: 1 }, crit: { effect: "frozen", turns: 1, resist: 2 } },
    blurb: "Sleet over a small patch some way off. Every enemy there takes ice damage (less if it braces), and the ground freezes over. One that fails to brace must save again or be Frozen.",
  },
  ice_armor: {
    id: "ice_armor",
    element: "ice",
    name: "Ice Armor",
    stat: "int",
    target: "ally",
    blurb: "Ice closes over you or an ally some way off: a shield, bigger with Intelligence, that takes the damage of blows before HP does, and advantage on their next save.",
  },
  hurricane: {
    id: "hurricane",
    name: "Hurricane",
    stat: "int",
    target: "all_enemies",
    bySave: { full: { effect: "reeling", turns: 1, amount: 1 }, crit: { effect: "reeling", turns: 1, amount: 2 } },
    blurb: "A hurricane over an area a little way off, for a few turns, laying water under itself. At the start of each of your turns it moves on, straight away from where you stood as you cast it. Every enemy in it as you cast it, as it starts a turn in it, or the first time on a turn it walks in, saves against damage (more with Intelligence; less if it braces). One that fails is Reeling, worse on a critical fail.",
  },
  trade_winds: { id: "trade_winds", name: "Trade Winds", target: "ally", blurb: "Winds over a wide area for a few turns: your side moves much further in them, and the enemy is Slowed." },
  whirlwind: {
    id: "whirlwind",
    name: "Whirlwind",
    stat: "int",
    target: "all_enemies",
    damage: 2,
    blurb: "A whirlwind over an area some way off: every enemy in it takes damage (less if they brace). Those that fail are thrown up into the air and come down on a random spot near its middle, taking a fall's damage and landing Prone.",
  },
  tidal_wave: { id: "tidal_wave", name: "Tidal Wave", stat: "int", target: "all_enemies", damage: 7, blurb: "A wave rolls out in a line, striking every enemy in it. Those that fail to brace are swept to the end of it, and the line is left under water." },
  bolster: { id: "bolster", name: "Bolster", stat: "vit", target: "self", blurb: "You raise a great ward: you and every ally near you get a shield that takes the damage of blows before HP does, bigger with your Vitality and your Wisdom, until it is spent or the fight ends." },
  show_the_way: { id: "show_the_way", name: "Show the Way", stat: "vit", target: "ally", heal: 3, blurb: "Heal an ally a little and lift every harmful condition off them, and sweep the fire, poison, oil, ice and slime off the way you would walk to them." },
  smugglers_route: { id: "smugglers_route", name: "Smuggler's Route", target: "self", blurb: "Slip through a way only you know: you are on a hex some way off, over walls and water and all, and draw no blows going. Pick an ally beside you first and they come too, to a hex beside where you arrive." },
  sneak: { id: "sneak", name: "Sneak", target: "self", blurb: "You and every ally beside you go Unseen for a few turns: enemies cannot attack you. Using an ability gives you away, but the roll to hit with it has advantage." },
  pickpocket: { id: "pickpocket", name: "Pickpocket", stat: "dex", target: "enemy", damage: 3.5, blurb: "A cut and a quick hand: about as much gold as an enemy carries, more with Dexterity and Agility, once an enemy. Used Unseen it is no cut, just the gold, and you stay Unseen." },
  tactical_retreat: { id: "tactical_retreat", name: "Tactical Retreat", stat: "dex", target: "enemy", damage: 7, blurb: "A heavy blow, and then you are gone if you like: to a hex some way off, over anything between, drawing no blows." },
  bait_and_switch: { id: "bait_and_switch", name: "Bait and Switch", target: "unit", blurb: "Pick an ally or an enemy some way off, in sight. An ally: you trade places with them. An enemy: you are on the open hex beside them nearest you. Nobody draws a blow on the way." },
  throwing_knife: { id: "throwing_knife", name: "Throwing Knife", stat: "dex", target: "enemy", damage: 6, saveOr: { effect: "bleeding" }, blurb: "Throw a knife at an enemy as far off as you can throw. On a hit, it cuts, harder with Dexterity, and the target must save or take a stack of Bleeding." },
  smoke_bomb: { id: "smoke_bomb", name: "Smoke Bomb", target: "ally", blurb: "Throw a smoke bomb as far as you can throw. It fills an area with smoke for a few turns: your side in it is Obscured, so attacks against them have disadvantage and theirs have advantage, and enemies in it are Blinded." },
  contraband_firebomb: { id: "contraband_firebomb", name: "Contraband: Fire Bomb", stat: "dex", target: "ally", blurb: "Buy a fire bomb, off the books, and slip it to an ally or to yourself. Throw it within a few turns, or it is gone. It costs gold, more with your Dexterity and Agility." },
  contraband_poison: { id: "contraband_poison", name: "Contraband: Poison Flask", stat: "dex", target: "ally", blurb: "Buy a poison flask, off the books, and slip it to an ally or to yourself. Throw it within a few turns, or it is gone. It costs gold, more with your Dexterity and Agility." },
  contraband_healing: { id: "contraband_healing", name: "Contraband: Healing Potion", stat: "dex", target: "ally", blurb: "Buy a healing potion, off the books, and slip it to an ally or to yourself. Drink or throw it within a few turns, or it is gone. It costs gold, more with your Dexterity and Agility." },
  coral_field: { id: "coral_field", name: "Coral Field", stat: "wis", target: "all_enemies", blurb: "Coral bursts up over an area for a few turns. It does your side no harm, but cuts (more with Wisdom and Vitality) and Slows the enemy, once a turn, as they start a turn in it or walk into it." },
  aqueous_regeneration: { id: "aqueous_regeneration", name: "Aqueous Regeneration", stat: "wis", target: "ally", heal: 5, blurb: "Heal an ally (or yourself) now, and they regenerate as much at the start of each of their turns for a few turns. Both are bigger while they stand in water." },
  coral_armor: { id: "coral_armor", name: "Coral Armor", stat: "wis", target: "ally", blurb: "Grow a shell of coral on an ally (or yourself) for a few turns: more Defence, and any enemy that lands a blow on them up close is cut by it." },
  revitalizing_splash: { id: "revitalizing_splash", name: "Revitalizing Splash", stat: "wis", target: "ally", heal: 6, blurb: "A wave of healing over a small patch: a fair heal for everyone of your side in it, even the fallen, and the ground left under water." },
  summon_sea_turtle: { id: "summon_sea_turtle", name: "Summon Sea Turtle", stat: "wis", target: "self", blurb: "Call a sea turtle onto a hex some way off. It is yours to play, on your turn: slow, but hard to hurt, and much quicker over water, with a fair bite. It grows with your Vitality and Wisdom. It stays till the fight is over; calling another sends the first away." },
  turtle_bite: { id: "turtle_bite", name: "Bite", stat: "wis", target: "enemy", damage: 3.5, blurb: "A sea turtle's beak, hard to shake." },
  summon_sea_snake: { id: "summon_sea_snake", name: "Summon Sea Snake", stat: "wis", target: "self", blurb: "Call a sea snake onto a hex some way off. It is yours to play, on your turn: quick, and quicker over water, but easy to hit, with a bite that may leave an enemy Poisoned. It grows with your Vitality and Wisdom. It stays till the fight is over; calling another snake sends the first away, but a sea turtle can stay out beside it." },
  snake_bite: { id: "snake_bite", name: "Bite", stat: "wis", target: "enemy", damage: 5, saveOr: { effect: "poisoned", turns: 2 }, blurb: "A sea snake's fangs. On a hit, the target must save against the Druid's DC or be Poisoned." },
  summon_seagulls: { id: "summon_seagulls", name: "Summon Seagulls", stat: "wis", target: "self", blurb: "Call seagulls onto hexes some way off. They are yours to play, on your turn: they fly over water, cliffs and rough ground, are hard to hit and good at saves, but each has only a fraction of your HP. Their pecks and their HP grow with your Wisdom. They stay till the fight is over; calling them again sends the first ones away." },
  gull_peck: { id: "gull_peck", name: "Peck", stat: "wis", target: "enemy", damage: 7, blurb: "A seagull's beak, sharper with the Druid's Wisdom." },
  deluge: { id: "deluge", name: "Deluge", stat: "wis", target: "all_enemies", damage: 5, saveOr: { effect: "reeling", turns: 1, amount: 1 }, blurb: "A deluge of water pours down on a small patch some way off. Every enemy there saves against its damage (more with Wisdom; less if it braces), and one that fails is Reeling (less AP on its next turn). It leaves the patch under water." },
  sea_anemone: { id: "sea_anemone", name: "Sea Anemone", stat: "wis", target: "ally", blurb: "Set a sea anemone on a hex some way off for a few turns. Your side standing on it gets better saves and heals a little at the start of each turn (more with Wisdom and Vitality). Every enemy that ends its turn on it or beside it saves against its sting (more with Wisdom; less if it braces)." },
  water_elemental_form: { id: "water_elemental_form", name: "Water Elemental Form", stat: "wis", target: "ally", blurb: "Turn yourself or an ally a little way off into a water elemental for a few turns: HP of its own that blows take first (more with your Vitality; the form ends when it is gone), a higher Defence and better saves. In the form they use the elemental's abilities in place of their own, each growing with your Wisdom, and still have all their items." },
  water_slam: { id: "water_slam", name: "Water Slam", stat: "wis", target: "enemy", damage: 8, blurb: "A crushing blow of water at an enemy beside you, harder with the Druid's Wisdom." },
  gush: { id: "gush", name: "Gush", stat: "wis", target: "enemy", damage: 5, blurb: "A jet of water at an enemy some way off, harder with the Druid's Wisdom. On a hit, it must save or be pushed away (further on a critical fail)." },
  whirlpool: { id: "whirlpool", name: "Whirlpool", stat: "wis", target: "all_enemies", damage: 8, saveOr: { effect: "prone", turns: 1 }, blurb: "A whirlpool round you: every enemy in it takes damage, harder with the Druid's Wisdom (less if they brace), and those that fail are knocked Prone." },
  water_whip: { id: "water_whip", name: "Water Whip", stat: "wis", target: "all_enemies", damage: 2, blurb: "A lash of water in a cone: every enemy in it takes a little damage, more with the Druid's Wisdom (less if they brace), and those that fail are pushed away (further on a critical fail)." },
  lively_shanty: { id: "lively_shanty", name: "Lively Shanty", stat: "int", target: "self", blurb: "Strike up a lively shanty for a few turns: you and every ally near you hit more often and harder. An ally in it can join the song: it reaches further, they get advantage on their next attack, and everyone in it hits better still until your next turn. A new shanty ends the one playing." },
  dour_shanty: { id: "dour_shanty", name: "Dour Shanty", target: "self", blurb: "Strike up a dour shanty for a few turns: you and every ally near you get more Defence. An ally in it can join the song: it reaches further, they are Guarded, and everyone in it gets more Defence still until your next turn. A new shanty ends the one playing." },
  windgod_shanty: { id: "windgod_shanty", name: "Wind-god's Shanty", target: "self", blurb: "Strike up a shanty to the wind-god for a few turns: you and every ally near you move further for each AP of movement and cannot be Slowed. An ally in it can join the song: it reaches further, they Disengage (no blows drawn moving away this turn), and everyone in it moves further still until your next turn. A new shanty ends the one playing." },
  chorus: { id: "chorus", name: "Chorus", stat: "int", target: "all_enemies", damage: 3, targetEffect: { effect: "slowed", turns: 2 }, blurb: "A roar of voices over an area: every enemy in it is struck (less if they brace) and those who fail are Slowed. Your allies in it are not hurt: each one sings along, adding a share of its base damage, more with your Agility." },
  revitalizing_shanty: { id: "revitalizing_shanty", name: "Revitalizing Shanty", stat: "agi", target: "self", blurb: "Strike up a revitalizing shanty for a few turns: you and every ally near you regenerate a little at the start of each of their own turns, more with your Agility. An ally in it can join the song: it reaches further, they heal at once (more with your Agility), and everyone in it regenerates more until your next turn. A new shanty ends the one playing." },
  tomfoolery: { id: "tomfoolery", name: "Tomfoolery", stat: "agi", target: "enemy", damage: 5, saveOr: { effect: "prone", turns: 1 }, blurb: "Make a fool of an enemy some way off. It saves against the damage (more with your Agility and Intelligence), and if it fails it falls Prone. Then every hero near it who can see it, you too, laughs: each laugh leaves it a stack of Fumbling." },
  go_for_it: { id: "go_for_it", name: "Go for it!", target: "ally", blurb: "Cheer on an ally some way off: Vigor for a turn, so their next turn starts with extra AP, though never past the most a turn can hold." },
  imbue_vigor: { id: "imbue_vigor", name: "Imbue Vigor", target: "ally", blurb: "Fill an ally some way off with vigor: Vigor for a few turns, so each of their next turns starts with extra AP, though never past the most a turn can hold. It adds to any Vigor they have." },
  wave_of_mutilation: { id: "wave_of_mutilation", name: "Wave of Mutilation", stat: "agi", target: "all_enemies", damage: 4, saveOr: { effect: "weakened", turns: 1 }, blurb: "A wide wave of sound rolls out from you: every enemy in it takes damage (more with Agility; less if they brace). Those that fail are Weakened for a turn, worse at every save." },
  lead_by_example: { id: "lead_by_example", name: "Lead by Example", stat: "int", target: "enemy", damage: 8.8, blurb: "A heavy blow of sound at an enemy. If it lands, the ally nearest the target is Inspired: advantage on their next attack." },
  falling_star: { id: "falling_star", element: "fire", name: "Falling Star", stat: "wis", target: "enemy", damage: 11, targetEffect: { effect: "burning" }, blurb: "Bring a star down on an enemy some way off: a heavy blow that, if it lands, sets them Burning, hotter the more Wisdom and Intelligence you have, and lights them with Guiding Light for a few turns (every attack on them has advantage)." },
  constellation: { id: "constellation", name: "Constellation", stat: "wis", target: "self", damage: 5, blurb: "Set a star on a hex some way off and draw lines of starlight from it to the nearest ally within reach (you too), from them to the next, and on through every ally it can reach. Your side is untouched; every enemy under the star or a line takes damage (less if they brace), and those that fail to brace are lit with Guiding Light for a few turns." },
  new_moon: { id: "new_moon", name: "New Moon", stat: "wis", target: "all_enemies", damage: 10.4, blurb: "Put out every Guiding Light at once, wherever it is: each enemy that was lit takes heavy damage, no roll to dodge it." },
  destiny: { id: "destiny", name: "Destiny", target: "ally", blurb: "Mark a hex some way off, not beside you or any ally, until the end of next round. The first of your side to walk onto it is Destined for a few turns: more damage for every hex they were from the mark when you made it." },
  chart_a_course: { id: "chart_a_course", name: "Chart a Course", target: "self", blurb: "Mark a hex far off with a red X for a few turns: you and your allies move further for each AP of movement, on steps that bring you nearer the mark. A new mark takes the place of the old." },
  north_star: { id: "north_star", name: "North Star", stat: "wis", target: "ally", damage: 7, blurb: "Make an ally (or yourself) the north star for a few turns: every enemy beside them is struck, no roll, and lit with Guiding Light, and every blow they land sets its target Burning, hotter the more Wisdom and Intelligence you have (one stack more if it would have anyway)." },
  meteor_shower: { id: "meteor_shower", name: "Meteor Shower", stat: "wis", target: "all_enemies", damage: 7, blurb: "Call meteors down on several areas, each some way off, picked one at a time; they may overlap. Every enemy in any of them saves once against the damage (more with Wisdom and Intelligence; less if it braces), and each that fails is lit with Guiding Light for a few turns." },
  star_cluster: { id: "star_cluster", name: "Star Cluster", stat: "wis", target: "all_enemies", damage: 5, blurb: "Pick several enemies some way off. Each saves against a shower of stars (more with your Wisdom and Intelligence; less if it braces), and each that fails is lit with Guiding Light for a few turns." },
  great_comet: {
    id: "great_comet",
    name: "Great Comet",
    stat: "wis",
    target: "all_enemies",
    damage: 6,
    bySave: { full: { effect: "frozen", turns: 1, resist: 1 }, crit: { effect: "frozen", turns: 1, resist: 2 } },
    blurb: "A comet streaks out from you in a line, freezing any water it crosses. Every enemy in its path saves against it (more with your Wisdom and Intelligence; less if it braces). One that fails must save again or be Frozen.",
  },
  motes_of_light: { id: "motes_of_light", name: "Motes of Light", stat: "wis", target: "ally", blurb: "Give an ally some way off, and yourself, motes of light each, in place of any left. Each time one of you hurts an enemy with an ability or an attack, a mote is spent for extra damage (more with your Wisdom) to that enemy: a mote a use, however many it hurts. They last until spent or the fight ends." },
  momentum: { id: "momentum", name: "Momentum", stat: "vit", target: "self", blurb: "Leap some way, landing where a Jump could. For every hex you cover you gain a shield, bigger with Vitality, added to any you have." },
  deflect: { id: "deflect", name: "Deflect", stat: "vit", target: "self", blurb: "For a few turns, a shot or spell from afar that only grazes you grazes the enemy nearest you as well, and one that misses you on a critical fail lands on that enemy in full." },
  endure: { id: "endure", name: "Endure", stat: "vit", target: "self", selfEffect: { effect: "guarded", turns: 1 }, blurb: "Dig in and endure: a high shield, bigger with your Vitality, which takes the damage of blows before HP does until it is spent or the fight ends, and you are Guarded until your next turn." },
  overwhelm: { id: "overwhelm", name: "Overwhelm", stat: "str", target: "enemy", blurb: "Throw your weight at an enemy beside you, an attack that does no harm: on a hit, it is driven back (less on a weak hit, more on a critical). Driven into a wall, rock or anything else nobody can pass, it is Stunned and loses its next turn." },
  stone_wall: { id: "stone_wall", name: "Stone Wall", target: "self", blurb: "Raise a wall of several hexes, each some way off and touching another, for a few rounds. Nobody gets through it or leaps over it. Your side sees and shoots over it, and has more Defence standing beside it; the enemy cannot see through it at all." },
  stay_back: { id: "stay_back", name: "Stay Back!", stat: "str", target: "all_enemies", blurb: "Throw out your shield in a wide shove, a few rows deep in front of you. Every enemy there saves: pushed back if it makes it, further if it fails, further still on a critical fail. A perfect save holds its ground." },
  low_tide: { id: "low_tide", name: "Low Tide", stat: "str", target: "all_enemies", damage: 3, blurb: "The sea draws back round you. Every enemy there saves against a little damage, more with Strength (less if it braces); those that fail are dragged toward you. It leaves water on your hex and every hex beside you for a few rounds." },
  depth_charge: { id: "depth_charge", name: "Depth Charge", stat: "str", target: "self", blurb: "Set a mine on an empty hex some way off. Nobody can walk onto it, leap over it or see through it. Anyone knocked, shoved or pulled into it sets it off: every enemy beside it saves against its damage (more with Strength; less if it braces). Only so many can be out at once (a new one past that takes the place of the oldest), and they last until the fight is over." },
  bulwark_strike: { id: "bulwark_strike", name: "Bulwark Strike", stat: "str", target: "enemy", damage: 6, blurb: "Set your shield and swing: you gain a small shield, bigger with your Vitality, on top of any you have, then the blow lands harder by a share of all the shield you carry, up to the most the blow could roll without it." },
  taunt: { id: "taunt", name: "Taunt", target: "all_enemies", blurb: "Bellow a challenge: every enemy near you is Taunted for a time: it attacks no one but you, and comes at you if it cannot reach you yet." },
  curse_of_drowning: { id: "curse_of_drowning", name: "Curse of Drowning", stat: "int", target: "enemy", damage: 6, targetEffect: { effect: "slowed", turns: 2 }, blurb: "Curse an enemy some way off. It saves against the blow (more with Intelligence; less if it braces), and one that fails is Slowed for a time. Save or not, for a few turns it takes a stack of Drowning whenever it starts or ends a turn standing in water." },
  summon_sunken_sailors: { id: "summon_sunken_sailors", name: "Summon Sunken Sailors", stat: "int", target: "self", blurb: "Call drowned sailors up onto a hex some way off and the hex beside it: a cutlass, who can take a beating and hits harder, and a gunner, whose pistol reaches far. They are yours to play, on your turn, till the fight is over; calling them again sends the first ones away." },
  summon_sea_monster: { id: "summon_sea_monster", name: "Summon Sea Monster", stat: "int", target: "self", blurb: "Call a sea monster up out of the deep onto a hex some way off and the hexes beside it: a heap of eyes and tentacles, yours to play, on your turn. It is slow, with a good deal more HP than you, and its tentacles lash the enemies beside it at once. Its HP and its lash grow with your Intelligence. It stays till the fight is over; calling another sends the first away." },
  curse_of_restlessness: { id: "curse_of_restlessness", name: "Curse of Restlessness", stat: "int", target: "enemy", blurb: "Curse an enemy some way off, no roll, for a few turns: it cannot keep still, and spends some of its AP each turn walking a random way, whatever blows that draws." },
  mano_wars_sting: {
    id: "mano_wars_sting",
    name: "Man-o'-War's Sting",
    stat: "int",
    target: "enemy",
    damage: 5,
    bySave: { full: [{ effect: "poisoned", turns: 2 }, { effect: "reeling", turns: 2, amount: 1 }], crit: [{ effect: "poisoned", turns: 2 }, { effect: "reeling", turns: 2, amount: 1 }] },
    blurb: "A man-o'-war's trailing sting on an enemy some way off. They save against its damage (more with Intelligence; less if they brace). One that fails is Poisoned and Reeling for a time.",
  },
  dashed_upon_the_rocks: { id: "dashed_upon_the_rocks", name: "Dashed Upon the Rocks", stat: "int", target: "enemy", blurb: "Pick an enemy some way off, then the way to throw them. They save: pushed that way if they make it (not at all on a perfect save), further if they fail, further still on a critical fail. One that failed and is dashed into something takes more from it, and starts Bleeding." },
  sirens_call: { id: "sirens_call", name: "Siren's Call", stat: "int", target: "all_enemies", blurb: "Raise the image of a siren on a hex some way off, and let her sing. Every enemy near her, round corners and all, saves or starts its next turn walking as near her as it can get, whatever blows that draws; then it goes on as it likes." },
  red_sky_at_morning: { id: "red_sky_at_morning", name: "Red Sky at Morning", target: "all_enemies", blurb: "Turn the sky red over a wide area some way off: every enemy under it saves, and one that fails reads the omen and attacks with disadvantage for a few turns." },
  unholy_waters: { id: "unholy_waters", name: "Unholy Waters", stat: "int", target: "all_enemies", blurb: "Flood an area some way off with water for a few turns, bar the hexes enemies stand on: those burst into flame under them instead, for a short while. The flames, and the Burning they leave, are hotter the more Intelligence and Dexterity you have." },
  the_black_spot: { id: "the_black_spot", name: "The Black Spot", target: "enemy", blurb: "Press the Black Spot on an enemy some way off, no roll, for a few turns: it attacks with disadvantage, and takes a stack of Drowning at the end of each of its turns. If it falls before the Spot runs out, the Spot passes to the nearest of its side." },
  sailor_pistol: { id: "sailor_pistol", name: "Pistol", stat: "int", target: "enemy", damage: 5, blurb: "A drowned gunner's pistol, somehow still dry enough to fire." },
  monster_lash: { id: "monster_lash", name: "Lash", stat: "int", target: "enemy", damage: 5, blurb: "A sea monster's tentacles, lashing out at the enemies beside it." },
  sailor_scimitar: { id: "sailor_scimitar", name: "Scimitar", stat: "int", target: "enemy", damage: 6, blurb: "A drowned sailor's scimitar, rusted but sharp enough." },
  stoke_the_fire: { id: "stoke_the_fire", element: "fire", name: "Stoke the Fire", stat: "str", target: "all_enemies", damage: 6, saveOr: { effect: "burning", stacks: 1 }, blurb: "Flame bursts off you: every enemy beside you takes damage (less if they brace), and those that fail to brace are set Burning, hotter the more Wisdom you have." },
};

export interface WeaponDef {
  id: string;
  name: string;
  /** The class that can use it. Left out, anyone can. */
  classId?: string;
  abilities: string[];
  /** The class weapon it is nearest to: drawn as that one where it has no shape of its own. */
  looksLike?: string;
}

export const WEAPONS: Record<string, WeaponDef> = {
  mace: { id: "mace", name: "Anchor Mace", classId: "paladin", abilities: ["bash", "recover"] },
  cutlass: { id: "cutlass", name: "Breakwater Cutlass", classId: "paladin", abilities: ["cleave", "block"] },
  staff: { id: "staff", name: "Squall Staff", classId: "mage", abilities: ["shock", "mend"] },
  logbook: { id: "logbook", name: "Logbook of Gales", classId: "mage", abilities: ["slicing_wind", "winds_blessing"] },
  gutting_knives: { id: "gutting_knives", name: "Twin Gutting Knives", classId: "rogue", abilities: ["stab", "eviscerate"] },
  shortbow: { id: "shortbow", name: "Crow's Nest Shortbow", classId: "rogue", abilities: ["bow_shot", "take_aim"] },
  driftwood_staff: { id: "driftwood_staff", name: "Driftwood Staff", classId: "druid", abilities: ["thornlash", "rejuvenate"] },
  sickle: { id: "sickle", name: "Kelp Sickle", classId: "druid", abilities: ["sea_slash", "binding_kelp"] },
  lute: { id: "lute", name: "Dockside Lute", classId: "bard", abilities: ["dissonance", "encore"] },
  bosuns_pipe: { id: "bosuns_pipe", name: "Bosun's Pipe", classId: "bard", abilities: ["blasting_tone", "soothing_tone"] },
  squeeze_box: { id: "squeeze_box", name: "Squeeze Box", classId: "bard", abilities: ["bellows_blast", "hornpipe"] },
  orb: { id: "orb", name: "Sextant Orb", classId: "sage", abilities: ["starbeam", "st_elmos_fire"] },
  scepter: { id: "scepter", name: "Tidestone Scepter", classId: "sage", abilities: ["water_burst", "rust_armor"] },
  foghorn_axe: { id: "foghorn_axe", name: "Foghorn Axe", classId: "warden", abilities: ["disarming_chop", "against_the_waves"] },
  ships_anchor: { id: "ships_anchor", name: "Ship's Anchor", classId: "warden", abilities: ["sturdy_blow", "stand_strong"] },
  grimoire: { id: "grimoire", name: "Drowned Grimoire", classId: "warlock", abilities: ["hex", "soul_drain"] },
  // Drawn like another weapon of the class (looksLike), with no shape of their own.
  chainshot_flail: { id: "chainshot_flail", name: "Chainshot Flail", classId: "paladin", abilities: ["flail_strike", "armor_crush"], looksLike: "mace" },
  barometer_rod: { id: "barometer_rod", name: "Barometer Rod", classId: "mage", abilities: ["waterbolt", "lightning_strike"], looksLike: "staff" },
  gaff_hook: { id: "gaff_hook", name: "Gaff Hook", classId: "rogue", abilities: ["tear", "snag"], looksLike: "gutting_knives" },
  coral_staff: { id: "coral_staff", name: "Coral Staff", classId: "druid", abilities: ["coral_burst", "restore"], looksLike: "driftwood_staff" },
  ships_bell: { id: "ships_bell", name: "Ship's Bell", classId: "bard", abilities: ["peal", "clarion_call"], looksLike: "lute" },
  astrolabe: { id: "astrolabe", name: "Astrolabe", classId: "sage", abilities: ["moonlight", "focus_light"], looksLike: "orb" },
  boarding_pike: { id: "boarding_pike", name: "Boarding Pike", classId: "warden", abilities: ["goading_strike", "throw_pike"], looksLike: "foghorn_axe" },
  bilge_chalice: { id: "bilge_chalice", name: "Bilge Chalice", classId: "warlock", abilities: ["vile_splash", "drink_deeply"], looksLike: "grimoire" },
  // Ship's guns: no class of their own. Anyone can find one in loot and fire it.
  pistol: { id: "pistol", name: "Flintlock Pistol", abilities: ["pistol_shot", "pistol_whip"] },
  blunderbuss: { id: "blunderbuss", name: "Blunderbuss", abilities: ["bludgeon", "scattershot"] },
  harpoon_gun: { id: "harpoon_gun", name: "Harpoon Gun", abilities: ["barbed_line", "harpoon_shot"] },
  undertow_staff: { id: "undertow_staff", name: "Undertow Staff", classId: "warlock", abilities: ["sink", "pull_of_the_deep"] },
};

/** What a hero can do with nothing in hand. */
export const UNARMED_ABILITIES: string[] = ["punch"];

/** The abilities a weapon gives, by its id; with no weapon (or one that is not known), bare hands. */
export const abilitiesFor = (weapon: string | null | undefined): string[] => (weapon ? WEAPONS[weapon]?.abilities : undefined) ?? UNARMED_ABILITIES;

// ---------- enemies ----------

export interface EnemyDef {
  kind: string;
  name: string;
  /** Hit points at tier 1 (zone/kit.ts enemyHp grows them with the tier). */
  hp: number;
  /**
   * What share of its tier-1 HP it gains for every tier past the first, in place of zone/kit.ts ENEMY_TIER_GROWTH.hp:
   * for one that should toughen faster or slower than the rest. Left out on nearly all.
   */
  hpGrowth?: number;
  /** What a hero's attack has to roll to hit it, at tier 1 (zone/kit.ts enemyDefence grows it with the tier). */
  defence: number;
  /** Hexes of open ground 1 AP of movement buys it (an ordinary hero gets 2); 0 never moves. */
  move: number;
  /** Added to its initiative roll, as HERO_ROLLS.initiative is to a hero's (zone/rules.ts). */
  init: number;
  /** Added to every saving throw it makes, and to the DC of catching the edge when it shoves (as 10 + this), the same at every tier (zone/kit.ts enemySave). Saves against its abilities are made against their potency (zone/enemyabilities.ts). */
  save: number;
  xp: number;
  boss?: boolean;
  /**
   * How many hexes it stands on: 1 when not said, or 3, a triangle of hexes all touching (zone/geometry.ts span). One
   * bigger than a hex is too heavy to be pushed, pulled or knocked about by anything.
   */
  size?: 1 | 3;
  /** The abilities it starts with, by id (zone/enemyabilities.ts ENEMY_ABILITIES). Each enemy carries its own copy. */
  abilities: string[];
  /**
   * Grows back `amount` HP at the start of each of its turns, unless it has the effect `unless` on it (a troll and
   * fire); with `where: "water"`, only while it is in water, open sea or a wet patch (a squid; zone/engine.ts regenOf).
   */
  regen?: { amount: number; unless: EffectKind; name: string; where?: "water" };
  /** Takes this many times the damage from hits of an element (Element): a squid and fire or ice, half as much again. */
  weakTo?: Partial<Record<Element, number>>;
  /** What hurts whoever lands a blow on it up close (a slime's Acid Armor; combat.ts thorns). */
  retort?: Retort;
  /** Ground it is at home on: what slows anyone else there quickens it instead (a spider on web; zone/surfaces.ts). */
  homeGround?: SurfaceKind[];
  /** Ground that does nothing to it at all, as it walks on or stands in it (an ember hound in fire; zone/surfaces.ts). */
  groundImmune?: SurfaceKind[];
  /**
   * What comes with it, for a boss that does not stand alone (a Kraken's arms): so many of `kind` for a party of one to
   * six (`count`, the party less one), beside it in its band (zone/gen.ts groupKinds).
   */
  retinue?: { kind: string; count: readonly number[] };
  /**
   * On a voyage, how many hexes off the ship's side it comes up when it surfaces (zone.ts `board`): 1 when not said,
   * right against her hull. A great one (a Kraken) comes up further out, its arms between it and her.
   */
  offshore?: number;
  /**
   * Struck by hand from this many hexes off, not only from beside it: its body stands over where it is (a Kraken's arm
   * arched over a ship's rail, its head reared up beside her). zone/geometry.ts `reaches`.
   */
  struckFrom?: number;
  /**
   * While its own have hold of her (a Kraken's arms on her mast, its `hull` effect's `grip`), it hauls itself up onto her
   * rail by them: drawn there, the arms that hold her running from its body; its abilities that reach further then do
   * (EnemyAbilityDef `whileGripping` `range`).
   */
  climbs?: boolean;
}

/**
 * A passive that bites back: whoever lands a blow on its bearer up close takes `damage` (at tier 1, grown with the
 * bearer's tier as an ability's is, rules.ts scaled, then turned into a range as an ability's is), told as `name`.
 */
export interface Retort {
  name: string;
  damage: number;
  /** What it says on the enemy's card. */
  blurb: string;
}

/** HP a Spitting Squid grows back at the start of each of its turns while in water, and how much more fire and ice hurt it. */
export const SQUID_REGEN = 3;
export const SQUID_WEAKNESS = 1.5;

/** HP a Kraken grows back at the start of each of its turns while in water. */
export const KRAKEN_REGEN = 4;

/** HP a troll grows back at the start of each of its turns, when it is not Burning. */
export const TROLL_REGEN = 3;

export const ENEMIES: Record<string, EnemyDef> = {
  // A training dummy, for a practice map: it soaks up a whole rotation of abilities, barely hits back and never moves.
  dummy: {
    kind: "dummy", name: "Training Dummy", hp: 66, defence: 9, move: 0, save: 2, init: -3, xp: 0,
    abilities: ["wobble"],
  },
  bandit: {
    kind: "bandit", name: "Bandit", hp: 20, defence: 11, move: 2, save: 0, init: 1, xp: 12,
    abilities: ["slash", "cheap_shot", "shove"],
  },
  wolf: {
    kind: "wolf", name: "Dire Wolf", hp: 16, defence: 11, move: 3, save: 0, init: 2, xp: 10,
    abilities: ["wolf_bite", "wolf_lunge"],
  },
  // A beast bruiser: slow and thick-hided, and every blow lands like a falling tree.
  // Where the Brute stuns with a club, the bear tears (bleeding) and only its roar stuns.
  bear: {
    kind: "bear", name: "Cave Bear", hp: 46, defence: 10, move: 2, save: 2, init: -1, xp: 20,
    abilities: ["bear_maul", "rending_swipe", "shove"],
  },
  // The heaviest thing that walks ashore: very slow, and its club lands like a dropped mast, battering whoever
  // stands beside its target too. Its favourite is the slam, every few turns: it shakes the whole crew and leaves
  // them slow on their feet. A pair's worth on its own, like a bear.
  ogre: {
    kind: "ogre", name: "Ogre", hp: 55, defence: 9, move: 2, save: 2, init: -2, xp: 24,
    abilities: ["club_smash", "slam", "shove"],
  },
  // A troll: no tougher than a brute to look at, but its wounds close as you watch. It grows back every
  // turn unless it is Burning, so fire (or a lot of damage at once) is how it is put down. It rakes, chomps (and
  // grows back half of what it bites off), and throws a rock that leaves whoever keeps away reeling.
  troll: {
    kind: "troll", name: "Troll", hp: 35, defence: 10, move: 2, save: 2, init: -1, xp: 22,
    regen: { amount: TROLL_REGEN, unless: "burning", name: "Regenerate" },
    abilities: ["rake", "chomp", "hurl_rock", "shove"],
  },
  // A walking heap of roots and vines out of the fens, as heavy as a troll and as slow to put down, without the trick of
  // growing back. It slams (a hard blow that knocks you down), throws up a wall of vines behind whoever it hits to bar
  // their way out, and a lashing of tendrils whips whoever comes near it.
  shambler: {
    kind: "shambler", name: "Shambler", hp: 35, defence: 10, move: 2, save: 2, init: -1, xp: 22,
    abilities: ["root_slam", "wall_of_vines", "lashing_tendrils"],
  },
  cultist: {
    kind: "cultist", name: "Cultist", hp: 19, defence: 10, move: 2, save: 0, init: 0, xp: 14,
    abilities: ["dark_bolt", "immolate"],
  },
  // A junior of the cult: it has no blade or bolt, only a curse that cracks a hero's guard, and a rite that calls a Sea Imp to its side.
  acolyte: {
    kind: "acolyte", name: "Acolyte", hp: 19, defence: 10, move: 2, save: 0, init: 0, xp: 14,
    abilities: ["sundering_curse", "call_sea_imp"],
  },
  // What an Acolyte calls up out of the brine (Call Sea Imp): small, frail and quick, with a weak claw.
  sea_imp: {
    kind: "sea_imp", name: "Sea Imp", hp: 8, defence: 11, move: 3, save: 0, init: 2, xp: 3,
    abilities: ["imp_claw"],
  },
  brute: {
    kind: "brute", name: "Brute", hp: 31, defence: 10, move: 2, save: 2, init: -1, xp: 18,
    abilities: ["beatdown", "battering_ram", "great_cleave"],
  },
  // An archer keeps its distance and shoots; every few turns it looses a rain of arrows over a hex and the ring round it.
  // Out at sea: it surfaces beside a ship's hull and stays there, never coming aboard (it has no legs for a deck),
  // spitting ink at whoever is nearest the rail. Ink in the eyes makes the next blows go wide.
  squid: {
    kind: "squid", name: "Spitting Squid", hp: 19, defence: 10, move: 0, save: 1, init: 2, xp: 12,
    abilities: ["ink_spit", "lash"],
    // A sea creature: fire and ice both go through it, and in the water its wounds close (fire stops them as a troll's).
    weakTo: { fire: SQUID_WEAKNESS, ice: SQUID_WEAKNESS },
    regen: { amount: SQUID_REGEN, unless: "burning", name: "Regenerate", where: "water" },
  },
  // ---- what the deep sea sends ----
  // A kraken: the great one, up out of the deep beside a ship with its arms round her. It never comes aboard. Its beak
  // tears whoever stands at its rail, its ink fogs the deck, and every few turns its arms tighten and crush her timbers.
  // Fire and ice go through it, and in the water its wounds close, as a squid's do. Its arms come up all round her.
  kraken: {
    kind: "kraken", name: "Kraken", hp: 115, defence: 11, move: 0, save: 3, init: 0, xp: 60, boss: true,
    abilities: ["crushing_beak", "ink_cloud", "crushing_hold", "squid_toss", "deep_dive"],
    weakTo: { fire: SQUID_WEAKNESS, ice: SQUID_WEAKNESS },
    regen: { amount: KRAKEN_REGEN, unless: "burning", name: "Regenerate", where: "water" },
    retinue: { kind: "kraken_arm", count: [2, 2, 3, 3, 4, 4] },
    climbs: true,
    offshore: 3,
    // (Three hexes off her side, and the half-hexes along her rail are no footing: four from where a hero can stand.)
    struckFrom: 4,
  },
  // One of a kraken's arms, up out of the water beside her: it lashes across the deck, and wraps round whoever it can
  // reach and holds them there. Cut it and it sinks away.
  kraken_arm: {
    kind: "kraken_arm", name: "Kraken Arm", hp: 24, defence: 10, move: 0, save: 1, init: 1, xp: 10,
    abilities: ["constrict", "arm_lash", "mast_grip"],
    weakTo: { fire: SQUID_WEAKNESS, ice: SQUID_WEAKNESS },
    // A hex off her side, arching up over her rail onto the deck: whoever stands at the rail can strike it.
    offshore: 2,
    struckFrom: 3,
  },
  archer: {
    kind: "archer", name: "Archer", hp: 16, defence: 11, move: 2, save: 0, init: 1, xp: 13,
    abilities: ["volley", "rain_of_arrows"],
  },
  // A raider who goes past the front for whoever hangs back (its Mind's `backline`, zone/kit.ts), and is there in a blink.
  cutthroat: {
    kind: "cutthroat", name: "Cutthroat", hp: 20, defence: 11, move: 2, save: 0, init: 1, xp: 12,
    abilities: ["stab", "shadowstep"],
  },
  // A raider with a pistol: it shoots as far and as hard as an Archer, and takes the odd careful shot at a hero's head.
  gunner: {
    kind: "gunner", name: "Gunner", hp: 16, defence: 11, move: 2, save: 0, init: 1, xp: 13,
    abilities: ["pistol_shot", "headshot"],
  },
  // A pack beast scarred by old fights: a Dire Wolf with more HP, whose Festering Bite leaves a wound that halves the healing it gets.
  scarred_wolf: {
    kind: "scarred_wolf", name: "Scarred Wolf", hp: 20, defence: 11, move: 3, save: 0, init: 2, xp: 11,
    abilities: ["wolf_bite", "festering_bite"],
  },
  // A huge beast of the hills, a Cave Bear's size: its Crushing Maul slows, its Deep Cuts open a wound that makes every blow of
  // its after hurt more, and its Barrel Through flattens a band three hexes wide. Stats as the Cave Bear's.
  giant_wolverine: {
    kind: "giant_wolverine", name: "Giant Wolverine", hp: 46, defence: 10, move: 2, save: 2, init: -1, xp: 20,
    abilities: ["wolverine_maul", "deep_cuts", "barrel_through"],
  },
  // A flat, long-legged cousin of the Giant Spider (its stats, and as untroubled by poison and web): its bite leaves Venom as well as
  // Slowed on whoever fails to shake it off, and its Skitter slips it from hero to hero without a blow drawn.
  huntsman_spider: {
    kind: "huntsman_spider", name: "Huntsman Spider", hp: 17, defence: 11, move: 3, save: 0, init: 1, xp: 11,
    abilities: ["huntsman_bite", "skitter"],
    groundImmune: ["poison", "slime"],
    homeGround: ["web"],
  },
  // A compact cousin of the Giant Spider that fights from afar (its stats, and as untroubled by poison and web): it spits Venom at
  // whoever it hits from 5 hexes off, and springs back out of reach of anyone who closes in, leaving web along the way.
  spitting_spider: {
    kind: "spitting_spider", name: "Spitting Spider", hp: 17, defence: 11, move: 3, save: 0, init: 1, xp: 11,
    abilities: ["venom_spit", "spring_back"],
    groundImmune: ["poison", "slime"],
    homeGround: ["web"],
  },
  // The biggest of the nest: a heavy's line (a Cave Bear's) with the spiders' ease on poison and web. Its Tarantula Bite is strong and
  // plain, its Irritating Hairs blind a cone of heroes, and its Drag hauls a hero away from their friends (spec.ts `drag`).
  giant_tarantula: {
    kind: "giant_tarantula", name: "Giant Tarantula", hp: 46, defence: 10, move: 2, save: 2, init: -1, xp: 20,
    abilities: ["tarantula_bite", "irritating_hairs", "tarantula_drag"],
    groundImmune: ["poison", "slime"],
    homeGround: ["web"],
  },
  // The Giant Tarantula's line (a heavy's) on a mystical spider that is artillery: its Arcane Bolt, Venom Orb and Star Lance all
  // reach 6 hexes, and it keeps its distance (kit.ts). As untroubled by poison and web as the rest of the nest.
  orbweaver: {
    kind: "orbweaver", name: "Orbweaver", hp: 46, defence: 10, move: 2, save: 2, init: -1, xp: 20,
    abilities: ["arcane_bolt", "venom_orb", "star_lance"],
    groundImmune: ["poison", "slime"],
    homeGround: ["web"],
  },
  // A cultist who fights with a knife, and bleeds itself to hurt all beside it (its Blood Rite: spec.ts `selfHarm`).
  fanatic: {
    kind: "fanatic", name: "Fanatic", hp: 20, defence: 11, move: 2, save: 0, init: 1, xp: 12,
    abilities: ["ritual_cut", "blood_rite"],
  },
  // A knight in spiked black plate: it tears at whoever is close behind its serrated shield and hauls the rest in on a hooked
  // chain (spec.ts `pull` with `all`). As hard to put down as a Brute.
  dark_knight: {
    kind: "dark_knight", name: "Dark Knight", hp: 31, defence: 12, move: 2, save: 2, init: -1, xp: 18,
    abilities: ["spiked_blow", "serrated_shield", "binding_chains"],
  },
  // A beast boss: it howls its pack into a frenzy, tears deep with its bite, and leaps on whoever stands apart.
  pack_leader: {
    kind: "pack_leader", name: "Pack Leader", hp: 79, defence: 12, move: 3, save: 3, init: 2, xp: 40, boss: true,
    abilities: ["howl", "savage_bite", "great_lunge"],
  },
  // A beast boss that comes alone: slow, huge, and it tears through everyone in front of it; its roar leaves the whole crew reeling.
  great_bear: {
    kind: "great_bear", name: "Great Bear", hp: 72, defence: 11, move: 2, save: 3, init: -1, xp: 44, boss: true,
    abilities: ["rending_cleave", "thunderous_roar", "shove"],
  },
  // A guardian boss: slow and alone, but each blow lands like a wall, and the ground it stands on shakes itself apart.
  guardian: {
    kind: "guardian", name: "Guardian", hp: 110, defence: 11, move: 2, save: 3, init: -1, xp: 44, boss: true, size: 3,
    abilities: ["stone_fist", "earthquake", "slowing_field"],
  },
  // The Haunted Caverns' dead. A shade is quick and weak, its touch chills (slows) whoever it lays a hand on, and its
  // wail leaves everyone round it fumbling their next attack.
  shade: {
    kind: "shade", name: "Shade", hp: 17, defence: 11, move: 3, save: 0, init: 1, xp: 12,
    abilities: ["chill_touch", "wail"],
  },
  // Cave bats: weak alone, but quick, and they come in swarms.
  bat: {
    kind: "bat", name: "Cave Bat", hp: 11, defence: 12, move: 3, save: 0, init: 3, xp: 7,
    abilities: ["bat_bite", "fell_swoop"],
  },
  // The smugglers' dead, still guarding their camp: slow and steady, and hard to put down.
  skeleton: {
    kind: "skeleton", name: "Skeleton", hp: 26, defence: 10, move: 2, save: 0, init: 0, xp: 14,
    abilities: ["rusted_cutlass", "memento_mori", "shove"],
  },
  // The dead's heavy: a great thick skeleton, bones heaped on bones. It slams whoever is beside it off their aim, roars
  // the courage out of everyone down a line and all round it, and dries up the water round it to the last drop.
  grave_hulk: {
    kind: "grave_hulk", name: "Grave Hulk", hp: 52, defence: 11, move: 2, save: 2, init: -2, xp: 22,
    abilities: ["grave_slam", "grave_roar", "desiccation"],
  },
  // The dead's other heavy: a ghastly spirit, gaunt and half a skull, trailing off into smoke below the ribs. Its touch draws the
  // life out of whoever is beside it, its curse their strength, and the face it shows down a cone haunts whoever fails to
  // look away, hurting them each turn it can still see them.
  specter: {
    kind: "specter", name: "Specter", hp: 40, defence: 12, move: 3, save: 2, init: 1, xp: 22,
    abilities: ["ghastly_touch", "enfeebling_curse", "terrifying_visage"],
  },
  // A skeleton with a bow: it shoots as an Archer does, and now and then looses an arrow clean through a line of heroes,
  // the strength draining out of whoever it passes through.
  skeleton_archer: {
    kind: "skeleton_archer", name: "Skeleton Archer", hp: 18, defence: 10, move: 2, save: 0, init: 1, xp: 14,
    abilities: ["bone_arrow", "piercing_arrow"],
  },
  // A cave slime: very slow and very tough. Its spat acid eats into armor, and its body burns whoever strikes it by hand.
  // The acid is spent as it burns: it leaves no poison lying about (enemyabilities.ts).
  slime: {
    kind: "slime", name: "Cave Slime", hp: 35, defence: 9, move: 2, save: 2, init: -2, xp: 13,
    abilities: ["engulf", "acid_splash"],
    retort: { name: "Acid Armor", damage: 3, blurb: "Whoever hits it in melee is burned by its acid." },
  },
  // What is bound in the caverns' deepest chamber, guarding the hoard.
  haunt: {
    kind: "haunt", name: "Haunt", hp: 83, defence: 11, move: 2, save: 3, init: 0, xp: 44, boss: true,
    abilities: ["grave_grasp", "ice_spear", "ghastly_fetter", "terror_aura"],
  },
  // ---- what lives out on the atlas's maps ----
  // A hunting spider the size of a hound: quick and frail, its bite leaves venom on the ground, and its web slows
  // whoever it catches from across the way.
  spider: {
    kind: "spider", name: "Giant Spider", hp: 17, defence: 11, move: 3, save: 0, init: 1, xp: 11,
    abilities: ["venomous_bite", "spider_web_spit"],
    groundImmune: ["poison", "slime"],
    homeGround: ["web"],
  },
  // What the nest belongs to: a spider the size of a cart, that webs the whole crew at once.
  broodmother: {
    kind: "broodmother", name: "Broodmother", hp: 92, defence: 11, move: 2, save: 3, init: 0, xp: 44, boss: true,
    abilities: ["impaling_fang", "spin_web", "brood_swarm"],
    homeGround: ["web"],
  },
  // The Broodmother's young, called out of the nest by the pair (Brood Swarm): small, soft and quick, and they bite.
  spiderling: {
    kind: "spiderling", name: "Spiderling", hp: 6, defence: 8, move: 3, save: 0, init: 1, xp: 2,
    abilities: ["spiderling_bite"],
    homeGround: ["web"],
  },
  // The frost's wolves: a dire wolf in all but coat. The cold in its bite slows what it bleeds, and now and then it
  // breathes that cold out over everyone in front of it. (Rime Bite first: it is the one it strikes with at whoever
  // steps away, combat.ts provoke.)
  frost_wolf: {
    kind: "frost_wolf", name: "Frost Wolf", hp: 17, defence: 11, move: 3, save: 0, init: 2, xp: 11,
    abilities: ["rime_bite", "frost_breath"],
    groundImmune: ["ice"],
  },
  // The ashlands' hounds: what they bite catches fire, and now and then the fire in them pulses out all round. (Searing
  // Bite first: it is the one it strikes with at whoever steps away, combat.ts provoke.)
  ember_hound: {
    kind: "ember_hound", name: "Ember Hound", hp: 19, defence: 11, move: 3, save: 0, init: 1, xp: 12,
    abilities: ["searing_bite", "ember_burst"],
    groundImmune: ["fire"],
  },
  // A cave bear's white cousin: as slow, as thick-hided, and every bit as cross, and it brings the blizzard with it.
  snow_bear: {
    kind: "snow_bear", name: "Snow Bear", hp: 48, defence: 10, move: 2, save: 2, init: -1, xp: 21,
    abilities: ["rending_swipe", "blizzard_aura", "shove"],
    groundImmune: ["ice"],
  },
  // The frost's dead: it keeps its distance, slows what its cold reaches, and ices the ground under whoever is bunched up.
  wraith: {
    kind: "wraith", name: "Rime Wraith", hp: 19, defence: 11, move: 2, save: 0, init: 1, xp: 14,
    abilities: ["frost_mote", "icy_bomb"],
    groundImmune: ["ice"],
  },
  // Whoever it is that lives alone in the wood or the fen, and does not care for callers. A hex from across the
  // clearing that leaves whoever it lands on the worse at shaking off what comes next, and a brew flung over its own
  // to mend them.
  witch: {
    kind: "witch", name: "Hedge Witch", hp: 20, defence: 10, move: 2, save: 0, init: 0, xp: 15,
    abilities: ["weakening_hex", "witches_brew"],
  },
  // An old crone of the covens, the Hedge Witch's kin: a curse that saps a hero's guard from across the clearing, and an
  // evil eye that leaves one marked, easy prey for the rest of her side.
  hag: {
    kind: "hag", name: "Hag", hp: 20, defence: 10, move: 2, save: 0, init: 0, xp: 15,
    abilities: ["withering_curse", "evil_eye"],
  },
};

/** What wanders the caverns' tunnels, as an even pick. */
export const CAVERN_LEADS = ["shade", "bat", "skeleton", "slime"] as const;
export type CavernLead = (typeof CAVERN_LEADS)[number];

/**
 * A band in the caverns for a party of `party` heroes: one enemy for a lone
 * hero, a pair for a party, a third for four, a fourth for six. Bats are half
 * an enemy each and come as a swarm.
 */
export function cavernBand(lead: CavernLead, party: number): string[] {
  if (lead === "bat") return ["bat", "bat", ...(party >= 2 ? ["bat"] : []), ...(party >= 4 ? ["bat", "bat"] : []), ...(party >= 6 ? ["bat", "bat"] : [])];
  const second = lead === "skeleton" ? "bat" : lead;
  return [lead, ...(party >= 2 ? [second] : []), ...(party >= 4 ? [lead] : []), ...(party >= 6 ? [second] : [])];
}

