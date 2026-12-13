// An enemy's numbers at a tier: the attacks it makes (EnemyStrike, built from the ability specs in
// enemyabilities.ts), and its Defence, move, saves, HP and regeneration as they grow with its tier. Derived from the
// data in kit.ts alone, so the engine and the AI read them without reading any state of a fight.

import { type RollRange, scaled, rangeFor, reachBlinded } from "./rules";
import { type EnemyAbilityDef, ENEMY_ABILITIES, ENEMY_BURST } from "./enemyabilities";
import { type ByLanding, type Inflict, type StackingEffect, EFFECT_TICK, isStacking, type Retort, ENEMIES, type EnemyDef } from "../content";
import type { AbilitySpec, Effect } from "./spec";
import type { ZoneState, Unit } from "./types";
import { modsOf } from "./mods";
import { ACTION_AP } from "./kit";
import { ruleOf } from "./conditions";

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

/**
 * What an enemy's ability leaves, at this tier: as many stacks as it says, each taking more a turn (enemyTick); one whose
 * number grows with tier (ConditionRule `growsWithTier`: a Specter's drains) with its `amount` grown as its damage is, never
 * under 1. Anything else is as written.
 */
function grownLeft(left: Inflict | undefined, tier: number): Inflict | undefined {
  if (left && "turns" in left && left.amount !== undefined && ruleOf(left.effect).growsWithTier) {
    const amount = Math.max(1, Math.round(scaled(left.amount, tier)));
    return amount === left.amount ? left : (Object.freeze({ ...left, amount }) as Inflict);
  }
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
