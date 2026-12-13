// Where things are and what is between them: who stands on a hex, what a
// step costs, what can be reached and seen, and the shapes abilities take.
// The client uses the same functions to draw ranges, so what is lit up is
// exactly what the server will allow.

import { hexDistance, hexNeighbors, inBounds, posKey, type HexPos } from "@heylets/core";
import { MOVE_COST, tileAt, tilesByKey, type Tile, type WorldMap } from "../map";
import { crateAt } from "./crates";
import { ENEMY_KIT, SUMMONS, weatherRule } from "./kit";
import { gripping, holdsShip } from "./enemystats";
import { ENEMY_ABILITIES } from "./enemyabilities";
import { ENEMIES } from "../content";
import { propOf } from "./props";
import type { Side, Unit, Weather, ZoneState } from "./types";
import type { GearExtra } from "../gear/extras";
import type { GearTrait } from "../gear/traits";

/** The six neighbours of a hex, clockwise from the upper right. */
export const HEX_DIRS: readonly HexPos[] = [
  { q: 1, r: -1 },
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
];

export const sameHex = (a: HexPos, b: HexPos): boolean => a.q === b.q && a.r === b.r;

// ---------- how much ground a unit stands on ----------
//
// Most stand on one hex. A few great enemies stand on three (ENEMIES `size`), and so does a creature called as big (SummonDef `size`): a triangle of hexes all touching, its
// `pos` (the anchor) and the hexes to the east and the south-east of it, never turned. Wherever the rules ask where a
// unit is, how far it is from something, or whether something reaches it, a big one is all three of its hexes: it is
// as near as its nearest. It walks only where all three can go, and nothing pushes it.

/** How a unit of three hexes lies, from its anchor: the anchor, the hex east of it and the one south-east. */
export const SPAN3: readonly HexPos[] = [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 0, r: 1 }];

type Placed = Pick<Unit, "kind" | "side" | "pos">;

/** How many hexes a unit stands on (ENEMIES `size`, SummonDef `size`): 1 for all but a few great enemies and big creatures called. */
export const bulk = (unit: Pick<Unit, "kind" | "side">): number => (unit.side === "enemy" ? (ENEMIES[unit.kind]?.size ?? 1) : (SUMMONS[unit.kind]?.size ?? 1));

/** Whether a unit is bigger than a hex: too heavy for anything to push. */
export const big = (unit: Pick<Unit, "kind" | "side">): boolean => bulk(unit) > 1;

/** The hexes a unit of `size` stands on with its anchor at `pos`. */
export const spanAt = (pos: HexPos, size: number): HexPos[] => (size > 1 ? SPAN3.map((o) => ({ q: pos.q + o.q, r: pos.r + o.r })) : [pos]);

/** The hexes a unit stands on: where it is, or where it would be with its anchor at `at`. */
export const span = (unit: Placed, at: HexPos = unit.pos): HexPos[] => spanAt(at, bulk(unit));

/** Whether a unit stands on this hex (any of its hexes, for a big one), or would with its anchor at `at`. */
export function covers(unit: Placed, p: HexPos, at: HexPos = unit.pos): boolean {
  if (at.q === p.q && at.r === p.r) return true;
  if (!big(unit)) return false;
  return SPAN3.some((o) => at.q + o.q === p.q && at.r + o.r === p.r);
}

/** Of the hexes a unit stands on (anchored at `at`), the one nearest `to`: the anchor itself for one of a single hex. */
export function nearOf(unit: Placed, to: HexPos, at: HexPos = unit.pos): HexPos {
  if (!big(unit)) return at;
  let best = at;
  let d = hexDistance(at, to);
  for (const p of span(unit, at)) {
    const k = hexDistance(p, to);
    if (k < d) [best, d] = [p, k];
  }
  return best;
}

/** How far a hex is from a unit: from the nearest of its hexes. */
export const gapTo = (unit: Placed, to: HexPos, at: HexPos = unit.pos): number => hexDistance(nearOf(unit, to, at), to);

/** The nearest pair of hexes between two units, `a`'s (anchored at `aAt`) first: what a blow, a shot or a look goes between. */
export function meet(a: Placed, b: Placed, aAt: HexPos = a.pos): [HexPos, HexPos] {
  if (!big(a) && !big(b)) return [aAt, b.pos];
  let best: [HexPos, HexPos] = [aAt, b.pos];
  let d = Infinity;
  for (const p of span(a, aAt)) {
    for (const q of span(b)) {
      const k = hexDistance(p, q);
      if (k < d) [best, d] = [[p, q], k];
    }
  }
  return best;
}

/** Whether any hex a unit stands on is one of `keys` (posKey): whether an area catches it. */
export const caught = (unit: Placed, keys: ReadonlySet<string>): boolean => span(unit).some((p) => keys.has(posKey(p)));

/**
 * Whether a blow by hand reaches between two units (strikes), from any hex of one to any of the other: `a` anchored
 * at `aAt`, `b` at `bAt`.
 */
export function reaches(map: WorldMap, a: Placed, b: Placed, aAt: HexPos = a.pos, bAt: HexPos = b.pos): boolean {
  // One whose body stands over the hexes round it (EnemyDef `struckFrom`: a Kraken's arm over a ship's rail) is reached
  // by hand from that far off, by the other side.
  const long = a.side !== b.side ? (ENEMIES[b.kind]?.struckFrom ?? 0) : 0;
  if (long > 1 && hexDistance(aAt, bAt) <= long) return true;
  if (!big(a) && !big(b)) return strikes(map, aAt, bAt);
  const theirs = span(b, bAt);
  return span(a, aAt).some((p) => theirs.some((q) => strikes(map, p, q)));
}

/**
 * Whether a blow by hand from `a` (standing at `aAt`) reaches `b`, though it is not beside them, because of what `b`
 * is or is doing: its body stands over the hexes round it (EnemyDef `struckFrom`: a Kraken's head and arms over a
 * ship's rail); it has hold of one of `a`'s side (Fettered by it: a Kraken's arm's Constrict), and `a` stands beside
 * them; or it is wrapped round her mast (Unit `grip`, while it lasts), and `a` stands beside the mast.
 */
/** Whether a hex is at the rail: deck (or any ground) with the sea, or the map's edge, beside it. */
export function atRail(map: WorldMap, pos: HexPos): boolean {
  const here = tileAt(map, pos);
  if (!here || here.biome === "water") return false;
  // Every hex round it, off the map too (a hex off its edge is open water, as far as a rail goes).
  const round: HexPos[] = [{ q: 1, r: 0 }, { q: -1, r: 0 }, { q: 0, r: 1 }, { q: 0, r: -1 }, { q: 1, r: -1 }, { q: -1, r: 1 }].map((d) => ({ q: pos.q + d.q, r: pos.r + d.r }));
  return round.some((n) => {
    const there = inBounds(n, map.grid) ? tileAt(map, n) : undefined;
    return !there || there.biome === "water";
  });
}

/**
 * Whether this enemy may aim this ability at `target` just now: one its own having hold of the ship keeps to her rail
 * (EnemyAbilityDef `whileGripping` "rail") is aimed only at someone standing at it while they hold on.
 */
export function mayAim(state: ZoneState, enemy: Unit, attack: { id: string }, target: Unit): boolean {
  return ENEMY_ABILITIES[attack.id]?.whileGripping !== "rail" || !holdsShip(state, enemy) || atRail(state.map, target.pos);
}

export function reachedByHand(state: ZoneState, a: Placed, b: Unit, aAt: HexPos = a.pos): boolean {
  if (a.side === b.side || b.down) return false;
  const long = ENEMIES[b.kind]?.struckFrom ?? 0;
  if (long > 1 && hexDistance(aAt, b.pos) <= long) return true;
  const holds = state.units.some((u) => !u.down && u.side === a.side && u.conditions.some((c) => c.kind === "fettered" && c.by === b.id) && hexDistance(aAt, u.pos) <= 1);
  if (holds) return true;
  return gripping(state, b) && hexDistance(aAt, b.grip!.at) <= 1;
}

/** How far apart two units are: between their nearest hexes (`a` anchored at `aAt`). */
export function gap(a: Placed, b: Placed, aAt: HexPos = a.pos): number {
  const [p, q] = meet(a, b, aAt);
  return hexDistance(p, q);
}

/** How far a hero may be sent in one click while walking freely. */
export const FREE_WALK = 80;

/** The highest a hex stands, in levels. */
export const MAX_ELEV = 5;

/** How many of one side can stand on one hex at once. The two sides never share one. The dead take up no room. */
export const HEX_ROOM = 2;

export const elevOf = (map: WorldMap, pos: HexPos): number => tileAt(map, pos)?.elev ?? 0;

/** Ground nobody can stand on, whatever is on it: no ground at all, water or rock, a building, or something standing there that bars the way (props.ts). */
export const solid = (tile: Tile | undefined): boolean => !tile || !!tile.built || !!propOf(tile)?.blocks || !Number.isFinite(MOVE_COST[tile.biome]);

/**
 * Whether a ladder joins two hexes that lie side by side: it stands on the lower one, against the cliff of the
 * higher (`Tile.ladder`, a bit for each side in `HEX_DIRS` order).
 */
export function ladderBetween(map: WorldMap, a: HexPos, b: HexPos): boolean {
  const [ea, eb] = [elevOf(map, a), elevOf(map, b)];
  if (ea === eb) return false;
  const [low, high] = ea < eb ? [a, b] : [b, a];
  const bits = tileAt(map, low)?.ladder ?? 0;
  if (!bits) return false;
  const side = HEX_DIRS.findIndex((d) => low.q + d.q === high.q && low.r + d.r === high.r);
  return side >= 0 && (bits & (1 << side)) !== 0;
}

/**
 * Whether a blow by hand (or a helping one) reaches from one hex to another: the hex beside it, or the same hex
 * (which only an ally shares), and no cliff between (a level's difference at most), unless a ladder joins them: a
 * fight goes on up and down a ladder.
 */
export function strikes(map: WorldMap, a: HexPos, b: HexPos): boolean {
  if (hexDistance(a, b) > 1) return false;
  return Math.abs(elevOf(map, a) - elevOf(map, b)) <= 1 || ladderBetween(map, a, b);
}

/**
 * Whether a blow by hand from `a` reaches the hex `b`, for one whose blows reach `reach` hexes (1 for most; Long Reach
 * more): beside it, with no cliff between (strikes); further, in sight and no more than a level up or down.
 */
export function inArmsReach(map: WorldMap, a: HexPos, b: HexPos, reach = 1): boolean {
  const dist = hexDistance(a, b);
  if (dist <= 1) return strikes(map, a, b);
  return dist <= reach && sees(map, a, b) && Math.abs(elevOf(map, a) - elevOf(map, b)) <= 1;
}

// A shut door (a delve's "gate") blocks the view and the light like the rock round it.
const SIGHT_BLOCKERS: ReadonlySet<string> = new Set(["rock", "wall", "rampart", "fog", "gate"]);
// Reckoned once for each tiles array and kept with it (as `relief` is, below), from step to step: once a zone is made
// no tile is changed where it lies, and a door that opens puts a new tile in a new array (doors.ts), which is reckoned afresh.
const blockerIndex = new WeakMap<Tile[], Set<string>>();

/** The hexes sight cannot pass: living rock and walls, and whatever stands tall enough to hide behind (props.ts). Trees and water do not block it. */
function sightBlockers(map: WorldMap): Set<string> {
  let set = blockerIndex.get(map.tiles);
  if (!set) {
    set = new Set(map.tiles.filter((t) => SIGHT_BLOCKERS.has(t.biome) || !!propOf(t)?.hides).map(posKey));
    blockerIndex.set(map.tiles, set);
  }
  return set;
}

const relief = new WeakMap<Tile[], boolean>();
/** Whether any of a map stands above the rest: on a flat one, the lie of the land hides nothing. */
function hasRelief(map: WorldMap): boolean {
  let any = relief.get(map.tiles);
  if (any === undefined) {
    any = map.tiles.some((t) => (t.elev ?? 0) > 0);
    relief.set(map.tiles, any);
  }
  return any;
}

function hexRound(fq: number, fr: number): HexPos {
  const fs = -fq - fr;
  let q = Math.round(fq);
  let r = Math.round(fr);
  const s = Math.round(fs);
  const dq = Math.abs(q - fq);
  const dr = Math.abs(r - fr);
  const ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return { q, r };
}

/** The hexes strictly between two others, along the straight line. */
export function hexesBetween(from: HexPos, to: HexPos): HexPos[] {
  const dist = hexDistance(from, to);
  const out: HexPos[] = [];
  // Nudged a hair off the exact line, so a line along an edge between two hexes falls the same way from either end.
  for (let i = 1; i < dist; i++) {
    const t = i / dist;
    out.push(hexRound(from.q + (to.q - from.q) * t + 1e-6, from.r + (to.r - from.r) * t + 1e-6));
  }
  return out;
}

// What `sees` answered for each pair of hexes, kept with the tiles it was reckoned from (as the two above are): the
// same answer comes up again and again as an enemy weighs where to stand. Past this many it starts afresh.
const sightMemo = new WeakMap<Tile[], Map<string, boolean>>();
const SIGHT_MEMO_MAX = 20_000;

/**
 * Whether a line can be drawn from one hex to another without crossing rock or a wall, or ground that stands
 * higher than both ends of it (a ridge between). Units never block it.
 */
export function sees(map: WorldMap, from: HexPos, to: HexPos): boolean {
  const blocked = sightBlockers(map);
  const hilly = hasRelief(map);
  if (blocked.size === 0 && !hilly) return true;
  let memo = sightMemo.get(map.tiles);
  if (!memo) sightMemo.set(map.tiles, (memo = new Map()));
  // Ordered: from one end the line may fall a different way than from the other.
  const key = `${from.q},${from.r}>${to.q},${to.r}`;
  const known = memo.get(key);
  if (known !== undefined) return known;
  if (memo.size >= SIGHT_MEMO_MAX) memo.clear();
  const seen = seeAlong(map, blocked, hilly, from, to);
  memo.set(key, seen);
  return seen;
}

function seeAlong(map: WorldMap, blocked: Set<string>, hilly: boolean, from: HexPos, to: HexPos): boolean {
  const between = hexesBetween(from, to);
  if (between.some((p) => blocked.has(posKey(p)))) return false;
  if (!hilly) return true;
  const top = Math.max(elevOf(map, from), elevOf(map, to));
  return between.every((p) => elevOf(map, p) <= top);
}

/**
 * `sees`, for one of `side`: a weather that blinds (WeatherRule `blinds`) blocks the view as rock does: a wall (Stone Wall)
 * raised by the other side, which their own side sees over, or a mine (Depth Charge), which nobody sees through.
 */
export function seesFor(state: Pick<ZoneState, "map" | "weather">, side: Side, from: HexPos, to: HexPos): boolean {
  if (!sees(state.map, from, to)) return false;
  if (!state.weather?.length) return true;
  const walls = state.weather.filter((w) => { const b = weatherRule(w.kind).blinds; return b === "all" || (b === "foes" && w.side !== side); });
  if (walls.length === 0) return true;
  const blocked = new Set(walls.flatMap((w) => w.hexes.map(posKey)));
  return hexesBetween(from, to).every((p) => !blocked.has(posKey(p)));
}

/**
 * Whether a leap from `from` to `to` would pass over a weather nobody passes (WeatherRule `blocks`: a wall, a mine).
 * Both ways a line along an edge between two hexes can fall are taken, so no leap slips through the corner where two
 * hexes of a wall meet.
 */
export function leapCrosses(state: { weather?: Weather[] }, from: HexPos, to: HexPos): boolean {
  const blocked = (state.weather ?? []).filter((w) => weatherRule(w.kind).blocks);
  if (blocked.length === 0) return false;
  const keys = new Set(blocked.flatMap((w) => w.hexes.map(posKey)));
  const dist = hexDistance(from, to);
  for (let i = 1; i < dist; i++) {
    const t = i / dist;
    const q = from.q + (to.q - from.q) * t;
    const r = from.r + (to.r - from.r) * t;
    if (keys.has(posKey(hexRound(q + 1e-6, r + 1e-6))) || keys.has(posKey(hexRound(q - 1e-6, r - 1e-6)))) return true;
  }
  return false;
}

/**
 * A fallen enemy is dead: its body lies where it fell until the fight is over, but takes up no room. A fallen
 * hero is only down, and keeps their place on their hex: they are brought back to their feet on it.
 */
export const isDead = (unit: Unit): boolean => unit.down && unit.side === "enemy";

/** Everyone on a hex, standing or fallen. */
export const unitsAt = (state: Pick<ZoneState, "units">, pos: HexPos): Unit[] => state.units.filter((u) => covers(u, pos));

/** Someone on a hex: one still standing, if anyone there is; else a hero who is down there. Never the dead. */
export const unitAt = (state: Pick<ZoneState, "units">, pos: HexPos): Unit | undefined => {
  const there = unitsAt(state, pos).filter((u) => !isDead(u));
  return there.find((u) => !u.down) ?? there[0];
};

/**
 * Whether a hex is held against `side`: someone of the other side is on it, on their feet or down but not dead.
 * Nobody enters a hex held against them, by any means: on foot, by a leap, or shoved.
 */
export const heldAgainst = (state: Pick<ZoneState, "units">, pos: HexPos, side: Side): boolean =>
  state.units.some((u) => u.side !== side && !isDead(u) && covers(u, pos));

/**
 * Whether there is room on a hex for `who` to stand: nobody of the other side is on it, and fewer than `HEX_ROOM`
 * of their own (not counting `who`, if they are there already). With nobody named: whether it is free of everyone.
 * The dead take up no room. Nobody shares a hex with a big unit, nor a big unit with anyone: for one, this is room
 * on this one hex of its; whether it has room on all of them is roomFor.
 */
export const roomAt = (state: Pick<ZoneState, "units">, pos: HexPos, who?: Pick<Unit, "id" | "side"> & Partial<Pick<Unit, "kind">>): boolean => {
  const huge = !!who?.kind && big(who as Unit);
  let own = 0;
  for (const u of state.units) {
    if (isDead(u) || u.id === who?.id || !covers(u, pos)) continue;
    if (!who || u.side !== who.side || huge || big(u)) return false;
    own += 1;
  }
  return own < HEX_ROOM;
};

/** Whether `who` has room to stand with its anchor at `at`: on every one of its hexes (roomAt), all of them ground. */
export const roomFor = (state: Pick<ZoneState, "units" | "map">, who: Unit, at: HexPos): boolean =>
  span(who, at).every((p) => !solid(tileAt(state.map, p)) && roomAt(state, p, who));

/**
 * Why `unit` cannot walk to `to` however much it had to spend, in words, or null if it could (and it is only too far):
 * Fettered, and it is further from the spot than the chain lets it go; a unit bigger than a hex with no room there, or no
 * way through wide enough for it; or no way through at all.
 */
export function noWayThere(state: ZoneState, unit: Unit, to: HexPos): string | null {
  // Off the map: nothing more to say than that it cannot be got to.
  if (!tileAt(state.map, to)) return null;
  const fetter = fetterOf(unit);
  if (fetter && fetterBars(unit, unit.pos, to)) return `You are chained to a spot: you cannot go more than ${fetter.reach === 1 ? "a hex" : `${fetter.reach} hexes`} from it.`;
  const huge = big(unit);
  if (huge && !roomFor(state, unit, to)) return `There is no room for all of ${unit.name} there.`;
  if (zoneReach(state, unit, FREE_WALK, undefined, undefined, (r) => sameHex(r.pos, to)).has(posKey(to))) return null;
  return huge ? `You cannot get there: there is no way through wide enough for all of ${unit.name}.` : "You cannot get there: there is no way through.";
}

export const unitById = (state: ZoneState, id: string): Unit | undefined => state.units.find((u) => u.id === id);

export const flies = (unit: Unit): boolean => (unit.side === "enemy" && !!ENEMY_KIT[unit.kind]?.fly) || (!!unit.summon && !!SUMMONS[unit.kind]?.fly);

/** How strong a trait from a hero's gear is on them (gear/traits.ts TRAITS), or 0 when they don't have it. */
export const traitOf = (unit: Unit, trait: GearTrait): number => unit.traits?.[trait] ?? 0;

/** What a hero's gear adds to one of the numbers a fight goes by besides their stats (gear/extras.ts GEAR_EXTRAS), or 0. */
export const extraOf = (unit: Pick<Unit, "extras">, extra: GearExtra): number => unit.extras?.[extra] ?? 0;

/** Whether a unit floats over the ground in Cloudstep Boots: nothing on it touches them but fire. Unlike flying, they still climb, fall and keep off water. */
export const hovers = (unit: Unit): boolean => traitOf(unit, "hover") > 0;

/** Whether oil and slime underfoot cost a unit nothing extra: they fly, hover, or have cleats on. */
export const slickProof = (unit: Unit): boolean => flies(unit) || hovers(unit) || traitOf(unit, "sure_footed") > 0;

export const inFight = (state: ZoneState, id: string): boolean => !!state.encounter?.order.includes(id);

export interface Reached {
  cost: number;
  prev: string | null;
  pos: HexPos;
  /** Whether the walker can end a move here: there is room on the hex for them (it is not full of their own side). */
  stop: boolean;
  /** Reckoned with a course charted: the way here, start excluded (the hexes before it may be best reached some other way). */
  way?: HexPos[];
  /** Reckoned with a course charted: the course's movement still unspent here. */
  courseLeft?: number;
  /** Reckoned by tolledReach: what the steps of the way here add up to in toll. */
  toll?: number;
}

/** What stepping onto a hex counts for over the movement it takes (harm, say): 0 or more. For a big unit, `at` is its anchor. */
export type Toll = (at: HexPos) => number;

/** A course charted for a walk: the marks it heads for, and the movement it has left to spend on steps nearer one of them. */
export interface Course {
  marks: readonly HexPos[];
  left: number;
}

/** Whether a step from one hex to the next brings the walker nearer any of the marks. */
export const nearer = (marks: readonly HexPos[], from: HexPos, to: HexPos): boolean => marks.some((m) => hexDistance(to, m) < hexDistance(from, m));

/** What a step nearer a mark takes from the course's movement (the rest of its cost comes out of the turn's). */
export const courseShare = (course: Course | undefined, from: HexPos, to: HexPos, cost: number): number =>
  course && course.left > 0 && nearer(course.marks, from, to) ? Math.min(course.left, cost) : 0;

/** A chest, strongbox or hoard stands on this hex (it is opened from beside it). */
export const chestAt = (state: Pick<ZoneState, "map">, pos: HexPos): boolean => state.map.pois.some((p) => p.kind === "cache" && p.pos.q === pos.q && p.pos.r === pos.r);

/** The weather nobody passes (WeatherRule `blocks`: a wall raised by Stone Wall, a Depth Charge's mine) standing on this hex, if one is. */
export const wallAt = (state: { weather?: Weather[] }, pos: HexPos): Weather | undefined =>
  state.weather?.find((w) => weatherRule(w.kind).blocks && w.hexes.some((p) => p.q === pos.q && p.r === pos.r));

/** Something stands on this hex that nobody walks, lands or is shoved onto: a chest of any kind, a crate not yet broken, a wall or a mine. */
export const blockerAt = (state: Pick<ZoneState, "map"> & { weather?: Weather[] }, pos: HexPos): boolean => chestAt(state, pos) || !!crateAt(state, pos) || !!wallAt(state, pos);

/**
 * What a flood (zoneReach) works out once, before its first step, so that stepCost need not go through every unit
 * and every place on the map again for each step it tries: who is on each hex, what stands in the way, and whether
 * the walker flies. It is read from the state the flood was given, and nothing changes that state while the flood runs.
 */
export interface Footing {
  /** By hex: -1 where any of the other side is (there is no going there), else how many of the walker's own side are. The walker and the dead are not counted. */
  held: Map<string, number>;
  /** The hexes blockerAt refuses: a chest of any kind, a crate not yet broken, a wall. */
  blocked: Set<string>;
  /** The map's tiles by key (tileAt's own index). */
  tiles: Map<string, Tile>;
  air: boolean;
}

/** The footing for `unit` over `state`: the same answers stepCost comes to by looking, hex by hex. */
function footingFor(state: ZoneState, unit: Unit): Footing {
  const held = new Map<string, number>();
  // A big walker shares no hex with anyone, nor anyone with a big unit: those are barred as the other side is.
  const huge = big(unit);
  for (const u of state.units) {
    if (u.id === unit.id || isDead(u)) continue;
    const bar = huge || big(u) || u.side !== unit.side;
    for (const p of span(u)) {
      const key = posKey(p);
      if (bar) held.set(key, -1);
      else if (held.get(key) !== -1) held.set(key, (held.get(key) ?? 0) + 1);
    }
  }
  const blocked = new Set<string>();
  for (const p of state.map.pois) if (p.kind === "cache" || (p.kind === "crate" && !p.cleared)) blocked.add(posKey(p.pos));
  for (const w of state.weather ?? []) if (weatherRule(w.kind).blocks) for (const p of w.hexes) blocked.add(posKey(p));
  return { held, blocked, tiles: tilesByKey(state.map), air: flies(unit) };
}

/** Where a Fettered unit is chained (a Haunt's Ghastly Fetter): the hex, and how far from it it may go by its own doing. Null: it is free. */
export function fetterOf(unit: Unit): { at: HexPos; reach: number } | null {
  const c = unit.conditions.find((x) => x.kind === "fettered");
  return c?.at ? { at: c.at, reach: c.amount ?? 1 } : null;
}

/**
 * Whether a Fettered unit is held back from going from `from` to `to` by its own doing (a step, a jump, a blink): it
 * may go anywhere within its chain's reach of its spot, and, if something has put it further off, only nearer the spot.
 * What is done to it (a shove, a pull) it cannot stop.
 */
export function fetterBars(unit: Unit, from: HexPos, to: HexPos): boolean {
  const fetter = fetterOf(unit);
  if (!fetter) return false;
  const far = hexDistance(to, fetter.at);
  return far > fetter.reach && far >= hexDistance(from, fetter.at);
}

/**
 * What one step costs `unit`, or Infinity if it cannot be made. Open ground is 1; forest and hills 2;
 * climbing a level 1 more; oil or slime underfoot 1 more (not for one in cleats or Cloudstep Boots; forest and hills are
 * open ground in Pathfinder's Breeches). A drop or a climb of two levels or more is a cliff:
 * it is crossed only where a ladder stands (a step more for each level climbed, one more to climb down).
 * The other side bars the way: a hex with any of them on it, on their feet or down (a hero who is down keeps
 * their place; a dead enemy takes up no room and bars nobody), cannot be stepped onto, so it is neither stopped on
 * nor passed through. A unit's own side does not: up to `HEX_ROOM` of them stand on one hex, and a full one can
 * still be walked through, though not stopped on. What flies is barred the same way. Chests, crates and whatever
 * else stands in the way bar it too. One Fettered goes no further from its spot than its chain lets it (fetterBars).
 *
 * A flood hands in what it worked out beforehand (`footing`; `fromElev`, how high `from` stands; and `toKey`, the
 * key of `to`): the answer is the same with them as without, only sooner.
 *
 * A big unit (span) steps with all of its hexes at once, `from` and `to` its anchor's: each of them makes the same
 * step, and it costs what the dearest of them does.
 */
export function stepCost(state: ZoneState, unit: Unit, from: HexPos, to: HexPos, shut?: ReadonlySet<string>, footing?: Footing, fromElev?: number, toKey: string = posKey(to)): { cost: number; stop: boolean } {
  if (fetterBars(unit, from, to)) return { cost: Infinity, stop: false };
  if (!big(unit)) return hexStep(state, unit, from, to, shut, footing, fromElev, toKey);
  let cost = 0;
  let stop = true;
  for (const o of SPAN3) {
    const step = hexStep(state, unit, { q: from.q + o.q, r: from.r + o.r }, { q: to.q + o.q, r: to.r + o.r }, shut, footing);
    if (!Number.isFinite(step.cost)) return step;
    cost = Math.max(cost, step.cost);
    stop &&= step.stop;
  }
  return { cost, stop };
}

function hexStep(state: ZoneState, unit: Unit, from: HexPos, to: HexPos, shut?: ReadonlySet<string>, footing?: Footing, fromElev?: number, toKey: string = posKey(to)): { cost: number; stop: boolean } {
  const tile = footing ? footing.tiles.get(toKey) : tileAt(state.map, to);
  const air = footing ? footing.air : flies(unit);
  const none = { cost: Infinity, stop: false };
  if (!tile || tile.built || propOf(tile)?.blocks || shut?.has(toKey) || (footing ? footing.blocked.has(toKey) : blockerAt(state, to))) return none;
  let cost = air ? (SIGHT_BLOCKERS.has(tile.biome) ? Infinity : 1) : MOVE_COST[tile.biome];
  if (!Number.isFinite(cost)) return none;
  // Pathfinder's Breeches: slow ground (thick undergrowth) is open ground to the wearer.
  if (!air && cost > 1 && traitOf(unit, "trailblazer") > 0) cost = 1;
  if (!air) {
    const climb = (tile.elev ?? 0) - (fromElev ?? elevOf(state.map, from));
    if (Math.abs(climb) >= 2) {
      if (!ladderBetween(state.map, from, to)) return none;
      cost += climb > 0 ? climb : 1;
    } else if (climb === 1) cost += 1;
    const underfoot = state.surfaces[toKey]?.kind;
    if ((underfoot === "oil" || underfoot === "slime") && !slickProof(unit)) cost += 1;
    // A swimmer (a sea turtle) goes further for its AP over water.
    if (underfoot === "water" && unit.waterStep) cost *= unit.waterStep;
  }
  if (footing) {
    const there = footing.held.get(toKey) ?? 0;
    return there < 0 ? none : { cost, stop: there < HEX_ROOM };
  }
  // Who is there already (as roomAt counts them): any of the other side, or anyone big (or anyone at all, for a big
  // walker), and there is no going there at all.
  let own = 0;
  for (const u of state.units) {
    if (u.id === unit.id || isDead(u) || !covers(u, to)) continue;
    if (u.side !== unit.side || big(u) || big(unit)) return none;
    own += 1;
  }
  return { cost, stop: own < HEX_ROOM };
}

/**
 * Everywhere `unit` can get to within `budget`, cheapest way first (Dijkstra): round whoever of the other
 * side stands in the way, and through its own (stepCost). `shut` closes hexes
 * off altogether. `toll` is added to what each step costs, in `cost` and against `budget` alike, so a way goes round
 * what it is set on if that is no longer than the toll (to spend no more than the movement there is, and still go
 * the way of least toll: tolledReach). It is not reckoned with a course charted. With a `course`
 * (Chart a Course), steps nearer a mark spend its movement first, and `cost` is what is spent of `budget`.
 *
 * `enough` is for a caller that wants one answer and not the whole ground: the first hex it says yes to, as the
 * flood comes to each in turn (nearest first), is as far as the flood goes. Every hex that costs no more than that
 * one is in the Map then just as it would be had the flood gone on, in the same order, with the same way to it;
 * anything beyond it is missing or half-reckoned, so such a caller may read only what costs no more than the hex
 * it said yes to. It is not asked with a course charted, where that reckoning does not hold.
 *
 * `told.short` is set if any step was left out for costing more than the budget (and always with a course charted,
 * where no count is kept). Where it is not set, the flood took in all the ground there is to reach, and a bigger
 * budget would find the same Map again.
 */
export function zoneReach(state: ZoneState, unit: Unit, budget: number, shut?: ReadonlySet<string>, course?: Course, enough?: (r: Reached) => boolean, told?: { short: boolean }, toll?: Toll): Map<string, Reached> {
  if (course && course.left > 0 && course.marks.length > 0) {
    if (told) told.short = true;
    return chartedReach(state, unit, budget, course, shut);
  }
  const footing = footingFor(state, unit);
  const out = new Map<string, Reached>();
  const origin: Reached = { cost: 0, prev: null, pos: unit.pos, stop: true };
  out.set(posKey(unit.pos), origin);
  const frontier: Reached[] = [origin];
  while (frontier.length > 0) {
    let best = 0;
    for (let i = 1; i < frontier.length; i++) if (frontier[i].cost < frontier[best].cost) best = i;
    const cur = frontier.splice(best, 1)[0];
    const curKey = posKey(cur.pos);
    if (out.get(curKey)!.cost < cur.cost) continue;
    // Hexes come off the frontier cheapest first and no step costs less than 1, so all that costs no more than this one is settled already.
    if (enough && cur.cost < budget && enough(cur)) budget = cur.cost;
    const fromElev = footing.tiles.get(curKey)?.elev ?? 0;
    for (const n of hexNeighbors(cur.pos, state.map.grid)) {
      // One key for each neighbour, for every look-up of it here and in stepCost.
      const key = posKey(n);
      const step = stepCost(state, unit, cur.pos, n, shut, footing, fromElev, key);
      if (!Number.isFinite(step.cost)) continue;
      const cost = cur.cost + step.cost + (toll ? toll(n) : 0);
      if (cost > budget) {
        if (told) told.short = true;
        continue;
      }
      const seen = out.get(key);
      if (seen && seen.cost <= cost) continue;
      const entry: Reached = { cost, prev: curKey, pos: n, stop: step.stop };
      out.set(key, entry);
      frontier.push(entry);
    }
  }
  return out;
}

/**
 * Everywhere `unit` can get to within `budget`, as zoneReach finds it, but each hex by the way of least `toll` the
 * budget runs to, and the cheapest of those. `cost` is the movement alone, and `toll` what the way adds up to.
 *
 * A hex can be worth reaching twice: by a longer way of less toll, and by a shorter one that leaves the movement to go
 * on further. Ways are taken up in order of toll, then cost, so the first to a hex is its best, and a later one is
 * only worth going on from if it is cheaper than every one before it.
 */
export function tolledReach(state: ZoneState, unit: Unit, budget: number, toll: Toll): Map<string, Reached> {
  interface Label { cost: number; toll: number; pos: HexPos; prev: Label | null; stop: boolean }
  const footing = footingFor(state, unit);
  const best = new Map<string, Label>();
  /** The cheapest way yet taken up to each hex. */
  const cheapest = new Map<string, number>();
  const frontier: Label[] = [{ cost: 0, toll: 0, pos: unit.pos, prev: null, stop: true }];
  while (frontier.length > 0) {
    let first = 0;
    for (let i = 1; i < frontier.length; i++) {
      const [a, b] = [frontier[i], frontier[first]];
      if (a.toll < b.toll || (a.toll === b.toll && a.cost < b.cost)) first = i;
    }
    const cur = frontier.splice(first, 1)[0];
    const curKey = posKey(cur.pos);
    if (cur.cost >= (cheapest.get(curKey) ?? Infinity)) continue;
    cheapest.set(curKey, cur.cost);
    if (!best.has(curKey)) best.set(curKey, cur);
    const fromElev = footing.tiles.get(curKey)?.elev ?? 0;
    for (const n of hexNeighbors(cur.pos, state.map.grid)) {
      const key = posKey(n);
      const step = stepCost(state, unit, cur.pos, n, undefined, footing, fromElev, key);
      const cost = cur.cost + step.cost;
      if (!Number.isFinite(cost) || cost > budget || cost >= (cheapest.get(key) ?? Infinity)) continue;
      frontier.push({ cost, toll: cur.toll + toll(n), pos: n, prev: cur, stop: step.stop });
    }
  }
  const out = new Map<string, Reached>();
  for (const [key, label] of best) {
    const way: HexPos[] = [];
    for (let l: Label | null = label; l && l.prev; l = l.prev) way.unshift(l.pos);
    out.set(key, { cost: label.cost, toll: label.toll, prev: label.prev ? posKey(label.prev.pos) : null, pos: label.pos, stop: label.stop, way });
  }
  return out;
}

/**
 * zoneReach with a course charted. Two purses now: the turn's movement and the course's, and the same hex can be
 * worth reaching twice, once cheaply and once with more of the course left for the steps after. So each hex is
 * reached once for each amount of the course left (Dijkstra over the pair), and then each keeps its best: least
 * of `budget` spent, then most of the course left. Its `way` is the way that best was found, whole.
 */
function chartedReach(state: ZoneState, unit: Unit, budget: number, course: Course, shut?: ReadonlySet<string>): Map<string, Reached> {
  interface Label { cost: number; left: number; pos: HexPos; prev: Label | null; stop: boolean }
  const labelKey = (key: string, left: number) => `${key}|${left}`;
  const footing = footingFor(state, unit);
  const labels = new Map<string, Label>();
  const origin: Label = { cost: 0, left: course.left, pos: unit.pos, prev: null, stop: true };
  labels.set(labelKey(posKey(unit.pos), course.left), origin);
  const frontier: Label[] = [origin];
  const better = (a: Label, b: Label) => a.cost < b.cost || (a.cost === b.cost && a.left > b.left);
  while (frontier.length > 0) {
    let best = 0;
    for (let i = 1; i < frontier.length; i++) if (better(frontier[i], frontier[best])) best = i;
    const cur = frontier.splice(best, 1)[0];
    const curKey = posKey(cur.pos);
    if (labels.get(labelKey(curKey, cur.left)) !== cur) continue;
    const fromElev = footing.tiles.get(curKey)?.elev ?? 0;
    for (const n of hexNeighbors(cur.pos, state.map.grid)) {
      // One key for each neighbour, for every look-up of it here and in stepCost.
      const nKey = posKey(n);
      const step = stepCost(state, unit, cur.pos, n, shut, footing, fromElev, nKey);
      if (!Number.isFinite(step.cost)) continue;
      const share = courseShare({ marks: course.marks, left: cur.left }, cur.pos, n, step.cost);
      const cost = cur.cost + step.cost - share;
      if (cost > budget) continue;
      const left = cur.left - share;
      const key = labelKey(nKey, left);
      const seen = labels.get(key);
      if (seen && seen.cost <= cost) continue;
      const label: Label = { cost, left, pos: n, prev: cur, stop: step.stop };
      labels.set(key, label);
      frontier.push(label);
    }
  }
  const chosen = new Map<string, Label>();
  for (const label of labels.values()) {
    const key = posKey(label.pos);
    const had = chosen.get(key);
    if (!had || better(label, had)) chosen.set(key, label);
  }
  const out = new Map<string, Reached>();
  for (const [key, label] of chosen) {
    const way: HexPos[] = [];
    for (let l: Label | null = label; l && l.prev; l = l.prev) way.unshift(l.pos);
    out.set(key, { cost: label.cost, prev: label.prev ? posKey(label.prev.pos) : null, pos: label.pos, stop: label.stop, way, courseLeft: label.left });
  }
  return out;
}

/** The way to a reached hex, start excluded, or null if it was not reached. */
export function pathIn(reach: Map<string, Reached>, to: HexPos): HexPos[] | null {
  let cur = reach.get(posKey(to));
  if (!cur) return null;
  if (cur.way) return [...cur.way];
  const path: HexPos[] = [];
  while (cur && cur.prev !== null) {
    path.unshift(cur.pos);
    cur = reach.get(cur.prev);
  }
  return path;
}

/** What swallows whoever is knocked into it: deep water, lava (the ashlands' water), or nothing at all, off the edge of the land. */
export type Pit = "water" | "lava" | "void";

/** The pit a hex is, if it is one: water of any kind, or no ground there at all. Nobody walks into one; they are knocked in (combat.ts shift). */
export function pitAt(map: WorldMap, pos: HexPos): Pit | null {
  const tile = tileAt(map, pos);
  if (!tile) return "void";
  if (tile.biome !== "water") return null;
  return tile.clime === "ash" ? "lava" : "water";
}

/** Whether two hexes lie side by side. */
export const adjacent = (a: HexPos, b: HexPos): boolean => hexDistance(a, b) === 1;

/** Whether two hexes are the same one (two of a side sharing it) or lie side by side: near enough to crowd each other, whatever the ground between does. */
export const close = (a: HexPos, b: HexPos): boolean => hexDistance(a, b) <= 1;

/** The direction, of the six, that points most nearly from one hex toward another. */
export function directionToward(from: HexPos, toward: HexPos): HexPos {
  const dq = toward.q - from.q;
  const dr = toward.r - from.r;
  // Compared as flat positions, where the six directions are 60 degrees apart.
  const x = Math.sqrt(3) * (dq + dr / 2);
  const y = 1.5 * dr;
  let best = HEX_DIRS[0];
  let bestDot = -Infinity;
  for (const d of HEX_DIRS) {
    const dot = x * Math.sqrt(3) * (d.q + d.r / 2) + y * 1.5 * d.r;
    if (dot > bestDot) [best, bestDot] = [d, dot];
  }
  return best;
}

/**
 * Which way `toward` lies from `from`, as a place round the rings of hexes about `from`: 0 at HEX_DIRS[0], 1 at
 * HEX_DIRS[1], and so on round to 6, with the hexes of a ring between two of those spread evenly between them. Every
 * ring is the same shape, only bigger, so a straight line out of `from` crosses each one at the same place: the i-th
 * hex of the ring `d` out lies at i / d. A shape aimed at a hex is laid along that line, whichever way it runs.
 */
export function bearing(from: HexPos, toward: HexPos): number {
  const dq = toward.q - from.q;
  const dr = toward.r - from.r;
  if (dq === 0 && dr === 0) return 0;
  for (let k = 0; k < 6; k++) {
    // The aim as so much of one direction and so much of the next round from it: both at least nothing, in the sixth it lies in.
    const a = HEX_DIRS[k];
    const b = HEX_DIRS[(k + 1) % 6];
    const det = a.q * b.r - a.r * b.q;
    const of = (dq * b.r - dr * b.q) / det;
    const next = (a.q * dr - a.r * dq) / det;
    if (of >= 0 && next >= 0) return (k + next / (of + next)) % 6;
  }
  return 0;
}

/**
 * Aims that fall exactly between two hexes go the way round the rings that HEX_DIRS runs: a nudge far too small to
 * move any other aim off the hexes it picks.
 */
const LEAN = 1e-7;

/** The hex at `place` (counted in hexes round from HEX_DIRS[0]) on the ring `d` out from `from`. */
function onRing(from: HexPos, d: number, place: number): HexPos {
  const i = ((place % (6 * d)) + 6 * d) % (6 * d);
  const k = Math.floor(i / d);
  const j = i - k * d;
  const a = HEX_DIRS[k];
  const b = HEX_DIRS[(k + 1) % 6];
  return { q: from.q + (d - j) * a.q + j * b.q, r: from.r + (d - j) * a.r + j * b.r };
}

/**
 * The `width` hexes of the ring `d` out from `from` that lie nearest the line aimed along `bearing` (see bearing),
 * side by side round the ring, in order round it.
 */
export function ringToward(from: HexPos, d: number, aim: number, width: number): HexPos[] {
  const start = Math.round(aim * d - (width - 1) / 2 + LEAN);
  return Array.from({ length: width }, (_, n) => onRing(from, d, start + n));
}

/**
 * A run of hexes from `from` (not included) toward `toward`, one a step further out each time, as near the straight
 * line through `toward` as hexes can lie, whichever way it points: `length` of them, each beside the last, but it
 * stops at the map's edge or at rock.
 *
 * `width`: so many such runs side by side, each step out the `width` hexes of that ring nearest the line (ringToward),
 * so a band that points whichever way it is aimed (Wave of Mutilation: 3 wide, 5 long). Each run stops at rock or the
 * map's edge on its own, so rock in the middle leaves the sides going on. An odd width keeps the 1-wide line in its
 * middle; 3 wide, its first step is the arc of three beside `from`.
 */
export function lineFrom(map: WorldMap, from: HexPos, toward: HexPos, length: number, width = 1): HexPos[] {
  if (sameHex(from, toward)) return [];
  const aim = bearing(from, toward);
  const blocked = sightBlockers(map);
  const out: HexPos[] = [];
  // A ring near `from` may be narrower than the band: it is taken whole, each hex once.
  const taken = new Set<string>();
  const open = Array.from({ length: width }, () => true);
  for (let d = 1; d <= length; d++) {
    for (const [lane, cur] of ringToward(from, d, aim, width).entries()) {
      if (!open[lane]) continue;
      if (!inBounds(cur, map.grid) || blocked.has(posKey(cur))) open[lane] = false;
      else if (!taken.has(posKey(cur))) {
        taken.add(posKey(cur));
        out.push(cur);
      }
    }
    if (!open.some(Boolean)) break;
  }
  return out;
}

/**
 * The `length` hexes in a straight line from `from` (not included) through `toward`, as lineFrom lays one but not cut
 * short at rock or the map's edge: where a thing sent along it (a push `aimed`) would go if nothing were in the way,
 * for the rules to meet what is, and for the aim preview to draw.
 */
export function lineThrough(from: HexPos, toward: HexPos, length: number): HexPos[] {
  if (sameHex(from, toward)) return [];
  const aim = bearing(from, toward);
  return Array.from({ length }, (_, i) => ringToward(from, i + 1, aim, 1)[0]);
}

/** Every hex within `radius` of `center`, itself included, that is on the map. */
export function blast(map: WorldMap, center: HexPos, radius: number): HexPos[] {
  const out: HexPos[] = [];
  for (let dq = -radius; dq <= radius; dq++) {
    for (let dr = Math.max(-radius, -dq - radius); dr <= Math.min(radius, -dq + radius); dr++) {
      const p = { q: center.q + dq, r: center.r + dr };
      if (inBounds(p, map.grid)) out.push(p);
    }
  }
  return out;
}

/** The shapes an attack can land on several hexes in, by size: a hero's ability (Tactic) and an enemy's (EnemyAbilityDef) each name one. None covers a hex with no ground (combat.ts spreadOver). */
export type Spread = SpreadShape & {
  /** And every hex within this many of the user, their own left out, besides the shape (a Grave Hulk's Grave Roar: a line and the ring round it). */
  around?: number;
};
type SpreadShape =
  /** A clump of this many hexes round the hex aimed at (weather.ts clusterHexes), turned by `lean` when the pointer says. */
  | { shape: "cluster"; size: number; lean?: Lean }
  /** Every hex within `radius` of the hex aimed at. */
  | { shape: "blast"; radius: number }
  /** `rows` arcs of three, swung from the user toward the hex aimed at (sweepHexes). */
  | { shape: "sweep"; rows: number }
  /** A cone `rows` rows long (coneHexes). */
  | { shape: "cone"; rows: number }
  /** A straight line `length` hexes long, `width` side by side (1 unless said), pointing whichever way it is aimed (lineFrom). */
  | { shape: "line"; length: number; width?: number }
  /** A swing's three hexes beside the user (arcHexes). */
  | { shape: "arc" }
  /** Every hex within `radius` of the user, their own hex left out. */
  | { shape: "burst"; radius: number }
  /** The hexes beside the user. */
  | { shape: "adjacent" };

/**
 * Where in a hex something is aimed: how far off its middle, in hexes along q and r (fractions of a step). A shape that
 * turns with the pointer (nearestHexes) is laid about that spot, not the hex's middle.
 */
export type Lean = { q: number; r: number };

/** A spot on the ground, in hexes along q and r, as a flat point: the same spacing in every direction (hexToWorld on the client). */
const flat = (q: number, r: number) => ({ x: Math.sqrt(3) * (q + r / 2), y: 1.5 * r });

/** How far it is from the spot `lean` off the middle of `at` to the middle of `p`, squared, measured flat. */
function spotTo(at: HexPos, lean: Lean, p: HexPos): number {
  const a = flat(at.q + lean.q, at.r + lean.r);
  const b = flat(p.q, p.r);
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

/**
 * The `lean` brought in toward the middle of `at` until the spot it names lies in `at` (no other hex's middle nearer):
 * aimed at a hex, a shape is aimed somewhere in it. Nothing that cannot be a number gets through.
 */
export function leanWithin(at: HexPos, lean: Lean): Lean {
  if (!Number.isFinite(lean.q) || !Number.isFinite(lean.r)) return { q: 0, r: 0 };
  let k = 1;
  for (let i = 0; i < 40; i++, k *= 0.9) {
    const l = { q: lean.q * k, r: lean.r * k };
    if (HEX_DIRS.every((d) => spotTo(at, l, { q: at.q + d.q, r: at.r + d.r }) > spotTo(at, l, at))) return l;
  }
  return { q: 0, r: 0 };
}

/**
 * The `n` hexes on the map whose middles lie nearest a spot in `at` (`lean` off its middle, kept within it: leanWithin),
 * nearest first. So the shape is always the same for the same `n` (three: a triangle; four: a diamond; seven: a hex and
 * its ring), and only turns as the spot moves about the hex: it is laid where the pointer is. `at` is always one of them.
 * Hexes as near as each other go by q, then r.
 */
export function nearestHexes(map: WorldMap, at: HexPos, lean: Lean, n: number): HexPos[] {
  const l = leanWithin(at, lean);
  const far = Math.ceil(Math.sqrt(n)) + 1;
  return blast(map, at, far)
    .map((p) => ({ p, d: spotTo(at, l, p) }))
    .sort((a, b) => a.d - b.d || a.p.q - b.p.q || a.p.r - b.p.r)
    .slice(0, n)
    .map((x) => x.p);
}
