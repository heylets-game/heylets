// What the traits of a hero's gear, and the passives they hold, do when something happens to them in a fight
// (gear/traits.ts TraitDef `reactions`, gear/passives.ts PassiveDef `reactions`): a crit, a fumble, a miss up close, a hurt, a
// blow, a heal, going down. Each says what sets it off (TraitTrigger), how often it can (`once`) and what it does
// (TraitDeed), so a new one is data, not code here.

import { passiveDef } from "../classpassives";
import { GEAR_TRAITS, LOW_ALLY_SHARE, TRAITS, type TraitDeed, type TraitReaction, type TraitTrigger } from "../gear/traits";
import { knockBack } from "./movement";
import { EFFECT_TICK } from "../content";
import { grown } from "./abilityscale";
import { addCondition, addStacks, addUses, damage, heal, regenerate, saveRoll, type Ctx } from "./engine";
import { grownBy, saveDcOf } from "./unitstate";
import { dotScales } from "./kit";
import { gap, inFight, meet, seesFor, traitOf } from "./geometry";
import { rangeFor, rollShown } from "./rules";
import type { Unit } from "./types";

/** What a reaction comes of: a gear trait or a passive, by id (the blow it makes is told as its), its name, and its strength `n`. */
interface Source {
  id: string;
  name: string;
  n: number;
}

/**
 * `on` has happened to `unit` (with `them`, whoever it was with: TraitTrigger says who; `what`, the ability it came of,
 * if any; `harms`, whether the roll it came of decides damage, for TraitReaction `harming`):
 * each of its traits and passives that answers it does what it does, at its strength on it, as often as it may (`once`).
 * Only in a fight, and only for one standing with HP left (bar `downed`, which is about to put them down).
 */
export function react(ctx: Ctx, unit: Unit, on: TraitTrigger, them?: Unit, what?: string, harms = false): void {
  const enc = ctx.state.encounter;
  if (!enc || (!unit.traits && !unit.passives) || unit.down || !inFight(ctx.state, unit.id)) return;
  if (on !== "downed" && unit.hp <= 0) return;
  const answer = (src: Source, reactions: readonly TraitReaction[] | undefined) => {
    for (const r of reactions ?? []) {
      if (r.on !== on || (r.harming && !harms) || (r.within !== undefined && (!them || gap(unit, them) > r.within)) || !spend(ctx, unit, src.id, r, them, what)) continue;
      for (const deed of r.does) act(ctx, unit, src, deed, them);
    }
  };
  for (const t of GEAR_TRAITS) {
    const n = traitOf(unit, t);
    if (n > 0) answer({ id: t, name: TRAITS[t].name, n }, TRAITS[t].reactions);
  }
  for (const p of unit.passives ?? []) {
    const def = passiveDef(p);
    if (def?.reactions) answer({ id: p, name: def.name, n: def.strength ? grownBy(unit, def.strength, "heal") : 0 }, def.reactions);
  }
}

/** Whether `unit`'s reaction `r` (of trait or passive `t`) may go off now (TraitReaction `once`); if it may, it is counted as gone off. */
function spend(ctx: Ctx, unit: Unit, t: string, r: TraitReaction, them?: Unit, what?: string): boolean {
  if (!r.once) return true;
  if (r.once === "ability") {
    // Once each use: the action it is used in, and the ability. Not from an ability: every time.
    if (!what) return true;
    const key = `${unit.id}:${t}:${what}`;
    if ((ctx.reacted ??= new Set()).has(key)) return false;
    ctx.reacted.add(key);
    return true;
  }
  const enc = ctx.state.encounter!;
  const key = r.once === "round_each" ? `${t}:${them?.id ?? ""}` : t;
  const mine = ((enc.firsts ??= {})[unit.id] ??= {});
  const used = mine[key];
  if (r.once === "fight" ? used !== undefined : used === enc.round) return false;
  mine[key] = enc.round;
  return true;
}

/** Those of `unit`'s side, or the other, standing in the fight, nearest `to` first (then by id, so it is always the same one). */
function nearest(ctx: Ctx, unit: Unit, own: boolean, to: Unit, within: number, not: readonly string[]): Unit | undefined {
  return ctx.state.units
    .filter((u) => (u.side === unit.side) === own && !u.down && !not.includes(u.id) && inFight(ctx.state, u.id) && gap(u, to) <= within)
    .sort((a, b) => gap(a, to) - gap(b, to) || a.id.localeCompare(b.id))[0];
}

/** Everyone of `unit`'s side standing in the fight, bar `unit`. */
const alliesOf = (ctx: Ctx, unit: Unit): Unit[] => ctx.state.units.filter((u) => u.side === unit.side && u.id !== unit.id && !u.down && inFight(ctx.state, u.id));
/** Those of the other side from `unit` standing in the fight. */
const foesOf = (ctx: Ctx, unit: Unit): Unit[] => ctx.state.units.filter((u) => u.side !== unit.side && !u.down && inFight(ctx.state, u.id));

/**
 * The ally (not `unit`) standing in the fight within `within` hexes of `unit` with the least HP, passing over any at
 * LOW_ALLY_SHARE of their max HP or more while there is anyone else in reach (then by id, so it is always the same one).
 */
function lowAlly(ctx: Ctx, unit: Unit, within: number): Unit | undefined {
  const near = alliesOf(ctx, unit).filter((u) => gap(u, unit) <= within);
  const low = near.filter((u) => u.hp < u.maxHp * LOW_ALLY_SHARE);
  return (low.length > 0 ? low : near).sort((a, b) => a.hp - b.hp || a.id.localeCompare(b.id))[0];
}

/** One thing a reaction does (TraitDeed), for `unit`'s trait or passive `src`, at its strength. */
function act(ctx: Ctx, unit: Unit, src: Source, deed: TraitDeed, them?: Unit): void {
  const { n } = src;
  const blow = { actor: unit.id, what: src.id };
  switch (deed.kind) {
    case "uses": {
      const to = deed.to === "self" ? [unit] : deed.to === "them" ? (them ? [them] : []) : deed.to === "allies" ? alliesOf(ctx, unit) : foesOf(ctx, unit);
      const eye = deed.seen === "them" ? them : deed.seen === "me" ? unit : undefined;
      for (const u of to) if (!u.down && (!deed.seen || (eye && (u === eye || seesFor(ctx.state, u.side, ...meet(u, eye)))))) addUses(ctx, u, deed.condition, 1, unit);
      return;
    }
    case "damage": {
      const to = deed.to === "them" ? them : them && nearest(ctx, unit, false, them, deed.within ?? 1, [them.id]);
      if (!to || to.down) return;
      const dice = rollShown(ctx.rng, rangeFor(n));
      damage(ctx, to, dice.total, { ...blow, dice });
      return;
    }
    case "heal": {
      const to = deed.to === "self" ? unit : deed.to === "low_ally" ? lowAlly(ctx, unit, deed.within ?? 1) : them && nearest(ctx, unit, true, them, deed.within ?? 1, [them.id, unit.id]);
      if (!to || to.down) return;
      const dice = rollShown(ctx.rng, rangeFor(n));
      heal(ctx, to, dice.total, { ...blow, dice });
      return;
    }
    case "heal_share": {
      const to = deed.to === "self" ? [unit] : alliesOf(ctx, unit);
      for (const u of to) heal(ctx, u, Math.max(1, Math.round((u.maxHp * deed.pct) / 100)), blow);
      return;
    }
    case "heal_spare_ap": {
      const spare = (ctx.state.encounter?.budgets[unit.id]?.ap ?? 0) - deed.over;
      if (spare > 0) heal(ctx, unit, Math.max(1, Math.round(n * spare)), blow);
      return;
    }
    case "save_or": {
      if (!them || them.down) return;
      const roll = saveRoll(ctx, them, saveDcOf(unit), src.name, { against: deed.effect, by: unit.id });
      if (!roll.ok) addCondition(ctx, them, deed.effect, deed.turns, n > 0 ? n : undefined);
      return;
    }
    case "condition":
      if (them && !them.down) addCondition(ctx, them, deed.effect, deed.turns);
      return;
    case "regen": {
      const dice = rollShown(ctx.rng, rangeFor(n));
      regenerate(ctx, unit, dice.total, { by: unit.id, what: src.id, dice });
      return;
    }
    case "stacks": {
      if (!them || them.down) return;
      const what = "target_effect.tick";
      const tick = grown(dotScales(what, deed.effect, ...(deed.grows ?? [])), what, unit, EFFECT_TICK[deed.effect]);
      addStacks(ctx, them, deed.effect, deed.stacks, { tick });
      return;
    }
    case "push":
      for (const foe of ctx.state.units.filter((u) => u.side !== unit.side && !u.down && inFight(ctx.state, u.id) && gap(u, unit) <= 1)) knockBack(ctx, unit, foe, deed.hexes);
      return;
  }
}
