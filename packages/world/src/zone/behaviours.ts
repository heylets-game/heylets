// How an enemy weighs up using one of its abilities: a behaviour. Each ability in the pool (enemyabilities.ts) names
// the behaviour that judges it (`behaviour`; by its shape when it names none), so what an enemy does follows from
// what it carries: give it another ability and it weighs that one up too, with no change to the turn (ai.ts).
//
// A behaviour answers two questions about an ability, used from a hex the enemy could stand on:
// - `reaches`: could it be used on any of these from there at all? Cheap, and asked of a great many hexes while
//   the enemy looks for somewhere to go.
// - `value`: at its best from there, on whom, and what is that worth? Null when there is nobody to use it on.
// What the ability then does when used is the rules' business (combat.ts enemyAct), not the behaviour's.

import { hexDistance, hexNeighbors, posKey, type HexPos } from "@gantt-quest/core";
import { tileAt } from "../map";
import { alliesReached, dashWay, leaps, leavesReach, lungeLanding, mendedBy, shiftInto, shoveDest, spreadHexes } from "./combat";
import { has, unseen } from "./engine";
import { HIGH_REACH, blast, covers, gap, inFight, meet, nearOf, reachFrom, reaches, sameHex, seesFor, span, strikes } from "./geometry";
import { SPLASH_SHARE, unitTier, type EnemyStrike, type Mind } from "./kit";
import { DEFAULT_SCALE, diceAverage, scaled } from "./rules";
import { harms } from "./surfaces";
import { kinSpots } from "./summon";
import { diveSpot } from "../voyage/voyage";
import type { Unit, ZoneState } from "./types";

/** What a behaviour is told: the place, and the enemy weighing it up. */
export interface Look {
  state: ZoneState;
  enemy: Unit;
  /** How it likes to fight (kit.ts Mind). */
  mind: Mind;
  /** Its fancy this turn: what it makes of using an ability on someone (null: on everyone round), as a factor on its worth. None: 1. */
  whim?: (attack: EnemyStrike, target: Unit | null) => number;
}

/** An ability used on someone (or on nobody in particular, for one that catches everyone round), and what that is worth. */
export interface Use {
  attack: EnemyStrike;
  target: Unit | null;
  /** For one that lands on more than one hex (`area`, `sweep`): the hex it is aimed at, which need not be the target's. */
  at?: HexPos;
  worth: number;
}

export interface Behaviour {
  reaches(look: Look, from: HexPos, attack: EnemyStrike, targets: readonly Unit[]): boolean;
  value(look: Look, from: HexPos, attack: EnemyStrike, targets: readonly Unit[]): Use | null;
  /**
   * Worth walking somewhere for only if getting there draws no blows (ai.ts weigh): it will step to where it can be used,
   * but not out of anyone's reach for it. None: worth any risk the rest of the turn is.
   */
  riskFree?: boolean;
}

/** Whether an attack of an enemy's reaches from `pos` to a hero: a blow by hand, by the rules of reach (strikes); a leap, by where it could land; a shot, by its range (further from above) and a clear line. */
export function strikeReaches(state: ZoneState, enemy: Unit, pos: HexPos, attack: EnemyStrike, hero: Unit): boolean {
  // A leap (a Dire Wolf's Lunge): anyone it could spring at and land beside.
  if (leaps(attack)) return !!lungeLanding(state, enemy, pos, attack, hero);
  return aimReaches(state, enemy, pos, attack, hero.pos);
}

/**
 * Whether an attack of an enemy's (not a leap) reaches from `pos` to the hex `at`, whoever is on it: as strikeReaches.
 * A big enemy (geometry.ts span) anchored at `pos` reaches from any of its hexes.
 */
export function aimReaches(state: ZoneState, enemy: Unit, pos: HexPos, attack: EnemyStrike, at: HexPos): boolean {
  return span(enemy, pos).some((p) => aimReachesFrom(state, enemy, p, attack, at));
}

function aimReachesFrom(state: ZoneState, enemy: Unit, pos: HexPos, attack: EnemyStrike, at: HexPos): boolean {
  if (attack.range === 1) return strikes(state.map, pos, at);
  // The lie of the land is looked up only where it could settle it: height adds up to HIGH_REACH to a range and takes nothing from it.
  const far = hexDistance(pos, at);
  if (far > attack.range + HIGH_REACH) return false;
  return (far <= attack.range || far <= reachFrom(state.map, pos, at, attack.range)) && seesFor(state, enemy.side, pos, at);
}

/** One way of using an ability, before its fancy and any taunt are counted. */
interface Candidate {
  target: Unit | null;
  /** Where it is aimed, for one that lands on more than one hex. */
  at?: HexPos;
  /** What it is worth to the enemy, before anything below. */
  worth: number;
  /** Whose fancy counts (default: the target's: null for one that catches everyone round). */
  whimOf?: Unit | null;
  /** A factor on the worth that comes after its fancy (what a leap risks). */
  after?: number;
  /** One it would catch has taunted it: three times as much. */
  taunted?: boolean;
}

/**
 * The best of `candidates` once each one's fancy (Look `whim`) and a taunt (three times) are counted, in that order after
 * whatever `after` says: the first of equals. Null if there are none. A behaviour leaves out what is worth nothing.
 */
function bestOf(look: Look, attack: EnemyStrike, candidates: Iterable<Candidate>): Use | null {
  let best: Use | null = null;
  for (const c of candidates) {
    let worth = c.worth * (look.whim?.(attack, c.whimOf !== undefined ? c.whimOf : c.target) ?? 1);
    if (c.after !== undefined) worth *= c.after;
    if (c.taunted) worth *= 3;
    if (!best || worth > best.worth) best = { attack, target: c.target, ...(c.at ? { at: c.at } : {}), worth };
  }
  return best;
}

/** How far from the hex aimed at a clump or a blast covers: a clump (`cluster`) no further than one, a blast as far as it is wide. */
const clumpRadius = (spread: EnemyStrike["kit"]["spread"]): number => (spread?.shape === "blast" ? spread.radius : spread?.shape === "cluster" ? 1 : 0);

/**
 * Every hex it could be aimed at from `from` that is round one of `spots` (`around` says which hexes that is for each: in
 * its order, the first found deciding ties), once each, on the map, and within the attack's reach.
 */
function aimsNear(look: Look, from: HexPos, attack: EnemyStrike, spots: readonly HexPos[], around: (spot: HexPos) => HexPos[]): HexPos[] {
  const { state, enemy } = look;
  const seen = new Set<string>();
  const out: HexPos[] = [];
  for (const spot of spots) {
    for (const p of around(spot)) {
      const key = posKey(p);
      if (seen.has(key)) continue;
      seen.add(key);
      if (tileAt(state.map, p) && aimReaches(state, enemy, from, attack, p)) out.push(p);
    }
  }
  return out;
}

/** Where an ability that lands on more than one hex is aimed, the heroes caught there, and every hex it lands on. */
interface Aim {
  at: HexPos;
  caught: Unit[];
  hexes: HexPos[];
}

/**
 * What an ally caught under ground that hurts (an Immolate's fire, `surface` in HARMFUL) costs an aim, in heroes caught:
 * more than one, so it is laid on its own side only for a clear gain (three heroes and one ally, not two and one).
 */
export const FRIENDLY_FIRE = 1.75;

/** Those of its own side (itself too) that what it leaves on the ground would hurt, aimed as `aim` is. */
function burnsOwn(look: Look, attack: EnemyStrike, aim: Aim): number {
  const ground = attack.kit.surface?.kind;
  if (!ground) return 0;
  return look.state.units.filter((u) => u.side === look.enemy.side && !u.down && harms(u, ground) && aim.hexes.some((p) => covers(u, p))).length;
}

/**
 * Where an ability that lands on more than one hex (`area`, `sweep`, `cone`, `line`, `dash`) could be aimed from `from`, and who each aim
 * catches: any hex it reaches, not only one a hero stands on, so it can come down between two heroes and catch both.
 * Aims that catch nobody are left out. Null for an ability aimed at one hero.
 */
function spreadAims(look: Look, from: HexPos, attack: EnemyStrike, targets: readonly Unit[]): Aim[] | null {
  const { state, enemy } = look;
  const { spread, dash } = attack.kit;
  if (!spread && !dash) return null;
  if (dash) {
    // A dash goes as straight as hexes lie toward its aim: aimed at each hex of the ring as far out as it reaches, it
    // goes every way it can. It catches whoever is on the hexes it passes through, not where it comes to rest.
    const out: Aim[] = [];
    for (const at of blast(state.map, from, attack.range)) {
      if (hexDistance(from, at) !== attack.range) continue;
      const way = dashWay(state, enemy, from, at, attack.range);
      const caught = way ? targets.filter((h) => way.through.some((p) => covers(h, p))) : [];
      if (caught.length > 0) out.push({ at, caught, hexes: way?.through ?? [] });
    }
    return out;
  }
  let aims: HexPos[];
  if (spread && (spread.shape === "cluster" || spread.shape === "blast")) {
    // What lands on a clump round the hex aimed at covers no hex further than one from it: so a hero's own hex, or one
    // beside it. What lands on a blast covers every hex as far from it as it is wide.
    aims = aimsNear(look, from, attack, targets.map((h) => h.pos), (spot) => (spread.shape === "blast" ? blast(state.map, spot, spread.radius) : [spot, ...hexNeighbors(spot, state.map.grid)]));
  } else if (spread?.shape === "sweep") {
    // A sweep is swung toward a hex beside it.
    aims = hexNeighbors(from, state.map.grid).filter((p) => tileAt(state.map, p) && strikes(state.map, from, p));
  } else {
    // A cone or a line points whichever way it is aimed: aimed at each hex of the ring as far out as it reaches, it
    // points every way it can.
    const far = spread!.shape === "cone" ? spread!.rows : (spread as { length: number }).length;
    aims = blast(state.map, from, far).filter((p) => hexDistance(from, p) === far);
  }
  const out: Aim[] = [];
  for (const at of aims) {
    const hexes = spreadHexes(state, attack.kit, from, at) ?? [];
    const caught = targets.filter((h) => hexes.some((p) => covers(h, p)));
    if (caught.length > 0) out.push({ at, caught, hexes });
  }
  return out;
}

/**
 * What leaping from `from` to `land` (a Lunge at someone out of reach) puts at risk, as a factor on what the blow is
 * worth: half as much for each hero it would leap out of reach of who could strike at it as it went, and half again
 * for landing in fire, poison or on ice. 1: it is safe, or there is no leap.
 */
export function leapRisk(state: ZoneState, enemy: Unit, from: HexPos, land: HexPos): number {
  if (from.q === land.q && from.r === land.r) return 1;
  const reacted = state.encounter?.reacted ?? [];
  const strikers = state.units.filter(
    (u) => u.side !== enemy.side && !u.down && !unseen(u) && inFight(state, u.id) && !reacted.includes(u.id) && !has(u, "stunned") && !has(u, "prone") && leavesReach(state, u, enemy, from, land),
  ).length;
  const kind = state.surfaces[posKey(land)]?.kind;
  return 0.5 ** strikers * (harms(enemy, kind) ? 0.5 : 1);
}

/** The heroes a burst from `pos` catches: everyone within its reach (`range`) it can see. */
const caughtBy = (look: Look, pos: HexPos, attack: EnemyStrike, targets: readonly Unit[]): Unit[] =>
  targets.filter((h) => gap(look.enemy, h, pos) <= attack.range && seesFor(look.state, look.enemy.side, ...meet(look.enemy, h, pos)));

/**
 * What a burst that does no harm (Memento Mori) is worth for each hero it would leave its condition on: about a blow,
 * for what it spoils of theirs after. One who has it already is worth nothing to it. At tier 1; it grows with the
 * enemy's tier as a blow does (curseWorth), so it is still about a blow at every tier.
 */
export const CURSE_WORTH = 8;

/** CURSE_WORTH for this enemy: grown with its tier as an ability's damage is (rules.ts DEFAULT_SCALE). */
const curseWorth = (enemy: Unit): number => scaled(CURSE_WORTH, DEFAULT_SCALE, unitTier(enemy));

/**
 * One hero: the damage it does. Neither how likely it is to land nor how hurt they are comes into it: it picks no one
 * out for being easy to hit or near down, and does not mind if they are guarded. It rises to a taunt. A leap is worth
 * less for what it risks on the way (leapRisk).
 */
const strike: Behaviour = {
  reaches: (look, from, attack, targets) => {
    if (targets.some((h) => strikeReaches(look.state, look.enemy, from, attack, h))) return true;
    // One that lands on several hexes may reach a hero from a hex beside them, though not their own.
    return (spreadAims(look, from, attack, targets)?.length ?? 0) > 0;
  },
  value(look, from, attack, targets) {
    const average = diceAverage(attack.dice);
    // One that lands on several hexes (thrown onto a clump, or swept through rows) is worth what a burst is to each
    // hero caught: about half save for half. It is weighed at every hex it could be aimed at, and its whim and any
    // taunt go by whoever is on that hex, or else the first caught. Its own side caught under ground that hurts counts
    // against it (FRIENDLY_FIRE).
    const aims = spreadAims(look, from, attack, targets);
    if (aims) {
      return bestOf(look, attack, function* (): Generator<Candidate> {
        for (const aim of aims) {
          const { at, caught } = aim;
          const hero = caught.find((h) => sameHex(h.pos, at)) ?? caught[0];
          // One that does no harm (Spin Web) is worth what it leaves on the ground: CURSE_WORTH for each hero caught who is
          // not standing in that ground already.
          const ground = attack.kit.surface?.kind;
          const fresh = attack.harmless ? caught.filter((h) => !ground || !span(h).some((p) => look.state.surfaces[posKey(p)]?.kind === ground)).length : 0;
          const per = attack.harmless ? curseWorth(look.enemy) : average * 0.75;
          const worth = per * (attack.harmless ? fresh : caught.length) - per * FRIENDLY_FIRE * burnsOwn(look, attack, aim);
          if (worth <= 0) continue;
          yield { target: hero, at, worth, taunted: caught.some((h) => has(h, "taunting")) };
        }
      }());
    }
    return bestOf(look, attack, function* (): Generator<Candidate> {
      for (const hero of targets) {
        if (!strikeReaches(look.state, look.enemy, from, attack, hero)) continue;
        // A blow that splashes is worth its share again for every other hero beside the one it is aimed at.
        const beside = attack.kit.splash ? targets.filter((h) => h !== hero && hexDistance(h.pos, hero.pos) === 1).length : 0;
        const share = 1 + beside * SPLASH_SHARE;
        yield {
          target: hero,
          worth: average * share,
          after: leaps(attack) ? leapRisk(look.state, look.enemy, from, lungeLanding(look.state, look.enemy, from, attack, hero)!) : undefined,
          taunted: has(hero, "taunting"),
        };
      }
    }());
  },
};

/**
 * Everyone round it at once: about half save for half, so three quarters of the damage, to each one caught. One that
 * does no harm is worth CURSE_WORTH for each it would catch who does not have what it leaves already.
 */
const burst: Behaviour = {
  reaches: (look, from, attack, targets) => caughtBy(look, from, attack, targets).length > 0,
  value(look, from, attack, targets) {
    if (attack.harmless) {
      const effect = attack.saveOr?.effect;
      const fresh = caughtBy(look, from, attack, targets).filter((h) => !effect || !has(h, effect)).length;
      return fresh > 0 ? bestOf(look, attack, [{ target: null, worth: fresh * curseWorth(look.enemy) }]) : null;
    }
    const caught = caughtBy(look, from, attack, targets);
    // An Earthquake's heave on its next turn counts for half: some will have got off the cracked ground by then.
    const heave = attack.kit.aftershock ? diceAverage(attack.kit.aftershock.dice) * 0.5 : 0;
    return caught.length > 0 ? bestOf(look, attack, [{ target: null, worth: caught.length * (diceAverage(attack.dice) + heave) * 0.75 }]) : null;
  },
};

/**
 * A hero beside it with a drop or a pit at their back, knocked over it: worth what the fall would do to them, and
 * into a pit (deep water, lava, off the edge) as much as their whole life. Shoving someone onto open ground is worth
 * nothing to it: it does not use it then. As with a blow, how likely it is to land, or that they catch the edge, does
 * not come into it.
 */
const shove: Behaviour = {
  reaches: (look, from, _attack, targets) => targets.some((h) => reaches(look.state.map, look.enemy, h, from)),
  value(look, from, attack, targets) {
    return bestOf(look, attack, function* (): Generator<Candidate> {
      for (const hero of targets) {
        if (!reaches(look.state.map, look.enemy, hero, from) || has(hero, "prone")) continue;
        // Shoved straight away from the hex of a big one nearest them.
        const into = shiftInto(look.state, hero.pos, shoveDest(nearOf(look.enemy, hero.pos, from), hero.pos), hero);
        if (!into || into.how === "open") continue;
        yield { target: hero, worth: into.how === "pit" ? Math.max(8, hero.hp) : 2.5 * (into.levels - 1) + 2, taunted: has(hero, "taunting") };
      }
    }());
  },
};

/**
 * What a call to its own side (a Pack Leader's Howl) is worth for each ally it would Frenzy: about what two blows with
 * advantage, each leaving a stack of Bleeding, gain over two without.
 */
export const RALLY_WORTH = 5;

/** The allies a call from `pos` would stir (combat.ts alliesReached): those it reaches who are not stirred already. */
export const rallied = (state: ZoneState, enemy: Unit, pos: HexPos, attack: EnemyStrike): Unit[] =>
  alliesReached(state, enemy, pos, attack).filter((u) => !has(u, "frenzied"));

/**
 * An ability for its own side: worth RALLY_WORTH for each ally it would stir from where it would be used, so the more
 * of them it would reach, the likelier it is to be used (and it may step in among them first); nothing with none in
 * reach. It reaches none of the other side, so it is nothing to walk toward by itself.
 */
const rally: Behaviour = {
  reaches: () => false,
  value(look, from, attack) {
    const allies = rallied(look.state, look.enemy, from, attack).length;
    return allies > 0 ? bestOf(look, attack, [{ target: null, worth: allies * RALLY_WORTH }]) : null;
  },
};

/** What a field is worth for each hero it would reach (behaviour `field`): about a blow, for keeping them close or wearing them down. */
export const FIELD_WORTH = 6;

/**
 * A field round its user (a Slowing Field, a Blizzard Aura): worth FIELD_WORTH for each hero, in the fight, within its
 * reach of where it would be raised (one that only slows passes over those Slowed already), so the more it would hold
 * near it the likelier it is; nothing with none near. Heroes it would reach are worth walking toward.
 */
const fielded = (look: Look, from: HexPos, attack: EnemyStrike, targets: readonly Unit[]): Unit[] => {
  const field = attack.kit.field;
  if (!field) return [];
  const onlySlows = field.slows && attack.harmless && !attack.saveOr;
  return targets.filter((h) => !(onlySlows && has(h, "slowed")) && gap(look.enemy, h, from) <= field.radius);
};

const field: Behaviour = {
  reaches: (look, from, attack, targets) => fielded(look, from, attack, targets).length > 0,
  value(look, from, attack, targets) {
    const caught = fielded(look, from, attack, targets).length;
    return caught > 0 ? bestOf(look, attack, [{ target: null, worth: caught * FIELD_WORTH }]) : null;
  },
};

/** What a call for more of its side (a Broodmother's Brood Swarm) is worth for each one that would come: about a blow of theirs. */
export const KIN_WORTH = 5;

/**
 * A call for more of its side (behaviour `summon`): worth KIN_WORTH for each that has room to stand beside it where it
 * would call them (summon.ts kinSpots: none once it has its most out), and only while one of the other side is in the
 * fight. It reaches none of the other side, so it is nothing to walk toward by itself; but with no room where it stands,
 * it will step to where there is, if it can do that without drawing a blow (`riskFree`).
 */
const summon: Behaviour = {
  riskFree: true,
  reaches: () => false,
  value(look, from, attack, targets) {
    const call = attack.kit.summon;
    if (!call || targets.length === 0) return null;
    const room = kinSpots(look.state, look.enemy, call, from).length;
    return room > 0 ? bestOf(look, attack, [{ target: null, worth: room * KIN_WORTH }]) : null;
  },
};

/**
 * What each HP a mending of its own side gives back is worth (behaviour `mend`), against each HP of damage a blow would
 * do (worth 1 to `strike`): twice as much, so a hurt ally is mended before another blow is struck, as long as the
 * mending would make good about half as much as the blow would do.
 */
export const HEAL_WORTH = 2;

/**
 * A mending for its own side (EnemyAbilityDef `heal`, a Hedge Witch's Witches' Brew): weighed at every hex it could be
 * thrown at that would land on one of its side who is hurt (itself too), and worth HEAL_WORTH for each HP it would give
 * back there: for each it lands on, its average heal, or what they have lost if that is less. Nothing where none it would
 * land on is hurt. It reaches none of the other side, so it is nothing to walk toward by itself; but where it stands is
 * weighed with the rest, so it will step to where it can reach a hurt ally.
 */
const mend: Behaviour = {
  reaches: () => false,
  value(look, from, attack, targets) {
    const dice = attack.kit.heal;
    if (!dice || targets.length === 0) return null;
    const { state, enemy } = look;
    const average = diceAverage(dice);
    const hurt = state.units.filter((u) => u.side === enemy.side && !u.down && u.hp < u.maxHp && inFight(state, u.id));
    if (hurt.length === 0) return null;
    // Where it could land on one of them: their own hexes, and every hex as near to them as it spreads (a clump, `area`,
    // covers no hex further than one from the hex it is aimed at).
    const wide = clumpRadius(attack.kit.spread);
    return bestOf(look, attack, function* (): Generator<Candidate> {
      for (const at of aimsNear(look, from, attack, hurt.flatMap((ally) => span(ally)), (spot) => blast(state.map, spot, wide))) {
        const given = mendedBy(state, enemy, from, attack, at).reduce((sum, u) => sum + Math.min(average, u.maxHp - u.hp), 0);
        if (given > 0) yield { target: null, at, worth: given * HEAL_WORTH };
      }
    }());
  },
};

/**
 * The furthest from the enemy a hero could stand and still be of any worth to this ability, from wherever it uses it,
 * and null where that does not depend on how near the heroes are (a call to its own side, a field, a mending). Always
 * a little more than the truth, never less: the turn skips an ability when no hero is this near (ai.ts), so it must
 * never be too short. (A big enemy's reach is measured from its nearest hex to the hero: geometry.ts `gap`.)
 */
export function maxReach(attack: EnemyStrike): number | null {
  const SLACK = 1;
  switch (attack.behaviour) {
    case "burst":
      return attack.range + SLACK;
    case "shove":
      return 1 + HIGH_REACH + SLACK;
    case "strike": {
      const { spread, dash } = attack.kit;
      if (dash) return Math.max(attack.range, 1) + SLACK;
      if (leaps(attack)) return attack.range + 1 + SLACK;
      if (!spread) return attack.range + HIGH_REACH + SLACK;
      switch (spread.shape) {
        case "cluster":
          return attack.range + 1 + HIGH_REACH + SLACK;
        case "blast":
          return attack.range + spread.radius + HIGH_REACH + SLACK;
        case "sweep":
          return spread.rows + 1 + SLACK;
        case "cone":
          return spread.rows + SLACK;
        case "line":
          return spread.length + SLACK;
      }
    }
    default:
      return null;
  }
}

/** What each point of hull a strike at the ship would take off her is worth (behaviour `hull`), against each HP of a blow. */
export const HULL_WORTH = 1.2;

/**
 * A strike at the ship, not at anyone aboard (EnemyAbilityDef `hull`, a Kraken's Crushing Hold): worth HULL_WORTH for
 * each point it would take off her, on a voyage that is not over, from where it is in reach of her deck (hullReach), and
 * only while one of the other side is in the fight. It is aimed at nobody.
 */
const hull: Behaviour = {
  riskFree: true,
  reaches: () => false,
  value(look, from, attack, targets) {
    const dice = attack.kit.hull;
    if (!dice || targets.length === 0 || !hullReach(look.state, from, attack.range)) return null;
    return bestOf(look, attack, [{ target: null, worth: diceAverage(dice) * HULL_WORTH }]);
  },
};

/** Whether the ship's deck is within `range` hexes of `from`, on a voyage still under way: where a strike at her hull reaches her. */
export function hullReach(state: ZoneState, from: HexPos, range: number): boolean {
  if (!state.options.voyage || !state.voyage || state.voyage.outcome) return false;
  for (const t of state.map.tiles) if (t.biome !== "water" && hexDistance(t, from) <= range) return true;
  return false;
}

/** What going under and coming up across her (behaviour `dive`) is worth: about a blow's, so it is one of its turns now and then. */
export const DIVE_WORTH = 6;

/**
 * Going under and coming up elsewhere (behaviour `dive`, EnemyAbilityDef `dive`): worth DIVE_WORTH while there is
 * someone to fight and somewhere free to come up. It goes nowhere near anyone, and harms nobody.
 */
const dive: Behaviour = {
  riskFree: true,
  reaches: () => false,
  value(look, _from, attack, targets) {
    if (!attack.kit.dive || targets.length === 0 || !diveSpot(look.state, look.enemy)) return null;
    return bestOf(look, attack, [{ target: null, worth: DIVE_WORTH }]);
  },
};

export const BEHAVIOURS = { strike, burst, shove, rally, field, summon, mend, hull, dive } satisfies Record<string, Behaviour>;

export type BehaviourId = keyof typeof BEHAVIOURS;

/** The behaviour that judges an ability: the one it names, else by its shape. */
export const behaviourOf = (attack: EnemyStrike): Behaviour => BEHAVIOURS[attack.behaviour];
