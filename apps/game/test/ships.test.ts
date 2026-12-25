// The crew's ship on the server: how far she lets a crew set out and how many she carries (src/server/atlas.ts),
// her hull and mending it (src/server/db/ships.ts), what the Harbor's board says of her, and the migration that
// gave a ship to every crew that had already been further out than the Sloop goes (0069). Against a real SQLite
// database with the game's migrations applied (the stand-in for D1 in d1.ts).

import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { ATLAS_HOME, FERRY, HULL_PER_WOOD, SHIPS, atlasNodeById, atlasPassages, atlasView, atlasWay, passageId, crewShip, projectById, charterItem, type AtlasNode, type ZoneOptions } from "@heylets/world";
import { atlasSeed, clearNode, openNode, scoutNode } from "../src/server/atlas";
import { harborBoard } from "../src/server/db";
import { mendShip, shipOf } from "../src/server/db/ships";
import { contribute } from "../src/server/projects";
import { getZoneRow } from "../src/server/zones";
import { othersOn } from "../src/server/routes/shared";
import { addHero, openDb } from "./d1";

let sql: DatabaseSync;
let db: D1Database;
const CREW = "CREWAA";
const [sloop, brig, galleon] = SHIPS;

beforeEach(() => {
  ({ sql, db } = openDb());
  for (const [id, name] of [["ann", "Ann"], ["bo", "Bo"]]) addHero(sql, { id, name, crew: CREW });
});

const node = (id: string, crew = CREW) => atlasNodeById(atlasSeed(crew), id)!;
/** A place in this ring, and the places a route runs through to it from the Harbor, the nearest first. */
function wayTo(ring: number, crew = CREW): { place: AtlasNode; through: AtlasNode[] } {
  const place = node(`${ring},0`, crew);
  const through: AtlasNode[] = [];
  for (let at = place; at.ring > 1; ) {
    at = at.links.map((id) => node(id, crew)).find((n) => n.ring === at.ring - 1)!;
    through.unshift(at);
  }
  return { place, through };
}
/**
 * The crew has cleared its way out to a place in this ring, which is now open to it: every landfall on the way, and
 * the sea passage on every leg of it (beaten, so no passage bars the way: atlas.ts `atlasWay`).
 */
async function reached(ring: number, crew = CREW): Promise<AtlasNode> {
  const { place, through } = wayTo(ring, crew);
  const legs = [ATLAS_HOME, ...through.map((n) => n.id), place.id];
  for (let i = 1; i < legs.length; i++) await clearNode(db, crew, passageId(legs[i - 1], legs[i]));
  for (const n of through) await clearNode(db, crew, n.id);
  return place;
}
const giveCharter = (who = "ann") => sql.prepare("INSERT INTO consumables (player_id, kind, qty) VALUES (?, ?, 1) ON CONFLICT(player_id, kind) DO UPDATE SET qty = qty + 1").run(who, charterItem([]));
const launch = (ship: string, crew = CREW) => sql.prepare("INSERT INTO crew_projects (crew_id, project_id, built_at) VALUES (?, ?, 1)").run(crew, ship);
const wood = (who: string) => (sql.prepare("SELECT qty FROM resources WHERE player_id = ? AND kind = 'wood'").get(who) as { qty: number } | undefined)?.qty ?? 0;
const stock = (who: string, kind: string, qty: number) => sql.prepare("INSERT INTO resources (player_id, kind, qty) VALUES (?, ?, ?) ON CONFLICT(player_id, kind) DO UPDATE SET qty = excluded.qty").run(who, kind, qty);
const wear = (ship: string, hull: number, crew = CREW) => sql.prepare("INSERT INTO crew_ships (crew_id, ship_id, hull, updated_at) VALUES (?, ?, ?, 1) ON CONFLICT(crew_id, ship_id) DO UPDATE SET hull = excluded.hull").run(crew, ship, hull);

describe("the crew's ship", () => {
  it("is the Sloop for a new crew, sound, and the board says so", async () => {
    expect(await shipOf(db, CREW)).toEqual({ ship: sloop, hull: sloop.hull });
    expect((await harborBoard(db, CREW)).ship).toEqual({ id: "sloop", hull: sloop.hull });
  });

  it("becomes the Brig the moment the crew's last gift finishes her at the works, and the Galleon after that", async () => {
    const pay = async (id: string) => {
      const cost = projectById(id)!.cost;
      sql.prepare("UPDATE characters SET gold = ? WHERE player_id = 'ann'").run(cost.gold ?? 0);
      for (const [kind, qty] of Object.entries(cost)) if (kind !== "gold") stock("ann", kind, qty!);
      return contribute(db, CREW, "ann", id, cost);
    };
    // The Galleon cannot be started before the Brig is afloat.
    expect(await pay("galleon")).toEqual({ error: "The Galleon is locked. Unlocks once the Brig is built." });
    expect(await pay("brig")).toMatchObject({ completed: true });
    expect((await shipOf(db, CREW)).ship).toBe(brig);
    expect((await harborBoard(db, CREW)).ship).toEqual({ id: "brig", hull: brig.hull });
    expect(await pay("galleon")).toMatchObject({ completed: true });
    expect((await shipOf(db, CREW)).ship).toBe(galleon);
  });
});

describe("how far she sails", () => {
  it("lets the Sloop set out for ring 3 and no further, and says what would", async () => {
    const near = await reached(3);
    giveCharter();
    expect(await scoutNode(db, CREW, near.id, "")).toMatchObject({ node: near.id });
    expect(await openNode(db, CREW, "ann", near.id, 1, "")).toMatchObject({ fresh: true });

    await clearNode(db, CREW, near.id);
    const far = await reached(4);
    giveCharter();
    const why = `${far.name} lies too far out for the Sloop: she sails no further than 3 landfalls from the Harbor. The Brig will reach it, once the crew has built her at the works.`;
    expect(await scoutNode(db, CREW, far.id, "")).toEqual({ error: why, status: 409 });
    expect(await openNode(db, CREW, "ann", far.id, 1, "")).toEqual({ error: why, status: 409 });
    // Nothing was spent on the refusal.
    expect(sql.prepare("SELECT qty FROM consumables WHERE player_id = 'ann'").get()).toEqual({ qty: 1 });

    launch("brig");
    expect(await scoutNode(db, CREW, far.id, "")).toMatchObject({ node: far.id, most: brig.heroes });
    expect(await openNode(db, CREW, "ann", far.id, 1, "")).toMatchObject({ fresh: true });
  });

  it("lets the Brig go to ring 7 and the Galleon past it", async () => {
    launch("brig");
    const far = await reached(8);
    giveCharter();
    expect(await openNode(db, CREW, "ann", far.id, 1, "")).toMatchObject({ error: expect.stringMatching(/too far out for the Brig.*The Galleon will reach it/) });
    launch("galleon");
    expect(await openNode(db, CREW, "ann", far.id, 1, "")).toMatchObject({ fresh: true });
  });

  it("always lets a crew back onto a map it is already fighting through, whatever its ship", async () => {
    // Opened before ships (as if through the waygate): a map at ring 5, still live, the crew with only its Sloop.
    launch("brig");
    const far = await reached(5);
    giveCharter();
    const went = await openNode(db, CREW, "ann", far.id, 1, "");
    if ("error" in went) throw new Error(went.error);
    sql.prepare("DELETE FROM crew_projects WHERE crew_id = ?").run(CREW);
    expect((await shipOf(db, CREW)).ship).toBe(sloop);
    expect(await openNode(db, CREW, "bo", far.id, 1)).toEqual({ code: went.code, fresh: false });
    expect(await scoutNode(db, CREW, far.id)).toEqual({ live: went.code });
  });
});

describe("how many she carries", () => {
  const partyOf = async (code: string) => (JSON.parse((await getZoneRow(db, code))!.options_json) as ZoneOptions).party;

  it("sizes the muster and the map by the ship: four in the Sloop, five in the Brig, six in the Galleon", async () => {
    const beside = node("1,0");
    for (const [ship, most] of [[null, 4], ["brig", 5], ["galleon", 6]] as const) {
      if (ship) launch(ship);
      expect(await scoutNode(db, CREW, beside.id)).toMatchObject({ most });
      // A map made for more than she carries is made for as many as she carries.
      const went = await openNode(db, CREW, "ann", beside.id, 6);
      if ("error" in went) throw new Error(went.error);
      expect(await partyOf(went.code)).toBe(most);
      sql.prepare("DELETE FROM atlas_nodes WHERE crew_id = ?").run(CREW);
      sql.prepare("DELETE FROM zones WHERE crew_id = ?").run(CREW);
    }
  });

  it("sails a sea passage on the crew's own ship: her deck, her hold, and her hull as the yard keeps it", async () => {
    // The first water there is to beat, going out a ring at a time: most of the routes by the Harbor are calm.
    const cleared = () => new Set((sql.prepare("SELECT node FROM atlas_nodes WHERE crew_id = ? AND status = 'cleared'").all(CREW) as { node: string }[]).map((r) => r.node));
    let water = atlasPassages(atlasSeed(CREW), cleared()).find((p) => p.state === "open" && p.ring <= sloop.reach!);
    for (let ring = 2; !water && ring <= sloop.reach!; ring++) {
      await reached(ring);
      water = atlasPassages(atlasSeed(CREW), cleared()).find((p) => p.state === "open" && p.ring <= sloop.reach!);
    }
    if (!water) throw new Error("no water to beat within the Sloop's reach");
    const sail = async () => {
      const went = await openNode(db, CREW, "ann", water.id, 6);
      if ("error" in went) throw new Error(went.error);
      const options = JSON.parse((await getZoneRow(db, went.code))!.options_json) as ZoneOptions;
      // (Let that voyage go, and the way out to it stays cleared, so the next sets out afresh.)
      sql.prepare("DELETE FROM atlas_nodes WHERE crew_id = ? AND node = ?").run(CREW, water!.id);
      sql.prepare("DELETE FROM zones WHERE code = ?").run(went.code);
      return options;
    };
    expect(await scoutNode(db, CREW, water.id)).toMatchObject({ most: sloop.heroes });
    expect(await sail()).toMatchObject({ party: sloop.heroes, voyage: { deck: sloop.deck, hull: sloop.hull, sound: sloop.hull, hold: sloop.hold } });
    launch("brig");
    wear("brig", 40);
    expect(await sail()).toMatchObject({ party: brig.heroes, voyage: { deck: brig.deck, hull: brig.hull, sound: 40, hold: brig.hold } });
  });

  it("still makes a small map for a small party", async () => {
    const went = await openNode(db, CREW, "ann", node("1,0").id, 2);
    if ("error" in went) throw new Error(went.error);
    expect(await partyOf(went.code)).toBe(2);
  });
});

describe("what someone sailing out to a map is told", () => {
  const onMap = (id: string, code: string) => sql.prepare("INSERT INTO zone_presence (player_id, code, fighting, seen_at) VALUES (?, ?, 0, ?)").run(id, code, Date.now());

  it("says the ship is full before they set out, and lets one already ashore go back", async () => {
    for (const id of ["cy", "dee", "eve"]) addHero(sql, { id, name: id, crew: CREW });
    const went = await openNode(db, CREW, "ann", node("1,0").id, 4);
    if ("error" in went) throw new Error(went.error);
    for (const id of ["bo", "cy", "dee", "eve"]) onMap(id, went.code);
    expect(await othersOn(db, CREW, "ann", went.code)).toEqual({ others: true, full: "The Sloop carries 4, and 4 are already ashore." });
    // One of the four, going back to it, is not arriving.
    expect((await othersOn(db, CREW, "bo", went.code)).full).toBeUndefined();
    // With the Brig, there is room for one more.
    launch("brig");
    expect((await othersOn(db, CREW, "ann", went.code)).full).toBeUndefined();
  });
});

describe("mending her hull", () => {
  it("has nothing to mend on a sound ship, and takes no wood", async () => {
    stock("ann", "wood", 20);
    expect(await mendShip(db, CREW, "ann")).toEqual({ error: "The Sloop's hull is sound: there is nothing to mend." });
    expect(wood("ann")).toBe(20);
  });

  it("takes only the wood she needs, and the board shows her sound again", async () => {
    wear("sloop", sloop.hull - 3 * HULL_PER_WOOD + 1);
    expect((await harborBoard(db, CREW)).ship).toEqual({ id: "sloop", hull: sloop.hull - 3 * HULL_PER_WOOD + 1 });
    stock("ann", "wood", 20);
    expect(await mendShip(db, CREW, "ann")).toEqual({ wood: 3, ship: { id: "sloop", hull: sloop.hull } });
    expect(wood("ann")).toBe(17);
    expect((await harborBoard(db, CREW)).ship).toEqual({ id: "sloop", hull: sloop.hull });
  });

  it("goes as far as the wood does, and needs wood at all", async () => {
    wear("sloop", 10);
    expect(await mendShip(db, CREW, "ann")).toEqual({ error: "Mending takes wood, and you have none." });
    stock("ann", "wood", 2);
    expect(await mendShip(db, CREW, "ann")).toEqual({ wood: 2, ship: { id: "sloop", hull: 10 + 2 * HULL_PER_WOOD } });
    expect(wood("ann")).toBe(0);
  });

  it("mends the ship the crew sails, and keeps each ship's hull apart", async () => {
    wear("sloop", 5);
    launch("brig");
    expect(await shipOf(db, CREW)).toEqual({ ship: brig, hull: brig.hull });
    wear("brig", brig.hull - HULL_PER_WOOD);
    stock("bo", "wood", 9);
    expect(await mendShip(db, CREW, "bo")).toEqual({ wood: 1, ship: { id: "brig", hull: brig.hull } });
    expect(sql.prepare("SELECT ship_id, hull FROM crew_ships WHERE crew_id = ? ORDER BY ship_id").all(CREW)).toEqual([{ ship_id: "brig", hull: brig.hull }, { ship_id: "sloop", hull: 5 }]);
  });

  it("holds a stored hull to what the ship can have", async () => {
    wear("sloop", 9999);
    expect((await shipOf(db, CREW)).hull).toBe(sloop.hull);
  });
});

describe("migration 0069", () => {
  it("gives every crew that had cleared a place past a ship's reach the ship that covers it", () => {
    const dir = new URL("../migrations/", import.meta.url);
    const files = readdirSync(dir).sort();
    const old = new DatabaseSync(":memory:");
    for (const f of files.filter((f) => f < "0069")) old.exec(readFileSync(new URL(f, dir), "utf8"));
    const run = (text: string, ...args: (string | number | null)[]) => old.prepare(text).run(...args);
    run("INSERT INTO players (id, name, created_at) VALUES ('ann', 'Ann', 0)");
    // Five crews: one that has cleared nothing; one out to ring 3; one to ring 4; one to ring 8; and one to ring 5
    // that had already begun the Brig and has a place past ring 7 open but not cleared.
    for (const id of ["NEW", "NEAR", "MID", "FAR", "PAID"]) run("INSERT INTO crews (id, name, created_by, created_at) VALUES (?, ?, 'ann', 0)", id, id);
    const cleared = (crew: string, node: string, status = "cleared") => run("INSERT INTO atlas_nodes (crew_id, node, status, attempts, opened_at) VALUES (?, ?, ?, 0, 0)", crew, node, status);
    for (const n of ["1,0", "2,-1", "-3,1", "0,3", "3,-3"]) cleared("NEAR", n);
    for (const n of ["1,0", "2,0", "3,0", "-2,-2"]) cleared("MID", n);
    for (const n of ["1,0", "4,0", "-8,3", "5,-5"]) cleared("FAR", n);
    for (const n of ["1,0", "0,-5"]) cleared("PAID", n);
    cleared("PAID", "9,0", "open");
    run("INSERT INTO crew_projects (crew_id, project_id, built_at) VALUES ('PAID', 'brig', NULL), ('PAID', 'smithy', 77)");
    run("INSERT INTO crew_project_paid (crew_id, project_id, kind, qty, cap) VALUES ('PAID', 'brig', 'wood', 30, 120)");
    // A sea passage beaten far out is no landfall: its id names its two ends, and it gives no ship of its own.
    cleared("NEAR", "8,0|9,0");

    old.exec(readFileSync(new URL(files.find((f) => f.startsWith("0069"))!, dir), "utf8"));

    const built = (crew: string) => (old.prepare("SELECT project_id FROM crew_projects WHERE crew_id = ? AND built_at IS NOT NULL ORDER BY project_id").all(crew) as { project_id: string }[]).map((r) => r.project_id);
    expect(built("NEW")).toEqual([]);
    expect(built("NEAR")).toEqual([]);
    expect(built("MID")).toEqual(["brig"]);
    expect(built("FAR")).toEqual(["brig", "galleon"]);
    expect(built("PAID")).toEqual(["brig", "smithy"]);
    expect(["NEW", "NEAR", "MID", "FAR", "PAID"].map((crew) => crewShip(built(crew)).id)).toEqual(["sloop", "sloop", "brig", "galleon", "brig"]);
    // Every one of them can still sail to the furthest place it had cleared.
    const ring = (id: string) => {
      const [q, r] = id.split(",").map(Number);
      return (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2;
    };
    for (const crew of ["NEAR", "MID", "FAR", "PAID"]) {
      const far = Math.max(...(old.prepare("SELECT node FROM atlas_nodes WHERE crew_id = ? AND status = 'cleared' AND node NOT LIKE '%|%'").all(crew) as { node: string }[]).map((n) => ring(n.node)));
      const ship = crewShip(built(crew));
      expect(ship.reach === null || far <= ship.reach, crew).toBe(true);
    }
    // What a crew had paid toward a ship it was then given is left as it was, and the smithy keeps its own date.
    expect(old.prepare("SELECT qty FROM crew_project_paid WHERE crew_id = 'PAID' AND project_id = 'brig'").get()).toEqual({ qty: 30 });
    expect(old.prepare("SELECT built_at FROM crew_projects WHERE crew_id = 'PAID' AND project_id = 'smithy'").get()).toEqual({ built_at: 77 });
    // The hull table is there, and empty: every ship is sound.
    expect(old.prepare("SELECT COUNT(*) AS n FROM crew_ships").get()).toEqual({ n: 0 });
  });
});

describe("a voyage's wear on the hull", () => {
  it("comes off what the yard has for her, never below nothing, and mending done meanwhile is kept", async () => {
    const { wearShip } = await import("../src/server/db/ships");
    await wearShip(db, CREW, "sloop", 20);
    expect((await shipOf(db, CREW)).hull).toBe(sloop.hull - 20);
    await wearShip(db, CREW, "sloop", 15);
    expect((await shipOf(db, CREW)).hull).toBe(sloop.hull - 35);
    await wearShip(db, CREW, "sloop", 500);
    expect((await shipOf(db, CREW)).hull).toBe(0);
    // Nothing worn is nothing done; a ship nobody has is not written.
    await wearShip(db, CREW, "sloop", 0);
    await wearShip(db, CREW, "nonesuch", 10);
    expect(sql.prepare("SELECT COUNT(*) AS n FROM crew_ships WHERE crew_id = ?").get(CREW)).toMatchObject({ n: 1 });
  });

  it("keeps a holed ship in harbour until she is mended, and the chart says so", async () => {
    const { wearShip } = await import("../src/server/db/ships");
    const { chartFor } = await import("../src/server/atlas");
    await wearShip(db, CREW, "sloop", sloop.hull);
    const beside = node(atlasNodeById(atlasSeed(CREW), ATLAS_HOME)!.links[0]);
    const refused = await openNode(db, CREW, "ann", beside.id, 1);
    expect(refused).toMatchObject({ status: 409 });
    expect("error" in refused && refused.error).toMatch(/holed/);
    expect(await scoutNode(db, CREW, beside.id)).toMatchObject({ status: 409 });
    expect((await chartFor(db, CREW)).ship).toEqual({ id: "sloop", hull: 0 });
    // Mended a little, she sails again.
    sql.prepare("INSERT INTO resources (player_id, kind, qty) VALUES ('ann', 'wood', 1) ON CONFLICT(player_id, kind) DO UPDATE SET qty = 1").run();
    expect(await mendShip(db, CREW, "ann")).toMatchObject({ wood: 1 });
    expect(await openNode(db, CREW, "ann", beside.id, 1)).toMatchObject({ fresh: true });
  });

  it("is told which ship sails a passage, and starts the voyage with her hull as it stands", async () => {
    const { wearShip } = await import("../src/server/db/ships");
    const { place, through } = wayTo(3);
    for (const n of through) await clearNode(db, CREW, n.id);
    const water = atlasPassages(atlasSeed(CREW), new Set(through.map((n) => n.id))).find((p) => p.state === "open" && p.ring <= sloop.reach!);
    if (!water) return;
    await wearShip(db, CREW, "sloop", 12);
    const went = await openNode(db, CREW, "ann", water.id, 1);
    if ("error" in went) throw new Error(went.error);
    const options = JSON.parse((await getZoneRow(db, went.code))!.options_json) as ZoneOptions;
    expect(options.voyage).toMatchObject({ ship: "sloop", hull: sloop.hull, sound: sloop.hull - 12 });
    void place;
  });
});

describe("the ferry, while her hull is holed through", () => {
  const gold = (who: string) => (sql.prepare("SELECT gold FROM characters WHERE player_id = ?").get(who) as { gold: number }).gold;
  const setGold = (who: string, n: number) => sql.prepare("UPDATE characters SET gold = ? WHERE player_id = ?").run(n, who);
  const zones = () => (sql.prepare("SELECT COUNT(*) AS n FROM zones").get() as { n: number }).n;
  const partyOf = async (code: string) => (JSON.parse((await getZoneRow(db, code))!.options_json) as ZoneOptions).party;
  /** A landfall one ring out whose way needs no sea passage sailed first (most of those by the Harbor). */
  const beside = node("1,0");
  const byFerry = (who: string, id: string, party: number) => openNode(db, CREW, who, id, party, undefined, false, true);

  it("is only for a crew whose ship is holed through: a ship that can sail is not replaced by it", async () => {
    setGold("ann", 100);
    expect(await byFerry("ann", beside.id, 1)).toMatchObject({ status: 409, error: expect.stringMatching(/Sloop can still sail/) });
    wear("sloop", 1);
    expect(await byFerry("ann", beside.id, 1)).toMatchObject({ status: 409, error: expect.stringMatching(/can still sail/) });
    expect(await scoutNode(db, CREW, beside.id, undefined, { by: "ann" })).toMatchObject({ status: 409 });
    expect(gold("ann")).toBe(100);
    expect(zones()).toBe(0);
  });

  it("says to try again when the fare changes hands in the moment it is taken, and takes nothing", async () => {
    wear("sloop", 0);
    setGold("ann", 100);
    // The batch finds the fare gone, and by the time anyone looks it is back.
    const batch = db.batch.bind(db);
    db.batch = (async (stmts: D1PreparedStatement[]) => {
      if (!stmts.some((s) => (s as unknown as { text: string }).text.startsWith("INSERT INTO zones"))) return batch(stmts);
      setGold("ann", 0);
      const res = await batch(stmts);
      setGold("ann", 100);
      return res;
    }) as typeof db.batch;
    expect(await byFerry("ann", beside.id, 1)).toMatchObject({ status: 409, error: expect.stringMatching(/Try again/) });
    db.batch = batch;
    expect([gold("ann"), zones()]).toEqual([100, 0]);
  });

  it("takes a holed ship's crew to an island for a fare a hero, as many as a Sloop carries", async () => {
    wear("sloop", 0);
    setGold("ann", 200);
    expect(await scoutNode(db, CREW, beside.id, undefined, { by: "ann" })).toMatchObject({ most: FERRY.heroes });
    // Three go: three fares.
    const three = await byFerry("ann", beside.id, 3);
    if ("error" in three) throw new Error(three.error);
    expect(three.fresh).toBe(true);
    expect(await partyOf(three.code)).toBe(3);
    expect(gold("ann")).toBe(200 - 3 * FERRY.fare);
    // A party of six is only four on the ferry, so it is four fares, even for a Galleon's crew.
    sql.prepare("DELETE FROM atlas_nodes WHERE crew_id = ?").run(CREW);
    sql.prepare("DELETE FROM zones WHERE crew_id = ?").run(CREW);
    launch("galleon");
    wear("galleon", 0);
    setGold("ann", 200);
    const six = await byFerry("ann", beside.id, 6);
    if ("error" in six) throw new Error(six.error);
    expect(await partyOf(six.code)).toBe(FERRY.heroes);
    expect(gold("ann")).toBe(200 - FERRY.heroes * FERRY.fare);
  });

  it("takes nothing when it will not go: too little gold, too far out, or open water", async () => {
    wear("sloop", 0);
    // Not enough gold for the party: nothing is made and nothing is taken.
    setGold("ann", 20);
    expect(await byFerry("ann", beside.id, 3)).toMatchObject({ status: 409, error: expect.stringMatching(/takes 15 gold a hero: 45 for a party of 3, and you have 20/) });
    expect(await scoutNode(db, CREW, beside.id, undefined, { by: "ann" })).toMatchObject({ most: FERRY.heroes });
    setGold("ann", 10);
    expect(await scoutNode(db, CREW, beside.id, undefined, { by: "ann" })).toMatchObject({ status: 409, error: expect.stringMatching(/you have 10/) });
    // Further out than a Sloop goes.
    setGold("ann", 500);
    const far = await reached(5);
    expect(await byFerry("ann", far.id, 1)).toMatchObject({ status: 409, error: expect.stringMatching(/too far out for the Ferry/) });
    expect(gold("ann")).toBe(500);
    expect(zones()).toBe(0);
  });

  it("does not sail open water: neither a passage itself, nor an island whose way crosses water nobody has cleared", async () => {
    wear("sloop", 0);
    setGold("ann", 500);
    // The six landfalls beside the Harbor, cleared: the islands past them lie across water with something on it.
    const seed = atlasSeed(CREW);
    const ring1 = atlasView(seed, new Set()).filter((n) => n.state !== "harbor" && n.ring === 1).map((n) => n.id);
    for (const id of ring1) await clearNode(db, CREW, id);
    const cleared = new Set([ATLAS_HOME, ...ring1]);
    const water = atlasPassages(seed, cleared).find((p) => p.kind !== "calm" && p.state === "open");
    expect(water, "a sea passage with something on it").toBeDefined();
    expect(await byFerry("ann", water!.id, 1)).toMatchObject({ status: 409, error: expect.stringMatching(/open water/) });
    const island = atlasView(seed, cleared).find((n) => {
      if (n.state === "harbor" || n.ring < 2 || n.ring > FERRY.reach!) return false;
      const way = atlasWay(seed, cleared, n.id, []);
      return way?.way === "beyond" && !!way.by && way.by.kind !== "calm";
    });
    expect(island, "an island in reach whose way crosses open water").toBeDefined();
    expect(await byFerry("ann", island!.id, 1)).toMatchObject({ status: 409, error: expect.stringMatching(/open water/) });
    expect(gold("ann")).toBe(500);
    expect(zones()).toBe(0);
    // One player alone meets nothing on that water: the ferry is offered to a crew of two, and takes one of them.
    sql.prepare("INSERT INTO consumables (player_id, kind, qty) VALUES ('ann', ?, 1)").run(charterItem([]));
    expect(await scoutNode(db, CREW, island!.id, "", { by: "ann" })).toMatchObject({ node: island!.id, ferry: true });
    expect(await openNode(db, CREW, "ann", island!.id, 2, "", false, true, 2)).toMatchObject({ status: 409, error: expect.stringMatching(/open water/) });
    expect(await openNode(db, CREW, "ann", island!.id, 1, "", false, true, 1)).toMatchObject({ fresh: true });
    expect(gold("ann")).toBe(500 - FERRY.fare);
  });

  it("is free to join a map the crew is already fighting through, and charges nothing for it", async () => {
    setGold("ann", 100);
    const went = await openNode(db, CREW, "ann", beside.id, 1);
    if ("error" in went) throw new Error(went.error);
    wear("sloop", 0);
    setGold("bo", 100);
    expect(await byFerry("bo", beside.id, 1)).toEqual({ code: went.code, fresh: false });
    expect(gold("bo")).toBe(100);
  });
});
