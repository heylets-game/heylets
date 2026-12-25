// How many go ashore from the crew's ship (zone-room.ts, with the rule in packages/world/src/voyage/ships.ts): a
// landfall or a voyage takes no more heroes than the ship that took them there carries. The worker tells the room
// which ship that is (routes/zones.ts, `x-zone-ship`); the room counts who is on the map. A party comes whole or not
// at all, and a hero already on the map who comes back is never turned away.

import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { MAP_FULL, zoneOptions, type ZoneView } from "@heylets/world";
import { createZoneRow } from "../src/server/zones";
import { addHero, openDb } from "./d1";
import { FakeSocket as RoomSocket, fakeRoomState, fakeUpgrades } from "./rooms";

const serveNext = fakeUpgrades();
const { ZoneRoom } = await import("../src/server/zone-room");

type Update = { type: "update"; state: ZoneView } | { type: "error"; message: string };
class FakeSocket extends RoomSocket<Update, { playerId: string; party?: string[] }> {
  get state(): ZoneView {
    const last = this.sent.filter((m): m is Extract<Update, { type: "update" }> => m.type === "update").at(-1);
    if (!last) throw new Error("nothing sent yet");
    return last.state;
  }
}

const CREW = "CREWSH";
const HEROES = ["h1", "h2", "h3", "h4", "h5", "h6", "h7"];
let sql: DatabaseSync;
let db: D1Database;
let zone: InstanceType<typeof ZoneRoom>;

/** Walk onto the map as the worker would send them, from the crew's `ship` (none: a map no ship took them to). */
async function walkOn(code: string, playerId: string, opts: { party?: string[]; ship?: string } = {}): Promise<{ ws: FakeSocket } | { refused: string; status: number }> {
  const ws = new FakeSocket();
  serveNext(ws);
  const headers = new Headers({ Upgrade: "websocket", "x-zone-code": code, "x-player-id": playerId, "x-party-ids": (opts.party ?? []).join(",") });
  if (opts.ship) headers.set("x-zone-ship", opts.ship);
  const res = await zone.fetch({ headers } as never);
  return res.status === 101 ? { ws } : { refused: await res.text(), status: res.status };
}
const on = async (code: string, playerId: string, opts: { party?: string[]; ship?: string } = {}) => {
  const went = await walkOn(code, playerId, opts);
  if ("refused" in went) throw new Error(`refused: ${went.refused}`);
  return went.ws;
};
const ashore = (ws: FakeSocket) => ws.state.units.filter((u) => u.side === "hero" && !u.summon).map((u) => u.id).sort();

beforeEach(() => {
  ({ sql, db } = openDb());
  const at = Date.now();
  for (const id of HEROES) addHero(sql, { id, name: id.toUpperCase(), crew: CREW, at });
  const state = fakeRoomState<FakeSocket>();
  let alarm: number | null = null;
  Object.assign(state.ctx, { waitUntil: () => {} });
  Object.assign(state.ctx.storage, { setAlarm: async (t: number) => void (alarm = t), getAlarm: async () => alarm, deleteAlarm: async () => void (alarm = null) });
  const harbors = { idFromName: (c: string) => c, get: () => ({ fetch: async () => new Response("ok") }) };
  zone = new ZoneRoom(state.ctx as never, { DB: db, ENVIRONMENT: "dev", HARBOR_ROOM: harbors } as never);
});

const options = zoneOptions({ size: "small", biome: "meadow", groups: 1, kinds: ["wolf"], elevation: 0, obstacles: 0, clear: 3, party: 4 });
const made = (seed: string) => createZoneRow(db, "h1", options, seed, { kind: "atlas", crewId: CREW, node: "1,0" });

describe("going ashore from the crew's ship", () => {
  it("lets as many ashore as the Sloop carries, and turns the next away with why", async () => {
    const code = await made("sloop-full");
    let ws: FakeSocket | undefined;
    for (const id of ["h1", "h2", "h3", "h4"]) ws = await on(code, id, { ship: "sloop" });
    expect(ashore(ws!)).toEqual(["h1", "h2", "h3", "h4"]);
    expect(await walkOn(code, "h5", { ship: "sloop" })).toEqual({ refused: "The Sloop carries 4, and 4 are already ashore.", status: 409 });
    expect(ashore(ws!)).toEqual(["h1", "h2", "h3", "h4"]);
  });

  it("counts a party whole: it comes ashore together, or none of it does", async () => {
    const code = await made("sloop-party");
    let ws: FakeSocket | undefined;
    for (const id of ["h1", "h2", "h3"]) ws = await on(code, id, { ship: "sloop" });
    // One more would fit, but not a party of two: neither of them goes ashore.
    expect(await walkOn(code, "h4", { ship: "sloop", party: ["h5"] })).toEqual({ refused: "The Sloop carries 4: 3 are ashore, and your party of 2 would make 5.", status: 409 });
    expect(ashore(ws!)).toEqual(["h1", "h2", "h3"]);
    // On their own, there is room for one.
    await on(code, "h4", { ship: "sloop" });
    expect(ashore(ws!)).toEqual(["h1", "h2", "h3", "h4"]);
  });

  it("never turns away a hero who is already ashore: a dropped connection, or a second tab, comes back in", async () => {
    const code = await made("sloop-back");
    const first = await on(code, "h1", { ship: "sloop" });
    for (const id of ["h2", "h3", "h4"]) await on(code, id, { ship: "sloop" });
    // H1's connection drops and they come back, with the ship full: let in.
    first.close(1000, "");
    await zone.webSocketClose(first as unknown as WebSocket, 1000);
    const back = await on(code, "h1", { ship: "sloop" });
    expect(ashore(back)).toEqual(["h1", "h2", "h3", "h4"]);
    // And a second tab for a hero who is connected still.
    expect("ws" in (await walkOn(code, "h2", { ship: "sloop" }))).toBe(true);
  });

  it("lets more ashore from a bigger ship: five from the Brig, six from the Galleon", async () => {
    for (const [ship, most] of [["brig", 5], ["galleon", 6]] as const) {
      const code = await made(`${ship}-full`);
      let ws: FakeSocket | undefined;
      for (const id of HEROES.slice(0, most)) ws = await on(code, id, { ship });
      expect(ashore(ws!)).toHaveLength(most);
      const next = await walkOn(code, HEROES[most], { ship });
      // The Galleon carries as many as a map takes: past her, it is the map that is full.
      expect(next).toEqual({ refused: ship === "galleon" ? `The Galleon carries 6, and 6 are already ashore.` : "The Brig carries 5, and 5 are already ashore.", status: 409 });
    }
  });

  it("holds a map no ship took them to (a cave) only to what a map takes", async () => {
    const code = await createZoneRow(db, "h1", options, "cave-six", { kind: "caves", crewId: CREW });
    let ws: FakeSocket | undefined;
    for (const id of HEROES.slice(0, 6)) ws = await on(code, id);
    expect(ashore(ws!)).toHaveLength(6);
    expect(await walkOn(code, "h7")).toEqual({ refused: MAP_FULL, status: 409 });
  });
});
