// ZoneRoom: one Durable Object per zone (a map a party walks freely and
// fights on), addressed by the zone's code.
//
// Its rules:
// - WebSockets use the hibernation API, so an idle room costs nothing.
// - D1 is the system of record. this.zone is only a cache and is reloaded
//   from zones.state_json after hibernation.
// - Every change is persisted before it is broadcast, and all of what one
//   step writes goes in one batch (stepWrites): its price in gold, what the
//   pack gave and got, what a won fight pays, the zone itself, and what the
//   chart and the ship hear of it. So a step happened, or none of it did.
// - The room moves on only once that batch is in. If it fails, the room
//   goes back to what D1 holds (save), and whoever asked is told.
// - The turn timer is a DO Alarm. Enemy turns resolve inside the reducer, so
//   nothing waits on a connected client to make progress. Out of a fight the
//   same alarm is the clock: while someone is here and something is running
//   out (a condition, a cooldown, the ground, a torch), it wakes the room as
//   each round falls due (zone/clock.ts nextTick), and the round is counted
//   and shown then, not only when someone next does something.
//
// What a hero carries to drink or throw is their own pack's (consumables.ts):
// it is read as they walk in and again before each one is used, and what was
// used is taken out of the pack in the write that saves the zone.
//
// Walking freely needs no clock at all: the reducer walks a hero's whole
// path at once and says where they ended up, as the Harbor does.
//
// A client may show what it did before it hears back (client/zone/ahead.ts),
// so it numbers its actions. The number comes back to that socket alone: on
// the update that carries what the action did, or on the error that refused
// it. That is all the room does for it: the room still decides everything.
//
// A player may bring a party (party.ts): more of their account's heroes, each a
// hero of their own, all on the player's one connection. Each message says
// which of them it is from (`as`), and only a hero of that connection's party
// is taken at its word; anything else is the player's own hero.
//
// The tiles of a map never change, and they are most of what a state weighs,
// so a client that says it keeps them (x-zone-lean) is sent them once per
// socket and not with every update after. That they have been sent is
// written on the socket itself, which outlives the room's hibernation.

import { DurableObject } from "cloudflare:workers";
import { renameOldIds, bestiaryMarks, boardingProblem, callVote, castVote, shipById, voteResult, EMOTE_MIN_MS, HARBOR_MAX_SAY, THROWABLE_KINDS, ZONE_CLIENT_ACTIONS, createZone, eventsSent, hiddenEnemies, loadZone, nextTick, stepZone, zoneAwaiting, zoneHero, zoneOptions, zoneUntimed, zoneView, validEmote, type FightRecord, type SeaThingId, type Vote, type ZoneAction, type ZoneEvent, type ZoneState } from "@heylets/world";
import { consumablesOf, gainConsumables, kitStatements, spendConsumables, type Consumables } from "./consumables";
import { returnLuck, takeLuck } from "./well";
import { crewFor, goldRefusal, grantStatements, heroInitFor, islandTierStatements, orNothing, payStatements, refreshHarbor, wearStatements, type Env } from "./db";
import { isDev } from "./dev";
import { clearNodeStatement, voyageWear, wearForLetGo } from "./atlas";
import { bestiaryStatements, onePerAccount } from "./bestiary";
import { fightStatements } from "./metrics";
import { clearPresence, getZoneRow, letGoZone, saveZoneStatement, setPresence, zoneStatus } from "./zones";
import { closeBack, sendTo, tellTrades } from "./walk-room";

/** How long a turn in a fight may take before it ends itself. */
export const ZONE_TURN_MS = 90_000;

/** How soon the room's clock tries again after a step it took could not be saved. */
const SAVE_RETRY_MS = 5_000;

/** Said when a step could not be written down, as far as can be told. */
const NOT_SAVED = "That could not be saved. Look at the map as it stands, and try again.";

interface Attachment {
  playerId: string;
  /** The other heroes of the player's party, played on this connection too. */
  party?: string[];
  /** This client keeps the map's tiles from the first update it is sent, and needs them only once. */
  lean?: boolean;
  /** This socket has been sent the tiles. */
  tiles?: boolean;
}

/** The action being answered: whose socket asked, and the number they gave it (if they gave one). */
interface Asked {
  ws: WebSocket;
  n?: number;
}

const isHex = (v: unknown): v is { q: number; r: number } => !!v && typeof v === "object" && Number.isInteger((v as { q: unknown }).q) && Number.isInteger((v as { r: unknown }).r);
/** Whether a hero is on the map already: standing on it, or parked there while their player was gone (ZoneState.parked). */
const onMap = (zone: ZoneState, id: string): boolean => zone.units.some((u) => u.id === id) || !!zone.parked?.some((u) => u.id === id);
const text = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;
const SURFACES = ["poison", "fire", "oil", "water", "ice", "slime"];

/**
 * A client's message as an action, or null if it is not one. Who it is from comes from the socket,
 * never from the message, and anything misshapen is dropped here so the reducer only sees whole actions.
 * Dev actions pass only on a development deployment.
 */
export function zoneActionFrom(raw: unknown, by: string, dev: boolean): ZoneAction | null {
  const action = actionFrom(raw, by, dev);
  // Asked for out of a fight: the reducer refuses it if one has taken them in since (ZoneAction `calm`).
  return action && (raw as { calm?: unknown } | null)?.calm === true ? { ...action, calm: true } : action;
}

function actionFrom(raw: unknown, by: string, dev: boolean): ZoneAction | null {
  const a = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!ZONE_CLIENT_ACTIONS.has(a.type as ZoneAction["type"])) return null;
  const hex = (v: unknown) => (isHex(v) ? { q: v.q, r: v.r } : undefined);
  const target = text(a.target) ? a.target : undefined;
  if (a.type === "dev") {
    const d = (a.dev && typeof a.dev === "object" ? a.dev : {}) as Record<string, unknown>;
    if (!dev) return null;
    if (d.op === "spawn" && Array.isArray(d.kinds) && isHex(d.at)) return { type: "dev", by, dev: { op: "spawn", kinds: d.kinds.filter(text).slice(0, 6), at: hex(d.at)!, ...(Number.isFinite(d.tier) ? { tier: Number(d.tier) } : {}) } };
    if (d.op === "set_tier" && text(d.unit) && Number.isFinite(d.tier)) return { type: "dev", by, dev: { op: "set_tier", unit: d.unit, tier: Number(d.tier) } };
    if (d.op === "hero_levels" && Number.isFinite(d.level)) return { type: "dev", by, dev: { op: "hero_levels", level: Number(d.level) } };
    if (d.op === "paint" && Array.isArray(d.hexes) && (d.kind === null || SURFACES.includes(d.kind as string))) {
      return { type: "dev", by, dev: { op: "paint", kind: d.kind as never, hexes: d.hexes.filter(isHex).slice(0, 60).map((p) => hex(p)!) } };
    }
    if (d.op === "standin" && text(d.classId)) return { type: "dev", by, dev: { op: "standin", classId: d.classId } };
    if (d.op === "ai") return { type: "dev", by, dev: { op: "ai", off: !!d.off } };
    if (d.op === "strike" && text(d.unit) && text(d.ability)) {
      return { type: "dev", by, dev: { op: "strike", unit: d.unit, ability: d.ability, ...(text(d.target) ? { target: d.target } : {}), ...(isHex(d.at) ? { at: hex(d.at)! } : {}), ...(d.anywhere ? { anywhere: true } : {}) } };
    }
    if (d.op === "place" && text(d.unit) && isHex(d.at)) return { type: "dev", by, dev: { op: "place", unit: d.unit, at: hex(d.at)! } };
    if (d.op === "set_turn" && text(d.unit)) return { type: "dev", by, dev: { op: "set_turn", unit: d.unit } };
    if (d.op === "sandbox") return { type: "dev", by, dev: { op: "sandbox", on: !!d.on } };
    if (d.op === "next_turn") return { type: "dev", by, dev: { op: "next_turn", ...(d.round ? { round: true } : {}) } };
    if (d.op === "undying") return { type: "dev", by, dev: { op: "undying", on: !!d.on } };
    if (d.op === "adrift" && text(d.kind) && Number.isFinite(d.x) && Number.isFinite(d.y)) return { type: "dev", by, dev: { op: "adrift", kind: d.kind as SeaThingId, x: Math.max(-12, Math.min(12, Number(d.x))), y: Math.max(-12, Math.min(16, Number(d.y))) } };
    if (d.op === "leak") return { type: "dev", by, dev: { op: "leak" } };
    if (d.op === "through") return { type: "dev", by, dev: { op: "through" } };
    if (d.op === "stock") return { type: "dev", by, dev: { op: "stock", wood: Number(d.wood) || 9 } };
    if (d.op === "calm_sea") return { type: "dev", by, dev: { op: "calm_sea", on: !!d.on } };
    if (d.op === "trouble") return text(d.lead) ? { type: "dev", by, dev: { op: "trouble", lead: d.lead } } : null;
    if (d.op === "heroes_idle") return { type: "dev", by, dev: { op: "heroes_idle", on: !!d.on } };
    if (d.op === "timer") return { type: "dev", by, dev: { op: "timer", off: !!d.off } };
    if (d.op === "kit" && text(d.unit) && text(d.classId) && text(d.weapon) && Array.isArray(d.abilities)) {
      return { type: "dev", by, dev: { op: "kit", unit: d.unit, classId: d.classId, weapon: d.weapon, level: Number(d.level) || 1, abilities: d.abilities.filter(text).slice(0, 20) } };
    }
    if (d.op === "heal" || d.op === "end_fight" || d.op === "start_fight" || d.op === "clear_surfaces" || d.op === "clear_enemies") return { type: "dev", by, dev: { op: d.op } };
    return null;
  }
  if (!text(a.unit)) return null;
  // `from`: where the hero has got to on a walk still being played, to call it off there (the reducer decides whether it may).
  if (a.type === "move") return isHex(a.to) ? { type: "move", by, unit: a.unit, to: hex(a.to)!, ...(isHex(a.from) ? { from: hex(a.from)! } : {}), ...(a.wary === true ? { wary: true } : {}) } : null;
  // `lean`: where in `at` it is aimed; the rules keep it inside that hex (leanWithin).
  const leanOf = (raw: unknown) => (raw && typeof raw === "object" && Number.isFinite((raw as { q: unknown }).q) && Number.isFinite((raw as { r: unknown }).r) ? { q: Number((raw as { q: number }).q), r: Number((raw as { r: number }).r) } : undefined);
  const lean = leanOf(a.lean);
  // `hexes`: those laid one by one (a `placed` shape), a few at most; the rules check each.
  const hexes = Array.isArray(a.hexes) && a.hexes.length > 0 && a.hexes.length <= 12 && a.hexes.every(isHex) ? a.hexes.map((p) => hex(p)!) : undefined;
  // `leans`: where in each of `hexes` it was aimed, one each (null for none); kept only when there is one for each.
  const leans = hexes && Array.isArray(a.leans) && a.leans.length === hexes.length ? a.leans.map((l) => leanOf(l) ?? null) : undefined;
  // `targets`: which foe on each of `hexes`, by id, for foes picked one at a time; kept only when there is one for each.
  const targets = hexes && Array.isArray(a.targets) && a.targets.length === hexes.length && a.targets.every(text) ? (a.targets as string[]) : undefined;
  if (a.type === "use") return text(a.ability) ? { type: "use", by, unit: a.unit, ability: a.ability, target, at: hex(a.at), ...(lean ? { lean } : {}), ...(hexes ? { hexes } : {}), ...(leans ? { leans } : {}), ...(targets ? { targets } : {}) } : null;
  if (a.type === "common") return text(a.what) ? { type: "common", by, unit: a.unit, what: a.what as never, target, at: hex(a.at) } : null;
  // A voyage's stations: an aim in the ship's own frame (finite numbers, nothing more is asked of it here), or which way to put the helm.
  if (a.type === "harpoon") {
    const aim = (a.aim && typeof a.aim === "object" ? a.aim : {}) as { x?: unknown; y?: unknown };
    return text(a.station) && Number.isFinite(aim.x) && Number.isFinite(aim.y) ? { type: "harpoon", by, unit: a.unit, station: a.station, aim: { x: Number(aim.x), y: Number(aim.y) } } : null;
  }
  if (a.type === "patch") return Number.isInteger(a.leak) ? { type: "patch", by, unit: a.unit, leak: a.leak as number } : null;
  if (a.type === "steer") return a.dir === 1 || a.dir === -1 ? { type: "steer", by, unit: a.unit, dir: a.dir } : null;
  // At an enemy in the water (`target`), or at something adrift (`adrift`, its whole number in the sea).
  if (a.type === "cannon") {
    if (!text(a.station)) return null;
    if (Number.isInteger(a.adrift) && (a.adrift as number) >= 0) return { type: "cannon", by, unit: a.unit, station: a.station, adrift: a.adrift as number };
    const aim = (a.aim && typeof a.aim === "object" ? a.aim : null) as { x?: unknown; y?: unknown } | null;
    if (aim && Number.isFinite(aim.x) && Number.isFinite(aim.y)) return { type: "cannon", by, unit: a.unit, station: a.station, aim: { x: Number(aim.x), y: Number(aim.y) } };
    return target ? { type: "cannon", by, unit: a.unit, station: a.station, target } : null;
  }
  if (a.type === "throw") return text(a.item) && isHex(a.at) ? { type: "throw", by, unit: a.unit, item: a.item as never, at: hex(a.at)! } : null;
  if (a.type === "drink") return text(a.item) ? { type: "drink", by, unit: a.unit, item: a.item as never } : null;
  if (a.type === "pickup") return isHex(a.at) ? { type: "pickup", by, unit: a.unit, at: hex(a.at)! } : null;
  if (a.type === "open") return text(a.poi) ? { type: "open", by, unit: a.unit, poi: a.poi } : null;
  if (a.type === "loot") return text(a.spot) ? { type: "loot", by, unit: a.unit, spot: a.spot } : null;
  if (a.type === "take") {
    // Which thing: by its own number (`uid`), or by its place in a share of the taker's own. Neither: all of it,
    // so one that is given and makes no sense is dropped, never read as "all".
    const whole = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
    for (const v of [a.index, a.uid]) if (v !== undefined && !whole(v)) return null;
    return text(a.spot) ? { type: "take", by, unit: a.unit, spot: a.spot, ...(whole(a.index) ? { index: a.index } : {}), ...(whole(a.uid) ? { uid: a.uid } : {}) } : null;
  }
  if (a.type === "unlock") return text(a.poi) ? { type: "unlock", by, unit: a.unit, poi: a.poi } : null;
  if (a.type === "forage") return text(a.poi) ? { type: "forage", by, unit: a.unit, poi: a.poi } : null;
  if (a.type === "light") return { type: "light", by, unit: a.unit };
  if (a.type === "stow") return { type: "stow", by, unit: a.unit };
  return { type: "end_turn", by, unit: a.unit };
}

/** What a hero on the map carries to drink or throw. */
const itemsOn = (state: ZoneState, id: string): Consumables => state.units.find((u) => u.id === id)?.items ?? {};

/** How many of each kind there are fewer of in `has` than in `had` (`sign` 1), or more of (`sign` -1). */
function usedBy(had: Consumables, has: Consumables, sign: 1 | -1 = 1): Consumables {
  const used: Consumables = {};
  for (const kind of THROWABLE_KINDS) {
    const n = sign * ((had[kind] ?? 0) - (has[kind] ?? 0));
    if (n > 0) used[kind] = n;
  }
  return used;
}

export class ZoneRoom extends DurableObject<Env> {
  private zone: ZoneState | null = null;
  /** On a zone the atlas made: whose chart and which node of it, and whether that node has been marked cleared from here. */
  /** A map made for the crew's chart: whose, for which node, and whether the chart (`told`) and, for a voyage, the ship's hull (`worn`) have been told how it ended. */
  private landfall: { crewId: string; node: string; told: boolean; worn: boolean } | null = null;
  /** The crew whose map this is, if it is one (an atlas landfall, a delve): the combat metrics say whose fights they were. */
  private crewId: string | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  /** Whether each player here was last written down as fighting, so presence is only rewritten when it changes. */
  private fighting = new Map<string, boolean>();
  /** When each player last emoted, so a held key cannot flood the map. In memory only: a hibernation resets it. */
  private emotedAt = new Map<string, number>();
  /** The vote on this map, if one is open and who called it (by name). In memory only: a hibernation drops it, and it is called again. */
  private vote: { vote: Vote; name: string } | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Answered by the runtime without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  /** Run `fn` after everything queued before it. Keeps actions strictly ordered across awaits. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.catch((err) => console.error("zone-room:queue-error", err));
    return next;
  }

  private async load(code?: string): Promise<ZoneState> {
    if (this.zone) return this.zone;
    const zoneCode = code ?? (await this.ctx.storage.get<string>("code"));
    if (!zoneCode) throw new Error("zone room has no code");
    const row = await getZoneRow(this.env.DB, zoneCode);
    if (!row) throw new Error(`zone ${zoneCode} not found`);
    // A saved zone is brought up to date: a cave gets a mouth, an enemy its abilities (loadZone), and an id it was
    // saved with that has since been renamed its new one (oldids.ts: one written by the build before, mid-release).
    this.zone = row.state_json
      ? loadZone(renameOldIds(JSON.parse(row.state_json) as ZoneState))
      : createZone(row.code, row.seed, zoneOptions(renameOldIds(JSON.parse(row.options_json))));
    this.crewId = row.crew_id;
    this.landfall = row.kind === "atlas" && row.crew_id && row.node ? { crewId: row.crew_id, node: row.node, told: row.status === "cleared", worn: row.status === "cleared" || row.status === "lost" } : null;
    if (code) await this.ctx.storage.put("code", code);
    return this.zone;
  }

  /**
   * Bring a hero onto the map (or back onto it), as their sheet and pack stand now. `near`: whose side to come on at.
   * `party`: the key of the party they come with (one share of the spoils between them), or "" on their own.
   */
  private async walkOn(heroId: string, near?: string, party = ""): Promise<string | null> {
    // Read afresh each time: the hero may have changed gear since they were last here.
    const hero = await heroInitFor(this.env.DB, heroId);
    if (!hero) return "You need a character first.";
    // Coins tossed in the town well come onto the map as lucky rolls; if the map cannot take them, they go back.
    const luck = await takeLuck(this.env.DB, heroId);
    const refused = await this.apply({ type: "join", hero: { ...zoneHero(hero, await consumablesOf(this.env.DB, heroId), luck), party }, near });
    if (refused && luck > 0) await returnLuck(this.env.DB, heroId, luck);
    return refused;
  }

  /**
   * A hero read again from their sheet as it is now (their gear, their level). In a fight the reducer leaves them as
   * they were, unless `midFight` (the dev toolbox's slotsOnMap): then their class abilities and passives are read again.
   */
  private async resheet(playerId: string, midFight = false): Promise<void> {
    await this.load();
    const hero = await heroInitFor(this.env.DB, playerId);
    if (hero) await this.apply({ type: "join", hero: zoneHero(hero, await consumablesOf(this.env.DB, playerId)), ...(midFight && { midFight }) });
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      // A trade changed: tell the player it concerns to look again, if they are here and connected.
      const url = new URL(request.url);
      // A muster set out with too many, and its caller left these heroes behind (harbor-room.ts): they do not come
      // onto the map with their party. Played on their own, they still may, if there is room.
      if (url.pathname === "/bench") {
        const body = (await request.json().catch(() => null)) as { ids?: unknown } | null;
        const ids = Array.isArray(body?.ids) ? body.ids.filter((id): id is string => typeof id === "string" && id.length <= 64).slice(0, 32) : [];
        const bench = new Set([...((await this.ctx.storage.get<string[]>("bench")) ?? []), ...ids]);
        await this.ctx.storage.put("bench", [...bench]);
        return new Response(null, { status: 204 });
      }
      // A hero's sheet changed elsewhere (the dev toolbox set their level): each named hero here is read again.
      if (url.pathname === "/sheet") {
        const ids = url.searchParams.getAll("hero").slice(0, 32);
        await this.serial(async () => {
          const zone = await this.load().catch(() => null);
          for (const id of ids) if (zone?.units.some((u) => u.id === id && u.side === "hero")) await this.resheet(id);
        });
        return new Response(null, { status: 204 });
      }
      if (url.pathname !== "/trades") return new Response("expected websocket", { status: 426 });
      return tellTrades(this.ctx, url.searchParams.getAll("to"));
    }
    const code = request.headers.get("x-zone-code");
    const playerId = request.headers.get("x-player-id");
    const near = request.headers.get("x-zone-near") ?? undefined;
    if (!code || !playerId) return new Response("missing zone or player", { status: 400 });
    const asked = (request.headers.get("x-party-ids") ?? "").split(",").filter((id) => id && id !== playerId).slice(0, 8);

    const party: string[] = [];
    // The party's key: the same whichever of them the player went in as, so it is one party's share of the spoils.
    const key = asked.length > 0 ? [playerId, ...asked].sort()[0] : "";
    const ship = shipById(request.headers.get("x-zone-ship"));
    const error = await this.serial(async () => {
      const zone = await this.load(code);
      const bench = new Set((await this.ctx.storage.get<string[]>("bench")) ?? []);
      // The crew's ship carries so many (voyage/ships.ts): the player and their party come ashore whole, or not at
      // all, if that would be more. Back from a dropped connection, they are never turned away.
      if (ship) {
        const arriving = [playerId, ...asked.filter((id) => !bench.has(id) || onMap(zone, id))];
        const full = boardingProblem(ship, [...zone.units, ...(zone.parked ?? [])], arriving);
        if (full) return full;
      }
      // A write that failed turns them back, and whoever of them is on the map by now is nobody's until they try again:
      // away, as if they had come and gone.
      const turnBack = async (ids: string[]) => {
        await this.leave(ids.filter((id) => this.ctx.getWebSockets(id).length === 0));
        return NOT_SAVED;
      };
      const walkOn = (id: string, near?: string) =>
        this.walkOn(id, near, key).catch((err) => {
          console.error("zone-room:walk-on-failed", { err: err instanceof Error ? err.message : String(err) });
          return NOT_SAVED;
        });
      const refused = await walkOn(playerId, near);
      if (refused) return refused === NOT_SAVED ? turnBack([playerId]) : refused;
      // The party comes on beside the hero the player went in as. One who cannot is left behind; the rest still come.
      // So is one a muster left behind, unless they are on the map already.
      for (const id of asked) {
        if (bench.has(id) && !onMap(zone, id)) continue;
        const left = await walkOn(id, playerId);
        // (Not a hero who may not come, but a write that failed: nobody goes in without the rest of their party for that.)
        if (left === NOT_SAVED) return turnBack([playerId, ...party, id]);
        if (!left) party.push(id);
      }
      return null;
    });
    if (error) return new Response(error, { status: 409 });

    // One socket per hero: a new tab takes over from the old one, and so does a party that has one of its heroes.
    const heroes = [playerId, ...party];
    for (const id of heroes) for (const old of this.ctx.getWebSockets(id)) old.close(4000, "replaced by a newer connection");
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], heroes);
    pair[1].serializeAttachment({ playerId, ...(party.length > 0 ? { party } : {}), ...(request.headers.get("x-zone-lean") === "1" ? { lean: true } : {}) } satisfies Attachment);

    await this.serial(async () => {
      await this.load();
      await this.resumeTimer();
      for (const id of heroes) this.fighting.delete(id);
      this.tellHarbor(await this.notePresence());
      this.broadcast([]);
      // Whoever comes in while a vote is open is asked too (and is one more to carry it).
      if (this.vote) await this.settleVote();
    });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string" || message.length > 8000) return;
    let msg: { type?: string; action?: unknown; n?: unknown; emote?: unknown; text?: unknown; as?: unknown; op?: unknown; midFight?: unknown };
    try {
      msg = JSON.parse(message);
    } catch {
      return;
    }
    // From a tab still on the build before ids were renamed (oldids.ts).
    msg.action = renameOldIds(msg.action);
    const seat = ws.deserializeAttachment() as Attachment;
    // Which hero of the party this is from: one of this connection's, else the player's own.
    const playerId = typeof msg.as === "string" && seat.party?.includes(msg.as) ? msg.as : seat.playerId;
    if (msg.type === "sheet") {
      // Gear was changed in the bag: the hero is read again. In a fight the reducer leaves them as they were, unless
      // the logbook asks for its slots mid-fight (the dev toolbox's slotsOnMap), which a development deployment allows.
      await this.serial(() => this.resheet(playerId, msg.midFight === true && isDev(this.env)));
      return;
    }
    if (msg.type === "emote") return this.serial(() => this.emote(playerId, msg.emote));
    // A vote is the player's own, whichever of their party they are acting as: a party is one voice.
    if (msg.type === "vote") return this.serial(async () => {
      const refused = await this.ballot(seat.playerId, msg.op);
      if (refused) sendTo(ws, { type: "error", message: refused });
    });
    // Chat is the player's own, whichever of their party they are acting as.
    if (msg.type === "say") return this.serial(() => this.say(seat.playerId, msg.text));
    if (msg.type !== "action") return;
    // The client's own number for this action, sent back with its answer so it can tell which of its actions was answered.
    const n = typeof msg.n === "number" && Number.isSafeInteger(msg.n) && msg.n >= 0 ? msg.n : undefined;
    const action = zoneActionFrom(msg.action, playerId, isDev(this.env));
    if (!action) {
      // Not an action at all. A client waiting on a number is told so; anything else is dropped as before.
      if (n !== undefined) ws.send(JSON.stringify({ type: "error", message: "That could not be done.", ack: n }));
      return;
    }
    // Throwing, drinking, lighting a torch, picking one up or putting one away as your own hero draws on (or adds to) your own pack. (A stand-in has no pack: it carries the kit it was given.)
    const pack = (action.type === "throw" || action.type === "drink" || action.type === "light" || action.type === "pickup" || action.type === "stow") && action.unit === playerId ? playerId : undefined;
    const error = await this.serial(async () => {
      await this.load();
      return this.apply(action, pack, { ws, n });
      // The database could not even be read: nothing was done, and whoever asked hears so (`serial` has logged it).
    }).catch(() => NOT_SAVED);
    if (error) ws.send(JSON.stringify({ type: "error", message: error, ...(n !== undefined ? { ack: n } : {}) }));
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    closeBack(ws, code);
    const seat = (ws.deserializeAttachment() as Attachment | null) ?? { playerId: "" };
    await this.serial(async () => {
      // Each hero on it (the player's, and their party's) is gone from the zone, unless another tab has them here.
      const left = [seat.playerId, ...(seat.party ?? [])].filter((id) => id && !this.ctx.getWebSockets(id).some((other) => other !== ws));
      await this.leave(left);
      this.broadcast([]);
      // Fewer left to carry it, or none: the vote is counted again among those who are.
      if (this.vote) await this.settleVote(ws);
    });
  }

  /**
   * Players have gone: their heroes (and any stand-in they play) stay where they are, but nothing draws them into a
   * fight while they are away, and the Harbor hears they are not out here. One who cannot be written down as away is
   * a stray, and the alarm tries again.
   */
  private async leave(playerIds: readonly string[]): Promise<void> {
    const left: string[] = [];
    // (Kept: a save that fails further on leaves the room with no map to ask.)
    let code = "";
    for (const id of playerIds) {
      try {
        const zone = await this.load();
        code = zone.code;
        const here = zone.units.some((u) => u.side === "hero" && (u.id === id || u.controller === id) && !u.away);
        if (!here || (await this.apply({ type: "away", player: id, away: true })) !== NOT_SAVED) left.push(id);
      } catch (err) {
        console.error("zone-room:leave-failed", { err: err instanceof Error ? err.message : String(err) });
      }
    }
    // (After all of them are away: a step writes down whoever it finds here.)
    for (const id of left) {
      this.fighting.delete(id);
      await clearPresence(this.env.DB, id, code).catch((err) => console.warn("zone-room:presence-failed", { err: err instanceof Error ? err.message : String(err) }));
    }
    this.tellHarbor(left);
    if (left.length < playerIds.length) await this.ctx.storage.setAlarm(Date.now() + SAVE_RETRY_MS);
  }

  /** Heroes on the map as if they were being played, whose players are not here: they left, and it could not be saved. */
  private strays(zone: ZoneState): string[] {
    const online = new Set(this.online());
    return zone.units.filter((u) => u.side === "hero" && !u.summon && !u.controller && !u.away && !online.has(u.id)).map((u) => u.id);
  }

  /** Set the room's one alarm for when it is next needed (`due`; null, for nothing), or sooner if there are strays to see to. */
  private async wakeAt(zone: ZoneState, due: number | null): Promise<void> {
    const soon = this.strays(zone).length > 0 ? Date.now() + SAVE_RETRY_MS : null;
    const at = due !== null && soon !== null ? Math.min(due, soon) : (due ?? soon);
    if (at === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(at);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws, 1011);
  }

  async alarm(): Promise<void> {
    await this.serial(async () => {
      let zone = await this.load().catch(() => null);
      if (zone) {
        const strays = this.strays(zone);
        if (strays.length > 0) {
          await this.leave(strays);
          if (this.vote) await this.settleVote();
          // Not all of them yet: that comes first (leave has set the alarm), and the clock goes on once it is done.
          zone = this.zone && this.strays(this.zone).length === 0 ? this.zone : null;
        }
      }
      // The database is away: once more in a while.
      if (!zone) return void (await this.ctx.storage.setAlarm(Date.now() + SAVE_RETRY_MS));
      // Nobody here: pause. resumeTimer restarts the clock when someone comes back.
      if (this.ctx.getWebSockets().length === 0) return;
      // Out of a fight: a round (or a torch's) has fallen due. Counting it sets the next (apply, armClock).
      if (!zone.encounter) {
        await this.apply({ type: "time", now: Date.now() });
        return;
      }
      const deadline = zone.encounter?.deadline ?? null;
      // No time limit on turns (DevOp "timer", or the sandbox): nothing to run out.
      if (zoneUntimed(zone)) return;
      if (deadline && Date.now() < deadline - 500) {
        await this.wakeAt(zone, deadline);
        return;
      }
      if (zone.encounter) await this.apply({ type: "timeout" });
    });
  }

  /**
   * Step the zone, persist, then broadcast. Returns an error string or null. `pack`: the player whose own
   * hero this draws a potion or flask from; their pack is read first and what was used is taken out of it.
   * `from`: the socket that asked, which is told its own number back on the update (or, by the caller, on the error).
   */
  private async apply(action: ZoneAction, pack?: string, from?: Asked): Promise<string | null> {
    const db = this.env.DB;
    // A walk is timed, so the next may call it off while it is still being played (zone.ts, cutShort).
    if (action.type === "move") action = { ...action, now: Date.now() };
    let prev = await this.load();
    // Time out of a fight has gone by since the last thing done here (zone/clock.ts): it passes first.
    let passed: ZoneEvent[] = [];
    // Fights ended along the way, for the combat metrics.
    const fights: FightRecord[] = [];
    if (action.type !== "time") {
      const timed = stepZone(prev, { type: "time", now: Date.now() });
      if (timed.ok) {
        prev = timed.state;
        passed = timed.events;
        fights.push(...timed.fights);
      }
    }
    if (pack) {
      // What they carry is what their pack holds now, whatever the map last heard.
      const held = stepZone(prev, { type: "stock", unit: pack, items: await consumablesOf(db, pack) });
      if (held.ok) prev = held.state;
    }
    let res: ReturnType<typeof stepZone>;
    try {
      res = stepZone(prev, action);
    } catch (err) {
      console.error("zone-room:step-failed", { type: action.type, err: err instanceof Error ? err.message : String(err) });
      return "That could not be done.";
    }
    // What it costs in gold: if they have not got it, none of it happens. (Taken with the rest, below.)
    const owed = res.ok ? res.owed : undefined;
    const unpaid = owed ? await goldRefusal(db, owed.heroId, owed.gold) : null;
    if (unpaid) res = { ok: false, error: unpaid };
    if (!res.ok) {
      // Refused, but the count may have been wrong on screen (the pack held fewer than the map thought): put it right.
      if (prev !== this.zone && (await this.save(prev, [saveZoneStatement(db, prev)]))) this.broadcast(passed);
      return res.error;
    }
    const next = res.state;
    fights.push(...res.fights);
    // A new turn, or turns timed or untimed again (DevOp "timer", "sandbox").
    const newTurn = zoneAwaiting(next) !== zoneAwaiting(prev) || zoneUntimed(next) !== zoneUntimed(prev);
    if (newTurn) this.setDeadline(next);
    const { statements, granted, cleared, over } = await this.stepWrites(action, pack, prev, next, res);
    if (!(await this.save(next, statements))) {
      // The gold may have gone elsewhere since it was looked for: then that is why.
      return (owed && (await goldRefusal(db, owed.heroId, owed.gold).catch(() => null))) || NOT_SAVED;
    }
    if (newTurn) await this.armTimer(next);
    // Out of a fight, the clock's next round.
    if (!zoneAwaiting(next)) await this.armClock(next);
    // Whose crew's Harbor has something new to show: the roster has each hero's level and island tier. Told once, at the end.
    const news = new Set<string>([...granted.map((g) => g.heroId), ...(res.cleared ? res.cleared.heroes : [])]);
    // A full pack never loses what was found, but the hero hears where it went.
    for (const { heroId, item, place } of granted) if (item && (place === "storage" || place === "overfull")) res.events.push({ t: "stowed", id: heroId, item, place });
    // The chart and the ship have been told how it ended, once.
    const landfall = this.landfall;
    if (landfall && cleared) landfall.told = true;
    if (landfall && over) landfall.worn = true;
    const charted = landfall && (cleared || over) ? landfall.crewId : null;
    // The bestiary: who has now faced what, and what went down in whose fight. A courtesy to the log book: nobody
    // waits on it to be told of the fight, and it is never a reason for one to fail. If it cannot be written (a
    // database without migration 0070 yet), that is logged.
    const met = bestiaryMarks(prev, next, res.events);
    if (met.length > 0) {
      this.ctx.waitUntil(
        onePerAccount(db, met)
          .then((marks) => db.batch(bestiaryStatements(db, marks)))
          .catch((err) => console.warn("zone-room:bestiary-failed", { err: err instanceof Error ? err.message : String(err) })),
      );
    }
    // The combat metrics: each fight that ended, all that was done in it. A courtesy, as the bestiary is: never a
    // reason for the step to fail (a database without migration 0076 yet logs it).
    if (fights.length > 0) {
      this.ctx.waitUntil(
        db.batch(fightStatements(db, fights, { crewId: this.crewId, environment: this.env.ENVIRONMENT })).catch((err) => console.warn("zone-room:metrics-failed", { err: err instanceof Error ? err.message : String(err) })),
      );
    }
    for (const playerId of await this.notePresence()) news.add(playerId);
    this.tellHarbor(news, charted);
    this.broadcast([...passed, ...res.events], from);
    // A fight breaking out ends the vote: nobody leaves a map by one while they are in it.
    if (next.encounter && this.vote) this.endVote("A fight broke out: the vote is off.");
    return null;
  }

  /**
   * Everything one step writes, for one batch: the gold it cost, what the pack gave and got, what a won fight pays, the
   * zone, and what the chart and the ship are told of how it ended (`cleared`, `over`: whether they are, for the room to
   * remember once it is written). Only reads; nothing here changes the room.
   */
  private async stepWrites(action: ZoneAction, pack: string | undefined, prev: ZoneState, next: ZoneState, res: Extract<ReturnType<typeof stepZone>, { ok: true }>) {
    const db = this.env.DB;
    const statements: D1PreparedStatement[] = [];
    // First, since nothing else is written unless it is paid.
    if (res.owed) statements.push(...(await payStatements(db, res.owed.heroId, { gold: res.owed.gold })), orNothing(db));
    if (pack) {
      const [had, has] = [itemsOn(prev, pack), itemsOn(next, pack)];
      statements.push(...spendConsumables(db, pack, usedBy(had, has)), ...gainConsumables(db, pack, usedBy(had, has, -1)));
    }
    // Come onto the map with a weapon for both hands, a hero puts away the torch they held (zone.ts, join): it goes back in
    // the pack too. Counted from what the pack held as they came, not from what the map last had them carrying.
    if (action.type === "join" && action.hero.items) statements.push(...gainConsumables(db, action.hero.id, usedBy(action.hero.items, itemsOn(next, action.hero.id), -1)));
    // The dev toolbox's restock is real too, for every player's hero here.
    if (action.type === "dev" && action.dev.op === "heal") for (const u of next.units) if (u.side === "hero" && !u.controller) statements.push(...kitStatements(db, u.id));
    // What a won fight paid, or what was taken out of a chest.
    const grants = res.effects.filter((effect) => effect.type === "grant");
    const paid = grants.length > 0 ? await grantStatements(db, grants) : { statements: [], granted: [] };
    statements.push(...paid.statements);
    const granted = grants.map((g, i) => ({ heroId: g.heroId, item: g.item?.name, place: paid.granted[i].place }));
    statements.push(saveZoneStatement(db, next));

    const landfall = this.landfall;
    // A landfall cleared: each hero active in clearing it (world zone/clearing.ts) has the island's tier as their own,
    // if it is higher. Not a sea passage: that is no island.
    if (res.cleared && landfall && !next.options.voyage) statements.push(...islandTierStatements(db, res.cleared.heroes, res.cleared.tier));
    // A landfall cleared (nobody left to fight, nothing left to open) is cleared on the crew's chart: once, and
    // the Harbor is told, so a chart that is open there shows the routes beyond it.
    const cleared = !!landfall && !landfall.told && zoneStatus(next) === "cleared";
    if (landfall && cleared) statements.push(clearNodeStatement(db, landfall.crewId, landfall.node));
    // A voyage over, whichever way: what it took off her hull is taken off the yard's, once.
    const wear = landfall && !landfall.worn && next.voyage?.outcome ? voyageWear(next) : null;
    if (landfall && wear) statements.push(...wearStatements(db, landfall.crewId, wear.ship, wear.damage));
    return { statements, granted, cleared, over: !!wear };
  }

  /**
   * Write a step down and move the room on to it: `next` is what the room holds only once D1 does. A write can be
   * reported failed and have gone in all the same (its answer was lost), so D1 is asked. False if it did not go in: then
   * the room goes back to what D1 has, which everyone here is shown again.
   */
  private async save(next: ZoneState, statements: D1PreparedStatement[]): Promise<boolean> {
    try {
      await this.env.DB.batch(statements);
      this.zone = next;
      return true;
    } catch (err) {
      console.error("zone-room:save-failed", { err: err instanceof Error ? err.message : String(err) });
      if (await this.wentIn(next)) {
        this.zone = next;
        return true;
      }
      this.zone = null;
      await this.load().then(
        () => this.broadcast([]),
        // Not to be read either: the next thing done here tries again.
        (e) => console.error("zone-room:reload-failed", { err: e instanceof Error ? e.message : String(e) }),
      );
      // If it was the clock that woke the room, its alarm is spent, and without another the turn would never end. (One
      // that goes off early does no harm: it is set again for when it was due.)
      const [due, soon] = [await this.ctx.storage.getAlarm(), Date.now() + SAVE_RETRY_MS];
      if (due === null || due > soon) await this.ctx.storage.setAlarm(soon);
      return false;
    }
  }

  /** Whether D1 holds exactly this state of the map. */
  private async wentIn(state: ZoneState): Promise<boolean> {
    const row = await getZoneRow(this.env.DB, state.code).catch(() => null);
    return row?.state_json === JSON.stringify(state);
  }

  /**
   * Write down, for everyone connected, that they are here and whether they are in a fight: only what has changed.
   * Gives whose record changed, for the Harbor to be told of (`tellHarbor`).
   */
  private async notePresence(): Promise<string[]> {
    const zone = this.zone;
    if (!zone) return [];
    const changed: string[] = [];
    for (const playerId of this.online()) {
      const now = !!zone.encounter?.order.includes(playerId);
      if (this.fighting.get(playerId) === now) continue;
      this.fighting.set(playerId, now);
      changed.push(playerId);
    }
    // One player's record does not wait on another's.
    await Promise.all(changed.map((playerId) => setPresence(this.env.DB, playerId, zone.code, this.fighting.get(playerId) === true)));
    return changed;
  }

  /**
   * The crew's Harbor shows where its members are and their levels: tell it to look again. Once for each crew,
   * however many of its members there is news of. `crewId`: a crew to tell whoever the players are (its chart changed).
   * Nothing waits for it, and it is called once everything it is to show has been written.
   */
  private tellHarbor(players: Iterable<string>, crewId: string | null = null) {
    const ids = [...new Set(players)];
    if (ids.length === 0 && !crewId) return;
    const crewOf = (playerId: string) =>
      crewFor(this.env.DB, playerId).then(
        (crew) => crew?.id ?? null,
        (err) => (console.warn("zone-room:harbor-refresh-failed", { err: err instanceof Error ? err.message : String(err) }), null),
      );
    this.ctx.waitUntil(
      Promise.all(ids.map(crewOf)).then((crews) => Promise.all([...new Set([crewId, ...crews])].map((crew) => refreshHarbor(this.env, crew)))),
    );
  }

  /** Everyone connected, one to a player: a party plays on one connection and is one voice. `except`: a socket that is closing. */
  private electors(except?: WebSocket): string[] {
    return [...new Set(this.ctx.getWebSockets().filter((ws) => ws !== except).map((ws) => (ws.deserializeAttachment() as Attachment).playerId))];
  }

  /** Tell everyone here where the vote stands (null: there is none), and, if it just ended, why. */
  private tellVote(ended?: string) {
    const open = this.vote;
    const message = { type: "vote", vote: open ? { ...open.vote, name: open.name, of: this.electors() } : null, ...(ended ? { ended } : {}) };
    for (const ws of this.ctx.getWebSockets()) sendTo(ws, message);
  }

  /** The vote is over without carrying: said to everyone. */
  private endVote(why: string) {
    this.vote = null;
    this.tellVote(why);
  }

  /**
   * One player's part in the vote to abandon this map: `call` it, answer `yes` or `no`, or the caller's `cancel`. Gives why
   * not, or null. Alone on the map, calling it carries it at once.
   */
  private async ballot(playerId: string, op: unknown): Promise<string | null> {
    const zone = await this.load();
    const now = Date.now();
    if (this.vote && voteResult(this.vote.vote, this.electors(), now) !== "open") this.vote = null;
    if (op === "call") {
      if (this.vote) return "A vote is on already.";
      if (zone.encounter) return "You can't abandon a map in a fight: see it through, or flee it first.";
      const row = await getZoneRow(this.env.DB, zone.code);
      if (!row?.crew_id || row.kind === "dev") return "Only a map on your crew's chart can be abandoned.";
      // Anyone with a cave's code can walk in, but only its crew decides what becomes of it.
      if ((await crewFor(this.env.DB, playerId))?.id !== row.crew_id) return "Only the crew whose map this is can abandon it.";
      if (row.status !== "open") return row.status === "cleared" ? "This map is cleared: there is nothing to let go." : "This map is over already.";
      const name = zone.units.find((u) => u.id === playerId && u.side === "hero")?.name ?? "Someone";
      this.vote = { vote: callVote("abandon", playerId, now), name };
    } else if (op === "yes" || op === "no") {
      if (!this.vote) return "There is no vote on.";
      this.vote = { ...this.vote, vote: castVote(this.vote.vote, playerId, op === "yes") };
    } else if (op === "cancel") {
      if (this.vote?.vote.by !== playerId) return "Only whoever called the vote can call it off.";
      this.endVote("The vote was called off.");
      return null;
    } else return "That could not be done.";
    await this.settleVote();
    return null;
  }

  /** Count the vote among those here: tell them if it is still open; if it carried, abandon the map and send everyone home. */
  private async settleVote(except?: WebSocket) {
    const open = this.vote;
    if (!open) return;
    const zone = await this.load();
    const result = voteResult(open.vote, this.electors(except), Date.now());
    if (result === "open") return this.tellVote();
    if (result === "failed") return this.endVote("The crew voted to stay.");
    // A fight that began since leaves the map as it is.
    if (zone.encounter || !(await letGoZone(this.env.DB, zone.code))) return this.endVote("The map could not be let go just now.");
    this.vote = null;
    // A voyage let go has worn her hull as far as she had come, once (what the voyage's end would have taken).
    if (this.landfall && !this.landfall.worn) {
      this.landfall.worn = true;
      await wearForLetGo(this.env.DB, this.landfall.crewId, zone);
    }
    const players = this.electors();
    const place = zone.options.name ?? "the map";
    // Everyone goes: the clients take themselves back to the Harbor, and the crew's Harbors stop offering to sail out to it.
    for (const ws of this.ctx.getWebSockets()) sendTo(ws, { type: "abandoned", place });
    this.tellHarbor(players);
  }

  /**
   * An emote (see EMOTES), shown to everyone here and not kept: only for show, so the
   * reducer never hears of it, and in a fight it costs nothing and takes no turn. Not from a hero who is down, and at
   * most one per EMOTE_MIN_MS.
   */
  private async emote(playerId: string, asked: unknown) {
    const emote = validEmote(asked);
    const now = Date.now();
    if (!emote || now - (this.emotedAt.get(playerId) ?? -Infinity) < EMOTE_MIN_MS) return;
    const zone = await this.load();
    const hero = zone.units.find((u) => u.id === playerId);
    if (!hero || hero.down) return;
    this.emotedAt.set(playerId, now);
    for (const ws of this.ctx.getWebSockets()) sendTo(ws, { type: "emoted", id: playerId, emote });
  }

  /**
   * A line of chat, tidied and cut to length, to everyone on the map (the speaker too), in a fight or out of one, and
   * from a hero who is down as well: words cost nothing and take no turn. Not kept, and the reducer never hears of it.
   */
  private async say(playerId: string, said: unknown) {
    const text = (typeof said === "string" ? said : "").replace(/\s+/g, " ").trim().slice(0, HARBOR_MAX_SAY);
    if (!text) return;
    const zone = await this.load();
    const hero = zone.units.find((u) => u.id === playerId && u.side === "hero");
    if (!hero) return;
    for (const ws of this.ctx.getWebSockets()) sendTo(ws, { type: "said", id: playerId, name: hero.name, text });
  }

  /** Heroes connected right now: each player's, and their party's. */
  private online(): string[] {
    return [...new Set(this.ctx.getWebSockets().flatMap((ws) => {
      const seat = ws.deserializeAttachment() as Attachment;
      return [seat.playerId, ...(seat.party ?? [])];
    }))];
  }

  /** Tell everyone here the state and what happened. `from`: whose action this answers; their socket alone gets their number back. */
  private broadcast(events: ZoneEvent[], from?: Asked) {
    const zone = this.zone;
    if (!zone) return;
    const online = this.online();
    // Who is out of sight is the same whoever is looking: worked out once for everyone here.
    const hidden = hiddenEnemies(zone);
    const sent = eventsSent(zone, hidden, events);
    for (const ws of this.ctx.getWebSockets()) {
      const seat = ws.deserializeAttachment() as Attachment;
      const view = zoneView(zone, seat.playerId, hidden, seat.party);
      // The tiles go once to a client that keeps them: everything else about the map (its places) goes every time.
      const { tiles: _tiles, ...rest } = view.map;
      const state = seat.lean && seat.tiles ? { ...view, map: rest } : view;
      try {
        // `acks` tells a client that this room answers numbered actions, so it is safe for it to show them ahead.
        ws.send(JSON.stringify({ type: "update", state, events: sent, online, acks: true, ...(from?.ws === ws && from.n !== undefined ? { ack: from.n } : {}) }));
        if (seat.lean && !seat.tiles) ws.serializeAttachment({ ...seat, tiles: true } satisfies Attachment);
      } catch {
        // Socket is closing; webSocketClose will follow.
      }
    }
  }

  /** A new turn is being waited on (or none is): when it runs out, written on the zone before it is saved. None while the dev switch has turns untimed. */
  private setDeadline(zone: ZoneState) {
    if (zone.encounter) zone.encounter.deadline = zoneAwaiting(zone) && !zoneUntimed(zone) ? Date.now() + ZONE_TURN_MS : null;
  }

  /** The alarm that ends the turn at its deadline (setDeadline), or none. */
  private async armTimer(zone: ZoneState) {
    await this.wakeAt(zone, zone.encounter?.deadline || null);
  }

  /**
   * Out of a fight: wake the room when the next round falls due, if anything is running out (zone/clock.ts nextTick);
   * else no alarm at all. A fight's own timer (armTimer) is left alone.
   */
  private async armClock(zone: ZoneState) {
    if (zoneAwaiting(zone)) return;
    const due = nextTick(zone);
    await this.wakeAt(zone, due === null ? null : Math.max(due, Date.now() + 100));
  }

  /** Called when someone connects: restart a clock that lapsed while the zone was empty. */
  private async resumeTimer() {
    const zone = this.zone!;
    if (!zoneAwaiting(zone)) return this.armClock(zone);
    const deadline = zone.encounter?.deadline ?? null;
    const alarm = await this.ctx.storage.getAlarm();
    if (!zoneUntimed(zone) && (alarm === null || !deadline || deadline < Date.now())) {
      this.setDeadline(zone);
      await this.armTimer(zone);
      await saveZoneStatement(this.env.DB, zone).run();
    }
  }
}
