// A unit moved or placed: the Action Points a walk buys, a fall, a shove, a pull, a knockback, a sweep, a launch, a
// blink, a swap, a pocket picked, and what each does where it lands (a drop, a pit, a hex held, a wall met). Takes a
// Ctx, so each tells the log. Where one may go is aim.ts, which this reads; the walk itself, with the blows struck at
// it (walk, provoke), and what uses these moves are combat.ts.

import { hexDistance, hexNeighbors, type HexPos, type StatKey } from "@heylets/core";
import { ENEMIES } from "../content";
import { tileAt } from "../map";
import { blocked, saveDcOf, turnLost, has, unseen } from "./unitstate";
import { rollGrows, saveAgainst, addCondition, inflict, attackRoll, damage, saveRoll, strikeDown, type Ctx } from "./engine";
import { kindsWith } from "./conditions";
import { hooksOf } from "./passivehooks";
import { big, blast, blockerAt, covers, directionToward, gap, nearOf, reaches, elevOf, flies, inFight, lineThrough, traitOf, pitAt, roomAt, sameHex, solid, unitById, wallAt, type Course, type Pit } from "./geometry";
import { passiveDef, passiveDefs } from "../classpassives";
import { CHART, weatherRule } from "./kit";
import { CONDITION_INFO } from "./conditiontext";
import { ENEMY_EDGE, enemySave, unitTier, unitStrikes } from "./enemystats";
import { tacticFor } from "./abilityscale";
import { type Numbers } from "./numbers";
import { type Effect, type HardKnock, type MovedBy } from "./spec";
import { HERO_ROLLS, STAT_GROWTH, scaled, landing, rangeFor, rollShown, statOf } from "./rules";
import { enterSurface } from "./surfaces";
import { type Budget, type Unit, type ZoneEvent, type ZoneState } from "./types";
import { burst, enterWeather, makeWeather } from "./weather";
import { courseMarks } from "./stars";
import { standable } from "./aim";

// ---------- walking ----------

/**
 * Whether stepping from `from` to `next` (its anchor's, for a big one) takes `walker` out of the reach of `foe`: they
 * could strike it where it is, and cannot where it is going.
 */
export const leavesReach = (state: Pick<ZoneState, "map">, foe: Unit, walker: Unit, from: HexPos, next: HexPos): boolean =>
  reaches(state.map, foe, walker, foe.pos, from) && !reaches(state.map, foe, walker, foe.pos, next);

/**
 * Whether `walker` can step out of anyone's reach this turn with no blow drawn: Disengaged (`budget`), unseen (nobody
 * strikes at what they cannot see), or on Soft-Sole Sneaks (away without a sound, as if Disengaged).
 */
export const slipsAway = (walker: Unit, budget: Pick<Budget, "disengaged"> | null | undefined): boolean =>
  !!budget?.disengaged || unseen(walker) || traitOf(walker, "light_step") > 0;

/**
 * An enemy's blow of opportunity: the first of its abilities that reaches a hex beside it, or undefined if it has none
 * (one that only casts, or whose melee blows are all waiting). One that spreads (a cone, a sweep: a Haunt's Grave
 * Grasp, a Great Bear's Rending Cleave) goes off whole, at whoever steps away: meant so.
 */
export const enemyBlowOfOpportunity = (state: Pick<ZoneState, "options" | "units" | "encounter">, foe: Unit) =>
  unitStrikes(state, foe).find((s) => s.range === 1 && !s.burst);

/**
 * Whether `foe` strikes at `walker` as it steps from `from` to `next`: it is in the fight with its reaction still to
 * use, standing and awake, with a blow to strike with, and the step takes `walker` out of its reach. Leaves out what is
 * down to the walker alone (slipsAway). The server's walk (provoke) and every client preview go by this.
 */
export function strikesAsLeaving(state: ZoneState, foe: Unit, walker: Unit, from: HexPos, next: HexPos): boolean {
  const enc = state.encounter;
  if (!enc || foe.side === walker.side || foe.down || !inFight(state, foe.id) || !inFight(state, walker.id)) return false;
  if (enc.reacted.includes(foe.id) || blocked(foe, "reacting")) return false;
  if (foe.side === "enemy" && !enemyBlowOfOpportunity(state, foe)) return false;
  return leavesReach(state, foe, walker, from, next);
}

/**
 * The AP `budget` can still put into movement this turn, keeping `back` of them for something else: all the rest
 * of them, or as many of those as it is still allowed (Budget.walk: an enemy's ENEMY_MOVE_AP).
 */
export const walkAp = (budget: Budget, back = 0): number => Math.max(0, Math.min(budget.ap - back, budget.walk ?? Infinity));

/** Movement `budget` can still cover this turn: what is bought, and what its AP would buy. */
export const moveLeft = (budget: Budget): number => budget.move + walkAp(budget) * budget.stride;

/** Spend 1 AP on movement: a stride more, and a course charted's share with it. False if there is nothing to buy it with. */
export function buyStride(budget: Budget, course?: Course): boolean {
  if (walkAp(budget) <= 0 || budget.stride <= 0) return false;
  budget.ap -= 1;
  if (budget.walk !== undefined) budget.walk -= 1;
  budget.move += budget.stride;
  if (budget.course !== undefined) {
    budget.course += CHART.speed;
    if (course) course.left = budget.course;
  }
  return true;
}

/** The AP a walk costing `cost` movement would buy, on top of the movement already bought. Infinity if it cannot buy any. */
export const apForMove = (budget: Budget, cost: number): number =>
  cost <= budget.move ? 0 : budget.stride > 0 ? Math.ceil((cost - budget.move) / budget.stride) : Infinity;

/** Take `cost` movement from a budget as a walk would, buying strides with AP as it needs them (for a client foreseeing a walk). */
export function payMove(budget: Budget, cost: number): void {
  while (budget.move < cost && buyStride(budget));
  budget.move = Math.max(0, budget.move - cost);
}

/**
 * `unit` has come from `was` to beside someone of the other side it was not beside before, by any way (a step of its
 * walk, or `arrive`: a leap, a dash, a blink, a shove, a drag): what they hold answers it the first time each round
 * (PassiveDef `foeBeside`: Static Charge, a save against their save DC or the damage). Only in a fight. True if it fell.
 */
export function cameBeside(ctx: Ctx, unit: Unit, was: HexPos, flush: () => void): boolean {
  const enc = ctx.state.encounter;
  if (!enc || !inFight(ctx.state, unit.id)) return false;
  for (const holder of ctx.state.units) {
    if (unit.down) return true;
    if (holder.side === unit.side || holder.down || !inFight(ctx.state, holder.id)) continue;
    if (gap(holder, unit) !== 1 || gap(holder, { ...unit, pos: was }) <= 1) continue;
    for (const p of holder.passives ?? []) {
      const on = passiveDef(p)?.foeBeside;
      const mine = ((enc.firsts ??= {})[holder.id] ??= {});
      if (!on || mine[p] === enc.round) continue;
      mine[p] = enc.round;
      flush();
      saveAgainst(ctx, [unit], { dc: saveDcOf(holder), label: passiveDef(p)?.name ?? p, dice: rollGrows(ctx, holder, on.damage, "damage"), blow: { actor: holder.id, what: p } });
    }
  }
  return unit.down;
}

/**
 * The course charted for `unit` to walk this turn, if one is: what of its movement is bought and left, and what its AP would
 * buy. For zoneReach, with moveLeft, to say how far the unit can still get (walk spends it).
 */
export function courseFor(state: ZoneState, unit: Unit, budget: Budget | null | undefined): Course | undefined {
  if (!budget || budget.course === undefined) return undefined;
  const left = budget.course + (budget.stride > 0 ? walkAp(budget) * CHART.speed : 0);
  const marks = left > 0 ? courseMarks(state, unit) : [];
  return marks.length > 0 ? { marks, left } : undefined;
}

/**
 * A unit has come down from `from` to where it stands now. A drop of more than `safe` levels hurts (FALL_DAMAGE a level
 * past that, grown by forceDamage: `by`, and the `stat` they moved it with), and it lands flat on the ground. Shoved
 * off a height it was not ready for any of it (`safe` 1); leaping down, the first `JUMP_DOWN` levels are its own doing.
 */
export function tumble(ctx: Ctx, unit: Unit, from: HexPos, by: string | null, safe = 1, stat?: MovedBy): void {
  dropDown(ctx, unit, elevOf(ctx.state.map, from) - elevOf(ctx.state.map, unit.pos), by, safe, stat);
}

/** A unit comes down `drop` levels where it stands, as tumble says: what is past `safe` hurts, and it lands Prone. One that flies does not fall. */
export function dropDown(ctx: Ctx, unit: Unit, drop: number, by: string | null, safe = 1, stat?: MovedBy): void {
  if (drop <= safe || unit.down || flies(unit)) return;
  ctx.events.push({ t: "fell", id: unit.id, levels: drop });
  const rolled = rollShown(ctx.rng, rangeFor(forceDamage(ctx.state, FALL_DAMAGE * (drop - safe), by, stat)));
  damage(ctx, unit, rolled.total, { actor: by, what: "fall", dice: rolled });
  addCondition(ctx, unit, "prone", 1);
}

/** What a fall does for each level of it that hurts, and what a knock into a wall or someone in the way does, on average, before forceDamage grows it. */
export const FALL_DAMAGE = 2.5;
export const KNOCK_DAMAGE = 2.5;

/**
 * `base` (a fall's or a knock's) grown by whoever caused it, `by`: a hero by `stat`, what they moved it with (an
 * ability's own stat, Strength for a Shove, and Strength if not said), STAT_GROWTH of it a point, as an ability's damage
 * grows; an enemy with its tier, as its blows do (rules.ts scaled); nobody (a jump, ground giving way)
 * with the map's tier, the same way.
 */
export function forceDamage(state: ZoneState, base: number, by: string | null, stat?: MovedBy): number {
  const who = by ? unitById(state, by) : undefined;
  // A hero's called creature has no stats to drive it with: it moves someone by the base alone.
  if (who?.side === "hero" && who.summon) return base;
  if (who?.side === "hero" && who.stats) {
    // Several stats: each point of one counts for its weight (Whirlwind's seven parts Intelligence to three of Dexterity).
    const points = typeof stat === "object" ? (Object.entries(stat) as [StatKey, number][]).reduce((n, [k, w]) => n + w * statOf(who, k), 0) : statOf(who, stat ?? "str");
    return base * (1 + STAT_GROWTH * Math.max(0, points));
  }
  return scaled(base, who?.side === "enemy" ? unitTier(who) : state.options.tier);
}

/** What a save to catch the edge is rolled against when nothing says otherwise: a thrown thing, the ground giving way. */
export const EDGE_DC = 12;

/** What whoever `by` shoves must roll to catch the edge of a drop or a pit: a hero's save DC (gear that adds to a save DC is for abilities), or harder against a boss's shove. */
export function edgeDc(by: Unit | undefined): number {
  if (!by) return EDGE_DC;
  if (by.side === "hero") return HERO_ROLLS.saveDc;
  // 8: 2 under the 10 it was, as heroes' own flat +2 to saves went (2026-12-02).
  return 8 + enemySave(by.kind) + ENEMY_EDGE;
}

/**
 * How a unit made to move a hex fared: it went, it went over an edge and fell, it caught the edge and stayed, something
 * was in the way, it is lost to a pit, or it is too heavy to be moved at all (a big one: geometry.ts span).
 */
export type Shift = "moved" | "fell" | "held" | "blocked" | "lost" | "heavy";

/**
 * Whether nothing can move `target` by force: it is bigger than a hex, or holds what keeps it put (PassiveDef
 * `unmoved`: Sturdy). If so, that is told (`heavy`, with the passive's name as `why` for one), so the picture can say
 * why it did not budge.
 */
export function tooHeavy(ctx: Ctx, target: Unit): boolean {
  const held = big(target) ? undefined : passiveDefs(target.passives).find((d) => d.unmoved);
  if (!big(target) && !held) return false;
  ctx.events.push({ t: "heavy", id: target.id, ...(held ? { why: held.name } : {}) });
  return true;
}

/**
 * Where a forced move from `from` onto `to` would put `who`: on open ground (`open`), over a drop of two levels or
 * more (`drop`), into a pit (`pit`: deep water, lava, or off the edge of the land), or nowhere, something being in
 * the way: rock, a wall, a cliff face going up, or a hex with no room on it for them: one their enemies hold, or
 * one full of their own side (`null`).
 */
export function shiftInto(state: ZoneState, from: HexPos, to: HexPos, who?: Unit): { how: "open" | "drop"; levels: number } | { how: "pit"; pit: Pit } | null {
  const pit = pitAt(state.map, to);
  if (pit) return who && flies(who) ? (pit === "void" ? null : { how: "open", levels: 0 }) : { how: "pit", pit };
  if (solid(tileAt(state.map, to)) || blockerAt(state, to) || !roomAt(state, to, who)) return null;
  const levels = elevOf(state.map, from) - elevOf(state.map, to);
  if (levels <= -2) return null;
  return levels >= 2 && !(who && flies(who)) ? { how: "drop", levels } : { how: "open", levels };
}

/**
 * One forced movement of `target` by `by` (a shove, a knock back, a drag, a drive, a wave's sweep), however many hexes
 * it goes: its hexes are told as one `shoved` event with the whole way (drawn as one slide, said once), and it counts
 * once for what answers being moved by force (Off Balance), not once a hex. What happens on the way (an edge caught,
 * the ground underfoot, being seen) is worked out hex by hex as it goes: run it through `tell`. What it tells is put
 * after the `shoved` event, marked with `along`, the index of the hex of the way it happened at, so the slide is not
 * broken up and the client can show each thing as the target passes. The `shoved` event is told at the first hex, and
 * grows with each. `end` closes it; every Force made must be ended.
 */
export interface Force {
  readonly target: Unit;
  readonly by: string;
  /** What they moved it with, for the harm of a knock or a fall (forceDamage). */
  readonly stat?: MovedBy;
  /** A knock on the way is harder (a push `knock`: Dashed Upon the Rocks). */
  readonly knock?: HardKnock;
  /** `target` has been put on `to`, the next hex of the way. */
  step(to: HexPos): void;
  /** Close the `shoved` event told so far: a hex put on after it starts another (a fall ends the slide, and what follows it is its own). */
  flush(): void;
  /** Run `fn`; whatever it tells is marked as happening at the hex the target has got to (`along`). */
  tell<T>(fn: () => T): T;
  /** It is over: the event closed, and what answers being moved by force answers, once. */
  end(): void;
}

/** Start a forced movement (Force). `pulled`: hauled toward `by` on a line, not struck back (told so, and drawn on its feet). */
export function force(ctx: Ctx, target: Unit, by: string, opts: { pulled?: boolean; flung?: boolean; stat?: MovedBy; knock?: HardKnock } = {}): Force {
  let from = target.pos;
  /** The `shoved` event being told, already in the list: each hex put on adds to it. Null before the first hex and once closed. */
  let told: Extract<ZoneEvent, { t: "shoved" }> | null = null;
  let way: HexPos[] = [];
  let moved = false;
  const flush = () => {
    if (told) from = way[way.length - 1];
    told = null;
    way = [];
  };
  return {
    target, by, stat: opts.stat, ...(opts.knock ? { knock: opts.knock } : {}), flush,
    step(to) {
      if (!told) {
        told = { t: "shoved", id: by, target: target.id, from, to, ...(opts.pulled ? { pulled: true as const } : {}), ...(opts.flung ? { flung: true as const } : {}) };
        ctx.events.push(told);
      }
      way.push(to);
      told.to = to;
      if (way.length > 1) told.path = way;
      moved = true;
    },
    tell(fn) {
      const mark = ctx.events.length;
      const out = fn();
      // Whatever was said on the way happened at the hex the target is on. (Not a blow into a wall, `to: null`: that is told as the slide's end, and the client plays it so.)
      if (told) for (const e of ctx.events.slice(mark)) if (e.along === undefined && !(e.t === "shoved" && e.to === null)) e.along = { target: target.id, at: way.length - 1 };
      return out;
    },
    end() {
      flush();
      // What the passives the mover holds do for a move by force (PassiveHooks `forcedMove`: Off Balance leaves them Fumbling), once for the whole of it.
      const mover = unitById(ctx.state, by);
      if (moved && !target.down && mover && mover.side !== target.side) for (const { hook } of hooksOf(mover, "forcedMove")) hook(ctx, mover, target);
    },
  };
}

/**
 * Move `target` one hex onto `dest` by force (a shove, a blast, a wave, a hook), as a step of `moving` (a Force: one
 * hex alone, if none is given). Toward a drop of two levels or more, or a pit, it first rolls to catch the edge
 * (Agility, against `dc`; a boss with advantage): made, it stays where it is. Failed, it goes over: down a drop it
 * falls (tumble), and into a pit it is lost (sink). `by` is whoever is doing it. Says what became of it; the caller
 * says what a blocked way means.
 */
export function shift(ctx: Ctx, target: Unit, dest: HexPos, by: string, dc?: number, moving?: Force, stat?: StatKey): Shift {
  if (moving) return shiftIn(ctx, moving, dest, dc);
  const alone = force(ctx, target, by, { stat });
  const went = shiftIn(ctx, alone, dest, dc);
  alone.end();
  return went;
}

/** shift, a hex of the Force `f`. */
function shiftIn(ctx: Ctx, f: Force, dest: HexPos, dc?: number): Shift {
  const { state } = ctx;
  const { target, by } = f;
  if (f.tell(() => tooHeavy(ctx, target))) return "heavy";
  const into = shiftInto(state, target.pos, dest, target);
  if (!into) {
    // Into a mine (WeatherRule `bursts`): it goes off, before whatever the knock does.
    const mine = wallAt(state, dest);
    if (mine && weatherRule(mine.kind).bursts !== undefined) f.tell(() => burst(ctx, mine));
    return "blocked";
  }
  const was = target.pos;
  // Over a ship's side there is no edge to catch: the sea is a sheer drop from her rail, and whoever goes over it is
  // lost to it at once (a voyage's water: voyage/voyage.ts). Anywhere else they roll to catch the edge.
  if (into.how === "pit" && state.options.voyage) {
    f.tell(() => sink(ctx, target, dest, into.pit, by));
    return "lost";
  }
  if (into.how !== "open") {
    const held = f.tell(() => {
      const boss = target.side === "enemy" && !!ENEMIES[target.kind]?.boss;
      const vs = dc ?? edgeDc(unitById(state, by));
      const lost = turnLost(target);
      const down = [...kindsWith("slipsEdge").filter((k) => has(target, k)).map((k) => CONDITION_INFO[k].name), lost && CONDITION_INFO[lost].name].filter((w): w is string => !!w);
      // Through saveRoll, as every save is: a critical failure counts for what whoever shoved it holds (Davy Jones' Due).
      const roll = saveRoll(ctx, target, vs, "Catch the edge", { advantage: boss ? ["Boss"] : [], disadvantage: down, by });
      if (roll.ok) ctx.events.push({ t: "held", id: target.id, at: dest });
      return roll.ok;
    });
    if (held) return "held";
  }
  if (into.how === "pit") {
    f.tell(() => sink(ctx, target, dest, into.pit, by));
    return "lost";
  }
  target.pos = dest;
  f.step(dest);
  if (into.how === "drop") {
    // Over the edge it goes, and then down: the way there is told before the fall.
    f.flush();
    tumble(ctx, target, was, by, 1, f.stat);
    return "fell";
  }
  return "moved";
}

/**
 * Someone goes into a pit: deep water, lava, or over the edge of the land. An enemy is gone for good, with whatever
 * it carried. A hero (or what a hero called) is down, their body under (Unit `under`), and still counts as on the brink
 * they went over, to be got up again there like anyone who has fallen.
 */
export function sink(ctx: Ctx, unit: Unit, into: HexPos, pit: Pit, by: string | null): void {
  ctx.events.push({ t: "sunk", id: unit.id, by, from: unit.pos, into, pit, ...(unit.side === "enemy" ? {} : { hauled: true as const }) });
  if (unit.side === "enemy") unit.lost = pit;
  strikeDown(ctx, unit, unit.side === "enemy" ? undefined : pit);
}

/**
 * Where a shove from `from` would send someone standing at `at`: the hex straight away from the shover (who is
 * never on the same hex: the two sides do not share one).
 */
export function shoveDest(from: HexPos, at: HexPos): HexPos {
  const dir = directionToward(from, at);
  return { q: at.q + dir.q, r: at.r + dir.r };
}

/**
 * The hex a Shove from `from` sends someone standing at `at` to first: the next hex along the exact straight line from
 * `from` through `at` (lineThrough, as a push `aimed` goes), not the nearest of the six ways. On one of the six lines
 * it is the same hex as shoveDest.
 */
export function shoveStep(from: HexPos, at: HexPos): HexPos {
  return lineThrough(at, shoveToward(from, at), 1)[0] ?? shoveDest(from, at);
}

/** A hex straight on past `at`, as seen from `from`: what a push `aimed` is given to go along the line from `from` through `at`. */
export const shoveToward = (from: HexPos, at: HexPos): HexPos => ({ q: 2 * at.q - from.q, r: 2 * at.r - from.r });

/**
 * A unit has come from `was` to stand on a hex by some other way than a step of its own walk (a leap, a dash, a blink,
 * or moved by force): it meets the ground there, then the weather, then what the other side holds if it has come
 * beside them (cameBeside), then whatever greets anyone arriving on a hex (zone.ts onStep: a field of the other side's,
 * being seen, being drawn into a fight). It is on the hex whatever the ground does to it, so all of them happen even
 * when the ground trips it. Says whether it is still on its feet and free to go on (false: the ground
 * stopped it or it went down). What `onStep` answers ("stop walking") is ignored here: a shove or a drag goes as far as it
 * would have gone, and only a unit's own walk stops on it.
 */
export function arrive(ctx: Ctx, unit: Unit, was: HexPos, flush: () => void = () => {}): boolean {
  if (unit.down) return false;
  const stopped = enterSurface(ctx, unit, flush);
  if (!unit.down) enterWeather(ctx, unit, flush);
  if (!unit.down) cameBeside(ctx, unit, was, flush);
  if (!unit.down) ctx.onStep?.(unit, flush);
  return !stopped && !unit.down;
}

/**
 * Knock `target` one hex directly away from `from`. Against a wall, a cliff face, a hex its enemies hold or one full
 * of its own side it takes a knock (KNOCK_DAMAGE, grown by forceDamage: `by` and the `stat` they knocked it with) and
 * falls Prone instead. Toward a drop or a pit it may catch the edge; if it does not, it goes over (shift).
 */
export function push(ctx: Ctx, from: HexPos, target: Unit, by: string, stat?: StatKey, moving?: Force): Shift {
  const f = moving ?? force(ctx, target, by, { stat });
  const dest = shoveDest(from, target.pos);
  const was = target.pos;
  const went = shiftIn(ctx, f, dest);
  if (went === "blocked") {
    f.tell(() => {
      ctx.events.push({ t: "shoved", id: by, target: target.id, from: target.pos, to: null });
      const hard = f.knock;
      const rolled = rollShown(ctx.rng, rangeFor(forceDamage(ctx.state, KNOCK_DAMAGE * (1 + (hard?.pct ?? 0) / 100), by, stat)));
      damage(ctx, target, rolled.total, { actor: by, what: "shove", dice: rolled });
      addCondition(ctx, target, "prone", 1);
      if (hard?.leaves && !target.down) inflict(ctx, target, hard.leaves, unitById(ctx.state, by));
    });
  } else if ((went === "moved" || went === "fell") && !target.down) {
    f.tell(() => arrive(ctx, target, was));
  }
  if (!moving) f.end();
  return went;
}

/** Hexes further `by` knocks, drives or drags an enemy, for what they hold (PassiveDef `forceFurther`: Excessive Force). */
const forceFurther = (by: Unit, target: Unit): number => (by.side === target.side ? 0 : passiveDefs(by.passives).reduce((n, d) => n + (d.forceFurther ?? 0), 0));

/**
 * Knock `target` back up to `base` hexes (and what `by` holds adds: forceFurther), a hex at a time, straight away from `by` (from the hex of it nearest them, if it is
 * a big one): it stops at the first that does not simply move it. Against a wall it is one knock, not one for every hex
 * still to go; over an edge it falls and that is the end of it. However far it goes, it is one forced movement (Force).
 * `toward`: a hex it is aimed at (a push `aimed`): it goes along the straight line from where it stands through that hex,
 * as a line ability's is laid (geometry.ts lineFrom: any way round, between the six too), hex by hex, in place of straight
 * away from `by`. The line is not cut short at rock, so a wall in the way is a knock into it. `knock`: a knock on the way
 * is harder (a push `knock`).
 */
export function knockBack(ctx: Ctx, by: Unit, target: Unit, base: number, stat?: StatKey, opts: { toward?: HexPos; knock?: HardKnock } = {}): void {
  const hexes = base + (base > 0 ? forceFurther(by, target) : 0);
  const f = force(ctx, target, by.id, { stat, ...(opts.knock ? { knock: opts.knock } : {}) });
  const toward = opts.toward;
  const line = toward ? lineThrough(target.pos, toward, hexes) : [];
  for (let k = 0; k < hexes && !target.down; k++) {
    let from: HexPos;
    if (toward) {
      // The next hex of the line out of where it began; if it is not the one beside it (a line can wander a step), the nearest of the six ways to it.
      const next = line[k];
      const way = hexDistance(target.pos, next) === 1 ? { q: next.q - target.pos.q, r: next.r - target.pos.r } : directionToward(target.pos, next);
      from = { q: target.pos.q - way.q, r: target.pos.r - way.r };
    } else from = nearOf(by, target.pos);
    if (push(ctx, from, target, by.id, stat, f) !== "moved") break;
  }
  f.end();
}

/**
 * Overwhelm: an attack with Strength that does no harm (as a Shove). On a hit, it is driven straight back from the user, a hex at a time,
 * up to `hexes`. Driven into what nobody can pass (rock, a wall, a chest, a cliff face) it is Stunned; into somebody (a hex its
 * enemies hold, or one full of its own side), it just stops; over an edge, it falls (unless it catches the edge), and that ends the
 * drive. How far it goes is by how the roll lands (`byLanding`: a critical, a weak hit). Returns whether it hit, weakly too.
 */
export function overwhelm(ctx: Ctx, unit: Unit, n: Numbers, target: Unit, opts: Extract<Effect, { kind: "overwhelm" }>): boolean {
  const { state } = ctx;
  const roll = attackRoll(ctx, unit, target, { label: n.label, bonus: HERO_ROLLS.toHit, melee: true, glances: opts.byLanding?.weak !== undefined });
  const landed = landing(roll);
  const driven = landed === "none" ? 0 : landed === "full" ? opts.hexes : (opts.byLanding?.[landed] ?? opts.hexes);
  const hexes = driven + (driven > 0 ? forceFurther(unit, target) : 0);
  if (hexes <= 0) {
    ctx.events.push({ t: "miss", actor: unit.id, target: target.id, what: n.blow.what });
    return false;
  }
  const dir = directionToward(unit.pos, target.pos);
  // The whole drive is one forced movement (Force).
  const f = force(ctx, target, unit.id, { stat: opts.stat });
  for (let i = 0; i < hexes && !target.down; i++) {
    const dest = { q: target.pos.q + dir.q, r: target.pos.r + dir.r };
    const full = !pitAt(state.map, dest) && !solid(tileAt(state.map, dest)) && !blockerAt(state, dest) && elevOf(state.map, dest) - elevOf(state.map, target.pos) < 2 && !roomAt(state, dest, target);
    const was = target.pos;
    const went = shiftIn(ctx, f, dest);
    if (went === "heavy") break;
    if (went === "blocked") {
      f.tell(() => {
        if (!full || i === 0) ctx.events.push({ t: "shoved", id: unit.id, target: target.id, from: target.pos, to: null });
        if (!full) addCondition(ctx, target, "stunned", opts.stun);
      });
      break;
    }
    if (went !== "moved") break;
    // Ground that trips it (ice) ends the drive there.
    if (!f.tell(() => arrive(ctx, target, was))) break;
  }
  f.end();
  return true;
}

/** The six ways a step can go, as the hexes' own axial directions. */
const SIX_WAYS: readonly HexPos[] = [{ q: 1, r: -1 }, { q: 1, r: 0 }, { q: 0, r: 1 }, { q: -1, r: 1 }, { q: -1, r: 0 }, { q: 0, r: -1 }];

/**
 * The next hex a pull drags `target` into on its way to `to`: one that brings it a hex nearer, the straightest first, the
 * other way round if that one is barred (so it comes on round a rock rather than stopping), or null once it is beside `to`
 * or can get no nearer. Never past `to`, nor onto it: each step is aimed afresh at where `to` is.
 */
function pullStep(state: ZoneState, target: Unit, to: HexPos): HexPos | null {
  const now = hexDistance(target.pos, to);
  if (now <= 1) return null;
  const straight = directionToward(target.pos, to);
  const nearer = SIX_WAYS.map((d) => ({ q: target.pos.q + d.q, r: target.pos.r + d.r })).filter((h) => hexDistance(h, to) < now);
  const ahead = { q: target.pos.q + straight.q, r: target.pos.r + straight.r };
  nearer.sort((a, b) => Number(!sameHex(a, ahead)) - Number(!sameHex(b, ahead)));
  return nearer.find((h) => shiftInto(state, target.pos, h, target)) ?? nearer[0] ?? null;
}

/** Hexes a drag that goes all the way (Effect `pull` `all`) tries at most: more than any map is wide. */
const PULL_ALL = 64;

/**
 * Drag `target` up to `hexes` toward `unit` (or all the way, if the effect says `all`), stopping beside them or at
 * anything in the way, which a hex the puller's side holds is (Throw Pike). Dragged over an edge, it falls.
 */
export function pull(ctx: Ctx, unit: Unit, target: Unit, e: Extract<Effect, { kind: "pull" }>): void {
  const { hexes, stat } = e;
  if (sameHex(target.pos, unit.pos)) return;
  // The whole drag is one forced movement (Force): one haul.
  const f = force(ctx, target, unit.id, { pulled: true, stat });
  // As far as there is to go (Effect `pull` `all`): the drag stops beside its user anyway, or where the way is shut.
  const far = e.all ? PULL_ALL :  hexes + (hexes > 0 ? forceFurther(unit, target) : 0);
  for (let i = 0; i < far && !target.down; i++) {
    const dest = pullStep(ctx.state, target, unit.pos);
    if (!dest) break;
    const was = target.pos;
    if (shiftIn(ctx, f, dest) !== "moved") break;
    // Ground that trips it (ice) ends the drag there.
    if (!f.tell(() => arrive(ctx, target, was))) break;
  }
  f.end();
}


/**
 * The way `user` backs away up to `hexes` hexes with `target` hauled along behind it (a `drag` effect), or null if it has
 * no way to. Each of the six straight lines is tried a hex at a time: the user steps, and the target steps into the hex it
 * has just left, and the line ends where either of them would be barred (shiftInto: rock, a wall, someone in the way, a
 * drop or a pit; nothing is dragged over an edge). The line chosen leaves the target furthest from the others of its own
 * side (the sum of their distances: pulling a hero out from among its friends), and after that goes furthest. `path` is the
 * user's hexes in turn and `trail` the target's, as many of each.
 */
export function dragLine(state: ZoneState, user: Unit, target: Unit, hexes: number): { path: HexPos[]; trail: HexPos[] } | null {
  if (hexDistance(user.pos, target.pos) !== 1 || big(user) || big(target)) return null;
  const start = { user: user.pos, target: target.pos };
  const mates = state.units.filter((u) => u.side === target.side && u.id !== target.id && !u.down && !u.away);
  let best: { path: HexPos[]; trail: HexPos[]; apart: number } | null = null;
  for (const dir of SIX_WAYS) {
    const path: HexPos[] = [];
    const trail: HexPos[] = [];
    for (let i = 0; i < hexes; i++) {
      const was = user.pos;
      const dest = { q: was.q + dir.q, r: was.r + dir.r };
      if (shiftInto(state, was, dest, user)?.how !== "open") break;
      // The user has gone: the hex it left is the one the target is hauled into.
      user.pos = dest;
      if (shiftInto(state, target.pos, was, target)?.how !== "open") {
        user.pos = was;
        break;
      }
      target.pos = was;
      path.push(dest);
      trail.push(was);
    }
    const end = target.pos;
    user.pos = start.user;
    target.pos = start.target;
    if (path.length === 0) continue;
    const apart = mates.reduce((n, m) => n + hexDistance(end, m.pos), 0);
    if (!best || apart > best.apart || (apart === best.apart && path.length > best.path.length)) best = { path, trail, apart };
  }
  return best && { path: best.path, trail: best.trail };
}

/**
 * Drag (a `drag` effect): `user` backs away along the line dragLine picks and `target` is hauled along behind it, both at
 * once, drawing no blows from anyone. Told as one `dragged` event; each then meets the ground where it comes to rest
 * (arrive), as anyone moved by other than their own walk does.
 */
export function dragAway(ctx: Ctx, user: Unit, target: Unit, e: Extract<Effect, { kind: "drag" }>, via: string): void {
  if (user.down || target.down || tooHeavy(ctx, target)) return;
  const line = dragLine(ctx.state, user, target, e.hexes);
  if (!line) return;
  const from = user.pos;
  const targetFrom = target.pos;
  user.pos = line.path[line.path.length - 1];
  target.pos = line.trail[line.trail.length - 1];
  ctx.events.push({ t: "dragged", id: user.id, target: target.id, from, targetFrom, path: line.path, trail: line.trail, via });
  arrive(ctx, user, from);
  if (!target.down) arrive(ctx, target, targetFrom);
}

/**
 * The hexes of an arc behind `target`, as seen from `from` (a `raise` effect's `behind-arc`): the hex straight behind
 * them, on the far side from whoever it is for (the nearest of the six ways to the line from them through the target), and,
 * for `hexes` 3, the two either side of it that also touch the target. The middle one comes second.
 */
export function behindArc(from: Unit, target: Unit, hexes: 1 | 3): HexPos[] {
  const way = directionToward(nearOf(from, target.pos), target.pos);
  const at = SIX_WAYS.findIndex((d) => d.q === way.q && d.r === way.r);
  const go = (k: number): HexPos => {
    const d = SIX_WAYS[(at + k + 6) % 6];
    return { q: target.pos.q + d.q, r: target.pos.r + d.r };
  };
  return hexes === 3 ? [go(-1), go(0), go(1)] : [go(0)];
}

/**
 * A `raise` effect, once its blow has landed on `target`: a weather that blocks (a wall of vines) goes up on the hexes of the
 * arc behind them (behindArc), each that can hold it. A hex that is rock, a pit, a chest or another wall, or that its user
 * stands on, gets none. Anyone on a hex it would rise on (of either side) is shoved clear first, as one forced movement
 * (Force: drawing no blows, meeting an edge or the ground on arrival as any shove does): a hex straight on, away from the
 * target along the line through that hex, if it is open; if not, an open hex beside theirs picked at random by the zone's
 * rng. An open hex is one they could simply step onto, never one of the arc itself; with none to go to, or too heavy to
 * be moved (tooHeavy), that hex gets no wall. The hexes that did are told as one weather, with `via` the ability.
 */
export function raiseBehind(ctx: Ctx, user: Unit, target: Unit, e: Extract<Effect, { kind: "raise" }>, via: string): void {
  const { state } = ctx;
  const arc = behindArc(user, target, e.hexes);
  const open = (from: HexPos, to: HexPos, who: Unit) => !arc.some((p) => sameHex(p, to)) && shiftInto(state, from, to, who)?.how === "open";
  const walled: HexPos[] = [];
  for (const hex of arc) {
    const tile = tileAt(state.map, hex);
    if (!tile || solid(tile) || pitAt(state.map, hex) || blockerAt(state, hex) || covers(user, hex)) continue;
    let clear = true;
    for (const who of state.units.filter((u) => !u.away && covers(u, hex) && !(u.down && u.side === "enemy"))) {
      if (who.id === target.id) { clear = false; break; }
      if (tooHeavy(ctx, who)) { clear = false; break; }
      // Straight on, away from the target along the line through this hex; else any open hex beside theirs, at random.
      const straight = { q: 2 * hex.q - target.pos.q, r: 2 * hex.r - target.pos.r };
      let dest: HexPos | undefined = open(who.pos, straight, who) ? straight : undefined;
      if (!dest) {
        const spots = hexNeighbors(who.pos, state.map.grid).filter((p) => open(who.pos, p, who));
        if (spots.length > 0) dest = spots[ctx.rng.int(0, spots.length - 1)];
      }
      if (!dest) { clear = false; break; }
      const was = who.pos;
      const f = force(ctx, who, user.id);
      if (shiftIn(ctx, f, dest) === "moved" && !who.down) f.tell(() => arrive(ctx, who, was));
      f.end();
    }
    if (clear) walled.push(hex);
  }
  if (walled.length > 0) makeWeather(ctx, e.weather, walled, user, via);
}

/** Carry a unit along `line` from where it stands toward the far end, as far as the way is open: over an edge or into a pit, if that is where the line goes. */
export function sweepAlong(ctx: Ctx, target: Unit, line: HexPos[], by: string, stat?: StatKey): void {
  if (tooHeavy(ctx, target)) return;
  // The whole sweep, over the edge at its end too, is one forced movement (Force).
  const f = force(ctx, target, by, { stat });
  sweepIn(ctx, f, line);
  f.end();
}

/** sweepAlong, as the Force `f`. */
function sweepIn(ctx: Ctx, f: Force, line: HexPos[]): void {
  const { target } = f;
  const start = target.pos;
  const from = line.findIndex((p) => sameHex(p, target.pos));
  // Across open ground it is one sweep: as far along the line as the way is level and open.
  let j = from + 1;
  for (; j < line.length; j++) {
    const into = shiftInto(ctx.state, target.pos, line[j], target);
    if (!into || into.how !== "open") break;
    target.pos = line[j];
    f.step(line[j]);
  }
  if (j > from + 1 && !f.tell(() => arrive(ctx, target, start))) return;
  // And then, if the line goes on over an edge or into a pit (or ends at the water's edge, or the land's): so does the wave.
  let over: HexPos | null = j < line.length ? line[j] : null;
  const last = line[line.length - 1];
  if (!over && last && sameHex(target.pos, last) && line.length >= 2) {
    const before = line[line.length - 2];
    over = { q: last.q + (last.q - before.q), r: last.r + (last.r - before.r) };
    if (!pitAt(ctx.state.map, over)) over = null;
  }
  if (!over || target.down) return;
  const into = shiftInto(ctx.state, target.pos, over, target);
  if (!into || into.how === "open") return;
  const was = target.pos;
  if (shiftIn(ctx, f, over) === "fell" && !target.down) f.tell(() => arrive(ctx, target, was));
}

/**
 * Whirlwind (a `launch` effect): `target` is thrown up and comes down on a hex within `e.range` of `centre`, picked at
 * random from the empty ones it could stand on (not a pit), never the one it left, and falls `e.levels` levels as it lands
 * (dropDown). One too heavy to move stays put; with nowhere to come down, it stays where it is.
 */
export function launchUp(ctx: Ctx, by: Unit, target: Unit, centre: HexPos, e: Extract<Effect, { kind: "launch" }>): void {
  if (target.down || tooHeavy(ctx, target)) return;
  const { state } = ctx;
  // An empty hex (standable with nobody named): it does not come down on anyone, even where two could share.
  const spots = blast(state.map, centre, e.range).filter((p) => !sameHex(p, target.pos) && standable(state, p) && !pitAt(state.map, p));
  if (spots.length === 0) return;
  const to = spots[ctx.rng.int(0, spots.length - 1)];
  const was = target.pos;
  const f = force(ctx, target, by.id, { flung: true, stat: e.by });
  target.pos = to;
  f.step(to);
  f.tell(() => {
    dropDown(ctx, target, e.levels, by.id, 1, e.by);
    arrive(ctx, target, was);
  });
  f.end();
}

/** Two units trade places at once (a `swap` effect), crossing nothing: no blows drawn, only the ground each comes to. */
export function swapPlaces(ctx: Ctx, a: Unit, b: Unit): void {
  const pa = a.pos, pb = b.pos;
  a.pos = pb;
  b.pos = pa;
  ctx.events.push({ t: "blinked", id: a.id, from: pa, to: pb }, { t: "blinked", id: b.id, from: pb, to: pa });
  arrive(ctx, a, pa);
  arrive(ctx, b, pb);
}

/** Put a unit on another hex at once, crossing nothing: no blows drawn on the way, only the ground where it lands. */
export function blinkTo(ctx: Ctx, unit: Unit, to: HexPos, phase = false, via?: string): void {
  if (sameHex(unit.pos, to)) return;
  const from = unit.pos;
  unit.pos = to;
  ctx.events.push({ t: "blinked", id: unit.id, from, to, ...(phase ? { phase: true as const } : {}), ...(via ? { via } : {}) });
  arrive(ctx, unit, from);
}

/**
 * Pickpocket: `take` gold (its `steal` effect's `gold`, as the user grows it), at least 1, from an enemy whose pockets are not picked
 * yet. A stand-in shows it but banks none.
 */
export function pocket(ctx: Ctx, unit: Unit, target: Unit, take = 1): void {
  if (target.picked || target.side !== "enemy") return;
  target.picked = true;
  const gold = Math.max(1, Math.floor(take));
  if (!unit.controller) ctx.effects.push({ type: "grant", heroId: unit.id, xp: 0, resources: {}, gold });
  ctx.events.push({ t: "spoils", id: unit.id, xp: 0, resources: {}, gold });
}

/** What using an ability costs `unit` in gold (Tactic `price`), as they grow it. Nothing for a stand-in, whose player banks nothing from it either (pocket). */
export function goldPrice(unit: Unit, ability: string): number {
  const gold = unit.controller ? 0 : (tacticFor(unit, ability).price?.gold ?? 0);
  // Less for what the hero holds (PassiveDef `priceCut`: Discount), rounded down.
  const cut = passiveDefs(unit.passives).reduce((n, d) => n + (d.priceCut && (!d.priceCut.abilities || d.priceCut.abilities.includes(ability)) ? d.priceCut.pct : 0), 0);
  return cut > 0 ? Math.floor(gold * Math.max(0, 100 - cut) / 100 + 1e-9) : gold;
}