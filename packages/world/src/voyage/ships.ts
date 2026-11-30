// The crew's ships: what a crew sails to the places on its atlas.
//
// A crew has one ship afloat, moored at the Harbor's pier (harbor.ts
// HARBOR_SHIP): the best of the ones it owns. Every crew owns the Sloop from
// its first day. The bigger ships are crew projects (projects.ts, the
// "shipyard" group), built on the slipway beside the pier; once one is built
// it takes the Sloop's place at the pier, for good.
//
// A ship sets three things: how far out on the atlas the crew can go
// (`reach`, in rings from the Harbor), how many heroes a voyage takes
// (`heroes`), and the deck a sea encounter is fought on (`deck`, `stations`).
// Her hull wears at sea and is mended with wood at the yard. This file is the
// catalogue and the rules of those; the server keeps each crew's hull
// (apps/game/src/server/db/ships.ts).

export interface ShipDef {
  id: string;
  name: string;
  blurb: string;
  /** Her deck as a sea encounter lays it out, in hexes: columns across, rows from stern to bow. The moored model is sized from it too. */
  deck: { cols: number; rows: number };
  /** How many stations (a helm, a gun, a pump) there is room for on that deck. */
  stations: number;
  /** How much her hull takes before she must put back: what `hull` is when she is sound. */
  hull: number;
  /** How much cargo her hold takes. */
  hold: number;
  /** The most heroes she carries on a voyage. Never more than a map takes (zone.ts MAX_PARTY). */
  heroes: number;
  /** The furthest ring of the atlas she sails to (a node's `ring`: 1 is beside the Harbor). Null: any ring. */
  reach: number | null;
  /** The crew project that builds her (projects.ts). None: every crew has her from the start. */
  project?: string;
}

/**
 * The ships, the least first: each is better than the one before it in every way, so a crew's ship is simply the
 * last of these it owns.
 *
 * TUNING VALUES. Every number here is a first guess, set before anyone had sailed: deck sizes, stations, hull,
 * hold, heroes carried and reach are all meant to be changed as the voyages are played. (The rings a crew is
 * given a ship for in migration 0069 were these at the time; changing them here later takes nothing from anyone.)
 */
export const SHIPS: ShipDef[] = [
  {
    id: "sloop",
    name: "Sloop",
    blurb: "One mast and a handful of hands: every crew's first ship.",
    deck: { cols: 3, rows: 8 },
    stations: 2,
    hull: 60,
    hold: 8,
    heroes: 4,
    reach: 3,
  },
  {
    id: "brig",
    name: "Brig",
    blurb: "Two masts, square-rigged, with room below for a longer voyage.",
    deck: { cols: 3, rows: 10 },
    stations: 3,
    hull: 100,
    hold: 14,
    heroes: 5,
    reach: 7,
    project: "brig",
  },
  {
    id: "galleon",
    name: "Galleon",
    blurb: "Three masts and a high stern. There is nowhere on the chart she will not go.",
    deck: { cols: 3, rows: 12 },
    stations: 4,
    hull: 160,
    hold: 24,
    heroes: 6,
    reach: null,
    project: "galleon",
  },
];

/** The ship every crew starts with. */
export const STARTING_SHIP = SHIPS[0];

export const shipById = (id: unknown): ShipDef | undefined => SHIPS.find((s) => s.id === id);

/** Whether a crew that has built these projects owns a ship. */
export const ownsShip = (ship: ShipDef, built: readonly string[]): boolean => !ship.project || built.includes(ship.project);

/** The crew's ship: the best it owns, given the projects it has built. */
export function crewShip(built: readonly string[]): ShipDef {
  return SHIPS.filter((s) => ownsShip(s, built)).pop() ?? STARTING_SHIP;
}

/** The next ship the crew could build: the least one it does not own. Null once it owns them all. */
export function nextShip(built: readonly string[]): ShipDef | null {
  return SHIPS.find((s) => !ownsShip(s, built)) ?? null;
}

/** Whether a ship sails as far out as this ring. */
export const shipReaches = (ship: ShipDef, ring: number): boolean => ship.reach === null || ring <= ship.reach;

/** The least ship that sails as far out as this ring. (The last of them goes anywhere.) */
export const shipForRing = (ring: number): ShipDef => SHIPS.find((s) => shipReaches(s, ring)) ?? SHIPS[SHIPS.length - 1];

/**
 * Why a ship cannot take her crew to a place this far out, in words for the crew; or null if she can. `place` is
 * what the place is called.
 */
export function reachProblem(ship: ShipDef, ring: number, place: string): string | null {
  if (shipReaches(ship, ring)) return null;
  const needs = shipForRing(ring);
  const far = ship.reach === 1 ? "one landfall" : `${ship.reach} landfalls`;
  return `${place} lies too far out for the ${ship.name}: she sails no further than ${far} from the Harbor. The ${needs.name} will reach it, once the crew has built her at the works.`;
}

// ---------- the ferry ----------

/**
 * The ferry: what takes a crew to the islands while its own ship is holed through (hull 0) and cannot sail. It is
 * the Sloop's size (her reach, her party) and never more, whatever ship the crew owns; and it is paid for, so mending
 * the ship stays the cheaper way. It only visits landfalls: a sea passage is fought on the ship's own deck, so an
 * island past water nobody has cleared is out of its reach.
 *
 * TUNING VALUE. `fare` (gold a hero) is a first guess, to be tuned as it is used.
 */
export const FERRY: ShipDef & { fare: number } = { ...STARTING_SHIP, id: "ferry", name: "Ferry", blurb: "A hired boat out of the Harbor: it takes a small party to the nearer islands when the crew's own ship is laid up.", fare: 15 };

/** What the ferry charges for this many heroes. */
export const ferryFare = (heroes: number): number => FERRY.fare * Math.max(1, Math.round(heroes));

/** Whether the crew's ship is holed through, so that the ferry may be taken. (`hull` is as stored: see `cleanHull`.) */
export const ferryOffered = (ship: ShipDef, hull: unknown): boolean => cleanHull(ship, hull) <= 0;

/**
 * Why the crew may not take the ferry to a place this far out, in words for the crew; or null if it may: their own
 * ship can still sail, or the place lies beyond the ferry's reach.
 */
export function ferryProblem(ship: ShipDef, hull: unknown, ring: number, place: string): string | null {
  if (!ferryOffered(ship, hull)) return `The ${ship.name} can still sail: the ferry only takes a crew whose ship is holed through.`;
  return reachProblem(FERRY, ring, place);
}

// ---------- how many go ashore ----------

/**
 * Why `arriving` more heroes may not go ashore where `ashore` already are, from a ship that carries `ship.heroes`;
 * or null if they may. A party comes whole or not at all, so it is the whole of it that is counted.
 */
export function ashoreProblem(ship: ShipDef, ashore: number, arriving: number): string | null {
  if (arriving <= 0 || ashore + arriving <= ship.heroes) return null;
  const are = (n: number) => `${n} ${n === 1 ? "is" : "are"}`;
  if (ashore >= ship.heroes) return `The ${ship.name} carries ${ship.heroes}, and ${are(ashore)} already ashore.`;
  return `The ${ship.name} carries ${ship.heroes}: ${are(ashore)} ashore, and your party of ${arriving} would make ${ashore + arriving}.`;
}

/**
 * The same, asked of a map the crew's ship took them to (`units`: the heroes on it, as the map has them), for these
 * heroes walking on: a player's own and their party's. A hero already on the map (back from a dropped connection,
 * or a new tab) is not arriving, and when every one of them is already there, nobody is refused. Heroes away from
 * the map (gone, and not back) are not counted ashore.
 */
export function boardingProblem(ship: ShipDef, units: readonly { id: string; side: string; summon?: unknown; away?: unknown }[], arriving: readonly string[]): string | null {
  const heroes = units.filter((u) => u.side === "hero" && !u.summon);
  if (arriving.every((id) => heroes.some((u) => u.id === id))) return null;
  const ashore = heroes.filter((u) => !u.away && !arriving.includes(u.id)).length;
  return ashoreProblem(ship, ashore, arriving.length);
}

/**
 * Why the crew's ship cannot set out for a place this far out, in words for the crew; or null if she can: it lies
 * beyond her reach (`reachProblem`), or her hull is holed through and wants mending first. `hull` is what is left
 * of it.
 */
export function sailProblem(ship: ShipDef, hull: number, ring: number, place: string): string | null {
  const far = reachProblem(ship, ring, place);
  if (far) return far;
  if (cleanHull(ship, hull) <= 0) return `The ${ship.name}'s hull is holed through. Mend her with wood before she sails again: from the atlas, or at the works.`;
  return null;
}

// ---------- the hull ----------

/** How much hull one piece of wood mends. (A tuning value, like the ships' own numbers.) */
export const HULL_PER_WOOD = 5;

/** A hull as it was stored, held to what the ship can have: whole numbers from 0 to her full hull. Anything else is a sound hull. */
export function cleanHull(ship: ShipDef, hull: unknown): number {
  return typeof hull === "number" && Number.isFinite(hull) ? Math.max(0, Math.min(ship.hull, Math.round(hull))) : ship.hull;
}

/** How much wood it takes to make a hull sound again. */
export const mendCost = (ship: ShipDef, hull: number): number => Math.ceil((ship.hull - cleanHull(ship, hull)) / HULL_PER_WOOD);

export type MendCheck = { ok: true; wood: number; hull: number } | { ok: false; error: string };

/**
 * Mend a hull with the wood someone has: as much as it needs, or as far as their wood goes. Says how much wood it
 * takes and what the hull is afterwards, or why nothing was mended.
 */
export function checkMend(ship: ShipDef, hull: number, wood: number): MendCheck {
  const now = cleanHull(ship, hull);
  const needs = mendCost(ship, now);
  if (needs <= 0) return { ok: false, error: `The ${ship.name}'s hull is sound: there is nothing to mend.` };
  const spend = Math.min(needs, Math.max(0, Math.floor(wood)));
  if (spend <= 0) return { ok: false, error: "Mending takes wood, and you have none." };
  return { ok: true, wood: spend, hull: Math.min(ship.hull, now + spend * HULL_PER_WOOD) };
}

// ---------- wire types ----------

/** A crew's ship as the Harbor is told of it: which one lies at the pier, and how her hull stands. */
export interface CrewShip {
  id: string;
  hull: number;
}
