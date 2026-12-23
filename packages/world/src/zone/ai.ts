// The enemy's turn. An enemy plays by the heroes' rules: it has Action
// Points to spend on moving and striking, it is struck at if it walks out
// of someone's reach, fire burns it, and it cannot walk through a hero: a
// hex one of them holds is closed to it, as theirs are to them. (It shares
// a hex with one of its own, as heroes do, and so brings two to a gap.) It
// looks at every hex it could end on and asks what it could do from there:
// how hard it could hit and whom, whether getting there crosses fire or
// poison or draws a blow, and (for those that shoot) whether it is high
// ground with nobody breathing down its neck. Then it goes to the best one
// and attacks, again and again as its AP allow.
//
// It does not go far in a turn: ENEMY_MOVE_AP of its AP at the most go on
// movement, whatever else it does, and the rest are kept if not struck with.
//
// It knows the lie of the land. A ladder is a way up like any other, and
// a blow struck down one is better than a blow struck up it. One that can
// find no way on foot to anyone it could hit will leap a ledge to get
// there (a Jump). One that can Shove (an ability like any other) will
// knock someone with a drop or a pit at their back over it.
//
// If nothing it can reach lets it attack, it heads for the nearest place
// from which it could, by the walking of it, round whoever holds the ground
// against it. Where the heroes hold the only way (a doorway, a bridge) and
// there is no room left before them, it comes up behind its own as near as
// it can get and waits its chance; and if what holds the way is someone it
// has no quarrel with just now (a hero lying there down, or one not in the
// fight), it leaps over them, where there is ground beyond to land on.
// Where the ground gives no way at all but through a shut door, it goes to the
// door and opens it (doors.ts), and on through with what it has left.
// Taunted, it attacks no one but the one who taunted it: if it can get no
// blow in on them this turn, it goes toward them, and it leaves the alarm bell
// to another. Which of its abilities it uses on them is still its own choice.
// A taunter who is down, out of the fight or Unseen holds it no longer.
//
// How it is put together: a turn is a list of steps (TURN_STEPS: the bell,
// the fight), each sharing one Turn. What it can use is its own
// abilities (enemyabilities.ts), each weighed up by the behaviour what it does calls for
// (behaviours.ts); how it likes to fight is its kind's Mind (kit.ts).

import { hexDistance, posKey, type HexPos } from "@heylets/core";
import { behaviourOf, maxReach, type Look } from "./behaviours";
import { goesForBell, liveBell, ringBell, somethingToRouse } from "./bell";
import { apForMove, buyStride, leavesReach, moveLeft, walkAp } from "./movement";
import { checkCommon } from "./aim";
import { doCommon, enemyAct, walk } from "./combat";
import { effectOf } from "./spec";
import { blocked, has, removeCondition, unseen } from "./unitstate";
import { type Ctx } from "./engine";
import { HEX_DIRS, big, blast, elevOf, flies, gap, gapTo, heldAgainst, inFight, mayAim, pathIn, sameHex, span, stepCost, tolledReach, unitById, zoneReach, type Reached, type Toll } from "./geometry";
import { enemyOpensDoor, shutDoorAt, withDoorsOpen } from "./doors";
import { ENEMY_ABILITIES } from "./enemyabilities";
import { ACTION_AP, AP_MAX, COMMON_ACTIONS, RESTLESS, ITEM_AP, jumpRange, mindOf, weatherRule, type Mind } from "./kit";
import { ENEMY_MOVE_AP, ENEMY_WHIM, unitStrikes, type EnemyStrike } from "./enemystats";
import { seedFromString } from "../rng";
import { harms } from "./aim";
import { quietly } from "./shown";
import type { Poi } from "../map";
import type { Budget, Unit, ZoneState } from "./types";

interface Option {
  attack: EnemyStrike;
  target: Unit | null;
  /** Where one that lands on more than one hex is aimed (behaviours.ts Use). */
  at?: HexPos;
  worth: number;
}

export { strikeReaches } from "./behaviours";

type Whim = NonNullable<Look["whim"]>;

/**
 * A fresh fancy for one pick of an attack: each ability on each target gets its own factor, from 1 - ENEMY_WHIM to
 * 1 + ENEMY_WHIM, the same at every hex it looks at (so where it goes and what it does there agree). One roll of the
 * fight's dice makes the whole of it.
 */
function rollWhim(ctx: Ctx): Whim {
  const seed = Math.floor(ctx.rng.next() * 4294967296);
  // Asked again and again for the same ability and target as it weighs hex after hex: worked out once each.
  const kept = new Map<string, number>();
  return (attack, target) => {
    const key = `${attack.id}|${target?.id ?? ""}`;
    let factor = kept.get(key);
    if (factor === undefined) {
      factor = 1 - ENEMY_WHIM + (2 * ENEMY_WHIM * seedFromString(`${seed}|${key}`)) / 4294967296;
      kept.set(key, factor);
    }
    return factor;
  };
}

/**
 * The best ability an enemy could use standing on `pos`, on whom, and what it is worth, or null if it has none to use
 * from there. Each ability's behaviour (behaviours.ts) says what it is worth, for the AP it takes (one that takes
 * half an attack's AP is worth twice as much), times its `weight` against the `heaviest` of all it has: a favourite at
 * three times the weight of another is worth three times as much, and wins whenever it is ready. A shove goes by what
 * the ground makes it worth only.
 */
function bestAttack(state: ZoneState, enemy: Unit, pos: HexPos, blows: EnemyStrike[], heroes: Unit[], heaviest: number, whim?: Whim): Option | null {
  const look = { state, enemy, mind: mindOf(enemy.kind), whim };
  let best: Option | null = null;
  // How near the nearest hero is, asked once: an ability that reaches no further than that is not worth looking at.
  const nearest = Math.min(...heroes.map((h) => gap(enemy, h, pos)));
  for (const attack of blows) {
    const reach = maxReach(attack);
    if (reach !== null && nearest > reach) continue;
    // Only those it may aim this at just now (geometry.ts mayAim: one held to her rail).
    const aimed = heroes.filter((h) => mayAim(state, enemy, attack, h));
    if (aimed.length === 0) continue;
    const use = behaviourOf(attack).value(look, pos, attack, aimed);
    if (!use) continue;
    // A shove is worth something only with a drop or a pit behind someone: then it is taken on that alone, favourite or not.
    const favour = behaviourOf(attack).flat ? 1 : attack.weight / heaviest;
    const scored = use.worth * (ACTION_AP / attack.cost) * favour;
    if (!best || scored > best.worth) best = { attack, target: use.target, ...(use.at ? { at: use.at } : {}), worth: scored };
  }
  return best;
}

/** The one who has taunted this unit (Taunt), if it is among `heroes`: who it must go for, if it can. */
function taunter(enemy: Unit, heroes: Unit[]): Unit | undefined {
  const by = enemy.conditions.find((c) => c.kind === "taunted")?.by;
  return by ? heroes.find((h) => h.id === by) : undefined;
}

/**
 * How far ahead an enemy with nothing to strike this turn looks for a way to somewhere it could, in movement: near
 * at hand first, and then as far as the ground does (no limit: what harm is on the way counts too, HARM_DETOUR).
 */
const APPROACH_LOOKS = [24, Infinity];

/**
 * How much further it would walk, in movement, to set foot on one hex fewer that harms it, on its way to somewhere it
 * cannot get to and strike from this turn. It never keeps it from going: with no better way, it goes through.
 */
const HARM_DETOUR = 24;

interface Plan {
  path: HexPos[];
  score: number;
  attacks: boolean;
  /** Where to leap to from the end of the path (a Jump), if the blow is only to be had from over a ledge. */
  leap?: HexPos;
}

/** The way toward somewhere it could strike from, as far as this turn's movement goes, and what is to be done at the end of it to go on. */
interface Approach {
  path: HexPos[];
  /** Where to leap to, over whoever holds the way (a Jump). */
  leap?: HexPos;
  /** The shut door the way goes on through. */
  door?: Poi;
}

/**
 * Play one enemy's turn: its steps in order (TURN_STEPS). No more than ENEMY_MOVE_AP of its AP go on movement in the
 * turn (Budget.walk, which walkAp reckons with), and what AP it has left over it keeps for its next turn. True if it
 * rang the alarm bell: its caller rouses the place.
 */
export function enemyTurn(ctx: Ctx, enemy: Unit, budget: Budget): boolean {
  const rang = { done: false };
  play(ctx, enemy, budget, rang);
  return rang.done;
}

/**
 * One enemy's turn as its steps see it (TURN_STEPS): who it is, what it has to use, who it can see, and the ways it
 * has of finding where to go. Made fresh for each turn.
 */
export interface Turn {
  ctx: Ctx;
  state: ZoneState;
  enemy: Unit;
  budget: Budget;
  mind: Mind;
  /** Its own abilities that are ready: looked at again (`ready`) once one is used and has to wait (a cooldown). */
  blows: EnemyStrike[];
  /** The heroes in the fight it can see (the Unseen are not there, as far as it knows), and the one who taunted it, if any: looked at again with `look`. */
  heroes: Unit[];
  goaded: Unit | undefined;
  /** It rang the alarm bell (bell.ts): its caller rouses the place. */
  rang: boolean;
  /** Its fancy for the attack it is picking now (rollWhim): rolled afresh before each. */
  whim: Whim | undefined;
  ready(): void;
  look(): Unit[];
  /** It can do nothing more: down, or knocked flat. */
  out(): boolean;
  /** The best place to end a move (with AP kept back for a blow from there, if `strike`): at the one who taunted it, and no one else, if it is Taunted. */
  choose(strike: boolean): Plan | null;
  /** Nothing to strike: the way toward where there would be a blow at one of `targets`, and a leap, or a door to open, at the end of it. */
  approach(targets: Unit[]): Approach | null;
  /** Walk toward the nearest hex `goal` likes (round what harms it: HARM_DETOUR), as far as this turn's movement goes. False if the ground gives no way, or it is there. */
  toward(goal: (r: Reached) => boolean): boolean;
}

/** A step of an enemy's turn: it does its part, and says whether the turn goes on to the next step or is over. */
export interface TurnStep {
  id: string;
  /** It is played even by one with nothing to fight with or at (a walk it is made to take): the rest only when there is. */
  always?: boolean;
  run(turn: Turn): "on" | "end";
}

function play(ctx: Ctx, enemy: Unit, budget: Budget, rang: { done: boolean }): void {
  const { state } = ctx;
  // In the combat sandbox the dev plays it (DevOp "strike").
  if (state.aiOff || state.sandbox) return;
  const standing = () => state.units.filter((u) => u.side === "hero" && !u.down && !unseen(u) && inFight(state, u.id));
  const mind = mindOf(enemy.kind);
  const air = flies(enemy);
  const harmful = new Set(Object.entries(state.surfaces).filter(([, s]) => harms(enemy, s.kind)).map(([key]) => key));
  // The other side's coral, and what pelts (a Snowstorm, a Hurricane), hurt as well as fire does.
  for (const w of state.weather ?? []) if ((w.kind === "coral" || weatherRule(w.kind).pelts) && w.side !== enemy.side) for (const p of w.hexes) harmful.add(posKey(p));
  /** Nothing on the ground is anything to it: it flies, there is nothing there that harms it, or it does not care (Mind `caution`). */
  const heedless = air || harmful.size === 0 || mind.caution === 0;
  /** Whether it would be standing in harm with its anchor at `pos`: any of its hexes, for a big one, which the ground acts on once a step (surfaces.ts underfoot). */
  const harmedAt = (pos: HexPos): boolean => !heedless && span(enemy, pos).some((p) => harmful.has(posKey(p)));
  /** What the harm on a hex is worth going round, for a way longer than this turn. */
  const detour: Toll | undefined = heedless ? undefined : (pos) => (harmedAt(pos) ? HARM_DETOUR * mind.caution : 0);
  const jumpAp = COMMON_ACTIONS.jump.cost;
  /** Its caller, if it was called into the fight by one that can still call more of its side, and it minds standing beside it (Mind `clear`). */
  const caller = mind.clear > 0 && enemy.summon ? unitById(state, enemy.summon.by) : undefined;
  const callsMore = caller && !caller.down && caller.abilities.some((id) => !!effectOf(ENEMY_ABILITIES[id], "summon")) ? caller : undefined;

  /**
   * The best place to end this move, weighing what could be done from there against what getting there costs, with blows only
   * at `targets`. `strike`: AP are kept back for an attack from there, and only the rest spent on getting there.
   */
  const chooseAmong = (targets: Unit[], strike: boolean): Plan | null => {
    const nearest = (pos: HexPos) => Math.min(...targets.map((h) => gap(enemy, h, pos)));
    // Whether a hero would strike at it for walking from `from` to `step`: the same answer for every path that shares the step, and nothing changes while it looks.
    const leaves = new Map<string, boolean>();
    const leavesFor = (h: Unit, from: HexPos, step: HexPos): boolean => {
      const key = `${h.id}|${posKey(from)}|${posKey(step)}`;
      let left = leaves.get(key);
      if (left === undefined) {
        left = leavesReach(state, h, enemy, from, step);
        leaves.set(key, left);
      }
      return left;
    };
    // How far it can walk and still have `keep` AP left: each ability keeps back its own cost (and a jump's, to leap first).
    const reach = (keep: number) => budget.move + walkAp(budget, keep) * budget.stride;
    const usable = strike ? t.blows.filter((b) => b.cost <= budget.ap) : [];
    const heaviest = Math.max(...t.blows.map((b) => b.weight));
    const room = new Map(usable.map((b) => [b.cost, reach(b.cost)]));
    const movement = strike ? Math.max(0, ...room.values()) : reach(0);
    /** The abilities it could still use after a walk costing `walked`, with `extra` AP spent besides (a jump). */
    const fitting = (walked: number, extra: number): EnemyStrike[] =>
      usable.filter((b) => b.cost + extra <= budget.ap && (extra ? reach(b.cost + extra) : room.get(b.cost)!) >= walked);
    // Each hex by the way there that sets foot in the least fire, poison and ice (`toll`: how many times).
    const ways = heedless ? zoneReach(state, enemy, movement) : tolledReach(state, enemy, movement, (pos) => (harmedAt(pos) ? 1 : 0));
    /** What ending on `pos` is worth, come to by `path` at `cost` (`walked` of it on foot, and `extra` AP besides), stepping into harm `hurts` times. */
    const weigh = (pos: HexPos, path: HexPos[], hurts: number, cost: number, walked = cost, extra = 0): { score: number; attacks: boolean } => {
      let score = -cost * 0.05;
      // The ground on the way, and where it would end up standing.
      score -= mind.caution * (4 * hurts + (harmedAt(pos) ? 2 : 0));
      // Blows drawn by walking out of reach.
      const drawn = new Set<string>();
      if (!budget.disengaged) {
        let from = enemy.pos;
        for (const step of path) {
          for (const h of t.heroes) if (leavesFor(h, from, step) && !state.encounter?.reacted.includes(h.id) && !blocked(h, "reacting")) drawn.add(h.id);
          from = step;
        }
        score -= mind.caution * 3 * drawn.size;
      }
      // What is only worth walking for where no blow is drawn on the way (Behaviour `riskFree`: calling more of its side) does
      // not count here if one is.
      const fit = fitting(walked, extra).filter((b) => drawn.size === 0 || !behaviourOf(b).riskFree);
      const option = strike ? bestAttack(state, enemy, pos, fit, targets, heaviest, t.whim) : null;
      if (option) {
        score += option.worth;
        // Room, and high ground over its target, as much as it cares for them (those that shoot do).
        if (mind.spacing) score += Math.min(nearest(pos), 4) * mind.spacing;
        if (mind.height && option.target) score += Math.min(3, Math.max(0, elevOf(state.map, pos) - elevOf(state.map, option.target.pos))) * mind.height;
      }
      // Nothing to hit from there: at least get closer.
      else score -= 50 + nearest(pos);
      // Called into the fight by one that can call more: it keeps off the hexes round its caller, to leave them room.
      if (callsMore && gap(enemy, callsMore, pos) === 1) score -= mind.clear;
      return { score, attacks: !!option };
    };
    let best: Plan | null = null;
    for (const reached of ways.values()) {
      if (!reached.stop) continue;
      const path = pathIn(ways, reached.pos) ?? [];
      const w = weigh(reached.pos, path, reached.toll ?? 0, reached.cost);
      if (!best || w.score > best.score) best = { path, ...w };
    }
    // No blow to be had on foot: is there a ledge to leap that would give one? (A Jump, and the AP it takes.)
    const leapable = usable.filter((b) => b.cost + jumpAp <= budget.ap);
    // Nothing big jumps.
    if (best && !best.attacks && strike && !air && !big(enemy) && leapable.length > 0) {
      const afoot = Math.max(...leapable.map((b) => reach(b.cost + jumpAp)));
      const range = jumpRange(enemy);
      for (const reached of ways.values()) {
        if (!reached.stop || reached.cost > afoot) continue;
        const from = { ...enemy, pos: reached.pos };
        // The way to where it would leap from is the same wherever it would land: found once, when first wanted.
        let path: HexPos[] | undefined;
        for (const land of blast(state.map, reached.pos, range)) {
          // Where no blow of any it could still use would reach anyone from, there is nothing to find.
          if (!fitting(reached.cost, jumpAp).some((b) => { const r = maxReach(b); return r === null || targets.some((h) => gap(enemy, h, land) <= r); })) continue;
          // Nor is there any need to leap to where it can walk unharmed.
          const onFoot = ways.get(posKey(land));
          if ((onFoot && !onFoot.toll) || checkCommon(state, from, "jump", { at: land }, budget)) continue;
          path ??= pathIn(ways, reached.pos) ?? [];
          const w = weigh(land, path, (reached.toll ?? 0) + (harmedAt(land) ? 1 : 0), reached.cost + 2, reached.cost, jumpAp);
          if (w.attacks && w.score - 0.5 > best.score) best = { path, score: w.score - 0.5, attacks: true, leap: land };
        }
      }
    }
    return best;
  };
  /** Taunted: at the taunter, and only at them. */
  const choose = (strike: boolean) => chooseAmong(t.goaded ? [t.goaded] : t.heroes, strike);

  /**
   * As much of `path` as `movement` covers over the ground as it is, ending where there is room to stand (out of fire and
   * poison, if any of it is), and what that much of it costs.
   */
  const along = (path: HexPos[], movement: number): { path: HexPos[]; cost: number } => {
    let [from, spent] = [enemy.pos, 0];
    let [keep, safe] = [{ n: 0, cost: 0 }, { n: 0, cost: 0 }];
    for (let i = 0; i < path.length; i++) {
      const step = stepCost(state, enemy, from, path[i]);
      if (!Number.isFinite(step.cost) || spent + step.cost > movement) break;
      spent += step.cost;
      from = path[i];
      if (!step.stop) continue;
      keep = { n: i + 1, cost: spent };
      if (!harmedAt(path[i])) safe = keep;
    }
    const end = safe.n > 0 ? safe : keep;
    return { path: path.slice(0, end.n), cost: end.cost };
  };
  /**
   * Held up on `whole`, the way it would go, after walking `walked` of it: if the very next hex of it is one the other side
   * holds, the hex to leap to beyond them (a Jump: as far along the way as a leap from there lands), if it will have the AP
   * for one after the walk. Nothing, for what flies (it is barred like the rest) or with nowhere to land.
   */
  const leapOver = (whole: HexPos[], walked: { path: HexPos[]; cost: number }): HexPos | undefined => {
    const next = whole[walked.path.length];
    if (air || !next || !heldAgainst(state, next, enemy.side) || budget.ap - apForMove(budget, walked.cost) < jumpAp) return undefined;
    const from = { ...enemy, pos: walked.path[walked.path.length - 1] ?? enemy.pos };
    for (let i = whole.length - 1; i > walked.path.length; i--) {
      if (!harmedAt(whole[i]) && !checkCommon(state, from, "jump", { at: whole[i] }, budget)) return whole[i];
    }
    return undefined;
  };
  /**
   * Nothing to strike this turn: the way toward where there would be. It finds the hex nearest it, by the walking
   * (round whoever holds the ground against it, and through its own), that it could stand on and that any blow of its
   * would reach one of `targets` from, and goes along the way there as far as this turn's movement takes it. If the
   * heroes leave it no such hex (a doorway or a bridge held, and the ground before it full of its own), it takes the
   * way it would go were nobody standing anywhere, as far as that is open: up behind its friends, to wait its chance, or
   * up to whoever lies or stands in the way and is none of `targets`, and over them (`leap`, see leapOver).
   * If the ground gives no way even so, it looks again with every shut door open, and goes as far as the first of them
   * on its way (`door`, to be opened from beside it): a door is only opened when there is no other way.
   * It goes round fire, poison and ice, or through as little of it as it can (HARM_DETOUR). Null: there is no way to a blow, doors or no doors.
   */
  const approach = (targets: Unit[]): Approach | null => {
    const way = approachOver(state, targets);
    const opened = withDoorsOpen(state);
    if (way || opened === state) return way;
    // Only somewhere past a door will do: one that shoots may have a line from this side with the door open, but it has to go to it to open it.
    const near = zoneReach({ ...state, units: [enemy] }, enemy, APPROACH_LOOKS[APPROACH_LOOKS.length - 1]);
    return approachOver(opened, targets, near);
  };
  /** `approach` over the ground as `place` has it (as it is, or with its doors open), to nowhere in `but`. */
  const approachOver = (place: ZoneState, targets: Unit[], but?: ReadonlyMap<string, Reached>): Approach | null => {
    const movement = budget.move + walkAp(budget) * budget.stride;
    // Whether a blow could be struck from a hex is asked of the same hexes look after look (and by the flood as well as
    // of what it found), and nothing it depends on changes while a way is being looked for: each answer is kept.
    const blowAt = new Map<string, boolean>();
    const blowFrom = (pos: HexPos): boolean => {
      const key = posKey(pos);
      let can = blowAt.get(key);
      if (can === undefined) {
        can = !but?.has(key) && t.blows.some((a) => behaviourOf(a).reaches({ state: place, enemy, mind }, pos, a, targets.filter((h) => mayAim(place, enemy, a, h))));
        blowAt.set(key, can);
      }
      return can;
    };
    for (const ground of [place, { ...place, units: [enemy] }]) {
      for (const far of APPROACH_LOOKS) {
        // The goal is the nearest hex a blow could be struck from, harm on the way and all, so the flood stops at the first it
        // comes to (zoneReach `enough`): any other as near is in the Map already, and the choice among them below falls as it always did.
        const told = { short: false };
        const reach = zoneReach(ground, enemy, far, undefined, undefined, (r) => r.stop && blowFrom(r.pos), told, detour);
        let goal: Reached | undefined;
        for (const r of reach.values()) if (r.stop && (!goal || r.cost < goal.cost) && blowFrom(r.pos)) goal = r;
        if (!goal) {
          // It took in all the ground there is to reach: looking further would find the same.
          if (!told.short) break;
          continue;
        }
        const whole = pathIn(reach, goal.pos) ?? [];
        const walked = along(whole, movement);
        const next = whole[walked.path.length];
        const door = next && shutDoorAt(state, enemy, next);
        return { path: walked.path, leap: ground === place || door ? undefined : leapOver(whole, walked), door };
      }
    }
    return null;
  };

  const toward = (goal: (r: Reached) => boolean): boolean => {
    const movement = budget.move + walkAp(budget) * budget.stride;
    const reach = zoneReach(state, enemy, APPROACH_LOOKS[APPROACH_LOOKS.length - 1], undefined, undefined, goal, undefined, detour);
    let best: Reached | undefined;
    for (const r of reach.values()) if (goal(r) && (!best || r.cost < best.cost)) best = r;
    if (!best) return false;
    const walked = along(pathIn(reach, best.pos) ?? [], movement);
    if (walked.path.length === 0) return false;
    walk(ctx, enemy, walked.path, budget);
    return true;
  };

  const heroes = standing();
  const t: Turn = {
    ctx,
    state,
    enemy,
    budget,
    mind,
    blows: unitStrikes(state, enemy),
    heroes,
    goaded: taunter(enemy, heroes),
    rang: false,
    whim: undefined,
    ready: () => {
      t.blows = unitStrikes(state, enemy);
    },
    look: () => {
      t.heroes = standing();
      t.goaded = taunter(enemy, t.heroes);
      return t.heroes;
    },
    out: () => enemy.down || blocked(enemy, "acting"),
    choose,
    approach,
    toward,
  };
  const fights = t.blows.length > 0 && t.heroes.length > 0;
  for (const step of TURN_STEPS) if ((step.always || fights) && step.run(t) === "end") break;
  rang.done = t.rang;
}

/**
 * The alarm bell, if it is this one's to ring (picked at the start of a round: bell.ts pickBellGoer): beside it with
 * the AP, it rings it, and that is the whole turn; else it goes toward it. With no way to it over the ground, it lets
 * another go and plays on.
 */
const bellStep: TurnStep = {
  id: "bell",
  run(t) {
    const { ctx, state, enemy, budget } = t;
    if (blocked(enemy, "acting") || !goesForBell(state, enemy)) return "on";
    // Taunted since it was sent, it has no mind for the bell: another is sent at the next round. And with every band
    // already in the fight (or gone), there is nobody left for it to rouse: it forgets the bell and fights.
    if (t.goaded || !somethingToRouse(state)) {
      state.encounter!.bell!.goer = null;
      return "on";
    }
    const bell = liveBell(state)!;
    if (ringBell(ctx, enemy, budget)) {
      t.rang = true;
      return "end";
    }
    if (t.toward((r) => r.stop && hexDistance(r.pos, bell.pos) <= 1)) {
      if (!t.out() && ringBell(ctx, enemy, budget)) t.rang = true;
      return "end";
    }
    // Beside it, short of the AP: it waits there, and keeps what it has for the next turn.
    if (hexDistance(enemy.pos, bell.pos) <= 1) return "end";
    // No way to it over the ground: it lets another go.
    state.encounter!.bell!.goer = null;
    return "on";
  },
};

/**
 * The fight: while it has the AP for an attack, move to the best hex it can reach with the AP an attack leaves
 * (leaping a ledge, if that is the only way to a blow), and use the best of its abilities from there, again and
 * again. With nothing in reach before its first, it goes toward where there would be (approach), over whoever is in
 * the way if it must, or through a shut door if there is no other way.
 */
const fightStep: TurnStep = {
  id: "fight",
  run(t) {
    const { ctx, state, enemy, budget } = t;
    const jumpAp = COMMON_ACTIONS.jump.cost;
    // It goes toward a blow it cannot reach yet only before its first, and once: but again after opening a door.
    let mayApproach = true;
    for (let tries = 0; tries <= AP_MAX; tries++) {
      if (t.out()) return "end";
      if (t.look().length === 0) return "end";
      // The cheapest thing it has to use: with less AP than that, there is no blow to plan for.
      const cheapest = Math.min(...t.blows.map((b) => b.cost));
      t.whim = rollWhim(ctx);
      const plan = budget.ap >= cheapest ? t.choose(true) : null;
      if (!plan?.attacks) {
        // Nothing it can reach and still strike: before any blow, it goes toward where it could (at the one who taunted it, and
        // them only, if it is Taunted); after one, it waits. With no way over the ground, it at least gets as near as it can.
        if (mayApproach) {
          mayApproach = false;
          const way: Approach = t.approach(t.goaded ? [t.goaded] : t.heroes) ?? { path: t.choose(false)?.path ?? [] };
          const stand = way.path[way.path.length - 1] ?? enemy.pos;
          if (way.path.length > 0) walk(ctx, enemy, way.path, budget);
          // Through the door, if it got to it with the AP to open it: then it may have a blow, or go on.
          if (way.door && !t.out() && sameHex(enemy.pos, stand) && budget.ap >= ITEM_AP.unlock && enemyOpensDoor(ctx, enemy, way.door)) {
            budget.ap -= ITEM_AP.unlock;
            mayApproach = true;
            continue;
          }
          // Over whoever holds the way and is not to be struck, if it got to where it meant to leap from. Then it may have a blow.
          if (way.leap && !t.out() && sameHex(enemy.pos, stand) && budget.ap >= jumpAp && !checkCommon(state, enemy, "jump", { at: way.leap }, budget)) {
            budget.ap -= jumpAp;
            doCommon(ctx, enemy, "jump", { at: way.leap }, budget);
            continue;
          }
        }
        return "end";
      }
      mayApproach = false;
      const wanted = plan.path.length > 0 ? plan.path[plan.path.length - 1] : enemy.pos;
      if (plan.path.length > 0) walk(ctx, enemy, plan.path, budget);
      if (t.out()) return "end";
      // Over the ledge, if that was the plan and it got to where it meant to leap from.
      if (plan.leap) {
        if (enemy.pos.q !== wanted.q || enemy.pos.r !== wanted.r || budget.ap < jumpAp || checkCommon(state, enemy, "jump", { at: plan.leap }, budget)) return "end";
        budget.ap -= jumpAp;
        doCommon(ctx, enemy, "jump", { at: plan.leap }, budget);
        if (t.out()) return "end";
      }
      if (t.out() || budget.ap < Math.min(...t.blows.map((b) => b.cost))) return "end";
      // It may not have got where it meant to: look again from where it stands.
      const still = t.look();
      const affordable = t.blows.filter((b) => b.cost <= budget.ap);
      const heaviest = Math.max(...t.blows.map((b) => b.weight));
      const option = t.goaded ? bestAttack(state, enemy, enemy.pos, affordable, [t.goaded], heaviest, t.whim) : still.length > 0 ? bestAttack(state, enemy, enemy.pos, affordable, still, heaviest, t.whim) : null;
      if (!option) return "end";
      const { spec } = option.attack;
      budget.ap -= spec.cost;
      if (spec.cooldown > 0) {
        enemy.cooldowns[spec.id] = spec.cooldown;
        t.ready();
      }
      enemyAct(ctx, enemy, option.attack, option.target, option.at);
    }
    return "end";
  },
};

/**
 * Lured (Siren's Call): it starts its turn with a walk as near the hex it is lured to as it can get, its own movement
 * up to a turn's worth (ENEMY_MOVE_AP), blows drawn and all. None of that counts against what it may walk after: then
 * it goes on as it likes. The lure is spent, whether it could get nearer or not.
 */
const luredStep: TurnStep = {
  id: "lured",
  always: true,
  run(t) {
    const { ctx, state, enemy, budget } = t;
    const to = enemy.conditions.find((c) => c.kind === "lured")?.at;
    quietly(ctx, () => removeCondition(enemy, "lured"));
    if (!to || t.out() || budget.stride <= 0) return "on";
    const kept = budget.walk;
    budget.walk = ENEMY_MOVE_AP;
    const reach = zoneReach(state, enemy, moveLeft(budget));
    let best: Reached | undefined;
    const near = (p: HexPos) => gapTo(enemy, to, p);
    for (const r of reach.values()) if (r.stop && (!best || near(r.pos) < near(best.pos) || (near(r.pos) === near(best.pos) && r.cost < best.cost))) best = r;
    if (best && near(best.pos) < near(enemy.pos)) walk(ctx, enemy, pathIn(reach, best.pos) ?? [], budget);
    budget.walk = kept;
    return t.out() ? "end" : "on";
  },
};

/**
 * Restless (Curse of Restlessness): it starts its turn spending RESTLESS.ap of its AP on a walk, blows drawn and all,
 * a random way (restlessWalk). That walking counts against what it may walk this turn, as any does.
 */
const restlessStep: TurnStep = {
  id: "restless",
  always: true,
  run(t) {
    const { ctx, enemy, budget } = t;
    if (!has(enemy, "restless") || t.out()) return "on";
    for (let i = 0; i < RESTLESS.ap; i++) if (!restlessWalk(ctx, enemy, budget)) break;
    return t.out() ? "end" : "on";
  },
};

/**
 * One AP of movement spent walking a random way: in a line while it can, turning as little as it must where the way
 * is shut, and back the way it came if nothing else is open, so in a tight spot it paces back and forth. Each step is
 * one it can stop on. False if it had no AP to walk with.
 */
function restlessWalk(ctx: Ctx, unit: Unit, budget: Budget): boolean {
  if (!buyStride(budget)) return false;
  let dir = ctx.rng.int(0, HEX_DIRS.length - 1);
  // Straight on; a little to one side or the other (which first, at random); further round; then straight back.
  const side = ctx.rng.next() < 0.5 ? 1 : -1;
  const turns = [0, side, -side, 2 * side, -2 * side, 3];
  // (However cheap the ground, never more steps than this: a guard, not a rule.)
  for (let steps = 0; steps < 32 && budget.move > 0 && !unit.down && !blocked(unit, "moving"); steps++) {
    const reach = zoneReach(ctx.state, unit, budget.move);
    let next: HexPos | undefined;
    for (const turn of turns) {
      const d = (dir + turn + HEX_DIRS.length) % HEX_DIRS.length;
      const p = { q: unit.pos.q + HEX_DIRS[d].q, r: unit.pos.r + HEX_DIRS[d].r };
      const r = reach.get(posKey(p));
      if (r?.stop && stepCost(ctx.state, unit, unit.pos, p).cost <= budget.move) {
        next = p;
        dir = d;
        break;
      }
    }
    if (!next) break;
    const was = unit.pos;
    walk(ctx, unit, [next], budget);
    if (sameHex(unit.pos, was)) break;
  }
  return true;
}

/**
 * The steps of every enemy's turn, in order (each can end it): a walk it is made to take (Lured, then Restless); the
 * bell, if it is the one sent to ring it; then the fight. A new kind of thing an enemy does on its turn, beside using
 * its abilities, is a new step here.
 */
export const TURN_STEPS: readonly TurnStep[] = [luredStep, restlessStep, bellStep, fightStep];
