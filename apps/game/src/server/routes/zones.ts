// Zones: going down into the caves, where the crew is and teleporting
// to one of them, and the socket into a map's room.

import { MAX_PARTY, zoneOptions } from "@heylets/world";
import { enterProblem } from "../atlas";
import { crewFor, getCharacter } from "../db";
import { createZoneRow, crewPlaces, crewPlacesOf, getZoneRow, openCave, teleportTo } from "../zones";
import { shipOf } from "../db/ships";
import { partyOf } from "../party";
import { harborParty, inTown, othersOn, type GameApp } from "./shared";

export function zoneRoutes(app: GameApp): void {
  // Down into the Haunted Caverns: the crew's cave if one is still being fought through, else a fresh one.
  // A fresh cave is pitched for whoever of the crew is in the Harbor now (the asker always counts): as many
  // heroes as are there, up to six, at their average level. Crewmates who come later join by teleport.
  app.post("/api/caves", async (c) => {
    const player = c.get("player");
    const [crew, character] = await Promise.all([crewFor(c.env.DB, player.id), getCharacter(c.env.DB, player.id)]);
    if (!crew) return c.json({ error: "You are not in a crew." }, 403);
    if (character?.status !== "active") return c.json({ error: "Create a character first." }, 409);
    const open = await openCave(c.env.DB, crew.id);
    // Others down there already: the client asks first, since walking on makes the cave's enemies more.
    if (open) return c.json({ code: open, fresh: false, ...(await othersOn(c.env.DB, crew.id, player.id, open)) });
    const party = await harborParty(c.env, crew.id, player.id);
    // Its enemies at the tier of the party's average level: gear of a level's tier is what they wear (world gear/make.ts).
    const tier = party.length > 0 ? party.reduce((sum, m) => sum + m.level, 0) / party.length : character.level;
    // A delve: the caverns' chambers and tunnels, with chests to open and the hoard in the deepest (zone/delve.ts).
    const options = zoneOptions({ size: "medium", biome: "caves", delve: true, party: Math.min(MAX_PARTY, Math.max(1, party.length)), tier });
    return c.json({ code: await createZoneRow(c.env.DB, player.id, options, crypto.randomUUID().slice(0, 8), { kind: "caves", crewId: crew.id }), fresh: true });
  });

  // Where everyone in the asker's crew is: on which zone, and whether in a fight there, or in the Harbor. For the
  // roster shown on a zone. Read straight from the asker's id (crewPlacesOf): nobody, for a player in no crew.
  // Who of them is in the Harbor is the Harbor's room to say: a crewmate on no map and not there is offline.
  app.get("/api/crew/places", async (c) => {
    const [members, crew] = await Promise.all([crewPlacesOf(c.env.DB, c.get("player").id), crewFor(c.env.DB, c.get("player").id)]);
    const town = crew ? await inTown(c.env, crew.id) : new Set<string>();
    return c.json({ members: members.map((m) => (town.has(m.id) ? { ...m, town: true } : m)) });
  });

  // Teleport to a crewmate: says where to go. The zone they are on, if they are on one and not in a
  // fight (nobody drops into a fight); the Harbor (zone null) if they are not out on a zone at all.
  // Not from the middle of a fight of your own: that is left by fleeing it (teleportTo).
  app.post("/api/crew/teleport", async (c) => {
    const body = await c.req.json<{ to?: string }>().catch(() => ({}) as { to?: string });
    const crew = await crewFor(c.env.DB, c.get("player").id);
    const go = teleportTo(crew ? await crewPlaces(c.env.DB, crew.id) : [], c.get("player").id, body.to);
    if ("error" in go) return c.json({ error: go.error }, go.status);
    // Onto a map with others on it: the client asks first, since walking on makes its enemies more.
    return c.json(crew && go.zone ? { ...go, ...(await othersOn(c.env.DB, crew.id, c.get("player").id, go.zone)) } : go);
  });

  // A zone's socket. Anyone with a hero and the code can walk in, but a landfall on a crew's chart is that crew's
  // own (and a party is all in the one world, so its members are that crew's too). Zones are made by /api/caves, /api/atlas/open and the dev route.
  app.get("/api/zone/:code/ws", async (c) => {
    const code = c.req.param("code").toUpperCase();
    const zone = await getZoneRow(c.env.DB, code);
    if (!zone) return c.text("No map with that code.", 404);
    const crewId = zone.kind === "atlas" ? ((await crewFor(c.env.DB, c.get("player").id))?.id ?? null) : null;
    const barred = enterProblem(zone, crewId);
    if (barred) return c.text(barred, 403);
    const headers = new Headers(c.req.raw.headers);
    // A landfall or a voyage is reached by the crew's ship: no more go ashore than she carries (zone-room.ts). Said
    // here, where the crew is known; never taken from the client.
    if (crewId) headers.set("x-zone-ship", (await shipOf(c.env.DB, crewId)).ship.id);
    else headers.delete("x-zone-ship");
    headers.set("x-zone-code", code);
    headers.set("x-player-id", c.get("player").id);
    // The rest of the player's party walks on with them, on this one connection (party.ts).
    headers.set("x-party-ids", (await partyOf(c.env.DB, c.get("player").id)).join(","));
    // Arriving by teleport: beside the crewmate teleported to.
    const near = c.req.query("near");
    if (near && near.length <= 64) headers.set("x-zone-near", near);
    else headers.delete("x-zone-near");
    // A client that keeps the map's tiles from its first update asks to be sent them once (zone-room.ts).
    if (c.req.query("lean") === "1") headers.set("x-zone-lean", "1");
    else headers.delete("x-zone-lean");
    return c.env.ZONE_ROOM.get(c.env.ZONE_ROOM.idFromName(code)).fetch(new Request(c.req.url, { headers }));
  });
}
