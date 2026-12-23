// The rolls. An attack is one d20 plus a bonus against the target's Defence;
// advantage and disadvantage roll two and keep the better or the worse; a
// natural 20 is a critical hit and does CRIT_BASE times the damage (more
// with some gear: critMultiplier). Damage and healing are ranges (RollRange): any whole
// number in one is as likely as the next. Everything here is plain arithmetic on a seeded Rng.

import type { StatKey, Stats } from "@heylets/core";
import { BLINDED_REACH } from "../content";
import type { Rng } from "../rng";
import type { Condition, Landed, LandedBy, Roll, RollMod, Rolled, Unit } from "./types";

/** What damage or healing is rolled from: any whole number from `min` to `max`, each as likely. */
export interface RollRange {
  min: number;
  max: number;
}

/**
 * Conditions that raise (or lower) their bearer's stats while they last: this percentage more of each stat named,
 * rounded down (statOf). Several add their percentages together. Mighty (Might Aura): 20% more Strength and Intelligence.
 */
export const CONDITION_STATS: Partial<Record<Condition, Partial<Record<StatKey, number>>>> = { mighty: { str: 20, int: 20 } };

/**
 * Conditions that take points off one of their bearer's stats while they last: their `amount` (all their parts together),
 * off what it has before CONDITION_STATS, never below 0 (statOf). Off Vitality, the max HP it gives goes too
 * (unitstate.ts syncDrainedHp). A Specter's Vitality Drain and Strength Drain.
 */
export const CONDITION_DRAINS: Partial<Record<Condition, StatKey>> = { vit_drain: "vit", str_drain: "str" };

/** The points of `stat` the conditions on a unit take off it (CONDITION_DRAINS). */
export const drainedOf = (conditions: readonly { kind: Condition; amount?: number }[] | undefined, stat: StatKey): number => {
  let n = 0;
  for (const c of conditions ?? []) if (CONDITION_DRAINS[c.kind] === stat) n += c.amount ?? 0;
  return n;
};

/** How many hexes Blinded takes off the reach of `unit`'s abilities: its `amount` (BLINDED_REACH unless said), or 0 if it is not Blinded. */
export const blindedBy = (unit: Partial<Pick<Unit, "conditions">>): number => {
  const c = unit.conditions?.find((x) => x.kind === "blinded");
  return c ? (c.amount ?? BLINDED_REACH) : 0;
};

/** A reach of `range` hexes as `unit` has it just now: Blinded takes hexes off one past arm's length, never under 1 (blindedBy). */
export const reachBlinded = (unit: Partial<Pick<Unit, "conditions">>, range: number): number => {
  const less = blindedBy(unit);
  return less > 0 && range > 1 ? Math.max(1, range - less) : range;
};

/**
 * What `unit` has of `stat` just now: its own, less what the conditions on it drain (CONDITION_DRAINS), with what they add (CONDITION_STATS). 5 for one with
 * no stats (an enemy), whatever is on it.
 */
export const statOf = (unit: Pick<Unit, "stats"> & { conditions?: readonly { kind: Condition; amount?: number }[] }, stat: StatKey): number => {
  const had = unit.stats?.[stat];
  if (had === undefined) return 5;
  const own = Math.max(0, had - drainedOf(unit.conditions, stat));
  let pct = 0;
  for (const c of unit.conditions ?? []) pct += CONDITION_STATS[c.kind]?.[stat] ?? 0;
  return pct === 0 ? own : Math.floor((own * (100 + pct)) / 100 + 1e-9);
};

/**
 * What every hero has in a fight before their gear, whatever their stats, level or tier: no stat and no tier moves a
 * number that goes on a d20 or is rolled against, on either side, so the chances stay the same at any tier. What gear
 * adds is its type bonuses (gear/extras.ts GEAR_EXTRAS), which do not grow with its tier either.
 *
 * `toHit`: added to every attack roll. `saveDc`: what a target's save against what they do must reach. `defence`: what
 * an attack on them must reach. `saves`: added to every save they make. `initiative`: added to
 * their initiative roll. Set to what a tier 1 hero had of each, on average, when stats still gave them; `toHit` since
 * set to 0 (2026-12-04) so that a hero's roll to hit lands in full about as often as an enemy fails its save against
 * them: d20 against an enemy's Defence, as d20 against 11 + its save (ENEMIES `defence` was raised by 4 with it).
 */
export const HERO_ROLLS = { toHit: 0, saveDc: 13, defence: 12, initiative: 2 } as const;

/** What a critical hit multiplies its damage by, before gear. */
export const CRIT_BASE = 1.75;

/** What a critical hit by `unit` multiplies its damage by: CRIT_BASE, and what a hero's gear adds to it (Unit `extras`). No stat moves it. */
export const critMultiplier = (unit: Pick<Unit, "extras">): number => CRIT_BASE + (unit.extras?.crit ?? 0);

/** What of the base damage a weak hit does (landing), and a blast one has saved against. */
export const WEAK_SHARE = 0.2;

/**
 * What each stat does for every hero, whatever they fight with, on how a blow lands (landing): `pct` percent of the
 * base damage of the ability the blow is from (its AbilityDef `damage`, before stats grow it; an enemy's, its
 * tier-1 damage) for every point, rounded down. So a strong blow and a weak one get as much of their size from it, at
 * every tier. One row a stat, so a stat's job is changed here alone. A thrown flask counts its own base damage (kit.ts ThrowableDef `damage`); a blow from neither has none.
 *
 * Set on 2026-12-02 to come to what each did before, a flat 1 for every so many points, at tier 1: against a base of
 * 5 for the bonuses (most heroes' everyday attacks) and 10 for the reductions (about what enemies' are). `weakSave` was
 * raised to `weakHit`'s on 2026-12-04, once a roll to hit and a save against a hero came to land weakly about as often.
 *
 * - `weakHit`: their attacks' weak hits do more (never past the lowest the attack could roll as a full hit).
 * - `weakSave`: enemies that save against their damage take more, as above.
 * - `dodge`: weak hits against them do less, down to nothing. `brace`: damage they have saved against does less.
 * - `crit`: their criticals do more, an attack's natural 20 and an enemy's natural 1 on its save alike.
 *
 * Vitality's is HP (progression.ts HP_PER_VIT). Enemies have no stats, so none of these.
 */
export const STAT_EDGES = {
  weakHit: { stat: "str", pct: 2 },
  weakSave: { stat: "int", pct: 2 },
  dodge: { stat: "agi", pct: 0.4 },
  brace: { stat: "wis", pct: 0.4 },
  crit: { stat: "dex", pct: 5 },
} as const satisfies Record<string, { stat: StatKey; pct: number }>;
export type StatEdge = keyof typeof STAT_EDGES;

/** The percentage of a blow's base damage `unit`'s stat gives it of this (STAT_EDGES), not rounded: 0 for one with no stats. */
export const statEdgePct = (unit: (Pick<Unit, "stats"> & { summon?: unknown; conditions?: readonly { kind: Condition }[] }) | undefined, edge: StatEdge): number =>
  // A called creature has no stats of its own (summon.ts calledAs): what it grows with is for its attacks and HP alone.
  unit?.stats && !unit.summon ? Math.max(0, statOf(unit, STAT_EDGES[edge].stat)) * STAT_EDGES[edge].pct : 0;

/** What `unit`'s stat gives it of this (STAT_EDGES) on a blow of `base` damage (its ability's, before growth), rounded down. */
export const statEdge = (unit: (Pick<Unit, "stats"> & { summon?: unknown }) | undefined, edge: StatEdge, base: number): number =>
  Math.floor((Math.max(0, base) * statEdgePct(unit, edge)) / 100 + 1e-9);

/** Steps of open ground 1 AP buys a hero, whatever their stats. */
export const HERO_STRIDE = 2;

/**
 * Steps of open ground 1 AP buys a hero: HERO_STRIDE. No stat moves it (Agility once did); it takes the stats so
 * that one could again without its callers changing.
 */
export function heroMove(_stats: Stats): number {
  return HERO_STRIDE;
}

/** A hero's Defence before their gear: HERO_ROLLS.defence. (A creature a hero calls has its own: kit.ts SUMMONS.) */
export const heroDefence = (): number => HERO_ROLLS.defence;

/** How far a range reaches either side of its average, as a share of it, unless one is given (rangeFor). */
export const RANGE_SPREAD = 0.25;

/**
 * The range that averages `amount` (to the nearest half; never under 1), reaching `spread` of it either way: 12 is
 * 9–15, 80 is 60–100. Nothing caps it, so it keeps its shape however big `amount` gets.
 */
export function rangeFor(amount: number, spread = RANGE_SPREAD): RollRange {
  const want = Math.max(1, amount);
  const min = Math.max(1, Math.round(want * (1 - spread)));
  return { min, max: Math.max(min, Math.round(want * 2) - min) };
}

/**
 * How fast every number on an enemy's abilities (damage, heals, what a stack of Bleeding or Burning takes a turn) grows
 * with its tier: this share of the number at tier 1, added for every tier past the first. Growth is a straight line, as
 * gear's is (gear/tuning.ts gearRating), so a strong blow stays stronger than a weak one at every tier. Set to keep pace
 * with a hero's HP in common gear of the same tier: measured on 2026-12-01, it grows by about 44% of their tier-1 HP a
 * tier (gear/tuning.ts GEAR_TUNING), so an enemy takes about as many blows to bring them down at every tier.
 */
export const TIER_GROWTH = 0.4;

/**
 * `base` (its tier-1 value) at `tier`, growing by TIER_GROWTH: 6 is 6 at tier 1, 27.6 at 10, 51.6 at 20. Tier 0 is a
 * step below tier 1 (3.6 there), never below nothing.
 */
export const scaled = (base: number, tier: number): number => Math.max(0, base * (1 + TIER_GROWTH * (Math.max(0, tier) - 1)));

/**
 * What a hero's stats add to an ability's damage, heal or shield: this share of its base for every point. An ability that
 * grows with two stats shares it out between them (kit.ts growsWith), so it is never worth more than one that grows with one.
 */
export const STAT_GROWTH = 0.05;

export const rangeAverage = (range: RollRange): number => (range.min + range.max) / 2;

/** "9–15"; a range of one number as just that number. `more`: added to both ends. */
export const rangeText = (range: RollRange, more = 0): string => (range.min === range.max ? `${range.min + more}` : `${range.min + more}–${range.max + more}`);

/** How a critical hit multiplies what is rolled: `true` by CRIT_BASE, or by the number given (critMultiplier). */
export type Crit = boolean | number;

/** Roll damage or healing, as rollShown does: just what it came to. */
export function rollRange(rng: Rng, range: RollRange, crit: Crit = false): number {
  return rollShown(rng, range, 0, crit).total;
}

/**
 * Roll damage or healing and keep what came up, for the log: a number in `range`, `more` added to it (whatever else the
 * blow adds), and what it all came to. A critical hit multiplies the lot. `mods`: what of `more` came from the moment
 * (Rolled `mods`), kept to be shown; those that add nothing are left out.
 */
export function rollShown(rng: Rng, range: RollRange, more = 0, crit: Crit = false, mods: RollMod[] = []): Rolled {
  const n = rng.int(range.min, range.max);
  const times = crit === true ? CRIT_BASE : crit || 1;
  const extra = crit ? Math.max(1, Math.round((n + more) * (times - 1))) : 0;
  const plus = more + extra;
  const shown = mods.filter((m) => m.n !== 0);
  return { min: range.min, max: range.max, n, plus, total: Math.max(0, n + plus), ...(extra > 0 ? { crit: extra } : {}), ...(shown.length > 0 ? { mods: shown } : {}) };
}

/**
 * How a roll says its attack or blast lands. To hit: a natural 20 is a critical, a hit lands in full, anything short is
 * a weak hit (Roll `weak`: only for a blow that does harm), and a natural 1 is nothing at all. A save goes the other way:
 * a natural 1 takes a critical, a failure all of it, a success only a weak one, and a natural 20 nothing.
 */
export function landing(roll: Roll): Landed {
  if (roll.kind === "save") return roll.ok ? (roll.kept === 20 ? "none" : "weak") : roll.kept === 1 ? "crit" : "full";
  return roll.ok ? (roll.crit ? "crit" : "full") : roll.weak ? "weak" : "none";
}

/** Whether it got through: in full or as a critical. */
export const gotThrough = (landed: Landed): boolean => landed === "full" || landed === "crit";

/** Damage that is no roll at all, as if rolled: always `n`. */
export const fixedRoll = (n: number): Rolled => ({ min: n, max: n, n, plus: 0, total: n });

/**
 * What `full` (a blow as it would land in full, everything in it) comes to landed as `landed`.
 *
 * A critical multiplies the whole of it by `times`. A weak one is rolled afresh, from WEAK_SHARE of its average, with
 * the same share of what was added to it. `more` and `less` are what stats then add and take away (STAT_EDGES): a weak
 * one is never raised past the least `full` could have rolled, nor lowered under nothing.
 */
export function rollLanded(rng: Rng, full: Rolled, landed: Exclude<Landed, "none">, by: LandedBy, o: { times?: number; more?: RollMod; less?: RollMod } = {}): Rolled {
  if (landed === "full") return full;
  const plusOf = (mods: RollMod[]) => mods.reduce((n, m) => n + m.n, 0);
  const done = (r: Omit<Rolled, "total" | "mods">, edges: RollMod[]): Rolled => {
    const mods = [...(landed === "weak" ? share : (full.mods ?? [])), ...edges].filter((m) => m.n !== 0);
    const plus = r.plus + plusOf(edges);
    return { ...r, plus, total: Math.max(0, r.n + plus), ...(mods.length > 0 ? { mods } : {}) };
  };
  const share = (full.mods ?? []).map((m) => ({ ...m, n: Math.trunc(m.n * WEAK_SHARE) }));
  if (landed === "crit") {
    const extra = Math.max(1, Math.round(full.total * ((o.times ?? CRIT_BASE) - 1)));
    return done({ min: full.min, max: full.max, n: full.n, plus: full.plus + extra, crit: extra }, o.more ? [o.more] : []);
  }
  const range = rangeFor(rangeAverage(full) * WEAK_SHARE);
  const n = rng.int(range.min, range.max);
  const plus = plusOf(share) + Math.trunc((full.plus - plusOf(full.mods ?? [])) * WEAK_SHARE);
  const raised = Math.max(0, Math.min(o.more?.n ?? 0, full.min + full.plus - n - plus));
  const lowered = Math.min(o.less?.n ?? 0, Math.max(0, n + plus + raised));
  return done({ ...range, n, plus, weak: by }, [...(o.more ? [{ ...o.more, n: raised }] : []), ...(o.less ? [{ ...o.less, n: -lowered }] : [])]);
}

/**
 * One d20 against a number to reach. A natural 20 always makes it and a natural 1 never does, on attacks and saves.
 * With advantage or disadvantage two are rolled, or with advantage `more.dice` for `more.why` (engine.ts moreDice).
 */
export function d20(rng: Rng, opts: Pick<Roll, "kind" | "id" | "target" | "label" | "bonus" | "vs" | "adv" | "mods" | "vsMods" | "advWhy" | "cancelled">, more?: { dice: number; why: string }): Roll {
  const many = opts.adv === 1 && more && more.dice > 2;
  const dice = Array.from({ length: opts.adv === 0 ? 1 : many ? more.dice : 2 }, () => rng.int(1, 20));
  const kept = opts.adv === 1 ? Math.max(...dice) : opts.adv === -1 ? Math.min(...dice) : dice[0];
  const total = kept + opts.bonus;
  const crit = opts.kind === "attack" && kept === 20;
  return { ...opts, d20: dice, kept, total, ok: reaches(opts.kind, kept, total, opts.vs), crit, ...(many ? { bestOf: more.why } : {}) };
}

/** Whether a d20 that showed `kept` and came to `total` makes it against `vs`: on an attack or a save a 20 always does and a 1 never. */
const reaches = (kind: Roll["kind"], kept: number, total: number, vs: number): boolean =>
  (kind === "attack" || kind === "save") && (kept === 20 || kept === 1) ? kept === 20 : total >= vs;

/** Something that made the difference to a roll (swingsOf). */
export interface Swing {
  /** Short names of what did it: the RollMods' names, or for advantage its reasons (Roll `advWhy`, maybe none). */
  names: string[];
  /** It went the roller's way: what did it helped them make the roll. False: it cost them the roll. */
  helped: boolean;
  /** No one of `names` would have turned it alone, but all of them together did. */
  between?: boolean;
  /** It was advantage or disadvantage: the die it dropped would have turned it. */
  adv?: boolean;
  /**
   * What it turned was a critical hit: advantage kept a 20 over a die that was not one (`helped`), or disadvantage
   * dropped a 20 (not), whether or not the blow would have landed all the same.
   */
  crit?: boolean;
}

/**
 * What made the difference to a roll: what of the moment (Roll `mods`, `vsMods`, `adv`) the roll would have come out
 * the other way without.
 *
 * Only what pushed the way it came out counts: on a roll made, what helped (its bonuses, and what lowered the number to
 * reach); on one missed, what hurt. Each is first taken away alone, and any that turns it on its own is named. Should
 * none, they are taken away all at once, and if that turns it they are named together (`between`): a 10 + 2 + 1
 * against 11 was made by the two between them, neither alone. Advantage or disadvantage made the difference if the die
 * it dropped would have, or if it was the difference between a critical hit and none (`crit`): that one can go the
 * other way from the rest, disadvantage costing a critical on a blow a bonus landed. Nothing for initiative, nor for a roll whose outcome was not its sum's (a Ghostsail Cloak's).
 */
export function swingsOf(roll: Roll): Swing[] {
  if (roll.kind === "initiative" || reaches(roll.kind, roll.kept, roll.total, roll.vs) !== roll.ok) return [];
  const turns = (kept: number, total: number, vs: number) => reaches(roll.kind, kept, total, vs) !== roll.ok;
  const out: Swing[] = [];
  // The numbers: each that pushed the way it went, as what taking it away would do to the total and to what was reached for.
  const way = roll.ok ? 1 : -1;
  const parts = [
    ...(roll.mods ?? []).filter((m) => m.n * way > 0).map((m) => ({ name: m.name, total: -m.n, vs: 0 })),
    ...(roll.vsMods ?? []).filter((m) => m.n * way < 0).map((m) => ({ name: m.name, total: 0, vs: -m.n })),
  ];
  const alone = parts.filter((p) => turns(roll.kept, roll.total + p.total, roll.vs + p.vs));
  if (alone.length > 0) out.push({ names: alone.map((p) => p.name), helped: roll.ok });
  else if (parts.length > 1 && turns(roll.kept, roll.total + parts.reduce((n, p) => n + p.total, 0), roll.vs + parts.reduce((n, p) => n + p.vs, 0))) {
    out.push({ names: parts.map((p) => p.name), helped: roll.ok, between: true });
  }
  // Advantage or disadvantage: the die it kept furthest from (the other of two), had it been the one kept.
  if (roll.adv !== 0 && roll.d20.length >= 2) {
    const other = roll.adv === 1 ? Math.min(...roll.d20) : Math.max(...roll.d20);
    const turned = turns(other, roll.total - roll.kept + other, roll.vs);
    // To hit, a 20 is a critical hit: one kept over a die that was not, or one dropped, turned that, if nothing else.
    const crit = roll.kind === "attack" && (other === 20) !== (roll.kept === 20);
    if (turned || crit) out.push({ names: roll.advWhy ?? [], helped: turned ? roll.ok : roll.kept === 20, adv: true, ...(crit ? { crit: true } : {}) });
  }
  return out;
}

/** The chance, 0 to 1, that an attack with this bonus reaches this Defence, with advantage on `dice` dice. For the tooltip, and for the enemy weighing its moves. */
export function hitChance(bonus: number, vs: number, adv: -1 | 0 | 1, dice = 2): number {
  // Faces that hit: a 20 always, a 1 never, the rest by the sum.
  let faces = 0;
  for (let face = 1; face <= 20; face++) if (face === 20 || (face !== 1 && face + bonus >= vs)) faces++;
  const p = faces / 20;
  return adv === 1 ? 1 - (1 - p) ** dice : adv === -1 ? p ** 2 : p;
}
