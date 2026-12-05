// Who cleared a map: the heroes who were active in clearing it, for the server to raise each one's island tier to the
// map's tier (server zone-room.ts, characters.island_tier). The shops roll their gear at that tier, and more may read it.
//
// A hero was active in clearing a map when all of these hold:
// 1. they were in the fight that cleared it (the last fight won before nothing was left to fight);
// 2. they never went down on it;
// 3. they were not away when it was cleared;
// 4. they earned some XP on it.
// What each step adds toward that is kept in ZoneState.clearing, by the server only. Nothing in the dev's combat
// sandbox counts. Which maps raise the tier (the atlas's landfalls) is the server's to say: this works for any map.

import type { ZoneCleared, ZoneEffect, ZoneEvent, ZoneState } from "./types";
import { zoneCleared } from "./loot";

/** The map's record, made if it has none yet. */
function record(state: ZoneState): NonNullable<ZoneState["clearing"]> {
  return (state.clearing ??= { fell: [], earned: [], won: [] });
}

const add = (list: string[], id: string) => {
  if (!list.includes(id)) list.push(id);
};

/** A player's own hero: not a stand-in they play, nor a creature called into a fight. */
const ownHero = (state: ZoneState, id: string): boolean => {
  const u = state.units.find((x) => x.id === id);
  return !!u && u.side === "hero" && !u.controller && !u.summon;
};

/** A fight won: who was in it (their own heroes only), as the last fight won on the map. */
export function noteWin(state: ZoneState, heroes: readonly string[]): void {
  if (state.sandbox) return;
  record(state).won = heroes.filter((id) => ownHero(state, id));
}

/**
 * What one step (zone.ts stepZone) adds to the map's record: each hero of a player's own who went down in it, and each
 * who earned XP. If the step cleared the map, who was active in clearing it, and the map's tier; else null.
 */
export function noteClearing(prev: ZoneState, state: ZoneState, events: readonly ZoneEvent[], effects: readonly ZoneEffect[]): ZoneCleared | null {
  if (state.sandbox) return null;
  const downs = events.filter((e): e is Extract<ZoneEvent, { t: "down" }> => e.t === "down" && ownHero(state, e.id));
  const earners = effects.filter((e) => e.type === "grant" && e.xp > 0);
  if (downs.length > 0 || earners.length > 0) {
    const r = record(state);
    for (const e of downs) add(r.fell, e.id);
    for (const e of earners) add(r.earned, e.heroId);
  }
  if (zoneCleared(prev) || !zoneCleared(state)) return null;
  const r = state.clearing;
  if (!r) return null;
  // Not away: on the map (a hero whose player has gone is parked off it) and not marked away.
  const here = (id: string) => state.units.some((u) => u.id === id && !u.away);
  const heroes = r.won.filter((id) => here(id) && !r.fell.includes(id) && r.earned.includes(id));
  return heroes.length > 0 ? { heroes, tier: Math.max(0, Math.floor(state.options.tier)) } : null;
}
