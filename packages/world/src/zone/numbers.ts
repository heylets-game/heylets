// What a use of an ability comes to: how big its numbers are, and how it is told. This is the one thing about an
// ability the two sides work out differently (docs/combat-effects-design.md): a hero's grow with their stats, level
// and weapon (abilityscale.ts), an enemy's with its tier (kit.ts abilityStrikes). Everything an ability then does with
// them is shared (combat.ts landBlow, landArea, leaveOn), so a new way of landing or leaving something is written once,
// for both.

import { EFFECT_TICK, isStacking, type AbilityDef, type Inflict } from "../content";
import type { StatKey } from "@heylets/core";
import { damageRange, firstSaveAgainst, healAmount, healRangeFor, grown, hitLeaves, leavesOn, saveLeaves, savesAgainst, scalesOf, type AbilityScale } from "./abilityscale";
import { GROUND } from "./surfaces";
import { saveDcOf, spursOn, type Blow } from "./unitstate";
import { type Ctx } from "./engine";
import { CONDITION_INFO } from "./conditiontext";
import { DAMAGE_PCT_CONDITIONS, RALLY, type Tactic } from "./kit";
import { strikeDc, type EnemyStrike } from "./enemystats";
import { HERO_ROLLS, STAT_GROWTH, rangeFor, rollRange, rollShown, type RollRange } from "./rules";
import { shantyOf, shantyRadius, songDamagePct } from "./song";
import { passiveDefs } from "../classpassives";
import type { Condition, GroundPower, Landed, RollMod, Rolled, SurfaceKind, Unit, ZoneEvent, ZoneState } from "./types";
import { hexDistance, type HexPos } from "@heylets/core";
import { dashes, spreadOf, type AbilitySpec } from "./spec";
import type { Lean } from "./geometry";
import type { Poi } from "../map";

/** An ability as its user uses it now: its numbers, and what it leaves, worked out the way the user's side does. */
export interface Numbers {
  /** Who and what its blows are told as (engine.ts Blow). */
  blow: Blow;
  /** Its name, in its rolls and the fight's log. */
  label: string;
  /** It does harm: its damage is rolled when it lands, and a miss by a roll to hit is never weak (engine.ts attackRoll). */
  harms: boolean;
  /** What it does landing in full, before what the moment adds (rollDamage). */
  dice: RollRange;
  /** Added to its rolls to hit. */
  toHit: number;
  /** What saves against it, and against what it leaves, are made against. */
  dc: number;
  /** What a save against what it leaves keeps off, and so the stat it is made with. None: nothing it leaves is saved against. */
  against?: Condition;
  /** What that save is made as against, for what passives and gear make of it: `against`, unless what it leaves asks a second save of its own (Inflict `resist`). */
  asks?: Condition;
  /** What it leaves with no save, by how it landed (`targetEffect`, `byHit`). */
  hitLeaves(landed: Landed): Inflict[];
  /** What it leaves by how a save against it came out (`saveOr`, `bySave`). */
  saveLeaves(landed: Landed): Inflict[];
  /**
   * Whether one out of the fight is asked to save against what it leaves (decision R2, kept as each side has it): a
   * hero's ability asks, though nothing takes hold out of a fight (engine.ts takesHold); an enemy's does not.
   */
  asksOutOfFight: boolean;
  /** What it heals, as its user grows it, for an ability that heals by its user's numbers (a hero's: abilityscale.ts healRangeFor). */
  heals?: RollRange;
  /** What its heal comes to on average, as its user grows it (abilityscale.ts healAmount): what a heal kept for later rolls from. */
  healAmount?: number;
  /** A heal of `base`, grown as its user grows its heal (`share`: how much of the growth it keeps): a ripple's. */
  healPart?(base: number, share?: number): RollRange;
  /** What a strike at the ship takes off her hull (a `hull` effect), grown as its user grows it. */
  hull?: RollRange;
  /** What a quake heaves by the second time, and leaves (a `quake` effect's `aftershock`), grown as its user grows it. */
  aftershock?: { dice: RollRange; saveOr?: Inflict };
  /** What ground of `kind` it lays is grown by (a hero's: combat.ts abilityGround), if anything. */
  ground(kind: SurfaceKind): GroundPower | undefined;
  /**
   * A share of its damage, as its user grows it (`growth`: how much of its growth the share keeps), for what it does to
   * those beside its target (a `spray` effect). None: its side has no such numbers yet (decision R8: they are decided with
   * the content that first wants them).
   */
  part?(share: number, growth?: number): RollRange;
  /**
   * How its use is told (the `used` event), aimed at `target` or `at`; none, told by what it does alone (a dive). Each
   * side's own shape until decision C1 makes them one.
   */
  used(spec: AbilitySpec, aim: UseAim): Extract<ZoneEvent, { t: "used" }> | null;
}

/** Who or where an ability is aimed at, as useAbility is given it. */
export interface UseAim {
  target?: Unit;
  /** A crate it is aimed at, rather than anyone. */
  crate?: Poi;
  at?: HexPos;
  /** Where in `at` it is aimed, for a shape that turns with the pointer (combat.ts Aim `lean`). */
  lean?: Lean;
  /** The hexes its user laid one by one, for a `placed` shape (combat.ts Aim `hexes`), and where in each it was aimed (`leans`). */
  hexes?: HexPos[];
  leans?: (Lean | null)[];
  /** For foes picked one at a time, which foe on each of `hexes`, by id (combat.ts Aim `targets`). */
  targets?: string[];
}

/** A hero's ability, as `unit` uses it now: grown with their stats, level and weapon (abilityscale.ts). `tactic` is theirs, grown (tacticFor). */
export const heroNumbers = (unit: Unit, def: AbilityDef, tactic: Tactic): Numbers => ({
  blow: { actor: unit.id, what: def.id },
  label: def.name,
  harms: !!def.damage,
  dice: damageRange(unit, def),
  toHit: HERO_ROLLS.toHit + (tactic.toHit ?? 0),
  dc: saveDcOf(unit),
  against: savesAgainst(def.saveOr, def.bySave),
  asks: firstSaveAgainst(def.saveOr, def.bySave),
  hitLeaves: (landed) => hitLeaves(unit, def, landed),
  saveLeaves: (landed) => saveLeaves(unit, def, landed),
  asksOutOfFight: true,
  heals: healRangeFor(unit, def),
  healAmount: healAmount(unit, def),
  healPart: (base, share) => healRangeFor(unit, def, base, share),
  ground: (kind) => abilityGround(unit, def.id, tactic, kind),
  part: (share, growth) => damageRange(unit, def, share, growth),
  used: (_spec, { target, crate, at, lean, hexes, leans }) => ({ t: "used", id: unit.id, what: def.id, name: def.name, target: target?.id ?? crate?.id, at, ...(lean ? { lean } : {}), ...(hexes ? { hexes } : {}), ...(leans ? { leans } : {}) }),
});

/** An enemy's ability, as `enemy` uses it: its numbers grown with tier and edge when it was built (kit.ts abilityStrikes). */
export const enemyNumbers = (enemy: Unit, strike: EnemyStrike): Numbers => ({
  blow: { actor: enemy.id, what: strike.id },
  label: strike.name,
  harms: !strike.harmless,
  dice: strike.dice,
  toHit: strike.potency,
  dc: strikeDc(strike),
  against: savesAgainst(strike.saveOr, strike.bySave),
  asks: firstSaveAgainst(strike.saveOr, strike.bySave),
  hitLeaves: (landed) => leavesOn(undefined, strike.byHit, landed),
  saveLeaves: (landed) => leavesOn(strike.saveOr, strike.bySave, landed),
  asksOutOfFight: false,
  ...(strike.heal ? { heals: strike.heal } : {}),
  ...(strike.hull ? { hull: strike.hull } : {}),
  ...(strike.aftershock ? { aftershock: strike.aftershock } : {}),
  ground: () => undefined,
  used: (spec, { target, at }) => {
    const told = { t: "used" as const, id: enemy.id, what: strike.id, name: strike.name };
    // A dive is told by the diving alone; what is for its own side, or the ship, by its name alone (a mending, by where it is thrown).
    if (spec.effects.some((e) => e.kind === "dive")) return null;
    if (spec.reach.kind === "spread" && spec.reach.catches === "own") return { ...told, at: at ?? target?.pos ?? enemy.pos };
    if (spec.effects.some((e) => e.kind === "frenzy" || e.kind === "field" || e.kind === "summon" || e.kind === "hull")) return told;
    // An attack, at whoever it is aimed at; one thrown at hexes or dashing, at where it is aimed too.
    const aim = at ?? target?.pos;
    return { ...told, target: target?.id, ...((spreadOf(spec) || dashes(spec)) && aim ? { at: aim } : {}) };
  },
});

/** What `tactic` grows ground of `kind` it lays by (Tactic `ground`), unless its `groundKinds` leave that kind out. */
export const groundOf = (tactic: Tactic, kind: SurfaceKind): GroundPower | undefined =>
  !tactic.groundKinds || tactic.groundKinds.includes(kind) ? tactic.ground : undefined;

/**
 * Ground a hero's ability lays with nothing of its own to grow it by (Tactic `ground`), of a kind that grows as the
 * ability's damage does: what a hex of it hurts with, and the Burning it leaves, grow by the ability's own damage scales
 * (abilityscale.ts scalesOf), the same stats at the same rates. Add a kind here for its ground to grow so too.
 */
const GROWS_WITH_DAMAGE: ReadonlySet<SurfaceKind> = new Set(["fire", "poison"]);

/** What `scales` (of "damage") grow a hex of `kind` by for `unit`: its damage and its Burning's, over what its kind always does. */
function groundFromScales(unit: Unit, scales: readonly AbilityScale[], kind: SurfaceKind): GroundPower | undefined {
  const more = (base: number) => Math.floor((grown(scales, "damage", unit, base) - base) * 100 + 1e-9) / 100;
  const of = GROUND[kind];
  const power: GroundPower = {
    ...(of?.damage !== undefined ? { damage: more(of.damage) } : {}),
    ...(of?.applies && isStacking(of.applies.kind) ? { tick: more(EFFECT_TICK[of.applies.kind]) } : {}),
  };
  return Object.values(power).some((n) => n) ? power : undefined;
}

/** What ground of `kind` `unit` lays with ability `id` is grown by: its tactic's own (groundOf), or as its damage grows (GROWS_WITH_DAMAGE). */
export const abilityGround = (unit: Unit, id: string, tactic: Tactic, kind: SurfaceKind): GroundPower | undefined =>
  groundOf(tactic, kind) ?? (unit.side === "hero" && GROWS_WITH_DAMAGE.has(kind) ? groundFromScales(unit, scalesOf(id), kind) : undefined);

/**
 * What the fire a hero's thrown torch sets grows by: as an ability's damage grows (STAT_GROWTH a point), with the
 * thrower's highest stat. Nothing for one with no stats.
 */
export function torchGround(unit: Unit): GroundPower | undefined {
  if (!unit.stats) return undefined;
  const top = (Object.keys(unit.stats) as StatKey[]).reduce((a, b) => (unit.stats![b] > unit.stats![a] ? b : a));
  return groundFromScales(unit, [{ what: "damage", by: top, share: STAT_GROWTH }], "fire");
}

/**
 * Damage as `unit` rolls them, either side: `dice` (its ability's, grown: Numbers `dice`), `more` besides (`also`: what
 * that is), and what the moment adds as a share of it (damageShares). It is the blow landing in full: how it did land
 * is engine.ts land's.
 */
export const rollDamage = (ctx: Ctx, unit: Unit, dice: RollRange, also: RollMod[] = []): Rolled => {
  // What a spur puts into its bearer's next attack (SPURS `damage`: Heartwood), rolled.
  for (const [kind, spur] of spursOn(unit)) {
    const n = spur.damage ? unit.conditions.find((c) => c.kind === kind)?.carried?.damage : 0;
    if (n) also = [...also, { name: CONDITION_INFO[kind].name, n: rollRange(ctx.rng, rangeFor(n)) }];
  }
  const rolled = rollShown(ctx.rng, dice, also.reduce((n, m) => n + m.n, 0), false, also);
  addShares(rolled, damageShares(ctx.state, unit));
  return rolled;
};

/**
 * What the moment adds to a unit's damage as a share of what it comes to (a percentage each, a short name each, shown
 * with the roll): a Lively Shanty (song.ts songDamagePct), a Strengthening Presence (presenceOn), and Rallied (Hornpipe), by its percentage, never less than
 * RALLY.atLeast, and any condition of DAMAGE_PCT_CONDITIONS by its number. Only those there are. What is the user's own (a hero's stat and weapon) is in the range already.
 * Either side's (decision R7), though nothing gives an enemy any of them today.
 */
export function damageShares(state: ZoneState, unit: Unit): Share[] {
  const out: Share[] = [];
  const song = songDamagePct(state, unit);
  if (song) out.push({ name: "Lively Shanty", pct: song });
  const presence = presenceOn(state, unit);
  if (presence) out.push(presence);
  const rally = unit.conditions.find((c) => c.kind === "rallied");
  if (rally) out.push({ name: "Rallied", pct: rally.amount ?? RALLY.pct, atLeast: RALLY.atLeast });
  // A condition whose number is a share more damage (Destined).
  for (const c of unit.conditions) if (DAMAGE_PCT_CONDITIONS.has(c.kind) && c.amount) out.push({ name: CONDITION_INFO[c.kind].name, pct: c.amount });
  return out;
}

/**
 * The most a holder of a presence (PassiveDef `presence`: Strengthening Presence) gives `unit` to its damage: a holder
 * of its side standing, `unit` itself too, within `within` hexes of it or within the shanty it sings. Not added up.
 */
function presenceOn(state: Pick<ZoneState, "units">, unit: Unit): Share | undefined {
  let best: Share | undefined;
  for (const holder of state.units) {
    if (holder.side !== unit.side || holder.down) continue;
    const song = shantyOf(holder);
    const gap = hexDistance(holder.pos, unit.pos);
    for (const d of passiveDefs(holder.passives)) {
      const p = d.presence;
      if (p && gap <= Math.max(p.within, song ? shantyRadius(song) : 0) && p.pct > (best?.pct ?? 0)) best = { name: d.name, pct: p.pct };
    }
  }
  return best;
}

/** `n` raised by each of `shares`, as addShares raises a roll: for a range shown before it is rolled, and a blow on a crate. */
export const withShares = (n: number, shares: Share[]): number => n + shares.reduce((t, s) => t + Math.max(s.atLeast ?? 0, Math.floor((n * s.pct) / 100 + 1e-9)), 0);

/** A share more of what a roll came to: `pct` percent of it, rounded down, never less than `atLeast` (0 unless said). */
export interface Share {
  name: string;
  pct: number;
  atLeast?: number;
}

/** `rolled` raised by each share of what it came to, shown with its other parts of the moment. */
function addShares(rolled: Rolled, shares: Share[]): void {
  const base = rolled.total;
  for (const { name, pct, atLeast = 0 } of shares) {
    const n = Math.max(atLeast, Math.floor((base * pct) / 100 + 1e-9));
    if (n <= 0) continue;
    rolled.plus += n;
    rolled.total += n;
    rolled.mods = [...(rolled.mods ?? []), { name, n }];
  }
}
