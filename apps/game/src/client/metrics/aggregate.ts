// The combat metrics page's sums (MetricsPage.tsx): the fights kept (server/metrics.ts), filtered, added up by group,
// and laid out as tables of columns, and as flat rows for a spreadsheet.
//
// Every column is a line in UNIT_COLUMNS or ABILITY_COLUMNS: what it adds up, and how its figure is made from the
// sums. A new figure is a new line there; the page, the sort and the CSV take it from that.

import type { AbilityTally, FightRecord, UnitTally } from "@gantt-quest/world";
import type { FightRow } from "../../server/metricsRow";

/** A unit's rank as a number: a hero's level, an enemy's tier (in records before version 2 an enemy's `level` was its tier). */
export const rankOf = (u: Pick<UnitTally, "side" | "level" | "tier">): number => (u.side === "enemy" ? (u.tier ?? u.level) : u.level);

/** A unit's rank as its rows write it: "L3" for a hero's level, "T3" for an enemy's tier. */
export const rankText = (u: Pick<UnitTally, "side" | "level" | "tier">): string => `${u.side === "enemy" ? "T" : "L"}${rankOf(u)}`;

/** How many rings out a fight's map paid its bounty as (in records before version 2, the zone's `tier`). */
export const ringsOf = (r: FightRecord): number | undefined => (r.v >= 2 ? r.zone.rings : (r.zone as { tier?: number }).tier);

export type { FightRow };

/** What the units' rows are put together by. */
export type Grouping = "class" | "classLevel" | "unit";

export interface Filters {
  /** Count fights played with a dev switch on (the sandbox, undying, AI off…). */
  flagged: boolean;
  /** Count fights played on code with changes not yet committed. */
  dirty: boolean;
  /** Which ends of a fight to count. */
  outcomes: ReadonlySet<string>;
  /** Fights on maps of these tiers only (inclusive); null: any. */
  minLevel: number | null;
  maxLevel: number | null;
  /** Each commit apart (its short hash before each group's name), to set one against another. */
  byCommit: boolean;
}

export const OUTCOMES = ["victory", "defeat", "fled", "unfinished"] as const;

export const DEFAULT_FILTERS: Filters = { flagged: false, dirty: true, outcomes: new Set(OUTCOMES), minLevel: null, maxLevel: null, byCommit: false };

export function keep(rows: readonly FightRow[], f: Filters): FightRow[] {
  return rows.filter(
    (r) =>
      (f.flagged || r.flags.length === 0) &&
      (f.dirty || !r.dirty) &&
      f.outcomes.has(r.outcome) &&
      (f.minLevel === null || r.level >= f.minLevel) &&
      (f.maxLevel === null || r.level <= f.maxLevel),
  );
}

/** A unit as one row reads it: the fight it was in, and how many rounds it was in it for. */
export interface Seen {
  fight: FightRow;
  unit: UnitTally;
  /** Rounds from the one it came in to the one it went down in (or the last). */
  rounds: number;
}

const roundsIn = (f: FightRecord, u: UnitTally) => Math.max(1, (u.downRound ?? f.rounds) - u.joinedRound + 1);

export function seenOf(rows: readonly FightRow[]): Seen[] {
  return rows.flatMap((fight) => fight.record.units.map((unit) => ({ fight, unit, rounds: roundsIn(fight.record, unit) })));
}

/** Who a unit is, for its row: by class or kind, with its level or tier, or (heroes) by name. */
export function groupKey(s: Seen, by: Grouping, byCommit: boolean, name: (side: string, kind: string) => string): { key: string; label: string } {
  const what = name(s.unit.side, s.unit.kind);
  const base =
    by === "class" ? { key: s.unit.kind, label: what }
    : by === "classLevel" ? { key: `${s.unit.kind}@${rankOf(s.unit)}`, label: `${what} ${rankText(s.unit)}` }
    : { key: `${s.unit.kind}#${s.unit.side === "hero" && !s.unit.summonedBy ? s.unit.name : s.unit.kind}`, label: s.unit.side === "hero" && !s.unit.summonedBy ? `${s.unit.name} (${what})` : what };
  if (!byCommit) return base;
  const c = s.fight.commit.slice(0, 7);
  return { key: `${s.fight.commit}|${base.key}`, label: `${c} ${base.label}` };
}

/** Everything a group's figures are made from: the units' tallies added up. */
export interface Sums {
  units: number;
  fights: number;
  rounds: number;
  turns: number;
  actions: number;
  apSpent: number;
  reactions: number;
  moved: number;
  dealt: number;
  critDealt: number;
  allyDamage: number;
  kills: number;
  taken: number;
  critTaken: number;
  weakDealt: number;
  weakTaken: number;
  unlaidTaken: number;
  absorbed: number;
  healingDone: number;
  overheal: number;
  healingTaken: number;
  shieldingDone: number;
  shieldingTaken: number;
  downs: number;
  revives: number;
  standing: number;
  fled: number;
  lostTurns: number;
  startHp: number;
  lowestHp: number;
  maxHp: number;
  attack: Required<UnitTally["attack"]>;
  defence: Required<UnitTally["defence"]>;
  saves: Required<UnitTally["saves"]>;
  shovesDone: number;
  shovesTaken: number;
  inflicted: Record<string, number>;
  received: Record<string, number>;
}

const zeroSums = (): Sums => ({
  units: 0, fights: 0, rounds: 0, turns: 0, actions: 0, apSpent: 0, reactions: 0, moved: 0, dealt: 0, critDealt: 0, allyDamage: 0, kills: 0, taken: 0, critTaken: 0,
  weakDealt: 0, weakTaken: 0, unlaidTaken: 0, absorbed: 0, healingDone: 0, overheal: 0, healingTaken: 0, shieldingDone: 0, shieldingTaken: 0, downs: 0, revives: 0, standing: 0, fled: 0, lostTurns: 0,
  startHp: 0, lowestHp: 0, maxHp: 0,
  attack: { made: 0, hit: 0, missed: 0, weak: 0, crit: 0, fumble: 0, adv: 0, dis: 0, bonusSum: 0, vsSum: 0 },
  defence: { against: 0, hitBy: 0, missedBy: 0, weakBy: 0, critBy: 0, bonusSum: 0 },
  saves: { rolled: 0, passed: 0, nat1: 0, nat20: 0, bonusSum: 0, vsSum: 0, forced: 0, forcedPassed: 0 },
  shovesDone: 0, shovesTaken: 0, inflicted: {}, received: {},
});

const addRecord = (to: Record<string, number>, from: Record<string, number>) => {
  for (const [k, n] of Object.entries(from)) to[k] = (to[k] ?? 0) + n;
};
/** Adds each number of `from` into `to`; one missing from `from` (a record from before it was kept) adds nothing. */
const addNums = <T extends Record<string, number>>(to: T, from: Partial<T>) => {
  for (const k of Object.keys(from) as (keyof T)[]) (to[k] as number) += (from[k] as number | undefined) ?? 0;
};

function addUnit(s: Sums, seen: Seen, fights: Set<string>): void {
  const u = seen.unit;
  s.units += 1;
  fights.add(seen.fight.id);
  s.fights = fights.size;
  s.rounds += seen.rounds;
  for (const k of ["turns", "actions", "apSpent", "reactions", "moved", "dealt", "critDealt", "allyDamage", "kills", "taken", "critTaken", "weakDealt", "weakTaken", "unlaidTaken", "absorbed", "healingDone", "overheal", "healingTaken", "shieldingDone", "shieldingTaken", "downs", "revives", "startHp", "lowestHp", "maxHp"] as const) s[k] += u[k] ?? 0;
  if (u.downRound === null && !u.fled) s.standing += 1;
  if (u.fled) s.fled += 1;
  s.lostTurns += Object.values(u.lostTurns ?? {}).reduce((a, b) => a + b, 0);
  addNums(s.attack, u.attack);
  addNums(s.defence, u.defence);
  addNums(s.saves, u.saves);
  s.shovesDone += u.shoves?.done ?? 0;
  s.shovesTaken += u.shoves?.taken ?? 0;
  addRecord(s.inflicted, u.inflicted ?? {});
  addRecord(s.received, u.received ?? {});
}

export interface Group {
  key: string;
  label: string;
  side: string;
  sums: Sums;
}

/** The units of one side, added up by group, the most seen first. */
export function groupUnits(seen: readonly Seen[], side: "hero" | "enemy", by: Grouping, byCommit: boolean, name: (side: string, kind: string) => string): Group[] {
  const groups = new Map<string, Group & { fightIds: Set<string> }>();
  for (const s of seen) {
    if (s.unit.side !== side) continue;
    const { key, label } = groupKey(s, by, byCommit, name);
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { key, label, side, sums: zeroSums(), fightIds: new Set() }));
    addUnit(g.sums, s, g.fightIds);
  }
  return [...groups.values()].map(({ fightIds: _, ...g }) => g).sort((a, b) => b.sums.units - a.sums.units || a.label.localeCompare(b.label));
}

const per = (n: number, d: number): number | null => (d > 0 ? n / d : null);

export type Format = "int" | "dec" | "pct";

export interface Column<S> {
  id: string;
  label: string;
  /** What it is, in a line (the column's tooltip). */
  title: string;
  value: (s: S) => number | null;
  fmt: Format;
}

/** The figures in a units' table, left to right. */
export const UNIT_COLUMNS: Column<Sums>[] = [
  { id: "units", label: "Seen", title: "Times one of this group was in a fight", value: (s) => s.units, fmt: "int" },
  { id: "fights", label: "Fights", title: "Fights one of this group was in", value: (s) => s.fights, fmt: "int" },
  { id: "dmgFight", label: "Dmg/fight", title: "HP taken off the other side, a fight", value: (s) => per(s.dealt, s.units), fmt: "dec" },
  { id: "dmgRound", label: "Dmg/round", title: "HP taken off the other side, a round in the fight", value: (s) => per(s.dealt, s.rounds), fmt: "dec" },
  { id: "dmgTurn", label: "Dmg/turn", title: "HP taken off the other side, a turn taken", value: (s) => per(s.dealt, s.turns), fmt: "dec" },
  { id: "critShare", label: "Crit dmg %", title: "Share of its damage that came on crits", value: (s) => per(s.critDealt, s.dealt), fmt: "pct" },
  { id: "weakShare", label: "Weak dmg %", title: "Share of its damage that landed weakly (attacks that missed their roll, saves made against it)", value: (s) => per(s.weakDealt, s.dealt), fmt: "pct" },
  { id: "hit", label: "Hit %", title: "Attack rolls that made their roll (crits among them)", value: (s) => per(s.attack.hit, s.attack.made), fmt: "pct" },
  { id: "weak", label: "Weak hit %", title: "Attack rolls that missed their roll but still landed a weak hit", value: (s) => per(s.attack.weak, s.attack.made), fmt: "pct" },
  { id: "crit", label: "Crit %", title: "Attack rolls that crit", value: (s) => per(s.attack.crit, s.attack.made), fmt: "pct" },
  { id: "fumble", label: "Nat 1 %", title: "Attack rolls that came up 1", value: (s) => per(s.attack.fumble, s.attack.made), fmt: "pct" },
  { id: "apTurn", label: "AP/turn", title: "AP it spent, a turn it began (kept since tally version 4: older fights count as none)", value: (s) => per(s.apSpent, s.turns), fmt: "dec" },
  { id: "attacks", label: "Attacks/turn", title: "Attack rolls made, a turn", value: (s) => per(s.attack.made, s.turns), fmt: "dec" },
  { id: "toHit", label: "To hit", title: "Average bonus on its attack rolls", value: (s) => per(s.attack.bonusSum, s.attack.made), fmt: "dec" },
  { id: "defFaced", label: "Def faced", title: "Average Defence its attacks had to reach", value: (s) => per(s.attack.vsSum, s.attack.made), fmt: "dec" },
  { id: "adv", label: "Adv %", title: "Attack rolls made with advantage", value: (s) => per(s.attack.adv, s.attack.made), fmt: "pct" },
  { id: "dis", label: "Dis %", title: "Attack rolls made with disadvantage", value: (s) => per(s.attack.dis, s.attack.made), fmt: "pct" },
  { id: "kills", label: "Kills/fight", title: "Of the other side brought down, a fight", value: (s) => per(s.kills, s.units), fmt: "dec" },
  { id: "takenFight", label: "Taken/fight", title: "HP lost, a fight", value: (s) => per(s.taken, s.units), fmt: "dec" },
  { id: "takenRound", label: "Taken/round", title: "HP lost, a round in the fight", value: (s) => per(s.taken, s.rounds), fmt: "dec" },
  { id: "critTaken", label: "Crit taken %", title: "Share of the HP it lost that came on crits", value: (s) => per(s.critTaken, s.taken), fmt: "pct" },
  { id: "unlaidTaken", label: "Unlaid taken %", title: "Share of the HP it lost to harm over time nobody laid (the map's own ground), so nobody has it as dealt (kept since tally version 4)", value: (s) => per(s.unlaidTaken, s.taken), fmt: "pct" },
  { id: "weakTaken", label: "Weak taken %", title: "Share of the HP it lost that landed weakly (attacks that missed their roll, saves it made)", value: (s) => per(s.weakTaken, s.taken), fmt: "pct" },
  { id: "dodge", label: "Missed by %", title: "Attack rolls at it that missed their roll (weak hits among them)", value: (s) => per(s.defence.missedBy, s.defence.against), fmt: "pct" },
  { id: "weakBy", label: "Weak hit by %", title: "Attack rolls at it that missed their roll but still landed a weak hit", value: (s) => per(s.defence.weakBy, s.defence.against), fmt: "pct" },
  { id: "critBy", label: "Crit by %", title: "Attack rolls at it that crit", value: (s) => per(s.defence.critBy, s.defence.against), fmt: "pct" },
  { id: "against", label: "Attacked/round", title: "Attack rolls made at it, a round", value: (s) => per(s.defence.against, s.rounds), fmt: "dec" },
  { id: "hitAgainst", label: "Hit vs it", title: "Average bonus of the attack rolls made at it", value: (s) => per(s.defence.bonusSum, s.defence.against), fmt: "dec" },
  { id: "absorbed", label: "Shield took/fight", title: "Damage its shield (Bolstered) took instead of HP, a fight", value: (s) => per(s.absorbed, s.units), fmt: "dec" },
  { id: "save", label: "Save %", title: "Saves it made (taking a weak share of any damage, or none on a natural 20)", value: (s) => per(s.saves.passed, s.saves.rolled), fmt: "pct" },
  { id: "saveNat20", label: "Save nat 20 %", title: "Its saves that came up 20, taking nothing", value: (s) => per(s.saves.nat20, s.saves.rolled), fmt: "pct" },
  { id: "saveNat1", label: "Save nat 1 %", title: "Its saves that came up 1, taking a critical", value: (s) => per(s.saves.nat1, s.saves.rolled), fmt: "pct" },
  { id: "saveBonus", label: "Save bonus", title: "Average bonus on its saves", value: (s) => per(s.saves.bonusSum, s.saves.rolled), fmt: "dec" },
  { id: "dcFaced", label: "DC faced", title: "Average difficulty of the saves it rolled", value: (s) => per(s.saves.vsSum, s.saves.rolled), fmt: "dec" },
  { id: "forced", label: "Saves forced", title: "Saves it made others roll", value: (s) => s.saves.forced, fmt: "int" },
  { id: "forcedFail", label: "Forced fail %", title: "Of the saves it forced, those failed", value: (s) => per(s.saves.forced - s.saves.forcedPassed, s.saves.forced), fmt: "pct" },
  { id: "healFight", label: "Healed/fight", title: "HP it healed, a fight", value: (s) => per(s.healingDone, s.units), fmt: "dec" },
  { id: "overheal", label: "Overheal %", title: "Of its healing, what would have gone past full", value: (s) => per(s.overheal, s.healingDone + s.overheal), fmt: "pct" },
  { id: "healedFight", label: "Heal recv/fight", title: "HP healed on it, a fight", value: (s) => per(s.healingTaken, s.units), fmt: "dec" },
  { id: "shieldFight", label: "Shield/fight", title: "Shield (Bolstered) points it gave, a fight", value: (s) => per(s.shieldingDone, s.units), fmt: "dec" },
  { id: "shieldRecv", label: "Shield recv/fight", title: "Shield points given to it, a fight", value: (s) => per(s.shieldingTaken, s.units), fmt: "dec" },
  { id: "ally", label: "Ally dmg/fight", title: "HP it took off its own side, a fight", value: (s) => per(s.allyDamage, s.units), fmt: "dec" },
  { id: "turns", label: "Turns/fight", title: "Turns it began, a fight", value: (s) => per(s.turns, s.units), fmt: "dec" },
  { id: "rounds", label: "Rounds alive", title: "Rounds from coming in to going down (or the end), on average", value: (s) => per(s.rounds, s.units), fmt: "dec" },
  { id: "lost", label: "Lost turns", title: "Turns lost to Stunned and the like", value: (s) => s.lostTurns, fmt: "int" },
  { id: "downs", label: "Downs/fight", title: "Times it went down, a fight", value: (s) => per(s.downs, s.units), fmt: "dec" },
  { id: "standing", label: "Standing %", title: "Still standing when the fight ended", value: (s) => per(s.standing, s.units), fmt: "pct" },
  { id: "lowHp", label: "Lowest HP %", title: "Its lowest HP in the fight, as a share of its most, on average", value: (s) => per(s.lowestHp, s.maxHp), fmt: "pct" },
  { id: "maxHp", label: "Max HP", title: "Its most HP, on average", value: (s) => per(s.maxHp, s.units), fmt: "dec" },
  { id: "moved", label: "Moved/turn", title: "Hexes walked in the fight, a turn", value: (s) => per(s.moved, s.turns), fmt: "dec" },
  { id: "shoves", label: "Shoves", title: "Times it shoved or pulled someone", value: (s) => s.shovesDone, fmt: "int" },
];

/** The same figures, read off a group's sums: the units' tables. */
export const GROUP_COLUMNS: Column<Group>[] = UNIT_COLUMNS.map((c) => ({ ...c, value: (g: Group) => c.value(g.sums) }));

/** One ability's sums, for one group. `groupDealt`: the whole group's damage, for its share. */
export interface AbilityRow {
  key: string;
  label: string;
  group: string;
  groupLabel: string;
  side: string;
  units: number;
  groupDealt: number;
  a: AbilityTally;
}

const zeroAbility = (name: string): AbilityTally => ({
  name, uses: 0, attacks: 0, hits: 0, misses: 0, weak: 0, crits: 0, fumbles: 0, damage: 0, critDamage: 0, instances: 0, weakDamage: 0, weakInstances: 0, biggest: 0, rolled: 0, absorbed: 0,
  allyDamage: 0, healing: 0, overheal: 0, shielding: 0, saves: 0, saved: 0, kills: 0, conditions: {},
});

/** Every ability of one side, added up by group, the most used first. */
export function groupAbilities(seen: readonly Seen[], side: "hero" | "enemy", by: Grouping, byCommit: boolean, name: (side: string, kind: string) => string): AbilityRow[] {
  const rows = new Map<string, AbilityRow>();
  const units = new Map<string, number>();
  const dealt = new Map<string, number>();
  for (const s of seen) {
    if (s.unit.side !== side) continue;
    const g = groupKey(s, by, byCommit, name);
    units.set(g.key, (units.get(g.key) ?? 0) + 1);
    dealt.set(g.key, (dealt.get(g.key) ?? 0) + s.unit.dealt);
    for (const [id, a] of Object.entries(s.unit.abilities ?? {})) {
      const key = `${g.key}::${id}`;
      let row = rows.get(key);
      if (!row) rows.set(key, (row = { key: id, label: a.name, group: g.key, groupLabel: g.label, side, units: 0, groupDealt: 0, a: zeroAbility(a.name) }));
      const t = row.a;
      for (const k of ["uses", "attacks", "hits", "misses", "weak", "crits", "fumbles", "damage", "critDamage", "instances", "weakDamage", "weakInstances", "rolled", "absorbed", "allyDamage", "healing", "overheal", "shielding", "saves", "saved", "kills"] as const) t[k] += a[k] ?? 0;
      t.biggest = Math.max(t.biggest, a.biggest ?? 0);
      addRecord(t.conditions, a.conditions ?? {});
    }
  }
  for (const row of rows.values()) {
    row.units = units.get(row.group) ?? 0;
    row.groupDealt = dealt.get(row.group) ?? 0;
  }
  return [...rows.values()].sort((a, b) => a.groupLabel.localeCompare(b.groupLabel) || b.a.uses - a.a.uses || b.a.damage - a.a.damage);
}

/** The figures in an abilities table, left to right. */
export const ABILITY_COLUMNS: Column<AbilityRow>[] = [
  { id: "uses", label: "Uses", title: "Times it was used", value: (r) => r.a.uses, fmt: "int" },
  { id: "usesFight", label: "Uses/fight", title: "Times it was used, a fight one of the group was in", value: (r) => per(r.a.uses, r.units), fmt: "dec" },
  { id: "damage", label: "Damage", title: "HP it took off the other side, in all (over time too)", value: (r) => r.a.damage, fmt: "int" },
  { id: "share", label: "Dmg share %", title: "Of all the group's damage, what this did", value: (r) => per(r.a.damage, r.groupDealt), fmt: "pct" },
  { id: "dmgUse", label: "Dmg/use", title: "HP it took off the other side, a use", value: (r) => per(r.a.damage, r.a.uses), fmt: "dec" },
  { id: "dmgHit", label: "Dmg/hit", title: "HP a full or critical hit that did harm took (weak landings left out)", value: (r) => per(r.a.damage - (r.a.weakDamage ?? 0), r.a.instances - (r.a.weakInstances ?? 0)), fmt: "dec" },
  { id: "weakHit", label: "Weak dmg/hit", title: "HP a weak landing that did harm took (an attack that missed its roll, a save made)", value: (r) => per(r.a.weakDamage ?? 0, r.a.weakInstances ?? 0), fmt: "dec" },
  { id: "biggest", label: "Biggest", title: "The most HP one hit took", value: (r) => r.a.biggest, fmt: "int" },
  { id: "hits", label: "Hits/use", title: "Hits that did harm, weak ones among them, a use (more than 1: it hits several)", value: (r) => per(r.a.instances, r.a.uses), fmt: "dec" },
  { id: "hit", label: "Hit %", title: "Its attack rolls that made their roll (crits among them)", value: (r) => per(r.a.hits, r.a.attacks), fmt: "pct" },
  { id: "weak", label: "Weak hit %", title: "Its attack rolls that missed their roll but still landed a weak hit", value: (r) => per(r.a.weak ?? 0, r.a.attacks), fmt: "pct" },
  { id: "crit", label: "Crit %", title: "Its attack rolls that crit", value: (r) => per(r.a.crits, r.a.attacks), fmt: "pct" },
  { id: "critShare", label: "Crit dmg %", title: "Share of its damage that came on crits", value: (r) => per(r.a.critDamage, r.a.damage), fmt: "pct" },
  { id: "weakShare", label: "Weak dmg %", title: "Share of its damage that landed weakly", value: (r) => per(r.a.weakDamage ?? 0, r.a.damage), fmt: "pct" },
  { id: "rolled", label: "Rolled/hit", title: "What was rolled for it, a full or critical hit (before shields, guards and overkill)", value: (r) => per(r.a.rolled, r.a.instances - (r.a.weakInstances ?? 0)), fmt: "dec" },
  { id: "absorbed", label: "Shields took", title: "Of what it dealt, what shields (Bolstered) took", value: (r) => r.a.absorbed, fmt: "int" },
  { id: "saves", label: "Saves forced", title: "Saves it made others roll", value: (r) => r.a.saves, fmt: "int" },
  { id: "saveFail", label: "Save fail %", title: "Of the saves it forced, those failed", value: (r) => per(r.a.saves - r.a.saved, r.a.saves), fmt: "pct" },
  { id: "healing", label: "Healing", title: "HP it healed", value: (r) => r.a.healing, fmt: "int" },
  { id: "healUse", label: "Heal/use", title: "HP it healed, a use", value: (r) => per(r.a.healing, r.a.uses), fmt: "dec" },
  { id: "overheal", label: "Overheal %", title: "Of its healing, what would have gone past full", value: (r) => per(r.a.overheal, r.a.healing + r.a.overheal), fmt: "pct" },
  { id: "shielding", label: "Shield/use", title: "Shield (Bolstered) points it gave, a use", value: (r) => per(r.a.shielding, r.a.uses), fmt: "dec" },
  { id: "kills", label: "Kills", title: "Of the other side it brought down", value: (r) => r.a.kills, fmt: "int" },
  { id: "ally", label: "Ally dmg", title: "HP it took off its own side", value: (r) => r.a.allyDamage, fmt: "int" },
];

export function format(n: number | null, fmt: Format): string {
  if (n === null || !Number.isFinite(n)) return "";
  if (fmt === "pct") return `${(n * 100).toFixed(1)}%`;
  if (fmt === "dec") return Number.isInteger(n) ? String(n) : n.toFixed(2);
  return String(Math.round(n));
}

// ---------- export ----------

const cell = (v: unknown): string => {
  const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(head: readonly string[], rows: readonly (readonly unknown[])[]): string {
  return [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** A table as it stands on the page, its figures as numbers (a share as a fraction). */
export function tableCsv<S>(lead: { label: string; value: (r: S) => string }[], columns: readonly Column<S>[], rows: readonly S[]): string {
  return toCsv([...lead.map((l) => l.label), ...columns.map((c) => c.label)], rows.map((r) => [...lead.map((l) => l.value(r)), ...columns.map((c) => c.value(r))]));
}

/** The fight's own columns, on every flat row. */
const FIGHT_HEAD = ["fight", "recorded_at", "commit", "branch", "dirty", "environment", "zone", "map_tier", "map_rings", "outcome", "rounds", "heroes", "enemies", "flags"];
const fightCells = (f: FightRow) => [f.id, new Date(f.recordedAt).toISOString(), f.commit, f.branch, f.dirty, f.environment, f.zone, f.level, ringsOf(f.record), f.outcome, f.rounds, f.heroes, f.enemies, f.flags.join(" ")];

/**
 * Every number of a unit's tally, flattened: `attack.hit`, `saves.forced`, `stats.str`, `baseStats.vit`. Each piece of
 * gear gets its own columns too (`gear.main_hand.ref`, `.rarity`, `.tier`), and the whole of it stays in `gear` as JSON,
 * as the records by kind do.
 */
function flatUnit(u: UnitTally): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(u)) {
    if (k === "abilities") continue;
    if (v && typeof v === "object" && !Array.isArray(v) && ["attack", "defence", "saves", "shoves", "stats", "baseStats"].includes(k)) {
      for (const [k2, v2] of Object.entries(v)) out[`${k}.${k2}`] = v2;
    } else out[k] = v;
  }
  for (const [slot, piece] of Object.entries(u.gear ?? {})) {
    out[`gear.${slot}.ref`] = piece.ref;
    out[`gear.${slot}.rarity`] = piece.rarity;
    out[`gear.${slot}.tier`] = piece.tier;
  }
  return out;
}

/** A hero as the companion columns name them: "Bo (qa_paladin L3)". */
const who = (u: { name: string; kind: string; level: number }) => `${u.name} (${u.kind} L${u.level})`;

/**
 * Who a hero had with them: the other heroes in the fight (creatures called in left out), how many heroes were in it,
 * those of them the same player played (their account's party), and the heroes on the map who were not in it.
 * Blank for an enemy, and for a creature called in.
 */
const COMPANION_HEAD = ["allies_in_fight", "heroes_in_fight", "same_player", "crew_not_in_fight"];
function companionCells(f: FightRow, u: UnitTally): unknown[] {
  if (u.side !== "hero" || u.summonedBy) return COMPANION_HEAD.map(() => null);
  const heroes = f.record.units.filter((o) => o.side === "hero" && !o.summonedBy);
  const others = heroes.filter((o) => o.id !== u.id);
  const sameParty = u.party ? others.filter((o) => o.party === u.party) : [];
  const away = (f.record.crew ?? []).filter((c) => !c.inFight && c.id !== u.id);
  return [others.map(who).join("; "), heroes.length, sameParty.map(who).join("; "), away.map(who).join("; ")];
}

/** One row a unit a fight: for a spreadsheet. */
export function unitsCsv(rows: readonly FightRow[]): string {
  const flat = rows.flatMap((f) => f.record.units.map((u) => ({ f, raw: u, u: flatUnit(u), rounds: roundsIn(f.record, u) })));
  const keys = [...new Set(flat.flatMap((r) => Object.keys(r.u)))];
  return toCsv([...FIGHT_HEAD, "rounds_alive", ...COMPANION_HEAD, ...keys], flat.map((r) => [...fightCells(r.f), r.rounds, ...companionCells(r.f, r.raw), ...keys.map((k) => r.u[k])]));
}

const ABILITY_KEYS = ["uses", "attacks", "hits", "misses", "weak", "crits", "fumbles", "damage", "critDamage", "instances", "weakDamage", "weakInstances", "biggest", "rolled", "absorbed", "allyDamage", "healing", "overheal", "shielding", "saves", "saved", "kills", "conditions"] as const;

/** One row a unit's ability a fight: for a spreadsheet. Each row has the unit's stats and gear, as its Units CSV row does. */
export function abilitiesCsv(rows: readonly FightRow[]): string {
  const flat = rows.flatMap((f) => f.record.units.map((u) => ({ f, u, kit: kitOf(flatUnit(u)) })));
  const kitKeys = [...new Set(flat.flatMap((r) => Object.keys(r.kit)))].sort();
  const out: unknown[][] = [];
  for (const { f, u, kit } of flat)
    for (const [id, a] of Object.entries(u.abilities ?? {}))
      out.push([...fightCells(f), u.id, u.side, u.kind, u.name, rankOf(u), id, a.name, ...ABILITY_KEYS.map((k) => a[k]), ...companionCells(f, u), ...kitKeys.map((k) => kit[k])]);
  return toCsv([...FIGHT_HEAD, "unit", "side", "kind", "name", "level_or_tier", "ability", "ability_name", ...ABILITY_KEYS, ...COMPANION_HEAD, ...kitKeys], out);
}

/** Of a unit's flat row, what it fought with: its stats, with and without gear, and its gear piece by piece. */
const kitOf = (flat: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(flat).filter(([k]) => /^(stats|baseStats|gear)\./.test(k) || k === "fed" || k === "devKit" || k === "boss"));
