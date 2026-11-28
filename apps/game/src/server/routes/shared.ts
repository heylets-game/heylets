// What the route modules share: the app's types, and the questions more
// than one of them puts to a room. A helper only one module uses lives in
// that module.

import type { Hono } from "hono";
import type { HexPos } from "@gantt-quest/core";
import { crewFor, homeCrewOf, hutHeaders, hutRoomOf, type Env, type Player } from "../db";
import type { Standing } from "../gather";
import { MAX_PARTY, ashoreProblem } from "@gantt-quest/world";
import { shipOf } from "../db/ships";
import { partyOf } from "../party";
import { crewPlaces, getZoneRow } from "../zones";

/** What every handler is given: the Worker's bindings, and (past the sign-in check) the player asking. */
export type AppEnv = { Bindings: Env; Variables: { player: Player } };
/** The app each route module registers its routes on (worker.ts makes it and calls them in order). */
export type GameApp = Hono<AppEnv>;

/** True if the player has a socket open in their own hut's room (in the world they are in now) right now: they are standing in it. */
export async function inOwnHut(env: Env, playerId: string): Promise<boolean> {
  try {
    const crew = await homeCrewOf(env.DB, playerId);
    const res = await hutRoomOf(env, playerId, crew).fetch("https://hut/present", { headers: { ...hutHeaders(playerId, crew), "x-player-id": playerId } });
    return (await res.text()) === "yes";
  } catch {
    return false;
  }
}

/** Whoever of a crew is in its Harbor right now, as its room knows: nobody, if the room cannot be asked. */
export async function inTown(env: Env, crewId: string): Promise<Set<string>> {
  return env.HARBOR_ROOM.get(env.HARBOR_ROOM.idFromName(crewId))
    .fetch("https://harbor/present", { headers: { "x-crew-id": crewId } })
    .then((r) => (r.ok ? (r.json() as Promise<{ ids: string[] }>) : { ids: [] }))
    .then((r) => new Set(r.ids), () => new Set<string>());
}

/**
 * Whether anyone but `playerId` and their own party is on map `code` right now. Walking on beside them makes the party
 * there bigger, and its enemies with it (zone.ts growGroups), so the player is asked first.
 */
export async function othersOn(db: D1Database, crewId: string, playerId: string, code: string): Promise<JoinNews> {
  const [places, party, zone] = await Promise.all([crewPlaces(db, crewId), partyOf(db, playerId), getZoneRow(db, code)]);
  const mine = new Set([playerId, ...party]);
  const there = places.filter((m) => m.zone?.code === code && !mine.has(m.id)).length;
  // A landfall or a voyage takes no more than the crew's ship carries, and a party goes ashore whole or not at all
  // (zone-room.ts says the same at the door). Already ashore, the player is not arriving.
  if (zone?.kind === "atlas" && !places.some((m) => m.id === playerId && m.zone?.code === code)) {
    const full = ashoreProblem((await shipOf(db, crewId)).ship, there, mine.size);
    if (full) return { others: there > 0, full };
  }
  // Not all of the party fits: the map takes so many, and the last of them would be turned away (zone.ts MAP_FULL).
  const room = Math.max(0, MAX_PARTY - there);
  return { others: there > 0, ...(mine.size > room ? { room, bringing: mine.size } : {}) };
}

/**
 * What a player is told before walking onto a map that is under way (client joinWarning.ts): whether others are on it,
 * and, where their party will not all fit, how many it has room for (`room`) and how many they bring (`bringing`).
 */
export interface JoinNews {
  others: boolean;
  /** The map takes nobody more of this party, and why (the crew's ship carries no more): said, and not gone onto. */
  full?: string;
  room?: number;
  bringing?: number;
}

/** Whoever of a crew is in the Harbor now, everyone's party with them, and the asker and theirs: who a map made this moment is sized for. */
export async function harborParty(env: Env, crewId: string, playerId: string) {
  const here = await inTown(env, crewId);
  here.add(playerId);
  // A player's party comes with them, from wherever in the world its members are: the asker's, and everyone else's here.
  for (const party of await Promise.all([...here].map((id) => partyOf(env.DB, id)))) for (const id of party) here.add(id);
  return (await crewPlaces(env.DB, crewId)).filter((m) => here.has(m.id));
}

/**
 * Where the player is standing in their crew's Harbor right now, as its room knows it (the room checked every step
 * of the way there), and whose Harbor it is; null if they are not walking it. One figure walks the town for a whole
 * party (party.ts): a member of it who is not that figure stands where the figure does, and is told whose figure it is (`by`).
 */
export async function harborStanding(env: Env, playerId: string): Promise<Standing | null> {
  const crew = await crewFor(env.DB, playerId);
  if (!crew) return null;
  const where = async (id: string): Promise<HexPos | null> => {
    try {
      const res = await env.HARBOR_ROOM.get(env.HARBOR_ROOM.idFromName(crew.id)).fetch(`https://harbor/where?id=${encodeURIComponent(id)}`, { headers: { "x-crew-id": crew.id } });
      return ((await res.json()) as { pos: HexPos | null }).pos;
    } catch {
      return null;
    }
  };
  const own = await where(playerId);
  if (own) return { crewId: crew.id, pos: own };
  // Not walking it themselves: the party is only looked up then, and only if they are in it.
  for (const id of await partyOf(env.DB, playerId, true)) {
    const pos = await where(id);
    if (pos) return { crewId: crew.id, pos, by: id };
  }
  return null;
}
