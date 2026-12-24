// Locked doors in a delve, and the keys to them. The caverns shut a dead-end
// room or two behind a heavy door (caverns.ts), with a strongbox inside, and
// leave a key to each on the near side: in a chest, or carried by one of the
// bands. Keys are the party's, kept on one ring: any key opens any door.
//
// A door is worked from beside it (it stands across the way, a wall until it
// opens): 2 AP in a fight, free out of one.
//
// - With a key on the ring, it is unlocked, quietly, and the key is used up.
// - Without one, it is forced: a save-style roll against FORCE_DC. It gives way
//   or it holds, and either way the crash is heard. The nearest band within
//   NOISE_RANGE that has not yet noticed anyone comes running (zone.ts sets
//   it on whoever made the noise). A key is worth looking for.
//
// An enemy in a fight opens one too, when the ground gives it no other way to
// anyone it could strike (ai.ts approach). The place is its own: it needs no
// key and no roll, makes no noise, and leaves the party's ring alone.

import { hexDistance, posKey, type HexPos } from "@heylets/core";
import { BASE_HEIGHT, type Poi, type Tile } from "../map";
import { saveRoll, type Ctx } from "./engine";
import { covers, inFight, span } from "./geometry";
import type { Unit, ZoneState } from "./types";

/** What forcing a door takes: a roll at least this (2026-12-02: 2 under the 13 it was, as heroes' own flat +2 to saves went). */
export const FORCE_DC = 11;
/** How far the crash of a forced door carries, in hexes. */
export const NOISE_RANGE = 8;

/** Why `unit` cannot work this door, in words, or null if it can. */
export function checkUnlock(state: ZoneState, unit: Unit, door: Poi | undefined): string | null {
  if (!door) return "There is no door there.";
  if (door.cleared) return "It stands open already.";
  if (unit.side !== "hero") return "Only a hero can work a door.";
  if (unit.down) return "Not while you are down.";
  if (hexDistance(unit.pos, door.pos) > 1) return "Go up to it first.";
  return null;
}

/** A doorway once its door is open: cave floor. */
const openedTile = (tile: Tile): Tile => ({ ...tile, biome: "cave", h: BASE_HEIGHT.cave });

/**
 * Open a door, however it was done. The tiles are shared with the state before this step (zone.ts stepZone) and what is
 * reckoned from them is kept by the array, so the tile is not changed where it lies: the map gets a new array with a new
 * tile in it.
 */
function openDoor(ctx: Ctx, unit: Unit, door: Poi, how: "key" | "forced" | "opened"): void {
  const { map } = ctx.state;
  ctx.events.push({ t: "door", id: unit.id, poi: door.id, how });
  door.cleared = true;
  const key = posKey(door.pos);
  map.tiles = map.tiles.map((t) => (posKey(t) === key ? openedTile(t) : t));
}

/** Unlock a door with a key from the ring, or force it. Says whether it was forced (and so heard), and whether it opened. */
export function workDoor(ctx: Ctx, unit: Unit, door: Poi): { forced: boolean; opened: boolean } {
  const { state } = ctx;
  let how: "key" | "forced" | "held";
  if ((state.keys ?? 0) > 0) {
    state.keys! -= 1;
    how = "key";
  } else {
    how = saveRoll(ctx, unit, FORCE_DC, "Force the door").ok ? "forced" : "held";
  }
  if (how === "held") ctx.events.push({ t: "door", id: unit.id, poi: door.id, how });
  else openDoor(ctx, unit, door, how);
  return { forced: how !== "key", opened: how !== "held" };
}

/** An enemy in a fight opens a shut door it stands beside (any of its hexes, for a big one). False if it cannot. */
export function enemyOpensDoor(ctx: Ctx, enemy: Unit, door: Poi): boolean {
  if (door.cleared || enemy.side !== "enemy" || enemy.down || !inFight(ctx.state, enemy.id)) return false;
  if (!span(enemy).some((p) => hexDistance(p, door.pos) <= 1)) return false;
  openDoor(ctx, enemy, door, "opened");
  return true;
}

/** The shut door `unit` would have to open to stand at `at`, if there is one. */
export const shutDoorAt = (state: Pick<ZoneState, "map">, unit: Unit, at: HexPos): Poi | undefined =>
  state.map.pois.find((p) => p.kind === "gate" && !p.cleared && covers(unit, p.pos, at));

// Kept by the tiles it was made from, so what is reckoned from the opened ones (geometry.ts sightBlockers) is kept too.
const openedTiles = new WeakMap<Tile[], Tile[]>();

/** The place as it would be with every door in it open, to look for a way through them: the same state if none is shut. */
export function withDoorsOpen(state: ZoneState): ZoneState {
  if (!state.map.pois.some((p) => p.kind === "gate" && !p.cleared)) return state;
  let tiles = openedTiles.get(state.map.tiles);
  if (!tiles) openedTiles.set(state.map.tiles, (tiles = state.map.tiles.map((t) => (t.biome === "gate" ? openedTile(t) : t))));
  return { ...state, map: { ...state.map, tiles } };
}

/** A doorway with its door shut: what openedTile was made from. */
const shutTile = (tile: Tile): Tile => ({ ...tile, biome: "gate", h: BASE_HEIGHT.gate });

// Kept by the tiles and which doors are shut, so what is drawn of the ground is only drawn again when a door is seen to open.
const shutTiles = new WeakMap<Tile[], Map<string, Tile[]>>();

/**
 * The ground as it is drawn: `tiles` as the rules have them, but a doorway whose door is still shut in `pois` (the
 * picture's, which lag them: shown.ts) is shut. The same array when there is none, and the same one again for the same doors.
 */
export function tilesShown(tiles: Tile[], pois: readonly Poi[]): Tile[] {
  const shut = new Set(pois.filter((p) => p.kind === "gate" && !p.cleared).map((p) => posKey(p.pos)));
  if (shut.size === 0) return tiles;
  const opened = tiles.filter((t) => t.biome !== "gate" && shut.has(posKey(t))).map(posKey);
  if (opened.length === 0) return tiles;
  let kept = shutTiles.get(tiles);
  if (!kept) shutTiles.set(tiles, (kept = new Map()));
  const key = opened.join(" ");
  let drawn = kept.get(key);
  if (!drawn) kept.set(key, (drawn = tiles.map((t) => (opened.includes(posKey(t)) ? shutTile(t) : t))));
  return drawn;
}

/** The band the crash of a forced door at `at` brings: the nearest within NOISE_RANGE that has not noticed anyone yet. */
export function heardBy(state: ZoneState, at: { q: number; r: number }): string | undefined {
  let best: { group: string; d: number } | undefined;
  for (const u of state.units) {
    if (u.side !== "enemy" || u.down || !u.group || state.groups[u.group]?.alerted) continue;
    const d = hexDistance(u.pos, at);
    if (d <= NOISE_RANGE && (!best || d < best.d)) best = { group: u.group, d };
  }
  return best?.group;
}

/** A band that carried a key is beaten (nobody of it left standing): the key goes on the party's ring. */
export function dropKeys(ctx: Ctx): void {
  const { state } = ctx;
  for (const group of [...(state.keyHolders ?? [])]) {
    if (state.units.some((u) => u.group === group && !u.down)) continue;
    state.keyHolders = state.keyHolders!.filter((g) => g !== group);
    state.keys = (state.keys ?? 0) + 1;
    ctx.events.push({ t: "key", keys: state.keys, from: "band" });
  }
}

/** The door on this hex, if there is one, shut or open. */
export const doorAt = (state: Pick<ZoneState, "map">, at: { q: number; r: number }): Poi | undefined =>
  state.map.pois.find((p) => p.kind === "gate" && posKey(p.pos) === posKey(at));
