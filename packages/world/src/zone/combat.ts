// What units do: walk (and get struck at as they leave an enemy's reach),
// use an ability, take one of the common actions, throw something, and,
// for an enemy, make one of its attacks. Each has a check (aim.ts), which says in
// words why it cannot be done, and the doing, here. Costs and turns are the
// reducer's business (zone.ts); nothing here spends AP but walking. A hero's
// blows, blasts and bombs reach crates too (crates.ts).
//
// The fight rules sit in layers, each reading only those above it, so a rule is found where it is built on:
//   kit.ts, enemyabilities.ts, spec.ts, rules.ts   what heroes and enemies can do, as data (kit.ts also has the
//                                                  tables the others read); conditions.ts, passivehooks.ts the same
//                                                  for conditions and passives
//   conditiontext.ts, enemystats.ts                words for conditions; an enemy's numbers at a tier
//   unitstate.ts                                   a unit's state read off it, no dice and no events (no Ctx)
//   engine.ts                                      what changes a fight and tells of it: damage, heals, shields,
//                                                  conditions, saves, rolls (takes a Ctx)
//   aim.ts                                         where an action can be aimed and whether it can be done
//   movement.ts                                    a unit moved or placed: falls, shoves, pulls, blinks, AP for a walk
//   combat.ts (this file)                          an action resolved: walking, abilities (both sides), common
//                                                  actions, throwing, an enemy's attacks
// Cycles, functions only (nothing is run at load): unitstate.ts reads passivehooks.ts, whose hooks call the engine; the
// engine reacts through traitreactions.ts, drowning.ts, surfaces.ts and weather.ts, which call the engine and movement.ts
// back (a hit can set a unit burning, a trait can knock someone back). combat.ts is one cycle by itself too: walking
// provokes blows, a blow can move a unit, and any ability can use another (useAbility, strike, enemyAct).

import { boardingHexes, diveSpot, mastsOn } from "../voyage/voyage";
import { hexDistance, hexNeighbors, posKey, type HexPos, type Stats } from "@heylets/core";
import { ABILITIES, ENEMIES, type AbilityDef, type Inflict } from "../content";
import { tileAt, type Poi } from "../map";
import { DEBUFFS } from "./conditions";
import { getUp, advantageDiceOf, blocked, windFrees, saveDcOf, UNTIMED_KEEPS, attackContext, defenceOf, has, inWater, removeCondition, liveBudget, shieldOf, unseen, type Blow } from "./unitstate";
import { inPlay, attackMade, inflictAll, inspireNearest, land, saveAgainst, addCondition, addPart, addUses, addShield, addStacks, healBack, inflict, keepIn, attackRoll, damage, giveAway, heal, saveRoll, shieldUnit, type Ctx } from "./engine";
import { hooksOf } from "./passivehooks";
import { react } from "./traitreactions";
import { cratesOn, crateById, hurtCrate } from "./crates";
import { ENEMY_ABILITIES } from "./enemyabilities";
import { big, caught, blast, blast as hexesWithin, blockerAt, courseShare, covers, gap, gapTo, meet, nearOf, reaches, elevOf, heldAgainst, inFight, traitOf, extraOf, roomAt, roomFor, sameHex, sees, seesFor, solid, span, stepCost, strikes, unitById, type Course } from "./geometry";
import { passiveDefs } from "../classpassives";
import { ACTION_AP, CHAIN_HOP, COMMON_ACTIONS, CORAL_ARMOR, FORMS, SHANTY, ENEMY_BURST, JUMP_DOWN, smuggledKind, THROWABLES, TORCH_GROUND_ROUNDS, tacticOf, reactionStrike, shoveOf, type Tactic } from "./kit";
import { CONDITION_INFO } from "./conditiontext";
import { abilityStrikes, retortDamage, unitTier, unitStrike, holdsShip, type EnemyStrike } from "./enemystats";
import { damageRange, savesAgainst, throwableFor, healRangeFor, tacticFor } from "./abilityscale";
import { modsOf } from "./mods";
import { damageShares, enemyNumbers, heroNumbers, rollDamage, torchGround, withShares, type Numbers, type UseAim } from "./numbers";
import { effectOf, reachOfTactic, specOfTactic, spreadOf, type AbilitySpec, type Effect } from "./spec";
import { quietly } from "./shown";
import type { KinCall } from "./enemyabilities";
import { HERO_ROLLS, critMultiplier, fixedRoll, gotThrough, landing, rangeFor, hitChance, rollRange, rollShown, statOf, type RollRange } from "./rules";
import { HINDERING, chill, clearSurfaces, dropTorch, enterSurface, ignite, placeSurface } from "./surfaces";
import { stopped, type Drain } from "./unless";
import { FIELD_KINDS, type Budget, type CommonAction, type Condition, type FieldKind, type Landed, type LandedBy, type RollMod, type Side, type Rolled, type SurfaceKind, type Throwable, type Unit, type UnitCondition, type ZoneState } from "./types";
import { enterWeather, makeQuake, makeWeather, quakeHexes } from "./weather";
import { rainHexes } from "./aim";
import { callKin, summonCall } from "./summon";
import { endForm, formOf } from "./forms";
import { layCurse, drown } from "./drowning";
import { SHANTIES, joinable, shantyOf, songMove } from "./song";
import { constellationHexes, courseMarks, litFoes } from "./stars";
import { standable, foesOf, checkAbility, type Aim, blinkLanding, leapLanding, spreadOn, moveMore, scuttleWay, carrySpot, forSide, besideSpot, wayBetween, foesWithin, burstHexes, clumpsOf, pickedFoes, dashWay, arcHexes, cratesBeside, isBlink, carried } from "./aim";
import { slipsAway, strikesAsLeaving, enemyBlowOfOpportunity, buyStride, cameBeside, blinkTo, tumble, arrive, shift, shoveDest, swapPlaces, knockBack, pull, launchUp, sweepAlong, overwhelm, pocket, shoveToward, dragAway, raiseBehind } from "./movement";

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
      quietly(ctx, () => removeCondition(foe, "rallied"));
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

/** Turns longer what `user`'s `ability` lays lasts, for what they hold (PassiveDef `curses`: Potent Curses). */
export const cursesLonger = (user: Pick<Unit, "passives">, ability: string): number =>
  passiveDefs(user.passives).reduce((n, d) => n + (d.curses?.abilities.includes(ability) ? d.curses.turns : 0), 0);

/** `list` of what `user`'s `ability` lays, each that lasts some turns lasting cursesLonger more. */
const longerFor = (user: Unit, ability: string, list: Inflict[]): Inflict[] => {
  const more = cursesLonger(user, ability);
  return more > 0 ? list.map((i) => ("turns" in i ? { ...i, turns: i.turns + more } : i)) : list;
};

/**
 * Healing as `unit` rolls them: `dice` (the ability's, grown by the healer: abilityscale.ts healRangeFor), what the
 * healer's gear adds to healing (their own, so in the sum but shown as no chip), and `also`, what of the moment this
 * heal adds besides, shown with it (Rolled `mods`: a Druid's heal on one standing in water).
 */
const rollHeal = (ctx: Ctx, unit: Unit, dice: RollRange, also: RollMod[] = []): Rolled =>
  rollShown(ctx.rng, dice, extraOf(unit, "healing") + also.reduce((n, m) => n + m.n, 0), false, also);

/**
 * What a blow of `tactic`'s adds against `victim` for a condition it has, or the ground it stands on (an `against`
 * effect): its percentage of `base`, rounded down, shown under the condition's or the ground's name. Nothing otherwise.
 */
function againstMods(state: ZoneState, a: Extract<Effect, { kind: "against" }> | undefined, victim: Unit, base: number, user: Unit, ability: string): RollMod[] {
  const out: RollMod[] = [];
  const add = (name: string, pct: number) => {
    const n = Math.floor((base * pct) / 100 + 1e-9);
    if (n > 0) out.push({ name, n });
  };
  if (a?.condition && has(victim, a.condition)) add(CONDITION_INFO[a.condition].name, a.pct);
  if (a?.surface && span(victim, victim.pos).some((p) => state.surfaces[posKey(p)]?.kind === a.surface)) add(`On ${a.surface}`, a.pct);
  // What the user's passives add for an ability of their element (PassiveDef `against`: Hydroconductivity), on top.
  const element = ABILITIES[ability]?.element;
  if (element) for (const d of passiveDefs(user.passives)) if (d.against?.element === element && has(victim, d.against.condition)) add(d.name, d.against.pct);
  return out;
}

/**
 * `rolled` raised by what its blow adds against `victim` (againstMods), and by its share more for being made with
 * advantage (`edged`: an `edge` effect's `pct`), each a share of what it came to, shown with its other parts of the moment.
 */
function addAgainst(state: ZoneState, rolled: Rolled, against: Extract<Effect, { kind: "against" }> | undefined, edgePct: number | undefined, victim: Unit, user: Unit, ability: string, edged = false): void {
  const base = rolled.total;
  const edge = edged && edgePct ? Math.floor((base * edgePct) / 100 + 1e-9) : 0;
  for (const m of [...againstMods(state, against, victim, base, user, ability), ...(edge > 0 ? [{ name: "Advantage", n: edge }] : [])]) {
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
  return gotThrough(blowLanding(ctx, user, spec, n, target, melee));
}

/** blowAt, telling how the blow landed (a weak hit as well as a miss), for what is left even by a weak one (a `raise` effect's `weak`). */
function blowLanding(ctx: Ctx, user: Unit, spec: AbilitySpec, n: Numbers, target: Unit, melee: boolean): Landed {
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
      addAgainst(ctx.state, rolled, effectOf(spec, "against"), edge?.pct, target, user, spec.id, adv === 1);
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
  if (!gotThrough(landed)) return landed;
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
  const clear = effectOf(spec, "clearGround");
  if (clear) clearGroundOf(ctx, clear.underUser ? [struck, ...span(user)] : [struck], clear.surfaces);
  return landed;
}

/** Takes the surfaces of `kinds` off whichever of `hexes` have one (Effect `clearGround`). */
function clearGroundOf(ctx: Ctx, hexes: readonly HexPos[], kinds: readonly SurfaceKind[]): void {
  clearSurfaces(ctx, hexes.filter((p) => kinds.includes(ctx.state.surfaces[posKey(p)]?.kind as SurfaceKind)));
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
  quietly(ctx, () => SHANTIES.forEach((kind) => removeCondition(user, kind)));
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
    quietly(ctx, () => windFrees(ctx.state, u));
    const budget = liveBudget(ctx.state, u);
    if (!budget) continue;
    const owed = songMove(ctx.state, u) - (budget.song ?? 0);
    if (owed > 0 && budget.stride > 0) {
      budget.stride += owed;
      budget.song = (budget.song ?? 0) + owed;
    }
  }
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
 * then a save against its `saveOr`. What it leaves as a turn starts counts for that turn (a Reeling takes its AP now);
 * stepped in later, from the next. Those who fly are caught as well: it is the air.
 */
export function fieldsCatch(ctx: Ctx, unit: Unit, start = false): void {
  const { state } = ctx;
  if (unit.down || !inFight(state, unit.id)) return;
  for (const { holder, ability } of fieldsOver(state, unit)) {
    if (unit.down) return;
    const def = ENEMY_ABILITIES[ability];
    // Only for this turn of theirs: they are Slowed again next turn only if they are still in it then.
    if (effectOf(def, "field")?.slows && keepIn(ctx, unit, "slowed", 1)) delete unit.conditions.find((c) => c.kind === "slowed")!.fresh;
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
  if (rallied) quietly(ctx, () => removeCondition(user, "rallied"));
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
      quietly(ctx, () => lit.forEach((victim) => removeCondition(victim, "guiding_light")));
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
      quietly(ctx, () => DEBUFFS.forEach((kind) => removeCondition(who, kind)));
      return;
    case "clearWay":
      quietly(ctx, () => DEBUFFS.forEach((kind) => removeCondition(who, kind)));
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
          more: (victim) => [...(vsWet && has(victim, "wet") ? [{ name: "Wet", n: vsWet.n }] : []), ...againstMods(ctx.state, against, victim, dice.total, user, spec.id)],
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
      const clear = effectOf(spec, "clearGround");
      if (clear) clearGroundOf(ctx, clear.underUser ? [...hexes, ...span(user)] : hexes, clear.surfaces);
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
        landArea(ctx, user, n, reached, { dice, more: (victim) => againstMods(ctx.state, against, victim, dice.total, user, spec.id) });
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
  // How the blow landed, where it was one rolled (a weak hit as well as a miss): for what even a weak one leaves.
  let how: Landed | undefined;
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
  } else {
    how = blowLanding(ctx, user, spec, n, target, reach.melee);
    landed = gotThrough(how);
  }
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
  // A wall raised behind them (Wall of Vines), whether or not the blow left them standing: on a weak hit too, if it says.
  const raise = effectOf(spec, "raise");
  if (raise && (landed || (raise.weak && how === "weak"))) raiseBehind(ctx, user, target, raise, spec.id);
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
    getUp(target);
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
