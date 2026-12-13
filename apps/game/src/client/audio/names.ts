// Every name the game asks the audio engine for, most specific first.
//
// The engine plays the first name in a list that the manifest has files for,
// so you can start with one general sound ("impact") and add specific ones
// ("impact.shock") whenever you like, without touching code. `soundNames()`
// lists every name the game can ask for; a test checks the manifest against it,
// so a misspelt event is caught rather than silently never playing.

import { ABILITIES, ENEMIES, ENEMY_ABILITIES, RARITIES, RESOURCE_KINDS, WEAPONS, type Biome, type EffectKind } from "@heylets/world";
import { slug } from "./select";
import { lookEvents } from "../render/conditions";
import { moveEvents } from "../render/moves";

/** How an attack travels, which the renderer already decides for its effects. */
export type AttackStyle = "melee" | "ranged" | "magic";
export const ATTACK_STYLES: AttackStyle[] = ["melee", "ranged", "magic"];

/** Someone in a fight: a hero (kind is their class) or an enemy (kind is the enemy's kind). */
export interface Fighter {
  side: "hero" | "enemy";
  kind: string;
}

const BIOMES: Record<Biome, true> = { plains: true, forest: true, undergrowth: true, hills: true, water: true, dock: true, cobble: true, mud: true, rampart: true, floor: true, wall: true, cave: true, rock: true, gate: true, fog: true, sand: true, paved: true };
const EFFECTS: Record<EffectKind, true> = { bleeding: true, burning: true, stunned: true, guarded: true, taunting: true, slowed: true, hasted: true, fumbling: true, exposed: true, prone: true, sundered: true, reeling: true, memento_mori: true, weakened: true, frozen: true, blinded: true, poisoned: true, festering: true, deep_cuts: true, venom: true, rattled: true, vit_drain: true, str_drain: true, terrifying_visage: true };

const voice = (f: Fighter, what: "attack" | "hurt" | "down") =>
  f.side === "enemy" ? [`enemy.${f.kind}.${what}`, `enemy.${what}`] : [`hero.${f.kind}.${what}`, `hero.${what}`];

export const FISHING_SOUNDS = ["cast", "plop", "nibble", "plunge", "bite", "splash", "snap", "reel", "land"] as const;
export type FishingSound = (typeof FISHING_SOUNDS)[number];

/** A fight on the tiles (a zone): the d20 and what it came to, the fight starting, and the things only the tiles have; in a delve, a chest creaking open and a crate struck and broken. */
export const ZONE_SOUNDS = ["roll", "initiative", "turn.yours", "turn.enemy", "reaction", "shove", "fall", "jump", "throw", "shatter", "burst", "chest_open", "crate_hit", "crate_break", "bell"] as const;
export type ZoneSound = (typeof ZONE_SOUNDS)[number];
/** What can lie on the ground in a zone, and the conditions the tiles add to the old fights' effects. */
export const SURFACE_SOUNDS = ["poison", "fire", "oil", "water", "ice", "slime", "web"] as const;
export const ZONE_CONDITION_SOUNDS = ["poisoned", "prone", "wet"] as const;

/**
 * The open sea round a ship under way: a wave slapping her hull, a crest breaking near her; a harpoon loosed and
 * going into the water, something hauled aboard, a rock striking her, and a creature surfacing.
 */
export const SEA_SOUNDS = ["slap", "crash", "harpoon", "splash", "haul", "strike", "breach", "bell", "cannon", "blast"] as const;
export type SeaSound = (typeof SEA_SOUNDS)[number];

/**
 * What a d20 came to that is worth a sound of its own over the blow (zone/rules.ts landing): `fumble`, a natural 1 to
 * hit (nothing lands); `perfect`, a natural 20 on a save (nothing lands); `made`, a save made (a weak hit lands). A
 * natural 1 on a save needs none: it is a critical hit, and sounds as one (`impact.crit.<side>` of whoever dealt it).
 */
export type RollMoment = "fumble" | "perfect" | "made";
export const ROLL_MOMENTS: RollMoment[] = ["fumble", "perfect", "made"];

/** How a blow came out by its roll, for its sound: whether it landed weakly, and what to lay over it (RollMoment), by who rolled. */
export interface Outcome {
  weak?: boolean;
  moment?: { what: RollMoment; by: Fighter["side"] };
}

/** The pub's game tables. */
export const TABLE_SOUNDS = ["shake", "roll", "settle", "hold", "reveal", "coins", "kraken"] as const;
export type TableSound = (typeof TABLE_SOUNDS)[number];

export const soundName = {
  /** A foot landing, by the ground under it. */
  footstep: (biome: string) => [`footstep.${biome}`, "footstep"],
  /** An attack setting off: the swing, the draw, the cast. `ability` is its display name. */
  attack: (ability: string, style: AttackStyle) => [`attack.${slug(ability)}`, `attack.${style}`, "attack"],
  /** The attacker's voice as it attacks. */
  attackVoice: (f: Fighter) => voice(f, "attack"),
  /** A blow landing. */
  impact: (ability: string, style: AttackStyle) => [`impact.${slug(ability)}`, `impact.${style}`, "impact"],
  /** Laid over the impact of a critical hit, by the side that landed it: a hero's crit and an enemy's sound nothing alike. */
  crit: (by: Fighter["side"]) => [`impact.crit.${by}`],
  /** A blow landing weakly (a weak hit, or a save made against it): played in place of `impact`, glancing rather than biting. */
  weakImpact: (style: AttackStyle) => [`impact.weak.${style}`, "impact.weak"],
  /** Laid over a blow once for everything one move does (see Outcome): what the d20 came to, by the side that rolled it. */
  rolled: (what: RollMoment, by: Fighter["side"]) => (what === "made" ? ["save.made"] : what === "fumble" ? [`fumble.${by}`] : [`save.perfect.${by}`]),
  /** The target's voice as it is hit. */
  hurt: (f: Fighter) => voice(f, "hurt"),
  miss: (ability: string, style: AttackStyle) => [`miss.${slug(ability)}`, `miss.${style}`, "miss"],
  heal: (ability: string) => [`heal.${slug(ability)}`, "heal"],
  healFailed: () => ["heal.fail"],
  /** Damage over time ticking (bleeding, burning). */
  tick: (effect: string) => [`tick.${effect}`, "tick"],
  /** An effect taking hold. */
  effect: (effect: string) => [`effect.${effect}`, "effect"],
  down: (f: Fighter) => [...voice(f, "down"), "down"],
  flee: (ok: boolean) => [ok ? "flee.ok" : "flee.fail", "flee"],
  yourTurn: () => ["turn.yours"],
  /** A letter of someone's words typed out in a conversation. */
  blip: () => ["ui.blip"],
  /** A moment of a fight on the tiles. */
  zone: (what: ZoneSound) => [`zone.${what}`],
  /** A surface laid on the ground, by its kind. */
  surface: (kind: string) => [`surface.${kind}`, "surface"],
  /** A boss's first appearance in a fight. */
  boss: () => ["stinger.boss", "stinger.battle_start"],
  levelUp: () => ["level_up"],
  /** The bell struck twice as someone joins the game. */
  chime: () => ["ui.chime"],
  /** A lightning strike and its thunder, in a storm. The flash on screen follows the take that plays. */
  thunder: () => ["weather.thunder"],
  /** The open sea against the ship. */
  sea: (what: SeaSound) => [`sea.${what}`],
  /** Felling: the axe biting a trunk or a log (by how well a split was struck), and a tree coming down. */
  chop: (grade: "perfect" | "good" | "miss") => [`gather.chop.${grade}`, "gather.chop"],
  fall: (what: "timber") => [`gather.${what}`],
  /** The quarry: the pick striking (a full charge is heavy), a rock giving way, and what it gave. */
  pick: (heavy: boolean) => (heavy ? ["gather.pick.heavy", "gather.pick"] : ["gather.pick"]),
  rockBreak: () => ["gather.rock"],
  /** Fishing: the cast, the float landing, a nibble, the bite, a fish jumping, the line snapping, reeling it in, landing it. */
  fishing: (what: FishingSound) => [`gather.fish.${what}`],
  find: (what: "ore" | "gem") => [`gather.${what}`],
  /**
   * The pub's tables: the dice cup shaken, dice thrown onto the felt, one coming to rest, a die set
   * aside (ship or captain), every die shown after a call, gold going onto the pot, and the Kraken taking a cargo.
   */
  table: (what: TableSound) => [`table.${what}`],
  /** You won a game at a table. */
  tableWin: () => ["table.win", "stinger.victory"],
};

/** Every name the game can ask for. */
export function soundNames(): Set<string> {
  const names = new Set<string>();
  const add = (list: string[] | null) => list?.forEach((n) => names.add(n));
  const attacks = [...Object.values(ABILITIES).map((a) => a.name), ...Object.values(ENEMY_ABILITIES).map((a) => a.name)];
  const fighters: Fighter[] = [
    ...[...new Set(Object.values(WEAPONS).map((w) => w.classId))].filter((kind): kind is string => !!kind).map((kind) => ({ side: "hero" as const, kind })),
    ...Object.keys(ENEMIES).map((kind) => ({ side: "enemy" as const, kind })),
  ];
  for (const biome of Object.keys(BIOMES)) add(soundName.footstep(biome));
  for (const style of ATTACK_STYLES) {
    for (const a of attacks) {
      add(soundName.attack(a, style));
      add(soundName.impact(a, style));
      add(soundName.miss(a, style));
    }
  }
  // Heals come from abilities, and from the druid's Deep Roots and a troll growing back.
  const regrowth = Object.values(ENEMIES).flatMap((e) => (e.regen ? [e.regen.name] : []));
  for (const a of [...attacks, "Deep Roots", ...regrowth]) add(soundName.heal(a));
  for (const f of fighters) {
    add(soundName.attackVoice(f));
    add(soundName.hurt(f));
    add(soundName.down(f));
  }
  for (const e of Object.keys(EFFECTS)) {
    add(soundName.tick(e));
    add(soundName.effect(e));
  }
  // Fights on the tiles: their own moments, the ground, and the conditions and hurts the ground brings.
  for (const z of ZONE_SOUNDS) add(soundName.zone(z));
  for (const s of SURFACE_SOUNDS) add(soundName.surface(s));
  for (const c of ZONE_CONDITION_SOUNDS) add(soundName.effect(c));
  for (const t of ["poison", "fire"]) add(soundName.tick(t));
  for (const style of ATTACK_STYLES) add(soundName.weakImpact(style));
  for (const m of ROLL_MOMENTS) for (const side of ["hero", "enemy"] as const) add(soundName.rolled(m, side));
  [soundName.crit("hero"), soundName.crit("enemy"), soundName.healFailed(), soundName.flee(true), soundName.flee(false), soundName.yourTurn(), soundName.blip(), soundName.chime(), soundName.levelUp(), soundName.thunder()].forEach(add);
  add(["stinger.boss", "stinger.battle_start", "stinger.victory", "stinger.defeat"]);
  // On file, with nothing playing them yet: loot taken, gold paid and something picked up.
  add(["loot", ...RARITIES.map((r) => `loot.${r}`), "gold", "pickup", ...RESOURCE_KINDS.map((k) => `pickup.${k}`)]);
  for (const g of ["perfect", "good", "miss"] as const) add(soundName.chop(g));
  add(soundName.fall("timber"));
  [soundName.pick(true), soundName.rockBreak(), soundName.find("ore"), soundName.find("gem")].forEach(add);
  for (const f of FISHING_SOUNDS) add(soundName.fishing(f));
  for (const t of TABLE_SOUNDS) add(soundName.table(t));
  for (const s of SEA_SOUNDS) add(soundName.sea(s));
  add(soundName.tableWin());
  // What a move or a condition's look plays itself: `<ability id>.<cue>` and `look.<kind>.<cue>`, named by the file that declares it (render/moves, render/conditions).
  add([...Object.keys(moveEvents), ...Object.keys(lookEvents)]);
  return names;
}
