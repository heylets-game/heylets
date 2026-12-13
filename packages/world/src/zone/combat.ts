// What units do: walk (and get struck at as they leave an enemy's reach),
// use an ability, take one of the common actions, throw something, and,
// for an enemy, make one of its attacks. Each has a check, which says in
// words why it cannot be done, and the doing. Costs and turns are the
// reducer's business (zone.ts); nothing here spends AP but walking. A hero's
// blows, blasts and bombs reach crates too (crates.ts).

import { boardingHexes, diveSpot, mastsOn } from "../voyage/voyage";
import { hexDistance, hexNeighbors, hexSegment, posKey, type HexPos, type StatKey, type Stats } from "@heylets/core";
import { ABILITIES, ENEMIES, onlyInFights, type AbilityDef, type Inflict } from "../content";
import { tileAt, type Poi } from "../map";
import { DEBUFFS, advantageDiceOf, blocked, windFrees, saveDcOf, rollGrows, inPlay, UNTIMED_KEEPS, attackMade, inflictAll, inspireNearest, land, saveAgainst, addCondition, addPart, addUses, addShield, addStacks, healBack, inflict, attackContext, attackRoll, damage, turnLost, defenceOf, giveAway, has, heal, inWater, removeCondition, liveBudget, saveRoll, shieldOf, shieldUnit, strikeDown, unseen, type Blow, type Ctx } from "./engine";
import { kindsWith } from "./conditions";
import { hooksOf } from "./passivehooks";
import { react } from "./traitreactions";
import { cratesOn, crateById, hurtCrate, isCrateId } from "./crates";
import { ENEMY_ABILITIES } from "./enemyabilities";
import { type Spread, bearing, big, caught, close, blast, blast as hexesWithin, blockerAt, courseShare, covers, directionToward, gap, gapTo, meet, nearOf, reaches, ringToward, elevOf, fetterBars, flies, heldAgainst, inFight, lineFrom, lineThrough, pathIn, traitOf, extraOf, pitAt, roomAt, roomFor, sameHex, sees, seesFor, solid, span, stepCost, strikes, inArmsReach, unitById, wallAt, leapCrosses, zoneReach, type Course, type Reached, type Lean, type Pit, reachedByHand } from "./geometry";
import { passiveDef, passiveDefs } from "../classpassives";
import { ACTION_AP, CHAIN_HOP, CHART, CONSTELLATION, COMMON_ACTIONS, CONDITION_INFO, CORAL_ARMOR, ENEMY_EDGE, FORMS, SHANTY, SUMMON_CALLS, ENEMY_BURST, FLEE_RANGE, JUMP_DOWN, JUMP_UP, blinkRange, jumpRange, smuggledKind, THROWABLES, TORCH_GROUND_ROUNDS, abilityStrikes, enemySave, retortDamage, tacticOf, unitTier, unitStrike, unitStrikes, holdsShip, reactionStrike, throwReach, helpOf, shoveOf, weatherRule, type EnemyStrike, type Tactic } from "./kit";
import { damageRange, savesAgainst, throwableFor, healRangeFor, tacticFor } from "./abilityscale";
import { modsOf } from "./mods";
import { damageShares, enemyNumbers, heroNumbers, rollDamage, torchGround, withShares, type Numbers, type UseAim } from "./numbers";
import { aimSpread, blinksAt, effectOf, leapsAt, reachOfTactic, specOfTactic, spreadOf, type AbilitySpec, type Effect, type HardKnock, type MovedBy, type Reach, type SideOf } from "./spec";
import type { KinCall } from "./enemyabilities";
import { HERO_ROLLS, STAT_GROWTH, critMultiplier, scaled, fixedRoll, gotThrough, landing, rangeFor, hitChance, rollRange, rollShown, statOf, type RollRange } from "./rules";
import { seenByHeroes } from "./light";
import { HINDERING, harms, chill, clearSurfaces, dropTorch, enterSurface, ignite, placeSurface } from "./surfaces";
import { stopped, type Drain } from "./unless";
import { FIELD_KINDS, type Budget, type CommonAction, type Condition, type FieldKind, type Landed, type LandedBy, type RollMod, type Side, type Rolled, type Throwable, type Unit, type UnitCondition, type ZoneState } from "./types";
import { burst, clusterHexes, enterWeather, makeQuake, makeWeather, quakeHexes, rainHexes } from "./weather";
import { callKin, summonCall, summonSpots } from "./summon";
import { endForm, formOf } from "./forms";
import { layCurse, drown } from "./drowning";
import { SHANTIES, joinable, shantyOf, songMove } from "./song";
import { constellationHexes, constellationLinks, courseMarks, litFoes } from "./stars";

/** What a thrown bomb's blast is saved against. */

export interface Aim {
  target?: string;
  at?: HexPos;
  /** Where in `at` it is aimed, for a shape that turns with the pointer (clusterHexes). */
  lean?: Lean;
  /** The hexes laid one by one, in the order laid, for a `placed` shape (Stone Wall). */
  hexes?: HexPos[];
  /** Where in each of `hexes` it was aimed, null for nowhere in particular: each clump turns with it (Tactic `clumps`), as one aimed alone does with `lean`. */
  leans?: (Lean | null)[];
  /**
   * For foes picked one at a time (Tactic `picks: "foes"`), which foe on each of `hexes`, by id, one each: two can share
   * a hex (HEX_ROOM), and only the one picked is struck. Left out, or for a hex where it names nobody there, it is the
   * first foe on that hex not picked already (pickedFoes).
   */
  targets?: string[];
}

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
const enemyBlowOfOpportunity = (state: Pick<ZoneState, "options" | "units" | "encounter">, foe: Unit) =>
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
 * Enemies within reach of `unit` that it is about to step out of reach of strike at it, if they still have
 * their reaction. Disengaged, it slips away untouched.
 */
function provoke(ctx: Ctx, unit: Unit, next: HexPos, budget: Budget | null, flush: () => void): void {
  if (!ctx.state.encounter || !inFight(ctx.state, unit.id) || slipsAway(unit, budget)) return;
  const enc = ctx.state.encounter;
  for (const foe of ctx.state.units) {
    if (unit.down) return;
    if (!strikesAsLeaving(ctx.state, foe, unit, unit.pos, next)) continue;
    const blow = foe.side === "enemy" ? enemyBlowOfOpportunity(ctx.state, foe) : undefined;
    flush();
    enc.reacted.push(foe.id);
    ctx.events.push({ t: "reaction", id: foe.id, target: unit.id });
    // Whose blow of opportunity it is, while it is struck: what their gear makes of it (engine.ts, TraitDef `opportunity`).
    ctx.reaction = foe.id;
    if (blow) enemyAct(ctx, foe, blow, unit);
    else {
      const ability = reactionStrike(foe.abilities);
      // What the passives the foe holds do when it lands (PassiveHooks `opportunityLanded`: Hooked leaves the one walking away Slowed).
      if (strike(ctx, foe, ABILITIES[ability], tacticFor(foe, ability), unit)) for (const { hook } of hooksOf(foe, "opportunityLanded")) hook(ctx, foe, unit);
      // A blow of opportunity is an attack too: a Rally goes into it, and it spends a use of any spur (SPURS).
      removeCondition(foe, "rallied");
      attackMade(ctx, foe);
    }
    delete ctx.reaction;
  }
}

/**
 * If a unit's hex has no room for it (it was stopped part-way through one full of its own side), it shuffles to the
 * nearest that has: no cliff climbed or dropped to get there, and not by way of a hex the other side holds.
 */
function standClear(ctx: Ctx, unit: Unit): void {
  // A big one only ever stops where all of it has room (geometry.ts stepCost).
  if (big(unit) ? roomFor(ctx.state, unit, unit.pos) : roomAt(ctx.state, unit.pos, unit)) return;
  if (big(unit)) return;
  const seen = new Set([posKey(unit.pos)]);
  const queue = [unit.pos];
  for (let i = 0; i < queue.length && i < 60; i++) {
    for (const n of hexNeighbors(queue[i], ctx.state.map.grid)) {
      if (seen.has(posKey(n))) continue;
      seen.add(posKey(n));
      if (solid(tileAt(ctx.state.map, n)) || blockerAt(ctx.state, n) || heldAgainst(ctx.state, n, unit.side) || Math.abs(elevOf(ctx.state.map, n) - elevOf(ctx.state.map, queue[i])) >= 2) continue;
      if (roomAt(ctx.state, n, unit)) {
        unit.pos = n;
        ctx.events.push({ t: "moved", id: unit.id, path: [n] });
        return;
      }
      queue.push(n);
    }
  }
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
 * Walk a unit along a path, a step at a time. Each step may draw an opportunity attack, costs
 * movement (when there is a budget: bought with AP as it is needed, a stride at a time), and lands
 * the unit on whatever the ground holds. The walk stops when the unit falls, slips, runs out of
 * movement and AP, or walks into a fight.
 */
export function walk(ctx: Ctx, unit: Unit, path: HexPos[], budget: Budget | null): void {
  let taken: HexPos[] = [];
  // A course charted: steps nearer a mark spend its movement first.
  const marks = budget?.course !== undefined ? courseMarks(ctx.state, unit) : [];
  const course: Course | undefined = marks.length > 0 ? { marks, left: budget!.course! } : undefined;
  const flush = () => {
    if (taken.length > 0) ctx.events.push({ t: "moved", id: unit.id, path: taken });
    taken = [];
  };
  for (const next of path) {
    if (unit.down) break;
    const step = stepCost(budget?.through ? { ...ctx.state, units: [unit] } : ctx.state, unit, unit.pos, next);
    if (!Number.isFinite(step.cost)) break;
    const shareOf = () => (course ? courseShare(course, unit.pos, next, step.cost) : 0);
    while (budget && step.cost - shareOf() > budget.move && buyStride(budget, course));
    const share = shareOf();
    if (budget && step.cost - share > budget.move) break;
    provoke(ctx, unit, next, budget, flush);
    if (unit.down) break;
    const was = unit.pos;
    unit.pos = next;
    if (budget) budget.move -= step.cost - share;
    if (course && share > 0) course.left = budget!.course = course.left - share;
    taken.push(next);
    if (enterSurface(ctx, unit, flush) || unit.down) break;
    enterWeather(ctx, unit, flush);
    if (cameBeside(ctx, unit, was, flush) || unit.down) break;
    if (ctx.onStep?.(unit, flush)) break;
  }
  flush();
  standClear(ctx, unit);
}

/**
 * `unit` has come from `was` to beside someone of the other side it was not beside before, by any way (a step of its
 * walk, or `arrive`: a leap, a dash, a blink, a shove, a drag): what they hold answers it the first time each round
 * (PassiveDef `foeBeside`: Static Charge, a save against their save DC or the damage). Only in a fight. True if it fell.
 */
function cameBeside(ctx: Ctx, unit: Unit, was: HexPos, flush: () => void): boolean {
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
 * the ground underfoot, being seen) is told where it happens: run it through `tell`, and the hexes gone before it are
 * told first. `end` tells the rest; every Force made must be ended.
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
  /** Tell the hexes gone so far, as one event. */
  flush(): void;
  /** Run `fn`; whatever it tells is told after the hexes gone so far. */
  tell<T>(fn: () => T): T;
  /** It is over: the rest of the way told, and what answers being moved by force answers, once. */
  end(): void;
}

/** Start a forced movement (Force). `pulled`: hauled toward `by` on a line, not struck back (told so, and drawn on its feet). */
export function force(ctx: Ctx, target: Unit, by: string, opts: { pulled?: boolean; flung?: boolean; stat?: MovedBy; knock?: HardKnock } = {}): Force {
  let from = target.pos;
  let way: HexPos[] = [];
  let moved = false;
  const flush = () => {
    if (way.length === 0) return;
    const to = way[way.length - 1];
    ctx.events.push({ t: "shoved", id: by, target: target.id, from, to, ...(way.length > 1 ? { path: way } : {}), ...(opts.pulled ? { pulled: true as const } : {}), ...(opts.flung ? { flung: true as const } : {}) });
    from = to;
    way = [];
  };
  return {
    target, by, stat: opts.stat, ...(opts.knock ? { knock: opts.knock } : {}), flush,
    step(to) {
      way.push(to);
      moved = true;
    },
    tell(fn) {
      const mark = ctx.events.length;
      const out = fn();
      if (way.length > 0 && ctx.events.length > mark) {
        const said = ctx.events.splice(mark);
        flush();
        ctx.events.push(...said);
      }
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
 * it carried. A hero (or what a hero called) is hauled back to the brink they went over, down, to be got up again
 * like anyone who has fallen.
 */
export function sink(ctx: Ctx, unit: Unit, into: HexPos, pit: Pit, by: string | null): void {
  ctx.events.push({ t: "sunk", id: unit.id, by, from: unit.pos, into, pit, ...(unit.side === "enemy" ? {} : { hauled: true as const }) });
  if (unit.side === "enemy") unit.lost = pit;
  strikeDown(ctx, unit);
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
const shoveToward = (from: HexPos, at: HexPos): HexPos => ({ q: 2 * at.q - from.q, r: 2 * at.r - from.r });

/**
 * Who an area attack of `side`'s hits: whoever of the other side stands on what `on` says, standing, whether they are in
 * the fight or not, and whether or not they can be seen. A hero whose player has left (`away`) is spared, as they are
 * from every blow, until the player comes back. (What an enemy weighs when it picks an attack leaves the hidden and those
 * outside the fight out, as it does not know they are there: ai.ts. This is only who is really struck.)
 */
const struckBy = (state: ZoneState, side: Side, on: (u: Unit) => boolean): Unit[] => state.units.filter((u) => u.side !== side && !u.down && !u.away && on(u));

/** A drain (a Soul Drain, a troll's Chomp): its user heals its share of what the blow dealt, rounded to nearest and at least 1, unless something stops it. */
function drainInto(ctx: Ctx, user: Unit, dealt: number, drain: Drain | undefined, what: string): void {
  if (!drain || dealt <= 0 || user.down || stopped(ctx.state, user, drain.unless)) return;
  heal(ctx, user, Math.max(1, Math.round(dealt * drain.share)), { actor: user.id, what });
}

/** What a blow's shock does to those beside its target (a Water Burst's spray, an Ogre's Club Smash). */
interface SplashSpec {
  /** What it does to one beside the target, in full: rolled for each. */
  roll: () => Rolled;
  /** They may save against it (against this DC), or it lands in full. */
  save?: { dc: number; label: string };
  /** Who did it and with what. `splash`: it is logged as the shock of a blow on someone beside its target, not a blow at them. */
  blow: Blow;
  /** The nearest to the target that counts as beside it: 1 leaves out one on the very same hex, 0 does not. */
  minGap: number;
}

/**
 * The shock of a blow on `target` pulses out: every unit of the other side than `side`'s, standing, within a hex of the
 * target (itself left out) is hurt as the spec says. In the order of the zone's units, each fully dealt with in turn.
 */
function splashAround(ctx: Ctx, side: Side, target: Unit, spec: SplashSpec): void {
  for (const victim of struckBy(ctx.state, side, (u) => u.id !== target.id && gap(u, target) >= spec.minGap && gap(u, target) <= 1)) {
    const dice = spec.roll();
    if (spec.save) saveAgainst(ctx, [victim], { ...spec.save, dice, blow: spec.blow });
    else land(ctx, victim, dice, "full", "hit", spec.blow);
  }
}

/**
 * A unit has come from `was` to stand on a hex by some other way than a step of its own walk (a leap, a dash, a blink,
 * or moved by force): it meets the ground there, then the weather, then what the other side holds if it has come
 * beside them (cameBeside), then whatever greets anyone arriving on a hex (zone.ts onStep: a field of the other side's,
 * being seen, being drawn into a fight). It is on the hex whatever the ground does to it, so all of them happen even
 * when the ground trips it. Says whether it is still on its feet and free to go on (false: the ground
 * stopped it or it went down). What `onStep` answers ("stop walking") is ignored here: a shove or a drag goes as far as it
 * would have gone, and only a unit's own walk stops on it.
 */
function arrive(ctx: Ctx, unit: Unit, was: HexPos, flush: () => void = () => {}): boolean {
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

/** Turns longer what `user`'s `ability` lays lasts, for what they hold (PassiveDef `curses`: Potent Curses). */
export const cursesLonger = (user: Pick<Unit, "passives">, ability: string): number =>
  passiveDefs(user.passives).reduce((n, d) => n + (d.curses?.abilities.includes(ability) ? d.curses.turns : 0), 0);

/** `list` of what `user`'s `ability` lays, each that lasts some turns lasting cursesLonger more. */
const longerFor = (user: Unit, ability: string, list: Inflict[]): Inflict[] => {
  const more = cursesLonger(user, ability);
  return more > 0 ? list.map((i) => ("turns" in i ? { ...i, turns: i.turns + more } : i)) : list;
};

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
function overwhelm(ctx: Ctx, unit: Unit, n: Numbers, target: Unit, opts: Extract<Effect, { kind: "overwhelm" }>): boolean {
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

/** Hexes a drag that goes all the way (Effect `pull` `all`) tries at most: more than any map is wide. */
const PULL_ALL = 64;

/**
 * Drag `target` up to `hexes` straight toward `unit` (or all the way, if the effect says `all`), stopping beside them or at
 * anything in the way, which a hex the puller's side holds is (Throw Pike). Dragged over an edge, it falls.
 */
function pull(ctx: Ctx, unit: Unit, target: Unit, e: Extract<Effect, { kind: "pull" }>): void {
  const { hexes, stat } = e;
  if (sameHex(target.pos, unit.pos)) return;
  const dir = directionToward(target.pos, unit.pos);
  // The whole drag is one forced movement (Force): one haul.
  const f = force(ctx, target, unit.id, { pulled: true, stat });
  // As far as there is to go (Effect `pull` `all`): the drag stops beside its user anyway, or where the way is shut.
  const far = e.all ? PULL_ALL :  hexes + (hexes > 0 ? forceFurther(unit, target) : 0);
  for (let i = 0; i < far && !target.down; i++) {
    const dest = { q: target.pos.q + dir.q, r: target.pos.r + dir.r };
    if (sameHex(dest, unit.pos)) break;
    const was = target.pos;
    if (shiftIn(ctx, f, dest) !== "moved") break;
    // Ground that trips it (ice) ends the drag there.
    if (!f.tell(() => arrive(ctx, target, was))) break;
  }
  f.end();
}

/** The six ways a step can go, as the hexes' own axial directions. */
const SIX_WAYS: readonly HexPos[] = [{ q: 1, r: -1 }, { q: 1, r: 0 }, { q: 0, r: 1 }, { q: -1, r: 1 }, { q: -1, r: 0 }, { q: 0, r: -1 }];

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
function dragAway(ctx: Ctx, user: Unit, target: Unit, e: Extract<Effect, { kind: "drag" }>, via: string): void {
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
function raiseBehind(ctx: Ctx, user: Unit, target: Unit, e: Extract<Effect, { kind: "raise" }>, via: string): void {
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
function sweepAlong(ctx: Ctx, target: Unit, line: HexPos[], by: string, stat?: StatKey): void {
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
function launchUp(ctx: Ctx, by: Unit, target: Unit, centre: HexPos, e: Extract<Effect, { kind: "launch" }>): void {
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

/** Open ground `who` could be put down on: a floor, nothing built on it, and room for them to stand (roomAt: with nobody named, nobody there at all). */
const standable = (state: ZoneState, pos: HexPos, who?: Unit): boolean => !!tileAt(state.map, pos) && !solid(tileAt(state.map, pos)) && !blockerAt(state, pos) && roomAt(state, pos, who);

/** Why `unit` cannot blink (Smuggler's Route, Tactical Retreat) to `at`, `range` hexes at most, or null if it can. Nothing between counts. */
function blinkWrong(state: ZoneState, unit: Unit, at: HexPos | undefined, range: number): string | null {
  if (!at || sameHex(at, unit.pos) || !tileAt(state.map, at)) return "Pick a hex to go to.";
  if (hexDistance(unit.pos, at) > range) return "Too far.";
  if (fetterBars(unit, unit.pos, at)) return "The chain will not reach.";
  return standable(state, at, unit) ? null : "There is nowhere to stand there.";
}

/**
 * The way `unit` runs to `to` as a `scuttle` effect takes it: the hexes of the shortest walk there (the start left out)
 * that costs no more than `hexes` of movement, ending where it has room to stand. Null: there is no such way, or it is
 * where it is.
 */
export function scuttleWay(state: ZoneState, unit: Unit, to: HexPos | undefined, hexes: number, through = false): HexPos[] | null {
  if (!to || sameHex(to, unit.pos) || !tileAt(state.map, to)) return null;
  const reach = scuttleReach(state, unit, hexes, through);
  return reach.has(posKey(to)) ? pathIn(reach.get(posKey(to))!.reach, to) : null;
}

/**
 * Every hex `unit` could scuttle to within `hexes` of movement (a `scuttle` effect; its own hex left out), each with the
 * flood it was found in, for pathIn. `through`: nobody bars the way (the ground is read as if empty of everyone else),
 * but it must still have room to end on (roomAt).
 */
export function scuttleReach(state: ZoneState, unit: Unit, hexes: number, through = false): Map<string, Reached & { reach: Map<string, Reached> }> {
  const reach = zoneReach(through ? { ...state, units: [unit] } : state, unit, hexes);
  const out = new Map<string, Reached & { reach: Map<string, Reached> }>();
  for (const [key, r] of reach) if (r.stop && !sameHex(r.pos, unit.pos) && (!through || roomAt(state, r.pos, unit))) out.set(key, { ...r, reach });
  return out;
}

/**
 * Where an ally beside `unit` arrives when it is taken along to `dest`: beside it, on the same side of it as they
 * stood of `unit` if that is open, else the open hex nearest that. The hexes the two of them are leaving count as
 * open. Null if there is no room beside `dest`.
 */
export function carrySpot(state: ZoneState, unit: Unit, ally: Unit, dest: HexPos): HexPos | null {
  const want = { q: dest.q + ally.pos.q - unit.pos.q, r: dest.r + ally.pos.r - unit.pos.r };
  const leaving = (p: HexPos) => sameHex(p, unit.pos) || sameHex(p, ally.pos);
  const open = hexNeighbors(dest, state.map.grid).filter((p) => leaving(p) ? !solid(tileAt(state.map, p)) : standable(state, p, ally));
  return open.sort((a, b) => hexDistance(a, want) - hexDistance(b, want) || a.q - b.q || a.r - b.r)[0] ?? null;
}

/** Whether an effect for one side (a `swap`'s, a `beside`'s `side`) is for `who`, as `user` sees them. One that says no side is for either. */
const forSide = (e: { side?: SideOf } | undefined, user: Unit, who: Unit): boolean =>
  !!e && (!e.side || (e.side === "own") === (who.side === user.side));

/**
 * Where `unit` arrives to stand beside `target` (a `beside` effect: Bait and Switch): the open hex beside any of its
 * hexes nearest where `unit` stands, the chain it is held by allowing, and always out of harmful ground if any such
 * hex is, however much further. Its own hex, if it is beside them already (and not on harmful ground with a safe hex
 * free). Null if there is no room beside them.
 */
export function besideSpot(state: ZoneState, unit: Unit, target: Unit): HexPos | null {
  const body = span(target);
  const near = body.flatMap((p) => hexNeighbors(p, state.map.grid)).filter((p, i, all) => !covers(target, p) && all.findIndex((q) => sameHex(q, p)) === i);
  const spots = near.filter((p) => sameHex(p, unit.pos) || (standable(state, p, unit) && !fetterBars(unit, unit.pos, p)));
  const harmful = (p: HexPos) => (harms(unit, state.surfaces[posKey(p)]?.kind) ? 1 : 0);
  return spots.sort((a, b) => harmful(a) - harmful(b) || hexDistance(unit.pos, a) - hexDistance(unit.pos, b) || a.q - b.q || a.r - b.r)[0] ?? null;
}

/**
 * Why what `tactic` does to move its user by `target` (a `swap`, a `beside`) cannot be done, or null if it can. One
 * with neither for `target`'s side cannot be used on them at all.
 */
function shiftWrong(state: ZoneState, unit: Unit, tactic: Tactic, target: Unit): string | null {
  const swap = effectOf(tactic, "swap"), beside = effectOf(tactic, "beside");
  if (forSide(swap, unit, target)) {
    if (big(target)) return `${target.name} is too big to trade places with.`;
    return fetterBars(unit, unit.pos, target.pos) || fetterBars(target, target.pos, unit.pos) ? "The chain will not reach." : null;
  }
  if (forSide(beside, unit, target)) {
    const spot = besideSpot(state, unit, target);
    if (!spot) return `There is nowhere to stand beside ${target.name}.`;
    return sameHex(spot, unit.pos) ? `You are beside ${target.name} already.` : null;
  }
  if (!swap && !beside) return null;
  return target.side === unit.side ? "Pick an enemy." : "Pick an ally.";
}

/** Two units trade places at once (a `swap` effect), crossing nothing: no blows drawn, only the ground each comes to. */
function swapPlaces(ctx: Ctx, a: Unit, b: Unit): void {
  const pa = a.pos, pb = b.pos;
  a.pos = pb;
  b.pos = pa;
  ctx.events.push({ t: "blinked", id: a.id, from: pa, to: pb }, { t: "blinked", id: b.id, from: pb, to: pa });
  arrive(ctx, a, pa);
  arrive(ctx, b, pb);
}

/** Put a unit on another hex at once, crossing nothing: no blows drawn on the way, only the ground where it lands. */
function blinkTo(ctx: Ctx, unit: Unit, to: HexPos, phase = false, via?: string): void {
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
function pocket(ctx: Ctx, unit: Unit, target: Unit, take = 1): void {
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

// ---------- a hero's abilities ----------

/**
 * The hexes `spread` covers, used from `from` and aimed at `at` (which a burst and the hexes beside do not use). Never
 * a hex with no ground under it, whatever the shape: nothing stands there to be caught, and nothing is laid there.
 */
export function spreadOver(state: ZoneState, spread: Spread, from: HexPos, at: HexPos): HexPos[] {
  return shapeHexes(state, spread, from, at).filter((p) => !!tileAt(state.map, p));
}

function shapeHexes(state: ZoneState, spread: Spread, from: HexPos, at: HexPos): HexPos[] {
  switch (spread.shape) {
    case "cluster":
      return clusterHexes(state, from, at, spread.size, spread.lean);
    case "blast":
      return blast(state.map, at, spread.radius);
    case "sweep":
      return sweepHexes(state, from, at, spread.rows);
    case "cone":
      return coneHexes(state, from, at, spread.rows);
    case "line":
      return lineFrom(state.map, from, at, spread.length, spread.width);
    case "arc":
      return arcHexes(state, from, at);
    case "burst":
      return blast(state.map, from, spread.radius).filter((p) => !sameHex(p, from));
    case "adjacent":
      return hexNeighbors(from, state.map.grid);
  }
}

/**
 * The hexes an ability covers, for one that takes a shape: what is lit up before it is used, and what it then hits.
 * `target`: the ally an ability that reaches round an ally (North Star) is used on. `lean`: where in `at` it is aimed (Aim).
 */
export function abilityArea(state: ZoneState, unit: Unit, ability: string, at?: HexPos, target?: string, lean?: Lean, hexes?: readonly HexPos[], leans?: readonly (Lean | null)[]): HexPos[] {
  const tactic = tacticFor(unit, ability);
  if (tactic.shape === "placed") return clumpsOf(state, unit, hexes ?? [], tactic.clumps, leans);
  if (effectOf(tactic, "starStrike")) return at ? constellationHexes(state, unit, at) : [];
  if (effectOf(tactic, "newMoon")) return litFoes(state, unit).map((u) => u.pos);
  if (effectOf(tactic, "northStar")) {
    const ally = target ? unitById(state, target) : unit;
    return ally ? [ally.pos, ...hexNeighbors(ally.pos, state.map.grid)] : [];
  }
  if (effectOf(tactic, "weather")?.weather === "rain") return at ? rainHexes(state, unit.pos, at, lean) : [];
  return spreadOn(state, aimSpread(tactic), unit.pos, at, lean) ?? [];
}

/**
 * The hexes laid one by one, each grown into a clump of `clumps` hexes about it (Tactic `clumps`), turned as the pointer
 * was in it (`leans`, as clusterHexes is with one) or else toward `user`, each hex once however many clumps take it in;
 * or as they are, without.
 */
export function clumpsOf(state: ZoneState, user: Unit, laid: readonly HexPos[], clumps?: number, leans?: readonly (Lean | null)[]): HexPos[] {
  if (!clumps) return [...laid];
  const out = new Map<string, HexPos>();
  for (const [i, at] of laid.entries()) for (const p of clusterHexes(state, user.pos, at, clumps, leans?.[i] ?? undefined)) out.set(posKey(p), p);
  return [...out.values()];
}

/** Adds `more` to each AP of a unit's movement for the rest of its turn, if it is in the middle of one in a fight. Says whether it was. */
function moveMore(state: ZoneState, unit: Unit, more: number): boolean {
  const budget = liveBudget(state, unit);
  if (!budget) return false;
  if (budget.stride > 0) budget.stride += more;
  return true;
}

/**
 * A cone's hexes: 1 hex out from `from`, then 2 beyond it, then 3, as far as `length` rows, each row the hexes of its
 * ring round `from` nearest the straight line through `toward`. So it points whichever way it is aimed, a sixth of the
 * way round wide, and always the same size. What a wall or a corner hides from `from` is left out.
 */
export function coneHexes(state: ZoneState, from: HexPos, toward: HexPos, length: number): HexPos[] {
  const aim = bearing(from, toward);
  const out: HexPos[] = [];
  for (let row = 1; row <= length; row++) {
    for (const p of ringToward(from, row, aim, row)) {
      if (tileAt(state.map, p) && !solid(tileAt(state.map, p)) && sees(state.map, from, p)) out.push(p);
    }
  }
  return out;
}

/** A swing's three hexes: the one beside `from` toward `toward`, and the two beside both it and `from`. */
export function arcHexes(state: ZoneState, from: HexPos, toward: HexPos): HexPos[] {
  const dir = directionToward(from, toward);
  const middle = { q: from.q + dir.q, r: from.r + dir.r };
  return hexNeighbors(from, state.map.grid).filter((p) => hexDistance(p, middle) <= 1);
}

/**
 * A sweep's hexes: `rows` arcs of three, one behind the other, swung from `from` toward `toward`. The first is the
 * arc beside it (arcHexes); each next is the three hexes one further out round the hex straight ahead, as far as it
 * can see.
 */
export function sweepHexes(state: ZoneState, from: HexPos, toward: HexPos, rows: number): HexPos[] {
  const dir = directionToward(from, toward);
  const out = arcHexes(state, from, toward);
  for (let k = 2; k <= rows; k++) {
    const middle = { q: from.q + dir.q * k, r: from.r + dir.r * k };
    const row = [middle, ...hexNeighbors(middle, state.map.grid)].filter((p) => hexDistance(p, from) === k && tileAt(state.map, p) && sees(state.map, from, p));
    out.push(...row);
  }
  return out;
}

/**
 * A dash's way (a `dash` reach), from `from` toward `toward`: the straight line of up to `length` hexes out
 * (lineFrom: it stops at rock and the map's edge), cut short before anything in the way that cannot be passed (a crate,
 * a chest) or, for one that does not fly, ground too high to spring up onto from the hex before. It comes to rest on the
 * furthest hex of what is left that it can stand on (`land`), and `through` is every hex before that. Null: there is
 * nowhere on the line to come to rest.
 *
 * `wide`: a dash that sweeps a band, not a line, catching everyone within that many hexes either side of it too.
 * `struck` is every hex it catches someone on: `through` for a plain line, or, for a band, every hex within `wide` of
 * the line (the hex it comes to rest on included, its own start not), on the map.
 */
export function dashWay(state: ZoneState, unit: Unit, from: HexPos, toward: HexPos, length: number, wide = 0): { through: HexPos[]; land: HexPos; struck: HexPos[] } | null {
  const line: HexPos[] = [];
  let level = elevOf(state.map, from);
  for (const p of lineFrom(state.map, from, toward, length)) {
    const tile = tileAt(state.map, p);
    if (!tile || solid(tile) || blockerAt(state, p)) break;
    if (!flies(unit) && elevOf(state.map, p) > level + JUMP_UP) break;
    level = elevOf(state.map, p);
    line.push(p);
  }
  for (let i = line.length - 1; i >= 0; i--) {
    if (!standable(state, line[i], unit)) continue;
    const through = line.slice(0, i);
    if (wide <= 0) return { through, land: line[i], struck: through };
    const band = new Map<string, HexPos>();
    for (const p of line.slice(0, i + 1)) for (const q of blast(state.map, p, wide)) if (!sameHex(q, from) && tileAt(state.map, q)) band.set(posKey(q), q);
    return { through, land: line[i], struck: [...band.values()] };
  }
  return null;
}

/**
 * The hexes an enemy ability that lands on several at once (its reach's `spread`: a cluster, a blast, a sweep, a cone, a line) covers,
 * used from `from` and aimed at `at`: everyone of the other side on them saves for a weak hit, with no roll to hit. Null for
 * one of any other shape.
 */
export const spreadHexes = (state: ZoneState, spec: AbilitySpec, from: HexPos, at: HexPos): HexPos[] | null => spreadOn(state, spreadOf(spec), from, at);

/** The hexes a burst of `unit`'s reaching `range` covers, standing at `pos`: within `range` of any hex of it, its own left out, on the map. */
export function burstHexes(state: ZoneState, unit: Unit, range: number, pos: HexPos = unit.pos): HexPos[] {
  const all = new Map(span(unit, pos).flatMap((p) => blast(state.map, p, range)).map((p) => [posKey(p), p]));
  return [...all.values()].filter((p) => !covers(unit, p, pos) && !!tileAt(state.map, p));
}

/**
 * The hexes `shape` covers, used from `from` and aimed at `at` (`lean`: where in it, for a clump). One round its user
 * needs no aim. Null for no shape, or none aimed where one is needed.
 */
function spreadOn(state: ZoneState, shape: Spread | undefined, from: HexPos, at: HexPos | undefined, lean?: Lean): HexPos[] | null {
  if (!shape) return null;
  if (shape.shape === "burst" || shape.shape === "adjacent") return spreadOver(state, shape, from, from);
  if (!at) return null;
  // Aimed at its own hex, a swing, a cone or a line has nowhere to point.
  if ((shape.shape === "sweep" || shape.shape === "cone" || shape.shape === "line" || shape.shape === "arc") && sameHex(from, at)) return [];
  return spreadOver(state, shape.shape === "cluster" && lean ? { ...shape, lean } : shape, from, at);
}

/** Whether an ability lands on several hexes at once (spreadHexes), and so is aimed at a hex, not at anyone. */
export const spreads = (spec: AbilitySpec): boolean => !!spreadOf(spec);

/** Why `unit` cannot use this ability on this aim, in words, or null if it can. */
export function checkAbility(state: ZoneState, unit: Unit, ability: string, aim: Aim): string | null {
  const def = ABILITIES[ability];
  if (!def || !unit.abilities.includes(ability)) return "You do not have that ability.";
  // Out of a fight, one for fights alone (onlyInFights) can still go to a friend in one, and so join it (zone.ts reachIn).
  if (onlyInFights(def) && !inFight(state, unit.id) && !(aim.target && inFight(state, aim.target))) return FIGHTS_ONLY;
  const tactic = tacticFor(unit, ability);
  // A big one is in reach if any of its hexes is: said for the nearest of them if none is.
  const reachUnit = (target: Unit): string | null => {
    // A blow by hand at one whose body reaches over to here (a Kraken's arm over her rail, round her mast or round a
    // friend: geometry.ts reachedByHand).
    if (tactic.reach === "melee" && reachedByHand(state, unit, target)) return null;
    // A leap (Lead the Charge): somewhere beside them to spring to, within its range and in sight.
    if (tactic.reach === "melee" && tactic.leap) return leapLanding(state, unit, unit.pos, tactic.range, target) ? null : hexDistance(unit.pos, target.pos) > tactic.range ? `Too far: it has to be within ${tactic.range} hexes.` : "There is nowhere beside it to leap to from here.";
    const tries = span(target).sort((a, b) => hexDistance(unit.pos, a) - hexDistance(unit.pos, b)).map(inReach);
    return tries.includes(null) ? null : tries[0];
  };
  const inReach = (pos: HexPos): string | null => {
    // A big user (a sea monster) reaches from the nearest of its hexes.
    const from = nearOf(unit, pos);
    const dist = hexDistance(from, pos);
    if (tactic.reach === "melee") {
      if (dist > tactic.range) return tactic.range > 1 ? `Too far: it has to be within ${tactic.range} hexes.` : "Too far: you have to be next to it.";
      // A blow that reaches further than the next hex (Long Reach): in sight, with no cliff between.
      if (dist > 1) return inArmsReach(state.map, from, pos, tactic.range) ? null : "It is out of reach from here.";
      return strikes(state.map, from, pos) ? null : elevOf(state.map, pos) > elevOf(state.map, from) ? "It is out of reach up there: climb up to it, or find a ladder." : "It is out of reach down there: climb down to it, or find a ladder.";
    }
    if (dist > tactic.range) return "Out of range.";
    return sees(state.map, from, pos) ? null : "There is no clear line to it.";
  };
  if (tactic.shape === "single" || tactic.shape === "chain") {
    // A crate: a hero can break it with anything that does damage. It is in plain view, lit or not.
    if (isCrateId(state, aim.target)) {
      const crate = crateById(state, aim.target);
      if (!crate) return "It is broken already.";
      if (unit.side !== "hero") return "Pick an enemy.";
      if (!def.damage) return "That does no harm to a crate.";
      return inReach(crate.pos);
    }
    const target = aim.target ? unitById(state, aim.target) : undefined;
    if (!target || target.down || target.side === unit.side) return "Pick an enemy.";
    if (unit.side === "hero" && !seenByHeroes(state, target)) return "It is too dark to make it out: bring a light, or get beside it.";
    // A blow and then away: where to is checked now, and nothing about the blow can take the hex.
    return reachUnit(target) ?? (effectOf(tactic, "blink") && aim.at ? blinkWrong(state, unit, aim.at, effectOf(tactic, "blink")!.range) : null);
  }
  if (tactic.shape === "arc") {
    if (!aim.at || sameHex(aim.at, unit.pos)) return "Pick which way to swing.";
    const keys = new Set(spreadOver(state, aimSpread(tactic)!, unit.pos, aim.at).map(posKey));
    if (state.units.some((u) => u.side !== unit.side && !u.down && span(u).some((p) => keys.has(posKey(p)) && strikes(state.map, unit.pos, p)))) return null;
    return unit.side === "hero" && def.damage && cratesBeside(state, unit).some((c) => keys.has(posKey(c.pos))) ? null : "No enemy is in that swing.";
  }
  if (tactic.shape === "adjacent") {
    if (state.units.some((u) => u.side !== unit.side && !u.down && reaches(state.map, unit, u))) return null;
    return unit.side === "hero" && def.damage && cratesBeside(state, unit).length > 0 ? null : "No enemy is next to you.";
  }
  // A course is charted by the stars, not by sight: any hex in range will do, seen or not.
  if (effectOf(tactic, "chart")) {
    if (!aim.at || !tileAt(state.map, aim.at)) return "Pick a hex to mark.";
    return hexDistance(unit.pos, aim.at) > tactic.range ? "Out of range." : null;
  }
  // The star goes on any hex in range and in sight; the chain runs from it.
  if (effectOf(tactic, "starStrike")) {
    if (!aim.at || !tileAt(state.map, aim.at)) return "Pick a hex for the star.";
    return inReach(aim.at) ?? (constellationLinks(state, unit, aim.at).length > 0 ? null : `No ally of yours is within ${CONSTELLATION.link} hexes of the star, in clear sight, to link to.`);
  }
  // Foes picked one at a time (Star Cluster): one to `places` of them, each a different one, each in reach and in sight.
  if (tactic.shape === "placed" && tactic.picks === "foes") {
    const hexes = aim.hexes ?? [];
    if (hexes.length === 0) return "Pick an enemy.";
    if (hexes.length > (tactic.places ?? 1)) return (tactic.places ?? 1) === 1 ? "Only one enemy." : `Only ${tactic.places} enemies.`;
    const picked = pickedFoes(state, unit, hexes, aim.targets);
    for (const [i, p] of hexes.entries()) {
      const foe = picked[i];
      if (!foe) return "Pick an enemy.";
      if (picked.indexOf(foe) !== i) return "That enemy is picked already.";
      if (unit.side === "hero" && !seenByHeroes(state, foe)) return "It is too dark to make it out: bring a light, or get beside it.";
      const far = inReach(p);
      if (far) return far;
    }
    return null;
  }
  // The middles of clumps laid one at a time (Meteor Shower): one to `places` of them, each a different hex in reach.
  if (tactic.shape === "placed" && tactic.clumps) {
    const hexes = aim.hexes ?? [];
    if (hexes.length === 0) return "Pick a hex.";
    if (hexes.length > (tactic.places ?? 1)) return `Only ${tactic.places ?? 1} areas.`;
    for (const [i, p] of hexes.entries()) {
      if (!tileAt(state.map, p)) return "Pick a hex.";
      if (hexes.slice(0, i).some((q) => sameHex(q, p))) return "That hex is picked already.";
      const far = inReach(p);
      if (far) return far;
    }
    return null;
  }
  // Hexes laid one at a time (Stone Wall): one to `places` of them, each in reach, each touching one laid before it.
  if (tactic.shape === "placed") {
    const hexes = aim.hexes ?? [];
    if (hexes.length === 0) return "Pick a hex.";
    if (hexes.length > (tactic.places ?? 1)) return `Only ${tactic.places ?? 1} hexes.`;
    const blocks = !!effectOf(tactic, "weather") && weatherRule(effectOf(tactic, "weather")!.weather).blocks;
    for (const [i, p] of hexes.entries()) {
      if (!tileAt(state.map, p)) return "Pick a hex.";
      if (hexes.slice(0, i).some((q) => sameHex(q, p))) return "That hex is picked already.";
      if (i > 0 && !hexes.slice(0, i).some((q) => hexDistance(q, p) === 1)) return "Each hex has to touch one picked before it.";
      // What nobody passes goes on open ground nobody is on, as a blast's does below.
      if (blocks && (sameHex(p, unit.pos) || !standable(state, p) || state.units.some((u) => covers(u, p)))) return "There is no room for that there.";
      const far = inReach(p);
      if (far) return far;
    }
    return null;
  }
  if (tactic.shape === "blast") {
    if (!aim.at || !tileAt(state.map, aim.at)) return "Pick a hex.";
    // What nobody passes (a wall, a mine: WeatherRule `blocks`) goes on open ground: the hex aimed at has to be one somebody could stand on, and nobody is on.
    const raised = effectOf(tactic, "weather")?.weather;
    if (raised && weatherRule(raised).blocks && (sameHex(aim.at, unit.pos) || !standable(state, aim.at) || state.units.some((u) => covers(u, aim.at!)))) return "There is no room for that there.";
    // One claimed by walking onto it (WeatherRule `claim`) goes where somebody could walk.
    if (raised && weatherRule(raised).claim && !standable(state, aim.at)) return "Nobody could get there.";
    // Not beside its user or an ally (Tactic `apart`): further than that from every one of the user's side.
    if (tactic.apart !== undefined && state.units.some((u) => u.side === unit.side && !u.down && gapTo(u, aim.at!) <= tactic.apart!)) return sameHex(unit.pos, aim.at) || gapTo(unit, aim.at) <= tactic.apart ? "Too near you." : "Too near an ally.";
    return inReach(aim.at);
  }
  if (tactic.shape === "line" || tactic.shape === "cone") return aim.at && !sameHex(aim.at, unit.pos) ? null : "Pick a direction.";
  // Anyone but its user, of either side (Bait and Switch): in reach and in sight, and what it does to them possible.
  if (tactic.shape === "unit") {
    const target = aim.target ? unitById(state, aim.target) : undefined;
    if (!target || target.down || target.away || target.id === unit.id) return "Pick an ally or an enemy.";
    if (unit.side === "hero" && target.side !== unit.side && !seenByHeroes(state, target)) return "It is too dark to make it out: bring a light, or get beside it.";
    return reachUnit(target) ?? shiftWrong(state, unit, tactic, target);
  }
  if (tactic.shape === "ally") {
    const target = aim.target ? unitById(state, aim.target) : unit;
    if (!target || target.side !== unit.side) return "Pick an ally.";
    if (target.id === unit.id) return tactic.others ? "Pick an ally, not yourself." : null;
    return reachUnit(target);
  }
  if (effectOf(tactic, "newMoon")) return litFoes(state, unit).length > 0 ? null : "No enemy is lit by Guiding Light.";
  const taunt = effectOf(tactic, "taunt");
  if (taunt) return foesWithin(state, unit, taunt.range).length > 0 ? null : taunt.range === 1 ? "No enemy in the fight is beside you." : `No enemy in the fight is within ${taunt.range} hexes of you.`;
  const summon = effectOf(tactic, "callAlly")?.call;
  if (summon) {
    if (!state.encounter || !inFight(state, unit.id)) return "That is for a fight.";
    if (!aim.at || sameHex(aim.at, unit.pos) || !tileAt(state.map, aim.at)) return "Pick a hex to call it to.";
    const many = SUMMON_CALLS[summon].length > 1;
    return inReach(aim.at) ?? (summonSpots(state, unit, summon, aim.at) ? null : many ? "There is no room for them all there." : "There is nowhere for it to stand there.");
  }
  const blink = effectOf(tactic, "blink");
  if (blink) {
    // A leap (Momentum) lands where a Jump could, within its own reach.
    const wrong = blink.leap ? (!aim.at || sameHex(aim.at, unit.pos) || !tileAt(state.map, aim.at) ? "Pick a hex to go to." : leapWrong(state, unit, aim.at, blink.range)) : blinkWrong(state, unit, aim.at, blink.range);
    if (wrong || !aim.target || aim.target === unit.id) return wrong;
    const ally = unitById(state, aim.target);
    if (!blink.carry || !ally || ally.side !== unit.side) return "Pick an ally beside you to take along.";
    if (!close(ally.pos, unit.pos)) return `${ally.name} has to be beside you to come along.`;
    return carrySpot(state, unit, ally, aim.at!) ? null : `There is no room there for ${ally.name} to arrive.`;
  }
  return null;
}

/** How far afield Show the Way looks for a way to walk to the ally, in steps of open ground. */
const WAY_SEARCH = 30;

/**
 * The hexes `unit` would walk to get to `to`, both ends included: the way the walk itself takes, but over the
 * ground as it would be with nothing lying on it (oil and slime slow the walk, so it would steer round the very
 * stuff Show the Way is to clear). With no way on foot (a cliff, say), the straight line between.
 */
export function wayBetween(state: ZoneState, unit: Unit, to: HexPos): HexPos[] {
  // Only the way to `to` is read, so the flood stops at it (zoneReach `enough`).
  const path = pathIn(zoneReach({ ...state, surfaces: {} }, unit, WAY_SEARCH, undefined, undefined, (r) => sameHex(r.pos, to)), to);
  return path ? [unit.pos, ...path] : hexSegment(unit.pos, to);
}

/**
 * Healing as `unit` rolls them: `dice` (the ability's, grown by the healer: abilityscale.ts healRangeFor), what the
 * healer's gear adds to healing (their own, so in the sum but shown as no chip), and `also`, what of the moment this
 * heal adds besides, shown with it (Rolled `mods`: a Druid's heal on one standing in water).
 */
const rollHeal = (ctx: Ctx, unit: Unit, dice: RollRange, also: RollMod[] = []): Rolled =>
  rollShown(ctx.rng, dice, extraOf(unit, "healing") + also.reduce((n, m) => n + m.n, 0), false, also);

/**
 * What a blow of `tactic`'s adds against `victim` for a condition it has (an `against` effect): its percentage of `base`,
 * rounded down, shown under the condition's name. Nothing when it has no such condition.
 */
function againstMods(a: Extract<Effect, { kind: "against" }> | undefined, victim: Unit, base: number, user: Unit, ability: string): RollMod[] {
  const out: RollMod[] = [];
  const add = (name: string, pct: number) => {
    const n = Math.floor((base * pct) / 100 + 1e-9);
    if (n > 0) out.push({ name, n });
  };
  if (a && has(victim, a.condition)) add(CONDITION_INFO[a.condition].name, a.pct);
  // What the user's passives add for an ability of their element (PassiveDef `against`: Hydroconductivity), on top.
  const element = ABILITIES[ability]?.element;
  if (element) for (const d of passiveDefs(user.passives)) if (d.against?.element === element && has(victim, d.against.condition)) add(d.name, d.against.pct);
  return out;
}

/**
 * `rolled` raised by what its blow adds against `victim` (againstMods), and by its share more for being made with
 * advantage (`edged`: an `edge` effect's `pct`), each a share of what it came to, shown with its other parts of the moment.
 */
function addAgainst(rolled: Rolled, against: Extract<Effect, { kind: "against" }> | undefined, edgePct: number | undefined, victim: Unit, user: Unit, ability: string, edged = false): void {
  const base = rolled.total;
  const edge = edged && edgePct ? Math.floor((base * edgePct) / 100 + 1e-9) : 0;
  for (const m of [...againstMods(against, victim, base, user, ability), ...(edge > 0 ? [{ name: "Advantage", n: edge }] : [])]) {
    rolled.plus += m.n;
    rolled.total += m.n;
    rolled.mods = [...(rolled.mods ?? []), m];
  }
}

/** An ability's damage as `unit` would roll it now: its dice, grown by the hero, and what the moment adds (damageShares). What its tooltip shows. */
export const damageRoll = (state: ZoneState, unit: Unit, def: AbilityDef): RollRange => {
  const dice = damageRange(unit, def);
  const shares = damageShares(state, unit);
  return { min: withShares(dice.min, shares), max: withShares(dice.max, shares) };
};

/** An ability's healing as `unit` would roll it now: its dice, grown by the healer. */
export const healRoll = (unit: Unit, def: AbilityDef): RollRange => healRangeFor(unit, def);

/** Why an ability for fights alone (onlyInFights) cannot be used out of one. */
export const FIGHTS_ONLY = "That is for a fight.";

// ---------- what both sides' abilities do: landing a blow, a blast, and what they leave ----------

/**
 * The conditions an ability of either side leaves on one it reached (decision R1): first what it leaves with no save
 * (`targetEffect`, `byHit`), then what the target saves against (`saveOr`, `bySave`). `hit`: how its roll to hit
 * landed, when it had one: a weak hit asks for no save, and leaves only what the ability says one does. `saved`: how
 * the target's save against its blast came out, when there was one: otherwise it saves now, if the ability leaves
 * anything to save against. `then`: told how that save came out (an enemy's `tether`).
 */
function leaveOn(ctx: Ctx, user: Unit, n: Numbers, target: Unit, how: { hit?: Landed; saved?: Landed } = {}, then?: AfterSave): void {
  if (target.down) return;
  inflictAll(ctx, target, longerFor(user, n.blow.what, n.hitLeaves(how.hit ?? how.saved ?? "full")), user);
  if (!n.against || how.hit === "weak" || target.down || (!n.asksOutOfFight && !inPlay(ctx, target))) return;
  const saved = how.saved ?? landing(saveRoll(ctx, target, n.dc, `Resist ${n.label}`, { against: n.asks, by: user.id }));
  inflictAll(ctx, target, longerFor(user, n.blow.what, n.saveLeaves(saved)), user);
  then?.(target, saved);
}

/** Told how one's save against what an ability leaves came out (leaveOn `then`). */
type AfterSave = (victim: Unit, saved: Landed) => void;

/** How a blow at one target lands, besides its numbers: what each side's ability adds to the shared steps of landBlow. */
interface BlowWay {
  /** A roll to hit, or (`save`) the target's save against the user's DC, as against a blast. */
  by: LandedBy;
  /** A blow by hand: a retort or thorns bite back when it gets through. */
  melee: boolean;
  /** What this blow adds to its damage for the moment, by whether its roll to hit had advantage (1) (a hero's `vsWet`, `edge`, `wading`). */
  also?: (adv: number) => RollMod[];
  /** The damage rolled, raised for this target (a hero's `against`, `edgePct`, `bulwark`). */
  raise?: (rolled: Rolled, adv: number) => void;
  /** Its user grows back a share of what it tears off. */
  drain?: Drain;
  /** After the damage and any retort: what the blow does to those beside the target (an enemy's `splash`). */
  shock?: (rolled: Rolled, landed: Landed) => void;
  /** Told how a save against what it leaves came out (an enemy's `tether`). */
  then?: AfterSave;
}

/**
 * A blow of either side's at one target: a roll to hit (or their save), the damage, a drain, a retort, and what it
 * leaves (leaveOn). Returns how it landed: what else it does when it gets through is its caller's.
 */
function landBlow(ctx: Ctx, user: Unit, n: Numbers, target: Unit, way: BlowWay): Landed {
  const saving = way.by === "save";
  const roll = saving
    ? saveRoll(ctx, target, n.dc, n.label, { against: n.asks, by: user.id, harms: n.harms })
    : attackRoll(ctx, user, target, { label: n.label, bonus: n.toHit, melee: way.melee, harms: n.harms });
  const landed = landing(roll);
  // Advantage on the roll to hit is the user's; on a save it is the target's, and adds nothing to the blow.
  const adv = saving ? 0 : roll.adv;
  // A blow up close that does harm, missed or only grazing: what the target's gear does to whoever struck (Riposte).
  const answered = !saving && way.melee && !!n.harms && (landed === "none" || landed === "weak") && user.side !== target.side;
  // Deflecting (Deflect): a shot or spell from afar that only grazes is turned aside onto the foe nearest, as a graze; one
  // that misses with a natural 1 lands on them in full.
  const deflects = !saving && !way.melee && !!n.harms && has(target, "deflecting") && user.side !== target.side;
  if (landed === "none") {
    const { actor, what } = n.blow;
    ctx.events.push({ t: "miss", actor, target: target.id, what, ...(saving ? { saved: true } : {}) });
    if (answered) react(ctx, target, "missed_me", user);
    if (deflects && roll.kept === 1) deflect(ctx, user, target, rollDamage(ctx, user, n.dice, way.also?.(adv) ?? []), "full");
    return landed;
  }
  if (n.harms) {
    const rolled = rollDamage(ctx, user, n.dice, way.also?.(adv) ?? []);
    way.raise?.(rolled, adv);
    const dealt = land(ctx, target, rolled, landed, way.by, n.blow);
    if (deflects && landed === "weak") deflect(ctx, user, target, rolled, "weak");
    drainInto(ctx, user, dealt, way.drain, n.blow.what);
    // A retort bites back before the blow leaves anything (decision R3).
    if (way.melee && gotThrough(landed)) thorns(ctx, user, target);
    if (answered) react(ctx, target, "missed_me", user);
    way.shock?.(rolled, landed);
  }
  leaveOn(ctx, user, n, target, saving ? { saved: landed } : { hit: landed }, way.then);
  return landed;
}

/**
 * What `attacker` sent at `bearer` turned aside by their Deflect, onto the foe of `bearer`'s nearest them still standing
 * in the fight (the attacker, if they are): `rolled` landing `as`, told as the bearer's Deflect.
 */
function deflect(ctx: Ctx, attacker: Unit, bearer: Unit, rolled: Rolled, as: Landed): void {
  const onto = foesOf(ctx.state, bearer).filter((u) => !u.down && inFight(ctx.state, u.id)).sort((a, b) => gap(a, bearer) - gap(b, bearer) || a.id.localeCompare(b.id))[0];
  if (onto) land(ctx, onto, rolled, as, "hit", { actor: bearer.id, what: "deflect" }, attacker);
}

/**
 * A blast of either side's: everyone in `victims` saves against it (engine.ts saveAgainst), one roll of damage (`dice`)
 * for them all, and is left what it leaves by how they did (leaveOn). `against`: the save keeps off what it leaves as
 * well, so it is made with the stat that does (a blow aimed at one, only saved against). `more`: what one victim takes
 * on top; `after`: what else it does to one it got through to at all; `then`: as leaveOn's.
 */
function landArea(ctx: Ctx, user: Unit, n: Numbers, victims: readonly Unit[], o: { dice: Rolled; against?: boolean; more?: (victim: Unit) => RollMod[]; after?: (victim: Unit, how: Landed) => void; then?: AfterSave }): void {
  saveAgainst(ctx, victims, {
    dc: n.dc, label: n.label, ...(o.against ? { against: n.asks } : {}), dice: o.dice, blow: n.blow, more: o.more,
    after: (victim, how) => {
      leaveOn(ctx, user, n, victim, { saved: how }, o.then);
      o.after?.(victim, how);
    },
  });
}


/** One attack roll with a hero's ability against one target (a swing, a chain's link). Whether it got through (blowAt). */
function strike(ctx: Ctx, unit: Unit, def: AbilityDef, tactic: Tactic, target: Unit): boolean {
  const melee = tactic.reach === "melee";
  return blowAt(ctx, unit, specOfTactic(def, tactic, { kind: "single", range: tactic.range, melee }), heroNumbers(unit, def, tactic), target, melee);
}

/**
 * A blow with an ability at one target, by a roll to hit or (`lands` "save") their save, either side's: what the moment
 * adds to it, its damage, and what it does on getting through. Whether it got through: a weak hit hurts, but nothing
 * else of the ability comes of it unless it says so (`byHit`).
 */
function blowAt(ctx: Ctx, user: Unit, spec: AbilitySpec, n: Numbers, target: Unit, melee: boolean): boolean {
  const { state } = ctx;
  const vsWet = effectOf(spec, "vsWet");
  const edge = effectOf(spec, "edge");
  const wading = effectOf(spec, "wading");
  const bulwark = effectOf(spec, "bulwark");
  const splash = effectOf(spec, "splash");
  const tether = effectOf(spec, "tether");
  const landed = landBlow(ctx, user, n, target, {
    by: spec.lands.kind === "save" ? "save" : "hit",
    melee,
    // What this blow adds for the moment, over what every blow of the user's does.
    also: (adv) => [
      ...(vsWet && has(target, "wet") ? [{ name: "Wet", n: vsWet.n }] : []),
      ...(edge?.n && adv === 1 ? [{ name: "Advantage", n: edge.n }] : []),
      ...(wading && inWater(state, user) ? [{ name: "In water", n: wading.n }] : []),
    ],
    raise: (rolled, adv) => {
      addAgainst(rolled, effectOf(spec, "against"), edge?.pct, target, user, spec.id, adv === 1);
      // Bulwark Strike: harder for the shield carried, but by no more than the most the blow could roll without it.
      if (bulwark) {
        const most = n.dice.max + rolled.plus;
        const extra = Math.min(Math.floor(shieldOf(user) * bulwark.perShield), Math.max(0, Math.floor(most * bulwark.upTo)));
        rolled.plus += extra;
        rolled.total += extra;
        if (extra > 0) rolled.mods = [...(rolled.mods ?? []), { name: "Shield", n: extra }];
      }
    },
    // A drain: its user grows back a share of what it tore off (a troll's, unless it is on fire).
    drain: effectOf(spec, "drain")?.drain,
    // A splash: the shock of the blow pulses out, and every other foe in the fight beside the target is battered by a
    // share of it (of a critical too), or weakly if they get clear (a save).
    shock: splash
      ? (rolled, how) => {
          if (!gotThrough(how)) return;
          const shock = fixedRoll(Math.floor(rolled.total * splash.share * (how === "crit" ? critMultiplier(user) : 1)));
          splashAround(ctx, user.side, target, { roll: () => shock, save: { dc: n.dc, label: n.label }, blow: { ...n.blow, splash: true }, minGap: splash.minGap });
        }
      : undefined,
    // Fettered by it, on a failed save against what it leaves.
    then: tether ? (victim, how) => { if (gotThrough(how)) fetter(ctx, victim, tether, user); } : undefined,
  });
  if (!gotThrough(landed)) return false;
  const resists = () => !saveRoll(ctx, target, n.dc, `Resist ${n.label}`, { by: user.id }).ok;
  const guide = effectOf(spec, "guide");
  if (guide && !target.down && (!guide.save || resists())) addCondition(ctx, target, "guiding_light", guide.turns);
  const drowns = effectOf(spec, "drown");
  if (drowns && !target.down && resists()) drown(ctx, target, drowns.n, n.dc);
  const goad = effectOf(spec, "goad");
  if (goad && !target.down && resists()) tauntBy(ctx, target, goad.rounds, user.id);
  const kindle = effectOf(spec, "kindle");
  if (kindle && !target.down && has(target, "guiding_light")) addStacks(ctx, target, "burning", 1, { tick: kindle.tick });
  // Water Burst: the drench reaches whoever stands beside the target, no roll to hit.
  const spray = effectOf(spec, "spray");
  const sprayDice = spray && n.part?.(spray.share, spray.growth);
  if (sprayDice) splashAround(ctx, user.side, target, { roll: () => rollDamage(ctx, user, sprayDice), blow: n.blow, minGap: 0 });
  // On a big one, what it leaves goes on the hex of it nearest the one who struck.
  const struck = nearOf(target, user.pos);
  if (effectOf(spec, "ignite")) ignite(ctx, struck, user.id, n.ground("fire"));
  const ground = effectOf(spec, "ground");
  if (ground) placeSurface(ctx, ground.underUser ? [struck, user.pos] : [struck], ground.surface, ground.rounds, user.id, n.ground(ground.surface));
  if (effectOf(spec, "chill")) chill(ctx, struck, user.id);
  return true;
}

/** Binding Kelp: no blow and no roll to hit, but the enemy saves or is held: Slowed, or Stunned if it stands in water. */
function bind(ctx: Ctx, unit: Unit, n: Numbers, target: Unit, turns: { slowed: number; stunned: number }): boolean {
  const effect = inWater(ctx.state, target) ? "stunned" : "slowed";
  if (!saveRoll(ctx, target, n.dc, `Resist ${n.label}`, { against: effect, by: unit.id }).ok) addCondition(ctx, target, effect, turns[effect]);
  return true;
}

/**
 * Coral Armor, Barnacle Mail, and an enemy's own retort (a slime's Acid Armor): whoever lands a blow up close on one
 * wearing it is hurt by it. A retort bites back even from one the blow has just killed.
 */
function thorns(ctx: Ctx, attacker: Unit, target: Unit): void {
  if (attacker.down) return;
  const retort = target.side === "enemy" ? ENEMIES[target.kind]?.retort : undefined;
  if (retort) {
    const rolled = rollShown(ctx.rng, retortDamage(retort, unitTier(target), modsOf(ctx.state.options).edge));
    damage(ctx, attacker, rolled.total, { actor: target.id, what: retort.name, dice: rolled });
    if (attacker.down) return;
  }
  const armor = target.conditions.find((c) => c.kind === "coral_armor");
  if (armor) {
    const rolled = rollShown(ctx.rng, rangeFor(armor.carried?.thorns ?? CORAL_ARMOR.thorns));
    damage(ctx, attacker, rolled.total, { actor: target.id, what: "coral_armor", dice: rolled });
  }
  const barbs = traitOf(target, "thorns");
  if (barbs > 0 && !attacker.down) {
    const rolled = rollShown(ctx.rng, rangeFor(barbs));
    damage(ctx, attacker, rolled.total, { actor: target.id, what: "thorns", dice: rolled });
  }
}

/** The crates beside a unit. */
const cratesBeside = (state: ZoneState, unit: Unit) => cratesOn(state, hexNeighbors(unit.pos, state.map.grid));

/**
 * An ability at a crate, either side's. It cannot dodge, so there is no roll: the damage lands, never as a critical
 * hit. Fire lights what will catch under it, and what an ability leaves on the ground is left there.
 */
function smashWith(ctx: Ctx, user: Unit, spec: AbilitySpec, n: Numbers, crate: Poi): void {
  hurtCrate(ctx, crate, withShares(rollRange(ctx.rng, n.dice), damageShares(ctx.state, user)), n.blow);
  if (effectOf(spec, "ignite")) ignite(ctx, crate.pos, user.id, n.ground("fire"));
  const ground = effectOf(spec, "ground");
  if (ground) placeSurface(ctx, [crate.pos], ground.surface, ground.rounds, user.id, n.ground(ground.surface));
}

/**
 * What a hero breaks a crate with when it is simply clicked: the first of their abilities that does damage
 * to one target for ACTION_AP, is ready, and reaches it from where they stand, a blow by hand before a shot
 * or a spell. Null if nothing they have reaches it.
 */
export function crateBlow(state: ZoneState, unit: Unit, crateId: string): string | null {
  const fits = unit.abilities.filter((a) => {
    const t = tacticFor(unit, a);
    return ABILITIES[a]?.damage && t.shape === "single" && t.cost === ACTION_AP && !(unit.cooldowns[a] > 0) && !checkAbility(state, unit, a, { target: crateId });
  });
  return fits.find((a) => tacticFor(unit, a).reach === "melee") ?? fits[0] ?? null;
}

/**
 * What an attack with this ability on this target would be rolled with, before it is made: the chance
 * to hit and why. Null for abilities that are saved against, or that land without a roll, rather than rolled to hit.
 */
export function previewAttack(state: ZoneState, unit: Unit, ability: string, target: Unit): { chance: number; bonus: number; vs: number; adv: -1 | 0 | 1; notes: string[] } | null {
  const def = ABILITIES[ability];
  const tactic = tacticFor(unit, ability);
  if (!def || !["single", "chain", "adjacent", "arc"].includes(tactic.shape) || effectOf(tactic, "overwhelm") || tactic.lands || effectOf(tactic, "bind")) return null;
  const c = attackContext(state, unit, target, { melee: tactic.reach === "melee", harmless: !def.damage });
  const bonus = HERO_ROLLS.toHit + (tactic.toHit ?? 0) + c.mods;
  const vs = defenceOf(target, state);
  // Rolled on more dice than two, if the hero still holds that for this round (PassiveDef `advantageDice`).
  return { chance: hitChance(bonus, vs, c.adv, advantageDiceOf(state, unit)?.dice), bonus, vs, adv: c.adv, notes: c.notes };
}

/** A hero's blow that sets a shield before it lands (a Bulwark Strike's, a Sturdy Blow's): each it has, its size as the user's tactic has it (grown: tacticFor). */
function raiseShields(ctx: Ctx, unit: Unit, spec: AbilitySpec): void {
  for (const e of spec.effects) if (e.kind === "brace") addShield(ctx, unit, e.shield);
}

/** Taunted afresh, for `rounds`, by whoever did it last. */
function tauntBy(ctx: Ctx, target: Unit, rounds: number, by: string): void {
  removeCondition(target, "taunted");
  addCondition(ctx, target, "taunted", rounds);
  const c = target.conditions.find((x) => x.kind === "taunted");
  if (c) c.by = by;
}

/** Note who laid a heal over time on `who` (UnitCondition `by`), for what their gear does as it heals (engine.ts regrow, heal `over`). */
function laidBy(who: Unit, kind: "regenerating" | "rejuvenating", user: Unit): void {
  const held = who.conditions.find((c) => c.kind === kind);
  if (held) held.by = user.id;
}

/** Away from a fight for the rest of the turn, drawing no blows: this fight's Disengage, which a unit has only once (noted so it is never added twice). */
function markDisengaged(ctx: Ctx, unit: Unit, budget: Budget): void {
  budget.disengaged = true;
  const enc = ctx.state.encounter;
  if (enc && !enc.disengaged?.includes(unit.id)) enc.disengaged = [...(enc.disengaged ?? []), unit.id];
}

/** The other side's units still standing. */
const foesOf = (state: ZoneState, unit: Unit): Unit[] => state.units.filter((u) => u.side !== unit.side && !u.down);

/**
 * The foe picked on each of `hexes`, for foes picked one at a time (Tactic `picks: "foes"`: Star Cluster, a sea
 * monster's Lash): the one `targets` names there, else the first foe on that hex not picked already; undefined where
 * there is none. Two can share a hex, so a hex picked strikes only the one picked on it, never both.
 */
export function pickedFoes(state: ZoneState, unit: Unit, hexes: readonly HexPos[], targets?: readonly string[]): (Unit | undefined)[] {
  const out: (Unit | undefined)[] = [];
  for (const [i, p] of hexes.entries()) {
    const there = foesOf(state, unit).filter((u) => covers(u, p));
    out.push(there.find((u) => u.id === targets?.[i]) ?? there.find((u) => !out.includes(u)) ?? there[0]);
  }
  return out;
}

/**
 * `who` is changed into a form by `user` (a `form` effect: Water Elemental Form): the form's condition for its turns,
 * with its HP (`amount`), its Defence and saves, and the stats of `user`'s it lends (kit.ts FORMS `lends`), as `user`
 * has them now; and the form's abilities in place of `who`'s own, put away till it ends (forms.ts endForm). One already
 * in a form has this one in its place, and its own abilities still put away.
 */
function takeForm(ctx: Ctx, user: Unit, who: Unit, e: Extract<Effect, { kind: "form" }>): void {
  const was = formOf(who);
  if (was) who.conditions = who.conditions.filter((c) => c !== was);
  addCondition(ctx, who, e.form, e.rounds, e.hp);
  if (!who.conditions.some((c) => c.kind === e.form)) return endForm(who);
  const def = FORMS[e.form];
  carry(who, e.form, { defence: e.defence, saves: e.saves, ...Object.fromEntries(def.lends.map((k) => [k, statOf(user, k)])) });
  who.formerAbilities ??= [...who.abilities];
  who.abilities = [...def.abilities];
}

/**
 * Put the numbers an ability grew onto the condition of `kind` it left on `unit` (UnitCondition `carried`), for what
 * the condition does to read in place of its kind's own. Numbers of 0 or none are left off; nothing is kept for none.
 */
function carry(unit: Unit, kind: Condition, numbers: Record<string, number | undefined>): void {
  const c = unit.conditions.find((x) => x.kind === kind);
  if (!c) return;
  const kept = Object.fromEntries(Object.entries(numbers).filter((e): e is [string, number] => typeof e[1] === "number"));
  if (Object.keys(kept).length > 0) c.carried = { ...c.carried, ...kept };
}

/**
 * Whether a hero ability rolls to hit and whether it asks a save of what it reaches, as its reach (spec.ts
 * reachOfTactic), how it lands and its effects make it: for a sheet of the hero's numbers (herostats.ts), so it shows a
 * to hit or a save DC only where a fight rolls one. One that reaches hexes or its user (weather, a summon, a chart and
 * the like) rolls neither here unless the ability leaves a condition on a failed save (`saveOr`).
 */
export function abilityChecks(ability: string): { toHit: boolean; save: boolean } {
  const def = ABILITIES[ability];
  const t = tacticOf(ability);
  const reach = reachOfTactic(t).kind;
  const has = (k: Effect["kind"]) => !!effectOf(t, k);
  const toHit = (reach === "single" && !has("bind") && !t.lands && !has("steal")) || reach === "adjacent" || reach === "arc" || (reach === "chain" && t.lands !== "save");
  const save = !!savesAgainst(def?.saveOr, def?.bySave) || t.lands === "save" || reach === "spread" || reach === "around" || !!(has("bind") || effectOf(t, "push")?.save || effectOf(t, "guide")?.save || effectOf(t, "mark")?.save || has("drown") || has("goad"));
  return { toHit, save };
}

/** A hero's ability, as `unit` would use it now (spec.ts specOfTactic): aimed at a crate, it reaches as a blow at one. */
export function heroSpec(unit: Unit, ability: string, crate = false): AbilitySpec {
  const tactic = tacticFor(unit, ability);
  const atCrate = crate && (tactic.shape === "single" || tactic.shape === "chain");
  return specOfTactic(ABILITIES[ability], tactic, atCrate ? { kind: "single", range: tactic.range, melee: tactic.reach === "melee" } : reachOfTactic(tactic));
}

/** Use an ability that has passed its check. Says what was used, then rolls and applies it. */
export function resolveAbility(ctx: Ctx, unit: Unit, ability: string, aim: Aim): void {
  const def = ABILITIES[ability];
  const tactic = tacticFor(unit, ability);
  const { state } = ctx;
  const target = aim.target ? unitById(state, aim.target) : undefined;
  const crate = aim.target && !target ? crateById(state, aim.target) : undefined;
  // Aimed at a crate, a chain goes no further: there is nothing in one to jump from.
  useAbility(ctx, unit, heroSpec(unit, ability, !!crate), heroNumbers(unit, def, tactic), { target, crate, at: aim.at, lean: aim.lean, hexes: aim.hexes, leans: aim.leans, targets: aim.targets });
}

/**
 * After a course is charted: everyone of the user's side whose turn is underway, and who has had no course this turn,
 * gets it now, for each AP they spend on movement from here on. One who has had theirs gets no more for a mark moved.
 */
export function chartCourse(ctx: Ctx, unit: Unit): void {
  const enc = ctx.state.encounter;
  if (!enc) return;
  for (const u of ctx.state.units) {
    const budget = u.side === unit.side && !u.down ? liveBudget(ctx.state, u) : undefined;
    if (budget && budget.course === undefined) budget.course = 0;
  }
}

/** `user` strikes up a shanty (a `shanty` effect, as their ability grew it). One at a time: the new one starts afresh, nobody joined yet. */
export function strikeUp(ctx: Ctx, user: Unit, e: Extract<Effect, { kind: "shanty" }>): void {
  for (const kind of SHANTIES) removeCondition(user, kind);
  addCondition(ctx, user, e.shanty, SHANTY.rounds);
  Object.assign(shantyOf(user)!, { joined: [], joinedOwn: [], surge: 0 });
  carry(user, e.shanty, { ...e.song, heal: e.heal, join: e.join });
  retune(ctx);
}

/**
 * After a shanty is struck up or widened: whoever it now reaches is no longer Slowed under a Wind-god's Shanty, and
 * whoever is mid-turn gets whatever movement for each AP it now owes them (Budget.song is what it has given this turn).
 */
export function retune(ctx: Ctx): void {
  const enc = ctx.state.encounter;
  for (const u of ctx.state.units) {
    if (u.down) continue;
    windFrees(ctx.state, u);
    const budget = liveBudget(ctx.state, u);
    if (!budget) continue;
    const owed = songMove(ctx.state, u) - (budget.song ?? 0);
    if (owed > 0 && budget.stride > 0) {
      budget.stride += owed;
      budget.song = (budget.song ?? 0) + owed;
    }
  }
}

// ---------- an enemy's attacks ----------

/** One of an enemy's attacks: a blow or a shot at `target`, or (an attack on every hero) a burst around itself. */
/** Whether an enemy's attack is a leap at its target (a reach with `leap`): a blow by hand, struck where it lands. */
export const leaps = (attack: EnemyStrike): boolean => leapsAt(attack.spec);

/**
 * Where a leaping attack (a Dire Wolf's Lunge) of `enemy`'s, made from `from`, lands to strike `target`: `from` itself
 * if the target is in reach of a blow from there already; else the open hex beside them nearest `from` that a blow
 * reaches them from, with a clear line to it, not too high to leap up to, and out of fire and poison if there is one.
 * The target must be within the attack's range and in sight. Null: there is no leaping at them from there.
 */
export const lungeLanding = (state: ZoneState, enemy: Unit, from: HexPos, attack: EnemyStrike, target: Unit): HexPos | null =>
  blinksAt(attack.spec) ? blinkLanding(state, enemy, from, attack.range, target) : leapLanding(state, enemy, from, attack.range, target);

/**
 * Where a blink at `target` (a Reach `single` with `leap` "blink": a Cutthroat's Shadowstep) of `enemy`'s from `from`,
 * reaching `range` at most, comes out to strike them: as leapLanding, but with nothing between and no height in the
 * way. The target must still be within its range and in sight. Null: there is no blinking at them from there.
 */
function blinkLanding(state: ZoneState, enemy: Unit, from: HexPos, range: number, target: Unit): HexPos | null {
  if (strikes(state.map, from, target.pos)) return from;
  if (hexDistance(from, target.pos) > range || !seesFor(state, enemy.side, from, target.pos)) return null;
  const spots = hexNeighbors(target.pos, state.map.grid).filter((p) => !sameHex(p, from) && !fetterBars(enemy, from, p) && standable(state, p, enemy) && strikes(state.map, p, target.pos));
  const harmful = (p: HexPos) => (harms(enemy, state.surfaces[posKey(p)]?.kind) ? 1 : 0);
  return spots.sort((a, b) => harmful(a) - harmful(b) || hexDistance(from, a) - hexDistance(from, b) || a.q - b.q || a.r - b.r)[0] ?? null;
}

/** Where `unit`'s leaping ability (a Tactic with `leap`: Lead the Charge) lands to strike `target`, from where they stand: for the fight screen to show. */
export const heroLeapLanding = (state: ZoneState, unit: Unit, range: number, target: Unit): HexPos | null => leapLanding(state, unit, unit.pos, range, target);

/** Where a leap of `enemy`'s from `from`, reaching `range` at most, lands to strike `target` (lungeLanding). */
function leapLanding(state: ZoneState, enemy: Unit, from: HexPos, range: number, target: Unit): HexPos | null {
  if (strikes(state.map, from, target.pos)) return from;
  if (hexDistance(from, target.pos) > range || !seesFor(state, enemy.side, from, target.pos)) return null;
  const rise = elevOf(state.map, from) + JUMP_UP;
  const spots = hexNeighbors(target.pos, state.map.grid).filter(
    (p) => !sameHex(p, from) && !fetterBars(enemy, from, p) && standable(state, p, enemy) && elevOf(state.map, p) <= rise && strikes(state.map, p, target.pos) && sees(state.map, from, p) && !leapCrosses(state, from, p),
  );
  const harmful = (p: HexPos) => (harms(enemy, state.surfaces[posKey(p)]?.kind) ? 1 : 0);
  return spots.sort((a, b) => harmful(a) - harmful(b) || hexDistance(from, a) - hexDistance(from, b) || a.q - b.q || a.r - b.r)[0] ?? null;
}

/**
 * A leaping attack's leap, before the blow: from where it stands to beside `target` (lungeLanding), drawing blows
 * from whoever it leaps out of reach of, as a Jump does, and meeting the ground where it lands. False if it does not
 * get there on its feet to strike.
 */
function lungeAt(ctx: Ctx, enemy: Unit, range: number, target: Unit, via?: string): boolean {
  const to = via ? blinkLanding(ctx.state, enemy, enemy.pos, range, target) : leapLanding(ctx.state, enemy, enemy.pos, range, target);
  if (!to) return false;
  if (sameHex(to, enemy.pos)) return true;
  // A blink: gone and back beside them, crossing nothing and drawing no blows; only the ground it comes out on counts.
  if (via) {
    blinkTo(ctx, enemy, to, false, via);
    return !enemy.down && !blocked(enemy, "acting") && !target.down;
  }
  const from = enemy.pos;
  provoke(ctx, enemy, to, null, () => {});
  if (enemy.down) return false;
  enemy.pos = to;
  ctx.events.push({ t: "jumped", id: enemy.id, from, to, lunge: target.id });
  tumble(ctx, enemy, from, null, JUMP_DOWN);
  if (!arrive(ctx, enemy, from)) return false;
  return !enemy.down && !blocked(enemy, "acting") && !target.down;
}

/**
 * An enemy uses an ability on `target`. One that lands on more than one hex (`area`, `sweep`) is aimed at `at`, which
 * may be a hex beside the target rather than theirs (ai.ts aims it to catch as many as it can); left out, at the target.
 * Each attack it makes spends one count of a Frenzy, once it is over (so the blood it draws in that attack still
 * bleeds); a call to its own side, or for more of it, or a mending of its own, is no attack, and spends none.
 */
export function enemyAct(ctx: Ctx, enemy: Unit, attack: EnemyStrike, target: Unit | null, at?: HexPos): void {
  useAbility(ctx, enemy, attack.spec, enemyNumbers(enemy, attack), { target: target ?? undefined, at });
}

/**
 * Who an ability for its own side (a Pack Leader's Howl) reaches, used from `pos`: every ally of its user in the
 * fight, standing, bar itself, within its `range`. It is heard round corners: no line is needed.
 */
export const alliesReached = (state: ZoneState, enemy: Unit, pos: HexPos, attack: EnemyStrike): Unit[] => alliesWithin(state, enemy, pos, attack.range);

/** Every ally of `unit`'s standing in the fight, bar itself, within `range` of it standing at `pos` (Reach `allies`). */
const alliesWithin = (state: ZoneState, unit: Unit, pos: HexPos, range: number): Unit[] =>
  state.units.filter((u) => u.side === unit.side && u.id !== unit.id && !u.down && inFight(state, u.id) && gap(unit, u, pos) <= range);

/**
 * Who a mending for its own side (a `heal` effect, a Hedge Witch's Witches' Brew) thrown from `from` at `at` lands
 * on: every one of its user's side in the fight, standing (itself too), on any hex of it (spreadHexes; `at` alone for
 * one with no spread).
 */
export const mendedBy = (state: ZoneState, enemy: Unit, from: HexPos, attack: EnemyStrike, at: HexPos): Unit[] => ownOn(state, enemy, spreadOn(state, spreadOf(attack.spec), from, at) ?? [at]);

/** Everyone of `unit`'s side standing in the fight, itself too, on any of `hexes` (Reach `spread` that catches its `own`). */
const ownOn = (state: ZoneState, unit: Unit, hexes: readonly HexPos[]): Unit[] =>
  state.units.filter((u) => u.side === unit.side && !u.down && inFight(state, u.id) && hexes.some((p) => covers(u, p)));

/**
 * A strike at the ship it is beside (a `hull` effect, a Kraken's Crushing Hold): its damage off her hull, never below
 * nothing. A hull holed through is the reducer's to see to (zone.ts: she founders). No attack: no Frenzy is spent.
 */
/**
 * It goes under and comes up across her (a `dive` effect), where voyage.ts diveSpot says: there from now,
 * and at home there (it keeps to where it came up).
 */
function diveAcross(ctx: Ctx, enemy: Unit): void {
  const to = diveSpot(ctx.state, enemy);
  if (!to) return;
  const from = { ...enemy.pos };
  enemy.pos = { ...to };
  enemy.home = { ...to };
  ctx.events.push({ t: "dived", id: enemy.id, from, to: { ...to } });
}

/**
 * Its own has taken hold of her (Mast Grip), and one of its band that climbs (EnemyDef `climbs`: a Kraken) hauls
 * itself up onto her rail by it: whoever stands where it comes up (voyage.ts boardingHexes) is shoved back off the
 * rail, straight away from it.
 */
function haulAboard(ctx: Ctx, gripper: Unit): void {
  const { state } = ctx;
  for (const climber of state.units.filter((u) => !u.down && u.side === gripper.side && !!u.group && u.group === gripper.group && ENEMIES[u.kind]?.climbs)) {
    for (const at of boardingHexes(state.map, climber.pos)) {
      for (const u of state.units.filter((u) => !u.down && u.side !== climber.side && sameHex(u.pos, at))) shift(ctx, u, shoveDest(climber.pos, u.pos), climber.id);
    }
  }
}

function strikeHull(ctx: Ctx, enemy: Unit, name: string, dice: RollRange, grip: number | undefined): void {
  const voyage = ctx.state.voyage;
  if (!voyage || voyage.outcome) return;
  const rolled = rollShown(ctx.rng, dice);
  const took = Math.min(voyage.hull, rolled.total);
  voyage.hull -= took;
  // Taking hold of her nearest mast as it does (Mast Grip): there for so many rounds, in reach of whoever is beside it.
  const v = ctx.state.options.voyage;
  if (grip && v && ctx.state.encounter) {
    const mast = mastsOn(v).sort((a, b) => hexDistance(a, enemy.pos) - hexDistance(b, enemy.pos))[0];
    const aboard = holdsShip(ctx.state, enemy);
    if (mast) enemy.grip = { at: mast, until: ctx.state.encounter.round + grip };
    if (mast && !aboard) haulAboard(ctx, enemy);
  }
  ctx.events.push({ t: "hull_crushed", id: enemy.id, hull: took, name });
}

/** A call for more of its side (a Broodmother's Brood Swarm): so many of a kind come to stand beside it (summon.ts callKin). */
function callForKin(ctx: Ctx, enemy: Unit, call: KinCall): void {
  for (const called of callKin(ctx, enemy, call)) if (!called.down) ctx.onStep?.(called, () => {});
}

/**
 * A field round its user (a Guardian's Slowing Field, a Snow Bear's Blizzard Aura): it carries the field's condition for
 * so many of its turns, and catches those of the other side in it as their turns start or they step in (fieldsCatch).
 * Raising it catches nobody at once. No attack: no Frenzy is spent.
 */
function raiseField(ctx: Ctx, enemy: Unit, field: Extract<Effect, { kind: "field" }>): void {
  addCondition(ctx, enemy, field.field, field.rounds, field.radius);
  // However long it was up for before, it reaches as far as this one does.
  const held = enemy.conditions.find((c) => c.kind === field.field);
  if (held) held.amount = field.radius;
}

/** One field that reaches a unit: who carries it, and the ability it was raised with. */
export interface FieldOver {
  holder: Unit;
  kind: FieldKind;
  /** The carrier's ability that raises it (its a `field` effect is of this kind). */
  ability: string;
}

/**
 * Every field of the other side's that reaches `unit` where it stands (a `field` effect): carried by one standing in
 * the fight, as far as its condition's `amount` from any of its hexes.
 */
export function fieldsOver(state: ZoneState, unit: Unit): FieldOver[] {
  const out: FieldOver[] = [];
  for (const u of state.units) {
    if (u.side === unit.side || u.down || !inFight(state, u.id)) continue;
    for (const kind of FIELD_KINDS) {
      const reach = u.conditions.find((c) => c.kind === kind)?.amount;
      if (reach === undefined || gap(u, unit) > reach) continue;
      const ability = u.abilities.find((id) => effectOf(ENEMY_ABILITIES[id], "field")?.field === kind);
      if (ability) out.push({ holder: u, kind, ability });
    }
  }
  return out;
}

/** Whoever of the other side carries a Slowing Field (a field that `slows`) that reaches `unit` where it stands, if anyone does. */
export const fieldOver = (state: ZoneState, unit: Unit): Unit | undefined =>
  fieldsOver(state, unit).find((f) => effectOf(ENEMY_ABILITIES[f.ability], "field")?.slows)?.holder;

/**
 * A unit in the fight is in fields of the other side's (as its turn starts, `start`, or as it steps in). One that slows
 * (a Slowing Field) leaves it Slowed until its turn is over, and its movement left this turn is halved at once
 * (engine.ts addCondition); leaving the field does not lift it, and out of it, its next turn is its own pace again. One
 * that does harm (a Blizzard Aura) deals it once in each of its turns (Unit `caughtBy`): its damage with no roll to hit,
 * then a save against its `saveOr` (or, for one that lands by a save, Lashing Tendrils: one save against the damage itself, a weak hit on a success). What it leaves as a turn starts counts for that turn (a Reeling takes its AP now);
 * stepped in later, from the next. Those who fly are caught as well: it is the air.
 */
export function fieldsCatch(ctx: Ctx, unit: Unit, start = false): void {
  const { state } = ctx;
  if (unit.down || !inFight(state, unit.id)) return;
  for (const { holder, ability } of fieldsOver(state, unit)) {
    if (unit.down) return;
    const def = ENEMY_ABILITIES[ability];
    if (effectOf(def, "field")?.slows && !has(unit, "slowed")) {
      addCondition(ctx, unit, "slowed", 1);
      // Only for this turn of theirs: they are Slowed again next turn only if they are still in it then.
      const c = unit.conditions.find((x) => x.kind === "slowed");
      if (c) delete c.fresh;
    }
    if (!(def.damage > 0 || savesAgainst(def.saveOr, def.bySave)) || unit.caughtBy?.includes(holder.id)) continue;
    const strike = unitStrike(state, holder, ability);
    if (!strike) continue;
    (unit.caughtBy ??= []).push(holder.id);
    const n = enemyNumbers(holder, strike);
    // One that lands by a save (Lashing Tendrils): they save against it once, a weak hit on a success and its harm in full on a failure,
    // and it leaves what it leaves (`saveOr`) on a failure, as any blow saved against does.
    if (def.lands.kind === "save" && n.harms) {
      landArea(ctx, holder, n, [unit], { dice: rollDamage(ctx, holder, n.dice) });
      continue;
    }
    if (n.harms) {
      const rolled = rollDamage(ctx, holder, n.dice);
      damage(ctx, unit, rolled.total, { ...n.blow, dice: rolled });
    }
    if (unit.down || !n.against) continue;
    // Asked by the field's holder (decision C3), as every save an ability asks is.
    const saved = landing(saveRoll(ctx, unit, n.dc, `Resist ${n.label}`, { against: n.asks, by: holder.id }));
    for (const leave of n.saveLeaves(saved)) {
      const had = has(unit, leave.effect);
      inflictAll(ctx, unit, [leave], holder);
      const c = start && !had ? unit.conditions.find((x) => x.kind === leave.effect) : undefined;
      if (c) {
        delete c.fresh;
        for (const s of c.stacks ?? []) delete s.fresh;
      }
    }
  }
}

/**
 * Fetter `unit` where it stands (a `tether` effect, a Haunt's Ghastly Fetter): for so many of its turns it goes
 * no further than `reach` from here by its own doing (geometry.ts fetterBars). Fettered again while it holds, it is
 * chained to where it stands now instead, for as long as the longer of the two.
 */
function fetter(ctx: Ctx, unit: Unit, tether: { reach: number; turns: number; look?: "chain" | "coil" }, by: Unit): void {
  addCondition(ctx, unit, "fettered", tether.turns, tether.reach, unit.pos);
  // Who holds them, and how the hold looks: what draws it follows the one holding (a Kraken's arm coiled round them).
  const held = unit.conditions.find((c) => c.kind === "fettered");
  if (held) {
    held.by = by.id;
    if (tether.look && tether.look !== "chain") held.look = tether.look;
    else delete held.look;
  }
}

// ---------- using an ability, either side ----------

/**
 * `user` uses an ability (`spec`, with its numbers `n` as its side works them out: numbers.ts) at `aim`. It says what
 * was used, lands it on whoever its reach covers by how it lands, and does what it does; an attack then spends a use of
 * each spur its user carries. Any spec, any user (decision R8): foes are the user's foes.
 */
export function useAbility(ctx: Ctx, user: Unit, spec: AbilitySpec, n: Numbers, aim: UseAim): void {
  const told = n.used(spec, aim);
  if (told) ctx.events.push(told);
  // Unseen, any ability gives its user away once it is done, bar one that says it does not (going Unseen again).
  const wasUnseen = unseen(user);
  // Rallied (Hornpipe): the next ability that does harm gets the bonus, on everything it strikes, and uses it up.
  const rallied = has(user, "rallied") && n.harms;
  // The heals it gives, noted as they go for what its user holds that heals them back (PassiveDef `healsBack`).
  const outer = ctx.mending;
  ctx.mending = { by: user.id, most: 0, self: false };
  // A price paid in its user's own HP comes first, so what it buys is struck by one already hurt.
  const harm = effectOf(spec, "selfHarm");
  if (harm) hurtSelf(ctx, user, Math.max(1, Math.round((user.maxHp * harm.pct) / 100)), spec.id);
  const landed = reachAndLand(ctx, user, spec, n, aim, wasUnseen);
  const mended = ctx.mending;
  ctx.mending = outer;
  if (!mended.self) healBack(ctx, user, mended.most);
  const self = effectOf(spec, "self");
  if (landed && self && !user.down) inflict(ctx, user, self.inflict, user);
  const stride = effectOf(spec, "stride");
  if (stride && !user.down) moveMore(ctx.state, user, stride.hexes);
  if (wasUnseen && !spec.keepsUnseen) giveAway(ctx, user);
  if (rallied) removeCondition(user, "rallied");
  if (spec.attack) attackMade(ctx, user);
}

/**
 * Its user cuts into itself for `hp` (Effect `selfHarm`, its share of their most HP): told as a hit on it with no actor, by the ability, which no shield, guard or
 * weakness changes, and which stops short of felling it (it is left on 1 HP at the least).
 */
function hurtSelf(ctx: Ctx, user: Unit, hp: number, what: string): void {
  const cost = Math.min(hp, user.hp - 1);
  if (cost <= 0) return;
  user.hp -= cost;
  ctx.events.push({ t: "hit", actor: null, target: user.id, amount: cost, what, crit: false, self: true });
}

/**
 * What an ability does for one (`who`: its user, or the ally it is for), or with no one to land on: each of its effects
 * of these kinds, in this order (SELF_STEPS), then what it leaves on them. `target` and `at`: where it was aimed.
 */
function forOne(ctx: Ctx, user: Unit, spec: AbilitySpec, n: Numbers, who: Unit, target: Unit | undefined, at: HexPos | undefined): boolean {
  for (const step of SELF_STEPS) {
    if (step === "leave") {
      for (const on of n.hitLeaves("full")) inflict(ctx, who, on, user);
      continue;
    }
    for (const e of spec.effects) if (e.kind === step) forOneStep(ctx, user, spec, n, who, target, at, e);
  }
  return true;
}

/** The order forOne does an ability's effects in: "leave" is what it leaves on the one it is for (Numbers `hitLeaves`). */
const SELF_STEPS = [
  "field", "summon", "hull", "dive", "quake", "callAlly", "chart", "newMoon", "scuttle", "blink", "swap", "beside",
  "mend", "ripple", "soothe", "northStar", "regen", "starlit", "sicken", "standStrong", "coralArmor", "shanty", "leave",
  "aura", "steady", "tailwind", "vigor", "motes", "form", "ward", "shieldAllies", "cleanse", "clearWay", "taunt", "rally", "hide", "smuggle",
] as const satisfies readonly (Effect["kind"] | "leave")[];

/** One of forOne's steps. */
function forOneStep(ctx: Ctx, user: Unit, spec: AbilitySpec, n: Numbers, who: Unit, target: Unit | undefined, at: HexPos | undefined, e: Effect): void {
  const { state } = ctx;
  // A heal for each, rolled afresh.
  const healed = (u: Unit, dice: RollRange) => {
    const mended = rollHeal(ctx, user, dice);
    heal(ctx, u, mended.total, { ...n.blow, dice: mended });
  };
  const own = (range: number) => state.units.filter((u) => u.side === user.side && !u.down && gap(u, user) <= range);
  const none: RollRange = { min: 0, max: 0 };
  switch (e.kind) {
    case "field":
      return raiseField(ctx, user, e);
    case "summon":
      return callForKin(ctx, user, e.call);
    case "hull":
      return strikeHull(ctx, user, n.label, n.hull!, e.grip);
    case "dive":
      return diveAcross(ctx, user);
    // An Earthquake: the ground round it shakes now, and is left cracked to heave again as its next turn begins.
    case "quake":
      return makeQuake(ctx, user, quakeHexes(state, span(user), ENEMY_BURST), n.label, n.dice, n.dc, n.aftershock!, spec.id);
    // A call for help (a sea turtle): whoever comes is met by the ground they come to.
    case "callAlly":
      for (const called of summonCall(ctx, user, e.call, at!, e.calls)) if (!called.down) ctx.onStep?.(called, () => {});
      return;
    case "chart": {
      // One mark at a time: the new one takes the old one's place.
      removeCondition(user, "charted");
      addCondition(ctx, user, "charted", e.rounds);
      const mark = user.conditions.find((c) => c.kind === "charted");
      if (mark) mark.at = { q: at!.q, r: at!.r };
      chartCourse(ctx, user);
      return;
    }
    case "newMoon": {
      // Every light put out at once, each for a blow that cannot be dodged.
      const lit = litFoes(state, user);
      const rolled = rollDamage(ctx, user, n.dice);
      for (const victim of lit) removeCondition(victim, "guiding_light");
      for (const victim of lit) damage(ctx, victim, rolled.total, { ...n.blow, dice: rolled });
      return;
    }
    // A scuttle: a walk of its own, quick enough to draw no blows (Budget `disengaged`), told as moved by this ability.
    case "scuttle": {
      const way = scuttleWay(state, user, at, e.hexes, e.through);
      if (!way) return;
      const told = ctx.events.length;
      const from = { ...user.pos };
      // Every hex it passes over, from where it stood up to (not including) where it comes down: the ground a trail is left on.
      let over = [from, ...way.slice(0, -1)];
      const laid = () => { if (e.trail) placeSurface(ctx, over, e.trail.surface, e.trail.rounds, user.id, n.ground(e.trail.surface)); };
      if (e.hop) {
        // One leap: no step of it is met, only the hex it comes down on. Told as a jump by this ability, then the trail settles.
        const land = way[way.length - 1];
        user.pos = land;
        ctx.events.push({ t: "jumped", id: user.id, from, to: land, via: spec.id });
        arrive(ctx, user, from);
        laid();
        return;
      }
      walk(ctx, user, way, { ap: 0, move: e.hexes, stride: 0, disengaged: true, ...(e.through ? { through: true } : {}) });
      for (const ev of ctx.events.slice(told)) if (ev.t === "moved" && ev.id === user.id) ev.via = spec.id;
      // A walk cut short (it fell, or was caught) leaves its trail only as far as it got.
      const went = ctx.events.slice(told).flatMap((ev) => (ev.t === "moved" && ev.id === user.id ? ev.path : []));
      over = [from, ...went.slice(0, -1)];
      laid();
      return;
    }
    case "blink": {
      // Momentum: a leap, and a shield for every hex of it.
      if (e.leap) {
        const from = { ...user.pos };
        leapTo(ctx, user, at!, state.encounter?.budgets[user.id] ?? null);
        if (e.shieldPerHex && !user.down) addShield(ctx, user, Math.round(e.shieldPerHex * hexDistance(from, user.pos)));
        return;
      }
      // Smuggler's Route: the ally's place beside the far end is settled before either of them goes.
      const ally = target && target.id !== user.id ? target : undefined;
      const spot = ally ? carrySpot(state, user, ally, at!) : null;
      blinkTo(ctx, user, at!);
      if (ally && spot) blinkTo(ctx, ally, spot);
      return;
    }
    // Bait and Switch: with one of the side it is for, its user trades places, or arrives beside them.
    case "swap":
      if (who.id !== user.id && forSide(e, user, who) && !big(who)) swapPlaces(ctx, user, who);
      return;
    case "beside": {
      const spot = who.id !== user.id && forSide(e, user, who) ? besideSpot(state, user, who) : null;
      if (spot) blinkTo(ctx, user, spot);
      return;
    }
    case "mend": {
      const amount = n.healAmount ?? 0;
      const soaked = e.wet && inWater(state, who) ? e.wet : 0;
      const mended = rollHeal(ctx, user, rangeFor(amount), soaked ? [{ name: "In water", n: soaked }] : []);
      heal(ctx, who, mended.total, { ...n.blow, dice: mended });
      // The same heal again as their next turn starts (Rejuvenate): what its range is made from kept on the condition, rolled then.
      if (e.echo) {
        addCondition(ctx, who, "rejuvenating", e.echo, amount);
        laidBy(who, "rejuvenating", user);
      }
      return;
    }
    // A heal that spreads: to every ally beside the one it is aimed at (Clarion Call), or round the user (Soothing Tone).
    case "ripple":
      for (const u of state.units) if (u.side === user.side && !u.down && u.id !== who.id && gap(u, who) <= 1) healed(u, n.healPart?.(e.base, e.growth) ?? none);
      return;
    case "soothe":
      for (const u of own(e.range)) healed(u, n.heals ?? none);
      return;
    case "northStar": {
      // The blow round the ally first, then the star: what it strikes now is not set alight by it.
      const rolled = rollDamage(ctx, user, n.dice);
      for (const foe of foesOf(state, user).filter((u) => gap(u, who) <= 1)) {
        damage(ctx, foe, rolled.total, { ...n.blow, dice: rolled });
        if (!foe.down) addCondition(ctx, foe, "guiding_light", e.guide);
      }
      addCondition(ctx, who, "north_star", e.rounds);
      carry(who, "north_star", { tick: e.tick });
      return;
    }
    // Its regeneration to come (Aqueous Regeneration): as much as this heal, as its user grew it now, carried on the condition and rolled afresh each time.
    case "regen":
      addCondition(ctx, who, "regenerating", e.rounds, n.healAmount ?? 0);
      laidBy(who, "regenerating", user);
      return;
    case "starlit":
      addCondition(ctx, who, "north_star", e.rounds);
      carry(who, "north_star", { tick: e.tick });
      return;
    case "sicken":
      addCondition(ctx, user, "poisoned", e.rounds);
      return;
    case "standStrong": {
      const beside = Math.floor((e.shield * e.perFoePct) / 100 + 1e-9) * foesOf(state, user).filter((u) => gap(u, user) <= 1).length;
      addShield(ctx, user, e.shield + beside, [{ name: "Foes beside", n: beside }]);
      return;
    }
    case "coralArmor":
      addCondition(ctx, who, "coral_armor", e.rounds);
      carry(who, "coral_armor", { defence: e.defence, thorns: e.thorns });
      return;
    case "shanty":
      strikeUp(ctx, user, e);
      return;
    case "aura":
      addCondition(ctx, user, e.condition, e.rounds, e.heal);
      return;
    case "steady":
      addUses(ctx, who, "inspired", e.uses, user);
      return;
    // Wind's Blessing: more movement for each AP, now for one in the middle of their turn, else on their next.
    case "tailwind":
      if (!moveMore(state, who, e.n)) {
        addCondition(ctx, who, "tailwind", 1, e.n);
        // An ally done with their turn in this same phase has it ended again as the phase does: it must outlast that.
        const blessing = who.conditions.find((c) => c.kind === "tailwind");
        if (blessing && state.encounter?.acting.includes(who.id)) blessing.fresh = true;
      }
      return;
    // Go for it!: more AP as their next turn starts. An ally done with their turn in this same phase has it ended again
    // as the phase does: it must outlast that (as a Tailwind's).
    case "vigor":
      return addPart(ctx, who, "vigor", e.turns, e.ap);
    // Motes of Light: on the one it is for and on its user, a fresh set each, in place of what they had left.
    case "motes":
      for (const u of new Set([who, user])) {
        removeCondition(u, "motes");
        addCondition(ctx, u, "motes", UNTIMED_KEEPS, e.uses);
        carry(u, "motes", { damage: e.damage });
      }
      return;
    // Water Elemental Form: the one it is for changed, its abilities the form's, growing with what its user lends it.
    case "form":
      takeForm(ctx, user, who, e);
      return;
    case "ward":
      shieldUnit(ctx, who, e.shield);
      if (e.saves) addUses(ctx, who, "resolute", e.saves, user);
      return;
    case "shieldAllies":
      for (const u of own(e.range)) {
        const soaked = inWater(state, u) ? (e.water ?? 0) + Math.floor((e.shield * (e.waterPct ?? 0)) / 100 + 1e-9) : 0;
        shieldUnit(ctx, u, e.shield + soaked, [{ name: "In water", n: soaked }]);
      }
      return;
    case "cleanse":
      for (const kind of DEBUFFS) removeCondition(who, kind);
      return;
    case "clearWay":
      for (const kind of DEBUFFS) removeCondition(who, kind);
      clearSurfaces(ctx, wayBetween(state, user, who.pos).filter((p) => { const s = state.surfaces[posKey(p)]; return !!s && HINDERING.has(s.kind); }));
      return;
    case "taunt":
      for (const foe of foesWithin(state, user, e.range)) tauntBy(ctx, foe, e.rounds, user.id);
      return;
    case "rally":
      for (const u of own(e.range)) addCondition(ctx, u, "rallied", e.rounds, e.pct);
      return;
    case "hide":
      for (const u of own(e.range)) addCondition(ctx, u, "unseen", e.rounds);
      return;
    // Into the pack of whoever it is used on: the user's own, or an ally's.
    case "smuggle":
      addCondition(ctx, who, smuggledKind(e.item), e.rounds, e.count);
      // What is smuggled is the user's, whoever throws it: their stats, their save DC and their crits.
      carry(who, smuggledKind(e.item), { ...user.stats, dc: n.dc, crit: user.extras?.crit ?? 0 });
      return;
  }
}

/** What `user` uses does to whoever and wherever it reaches (useAbility). True if it landed: what its user is left once it has (`self`) waits on that. */
function reachAndLand(ctx: Ctx, user: Unit, spec: AbilitySpec, n: Numbers, { target, crate, at, lean, hexes: laid, leans, targets }: UseAim, wasUnseen: boolean): boolean {
  const { state } = ctx;
  const { reach } = spec;
  // Fettered by it, on a failed save against what it leaves (`tether`).
  const tether = effectOf(spec, "tether");
  const then = tether ? (victim: Unit, how: Landed) => { if (gotThrough(how)) fetter(ctx, victim, tether, user); } : undefined;
  // Everyone it catches saves against it, and is left what it leaves by how they did. One that does no harm (Memento
  // Mori, Spin Web) is only what it leaves: each saves against that.
  const blast = (victims: readonly Unit[]) => {
    if (!n.harms) for (const victim of victims) leaveOn(ctx, user, n, victim, {}, then);
    else landArea(ctx, user, n, victims, { dice: rollDamage(ctx, user, n.dice), then });
  };
  const ground = effectOf(spec, "ground");
  switch (reach.kind) {
    case "self":
      return forOne(ctx, user, spec, n, user, target, at);
    case "ally":
      return forOne(ctx, user, spec, n, target ?? user, target, at);
    case "one":
      return !!target && forOne(ctx, user, spec, n, target, target, at);
    case "allies": {
      // A call to its own side (a Pack Leader's Howl): every ally it reaches is Frenzied for so many attacks.
      const frenzy = effectOf(spec, "frenzy");
      if (frenzy) for (const ally of alliesWithin(state, user, user.pos, reach.range)) addCondition(ctx, ally, "frenzied", UNTIMED_KEEPS, frenzy.attacks);
      return true;
    }
    case "around":
    case "spread": {
      // A mending for its own side (a Hedge Witch's Witches' Brew): its dice, rolled once for each it lands on.
      if (reach.kind === "spread" && reach.catches === "own") {
        const to = at ?? target?.pos ?? user.pos;
        const mend = effectOf(spec, "heal");
        for (const ally of ownOn(state, user, spreadOn(state, reach.spread, user.pos, to) ?? [to])) {
          if (!mend) continue;
          const rolled = rollShown(ctx.rng, n.heals!);
          heal(ctx, ally, rolled.total, { ...n.blow, dice: rolled });
        }
        return true;
      }
      // One that lands on several hexes at once: thrown onto a clump round its aim or every hex within its blast, round
      // its user, swept through rows of hexes, reached out over a cone, or flung down a line. Everyone there saves for a
      // weak hit, and whatever it leaves on the ground is left on all of it. (Aimed at a hex, it needs nobody on it: the
      // combat sandbox aims these by hand.)
      const hexes = reach.kind === "around" ? burstHexes(state, user, reach.range) : reach.picked ? clumpsOf(state, user, laid ?? [], reach.clumps, leans) : spreadOn(state, reach.spread, user.pos, at ?? target?.pos, lean);
      if (!hexes) return false;
      // A shield its user sets first (Effect `brace`), as a blow by hand does: Serrated Shield's, before it cuts all round.
      raiseShields(ctx, user, spec);
      // Foes picked one at a time: only those picked, not whoever else shares a hex with one.
      const picked = reach.kind === "spread" && reach.picked && !reach.clumps ? pickedFoes(state, user, laid ?? [], targets) : null;
      const on = (u: Unit) => (picked ? picked.includes(u) : hexes.some((p) => covers(u, p)));
      // A burst: every foe within its reach of its user, round corners unless it needs sight of them.
      let victims =
        reach.kind === "around"
          ? struckBy(state, user.side, (u) => gap(user, u) <= reach.range && (!reach.sight || seesFor(state, user.side, ...meet(user, u))))
          : reach.catches === "all"
            ? state.units.filter((u) => !u.down && !u.away && on(u))
            : struckBy(state, user.side, on);
      // A wave: the far ones are swept first, so the near ones have somewhere to go.
      const sweep = effectOf(spec, "sweep");
      const along = (u: Unit) => hexes.findIndex((p) => covers(u, p));
      const push = effectOf(spec, "push");
      if (sweep) victims = victims.sort((a, b) => along(b) - along(a));
      // Pushed back, the far ones go first too, so the near ones have somewhere to go.
      else if (push) victims = victims.sort((a, b) => gap(user, b) - gap(user, a));
      const drag = effectOf(spec, "pull");
      const lure = effectOf(spec, "lure");
      // The hex it is aimed at: what a lure draws them to.
      const middle = at ?? target?.pos ?? user.pos;
      // Moved by how each saved: pushed `onSave` on a save kept (not a natural 20), `hexes` on one failed and `critFail`
      // on a natural 1 (Stay Back!); dragged in on one failed (Low Tide).
      const shift = (victim: Unit, how: Landed) => {
        if (victim.down) return;
        const by = how === "weak" ? push?.onSave : !gotThrough(how) ? undefined : how === "crit" ? (push?.critFail ?? push?.hexes) : push?.hexes;
        if (push && by) knockBack(ctx, user, victim, by, push.stat, gotThrough(how) && push.knock ? { knock: push.knock } : {});
        if (drag && gotThrough(how) && !victim.down) pull(ctx, user, victim, drag);
        // Siren's Call: whoever fails is Lured to its middle, to walk there as their next turn starts (ai.ts luredStep).
        if (lure && gotThrough(how) && !victim.down) {
          removeCondition(victim, "lured");
          addCondition(ctx, victim, "lured", lure.rounds);
          const c = victim.conditions.find((x) => x.kind === "lured");
          if (c) Object.assign(c, { at: { q: middle.q, r: middle.r }, by: user.id });
        }
      };
      // One that does no harm but moves them (Stay Back!): each saves against that alone.
      if (!n.harms && (push || drag || lure)) {
        for (const victim of victims) {
          const how = landing(saveRoll(ctx, victim, n.dc, n.label, { by: user.id, harms: false }));
          if (how === "none") ctx.events.push({ t: "miss", actor: user.id, target: victim.id, what: n.blow.what, saved: true });
          leaveOn(ctx, user, n, victim, { saved: how }, then);
          if (how !== "none") shift(victim, how);
        }
        // What shows where they are drawn (a siren), on its middle hex: it goes once none it lured has still to go (weather.ts releaseHeld).
        // She faces the ones she sang to: the middle of where they stand (what the cast's picture turns her to).
        const faces = victims.length ? { q: victims.reduce((a, u) => a + u.pos.q, 0) / victims.length, r: victims.reduce((a, u) => a + u.pos.r, 0) / victims.length } : undefined;
        if (lure?.image) makeWeather(ctx, lure.image, [middle], user, spec.id, undefined, faces);
      } else if (!n.harms) blast(victims);
      else {
        // A chorus swells with every voice of the user's side caught up in it (the user's own aside).
        const chorus = effectOf(spec, "chorus");
        const voices = chorus ? state.units.filter((u) => u.side === user.side && u.id !== user.id && !u.down && on(u)).length : 0;
        const dice = rollDamage(ctx, user, n.dice, chorus ? [{ name: "Chorus", n: chorus.n * voices }] : []);
        const vsWet = effectOf(spec, "vsWet");
        const against = effectOf(spec, "against");
        const guide = effectOf(spec, "guide");
        const drowns = effectOf(spec, "drown");
        const launch = effectOf(spec, "launch");
        // Where a blast comes down: what a launch throws them up from.
        const centre = at ?? target?.pos ?? user.pos;
        landArea(ctx, user, n, victims, {
          dice,
          more: (victim) => [...(vsWet && has(victim, "wet") ? [{ name: "Wet", n: vsWet.n }] : []), ...againstMods(against, victim, dice.total, user, spec.id)],
          after: (victim, how) => {
            // Bellows Blast: whoever fails to brace is blown back, away from the user; Low Tide drags them in.
            shift(victim, how);
            if (!gotThrough(how)) return;
            // Moonlight: whoever fails to brace is lit.
            if (guide && !victim.down) addCondition(ctx, victim, "guiding_light", guide.turns);
            // Pull of the Deep: whoever fails to brace is dragged under.
            if (drowns) drown(ctx, victim, drowns.n, n.dc);
            // Whirlwind: whoever fails to brace is thrown up, and comes down somewhere near.
            if (launch) launchUp(ctx, user, victim, centre, launch);
            if (sweep && !victim.down) sweepAlong(ctx, victim, hexes, user.id, sweep.stat);
          },
          then,
        });
        // A crate in it takes the lot: it cannot get out of the way. Either side's breaks it (decision R5).
        for (const box of cratesOn(state, hexes)) hurtCrate(ctx, box, dice.total, n.blow);
      }
      if (effectOf(spec, "ignite")) for (const pos of hexes) ignite(ctx, pos, user.id, n.ground("fire"));
      // Cold over all it covers (Great Comet): the water on it freezes.
      if (effectOf(spec, "chill")) for (const pos of hexes) chill(ctx, pos, user.id);
      // Round its user (`aroundUser`: Low Tide's water), or over all it covers.
      if (ground) placeSurface(ctx, ground.aroundUser !== undefined ? hexesWithin(state.map, user.pos, ground.aroundUser) : hexes, ground.surface, ground.rounds, user.id, n.ground(ground.surface));
      return true;
    }
    case "hexes": {
      const hexes =
        reach.spread === "rain"
          ? at ? rainHexes(state, user.pos, at, lean) : []
          : reach.spread === "stars"
            ? at ? constellationHexes(state, user, at) : []
          : reach.spread === "placed"
            ? [...(laid ?? [])]
            : (spreadOn(state, reach.spread, user.pos, at, lean) ?? []);
      const keys = new Set(hexes.map(posKey));
      for (const e of spec.effects) {
        if (e.kind === "weather") makeWeather(ctx, e.weather, hexes, user, spec.id, at);
        // The links pass harmlessly over the user's side; every foe on one (or on the star) saves once for a weak hit,
        // however many cross it, and whoever fails is lit.
        else if (e.kind === "starStrike") {
          landArea(ctx, user, n, foesOf(state, user).filter((u) => caught(u, keys)), {
            dice: rollDamage(ctx, user, n.dice),
            after: (victim, how) => {
              if (gotThrough(how) && !victim.down) addCondition(ctx, victim, "guiding_light", e.guide);
            },
          });
        }
        // An omen, not a blow: no roll, a save only if it says (`save`), and only the other side reads it.
        else if (e.kind === "mark") {
          for (const foe of foesOf(state, user).filter((u) => caught(u, keys))) {
            if (e.save && !gotThrough(landing(saveRoll(ctx, foe, n.dc, `Resist ${n.label}`, { by: user.id, harms: false })))) continue;
            addCondition(ctx, foe, e.condition, e.rounds + cursesLonger(user, n.blow.what));
            // Who laid it, as a curse remembers (drowning.ts holdBreath reads it for Potent Curses).
            const laid = foe.conditions.find((c) => c.kind === e.condition);
            if (laid) laid.by = user.id;
          }
        }
        else if (e.kind === "unholy") {
          // Water over it all, bar where a foe stands: that hex comes up burning, whatever water or ice was on it gone
          // first. (Oil or poison under a foe goes up with it, and takes the rest of its spill along.)
          const held = new Set(foesOf(state, user).map((u) => posKey(u.pos)));
          const burning = hexes.filter((p) => held.has(posKey(p)));
          placeSurface(ctx, hexes.filter((p) => !held.has(posKey(p))), "water", e.water, user.id, n.ground("water"));
          clearSurfaces(ctx, burning.filter((p) => ["water", "ice"].includes(state.surfaces[posKey(p)]?.kind ?? "")));
          placeSurface(ctx, burning, "fire", e.fire, user.id, n.ground("fire"));
        } else if (e.kind === "mendSplash") {
          // Healing for the user's side alone, the fallen got up with it; then the water, which soaks whoever is there.
          const mended = rollHeal(ctx, user, n.heals ?? { min: 0, max: 0 });
          for (const u of state.units.filter((x) => x.side === user.side && caught(x, keys))) heal(ctx, u, mended.total, { ...n.blow, dice: mended });
          placeSurface(ctx, hexes, "water", e.water, user.id, n.ground("water"));
        }
      }
      return true;
    }
    case "dash": {
      // A dash: straight through everyone in the way, to the far end of the line. Everyone it passes saves for a weak
      // hit, as from a sweep; it comes to rest beyond, meeting the ground there as a leap does.
      const to = at ?? target?.pos;
      const way = to && dashWay(state, user, user.pos, to, reach.range, reach.wide ?? 0);
      if (!way) return false;
      // Too quick to be struck at as it goes: it draws no blows from whoever it leaves the reach of.
      const from = user.pos;
      user.pos = way.land;
      ctx.events.push({ t: "jumped", id: user.id, from, to: way.land, dash: { name: n.label, through: way.struck } });
      blast(struckBy(state, user.side, (u) => way.struck.some((p) => covers(u, p))));
      tumble(ctx, user, from, null, JUMP_DOWN);
      arrive(ctx, user, from);
      return true;
    }
    case "adjacent":
    case "arc": {
      // Everyone beside it, or in the three hexes before it, a blow at each (and every crate there).
      const keys = reach.kind === "arc" ? new Set(at ? arcHexes(state, user.pos, at).map(posKey) : []) : undefined;
      const foes = foesOf(state, user).filter((u) => (keys ? span(u).some((p) => keys.has(posKey(p)) && strikes(state.map, user.pos, p)) : reaches(state.map, user, u)));
      let landed = false;
      for (const foe of foes) landed = blowAt(ctx, user, spec, n, foe, reach.melee) || landed;
      if (n.harms) {
        for (const box of cratesBeside(state, user).filter((c) => !keys || keys.has(posKey(c.pos)))) {
          smashWith(ctx, user, spec, n, box);
          landed = true;
        }
      }
      return landed;
    }
    case "chain": {
      if (!target) return false;
      const chain = [target];
      for (let i = 0; i < reach.jumps; i++) {
        const last = chain[chain.length - 1];
        const next = foesOf(state, user)
          .filter((u) => !chain.includes(u) && gap(u, last) <= CHAIN_HOP && sees(state.map, ...meet(last, u)))
          .sort((a, b) => gap(a, last) - gap(b, last) || a.id.localeCompare(b.id))[0];
        if (!next) break;
        chain.push(next);
      }
      // Saved against: one roll for them all, and it goes on to every one of them, braced or not.
      if (spec.lands.kind === "save") {
        const dice = rollDamage(ctx, user, n.dice);
        const reached = chain.filter((u) => !u.down);
        const against = effectOf(spec, "against");
        landArea(ctx, user, n, reached, { dice, more: (victim) => againstMods(against, victim, dice.total, user, spec.id) });
        return reached.length > 0;
      }
      // A weak hit or a miss breaks the chain: it goes no further than the foe that dodged it.
      let landed = false;
      for (const foe of chain) {
        if (foe.down) continue;
        if (!blowAt(ctx, user, spec, n, foe, reach.melee)) break;
        landed = true;
      }
      return landed;
    }
    case "single":
      break;
  }
  // At a crate: smashed, a shield set first as for a blow at anyone.
  if (crate) {
    raiseShields(ctx, user, spec);
    smashWith(ctx, user, spec, n, crate);
    return true;
  }
  if (!target) return false;
  // Where its user stood as they set about it, before any leap: what rouses its side is round there.
  const setOff = { ...user.pos };
  // A leap: through the air to beside them first, then a blow by hand.
  if (reach.leap && !lungeAt(ctx, user, reach.range, target, reach.leap === "blink" ? spec.id : undefined)) return false;
  // The shield is set before the swing, and counts toward it.
  raiseShields(ctx, user, spec);
  const steal = effectOf(spec, "steal");
  const drive = effectOf(spec, "overwhelm");
  const held = effectOf(spec, "bind");
  // Tomfoolery: whether they had what it laughs at already, so only one it brings down is laughed at.
  const laugh = effectOf(spec, "laugh");
  const had = !!laugh && has(target, laugh.when);
  let landed: boolean;
  // A pocket picked unseen is no blow, just a quick hand.
  if (steal && wasUnseen) landed = true;
  else if (drive) landed = overwhelm(ctx, user, n, target, drive);
  else if (held) landed = bind(ctx, user, n, target, held);
  else if (spec.lands.kind === "sure") {
    if (n.harms) {
      const rolled = rollDamage(ctx, user, n.dice);
      damage(ctx, target, rolled.total, { ...n.blow, dice: rolled });
    }
    // It lands without a roll to hit, but what it would leave on the target can still be saved against (Roar of Thunder's Stun).
    leaveOn(ctx, user, n, target);
    landed = true;
  } else landed = blowAt(ctx, user, spec, n, target, reach.melee);
  // Knocked back (unless it saves: Peal), dragged in, robbed, cursed.
  const push = effectOf(spec, "push");
  if (landed && push && !target.down) {
    // How far: `hexes`, or by how they saved, if they save: `onSave` on a save kept (none on a natural 20), `critFail`
    // on a natural 1 (Gush, Dashed Upon the Rocks).
    const how: Landed = push.save ? landing(saveRoll(ctx, target, n.dc, `Resist ${n.label}`, { by: user.id })) : "full";
    const shove = how === "weak" ? (push.onSave ?? 0) : how === "crit" ? (push.critFail ?? push.hexes) : how === "full" ? push.hexes : 0;
    // Aimed: the line the user picked, from the target through the hex aimed at (any way round, as a line ability's is).
    const toward = push.aimed && at && !sameHex(at, target.pos) ? at : undefined;
    if (shove > 0) knockBack(ctx, user, target, shove, push.stat, { ...(toward ? { toward } : {}), ...(gotThrough(how) && push.knock ? { knock: push.knock } : {}) });
  }
  const drag = effectOf(spec, "pull");
  if (landed && drag && !target.down) pull(ctx, user, target, drag);
  // A wall raised behind them (Wall of Vines), whether or not the blow left them standing.
  const raise = effectOf(spec, "raise");
  if (landed && raise) raiseBehind(ctx, user, target, raise, spec.id);
  // Backs away with the one it landed on hauled along (Drag), once the blow has dealt its harm.
  const hauling = effectOf(spec, "drag");
  if (landed && hauling && !target.down) dragAway(ctx, user, target, hauling, spec.id);
  if (steal && landed) pocket(ctx, user, target, steal.gold);
  if (effectOf(spec, "inspire") && landed) inspireNearest(ctx, user, target);
  if (laugh && landed && !had && !target.down && has(target, laugh.when)) laughAt(ctx, user, target, laugh);
  for (const e of spec.effects) if (e.kind === "curse" && (landed || (e.always && !target.down))) layCurse(ctx, user, target, e.condition, e.rounds + cursesLonger(user, n.blow.what), n.dc);
  const rouse = effectOf(spec, "rouse");
  if (rouse) rouseAround(ctx, user, n, setOff, rouse);
  // Then away, hit or miss, if a hex was picked.
  if (effectOf(spec, "blink") && at && !user.down && standable(state, at, user)) blinkTo(ctx, user, at);
  return landed;
}

/**
 * A `rouse` effect: every one of `user`'s side within its range of `from`, healed (if it heals) and given a Tailwind;
 * `user` is left out, or (`healsUser`) healed with them but given no Tailwind.
 */
function rouseAround(ctx: Ctx, user: Unit, n: Numbers, from: HexPos, e: Extract<Effect, { kind: "rouse" }>): void {
  for (const u of ctx.state.units) {
    const self = u.id === user.id;
    if ((self && !e.healsUser) || u.side !== user.side || u.down || (!self && gapTo(u, from) > e.range)) continue;
    if (n.heals && u.hp < u.maxHp) {
      const mended = rollHeal(ctx, user, n.heals);
      heal(ctx, u, mended.total, { ...n.blow, dice: mended });
    }
    if (e.tailwind && !self) addCondition(ctx, u, "tailwind", 1, e.tailwind);
  }
}

// ---------- common actions ----------

/** The enemies in the fight, still standing, within `range` of `unit`: the dark hides none of them from this. */
export const foesWithin = (state: ZoneState, unit: Unit, range: number): Unit[] =>
  state.units.filter((u) => u.side !== unit.side && !u.down && inFight(state, u.id) && gap(u, unit) <= range);

/** Why `unit` cannot take this common action, in words, or null if it can. `budget` is null out of a fight. */
export function checkCommon(state: ZoneState, unit: Unit, what: CommonAction, aim: Aim, budget: Budget | null): string | null {
  if (!COMMON_ACTIONS[what]) return "No such action.";
  if (what === "disengage") {
    if (!budget) return "That is for a fight.";
    return state.encounter?.disengaged?.includes(unit.id) ? "You have already disengaged this fight." : null;
  }
  if (what === "flee") {
    if (!budget) return "That is for a fight.";
    if (unit.summon) return "It was called to this fight, and stays in it.";
    return foesWithin(state, unit, FLEE_RANGE).length > 0 ? `An enemy is too close to get away: get more than ${FLEE_RANGE} hexes from every one in the fight first.` : null;
  }
  if (what === "join") {
    if (!budget) return "That is for a fight.";
    const songs = joinable(state, unit).filter((s) => !aim.target || s.bard.id === aim.target);
    if (songs.length > 0) return null;
    if (shantyOf(unit) && !aim.target) return "You cannot join your own shanty.";
    return "There is no shanty here you have not joined: stand within one an ally is singing.";
  }
  if (what === "help") {
    const target = aim.target ? unitById(state, aim.target) : undefined;
    if (!target || target.side !== unit.side || !target.down) return "Pick a fallen ally.";
    // Further for a buoy to throw them (helpOf): as far as it reaches, in sight.
    const range = helpOf(unit).range;
    if (reaches(state.map, unit, target) || (range > 1 && inArmsReach(state.map, unit.pos, target.pos, range))) return null;
    return range > 1 ? `They have to be within ${range} hexes, in sight.` : "You have to be next to them.";
  }
  if (what === "shove") {
    const target = aim.target ? unitById(state, aim.target) : undefined;
    if (!target || target.side === unit.side || target.down) return "Pick an enemy.";
    // Further for one who holds it (shoveOf: Gale): as far as it reaches, in sight.
    const range = shoveOf(unit).range;
    if (reaches(state.map, unit, target) || (range > 1 && inArmsReach(state.map, unit.pos, target.pos, range))) return null;
    return range > 1 ? `It has to be within ${range} hexes, in sight.` : "You have to be next to it.";
  }
  // Jump: a leap, or in Phase Treads a blink where no leap would get there. Nothing that cannot move leaps (a squid
  // has no legs to come aboard on: EnemyDef move 0).
  if (unit.side === "enemy" && ENEMIES[unit.kind.split("|")[0]]?.move === 0) return "It cannot move.";
  if (!aim.at || sameHex(aim.at, unit.pos)) return "Pick a hex to jump to.";
  const leap = leapWrong(state, unit, aim.at);
  return leap && !isBlink(state, unit, aim.at) ? leap : null;
}

/** Why `unit` cannot leap to `at` (a Jump made on foot), or null if it can. */
function leapWrong(state: ZoneState, unit: Unit, at: HexPos, range = jumpRange(unit)): string | null {
  if (big(unit)) return "Too heavy to jump.";
  if (hexDistance(unit.pos, at) > range) return "Too far to jump.";
  if (fetterBars(unit, unit.pos, at)) return "The chain will not reach.";
  if (solid(tileAt(state.map, at)) || blockerAt(state, at) || !roomAt(state, at, unit)) return "There is nowhere to land.";
  if (elevOf(state.map, at) - elevOf(state.map, unit.pos) > JUMP_UP) return "Too high to jump up to.";
  if (!sees(state.map, unit.pos, at) || leapCrosses(state, unit.pos, at)) return "Something is in the way.";
  return null;
}

/**
 * Whether a Jump to `at` is made as a blink, through Phase Treads: one a leap cannot make (too far, too high, or
 * something in the way) that a blink can, from nothing in between to anywhere within their reach there is room to
 * stand. It costs BLINK_AP in place of the Jump's AP (commonCostFor).
 */
export function isBlink(state: ZoneState, unit: Unit, at: HexPos | undefined): boolean {
  const reach = blinkRange(unit);
  return reach > 0 && !!at && !!leapWrong(state, unit, at) && !blinkWrong(state, unit, at, reach);
}

/**
 * What a Shove adds to its roll to hit: for a hero, what any attack of theirs does; for an enemy, the best
 * to-hit of its own blows (its abilities that reach a hex and are no burst), ready or not, as the map has them.
 */
export function shoveBonus(state: Pick<ZoneState, "options">, unit: Unit): number {
  if (unit.stats) return HERO_ROLLS.toHit;
  const blows = abilityStrikes(unit.abilities, unitTier(unit), modsOf(state.options).edge).filter((s) => s.range === 1 && !s.burst);
  return blows.length > 0 ? Math.max(...blows.map((s) => s.potency)) : 0;
}

/** Take a common action that has passed its check. */
export function doCommon(ctx: Ctx, unit: Unit, what: CommonAction, aim: Aim, budget: Budget | null): void {
  // A hand up given from further than arm's length is a buoy thrown (helpOf): told, for it to be shown flying.
  const tossed = what === "help" && aim.target && !reaches(ctx.state.map, unit, unitById(ctx.state, aim.target)!) ? { tossed: true as const } : {};
  ctx.events.push({ t: "used", id: unit.id, what, name: COMMON_ACTIONS[what].name, target: aim.target, at: aim.at, ...tossed });
  if (what === "join") joinSong(ctx, unit, aim, budget);
  else if (what === "disengage" && budget) {
    markDisengaged(ctx, unit, budget);
  }
  else if (what === "help") {
    const target = unitById(ctx.state, aim.target!)!;
    target.down = false;
    target.hp = 0;
    ctx.events.push({ t: "up", id: target.id });
    heal(ctx, target, 1, { actor: unit.id, what: "help" });
  } else if (what === "shove") {
    const target = unitById(ctx.state, aim.target!)!;
    // From further off than arm's length (shoveOf: Gale) it is a ranged attack.
    const shove = shoveOf(unit);
    const roll = attackRoll(ctx, unit, target, { label: "Shove", bonus: shoveBonus(ctx.state, unit), melee: reaches(ctx.state.map, unit, target) });
    giveAway(ctx, unit);
    // A hex, and a hex more for each their gear adds (the "shove" extra). Into a wall, it knocks harder for a hero's
    // Strength, or the stat their Shove goes by (forceDamage).
    // It goes along the exact line from them through it, not the nearest of the six ways (a ranged Shove from a Gale can be off the six lines).
    if (roll.ok) knockBack(ctx, unit, target, 1 + extraOf(unit, "shove"), shove.stat, { toward: shoveToward(nearOf(unit, target.pos), target.pos) });
    else ctx.events.push({ t: "miss", actor: unit.id, target: target.id, what: "shove" });
  } else if (what === "jump" && isBlink(ctx.state, unit, aim.at)) {
    // Phase Treads: there at once, crossing nothing, drawing no blow on the way.
    blinkTo(ctx, unit, aim.at!, true);
  } else if (what === "jump") leapTo(ctx, unit, aim.at!, budget);
}

/**
 * A leap through the air to `at` (a Jump, an ability's leap: Momentum): drawing blows from whoever it leaps out of reach
 * of, and meeting the ground where it lands. Where it may land is its caller's to check (leapWrong).
 */
function leapTo(ctx: Ctx, unit: Unit, at: HexPos, budget: Budget | null): void {
  const from = unit.pos;
  provoke(ctx, unit, at, budget, () => {});
  if (unit.down) return;
  unit.pos = at;
  ctx.events.push({ t: "jumped", id: unit.id, from, to: unit.pos });
  // A leap down is the leaper's own doing, as far as it goes: past that it is a fall.
  tumble(ctx, unit, from, null, JUMP_DOWN);
  arrive(ctx, unit, from);
}

/**
 * Every hero of `user`'s side (`user` too, never a creature called into the fight) within the laugh's range of `target`,
 * in the fight and able to see them (not Blinded, a clear line), laughs at them: a stack of its `uses` on them for each.
 */
function laughAt(ctx: Ctx, user: Unit, target: Unit, e: Extract<Effect, { kind: "laugh" }>): void {
  const { state } = ctx;
  const laughing = state.units.filter(
    (u) => u.side === user.side && !u.down && !u.away && !u.summon && inFight(state, u.id) && !has(u, "blinded") && gap(u, target) <= e.range && seesFor(state, u.side, u.pos, target.pos),
  );
  if (laughing.length === 0) return;
  ctx.events.push({ t: "laughed", at: target.id, by: laughing.map((u) => u.id) });
  addUses(ctx, target, e.uses, laughing.length, user);
}

/** Join a shanty (checked already): it reaches a hex further, and the one joining gets the lift of joining that kind. */
function joinSong(ctx: Ctx, unit: Unit, aim: Aim, budget: Budget | null): void {
  const { song, bard } = joinable(ctx.state, unit).find((s) => !aim.target || s.bard.id === aim.target)!;
  // A creature called into the fight gets the lift of joining, and nothing more: the shanty reaches no further, and gives nobody else any more.
  if (unit.summon) song.joinedOwn = [...(song.joinedOwn ?? []), unit.id];
  else {
    song.joined = [...(song.joined ?? []), unit.id];
    // Everyone in it gets a little more of what it gives, until the Bard's next turn.
    song.surge = (song.surge ?? 0) + 1;
  }
  if (song.kind === "lively_shanty") addUses(ctx, unit, "inspired", 1);
  else if (song.kind === "dour_shanty") addCondition(ctx, unit, "guarded", 1);
  // Revitalizing: mended there and then, by the heal the Bard grew it with.
  else if (song.kind === "revitalizing_shanty") heal(ctx, unit, rollRange(ctx.rng, rangeFor(song.carried?.join ?? SHANTY.revitalizing.join)), { actor: bard.id, what: "revitalizing_shanty" });
  // Wind-god's: away on the wind, drawing no blows for the rest of the turn. That is this fight's Disengage, and there is only one.
  else if (budget) markDisengaged(ctx, unit, budget);
  retune(ctx);
}

// ---------- throwing ----------

const carried = (unit: Unit, item: Throwable): number => unit.items[item] ?? 0;
/** What Contraband slipped into the pack of this (its Smuggled condition's `amount`): not the hero's own, used before any of theirs, and never written home. */
const smuggled = (unit: Unit, item: Throwable): number => unit.conditions.find((c) => c.kind === smuggledKind(item))?.amount ?? 0;
/** How many of `item` a unit has to throw or drink: its pack's own and what is smuggled in. */
export const itemsHeld = (unit: Pick<Unit, "items" | "conditions">, item: Throwable): number => carried(unit as Unit, item) + smuggled(unit as Unit, item);

/**
 * Take one of `item` to throw or drink: a smuggled one first, else one of the pack's own. The Smuggled condition it came
 * from, if it was one (whose `carried` numbers it is used with), else undefined.
 */
function takeOne(unit: Unit, item: Throwable): UnitCondition | undefined {
  const held = unit.conditions.find((c) => c.kind === smuggledKind(item));
  if (held && (held.amount ?? 0) > 0) {
    held.amount! -= 1;
    if (held.amount! <= 0) removeCondition(unit, held.kind);
    return held;
  }
  unit.items[item] = carried(unit, item) - 1;
  return undefined;
}

/** Why `unit` cannot throw this there, in words, or null if it can. */
export function checkThrow(state: ZoneState, unit: Unit, item: Throwable, at: HexPos): string | null {
  if (!THROWABLES[item]) return "No such thing to throw.";
  // A torch already lit in the hand can be thrown with none left in the pack.
  if (itemsHeld(unit, item) <= 0 && !(THROWABLES[item].light && (unit.torch ?? 0) > 0)) return `You have no ${THROWABLES[item].name.toLowerCase()} left.`;
  if (!tileAt(state.map, at)) return "Pick a hex.";
  if (hexDistance(unit.pos, at) > throwReach(unit)) return "Too far to throw.";
  return sees(state.map, unit.pos, at) ? null : "There is no clear line to it.";
}

/** Why `unit` cannot drink this, in words, or null if it can. */
/** Why `unit` cannot light a torch to hold, or null if it can. */
export function checkLight(unit: Unit): string | null {
  if ((unit.torch ?? 0) > 0) return "You already hold a lit torch.";
  return carried(unit, "torch") > 0 ? null : "You have no torch left.";
}

export function checkDrink(unit: Unit, item: Throwable): string | null {
  const def = THROWABLES[item];
  if (!def) return "No such thing to drink.";
  if (!def.drink) return `A ${def.name.toLowerCase()} is not for drinking.`;
  return itemsHeld(unit, item) > 0 ? null : `You have no ${def.name.toLowerCase()} left.`;
}

/** Drink something that has passed its check: all of its healing, for the drinker. */
export function drinkItem(ctx: Ctx, unit: Unit, item: Throwable): void {
  const def = THROWABLES[item];
  // What a drink heals is the drinker's own (a share of their max HP, or its dice), so a smuggled one's numbers are not read.
  takeOne(unit, item);
  ctx.events.push({ t: "used", id: unit.id, what: `drink:${item}`, name: def.name });
  const pct = def.drinkPct ?? def.healPct;
  if (pct) heal(ctx, unit, shareOfMax(unit, pct), { actor: unit.id, what: `drink:${item}` });
  else if (def.heal) {
    const rolled = rollShown(ctx.rng, rangeFor(def.heal));
    heal(ctx, unit, rolled.total, { actor: unit.id, what: `drink:${item}`, dice: rolled });
  }
}

/** `pct` percent of a unit's own max HP, rounded down, never less than 1 (a healing potion: ThrowableDef `healPct`). */
const shareOfMax = (unit: Unit, pct: number): number => Math.max(1, Math.floor((unit.maxHp * pct) / 100 + 1e-9));

/** Throw something that has passed its check: it lands on `at` and reaches the hexes around it. */
export function throwItem(ctx: Ctx, unit: Unit, item: Throwable, at: HexPos): void {
  const def = THROWABLES[item];
  // Anything thrown gives an Unseen thrower away.
  giveAway(ctx, unit);
  if (def.light) {
    // The torch in the hand if one is lit, burning on for what it has left; else one from the pack, lit as it goes.
    const held = unit.torch ?? 0;
    if (held > 0) delete unit.torch;
    else takeOne(unit, item);
    ctx.events.push({ t: "used", id: unit.id, what: `throw:${item}`, name: def.name, at });
    dropTorch(ctx, at, held > 0 ? held : TORCH_GROUND_ROUNDS, unit.id, torchGround(unit));
    return;
  }
  const contraband = takeOne(unit, item);
  ctx.events.push({ t: "used", id: unit.id, what: `throw:${item}`, name: def.name, at });
  const area = blast(ctx.state.map, at, def.radius);
  const keys = new Set(area.map(posKey));
  const inIt = ctx.state.units.filter((u) => caught(u, keys));
  // As the thrower throws it: its blast, its heal, the save against it, its crits and what stats make of how it lands
  // (STAT_EDGES), and the ground it leaves, grown with them. A smuggled one is all its smuggler's, as Contraband carries them.
  const { dc: smuggledDc, crit: smuggledCrit, ...smuggledStats } = contraband?.carried ?? {};
  const smuggledBy = contraband?.carried ? { stats: { ...(unit.stats ?? {}), ...smuggledStats } as Stats, level: unit.level, extras: { ...unit.extras, crit: smuggledCrit ?? 0 } } : unit;
  const thrown = throwableFor(smuggledBy, def);
  // A share of each one's own max HP, wherever in it they stand: it gets a fallen hero up. The enemy's dead stay dead.
  if (def.healPct) {
    for (const u of inIt) {
      if (u.down && u.side !== "hero") continue;
      heal(ctx, u, shareOfMax(u, def.healPct), { actor: unit.id, what: `throw:${item}` });
    }
  } else if (thrown.heal) {
    const dice = rollShown(ctx.rng, thrown.heal);
    const amount = dice.total;
    // It heals whoever it splashes, most of all whoever it lands on, and gets a fallen hero up. The enemy's dead stay dead.
    for (const u of inIt) {
      if (u.down && u.side !== "hero") continue;
      heal(ctx, u, covers(u, at) ? amount : Math.ceil(amount / 2), { actor: unit.id, what: `throw:${item}`, ...(covers(u, at) ? { dice } : {}) });
    }
  }
  if (thrown.damage) {
    const dice = rollShown(ctx.rng, thrown.damage);
    saveAgainst(ctx, inIt.filter((c) => !c.down), {
      // Saved against as the thrower's own abilities are: their save DC, gear and all.
      dc: smuggledDc ?? saveDcOf(unit), label: def.name, dice,
      blow: { actor: unit.id, what: `throw:${item}` },
      from: smuggledBy,
      // What it leaves on them (acid's holes) only sticks to those who did not dodge it.
      after: (u, how) => {
        if (def.condition && gotThrough(how) && !u.down) addCondition(ctx, u, def.condition.kind, def.condition.rounds);
      },
    });
    for (const box of cratesOn(ctx.state, area)) hurtCrate(ctx, box, dice.total, { actor: unit.id, what: `throw:${item}` });
  }
  if (def.surface) placeSurface(ctx, area, def.surface.kind, def.surface.rounds, unit.id, thrown.ground);
}
