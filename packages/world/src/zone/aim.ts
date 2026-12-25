// Where an action can be aimed, and whether it can be done: the hexes an ability's shape covers (a cone, an arc, a
// sweep, a dash), the spots a blink, a leap, a carry or a shift can end on, and the checks a hero's ability, a
// common action or a throw must pass before it is spent on (checkAbility, checkCommon, checkThrow). Reads the board
// and a unit; changes nothing, rolls nothing, and tells nothing to any log. What happens when one is done is
// movement.ts (a unit moved or placed) and combat.ts (an action resolved).

import { hexDistance, hexNeighbors, hexSegment, posKey, type HexPos } from "@heylets/core";
import { ABILITIES, ENEMIES, onlyInFights } from "../content";
import { tileAt } from "../map";
import { liveBudget } from "./unitstate";
import { cratesOn, crateById, isCrateId } from "./crates";
import { type Spread, bearing, big, close, blast, blockerAt, covers, directionToward, gap, gapTo, nearOf, reaches, ringToward, elevOf, fetterBars, flies, inFight, lineFrom, pathIn, roomAt, sameHex, sees, seesFor, solid, span, strikes, inArmsReach, unitById, leapCrosses, zoneReach, type Reached, type Lean, reachedByHand } from "./geometry";
import { CONSTELLATION, COMMON_ACTIONS, SUMMON_CALLS, FLEE_RANGE, JUMP_UP, blinkRange, jumpRange, smuggledKind, THROWABLES, throwReach, helpOf, shoveOf, weatherRule, type Tactic } from "./kit";
import { type EnemyStrike } from "./enemystats";
import { tacticFor } from "./abilityscale";
import { leanWithin, nearestHexes, spanAt, unitAt } from "./geometry";
import { RAIN_HEXES, SUMMONS, type SummonCall } from "./kit";
import type { SurfaceKind } from "./types";
import { aimSpread, blinksAt, effectOf, leapsAt, spreadOf, type AbilitySpec, type SideOf } from "./spec";
import { seenByHeroes } from "./light";

import { type Budget, type CommonAction, type Throwable, type Unit, type ZoneState } from "./types";


import { joinable, shantyOf } from "./song";
import { constellationHexes, constellationLinks, litFoes } from "./stars";



/** What a thrown bomb's blast is saved against. */

export interface Aim {
  target?: string;
  at?: HexPos;
  /** Where in `at` it is aimed, for a shape that turns with the pointer (clusterHexes). */
  lean?: Lean;
  /** The hexes laid one by one, in the order laid, for a `placed` shape (Stone Wall). */
  hexes?: HexPos[];
  /** Where in each of `hexes` it was aimed, null for nowhere in particular: each clump turns with it (Tactic `clumps`), as one aimed alone does with `lean`. */
  leans?: (Lean | null)[];
  /**
   * For foes picked one at a time (Tactic `picks: "foes"`), which foe on each of `hexes`, by id, one each: two can share
   * a hex (HEX_ROOM), and only the one picked is struck. Left out, or for a hex where it names nobody there, it is the
   * first foe on that hex not picked already (pickedFoes).
   */
  targets?: string[];
}

/** Open ground `who` could be put down on: a floor, nothing built on it, and room for them to stand (roomAt: with nobody named, nobody there at all). */
export const standable = (state: ZoneState, pos: HexPos, who?: Unit): boolean => !!tileAt(state.map, pos) && !solid(tileAt(state.map, pos)) && !blockerAt(state, pos) && roomAt(state, pos, who);

/** Why `unit` cannot blink (Smuggler's Route, Tactical Retreat) to `at`, `range` hexes at most, or null if it can. Nothing between counts. */
function blinkWrong(state: ZoneState, unit: Unit, at: HexPos | undefined, range: number): string | null {
  if (!at || sameHex(at, unit.pos) || !tileAt(state.map, at)) return "Pick a hex to go to.";
  if (hexDistance(unit.pos, at) > range) return "Too far.";
  if (fetterBars(unit, unit.pos, at)) return "The chain will not reach.";
  return standable(state, at, unit) ? null : "There is nowhere to stand there.";
}

/**
 * The way `unit` runs to `to` as a `scuttle` effect takes it: the hexes of the shortest walk there (the start left out)
 * that costs no more than `hexes` of movement, ending where it has room to stand. Null: there is no such way, or it is
 * where it is.
 */
export function scuttleWay(state: ZoneState, unit: Unit, to: HexPos | undefined, hexes: number, through = false): HexPos[] | null {
  if (!to || sameHex(to, unit.pos) || !tileAt(state.map, to)) return null;
  const reach = scuttleReach(state, unit, hexes, through);
  return reach.has(posKey(to)) ? pathIn(reach.get(posKey(to))!.reach, to) : null;
}

/**
 * Every hex `unit` could scuttle to within `hexes` of movement (a `scuttle` effect; its own hex left out), each with the
 * flood it was found in, for pathIn. `through`: nobody bars the way (the ground is read as if empty of everyone else),
 * but it must still have room to end on (roomAt).
 */
export function scuttleReach(state: ZoneState, unit: Unit, hexes: number, through = false): Map<string, Reached & { reach: Map<string, Reached> }> {
  const reach = zoneReach(through ? { ...state, units: [unit] } : state, unit, hexes);
  const out = new Map<string, Reached & { reach: Map<string, Reached> }>();
  for (const [key, r] of reach) if (r.stop && !sameHex(r.pos, unit.pos) && (!through || roomAt(state, r.pos, unit))) out.set(key, { ...r, reach });
  return out;
}

/**
 * Where an ally beside `unit` arrives when it is taken along to `dest`: beside it, on the same side of it as they
 * stood of `unit` if that is open, else the open hex nearest that. The hexes the two of them are leaving count as
 * open. Null if there is no room beside `dest`.
 */
export function carrySpot(state: ZoneState, unit: Unit, ally: Unit, dest: HexPos): HexPos | null {
  const want = { q: dest.q + ally.pos.q - unit.pos.q, r: dest.r + ally.pos.r - unit.pos.r };
  const leaving = (p: HexPos) => sameHex(p, unit.pos) || sameHex(p, ally.pos);
  const open = hexNeighbors(dest, state.map.grid).filter((p) => leaving(p) ? !solid(tileAt(state.map, p)) : standable(state, p, ally));
  return open.sort((a, b) => hexDistance(a, want) - hexDistance(b, want) || a.q - b.q || a.r - b.r)[0] ?? null;
}

/** Whether an effect for one side (a `swap`'s, a `beside`'s `side`) is for `who`, as `user` sees them. One that says no side is for either. */
export const forSide = (e: { side?: SideOf } | undefined, user: Unit, who: Unit): boolean =>
  !!e && (!e.side || (e.side === "own") === (who.side === user.side));

/**
 * Where `unit` arrives to stand beside `target` (a `beside` effect: Bait and Switch): the open hex beside any of its
 * hexes nearest where `unit` stands, the chain it is held by allowing, and always out of harmful ground if any such
 * hex is, however much further. Its own hex, if it is beside them already (and not on harmful ground with a safe hex
 * free). Null if there is no room beside them.
 */
export function besideSpot(state: ZoneState, unit: Unit, target: Unit): HexPos | null {
  const body = span(target);
  const near = body.flatMap((p) => hexNeighbors(p, state.map.grid)).filter((p, i, all) => !covers(target, p) && all.findIndex((q) => sameHex(q, p)) === i);
  const spots = near.filter((p) => sameHex(p, unit.pos) || (standable(state, p, unit) && !fetterBars(unit, unit.pos, p)));
  const harmful = (p: HexPos) => (harms(unit, state.surfaces[posKey(p)]?.kind) ? 1 : 0);
  return spots.sort((a, b) => harmful(a) - harmful(b) || hexDistance(unit.pos, a) - hexDistance(unit.pos, b) || a.q - b.q || a.r - b.r)[0] ?? null;
}

/**
 * Why what `tactic` does to move its user by `target` (a `swap`, a `beside`) cannot be done, or null if it can. One
 * with neither for `target`'s side cannot be used on them at all.
 */
function shiftWrong(state: ZoneState, unit: Unit, tactic: Tactic, target: Unit): string | null {
  const swap = effectOf(tactic, "swap"), beside = effectOf(tactic, "beside");
  if (forSide(swap, unit, target)) {
    if (big(target)) return `${target.name} is too big to trade places with.`;
    return fetterBars(unit, unit.pos, target.pos) || fetterBars(target, target.pos, unit.pos) ? "The chain will not reach." : null;
  }
  if (forSide(beside, unit, target)) {
    const spot = besideSpot(state, unit, target);
    if (!spot) return `There is nowhere to stand beside ${target.name}.`;
    return sameHex(spot, unit.pos) ? `You are beside ${target.name} already.` : null;
  }
  if (!swap && !beside) return null;
  return target.side === unit.side ? "Pick an enemy." : "Pick an ally.";
}

// ---------- a hero's abilities ----------

/**
 * The hexes `spread` covers, used from `from` and aimed at `at` (which a burst and the hexes beside do not use). Never
 * a hex with no ground under it, whatever the shape: nothing stands there to be caught, and nothing is laid there.
 */
export function spreadOver(state: ZoneState, spread: Spread, from: HexPos, at: HexPos): HexPos[] {
  const hexes = shapeHexes(state, spread, from, at);
  // Spread `around`: the ring round its user too, each hex once.
  if (spread.around) for (const p of blast(state.map, from, spread.around)) if (!sameHex(p, from) && !hexes.some((h) => sameHex(h, p))) hexes.push(p);
  return hexes.filter((p) => !!tileAt(state.map, p));
}

function shapeHexes(state: ZoneState, spread: Spread, from: HexPos, at: HexPos): HexPos[] {
  switch (spread.shape) {
    case "cluster":
      return clusterHexes(state, from, at, spread.size, spread.lean);
    case "blast":
      return blast(state.map, at, spread.radius);
    case "sweep":
      return sweepHexes(state, from, at, spread.rows);
    case "cone":
      return coneHexes(state, from, at, spread.rows);
    case "line":
      return lineFrom(state.map, from, at, spread.length, spread.width);
    case "arc":
      return arcHexes(state, from, at);
    case "burst":
      return blast(state.map, from, spread.radius).filter((p) => !sameHex(p, from));
    case "adjacent":
      return hexNeighbors(from, state.map.grid);
  }
}

/**
 * The hexes an ability covers, for one that takes a shape: what is lit up before it is used, and what it then hits.
 * `target`: the ally an ability that reaches round an ally (North Star) is used on. `lean`: where in `at` it is aimed (Aim).
 */
export function abilityArea(state: ZoneState, unit: Unit, ability: string, at?: HexPos, target?: string, lean?: Lean, hexes?: readonly HexPos[], leans?: readonly (Lean | null)[]): HexPos[] {
  const tactic = tacticFor(unit, ability);
  if (tactic.shape === "placed") return clumpsOf(state, unit, hexes ?? [], tactic.clumps, leans);
  if (effectOf(tactic, "starStrike")) return at ? constellationHexes(state, unit, at) : [];
  if (effectOf(tactic, "newMoon")) return litFoes(state, unit).map((u) => u.pos);
  if (effectOf(tactic, "northStar")) {
    const ally = target ? unitById(state, target) : unit;
    return ally ? [ally.pos, ...hexNeighbors(ally.pos, state.map.grid)] : [];
  }
  if (effectOf(tactic, "weather")?.weather === "rain") return at ? rainHexes(state, unit.pos, at, lean) : [];
  return spreadOn(state, aimSpread(tactic), unit.pos, at, lean) ?? [];
}

/**
 * The hexes laid one by one, each grown into a clump of `clumps` hexes about it (Tactic `clumps`), turned as the pointer
 * was in it (`leans`, as clusterHexes is with one) or else toward `user`, each hex once however many clumps take it in;
 * or as they are, without.
 */
export function clumpsOf(state: ZoneState, user: Unit, laid: readonly HexPos[], clumps?: number, leans?: readonly (Lean | null)[]): HexPos[] {
  if (!clumps) return [...laid];
  const out = new Map<string, HexPos>();
  for (const [i, at] of laid.entries()) for (const p of clusterHexes(state, user.pos, at, clumps, leans?.[i] ?? undefined)) out.set(posKey(p), p);
  return [...out.values()];
}

/** Adds `more` to each AP of a unit's movement for the rest of its turn, if it is in the middle of one in a fight. Says whether it was. */
export function moveMore(state: ZoneState, unit: Unit, more: number): boolean {
  const budget = liveBudget(state, unit);
  if (!budget) return false;
  if (budget.stride > 0) budget.stride += more;
  return true;
}

/**
 * A cone's hexes: 1 hex out from `from`, then 2 beyond it, then 3, as far as `length` rows, each row the hexes of its
 * ring round `from` nearest the straight line through `toward`. So it points whichever way it is aimed, a sixth of the
 * way round wide, and always the same size. What a wall or a corner hides from `from` is left out.
 */
export function coneHexes(state: ZoneState, from: HexPos, toward: HexPos, length: number): HexPos[] {
  const aim = bearing(from, toward);
  const out: HexPos[] = [];
  for (let row = 1; row <= length; row++) {
    for (const p of ringToward(from, row, aim, row)) {
      if (tileAt(state.map, p) && !solid(tileAt(state.map, p)) && sees(state.map, from, p)) out.push(p);
    }
  }
  return out;
}

/** A swing's three hexes: the one beside `from` toward `toward`, and the two beside both it and `from`. */
export function arcHexes(state: ZoneState, from: HexPos, toward: HexPos): HexPos[] {
  const dir = directionToward(from, toward);
  const middle = { q: from.q + dir.q, r: from.r + dir.r };
  return hexNeighbors(from, state.map.grid).filter((p) => hexDistance(p, middle) <= 1);
}

/**
 * A sweep's hexes: `rows` arcs of three, one behind the other, swung from `from` toward `toward`. The first is the
 * arc beside it (arcHexes); each next is the three hexes one further out round the hex straight ahead, as far as it
 * can see.
 */
export function sweepHexes(state: ZoneState, from: HexPos, toward: HexPos, rows: number): HexPos[] {
  const dir = directionToward(from, toward);
  const out = arcHexes(state, from, toward);
  for (let k = 2; k <= rows; k++) {
    const middle = { q: from.q + dir.q * k, r: from.r + dir.r * k };
    const row = [middle, ...hexNeighbors(middle, state.map.grid)].filter((p) => hexDistance(p, from) === k && tileAt(state.map, p) && sees(state.map, from, p));
    out.push(...row);
  }
  return out;
}

/**
 * A dash's way (a `dash` reach), from `from` toward `toward`: the straight line of up to `length` hexes out
 * (lineFrom: it stops at rock and the map's edge), cut short before anything in the way that cannot be passed (a crate,
 * a chest) or, for one that does not fly, ground too high to spring up onto from the hex before. It comes to rest on the
 * furthest hex of what is left that it can stand on (`land`), and `through` is every hex before that. Null: there is
 * nowhere on the line to come to rest.
 *
 * `wide`: a dash that sweeps a band, not a line, catching everyone within that many hexes either side of it too.
 * `struck` is every hex it catches someone on: `through` for a plain line, or, for a band, every hex within `wide` of
 * the line (the hex it comes to rest on included, its own start not), on the map.
 */
export function dashWay(state: ZoneState, unit: Unit, from: HexPos, toward: HexPos, length: number, wide = 0): { through: HexPos[]; land: HexPos; struck: HexPos[] } | null {
  const line: HexPos[] = [];
  let level = elevOf(state.map, from);
  for (const p of lineFrom(state.map, from, toward, length)) {
    const tile = tileAt(state.map, p);
    if (!tile || solid(tile) || blockerAt(state, p)) break;
    if (!flies(unit) && elevOf(state.map, p) > level + JUMP_UP) break;
    level = elevOf(state.map, p);
    line.push(p);
  }
  for (let i = line.length - 1; i >= 0; i--) {
    if (!standable(state, line[i], unit)) continue;
    const through = line.slice(0, i);
    if (wide <= 0) return { through, land: line[i], struck: through };
    const band = new Map<string, HexPos>();
    for (const p of line.slice(0, i + 1)) for (const q of blast(state.map, p, wide)) if (!sameHex(q, from) && tileAt(state.map, q)) band.set(posKey(q), q);
    return { through, land: line[i], struck: [...band.values()] };
  }
  return null;
}

/**
 * The hexes an enemy ability that lands on several at once (its reach's `spread`: a cluster, a blast, a sweep, a cone, a line) covers,
 * used from `from` and aimed at `at`: everyone of the other side on them saves for a weak hit, with no roll to hit. Null for
 * one of any other shape.
 */
export const spreadHexes = (state: ZoneState, spec: AbilitySpec, from: HexPos, at: HexPos): HexPos[] | null => spreadOn(state, spreadOf(spec), from, at);

/** The hexes a burst of `unit`'s reaching `range` covers, standing at `pos`: within `range` of any hex of it, its own left out, on the map. */
export function burstHexes(state: ZoneState, unit: Unit, range: number, pos: HexPos = unit.pos): HexPos[] {
  const all = new Map(span(unit, pos).flatMap((p) => blast(state.map, p, range)).map((p) => [posKey(p), p]));
  return [...all.values()].filter((p) => !covers(unit, p, pos) && !!tileAt(state.map, p));
}

/**
 * The hexes `shape` covers, used from `from` and aimed at `at` (`lean`: where in it, for a clump). One round its user
 * needs no aim. Null for no shape, or none aimed where one is needed.
 */
export function spreadOn(state: ZoneState, shape: Spread | undefined, from: HexPos, at: HexPos | undefined, lean?: Lean): HexPos[] | null {
  if (!shape) return null;
  if (shape.shape === "burst" || shape.shape === "adjacent") return spreadOver(state, shape, from, from);
  if (!at) return null;
  // Aimed at its own hex, a swing, a cone or a line has nowhere to point.
  if ((shape.shape === "sweep" || shape.shape === "cone" || shape.shape === "line" || shape.shape === "arc") && sameHex(from, at)) return [];
  return spreadOver(state, shape.shape === "cluster" && lean ? { ...shape, lean } : shape, from, at);
}

/** Whether an ability lands on several hexes at once (spreadHexes), and so is aimed at a hex, not at anyone. */
export const spreads = (spec: AbilitySpec): boolean => !!spreadOf(spec);

/** Why `unit` cannot use this ability on this aim, in words, or null if it can. */
export function checkAbility(state: ZoneState, unit: Unit, ability: string, aim: Aim): string | null {
  const def = ABILITIES[ability];
  if (!def || !unit.abilities.includes(ability)) return "You do not have that ability.";
  // Out of a fight, one for fights alone (onlyInFights) can still go to a friend in one, and so join it (fighting.ts reachIn).
  if (onlyInFights(def) && !inFight(state, unit.id) && !(aim.target && inFight(state, aim.target))) return FIGHTS_ONLY;
  const tactic = tacticFor(unit, ability);
  // A big one is in reach if any of its hexes is: said for the nearest of them if none is.
  const reachUnit = (target: Unit): string | null => {
    // A blow by hand at one whose body reaches over to here (a Kraken's arm over her rail, round her mast or round a
    // friend: geometry.ts reachedByHand).
    if (tactic.reach === "melee" && reachedByHand(state, unit, target)) return null;
    // A leap (Lead the Charge): somewhere beside them to spring to, within its range and in sight.
    if (tactic.reach === "melee" && tactic.leap) return leapLanding(state, unit, unit.pos, tactic.range, target) ? null : hexDistance(unit.pos, target.pos) > tactic.range ? `Too far: it has to be within ${tactic.range} hexes.` : "There is nowhere beside it to leap to from here.";
    const tries = span(target).sort((a, b) => hexDistance(unit.pos, a) - hexDistance(unit.pos, b)).map(inReach);
    return tries.includes(null) ? null : tries[0];
  };
  const inReach = (pos: HexPos): string | null => {
    // A big user (a sea monster) reaches from the nearest of its hexes.
    const from = nearOf(unit, pos);
    const dist = hexDistance(from, pos);
    if (tactic.reach === "melee") {
      if (dist > tactic.range) return tactic.range > 1 ? `Too far: it has to be within ${tactic.range} hexes.` : "Too far: you have to be next to it.";
      // A blow that reaches further than the next hex (Long Reach): in sight, with no cliff between.
      if (dist > 1) return inArmsReach(state.map, from, pos, tactic.range) ? null : "It is out of reach from here.";
      return strikes(state.map, from, pos) ? null : elevOf(state.map, pos) > elevOf(state.map, from) ? "It is out of reach up there: climb up to it, or find a ladder." : "It is out of reach down there: climb down to it, or find a ladder.";
    }
    if (dist > tactic.range) return "Out of range.";
    return sees(state.map, from, pos) ? null : "There is no clear line to it.";
  };
  if (tactic.shape === "single" || tactic.shape === "chain") {
    // A crate: a hero can break it with anything that does damage. It is in plain view, lit or not.
    if (isCrateId(state, aim.target)) {
      const crate = crateById(state, aim.target);
      if (!crate) return "It is broken already.";
      if (unit.side !== "hero") return "Pick an enemy.";
      if (!def.damage) return "That does no harm to a crate.";
      return inReach(crate.pos);
    }
    const target = aim.target ? unitById(state, aim.target) : undefined;
    if (!target || target.down || target.side === unit.side) return "Pick an enemy.";
    if (unit.side === "hero" && !seenByHeroes(state, target)) return "It is too dark to make it out: bring a light, or get beside it.";
    // A blow and then away: where to is checked now, and nothing about the blow can take the hex.
    return reachUnit(target) ?? (effectOf(tactic, "blink") && aim.at ? blinkWrong(state, unit, aim.at, effectOf(tactic, "blink")!.range) : null);
  }
  if (tactic.shape === "arc") {
    if (!aim.at || sameHex(aim.at, unit.pos)) return "Pick which way to swing.";
    const keys = new Set(spreadOver(state, aimSpread(tactic)!, unit.pos, aim.at).map(posKey));
    if (state.units.some((u) => u.side !== unit.side && !u.down && span(u).some((p) => keys.has(posKey(p)) && strikes(state.map, unit.pos, p)))) return null;
    return unit.side === "hero" && def.damage && cratesBeside(state, unit).some((c) => keys.has(posKey(c.pos))) ? null : "No enemy is in that swing.";
  }
  if (tactic.shape === "adjacent") {
    if (state.units.some((u) => u.side !== unit.side && !u.down && reaches(state.map, unit, u))) return null;
    return unit.side === "hero" && def.damage && cratesBeside(state, unit).length > 0 ? null : "No enemy is next to you.";
  }
  // A course is charted by the stars, not by sight: any hex in range will do, seen or not.
  if (effectOf(tactic, "chart")) {
    if (!aim.at || !tileAt(state.map, aim.at)) return "Pick a hex to mark.";
    return hexDistance(unit.pos, aim.at) > tactic.range ? "Out of range." : null;
  }
  // The star goes on any hex in range and in sight; the chain runs from it.
  if (effectOf(tactic, "starStrike")) {
    if (!aim.at || !tileAt(state.map, aim.at)) return "Pick a hex for the star.";
    return inReach(aim.at) ?? (constellationLinks(state, unit, aim.at).length > 0 ? null : `No ally of yours is within ${CONSTELLATION.link} hexes of the star, in clear sight, to link to.`);
  }
  // Foes picked one at a time (Star Cluster): one to `places` of them, each a different one, each in reach and in sight.
  if (tactic.shape === "placed" && tactic.picks === "foes") {
    const hexes = aim.hexes ?? [];
    if (hexes.length === 0) return "Pick an enemy.";
    if (hexes.length > (tactic.places ?? 1)) return (tactic.places ?? 1) === 1 ? "Only one enemy." : `Only ${tactic.places} enemies.`;
    const picked = pickedFoes(state, unit, hexes, aim.targets);
    for (const [i, p] of hexes.entries()) {
      const foe = picked[i];
      if (!foe) return "Pick an enemy.";
      if (picked.indexOf(foe) !== i) return "That enemy is picked already.";
      if (unit.side === "hero" && !seenByHeroes(state, foe)) return "It is too dark to make it out: bring a light, or get beside it.";
      const far = inReach(p);
      if (far) return far;
    }
    return null;
  }
  // The middles of clumps laid one at a time (Meteor Shower): one to `places` of them, each a different hex in reach.
  if (tactic.shape === "placed" && tactic.clumps) {
    const hexes = aim.hexes ?? [];
    if (hexes.length === 0) return "Pick a hex.";
    if (hexes.length > (tactic.places ?? 1)) return `Only ${tactic.places ?? 1} areas.`;
    for (const [i, p] of hexes.entries()) {
      if (!tileAt(state.map, p)) return "Pick a hex.";
      if (hexes.slice(0, i).some((q) => sameHex(q, p))) return "That hex is picked already.";
      const far = inReach(p);
      if (far) return far;
    }
    return null;
  }
  // Hexes laid one at a time (Stone Wall): one to `places` of them, each in reach, each touching one laid before it.
  if (tactic.shape === "placed") {
    const hexes = aim.hexes ?? [];
    if (hexes.length === 0) return "Pick a hex.";
    if (hexes.length > (tactic.places ?? 1)) return `Only ${tactic.places ?? 1} hexes.`;
    const blocks = !!effectOf(tactic, "weather") && weatherRule(effectOf(tactic, "weather")!.weather).blocks;
    for (const [i, p] of hexes.entries()) {
      if (!tileAt(state.map, p)) return "Pick a hex.";
      if (hexes.slice(0, i).some((q) => sameHex(q, p))) return "That hex is picked already.";
      if (i > 0 && !hexes.slice(0, i).some((q) => hexDistance(q, p) === 1)) return "Each hex has to touch one picked before it.";
      // What nobody passes goes on open ground nobody is on, as a blast's does below.
      if (blocks && (sameHex(p, unit.pos) || !standable(state, p) || state.units.some((u) => covers(u, p)))) return "There is no room for that there.";
      const far = inReach(p);
      if (far) return far;
    }
    return null;
  }
  if (tactic.shape === "blast") {
    if (!aim.at || !tileAt(state.map, aim.at)) return "Pick a hex.";
    // What nobody passes (a wall, a mine: WeatherRule `blocks`) goes on open ground: the hex aimed at has to be one somebody could stand on, and nobody is on.
    const raised = effectOf(tactic, "weather")?.weather;
    if (raised && weatherRule(raised).blocks && (sameHex(aim.at, unit.pos) || !standable(state, aim.at) || state.units.some((u) => covers(u, aim.at!)))) return "There is no room for that there.";
    // One claimed by walking onto it (WeatherRule `claim`) goes where somebody could walk.
    if (raised && weatherRule(raised).claim && !standable(state, aim.at)) return "Nobody could get there.";
    // Not beside its user or an ally (Tactic `apart`): further than that from every one of the user's side.
    if (tactic.apart !== undefined && state.units.some((u) => u.side === unit.side && !u.down && gapTo(u, aim.at!) <= tactic.apart!)) return sameHex(unit.pos, aim.at) || gapTo(unit, aim.at) <= tactic.apart ? "Too near you." : "Too near an ally.";
    return inReach(aim.at);
  }
  if (tactic.shape === "line" || tactic.shape === "cone") return aim.at && !sameHex(aim.at, unit.pos) ? null : "Pick a direction.";
  // Anyone but its user, of either side (Bait and Switch): in reach and in sight, and what it does to them possible.
  if (tactic.shape === "unit") {
    const target = aim.target ? unitById(state, aim.target) : undefined;
    if (!target || target.down || target.away || target.id === unit.id) return "Pick an ally or an enemy.";
    if (unit.side === "hero" && target.side !== unit.side && !seenByHeroes(state, target)) return "It is too dark to make it out: bring a light, or get beside it.";
    return reachUnit(target) ?? shiftWrong(state, unit, tactic, target);
  }
  if (tactic.shape === "ally") {
    const target = aim.target ? unitById(state, aim.target) : unit;
    if (!target || target.side !== unit.side) return "Pick an ally.";
    if (target.id === unit.id) return tactic.others ? "Pick an ally, not yourself." : null;
    return reachUnit(target);
  }
  if (effectOf(tactic, "newMoon")) return litFoes(state, unit).length > 0 ? null : "No enemy is lit by Guiding Light.";
  const taunt = effectOf(tactic, "taunt");
  if (taunt) return foesWithin(state, unit, taunt.range).length > 0 ? null : taunt.range === 1 ? "No enemy in the fight is beside you." : `No enemy in the fight is within ${taunt.range} hexes of you.`;
  const summon = effectOf(tactic, "callAlly")?.call;
  if (summon) {
    if (!state.encounter || !inFight(state, unit.id)) return "That is for a fight.";
    if (!aim.at || sameHex(aim.at, unit.pos) || !tileAt(state.map, aim.at)) return "Pick a hex to call it to.";
    const many = SUMMON_CALLS[summon].length > 1;
    return inReach(aim.at) ?? (summonSpots(state, unit, summon, aim.at) ? null : many ? "There is no room for them all there." : "There is nowhere for it to stand there.");
  }
  const blink = effectOf(tactic, "blink");
  if (blink) {
    // A leap (Momentum) lands where a Jump could, within its own reach.
    const wrong = blink.leap ? (!aim.at || sameHex(aim.at, unit.pos) || !tileAt(state.map, aim.at) ? "Pick a hex to go to." : leapWrong(state, unit, aim.at, blink.range)) : blinkWrong(state, unit, aim.at, blink.range);
    if (wrong || !aim.target || aim.target === unit.id) return wrong;
    const ally = unitById(state, aim.target);
    if (!blink.carry || !ally || ally.side !== unit.side) return "Pick an ally beside you to take along.";
    if (!close(ally.pos, unit.pos)) return `${ally.name} has to be beside you to come along.`;
    return carrySpot(state, unit, ally, aim.at!) ? null : `There is no room there for ${ally.name} to arrive.`;
  }
  return null;
}

/** How far afield Show the Way looks for a way to walk to the ally, in steps of open ground. */
const WAY_SEARCH = 30;

/**
 * The hexes `unit` would walk to get to `to`, both ends included: the way the walk itself takes, but over the
 * ground as it would be with nothing lying on it (oil and slime slow the walk, so it would steer round the very
 * stuff Show the Way is to clear). With no way on foot (a cliff, say), the straight line between.
 */
export function wayBetween(state: ZoneState, unit: Unit, to: HexPos): HexPos[] {
  // Only the way to `to` is read, so the flood stops at it (zoneReach `enough`).
  const path = pathIn(zoneReach({ ...state, surfaces: {} }, unit, WAY_SEARCH, undefined, undefined, (r) => sameHex(r.pos, to)), to);
  return path ? [unit.pos, ...path] : hexSegment(unit.pos, to);
}

/** Why an ability for fights alone (onlyInFights) cannot be used out of one. */
export const FIGHTS_ONLY = "That is for a fight.";

/** The crates beside a unit. */
export const cratesBeside = (state: ZoneState, unit: Unit) => cratesOn(state, hexNeighbors(unit.pos, state.map.grid));

/** The other side's units still standing. */
export const foesOf = (state: ZoneState, unit: Unit): Unit[] => state.units.filter((u) => u.side !== unit.side && !u.down);

/**
 * The foe picked on each of `hexes`, for foes picked one at a time (Tactic `picks: "foes"`: Star Cluster, a sea
 * monster's Lash): the one `targets` names there, else the first foe on that hex not picked already; undefined where
 * there is none. Two can share a hex, so a hex picked strikes only the one picked on it, never both.
 */
export function pickedFoes(state: ZoneState, unit: Unit, hexes: readonly HexPos[], targets?: readonly string[]): (Unit | undefined)[] {
  const out: (Unit | undefined)[] = [];
  for (const [i, p] of hexes.entries()) {
    const there = foesOf(state, unit).filter((u) => covers(u, p));
    out.push(there.find((u) => u.id === targets?.[i]) ?? there.find((u) => !out.includes(u)) ?? there[0]);
  }
  return out;
}

// ---------- an enemy's attacks ----------

/** One of an enemy's attacks: a blow or a shot at `target`, or (an attack on every hero) a burst around itself. */
/** Whether an enemy's attack is a leap at its target (a reach with `leap`): a blow by hand, struck where it lands. */
export const leaps = (attack: EnemyStrike): boolean => leapsAt(attack.spec);

/**
 * Where a leaping attack (a Dire Wolf's Lunge) of `enemy`'s, made from `from`, lands to strike `target`: `from` itself
 * if the target is in reach of a blow from there already; else the open hex beside them nearest `from` that a blow
 * reaches them from, with a clear line to it, not too high to leap up to, and out of fire and poison if there is one.
 * The target must be within the attack's range and in sight. Null: there is no leaping at them from there.
 */
export const lungeLanding = (state: ZoneState, enemy: Unit, from: HexPos, attack: EnemyStrike, target: Unit): HexPos | null =>
  blinksAt(attack.spec) ? blinkLanding(state, enemy, from, attack.range, target) : leapLanding(state, enemy, from, attack.range, target);

/**
 * Where a blink at `target` (a Reach `single` with `leap` "blink": a Cutthroat's Shadowstep) of `enemy`'s from `from`,
 * reaching `range` at most, comes out to strike them: as leapLanding, but with nothing between and no height in the
 * way. The target must still be within its range and in sight. Null: there is no blinking at them from there.
 */
export function blinkLanding(state: ZoneState, enemy: Unit, from: HexPos, range: number, target: Unit): HexPos | null {
  if (strikes(state.map, from, target.pos)) return from;
  if (hexDistance(from, target.pos) > range || !seesFor(state, enemy.side, from, target.pos)) return null;
  const spots = hexNeighbors(target.pos, state.map.grid).filter((p) => !sameHex(p, from) && !fetterBars(enemy, from, p) && standable(state, p, enemy) && strikes(state.map, p, target.pos));
  const harmful = (p: HexPos) => (harms(enemy, state.surfaces[posKey(p)]?.kind) ? 1 : 0);
  return spots.sort((a, b) => harmful(a) - harmful(b) || hexDistance(from, a) - hexDistance(from, b) || a.q - b.q || a.r - b.r)[0] ?? null;
}

/** Where `unit`'s leaping ability (a Tactic with `leap`: Lead the Charge) lands to strike `target`, from where they stand: for the fight screen to show. */
export const heroLeapLanding = (state: ZoneState, unit: Unit, range: number, target: Unit): HexPos | null => leapLanding(state, unit, unit.pos, range, target);

/** Where a leap of `enemy`'s from `from`, reaching `range` at most, lands to strike `target` (lungeLanding). */
export function leapLanding(state: ZoneState, enemy: Unit, from: HexPos, range: number, target: Unit): HexPos | null {
  if (strikes(state.map, from, target.pos)) return from;
  if (hexDistance(from, target.pos) > range || !seesFor(state, enemy.side, from, target.pos)) return null;
  const rise = elevOf(state.map, from) + JUMP_UP;
  const spots = hexNeighbors(target.pos, state.map.grid).filter(
    (p) => !sameHex(p, from) && !fetterBars(enemy, from, p) && standable(state, p, enemy) && elevOf(state.map, p) <= rise && strikes(state.map, p, target.pos) && sees(state.map, from, p) && !leapCrosses(state, from, p),
  );
  const harmful = (p: HexPos) => (harms(enemy, state.surfaces[posKey(p)]?.kind) ? 1 : 0);
  return spots.sort((a, b) => harmful(a) - harmful(b) || hexDistance(from, a) - hexDistance(from, b) || a.q - b.q || a.r - b.r)[0] ?? null;
}

// ---------- common actions ----------

/** The enemies in the fight, still standing, within `range` of `unit`: the dark hides none of them from this. */
export const foesWithin = (state: ZoneState, unit: Unit, range: number): Unit[] =>
  state.units.filter((u) => u.side !== unit.side && !u.down && inFight(state, u.id) && gap(u, unit) <= range);

/** Why `unit` cannot take this common action, in words, or null if it can. `budget` is null out of a fight. */
export function checkCommon(state: ZoneState, unit: Unit, what: CommonAction, aim: Aim, budget: Budget | null): string | null {
  if (!Object.hasOwn(COMMON_ACTIONS, what)) return "No such action.";
  if (what === "disengage") {
    if (!budget) return "That is for a fight.";
    return state.encounter?.disengaged?.includes(unit.id) ? "You have already disengaged this fight." : null;
  }
  if (what === "flee") {
    if (!budget) return "That is for a fight.";
    if (unit.summon) return "It was called to this fight, and stays in it.";
    return foesWithin(state, unit, FLEE_RANGE).length > 0 ? `An enemy is too close to get away: get more than ${FLEE_RANGE} hexes from every one in the fight first.` : null;
  }
  if (what === "join") {
    if (!budget) return "That is for a fight.";
    const songs = joinable(state, unit).filter((s) => !aim.target || s.bard.id === aim.target);
    if (songs.length > 0) return null;
    if (shantyOf(unit) && !aim.target) return "You cannot join your own shanty.";
    return "There is no shanty here you have not joined: stand within one an ally is singing.";
  }
  if (what === "help") {
    const target = aim.target ? unitById(state, aim.target) : undefined;
    if (!target || target.side !== unit.side || !target.down) return "Pick a fallen ally.";
    // Further for a buoy to throw them (helpOf): as far as it reaches, in sight.
    const range = helpOf(unit).range;
    if (reaches(state.map, unit, target) || (range > 1 && inArmsReach(state.map, unit.pos, target.pos, range))) return null;
    return range > 1 ? `They have to be within ${range} hexes, in sight.` : "You have to be next to them.";
  }
  if (what === "shove") {
    const target = aim.target ? unitById(state, aim.target) : undefined;
    if (!target || target.side === unit.side || target.down) return "Pick an enemy.";
    // Further for one who holds it (shoveOf: Gale): as far as it reaches, in sight.
    const range = shoveOf(unit).range;
    if (reaches(state.map, unit, target) || (range > 1 && inArmsReach(state.map, unit.pos, target.pos, range))) return null;
    return range > 1 ? `It has to be within ${range} hexes, in sight.` : "You have to be next to it.";
  }
  // Jump: a leap, or in Phase Treads a blink where no leap would get there. Nothing that cannot move leaps (a squid
  // has no legs to come aboard on: EnemyDef move 0).
  if (unit.side === "enemy" && ENEMIES[unit.kind.split("|")[0]]?.move === 0) return "It cannot move.";
  if (!aim.at || sameHex(aim.at, unit.pos)) return "Pick a hex to jump to.";
  const leap = leapWrong(state, unit, aim.at);
  return leap && !isBlink(state, unit, aim.at) ? leap : null;
}

/** Why `unit` cannot leap to `at` (a Jump made on foot), or null if it can. */
function leapWrong(state: ZoneState, unit: Unit, at: HexPos, range = jumpRange(unit)): string | null {
  if (big(unit)) return "Too heavy to jump.";
  if (hexDistance(unit.pos, at) > range) return "Too far to jump.";
  if (fetterBars(unit, unit.pos, at)) return "The chain will not reach.";
  if (solid(tileAt(state.map, at)) || blockerAt(state, at) || !roomAt(state, at, unit)) return "There is nowhere to land.";
  if (elevOf(state.map, at) - elevOf(state.map, unit.pos) > JUMP_UP) return "Too high to jump up to.";
  if (!sees(state.map, unit.pos, at) || leapCrosses(state, unit.pos, at)) return "Something is in the way.";
  return null;
}

/**
 * Whether a Jump to `at` is made as a blink, through Phase Treads: one a leap cannot make (too far, too high, or
 * something in the way) that a blink can, from nothing in between to anywhere within their reach there is room to
 * stand. It costs BLINK_AP in place of the Jump's AP (commonCostFor).
 */
export function isBlink(state: ZoneState, unit: Unit, at: HexPos | undefined): boolean {
  const reach = blinkRange(unit);
  return reach > 0 && !!at && !!leapWrong(state, unit, at) && !blinkWrong(state, unit, at, reach);
}

// ---------- throwing ----------

export const carried = (unit: Unit, item: Throwable): number => unit.items[item] ?? 0;
/** What Contraband slipped into the pack of this (its Smuggled condition's `amount`): not the hero's own, used before any of theirs, and never written home. */
const smuggled = (unit: Unit, item: Throwable): number => unit.conditions.find((c) => c.kind === smuggledKind(item))?.amount ?? 0;
/** How many of `item` a unit has to throw or drink: its pack's own and what is smuggled in. */
export const itemsHeld = (unit: Pick<Unit, "items" | "conditions">, item: Throwable): number => carried(unit as Unit, item) + smuggled(unit as Unit, item);

/** Why `unit` cannot throw this there, in words, or null if it can. */
export function checkThrow(state: ZoneState, unit: Unit, item: Throwable, at: HexPos): string | null {
  if (!Object.hasOwn(THROWABLES, item)) return "No such thing to throw.";
  // A torch already lit in the hand can be thrown with none left in the pack.
  if (itemsHeld(unit, item) <= 0 && !(THROWABLES[item].light && (unit.torch ?? 0) > 0)) return `You have no ${THROWABLES[item].name.toLowerCase()} left.`;
  if (!tileAt(state.map, at)) return "Pick a hex.";
  if (hexDistance(unit.pos, at) > throwReach(unit)) return "Too far to throw.";
  return sees(state.map, unit.pos, at) ? null : "There is no clear line to it.";
}

/** Why `unit` cannot light a torch to hold, or null if it can. */
export function checkLight(unit: Unit): string | null {
  if ((unit.torch ?? 0) > 0) return "You already hold a lit torch.";
  if (unit.bothHands) return "Your weapon takes both hands: throw the torch to light the way.";
  return carried(unit, "torch") > 0 ? null : "You have no torch left.";
}

/** Why `unit` cannot drink this, in words, or null if it can. */
export function checkDrink(unit: Unit, item: Throwable): string | null {
  if (!Object.hasOwn(THROWABLES, item)) return "No such thing to drink.";
  const def = THROWABLES[item];
  if (!def.drink) return `A ${def.name.toLowerCase()} is not for drinking.`;
  return itemsHeld(unit, item) > 0 ? null : `You have no ${def.name.toLowerCase()} left.`;
}

/**
 * `n` hexes in a clump about the one aimed at. Aimed at a spot in it (`lean`, as a hero aims with the pointer): the `n`
 * whose middles lie nearest that spot (nearestHexes), so three are always a triangle and four a diamond, turned to
 * where the pointer is. Aimed at the hex alone (an enemy): the one aimed at, the one beside it nearest `from`, and then,
 * nearest `from` first, those beside the one aimed at that touch one already taken. Fewer at the edge of the map.
 */
export function clusterHexes(state: Pick<ZoneState, "map">, from: HexPos, at: HexPos, n: number, lean?: Lean): HexPos[] {
  // Right on the middle, every way is as near as every other: then it is turned toward `from`, as an enemy's is.
  const spot = lean && leanWithin(at, lean);
  if (spot && Math.hypot(spot.q, spot.r) > 0.02) return nearestHexes(state.map, at, spot, n);
  const near = hexNeighbors(at, state.map.grid).sort((a, b) => hexDistance(a, from) - hexDistance(b, from) || a.q - b.q || a.r - b.r);
  const out = [at];
  const taken: HexPos[] = [];
  while (out.length < n) {
    const next = near.find((p) => !taken.includes(p) && (taken.length === 0 || taken.some((t) => hexDistance(t, p) === 1)));
    if (!next) break;
    taken.push(next);
    out.push(next);
  }
  return out;
}

/** The three hexes a rain cloud covers: the one aimed at and the two beside it nearest the caster. */
export const rainHexes = (state: Pick<ZoneState, "map">, from: HexPos, at: HexPos, lean?: Lean): HexPos[] => clusterHexes(state, from, at, RAIN_HEXES, lean);

/**
 * Where each creature of a call would stand, aimed at `at` by `caller`: the first on `at`, each one after on the open hex
 * beside it nearest the caller. A big one (SummonDef `size`) has its anchor there, and needs every hex it would stand on
 * open. What the caller called before by the same call is about to go (replacedBy), so the hexes it holds count as open.
 * Null if any of them has nowhere to stand.
 */
export function summonSpots(state: ZoneState, caller: Unit, call: SummonCall, at: HexPos): HexPos[] | null {
  const leaving = new Set(replacedBy(state, caller, call).map((u) => u.id));
  const open = (p: HexPos) => {
    const tile = tileAt(state.map, p);
    const there = unitAt(state, p);
    return !!tile && !solid(tile) && !blockerAt(state, p) && (!there || leaving.has(there.id));
  };
  // Every hex it would stand on open, and none of them one another of the same call stands on.
  const taken: HexPos[] = [];
  const fits = (p: HexPos, kind: string) => spanAt(p, SUMMONS[kind]?.size ?? 1).every((h) => open(h) && !taken.some((t) => sameHex(t, h)));
  const spots: HexPos[] = [];
  for (let i = 0; i < SUMMON_CALLS[call].length; i++) {
    const spot =
      i === 0
        ? fits(at, SUMMON_CALLS[call][0]) ? at : undefined
        : hexNeighbors(at, state.map.grid)
            .filter((p) => fits(p, SUMMON_CALLS[call][i]))
            .sort((a, b) => hexDistance(a, caller.pos) - hexDistance(b, caller.pos) || a.q - b.q || a.r - b.r)[0];
    if (!spot) return null;
    spots.push(spot);
    taken.push(...spanAt(spot, SUMMONS[SUMMON_CALLS[call][i]]?.size ?? 1));
  }
  return spots;
}

/** Surfaces a creature would rather not walk through: they hurt, or (ice) trip it up. The enemy looks for a way round these. */
export const HARMFUL: ReadonlySet<SurfaceKind> = new Set(["poison", "fire", "ice"]);

/** Whether ground of this kind does nothing at all to a unit (EnemyDef `groundImmune`: an ember hound in fire). */
export const groundImmune = (unit: Pick<Unit, "side" | "kind">, kind: SurfaceKind): boolean =>
  unit.side === "enemy" && !!ENEMIES[unit.kind]?.groundImmune?.includes(kind);

/** Whether ground of this kind hurts or trips this unit (HARMFUL, unless it is immune to it): what it steers round. */
export const harms = (unit: Pick<Unit, "side" | "kind">, kind: SurfaceKind | undefined): boolean =>
  !!kind && HARMFUL.has(kind) && !groundImmune(unit, kind);

/** What `call` sends away as it is made: whatever its caller called before by the same call (a new snake, the old snake; not the turtle). */
export const replacedBy = (state: ZoneState, caller: Unit, call: SummonCall): Unit[] => summonsOf(state, caller.id).filter((u) => SUMMON_CALLS[call].includes(u.kind));

/** The creatures `by` has called that are still about. */
export const summonsOf = (state: ZoneState, by: string): Unit[] => state.units.filter((u) => u.summon?.by === by);