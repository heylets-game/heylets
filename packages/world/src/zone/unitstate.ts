// What a unit is and has in a fight, read off its state: the conditions it holds, its Defence and saves and what
// each is made of, its advantage dice, its shield, its passives' say. Nothing here takes a Ctx, so nothing here
// rolls dice or tells the log: it only reads a unit (or the board), or changes the one unit it is handed. What
// changes a fight and tells of it (damage, heals, adding a condition, a roll) is engine.ts, which reads this.

import { posKey } from "@heylets/core";
import { tileAt } from "../map";
import { covers, elevOf, extraOf, gap, gapTo, inFight, meet, seesFor, traitOf, span } from "./geometry";
import { ABILITIES, ENEMIES, type Element, WEAKENED_SAVES, isStacking, type StackingEffect } from "../content";
import { ENEMY_ABILITIES } from "./enemyabilities";
import { GEAR_TRAITS, TRAITS, type FirstRoll, type GearTrait } from "../gear/traits";
import { GEAR_PASSIVES, type GearPassive, type PassiveGrows } from "../gear/passives";
import { auraReachOf, passiveDef, passiveDefs, type PassiveId } from "../classpassives";
import { grown } from "./abilityscale";
import { endForm, formOf } from "./forms";
import { AURAS, AURA_GIVES, CONDITION_BONUS, type ConditionBonus, growsWith, dotStacks, ENEMY_KIT, SUMMONS, STONE_WALL, THROWABLES, WEATHER, weatherRule } from "./kit";
import { CONDITION_INFO } from "./conditiontext";
import { enemyDefence, enemyRegen, enemySave, unitTier } from "./enemystats";
import { LOSES_TURN, OUTLASTS_FIGHT, SPURS, UNTIMED, blocksKind, kindsWith, ruleOf, momentMods, type EdgeSlot } from "./conditions";
import { inDark } from "./light";
import { damageSharesOf, hooksOf } from "./passivehooks";
import { HERO_ROLLS, drainedOf, heroDefence } from "./rules";
import { HP_PER_VIT } from "../progression";
import { songDefence, songHit, windward } from "./song";
import type { Budget, Condition, ConditionPart, DotStack, Roll, RollMod, Throwable, Unit, UnitCondition, ZoneState } from "./types";

/**
 * The base damage of the ability a blow is from, what the stats on how it lands are a share of (rules.ts STAT_EDGES):
 * the ability by its id (Blow `what`): a hero's, or an enemy's tier-1 damage (an Earthquake's aftershock counts as the
 * Earthquake). 0 for a blow from no ability.
 */
export const blowBase = (blow: Blow): number =>
  ENEMY_ABILITIES[blow.what]?.damage ??
  // Something thrown (`throw:<item>`): its own base damage (kit.ts ThrowableDef `damage`), as an ability's.
  (blow.what.startsWith("throw:") ? THROWABLES[blow.what.slice(6) as Throwable]?.damage : undefined) ??
  ABILITIES[blow.what]?.damage ??
  0;

/** Back on their feet, however it came about: their body with them, if a pit had it. */
export function getUp(unit: Unit): void {
  unit.down = false;
  delete unit.under;
}

/** This unit's budget, if it is in the middle of its turn in a fight: acting now and not done. */
export function liveBudget(state: ZoneState, unit: Unit): Budget | undefined {
  const enc = state.encounter;
  return enc && enc.acting.includes(unit.id) && !enc.done.includes(unit.id) ? enc.budgets[unit.id] : undefined;
}

export const has = (unit: Unit, kind: Condition): boolean => unit.conditions.some((c) => c.kind === kind);

/** Whether a unit holds a piece with this passive (gear/passives.ts GEAR_PASSIVES): a shield in the off hand, or a weapon in both. */
export const holds = (unit: Pick<Unit, "passives"> | undefined, passive: GearPassive): boolean => !!unit?.passives?.includes(passive);

export function removeCondition(unit: Unit, kind: Condition): void {
  unit.conditions = unit.conditions.filter((c) => c.kind !== kind);
  syncDrainedHp(unit);
}

/**
 * Bring a unit's max HP in line with the Vitality drained off it (rules.ts CONDITION_DRAINS): HP_PER_VIT less for every
 * point, as it would have with that much less Vitality, and given back as the drain wears off. Its HP is cut to fit the
 * lower max; given back, the max goes up but HP does not. Only a hero's own stats give HP: a unit with none (an enemy)
 * or one called into the fight is left alone. Called wherever a drain is put on or comes off, and after every step.
 */
export function syncDrainedHp(unit: Unit): void {
  const vit = unit.stats && !unit.summon ? Math.min(unit.stats.vit, drainedOf(unit.conditions, "vit")) : 0;
  const want = Math.max(0, Math.min(unit.maxHp + (unit.hpDrained ?? 0) - 1, vit * HP_PER_VIT));
  const was = unit.hpDrained ?? 0;
  if (want === was) return;
  unit.maxHp += was - want;
  if (want > 0) unit.hpDrained = want;
  else delete unit.hpDrained;
  if (unit.hp > unit.maxHp) unit.hp = unit.maxHp;
}

/**
 * How many of a condition's stacks count just now, for what it does a stack (its `ticksPct`): its `amount`, or one held in
 * parts that counts only while seen (ConditionRule `whileSeen`: Terrifying Visage), the parts whose maker stands in the
 * fight and can see its bearer.
 */
export function stacksNow(state: ZoneState, unit: Unit, c: UnitCondition): number {
  if (!ruleOf(c.kind).whileSeen || !c.parts) return c.amount ?? 1;
  let n = 0;
  for (const p of c.parts) {
    const by = p.by ? state.units.find((u) => u.id === p.by) : undefined;
    if (by && !by.down && inFight(state, by.id) && seesFor(state, by.side, ...meet(by, unit))) n += p.amount;
  }
  return n;
}

/** Put these parts on a condition made of them, its `amount` and `rounds` told from them. */
export function setParts(c: UnitCondition, parts: ConditionPart[]): void {
  c.parts = parts;
  c.amount = parts.reduce((n, p) => n + p.amount, 0);
  c.rounds = Math.max(0, ...parts.map((p) => p.rounds));
  delete c.fresh;
}

/** Put these stacks on a Bleeding or Burning, its `amount` and `rounds` told from them. */
export function setStacks(c: UnitCondition, stacks: DotStack[]): void {
  c.stacks = stacks;
  c.amount = stacks.length;
  c.rounds = Math.max(0, ...stacks.map((s) => s.rounds));
  // Each stack knows this of itself.
  delete c.fresh;
}

/** Whether a trait of a hero's gear keeps this condition off them (ConditionRule `wardedBy`). */
export function gearWards(unit: Unit, kind: Condition): boolean {
  const trait = ruleOf(kind).wardedBy;
  return !!trait && traitOf(unit, trait) > 0;
}

/** Whether something keeps this condition off `unit`: its gear (gearWards), or a condition it has (ConditionRule `keptOffBy`: a soaked unit cannot burn). */
export const keptOff = (unit: Unit, kind: Condition): boolean => gearWards(unit, kind) || !!ruleOf(kind).keptOffBy?.some((k) => has(unit, k));

/** Whether `unit` is kept from doing this by a condition it has (ConditionRule `blocks`; one that loses a turn also keeps it from reacting). */
export const blocked = (unit: Pick<Unit, "conditions">, what: "moving" | "reacting" | "acting"): boolean => unit.conditions.some((c) => blocksKind(c.kind, what));

/** A Wind-god's Shanty takes off whoever it reaches what it keeps off them (ConditionRule `windwardFrees`: Slowed). */
export function windFrees(state: ZoneState, unit: Unit): void {
  for (const kind of kindsWith("windwardFrees")) if (has(unit, kind) && windward(state, unit)) removeCondition(unit, kind);
}

/** How far each AP of walking goes for `unit`, from `stride` before what its conditions do to it (ConditionRule `stride`: Slowed halves it, Hasted doubles it). */
export function strideAfter(unit: Unit, stride: number): number {
  for (const kind of kindsWith("stride")) {
    if (!has(unit, kind)) continue;
    if (ruleOf(kind).stride === "halve") {
      if (stride > 0) stride = Math.max(1, Math.floor(stride / 2));
    } else stride *= 2;
  }
  return stride;
}

/** One stack of Bleeding closes, the one that takes the most (any healing does it): the rest bleed on, and the last gone, it stops. */
export function staunch(unit: Unit): void {
  const bleed = unit.conditions.find((c) => c.kind === "bleeding");
  if (!bleed) return;
  const stacks = dotStacks(bleed);
  const worst = stacks.reduce((a, b) => (b.tick > a.tick ? b : a), stacks[0]);
  setStacks(bleed, stacks.filter((s) => s !== worst));
  if (bleed.amount === 0) removeCondition(unit, "bleeding");
}

/** What a stacking effect takes off a unit at the start of its turn: what each of its stacks does, together. 0 without it. */
export function dotOf(unit: Unit, kind: StackingEffect): number {
  const c = unit.conditions.find((x) => x.kind === kind);
  return c ? dotStacks(c).reduce((n, s) => n + s.tick, 0) : 0;
}

/** What Burning takes off a unit at the start of its turn. */
export const burnOf = (unit: Unit): number => dotOf(unit, "burning");

/**
 * What a condition that eats a share of its bearer's most HP (ConditionRule `ticksPct`: Venom) takes off it at the start
 * of its turn: that share for each stack, each rounded and at least 1, so the same share of whatever HP it has at any
 * tier. 0 without it. `stacks`: how many count, if not all of them (stacksNow).
 */
export function pctTickOf(unit: Unit, kind: Condition, stacks?: number): number {
  const c = unit.conditions.find((x) => x.kind === kind);
  const pct = ruleOf(kind).ticksPct ?? 0;
  return c && pct > 0 ? (stacks ?? c.amount ?? 1) * Math.max(1, Math.round((unit.maxHp * pct) / 100)) : 0;
}

/**
 * The end of a unit's turn (or a round out of a fight): each condition has a turn less to run, bar those put on during
 * that very turn; each stack of Bleeding and Burning counts down on its own.
 */
export function countDown(unit: Unit): void {
  for (const c of unit.conditions) {
    if (UNTIMED.has(c.kind) || c.until || c.kept) continue;
    if (isStacking(c.kind)) {
      setStacks(c, dotStacks(c).map(({ fresh, ...s }) => (fresh ? s : { ...s, rounds: s.rounds - 1 })).filter((s) => s.rounds > 0));
      continue;
    }
    // Each part of one given in parts runs out on its own.
    if (c.parts) {
      setParts(c, c.parts.map(({ fresh, ...p }) => (fresh ? p : { ...p, rounds: p.rounds - 1 })).filter((p) => p.rounds > 0));
      continue;
    }
    if (c.fresh) c.fresh = false;
    else c.rounds -= 1;
  }
  unit.conditions = unit.conditions.filter((c) => c.rounds > 0);
  syncDrainedHp(unit);
  // A form whose turns are up gives the unit its own abilities back.
  endForm(unit);
}

/** Whether a unit is Unseen (Sneak): no enemy can attack it, or pick it out to. */
export const unseen = (unit: Unit): boolean => has(unit, "unseen");

/**
 * The name of a passive aura (EnemyAbilityDef `aura`) that gives `unit` disadvantage on its saves where it stands (a
 * Haunt's Terror Aura): one had by any of the other side in the fight, standing, within its radius. Null: none reaches it.
 */
export function dreadOver(state: ZoneState, unit: Unit): string | null {
  for (const u of state.units) {
    if (u.side === unit.side || u.down || !inFight(state, u.id)) continue;
    for (const id of u.abilities) {
      const def = ENEMY_ABILITIES[id];
      if (def?.aura?.saves === "disadvantage" && gap(u, unit) <= def.aura.radius) return def.name;
    }
  }
  return null;
}

/**
 * The passives of `unit`'s foes in the fight, up or down, that give it disadvantage on attacks for a condition it has
 * (PassiveDef `foesWith` `attacks`: Bright Beacons), each once by name, with the condition.
 */
export function markedBy(state: ZoneState, unit: Unit): { name: string; condition: Condition }[] {
  const out = new Map<string, Condition>();
  for (const u of state.units) {
    if (u.side === unit.side || !inFight(state, u.id)) continue;
    for (const d of passiveDefs(u.passives)) if (d.foesWith?.attacks === "disadvantage" && has(unit, d.foesWith.condition)) out.set(d.name, d.foesWith.condition);
  }
  return [...out].map(([name, condition]) => ({ name, condition }));
}

/** The first of LOSES_TURN (the conditions that take their bearer's next turn) `unit` has, or undefined: it loses its next turn. */
export const turnLost = (unit: Unit): (typeof LOSES_TURN)[number] | undefined => LOSES_TURN.find((c) => has(unit, c));

/** Stone Wall: one of the side that raised a wall, standing beside it, is the steadier for it. */
export const wallDefence = (state: Pick<ZoneState, "weather">, unit: Unit): number =>
  (state.weather ?? []).some((w) => w.kind === "wall" && w.side === unit.side && w.hexes.some((p) => gapTo(unit, p) === 1)) ? STONE_WALL.defence : 0;

/** What `unit` holds against a blow of opportunity (PassiveDef `vsOpportunity`), to its Defence or its saves, by name. */
export const vsOpportunity = (unit: Unit, to: "defence" | "saves"): RollMod[] =>
  passiveDefs(unit.passives).flatMap((d) => (d.vsOpportunity?.[to] ? [{ name: d.name, n: d.vsOpportunity[to] }] : []));

/**
 * A unit's Defence: a form's in place of its own, if it is in one (Water Elemental Form, its gear's left out); else its own,
 * if it has one (a creature a hero calls), or its side's (a hero's base, an enemy's kind's), with what its gear adds. With
 * the board (`state`), a Dour Shanty it stands in, and a wall of its side's it stands beside, count too.
 */
export const defenceOf = (unit: Unit, state?: Pick<ZoneState, "units" | "weather">): number => {
  const form = formOf(unit);
  const own = form ? (form.carried?.defence ?? 0) : (unit.defence ?? (unit.side === "hero" && unit.stats ? heroDefence() : enemyDefence(unit.kind))) + extraOf(unit, "defence");
  return own + defenceMods(unit, state).reduce((n, m) => n + m.n, 0);
};

/**
 * What of a unit's Defence comes from the moment rather than its armour, its stats and its gear, a short name each
 * (for a roll against it, Roll `vsMods`): a Dour Shanty and a wall it stands by (with the board), a shield set aside
 * for a torch, Coral Armor, Sundered. What its gear adds is its own, in defenceOf, and no chip.
 */
export function defenceMods(unit: Unit, state?: Pick<ZoneState, "units" | "weather">): RollMod[] {
  const out: RollMod[] = [];
  const song = state ? songDefence(state, unit) : 0;
  if (song) out.push({ name: "Dour Shanty", n: song });
  const wall = state ? wallDefence(state, unit) : 0;
  if (wall) out.push({ name: "Wall", n: wall });
  // Only a shield is set aside for a torch (a lantern or a drum in the off hand gives no Defence to lose).
  if (unit.side === "hero" && unit.stats && (unit.torch ?? 0) > 0 && unit.outfit?.off_hand) for (const { id, hook } of hooksOf(unit, "defenceSetAside")) out.push({ name: `${GEAR_PASSIVES[id].name} set aside`, n: -hook });
  // Coral Armor, Sundered, Coral Ward (ConditionRule `defence`).
  out.push(...momentMods(unit.conditions, "defence"));
  out.push(...bonusMods(unit, "defence"));
  // What a passive of their side's gives them for a condition they have (PassiveDef `sideDefence`: Misty Armor), once each.
  if (state) {
    const got = new Map<string, number>();
    for (const holder of state.units) {
      if (holder.side !== unit.side || holder.down) continue;
      for (const d of passiveDefs(holder.passives)) if (d.sideDefence && has(unit, d.sideDefence.condition)) got.set(d.name, Math.max(got.get(d.name) ?? 0, d.sideDefence.defence));
    }
    for (const [name, n] of got) out.push({ name, n });
  }
  // Held while they have a shield, any (PassiveDef `shieldedDefence`: Thick Shields).
  if (shieldOf(unit) > 0) for (const d of passiveDefs(unit.passives)) if (d.shieldedDefence) out.push({ name: d.name, n: d.shieldedDefence });
  return out;
}

/** Whether a unit stands in water (Aqueous Regeneration heals more there). */
export const inWater = (state: ZoneState, unit: Unit): boolean => span(unit).some((p) => state.surfaces[posKey(p)]?.kind === "water");

/**
 * What a unit adds to a save: what its gear adds, and what the moment does (saveMods: Coral Ward, Weakened). No stat
 * moves it, and a hero has nothing of their own; an enemy has its own (EnemyDef `save`), and so has a creature a hero
 * calls (SummonDef `saves`).
 */
export const saveBonus = (unit: Unit, state?: ZoneState): number =>
  (unit.side === "hero" ? (unit.summon ? (SUMMONS[unit.kind]?.saves ?? 0) : 0) : enemySave(unit.kind)) + extraOf(unit, "saves") + saveMods(unit, state).reduce((n, m) => n + m.n, 0);

/**
 * What of a unit's save bonus (saveBonus) comes from the moment, a short name each (Roll `mods`): Coral Ward, Weakened,
 * and with the board (`state`) what allies beside it hold (auraSaves). Its stat's and its gear's are its own.
 */
export const saveMods = (unit: Unit, state?: ZoneState): RollMod[] => {
  const out: RollMod[] = [];
  out.push(...momentMods(unit.conditions, "saves"));
  out.push(...bonusMods(unit, "saves"));
  const form = formOf(unit);
  if (form?.carried?.saves) out.push({ name: CONDITION_INFO[form.kind].name, n: form.carried.saves });
  if (state) out.push(...auraSaves(state, unit), ...weatherSaves(state, unit));
  const weak = weakenedBy(unit);
  if (weak) out.push({ name: "Weakened", n: -weak });
  return out;
};

/**
 * What a weather of its own side gives a unit standing in it on its saves (WEATHER `saves`: a Sea Anemone), named for
 * the ability that made it: the most of each, however many it stands in.
 */
export function weatherSaves(state: Pick<ZoneState, "weather">, unit: Unit): RollMod[] {
  const got = new Map<string, number>();
  for (const w of state.weather ?? []) {
    const n = (WEATHER[w.kind] as { saves?: number }).saves;
    if (!n || w.side !== unit.side || !w.hexes.some((p) => covers(unit, p))) continue;
    const name = (w.ability && ABILITIES[w.ability]?.name) || w.kind;
    got.set(name, Math.max(got.get(name) ?? 0, n));
  }
  return [...got].map(([name, n]) => ({ name, n }));
}

/**
 * What allies near a unit in a fight give its saves by what they hold (PassiveDef `aura`: Lamplight, Keep the Beat), and
 * what it gives itself by one that reaches its holder too (`self`: Protective Aura): each passive once, however many
 * hold it, named for it.
 */
export function auraSaves(state: ZoneState, unit: Unit): RollMod[] {
  if (!state.encounter || !inFight(state, unit.id)) return [];
  const got = new Map<PassiveId, number>();
  for (const ally of state.units) {
    if (ally.side !== unit.side || ally.down || !inFight(state, ally.id)) continue;
    for (const p of ally.passives ?? []) {
      const aura = passiveDef(p)?.aura;
      if (ally.id === unit.id && !aura?.self) continue;
      if (aura?.saves && gap(ally, unit) <= aura.range + auraReachOf(ally)) got.set(p, Math.max(got.get(p) ?? 0, aura.saves));
    }
  }
  return [...got].map(([p, n]) => ({ name: passiveDef(p)?.name ?? p, n }));
}

/** The save DC a hero's abilities ask for: the base, and what their gear adds (the `save_dc` extra). */
export const saveDcOf = (unit: Unit): number => HERO_ROLLS.saveDc + extraOf(unit, "save_dc") + bonusMods(unit, "dc").reduce((n, m) => n + m.n, 0);

/** What `unit`'s conditions add to `what` (kit.ts CONDITION_BONUS), a RollMod each by the condition's name. */
export const bonusMods = (unit: Pick<Unit, "conditions">, what: ConditionBonus): RollMod[] =>
  unit.conditions.flatMap((c) => { const n = CONDITION_BONUS[c.kind]?.[what]; return n ? [{ name: CONDITION_INFO[c.kind].name, n }] : []; });

/** A number a passive grows with two stats (PassiveGrows), for `unit`: evenly, or mostly with the first (`weighted`). */
export const grownBy = (unit: Unit, g: PassiveGrows, what: "damage" | "heal"): number => grown([growsWith(what, g.by[0], g.by[1], !g.weighted)], what, unit, g.base);

/**
 * Keep every aura's condition on those it reaches (kit.ts AURA_GIVES: Might Aura's Mighty): each unit standing, of the
 * bearer's side, within AURAS.range of a bearer standing (and what reaches further: auraReachOf), has it, and nobody
 * else does. And every weather's (WeatherRule `keeps`: Smoke Bomb's) on those standing in it, of its maker's side or
 * the other, kept (UnitCondition `kept`) while they do: one of that kind they had already is theirs and stays as it is.
 * Told by no event: it is read off the units as they stand, after every step and every hex walked.
 */
export function syncAuras(state: ZoneState): void {
  const given = new Set(Object.values(AURA_GIVES));
  const want = new Map<string, Set<Condition>>();
  const wants = (u: Unit, kind: Condition) => (want.get(u.id) ?? want.set(u.id, new Set()).get(u.id)!).add(kind);
  for (const bearer of state.units) {
    if (bearer.down) continue;
    for (const c of bearer.conditions) {
      const gives = AURA_GIVES[c.kind];
      if (!gives) continue;
      for (const u of state.units) if (u.side === bearer.side && !u.down && gap(u, bearer) <= AURAS.range + auraReachOf(bearer)) wants(u, gives);
    }
  }
  for (const w of state.weather ?? []) {
    const keeps = weatherRule(w.kind).keeps;
    if (!keeps) continue;
    for (const u of state.units) {
      const kind = u.side === w.side ? keeps.own : keeps.foes;
      if (kind && !u.down && w.hexes.some((p) => covers(u, p))) wants(u, kind);
    }
  }
  for (const u of state.units) {
    const wanted = want.get(u.id);
    u.conditions = u.conditions.filter((c) => !(given.has(c.kind) || c.kept) || !!wanted?.has(c.kind));
    for (const kind of wanted ?? []) {
      if (u.conditions.some((c) => c.kind === kind)) continue;
      u.conditions.push({ kind, rounds: UNTIMED_KEEPS, ...(given.has(kind) ? {} : { kept: true as const }) });
    }
  }
}

/** What Weakened takes off every save `unit` makes: its `amount` (WEAKENED_SAVES unless said), or 0 if it is not Weakened. */
export const weakenedBy = (unit: Unit): number => {
  const c = unit.conditions.find((x) => x.kind === "weakened");
  return c ? (c.amount ?? WEAKENED_SAVES) : 0;
};

/**
 * What an untimed condition (UNTIMED: a shield, Lucky, Frenzied, Fumbling, Inspired) keeps in its `rounds`: it does not wear off with
 * turns, so that is only kept above 0, so it is not taken for spent. What it has left is its `amount` (usesLeft).
 */
export const UNTIMED_KEEPS = 1;
export const SHIELD_KEEPS = UNTIMED_KEEPS;

/** The fight is over for this unit (it ended, or they got away from it): every condition on it goes, bar OUTLASTS_FIGHT. */
export function leaveFight(unit: Unit): void {
  unit.conditions = unit.conditions.filter((c) => OUTLASTS_FIGHT.has(c.kind));
  syncDrainedHp(unit);
  endForm(unit);
}

/** The points of shield a unit has left (Bolstered), 0 for none. */
export const shieldOf = (unit: Pick<Unit, "conditions">): number => unit.conditions.find((c) => c.kind === "bolstered")?.amount ?? 0;

/** Spend a unit's shield on `amount` of damage. Returns how much of it the shield took; a shield used up is gone. */
export function soak(unit: Unit, amount: number): number {
  const held = unit.conditions.find((c) => c.kind === "bolstered");
  if (!held) return 0;
  const took = Math.min(held.amount ?? 0, amount);
  held.amount = (held.amount ?? 0) - took;
  if (held.amount <= 0) removeCondition(unit, "bolstered");
  return took;
}

/**
 * What a unit takes of `amount` of damage, from anything, for what it holds (PassiveHooks `takesLessPct`: a shield in
 * the off hand takes SHIELD_CUT percent off), rounding to the nearest. Never less than 1 of a hit that does any.
 */
export function heldCut(unit: Pick<Unit, "passives">, amount: number): number {
  if (amount <= 0) return amount;
  for (const { hook } of hooksOf(unit, "takesLessPct")) amount = Math.max(1, Math.round((amount * (100 - hook)) / 100));
  return amount;
}

/** The name of what a unit holds that takes a share off the damage it takes (heldCut), for the hit that tells of it; "" for nothing. */
export const heldCutBy = (unit: Pick<Unit, "passives">): string => {
  const first = hooksOf(unit, "takesLessPct")[0];
  return first ? GEAR_PASSIVES[first.id].name : "";
};

/**
 * What the gear held by `by`, or by their side, adds to damage they deal to `target`, a percentage each (GEAR_PASSIVES):
 * Starlit (anyone of their side holding it, on a target lit by Guiding Light), Undertow (for every stack of Drowning on
 * the other side) and Point Blank (an ability that reaches past arm's length, at a target beside them). `ability`: what
 * dealt it, if an ability did.
 */
export function passiveShares(state: ZoneState, by: Unit, target: Unit, ability?: string): { name: string; pct: number }[] {
  // What passives add (PassiveHooks `damageShare`: Starlit, Undertow, Point Blank).
  const out = damageSharesOf(state, by, target, ability);
  // What its gear adds to the damage it deals (TraitDef `adds` damage_pct: Last stand, while it is low enough).
  for (const t of GEAR_TRAITS.filter((t) => TRAITS[t].adds === "damage_pct" && traitOf(by, t) > 0)) {
    const low = TRAITS[t].whileHpAtMost;
    if (low === undefined || by.hp * 100 <= by.maxHp * low) out.push({ name: TRAITS[t].name, pct: traitOf(by, t) });
  }
  // A called creature: what its caller's gear adds to its blows (TraitDef `adds` summon_pct: Summoner).
  const caller = by.summon ? state.units.find((u) => u.id === by.summon!.by) : undefined;
  if (caller) for (const t of GEAR_TRAITS.filter((t) => TRAITS[t].adds === "summon_pct" && traitOf(caller, t) > 0)) out.push({ name: TRAITS[t].name, pct: traitOf(caller, t) });
  return out;
}

/** What `tick` is told of that is the ground, not a condition on its bearer: no trait against harm over time cuts it. */
export const GROUND_TICKS: ReadonlySet<string> = new Set(["poison", "fire", "oil", "water", "ice"]);

/** What took `less` off a tick, by name: the trait that did it (TraitDef `adds`: Constitution), or the first, if more than one did. */
export function overTimeCuts(unit: Unit, less: number): RollMod[] {
  const t = GEAR_TRAITS.find((t) => TRAITS[t].adds === "over_time_cut_pct" && traitOf(unit, t) > 0);
  return t ? [{ name: TRAITS[t].name, n: less }] : [];
}

/** What the harm a condition or the ground does is made of (content.ts Element): Burning and burning ground are fire, ice is ice. */
export const TICK_ELEMENT: Partial<Record<string, Element>> = { ...Object.fromEntries(kindsWith("element").map((k) => [k, ruleOf(k).element])), fire: "fire", ice: "ice" };

/** What a hit is made of, from what dealt it: a hero's ability, an enemy's, or something thrown (`throw:<item>`). */
export function elementOfHit(opts: { what: string }): Element | undefined {
  if (opts.what.startsWith("throw:")) return THROWABLES[opts.what.slice(6) as Throwable]?.element;
  return ABILITIES[opts.what]?.element ?? ENEMY_ABILITIES[opts.what]?.element;
}

/** How many times the damage a unit takes from an element (an enemy's `weakTo`): 1 for none, or for a hero. */
export function weakness(unit: Unit, element: Element | undefined): number {
  if (!element || unit.side !== "enemy") return 1;
  return ENEMIES[unit.kind.split("|")[0]]?.weakTo?.[element] ?? 1;
}

/** Whether a unit is in water: on open water, or on a wet patch (a water surface). */
export function wet(state: ZoneState, unit: Unit): boolean {
  return inWater(state, unit) || span(unit).some((p) => tileAt(state.map, p)?.biome === "water");
}

/**
 * What an enemy's own regeneration (EnemyDef `regen`) grows back at the start of its turn: nothing at full health,
 * with the effect that stops it on it (a troll Burning), or where it must be in water and is not (a squid aboard).
 */
export function regenOf(state: ZoneState, unit: Unit): { amount: number; name: string } | null {
  const def = unit.side === "enemy" ? ENEMIES[unit.kind.split("|")[0]] : undefined;
  const grows = def?.regen;
  if (!def || !grows || unit.hp >= unit.maxHp || has(unit, grows.unless)) return null;
  if (grows.where === "water" && !wet(state, unit)) return null;
  // Grown with its tier as its HP is: the same share of its health at every tier.
  return { amount: enemyRegen(def, unitTier(unit)), name: grows.name };
}

/**
 * What a heal of `amount` comes to for `unit` once a Festering wound has had its share (FESTERING_HEAL_PCT): the
 * one place that cuts it, so every way of restoring HP (abilities, potions, regeneration, drains, a heal back) is cut alike.
 * Never to nothing: a heal that was something still does something.
 */
export function festered(unit: Unit, amount: number): number {
  const kind = healCutBy(unit);
  if (amount <= 0 || !kind) return amount;
  return Math.max(1, Math.round((amount * (100 - ruleOf(kind).healsLessPct!)) / 100));
}

/** The condition on `unit` that cuts what healing it gets (ConditionRule `healsLessPct`: Festering), if it has one. */
export const healCutBy = (unit: Unit): Condition | undefined => kindsWith("healsLessPct").find((k) => has(unit, k));

/** A unit's turn starts: whatever it left on others to last until then (UnitCondition `until`: a Coral Ward) is gone. */
export function untilOver(state: ZoneState, unit: Unit): void {
  for (const u of state.units) u.conditions = u.conditions.filter((c) => c.until !== unit.id);
}

/**
 * The traits of `unit`'s gear that better its first `roll` (gear/traits.ts TraitDef `firstRoll`) and are still unused:
 * this round, or for one by the turn this turn of its own (and so never off its turn). Only in a fight.
 */
export function firstRollTraits(state: ZoneState, unit: Unit, roll: FirstRoll): GearTrait[] {
  const enc = state.encounter;
  if (!enc || !unit.traits) return [];
  return GEAR_TRAITS.filter((t) => {
    const first = TRAITS[t].firstRoll;
    if (first?.roll !== roll || traitOf(unit, t) <= 0) return false;
    const used = enc.firsts?.[unit.id]?.[t];
    return first.per === "round" ? used !== enc.round : enc.acting.includes(unit.id) && used !== enc.turnNo;
  });
}

/** `unit`'s first `roll` is made: each of its traits that bettered it (firstRollTraits) is used for this round or turn. */
export function useFirsts(state: ZoneState, unit: Unit, roll: FirstRoll): void {
  const enc = state.encounter;
  for (const t of firstRollTraits(state, unit, roll)) {
    const mine = ((enc!.firsts ??= {})[unit.id] ??= {});
    mine[t] = TRAITS[t].firstRoll!.per === "round" ? enc!.round : enc!.turnNo;
  }
}

/**
 * What `unit` holds that would roll its next attack or save with advantage on more than two dice (PassiveDef
 * `advantageDice`: Insurmountable Advantage) and is still unused: this round, or for one by the turn this turn of its
 * own. The most dice any gives, and the passives that give them; undefined for none, and out of a fight.
 */
export function advantageDiceOf(state: ZoneState, unit: Unit): { dice: number; why: string; ids: PassiveId[] } | undefined {
  const enc = state.encounter;
  if (!enc) return undefined;
  let out: { dice: number; why: string; ids: PassiveId[] } | undefined;
  for (const id of unit.passives ?? []) {
    const def = passiveDef(id);
    const more = def?.advantageDice;
    if (!more || (more.per === "turn" && !enc.acting.includes(unit.id))) continue;
    if (enc.firsts?.[unit.id]?.[id] === (more.per === "round" ? enc.round : enc.turnNo)) continue;
    if (!out || more.dice > out.dice) out = { dice: more.dice, why: def.name, ids: [...(out?.ids ?? []), id] };
    else out.ids.push(id);
  }
  return out;
}

/** The dice `unit`'s attack or save is rolled with for advantage beyond two (advantageDiceOf), each passive that gave them used up by it. Nothing without advantage. */
export function moreDice(state: ZoneState, unit: Unit, adv: -1 | 0 | 1): { dice: number; why: string } | undefined {
  const more = adv === 1 ? advantageDiceOf(state, unit) : undefined;
  if (!more) return undefined;
  const enc = state.encounter!;
  const mine = ((enc.firsts ??= {})[unit.id] ??= {});
  for (const id of more.ids) mine[id] = passiveDef(id)!.advantageDice!.per === "round" ? enc.round : enc.turnNo;
  return { dice: more.dice, why: more.why };
}

/** The names of what gives `unit`'s save advantage for being its first (firstRollTraits), each used up by it. */
export function firstSave(state: ZoneState, unit: Unit): string[] {
  const names = firstRollTraits(state, unit, "save").map((t) => TRAITS[t].name);
  useFirsts(state, unit, "save");
  return names;
}

export interface AttackContext {
  adv: -1 | 0 | 1;
  /** Added to the roll: high ground, cover. The sum of `parts`. */
  mods: number;
  /** What makes up `mods`, a short name each, for the roll (Roll `mods`). */
  parts: RollMod[];
  /** Why it has advantage or disadvantage (`adv`), a short name each, for the roll (Roll `advWhy`). Empty when neither. */
  advWhy: string[];
  /** What advantage and disadvantage cancelled between them, why each (Roll `cancelled`). Absent when it had not both. */
  cancelled?: { adv: string[]; dis: string[] };
  /** Why, in a few words each, for the tooltip. */
  notes: string[];
}

/** What the one who called `unit` into the fight holds (PassiveDef), if it was called (Unit `summon`) and they are still on the board. */
const summonerDefs = (state: ZoneState, unit: Unit) => {
  const by = unit.summon?.by;
  return by ? passiveDefs(state.units.find((u) => u.id === by)?.passives) : [];
};

/**
 * What `unit` holds, or its caller holds for the creatures they call, that bears on it against `target` for a condition
 * `target` has (PassiveDef `vsCondition`: Hit Them While They Drown): `advantage` on its attacks, or `saves` it asks
 * for made with disadvantage. Each once by name, with the condition.
 */
export function vsConditionOf(state: ZoneState, unit: Unit, target: Unit, what: "advantage" | "saves"): { name: string; condition: Condition }[] {
  if (unit.side === target.side) return [];
  const out = new Map<string, Condition>();
  for (const d of [...passiveDefs(unit.passives), ...summonerDefs(state, unit).filter((d) => d.vsCondition?.summons)]) {
    if (d.vsCondition?.[what] && has(target, d.vsCondition.condition)) out.set(d.name, d.vsCondition.condition);
  }
  return [...out].map(([name, condition]) => ({ name, condition }));
}

/**
 * What bears on an attack besides the attacker's skill.
 *
 * Advantage: the target is Exposed or Stunned, or Prone and struck in melee; a pack
 * animal has one of its own beside the target; the attacker is Unseen; an ally is beside one who holds Schooling (or whose caller does). Disadvantage: the attacker is Poisoned or Fumbling, carries the Black Spot or a Red Sky, is
 * shooting with an enemy beside them (or on their own hex), or is shooting at something Prone. Shots also get +2 from
 * higher ground, -2 from lower, and -2 at a target standing among trees. A blow by hand down a ladder gets
 * +2, and one struck up it -2.
 */
export function attackContext(state: ZoneState, attacker: Unit, target: Unit, opts: { melee: boolean; harmless?: boolean; opportunity?: boolean }): AttackContext {
  const notes: string[] = [];
  // Each with its short name (for the roll) and why in a few words (for the tooltip).
  const ups: string[] = [];
  const downs: string[] = [];
  const adv = (name: string, why: string) => { ups.push(name); notes.push(`Advantage: ${why}`); };
  const dis = (name: string, why: string) => { downs.push(name); notes.push(`Disadvantage: ${why}`); };
  // What conditions on either side give it (ConditionRule `edges`), each where it comes among the rest.
  const edges = (slot: EdgeSlot) => {
    for (const kind of kindsWith("edges")) {
      for (const e of ruleOf(kind).edges!) {
        if (e.slot !== slot || (e.at === "melee" && !opts.melee) || (e.at === "ranged" && opts.melee)) continue;
        if (!has(e.whose === "attacker" ? attacker : target, kind) || (e.foesOnly && target.side === attacker.side)) continue;
        (e.gives === "advantage" ? adv : dis)(e.name, e.why);
      }
    }
  };
  edges("early");
  // A spur is for an attack that does harm (decision R4): a shove gets nothing from a Frenzy.
  if (!opts.harmless) for (const [kind, spur] of spursOn(attacker)) if (spur.advantage) adv(CONDITION_INFO[kind].name, `you are ${CONDITION_INFO[kind].name}`);
  edges("afterSpurs");
  for (const m of vsConditionOf(state, attacker, target, "advantage")) adv(m.name, `the target is ${CONDITION_INFO[m.condition].name}`);
  // What the passives the attacker holds give it (PassiveHooks `attackAdvantage`: Flanking).
  for (const { hook } of hooksOf(attacker, "attackAdvantage")) {
    const given = hook(state, attacker, target);
    if (given) adv(given.name, given.why);
  }
  // An ally beside the attacker, for what it holds, or its caller holds for the creatures they call (PassiveDef `allyBeside`: Schooling).
  const schooled = [...passiveDefs(attacker.passives), ...summonerDefs(state, attacker).filter((d) => d.allyBeside?.summons)].filter((d) => d.allyBeside);
  if (schooled.length > 0 && state.units.some((u) => u.side === attacker.side && u.id !== attacker.id && !u.down && gap(u, attacker) <= 1)) {
    for (const name of new Set(schooled.map((d) => d.name))) adv(name, "an ally is beside you");
  }
  if (attacker.side === "enemy" && ENEMY_KIT[attacker.kind]?.pack && state.units.some((u) => u.id !== attacker.id && u.side === "enemy" && !u.down && gap(u, target) <= 1)) adv("Pack", "the pack is on the target");
  for (const t of firstRollTraits(state, attacker, "attack")) adv(TRAITS[t].name, `your first attack this turn (${TRAITS[t].name})`);
  for (const t of firstRollTraits(state, target, "attacked")) dis(TRAITS[t].name, `the first attack against the target this round (${TRAITS[t].name})`);
  if (opts.opportunity) for (const t of opportunityTraits(attacker)) adv(TRAITS[t].name, `a blow of opportunity (${TRAITS[t].name})`);
  for (const t of revengeTraits(state, attacker, target)) adv(TRAITS[t].name, `the target was the last to damage you (${TRAITS[t].name})`);
  edges("afterTraits");
  for (const m of markedBy(state, attacker)) dis(m.name, `${CONDITION_INFO[m.condition].name} is on you`);
  edges("afterMarks");
  // The party strikes blind at what the light does not reach. The things of the caves see in the dark.
  if (attacker.side === "hero" && span(target).every((p) => inDark(state, p))) dis("Dark", "the target is in the dark");
  if (!opts.melee) {
    if (!GEAR_TRAITS.some((t) => TRAITS[t].shootsClose && traitOf(attacker, t) > 0) && state.units.some((u) => u.side !== attacker.side && !u.down && inFight(state, u.id) && gap(u, attacker) <= 1)) dis("Enemy beside", "an enemy is beside you");
    edges("afterShooters");
  }
  const parts: RollMod[] = [];
  const add = (name: string, n: number, why: string) => { parts.push({ name, n }); notes.push(`${n < 0 ? "-" : "+"}${Math.abs(n)} ${why}`); };
  // A Beacon on the attacker, or on an ally near enough (AURAS.range): a steady bonus to hit, however many are lit.
  if (state.units.some((u) => u.side === attacker.side && !u.down && has(u, "beacon") && gap(u, attacker) <= AURAS.range + auraReachOf(u))) {
    add("Beacon", AURAS.beaconHit, has(attacker, "beacon") ? "your Beacon" : "an ally's Beacon");
  }
  const sung = songHit(state, attacker);
  if (sung > 0) add("Lively Shanty", sung, "Lively Shanty");
  for (const m of bonusMods(attacker, "toHit")) add(m.name, m.n, m.name);
  // What the attacker's gear adds to hit is their own: in the bonus, but no chip of the moment.
  const gear = extraOf(attacker, "to_hit");
  const [from, to] = meet(attacker, target);
  const rise = elevOf(state.map, from) - elevOf(state.map, to);
  if (!opts.melee) {
    if (rise > 0) add("High ground", 2, "high ground");
    if (rise < 0) add("Uphill", -2, "shooting uphill");
  } else if (Math.abs(rise) >= 2) {
    // Only a ladder joins two that far apart: whoever holds the top of it has the better of it.
    if (rise > 0) add("Ladder", 2, "striking down a ladder");
    else add("Ladder", -2, "striking up a ladder");
  }
  const net = advantageOf(ups, downs);
  parts.push(...net.extra);
  return { adv: net.adv, mods: gear + parts.reduce((n, p) => n + p.n, 0), parts, advWhy: net.advWhy, ...(net.cancelled ? { cancelled: net.cancelled } : {}), notes };
}

/**
 * A roll's advantage from what gives it (`ups`) and what takes it away (`downs`), a short name each. They cancel one for
 * one; what is left of the side with more gives the roll advantage (or disadvantage) for the first of them (`advWhy`),
 * and +1 (or -1) for each after it (`extra`, a RollMod each, to add to the roll's bonus and its `mods`). `cancelled`:
 * what cancelled, when it had both.
 */
export function advantageOf(ups: readonly string[], downs: readonly string[]): { adv: -1 | 0 | 1; advWhy: string[]; extra: RollMod[]; cancelled?: { adv: string[]; dis: string[] } } {
  const net = ups.length - downs.length;
  const adv = Math.sign(net) as -1 | 0 | 1;
  const left = adv > 0 ? ups.slice(0, net) : adv < 0 ? downs.slice(0, -net) : [];
  const cancelled = ups.length > 0 && downs.length > 0 ? { adv: ups.slice(adv > 0 ? net : 0), dis: downs.slice(adv < 0 ? -net : 0) } : undefined;
  return { adv, advWhy: left.slice(0, 1), extra: left.slice(1).map((name) => ({ name, n: adv })), ...(cancelled ? { cancelled } : {}) };
}

/**
 * What of a roll of the moment goes on it (Roll `mods`, `vsMods`, `advWhy`, `cancelled`): only those there are, so a
 * roll with none carries none of them.
 */
export const momentOf = (o: { mods?: RollMod[]; vsMods?: RollMod[]; advWhy?: string[]; cancelled?: Roll["cancelled"] }): Pick<Roll, "mods" | "vsMods" | "advWhy" | "cancelled"> => ({
  ...(o.mods?.length ? { mods: o.mods } : {}),
  ...(o.vsMods?.length ? { vsMods: o.vsMods } : {}),
  ...(o.advWhy?.length ? { advWhy: o.advWhy } : {}),
  ...(o.cancelled ? { cancelled: o.cancelled } : {}),
});

/** The traits of `attacker`'s gear that give advantage against `target` for being the last to damage them (TraitDef `revenge`). Only in a fight. */
export function revengeTraits(state: ZoneState, attacker: Unit, target: Unit): GearTrait[] {
  if (state.encounter?.lastHurtBy?.[attacker.id] !== target.id) return [];
  return GEAR_TRAITS.filter((t) => TRAITS[t].revenge && traitOf(attacker, t) > 0);
}

/** The traits of `unit`'s gear that better their blows of opportunity (TraitDef `opportunity`: No Escape). */
export const opportunityTraits = (unit: Unit): GearTrait[] => GEAR_TRAITS.filter((t) => TRAITS[t].opportunity && traitOf(unit, t) > 0);

/**
 * What an untimed condition has left to spend (its stacks): the rolls Lucky has, the attacks a Frenzy has. One kept
 * from before they were held as stacks has its count in its `rounds`.
 */
export const usesLeft = (c: Pick<UnitCondition, "rounds" | "amount">): number => c.amount ?? c.rounds;

/** The spurs (SPURS) a unit has on it, by kind. */
export const spursOn = (unit: Unit) => unit.conditions.flatMap((c) => (SPURS[c.kind] ? [[c.kind, SPURS[c.kind]!] as const] : []));

/**
 * Roll a save against a difficulty and say so. `disadvantage`: it is made with disadvantage, for this reason (a short
 * name) or these. `advantage`: it is made with advantage for these, on top of what always gives it. `against`: the
 * condition it keeps off, so that a trait of the unit's gear that is good against it gives advantage (gear/traits.ts
 * TraitDef advantageAgainst). `by`: the id of whoever asked for it, for what they hold to answer a critical failure
 * (critFailedAgainst). `harms`: it is a save against damage itself (a blast, a blow landed by the target's save), not
 * against what a blow leaves, for what answers only such a roll (TraitReaction `harming`).
 */
/** What `asker` holds that adds to the DC of a save against their laying `condition` on someone (PassiveDef `dcAgainst`). */
export const dcAgainst = (asker: Unit, condition: Condition): RollMod[] =>
  passiveDefs(asker.passives).flatMap((d) => (d.dcAgainst?.condition === condition ? [{ name: d.name, n: d.dcAgainst.dc }] : []));

/** Who and what a blow is told as (damage). */
/** Who struck, and with what: an ability's id, either side's (decision C2), or what else it was. */
export type Blow = { actor: string; what: string; splash?: boolean };