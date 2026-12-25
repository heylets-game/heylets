// ZoneRoom against a real SQLite database with the game's migrations
// applied, driven with fake hibernatable sockets, as the Harbor's room tests
// are. Covered: a zone is made and walked into, a walk is saved before it
// is told, walking near an enemy group starts a fight with a turn clock,
// the room coming back from hibernation finds the same turn, the clock
// running out ends the turn, and dev actions are refused where they should be.
// Also what the room does for a client that shows its actions ahead of the
// answer: the number an action was sent with comes back to its sender alone,
// on the update or on the refusal, and a client that keeps the map's tiles is
// sent them once.

import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { hexDistance } from "@heylets/core";
import { ALERT_RANGE, ATLAS_HOME, EXPLORE_ROUND_MS, atlasNodeById, zoneOptions, type ZoneEvent, type ZoneState, type ZoneView } from "@heylets/world";
import { atlasSeed, chartFor, openNode } from "../src/server/atlas";
import { CAVE_IDLE_MS, createZoneRow, crewPlaces, openCave, teleportTo } from "../src/server/zones";
import { addHero, dbDown, failBatch, openDb } from "./d1";
import { FakeSocket as RoomSocket, fakeUpgrades } from "./rooms";

/** Says which socket the room is handed as the server's end of the next upgrade. */
const serveNext = fakeUpgrades();

const { ZoneRoom, ZONE_TURN_MS, zoneActionFrom } = await import("../src/server/zone-room");

type Update = { type: "update"; state: ZoneView; events: ZoneEvent[]; online: string[]; ack?: number } | { type: "error"; message: string; ack?: number };
class FakeSocket extends RoomSocket<Update> {
  /** The newest state this socket was sent. */
  get state(): ZoneView {
    const last = this.sent.filter((m): m is Extract<Update, { type: "update" }> => m.type === "update").at(-1);
    if (!last) throw new Error("nothing sent yet");
    return last.state;
  }
  get errors(): string[] {
    return this.sent.flatMap((m) => (m.type === "error" ? [m.message] : []));
  }
}

let sql: DatabaseSync;
let db: D1Database;
let sockets: FakeSocket[];
let storage: Map<string, unknown>;
let alarm: number | null;
let environment: string | undefined;
let background: Promise<unknown>[] = [];
/** Everything a room has left running behind it is done. */
const settled = () => Promise.all(background.splice(0));

/** A room as the runtime would hand it over: fresh in memory, with whatever sockets and storage outlived the last one. */
function room() {
  const ctx = {
    setWebSocketAutoResponse() {},
    // What the room does not wait on (the bestiary's write): kept, so a test can wait for it with `settled`.
    waitUntil: (work: Promise<unknown>) => void background.push(work),
    getWebSockets: (tag?: string) => sockets.filter((s) => s.closed === null && (!tag || (s.deserializeAttachment() as { playerId: string } | null)?.playerId === tag)),
    acceptWebSocket(ws: FakeSocket) {
      sockets.push(ws);
    },
    storage: {
      get: async (key: string) => storage.get(key),
      put: async (key: string, value: unknown) => void storage.set(key, value),
      setAlarm: async (at: number) => void (alarm = at),
      getAlarm: async () => alarm,
      deleteAlarm: async () => void (alarm = null),
    },
  };
  return new ZoneRoom(ctx as never, { DB: db, ENVIRONMENT: environment } as never);
}

async function connect(to: InstanceType<typeof ZoneRoom>, code: string, playerId: string, near?: string, lean = false): Promise<FakeSocket> {
  const ws = new FakeSocket();
  serveNext(ws);
  const res = await to.fetch({ headers: new Headers({ Upgrade: "websocket", "x-zone-code": code, "x-player-id": playerId, ...(near ? { "x-zone-near": near } : {}), ...(lean ? { "x-zone-lean": "1" } : {}) }) } as never);
  if (res.status !== 101) throw new Error(`refused: ${await res.text()}`);
  return ws;
}

const act = (to: InstanceType<typeof ZoneRoom>, ws: FakeSocket, action: Record<string, unknown>, n?: unknown) => to.webSocketMessage(ws as unknown as WebSocket, JSON.stringify({ type: "action", action, ...(n !== undefined ? { n } : {}) }));
const saved = (code: string) => JSON.parse((sql.prepare("SELECT state_json FROM zones WHERE code = ?").get(code) as { state_json: string }).state_json) as ZoneState;
const hero = (state: ZoneView | ZoneState, id: string) => state.units.find((u) => u.id === id)!;
const presence = (id: string) => sql.prepare("SELECT code, fighting FROM zone_presence WHERE player_id = ?").get(id) as { code: string; fighting: number } | undefined;

/** A small open map with one pair of wolves on it, and Ann connected. */
async function arrive() {
  const code = await createZoneRow(db, "ann", zoneOptions({ size: "small", biome: "meadow", groups: 1, kinds: ["wolf"], elevation: 0, obstacles: 0, clear: 3, party: 2 }), "room-test");
  const zone = room();
  const ann = await connect(zone, code, "ann");
  return { code, zone, ann };
}

/** Walk Ann toward the wolves until the fight starts. */
async function pickFight(zone: InstanceType<typeof ZoneRoom>, ann: FakeSocket) {
  const wolf = ann.state.units.find((u) => u.side === "enemy")!;
  // A click on the wolf's own hex is refused (nobody walks onto an enemy's): aim beside it, the nearest side first.
  const from = hero(ann.state, "ann").pos;
  const beside = ann.state.map.tiles.filter((t) => hexDistance(t, wolf.pos) === 1).sort((a, b) => hexDistance(a, from) - hexDistance(b, from));
  for (const t of beside) if (!ann.state.encounter) await act(zone, ann, { type: "move", unit: "ann", to: { q: t.q, r: t.r } });
  // And if none of those could be walked to in one go, a step at a time.
  for (let i = 0; i < 12 && !ann.state.encounter; i++) {
    const me = hero(ann.state, "ann");
    const step = ann.state.map.tiles.filter((t) => hexDistance(t, me.pos) === 1 && t.biome === "plains").sort((a, b) => hexDistance(a, wolf.pos) - hexDistance(b, wolf.pos))[0];
    await act(zone, ann, { type: "move", unit: "ann", to: { q: step.q, r: step.r } });
  }
  expect(ann.state.encounter).not.toBeNull();
}

beforeEach(() => {
  ({ sql, db } = openDb());
  const at = Date.now();
  for (const [id, name] of [["ann", "Ann"], ["bo", "Bo"]]) addHero(sql, { id, name, str: 9, int: 4, vit: 9, agi: 4, dex: 4, at });
  sockets = [];
  storage = new Map();
  alarm = null;
  environment = "dev";
});

describe("ZoneRoom", () => {
  it("lets a hero walk in, and saves each walk before it is told", async () => {
    const { code, zone, ann } = await arrive();
    expect(ann.state.you).toBe("ann");
    expect(hero(ann.state, "ann").pos).toEqual(ann.state.start);
    // The dice stay on the server.
    expect(ann.state).not.toHaveProperty("rng");
    expect(ann.state).not.toHaveProperty("seed");
    const to = ann.state.map.tiles.find((t) => hexDistance(t, ann.state.start) === 2 && t.biome === "plains")!;
    await act(zone, ann, { type: "move", unit: "ann", to: { q: to.q, r: to.r } });
    expect(hero(ann.state, "ann").pos).toEqual({ q: to.q, r: to.r });
    expect(hero(saved(code), "ann").pos).toEqual({ q: to.q, r: to.r });
    expect(alarm).toBeNull();
  });

  it("refuses someone with no hero, and replaces an older tab", async () => {
    const { code, zone, ann } = await arrive();
    serveNext(new FakeSocket());
    const res = await zone.fetch({ headers: new Headers({ Upgrade: "websocket", "x-zone-code": code, "x-player-id": "nobody" }) } as never);
    expect(res.status).toBe(409);
    await connect(zone, code, "ann");
    expect(ann.closed).toBe(4000);
  });

  it("shows a second player the first, and tells both when either moves", async () => {
    const { code, zone, ann } = await arrive();
    const bo = await connect(zone, code, "bo");
    expect(bo.state.units.filter((u) => u.side === "hero").map((u) => u.id).sort()).toEqual(["ann", "bo"]);
    expect(hero(bo.state, "bo").pos).not.toEqual(hero(bo.state, "ann").pos);
    const to = bo.state.map.tiles.find((t) => hexDistance(t, bo.state.start) === 3 && t.biome === "plains")!;
    await act(zone, bo, { type: "move", unit: "bo", to: { q: to.q, r: to.r } });
    expect(hero(ann.state, "bo").pos).toEqual({ q: to.q, r: to.r });
    // One player cannot move another's hero.
    await act(zone, bo, { type: "move", unit: "ann", to: { q: to.q, r: to.r } });
    expect(bo.errors.at(-1)).toMatch(/not yours/);
  });

  it("shows an emote to everyone on the map, in a fight too, without touching the map, and none from a hero who is down", async () => {
    const { code, zone, ann } = await arrive();
    const bo = await connect(zone, code, "bo");
    const emote = (ws: FakeSocket, value: unknown) => zone.webSocketMessage(ws as unknown as WebSocket, JSON.stringify({ type: "emote", emote: value }));
    const seen = (ws: FakeSocket) => (ws.sent as unknown as { type: string; id?: string; emote?: string }[]).filter((m) => m.type === "emoted");
    const before = JSON.stringify(saved(code));
    await emote(ann, "wave");
    expect(seen(bo)).toEqual([{ type: "emoted", id: "ann", emote: "wave" }]);
    expect(seen(ann)).toHaveLength(1);
    // Only for show: the map's state is not touched.
    expect(JSON.stringify(saved(code))).toBe(before);
    await emote(bo, "moonwalk");
    expect(seen(ann)).toHaveLength(1);
    await pickFight(zone, ann);
    vi.useFakeTimers({ now: Date.now() + 5000 });
    try {
      // In a fight it is relayed too, and it neither spends the turn nor changes what is saved.
      const turn = JSON.stringify(saved(code).encounter);
      await emote(ann, "dance");
      expect(seen(bo).at(-1)).toEqual({ type: "emoted", id: "ann", emote: "dance" });
      expect(JSON.stringify(saved(code).encounter)).toBe(turn);
      // A hero who is down cannot.
      (zone as unknown as { zone: ZoneState }).zone.units.find((u) => u.id === "ann")!.down = true;
      vi.advanceTimersByTime(5000);
      await emote(ann, "cheer");
      expect(seen(bo)).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("passes chat to everyone on the map, in a fight too and from a hero who is down, without touching the map", async () => {
    const { code, zone, ann } = await arrive();
    const bo = await connect(zone, code, "bo");
    const say = (ws: FakeSocket, text: unknown) => zone.webSocketMessage(ws as unknown as WebSocket, JSON.stringify({ type: "say", text }));
    const heard = (ws: FakeSocket) => (ws.sent as unknown as { type: string; id?: string; name?: string; text?: string }[]).filter((m) => m.type === "said");
    const name = hero(ann.state, "ann").name;
    const before = JSON.stringify(saved(code));
    await say(ann, "  hello   there ");
    expect(heard(bo)).toEqual([{ type: "said", id: "ann", name, text: "hello there" }]);
    expect(heard(ann)).toHaveLength(1);
    expect(JSON.stringify(saved(code))).toBe(before);
    // Nothing is said for an empty line, and a long one is cut.
    await say(bo, "   ");
    await say(bo, 42);
    expect(heard(ann)).toHaveLength(1);
    await say(bo, "x".repeat(500));
    expect(heard(ann).at(-1)!.text).toHaveLength(200);
    await pickFight(zone, ann);
    const turn = JSON.stringify(saved(code).encounter);
    await say(ann, "on me!");
    expect(heard(bo).at(-1)).toMatchObject({ id: "ann", text: "on me!" });
    expect(JSON.stringify(saved(code).encounter)).toBe(turn);
    (zone as unknown as { zone: ZoneState }).zone.units.find((u) => u.id === "ann")!.down = true;
    await say(ann, "help");
    expect(heard(bo).at(-1)).toMatchObject({ id: "ann", text: "help" });
  });

  it("starts a fight with a turn clock when a hero walks within sight of a group", async () => {
    const { code, zone, ann } = await arrive();
    await pickFight(zone, ann);
    const enc = ann.state.encounter!;
    expect(enc.order).toContain("ann");
    expect(Math.min(...ann.state.units.filter((u) => u.side === "enemy").map((u) => hexDistance(u.pos, hero(ann.state, "ann").pos)))).toBeLessThanOrEqual(ALERT_RANGE);
    // Enemy turns are played on the server: whenever the room is waiting, it is waiting on a hero.
    expect(enc.acting).toEqual(["ann"]);
    expect(enc.deadline).toBeGreaterThan(Date.now());
    expect(alarm).toBe(enc.deadline);
    expect((sql.prepare("SELECT status FROM zones WHERE code = ?").get(code) as { status: string }).status).toBe("fight");
  });

  it("finds the same turn again after hibernation, and ends it when the clock runs out", async () => {
    const { code, zone, ann } = await arrive();
    await pickFight(zone, ann);
    const before = ann.state.encounter!;
    // The object is evicted: a new one has only D1, its storage and the sockets.
    const woken = room();
    const again = await connect(woken, code, "ann");
    expect(again.state.encounter).toMatchObject({ turnNo: before.turnNo, acting: before.acting, round: before.round, deadline: before.deadline });
    expect(hero(again.state, "ann").pos).toEqual(hero(ann.state, "ann").pos);
    // Woken early, the alarm only re-arms itself.
    await woken.alarm();
    expect(again.state.encounter?.turnNo ?? -1).toBe(before.turnNo);
    // Once the deadline has passed, the turn ends and the fight moves on.
    const state = saved(code);
    state.encounter!.deadline = Date.now() - 1000;
    sql.prepare("UPDATE zones SET state_json = ? WHERE code = ?").run(JSON.stringify(state), code);
    // (A hero reconnecting to an empty zone restarts a lapsed clock; here the socket never went away.)
    const late = room();
    await late.alarm();
    const now = again.state.encounter;
    expect(now === null || now.turnNo > before.turnNo).toBe(true);
    if (now) expect(now.deadline! - Date.now()).toBeGreaterThan(ZONE_TURN_MS - 5000);
  });

  it("writes down who is on the zone and whether they are fighting, and rubs it out when they leave", async () => {
    const { code, zone, ann } = await arrive();
    expect(presence("ann")).toEqual({ code, fighting: 0 });
    await pickFight(zone, ann);
    expect(presence("ann")).toEqual({ code, fighting: 1 });
    // The crew's roster reads the same rows.
    sql.prepare("INSERT INTO crews (id, name, created_by, created_at) VALUES ('CREWAA', 'Crew', 'ann', 1)").run();
    for (const id of ["ann", "bo"]) sql.prepare("INSERT INTO crew_members (crew_id, player_id, joined_at) VALUES ('CREWAA', ?, 1)").run(id);
    expect(await crewPlaces(db, "CREWAA")).toEqual([
      { id: "ann", name: "Ann", classId: "paladin", level: 1, zone: { code, fighting: true } },
      { id: "bo", name: "Bo", classId: "paladin", level: 1, zone: null },
    ]);
    await act(zone, ann, { type: "dev", dev: { op: "end_fight" } });
    expect(presence("ann")).toEqual({ code, fighting: 0 });
    ann.close();
    await zone.webSocketClose(ann as unknown as WebSocket, 1000);
    expect(presence("ann")).toBeUndefined();
  });

  it("takes a hero whose player has left off the map, kept where they stood, and puts them back there when they come back", async () => {
    const { code, zone, ann } = await arrive();
    const stood = hero(ann.state, "ann").pos;
    expect(hero(saved(code), "ann").away).toBeUndefined();
    ann.close();
    await zone.webSocketClose(ann as unknown as WebSocket, 1000);
    expect(saved(code).units.some((u) => u.id === "ann")).toBe(false);
    expect(saved(code).parked?.find((u) => u.id === "ann")?.away).toBe(true);
    expect(presence("ann")).toBeUndefined();
    const again = await connect(zone, code, "ann");
    expect(hero(again.state, "ann").away).toBeUndefined();
    expect(hero(again.state, "ann").pos).toEqual(stood);
    expect(hero(saved(code), "ann").away).toBeUndefined();
    expect(saved(code).parked).toBeUndefined();
  });

  it("sends nobody to a crewmate from the middle of their own fight, or into someone else's", () => {
    const place = (id: string, zone: { code: string; fighting: boolean } | null) => ({ id, name: id.toUpperCase(), classId: "paladin", level: 1, zone });
    expect(teleportTo([place("ann", { code: "AAAA", fighting: false }), place("bo", { code: "BBBB", fighting: false })], "ann", "bo")).toEqual({ zone: "BBBB", name: "BO" });
    expect(teleportTo([place("ann", { code: "AAAA", fighting: true }), place("bo", { code: "BBBB", fighting: false })], "ann", "bo")).toMatchObject({ status: 409, error: expect.stringMatching(/flee it first/) });
    expect(teleportTo([place("ann", { code: "AAAA", fighting: true }), place("bo", null)], "ann", "bo")).toMatchObject({ status: 409 });
    expect(teleportTo([place("ann", null), place("bo", { code: "BBBB", fighting: true })], "ann", "bo")).toMatchObject({ status: 409, error: expect.stringMatching(/BO is in a fight/) });
    expect(teleportTo([place("ann", null)], "ann", "ann")).toMatchObject({ status: 400 });
  });

  it("puts someone who teleports to a crewmate beside them, unless that crewmate is in a fight", async () => {
    const { code, zone, ann } = await arrive();
    const far = ann.state.map.tiles.find((t) => hexDistance(t, ann.state.start) === 3 && t.biome === "plains")!;
    await act(zone, ann, { type: "move", unit: "ann", to: { q: far.q, r: far.r } });
    const bo = await connect(zone, code, "bo", "ann");
    expect(hexDistance(hero(bo.state, "bo").pos, hero(bo.state, "ann").pos)).toBe(1);
    // In a fight, a newcomer arrives at the map's start instead.
    addHero(sql, { id: "cy", name: "Cy", str: 9, int: 4, vit: 9, agi: 4, dex: 4, at: 1 });
    await act(zone, ann, { type: "dev", dev: { op: "ai", off: true } });
    await act(zone, ann, { type: "dev", dev: { op: "start_fight" } });
    expect(ann.state.encounter?.order).toContain("ann");
    const cy = await connect(zone, code, "cy", "ann");
    expect(hexDistance(hero(cy.state, "cy").pos, cy.state.start)).toBeLessThanOrEqual(1);
  });

  it("reads a hero on the map again when the server says their sheet changed, and nobody who is not on it", async () => {
    const { zone, ann } = await arrive();
    const was = hero(ann.state, "ann").level;
    sql.prepare("UPDATE characters SET level = level + 5 WHERE player_id = 'ann'").run();
    const res = await zone.fetch(new Request("https://zone/sheet?hero=ann&hero=bo"));
    expect(res.status).toBe(204);
    expect(hero(ann.state, "ann").level).toBe(was + 5);
    expect(ann.state.units.some((u) => u.id === "bo")).toBe(false);
  });

  it("reads a hero again when their gear changes, but leaves them as they were in a fight", async () => {
    const { zone, ann } = await arrive();
    const sheet = () => zone.webSocketMessage(ann as unknown as WebSocket, JSON.stringify({ type: "sheet" }));
    const was = hero(ann.state, "ann").maxHp;
    sql.prepare("UPDATE characters SET vit = vit + 6 WHERE player_id = 'ann'").run();
    await sheet();
    const grown = hero(ann.state, "ann").maxHp;
    expect(grown).toBeGreaterThan(was);

    await pickFight(zone, ann);
    sql.prepare("UPDATE characters SET vit = vit + 6 WHERE player_id = 'ann'").run();
    await sheet();
    expect(hero(ann.state, "ann").maxHp).toBe(grown);
  });

  it("carries what the hero's pack holds, and takes each one used out of the pack", async () => {
    const stock = (qty: number) => sql.prepare("INSERT INTO consumables (player_id, kind, qty) VALUES ('ann', 'healing', ?) ON CONFLICT(player_id, kind) DO UPDATE SET qty = excluded.qty").run(qty);
    const inPack = () => (sql.prepare("SELECT qty FROM consumables WHERE player_id = 'ann' AND kind = 'healing'").get() as { qty: number }).qty;
    stock(3);
    const { code, zone, ann } = await arrive();
    expect(hero(ann.state, "ann").items).toEqual({ healing: 3 });

    await act(zone, ann, { type: "drink", unit: "ann", item: "healing" });
    expect(ann.errors).toEqual([]);
    expect(hero(ann.state, "ann").items.healing).toBe(2);
    expect(inPack()).toBe(2);
    expect(hero(saved(code), "ann").items.healing).toBe(2);

    // The pack changed elsewhere: the next one used is counted from what is really there.
    stock(1);
    await act(zone, ann, { type: "throw", unit: "ann", item: "healing", at: hero(ann.state, "ann").pos });
    expect(inPack()).toBe(0);
    expect(hero(ann.state, "ann").items.healing ?? 0).toBe(0);

    // None left: refused, and nothing goes below nothing.
    await act(zone, ann, { type: "drink", unit: "ann", item: "healing" });
    expect(ann.errors.length).toBe(1);
    expect(inPack()).toBe(0);

    // The dev restock fills the pack itself, so it is still there on the next map.
    await act(zone, ann, { type: "dev", dev: { op: "heal" } });
    expect(inPack()).toBe(2);
    expect(hero(ann.state, "ann").items).toEqual({ healing: 2, poison: 2, fire: 1, oil: 1, water: 1, torch: 2 });
  });

  it("writes the enemies a hero is in a fight with into their bestiary", async () => {
    const { zone, ann } = await arrive();
    expect(sql.prepare("SELECT COUNT(*) AS n FROM bestiary").get()).toEqual({ n: 0 });
    await pickFight(zone, ann);
    await settled();
    const wolves = ann.state.encounter!.order.filter((id) => hero(ann.state, id).side === "enemy").length;
    expect(sql.prepare("SELECT player_id, kind, faced, kills FROM bestiary").all()).toEqual([{ player_id: "ann", kind: "wolf", faced: wolves, kills: 0 }]);
  });

  it("keeps each fight that ends for the combat metrics, tagged with the commit, and never sends its tally to a player", async () => {
    const { code, zone, ann } = await arrive();
    await pickFight(zone, ann);
    expect(saved(code).tally).toBeDefined();
    expect(ann.state).not.toHaveProperty("tally");
    await act(zone, ann, { type: "dev", dev: { op: "end_fight" } });
    await settled();
    const rows = sql.prepare("SELECT zone_code, outcome, heroes, enemies, environment, commit_sha, record FROM combat_fights").all() as { zone_code: string; outcome: string; heroes: number; enemies: number; environment: string; commit_sha: string; record: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ zone_code: code, outcome: "victory", heroes: 1, environment: "dev" });
    expect(rows[0].enemies).toBeGreaterThan(0);
    expect(rows[0].commit_sha).toMatch(/^([0-9a-f]{40}|nogit)$/);
    expect((JSON.parse(rows[0].record) as { units: { id: string }[] }).units.map((u) => u.id)).toContain("ann");
    expect(saved(code).tally).toBeUndefined();
  });

  it("pays a won fight's XP and materials to the hero, and marks a map with no enemy left as cleared", async () => {
    const { code, zone, ann } = await arrive();
    const xpBefore = (sql.prepare("SELECT xp, level FROM characters WHERE player_id = 'ann'").get() as { xp: number; level: number });
    await pickFight(zone, ann);
    await act(zone, ann, { type: "dev", dev: { op: "end_fight" } });
    const spoils = ann.sent.flatMap((m) => (m.type === "update" ? m.events : [])).find((e) => e.t === "spoils");
    expect(spoils).toMatchObject({ t: "spoils", id: "ann" });
    const paid = spoils as Extract<ZoneEvent, { t: "spoils" }>;
    expect(paid.xp).toBeGreaterThan(0);
    const after = sql.prepare("SELECT xp, level FROM characters WHERE player_id = 'ann'").get() as { xp: number; level: number };
    expect(after.level > xpBefore.level || after.xp === xpBefore.xp + paid.xp).toBe(true);
    // Wolves leave fur and bone, and they are in the hut's materials.
    const held = Object.fromEntries((sql.prepare("SELECT kind, qty FROM resources WHERE player_id = 'ann'").all() as { kind: string; qty: number }[]).map((r) => [r.kind, r.qty]));
    expect(held).toEqual(paid.resources);
    expect((sql.prepare("SELECT status FROM zones WHERE code = ?").get(code) as { status: string }).status).toBe("cleared");
  });

  it("leaves a delve's chest open to be taken from, pays what is taken into the character, and calls the delve cleared only once its foes are gone and its chests open", async () => {
    const code = await createZoneRow(db, "ann", zoneOptions({ biome: "caves", delve: true, party: 1 }), "room-delve", { kind: "caves", crewId: "crew1" });
    let zone = room();
    await connect(zone, code, "ann");
    // Nobody left below but Ann, standing beside the first chest.
    const state = saved(code);
    const chests = state.map.pois.filter((p) => p.kind === "cache");
    expect(chests.length).toBeGreaterThan(1);
    const besideOf = (c: { pos: { q: number; r: number } }) => state.map.tiles.find((t) => t.biome === "cave" && hexDistance(t, c.pos) === 1)!;
    state.units = state.units.filter((u) => u.side === "hero");
    const b = besideOf(chests[0]);
    hero(state, "ann").pos = { q: b.q, r: b.r };
    sql.prepare("UPDATE zones SET state_json = ? WHERE code = ?").run(JSON.stringify(state), code);
    zone = room();
    const ann = await connect(zone, code, "ann");
    const goldBefore = (sql.prepare("SELECT gold FROM characters WHERE player_id = 'ann'").get() as { gold: number }).gold;
    await act(zone, ann, { type: "open", unit: "ann", poi: chests[0].id });
    expect(ann.errors).toEqual([]);
    const told = () => ann.sent.flatMap((m) => (m.type === "update" ? m.events : []));
    // Opening it pays its XP and nothing else: what is inside is there to be looked at, for whoever takes it first.
    const spoils = told().find((e) => e.t === "spoils") as Extract<ZoneEvent, { t: "spoils" }>;
    expect(spoils.xp).toBeGreaterThan(0);
    expect(spoils.gold).toBeUndefined();
    expect(told().some((e) => e.t === "looked" && e.id === "ann" && e.spot === chests[0].id)).toBe(true);
    expect((sql.prepare("SELECT gold FROM characters WHERE player_id = 'ann'").get() as { gold: number }).gold).toBe(goldBefore);
    const inside = saved(code).loot!.find((s) => s.id === chests[0].id)!.shared!;
    expect(inside.some((item) => item.t === "gold" && item.n > 0)).toBe(true);
    // Taking it all pays it into the character: the gold in the purse, a potion in the pack, a piece of gear in the bag.
    await act(zone, ann, { type: "take", unit: "ann", spot: chests[0].id });
    expect(ann.errors).toEqual([]);
    const took = told().find((e) => e.t === "took") as Extract<ZoneEvent, { t: "took" }>;
    expect(took.items).toEqual(inside);
    const gold = inside.reduce((n, item) => n + (item.t === "gold" ? item.n : 0), 0);
    expect((sql.prepare("SELECT gold FROM characters WHERE player_id = 'ann'").get() as { gold: number }).gold).toBe(goldBefore + gold);
    const potions = inside.reduce((n, item) => n + (item.t === "use" && item.kind === "healing" ? item.n : 0), 0);
    if (potions) expect((sql.prepare("SELECT qty FROM consumables WHERE player_id = 'ann' AND kind = 'healing'").get() as { qty: number }).qty).toBeGreaterThanOrEqual(potions);
    for (const item of inside) if (item.t === "gear") expect(sql.prepare("SELECT name FROM inventory WHERE player_id = 'ann'").all().map((r) => (r as { name: string }).name)).toContain(item.item.name);
    expect(saved(code).loot!.find((s) => s.id === chests[0].id)!.shared).toEqual([]);
    // No foes left, but chests still shut: not cleared, and the crew's cave is still there to go back to.
    const status = () => (sql.prepare("SELECT status FROM zones WHERE code = ?").get(code) as { status: string }).status;
    expect(status()).toBe("open");
    expect(await openCave(db, "crew1")).toBe(code);
    // Every chest opened: cleared.
    for (const c of chests.slice(1)) {
      const now = saved(code);
      const at = besideOf(c);
      hero(now, "ann").pos = { q: at.q, r: at.r };
      sql.prepare("UPDATE zones SET state_json = ? WHERE code = ?").run(JSON.stringify(now), code);
      zone = room();
      const again = await connect(zone, code, "ann");
      await act(zone, again, { type: "open", unit: "ann", poi: c.id });
      expect(again.errors).toEqual([]);
    }
    expect(status()).toBe("cleared");
    expect(await openCave(db, "crew1")).toBeNull();
  });

  it("gives what is in a chest to whoever takes it first: two players are sent the same things, and each thing reaches exactly one of their packs", async () => {
    const code = await createZoneRow(db, "ann", zoneOptions({ biome: "caves", delve: true, party: 2 }), "room-shared", { kind: "caves", crewId: "crew1" });
    let zone = room();
    await connect(zone, code, "ann");
    await connect(zone, code, "bo");
    // Nobody left below but the two of them, both beside the hoard (gold, and a piece of gear for certain).
    const state = saved(code);
    const chest = state.map.pois.find((p) => p.kind === "cache" && p.loot === "hoard")!;
    expect(chest).toBeDefined();
    state.units = state.units.filter((u) => u.side === "hero");
    const beside = state.map.tiles.filter((t) => t.biome === "cave" && hexDistance(t, chest.pos) === 1);
    hero(state, "ann").pos = { q: beside[0].q, r: beside[0].r };
    hero(state, "bo").pos = { q: (beside[1] ?? beside[0]).q, r: (beside[1] ?? beside[0]).r };
    sql.prepare("UPDATE zones SET state_json = ? WHERE code = ?").run(JSON.stringify(state), code);
    zone = room();
    const ann = await connect(zone, code, "ann");
    const bo = await connect(zone, code, "bo");
    const purse = (id: string) => (sql.prepare("SELECT gold FROM characters WHERE player_id = ?").get(id) as { gold: number }).gold;
    const bag = (id: string) => sql.prepare("SELECT name FROM inventory WHERE player_id = ?").all(id).map((r) => (r as { name: string }).name);
    const mats = (id: string) => Object.fromEntries((sql.prepare("SELECT kind, qty FROM resources WHERE player_id = ?").all(id) as { kind: string; qty: number }[]).map((r) => [r.kind, r.qty]));
    const before = Object.fromEntries(["ann", "bo"].map((id) => [id, { gold: purse(id), bag: bag(id), mats: mats(id) }]));
    await act(zone, ann, { type: "open", unit: "ann", poi: chest.id });
    expect(ann.errors).toEqual([]);
    // One lot of things in it, and both are sent it: Bo too, who has not so much as looked.
    const inside = saved(code).loot!.find((s) => s.id === chest.id)!.shared!;
    const seen = (ws: FakeSocket) => ws.state.loot!.find((s) => s.id === chest.id)!.shared;
    expect(seen(ann)).toEqual(inside);
    expect(seen(bo)).toEqual(inside);
    const gear = inside.find((item) => item.t === "gear") as Extract<(typeof inside)[number], { t: "gear" }>;
    const gold = inside.find((item) => item.t === "gold") as Extract<(typeof inside)[number], { t: "gold" }>;
    expect(gear && gold).toBeTruthy();
    // Bo is quicker to the gear: it goes from what both are sent, and both are told who has it.
    await act(zone, bo, { type: "take", unit: "bo", spot: chest.id, uid: gear.uid });
    expect(bo.errors).toEqual([]);
    for (const ws of [ann, bo]) {
      expect(seen(ws)).toEqual(inside.filter((item) => item.uid !== gear.uid));
      expect(ws.sent.flatMap((m) => (m.type === "update" ? m.events : []))).toContainEqual({ t: "took", id: "bo", spot: chest.id, items: [gear] });
    }
    // Ann's click on it lands a moment later: she is told so, and is given nothing.
    await act(zone, ann, { type: "take", unit: "ann", spot: chest.id, uid: gear.uid });
    expect(ann.errors).toEqual(["Someone else took that."]);
    expect(purse("ann")).toBe(before.ann.gold);
    expect(bag("ann")).toEqual(before.ann.bag);
    // Both sweep up the rest at the same moment: one of them has it, and the other is told there is nothing left.
    await Promise.all([act(zone, ann, { type: "take", unit: "ann", spot: chest.id }), act(zone, bo, { type: "take", unit: "bo", spot: chest.id })]);
    expect([...ann.errors.slice(1), ...bo.errors]).toEqual(["There is nothing left in it."]);
    expect(saved(code).loot!.find((s) => s.id === chest.id)!.shared).toEqual([]);
    // What was in it is in their packs exactly once between them: the gold in one purse, the gear in Bo's bag alone, each material once.
    const gained = ["ann", "bo"].map((id) => purse(id) - before[id].gold);
    expect(gained[0] + gained[1]).toBe(gold.n);
    expect(gained.filter((n) => n > 0)).toHaveLength(1);
    expect(bag("bo")).toHaveLength(before.bo.bag.length + 1);
    expect(bag("bo")).toContain(gear.item.name);
    expect(bag("ann")).toEqual(before.ann.bag);
    const materials = inside.filter((item) => item.t === "res") as Extract<(typeof inside)[number], { t: "res" }>[];
    expect(materials.length).toBeGreaterThan(0);
    for (const item of materials) {
      const more = ["ann", "bo"].map((id) => (mats(id)[item.kind] ?? 0) - (before[id].mats[item.kind] ?? 0));
      expect(more[0] + more[1], item.kind).toBe(item.n);
      expect(more.filter((n) => n > 0), item.kind).toHaveLength(1);
    }
  });

  it("finds a crew's cave still being fought through, and not a cleared, stale or other crew's one", async () => {
    const options = zoneOptions({ size: "small", biome: "caves", groups: 1 });
    expect(await openCave(db, "crew1")).toBeNull();
    const cave = await createZoneRow(db, "ann", options, "c1", { kind: "caves", crewId: "crew1" });
    await createZoneRow(db, "ann", options, "d1", { kind: "dev", crewId: "crew1" });
    expect(await openCave(db, "crew1")).toBe(cave);
    expect(await openCave(db, "crew2")).toBeNull();
    sql.prepare("UPDATE zones SET status = 'cleared' WHERE code = ?").run(cave);
    expect(await openCave(db, "crew1")).toBeNull();
    const stale = await createZoneRow(db, "ann", options, "c2", { kind: "caves", crewId: "crew1" });
    sql.prepare("UPDATE zones SET updated_at = ? WHERE code = ?").run(Date.now() - CAVE_IDLE_MS - 1000, stale);
    expect(await openCave(db, "crew1")).toBeNull();
  });

  it("lets time out of a fight pass with whatever is done next, and tells it", async () => {
    const clock = vi.spyOn(Date, "now");
    try {
      const T0 = 2_000_000_000_000;
      clock.mockReturnValue(T0);
      const { code, zone, ann } = await arrive();
      const at = ann.state.map.tiles.find((t) => hexDistance(t, ann.state.start) === 2 && t.biome === "plains")!;
      await act(zone, ann, { type: "dev", dev: { op: "paint", kind: "oil", hexes: [{ q: at.q, r: at.r }] } });
      const rounds = saved(code).surfaces[`${at.q},${at.r}`].rounds;
      // Three rounds of exploring later, the next thing done counts them.
      clock.mockReturnValue(T0 + 3 * EXPLORE_ROUND_MS + 500);
      const before = ann.sent.length;
      const step = ann.state.map.tiles.find((t) => hexDistance(t, ann.state.start) === 1 && t.biome === "plains")!;
      await act(zone, ann, { type: "move", unit: "ann", to: { q: step.q, r: step.r } });
      expect(saved(code).surfaces[`${at.q},${at.r}`].rounds).toBe(rounds - 3);
      expect(saved(code).clock!.at).toBe(T0 + 3 * EXPLORE_ROUND_MS);
      expect(ann.sent.length).toBeGreaterThan(before);
    } finally {
      clock.mockRestore();
    }
  });

  it("puts a torch picked up with one already in hand into the pack, for good", async () => {
    const { code, zone, ann } = await arrive();
    const state = saved(code);
    const me = hero(state, "ann");
    me.torch = 5;
    const beside = state.map.tiles.find((t) => hexDistance(t, me.pos) === 1 && t.biome === "plains")!;
    state.lights = { [`${beside.q},${beside.r}`]: { rounds: 3, by: null } };
    sql.prepare("UPDATE zones SET state_json = ? WHERE code = ?").run(JSON.stringify(state), code);
    const again = room();
    const sock = await connect(again, code, "ann");
    const inPack = () => (sql.prepare("SELECT qty FROM consumables WHERE player_id = 'ann' AND kind = 'torch'").get() as { qty: number } | undefined)?.qty ?? 0;
    const had = inPack();
    await act(again, sock, { type: "pickup", unit: "ann", at: { q: beside.q, r: beside.r } });
    expect(sock.errors).toEqual([]);
    expect(inPack()).toBe(had + 1);
    expect(hero(saved(code), "ann").torch).toBe(5);
    expect(zone).toBeDefined();
    expect(ann).toBeDefined();
  });

  it("puts a held torch back in the pack when its hero takes up a weapon for both hands, there or while away, and gives nothing twice", async () => {
    sql.prepare("INSERT INTO consumables (player_id, kind, qty) VALUES ('ann', 'torch', 2), ('ann', 'healing', 3)").run();
    const kept = () => Object.fromEntries((sql.prepare("SELECT kind, qty FROM consumables WHERE player_id = 'ann'").all() as { kind: string; qty: number }[]).map((r) => [r.kind, r.qty]));
    const wield = (ref: string) => {
      sql.prepare("DELETE FROM inventory WHERE player_id = 'ann' AND slot = 'main_hand'").run();
      sql.prepare("INSERT INTO inventory (player_id, kind, ref, name, rarity, slot, equipped, created_at) VALUES ('ann', 'weapon', ?, 'Arms', 'common', 'main_hand', 1, 1)").run(ref);
    };
    wield("mace");
    const { code, zone, ann } = await arrive();
    const sheet = (ws: FakeSocket) => zone.webSocketMessage(ws as unknown as WebSocket, JSON.stringify({ type: "sheet" }));
    expect(kept()).toEqual({ torch: 2, healing: 3 });

    await act(zone, ann, { type: "light", unit: "ann" });
    expect(ann.errors).toEqual([]);
    expect(kept().torch).toBe(1);
    wield("staff");
    await sheet(ann);
    expect(hero(saved(code), "ann").torch).toBeUndefined();
    expect(kept()).toEqual({ torch: 2, healing: 3 });
    // Read again, it is still the one torch.
    await sheet(ann);
    expect(hero(ann.state, "ann").items.torch).toBe(2);
    expect(kept()).toEqual({ torch: 2, healing: 3 });

    // The weapon changed while they were away: as they walk back on.
    wield("mace");
    await sheet(ann);
    await act(zone, ann, { type: "light", unit: "ann" });
    expect(kept().torch).toBe(1);
    wield("staff");
    const back = await connect(zone, code, "ann");
    expect(hero(back.state, "ann").torch).toBeUndefined();
    expect(kept()).toEqual({ torch: 2, healing: 3 });
  });

  it("gives a cave saved without a mouth one as it is loaded, so it can be left", async () => {
    const code = await createZoneRow(db, "ann", zoneOptions({ biome: "caves", size: "small", groups: 1 }), "old-cave", { kind: "caves", crewId: "crew1" });
    await connect(room(), code, "ann");
    const state = saved(code);
    state.map.pois = [];
    sql.prepare("UPDATE zones SET state_json = ? WHERE code = ?").run(JSON.stringify(state), code);
    const ann = await connect(room(), code, "ann");
    expect(ann.state.map.pois.filter((p) => p.kind === "landing").map((p) => p.pos)).toEqual([ann.state.start]);
    expect(saved(code).map.pois.some((p) => p.kind === "landing")).toBe(true);
  });

  it("tells a player on the map, and only that player, that their trades changed", async () => {
    const { code, zone, ann } = await arrive();
    const bo = await connect(zone, code, "bo");
    const before = [ann.sent.length, bo.sent.length];
    const res = await zone.fetch({ url: "https://zone/trades?to=bo", headers: new Headers() } as never);
    expect(res.status).toBe(200);
    expect(bo.sent.slice(before[1])).toEqual([{ type: "trades" }]);
    expect(ann.sent.length).toBe(before[0]);
  });

  describe("when a step cannot be saved", () => {
    const failNextSave = (wrote = false) => failBatch(db, { with: "UPDATE zones SET state_json", wrote });
    const xp = () => (sql.prepare("SELECT xp FROM characters WHERE player_id = 'ann'").get() as { xp: number }).xp;
    const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {});

    it("pays nothing, says so, stays in the fight, and pays once when it is won again", async () => {
      const logged = quiet();
      const { code, zone, ann } = await arrive();
      await pickFight(zone, ann);
      failNextSave();
      await act(zone, ann, { type: "dev", dev: { op: "end_fight" } }, 7);
      expect(ann.sent.at(-1)).toMatchObject({ type: "error", ack: 7, message: expect.stringMatching(/could not be saved/) });
      expect(xp()).toBe(0);
      expect(ann.state.encounter).not.toBeNull();
      expect(saved(code).encounter).not.toBeNull();
      await act(zone, ann, { type: "dev", dev: { op: "end_fight" } });
      const once = xp();
      expect(once).toBeGreaterThan(0);
      expect(ann.state.encounter).toBeNull();
      // And a room woken afresh has nothing more to pay.
      const again = room();
      const back = await connect(again, code, "ann");
      await act(again, back, { type: "dev", dev: { op: "end_fight" } });
      expect(xp()).toBe(once);
      logged.mockRestore();
    });

    it("pays once when the write went in after all: the room goes on from what was written", async () => {
      const logged = quiet();
      const { zone, ann } = await arrive();
      await pickFight(zone, ann);
      failNextSave(true);
      await act(zone, ann, { type: "dev", dev: { op: "end_fight" } });
      const once = xp();
      // It is told as any win is: nothing was lost.
      expect(ann.sent.at(-1)?.type).toBe("update");
      expect(ann.sent.some((m) => m.type === "update" && m.events.some((e) => e.t === "spoils"))).toBe(true);
      expect(once).toBeGreaterThan(0);
      expect(ann.state.encounter).toBeNull();
      await act(zone, ann, { type: "dev", dev: { op: "end_fight" } });
      expect(xp()).toBe(once);
      logged.mockRestore();
    });

    it("marks a hero away a moment later when their leaving was lost", async () => {
      const logged = quiet();
      const { code, zone, ann } = await arrive();
      const bo = await connect(zone, code, "bo");
      bo.close();
      failNextSave();
      await zone.webSocketClose(bo as unknown as WebSocket, 1000);
      expect(hero(ann.state, "bo")).toBeDefined();
      expect(alarm).toBeLessThanOrEqual(Date.now() + 5_000);
      await zone.alarm();
      expect(saved(code).parked?.map((u) => u.id)).toEqual(["bo"]);
      logged.mockRestore();
    });

    it("does not forget a lost leaving because someone else does something first", async () => {
      const logged = quiet();
      const { code, zone, ann } = await arrive();
      const bo = await connect(zone, code, "bo");
      bo.close();
      failNextSave();
      await zone.webSocketClose(bo as unknown as WebSocket, 1000);
      const at = hero(ann.state, "ann").pos;
      const to = ann.state.map.tiles.find((t) => hexDistance(t, at) === 1 && t.biome === "plains" && !ann.state.units.some((u) => u.pos.q === t.q && u.pos.r === t.r))!;
      await act(zone, ann, { type: "move", unit: "ann", to: { q: to.q, r: to.r } });
      expect(alarm).toBeLessThanOrEqual(Date.now() + 5_000);
      await pickFight(zone, ann);
      expect(alarm).toBeLessThanOrEqual(Date.now() + 5_000);
      logged.mockRestore();
    });

    it("marks a hero away once the database is back, however long it is gone", async () => {
      const logged = quiet();
      const { code, zone } = await arrive();
      const bo = await connect(zone, code, "bo");
      bo.close();
      const back = dbDown(db);
      await zone.webSocketClose(bo as unknown as WebSocket, 1000).catch(() => {});
      for (let i = 0; i < 3; i++) {
        alarm = null;
        await zone.alarm().catch(() => {});
        expect(alarm).toBeLessThanOrEqual(Date.now() + 5_000);
      }
      back();
      await zone.alarm();
      expect(saved(code).parked?.map((u) => u.id)).toEqual(["bo"]);
      logged.mockRestore();
    });

    it("tries the clock again when it was the clock's own step that was lost", async () => {
      const logged = quiet();
      const { zone, ann } = await arrive();
      await pickFight(zone, ann);
      const turn = ann.state.encounter!.turnNo;
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        vi.setSystemTime(ann.state.encounter!.deadline! + 1);
        // The runtime clears an alarm as it goes off.
        alarm = null;
        failNextSave();
        await zone.alarm();
        expect(ann.state.encounter!.turnNo).toBe(turn);
        expect(alarm).toBeGreaterThan(Date.now());
        vi.setSystemTime(alarm!);
        alarm = null;
        await zone.alarm();
        expect(ann.state.encounter?.deadline ?? Infinity).toBeGreaterThan(Date.now());
      } finally {
        vi.useRealTimers();
      }
      logged.mockRestore();
    });
  });

  it("marks a landfall cleared on the crew's chart when its map is, once, and opens the ones beyond it", async () => {
    const at = Date.now();
    sql.prepare("INSERT INTO crews (id, name, created_by, created_at) VALUES ('CREWAA', 'Crew', 'ann', ?)").run(at);
    sql.prepare("INSERT INTO crew_members (crew_id, player_id, joined_at) VALUES ('CREWAA', 'ann', ?)").run(at);
    const node = atlasNodeById(atlasSeed("CREWAA"), ATLAS_HOME)!.links[0];
    const went = await openNode(db, "CREWAA", "ann", node, 1);
    if ("error" in went) throw new Error(went.error);
    const status = () => (sql.prepare("SELECT status FROM atlas_nodes WHERE crew_id = 'CREWAA' AND node = ?").get(node) as { status: string }).status;
    const zone = room();
    const ann = await connect(zone, went.code, "ann");
    expect(ann.state.options).toMatchObject({ rings: 1, name: atlasNodeById(atlasSeed("CREWAA"), node)!.name });
    expect(status()).toBe("open");

    // Every band on it beaten, one fight at a time.
    for (let i = 0; i < 8 && ann.state.units.some((u) => u.side === "enemy"); i++) {
      await act(zone, ann, { type: "dev", dev: { op: "start_fight" } });
      await act(zone, ann, { type: "dev", dev: { op: "end_fight" } });
    }
    expect(ann.state.units.some((u) => u.side === "enemy")).toBe(false);
    expect(status()).toBe("cleared");
    expect(ann.state.bounty).toBe(true);
    expect(ann.sent.some((m) => m.type === "update" && m.events.some((e) => e.t === "bounty"))).toBe(true);
    const chart = await chartFor(db, "CREWAA");
    expect(chart.nodes.find((n) => n.id === node)!.state).toBe("cleared");
    expect(chart.nodes.filter((n) => n.state === "open").length).toBeGreaterThanOrEqual(5);

    // A room woken afresh on the same map knows it has been told.
    const clearedAt = () => (sql.prepare("SELECT cleared_at FROM atlas_nodes WHERE crew_id = 'CREWAA' AND node = ?").get(node) as { cleared_at: number }).cleared_at;
    const was = clearedAt();
    const again = room();
    const back = await connect(again, went.code, "ann");
    await act(again, back, { type: "dev", dev: { op: "heal" } });
    expect(clearedAt()).toBe(was);
  });

  it("takes dev actions on a development deployment only", async () => {
    const { zone, ann } = await arrive();
    const at = ann.state.map.tiles.find((t) => hexDistance(t, ann.state.start) === 1 && t.biome === "plains")!;
    await act(zone, ann, { type: "dev", dev: { op: "paint", kind: "fire", hexes: [{ q: at.q, r: at.r }] } });
    expect(Object.values(ann.state.surfaces).map((s) => s.kind)).toEqual(["fire"]);
    expect(zoneActionFrom({ type: "dev", dev: { op: "heal" } }, "ann", false)).toBeNull();
    expect(zoneActionFrom({ type: "dev", dev: { op: "heal" } }, "ann", true)).toEqual({ type: "dev", by: "ann", dev: { op: "heal" } });
    expect(zoneActionFrom({ type: "dev", dev: { op: "undying", on: true } }, "ann", true)).toEqual({ type: "dev", by: "ann", dev: { op: "undying", on: true } });
    expect(zoneActionFrom({ type: "dev", dev: { op: "timer", off: true } }, "ann", true)).toEqual({ type: "dev", by: "ann", dev: { op: "timer", off: true } });
    expect(zoneActionFrom({ type: "dev", dev: { op: "clear_enemies" } }, "ann", true)).toEqual({ type: "dev", by: "ann", dev: { op: "clear_enemies" } });
    expect(zoneActionFrom({ type: "dev", dev: { op: "clear_enemies" } }, "ann", false)).toBeNull();
    expect(zoneActionFrom({ type: "dev", dev: { op: "sandbox", on: 1 } }, "ann", true)).toEqual({ type: "dev", by: "ann", dev: { op: "sandbox", on: true } });
    expect(zoneActionFrom({ type: "dev", dev: { op: "next_turn", round: true } }, "ann", true)).toEqual({ type: "dev", by: "ann", dev: { op: "next_turn", round: true } });
    expect(zoneActionFrom({ type: "dev", dev: { op: "set_turn", unit: "e1" } }, "ann", true)).toEqual({ type: "dev", by: "ann", dev: { op: "set_turn", unit: "e1" } });
    expect(zoneActionFrom({ type: "dev", dev: { op: "set_tier", unit: "e1", tier: 7 } }, "ann", true)).toEqual({ type: "dev", by: "ann", dev: { op: "set_tier", unit: "e1", tier: 7 } });
    expect(zoneActionFrom({ type: "dev", dev: { op: "hero_levels", level: 9 } }, "ann", true)).toEqual({ type: "dev", by: "ann", dev: { op: "hero_levels", level: 9 } });
    expect(zoneActionFrom({ type: "dev", dev: { op: "spawn", kinds: ["wolf"], at: { q: 1, r: 1 }, tier: 4 } }, "ann", true)).toEqual({ type: "dev", by: "ann", dev: { op: "spawn", kinds: ["wolf"], at: { q: 1, r: 1 }, tier: 4 } });
    expect(zoneActionFrom({ type: "dev", dev: { op: "next_turn" } }, "ann", true)).toEqual({ type: "dev", by: "ann", dev: { op: "next_turn" } });
    expect(zoneActionFrom({ type: "dev", dev: { op: "strike", unit: "e1", ability: "slash", at: { q: 2, r: 3 }, anywhere: 1 } }, "ann", true)).toEqual({ type: "dev", by: "ann", dev: { op: "strike", unit: "e1", ability: "slash", at: { q: 2, r: 3 }, anywhere: true } });
    expect(zoneActionFrom({ type: "dev", dev: { op: "place", unit: "e1", at: { q: 2, r: 3 } } }, "ann", true)).toEqual({ type: "dev", by: "ann", dev: { op: "place", unit: "e1", at: { q: 2, r: 3 } } });
    expect(zoneActionFrom({ type: "dev", dev: { op: "kit", unit: "ann", classId: "mage", weapon: "logbook", level: "7", abilities: ["tidal_wave", 3] } }, "ann", true)).toEqual({
      type: "dev", by: "ann", dev: { op: "kit", unit: "ann", classId: "mage", weapon: "logbook", level: 7, abilities: ["tidal_wave"] },
    });
    expect(zoneActionFrom({ type: "dev", dev: { op: "kit", unit: "ann", classId: "mage", weapon: "logbook", level: 7, abilities: [] } }, "ann", false)).toBeNull();
  });

  it("sends an action's number back to whoever sent it, and to nobody else, on the update that answers it", async () => {
    const { code, zone, ann } = await arrive();
    const bo = await connect(zone, code, "bo");
    const to = ann.state.map.tiles.find((t) => hexDistance(t, hero(ann.state, "ann").pos) === 2 && t.biome === "plains" && !ann.state.units.some((u) => u.pos.q === t.q && u.pos.r === t.r))!;
    await act(zone, ann, { type: "move", unit: "ann", to: { q: to.q, r: to.r } }, 7);
    // (Every update says the room answers numbers, so a client knows it may show its actions ahead.)
    expect(ann.sent.at(-1)).toMatchObject({ type: "update", ack: 7, acks: true });
    expect(bo.sent.at(-1)).toMatchObject({ type: "update" });
    expect(bo.sent.at(-1)).not.toHaveProperty("ack");
    // Both were told the same walk, in the same update.
    expect(hero(bo.state, "ann").pos).toEqual({ q: to.q, r: to.r });
    // An action sent with no number is answered with none, as it always was.
    await act(zone, ann, { type: "move", unit: "ann", to: ann.state.start });
    expect(ann.sent.at(-1)).not.toHaveProperty("ack");
  });

  it("sends the number back on a refusal too, and for something that is not an action at all", async () => {
    const { zone, ann } = await arrive();
    const before = ann.sent.length;
    // Off the map: nowhere to walk to.
    await act(zone, ann, { type: "move", unit: "ann", to: { q: 500, r: 500 } }, 3);
    expect(ann.sent.at(-1)).toEqual({ type: "error", message: "You cannot get there.", ack: 3 });
    // (The clock may be told on the way, as an update of its own: that one answers nothing.)
    for (const m of ann.sent.slice(before, -1)) expect(m).not.toHaveProperty("ack");
    await act(zone, ann, { type: "move", unit: "ann", to: "over there" }, 4);
    expect(ann.sent.at(-1)).toEqual({ type: "error", message: "That could not be done.", ack: 4 });
    // A number that is not one is not sent back; nor is anything, for a misshapen action with no number.
    const quiet = ann.sent.length;
    await act(zone, ann, { type: "move", unit: "ann", to: "over there" });
    expect(ann.sent.length).toBe(quiet);
    await act(zone, ann, { type: "move", unit: "ann", to: { q: 500, r: 500 } }, "9");
    expect(ann.sent.at(-1)).toEqual({ type: "error", message: "You cannot get there." });
  });

  it("sends a map's tiles once to a client that keeps them, and every time to one that does not", async () => {
    const { code, zone, ann } = await arrive();
    const bo = await connect(zone, code, "bo", undefined, true);
    // The first thing a keeping client is sent has the tiles; Ann, who never said she keeps them, has them every time.
    expect(bo.sent[0]).toMatchObject({ type: "update" });
    expect(bo.state.map.tiles.length).toBe(ann.state.map.tiles.length);
    const to = ann.state.map.tiles.find((t) => hexDistance(t, hero(ann.state, "ann").pos) === 1 && t.biome === "plains" && !ann.state.units.some((u) => u.pos.q === t.q && u.pos.r === t.r))!;
    await act(zone, ann, { type: "move", unit: "ann", to: { q: to.q, r: to.r } });
    expect(ann.state.map.tiles.length).toBeGreaterThan(0);
    expect(bo.state.map).not.toHaveProperty("tiles");
    // Everything else about the map still comes: its grid and its places.
    expect(bo.state.map.grid).toEqual(ann.state.map.grid);
    expect(bo.state.map.pois).toEqual(ann.state.map.pois);
    expect(hero(bo.state, "ann").pos).toEqual({ q: to.q, r: to.r });
    // A room back from hibernation still knows: that the tiles were sent is written on the socket, not kept in its memory.
    const woken = room();
    await act(woken, ann, { type: "move", unit: "ann", to: ann.state.start });
    expect(bo.state.map).not.toHaveProperty("tiles");
    expect(ann.state.map.tiles.length).toBeGreaterThan(0);
    // And a new connection is a new socket: it starts with the tiles.
    const again = await connect(woken, code, "bo", undefined, true);
    expect(again.sent[0]).toMatchObject({ type: "update" });
    expect(again.state.map.tiles.length).toBe(ann.state.map.tiles.length);
  });

  it("drops anything misshapen, and never takes the sender's word for who they are", () => {
    expect(zoneActionFrom({ type: "move", unit: "ann", to: { q: "1", r: 2 } }, "ann", true)).toBeNull();
    expect(zoneActionFrom({ type: "join", hero: {} }, "ann", true)).toBeNull();
    expect(zoneActionFrom({ type: "timeout" }, "ann", true)).toBeNull();
    expect(zoneActionFrom({ type: "away", player: "bo", away: true }, "ann", true)).toBeNull();
    expect(zoneActionFrom({ type: "move", by: "bo", unit: "ann", to: { q: 1, r: 2, extra: true } }, "ann", true)).toEqual({ type: "move", by: "ann", unit: "ann", to: { q: 1, r: 2 } });
    expect(zoneActionFrom("move", "ann", true)).toBeNull();
    // A thing to take is named by its own number; one that makes no sense is dropped, never read as "take it all".
    expect(zoneActionFrom({ type: "take", unit: "ann", spot: "box", uid: 3, extra: 1 }, "ann", true)).toEqual({ type: "take", by: "ann", unit: "ann", spot: "box", uid: 3 });
    expect(zoneActionFrom({ type: "take", unit: "ann", spot: "box" }, "ann", true)).toEqual({ type: "take", by: "ann", unit: "ann", spot: "box" });
    expect(zoneActionFrom({ type: "take", unit: "ann", spot: "box", uid: "3" }, "ann", true)).toBeNull();
    expect(zoneActionFrom({ type: "take", unit: "ann", spot: "box", index: -1 }, "ann", true)).toBeNull();
  });
});
