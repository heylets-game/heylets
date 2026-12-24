// Fights run for their events, and each step of them replayed as the screen plays it: every event moved onto the
// picture of the state before (zone/shown.ts applyEvent), which must come out as the state after. See
// docs/shown-state.md. Here for any test that wants whole fights, or every ability used, to work with.

import { type HexPos } from "@heylets/core";
import { at, flatBoard, inAFight, standEnemy, standHero } from "./zoneBoard";
import { ABILITIES, ENEMIES, HERO_CLASSES, WEAPONS } from "../content";
import { poolFor } from "../classabilities";
import { checkAbility } from "../zone/aim";
import { hiddenEnemies } from "../zone/light";
import { applyEvent, eventsSent, shownDiff, shownOf } from "../zone/shown";
import { stepZone, zoneView } from "../zone/zone";
import { ENEMY_ABILITIES } from "../zone/enemyabilities";
import type { Tile } from "../map";
import type { Unit, ZoneAction, ZoneEvent, ZoneState, ZoneView } from "../zone/types";

/** Who the pictures are drawn for. */
export const VIEWER = "ann";

/** As a client has it: what the server sends, gone over the wire. */
const sent = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
// (The tiles are no part of the picture, and most of a state's weight: left where they are. A state is one step's
// after and the next one's before, so each is made once.)
const views = new WeakMap<ZoneState, { view: ZoneView; hidden: string[] }>();
function viewOf(state: ZoneState): { view: ZoneView; hidden: string[] } {
  let made = views.get(state);
  if (!made) {
    const hidden = hiddenEnemies(state);
    const view = zoneView(state, VIEWER, hidden);
    made = { view: sent({ ...view, map: { ...view.map, tiles: [] } }), hidden };
    views.set(state, made);
  }
  return made;
}

/** A step as the screen is given it: the views before and after, and the events between them. */
export interface Seen {
  before: ZoneState;
  after: ZoneState;
  events: ZoneEvent[];
}

/** What a replay cannot be asked to get right, each with why. A difference any of these covers is not counted. */
export const EXEMPT: { why: string; covers: (line: string, step: Seen) => boolean }[] = [
  {
    why: "A unit comes into sight as the light reaches it: it was not sent before, and no event is of it.",
    covers: (line, { before }) => {
      const id = /^(\S+) is not on it/.exec(line)?.[1];
      return !!id && hiddenEnemies(before).includes(id);
    },
  },
  {
    why: "A unit goes out of sight into the dark: it is not sent after, and nothing may say where it went.",
    covers: (line, { after }) => {
      const id = /^(\S+) is on it/.exec(line)?.[1];
      return !!id && hiddenEnemies(after).includes(id);
    },
  },
];

/** The picture of `before` moved on by each event, as it differs from that of `after`. */
export function replayDiff(step: Seen): string[] {
  const was = viewOf(step.before).view;
  const { view: then, hidden } = viewOf(step.after);
  const shown = structuredClone(shownOf(was));
  for (const ev of sent(eventsSent(step.after, hidden, step.events))) applyEvent(shown, ev, then);
  return shownDiff(shown, shownOf(then)).filter((line) => !EXEMPT.some((e) => e.covers(line, step)));
}

/** A state being played on, every step of it replayed. `onStep` is given each, for a test that wants more of them. */
export class Run {
  /** A line for each difference found, said with what was done. */
  readonly wrong: string[] = [];
  steps = 0;
  readonly events: ZoneEvent[] = [];
  constructor(
    public state: ZoneState,
    readonly label: string,
    private readonly onStep?: (step: Seen) => void,
  ) {}

  /** Do it, if it can be done, and replay it. */
  do(action: ZoneAction): boolean {
    // (A test may have set something on the state by hand since it was last looked at.)
    views.delete(this.state);
    const result = stepZone(this.state, action);
    if (!result.ok) return false;
    const step: Seen = { before: this.state, after: result.state, events: result.events };
    this.state = result.state;
    this.steps++;
    this.events.push(...result.events);
    this.onStep?.(step);
    for (const line of replayDiff(step)) this.wrong.push(`${this.label}, step ${this.steps} (${action.type}${"ability" in action ? ` ${action.ability}` : action.type === "dev" ? ` ${action.dev.op}` : ""}; ${result.events.map((e) => e.t).join(" ")}): ${line}`);
    return true;
  }

  unit(id: string): Unit | undefined {
    return this.state.units.find((u) => u.id === id);
  }

  /** The hero whose turn it is, if a hero's it is. */
  turn(): Unit | undefined {
    const id = this.state.encounter?.acting.find((a) => !this.state.encounter!.done.includes(a));
    const unit = id ? this.unit(id) : undefined;
    return unit?.side === "hero" ? unit : undefined;
  }

  endTurn(): boolean {
    const unit = this.turn();
    return !!unit && this.do({ type: "end_turn", by: unit.controller ?? unit.id, unit: unit.id });
  }

  /** On until it is this hero's turn (or nobody's, the fight over). */
  until(id: string): void {
    for (let n = 0; n < 12 && this.state.encounter && this.turn()?.id !== id; n++) if (!this.endTurn()) this.do({ type: "timeout" });
  }
}

// ---------- the board ----------

/** A board with some of everything on it: rock, a rise, water, and ground that burns, poisons and freezes. */
export function ground(seed: number): ZoneState {
  const on = (col: number, row: number) => (t: Tile) => {
    const p = at(col, row);
    return t.q === p.q && t.r === p.r;
  };
  const edit = (t: Tile) => {
    if (on(9, 3)(t) || on(9, 4)(t)) t.elev = 2;
    if (on(7, 9)(t) || on(8, 9)(t)) t.biome = "water";
  };
  const state = flatBoard({ rng: seed, start: at(2, 6), options: { party: 3 }, edit });
  for (const [kind, col, row] of [["water", 7, 5], ["water", 7, 7], ["oil", 6, 8], ["fire", 3, 3], ["poison", 5, 4], ["ice", 8, 6], ["web", 6, 4]] as const) {
    const p = at(col, row);
    state.surfaces[`${p.q},${p.r}`] = { kind, rounds: 3, by: null };
  }
  return state;
}

export const hero = (state: ZoneState, id: string, classId: string, pos: HexPos, abilities: string[], level = 10): Unit =>
  standHero(state, id, pos, { classId, level, abilities, items: { healing: 3, poison: 2, fire: 2, oil: 1, water: 2, torch: 2 } });

/** Plenty of HP, so that nothing is over before it has been seen. */
export const sturdy = (unit: Unit, hp = 400): Unit => Object.assign(unit, { hp, maxHp: hp });

export const foe = (state: ZoneState, kind: string, pos: HexPos, group = "g1", over: Partial<Unit> = {}): Unit => standEnemy(state, kind, pos, group, over);

/** Every ability a class's hero can have, by their weapons and their class. */
export const classAbilities = (classId: string): string[] => [
  ...new Set([...Object.values(WEAPONS).filter((w) => w.classId === classId).flatMap((w) => w.abilities), ...poolFor(classId).map((e) => e.id)]),
];
export const CLASSES = HERO_CLASSES.map((c) => c.id);
export const HERO_ABILITIES = [...new Set(CLASSES.flatMap(classAbilities))].filter((id) => ABILITIES[id]);
export const ENEMY_KINDS = Object.keys(ENEMIES);
export const STRIKES = Object.keys(ENEMY_ABILITIES);

// ---------- using what there is ----------

/** Every way an ability might be aimed from here: at each of the others, at itself, at hexes about. The rules say which of them it takes. */
function aims(run: Run, unit: Unit): { target?: string; at?: HexPos; hexes?: HexPos[] }[] {
  const others = [...run.state.units].sort((a, b) => Number(a.side === unit.side) - Number(b.side === unit.side) || a.hp - b.hp);
  const near = others.filter((u) => u.id !== unit.id).slice(0, 5);
  const beside = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1], [2, 0], [2, -1], [0, 2]].map(([q, r]) => ({ q: unit.pos.q + q, r: unit.pos.r + r }));
  const hexes = [...near.map((u) => u.pos), ...beside];
  return [...others.map((u) => ({ target: u.id })), {}, ...hexes.map((h) => ({ at: h })), ...beside.map((h, i) => ({ hexes: [h, beside[(i + 1) % beside.length], beside[(i + 2) % beside.length]] })), ...beside.map((h) => ({ hexes: [h] })), ...near.map((u) => ({ hexes: [u.pos] }))];
}

/** Use it on whatever will take it. */
export function useOn(run: Run, ability: string): boolean {
  const unit = run.turn();
  if (!unit || !unit.abilities.includes(ability)) return false;
  // (Asked of the rules first, which is far cheaper than trying it: and given up on once a few that they take are still refused.)
  let refused = 0;
  return aims(run, unit).some((aim) => {
    if (refused > 3 || checkAbility(run.state, unit, ability, aim)) return false;
    if (run.do({ type: "use", by: unit.controller ?? unit.id, unit: unit.id, ability, ...aim })) return true;
    refused++;
    return false;
  });
}

/** Walk as near as they can get to (or, `away`, as far as they can from) the nearest enemy. */
export function walk(run: Run, away = false): boolean {
  const unit = run.turn() ?? run.unit(VIEWER);
  if (!unit) return false;
  const foes = run.state.units.filter((u) => u.side === "enemy" && !u.down);
  if (foes.length === 0) return false;
  const dist = (p: HexPos) => Math.min(...foes.map((f) => (Math.abs(f.pos.q - p.q) + Math.abs(f.pos.r - p.r) + Math.abs(f.pos.q + f.pos.r - p.q - p.r)) / 2));
  const spots: HexPos[] = run.state.map.tiles.filter((t) => Math.abs(t.q - unit.pos.q) <= 6 && Math.abs(t.r - unit.pos.r) <= 6).map((t) => ({ q: t.q, r: t.r }));
  spots.sort((a, b) => (away ? dist(b) - dist(a) : dist(a) - dist(b)));
  return spots.slice(0, 25).some((to) => run.do({ type: "move", by: unit.controller ?? unit.id, unit: unit.id, to }));
}

/** A hero's whole turn: what they can use, one after another, a step toward the foe between, and done. */
export function takeTurn(run: Run, order: number): void {
  const unit = run.turn();
  if (!unit) return void run.do({ type: "timeout" });
  const list = unit.abilities.map((_, i) => unit.abilities[(i + order) % unit.abilities.length]);
  let used = 0;
  for (const ability of list) {
    if (run.turn()?.id !== unit.id || used >= 2) break;
    if (useOn(run, ability)) used++;
  }
  if (used === 0 && run.turn()?.id === unit.id) {
    walk(run);
    if (run.turn()?.id === unit.id) for (const ability of list) if (useOn(run, ability)) break;
  }
  if (run.turn()?.id === unit.id) run.endTurn();
}

// ---------- whole fights ----------
// Each takes `onStep`, for a test that wants more of every step than the replay of it.

export type OnStep = (step: Seen) => void;

export const startFight = (run: Run): boolean => run.do({ type: "dev", by: VIEWER, dev: { op: "start_fight" } });

/** A party of a class and two others against a band, on the board with everything on it, the fight begun. */
export function band(classId: string, kinds: string[], seed: number, o: { heroHp?: number; foeHp?: number; dark?: boolean; level?: number; onStep?: OnStep } = {}): Run {
  const state = ground(seed);
  sturdy(hero(state, VIEWER, classId, at(4, 6), classAbilities(classId), o.level), o.heroHp ?? 200);
  sturdy(hero(state, "bob", "paladin", at(4, 5), classAbilities("paladin"), o.level), o.heroHp ?? 200);
  sturdy(hero(state, "cat", "druid", at(3, 7), classAbilities("druid"), o.level), o.heroHp ?? 200);
  kinds.forEach((kind, i) => foe(state, kind, at(8 + (i % 2), 4 + i), "g1", { hp: o.foeHp ?? 150, maxHp: o.foeHp ?? 150 }));
  if (o.dark) state.scene = { site: "cave", backdrop: "void" };
  const run = new Run(state, `${classId} vs ${kinds.join(",")} (seed ${seed})`, o.onStep);
  startFight(run);
  return run;
}

export function play(run: Run, turns: number): void {
  for (let t = 0; t < turns && run.state.encounter; t++) takeTurn(run, t);
}

/** Each hero ability in a fight of its own, used as often as it will go over a few rounds. `used`: those that went at all. */
export function everyHeroAbility(onStep?: OnStep): { runs: Run[]; used: Set<string> } {
  const used = new Set<string>();
  const runs: Run[] = [];
  for (const classId of CLASSES) {
    for (const ability of classAbilities(classId)) {
      if (used.has(ability)) continue;
      const state = ground(7);
      sturdy(hero(state, VIEWER, classId, at(5, 6), [ability]));
      sturdy(hero(state, "bob", "paladin", at(5, 5), ["bash"])).hp = 100;
      sturdy(hero(state, "cat", "mage", at(4, 7), ["shock"])).hp = 100;
      foe(state, "brute", at(6, 6), "g1", { hp: 400, maxHp: 400 });
      foe(state, "bandit", at(7, 5), "g1", { hp: 400, maxHp: 400 });
      foe(state, "wolf", at(6, 7), "g1", { hp: 400, maxHp: 400 });
      const run = new Run(state, `${classId} ${ability}`, onStep);
      startFight(run);
      // Something on them to be cleansed, counted down and ticked.
      inAFight(run.state, "bob");
      run.unit("bob")!.conditions.push({ kind: "poisoned", rounds: 3 }, { kind: "slowed", rounds: 2 });
      // And an enemy lit, for what puts the light out.
      run.state.units.find((u) => u.side === "enemy")!.conditions.push({ kind: "guiding_light", rounds: 6 });
      for (let round = 0; round < 5 && run.state.encounter; round++) {
        run.until(VIEWER);
        if (useOn(run, ability)) used.add(ability);
        run.endTurn();
      }
      runs.push(run);
    }
  }
  return { runs, used };
}

/** Each kind of enemy, two of them, taking its own turns against a party that mostly stands and takes it. */
export function everyEnemy(onStep?: OnStep): Run[] {
  return ENEMY_KINDS.map((kind, i) => {
    const run = band(CLASSES[i % CLASSES.length], [kind, kind], i + 1, { heroHp: 400, foeHp: 200, onStep });
    for (let t = 0; t < 7 && run.state.encounter; t++) {
      if (t % 3 === 2) takeTurn(run, t);
      else if (!run.endTurn()) run.do({ type: "timeout" });
    }
    return run;
  });
}

/** Each enemy ability struck with by hand (the combat sandbox), and a few turns after it. `struck`: those that went. */
export function everyStrike(onStep?: OnStep): { runs: Run[]; struck: Set<string> } {
  const struck = new Set<string>();
  const runs = STRIKES.map((ability, i) => {
    const kind = ENEMY_KINDS.find((k) => ENEMIES[k].abilities.includes(ability)) ?? "brute";
    const state = ground(i + 1);
    state.aiOff = true;
    sturdy(hero(state, VIEWER, "paladin", at(5, 6), ["bash"]));
    sturdy(hero(state, "bob", "rogue", at(4, 6), ["stab"]));
    sturdy(hero(state, "cat", "sage", at(5, 5), ["starbeam"]));
    const enemy = foe(state, kind, at(7, 6), "g1", { hp: 500, maxHp: 500, abilities: [ability] });
    const run = new Run(state, `${kind} ${ability}`, onStep);
    startFight(run);
    run.do({ type: "dev", by: VIEWER, dev: { op: "sandbox", on: true } });
    for (let n = 0; n < 3; n++) {
      const me = run.unit(enemy.id);
      if (!me || me.down) break;
      const targets = [VIEWER, "bob", "cat", enemy.id];
      const hexes = [at(5, 6), at(6, 6), at(4, 5), at(8, 7)];
      const done = [...targets.map((target) => ({ target })), ...hexes.map((h) => ({ at: h })), {}].some((aim) =>
        run.do({ type: "dev", by: VIEWER, dev: { op: "strike", unit: enemy.id, ability, anywhere: true, ...aim } }),
      );
      if (done) struck.add(ability);
      for (let t = 0; t < 4; t++) run.do({ type: "dev", by: VIEWER, dev: { op: "next_turn" } });
    }
    return run;
  });
  return { runs, struck };
}
