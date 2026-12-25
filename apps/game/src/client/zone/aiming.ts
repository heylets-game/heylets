// Aiming: choosing a target or hex for an ability, a move or a throw. What the pointer is over, what a pick would reach
// and cover (the overlays), the card by the pointer (what a step costs), the hint for a pick made in several clicks, the
// line of a shot, and what a shove would do. The outlines of how things stand are read from the picture; what a pick may
// do, from the state and what is picked (the view holds the picking).
//
// To aim a new kind of ability, add its case to `aimOverlays` (and `aimHintFor` / `aimedArc` if it needs a hint or a line).

import { hexDistance, posKey, type HexPos } from "@heylets/core";
import { ABILITIES, ALERT_RANGE, AURAS, CONDITION_INFO, ENEMY_ABILITIES, effectOf, CONSTELLATION, type Effect, checkStrike, strikeAim, strikeHexes, unitStrike, FLEE_RANGE, pathIn, SURFACE_INFO, THROWABLES, abilityArea, besideSpot, heroLeapLanding, carrySpot, shantyOf, courseFor, shantyRadius, checkAbility, checkCommon, checkThrow, isBlink, blinkRange, apForMove, moveLeft, crateAt, jumpRange, sameHex, lineThrough, sees, tacticOf, throwReach, tileAt, unitAt, covers, gapTo, nearOf, span, big, noWayThere, fetterBars, lootIn, slipsAway, strikesAsLeaving, shiftInto, shoveStep, strikes, inArmsReach, unitsAt, type LootSpot, zoneBlast, zoneReach, type CommonAction, type Throwable, type Budget, type Tactic, type Unit, type Shown, type ZoneState, type ZoneView as ZoneViewState, type Lean, type WorldMap, FIELD_KINDS, auraReachOf, helpOf, shoveOf } from "@heylets/world";
import * as THREE from "three";
import { SpellFx } from "../render/SpellFx";
import { DREAD } from "../render/fx/enemyFields";
import { TacticsLayer, type Overlay } from "../render/TacticsLayer";
import { lookFor } from "../render/moves/looks";
import { standing } from "./ahead";
import { useZoneDev } from "./zoneDev";
import { sandboxFoe } from "./SandboxEnemy";
import { PHASE_COLOR } from "./playHelpers";
import { asState } from "./viewShared";

/** What is waiting for a click on the map. */
/** `first`: for an ability aimed in two clicks (a blink: Smuggler's Route, Tactical Retreat), who was clicked first. */
/**
 * `placed`: for an ability whose hexes are laid one at a time (a `placed` shape: Stone Wall), those laid so far, and
 * `leans`: where in each the pointer was as it was laid (a clump turns with it: Meteor Shower), and `targets`: for foes
 * picked one at a time (Star Cluster, a sea monster's Lash), which foe on each, as two can share a hex.
 */
/** Who a click on a hex is meant for (unitFor): an enemy, a friend, anyone else standing (`either`), or anyone at all. */
export type Want = "foe" | "friend" | "either" | "any";
export type Pick = { kind: "ability"; id: string; first?: string; placed?: HexPos[]; leans?: (Lean | null)[]; targets?: string[] } | { kind: "common"; what: CommonAction } | { kind: "item"; item: Throwable };
/** What a pick of hexes laid one at a time goes off with: the hexes, where in each, and for foes picked, which foe on each. */
export const laidAim = (pick: { placed?: HexPos[]; leans?: (Lean | null)[]; targets?: string[] }) => ({ hexes: pick.placed, leans: pick.leans, ...(pick.targets?.length === pick.placed?.length ? { targets: pick.targets } : {}) });

/** How often an ability can be used, for the cost line of its tooltip: a cooldown ticks off as each of your turns ends, the turn it was used in too. */
export function cooldownText(turns: number): string {
  return turns > 0 ? `cooldown ${turns}` : "";
}

/** Where an ability reaches, in a few words, for the cost line of its tooltip: "range 4", "melee", "cone 3". */
export function reachLabel(tactic: ReturnType<typeof tacticOf>): string {
  const is = (kind: Effect["kind"]) => !!effectOf(tactic, kind);
  const taunt = effectOf(tactic, "taunt"), blink = effectOf(tactic, "blink"), soothe = effectOf(tactic, "soothe"), rally = effectOf(tactic, "rally");
  const weather = effectOf(tactic, "weather")?.weather;
  if (is("starStrike")) return `range ${tactic.range}, then allies chained ${CONSTELLATION.link}`;
  if (is("newMoon")) return "lit enemies";
  if (taunt) return `enemies, radius ${taunt.range}`;
  if (is("northStar")) return `ally, range ${tactic.range}`;
  if (is("chart") || is("callAlly")) return `range ${tactic.range}`;
  if (blink) return tactic.shape === "self" ? `range ${blink.range}` : `melee, then range ${blink.range}`;
  if (tactic.shape === "unit") return `ally or enemy, range ${tactic.range}`;
  if (soothe) return `allies, radius ${soothe.range}`;
  if (rally) return `allies, radius ${rally.range}`;
  if (tactic.shape === "self") return "self";
  if (tactic.shape === "burst") return `radius ${tactic.radius}`;
  const wide = (tactic.width ?? 1) > 1 ? `, ${tactic.width} wide` : "";
  if (tactic.reach === "melee") return tactic.shape === "adjacent" ? "melee, all round" : tactic.shape === "arc" ? "melee, arc" : tactic.shape === "line" ? `melee, ${tactic.length} deep${wide}` : tactic.range > 1 ? `melee, reach ${tactic.range}` : "melee";
  const base = tactic.shape === "line" ? `line ${tactic.length}${wide}` : tactic.shape === "cone" ? `cone ${tactic.length}` : `range ${tactic.range}`;
  const extra = tactic.shape === "placed" ? (tactic.clumps ? `, ${tactic.places} areas of ${tactic.clumps} hexes` : tactic.picks === "foes" ? `, up to ${tactic.places} enemies` : `, ${tactic.places} hexes`) : weather === "rain" ? ", 3 hexes" : tactic.cluster ? `, ${tactic.cluster} hexes` : tactic.shape === "blast" ? (tactic.radius ? `, blast ${tactic.radius}` : ", 1 hex") : "";
  return base + extra;
}

/** What the aiming reads of the view: the state, whose turn it is played, who is looking at loot, and the ability as they have it. */
export interface AimView {
  state: ZoneViewState | null;
  z: ZoneState | null;
  act: Unit | undefined;
  selfId: string;
}

/** The readings of the state a pick and a click share: who and what is on a hex, and which hexes a hand or a range reaches. */
export function makeAimer({ state, z, act, selfId }: AimView) {
/** Who is on this hex: whoever stands on it or, with nobody standing there, a dead enemy lying on it. */
const unitOn = (pos: HexPos | null) => (pos && z ? (unitAt(z, pos) ?? z.units.find((u) => covers(u, pos))) : undefined);
/** A crate still whole on this hex. */
const crateOn = (pos: HexPos | null) => (pos && state ? crateAt(state, pos) : undefined);
/** The hexes something of this range reaches from where you stand. */
const within = (range: number, sight: boolean) => (state && act ? state.map.tiles.filter((t) => hexDistance(t, act.pos) <= range && hexDistance(t, act.pos) > 0 && (!sight || sees(state.map, act.pos, t))) : []);
/**
 * The hexes a hand reaches: beside you (and your own, for a friend who shares it: an enemy never does), where no cliff
 * is between; and, for a blow that reaches further (`reach`: Long Reach), the hexes that far in sight, no cliff between.
 */
const inArm = (reach = 1) => {
  if (!state || !act) return [];
  const near = state.map.tiles.filter((t) => inArmsReach(state.map, act.pos, t, reach) && (hexDistance(t, act.pos) > 0 || state.units.some((u) => u.id !== act.id && !u.down && sameHex(u.pos, t))));
  // Anyone big within reach is in it whole: all of its hexes are lit, not only the one beside you.
  const more = state.units.filter((u) => !u.down && span(u).length > 1 && near.some((t) => covers(u, t))).flatMap((u) => span(u));
  return [...near, ...more.filter((p) => !near.some((t) => sameHex(t, p)))];
};
/**
 * Whoever a click on a hex is meant for, when more than one may be standing there. Aimed at an enemy (`foe`: one
 * still standing), a friend, or (`either`) anyone else still standing: only one of that sort, the figure clicked (`clicked`) if it is one, else one standing
 * first; none, if nobody there is, so a body lying under an enemy, or an ally, is never taken for the one aimed at.
 * Not aimed at anyone (`any`): the figure clicked, else whoever is there, standing first.
 */
const unitFor = (pos: HexPos, want: Want, clicked?: string): Unit | undefined => {
  if (!z || !act) return undefined;
  const there = unitsAt(z, pos).filter((u) => !u.lost);
  const suits = (u: Unit) => want === "any" || (want === "either" ? u.id !== act.id && !u.down : want === "foe" ? u.side !== act.side && !u.down : u.side === act.side);
  const by = clicked ? there.find((u) => u.id === clicked && suits(u)) : undefined;
  if (by) return by;
  const found = there.find((u) => !u.down && suits(u)) ?? there.find(suits);
  return found ?? (want === "any" ? unitOn(pos) : undefined);
};
/** An ally an ability that carries someone along (a `blink` effect's `carry`) could take: beside you, or on your own hex. */
const carriable = (u: Unit) => !!act && u.side === act.side && u.id !== act.id && !u.lost && hexDistance(u.pos, act.pos) <= 1;
/** Whether an ability is aimed at a friend (to help them, or to take them along) or at an enemy. */
const aimsAt = (tactic: Tactic): Want => (tactic.shape === "unit" ? "either" : tactic.shape === "ally" || effectOf(tactic, "blink")?.carry ? "friend" : "foe");
/** The hexes of whoever a click at `pos` would aim at (unitFor): all of one that stands on more than one, else just `pos`. */
const bodyOn = (pos: HexPos, want: Want): HexPos[] => {
  const u = unitFor(pos, want);
  return u ? span(u) : [pos];
};
/** What there is to search on a hex (a body, an open chest, the spoils), if anything. */
// Two can fall on one hex: the one still to search comes first, so each is searched in turn and the ring goes when all are empty.
const lootOn = (pos: HexPos | null): LootSpot | undefined => {
  const here = pos && state ? (state.loot ?? []).filter((s) => sameHex(s.pos, pos)) : [];
  return here.find((s) => (lootIn(s, selfId)?.length ?? 1) > 0) ?? here[0];
};
  return { unitOn, crateOn, within, inArm, unitFor, carriable, aimsAt, bodyOn, lootOn };
}
export type Aimer = ReturnType<typeof makeAimer>;

// ---------- how things stand ----------
//
// The outlines that only say how things stand are drawn from the picture (docs/shown-state.md), and are not handed the
// state: a band's sight does not go before its fight is seen to start. What the player may do is aimOverlays', below.

/** What those outlines need beyond the picture. */
export interface ShownAround {
  /** The ground laid. What stands on it that can change (`pois`) is the picture's. */
  map: Omit<WorldMap, "pois">;
  /** The hero being played: who they are and whose side, which never play out. */
  hero: { id: string; side: Unit["side"] };
}

/** Where walking would draw the hero into something: each quiet band's sight, and the reach of a fight they are out of. */
export function noticeOverlays(shown: Shown, around: ShownAround): Overlay[] {
  const { hero } = around;
  const map: WorldMap = { ...around.map, pois: shown.pois };
  const out: Overlay[] = [];
  // Where each band that has noticed nobody can see: a thin red outline, its dashes crawling round, so the way past
  // it can be told. Walk into it in plain sight and the band turns on you.
  for (const group of Object.keys(shown.groups)) {
    if (shown.groups[group].alerted) continue;
    const members = shown.units.filter((u) => u.group === group && !u.down);
    if (members.length === 0) continue;
    const seen = map.tiles.filter((t) => members.some((m) => gapTo(m, t) <= ALERT_RANGE && sees(map, nearOf(m, t), t)));
    out.push({ hexes: seen, color: "#ff3b3b", line: 0.7, march: true });
  }
  // A fight under way that the hero being played is out of: how near it they can come before it draws them in, in the
  // same red as a band's sight. Within ALERT_RANGE of anyone standing in it; for one who fled it, only an enemy in it
  // within FLEE_RANGE brings them back (fighting.ts drawnIn).
  const fight = shown.encounter;
  if (fight && !fight.order.includes(hero.id) && !shown.units.some((u) => u.id === hero.id && u.down)) {
    const fled = !!fight.fled?.includes(hero.id);
    const fighters = shown.units.filter((u) => fight.order.includes(u.id) && !u.down && (!fled || u.side !== hero.side));
    const range = fled ? FLEE_RANGE : ALERT_RANGE;
    const near = map.tiles.filter((t) => fighters.some((f) => gapTo(f, t) <= range));
    if (near.length > 0) out.push({ hexes: near, color: "#ff3b3b", line: 0.7, march: true });
  }
  return out;
}

/**
 * How far each aura reaches (a shanty, a Paladin's Beacon or Healing Aura, a field, a Terror Aura): a dashed outline of
 * its colour round its bearer (what is being aimed is drawn solid), and nothing over the ground inside, so allies can
 * see where to stand to have it and where they would lose it.
 */
export function auraOverlays(shown: Shown, around: ShownAround): Overlay[] {
  const map: WorldMap = { ...around.map, pois: shown.pois };
  const fighting = !!shown.encounter?.order.includes(around.hero.id);
  const out: Overlay[] = [];
  for (const u of shown.units) {
    if (u.down) continue;
    const song = shantyOf(u);
    if (song) out.push({ hexes: zoneBlast(map, u.pos, shantyRadius(song)), color: CONDITION_INFO[song.kind].color, line: 0.6, dashed: true });
    for (const kind of ["beacon", "healing_aura"] as const) if (u.conditions.some((c) => c.kind === kind)) out.push({ hexes: zoneBlast(map, u.pos, AURAS.range + auraReachOf(u)), color: CONDITION_INFO[kind].color, line: 0.6, dashed: true });
    // A field (a Slowing Field, a Blizzard Aura): as far as it reaches from any of its bearer's hexes.
    for (const kind of FIELD_KINDS) {
      const field = u.conditions.find((c) => c.kind === kind)?.amount;
      if (field) out.push({ hexes: map.tiles.filter((t) => gapTo(u, t) <= field), color: CONDITION_INFO[kind].color, line: 0.6, dashed: true });
    }
    // A Terror Aura (an enemy's passive `aura`), in a fight: as far as it reaches.
    for (const ability of fighting && u.side === "enemy" ? u.abilities : []) {
      const aura = ENEMY_ABILITIES[ability]?.aura;
      if (aura) out.push({ hexes: map.tiles.filter((t) => gapTo(u, t) <= aura.radius), color: DREAD.color, line: 0.6, dashed: true });
    }
  }
  return out;
}

/** What there is still to search (for you): a gold ring round each, once no fight is on. */
export function lootOverlays(shown: Shown, heroId: string, selfId: string): Overlay[] {
  if (shown.encounter?.order.includes(heroId)) return [];
  const left = shown.loot.filter((s) => (lootIn(s, selfId)?.length ?? 1) > 0);
  return left.length > 0 ? [{ hexes: left.map((s) => s.pos), color: "#ffd23f", fill: 0.06, line: 0.75, dashed: true }] : [];
}

// ---------- what a pick reaches and covers ----------

/** What the overlays are worked out from. */
export interface OverlayInputs {
  state: ZoneViewState | null;
  z: ZoneState | null;
  act: Unit | undefined;
  pick: Pick | null;
  hover: HexPos | null;
  dev: ReturnType<typeof useZoneDev>;
  foe: ReturnType<typeof sandboxFoe>;
  courseOnly: HexPos[];
  /** What is drawn (docs/shown-state.md), for the outlines of how things stand. */
  shown: Shown;
  mover: Unit | undefined;
  reach: ReturnType<typeof zoneReach>;
  picking: boolean;
  selfId: string;
  tacticNow(ability: string): Tactic;
  leanIn(at: HexPos | undefined): Lean | undefined;
  aimer: Aimer;
}

/** What a pick reaches and would cover, as the overlays the map is drawn with (TacticsLayer). */
export function aimOverlays(a: OverlayInputs): Overlay[] {
  const { state, shown, z, act, pick, hover, dev, foe, courseOnly, mover, reach, picking, selfId, tacticNow, leanIn, aimer } = a;
  const { unitFor, within, inArm, bodyOn, carriable, aimsAt, crateOn } = aimer;
  const out: Overlay[] = [];
  if (!state || !z || !act) return out;
  const around: ShownAround = { map: state.map, hero: act };
  out.push(...noticeOverlays(shown, around));
  if (dev.tool?.tool === "paint" && hover) out.push({ hexes: dev.tool.wide ? zoneBlast(state.map, hover, 1) : [hover], color: dev.tool.surface ? SURFACE_INFO[dev.tool.surface].color : "#ffffff", fill: 0.35, line: 0.9 });
  if (dev.tool?.tool === "spawn" && hover) out.push({ hexes: [hover], color: "#ff3b3b", fill: 0.35, line: 0.9 });
  // Walking one bigger than a hex: all the ground it would stand on there, light if it can, red if it cannot.
  if (mover && hover && big(mover) && !picking && reach.size > 0 && !mover.down && !state.units.some((u) => u.id !== mover.id && u.side !== mover.side && !u.down && covers(u, hover))) {
    out.push({ hexes: span(mover, hover), color: reach.get(posKey(hover))?.stop ? "#eaf6ff" : "#ff4d4d", fill: 0.18, line: 0.8 });
  }
  // The enemy the sandbox has the dev playing: ringed.
  const picked = foe;
  if (picked) out.push({ hexes: span(picked), color: "#ffd84a", line: 1, march: true });
  // The sandbox's enemy ability, armed: where it would land from here, orange if it can be used so, grey if not.
  const aiming = dev.tool?.tool === "strike" && picked ? unitStrike(z, picked, dev.tool.ability) : undefined;
  if (aiming && picked && hover) {
    const target = unitsAt(z, hover).find((u) => u.side !== picked.side && !u.down && !u.lost);
    const ok = !checkStrike(z, picked, aiming, { target, at: hover }, dev.anywhere);
    // At one of the other side: all of them, however many hexes they stand on.
    const hexes = strikeAim(aiming) === "unit" ? (target ? span(target) : []) : strikeHexes(z, picked, aiming, hover);
    out.push({ hexes, color: ok ? "#ff8a2a" : "#9a9a9a", fill: 0.3, line: 0.9 });
  }
  out.push(...auraOverlays(shown, around));
  if (!pick && courseOnly.length > 0) out.push({ hexes: courseOnly, color: "#ff4d4d", fill: 0.12, line: 0.7, dashed: true });
  if (!pick) out.push(...lootOverlays(shown, act.id, selfId));
  // One big enough to stand on more than one hex (a Guardian), under the pointer: outlined whole, so it is plain that
  // any of its hexes is it.
  const hovered = hover ? unitFor(hover, "any") : undefined;
  if (!pick && hovered && !hovered.down && span(hovered).length > 1) out.push({ hexes: span(hovered), color: hovered.side === act.side ? "#7dff9a" : "#ff6b6b", line: 0.9 });
  if (!pick) return out;
  if (pick.kind === "ability" && effectOf(tacticNow(pick.id), "push")?.aimed) {
    // A push the user aims (Dashed Upon the Rocks): first the enemy, then the way to throw them, the hexes it would
    // take them lit brightest for the least they go (a save made) and dimmer for the further ones.
    const tactic = tacticNow(pick.id);
    const first = pick.first ? state.units.find((u) => u.id === pick.first) : undefined;
    if (!first) {
      out.push({ hexes: within(tactic.range, true), color: "#ffd23f", fill: 0.1, line: 0.8 });
      const foe = hover ? unitFor(hover, "foe") : undefined;
      if (foe && !checkAbility(z, act, pick.id, { target: foe.id })) out.push({ hexes: span(foe), color: "#ff6b6b", fill: 0.3, line: 0.9 });
      return out;
    }
    out.push({ hexes: span(first), color: "#ff6b6b", fill: 0.35, line: 0.9 });
    if (hover && !sameHex(hover, first.pos)) {
      const push = effectOf(tactic, "push")!;
      const most = Math.max(push.hexes, push.critFail ?? 0, push.onSave ?? 0);
      // The line they would travel: straight from them through the pointer, any way round (lineThrough), as a line ability's is laid.
      for (const [k, h] of lineThrough(first.pos, hover, most).entries()) out.push({ hexes: [h], color: "#ff9a4a", fill: 0.29 - 0.09 * k, line: 0.8 });
    }
    return out;
  }
  if (pick.kind === "ability" && effectOf(tacticNow(pick.id), "blink")) {
    // A blink: first who (an ally to take along, or the enemy to strike), then where to.
    const tactic = tacticNow(pick.id);
    const self = tactic.shape === "self";
    // Whether an ally beside can be taken along (Smuggler's Route), or it is the user's alone (Momentum).
    const carries = !!effectOf(tactic, "blink")!.carry;
    const first = pick.first ? state.units.find((u) => u.id === pick.first) : undefined;
    if (!self && !first) {
      out.push({ hexes: inArm(), color: "#ffd23f", fill: 0.1, line: 0.8 });
      if (hover && unitFor(hover, "foe")) out.push({ hexes: bodyOn(hover, "foe"), color: "#ff6b6b", fill: 0.3, line: 0.9 });
      return out;
    }
    const aim = (at: HexPos) => ({ at, ...(first ? { target: first.id } : {}) });
    out.push({ hexes: within(effectOf(tactic, "blink")!.range, false).filter((t) => !checkAbility(z, act, pick.id, aim(t))), color: "#a78bfa", fill: 0.14, line: 0.8 });
    if (self && carries && !first) out.push({ hexes: state.units.filter(carriable).map((u) => u.pos), color: "#7dff9a", fill: 0.22, line: 0.9 });
    if (first) out.push({ hexes: span(first), color: self ? "#7dff9a" : "#ff6b6b", fill: 0.35, line: 0.9 });
    // A click on an ally who could come along picks them, and is not where to go.
    if (self && carries && hover && state.units.some((u) => carriable(u) && sameHex(u.pos, hover))) out.push({ hexes: [hover], color: "#7dff9a", fill: 0.4, line: 0.9 });
    else if (hover && !checkAbility(z, act, pick.id, aim(hover))) {
      out.push({ hexes: [hover], color: "#a78bfa", fill: 0.4, line: 0.9 });
      const spot = self && first ? carrySpot(z, act, first, hover) : null;
      if (spot) out.push({ hexes: [spot], color: "#7dff9a", fill: 0.3, line: 0.9 });
    }
  } else if (pick.kind === "ability" && tacticNow(pick.id).shape === "placed") {
    // Hexes laid one at a time: where the next could go, those laid so far, and the one under the pointer, which a
    // click lays (or, on one laid, takes back).
    const placed = pick.placed ?? [];
    // Foes picked one at a time: what a click on a hex would pick there is a foe not picked yet, if there is one.
    const foes = tacticNow(pick.id).picks === "foes";
    const targets = foes ? placed.map((_, i) => pick.targets?.[i] ?? "") : undefined;
    const next = (t: HexPos) => !checkAbility(z, act, pick.id, { hexes: [...placed, t], ...(targets ? { targets: [...targets, ""] } : {}) });
    // Clumps laid (Meteor Shower): each laid hex shown as the clump it is the middle of, turned as the pointer was in it;
    // the one under the pointer turns with it now, as a clump aimed alone does.
    const grown = (hexes: HexPos[], leans: (Lean | null)[]) => (tacticNow(pick.id).clumps ? abilityArea(z, act, pick.id, undefined, undefined, undefined, hexes, leans) : hexes);
    // Its range, as any ranged ability shows it; hexes laid, only where the next could go. (Foes picked one at a time
    // light up under the pointer when a click there would pick one.)
    const inRange = within(tacticNow(pick.id).range, true);
    out.push({ hexes: foes ? inRange : inRange.filter(next), color: "#ffd23f", fill: 0.1, line: 0.8 });
    if (placed.length > 0) out.push({ hexes: grown(placed, pick.leans ?? []), color: "#c9b48a", fill: 0.45, line: 0.95 });
    // (Where two share a hex and one is picked, a click there asks which: it lays one or takes one back.)
    const laidAt = !hover ? -1 : foes ? (next(hover) ? -1 : placed.findIndex((p) => sameHex(p, hover))) : placed.findIndex((p) => sameHex(p, hover));
    if (hover && laidAt >= 0) out.push({ hexes: grown([hover], [pick.leans?.[laidAt] ?? null]), color: "#ff6b6b", fill: 0.2, line: 0.9, dashed: true });
    else if (hover && next(hover)) out.push({ hexes: grown([hover], [leanIn(hover) ?? null]), color: "#c9b48a", fill: 0.3, line: 0.9 });
  } else if (pick.kind === "ability" && effectOf(tacticNow(pick.id), "callAlly")) {
    // A creature called: any open hex in reach and in sight.
    out.push({ hexes: within(tacticNow(pick.id).range, true).filter((t) => !checkAbility(z, act, pick.id, { at: t })), color: "#4fb286", fill: 0.14, line: 0.8 });
    if (hover && !checkAbility(z, act, pick.id, { at: hover })) out.push({ hexes: [hover], color: "#4fb286", fill: 0.4, line: 0.9 });
  } else if (pick.kind === "ability") {
    const tactic = tacticNow(pick.id);
    const melee = tactic.reach === "melee";
    // A course is charted by the stars: any hex in range, seen or not.
    // A blow by hand reaches whoever is in arm's length (no cliff between); a shot or a spell, as far as its range.
    // A leap at someone (Lead the Charge) reaches whoever it can see within its range.
    if (tactic.shape !== "line" && tactic.shape !== "cone") out.push({ hexes: melee && !tactic.leap ? inArm(tactic.range) : within(tactic.range, !effectOf(tactic, "chart")), color: "#ffd23f", fill: 0.1, line: 0.8 });
    // Round an ally (North Star): the ally under the pointer, or yourself.
    const ally = effectOf(tactic, "northStar") && hover ? unitFor(hover, "friend")?.id : undefined;
    const area = abilityArea(z, act, pick.id, hover ?? undefined, ally, leanIn(hover ?? undefined));
    if (area.length > 0) out.push({ hexes: area, color: "#ff6b6b", fill: 0.3, line: 0.9 });
    // The hex under the pointer lights only when a click there would aim at someone (or a crate) it can be used on,
    // found as the click finds them (unitFor): never for a body, or for a friend under a blow.
    else if (tactic.shape === "unit") {
      // Bait and Switch: whoever is under the pointer, green for a friend and red for a foe, and where you would end up.
      const who = hover ? unitFor(hover, "either") : undefined;
      if (who && !checkAbility(z, act, pick.id, { target: who.id })) {
        const friend = who.side === act.side;
        out.push({ hexes: span(who), color: friend ? "#7dff9a" : "#ff6b6b", fill: 0.3, line: 0.9 });
        const to = friend ? who.pos : besideSpot(z, act, who);
        if (to) out.push({ hexes: [to], color: "#a78bfa", fill: 0.4, line: 0.9 });
      }
    } else if (tactic.leap) {
      // A leap: the foe under the pointer, where you would land beside them, and (a `rouse`) the allies round where you set off.
      const foe = hover ? unitFor(hover, "foe") : undefined;
      if (foe && !checkAbility(z, act, pick.id, { target: foe.id })) {
        out.push({ hexes: span(foe), color: "#ff6b6b", fill: 0.3, line: 0.9 });
        const to = heroLeapLanding(z, act, tactic.range, foe);
        if (to) out.push({ hexes: [to], color: "#a78bfa", fill: 0.4, line: 0.9 });
        const rouse = effectOf(tactic, "rouse");
        if (rouse) out.push({ hexes: state.units.filter((u) => (u.id === act.id ? !!rouse.healsUser : true) && u.side === act.side && !u.down && hexDistance(u.pos, act.pos) <= rouse.range).flatMap((u) => span(u)), color: "#7dff9a", fill: 0.25, line: 0.8 });
      }
    } else if (hover && (unitFor(hover, aimsAt(tactic)) || (crateOn(hover) && (tactic.shape === "single" || tactic.shape === "chain")))) out.push({ hexes: bodyOn(hover, aimsAt(tactic)), color: tactic.shape === "ally" ? "#7dff9a" : "#ff6b6b", fill: 0.3, line: 0.9 });
  } else if (pick.kind === "item") {
    const def = THROWABLES[pick.item];
    const tint = def.surface ? SURFACE_INFO[def.surface.kind].color : "#7dff9a";
    out.push({ hexes: within(throwReach(act), true), color: "#ffd23f", fill: 0.1, line: 0.8 });
    // Your own hex: a potion clicked there is drunk, and a torch lit to hold, not thrown.
    const self = def.drink || (def.light && !act.torch);
    if (self) out.push({ hexes: [act.pos], color: def.light ? "#ffb070" : "#7dff9a", fill: 0.3, line: 0.9 });
    if (hover && !(self && hover.q === act.pos.q && hover.r === act.pos.r)) {
      const area = zoneBlast(state.map, hover, def.radius);
      out.push({ hexes: area, color: tint, fill: 0.22, line: 0.9 });
      // Where it lands gets the most of it.
      if (def.heal && !def.healPct) out.push({ hexes: [hover], color: tint, fill: 0.4 });
    }
  } else if (pick.what === "jump") {
    // Where a leap can land: up a ledge two levels high at most, with room to stand. Down more than two is a fall (marked in red).
    // In Phase Treads, where only a blink gets to is marked in violet: it costs more.
    const lands = within(Math.max(jumpRange(act), blinkRange(act)), true).filter((t) => !checkCommon(z, act, "jump", { at: t }, null));
    const blinks = lands.filter((t) => isBlink(z, act, t));
    const leaps = lands.filter((t) => !blinks.includes(t));
    const drop = (t: HexPos) => (tileAt(state.map, act.pos)?.elev ?? 0) - (tileAt(state.map, t)?.elev ?? 0);
    out.push({ hexes: leaps.filter((t) => drop(t) <= 2), color: "#8fd3ff", fill: 0.14, line: 0.8 });
    out.push({ hexes: leaps.filter((t) => drop(t) > 2), color: "#ff6b6b", fill: 0.14, line: 0.8 });
    if (blinks.length > 0) out.push({ hexes: blinks, color: PHASE_COLOR, fill: 0.2, line: 0.9 });
    if (hover) out.push({ hexes: [hover], color: blinks.some((t) => t.q === hover.q && t.r === hover.r) ? PHASE_COLOR : "#8fd3ff", fill: 0.35, line: 0.9 });
  } else {
    // A hand up reaches further with a buoy to throw (helpOf: the Lifebuoy), a shove with a Gale (shoveOf).
    const arm = inArm(pick.what === "help" ? helpOf(act).range : pick.what === "shove" ? shoveOf(act).range : 1);
    out.push({ hexes: arm, color: pick.what === "help" ? "#7dff9a" : "#ffd23f", fill: 0.12, line: 0.8 });
    // Whoever a shove (or a hand up) would go to, under the pointer and in reach: all of them.
    const to = hover ? unitFor(hover, pick.what === "help" ? "friend" : "foe") : undefined;
    if (to && to.id !== act.id && arm.some((t) => covers(to, t))) out.push({ hexes: span(to), color: pick.what === "help" ? "#7dff9a" : "#ff6b6b", fill: 0.3, line: 0.9 });
  }
  return out;
}

/** What the card by the pointer says of a walk there (what it costs, who would strike as the hero goes), or null when it has nothing to say. */
export function moveTipFor(a: {
  state: ZoneViewState | null;
  enc: unknown;
  mover: Unit | undefined;
  moverBudget: Budget | undefined;
  moverTurn: boolean;
  picking: boolean;
  hover: HexPos | null;
  reach: ReturnType<typeof zoneReach>;
  far: ReturnType<typeof zoneReach> | null;
}) {
  const { state, enc, mover, moverBudget, moverTurn, picking, hover, reach, far } = a;
  if (!state || !enc || !mover || !moverBudget || !moverTurn || picking || !hover) return null;
  const near = reach.get(posKey(hover));
  const got = near ?? far?.get(posKey(hover));
  // An enemy's own hex is nowhere to walk to (a click on it walks up beside it): no walk is priced over it, and it is not called "no way" either.
  if (!got) return state.units.some((u) => u.side !== mover.side && !u.down && covers(u, hover)) ? null : { none: true as const, why: noWayThere(asState(state), mover, hover), chained: fetterBars(mover, mover.pos, hover) };
  if (got.cost === 0) return null;
  const from = near ? reach : far!;
  const path = pathIn(from, hover) ?? [];
  // Enemies whose reach the way out of here leaves, and who would strike as the hero goes (by the server's own rule).
  const drawn = new Set<string>();
  let at = mover.pos;
  if (!slipsAway(mover, moverBudget)) {
    for (const step of path) {
      for (const u of state.units) {
        if (strikesAsLeaving(asState(state), u, mover, at, step)) drawn.add(u.id);
      }
      at = step;
    }
  }
  const ground = [...new Set(path.map((p) => state.surfaces[posKey(p)]?.kind).filter((k): k is "poison" | "fire" | "ice" => k === "poison" || k === "fire" || k === "ice"))];
  // A course charted: what of the way its movement pays for (steps toward the mark), and what it has left.
  const courseLeft = courseFor(asState(state), mover, moverBudget)?.left ?? 0;
  const courseUsed = got.courseLeft !== undefined ? courseLeft - got.courseLeft : 0;
  const left = moveLeft(moverBudget);
  // What AP the way would buy: none while movement already bought covers it.
  const ap = got.cost <= left ? apForMove(moverBudget, got.cost) : null;
  return {
    none: false as const,
    cost: got.cost,
    left,
    ap,
    apLeft: ap === null ? 0 : moverBudget.ap - ap,
    courseLeft,
    courseUsed,
    // Out of reach, or somebody is standing there.
    beyond: !near,
    taken: !got.stop,
    drawn: drawn.size,
    ground,
    steps: near ? [] : path.map((pos) => ({ pos, ok: (from.get(posKey(pos))?.cost ?? Infinity) <= left })),
  };
}
export type MoveTip = ReturnType<typeof moveTipFor>;

/** What to click next, for an ability aimed in several clicks (a blink, an aimed push, hexes laid one at a time). `finger`: in a touch screen's words. */
export function aimHintFor(pick: Pick | null, tacticNow: (ability: string) => Tactic, state: ZoneViewState | null, finger = false) {
  // By finger there are buttons for going with what is laid and for taking the last back (ZoneView's aim keys).
  const rest = (name: string) => (finger ? "" : `. Enter or ${name} again to go with these; right-click takes the last back`);
  if (pick?.kind === "ability" && tacticNow(pick.id).shape === "placed") {
    const left = (tacticNow(pick.id).places ?? 1) - (pick.placed?.length ?? 0);
    const name = ABILITIES[pick.id]?.name ?? "it";
    if (tacticNow(pick.id).clumps)
      return pick.placed?.length
        ? `Up to ${left} more area${left === 1 ? "" : "s"}${rest(name)}`
        : `Pick up to ${left} area${left === 1 ? "" : "s"}, one at a time`;
    if (tacticNow(pick.id).picks === "foes")
      return pick.placed?.length
        ? `Up to ${left} more ${left === 1 ? "enemy" : "enemies"}${rest(name)}`
        : `Pick up to ${left} ${left === 1 ? "enemy" : "enemies"}, one at a time`;
    return pick.placed?.length
      ? `${left} more hex${left === 1 ? "" : "es"}, each touching one laid${rest(name)}`
      : `Pick ${left} hex${left === 1 ? "" : "es"}, one at a time, each touching one laid`;
  }
  if (pick?.kind === "ability" && effectOf(tacticNow(pick.id), "push")?.aimed) return pick.first ? `Pick the way to throw them (${finger ? "tap" : "click"} them again to pick another)` : "Pick an enemy";
  if (pick?.kind !== "ability" || !effectOf(tacticNow(pick.id), "blink")) return null;
  const first = pick.first ? state?.units.find((u) => u.id === pick.first)?.name : undefined;
  if (tacticNow(pick.id).shape === "self") return first ? `Taking ${first} (${finger ? "tap" : "click"} yourself to go alone): pick where to go` : "Pick where to go alone, or an ally beside you to take along first";
  return first ? "Pick where to go after the blow, or yourself to stay" : "Pick an enemy beside you";
}

/** The line of a shot, a spell or a throw to where the pointer is (pale when it can be made, red when not), or null for none. */
export function aimedArc(a: {
  z: ZoneState | null;
  act: Unit | undefined;
  pick: Pick | null;
  hover: HexPos | null;
  mapNow: { current: ZoneViewState["map"] | null };
  point(pos: HexPos, lift?: number): THREE.Vector3;
  tacticNow(ability: string): Tactic;
  aimer: Aimer;
}) {
  const { z, act, pick, hover, mapNow, point, tacticNow, aimer } = a;
  const { unitOn, crateOn } = aimer;
  if (!z || !act || !pick || !hover || (hover.q === act.pos.q && hover.r === act.pos.r)) return null;
  mapNow.current = z.map;
  const there = unitOn(hover);
  const box = there ? undefined : crateOn(hover);
  const from = point(act.pos, 1.0);
  const to = point(hover, there ? 0.8 : box ? 0.45 : 0.05);
  const distance = from.distanceTo(to);
  if (pick.kind === "item") return { from, to, height: SpellFx.arcHeight("flask", distance), color: checkThrow(z, act, pick.item, hover) ? "#ff6b6b" : "#fff1c9" };
  if (pick.kind !== "ability") return null;
  const tactic = tacticNow(pick.id);
  // An aimed push, its enemy picked: an arrow from them toward the pointer, the way they would go.
  if (effectOf(tactic, "push")?.aimed && pick.first) {
    const first = z.units.find((u) => u.id === pick.first);
    if (!first || sameHex(first.pos, hover)) return null;
    const push = effectOf(tactic, "push")!;
    const most = Math.max(push.hexes, push.critFail ?? 0, push.onSave ?? 0);
    const end = lineThrough(first.pos, hover, most).pop();
    return end ? { from: point(first.pos, 0.35), to: point(end, 0.35), height: 0, color: "#ff9a4a", head: true } : null;
  }
  if (tactic.reach === "melee" || tactic.shape === "line" || tactic.shape === "cone" || tactic.shape === "self" || tactic.shape === "burst" || tactic.shape === "adjacent") return null;
  const wrong = checkAbility(z, act, pick.id, tactic.shape === "blast" ? { at: hover } : { target: there?.id ?? box?.id });
  // Aimed at open ground with something that needs a target: no line at all.
  if (tactic.shape !== "blast" && !there && !box) return null;
  return { from, to, height: SpellFx.arcHeight(lookFor(pick.id).move.flight === "flat" ? "arrow" : "bolt", distance) + (tactic.shape === "blast" ? 0.6 : 0), color: wrong ? "#ff6b6b" : "#fff1c9" };
}

/** What a shove would do to whoever is under the pointer, while Shove is picked and they are in arm's length: where they would go, or that they have nowhere to. */
export function shoveOutcome(state: ZoneViewState, act: Unit, pick: Pick | null, under: Unit | undefined) {
  const shoving = pick?.kind === "common" && pick.what === "shove" && under && under.side !== act.side && !under.down && (strikes(state.map, act.pos, under.pos) || inArmsReach(state.map, act.pos, under.pos, shoveOf(act).range));
  const shoveInto = shoving ? shiftInto(asState(state), under.pos, shoveStep(nearOf(act, under.pos), under.pos), under) : null;
  const shoveBlocked = shoving && !shoveInto;
  return { shoveInto, shoveBlocked };
}
