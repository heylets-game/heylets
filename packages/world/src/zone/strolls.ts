// A walk out of a fight, kept while it may still be playing on screen (ZoneState.strolls), so that a new one clicked
// meanwhile can call it off where the hero had got to.

import type { HexPos } from "@heylets/core";
import { blockerAt, inFight, isDead, sameHex, unitById } from "./geometry";
import { STROLL_GRACE_MS, STROLL_STEP_MS } from "./kit";
import type { Unit, ZoneAction, ZoneEvent, ZoneState } from "./types";

/**
 * Where a hero's last walk is called off, for a new walk clicked while it is still being played on screen: `from`, the
 * hex the client says they have got to. Only out of a fight, only for a walk that nothing came of and that is the last
 * thing they did, only to a hex on it, and only while it could still be playing. Null leaves them where they are.
 */
export function cutShort(state: ZoneState, unit: Unit, from: HexPos | undefined, now: number | undefined): HexPos | null {
  const last = state.strolls?.[unit.id];
  if (!from || !last || last.path.length === 0 || inFight(state, unit.id)) return null;
  if (!sameHex(unit.pos, last.path[last.path.length - 1])) return null;
  if (now !== undefined && now > last.at + last.path.length * STROLL_STEP_MS + STROLL_GRACE_MS) return null;
  const on = sameHex(from, last.from) || last.path.some((p) => sameHex(p, from));
  if (!on || blockerAt(state, from) || state.units.some((u) => u.id !== unit.id && !isDead(u) && sameHex(u.pos, from))) return null;
  return { q: from.q, r: from.r };
}

/** What of a walk by `id` was told, if nothing came of it but the walk (see keepStroll); null if anything did, or it told of none. */
export function onlyWalked(events: readonly ZoneEvent[], id: string): Extract<ZoneEvent, { t: "moved" }>[] | null {
  // (A `changed` is what the walk did to what is drawn, an aura's reach say: nothing that came of it.)
  const told = events.filter((ev) => ev.t !== "changed");
  return told.length > 0 && told.every((ev) => ev.t === "moved" && ev.id === id) ? (told as Extract<ZoneEvent, { t: "moved" }>[]) : null;
}

/**
 * Keep a hero's walk, for the next to call off part of the way (cutShort), if nothing came of it but the walk: no
 * notice taken, no fight, nothing underfoot. Anything else they do forgets it.
 */
export function keepStroll(state: ZoneState, action: ZoneAction, events: readonly ZoneEvent[], was: HexPos | undefined): void {
  if (!("unit" in action)) return;
  const id = action.unit;
  const moved = action.type === "move" ? onlyWalked(events, id) : null;
  const unit = unitById(state, id);
  if (state.strolls) delete state.strolls[id];
  if (!moved || !unit || !was || inFight(state, id)) {
    if (state.strolls && Object.keys(state.strolls).length === 0) delete state.strolls;
    return;
  }
  const from = moved[0].cut ?? was;
  const path = moved.flatMap((ev) => ev.path).filter((p) => !sameHex(p, from));
  if (path.length === 0) return;
  (state.strolls ??= {})[id] = { from, path, at: action.type === "move" ? (action.now ?? 0) : 0 };
}
