// Who is in the fight, and how they come to be: a band that has noticed someone, a hero who walks near or reaches in,
// one who fled and comes back. Everyone in it has rolled initiative and has a place in its order (enter). The turns
// themselves are zone.ts's.

import { hexDistance, posKey, type HexPos } from "@heylets/core";
import { ABILITIES, ENEMIES } from "../content";
import { passiveDef, passiveDefs } from "../classpassives";
import { strikeUp } from "./combat";
import { advantageOf, leaveFight, momentOf, unseen } from "./unitstate";
import { addCondition, type Ctx } from "./engine";
import { GEAR_TRAITS, TRAITS } from "../gear/traits";
import { ALERT_RANGE } from "./gen";
import { gap, inFight, meet, traitOf, extraOf, sameHex, sees, unitById } from "./geometry";
import { FLEE_RANGE } from "./kit";
import { tacticFor } from "./abilityscale";
import { HERO_ROLLS, d20 } from "./rules";
import { seatsOf, quietly } from "./shown";
import { effectOf } from "./spec";
import type { Encounter, JoinCause, Unit, ZoneEvent, ZoneState } from "./types";
import { endTurn } from "./turns";

export const standing = (state: ZoneState, side: Unit["side"]) => state.units.filter((u) => u.side === side && !u.down);

/**
 * Two who rolled the same initiative do not share a place in the order: they roll off for it, a plain d20 each, and
 * again should those come up the same. `unit` has just rolled; whoever already holds its number and has not yet had
 * to roll off rolls now too. What each rolled is kept (Encounter.tie): the higher goes first.
 */
function rollOff(ctx: Ctx, enc: Encounter, unit: Unit): void {
  // (What a hero called has its caller's number, and no roll of its own: it goes where they go, below.)
  const same = Object.keys(enc.init).filter((id) => id !== unit.id && enc.init[id] === enc.init[unit.id] && !unitById(ctx.state, id)?.summon);
  if (same.length === 0) return;
  const tie = (enc.tie ??= {});
  const roll = (id: string) => {
    for (let tries = 0; tries < 30; tries++) {
      const r = d20(ctx.rng, { kind: "initiative", id, label: "Tie-break", bonus: 0, vs: 0, adv: 0 });
      ctx.events.push({ t: "roll", roll: r });
      // The same again as someone it is tied with: once more.
      if ([...same, unit.id].some((o) => o !== id && tie[o] === r.total)) continue;
      tie[id] = r.total;
      return;
    }
    tie[id] = 0;
  };
  for (const id of same) if (tie[id] === undefined) roll(id);
  roll(unit.id);
  // What a hero called stands just behind them still, whatever they rolled off.
  for (const u of ctx.state.units) {
    const caller = u.summon?.by;
    if (caller && enc.init[u.id] !== undefined && tie[caller] !== undefined) tie[u.id] = tie[caller] - 0.01 * (1 + ctx.state.units.filter((o) => o.summon?.by === caller).indexOf(u));
  }
}

/**
 * Roll a unit's initiative and slot it into the order: highest first, and on a tie whoever wins the roll-off
 * (rollOff). One coming back into a fight they fled has the place they had: no fresh roll, so no fresh turn out
 * of getting away and back.
 */
function enter(ctx: Ctx, enc: Encounter, unit: Unit): void {
  if (enc.order.includes(unit.id)) return;
  if (enc.init[unit.id] === undefined) {
    // A Lookout's Cap: quicker off the mark.
    const bonus = unit.side === "hero" ? HERO_ROLLS.initiative + extraOf(unit, "initiative") : (ENEMIES[unit.kind]?.init ?? 0);
    // Gear that gives initiative advantage (TraitDef `advantageOn`: Alert).
    const alert = GEAR_TRAITS.filter((t) => TRAITS[t].advantageOn === "initiative" && traitOf(unit, t) > 0).map((t) => TRAITS[t].name);
    const { adv, advWhy, extra } = advantageOf(alert, []);
    const roll = d20(ctx.rng, { kind: "initiative", id: unit.id, label: "Initiative", bonus: bonus + extra.reduce((n, m) => n + m.n, 0), vs: 0, adv, ...momentOf({ mods: extra, advWhy }) });
    ctx.events.push({ t: "roll", roll });
    enc.init[unit.id] = roll.total;
    rollOff(ctx, enc, unit);
  }
  const before = (a: string, b: string) => enc.init[b] - enc.init[a] || (enc.tie?.[b] ?? 0) - (enc.tie?.[a] ?? 0) || a.localeCompare(b);
  const at = enc.order.findIndex((id) => before(unit.id, id) < 0);
  enc.order.splice(at < 0 ? enc.order.length : at, 0, unit.id);
  // What their gear has on them from the start of a fight (TraitDef `startsFightWith`: Secret entrance), once in it. Not
  // for one coming back after fleeing: it is the same fight.
  if (!enc.fled?.includes(unit.id)) {
    for (const t of GEAR_TRAITS) {
      const start = TRAITS[t].startsFightWith;
      if (start && traitOf(unit, t) > 0) addCondition(ctx, unit, start.condition, start.rounds);
    }
    opening(ctx, unit);
    sideOpening(ctx, enc, unit);
  }
  // One who fled it and is back is simply in it again.
  if (enc.fled?.includes(unit.id)) enc.fled = enc.fled.filter((id) => id !== unit.id);
}

/**
 * What the passives `unit` holds have it do as it comes into a fight (PassiveDef `opensWith`: Quick with a Tune): the
 * effect of that kind of the first of its abilities with one, free, its cooldown untouched, told as that ability used.
 */
function opening(ctx: Ctx, unit: Unit): void {
  if (unit.down) return;
  for (const kind of new Set(passiveDefs(unit.passives).flatMap((d) => d.opensWith ?? []))) {
    for (const ability of unit.abilities) {
      const e = effectOf(tacticFor(unit, ability), kind);
      if (!e) continue;
      ctx.events.push({ t: "used", id: unit.id, what: ability, name: ABILITIES[ability]?.name ?? ability });
      strikeUp(ctx, unit, e);
      break;
    }
  }
}

/**
 * What the passives of `unit`'s side hand each of it (not a creature someone called) as they come into a fight
 * (PassiveDef `sideOpensWith`: Read the Stars): one of its conditions at random, once a fight for each passive. One
 * coming in hands it to themselves; a holder coming in hands it to everyone of theirs already in it too.
 */
function sideOpening(ctx: Ctx, enc: Encounter, unit: Unit): void {
  const side = ctx.state.units.filter((u) => u.side === unit.side && !u.down && enc.order.includes(u.id));
  for (const holder of side) {
    for (const p of holder.passives ?? []) {
      const o = passiveDef(p)?.sideOpensWith;
      if (!o) continue;
      for (const u of holder === unit ? side : [unit]) {
        if (u.summon) continue;
        const mine = ((enc.firsts ??= {})[u.id] ??= {});
        if (mine[p] !== undefined) continue;
        mine[p] = enc.round;
        addCondition(ctx, u, ctx.rng.pick(o.oneOf), o.rounds);
      }
    }
  }
}

/**
 * Who in the fight draws a hero out of it into it, if anyone: the nearest standing in it within ALERT_RANGE (the
 * range a band sees and hears from). One who fled it has got clear, and only an enemy in it coming within FLEE_RANGE brings them back.
 */
function drawnBy(state: ZoneState, enc: Encounter, hero: Unit): Unit | undefined {
  const fled = !!enc.fled?.includes(hero.id);
  const near = state.units.filter((f) => enc.order.includes(f.id) && !f.down && (fled ? f.side !== hero.side && gap(f, hero) <= FLEE_RANGE : gap(f, hero) <= ALERT_RANGE));
  return near.sort((a, b) => gap(a, hero) - gap(b, hero))[0];
}

export const drawnIn = (state: ZoneState, enc: Encounter, hero: Unit): boolean => !!drawnBy(state, enc, hero);

/** Heroes near anyone in the fight are in it. */
export function pullIn(ctx: Ctx): void {
  const enc = ctx.state.encounter;
  if (!enc) return;
  for (const hero of standing(ctx.state, "hero")) {
    // Nobody is dragged into a fight while their player is not there to play it.
    const by = hero.away || enc.order.includes(hero.id) ? undefined : drawnBy(ctx.state, enc, hero);
    if (!by) continue;
    enter(ctx, enc, hero);
    ctx.events.push({ t: "fight_join", id: hero.id, why: { kind: "near", near: by.id }, seats: seatsOf(enc) });
  }
}

/**
 * Whatever a hero out of the fight does to someone in it, harm or help, puts them in it: a shot from afar,
 * a bomb, a heal for a friend still fighting. (Walking near it does too: pullIn.) Not one who fled it: see reachBack.
 */
export function reachIn(ctx: Ctx, unit: Unit, touched: Unit[]): void {
  const enc = ctx.state.encounter;
  if (!enc || unit.side !== "hero" || unit.down || enc.order.includes(unit.id)) return;
  const on = touched.find((u) => u.id !== unit.id && enc.order.includes(u.id));
  if (!on) return;
  enter(ctx, enc, unit);
  ctx.events.push({ t: "fight_join", id: unit.id, why: { kind: "acted", on: on.id }, seats: seatsOf(enc) });
}

/**
 * Whether what a unit does to these (an ability, a throw, a shove) opens a fight or joins one: it reaches a band
 * (`struck`, the groups it is about to rouse), or someone already in a fight. Then what it leaves takes hold
 * (Ctx.opening) on whoever it touches, though the fight begins only once it is done.
 */
export const opens = (state: ZoneState, struck: string[], touched: Unit[]): boolean => struck.length > 0 || touched.some((u) => inFight(state, u.id));

/** After an opening (opens): whoever it touched who is in no fight after all keeps nothing it left them (leaveFight). */
export function shedOutside(state: ZoneState, units: Unit[]): void {
  for (const u of units) if (!inFight(state, u.id)) leaveFight(u);
}

/**
 * Why a hero who fled the fight cannot do this, in words, or null. Out of the fight they have no turn to wait for,
 * no Action to spend and no cooldowns running, so nothing they do to anyone in it is allowed until an enemy in it
 * draws them back (drawnIn): else every Flee would buy a free blow, flask or rescue, off the turn order.
 */
export function reachBack(state: ZoneState, unit: Unit, touched: Unit[]): string | null {
  const enc = state.encounter;
  if (!enc?.fled?.includes(unit.id) || !touched.some((u) => u.id !== unit.id && enc.order.includes(u.id))) return null;
  return `You got away from that fight: to act on anyone in it, go back until an enemy in it is within ${FLEE_RANGE} hexes of you.`;
}

/** The initiative of one felled by the blow that opened the fight: below any roll, so it is last in the order. */
export const FALLEN_INIT = -99;

/**
 * Enemy groups have noticed someone: they are in a fight. One starts if none is on, and in the open that rouses the
 * rest of the place (rouse). Each band is told once (`alert`), with who of it comes and why (`why`, a cause per
 * band, or one for them all); a hero who set it off and was not in the fight joins it with them.
 */
export function engage(ctx: Ctx, groups: string[], why: JoinCause | ((group: string) => JoinCause)): void {
  const { state } = ctx;
  const fresh = [...new Set(groups)].filter((g) => state.groups[g] && !state.groups[g].alerted);
  if (fresh.length === 0) return;
  const members = state.units.filter((u) => u.group && fresh.includes(u.group) && !u.down);
  // What brings someone into the fight says the order they are in, once everyone it brought has a place in it.
  const bringing: Extract<ZoneEvent, { t: "alert" | "fight_start" }>[] = [];
  for (const g of fresh) {
    state.groups[g].alerted = true;
    const alert: Extract<ZoneEvent, { t: "alert" }> = { t: "alert", group: g, units: members.filter((u) => u.group === g).map((u) => u.id), why: typeof why === "function" ? why(g) : why };
    bringing.push(alert);
    ctx.events.push(alert);
  }
  const cause = typeof why === "function" ? null : why;
  const by = cause && cause.kind !== "heard" ? unitById(state, cause.by) : undefined;
  const bringer = by && by.side === "hero" && !by.down ? by : undefined;
  // Those of them the opening blow has already felled (not yet cleared away: sweep). They are in the fight as any that
  // fall in it are, so they are paid for as it is won, and back on their feet if it is lost. None left standing: it is
  // a fight all the same, begun and won there and then (settle).
  const fallen = state.units.filter((u) => u.group && fresh.includes(u.group) && u.down);
  if (members.length === 0 && (fallen.length === 0 || !bringer)) return;
  const starting = !state.encounter;
  const enc: Encounter = state.encounter ?? { round: 1, order: [], init: {}, acting: [], done: [], budgets: {}, reacted: [], turnNo: 0, deadline: null };
  state.encounter = enc;
  const joining = [...members, ...(bringer ? [bringer] : [])];
  if (starting) {
    const start: Extract<ZoneEvent, { t: "fight_start" }> = { t: "fight_start", units: joining.map((u) => u.id) };
    bringing.push(start);
    ctx.events.push(start);
  }
  // Last in the order, with no roll: they never have a turn.
  for (const u of fallen) {
    if (enc.order.includes(u.id)) continue;
    enc.order.push(u.id);
    enc.init[u.id] = FALLEN_INIT;
  }
  for (const u of joining) {
    if (enc.order.includes(u.id)) continue;
    enter(ctx, enc, u);
    // The band was told as one (alert); a hero coming in with it is told on their own.
    if (!starting && u.side === "hero") ctx.events.push({ t: "fight_join", id: u.id, why: { kind: "band", group: fresh[0] }, seats: seatsOf(enc) });
  }
  for (const ev of bringing) ev.seats = seatsOf(enc);
  pullIn(ctx);
}

/** The groups, not yet alerted, with someone who can see `unit` from close by (standing on `at`, where it stands if not said). */
export function noticedBy(state: ZoneState, unit: Unit, at: HexPos = unit.pos): string[] {
  const out = new Set<string>();
  // Nobody notices the Unseen creeping past.
  if (unseen(unit)) return [];
  const there = sameHex(at, unit.pos) ? unit : { ...unit, pos: at };
  for (const e of standing(state, "enemy")) {
    if (!e.group || state.groups[e.group]?.alerted) continue;
    if (gap(e, there) <= ALERT_RANGE && sees(state.map, ...meet(e, there))) out.add(e.group);
  }
  return [...out];
}

/**
 * Every hex where `unit` would be noticed by a band that has not noticed anyone yet (noticedBy): what a wary walk
 * (ZoneAction move `wary`) goes round. Keys as posKey. Only the hexes near enough an enemy to be seen from are looked at.
 */
export function watchedHexes(state: ZoneState, unit: Unit): Set<string> {
  const out = new Set<string>();
  if (unseen(unit)) return out;
  const near = new Map<string, HexPos>();
  for (const e of standing(state, "enemy")) {
    if (!e.group || state.groups[e.group]?.alerted) continue;
    // Big ones reach further than their middle hex: a hex or two of slack, and gap says the rest.
    for (const t of state.map.tiles) if (hexDistance(e.pos, t) <= ALERT_RANGE + 2) near.set(posKey(t), t);
  }
  for (const [key, pos] of near) if (noticedBy(state, unit, pos).length > 0) out.add(key);
  return out;
}

/**
 * A hero gets away (Flee): out of the order and out of the turn, free to walk. The fight goes on for anyone
 * still in it; once no hero is, it is over (settle). Their initiative is kept for if they come back, and they
 * have had this round's turn.
 */
export function flee(ctx: Ctx, unit: Unit): void {
  const enc = ctx.state.encounter!;
  const at = enc.order.indexOf(unit.id);
  enc.order.splice(at, 1);
  delete enc.budgets[unit.id];
  if (enc.banked) delete enc.banked[unit.id];
  const acting = enc.acting.includes(unit.id);
  enc.acting = enc.acting.filter((id) => id !== unit.id);
  enc.done = enc.done.filter((id) => id !== unit.id);
  // The turn was theirs alone: the next goes to whoever came after them.
  if (acting && enc.acting.length === 0) enc.resume = enc.order[at] ?? null;
  enc.fled = [...(enc.fled ?? []), unit.id];
  enc.waits = [...(enc.waits ?? []), unit.id];
  // Out of the fight: what it left on them does not come with them (bar their luck).
  quietly(ctx, () => leaveFight(unit));
  endTurn(ctx, unit);
  ctx.events.push({ t: "fled", id: unit.id });
}
