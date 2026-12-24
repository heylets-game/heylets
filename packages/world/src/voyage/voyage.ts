// A voyage: a stretch of sea sailed on the crew's ship, as a map.
//
// The map is the ship's deck with water round it (`deckPlan`), and the ship
// never moves on it: the sea drifts past (drift.ts). Heroes walk the deck as
// they walk any map out of a fight, and work her stations:
//
//   a harpoon gun   loose a line at something adrift (an aim, not a hex):
//                   what it strikes is hauled aboard into the hold
//   the helm        put her over a lane to port or starboard, which slides
//                   the whole sea the other way: clear of a rock, or within
//                   reach of salvage
//
// Time at sea (`VoyageState.t`) runs with the server's clock while nobody is
// fighting, and stands still while a fight is on: boarders hold the ship
// fast. As it runs, rocks that drift into the hull strike it, boarders come
// over the rail at set moments of the stretch, and when the stretch is run
// (and the deck is clear) the ship is through: the hold is shared out.
// If the hull gives first she is sunk: half the hold is lost with her, and
// the crew are paid what is left and sent home.
//
// A new station is a line in STATIONS and a place for it in `stationsOn`.
// The reducer's part (who may do what, the fight with boarders, paying out)
// is in zone/zone.ts; this file is the sea's own arithmetic, and touches
// nothing but the voyage's own state.

import { allHexesInGrid, hexDistance, type HexGrid, type HexPos } from "@heylets/core";
import type { Tile, WorldMap } from "../map";
import type { Unit, ZoneState } from "../zone/types";
import { makeRng, seedFromString } from "../rng";
import { rangeFor } from "../zone/rules";
import { LANE_MS, PIECES_N, TROUBLE_N, driftAt, driftField, harpoonHit, hullStrikes, leeway, type Drifting, type Piece, type Sea, type Steer } from "./drift";
import { SEA_THINGS, haulOf, type Salvage } from "./seathings";
import { troublePlan } from "./trouble";

/** What a map's options say of the ship a voyage is sailed on (voyage/ships.ts `ShipDef` has these). */
export interface VoyageOptions {
  /** Which of the crew's ships she is (voyage/ships.ts `SHIPS`): whose hull the voyage wears, and what is drawn. Left out: the Sloop. */
  ship?: string;
  /** Her deck, in hexes: columns across, rows from stern to bow. */
  deck: { cols: number; rows: number };
  /** How much her hull takes, and how much it had left when she set out. */
  hull: number;
  sound?: number;
  /** How many hauls her hold takes. */
  hold: number;
  /** How long the stretch runs, in ms. Left out: `VOYAGE_MS`. */
  ms?: number;
  /**
   * Where she is bound, past this water: the landfall the crew set out for (its node on the atlas and its name), and
   * the charter laid in for it (its stone, as charterKey writes it), spent when they set out. Coming through, they make
   * landfall there. Left out: a passage sailed for itself.
   */
  bound?: { node: string; name: string; stone?: string };
}

/** How long a stretch of sea runs, and how long after it the last things take to drift clear. */
export const VOYAGE_MS = 150_000;
export const VOYAGE_TAIL_MS = 14_000;
/** How many hexes of water lie round the deck on the map: room for what comes alongside. */
export const DECK_MARGIN = 7;
/**
 * Trouble that has met her hull (voyage/trouble.ts): boarders over the rail, led by `lead`, or creatures that surface
 * in the water beside her and stay there; and where in her frame it met her (`x`, `y`), which is where they come.
 */
export interface SeaEvent {
  what: "board" | "surface";
  lead: string;
  /** What picks the rest of its band from its faction's slots (zone/gen.ts groupKinds): the same on the raft as on her deck (troubleSeed). */
  seed: string;
  x: number;
  y: number;
}
/** The share of the hold a crew keeps when the ship goes down (the hauls first brought aboard): the rest is lost with her. */
export const SUNK_KEEPS = 0.5;
/** The most lanes the helm may carry her off her course, either way. */
export const LANES = 2;

export type StationKind = "harpoon" | "helm" | "cannon" | "hatch";
export interface StationDef {
  name: string;
  /** What working it does, in a line. */
  blurb: string;
  /** How long before it can be worked again, in ms of time at sea. */
  reload: number;
  /** For a gun: how far it reaches, in hexes; and how far off a thing's edge a shot may pass and still take it (the moment between eye and clock). */
  reach?: number;
  slack?: number;
  /** A cannon's reach (hexes) on what is coming down on her out of a fight, which it sees from further off than a fight's. */
  farReach?: number;
}
export const STATIONS: Record<StationKind, StationDef> = {
  harpoon: { name: "Harpoon gun", blurb: "Loose a line at something adrift and haul it aboard.", reload: 2400, reach: 7.5, slack: 0.75 },
  helm: { name: "Helm", blurb: "Put her over to port or starboard: clear of a rock, or nearer the salvage.", reload: LANE_MS },
  // A cannon fires at what is in the water on its side, in a fight: once a round however many work it, and for a
  // turn's action from whoever does. No roll to hit: a ball fired at something that close finds it.
  // Out of a fight it fires on what is coming down on her (a raiders' raft) and is loaded again in `reload` ms.
  // TUNING: a raft is in its far reach for about five seconds before it meets her, room for two shots from one gun.
  // Down into the hold, to patch the leaks with wood from it (patchLeak).
  hatch: { name: "Hatch", blurb: "Go below and patch her leaks with wood from the hold.", reload: 0 },
  cannon: { name: "Cannon", blurb: "Fire at whatever is in the water on her side: once a round, for an action.", reload: 2600, reach: 7, farReach: 10, slack: 0.4 },
};

export interface Station {
  id: string;
  kind: StationKind;
  pos: HexPos;
  /** Which side of the ship it is on: -1 port, +1 starboard, 0 amidships. A gun bears on its own side. */
  side: -1 | 0 | 1;
}

/** The voyage as a map's state keeps it. */
export interface VoyageState {
  /** What its sea is made from: its own, not the map's seed, so a client may be told it and draw the same sea. */
  sea: string;
  /** How dangerous these waters are (the map's level): what trouble they may send (trouble.ts `from`). Left out: 1. */
  level?: number;
  /** Time at sea so far, in ms: it stands still while a fight is on. */
  t: number;
  /** How many cannonballs each thing adrift has taken (by its number), until it sinks: blastAdrift. */
  battered?: Record<string, number>;
  /** What the voyage has put adrift itself (drift.ts Piece): a wreck a cannon broke, in pieces. */
  pieces?: Piece[];
  /** The server's clock when `t` was last counted (null until the room first tells the time). */
  now: number | null;
  /** How long the stretch runs. */
  ms: number;
  steers: Steer[];
  /** The numbers of the things hauled aboard, and of those that have struck the hull. */
  taken: number[];
  struck: number[];
  /** Things with a line in them that take more than one: how many they have, by number. */
  held: Record<string, number>;
  hull: number;
  hullMax: number;
  /** What has been hauled aboard, a haul at a time, and how many hauls she takes. */
  hold: Salvage[][];
  holdMax: number;
  /** When each station may be worked again, by its id, in time at sea. */
  ready: Record<string, number>;
  /** How many troubles have met her and come aboard (voyage/trouble.ts): each band's id is told by it. */
  boarded: number;
  /** The fight round each cannon was last fired in, by station: a cannon fires once a round. */
  fired?: Record<string, number>;
  /** How it ended: she is through the stretch, or sunk. Missing while she sails. */
  outcome?: "through" | "sunk";
  /** Leaks in her hull, open below (Leak): each takes hull off her as she sails until it is patched. */
  leaks?: Leak[];
  /** How many leaks she has ever sprung (each one's id), and the ms of seeping not yet taken off her hull. */
  sprung?: number;
  seep?: number;
}

/**
 * A leak sprung in her hull, seen from her hold: its id, which side (-1 port, +1 starboard), how far along her
 * (-1 aft to 1 forward) and how low (0 at the waterline, 1 by the keel). Where it is drawn; what it costs is LEAKS.
 */
export interface Leak {
  id: number;
  side: -1 | 1;
  along: number;
  low: number;
}

/**
 * Her leaks: the most she has open at once (another hit opens none), how much hull each takes and how often (ms of
 * time at sea, which stands still in a fight), and how much wood from the hold a patch takes.
 *
 * TUNING VALUES, first guesses: a leak left open costs four hull a minute, so four of them sink a whole Sloop in about four minutes.
 */
export const LEAKS = { most: 4, drain: 1, every: 15_000, wood: 3 } as const;

// ---------- the deck ----------

const colOf = (p: HexPos) => p.q + Math.floor(p.r / 2);
const hexAt = (col: number, r: number): HexPos => ({ q: col - Math.floor(r / 2), r });

/** The map's grid for a deck: the deck, and `DECK_MARGIN` of water on every side. */
export const deckGrid = (v: VoyageOptions): HexGrid => ({ cols: v.deck.cols + DECK_MARGIN * 2, rows: v.deck.rows + DECK_MARGIN * 2 });
/** Whether a hex of that map is deck. The bow is at the top (the lowest row). */
export const onDeck = (v: VoyageOptions, p: HexPos): boolean => p.r >= DECK_MARGIN && p.r < DECK_MARGIN + v.deck.rows && colOf(p) >= DECK_MARGIN && colOf(p) < DECK_MARGIN + v.deck.cols;

/**
 * How high her deck is drawn (a tile's `h`, which only the drawing reads): she rides high enough in the water that
 * her side shows, turning in under her at the waterline.
 */
export const DECK_RISE = 0.45;
/**
 * Every ship's raised deck aft, where the helm is: her last `rows` rows of deck stand a level up (a tile's `elev`, so
 * a step up from the main deck that anyone can take, and high ground for a shot), drawn `rise` higher (a tile's `h`).
 * The hull is drawn to it (the client's render/shipHull.ts reads it through `shipPlan`).
 */
export const QUARTERDECK = { rows: 2, rise: 0.55 } as const;
/** Whether a hex of the deck is on her raised deck aft. */
export const onQuarterdeck = (v: VoyageOptions, p: HexPos): boolean => onDeck(v, p) && p.r >= DECK_MARGIN + v.deck.rows - shipPlan(v.deck).quarter;

/** The map a voyage is sailed on: planks where the deck is, the sea everywhere else, and the stern for a start. */
export function deckPlan(v: VoyageOptions): { map: WorldMap; start: HexPos } {
  const grid = deckGrid(v);
  const tiles: Tile[] = allHexesInGrid(grid).map((p) => {
    if (!onDeck(v, p)) return { q: p.q, r: p.r, biome: "water", h: 0, elev: 0 };
    const up = onQuarterdeck(v, p);
    return { q: p.q, r: p.r, biome: "dock", h: DECK_RISE + (up ? QUARTERDECK.rise : 0), elev: up ? 1 : 0 };
  });
  return { map: { grid, tiles, pois: [] }, start: hexAt(DECK_MARGIN + Math.floor(v.deck.cols / 2), DECK_MARGIN + v.deck.rows - 2) };
}

/** Her stations: a harpoon gun each side by the bow, a cannon each side amidships, and the helm on her raised deck aft. */
export function stationsOn(v: VoyageOptions): Station[] {
  const bow = DECK_MARGIN + 1;
  const mid = DECK_MARGIN + Math.floor(v.deck.rows / 2);
  return [
    { id: "harpoon-port", kind: "harpoon", pos: hexAt(DECK_MARGIN, bow), side: -1 },
    { id: "harpoon-starboard", kind: "harpoon", pos: hexAt(DECK_MARGIN + v.deck.cols - 1, bow), side: 1 },
    { id: "cannon-port", kind: "cannon", pos: hexAt(DECK_MARGIN, mid), side: -1 },
    { id: "cannon-starboard", kind: "cannon", pos: hexAt(DECK_MARGIN + v.deck.cols - 1, mid), side: 1 },
    { id: "helm", kind: "helm", pos: hexAt(DECK_MARGIN + Math.floor(v.deck.cols / 2), DECK_MARGIN + v.deck.rows - 1), side: 0 },
    // Amidships on her centre line, between the guns (clear of every ship's masts): down into the hold.
    { id: "hatch", kind: "hatch", pos: hexAt(DECK_MARGIN + Math.floor(v.deck.cols / 2), mid), side: 0 },
  ];
}

/** The order her stations are manned in as heroes come aboard: the helm, a harpoon gun, a cannon, and then the other of each. */
const BERTHS = ["helm", "harpoon-port", "cannon-port", "harpoon-starboard", "cannon-starboard"];

/** Where the next hero aboard takes their place, with heroes standing at `held` already: the first station in BERTHS that nobody is at (stationProblem's reach). Null once all are manned. */
export function openBerth(v: VoyageOptions, held: readonly HexPos[]): HexPos | null {
  const stations = stationsOn(v);
  for (const id of BERTHS) {
    const station = stations.find((s) => s.id === id);
    if (station && !held.some((p) => hexDistance(p, station.pos) <= 1)) return station.pos;
  }
  return null;
}

const SQRT3 = Math.sqrt(3);
/** Where a hex is on the page, a hex's step being 1: across, and down. */
const flat = (p: HexPos) => ({ x: p.q + p.r / 2, y: (p.r * SQRT3) / 2 });
/**
 * Where a hex of the map is in the ship's own frame (drift.ts): hexes to starboard of the middle of her deck, and
 * hexes ahead of it. The bow is toward the map's first row.
 */
export function shipFrame(v: VoyageOptions, p: HexPos): { x: number; y: number } {
  const mid = flat(hexAt(DECK_MARGIN + (v.deck.cols - 1) / 2, DECK_MARGIN + (v.deck.rows - 1) / 2));
  const at = flat(p);
  return { x: at.x - mid.x, y: mid.y - at.y };
}
/**
 * Where a point of the ship's frame is on the page (a hex's step being 1: across, and down), for whoever draws
 * the sea: the same reckoning as `shipFrame`, the other way.
 */
export function framePage(v: VoyageOptions, at: { x: number; y: number }): { x: number; y: number } {
  const mid = flat(hexAt(DECK_MARGIN + (v.deck.cols - 1) / 2, DECK_MARGIN + (v.deck.rows - 1) / 2));
  return { x: mid.x + at.x, y: mid.y - at.y };
}
/**
 * A ship's hull as she is built round her deck, in hexes of her frame (a hex's step being 1): half the deck's width
 * and how far her side stands outboard of it, half the deck's length, how far her stem reaches ahead of the deck
 * and her transom astern of it, and how many masts she steps. Both the rules (what strikes her: `hullOf`) and the
 * drawing (the client's render/shipHull.ts, which scales it to the world) are made from this, so a rock that
 * meets her drawn side meets her.
 *
 * The deck is as the map lays it: its rows staggered half a hex and squared off half a hex past its outermost hexes
 * (roomedges.ts), so half a hex wider than its columns, and a row longer than its rows' middles at each end.
 */
export interface ShipPlan {
  half: number;
  side: number;
  deckHalf: number;
  bow: number;
  stern: number;
  masts: number;
  /**
   * Where each mast is stepped, aft first: the row of her deck (counted from the bow) whose middle it stands nearest,
   * on her centre line. One for a Sloop, two for a Brig, three for a Galleon; forward of her raised deck aft.
   */
  mastRows: number[];
  /** How many of her rows aft are her raised deck (QUARTERDECK). */
  quarter: number;
}
export function shipPlan(deck: { cols: number; rows: number }): ShipPlan {
  const masts = Math.max(1, Math.floor((deck.rows - 6) / 2));
  const half = (deck.cols + 0.5) / 2;
  const quarter = Math.min(QUARTERDECK.rows, deck.rows - 3);
  // Stepped between rows, the first some way back from the bow and the last a row clear of the raised deck aft.
  const first = masts === 1 ? Math.floor(deck.rows * 0.3) : Math.round(deck.rows * 0.22);
  const last = Math.min(Math.round(deck.rows * 0.7), deck.rows - quarter - 2);
  const mastRows = Array.from({ length: masts }, (_, m) => (masts === 1 ? first : Math.round(first + ((last - first) * m) / (masts - 1)))).sort((a, b) => b - a);
  return { half, side: 0.3 / SQRT3, deckHalf: ((deck.rows - 1) * (SQRT3 / 2) + SQRT3) / 2, bow: half * 1.35, stern: (0.55 + 0.85 * (masts - 1)) / SQRT3, masts, mastRows, quarter };
}

/**
 * Where each of her masts is stepped: on her centre line between two rows (shipPlan `mastRows`), so between the
 * middle hex of the row ahead of it (`fore`) and the middle hex of the row aft (`aft`). A mast is drawn halfway
 * between those two hexes' middles (render/shipHull.ts), not on either.
 */
export const mastSteps = (v: VoyageOptions): { fore: HexPos; aft: HexPos }[] => {
  const col = DECK_MARGIN + Math.floor(v.deck.cols / 2);
  return shipPlan(v.deck).mastRows.map((row) => ({ fore: hexAt(col, DECK_MARGIN + row), aft: hexAt(col, DECK_MARGIN + row + 1) }));
};
/**
 * The hex mirroring `p` across her deck: as far to one side of her middle as `p` is to the other, in the same row. Off
 * the deck, it is as far off her other side as `p` is off this one.
 */
export const acrossDeck = (v: VoyageOptions, p: HexPos): HexPos => hexAt(2 * DECK_MARGIN + v.deck.cols - 1 - colOf(p), p.r);
/**
 * Where it comes up, diving across her (a `dive` effect): the free water hex nearest the one mirroring where it is
 * across her deck (voyage.ts acrossDeck). Null off a voyage, once it is over, or with no water free.
 */
export function diveSpot(state: ZoneState, unit: Unit): HexPos | null {
  const v = state.options.voyage;
  if (!v || !state.voyage || state.voyage.outcome) return null;
  const mirror = acrossDeck(v, unit.pos);
  let best: HexPos | null = null;
  let bestD = Infinity;
  for (const t of state.map.tiles) {
    if (t.biome !== "water" || (t.q === unit.pos.q && t.r === unit.pos.r) || state.units.some((u) => !u.down && u.pos.q === t.q && u.pos.r === t.r)) continue;
    const d = hexDistance(t, mirror);
    if (d < bestD || (d === bestD && best && (t.r < best.r || (t.r === best.r && t.q < best.q)))) [best, bestD] = [{ q: t.q, r: t.r }, d];
  }
  return best;
}

/**
 * Where something great beside her comes up onto her rail when it hauls itself aboard (EnemyDef `climbs`): the deck
 * hexes nearest `at`, all those as near as the nearest.
 */
export function boardingHexes(map: Pick<WorldMap, "tiles">, at: HexPos): HexPos[] {
  const deck = map.tiles.filter((t) => t.biome !== "water");
  const near = Math.min(Infinity, ...deck.map((t) => hexDistance(t, at)));
  return deck.filter((t) => hexDistance(t, at) === near).map((t) => ({ q: t.q, r: t.r }));
}
/** The hexes her masts stand on (beside): on her centre line, a row aft of each mast's step. */
export const mastsOn = (v: VoyageOptions): HexPos[] => mastSteps(v).map((m) => m.aft);
/** How wide her hull is (a share of her widest) along her bow, from the deck's end (0) to the stem (1): the drawing's curve goes through these. */
export const BOW_LINES: readonly [number, number][] = [[0, 0.97], [0.4, 0.74], [0.75, 0.38], [1, 0]];
/** How wide at the deck's after end and at her transom (a one-master's is narrower). */
export const sternWidth = (masts: number) => ({ deck: 0.99, transom: masts >= 2 ? 0.9 : 0.84 });

/** Her hull in that frame: how far it reaches ahead and astern of the middle of her deck, and how far across at any point along her. */
export function hullOf(v: VoyageOptions): { half: number; fore: number; aft: number; widthAt: (y: number) => number } {
  const p = shipPlan(v.deck);
  const B = p.half + p.side;
  const stern = sternWidth(p.masts);
  const widthAt = (y: number): number => {
    if (y > p.deckHalf + p.bow || y < -p.deckHalf - p.stern) return 0;
    if (y >= -p.deckHalf && y <= p.deckHalf) return B;
    if (y < -p.deckHalf) return B * (stern.deck + ((stern.transom - stern.deck) * (-p.deckHalf - y)) / p.stern);
    const f = Math.min(1, Math.max(0, (y - p.deckHalf) / p.bow));
    const i = Math.max(1, BOW_LINES.findIndex(([at]) => at >= f));
    const [[a, wa], [b, wb]] = [BOW_LINES[i - 1], BOW_LINES[i]];
    return B * (wa + ((wb - wa) * (f - a)) / (b - a || 1));
  };
  return { half: B, fore: p.deckHalf + p.bow, aft: p.deckHalf + p.stern, widthAt };
}

// ---------- the sea ----------

export const newVoyage = (v: VoyageOptions, seed: string, level?: number): VoyageState => ({
  sea: `sea${seedFromString(`${seed}|sea`)}`, ...(level ? { level } : {}), t: 0, now: null, ms: v.ms ?? VOYAGE_MS, steers: [], taken: [], struck: [], held: {}, hull: Math.min(v.hull, v.sound ?? v.hull), hullMax: v.hull, hold: [], holdMax: v.hold, ready: {}, boarded: 0,
});

/** The sea a voyage is sailed through. */
/** What picks the band aboard the stretch's trouble `n` from its faction's slots (zone/gen.ts groupKinds): on the raft as it comes, and on her deck as it boards. */
export const troubleSeed = (voyage: Pick<VoyageState, "sea">, n: number): string => `${voyage.sea}|trouble${n}`;

export const seaOf = (voyage: Pick<VoyageState, "sea" | "ms" | "pieces" | "level">): Sea => ({ seed: voyage.sea, ms: voyage.ms, ...(voyage.level ? { level: voyage.level } : {}), ...(voyage.pieces ? { pieces: voyage.pieces } : {}) });

/** How far the helm has put her over, in lanes: starboard is +. */
export const lanesOver = (voyage: Pick<VoyageState, "steers">): number => voyage.steers.reduce((n, s) => n + s.dir, 0);

/**
 * Why a cannon cannot fire at a unit at `at` (on ground `ground`), or null if it can: it must be in the water, on the
 * cannon's side of the ship, within its reach, and the cannon not fired yet this round (`round`: the fight's).
 */
export function cannonProblem(v: VoyageOptions, voyage: VoyageState, station: Station, at: HexPos, ground: string | undefined, round: number | null): string | null {
  if (ground !== "water") return "A cannon fires out over the water, not across the deck.";
  const there = shipFrame(v, at);
  const from = shipFrame(v, station.pos);
  if (there.x * station.side <= 0) return "That gun does not bear on the other side.";
  if (Math.hypot(there.x - from.x, there.y - from.y) > STATIONS.cannon.reach! + 0.5) return "That is out of the cannon's reach.";
  if (round !== null && voyage.fired?.[station.id] === round) return "That cannon has fired this round: it is being loaded.";
  return null;
}

/** A cannon fired on something adrift (a raft coming down on her): it is hit, and sunk once enough balls have struck it. */
export type Blast = { hit: Drifting; sunk: boolean; broke?: Piece[]; left: number; burst?: Burst[] } | { error: string };

/**
 * Fire a cannon on thing `n` adrift, out of a fight: something worth firing on (seathings.ts `cannon`), on the
 * gun's side and in its reach, where it is now. It is hit; once as many balls as it takes have struck it, it sinks
 * and is gone (it never meets her: `struck`), or breaks into pieces adrift (`pieces`: each hauled in on its own).
 * The gun is loaded again in its reload.
 */
export function blastAdrift(v: VoyageOptions, voyage: VoyageState, station: Station, n: number): Blast {
  const def = STATIONS.cannon;
  if ((voyage.ready[station.id] ?? 0) > voyage.t) return { error: "The cannon is being loaded." };
  if (voyage.taken.includes(n) || voyage.struck.includes(n)) return { error: "There is nothing there to fire at." };
  const thing = driftAt(seaOf(voyage), n, voyage.t, voyage.steers);
  const takes = thing ? SEA_THINGS[thing.kind].cannon : undefined;
  if (!thing || !takes) return { error: "There is nothing there worth a cannonball." };
  const sturdy = takes.hits;
  const from = shipFrame(v, station.pos);
  if (thing.x * station.side <= 0) return { error: "That gun does not bear on the other side." };
  if (Math.hypot(thing.x - from.x, thing.y - from.y) > (def.farReach ?? def.reach!) + SEA_THINGS[thing.kind].size + (def.slack ?? 0)) return { error: "That is out of the cannon's reach." };
  voyage.ready[station.id] = voyage.t + def.reload;
  const battered = { ...(voyage.battered ?? {}) };
  const hits = (battered[n] ?? 0) + 1;
  if (hits < sturdy) {
    battered[n] = hits;
    voyage.battered = battered;
    return { hit: thing, sunk: false, left: sturdy - hits };
  }
  delete battered[n];
  voyage.battered = battered;
  // Powder goes up, and takes what is round it.
  if (SEA_THINGS[thing.kind].blast) return { hit: thing, sunk: true, left: 0, burst: burst(v, voyage, thing) };
  voyage.struck = [...voyage.struck, n];
  if (takes.does === "breaks") return { hit: thing, sunk: false, broke: breakUp(voyage, thing, takes.into, takes.pieces), left: 0 };
  return { hit: thing, sunk: true, left: 0 };
}

/** Burst `thing` apart into so many pieces of `into`, scattered round where it was, each adrift on its own from now. */
function breakUp(voyage: VoyageState, thing: Drifting, into: Piece["kind"], count: number): Piece[] {
  const rng = makeRng(seedFromString(`${voyage.sea}|broke|${thing.n}`));
  return Array.from({ length: count }, () => layAdrift(voyage, into, thing.x + (rng.next() - 0.5) * BREAK_SPREAD, thing.y + (rng.next() - 0.5) * BREAK_SPREAD));
}

/** Put a `kind` adrift from now, at `x`, `y` in her frame (where it is seen now): a piece of the voyage's own (drift.ts Piece). */
export function layAdrift(voyage: VoyageState, kind: Piece["kind"], x: number, y: number): Piece {
  const piece: Piece = { n: PIECES_N + (voyage.pieces?.length ?? 0), kind, at: voyage.t, x: x + leeway(voyage.steers, voyage.t), y };
  voyage.pieces = [...(voyage.pieces ?? []), piece];
  return piece;
}

/**
 * One thing that went up (seathings.ts `blast`): where it was in her frame, what it took with it (`caught`: sunk,
 * or broken into `broke`), and the hull it cost her (0 if she was clear of it).
 */
export interface Burst {
  n: number;
  kind: Drifting["kind"];
  x: number;
  y: number;
  caught: number[];
  broke: Piece[];
  hull: number;
}

/** How far a point of her frame is from her hull's outline (0 on it or inside it), in hexes. */
export function offHull(v: VoyageOptions, at: { x: number; y: number }): number {
  const hull = hullOf(v);
  const half = hull.widthAt(Math.max(-hull.aft, Math.min(hull.fore, at.y)));
  return Math.hypot(Math.max(0, Math.abs(at.x) - half), Math.max(0, at.y - hull.fore, -hull.aft - at.y));
}

/**
 * `thing` goes up, where it is now (struck by a ball, a harpoon or her hull): gone, and with it whatever adrift is
 * caught in the blast. Another powder keg caught goes up in turn. Her hull pays if she is within reach (and springs a
 * leak); a hull holed through is the caller's to see to (`founder`). Each burst, the first first.
 */
export function burst(v: VoyageOptions, voyage: VoyageState, thing: Drifting): Burst[] {
  const out: Burst[] = [];
  const queue = [thing];
  while (queue.length > 0) {
    const it = queue.shift()!;
    if (voyage.struck.includes(it.n) || voyage.taken.includes(it.n)) continue;
    const blast = SEA_THINGS[it.kind].blast;
    voyage.struck = [...voyage.struck, it.n];
    delete voyage.held[it.n];
    if (voyage.battered) delete voyage.battered[it.n];
    if (!blast) continue;
    const told: Burst = { n: it.n, kind: it.kind, x: it.x, y: it.y, caught: [], broke: [], hull: 0 };
    out.push(told);
    if (offHull(v, it) <= blast.reach) {
      told.hull = Math.min(voyage.hull, blast.hull);
      voyage.hull -= told.hull;
      springLeak(voyage, voyage.sea, it);
    }
    const gone = new Set([...voyage.taken, ...voyage.struck]);
    for (const near of driftField(seaOf(voyage), voyage.t, voyage.steers, gone)) {
      const def = SEA_THINGS[near.kind];
      if (def.blastProof || Math.hypot(near.x - it.x, near.y - it.y) > blast.reach + def.size * 0.5) continue;
      // Another keg goes up in its own time; anything else is gone in this one (a wreck in pieces).
      if (def.blast) {
        queue.push(near);
        continue;
      }
      voyage.struck = [...voyage.struck, near.n];
      delete voyage.held[near.n];
      told.caught.push(near.n);
      if (def.cannon?.does === "breaks") told.broke.push(...breakUp(voyage, near, def.cannon.into, def.cannon.pieces));
    }
  }
  return out;
}

/** If her hull is holed through, she goes down, and half of what was hauled aboard goes with her: the first half, brought up in the boats. */
export function founder(voyage: VoyageState): boolean {
  if (voyage.outcome || voyage.hull > 0) return false;
  voyage.outcome = "sunk";
  voyage.hold = voyage.hold.slice(0, Math.floor(voyage.hold.length * SUNK_KEEPS));
  return true;
}

/** How widely a broken thing's pieces are scattered round where it was (hexes, across and along). */
export const BREAK_SPREAD = 1.6;

/** The damage a cannonball does, by how dangerous the water is: a strong hit that grows with the level. */
export const cannonDamage = (level: number) => rangeFor(11 + Math.floor(level / 2));

/** Why a hero standing at `at` cannot work a station now, or null if they can. */
export function stationProblem(v: VoyageOptions, voyage: VoyageState, station: Station | undefined, at: HexPos): string | null {
  if (!station) return "There is no such station aboard.";
  if (voyage.outcome) return "The voyage is over.";
  if (hexDistance(at, station.pos) > 1) return `Stand at the ${STATIONS[station.kind].name.toLowerCase()} to work it.`;
  // (A cannon's loading is its own business: once a round in a fight, its reload at sea: blastAdrift. Time at sea
  // stands still in a fight, so a reload begun before one would hold it the whole fight.)
  if (station.kind !== "cannon" && (voyage.ready[station.id] ?? 0) > voyage.t) return station.kind === "harpoon" ? "The line is still being hauled in." : "She is still coming round.";
  return null;
}

/** What came of a harpoon: nothing, a line made fast in something that takes another, or a haul. */
export type Shot = { miss: true } | { held: Drifting; needs: number } | { hauled: Drifting; haul: Salvage[] } | { burst: Burst[] };

/**
 * Loose a harpoon from a gun along `aim` (in the ship's frame: any length). The gun is reloading from now.
 * Returns why not, or what came of it: the voyage's own state is changed to suit.
 */
export function looseHarpoon(v: VoyageOptions, voyage: VoyageState, seed: string, level: number, station: Station, aim: { x: number; y: number }): Shot | { error: string } {
  const def = STATIONS.harpoon;
  // A gun bears on its own side of the ship: never back across the deck.
  if (station.side !== 0 && aim.x * station.side <= 0) return { error: "That gun does not bear on the other side." };
  if (voyage.hold.length >= voyage.holdMax) return { error: "The hold is full." };
  voyage.ready[station.id] = voyage.t + def.reload;
  const sea = seaOf(voyage);
  // The harpoon flies as far as it was aimed (a shot loosed before it was fully drawn falls short: the client's
  // power bar), never further than the gun reaches; it takes the first thing it meets on the way.
  const reach = Math.min(def.reach!, Math.hypot(aim.x, aim.y));
  const hit = harpoonHit(sea, voyage.t, voyage.steers, new Set(voyage.taken), shipFrame(v, station.pos), aim, reach, def.slack);
  if (!hit) return { miss: true };
  // A harpoon into a powder keg sets it off.
  if (SEA_THINGS[hit.kind].blast) return { burst: burst(v, voyage, hit) };
  const needs = SEA_THINGS[hit.kind].harpoons ?? 1;
  const lines = (voyage.held[hit.n] ?? 0) + 1;
  if (lines < needs) {
    voyage.held[hit.n] = lines;
    return { held: hit, needs: needs - lines };
  }
  delete voyage.held[hit.n];
  voyage.taken.push(hit.n);
  // A rock is no salvage: the line comes back with nothing on it, and the rock is still there to strike her.
  const haul = haulOf(hit.kind, makeRng(seedFromString(`${seed}|haul|${hit.n}`)), level);
  if (haul.length === 0) {
    voyage.taken.pop();
    return { miss: true };
  }
  voyage.hold.push(haul);
  return { hauled: hit, haul };
}

/** Put the helm over a lane. Returns why not, or null: the turn is made from now. */
export function putOver(voyage: VoyageState, station: Station, dir: -1 | 1): string | null {
  if (Math.abs(lanesOver(voyage) + dir) > LANES) return dir > 0 ? "She is as far to starboard as she will go." : "She is as far to port as she will go.";
  voyage.steers.push({ at: voyage.t, dir });
  voyage.ready[station.id] = voyage.t + STATIONS.helm.reload;
  return null;
}

/** What a spell of time at sea brought: what struck the hull, and what trouble met her and comes aboard now. */
export interface SeaPassed {
  struck: { thing: Drifting; hull: number }[];
  events: SeaEvent[];
  /** Powder that went up against her, and what went with it. */
  bursts: Burst[];
}

/**
 * Time at sea runs on by `ms`: what drifted into the hull strikes it, and a boarding may fall due. Nothing is
 * decided here about how it ends but the hull giving way (`outcome: "sunk"`): whether she is through depends on
 * the deck being clear, which is the reducer's to know (`through`).
 */
export function passSea(v: VoyageOptions, voyage: VoyageState, seed: string, ms: number): SeaPassed {
  const out: SeaPassed = { struck: [], events: [], bursts: [] };
  if (voyage.outcome || ms <= 0) return out;
  const [from, to] = [voyage.t, voyage.t + ms];
  voyage.t = to;
  const sea = seaOf(voyage);
  const plan = troublePlan(sea);
  for (const thing of hullStrikes(sea, from, to, voyage.steers, hullOf(v), new Set([...voyage.taken, ...voyage.struck]))) {
    // (Gone already: caught in a blast a moment ago.)
    if (voyage.struck.includes(thing.n)) continue;
    // Powder against her side goes up there.
    if (SEA_THINGS[thing.kind].blast) {
      out.bursts.push(...burst(v, voyage, thing));
      continue;
    }
    voyage.struck.push(thing.n);
    delete voyage.held[thing.n];
    // Trouble that met her comes aboard, one band at a time (a fight holds the sea still until it is won).
    const trouble = thing.n >= TROUBLE_N ? plan[thing.n - TROUBLE_N]?.trouble : undefined;
    if (trouble) {
      voyage.boarded++;
      out.events.push({ what: trouble.what, lead: trouble.lead, seed: troubleSeed(voyage, thing.n), x: thing.x, y: thing.y });
      // A raft run against her side springs a plank.
      if (trouble.what === "board") springLeak(voyage, seed, thing);
      continue;
    }
    const hull = SEA_THINGS[thing.kind].hull ?? 0;
    if (hull <= 0) continue;
    voyage.hull = Math.max(0, voyage.hull - hull);
    out.struck.push({ thing, hull });
    springLeak(voyage, seed, thing);
  }
  // Her open leaks take hull off her as she sails, each so much every so often.
  const open = voyage.leaks?.length ?? 0;
  if (open > 0) {
    voyage.seep = (voyage.seep ?? 0) + ms * open;
    const whole = Math.floor(voyage.seep / LEAKS.every);
    if (whole > 0) {
      voyage.seep -= whole * LEAKS.every;
      voyage.hull = Math.max(0, voyage.hull - whole * LEAKS.drain);
    }
  }
  founder(voyage);
  return out;
}

/** Spring a leak where `thing` struck her (its side, how far along her), unless she has as many open as she can. */
export function springLeak(voyage: VoyageState, seed: string, thing: Drifting): void {
  const leaks = voyage.leaks ?? [];
  if (leaks.length >= LEAKS.most) return;
  const id = (voyage.sprung ?? 0) + 1;
  const rng = makeRng(seedFromString(`${seed}|leak|${id}`));
  const leak: Leak = { id, side: thing.x >= 0 ? 1 : -1, along: Math.max(-1, Math.min(1, thing.y / 6 + (rng.next() - 0.5) * 0.4)), low: 0.2 + rng.next() * 0.7 };
  voyage.sprung = id;
  voyage.leaks = [...leaks, leak];
}

/** How much wood there is in her hold, over every haul. */
export const holdWood = (voyage: Pick<VoyageState, "hold">): number => voyage.hold.flat().reduce((n, s) => n + (s.t === "res" && s.kind === "wood" ? s.n : 0), 0);

/**
 * Patch leak `id` with wood from her hold (LEAKS.wood): taken from the hauls in turn, a haul with nothing left in
 * it gone from the hold. Returns why not, or null.
 */
export function patchLeak(voyage: VoyageState, id: number): string | null {
  const leak = voyage.leaks?.find((l) => l.id === id);
  if (!leak) return "That leak is patched already.";
  if (holdWood(voyage) < LEAKS.wood) return `A patch takes ${LEAKS.wood} wood from the hold, and there is not that much aboard.`;
  let owed: number = LEAKS.wood;
  voyage.hold = voyage.hold
    .map((haul) =>
      haul
        .map((s) => {
          if (owed <= 0 || s.t !== "res" || s.kind !== "wood") return s;
          const took = Math.min(owed, s.n);
          owed -= took;
          return { ...s, n: s.n - took };
        })
        .filter((s) => s.n > 0),
    )
    .filter((haul) => haul.length > 0);
  voyage.leaks = voyage.leaks!.filter((l) => l.id !== id);
  return null;
}

/** Whether the stretch is run: the sea has no more to bring, and the last of it has drifted clear. */
export const stretchRun = (voyage: VoyageState): boolean => voyage.t >= voyage.ms + VOYAGE_TAIL_MS;

/**
 * The hold shared out among so many: each gets a share of every stack, rounded up, so nobody is handed nothing of
 * something. As gold and materials, for a grant.
 */
export function holdShare(voyage: Pick<VoyageState, "hold">, among: number): { gold: number; resources: Record<string, number> } {
  const total = { gold: 0, resources: {} as Record<string, number> };
  for (const piece of voyage.hold.flat()) {
    if (piece.t === "gold") total.gold += piece.n;
    else total.resources[piece.kind] = (total.resources[piece.kind] ?? 0) + piece.n;
  }
  const share = (n: number) => Math.ceil(n / Math.max(1, among));
  return { gold: share(total.gold), resources: Object.fromEntries(Object.entries(total.resources).map(([k, n]) => [k, share(n)])) };
}

/** Where a thing with a line in it is now, for whoever draws the line: null once it is gone. */
export const heldThing = (voyage: VoyageState, n: number): Drifting | null => driftAt(seaOf(voyage), n, voyage.t, voyage.steers);
