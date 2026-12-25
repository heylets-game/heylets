// The atlas in D1: what a crew has done on its chart. The chart itself is
// worked out from the crew's id (packages/world/src/atlas.ts) and is never
// stored; a node has a row here from the first time it is opened.
//
// A world is a crew: the atlas is keyed by crew id, so a new crew starts a
// fresh chart, and its seed is the crew's id, as the salesman's and the
// regulars' are. The chart's seed is no secret (it only says where things lie);
// the seed a node's map and its dice are made from is rolled afresh and never
// leaves the server.

import { renameOldIds, FERRY, MAX_PARTY, PASSAGES, atlasNodeById, atlasOpen, atlasPassageById, atlasPassages, passageCalm, passageOpen, atlasView, sailProblem, ferryFare, ferryProblem, atlasWay, cleanCharter, needsCharter, nodeOptions, nodePlace, charterItem, charterKey, charterName, charterOn, zoneOptions, type AtlasNode, type AtlasNodeView, type AtlasPassage, type AtlasPassageView, type CrewShip, type Charter, type ZoneMod, type ZoneOptions, type ZoneState } from "@heylets/world";
import { crewShipState, shipOf, wearShip } from "./db/ships";
import { payStatements } from "./db/spending";
import { crewPlayers, partyOf } from "./party";
import { partyGold, purseOf } from "./purse";
import { CAVE_IDLE_MS, createZoneRow, crewPlaces, getZoneRow, letGoZone, type ZoneRow } from "./zones";

/** The seed of a crew's chart. */
export const atlasSeed = (crewId: string): string => crewId;

/** What the ferry says when the gold is not there: a fare is a fixed price a hero. */
const fareRefusal = (fare: number, heroes: number, gold: number | null): string =>
  `The ferry takes ${FERRY.fare} gold a hero${heroes > 1 ? `: ${fare} for a party of ${heroes}` : ""}, and you have ${gold ?? 0}.`;

/** Said when the charter set for a place is not in anyone's pack. */
const noCharter = (stone: Charter): { error: string; status: 409 } => ({ error: `You have no ${charterName(stone).toLowerCase()} like that in your pack.`, status: 409 });

/**
 * Make the map for a place on a crew's chart, and put it on the chart, for what it costs: gold, and the charter spent
 * on it. All of it is one batch, so nothing is ever spent for a map that was not made, and asking again after a failure
 * is safe. Its code, or null if the price was not there to take (nothing is written then).
 */
async function makeMap(
  db: D1Database,
  map: { crewId: string; playerId: string; node: string; options: ZoneOptions; attempt: number; charter: Charter | null },
  price: { gold?: number; charter: Charter | null },
): Promise<string | null> {
  const owes = !!price.gold || !!price.charter;
  const pay = owes ? await payStatements(db, map.playerId, { gold: price.gold ?? 0, ...(price.charter ? { items: { [charterItem(price.charter)]: 1 } } : {}) }) : [];
  return createZoneRow(db, map.playerId, map.options, crypto.randomUUID().slice(0, 12), {
    kind: "atlas",
    crewId: map.crewId,
    node: map.node,
    pay,
    after: (code) => [
      db
        .prepare(
          `INSERT INTO atlas_nodes (crew_id, node, status, zone_code, attempts, opened_by, opened_at, charter) SELECT ?1, ?2, 'open', ?3, ?4, ?5, ?6, ?7 WHERE changes() > 0
           ON CONFLICT(crew_id, node) DO UPDATE SET zone_code = ?3, attempts = ?4, opened_by = ?5, opened_at = ?6, charter = ?7 WHERE atlas_nodes.status != 'cleared'`,
        )
        .bind(map.crewId, map.node, code, map.attempt, map.playerId, Date.now(), map.charter ? charterKey(map.charter) : null),
    ],
  });
}

/** Said of a ferry asked to sail open water: it is fought on the ship's deck. */
const FERRY_NO_PASSAGE = "The ferry does not take two players or more across open water that nobody has cleared: that wants the ship.";

interface NodeRow {
  node: string;
  status: "open" | "cleared";
  zone_code: string | null;
  attempts: number;
  /** The charter its map was made with (what it carries, joined with '+': the empty string for a plain one), or null for none. */
  charter: string | null;
}

/**
 * A node as the chart is sent: what a crew sees of it, and (on one being fought through) its map, who is on it
 * and the charter that was set into it to make that map. Its own `mods` are as the chart made them: what the
 * stone added is worked out from the two (`charterOn`).
 */
export type ChartNode = AtlasNodeView & { zone?: string; here?: string[]; stone?: Charter };
export interface Chart {
  /** What the chart was worked out from: the client makes the land it lies on from the same (atlasMap.ts). */
  seed: string;
  nodes: ChartNode[];
  /** The sea passages on the routes out of the Harbor and out of everywhere the crew has cleared. */
  passages: (AtlasPassageView & { zone?: string; here?: string[] })[];
  /** The crew's ship and how her hull stands: what the atlas says is in reach, and whether she can sail. */
  ship: CrewShip;
}

const rowsOf = async (db: D1Database, crewId: string) =>
  (await db.prepare("SELECT node, status, zone_code, attempts, charter FROM atlas_nodes WHERE crew_id = ?").bind(crewId).all<NodeRow>()).results;

/** The map still being fought through for a node: made for it, not cleared, and visited lately. Null if there is none. */
async function liveZone(db: D1Database, code: string | null): Promise<string | null> {
  if (!code) return null;
  const row = await db.prepare("SELECT code FROM zones WHERE code = ? AND status NOT IN ('cleared', 'lost', 'abandoned') AND updated_at > ?").bind(code, Date.now() - CAVE_IDLE_MS).first<{ code: string }>();
  return row?.code ?? null;
}

/** How many maps one read asks about: D1 binds a hundred values to a statement at most. */
const LIVE_ZONES_AT_ONCE = 90;

/** Which of these maps are still being fought through, as `liveZone` says of each, asked about together. */
async function liveZones(db: D1Database, codes: string[]): Promise<Set<string>> {
  const since = Date.now() - CAVE_IDLE_MS;
  const parts: string[][] = [];
  for (let i = 0; i < codes.length; i += LIVE_ZONES_AT_ONCE) parts.push(codes.slice(i, i + LIVE_ZONES_AT_ONCE));
  const found = await Promise.all(
    parts.map((part) =>
      db
        .prepare(`SELECT code FROM zones WHERE code IN (${part.map(() => "?").join(", ")}) AND status NOT IN ('cleared', 'lost', 'abandoned') AND updated_at > ?`)
        .bind(...part, since)
        .all<{ code: string }>(),
    ),
  );
  return new Set(found.flatMap((rows) => rows.results.map((row) => row.code)));
}

/** A crew's chart: the Harbor, what they have cleared, what is open to them and the fog beyond, with who is out on what. */
export async function chartFor(db: D1Database, crewId: string): Promise<Chart> {
  const [rows, places, players] = await Promise.all([rowsOf(db, crewId), crewPlaces(db, crewId), crewPlayers(db, crewId)]);
  const cleared = new Set(rows.filter((r) => r.status === "cleared").map((r) => r.node));
  const open = new Map(rows.filter((r) => r.status === "open" && r.zone_code).map((r) => [r.node, r]));
  const view = atlasView(atlasSeed(crewId), cleared, players);
  const rowOf = (node: AtlasNodeView) => (node.state === "open" ? open.get(node.id) : undefined);
  // The chart is asked for every few seconds: one read says which of its open nodes' maps are still live.
  const live = await liveZones(db, view.flatMap((node) => rowOf(node)?.zone_code ?? []));
  const nodes: ChartNode[] = [];
  for (const node of view) {
    const row = rowOf(node);
    const zone = row?.zone_code && live.has(row.zone_code) ? row.zone_code : null;
    // The stone belongs to the map it made: once that is let go, the slot is empty again.
    const stone = zone ? cleanCharter(row?.charter) : null;
    nodes.push(zone ? { ...node, zone, here: places.filter((m) => m.zone?.code === zone).map((m) => m.name), ...(stone ? { stone } : {}) } : node);
  }
  // A passage being fought now has its map, and who is on it, as an open node has.
  const sailing = await liveZones(db, rows.filter((r) => r.status === "open" && r.zone_code && r.node.includes("|")).map((r) => r.zone_code!));
  // (One begun by more players than the crew has now is still there to go back to, or to let go.)
  const passages = atlasPassages(atlasSeed(crewId), cleared, players).map((p) => {
    const code = p.state === "cleared" ? null : open.get(p.id)?.zone_code;
    return code && sailing.has(code) ? { ...p, state: "open" as const, zone: code, here: places.filter((m) => m.zone?.code === code).map((m) => m.name) } : p;
  });
  return { seed: atlasSeed(crewId), nodes, passages, ship: await crewShipState(db, crewId) };
}

/** What a passage is called on a map made for it. */
const passageName = (passage: AtlasPassage): string => (passage.kind === "calm" ? "Calm water" : PASSAGES[passage.kind].name);

/**
 * The ship a passage is sailed on: the crew's own (voyage/ships.ts, the best it has built), her deck and hold as
 * the catalogue has them, and her hull as the yard keeps it (`sound`: what is left of it, out of `hull`).
 */
async function passageShip(db: D1Database, crewId: string) {
  const { ship, hull } = await shipOf(db, crewId);
  return { ship, voyage: { ship: ship.id, deck: ship.deck, hull: ship.hull, sound: hull, hold: ship.hold } };
}

/**
 * Whether a crew may set out for a passage, and the map already being fought through there if there is one. As
 * with a landfall, a fresh one is only for a ship that sails that far out (the passage's further end); a voyage
 * already under way can always be gone back to, by however few players.
 */
async function passageWay(db: D1Database, crewId: string, passage: AtlasPassage, players: number): Promise<{ live: string | null; attempts: number } | { error: string; status: 400 | 409 }> {
  const rows = await rowsOf(db, crewId);
  const mine = rows.find((r) => r.node === passage.id);
  if (passage.kind === "calm") return { error: "That water is calm: there is nothing there to clear.", status: 409 };
  if (mine?.status === "cleared") return { error: "That water is cleared already: the ship sails straight through.", status: 409 };
  if (!passageOpen(atlasSeed(crewId), new Set(rows.filter((r) => r.status === "cleared").map((r) => r.node)), passage.id)) return { error: "No route runs to that water yet. Clear a landfall beside it first.", status: 409 };
  const live = await liveZone(db, mine?.zone_code ?? null);
  if (!live) {
    if (passageCalm(passage, players)) return { error: `${passageName(passage)} take a crew of ${PASSAGES[passage.kind].players} players or more. With fewer, the ship sails straight past them.`, status: 409 };
    const { ship, hull } = await shipOf(db, crewId);
    const tooFar = sailProblem(ship, hull, passage.ring, passageName(passage));
    if (tooFar) return { error: tooFar, status: 409 };
  }
  return { live, attempts: mine?.attempts ?? 0 };
}

/**
 * Set out for a sea passage: the voyage the crew is already on there, or a fresh one for a party of this many.
 * It needs no charter and spends none. Beaten (its map cleared), it is cleared on the chart as a node is.
 */
async function openPassage(db: D1Database, crewId: string, playerId: string, passage: AtlasPassage, party: number, players: number, bound?: { node: string; name: string; stone?: string }, stake: Charter | null = null): Promise<{ code: string; fresh: boolean } | { error: string; status: 400 | 409 }> {
  const found = await passageWay(db, crewId, passage, players);
  if ("error" in found) return found;
  if (found.live) return { code: found.live, fresh: false };
  const { ship, voyage } = await passageShip(db, crewId);
  const options = zoneOptions({ party: Math.min(MAX_PARTY, ship.heroes, Math.max(1, Math.round(party))), tier: passage.tier, name: bound ? `${passageName(passage)}, bound for ${bound.name}` : passageName(passage), voyage: { ...voyage, ...(bound ? { bound } : {}) } });
  const code = await makeMap(db, { crewId, playerId, node: passage.id, options, attempt: found.attempts + 1, charter: null }, { charter: stake });
  return code ? { code, fresh: true } : noCharter(stake!);
}

/**
 * Why the ship cannot reach a node, or null if it can: no route runs there yet, or the only ways cross a sea
 * passage the crew has not beaten and the charter in the slot has no pilot's soundings to slip past it.
 */
function wayProblem(seed: string, rows: readonly { node: string; status: string }[], node: AtlasNode, charter: readonly ZoneMod[] | null, players: number): string | null {
  const way = atlasWay(seed, new Set(rows.filter((r) => r.status === "cleared").map((r) => r.node)), node.id, charter ?? [], players);
  if (!way) return "No route runs there yet. Clear a landfall beside it first.";
  if (way.way === "open" || !way.by || way.by.kind === "calm") return null;
  return `${PASSAGES[way.by.kind].name} lie on the way to ${node.name}. Clear them first, or lay in a charter with a pilot's soundings on it.`;
}

/**
 * Whether the ship slips to a node past water the crew has not beaten, on the soundings of the charter it is (or was)
 * set out for with: told with the map's code, for the client to show her running silent. An open way, or one she must
 * fight through first, is not.
 */
const runsSilent = (seed: string, rows: readonly { node: string; status: string }[], node: AtlasNode, charter: readonly ZoneMod[] | null, players: number): { silent?: true } =>
  atlasWay(seed, new Set(rows.filter((r) => r.status === "cleared").map((r) => r.node)), node.id, charter ?? [], players)?.silent ? { silent: true } : {};

/**
 * The sea passage the crew must sail first to reach `node`: when every way to it crosses water they have not beaten
 * (and the charter has no soundings to slip past it). Setting out for the node then sets out on that passage, bound
 * for the node (openNode): coming through, they make landfall there (makeLandfall). Null when the way is open, as it is
 * for too few players to meet what is there; but a voyage already under way on it is theirs to join, however few.
 */
async function passageFirst(db: D1Database, seed: string, rows: readonly NodeRow[], node: AtlasNode, charter: readonly ZoneMod[] | null, players: number): Promise<AtlasPassage | null> {
  const way = atlasWay(seed, new Set(rows.filter((r) => r.status === "cleared").map((r) => r.node)), node.id, charter ?? []);
  const by = way?.way === "beyond" && way.by && way.by.kind !== "calm" ? way.by : null;
  if (!by || !passageCalm(by, players)) return by;
  return (await liveZone(db, rows.find((r) => r.node === by.id)?.zone_code ?? null)) ? by : null;
}

/**
 * Set out for a node: the map the crew is already fighting through there, or a fresh one made for a party of
 * this many (held to as many as the crew's ship carries). Refused unless a route runs to the node from the Harbor
 * or from one they have cleared, and unless the crew's ship sails that far out (voyage/ships.ts): a map already
 * being fought through can always be gone back to, whatever the ship.
 *
 * A fresh map is made with the charter put into the node's slot (`stone`: what it carries, as it is sent).
 * It comes out of the pack of whoever sets out, and is spent; what it carries is added to the node's own.
 * Anywhere but beside the Harbor there must be one. Joining a map already made needs none.
 *
 * `players` is how many people are setting out (party.ts playersOf), however many heroes they bring: with too few for
 * what lies on the way (atlas.ts `PassageDef.players`), the ship sails straight past it. Left out: enough for anything.
 */
export async function openNode(db: D1Database, crewId: string, playerId: string, nodeId: unknown, party: number, stone?: unknown, paid = false, ferry = false, players = Infinity): Promise<{ code: string; fresh: boolean; silent?: true } | { error: string; status: 400 | 409 }> {
  const seed = atlasSeed(crewId);
  const passage = atlasPassageById(seed, nodeId);
  if (passage) return ferry ? { error: FERRY_NO_PASSAGE, status: 409 } : openPassage(db, crewId, playerId, passage, party, players);
  const node = atlasNodeById(seed, nodeId);
  if (!node || node.kind === "harbor") return { error: "There is no such landfall.", status: 400 };
  const rows = await rowsOf(db, crewId);
  const mine = rows.find((r) => r.node === node.id);
  if (mine?.status === "cleared") return { error: `${node.name} is cleared already.`, status: 409 };
  const live = await liveZone(db, mine?.zone_code ?? null);
  if (live) return { code: live, fresh: false, ...runsSilent(seed, rows, node, cleanCharter(mine?.charter), players) };
  const set = stone === undefined || stone === null ? null : cleanCharter(stone);
  if (stone !== undefined && stone !== null && !set) return { error: "That is no charter.", status: 400 };
  // Past water not yet beaten: set out on it, bound for here, and make landfall once through it.
  const first = await passageFirst(db, seed, rows, node, set, players);
  const barred = first ? null : wayProblem(seed, rows, node, set, players);
  if (barred) return { error: barred, status: 409 };
  const { ship, hull } = await shipOf(db, crewId);
  // By ferry (a crew whose ship is holed through, voyage/ships.ts): its reach and party, not hers, and never across water first.
  const tooFar = ferry ? ferryProblem(ship, hull, node.ring, node.name) : sailProblem(ship, hull, node.ring, node.name);
  if (tooFar) return { error: tooFar, status: 409 };
  if (ferry && first) return { error: FERRY_NO_PASSAGE, status: 409 };
  const carries = ferry ? FERRY.heroes : ship.heroes;
  if (!set && needsCharter(node)) return { error: `${node.name} needs a charter in its slot before anyone can set out for it.`, status: 409 };
  if (first) {
    // (A voyage already under way there is joined as it is: nothing is spent.)
    const found = await passageWay(db, crewId, first, players);
    if ("error" in found) return found;
    if (found.live) return { code: found.live, fresh: false };
    return openPassage(db, crewId, playerId, first, party, players, { node: node.id, name: node.name, ...(set ? { stone: charterKey(set) } : {}) }, set && !paid ? set : null);
  }
  // The fare, from whoever sets out: a hero a ferry takes pays for themselves and each of the party.
  const going = Math.min(MAX_PARTY, carries, Math.max(1, Math.round(party)));
  const fare = ferry ? ferryFare(going) : 0;
  // A fresh map, and a different one each time: the last was cleared out by time, not by the crew. Its seed is
  // rolled here and kept here (the chart's own is the crew's id, which anyone in the crew can read).
  const attempt = (mine?.attempts ?? 0) + 1;
  // How much the stone carried goes with the map: the charters in its spoils are reckoned from it.
  const options = nodeOptions(seed, node, going, set ? charterOn(node, set).added : [], set ? set.length : undefined);
  // (A stone carried on a voyage was spent already.)
  const stake = set && !paid ? set : null;
  const code = await makeMap(db, { crewId, playerId, node: node.id, options, attempt, charter: set }, { gold: fare, charter: stake });
  if (!code) {
    const have = await purseOf(db, playerId, "all");
    if (have.gold < fare) return { error: fareRefusal(fare, going, have.gold), status: 409 };
    if (stake && !have.items[charterItem(stake)]) return noCharter(stake);
    // Both are there now, so what was split between the party's packs moved about in the very moment it was taken.
    return { error: "What it costs changed hands just then. Try again.", status: 409 };
  }
  return { code, fresh: true, ...(ferry ? {} : runsSilent(seed, rows, node, set, players)) };
}

/**
 * Look at a node before a muster is called for it (nothing is made and nothing spent): the map already being fought
 * through there, if there is one (`live`: no muster is needed to join it), or what to call the place; or why nobody
 * can set out for it. The same refusals as `openNode`, short of the stone being in the pack: that is found out when
 * the muster starts and the stone is spent. Anyone in the crew might yet come, so it is what the whole crew would meet
 * on the way; who does come settles it (`openNode` `players`). `most` is how many heroes the crew's ship carries: the muster's size.
 */
export async function scoutNode(db: D1Database, crewId: string, nodeId: unknown, stone?: unknown, ferry?: { by: string }): Promise<{ live: string; silent?: true } | { node: string; place: string; site: string; tier: number; most: number; ferry?: true } | { error: string; status: 400 | 409 }> {
  const seed = atlasSeed(crewId);
  const players = await crewPlayers(db, crewId);
  const passage = atlasPassageById(seed, nodeId);
  if (passage) {
    if (ferry) return { error: FERRY_NO_PASSAGE, status: 409 };
    const found = await passageWay(db, crewId, passage, players);
    if ("error" in found) return found;
    return found.live ? { live: found.live } : { node: passage.id, place: passageName(passage), site: "Open sea", tier: passage.tier, most: (await shipOf(db, crewId)).ship.heroes };
  }
  const node = atlasNodeById(seed, nodeId);
  if (!node || node.kind === "harbor") return { error: "There is no such landfall.", status: 400 };
  const rows = await rowsOf(db, crewId);
  const mine = rows.find((r) => r.node === node.id);
  if (mine?.status === "cleared") return { error: `${node.name} is cleared already.`, status: 409 };
  const live = await liveZone(db, mine?.zone_code ?? null);
  if (live) return { live, ...runsSilent(seed, rows, node, cleanCharter(mine?.charter), players) };
  const set = stone === undefined || stone === null ? null : cleanCharter(stone);
  if (stone !== undefined && stone !== null && !set) return { error: "That is no charter.", status: 400 };
  // The ferry crosses no passage, but one player alone meets none: so it is offered, and refused if more go (openNode).
  const meets = ferry ? 1 : players;
  const first = await passageFirst(db, seed, rows, node, set, meets);
  const barred = first ? null : wayProblem(seed, rows, node, set, meets);
  if (barred) return { error: barred, status: 409 };
  const { ship, hull } = await shipOf(db, crewId);
  const tooFar = ferry ? ferryProblem(ship, hull, node.ring, node.name) : sailProblem(ship, hull, node.ring, node.name);
  if (tooFar) return { error: tooFar, status: 409 };
  if (ferry && first) return { error: FERRY_NO_PASSAGE, status: 409 };
  // The caller must at least have the fare for themselves: found out here, not once a muster has waited on them.
  if (ferry) {
    const gold = await partyGold(db, ferry.by);
    if ((gold ?? 0) < ferryFare(1)) return { error: fareRefusal(ferryFare(1), 1, gold), status: 409 };
  }
  if (!set && needsCharter(node)) return { error: `${node.name} needs a charter in its slot before anyone can set out for it.`, status: 409 };
  if (first) {
    // The voyage first: through the passage, then landfall.
    const found = await passageWay(db, crewId, first, players);
    if ("error" in found) return found;
    if (found.live) return { live: found.live };
    return { node: node.id, place: `${node.name}, by ${passageName(first)}`, site: "Open sea", tier: first.tier, most: ship.heroes };
  }
  return { node: node.id, place: node.name, site: nodePlace(seed, node), tier: node.tier, most: ferry ? FERRY.heroes : ship.heroes, ...(ferry ? { ferry: true as const } : {}) };
}

/**
 * Make landfall where a voyage was bound (VoyageOptions.bound), once through its passage: the map there, made with
 * the charter laid in when the crew set out (spent then), or the one the crew is already on there. `code` is the
 * voyage's map. Refused until the passage is beaten.
 */
export async function makeLandfall(db: D1Database, crewId: string, playerId: string, code: string): Promise<{ code: string; fresh: boolean } | { error: string; status: 400 | 409 }> {
  const row = await getZoneRow(db, code);
  const options = row ? (JSON.parse(row.options_json) as ZoneOptions) : null;
  const bound = options?.voyage?.bound;
  if (!row || row.crew_id !== crewId || !bound || !row.node) return { error: "That voyage is bound nowhere.", status: 400 };
  const rows = await rowsOf(db, crewId);
  if (rows.find((r) => r.node === row.node)?.status !== "cleared") return { error: "She is not through yet.", status: 409 };
  const done = rows.find((r) => r.node === bound.node);
  if (done?.status === "cleared") return { error: `${bound.name} is cleared already.`, status: 409 };
  return openNode(db, crewId, playerId, bound.node, options!.party, bound.stone, true);
}

/** A node's map has been cleared: the node is cleared for the crew. Changes a row only if this is what cleared it. */
export function clearNodeStatement(db: D1Database, crewId: string, nodeId: string): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO atlas_nodes (crew_id, node, status, attempts, opened_at, cleared_at) VALUES (?1, ?2, 'cleared', 0, ?3, ?3)
       ON CONFLICT(crew_id, node) DO UPDATE SET status = 'cleared', cleared_at = ?3 WHERE atlas_nodes.status != 'cleared'`,
    )
    .bind(crewId, nodeId, Date.now());
}

/** Clear a node now (clearNodeStatement), on its own. True if this is what cleared it. */
export async function clearNode(db: D1Database, crewId: string, nodeId: string): Promise<boolean> {
  return (await clearNodeStatement(db, crewId, nodeId).run()).meta.changes > 0;
}

/** Why someone of crew `crewId` (null: in no crew) may not walk onto this zone, or null if they may. A landfall is its crew's own. */
export function enterProblem(zone: Pick<ZoneRow, "kind" | "crew_id"> & { status?: ZoneRow["status"] }, crewId: string | null): string | null {
  if (zone.status === "abandoned") return "The crew has let that map go.";
  return zone.kind === "atlas" && zone.crew_id !== crewId ? "That landfall is on another crew's chart." : null;
}

/**
 * Let go of a map the crew has begun, so that setting out for its place makes a fresh one, and the place stays on the
 * chart to be taken up again (the chart's own state is worked out from the crew's id and what it has cleared: a map
 * let go changes none of that). It goes for a landfall, a sea passage under way and a cave alike: anything of the crew's
 * that `liveZone` would offer to go back to.
 *
 * Any of the crew may ask, from the Harbor or the atlas (on the map itself the crew votes: zone-room.ts), but not while a fight is on there, and not while another of
 * the crew is still out on it (the asker's own party goes with them): it would pull the map out from under them. What
 * a charter set into the place was spent when it was made, and is not given back.
 */
export async function abandonMap(db: D1Database, crewId: string, playerId: string, code: unknown): Promise<{ code: string; place: string } | { error: string; status: 400 | 403 | 409 }> {
  if (typeof code !== "string") return { error: "Which map?", status: 400 };
  const zone = await getZoneRow(db, code.toUpperCase());
  if (!zone || zone.crew_id !== crewId || zone.kind === "dev") return { error: "That is not a map on your crew's chart.", status: 403 };
  const place = placeName(crewId, zone.node);
  if (zone.status === "cleared") return { error: `${place} is cleared: there is nothing to let go.`, status: 409 };
  if (zone.status === "lost" || zone.status === "abandoned") return { error: "That map is over already.", status: 409 };
  if (zone.status === "fight") return { error: "A fight is on there: see it through, or flee it first.", status: 409 };
  const mine = new Set([playerId, ...(await partyOf(db, playerId))]);
  const there = (await crewPlaces(db, crewId)).filter((m) => m.zone?.code === zone.code && !mine.has(m.id));
  if (there.length > 0) return { error: `${there.map((m) => m.name).join(" and ")} ${there.length === 1 ? "is" : "are"} still out there: bring ${there.length === 1 ? "them" : "everyone"} back first.`, status: 409 };
  // A fight breaking out between the reads above and this write leaves it alone.
  if (!(await letGoZone(db, zone.code))) return { error: "Something changed there just then. Try again.", status: 409 };
  // A voyage let go has worn her hull as far as she had come, as one that ended would (letting go is no way to dodge it).
  if (zone.state_json) await wearForLetGo(db, crewId, renameOldIds(JSON.parse(zone.state_json) as ZoneState));
  return { code: zone.code, place };
}

/** What a voyage's hull lost before it was let go is taken off the yard's, as it is when a voyage ends (zone-room.ts): nothing for a map that is no voyage. */
export async function wearForLetGo(db: D1Database, crewId: string, state: Pick<ZoneState, "options" | "voyage">): Promise<void> {
  const worn = voyageWear(state);
  if (worn) await wearShip(db, crewId, worn.ship, worn.damage);
}

/** What a voyage has taken off the hull its ship set out with, or null for a map that is no voyage. */
export function voyageWear({ options: { voyage: v }, voyage }: Pick<ZoneState, "options" | "voyage">): { ship: string; damage: number } | null {
  return v && voyage ? { ship: v.ship ?? "sloop", damage: Math.min(v.hull, v.sound ?? v.hull) - voyage.hull } : null;
}

/** What a map made for a place on this crew's chart is called (a cave has no place on it). */
function placeName(crewId: string, node: string | null): string {
  if (!node) return "the cave";
  const seed = atlasSeed(crewId);
  const passage = atlasPassageById(seed, node);
  return passage ? passageName(passage) : (atlasNodeById(seed, node)?.name ?? "the map");
}

// ---------- the dev toolbox ----------

/** Clear a node (or beat a sea passage) without fighting for it, if it is one the crew could open (or has open). Dev deployments only. */
export async function devClearNode(db: D1Database, crewId: string, nodeId: unknown): Promise<string | null> {
  const seed = atlasSeed(crewId);
  const cleared = new Set((await rowsOf(db, crewId)).filter((r) => r.status === "cleared").map((r) => r.node));
  const players = await crewPlayers(db, crewId);
  const passage = atlasPassageById(seed, nodeId);
  if (passage) {
    if (!passageOpen(seed, cleared, passage.id, players)) return "There is nothing to clear on that water, or no way to it yet.";
    await clearNode(db, crewId, passage.id);
    return null;
  }
  const node = atlasNodeById(seed, nodeId);
  if (!node || node.kind === "harbor") return "There is no such landfall.";
  if (!atlasOpen(seed, cleared, node.id, [], players)) return cleared.has(node.id) ? `${node.name} is cleared already.` : "No route runs there yet.";
  await clearNode(db, crewId, node.id);
  return null;
}

/** Wipe a crew's chart back to the Harbor and the six landfalls round it. Dev deployments only. */
export async function devResetChart(db: D1Database, crewId: string): Promise<void> {
  await db.prepare("DELETE FROM atlas_nodes WHERE crew_id = ?").bind(crewId).run();
}
