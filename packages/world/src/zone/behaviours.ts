// How an enemy weighs up using one of its abilities: a behaviour. Which behaviour judges an ability follows from what it
// does (its spec, spec.ts: its reach and its effects; behaviourOf), so what an enemy does follows from what it carries:
// give it another ability and it weighs that one up too, with no change to the turn (ai.ts).
//
// A behaviour answers two questions about an ability, used from a hex the enemy could stand on:
// - `reaches`: could it be used on any of these from there at all? Cheap, and asked of a great many hexes while
//   the enemy looks for somewhere to go.
// - `value`: at its best from there, on whom, and what is that worth? Null when there is nobody to use it on.
//
// What an ability is worth is a flat amount for each one it would land on (HIT_WORTH, and its like below), times how
// much its user favours it (EnemyAbilityDef `weight`) for the AP it takes (ai.ts bestAttack). Its damage, its dice, its
// user's tier and a hero's HP never come into it, so an enemy fights the same way at every tier: to have one ability
// used more than another, change its weight.
//
// What the ability then does when used is the rules' business (combat.ts useAbility), not the behaviour's.

import { hexDistance, hexNeighbors, posKey, type HexPos } from "@heylets/core";
import { tileAt } from "../map";
import { alliesReached, mendedBy } from "./combat";
import { dashWay, scuttleReach, leaps, lungeLanding, spreadHexes } from "./aim";
import { leavesReach, shiftInto, shoveDest } from "./movement";
import { blocked, has, unseen } from "./unitstate";
import { blast, covers, gap, inFight, meet, nearOf, reaches, sameHex, seesFor, span, strikes, type Spread } from "./geometry";
import { ACTION_AP, BACKLINE_MOST, FAR_MOST, FAR_SHARE, SPLASH_SHARE, type Mind } from "./kit";
import { unitStrikes, type EnemyStrike } from "./enemystats";
import { harms } from "./aim";
import { kinSpots } from "./summon";
import { blinksAt, dashes, dashWide, effectOf, spreadOf } from "./spec";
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
  /**
   * The furthest from the enemy a hero could stand and still be of any worth to this ability, from wherever it uses it
   * (maxReach). None: that does not depend on how near the heroes are (a call to its own side, a field, a mending).
   */
  furthest?(attack: EnemyStrike): number;
  /** Taken on what it is worth alone, whatever its user's liking for it (`weight`): a shove, worth something only with a drop behind someone. */
  flat?: boolean;
}

/** How much more than the truth `furthest` says, so it is never too short. */
const SLACK = 1;

/** Whether an attack of an enemy's reaches from `pos` to a hero: a blow by hand, by the rules of reach (strikes); a leap, by where it could land; a shot, by its range and a clear line. */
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
  return hexDistance(pos, at) <= attack.range && seesFor(state, enemy.side, pos, at);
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
    if (c.target && look.mind.backline > 0) worth *= 1 + look.mind.backline * behindFront(look, c.target);
    if (c.after !== undefined) worth *= c.after;
    if (c.taunted) worth *= 3;
    if (!best || worth > best.worth) best = { attack, target: c.target, ...(c.at ? { at: c.at } : {}), worth };
  }
  return best;
}

/**
 * How far behind their crew's front `hero` stands, as `look`'s enemy sees it (Mind `backline`): the hexes past the first
 * between them and the nearest of its own side standing in the fight, itself left out, up to BACKLINE_MOST. 0 with
 * none of its side about: then there is no front to be behind.
 */
function behindFront(look: Look, hero: Unit): number {
  const { state, enemy } = look;
  let near = Infinity;
  for (const u of state.units) if (u.side === enemy.side && u.id !== enemy.id && !u.down && inFight(state, u.id)) near = Math.min(near, gap(u, hero));
  return near === Infinity ? 0 : Math.max(0, Math.min(BACKLINE_MOST, near - 1));
}

/** How far from the hex aimed at a clump or a blast covers: a clump (`cluster`) no further than one, a blast as far as it is wide. */
const clumpRadius = (spread: Spread | undefined): number => (spread?.shape === "blast" ? spread.radius : spread?.shape === "cluster" ? 1 : 0);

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
 * What an ally caught under ground that hurts (an Immolate's fire, `surface` in HARMFUL), or by one that catches either
 * side, costs an aim, in heroes caught:
 * more than one, so it is laid on its own side only for a clear gain (three heroes and one ally, not two and one).
 */
export const FRIENDLY_FIRE = 1.75;

/**
 * Those of its own side (itself too) it would hurt, aimed as `aim` is: those what it leaves on the ground would hurt,
 * and, for one that catches either side (a spec reaching `catches: "all"`, decision R6), every one it lands on, if it
 * does harm.
 */
function burnsOwn(look: Look, attack: EnemyStrike, aim: Aim): number {
  const ground = effectOf(attack.spec, "ground")?.surface;
  const { reach } = attack.spec;
  const catchesOwn = reach.kind === "spread" && reach.catches === "all" && !attack.harmless;
  if (!ground && !catchesOwn) return 0;
  return look.state.units.filter((u) => u.side === look.enemy.side && !u.down && (catchesOwn || harms(u, ground)) && aim.hexes.some((p) => covers(u, p))).length;
}

/**
 * Where an ability that lands on more than one hex (`area`, `sweep`, `cone`, `line`, `dash`) could be aimed from `from`, and who each aim
 * catches: any hex it reaches, not only one a hero stands on, so it can come down between two heroes and catch both.
 * Aims that catch nobody are left out. Null for an ability aimed at one hero.
 */
function spreadAims(look: Look, from: HexPos, attack: EnemyStrike, targets: readonly Unit[]): Aim[] | null {
  const { state, enemy } = look;
  const spread = spreadOf(attack.spec);
  const dash = dashes(attack.spec);
  if (!spread && !dash) return null;
  if (dash) {
    // A dash goes as straight as hexes lie toward its aim: aimed at each hex of the ring as far out as it reaches, it
    // goes every way it can. It catches whoever is on the hexes it passes through, not where it comes to rest.
    const out: Aim[] = [];
    for (const at of blast(state.map, from, attack.range)) {
      if (hexDistance(from, at) !== attack.range) continue;
      const way = dashWay(state, enemy, from, at, attack.range, dashWide(attack.spec));
      const caught = way ? targets.filter((h) => way.struck.some((p) => covers(h, p))) : [];
      if (caught.length > 0) out.push({ at, caught, hexes: way?.struck ?? [] });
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
    const hexes = spreadHexes(state, attack.spec, from, at) ?? [];
    const caught = targets.filter((h) => hexes.some((p) => covers(h, p)));
    if (caught.length > 0) out.push({ at, caught, hexes });
  }
  return out;
}

/**
 * What leaping from `from` to `land` (a Lunge at someone out of reach) puts at risk, as a factor on what the blow is
 * worth: half as much for each hero it would leap out of reach of who could strike at it as it went, and half again
 * for landing in fire, poison or on ice. 1: it is safe, or there is no leap. A `blink` draws no blows: only where it
 * comes out counts.
 */
export function leapRisk(state: ZoneState, enemy: Unit, from: HexPos, land: HexPos, blink = false): number {
  if (from.q === land.q && from.r === land.r) return 1;
  const reacted = state.encounter?.reacted ?? [];
  const strikers = blink ? 0 : state.units.filter(
    (u) => u.side !== enemy.side && !u.down && !unseen(u) && inFight(state, u.id) && !reacted.includes(u.id) && !blocked(u, "reacting") && leavesReach(state, u, enemy, from, land),
  ).length;
  const kind = state.surfaces[posKey(land)]?.kind;
  return 0.5 ** strikers * (harms(enemy, kind) ? 0.5 : 1);
}

/** The heroes a burst from `pos` catches: everyone within its reach (`range`) it can see. */
const caughtBy = (look: Look, pos: HexPos, attack: EnemyStrike, targets: readonly Unit[]): Unit[] =>
  targets.filter((h) => gap(look.enemy, h, pos) <= attack.range && (!(attack.spec.reach.kind === "around" && attack.spec.reach.sight) || seesFor(look.state, look.enemy.side, ...meet(look.enemy, h, pos))));

/** What landing an ability on one of the other side is worth, whatever it does to them: the measure the other worths here are set against. */
export const HIT_WORTH = 8;

/** What knocking someone over a drop of so many levels is worth (behaviour `shove`): more the further down it is. */
const dropWorth = (levels: number): number => 2.5 * (levels - 1) + 2;
/** And into a pit (behaviour `shove`: deep water, lava, off the edge): several blows' worth, as it may be the end of them. */
export const PIT_WORTH = 30;

/**
 * One hero, or each it catches of several: HIT_WORTH apiece. Neither how likely it is to land nor how hurt they are comes
 * into it: it picks no one out for being easy to hit or near down, and does not mind if they are guarded. It rises to a
 * taunt. A leap is worth less for what it risks on the way (leapRisk).
 */
const strike: Behaviour = {
  furthest(attack) {
    const spread = spreadOf(attack.spec);
    if (dashes(attack.spec)) return Math.max(attack.range, 1) + dashWide(attack.spec) + SLACK;
    if (leaps(attack)) return attack.range + 1 + SLACK;
    if (!spread) return attack.range + SLACK;
    switch (spread.shape) {
      case "cluster":
        return attack.range + 1 + SLACK;
      case "blast":
        return attack.range + spread.radius + SLACK;
      case "sweep":
        return spread.rows + 1 + SLACK;
      case "cone":
        return spread.rows + SLACK;
      case "line":
        return spread.length + SLACK;
      // No enemy's is any other shape: one that was would be worth looking at from anywhere, never too short.
      default:
        return Infinity;
    }
  },
  reaches: (look, from, attack, targets) => {
    if (targets.some((h) => strikeReaches(look.state, look.enemy, from, attack, h))) return true;
    // One that lands on several hexes may reach a hero from a hex beside them, though not their own.
    return (spreadAims(look, from, attack, targets)?.length ?? 0) > 0;
  },
  value(look, from, attack, targets) {
    // One that lands on several hexes (thrown onto a clump, or swept through rows) is worth the same for each
    // hero caught. It is weighed at every hex it could be aimed at, and its whim and any
    // taunt go by whoever is on that hex, or else the first caught. Its own side caught under ground that hurts counts
    // against it (FRIENDLY_FIRE).
    const aims = spreadAims(look, from, attack, targets);
    if (aims) {
      return bestOf(look, attack, function* (): Generator<Candidate> {
        for (const aim of aims) {
          const { at, caught } = aim;
          const hero = caught.find((h) => sameHex(h.pos, at)) ?? caught[0];
          // One that does no harm (Spin Web) is worth what it leaves on the ground, so it counts only the heroes caught who are
          // not standing in that ground already.
          const ground = effectOf(attack.spec, "ground")?.surface;
          const hit = attack.harmless ? caught.filter((h) => !ground || !span(h).some((p) => look.state.surfaces[posKey(p)]?.kind === ground)) : caught;
          const worth = HIT_WORTH * (hit.length - FRIENDLY_FIRE * burnsOwn(look, attack, aim));
          if (worth <= 0) continue;
          yield { target: hero, at, worth, taunted: caught.some((h) => has(h, "taunting")) };
        }
      }());
    }
    return bestOf(look, attack, function* (): Generator<Candidate> {
      for (const hero of targets) {
        if (!strikeReaches(look.state, look.enemy, from, attack, hero)) continue;
        // A blow that splashes counts for its share again for every other hero beside the one it is aimed at.
        const beside = effectOf(attack.spec, "splash") ? targets.filter((h) => h !== hero && hexDistance(h.pos, hero.pos) === 1).length : 0;
        yield {
          target: hero,
          worth: HIT_WORTH * (1 + beside * SPLASH_SHARE) * (attack.def.prefers === "far" ? 1 + FAR_SHARE * Math.max(0, Math.min(FAR_MOST, gap(look.enemy, hero, from) - 1)) : 1),
          after: leaps(attack) ? leapRisk(look.state, look.enemy, from, lungeLanding(look.state, look.enemy, from, attack, hero)!, blinksAt(attack.spec)) : undefined,
          taunted: has(hero, "taunting"),
        };
      }
    }());
  },
};

/**
 * Everyone round it at once: HIT_WORTH for each one caught. One that does no harm counts only those it would catch who do
 * not have what it leaves already.
 */
const burst: Behaviour = {
  furthest: (attack) => attack.range + SLACK,
  reaches: (look, from, attack, targets) => caughtBy(look, from, attack, targets).length > 0,
  value(look, from, attack, targets) {
    const effect = attack.harmless ? attack.saveOr?.effect : undefined;
    const caught = caughtBy(look, from, attack, targets).filter((h) => !effect || !has(h, effect)).length;
    return caught > 0 ? bestOf(look, attack, [{ target: null, worth: caught * HIT_WORTH }]) : null;
  },
};

/**
 * A hero beside it with a drop or a pit at their back, knocked over it: worth more the further the drop, and
 * into a pit (deep water, lava, off the edge) PIT_WORTH. Shoving someone onto open ground is worth
 * nothing to it: it does not use it then. As with a blow, how likely it is to land, or that they catch the edge, does
 * not come into it.
 */
const shove: Behaviour = {
  // A shove is by hand, but a hand may reach further than the next hex (EnemyDef `struckFrom`, a big one's span): two hexes more is room enough.
  furthest: () => 3 + SLACK,
  flat: true,
  reaches: (look, from, _attack, targets) => targets.some((h) => reaches(look.state.map, look.enemy, h, from)),
  value(look, from, attack, targets) {
    return bestOf(look, attack, function* (): Generator<Candidate> {
      for (const hero of targets) {
        if (!reaches(look.state.map, look.enemy, hero, from) || has(hero, "prone")) continue;
        // Shoved straight away from the hex of a big one nearest them.
        const into = shiftInto(look.state, hero.pos, shoveDest(nearOf(look.enemy, hero.pos, from), hero.pos), hero);
        if (!into || into.how === "open") continue;
        yield { target: hero, worth: into.how === "pit" ? PIT_WORTH : dropWorth(into.levels), taunted: has(hero, "taunting") };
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
  const field = effectOf(attack.spec, "field");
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
 * A call for more of its side (behaviour `summon`): worth KIN_WORTH (or what the call says: KinCall `worth`) for each that has room to stand beside it where it
 * would call them (summon.ts kinSpots: none once it has its most out), and only while one of the other side is in the
 * fight. It reaches none of the other side, so it is nothing to walk toward by itself; but with no room where it stands,
 * it will step to where there is, if it can do that without drawing a blow (`riskFree`).
 */
const summon: Behaviour = {
  riskFree: true,
  reaches: () => false,
  value(look, from, attack, targets) {
    const call = effectOf(attack.spec, "summon")?.call;
    if (!call || targets.length === 0) return null;
    const room = kinSpots(look.state, look.enemy, call, from).length;
    return room > 0 ? bestOf(look, attack, [{ target: null, worth: room * (call.worth ?? KIN_WORTH) }]) : null;
  },
};

/**
 * What a mending of its own side is worth for each hurt ally it would land on (behaviour `mend`): more than a blow, so a
 * hurt ally is mended before another blow is struck.
 */
export const HEAL_WORTH = 13;
/** How much of its health an ally must have lost to count as hurt: a share of its most HP, so it is the same at every tier. */
export const HURT_SHARE = 0.2;

/**
 * A mending for its own side (a `heal` effect, a Hedge Witch's Witches' Brew): weighed at every hex it could be
 * thrown at that would land on one of its side who is hurt (HURT_SHARE; itself too), and worth HEAL_WORTH for each of
 * them it lands on. Nothing where none it would land on is hurt. It reaches none of the other side, so it is nothing to
 * walk toward by itself; but where it stands is weighed with the rest, so it will step to where it can reach a hurt ally.
 */
const mend: Behaviour = {
  reaches: () => false,
  value(look, from, attack, targets) {
    if (!effectOf(attack.spec, "heal") || targets.length === 0) return null;
    const { state, enemy } = look;
    const isHurt = (u: Unit) => u.maxHp - u.hp >= u.maxHp * HURT_SHARE;
    const hurt = state.units.filter((u) => u.side === enemy.side && !u.down && isHurt(u) && inFight(state, u.id));
    if (hurt.length === 0) return null;
    // Where it could land on one of them: their own hexes, and every hex as near to them as it spreads (a clump, `area`,
    // covers no hex further than one from the hex it is aimed at).
    const wide = clumpRadius(spreadOf(attack.spec));
    return bestOf(look, attack, function* (): Generator<Candidate> {
      for (const at of aimsNear(look, from, attack, hurt.flatMap((ally) => span(ally)), (spot) => blast(state.map, spot, wide))) {
        const mended = mendedBy(state, enemy, from, attack, at).filter(isHurt).length;
        if (mended > 0) yield { target: null, at, worth: mended * HEAL_WORTH };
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
  return behaviourOf(attack).furthest?.(attack) ?? null;
}

/** What a strike at the ship herself is worth (behaviour `hull`), however much it takes off her: a little under a blow. */
export const HULL_WORTH = 7;

/**
 * A strike at the ship, not at anyone aboard (a `hull` effect, a Kraken's Crushing Hold): worth HULL_WORTH, on a voyage that is not over, from where it is in reach of her deck (hullReach), and
 * only while one of the other side is in the fight. It is aimed at nobody.
 */
const hull: Behaviour = {
  riskFree: true,
  reaches: () => false,
  value(look, from, attack, targets) {
    if (!effectOf(attack.spec, "hull") || targets.length === 0 || !hullReach(look.state, from, attack.range)) return null;
    return bestOf(look, attack, [{ target: null, worth: HULL_WORTH }]);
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
 * Going under and coming up elsewhere (behaviour `dive`, a `dive` effect): worth DIVE_WORTH while there is
 * someone to fight and somewhere free to come up. It goes nowhere near anyone, and harms nobody.
 */
const dive: Behaviour = {
  riskFree: true,
  reaches: () => false,
  value(look, _from, attack, targets) {
    if (!effectOf(attack.spec, "dive") || targets.length === 0 || !diveSpot(look.state, look.enemy)) return null;
    return bestOf(look, attack, [{ target: null, worth: DIVE_WORTH }]);
  },
};

/**
 * A run to somewhere else (behaviour `scuttle`, a `scuttle` effect: a Huntsman Spider's Skitter), worth what the best of
 * its other abilities, ready and with the AP left after it, would be from where it comes out, aimed only at those it
 * could not strike from where it stands. So it is for getting to a hero it could not otherwise reach, or getting off the
 * one it is on for another it likes better, without a blow drawn; and it is taken only when that beats what it could do
 * where it is (ai.ts bestAttack, with its liking for the run beside the rest: `weight`). Worth nothing where it would
 * have no AP left for anything after it. Asked of where it stands now only: it has to know the AP it really has.
 */
const scuttle: Behaviour = {
  reaches: () => false,
  value(look, from, attack, targets) {
    const run = effectOf(attack.spec, "scuttle");
    const { state, enemy } = look;
    const ap = state.encounter?.budgets[enemy.id]?.ap;
    if (!run || ap === undefined || !sameHex(from, enemy.pos)) return null;
    const blows = unitStrikes(state, enemy);
    const heaviest = Math.max(...blows.map((b) => b.weight));
    const follow = blows.filter((b) => b.id !== attack.id && !movesUser(b) && b.cost <= ap - attack.cost);
    // Those it can strike from here already are no reason to go.
    const others = targets.filter((h) => !follow.some((b) => behaviourOf(b).reaches(look, from, b, [h])));
    if (follow.length === 0 || others.length === 0) return null;
    let best: { worth: number; target: Unit | null; at: HexPos; cost: number } | null = null;
    for (const spot of scuttleReach(state, enemy, run.hexes, run.through).values()) {
      if (harms(enemy, state.surfaces[posKey(spot.pos)]?.kind)) continue;
      for (const b of follow) {
        const use = behaviourOf(b).value(look, spot.pos, b, others);
        const worth = use ? use.worth * (ACTION_AP / b.cost) * (b.weight / heaviest) : 0;
        if (worth > 0 && (!best || worth > best.worth || (worth === best.worth && spot.cost < best.cost))) best = { worth, target: use!.target, at: spot.pos, cost: spot.cost };
      }
    }
    return best ? { attack, target: best.target, at: best.at, worth: best.worth } : null;
  },
};

/** Whether an ability only moves its user about (a run, a retreat), so is never one of the blows weighed to follow it. */
const movesUser = (attack: EnemyStrike): boolean => behaviourOf(attack) === scuttle || behaviourOf(attack) === retreat;

/** What a strike made from out of reach, with nobody in its user's face, is worth more than the same strike with someone there (a share of what it would be worth). */
const RETREAT_GAIN = 0.5;

/**
 * A way out (behaviour `retreat`, a `scuttle` effect with `away`: a Spitting Spider's Spring Back): taken only while one of
 * the heroes is beside its user, to a hex it could reach that no hero is beside and that is not harmful ground, and from where
 * it could still use one of its other abilities, ready and with the AP left after it, on someone. It is worth what that
 * ability would be from there (as a scuttle's is), and RETREAT_GAIN more besides for being out of reach: so it is taken
 * over striking where it stands, a shot that is made with disadvantage with someone beside it. Of the hexes that are as good,
 * the one furthest from every hero, then the nearest, is the one. Asked of where it stands now only: it has to know the AP it really has.
 */
const retreat: Behaviour = {
  reaches: () => false,
  value(look, from, attack, targets) {
    const run = effectOf(attack.spec, "scuttle");
    const { state, enemy } = look;
    const ap = state.encounter?.budgets[enemy.id]?.ap;
    if (!run || ap === undefined || !sameHex(from, enemy.pos) || !targets.some((h) => gap(enemy, h, from) <= 1)) return null;
    const blows = unitStrikes(state, enemy);
    const heaviest = Math.max(...blows.map((b) => b.weight));
    const follow = blows.filter((b) => b.id !== attack.id && !movesUser(b) && b.cost <= ap - attack.cost);
    let best: { worth: number; target: Unit | null; at: HexPos; far: number; cost: number } | null = null;
    for (const spot of scuttleReach(state, enemy, run.hexes, run.through).values()) {
      if (harms(enemy, state.surfaces[posKey(spot.pos)]?.kind)) continue;
      const far = Math.min(...targets.map((h) => gap(enemy, h, spot.pos)));
      if (far <= 1) continue;
      for (const b of follow) {
        const use = behaviourOf(b).value(look, spot.pos, b, targets);
        if (!use) continue;
        const worth = use.worth * (ACTION_AP / b.cost) * (b.weight / heaviest) * (1 + RETREAT_GAIN);
        if (worth > 0 && (!best || worth > best.worth || (worth === best.worth && (far > best.far || (far === best.far && spot.cost < best.cost))))) {
          best = { worth, target: use.target, at: spot.pos, far, cost: spot.cost };
        }
      }
    }
    return best ? { attack, target: best.target, at: best.at, worth: best.worth } : null;
  },
};

export const BEHAVIOURS = { strike, burst, shove, rally, field, summon, mend, hull, dive, scuttle, retreat } satisfies Record<string, Behaviour>;

/**
 * The behaviour that judges an ability, from what it does (its spec): what it does for its own side (a call to Frenzy,
 * a field, a call for more, a mending), to the ship or to where it is (a strike at her hull, a dive) is worth what that
 * is; one round its user (a burst, a quake) is worth whoever it catches; one that does no harm and only pushes someone
 * (a shove) is worth the drop behind them; and anything else is a strike, worth whoever it lands on.
 */
export function behaviourOf(attack: EnemyStrike): Behaviour {
  const { spec } = attack;
  const does = (kind: string) => spec.effects.some((e) => e.kind === kind);
  if (does("frenzy")) return rally;
  if (does("field")) return field;
  if (does("summon")) return summon;
  if (does("heal")) return mend;
  if (does("hull")) return hull;
  if (does("dive")) return dive;
  if (does("scuttle")) return effectOf(spec, "scuttle")?.away ? retreat : scuttle;
  if (spec.reach.kind === "around" || does("quake")) return burst;
  if (!spec.attack && does("push") && spec.reach.kind === "single") return shove;
  return strike;
}
