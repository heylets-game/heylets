// The vote to abandon a map (zone-room.ts, with the rules in vote.ts): called by one of the crew on it, carried by more
// than half of them, and then everyone is sent home and the map is let go in D1.

import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { zoneOptions } from "@heylets/world";
import { createZoneRow, getZoneRow } from "../src/server/zones";
import { addHero, openDb } from "./d1";
import { FakeSocket as RoomSocket, fakeRoomState, fakeUpgrades } from "./rooms";

const serveNext = fakeUpgrades();
const { ZoneRoom } = await import("../src/server/zone-room");

type Message = { type: "update" } | { type: "error"; message: string } | { type: "vote"; vote: { by: string; yes: string[]; no: string[]; of: string[] } | null; ended?: string } | { type: "abandoned"; place: string };
class FakeSocket extends RoomSocket<Message, { playerId: string }> {
  of<T extends Message["type"]>(type: T) {
    return this.sent.filter((m): m is Extract<Message, { type: T }> => m.type === type);
  }
}

const CREW = "CREWVV";
let sql: DatabaseSync;
let db: D1Database;
let zone: InstanceType<typeof ZoneRoom>;

async function connect(code: string, playerId: string): Promise<FakeSocket> {
  const ws = new FakeSocket();
  serveNext(ws);
  const res = await zone.fetch({ headers: new Headers({ Upgrade: "websocket", "x-zone-code": code, "x-player-id": playerId }) } as never);
  if (res.status !== 101) throw new Error(`refused: ${await res.text()}`);
  return ws;
}
const ballot = (ws: FakeSocket, op: string) => zone.webSocketMessage(ws as unknown as WebSocket, JSON.stringify({ type: "vote", op }));

beforeEach(() => {
  ({ sql, db } = openDb());
  const at = Date.now();
  for (const [id, name] of [["ann", "Ann"], ["bo", "Bo"], ["cy", "Cy"]]) addHero(sql, { id, name, crew: CREW, at });
  const state = fakeRoomState<FakeSocket>();
  let alarm: number | null = null;
  Object.assign(state.ctx, { waitUntil: () => {} });
  Object.assign(state.ctx.storage, { setAlarm: async (t: number) => void (alarm = t), getAlarm: async () => alarm, deleteAlarm: async () => void (alarm = null) });
  const harbors = { idFromName: (c: string) => c, get: () => ({ fetch: async () => new Response("ok") }) };
  zone = new ZoneRoom(state.ctx as never, { DB: db, ENVIRONMENT: "dev", HARBOR_ROOM: harbors } as never);
});

const options = zoneOptions({ size: "small", biome: "meadow", groups: 1, kinds: ["wolf"], elevation: 0, obstacles: 0, clear: 3, party: 3, name: "Kelp Down" });
const made = () => createZoneRow(db, "ann", options, "vote", { kind: "atlas", crewId: CREW, node: "1,0" });

describe("a vote to abandon a map", () => {
  it("lets someone alone on the map abandon it at once: they are sent home and the map is let go", async () => {
    const code = await made();
    const ann = await connect(code, "ann");
    await ballot(ann, "call");
    expect(ann.of("abandoned")).toEqual([{ type: "abandoned", place: "Kelp Down" }]);
    expect((await getZoneRow(db, code))!.status).toBe("abandoned");
  });

  it("is carried by a majority of the crew there, and sends all of them home", async () => {
    const code = await made();
    const [ann, bo, cy] = [await connect(code, "ann"), await connect(code, "bo"), await connect(code, "cy")];
    await ballot(ann, "call");
    // Open: one yes of three, told to all.
    expect(bo.of("vote").at(-1)!.vote).toMatchObject({ by: "ann", yes: ["ann"], of: expect.arrayContaining(["ann", "bo", "cy"]) });
    expect((await getZoneRow(db, code))!.status).toBe("open");
    await ballot(bo, "yes");
    for (const ws of [ann, bo, cy]) expect(ws.of("abandoned")).toHaveLength(1);
    expect((await getZoneRow(db, code))!.status).toBe("abandoned");
  });

  it("fails when too many say no, leaving the map as it is", async () => {
    const code = await made();
    const [ann, bo, cy] = [await connect(code, "ann"), await connect(code, "bo"), await connect(code, "cy")];
    await ballot(ann, "call");
    await ballot(bo, "no");
    await ballot(cy, "no");
    expect(ann.of("vote").at(-1)).toMatchObject({ vote: null, ended: expect.stringMatching(/stay/) });
    expect(ann.of("abandoned")).toEqual([]);
    expect((await getZoneRow(db, code))!.status).toBe("open");
  });

  it("is counted again when someone leaves: the last one still there can carry it", async () => {
    const code = await made();
    const [ann, bo] = [await connect(code, "ann"), await connect(code, "bo")];
    await ballot(ann, "call");
    expect(bo.of("abandoned")).toEqual([]);
    await zone.webSocketClose(bo as unknown as WebSocket, 1000);
    expect(ann.of("abandoned")).toHaveLength(1);
  });

  it("refuses a second vote while one is open, an answer with none on, and a call-off by anyone but the caller", async () => {
    const code = await made();
    const [ann, bo, cy] = [await connect(code, "ann"), await connect(code, "bo"), await connect(code, "cy")];
    await ballot(bo, "yes");
    expect(bo.of("error").at(-1)!.message).toMatch(/no vote/);
    await ballot(ann, "call");
    await ballot(bo, "call");
    expect(bo.of("error").at(-1)!.message).toMatch(/already/);
    await ballot(cy, "cancel");
    expect(cy.of("error").at(-1)!.message).toMatch(/Only whoever called/);
    await ballot(ann, "cancel");
    expect(bo.of("vote").at(-1)).toMatchObject({ vote: null, ended: expect.stringMatching(/called off/) });
  });

  it("is for the crew whose map it is: a stranger who walked into a cave cannot call it", async () => {
    addHero(sql, { id: "dee", name: "Dee", crew: "OTHERR", at: Date.now() });
    const cave = await createZoneRow(db, "ann", { ...options, biome: "caves" }, "cave", { kind: "caves", crewId: CREW });
    const dee = await connect(cave, "dee");
    await ballot(dee, "call");
    expect(dee.of("error").at(-1)!.message).toMatch(/Only the crew/);
    expect(dee.of("abandoned")).toEqual([]);
  });

  it("is not for a map that is not the crew's", async () => {
    const dev = await createZoneRow(db, "ann", options, "dev-map");
    const ann = await connect(dev, "ann");
    await ballot(ann, "call");
    expect(ann.of("error").at(-1)!.message).toMatch(/crew's chart/);
    expect(ann.of("abandoned")).toEqual([]);
  });
});
