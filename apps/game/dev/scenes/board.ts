// What scenes are made of: a board, who stands on it, and what each of them does. For the scenes kept in scenes.ts, the
// ones made up on asking (made.ts), and any scratch file (README.md), which imports this as "scenes".

import type { HexPos } from "@heylets/core";
import { at, flatBoard, must, standEnemy, standHero } from "../../../../packages/world/src/test/zoneBoard";
import { ENEMIES, WEAPONS } from "../../../../packages/world/src/content";
import { weaponItem } from "../../../../packages/world/src/gear/make";
import type { Tile } from "../../../../packages/world/src/map";
import { quietly } from "../../../../packages/world/src/zone/shown";
import type { CommonAction, Condition, Unit, UnitCondition, ZoneAction, ZoneEvent, ZoneState } from "../../../../packages/world/src/zone/types";
import { stepZone } from "../../../../packages/world/src/zone/zone";
import { makeQueued, type Queued } from "./queued";

export { at };

/** Something done: an action, as anyone's client would send it, or (`make`) something simply made so and told as a change. */
export interface Act {
  does: ZoneAction | { type: "make"; so(state: ZoneState): void } | ((state: ZoneState) => ZoneAction);
  /** The dice are thrown again till this is so of what comes of it. */
  until?: (events: ZoneEvent[], after: ZoneState) => boolean;
  /** The throw it is known to come out so on, for one already tried (made.ts): the first one looked at. */
  dice?: number;
}

export interface Scene {
  about: string;
  /** The hex the camera looks at, and from how far (24 is the game's usual; 12 left out). */
  look: HexPos;
  far?: number;
  /** How the board stands before anything is done. */
  board(): ZoneState;
  /** What is done, one after another. */
  acts: Act[];
}

/** A scene, checked as one: what a scratch file's `export default` is made with. */
export const scene = (s: Scene): Scene => s;

/** How many throws of the dice an act is given to come out as wanted. */
const THROWS = 2000;

/** One act done on a state, or why it cannot be. */
export function doAct(state: ZoneState, { does, until, dice = 1 }: Act, throws = THROWS): { before: ZoneState; after: ZoneState; events: ZoneEvent[]; dice: number } | string {
  if (typeof does === "object" && does.type === "make") {
    const before = structuredClone(state);
    const after = structuredClone(state);
    const events: ZoneEvent[] = [];
    quietly({ state: after, events, effects: [], rng: () => 0.5 } as unknown as Parameters<typeof quietly>[0], () => does.so(after));
    return { before, after, events, dice };
  }
  const action = typeof does === "function" ? does(state) : (does as ZoneAction);
  const what = `${action.type}${"ability" in action ? ` ${action.ability}` : action.type === "dev" ? ` ${action.dev.op}` : ""}`;
  for (let seed = dice; seed < dice + throws; seed++) {
    // (A step works on a copy of its own: the state it is given is left as it was.)
    const before = { ...state, rng: seed };
    const step = stepZone(before, action);
    if (!step.ok) return `${what}: ${step.error}`;
    if (!until || until(step.events, step.state)) return { before, after: step.state, events: step.events, dice: seed };
  }
  return `${what} never came out as wanted.`;
}

/** Every action of a scene done, as the updates a client would be sent. */
export function stage(s: Scene): { start: ZoneState; updates: Queued[] } {
  const start = s.board();
  let state = start;
  const updates = s.acts.map((act, n) => {
    const done = doAct(state, act);
    if (typeof done === "string") throw new Error(`Act ${n + 1}: ${done}`);
    state = done.after;
    return makeQueued(done);
  });
  return { start, updates };
}

// ---------- the board, and who is on it ----------

/** A flat field of grass, 16 hexes by 12 (`at(column, row)`). `edit` changes tiles; `gone` are hexes with no ground at all. */
export const field = (o: { edit?: (t: Tile) => void; gone?: HexPos[] } = {}): ZoneState => flatBoard({ rng: 1, start: at(2, 6), ...o });

/** For `field`'s `edit`: these hexes, changed so. */
export const on = (spots: HexPos[], over: Partial<Tile>) => (t: Tile) => {
  if (spots.some((p) => p.q === t.q && p.r === t.r)) Object.assign(t, over);
};

const named = (id: string) => id[0].toUpperCase() + id.slice(1);

/**
 * A hero of a class at level 10. The one called "ann" is the player whose screen it is, and has to be there; any other is
 * hers to play. `holds` is the weapon in hand (the class's first, left out).
 */
export function hero(state: ZoneState, id: string, classId: string, pos: HexPos, abilities: string[] = [], over: Partial<Unit> & { holds?: string } = {}): Unit {
  const { holds, ...rest } = over;
  const unit = standHero(state, id, pos, { classId, level: 10, abilities, items: { healing: 3, poison: 2, fire: 2, oil: 2, water: 2 }, ...(id === "ann" ? {} : { controller: "ann" }) });
  const held = holds && WEAPONS[holds] ? weaponItem(holds) : null;
  return Object.assign(unit, { name: named(id) }, held && { outfit: { main_hand: { icon: held.icon, ref: held.ref, rarity: held.rarity } } }, rest);
}

/** An enemy, known by `id` in the acts. As tough as the scene needs: what it can stand is 400, unless `over` says. */
export const foe = (state: ZoneState, id: string, kind: string, pos: HexPos, over: Partial<Unit> = {}): Unit => {
  if (!ENEMIES[kind]) throw new Error(`There is no enemy "${kind}".`);
  return standEnemy(state, kind, pos, "g1", { hp: 400, maxHp: 400, ...over, id });
};

/**
 * Everyone near enough in a fight, in the game's own combat sandbox: anyone in it may then act at once, an enemy too, with
 * no turns to wait through and nothing used up.
 */
export const fight = (state: ZoneState): ZoneState => must(must(state, { type: "dev", by: "ann", dev: { op: "sandbox", on: true } }), { type: "dev", by: "ann", dev: { op: "start_fight" } });

// ---------- what they do ----------

type Until = Act["until"];
export interface AimedAt { target?: string; at?: HexPos; hexes?: HexPos[] }
const dev = (op: Extract<ZoneAction, { type: "dev" }>["dev"], until?: Until): Act => ({ does: { type: "dev", by: "ann", dev: op }, until });

/** A hero (or a creature of theirs) uses an ability. */
export const use = (unit: string, ability: string, aim: AimedAt = {}, until?: Until): Act => ({ does: { type: "use", by: "ann", unit, ability, ...aim }, until });
/** An enemy uses one of its abilities, there and then, whatever it would have chosen. `anywhere`: out of reach or not. */
export const strike = (unit: string, ability: string, aim: AimedAt = {}, until?: Until, anywhere = false): Act => dev({ op: "strike", unit, ability, target: aim.target, at: aim.at, anywhere }, until);
/** Anyone walks. */
export const walk = (unit: string, to: HexPos): Act => ({ does: { type: "move", by: "ann", unit, to } });
/** A hero does what every hero can: "shove", "help", "jump"... */
export const common = (unit: string, what: CommonAction, aim: { target?: string; at?: HexPos } = {}, until?: Until): Act => ({ does: { type: "common", by: "ann", unit, what, ...aim }, until });
/** The turn goes to the next in order, with what comes at the end of one and the start of the next (`round`: right round to the same one again). */
export const nextTurn = (round = false): Act => dev({ op: "next_turn", ...(round ? { round } : {}) });
/** It is an enemy's turn, and it plays it as it would in any fight. */
export const itsTurn = (unit: string, until?: Until): Act[] => [dev({ op: "set_turn", unit }), dev({ op: "sandbox", on: false }, until), dev({ op: "sandbox", on: true })];
/** Something made so with nobody doing it: hurt, moved, given a condition. */
export const make = (so: (state: ZoneState) => void): Act => ({ does: { type: "make", so } });
/** A unit of the state, by id. */
export const unitOf = (state: ZoneState, id: string): Unit => state.units.find((u) => u.id === id)!;
/** A condition put on someone, or (`rounds` 0) taken off. */
export const put = (id: string, kind: Condition, over: Partial<UnitCondition> = {}): Act =>
  make((s) => {
    const u = unitOf(s, id);
    u.conditions = u.conditions.filter((c) => c.kind !== kind);
    if (over.rounds !== 0) u.conditions.push({ kind, rounds: 3, ...over });
  });

// ---------- how it is to come out, for `until` ----------

/** An event of this kind comes of it (of this unit, if one is named). */
export const told = (kind: ZoneEvent["t"], id?: string): NonNullable<Until> => (events) => events.some((e) => e.t === kind && (!id || ("id" in e && e.id === id)));
export type Outcome = "hit" | "crit" | "miss";
/** The ability lands so on whoever it reaches first. */
export const comesOut = (outcome: Outcome, what: string): NonNullable<Until> => (events) => {
  const first = events.find((e) => (e.t === "hit" || e.t === "miss") && e.what === what);
  if (!first) return false;
  return outcome === "miss" ? first.t === "miss" : first.t === "hit" && !!first.crit === (outcome === "crit");
};
