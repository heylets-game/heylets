// Who cleared a map: the heroes who were active in clearing it, for the server to raise each one's island tier to the
// map's tier (server zone-room.ts, characters.island_tier). The shops roll their gear at that tier, and more may read it.
//
// A hero was active in clearing a map when both of these hold:
// 1. they were in the fight that cleared it (the last fight won before nothing was left to fight);
// 2. they were not away when it was cleared.
// Going down on the map, or earning no XP on it, does not stop it counting.
// Who was in the last fight won is kept in ZoneState.clearing, by the server only. Nothing in the dev's combat
// sandbox counts. Which maps raise the tier (the atlas's landfalls) is the server's to say: this works for any map.

import type { ZoneCleared, ZoneState } from "./types";
import { zoneCleared } from "./loot";

/** A player's own hero: not a stand-in they play, nor a creature called into a fight. */
const ownHero = (state: ZoneState, id: string): boolean => {
  const u = state.units.find((x) => x.id === id);
  return !!u && u.side === "hero" && !u.controller && !u.summon;
};

/** A fight won: who was in it (their own heroes only), as the last fight won on the map. */
export function noteWin(state: ZoneState, heroes: readonly string[]): void {
  if (state.sandbox) return;
  state.clearing = { won: heroes.filter((id) => ownHero(state, id)) };
}

/** If this step (zone.ts stepZone) cleared the map: who was active in clearing it, and the map's tier; else null. */
export function noteClearing(prev: ZoneState, state: ZoneState): ZoneCleared | null {
  if (state.sandbox || zoneCleared(prev) || !zoneCleared(state)) return null;
  const won = state.clearing?.won ?? [];
  // Not away: on the map (a hero whose player has gone is parked off it) and not marked away.
  const here = (id: string) => state.units.some((u) => u.id === id && !u.away);
  const heroes = won.filter(here);
  return heroes.length > 0 ? { heroes, tier: Math.max(0, Math.floor(state.options.tier)) } : null;
}
