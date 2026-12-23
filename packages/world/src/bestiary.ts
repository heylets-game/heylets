// The bestiary: a page of the log book with every kind of enemy on it. A kind is a dark shape until its player has
// been in a fight with one; after that it is written up with what it is at tier 1 (or any tier asked for: the
// sparring ring will ask for the tier it is set at) and how many of it the player has faced and killed.
//
// Two halves, both pure:
//   - what a kind is, as words and numbers for a page (`bestiaryEntry`), made from the same tables a fight reads
//     (content.ts ENEMIES, zone/enemyabilities.ts), so a new enemy or a new kind of ability is written up with no
//     more work than adding it to those tables;
//   - what one step of a map adds to whose book (`bestiaryMarks`), for the map's room to write down.

import { EFFECT_INFO, EFFECT_TICK, ENEMIES, VENOM_PCT, VENOM_TURNS, isStacking, type Inflict } from "./content";
import { enemyTraits } from "./enemytraits";
import { leavesOn } from "./zone/abilityscale";
import { ENEMY_ABILITIES, type EnemyAbilityDef } from "./zone/enemyabilities";
import { effectOf } from "./zone/spec";
import { UNTIMED, ruleOf } from "./zone/conditions";
import { CONDITION_DRAINS } from "./zone/rules";
import { STAT_LABEL } from "./progression";
import type { Spread } from "./zone/geometry";
import { CONDITION_INFO } from "./zone/conditiontext";
import { abilityStrikes, enemyDefence, enemyHp, enemySave, retortDamage, unitTier, type EnemyStrike } from "./zone/enemystats";
import { WEATHER } from "./zone/kit";
import { hiddenEnemies } from "./zone/light";
import { rangeText } from "./zone/rules";
import { SURFACE_INFO } from "./zone/surfaces";
import { WEATHER_INFO } from "./zone/weather";
import type { Unit, ZoneEvent, ZoneState } from "./zone/types";

/** Every kind in the book, in the order of its pages: the enemy table's own. */
export const BESTIARY_KINDS: readonly string[] = Object.keys(ENEMIES);

/** Kinds every book has from the first day, met or not: the ring's own training dummy. */
export const BESTIARY_ALWAYS: readonly string[] = ["dummy"];

/** One player's record of one kind. */
export interface BestiaryRecord {
  kind: string;
  /** How many of it they have been in a fight with. */
  faced: number;
  /** How many of those went down while they were in the fight. */
  kills: number;
  /** The highest tier they have met one at. */
  topTier: number;
  /** When they first met one (epoch ms). */
  firstAt: number | null;
}

/** Whether a kind is written up in a book holding these records. */
export const bestiaryMet = (records: ReadonlyMap<string, BestiaryRecord>, kind: string): boolean => BESTIARY_ALWAYS.includes(kind) || (records.get(kind)?.faced ?? 0) > 0 || (records.get(kind)?.kills ?? 0) > 0;

/** How much of the book is filled in. */
export function bestiaryProgress(records: ReadonlyMap<string, BestiaryRecord>): { met: number; of: number; kills: number } {
  return {
    met: BESTIARY_KINDS.filter((kind) => bestiaryMet(records, kind)).length,
    of: BESTIARY_KINDS.length,
    kills: BESTIARY_KINDS.reduce((sum, kind) => sum + (records.get(kind)?.kills ?? 0), 0),
  };
}

// ---------- what a kind is ----------

/** One thing an enemy can do, or always has, as a line on its page. */
export interface BestiaryMove {
  id: string;
  name: string;
  /** What it does, in a sentence's worth of short phrases. */
  text: string;
  /** Not something it uses but something it has: no cost, no turn. */
  passive?: boolean;
}

export interface BestiaryEntry {
  kind: string;
  name: string;
  /** The tier these numbers are for. */
  tier: number;
  boss: boolean;
  hp: number;
  defence: number;
  /** Hexes of open ground 1 AP of movement buys it; 0 never moves. */
  move: number;
  init: number;
  save: number;
  moves: BestiaryMove[];
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const hexes = (n: number) => plural(n, "hex", "hexes");

/** "Bleeding", "Prone for 1 turn": what an ability leaves on whoever fails to save. */
function inflictText(inflict: Inflict): string {
  const name = EFFECT_INFO[inflict.effect].name;
  // Venom is told by what it takes: a share of the bearer's most HP a stack (content.ts VENOM_PCT).
  if (inflict.effect === "venom") return `a stack of ${name} (${VENOM_PCT}% of its most HP a turn, ${plural("turns" in inflict ? inflict.turns : VENOM_TURNS, "turn")})`;
  // A drain is told by what it takes off (zone/rules.ts CONDITION_DRAINS), the number as the ability is at the tier asked for.
  const drains = CONDITION_DRAINS[inflict.effect];
  if (drains && "turns" in inflict) return `a stack of ${name} (${inflict.amount ?? 1} ${STAT_LABEL[drains]}${drains === "vit" ? " and the max HP it gives" : ""}, ${plural(inflict.turns, "turn")}, each stack on its own)`;
  // One that takes a share of HP only while its maker can see the bearer (zone/conditions.ts `whileSeen`: Terrifying Visage).
  const rule = ruleOf(inflict.effect);
  if (rule.whileSeen && rule.ticksPct && "turns" in inflict) return `a stack of ${name} (${rule.ticksPct}% of its most HP a turn while it can see them, ${plural(inflict.turns, "turn")})`;
  // One that lasts the fight (zone/engine.ts UNTIMED: Deep Cuts) is told by that, not by turns it does not count.
  if ("turns" in inflict && UNTIMED.has(inflict.effect)) return `a stack of ${name}, kept until the fight ends`;
  if ("turns" in inflict) return `${name} for ${plural(inflict.turns, "turn")}`;
  const many = inflict.stacks && inflict.stacks > 1;
  const tick = isStacking(inflict.effect) ? ` (${inflict.tick ?? EFFECT_TICK[inflict.effect]} HP a turn${many ? " each" : ""})` : "";
  return `${many ? `${inflict.stacks} stacks of ` : ""}${name}${tick}`;
}

/** The hexes an ability lands on, for each shape it can be spread over (geometry.ts Spread): a new shape gets its phrase here. */
type AbilitySpread = Extract<Spread, { shape: "cluster" | "blast" | "sweep" | "cone" | "line" }>;
const SPREAD_TEXT: { [S in AbilitySpread["shape"]]: (spread: Extract<AbilitySpread, { shape: S }>, range: number) => string } = {
  blast: (s, range) => `thrown up to ${hexes(range)}, landing ${hexes(s.radius)} round`,
  cluster: (s, range) => `thrown up to ${hexes(range)}, landing on ${hexes(s.size)}`,
  sweep: () => "a wide swing at everyone in front of it",
  cone: (s) => `a cone ${hexes(s.rows)} long`,
  line: (s) => `a line ${hexes(s.length)} long`,
};

/**
 * What an ability does, read off its own entry: one phrase for its reach and for each effect it has (spec.ts), so an
 * ability made of parts the table already has needs no words written for it. A new reach or effect gets its phrase here.
 */
function moveText(def: EnemyAbilityDef, strike: EnemyStrike | undefined): string {
  if (def.aura) return `Always on: everyone against it within ${hexes(def.aura.radius)} makes every save with disadvantage`;
  const parts: string[] = [];
  const { reach } = def;
  const range = strike?.range ?? ("range" in reach && reach.range !== undefined ? reach.range : 1);
  const summon = effectOf(def, "summon")?.call;
  const frenzy = effectOf(def, "frenzy");
  const field = effectOf(def, "field");
  const selfHarm = effectOf(def, "selfHarm");
  const quake = effectOf(def, "quake");
  const tether = effectOf(def, "tether");
  const push = effectOf(def, "push");
  const scuttle = effectOf(def, "scuttle");
  const pull = effectOf(def, "pull");
  const brace = effectOf(def, "brace");
  const drag = effectOf(def, "drag");
  const raise = effectOf(def, "raise");
  const ground = effectOf(def, "ground");
  // What it costs its own HP, before anything else.
  if (selfHarm) parts.push(`Cuts itself for ${selfHarm.pct}% of its HP first`);
  // What it is for.
  if (summon) parts.push(`Calls to its side: ${summon.count} × ${ENEMIES[summon.kind]?.name ?? summon.kind}${summon.most ? `, ${summon.most} at most at once` : ""}`);
  else if (frenzy) parts.push(`Its allies within ${hexes(range)} are ${CONDITION_INFO.frenzied.name} for ${plural(frenzy.attacks, "attack")}`);
  else if (strike?.heal) parts.push(`Heals its own side for ${rangeText(strike.heal)}`);
  else if (strike && !strike.harmless) parts.push(`${rangeText(strike.dice)} damage`);
  // Where it lands.
  if (field) parts.push(`a field ${hexes(field.radius)} round it for ${plural(field.rounds, "turn")}`);
  else if (reach.kind === "dash") parts.push(reach.wide ? `charges up to ${hexes(range)}, through everyone in the way and ${hexes(reach.wide)} either side of it` : `dashes up to ${hexes(range)}, through everyone in the way`);
  else if (reach.kind === "spread" && reach.spread) parts.push(SPREAD_TEXT[(reach.spread as AbilitySpread).shape](reach.spread as never, range) + (reach.spread.around ? ` and everyone within ${hexes(reach.spread.around)} of it` : ""));
  else if (scuttle) {
    parts.push(`${scuttle.hop ? "springs" : "runs"} up to ${hexes(scuttle.hexes)}${scuttle.away ? " back out of reach" : ""}${scuttle.through ? ", through anyone in the way," : ""} and draws no blows from whoever it leaves`);
    if (scuttle.trail) parts.push(`leaves ${SURFACE_INFO[scuttle.trail.surface].name.toLowerCase()} on every hex it passes over`);
  }
  else if (quake) parts.push(`the ground within ${hexes(range)} of it`);
  else if (strike?.burst) parts.push(`everyone within ${hexes(range)}`);
  else if (reach.kind === "single" && reach.leap === "blink") parts.push(`vanishes and strikes from beside a target up to ${hexes(range)} off`);
  else if (reach.kind === "single" && reach.leap) parts.push(`leaps from up to ${hexes(range)} off`);
  else if (!summon && !frenzy) parts.push(range > 1 ? `range ${range}` : "up close");
  // What it leaves.
  // A field that lands by a save: told by who it catches and how.
  if (field && def.lands.kind === "save") parts.push("whoever starts a turn in it, or first steps into it, saves for a weak hit");
  if (field?.slows) parts.push(`whoever it catches is ${EFFECT_INFO.slowed.name} for that turn`);
  // Everything a failed save leaves (saveOr, or a list in bySave), told together.
  const left = leavesOn(strike?.saveOr ?? def.saveOr, strike?.bySave ?? def.bySave, "full");
  if (left.length > 0) parts.push(`save or ${left.map(inflictText).join(" and ")}`);
  // What a hit leaves with no save (`byHit`), told with what the condition does.
  for (const on of [(strike?.byHit ?? def.byHit)?.full].flat()) if (on) parts.push(`a hit leaves ${inflictText(on)}, no save: ${EFFECT_INFO[on.effect].blurb.replace(/\.$/, "").replace(/^./, (x) => x.toLowerCase())}`);
  if (tether) parts.push(`held within ${hexes(tether.reach)} for ${plural(tether.turns, "turn")}`);
  if (push) parts.push(`knocks back ${hexes(push.hexes)}`);
  if (pull) parts.push(pull.all ? "hauls whoever it hits in beside it" : `drags whoever it hits ${hexes(pull.hexes)} closer`);
  if (drag) parts.push(`backs away up to ${hexes(drag.hexes)} and drags whoever it hits along, away from their friends, with no blows drawn`);
  if (raise) parts.push(`${hexes(raise.hexes)} of ${WEATHER_INFO[raise.weather].name.toLowerCase()} rise behind whoever it hits${raise.weak ? " (even weakly)" : ""}, nobody able to pass for ${plural(WEATHER[raise.weather].rounds, "round")}; anyone on them is shoved clear`);
  if (brace) parts.push(`${brace.shield} shield on itself first`);
  if (def.prefers === "far") parts.push("goes for whoever stands furthest off");
  if (effectOf(def, "splash")) parts.push("batters whoever stands beside the target");
  if (ground) parts.push(`leaves ${SURFACE_INFO[ground.surface].name.toLowerCase()} on the ground`);
  if (effectOf(def, "chill")) parts.push("freezes water");
  const clear = effectOf(def, "clearGround");
  if (clear) parts.push(`takes ${clear.surfaces.map((s) => SURFACE_INFO[s].name.toLowerCase()).join(" and ")} off the ground`);
  if (effectOf(def, "drain")) parts.push("heals itself as it hurts");
  if (quake) parts.push("the ground heaves again on its next turn");
  // What it takes.
  if (strike) parts.push(`${strike.cost} AP`);
  if (strike && strike.cooldown > 0) parts.push(`${plural(strike.cooldown, "turn")} to ready again`);
  const text = parts.join(" · ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A kind as its page writes it up, at this tier (1: its base numbers). Undefined for a kind the table does not have. */
export function bestiaryEntry(kind: string, tier = 1): BestiaryEntry | undefined {
  const def = ENEMIES[kind];
  if (!def) return undefined;
  const strikes = new Map(abilityStrikes(def.abilities, tier).map((s) => [s.id, s]));
  const moves: BestiaryMove[] = def.abilities.flatMap((id) => {
    const ability = ENEMY_ABILITIES[id];
    return ability ? [{ id, name: ability.name, text: moveText(ability, strikes.get(id)), ...(ability.aura ? { passive: true } : {}) }] : [];
  });
  // What it is, besides what it does.
  // Its weaknesses and how it mends, as its card in a fight words them (enemytraits.ts).
  for (const t of enemyTraits(def, tier)) moves.push({ ...t, passive: true });
  if (def.retort) moves.push({ id: "retort", name: def.retort.name, text: `${def.retort.blurb} (${rangeText(retortDamage(def.retort, tier))})`, passive: true });
  const ground = (kinds: readonly (keyof typeof SURFACE_INFO)[]) => kinds.map((k) => SURFACE_INFO[k].name.toLowerCase()).join(", ");
  if (def.groundImmune?.length) moves.push({ id: "ground_immune", name: "Unharmed by", text: `${ground(def.groundImmune)} on the ground`, passive: true });
  if (def.homeGround?.length) moves.push({ id: "home_ground", name: "At home on", text: `${ground(def.homeGround)}: what slows anyone else there quickens it`, passive: true });
  if ((def.size ?? 1) > 1) moves.push({ id: "heavy", name: "Huge", text: `Stands on ${hexes(def.size ?? 1)}, and is too heavy to be pushed, pulled or knocked about`, passive: true });
  return { kind, name: def.name, tier, boss: !!def.boss, hp: enemyHp(kind, tier), defence: enemyDefence(kind), move: def.move, init: def.init, save: enemySave(kind), moves };
}

// ---------- what a fight adds to a book ----------

/** One step's addition to one book: `hero` is any one hero of the player whose book it is. */
export interface BestiaryMark {
  hero: string;
  kind: string;
  /** The highest tier of this kind among what the step added. */
  tier: number;
  /** How many more of this kind they are now in a fight with. */
  faced: number;
  /** How many of this kind went down in their fight. */
  kills: number;
}

/**
 * Whose books a fight is written in: one for each player with a hero of their own in it. A party (several heroes of
 * one account, zone-room.ts) is one player and so one book, under its party key; stand-ins and creatures called into
 * the fight are nobody's. Gives each book's key and a hero to find its owner by.
 */
function books(state: ZoneState, order: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const id of order) {
    const u = state.units.find((x) => x.id === id);
    if (!u || u.side !== "hero" || u.controller || u.summon) continue;
    const key = u.party || u.id;
    if (!out.has(key)) out.set(key, u.id);
  }
  return out;
}

/**
 * The enemies in a fight that its heroes can make out and that have a page: anything of a kind the table has, called
 * in or not. One the dark still hides (light.ts hiddenEnemies: a "?" in the fight's order) is not faced until it is seen.
 */
function foes(state: ZoneState, order: readonly string[]): Unit[] {
  const hidden = new Set(hiddenEnemies(state));
  return order.flatMap((id) => state.units.filter((u) => u.id === id && u.side === "enemy" && !!ENEMIES[u.kind] && !hidden.has(u.id)));
}

/**
 * What one step of a map (zone.ts stepZone: the state before, the state after and what happened) adds to the books
 * of the players in its fight: each enemy on its feet newly in a fight with them is one more faced, and each enemy that went down
 * while they were in the fight is one more killed. Everyone in the fight has the kill, whoever landed the blow.
 * Nothing in the dev's combat sandbox counts, where enemies are set up and knocked down by hand.
 */
export function bestiaryMarks(prev: ZoneState, next: ZoneState, events: readonly ZoneEvent[]): BestiaryMark[] {
  if (prev.sandbox || next.sandbox) return [];
  // Most steps of a map are walks with no fight on: nothing to work out.
  if (!prev.encounter && !next.encounter && !events.some((e) => e.t === "fight_start")) return [];
  const before = prev.encounter?.order ?? [];
  // A fight that began and ended in this one step is known only by what it said as it began.
  const begun = events.flatMap((e) => (e.t === "fight_start" ? e.units : []));
  const after = next.encounter?.order ?? (prev.encounter ? [] : begun);
  const marks = new Map<string, BestiaryMark>();
  const mark = (hero: string, book: string, foe: Unit, what: "faced" | "kills") => {
    const key = `${book}|${foe.kind}`;
    const m = marks.get(key) ?? { hero, kind: foe.kind, tier: unitTier(foe), faced: 0, kills: 0 };
    m[what] += 1;
    m.tier = Math.max(m.tier, unitTier(foe));
    marks.set(key, m);
  };
  // Faced: every pairing of a book and an enemy still standing that the fight has now and did not have before. One
  // who fled the fight is out of its order but has faced what is in it already: coming back, they face none of it anew.
  const hadBooks = books(prev, [...before, ...(prev.encounter?.fled ?? [])]);
  const had = new Set([...hadBooks.keys()].flatMap((book) => foes(prev, before).map((foe) => `${book}|${foe.id}`)));
  for (const [book, hero] of books(next, after)) for (const foe of foes(next, after)) if (!foe.down && !had.has(`${book}|${foe.id}`)) mark(hero, book, foe, "faced");
  // Killed: an enemy that went down, for everyone who was in the fight as it did.
  const fight = prev.encounter ? { state: prev, order: before } : { state: next, order: after };
  const there = books(fight.state, fight.order);
  for (const e of events) {
    if (e.t !== "down") continue;
    const foe = next.units.find((u) => u.id === e.id) ?? prev.units.find((u) => u.id === e.id);
    if (!foe || foe.side !== "enemy" || !ENEMIES[foe.kind]) continue;
    for (const [book, hero] of there) mark(hero, book, foe, "kills");
  }
  return [...marks.values()];
}
