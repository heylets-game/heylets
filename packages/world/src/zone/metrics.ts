// Combat metrics: a tally of everything done in a fight, kept for tuning the numbers.
//
// The reducer folds each step's events into the fight's tally as it goes (stepZone calls tallyStep). The tally lives
// on the state (`ZoneState.tally`), so it outlasts a room's hibernation, and is never sent to a client (zoneView).
// When the fight is over, the whole of it is handed to the server as a `metrics` effect (FightRecord), which keeps it
// for the dev tools' metrics page, tagged with the commit it was played on.
//
// Everything here is read off the events alone (plus each unit as it stands when it comes into the fight), so any
// new ability, enemy, condition or piece of gear is counted with no change to this file: it is keyed by what the
// events call it. What the events do not say outright is worked out from their order:
//
// - Whose an attack roll is, and for what: the roll says who and at whom, and the `hit` or `miss` that follows from
//   the same roller says what it was (an ability id, an enemy ability id, `throw:<item>`, `shove`).
// - Who forced a save, put on a condition, or gave a shield: whoever used something last in the step (`used`), until
//   a new turn begins (the reducer notes where each turn began: `begun`). Turn-start effects are nobody's.
// - Who dealt damage or healing over time: whoever put the condition on (as above), or laid the ground (its `by`).
//   A condition in stacks is credited stack by stack, each stack its maker's. Bleeding's and Burning's each take their
//   own amount: the engine says which stacks a `condition` laid (`laid`, their ids) and which a tick came from, with
//   what each would take (`parts`), and the tick is shared out by that. Drowning's are all alike: the engine says how
//   many a `condition` laid (`added`), they all go at once, so the ones ticking are the newest `stacks` of them, with
//   an equal share each. `from` is what laid them when it was not whoever is acting (the ground, a curse). A stack
//   laid on someone else's lengthens theirs, but they stay theirs: only the new one is its maker's. (A ground stack
//   made hotter by someone else's fire is theirs from then on.)
// - Who laid the ground: whoever used something last when the `surface` event told of it.
// - Who killed whom: whoever last harmed them before they went down.
//
// A record is one fight. Read across many of them (the dev tools' metrics page), it says how hard each hero hits
// with each ability, how often each enemy kind lands its blows, how many turns it lasts, and so on.

import { posKey, type HexPos, type Stats } from "@heylets/core";
import { ENEMIES } from "../content";
import type { WornPiece } from "../gear/outfit";
import type { Roll, Unit, ZoneEvent, ZoneState } from "./types";

/**
 * Bumped when the shape of a record changes, so old records can be read for what they are. 2: enemies went by tier,
 * not level: a unit's `tier` and the zone's `tier` and `rings` (in 1, the zone's `level` was its tier, its `tier` its
 * rings, and an enemy's `level` its tier). 3: weak hits and saves' natural 1s and 20s are counted (`weak`, `weakBy`,
 * `weakDamage`, `weakInstances`, `weakDealt`, `weakTaken`, `nat1`, `nat20`), and `rolled` leaves weak landings out.
 * Before 3 an attack that missed did nothing and a save made took half; a record of 2 has none of these, and reads as 0.
 * 4: AP spent (`apSpent`) and harm over time nobody laid (`unlaidTaken`) are counted; a record of 3 has neither.
 */
export const TALLY_VERSION = 4;

/** What one unit did with one thing: an ability, an enemy ability, a common action, a throw, or harm over time (`dot:<kind>`). */
export interface AbilityTally {
  /** Its name as the game showed it (the `used` event's), or its key where it was never named. */
  name: string;
  /** Times it was used (a reaction or a second part of an earlier use is no new use). */
  uses: number;
  /**
   * Attack rolls made with it, and how they went. `hits`: made its roll (crits among them). `misses`: did not, `weak`
   * of them still landing a weak hit (rules.ts landing). `fumbles`: a natural 1, which does nothing.
   */
  attacks: number;
  hits: number;
  misses: number;
  weak?: number;
  crits: number;
  fumbles: number;
  /** HP it took off the other side, and how much of that came on crits. `instances`: separate hits that did harm. */
  damage: number;
  critDamage: number;
  instances: number;
  /** Of `damage` and `instances`, what landed weakly: an attack that missed its roll, or a target that saved (the roll's `weak`). */
  weakDamage?: number;
  weakInstances?: number;
  /** The most HP one hit of it took. */
  biggest: number;
  /** What was rolled for it on the full and critical hits where damage was rolled, before shields, guards and overkill (weak landings left out). */
  rolled: number;
  /** Of the harm it dealt, what the targets' shields (Bolstered) took instead of HP. */
  absorbed: number;
  /** HP it took off the user's own side. */
  allyDamage: number;
  /** HP it healed, and what it would have healed past full (from the roll where there was one). */
  healing: number;
  overheal: number;
  /** Shield (Bolstered) points it gave. */
  shielding: number;
  /** Saves it forced, and how many of them were made. */
  saves: number;
  saved: number;
  /** Units it brought down. */
  kills: number;
  /** Conditions it put on, by kind: each time one was put on or lengthened. */
  conditions: Record<string, number>;
}

/** What one unit did and had done to it in one fight. */
export interface UnitTally {
  id: string;
  side: Unit["side"];
  name: string;
  /** A hero's class, an enemy's kind. */
  kind: string;
  /** A hero's level; 0 on an enemy (records from before version 2: its tier). */
  level: number;
  /** An enemy's tier (version 2 on). */
  tier?: number;
  maxHp: number;
  /** Natural armor, in records from before a creature a hero calls had a Defence of its own. No longer kept. */
  armor?: number;
  /** A hero's stats as they fought with them: with gear and today's meal. */
  stats?: Unit["stats"];
  /** A hero's stats without gear or meal, and the pub meal they ate today (PUB_MENU id). */
  baseStats?: Stats;
  fed?: string;
  /**
   * What a hero wore, by slot, shown or hidden: the piece's ref and rarity, and (records kept since) its name, tier,
   * stats and trait. A hero in a dev kit has only what is drawn on them.
   */
  gear?: Record<string, { ref: string; rarity: string } & Partial<Omit<WornPiece, "slot" | "ref" | "rarity">>>;
  /** A dev kit (dev tools): their level, stats and weapon set by hand, not by what they brought. */
  devKit?: boolean;
  /** An enemy kind that is a boss (EnemyDef `boss`). */
  boss?: boolean;
  traits?: Unit["traits"];
  passives?: Unit["passives"];
  abilitiesKnown: string[];
  /** A creature called into the fight: who called it. */
  summonedBy?: string;
  /** A stand-in crewmate (or another of a player's party): the player who played it. */
  controller?: string;
  /** One of several heroes a single player plays together (Unit.party): the party's key, the same for each of them. */
  party?: string;
  /** The round it came into the fight; the round it last went down (null: standing at the end). */
  joinedRound: number;
  downRound: number | null;
  /** HP as it came in, at its lowest, and at the end (before the end of the fight made heroes whole). */
  startHp: number;
  lowestHp: number;
  endHp: number;
  /** Turns it began, and its initiative. */
  turns: number;
  initiative: number | null;
  /** Turns lost, by what took them (Stunned, Frozen…). */
  lostTurns: Record<string, number>;
  /** Things used (every `used`), reactions taken, hexes walked in the fight. */
  actions: number;
  /**
   * AP it spent in the fight, on anything (abilities, common actions, items, movement): read off its budget before and
   * after each thing it did, not off the events. AP it lost (getting up, Reeling, choking) is not spent. (Version 4 on.)
   */
  apSpent?: number;
  reactions: number;
  moved: number;
  downs: number;
  revives: number;
  fled: boolean;
  /** HP taken off the other side, how much of it on crits, and off its own side. */
  dealt: number;
  critDealt: number;
  allyDamage: number;
  kills: number;
  /** HP lost, how much on crits, and what its shield took instead. */
  taken: number;
  critTaken: number;
  /** Of `dealt` and `taken`, what landed weakly (a missed attack roll, or a save made). */
  weakDealt?: number;
  weakTaken?: number;
  absorbed: number;
  /**
   * Of `taken`, what harm over time nobody laid did, so nobody has it as dealt: the map's own ground (a lava field,
   * fire that was there before the fight) and stacks of it, or a condition put on before the tally began. (Version 4 on.)
   */
  unlaidTaken?: number;
  /** What its HP was taken by: the attacker's kind (an enemy kind, a hero's class) or the harm (`dot:burning`, `fall`). */
  takenFrom: Record<string, number>;
  healingDone: number;
  overheal: number;
  healingTaken: number;
  shieldingDone: number;
  shieldingTaken: number;
  /** Attack rolls it made: hit, missed (`weak` of them a weak hit), crits, natural 1s, with advantage or disadvantage, and the sums of its bonus and the Defence faced. */
  attack: { made: number; hit: number; missed: number; weak?: number; crit: number; fumble: number; adv: number; dis: number; bonusSum: number; vsSum: number };
  /** Attack rolls made at it: hit by, missed by (`weakBy` of them a weak hit), crits taken, and the sum of the bonuses rolled against it. */
  defence: { against: number; hitBy: number; missedBy: number; weakBy?: number; critBy: number; bonusSum: number };
  /**
   * Saves it rolled (passed, the natural 1s that take a critical and the natural 20s that take nothing, and the sums of
   * its bonus and the difficulty), and saves it forced on others.
   */
  saves: { rolled: number; passed: number; nat1?: number; nat20?: number; bonusSum: number; vsSum: number; forced: number; forcedPassed: number };
  /** Conditions it put on others (and on itself), and that were put on it, by kind. */
  inflicted: Record<string, number>;
  received: Record<string, number>;
  shoves: { done: number; taken: number };
  /** By what it did it (AbilityTally's key). */
  abilities: Record<string, AbilityTally>;
}

/** One fight as it is read back, with the columns the server keeps beside its record: shared by the Worker, the command line and the metrics page. */
export interface FightRow {
  id: string;
  recordedAt: number;
  commit: string;
  branch: string | null;
  dirty: boolean;
  build: string;
  environment: string;
  zone: string;
  crewId: string | null;
  outcome: string;
  rounds: number;
  level: number;
  heroes: number;
  enemies: number;
  flags: string[];
  version: number;
  record: FightRecord;
}

/** One fight, from its start to its end: what the server keeps. */
export interface FightRecord {
  v: number;
  /** `unfinished`: it was still on when another began, or the encounter went with no end told (a dev switch). */
  outcome: "victory" | "defeat" | "fled" | "unfinished";
  rounds: number;
  /**
   * `tier`: what its enemies were put at. `rings`: on a map the atlas made, how many rings out from the Harbor its
   * bounty is paid as. (Before version 2, these were `level` and `tier`.)
   */
  zone: { code: string; tier: number; rings?: number; biome: string; size: string; party: number; sizedFor: number; site?: string; voyage: boolean; delve: boolean };
  /** Dev switches that were on at any point of it: a fight under any of these is no fair sample. */
  flags: string[];
  units: UnitTally[];
  /**
   * Every hero on the map as the fight ended, in it or not (creatures called into it left out): who the players had
   * with them. Records kept before this have none; their heroes in the fight are among `units`.
   */
  crew?: CrewMember[];
}

/** A hero on the map at a fight's end: who, of what class and level, whose party, and whether they were in the fight. */
export interface CrewMember {
  id: string;
  name: string;
  kind: string;
  level: number;
  party?: string;
  controller?: string;
  inFight: boolean;
}

/** Who did the last thing in a step, and with what: what saves, conditions and shields after it are credited to. */
interface Doer {
  actor: string;
  key: string;
}

/** The running tally on the state, while a fight is on. */
export interface FightTally {
  v: number;
  rounds: number;
  flags: string[];
  units: Record<string, UnitTally>;
  /** Shield points each unit has now, as the events have told them: so a new shield's gain is known. */
  shield: Record<string, number>;
  /** Who put each harm (or healing) over time on whom, by `<target>|<kind>`. */
  over: Record<string, Doer>;
  /** A condition in stacks: whose each stack on a unit is, oldest first, by `<target>|<kind>` (null: nobody's). */
  stacks?: Record<string, (Doer | null)[]>;
  /** Bleeding and Burning: whose each stack on a unit is, by `<target>|<kind>|<stack id>` (null: nobody's). */
  dots?: Record<string, Doer | null>;
  /** Who laid the ground on each hex (posKey), with what, as the `surface` events told of it. */
  ground?: Record<string, Doer>;
  /** Who last harmed each unit, and with what: theirs is the kill. */
  lastHarm: Record<string, Doer>;
  /** What each unit's HP is now, by the events. */
  hp: Record<string, number>;
}

/** Where a turn began among a step's events (zone.ts advance notes these): who took it. */
export interface TurnBegun {
  at: number;
  ids: string[];
}

/** AP a unit spent on one thing it did (turns.ts spending notes these): `at`, where among the step's events the thing began. */
export interface ApSpent {
  at: number;
  id: string;
  ap: number;
}

const DEV_FLAGS = ["sandbox", "undying", "aiOff", "heroesIdle", "timerOff"] as const;

const emptyAbility = (name: string): AbilityTally => ({
  name, uses: 0, attacks: 0, hits: 0, misses: 0, weak: 0, crits: 0, fumbles: 0, damage: 0, critDamage: 0, instances: 0, weakDamage: 0, weakInstances: 0, biggest: 0, rolled: 0, absorbed: 0,
  allyDamage: 0, healing: 0, overheal: 0, shielding: 0, saves: 0, saved: 0, kills: 0, conditions: {},
});

function newUnit(u: Unit | undefined, id: string, round: number): UnitTally {
  const kind = u?.kind.split("|")[0] ?? "unknown";
  const gear = u?.sheet
    ? Object.fromEntries(u.sheet.worn.map(({ slot, ...piece }) => [slot, piece]))
    : u?.outfit
    ? Object.fromEntries(Object.entries(u.outfit).filter(([slot, piece]) => slot !== "appearance" && piece && typeof piece === "object" && "ref" in piece).map(([slot, piece]) => [slot, { ref: (piece as { ref: string }).ref, rarity: (piece as { rarity: string }).rarity }]))
    : undefined;
  return {
    id,
    side: u?.side ?? "enemy",
    name: u?.name ?? id,
    kind,
    level: u?.level ?? 0,
    ...(u?.tier !== undefined ? { tier: u.tier } : {}),
    maxHp: u?.maxHp ?? 0,
    ...(u?.stats ? { stats: { ...u.stats } } : {}),
    ...(u?.sheet ? { baseStats: { ...u.sheet.base }, ...(u.sheet.fed ? { fed: u.sheet.fed } : {}) } : {}),
    ...(gear && Object.keys(gear).length > 0 ? { gear } : {}),
    ...(u?.devKit ? { devKit: true } : {}),
    ...(u?.side === "enemy" && ENEMIES[kind]?.boss ? { boss: true } : {}),
    ...(u?.traits ? { traits: { ...u.traits } } : {}),
    ...(u?.passives ? { passives: [...u.passives] } : {}),
    abilitiesKnown: [...(u?.abilities ?? [])],
    ...(u?.summon ? { summonedBy: u.summon.by } : {}),
    ...(u?.controller ? { controller: u.controller } : {}),
    ...(u?.party ? { party: u.party } : {}),
    joinedRound: round,
    downRound: u?.down ? round : null,
    startHp: u?.hp ?? 0,
    lowestHp: u?.hp ?? 0,
    endHp: u?.hp ?? 0,
    turns: 0,
    initiative: null,
    lostTurns: {},
    actions: 0,
    apSpent: 0,
    reactions: 0,
    moved: 0,
    downs: 0,
    revives: 0,
    fled: false,
    dealt: 0,
    critDealt: 0,
    allyDamage: 0,
    kills: 0,
    taken: 0,
    critTaken: 0,
    absorbed: 0,
    unlaidTaken: 0,
    takenFrom: {},
    healingDone: 0,
    overheal: 0,
    healingTaken: 0,
    shieldingDone: 0,
    shieldingTaken: 0,
    attack: { made: 0, hit: 0, missed: 0, weak: 0, crit: 0, fumble: 0, adv: 0, dis: 0, bonusSum: 0, vsSum: 0 },
    defence: { against: 0, hitBy: 0, missedBy: 0, weakBy: 0, critBy: 0, bonusSum: 0 },
    saves: { rolled: 0, passed: 0, nat1: 0, nat20: 0, bonusSum: 0, vsSum: 0, forced: 0, forcedPassed: 0 },
    inflicted: {},
    received: {},
    shoves: { done: 0, taken: 0 },
    abilities: {},
  };
}

const bump = (to: Record<string, number>, key: string, n = 1) => {
  to[key] = (to[key] ?? 0) + n;
};

function flagsOf(state: ZoneState): string[] {
  return DEV_FLAGS.filter((f) => !!state[f]);
}

/**
 * Fold one step's events into the fight's tally on `next` (begun, carried on, or ended), and return every fight
 * that ended in it, for the server to keep. `prev` is the state the step began from: a unit gone by the end of the
 * step (a called creature dismissed) is found there.
 */
export function tallyStep(prev: ZoneState, next: ZoneState, events: ZoneEvent[], begun: TurnBegun[] = [], spent: ApSpent[] = []): FightRecord[] {
  const done: FightRecord[] = [];
  const unitOf = (id: string): Unit | undefined => next.units.find((u) => u.id === id) ?? prev.units.find((u) => u.id === id);
  let t = next.tally;
  let doer: Doer | null = null;
  /** Attack rolls not yet matched to the hit or miss that says what they were for, by roller. */
  const pending = new Map<string, Roll>();
  const names: Record<string, string> = {};
  const round = () => t?.rounds ?? 1;

  const start = () => {
    t = { v: TALLY_VERSION, rounds: next.encounter?.round ?? prev.encounter?.round ?? 1, flags: flagsOf(next), units: {}, shield: {}, over: {}, lastHarm: {}, hp: {} };
    next.tally = t;
  };
  const finish = (outcome: FightRecord["outcome"]) => {
    if (!t) return;
    for (const id of [...pending.keys()]) settleRoll(id, null);
    done.push(recordOf(next, t, outcome));
    t = undefined;
    delete next.tally;
  };
  const unit = (id: string | null | undefined): UnitTally | undefined => {
    if (!t || !id) return undefined;
    let u = t.units[id];
    if (!u) {
      const live = unitOf(id);
      u = t.units[id] = newUnit(live, id, round());
      t.hp[id] = live?.hp ?? 0;
    }
    return u;
  };
  const ability = (u: UnitTally, key: string): AbilityTally => (u.abilities[key] ??= emptyAbility(names[key] ?? key));
  const setHp = (id: string, hp: number) => {
    const u = unit(id);
    if (!u || !t) return;
    t.hp[id] = Math.max(0, Math.min(u.maxHp || hp, hp));
    u.endHp = t.hp[id];
    u.lowestHp = Math.min(u.lowestHp, t.hp[id]);
  };
  /** An attack roll told for what it was: its key from the hit or miss after it, or (none came) what was last used. */
  const settleRoll = (id: string, key: string | null) => {
    const roll = pending.get(id);
    pending.delete(id);
    if (!roll || !t) return;
    const by = unit(roll.id);
    if (!by) return;
    const k = key ?? (doer?.actor === roll.id ? doer.key : `roll:${roll.label}`);
    names[k] ??= roll.label;
    const a = ability(by, k);
    a.attacks += 1;
    if (roll.ok) a.hits += 1;
    else a.misses += 1;
    if (roll.weak) a.weak = (a.weak ?? 0) + 1;
    if (roll.crit) a.crits += 1;
    if (roll.kept === 1) a.fumbles += 1;
  };
  const keyOf = (e: { what: string }) => e.what;
  /** Who laid the ground on a hex, with what: as a `surface` event told it, or (laid before the tally began) its `by`. */
  const groundAt = (at: HexPos): Doer | undefined => {
    const k = posKey(at);
    const laid = t?.ground?.[k];
    if (laid) return laid;
    const g = prev.surfaces[k] ?? next.surfaces[k];
    return g?.by ? { actor: g.by, key: `dot:${g.kind}` } : undefined;
  };
  /** Credit harm over time to whoever it is theirs, with what (a tick's whole, or one maker's share of it). */
  const creditOver = (target: UnitTally, targetId: string, src: Doer, amount: number) => {
    const by = unit(src.actor);
    if (!by) return;
    const a = ability(by, src.key);
    if (by.side === target.side && src.actor !== targetId) {
      by.allyDamage += amount;
      a.allyDamage += amount;
    } else if (src.actor !== targetId) {
      by.dealt += amount;
      a.damage += amount;
      if (amount > 0) a.instances += 1;
    }
  };
  const sideOf = (id: string | null | undefined) => (id ? (t?.units[id]?.side ?? unitOf(id)?.side) : undefined);

  // A fight already on when the tally was first kept (a state from before it), or one begun without a fight_start: tally from here.
  if (!t && prev.encounter && next.encounter) start();

  let turnAt = 0;
  let spentAt = 0;
  // In order of where each began (a turn played inside a dev's action is noted before the action is).
  spent = [...spent].sort((a, b) => a.at - b.at);
  for (let i = 0; i <= events.length; i++) {
    for (; turnAt < begun.length && begun[turnAt].at === i; turnAt++) {
      doer = null;
      for (const id of begun[turnAt].ids) {
        const u = unit(id);
        if (u) u.turns += 1;
      }
    }
    for (; spentAt < spent.length && spent[spentAt].at === i; spentAt++) {
      const u = unit(spent[spentAt].id);
      if (u) u.apSpent = (u.apSpent ?? 0) + spent[spentAt].ap;
    }
    const e = events[i];
    if (!e) break;
    if (e.t === "fight_start") {
      finish("unfinished");
      start();
      // (Those the opening blow felled are not among its units, only in its order.)
      for (const id of [...e.units, ...(e.seats?.order ?? [])]) unit(id);
      continue;
    }
    if (!t) continue;
    switch (e.t) {
      case "fight_end":
        finish(e.outcome);
        break;
      case "alert":
      case "boarded":
        for (const id of e.units) unit(id);
        break;
      case "roused":
        for (const id of e.units) unit(id);
        break;
      case "fight_join":
      case "summoned":
        unit(e.id);
        break;
      case "round":
        t.rounds = e.n;
        doer = null;
        break;
      case "used": {
        const u = unit(e.id);
        const key = keyOf(e);
        names[key] = e.name;
        if (!u) break;
        doer = { actor: e.id, key };
        if (e.again) break;
        u.actions += 1;
        const a = ability(u, key);
        a.name = e.name;
        a.uses += 1;
        break;
      }
      case "reaction": {
        const u = unit(e.id);
        if (u) u.reactions += 1;
        break;
      }
      case "roll": {
        const r = e.roll;
        const u = unit(r.id);
        if (!u) break;
        if (r.kind === "initiative") u.initiative = r.total;
        else if (r.kind === "attack") {
          settleRoll(r.id, null);
          pending.set(r.id, r);
          u.attack.made += 1;
          if (r.ok) u.attack.hit += 1;
          else u.attack.missed += 1;
          if (r.weak) u.attack.weak = (u.attack.weak ?? 0) + 1;
          if (r.crit) u.attack.crit += 1;
          if (r.kept === 1) u.attack.fumble += 1;
          if (r.adv > 0) u.attack.adv += 1;
          if (r.adv < 0) u.attack.dis += 1;
          u.attack.bonusSum += r.bonus;
          u.attack.vsSum += r.vs;
          const at = unit(r.target);
          if (at) {
            at.defence.against += 1;
            if (r.ok) at.defence.hitBy += 1;
            else at.defence.missedBy += 1;
            if (r.weak) at.defence.weakBy = (at.defence.weakBy ?? 0) + 1;
            if (r.crit) at.defence.critBy += 1;
            at.defence.bonusSum += r.bonus;
          }
        } else if (r.kind === "save") {
          u.saves.rolled += 1;
          if (r.ok) u.saves.passed += 1;
          if (r.kept === 1) u.saves.nat1 = (u.saves.nat1 ?? 0) + 1;
          if (r.kept === 20) u.saves.nat20 = (u.saves.nat20 ?? 0) + 1;
          u.saves.bonusSum += r.bonus;
          u.saves.vsSum += r.vs;
          const by = doer && doer.actor !== r.id ? unit(doer.actor) : undefined;
          if (by && doer) {
            by.saves.forced += 1;
            if (r.ok) by.saves.forcedPassed += 1;
            const a = ability(by, doer.key);
            a.saves += 1;
            if (r.ok) a.saved += 1;
          }
        }
        break;
      }
      case "miss": {
        if (pending.get(e.actor)?.target === e.target) settleRoll(e.actor, keyOf(e));
        break;
      }
      case "hit": {
        const key = keyOf(e);
        if (e.actor && pending.get(e.actor)?.target === e.target) settleRoll(e.actor, key);
        const target = unit(e.target);
        if (!target) break;
        const by = e.actor ? unit(e.actor) : undefined;
        const weakly = !!e.dice?.weak;
        target.taken += e.amount;
        if (e.crit) target.critTaken += e.amount;
        if (weakly) target.weakTaken = (target.weakTaken ?? 0) + e.amount;
        target.absorbed += e.blocked ?? 0;
        bump(target.takenFrom, by ? by.kind : key, e.amount);
        if (t.shield[e.target]) t.shield[e.target] = Math.max(0, t.shield[e.target] - (e.blocked ?? 0));
        setHp(e.target, (t.hp[e.target] ?? 0) - e.amount);
        if (by && e.actor) {
          const a = ability(by, key);
          if (by.side === target.side && e.actor !== e.target) {
            by.allyDamage += e.amount;
            a.allyDamage += e.amount;
          } else if (e.actor !== e.target) {
            by.dealt += e.amount;
            a.damage += e.amount;
            if (e.crit) {
              by.critDealt += e.amount;
              a.critDamage += e.amount;
            }
            if (e.amount > 0) a.instances += 1;
            if (weakly) {
              by.weakDealt = (by.weakDealt ?? 0) + e.amount;
              a.weakDamage = (a.weakDamage ?? 0) + e.amount;
              if (e.amount > 0) a.weakInstances = (a.weakInstances ?? 0) + 1;
            } else a.rolled += e.dice?.total ?? 0;
            a.biggest = Math.max(a.biggest, e.amount);
            a.absorbed += e.blocked ?? 0;
          }
          if (e.amount > 0 || e.blocked) t.lastHarm[e.target] = { actor: e.actor, key };
        }
        break;
      }
      case "tick": {
        const target = unit(e.target);
        if (!target) break;
        const key = `dot:${e.kind}`;
        names[key] ??= e.kind;
        target.taken += e.amount;
        bump(target.takenFrom, key, e.amount);
        setHp(e.target, (t.hp[e.target] ?? 0) - e.amount);
        if (e.parts || e.stacks) {
          // In stacks: whose each that ticked is, and how much of the tick it did (the shares come to all of it).
          let live: { src: Doer | null; tick: number }[];
          if (e.parts) live = e.parts.map((p) => ({ src: t!.dots?.[`${e.target}|${e.kind}|${p.id}`] ?? null, tick: p.tick }));
          else {
            // All alike: the newest `stacks` of them.
            const held = (t.stacks ??= {})[`${e.target}|${e.kind}`] ?? [];
            const whose: (Doer | null)[] = [...Array<null>(Math.max(0, e.stacks! - held.length)).fill(null), ...held.slice(-e.stacks!)];
            t.stacks[`${e.target}|${e.kind}`] = whose;
            live = whose.map((src) => ({ src, tick: 1 }));
          }
          const whole = live.reduce((n, s) => n + s.tick, 0);
          let upTo = 0;
          const shares = new Map<string, { src: Doer; n: number }>();
          live.forEach(({ src, tick }) => {
            const before = Math.ceil((e.amount * upTo) / whole - 1e-9);
            upTo += tick;
            const n = Math.ceil((e.amount * upTo) / whole - 1e-9) - before;
            if (!src || n <= 0) return;
            const k = `${src.actor}|${src.key}`;
            const s = shares.get(k) ?? { src, n: 0 };
            s.n += n;
            shares.set(k, s);
          });
          for (const { src, n } of shares.values()) creditOver(target, e.target, src, n);
          const owned = [...shares.values()].reduce((m, s) => m + s.n, 0);
          if (e.amount > owned) target.unlaidTaken = (target.unlaidTaken ?? 0) + e.amount - owned;
          // The kill is whoever's stacks did the most of it (the newest of them on a tie).
          const most = [...shares.values()].reduce<{ src: Doer; n: number } | undefined>((m, s) => (!m || s.n >= m.n ? s : m), undefined);
          if (most && e.amount > 0) t.lastHarm[e.target] = most.src;
          break;
        }
        // Whose it is: who put the condition on, or who laid the ground it stands on.
        const tu = unitOf(e.target);
        const ground = tu ? prev.surfaces[posKey(tu.pos)] ?? next.surfaces[posKey(tu.pos)] : undefined;
        const src: Doer | undefined = t.over[`${e.target}|${e.kind}`] ?? (tu && ground?.kind === e.kind ? groundAt(tu.pos) : undefined);
        if (!src) {
          target.unlaidTaken = (target.unlaidTaken ?? 0) + e.amount;
          break;
        }
        creditOver(target, e.target, src, e.amount);
        if (e.amount > 0) t.lastHarm[e.target] = src;
        break;
      }
      case "heal": {
        const target = unit(e.target);
        if (!target) break;
        const key = keyOf(e);
        target.healingTaken += e.amount;
        setHp(e.target, (t.hp[e.target] ?? 0) + e.amount);
        // Healing over time names nobody: it is whoever put it on.
        const src: Doer | undefined = e.actor ? { actor: e.actor, key } : t.over[`${e.target}|${e.what}`];
        const by = src ? unit(src.actor) : undefined;
        if (!by || !src) break;
        const over = Math.max(0, (e.dice?.total ?? e.amount) - e.amount);
        const a = ability(by, src.key);
        by.healingDone += e.amount;
        by.overheal += over;
        a.healing += e.amount;
        a.overheal += over;
        break;
      }
      case "condition": {
        if (e.spent) break;
        const target = unit(e.target);
        if (!target) break;
        bump(target.received, e.kind);
        // Who laid it: whoever is acting, or what the engine says laid it (the ground on a hex, a curse on the bearer).
        const maker: Doer | null =
          !e.from ? doer
          : "ground" in e.from ? (groundAt(e.from.ground) ?? null)
          : (t.over[`${e.target}|${e.from.condition}`] ?? null);
        const by = maker ? unit(maker.actor) : undefined;
        if (by && maker) {
          bump(by.inflicted, e.kind);
          bump(ability(by, maker.key).conditions, e.kind);
          t.over[`${e.target}|${e.kind}`] = maker;
        }
        if (e.laid) for (const id of e.laid) (t.dots ??= {})[`${e.target}|${e.kind}|${id}`] = maker;
        else if (e.added) {
          // The new stacks are its maker's; those that were there stay whose they were, as many as there are now.
          const k = `${e.target}|${e.kind}`;
          const held = [...((t.stacks ??= {})[k] ?? []), ...Array<Doer | null>(e.added).fill(maker)];
          t.stacks[k] = e.amount !== undefined ? held.slice(-e.amount) : held;
        }
        if (e.kind === "bolstered") {
          const gain = Math.max(0, (e.amount ?? 0) - (t.shield[e.target] ?? 0));
          t.shield[e.target] = e.amount ?? 0;
          target.shieldingTaken += gain;
          if (by && doer) {
            by.shieldingDone += gain;
            ability(by, doer.key).shielding += gain;
          }
        }
        break;
      }
      case "surface": {
        // Ground laid (or cleared): whose it is, for what it does to whoever stands in it.
        t.ground ??= {};
        for (const h of e.hexes) {
          if (e.kind && doer) t.ground[posKey(h)] = doer;
          else delete t.ground[posKey(h)];
        }
        break;
      }
      case "skip": {
        const u = unit(e.id);
        if (u) bump(u.lostTurns, e.kind);
        break;
      }
      case "moved": {
        const u = unit(e.id);
        if (u && next.encounter) u.moved += e.path.length;
        break;
      }
      case "shoved": {
        const by = unit(e.id);
        const target = unit(e.target);
        if (by && e.id !== e.target) by.shoves.done += 1;
        if (target) target.shoves.taken += 1;
        break;
      }
      case "down": {
        const u = unit(e.id);
        if (!u) break;
        u.downs += 1;
        u.downRound = t.rounds;
        setHp(e.id, 0);
        delete t.shield[e.id];
        const last = t.lastHarm[e.id];
        const by = last ? unit(last.actor) : undefined;
        if (by && last && sideOf(last.actor) !== u.side) {
          by.kills += 1;
          ability(by, last.key).kills += 1;
        }
        break;
      }
      case "up": {
        const u = unit(e.id);
        if (!u) break;
        u.revives += 1;
        u.downRound = null;
        break;
      }
      case "fled": {
        const u = unit(e.id);
        if (u) u.fled = true;
        break;
      }
      case "sunk": {
        // Gone into a pit: whoever shoved them in has the kill, if a `down` does not follow to say so.
        const last = e.by ? { actor: e.by, key: "shove" } : undefined;
        if (last && t.units[e.id]) t.lastHarm[e.id] = t.lastHarm[e.id] ?? last;
        break;
      }
    }
  }
  for (const id of [...pending.keys()]) settleRoll(id, null);
  if (t) {
    for (const f of flagsOf(next)) if (!t.flags.includes(f)) t.flags.push(f);
    // The encounter went without its end being told (a dev switch ended it): what there was is kept.
    if (!next.encounter) finish("unfinished");
  }
  return done;
}

function recordOf(state: ZoneState, t: FightTally, outcome: FightRecord["outcome"]): FightRecord {
  const o = state.options;
  return {
    v: TALLY_VERSION,
    outcome,
    rounds: t.rounds,
    zone: {
      code: state.code,
      tier: o.tier,
      ...(o.rings !== undefined ? { rings: o.rings } : {}),
      biome: o.biome,
      size: o.size,
      party: o.party,
      sizedFor: state.sizedFor ?? o.party,
      ...(state.scene?.site ? { site: state.scene.site } : {}),
      voyage: !!state.voyage,
      delve: !!o.delve,
    },
    flags: [...t.flags],
    units: Object.values(t.units),
    crew: state.units
      .filter((u) => u.side === "hero" && !u.summon)
      .map((u) => ({
        id: u.id, name: u.name, kind: u.kind, level: u.level,
        ...(u.party ? { party: u.party } : {}), ...(u.controller ? { controller: u.controller } : {}),
        inFight: !!t.units[u.id],
      })),
  };
}
