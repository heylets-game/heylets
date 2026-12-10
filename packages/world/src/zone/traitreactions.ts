// What the traits of a hero's gear do when something happens to them in a fight (gearstats.ts TraitDef `reactions`):
// a crit, a fumble, a miss up close, a hurt, a blow at one target, a heal, going down. Each trait says what sets it
// off (TraitTrigger), how often it can (`once`) and what it does (TraitDeed), so a new one is data, not code here.

import { GEAR_TRAITS, TRAITS, type GearTrait, type TraitDeed, type TraitReaction, type TraitTrigger } from "../gearstats";
import { knockBack } from "./combat";
import { addCondition, addUses, damage, heal, saveDcOf, saveRoll, type Ctx } from "./engine";
import { gap, inFight, traitOf } from "./geometry";
import { rangeFor, rollShown } from "./rules";
import type { Unit } from "./types";

/**
 * `on` has happened to `unit` (with `them`, whoever it was with: TraitTrigger says who): each of its traits that
 * answers it does what it does, at the trait's strength on it, as often as it may (`once`). Only in a fight, and only
 * for one standing with HP left (bar `downed`, which is about to put them down).
 */
export function react(ctx: Ctx, unit: Unit, on: TraitTrigger, them?: Unit): void {
  const enc = ctx.state.encounter;
  if (!enc || !unit.traits || unit.down || !inFight(ctx.state, unit.id)) return;
  if (on !== "downed" && unit.hp <= 0) return;
  for (const t of GEAR_TRAITS) {
    const n = traitOf(unit, t);
    if (n <= 0) continue;
    for (const r of TRAITS[t].reactions ?? []) {
      if (r.on !== on || (r.within !== undefined && (!them || gap(unit, them) > r.within)) || !spend(ctx, unit, t, r, them)) continue;
      for (const deed of r.does) act(ctx, unit, t, n, deed, them);
    }
  }
}

/** Whether `unit`'s reaction `r` (of trait `t`) may go off now (TraitReaction `once`); if it may, it is counted as gone off. */
function spend(ctx: Ctx, unit: Unit, t: GearTrait, r: TraitReaction, them?: Unit): boolean {
  if (!r.once) return true;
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

/** One thing a reaction does (TraitDeed), for `unit`'s trait `t` at strength `n`. */
function act(ctx: Ctx, unit: Unit, t: GearTrait, n: number, deed: TraitDeed, them?: Unit): void {
  const blow = { actor: unit.id, what: t };
  switch (deed.kind) {
    case "uses": {
      const to = deed.to === "self" ? [unit] : deed.to === "them" ? (them ? [them] : []) : alliesOf(ctx, unit);
      for (const u of to) if (!u.down) addUses(ctx, u, deed.condition, 1, unit);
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
      const to = deed.to === "self" ? unit : them && nearest(ctx, unit, true, them, deed.within ?? 1, [them.id, unit.id]);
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
      const roll = saveRoll(ctx, them, saveDcOf(unit), TRAITS[t].name, { against: deed.effect, by: unit.id });
      if (!roll.ok) addCondition(ctx, them, deed.effect, deed.turns, n);
      return;
    }
    case "push":
      for (const foe of ctx.state.units.filter((u) => u.side !== unit.side && !u.down && inFight(ctx.state, u.id) && gap(u, unit) <= 1)) knockBack(ctx, unit, foe, deed.hexes);
      return;
  }
}
