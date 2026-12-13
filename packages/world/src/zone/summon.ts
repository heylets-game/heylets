// Creatures called into a fight: by a hero (Summon Sea Turtle, Summon Sunken
// Sailors), or by an enemy calling more of its own kind (a Broodmother's Brood
// Swarm, callKin). Each goes on its caller's initiative: it stands right after
// them in the order, and takes its own turn as soon as theirs is over. A hero's
// is on their side, played by their player. It is gone when it falls, when the
// fight is over, and (a hero's) when its caller makes the same call again
// (what they called by it before goes: a Druid's snake and turtle can stand
// together); it never walks the map out of a fight, and an enemy's is worth
// nothing when it falls: no XP, nothing to search.

import { hexDistance, hexNeighbors, posKey, type HexPos, type StatKey, type Stats } from "@heylets/core";
import { ENEMIES } from "../content";
import { tileAt } from "../map";
import { growthOf, pooled, summonHp, type AbilityScale } from "./abilityscale";
import { traitAdds } from "../gear/traits";
import type { Ctx } from "./engine";
import { HEX_ROOM, blockerAt, extraOf, isDead, sameHex, solid, span, spanAt, unitAt, unitsAt } from "./geometry";
import { SUMMON_AP_TURN, SUMMONS, SUMMON_CALLS, type SummonCall, type SummonCalls, type Tactic } from "./kit";
import { enemyHp, enemyTierOf, unitTier } from "./enemystats";
import { statOf } from "./rules";
import { statsFrom } from "../progression";
import type { KinCall } from "./enemyabilities";
import { modsOf } from "./mods";
import type { Rng } from "../rng";
import { enterSurface, harms } from "./surfaces";
import type { Unit, ZoneState } from "./types";
import { enterWeather } from "./weather";

/** An enemy's HP at full health, for its kind at this tier on this map. */
export const enemyMaxHp = (state: ZoneState, kind: string, tier: number): number => Math.round(enemyHp(kind, tier) * modsOf(state.options).hp);

/** An enemy of this kind standing at `pos` in `group`, at the map's tier or at `tier`. */
export function enemyUnit(state: ZoneState, kind: string, pos: HexPos, group: string, tier = state.options.tier): Unit {
  const hp = enemyMaxHp(state, kind, tier);
  return {
    id: `e${++state.seq}`,
    side: "enemy",
    name: ENEMIES[kind].name,
    kind,
    level: 0,
    tier: enemyTierOf(tier),
    pos,
    hp,
    maxHp: hp,
    // Its own copy of what its kind starts with: one enemy can be given more, or fewer, than the rest.
    abilities: [...(ENEMIES[kind].abilities ?? [])],
    conditions: [],
    down: false,
    cooldowns: {},
    items: {},
    group,
    home: pos,
  };
}

/** The creatures `by` has called that are still about. */
export const summonsOf = (state: ZoneState, by: string): Unit[] => state.units.filter((u) => u.summon?.by === by);

/** What `call` sends away as it is made: whatever its caller called before by the same call (a new snake, the old snake; not the turtle). */
const replacedBy = (state: ZoneState, caller: Unit, call: SummonCall): Unit[] => summonsOf(state, caller.id).filter((u) => SUMMON_CALLS[call].includes(u.kind));

/** Take a called creature off the map, and out of the fight's order and turn. */
export function dismiss(ctx: Ctx, unit: Unit): void {
  const { state } = ctx;
  state.units = state.units.filter((u) => u.id !== unit.id);
  const enc = state.encounter;
  if (enc) {
    enc.order = enc.order.filter((id) => id !== unit.id);
    enc.acting = enc.acting.filter((id) => id !== unit.id);
    enc.done = enc.done.filter((id) => id !== unit.id);
    enc.reacted = enc.reacted.filter((id) => id !== unit.id);
    delete enc.budgets[unit.id];
    delete enc.init[unit.id];
  }
  ctx.events.push({ t: "dismissed", id: unit.id });
}

/**
 * Where each creature of a call would stand, aimed at `at` by `caller`: the first on `at`, each one after on the open hex
 * beside it nearest the caller. A big one (SummonDef `size`) has its anchor there, and needs every hex it would stand on
 * open. What the caller called before by the same call is about to go (replacedBy), so the hexes it holds count as open.
 * Null if any of them has nowhere to stand.
 */
export function summonSpots(state: ZoneState, caller: Unit, call: SummonCall, at: HexPos): HexPos[] | null {
  const leaving = new Set(replacedBy(state, caller, call).map((u) => u.id));
  const open = (p: HexPos) => {
    const tile = tileAt(state.map, p);
    const there = unitAt(state, p);
    return !!tile && !solid(tile) && !blockerAt(state, p) && (!there || leaving.has(there.id));
  };
  // Every hex it would stand on open, and none of them one another of the same call stands on.
  const taken: HexPos[] = [];
  const fits = (p: HexPos, kind: string) => spanAt(p, SUMMONS[kind]?.size ?? 1).every((h) => open(h) && !taken.some((t) => sameHex(t, h)));
  const spots: HexPos[] = [];
  for (let i = 0; i < SUMMON_CALLS[call].length; i++) {
    const spot =
      i === 0
        ? fits(at, SUMMON_CALLS[call][0]) ? at : undefined
        : hexNeighbors(at, state.map.grid)
            .filter((p) => fits(p, SUMMON_CALLS[call][i]))
            .sort((a, b) => hexDistance(a, caller.pos) - hexDistance(b, caller.pos) || a.q - b.q || a.r - b.r)[0];
    if (!spot) return null;
    spots.push(spot);
    taken.push(...spanAt(spot, SUMMONS[SUMMON_CALLS[call][i]]?.size ?? 1));
  }
  return spots;
}

/**
 * The creatures of a call, for `caller`, aimed at `at` (checked already: summonSpots has room for them all). Whatever the caller
 * called before is sent away first. They go into the order just after the caller, on their initiative, in the order called,
 * and if the caller's turn is underway each has one too, starting now. What it asks a save of is at its caller's DC: the
 * caller's gear's `save_dc` goes with it.
 */
export function summonCall(ctx: Ctx, caller: Unit, call: SummonCall, at: HexPos, calls: SummonCalls = {}): Unit[] {
  const { state } = ctx;
  const spots = summonSpots(state, caller, call, at) ?? [];
  for (const old of replacedBy(state, caller, call)) dismiss(ctx, old);
  const called: Unit[] = [];
  SUMMON_CALLS[call].forEach((kind, i) => {
    const pos = spots[i];
    if (!pos) return;
    const def = SUMMONS[kind];
    const { hp, stats } = calledAs(caller, kind, calls[kind]);
    const unit: Unit = {
      id: `t${++state.seq}`,
      side: caller.side,
      name: def.name,
      kind,
      level: caller.level,
      pos: { q: pos.q, r: pos.r },
      hp,
      maxHp: hp,
      stats,
      defence: def.defence,
      abilities: [...def.abilities],
      conditions: [],
      down: false,
      cooldowns: {},
      items: {},
      ...calledExtras(caller),
      controller: caller.controller ?? caller.id,
      summon: { by: caller.id },
      // A swimmer: each AP takes it `swim` hexes further over water, so a step there costs that share of one.
      ...(def.swim ? { waterStep: def.move / (def.move + def.swim) } : {}),
    };
    state.units.push(unit);
    ctx.events.push({ t: "summoned", id: unit.id, by: caller.id, at: { ...unit.pos } });
    joinBehind(ctx, caller, unit, called.length, def.move);
    called.push(unit);
  });
  arrive(ctx, called);
  return called;
}

/**
 * What a creature takes from its caller's gear and passives besides its numbers: what they add to the save DC its
 * abilities ask, and to its attacks' rolls to hit. None when they add nothing.
 */
export function calledExtras(caller: Pick<Unit, "extras">): Pick<Unit, "extras"> {
  const extras = { ...(extraOf(caller, "save_dc") ? { save_dc: extraOf(caller, "save_dc") } : {}), ...(extraOf(caller, "to_hit") ? { to_hit: extraOf(caller, "to_hit") } : {}) };
  return Object.keys(extras).length > 0 ? { extras } : {};
}

/** What a creature called by a hero is given by its caller (calledAs). */
export interface CalledAs {
  /** Its max HP, and what it is before the caller's gear makes it hardier (`own`). */
  hp: number;
  own: number;
  /** What `own` is made from: a share of the caller's max HP (`ofCaller`), or its kind's HP and what the caller's stats grow it by (`growth`, each scale's, not rounded). */
  ofCaller?: number;
  growth: { scale: AbilityScale; n: number }[];
  /** What the caller's gear adds to its HP and its blows, in percent (TraitDef `adds` summon_pct: Summoner). */
  summonPct: number;
  /** What it grows with: the caller's stats it is `passed`, every other one 0. It has none of its own. */
  stats: Stats;
  passed: readonly StatKey[];
}

/**
 * The numbers a creature of `kind` is called with by `caller`, given `given` by the spell (a `callAlly` effect's
 * `calls`): the caller's stats it takes in place of its own, and its HP grown with them, not with their level (its
 * attacks grow with the stats it now has); or a share of the caller's max HP (`ofCaller`), in place of its own grown:
 * as hardy as they are, whatever their gear. The caller's gear makes it hardier (Summoner). What summonCall calls it
 * with, and what an ability's breakdown shows of it.
 */
export function calledAs(caller: Pick<Unit, "stats" | "level" | "maxHp" | "traits" | "conditions">, kind: string, given?: SummonCalls[string]): CalledAs {
  const def = SUMMONS[kind];
  const ofCaller = given?.ofCaller;
  const growth = ofCaller !== undefined ? [] : pooled((given?.grows ?? []).filter((s) => s.what === "hp")).map((scale) => ({ scale, n: growthOf(scale, caller, def.hp) }));
  const own = ofCaller !== undefined ? caller.maxHp * ofCaller : def.hp + summonHp(caller, given?.grows, def.hp);
  const summonPct = traitAdds(caller, "summon_pct");
  const hp = Math.max(1, Math.floor(own * (1 + summonPct / 100) + 1e-9));
  // No stats of its own: only those its spell passes from its caller, for its attacks and HP to grow with.
  const stats = statsFrom(() => 0);
  for (const k of given?.passes ?? []) stats[k] = statOf(caller, k);
  return { hp, own, ...(ofCaller !== undefined ? { ofCaller } : {}), growth, summonPct, stats, passed: given?.passes ?? [] };
}

/**
 * A creature just called goes into the fight's order just behind its caller, on their initiative, after the `before`
 * called with it; if the caller's turn is underway (and turns are shared, as in the tests), it has one too, starting now.
 */
function joinBehind(ctx: Ctx, caller: Unit, unit: Unit, before: number, stride: number): void {
  const enc = ctx.state.encounter;
  if (!enc || !enc.order.includes(caller.id)) return;
  enc.order.splice(enc.order.indexOf(caller.id) + 1 + before, 0, unit.id);
  enc.init[unit.id] = enc.init[caller.id];
  if (enc.tie?.[caller.id] !== undefined) enc.tie[unit.id] = enc.tie[caller.id] - 0.01 * (1 + before);
  // (The tests' switch for shared turns: called in the middle of its caller's turn, it shares what is left of it.)
  if (ctx.state.shareTurns && enc.acting.includes(caller.id)) {
    enc.acting.push(unit.id);
    enc.budgets[unit.id] = { ap: SUMMON_AP_TURN, move: 0, stride, disengaged: false };
  }
}

/** Those just called meet the ground and the weather where they stand. */
function arrive(ctx: Ctx, called: Unit[]): void {
  for (const unit of called) if (!enterSurface(ctx, unit) && !unit.down) enterWeather(ctx, unit);
}

/**
 * Where an enemy calling more of its side (EnemyDef ability `summon`) would put them: hexes beside it (any of its
 * hexes, for a big one) with nobody on them, or as many of the kind called as the call `share`s (and room for one more),
 * one to a hex: empty ones first, then ground that does no harm, then nearest its anchor. As many as there are, up to
 * the call's `count`, and only as many more as keep those it called standing to its `most`.
 */
export function kinSpots(state: ZoneState, caller: Unit, call: KinCall, from: HexPos = caller.pos): HexPos[] {
  const out = summonsOf(state, caller.id).filter((u) => !u.down && u.kind === call.kind).length;
  const count = Math.min(call.count, call.most === undefined ? Infinity : Math.max(0, call.most - out));
  if (count <= 0) return [];
  if (call.onto) return flungSpots(state, caller, call.onto.reach, from).slice(0, count);
  const mine = span(caller, from);
  const seen = new Set(mine.map(posKey));
  const open: HexPos[] = [];
  /** How many stand on each hex looked at already. */
  const crowd = new Map<string, number>();
  for (const p of mine.flatMap((h) => hexNeighbors(h, state.map.grid))) {
    const key = posKey(p);
    if (seen.has(key)) continue;
    seen.add(key);
    const tile = tileAt(state.map, p);
    if (!tile || solid(tile) || blockerAt(state, p)) continue;
    const there = unitsAt(state, p).filter((u) => !isDead(u) && u.id !== caller.id);
    const shared = there.length > 0 && there.length <= (call.share ?? 0) && there.every((u) => !u.down && u.side === caller.side && u.kind === call.kind);
    if (there.length === 0 || (shared && there.length < HEX_ROOM)) open.push(p);
    crowd.set(key, there.length);
  }
  // Ground that would hurt what is called (not what calls it).
  const harmful = (p: HexPos) => (harms({ side: caller.side, kind: call.kind }, state.surfaces[posKey(p)]?.kind) ? 1 : 0);
  const held = (p: HexPos) => crowd.get(posKey(p)) ?? 0;
  return open.sort((a, b) => held(a) - held(b) || harmful(a) - harmful(b) || hexDistance(a, from) - hexDistance(b, from) || a.q - b.q || a.r - b.r).slice(0, count);
}

/**
 * Where what it flings can land (KinCall `onto`): open hexes of dry ground within `reach` of it, in a set order (row,
 * then column); with `rng`, shuffled, so each lands anywhere there is room.
 */
function flungSpots(state: ZoneState, caller: Unit, reach: number, from: HexPos, rng?: Rng): HexPos[] {
  const open = state.map.tiles
    .filter((t) => t.biome !== "water" && !solid(t) && hexDistance(t, from) <= reach && !blockerAt(state, t) && unitsAt(state, t).every((u) => isDead(u)))
    .map((t) => ({ q: t.q, r: t.r }))
    .sort((a, b) => a.r - b.r || a.q - b.q);
  if (rng) for (let i = open.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [open[i], open[j]] = [open[j], open[i]];
  }
  return open;
}

/**
 * An enemy calls more of its side (a Broodmother's Brood Swarm): the call's `count` of its `kind`, at its level, in its
 * group, on open hexes beside it (kinSpots: fewer if there is no room, or it has its `most` out). Each goes in the
 * order just behind it (joinBehind).
 */
export function callKin(ctx: Ctx, caller: Unit, call: KinCall): Unit[] {
  const { state } = ctx;
  const kind = call.kind;
  if (!ENEMIES[kind]) return [];
  const called: Unit[] = [];
  // Flung (KinCall `onto`): each lands where the dice say, among the open hexes it can reach.
  const spots = call.onto ? flungSpots(state, caller, call.onto.reach, caller.pos, ctx.rng).slice(0, kinSpots(state, caller, call).length) : kinSpots(state, caller, call);
  for (const pos of spots) {
    const unit = enemyUnit(state, kind, { q: pos.q, r: pos.r }, caller.group ?? "", unitTier(caller));
    unit.summon = { by: caller.id };
    state.units.push(unit);
    ctx.events.push({ t: "summoned", id: unit.id, by: caller.id, at: { ...unit.pos } });
    joinBehind(ctx, caller, unit, called.length, ENEMIES[kind].move);
    called.push(unit);
  }
  arrive(ctx, called);
  return called;
}
