// The sea's part of a map that is a ship's deck (a voyage): time at sea passing and the trouble it brings aboard, the
// hold paid out at the end of it, and powder going up. The sea's own arithmetic is voyage/voyage.ts.

import { hexDistance, type HexPos } from "@heylets/core";
import { ENEMIES } from "../content";
import type { Ctx } from "./engine";
import { groupKinds } from "./gen";
import { TROUBLE_N } from "../voyage/drift";
import { troublePlan } from "../voyage/trouble";
import { founder, type Burst, holdShare, onDeck, passSea, seaOf, troubleSeed, shipFrame, stretchRun, type SeaEvent } from "../voyage/voyage";
import { sameHex, unitAt } from "./geometry";
import { enemyXpShare } from "./enemystats";
import { enemyUnit } from "./summon";
import type { ZoneState } from "./types";
import { engage } from "./fighting";

/** The most time at sea counted at once: a map left alone has not sailed on without its crew. */
const SEA_CATCHUP_MS = 12_000;

/** What sailing a stretch through is worth to each hero, besides the hold: so much, and so much more a level of the water. */
const VOYAGE_XP = [14, 5];

/** And so much more for every haul brought home in the hold: the more salvage, the more XP. */
export const HAUL_XP = 5;

/**
 * Who is aboard the stretch's trouble `n` (voyage/trouble.ts): the band that leads it and the rest made up for the
 * heroes here, as `board` brings them on; none for anything else adrift. The client draws a raft's crew from it.
 */
export function troubleBand(state: Pick<ZoneState, "voyage" | "options" | "sizedFor">, n: number): string[] {
  if (!state.voyage || n < TROUBLE_N) return [];
  const planned = troublePlan(seaOf(state.voyage))[n - TROUBLE_N];
  return planned ? groupKinds(planned.trouble.lead, Math.max(1, Math.min(6, state.sizedFor ?? state.options.party)), troubleSeed(state.voyage, n)) : [];
}

/**
 * On a voyage, the room has told the time: time at sea runs on (unless a fight holds the ship fast), with what
 * that brings (voyage/voyage.ts `passSea`): rocks against the hull, boarders over the rail, and in the end the
 * ship through her stretch or on the bottom.
 */
export function sail(ctx: Ctx, now: number): void {
  const { state } = ctx;
  const [v, voyage] = [state.options.voyage, state.voyage];
  if (!v || !voyage) return;
  const was = voyage.now;
  voyage.now = now;
  if (was === null || voyage.outcome || state.encounter) return;
  const passed = passSea(v, voyage, state.seed, Math.min(SEA_CATCHUP_MS, Math.max(0, now - was)));
  for (const { thing, hull } of passed.struck) ctx.events.push({ t: "hull_struck", n: thing.n, kind: thing.kind, hull });
  burstOut(ctx, passed.bursts);
  if (voyage.outcome === "sunk") {
    sunk(ctx);
    return;
  }
  // (Counted as come all the same with the dev switch on: turned off again, the sea does not send them all at once.)
  if (!state.calmSea) for (const event of passed.events) board(ctx, event);
  if (state.encounter || state.units.some((u) => u.side === "enemy" && !u.down) || !stretchRun(voyage)) return;
  comeThrough(ctx);
}

/** Through: the hold is shared out among the heroes aboard, and each is the better for the passage. */
export function comeThrough(ctx: Ctx): void {
  const { state } = ctx;
  if (!state.voyage) return;
  state.voyage.outcome = "through";
  payHold(ctx, VOYAGE_XP[0] + VOYAGE_XP[1] * state.options.tier + HAUL_XP * state.voyage.hold.length);
  ctx.events.push({ t: "voyage_over", outcome: "through" });
}

/** She has gone down: what was saved of the hold is shared out all the same; nobody is the better for the passage. */
export function sunk(ctx: Ctx): void {
  payHold(ctx, 0);
  ctx.events.push({ t: "voyage_over", outcome: "sunk" });
}

/**
 * Powder gone up (voyage.ts `burst`): told, each blast; a raiders' raft caught in one is sunk with all hands, and
 * paid for as a cannon's would be; and she goes down if it holed her through.
 */
export function burstOut(ctx: Ctx, bursts: Burst[]): void {
  const { state } = ctx;
  for (const b of bursts) {
    ctx.events.push({ t: "blew_up", n: b.n, kind: b.kind, x: b.x, y: b.y, hull: b.hull, caught: b.caught, ...(b.broke.length > 0 ? { broke: b.broke.map((p) => p.n) } : {}) });
    for (const n of b.caught) payBand(ctx, n);
  }
  if (bursts.length > 0 && state.voyage && founder(state.voyage)) sunk(ctx);
}

/** Thing `n` adrift sunk before it met her: if it carried a band (a raiders' raft), each hero is paid what that band would have been worth beaten on the deck. The xp paid. */
export function payBand(ctx: Ctx, n: number): number {
  const { state } = ctx;
  const band = troubleBand(state, n);
  const xp = Math.round(band.reduce((sum, kind) => sum + (ENEMIES[kind]?.xp ?? 0), 0) * (state.options.rings ? enemyXpShare(state.options.tier) : 1));
  if (xp <= 0) return 0;
  for (const h of state.units.filter((u) => u.side === "hero" && !u.controller)) {
    ctx.effects.push({ type: "grant", heroId: h.id, xp, resources: {} });
    ctx.events.push({ t: "spoils", id: h.id, xp, resources: {} });
  }
  return xp;
}

/** The hold shared out among the heroes aboard, and so much experience each besides. Nothing is paid of nothing. */
function payHold(ctx: Ctx, xp: number): void {
  const { state } = ctx;
  const heroes = state.units.filter((u) => u.side === "hero" && !u.controller && !u.summon);
  const share = holdShare(state.voyage!, heroes.length);
  if (xp <= 0 && share.gold <= 0 && Object.keys(share.resources).length === 0) return;
  for (const hero of heroes) {
    ctx.effects.push({ type: "grant", heroId: hero.id, xp, resources: share.resources, ...(share.gold > 0 ? { gold: share.gold } : {}) });
    ctx.events.push({ t: "spoils", id: hero.id, xp, resources: share.resources, ...(share.gold > 0 ? { gold: share.gold } : {}) });
  }
}

/**
 * Trouble that met her comes aboard (voyage/trouble.ts): a band over the rail onto the deck where its raft struck; or
 * creatures surfacing in the water beside the hull where they met her, as near the deck as there is room. Either way,
 * a fight with whoever is aboard.
 */
export function board(ctx: Ctx, event: SeaEvent): void {
  const { state } = ctx;
  const [v, voyage] = [state.options.voyage!, state.voyage!];
  const heroes = state.units.filter((u) => u.side === "hero" && !u.down);
  if (heroes.length === 0) return;
  const kinds = groupKinds(event.lead, Math.max(1, Math.min(6, state.sizedFor ?? state.options.party)), event.seed);
  const deck = state.map.tiles.filter((t) => onDeck(v, t)).map((t) => ({ q: t.q, r: t.r }));
  const nearDeck = (p: HexPos) => Math.min(...deck.map((d) => hexDistance(d, p)));
  const far = (p: HexPos) => Math.min(...heroes.map((h) => hexDistance(h.pos, p)));
  // Where it met her, in her frame: they come aboard there, over the rail it struck or up out of the water beside it.
  const met = (p: HexPos) => {
    const f = shipFrame(v, p);
    return Math.hypot(f.x - event.x, f.y - event.y);
  };
  const free =
    event.what === "board"
      ? deck.filter((t) => !unitAt(state, t)).sort((a, b) => met(a) - met(b) || far(b) - far(a) || a.r - b.r || a.q - b.q)
      : // Right beside the hull (and, failing room, a hex further out), where it met her.
        state.map.tiles
          .filter((t) => t.biome === "water" && !unitAt(state, t) && nearDeck(t) <= Math.max(2, ...kinds.map((k) => ENEMIES[k]?.offshore ?? 1)))
          .map((t) => ({ q: t.q, r: t.r }))
          .sort((a, b) => nearDeck(a) - nearDeck(b) || met(a) - met(b) || a.r - b.r || a.q - b.q);
  const id = `${event.what}${voyage.boarded}`;
  state.groups[id] = { alerted: false };
  const came: string[] = [];
  const taken: HexPos[] = [];
  for (const kind of kinds) {
    // Not side by side when they surface: one to a stretch of the rail, where there is room. A great one comes up as far
    // off her side as it says (EnemyDef `offshore`), or as near that as there is water.
    const off = event.what === "surface" ? (ENEMIES[kind]?.offshore ?? 1) : 0;
    const spots = off > 1 ? [...free].sort((a, b) => Math.abs(nearDeck(a) - off) - Math.abs(nearDeck(b) - off) || met(a) - met(b)) : free;
    const at = spots.find((p) => !taken.some((t) => sameHex(t, p)) && (event.what === "board" || taken.every((t) => hexDistance(t, p) >= 3))) ?? spots.find((p) => !taken.some((t) => sameHex(t, p)));
    if (!at) break;
    taken.push(at);
    const unit = enemyUnit(state, kind, at, id);
    state.units.push(unit);
    came.push(unit.id);
  }
  if (came.length === 0) return;
  ctx.events.push({ t: "boarded", group: id, units: came, what: event.what });
  engage(ctx, [id], { kind: "seen", by: heroes[0].id });
}
