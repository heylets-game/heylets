// The shown state: everything about a map that is drawn, as it stood at one moment of what is being played out.
//
// The server answers an action with where everything ended up and the events that got it there. The screen plays the
// events out one at a time, so for a while what is on it is behind the truth. All of what is drawn is read from a
// `Shown`, moved on by each event as that event is seen (applyEvent), and never from the truth: see docs/shown-state.md.

import { posKey, type HexPos } from "@heylets/core";
import type { Poi } from "../map";
import { LOSES_TURN, ruleOf } from "./conditions";
import { crateHp } from "./crates";
import type { Ctx } from "./engine";
import { formOf } from "./forms";
import { inFight } from "./geometry";
import { TORCH_GROUND_ROUNDS, TORCH_HELD_ROUNDS, WEATHER } from "./kit";
import { getUp, removeCondition, syncDrainedHp, UNTIMED_KEEPS } from "./unitstate";
import type { Encounter, GroundSurface, LootSpot, Seats, Unit, UnitCondition, Weather, ZoneEvent, ZoneState, ZoneView } from "./types";

export interface Shown {
  units: Unit[];
  surfaces: Record<string, GroundSurface>;
  weather: Weather[];
  /** Torches lying lit on the ground, by hex. */
  lights: NonNullable<ZoneView["lights"]>;
  /** Which bands have noticed the party. */
  groups: ZoneView["groups"];
  encounter: Encounter | null;
  loot: LootSpot[];
  /** Who in the fight the dark hides. */
  dark: string[];
  pois: Poi[];
}

/** What is drawn of a state, once all that led to it has been seen. It shares the state's own objects: clone it before changing it. */
export const shownOf = (view: ZoneView): Shown => ({
  units: view.units,
  surfaces: view.surfaces,
  weather: view.weather ?? [],
  lights: view.lights ?? {},
  groups: view.groups,
  encounter: view.encounter,
  loot: view.loot ?? [],
  dark: view.dark ?? [],
  pois: view.map.pois,
});

/**
 * The parts of a unit that are drawn, and so all a `changed` carries of one: never its sheet, items or cooldowns.
 * (`hpDrained` is not itself drawn, but max HP is worked out from it as a drain goes on or comes off: applyEvent.)
 */
const DRAWN = ["pos", "hp", "maxHp", "hpDrained", "down", "lost", "under", "torch", "conditions"] as const;

// ---------- moving it on ----------

type Ev<T extends ZoneEvent["t"]> = Extract<ZoneEvent, { t: T }>;
type Rule<T extends ZoneEvent["t"]> = ((shown: Shown, ev: Ev<T>, then: ZoneView) => void) | null;

const unitIn = (shown: Shown, id: string) => shown.units.find((u) => u.id === id);

/**
 * A unit the picture did not have, put into it: as the update ends it, and (`fresh`: it has only just come into it)
 * unhurt with nothing on it, so what then happens to it is not counted twice. Returns the unit, new or already there.
 */
function bring(shown: Shown, then: ZoneView, id: string, fresh?: Partial<Unit>): Unit | undefined {
  const here = unitIn(shown, id);
  if (here) return here;
  const src = then.units.find((u) => u.id === id);
  if (!src) return undefined;
  const unit: Unit = { ...structuredClone(src), ...fresh };
  shown.units.push(unit);
  return unit;
}
const untouched = (u: Unit | undefined): Partial<Unit> => (u ? { hp: u.maxHp, down: false, conditions: [], lost: undefined, under: undefined } : {});
const arrives = (shown: Shown, then: ZoneView, id: string) => bring(shown, then, id, untouched(then.units.find((u) => u.id === id)));

function move(shown: Shown, then: ZoneView, id: string, to: HexPos): void {
  const unit = arrives(shown, then, id);
  if (unit) unit.pos = { ...to };
}

/** The order of the fight, as an event that brought someone into it says it was. A fight not yet on in the picture is on now. */
function seat(shown: Shown, seats: Seats | undefined): void {
  if (!seats) return;
  const enc = (shown.encounter ??= { round: 1, order: [], init: {}, acting: [], done: [], budgets: {}, reacted: [], turnNo: 0, deadline: null });
  enc.order = [...seats.order];
  enc.init = { ...seats.init };
  if (seats.tie) enc.tie = { ...seats.tie };
  if (enc.fled) enc.fled = enc.fled.filter((id) => !enc.order.includes(id));
}

/** One thing to loot, as the update ends it: there, changed, or gone. */
function syncSpot(shown: Shown, then: ZoneView, id: string): void {
  const now = then.loot?.find((s) => s.id === id);
  const at = shown.loot.findIndex((s) => s.id === id);
  if (now && at >= 0) shown.loot[at] = structuredClone(now);
  else if (now) shown.loot.push(structuredClone(now));
  else if (at >= 0) shown.loot.splice(at, 1);
}

const sameHexes = (a: readonly HexPos[], b: readonly HexPos[]) => a.length === b.length && a.every((p, i) => p.q === b[i].q && p.r === b[i].r);

/** What a condition event only names, and is read off the unit as the update ends: who laid it, its numbers, its stacks. */
const TOLD_LATER = ["at", "by", "carried", "look", "joined", "joinedOwn", "surge", "stacks", "parts", "kept", "until"] as const;

function condition(shown: Shown, ev: Ev<"condition">, then: ZoneView): void {
  const unit = unitIn(shown, ev.target);
  if (!unit) return;
  let held = unit.conditions.find((c) => c.kind === ev.kind);
  if (ev.spent) {
    // One use of it spent (a lucky roll, a Frenzied attack): its number counts down, and goes with the last.
    if (!held) return;
    if (ev.amount) {
      held.amount = ev.amount;
      held.rounds = ev.rounds;
    } else removeCondition(unit, ev.kind);
    return;
  }
  const rule = ruleOf(ev.kind);
  for (const gone of rule.clears ?? []) removeCondition(unit, gone);
  if (!held) {
    held = { kind: ev.kind, rounds: ev.rounds };
    unit.conditions.push(held);
  } else held.rounds = Math.max(held.rounds, ev.rounds);
  // One that piles up is not kept in turns (engine.ts inflict).
  if (rule.piles) held.rounds = UNTIMED_KEEPS;
  if (ev.amount !== undefined) held.amount = ev.amount;
  // Fettered again somewhere else: its chain goes to the new spot.
  if (ev.at) held.at = { ...ev.at };
  const later = then.units.find((u) => u.id === ev.target)?.conditions.find((c) => c.kind === ev.kind);
  if (later) for (const key of TOLD_LATER) {
    if (later[key] === undefined) delete held[key];
    else Object.assign(held, { [key]: structuredClone(later[key]) });
  }
  // A drain of Vitality takes max HP with it.
  syncDrainedHp(unit);
}

function changed(shown: Shown, ev: Ev<"changed">, then: ZoneView): void {
  for (const [id, fields] of Object.entries(ev.units ?? {})) {
    // No place at all: it is off the map (cleared away, or its player gone). What it left to search is there now.
    if (fields.pos === null) {
      shown.units = shown.units.filter((u) => u.id !== id);
      if (then.loot?.some((s) => s.id === id)) syncSpot(shown, then, id);
      continue;
    }
    const unit = bring(shown, then, id);
    if (!unit) continue;
    for (const key of DRAWN) {
      if (!(key in fields)) continue;
      // Gone is sent as null, since JSON drops what is undefined.
      if (fields[key] === null || fields[key] === undefined) delete unit[key as "torch" | "lost" | "under" | "hpDrained"];
      else Object.assign(unit, { [key]: structuredClone(fields[key]) });
    }
  }
  for (const [key, surface] of Object.entries(ev.surfaces ?? {})) {
    if (surface) shown.surfaces[key] = structuredClone(surface);
    else delete shown.surfaces[key];
  }
  if (ev.weather) shown.weather = structuredClone(ev.weather);
  for (const [key, light] of Object.entries(ev.lights ?? {})) {
    if (light) shown.lights[key] = { ...light };
    else delete shown.lights[key];
  }
  for (const [id, group] of Object.entries(ev.groups ?? {})) shown.groups[id] = { ...shown.groups[id], ...group };
}

/**
 * What each event changes of what is drawn; null: nothing. Every kind of event has its line here, so a new one does not
 * compile until someone has said what it does to the picture.
 */
const RULES: { [T in ZoneEvent["t"]]: Rule<T> } = {
  changed,
  moved: (shown, ev, then) => move(shown, then, ev.id, ev.path[ev.path.length - 1]),
  jumped: (shown, ev, then) => move(shown, then, ev.id, ev.to),
  blinked: (shown, ev, then) => move(shown, then, ev.id, ev.to),
  dived: (shown, ev, then) => move(shown, then, ev.id, ev.to),
  shoved: (shown, ev, then) => {
    if (ev.to) move(shown, then, ev.target, ev.to);
  },
  dragged: (shown, ev, then) => {
    move(shown, then, ev.id, ev.path[ev.path.length - 1]);
    move(shown, then, ev.target, ev.trail[ev.trail.length - 1]);
  },
  sunk: (shown, ev) => {
    // An enemy that goes in is not seen again.
    const unit = unitIn(shown, ev.id);
    if (unit?.side === "enemy") unit.lost = ev.pit;
  },
  seen: (shown, ev) => {
    const unit = unitIn(shown, ev.id);
    if (unit) removeCondition(unit, "unseen");
  },
  stood: (shown, ev) => {
    const unit = unitIn(shown, ev.id);
    for (const c of unit?.conditions.filter((c) => ruleOf(c.kind).flattens) ?? []) removeCondition(unit!, c.kind);
  },
  skip: (shown, ev) => {
    const unit = unitIn(shown, ev.id);
    if (unit) for (const c of LOSES_TURN) removeCondition(unit, c);
  },
  condition,
  hit: (shown, ev) => {
    const unit = unitIn(shown, ev.target);
    if (!unit) return;
    unit.hp = Math.max(0, unit.hp - ev.amount);
    // The shield takes what it can, then a form's own HP the rest (as the rules do: engine.ts damage).
    let left = ev.blocked ?? 0;
    for (const held of [unit.conditions.find((c) => c.kind === "bolstered"), formOf(unit)]) {
      if (!held || left <= 0) continue;
      const took = Math.min(held.amount ?? 0, left);
      held.amount = (held.amount ?? 0) - took;
      left -= took;
      if (!held.amount) removeCondition(unit, held.kind);
    }
  },
  heal: (shown, ev) => {
    const unit = unitIn(shown, ev.target);
    if (unit) unit.hp = Math.min(unit.maxHp, unit.hp + ev.amount);
  },
  tick: (shown, ev) => {
    const unit = unitIn(shown, ev.target);
    if (unit) unit.hp = Math.max(0, unit.hp - ev.amount);
  },
  down: (shown, ev) => {
    const unit = unitIn(shown, ev.id);
    if (!unit) return;
    Object.assign(unit, { down: true, hp: 0, conditions: [], ...(ev.into ? { under: ev.into } : {}) });
    syncDrainedHp(unit);
  },
  up: (shown, ev) => {
    const unit = unitIn(shown, ev.id);
    if (unit) getUp(unit);
  },
  surface: (shown, ev, then) => {
    for (const p of ev.hexes) {
      const key = posKey(p);
      const real = then.surfaces[key];
      if (!ev.kind) delete shown.surfaces[key];
      else shown.surfaces[key] = real?.kind === ev.kind ? structuredClone(real) : { kind: ev.kind, rounds: 1, by: null };
    }
  },
  weather: (shown, ev, then) => {
    const { kind, by, hexes } = ev;
    const ends = then.weather ?? [];
    if (!kind) {
      const stays = (w: Weather) => ends.some((o) => o.kind === w.kind && o.by === w.by && sameHexes(o.hexes, w.hexes));
      const gone = shown.weather.filter((w) => w.by === by && sameHexes(w.hexes, hexes));
      const going = gone.filter((w) => !stays(w));
      const off = going.length > 0 ? going : gone.slice(0, 1);
      shown.weather = shown.weather.filter((w) => !off.includes(w));
      return;
    }
    const made = ends.find((w) => w.kind === kind && w.by === by && sameHexes(w.hexes, hexes));
    const side = unitIn(shown, by)?.side ?? "hero";
    shown.weather.push(made ? structuredClone(made) : { kind, hexes: structuredClone(hexes), rounds: WEATHER[kind].rounds, by, side, touched: {} });
  },
  detonated: (shown, ev) => {
    const at = shown.weather.findIndex((w) => w.kind === ev.kind && w.by === ev.by && sameHexes(w.hexes, ev.hexes));
    if (at >= 0) shown.weather.splice(at, 1);
  },
  light: (shown, ev, then) => {
    const key = posKey(ev.at);
    if (ev.on) shown.lights[key] = { ...(then.lights?.[key] ?? { rounds: TORCH_GROUND_ROUNDS, by: null }) };
    else delete shown.lights[key];
  },
  lit: (shown, ev) => {
    const unit = unitIn(shown, ev.id);
    if (unit) unit.torch = TORCH_HELD_ROUNDS;
  },
  torch_out: (shown, ev) => {
    delete unitIn(shown, ev.id)?.torch;
  },
  torch_stowed: (shown, ev) => {
    delete unitIn(shown, ev.id)?.torch;
  },
  took_torch: (shown, ev, then) => {
    const unit = unitIn(shown, ev.id);
    if (unit && !ev.stowed) unit.torch = then.units.find((u) => u.id === ev.id)?.torch ?? TORCH_HELD_ROUNDS;
  },
  alert: (shown, ev, then) => {
    shown.groups[ev.group] = { ...shown.groups[ev.group], alerted: true };
    for (const id of ev.units) arrives(shown, then, id);
    seat(shown, ev.seats);
  },
  roused: (shown, ev) => {
    for (const g of ev.groups) shown.groups[g] = { ...shown.groups[g], alerted: true };
  },
  fight_start: (shown, ev, then) => {
    for (const id of ev.units) arrives(shown, then, id);
    seat(shown, ev.seats);
  },
  fight_join: (shown, ev, then) => {
    arrives(shown, then, ev.id);
    seat(shown, ev.seats);
  },
  round: (shown, ev) => {
    if (shown.encounter) shown.encounter.round = ev.n;
  },
  began: (shown, ev) => {
    const enc = shown.encounter;
    if (!enc) return;
    enc.acting = [ev.id];
    enc.done = [];
    if (ev.turnNo !== undefined) enc.turnNo = ev.turnNo;
  },
  turn: (shown, ev) => {
    const enc = shown.encounter;
    if (!enc) return;
    enc.acting = [...ev.ids];
    enc.done = [];
    if (ev.turnNo !== undefined) enc.turnNo = ev.turnNo;
  },
  fled: (shown, ev) => {
    const enc = shown.encounter;
    if (!enc) return;
    enc.order = enc.order.filter((id) => id !== ev.id);
    enc.acting = enc.acting.filter((id) => id !== ev.id);
    enc.done = enc.done.filter((id) => id !== ev.id);
    enc.fled = [...(enc.fled ?? []), ev.id];
  },
  fight_end: (shown, _ev, then) => {
    shown.encounter = null;
    // Those who fell lie where they fell, to be searched.
    shown.loot = structuredClone(then.loot ?? []);
  },
  summoned: (shown, ev, then) => {
    const src = then.units.find((u) => u.id === ev.id);
    // In the picture from now, on the hex it was called to; its walk from there, if it takes a turn in this, is told after.
    bring(shown, then, ev.id, { ...untouched(src), pos: { ...ev.at } });
    seat(shown, ev.seats);
  },
  dismissed: (shown, ev) => {
    shown.units = shown.units.filter((u) => u.id !== ev.id);
    const enc = shown.encounter;
    if (!enc) return;
    enc.order = enc.order.filter((id) => id !== ev.id);
    enc.acting = enc.acting.filter((id) => id !== ev.id);
    enc.done = enc.done.filter((id) => id !== ev.id);
    delete enc.init[ev.id];
  },
  joined: (shown, ev, then) => {
    bring(shown, then, ev.id);
  },
  boarded: (shown, ev, then) => {
    for (const id of ev.units) arrives(shown, then, id);
  },
  bell_goer: (shown, ev) => {
    if (shown.encounter) shown.encounter.bell = { rolled: shown.encounter.round, goer: ev.id };
  },
  bell: (shown, ev) => clear(shown, ev.poi),
  foraged: (shown, ev) => clear(shown, ev.poi),
  door: (shown, ev) => {
    if (ev.how !== "held") clear(shown, ev.poi);
  },
  opened: (shown, ev, then) => {
    clear(shown, ev.poi);
    syncSpot(shown, then, ev.poi);
  },
  crate_hit: (shown, ev) => {
    const box = shown.pois.find((p) => p.id === ev.poi);
    if (box) box.hp = Math.max(0, crateHp(box) - ev.amount);
  },
  crate_broken: (shown, ev, then) => {
    const box = shown.pois.find((p) => p.id === ev.poi);
    if (box) Object.assign(box, { cleared: true, hp: 0 });
    syncSpot(shown, then, ev.poi);
  },
  // (A body is searched with those beside it, and a party's share is one for them all: the lot as it ends.)
  looked: (shown, _ev, then) => {
    shown.loot = structuredClone(then.loot ?? []);
  },
  took: (shown, _ev, then) => {
    shown.loot = structuredClone(then.loot ?? []);
  },
  cleared_body: (shown, ev) => {
    shown.loot = shown.loot.filter((s) => s.id !== ev.spot);
  },
  bounty: (shown, ev, then) => {
    if (ev.spot) syncSpot(shown, then, ev.spot);
  },
  roll: null,
  miss: null,
  used: null,
  heavy: null,
  reaction: null,
  fell: null,
  held: null,
  reeled: null,
  laughed: null,
  vigor: null,
  choked: null,
  burst: null,
  spoils: null,
  paid: null,
  stowed: null,
  key: null,
  cleared: null,
  harpooned: null,
  steered: null,
  hull_struck: null,
  blew_up: null,
  cannon: null,
  patched: null,
  blasted: null,
  voyage_over: null,
  hull_crushed: null,
};

function clear(shown: Shown, poi: string): void {
  const found = shown.pois.find((p) => p.id === poi);
  if (found) found.cleared = true;
}

/** What may move someone or light the dark, after which who in the fight it hides may be another. */
const SHIFTS: ReadonlySet<ZoneEvent["t"]> = new Set<ZoneEvent["t"]>(["moved", "jumped", "blinked", "dived", "shoved", "dragged", "sunk", "down", "up", "surface", "light", "lit", "torch_out", "torch_stowed", "took_torch", "alert", "fight_start", "fight_join", "began", "turn", "summoned", "dismissed", "fight_end", "changed"]);

/** Moves `shown` on by one event, in place. `then`: the state the whole update ends in, for what the event only names (a unit called up, a band's order). */
export function applyEvent(shown: Shown, ev: ZoneEvent, then: ZoneView): void {
  const rule = RULES[ev.t] as ((shown: Shown, ev: ZoneEvent, then: ZoneView) => void) | null;
  rule?.(shown, ev, then);
  if (SHIFTS.has(ev.t)) shown.dark = (then.dark ?? []).filter((id) => !!shown.encounter?.order.includes(id));
}

// ---------- what an event is told with ----------

/** The fight's order as it stands, to be told with whoever it was just made for (types.ts Seats). */
export const seatsOf = (enc: Encounter): Seats => ({ order: [...enc.order], init: { ...enc.init }, ...(enc.tie ? { tie: { ...enc.tie } } : {}) });

// ---------- telling what nothing else tells ----------

/** The same thing said the same way, whatever order its keys were set in. */
function stable(value: unknown): string {
  if (value === undefined) return "-";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  const o = value as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${k}:${stable(o[k])}`).join(",")}}`;
}

/** What is drawn of a condition: all of it but whether this turn's end counts against it, which only the rules ask. */
const drawnConditions = (conditions: readonly UnitCondition[]): string =>
  stable(
    [...conditions]
      .sort((a, b) => a.kind.localeCompare(b.kind))
      .map(({ fresh: _fresh, stacks, parts, ...c }) => ({ ...c, stacks: stacks?.map(({ fresh: _f, ...s }) => s), parts: parts?.map(({ fresh: _f, ...p }) => p) })),
  );

const drawnField = (unit: Unit, key: (typeof DRAWN)[number]): string => (key === "conditions" ? drawnConditions(unit.conditions) : stable(unit[key]));

/** What is drawn of a state that a `changed` can tell, copied out as it stands now. */
function snapshot(state: ZoneState) {
  const each = <V>(record: Record<string, V>, say: (v: V) => string = stable) => new Map(Object.entries(record).map(([k, v]) => [k, say(v)]));
  return {
    units: new Map(state.units.map((u) => [u.id, DRAWN.map((key) => drawnField(u, key))])),
    surfaces: each(state.surfaces),
    weather: stable((state.weather ?? []).map(({ touched: _t, fresh: _f, ...w }) => w)),
    lights: each(state.lights ?? {}),
    groups: each(state.groups, (g) => String(g.alerted)),
  };
}

/** The `changed` that takes what `was` to what the state is now, or null if nothing drawn differs. */
function difference(was: ReturnType<typeof snapshot>, state: ZoneState): Ev<"changed"> | null {
  const now = snapshot(state);
  const out: Ev<"changed"> = { t: "changed" };
  const units: Record<string, Partial<Unit>> = {};
  for (const unit of state.units) {
    const before = was.units.get(unit.id);
    const after = now.units.get(unit.id)!;
    const fields = DRAWN.filter((_, i) => before?.[i] !== after[i]);
    if (fields.length > 0) units[unit.id] = Object.fromEntries(fields.map((key) => [key, structuredClone(unit[key] ?? null)]));
  }
  for (const id of was.units.keys()) if (!now.units.has(id)) units[id] = { pos: null as unknown as HexPos };
  if (Object.keys(units).length > 0) out.units = units;
  const keyed = <V>(before: Map<string, string>, after: Map<string, string>, value: (key: string) => V): Record<string, V | null> | null => {
    const found: Record<string, V | null> = {};
    for (const key of new Set([...before.keys(), ...after.keys()])) if (before.get(key) !== after.get(key)) found[key] = after.has(key) ? structuredClone(value(key)) : null;
    return Object.keys(found).length > 0 ? found : null;
  };
  const surfaces = keyed(was.surfaces, now.surfaces, (k) => state.surfaces[k]);
  if (surfaces) out.surfaces = surfaces;
  if (was.weather !== now.weather) out.weather = structuredClone(state.weather ?? []);
  const lights = keyed(was.lights, now.lights, (k) => state.lights![k]);
  if (lights) out.lights = lights;
  // (A band with nobody left is dropped from the groups: there is nothing of it to draw.)
  const groups = keyed(was.groups, now.groups, (k) => ({ alerted: state.groups[k].alerted }));
  const kept = Object.entries(groups ?? {}).filter((e): e is [string, { alerted: boolean }] => !!e[1]);
  if (kept.length > 0) out.groups = Object.fromEntries(kept);
  return Object.keys(out).length > 1 ? out : null;
}

/**
 * Run `fn`, which changes what is drawn and tells nobody, and tell of it: one `changed` with whatever differs, after
 * anything `fn` did tell. Inside another `quietly`, the outer one tells it all. Rolls nothing.
 */
export function quietly<T>(ctx: Ctx, fn: () => T): T {
  if (ctx.hushed) return fn();
  const was = snapshot(ctx.state);
  ctx.hushed = true;
  let out: T;
  try {
    out = fn();
  } finally {
    ctx.hushed = false;
  }
  const told = difference(was, ctx.state);
  if (told) ctx.events.push(told);
  return out;
}

/** The events as everyone is sent them: nothing of a unit the dark hides out of a fight in a `changed`. */
export function eventsSent(state: ZoneState, hidden: readonly string[], events: ZoneEvent[]): ZoneEvent[] {
  const unsent = new Set(hidden.filter((id) => !inFight(state, id)));
  if (unsent.size === 0) return events;
  return events.flatMap((ev): ZoneEvent[] => {
    if (ev.t !== "changed" || !ev.units) return [ev];
    const units = Object.fromEntries(Object.entries(ev.units).filter(([id]) => !unsent.has(id)));
    const { units: _all, ...rest } = ev;
    if (Object.keys(units).length > 0) return [{ ...rest, units }];
    return Object.keys(rest).some((k) => k !== "t" && k !== "along") ? [rest] : [];
  });
}

// ---------- telling two apart ----------

/** Where two shown states differ in anything drawn, a line each ("ann hp 12 / 20"). Empty: they agree. */
export function shownDiff(shown: Shown, truth: Shown): string[] {
  const out: string[] = [];
  const brief = (s: string | undefined) => (s === undefined ? "none" : s.length > 200 ? `${s.slice(0, 200)}…` : s);
  /** A line for each key two of these say different things of. */
  const each = <T>(what: string, a: readonly (readonly [string, T])[], b: readonly (readonly [string, T])[], say: (v: T) => string = stable) => {
    const left = new Map(a.map(([k, v]) => [k, say(v)]));
    const right = new Map(b.map(([k, v]) => [k, say(v)]));
    for (const key of new Set([...left.keys(), ...right.keys()])) if (left.get(key) !== right.get(key)) out.push(`${what}${what && " "}${key} ${brief(left.get(key))} / ${brief(right.get(key))}`);
  };
  const byId = <T extends { id: string }>(list: readonly T[]) => list.map((x) => [x.id, x] as const);
  const units = new Map(truth.units.map((u) => [u.id, u]));
  for (const unit of shown.units) {
    const real = units.get(unit.id);
    units.delete(unit.id);
    if (!real) out.push(`${unit.id} is on it / gone`);
    else for (const key of DRAWN) {
      const [a, b] = [drawnField(unit, key), drawnField(real, key)];
      // (No torch and a torch with nothing left are the same to look at.)
      if (a !== b && !(key === "torch" && !unit.torch && !real.torch)) out.push(`${unit.id} ${key} ${brief(a)} / ${brief(b)}`);
    }
  }
  for (const id of units.keys()) out.push(`${id} is not on it / there`);
  each("surface", Object.entries(shown.surfaces), Object.entries(truth.surfaces));
  const weathers = (list: Weather[]) => stable(list.map(({ touched: _t, fresh: _f, ...w }) => stable(w)).sort());
  each("", [["weather", shown.weather]], [["weather", truth.weather]], weathers);
  each("light", Object.entries(shown.lights), Object.entries(truth.lights));
  // (Only the bands the truth still has: one with nobody left is nothing to draw.)
  const bands = (s: Shown) => Object.keys(truth.groups).map((id) => [id, !!s.groups[id]?.alerted] as const);
  each("group", bands(shown), bands(truth));
  const fight = (s: Shown): [string, unknown][] => {
    const enc = s.encounter;
    if (!enc) return [["", null]];
    // The one going to ring the bell is marked only while there is one to go, and a bell to go to.
    const goer = enc.bell?.goer;
    const going = goer && s.units.some((u) => u.id === goer && !u.down) && s.pois.some((p) => p.kind === "bell" && !p.cleared) ? goer : null;
    return [["", "on"], ["round", enc.round], ["order", enc.order], ["acting", enc.acting], ["done", enc.done], ["init", enc.order.map((id) => enc.init[id])], ["tie", enc.order.map((id) => enc.tie?.[id])], ["turnNo", enc.turnNo], ["fled", enc.fled ?? []], ["bell", going]];
  };
  each("encounter", fight(shown), fight(truth));
  each("loot", byId(shown.loot), byId(truth.loot));
  each("poi", byId(shown.pois), byId(truth.pois), (p) => stable({ cleared: p.cleared, hp: p.kind === "crate" ? crateHp(p) : undefined }));
  each("", [["dark", [...shown.dark].sort()]], [["dark", [...truth.dark].sort()]]);
  return out;
}
