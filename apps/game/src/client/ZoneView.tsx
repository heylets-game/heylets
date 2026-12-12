// A zone: a map the party walks freely and fights on, turn by turn, on the
// tiles themselves. The rules are packages/world/src/zone; this is the
// picture of them and the hands on them.
//
// Out of a fight a click walks you there; a click on an enemy runs you up
// to it, and that is what starts a fight. In one, on your turn, the bar's
// slots are what you can do: pick one and the map shows how far it reaches
// and what it would cover; click a target and it is done. Movement is a
// click on any lit hex, in as many pieces as you like. Something from the
// pack is thrown where you click, or (a potion) drunk if you click yourself.
// In a delve a click on a chest opens it, a click on a crate breaks at it
// with your own blow, and a click on glowing mushrooms picks them (each walks
// you up to it first).
//
// The server answers each action with the whole state and a list of what
// happened. The state is believed at once by the bar (so you can keep
// acting), but the picture catches up one event at a time: a walk is
// walked, a blow lands, the bar over a head drops when it does.
//
// The answer takes a round trip, and a click that shows nothing until then
// feels slow. So what can be known at the click is shown at the click
// (zone/ahead.ts): a walk sets off along the way the server will find, an
// action's cost comes off the bar and the hero turns to what it was aimed
// at, a turn ended is ended. When the answer comes the picture is put right
// against it: a walk the server cut short or refused is cut back, and what
// was already shown is not played twice. Nothing with dice in it is guessed.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { holdTap } from "./holdTap";
import { hexDistance, posKey, type HexPos } from "@heylets/core";
import {
  ABILITIES,
  ALERT_RANGE,
  REELING_AP,
  SPURS,
  UNTIMED,
  usesLeft,
  AURAS,
  COMMON_ACTIONS,
  CONDITION_INFO,
  conditionText,
  CRATE_HP,
  ENEMIES,
  enemyTraits,
  stationsOn,
  mastSteps,
  boardingHexes,
  ENEMY_ABILITIES,
  effectOf,
  SUMMON_CALLS,
  summonSpots,
  spreadOf,
  CONSTELLATION,
  weatherRule,
  type Effect,
  clusterHexes,
  retortDamage,
  unitTier,
  modsOf,
  checkStrike,
  strikeAim,
  strikeHexes,
  unitStrike,
  FLEE_RANGE,
  FREE_WALK,
  pathIn,
  HARBOR_CAVE,
  HARBOR_SHIP,
  siteInside,
  zoneCleared,
  SURFACE_INFO,
  groundBonusText,
  WEATHER_INFO,
  THROWABLES,
  itemsHeld,
  abilityArea,
  damageRoll,
  healShown,
  abilityBreakdown,
  summonBreakdown,
  extraSources,
  besideSpot,
  heroLeapLanding,
  carrySpot,
  joinable,
  shantyOf,
  chartOf,
  constellationLinks,
  courseFor,
  courseMarks,
  CHART,
  shantyRadius,
  checkAbility,
  goldPrice,
  FIGHTS_ONLY,
  onlyInFights,
  checkCommon,
  checkThrow,
  commonCost,
  commonCostFor,
  isBlink,
  blinkRange,
  AP_MAX,
  AP_TURN,
  SUMMON_AP_TURN,
  ITEM_AP,
  apForMove,
  moveLeft,
  crateAt,
  crateBlow,
  crateHp,
  defenceOf,
  shieldOf,
  formOf,
  rangeText,
  isCrateId,
  jumpRange,
  previewAttack,
  WEAK_SHARE,
  sameHex,
  lineThrough,
  HEX_DIRS,
  sees,
  tacticFor,
  tacticOf,
  throwReach,
  tileAt,
  FORCE_DC,
  BELL_AP,
  unitAt,
  covers,
  gapTo,
  nearOf,
  span,
  big,
  noWayThere,
  fetterBars,
  unopened,
  unlooted,
  lootIn,
  lootGroup,
  sharedLoot,
  checkLoot,
  slipsAway,
  strikesAsLeaving,
  shiftInto,
  shoveDest,
  heldAgainst,
  edgeDc,
  strikes,
  inArmsReach,
  pitAt,
  propOf,
  unitsAt,
  SPOILS_ID,
  type LootSpot,
  zoneBlast,
  zoneReach,
  watchedHexes,
  type CommonAction,
  type GroundSurface,
  type Poi,
  type Roll,
  type RollMod,
  type Throwable,
  type Budget,
  type Tactic,
  type Unit,
  type ZoneEvent,
  type ShantyKind,
  type ZoneState,
  type ZoneView as ZoneViewState,
  type Lean,
  modName,
  charterName,
  carriesLantern,
  FIELD_KINDS,
  GUARDED_CUT_PCT,
  passiveDef,
  auraReachOf,
  TRAITS,
  type GearTrait,
  helpOf,
  shoveOf,
} from "@heylets/world";
import { api, type Me } from "./api";
import { actAs, actingHero } from "./party";
import { CrewRoster, type RosterMember } from "./CrewRoster";
import { InventoryScreen } from "./InventoryScreen";
import { Logbook } from "./Logbook";
import { Trading } from "./TradePanel";
import { useAudioScene } from "./audio/useAudioScene";
import { sounds } from "./audio/gameSounds";
import type { Fighter, Outcome, RollMoment } from "./audio/names";
import { OptionsMenu } from "./OptionsMenu";
import { LEAVE } from "./ui/menuIcons";
import * as THREE from "three";
import { SpellFx, WAVE_PACE } from "./render/SpellFx";
import { COIL, DREAD, FETTER, FIELD_LOOKS, fieldReach } from "./render/signatureMoves";
import { TacticsLayer, type Overlay } from "./render/TacticsLayer";
import { useVoyage, type VoyageHooks } from "./zone/Voyage";
import { spriteDataUrl } from "./render/sprites";
import { cameraStill } from "./render/cameraFollow";
import { DIVE, SINK, WorldRenderer, hexToWorld, tileTop, type RenderState } from "./render/WorldRenderer";
import { HudBar, type HudSlot } from "./ui/Hud";
import { PixelIcon } from "./PixelIcon";
import { PHONE_QUERY, useMedia } from "./useMedia";
import { EmoteWheel } from "./EmoteWheel";
import { useZone, type ZoneSend } from "./useZone";
import { Icon, toOwned } from "./items";
import { BreakdownList, SummonList } from "./ui/AltMore";
import { label } from "./labels";
import { BARBS, FLOURISH, GUARDS, RICOCHETS, SONG_MOOD, SOUND_KIND, SUMMONS, THROW_COLOR, aimKind, fxFor } from "./zone/abilityFx";
import { HERO_JOIN_WORDS, JOIN_WORDS, bandName, heroJoinUnit, joinCauseUnit } from "./zone/joinCause";
import { RETORTS, enemyAbilityNamed, ownMove, ownRoute } from "./zone/ownMoves";
import { SEA_STATES } from "./render/seaState";
import { COMMON_ICON, ITEM_ICON, abilityIcon } from "./zone/actionIcons";
import { BAR_SLOTS, assignSlot, barChoices, loadBar, moveSlot, saveBar } from "./zone/hotbar";
import { believe, foreseeWalk, giveUp, settle, standing, type Ahead, type Settled } from "./zone/ahead";
import { playback, type Playback } from "./zone/playback";
import { ParticleFx } from "./render/fx/particles";
import { MovePlayer, type MoveRun } from "./render/fx/movePlayer";
import { ConditionLooks } from "./render/fx/lookFx";
import { detonationFor, moveFor } from "./render/moves";
import type { MoveDef } from "./render/moves/types";
import { leapOf, moveInputFor, resultsOf, shovesFrom, summonsFrom } from "./zone/moveInput";
import { setFxDev, type FxDevHandle } from "./zone/fxDev";
import { Strikes } from "./render/fx/strikes";
import { NO_FLAGS, setZoneDev, useZoneDev } from "./zone/zoneDev";
import { SandboxEnemy, SandboxTier, sandboxFoe, sandboxSlots } from "./zone/SandboxEnemy";
import "./zone/zone.css";
import { CombatLog, RollToast, type LogEntry } from "./zone/CombatLog";
import { TimedTurnBar, type SongCall } from "./zone/TurnBar";
import { TurnBanner, type TurnBannerShow } from "./zone/TurnBanner";
import { InitiativeStrip } from "./zone/InitiativeStrip";
import "./zone/fight.css";
import { LootPanel } from "./zone/LootPanel";
import type { BackdropKind } from "./render/backdrop";
import { confirmAbandon } from "./abandonMap";
import { AbandonVote } from "./zone/AbandonVote";
import { joinOk } from "./joinWarning";
import { altName, useHeldKey } from "./heldKey";

/** What is waiting for a click on the map. */
/** `first`: for an ability aimed in two clicks (a blink: Smuggler's Route, Tactical Retreat), who was clicked first. */
/**
 * `placed`: for an ability whose hexes are laid one at a time (a `placed` shape: Stone Wall), those laid so far, and
 * `leans`: where in each the pointer was as it was laid (a clump turns with it: Meteor Shower), and `targets`: for foes
 * picked one at a time (Star Cluster, a sea monster's Lash), which foe on each, as two can share a hex.
 */
/** Who a click on a hex is meant for (unitFor): an enemy, a friend, anyone else standing (`either`), or anyone at all. */
type Want = "foe" | "friend" | "either" | "any";
type Pick = { kind: "ability"; id: string; first?: string; placed?: HexPos[]; leans?: (Lean | null)[]; targets?: string[] } | { kind: "common"; what: CommonAction } | { kind: "item"; item: Throwable };
/** What a pick of hexes laid one at a time goes off with: the hexes, where in each, and for foes picked, which foe on each. */
const laidAim = (pick: { placed?: HexPos[]; leans?: (Lean | null)[]; targets?: string[] }) => ({ hexes: pick.placed, leans: pick.leans, ...(pick.targets?.length === pick.placed?.length ? { targets: pick.targets } : {}) });

/** The part of the state the picture shows, which lags the truth while events play out. */
interface Picture {
  units: Unit[];
  surfaces: Record<string, GroundSurface>;
  /** The places on the map: a chest is drawn thrown open, and a crate knocked about or broken, as each is shown happening. */
  pois: Poi[];
}

/** How long a turn of yours lasts with the dev switch "heroes take no turns" on, once all before it has been shown. */
const IDLE_TURN_MS = 1000;
/** A magnifying glass, for the card saying what is under the pointer. */
/** A scroll, rolled at both ends, with lines written on it: the combat log's button in the camera's rail on a phone. */
const SCROLL = [".#########.", "#.........#", ".#########.", "..#.....#..", "..#.###.#..", "..#.....#..", "..#.###.#..", "..#.....#..", ".#########.", "#.........#", ".#########."];
const MAGNIFIER = ["..####.....", ".#....#....", "#..##..#...", "#.#....#...", "#......#...", "#......#...", ".#....#....", "..####.#...", ".......##..", "........##.", ".........##"];

const asState = (view: ZoneViewState) => view as unknown as ZoneState;

/** One of your own heroes: the one this device plays, or another of your party (each a hero of their own, party.ts). */
const ownHero = (view: { you: string; party?: string[] }, id: string | undefined): boolean => !!id && (id === view.you || !!view.party?.includes(id));

/** How often an ability can be used, for the cost line of its tooltip: a cooldown ticks off as each of your turns ends, the turn it was used in too. */
function cooldownText(turns: number): string {
  return turns > 0 ? `cooldown ${turns}` : "";
}

/** Where an ability reaches, in a few words, for the cost line of its tooltip: "range 4", "melee", "cone 3". */
function reachLabel(tactic: ReturnType<typeof tacticOf>): string {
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

/** What joining each shanty gives: the one who joins, then everyone in it until the Bard's next turn. */
const JOIN_LIFT: Record<ShantyKind, [string, string]> = {
  lively_shanty: ["You: advantage on your next attack", "Everyone in it: +1 to hit"],
  dour_shanty: [`You: Guarded (${GUARDED_CUT_PCT}% less damage)`, "Everyone in it: +1 Defence"],
  windgod_shanty: ["You: Disengage (no blows drawn moving away)", "Everyone in it: +1 movement for each AP"],
  revitalizing_shanty: ["You: healed at once", "Everyone in it: +1 to the shanty's regeneration"],
};

/** What joining a shanty does, in a few lines, for the Join button's tooltip. */
function joinTip(bard: string, kind: ShantyKind, summoned = false): string {
  const who = bard.split(" ")[0];
  const lift = JOIN_LIFT[kind];
  // A creature called into the fight gets its own lift, and nothing for the rest.
  if (summoned) return [`Join ${who}'s ${CONDITION_INFO[kind].name}`, `${COMMON_ACTIONS.join.cost} AP · once per shanty`, lift[0].replace(/^You/, "It"), "Called into the fight: the shanty reaches no further, and nobody else gets more of it"].join("\n");
  return [`Join ${who}'s ${CONDITION_INFO[kind].name}`, `${COMMON_ACTIONS.join.cost} AP · once per shanty`, lift[0], `${lift[1]}, until ${who}'s next turn`, "The shanty reaches 1 hex further"].join("\n");
}

/** How long a leave asked for mid-fight waits for the Flee before it is given up. */
const LEAVING_WAIT_MS = 6000;

/** How long something shown ahead of the server waits for its answer before it is taken back as lost. */
const AHEAD_WAIT_MS = 6000;

/** The things that are done, as against what comes of them: each starts a new run of results. */
/** The shimmer of a blink through Phase Treads, and the hexes only a blink reaches. */
const PHASE_COLOR = "#b98cff";

const CAUSES = new Set<ZoneEvent["t"]>(["began", "stood", "reeled", "vigor", "used", "moved", "jumped", "blinked", "shoved", "reaction", "turn", "round", "fight_start", "fight_end"]);

/**
 * Which events land on several at once, and which is the last of its run. What comes of one thing done
 * (a blast, a flask, a round of fire underfoot) is every event up to the next thing done; when that
 * reaches more than one fighter they are all shown together, a beat apart, and not one after another.
 */
function runs(events: ZoneEvent[]): { many: boolean[]; last: boolean[] } {
  const many = events.map(() => false);
  const last = events.map(() => false);
  let start = 0;
  const close = (end: number) => {
    if (end === start) return;
    const reached = new Set<string>();
    for (let k = start; k < end; k++) {
      const ev = events[k];
      if (ev.t === "hit" || ev.t === "miss" || ev.t === "heal" || ev.t === "tick") reached.add(ev.target);
      if (ev.t === "crate_hit") reached.add(ev.poi);
    }
    for (let k = start; k < end; k++) many[k] = reached.size > 1;
    last[end - 1] = true;
    start = end;
  };
  events.forEach((ev, i) => {
    if (CAUSES.has(ev.t)) close(i);
  });
  close(events.length);
  return { many, last };
}

/**
 * The roll each blow decides, by the blow's index: an attack's roll (or a save against harm) is shown as the blow
 * lands or goes wide, not before the swing. A roll with no blow after it in its run (a save against a condition, a
 * shove won) is shown at its own time, as is one of several at once (no card: the numbers over heads say it).
 */
function cardsFor(events: ZoneEvent[], many: boolean[]): Map<number, Roll> {
  const cards = new Map<number, Roll>();
  for (const [k, { roll, at }] of decidingRolls(events)) if (!many[at]) cards.set(k, roll);
  return cards;
}

/**
 * The roll that decided each blow, by the blow's index, and the roll's own index: an attack's roll or a save against
 * harm, the next hit or miss on whoever it was rolled against before anything else is done or rolled.
 */
function decidingRolls(events: ZoneEvent[]): Map<number, { roll: Roll; at: number }> {
  const out = new Map<number, { roll: Roll; at: number }>();
  events.forEach((ev, i) => {
    if (ev.t !== "roll" || ev.roll.kind === "initiative") return;
    const on = ev.roll.target ?? ev.roll.id;
    for (let k = i + 1; k < events.length; k++) {
      const next = events[k];
      if (CAUSES.has(next.t) || next.t === "roll") return;
      if ((next.t === "hit" || next.t === "miss") && next.target === on) return void out.set(k, { roll: ev.roll, at: i });
    }
  });
  return out;
}

/** Which of the moments a d20 can come to is laid over a run's blows, when several are: the most telling. */
const MOMENT_RANK: Record<RollMoment, number> = { perfect: 3, fumble: 2, made: 1 };

/**
 * How each blow's roll came out, for its sound (audio/names.ts Outcome), by the blow's index: whether it landed weakly,
 * and what its d20 came to that is worth a sound over it (a save made, a natural 1 to hit, a natural 20 on a save). That
 * is laid over one blow only of everything one move does, the most telling (MOMENT_RANK): a blast five heroes save
 * against is heard once, not five times over. `sideOf`: whose side a unit is on.
 */
function outcomesFor(events: ZoneEvent[], sideOf: (id: string) => Fighter["side"] | undefined): Map<number, Outcome> {
  const out = new Map<number, Outcome>();
  const deciding = decidingRolls(events);
  let best: { of: Outcome; rank: number } | null = null;
  events.forEach((ev, i) => {
    if (CAUSES.has(ev.t)) best = null;
    if (ev.t !== "hit" && ev.t !== "miss") return;
    const how: Outcome = ev.t === "hit" && ev.dice?.weak ? { weak: true } : {};
    out.set(i, how);
    const roll = deciding.get(i)?.roll;
    const what: RollMoment | null = ev.t === "hit" ? (ev.dice?.weak === "save" ? "made" : null) : ev.saved ? "perfect" : roll?.kind === "attack" && roll.kept === 1 ? "fumble" : null;
    // A natural 1 to hit is the attacker's; a save, the one who made it.
    const by = what === "fumble" ? ev.actor : ev.target;
    const side = what && by ? sideOf(by) : undefined;
    if (!what || !side || (best && best.rank >= MOMENT_RANK[what])) return;
    if (best) delete best.of.moment;
    how.moment = { what, by: side };
    best = { of: how, rank: MOMENT_RANK[what] };
  });
  return out;
}

/**
 * Whether the leap at `i` is the leap of a leaping attack (a Dire Wolf's Lunge, Lead the Charge) whose blow follows in
 * the same run and has a move of its own that carries the leaper there through the air (SignatureMove or MoveDef
 * `carries`): then the leap is not drawn by itself. Any other leaping blow is leapt first, as a Jump, then struck.
 */
function lungeBlow(events: ZoneEvent[], i: number, unitOf: (id: string) => { kind: string } | undefined): boolean {
  const ev = events[i];
  if (ev.t !== "jumped" || !ev.lunge) return false;
  const leaper = unitOf(ev.id);
  if (!leaper) return false;
  for (let k = i + 1; k < events.length && !CAUSES.has(events[k].t); k++) {
    const next = events[k];
    if ((next.t === "hit" || next.t === "miss") && next.actor === ev.id && next.target === ev.lunge) {
      const own = ownMove(next.what, leaper, next.what);
      return !!(own ? own.carries : ABILITIES[next.what] && moveFor(next.what)?.carries);
    }
  }
  return false;
}

/** An update from the server waiting to be played out, its answer to anything of your own already settled. */
type Queued = { next: ZoneViewState; events: ZoneEvent[]; prev: ZoneViewState | null; told: Settled | null };

/** The most updates kept waiting behind the one being played out: past that, they are cut short to catch up. */
const BACKLOG_MAX = 3;

/** How fast an update is played out with `behind` more waiting after it: a half again for each, up to two and a half times. */
const paceBehind = (behind: number) => Math.min(2.5, 1 + 0.5 * behind);

/** The units a thing that happened is done by or to: its `id`, `actor` and `target`, whichever it has. */
function involved(ev: ZoneEvent): string[] {
  const e = ev as { id?: unknown; actor?: unknown; target?: unknown };
  return [e.id, e.actor, e.target].filter((x): x is string => typeof x === "string");
}

/**
 * The longest the playback waits for figures to get where they are going (WorldRenderer.whenThere) before it goes
 * on without them: a walk the renderer has fallen far behind on is not waited on for ever.
 */
const ARRIVE_MAX_MS = 4000;

/** How long the view is given to go over to a hero whose turn begins with something of its own (a Healing Aura), in ms. */
const BEGIN_PAN_MS = 450;

/** How long the camera is given to pan over to the alarm bell before it is seen to ring, in ms. */
const BELL_PAN_MS = 500;

/**
 * How long the picture dwells on each thing that happened, in ms. `many`: it is one of several that
 * land together. `next`: what follows, so that going down or catching fire comes on the heels of the blow.
 */
function dwell(ev: ZoneEvent, many: boolean, next: ZoneEvent | undefined, carried = false): number {
  const follows = (id: string) => !!next && ((next.t === "down" && next.id === id) || (next.t === "condition" && !next.spent && next.target === id));
  switch (ev.t) {
    case "moved": return Math.min(2400, ev.path.length * 400);
    // A roll a blow carries is read as the blow lands: the blow's own dwell is the time to read it.
    case "roll": return ev.roll.kind === "initiative" ? 110 : many || carried ? 0 : 440;
    case "used": return ev.what.startsWith("throw:") ? 620 : 280;
    case "hit": case "heal": case "tick": return many ? 130 : follows(ev.target) ? 200 : 380;
    case "miss": return many ? 130 : 380;
    // A use spent only counts a badge down, as the blow that spent it lands: nothing to wait on.
    case "condition": return ev.spent ? 0 : many ? 50 : 150;
    case "down": return many ? 130 : 320;
    case "skip": case "choked": return 320;
    // Up off the ground: what it does next waits till it is on its feet.
    case "stood": return 450;
    case "reeled": case "vigor": return 400;
    case "laughed": return 500;
    case "surface": return many ? 80 : 240;
    case "up": case "fight_join": case "round": case "alert": return 240;
    case "burst": case "reaction": return 300;
    // A drive over several hexes is one slide: a little longer for each hex past the first.
    case "shoved": return ev.flung ? 900 : 400 + 180 * Math.max(0, (ev.path?.length ?? 1) - 1);
    // Gone in: an enemy is gone as it goes under; a hero goes in, comes up and is hauled out, waited out whole.
    case "sunk": return ev.hauled ? 1000 * (SINK.fall + SINK.under + SINK.afloat + SINK.climb) : 500;
    // The crouch, the leap and the landing: what follows waits for the feet to come down.
    case "jumped": return 700;
    case "blinked": return ev.phase ? 650 : 450;
    // Under and up again across her: what follows waits till it is up.
    case "dived": return DIVE.s * 1000;
    case "seen": return 200;
    case "fight_start": return 1300;
    // The camera pans to the bell, and it swings and its waves pulse out before the place is seen to stir.
    case "bell": return BELL_PAN_MS + 1500;
    case "roused": return 900;
    case "fight_end": return 700;
    case "fled": return 420;
    case "cleared": return 900;
    // The lid swings and the glints spill; a blow at a crate lands before it breaks.
    case "opened": return 700;
    case "crate_hit": return many ? 130 : 420;
    case "crate_broken": return 450;
    default: return 0;
  }
}
/** Conditions that come in stacks (the condition's `amount`), shown with how many. */
const STACKED = new Set(["bleeding", "burning", "drowning"]);
/**
 * Whether a condition keeps whatever the turns do, until it is used up (UNTIMED: Lucky's rolls, a Frenzy's attacks):
 * what it has left is shown as stacks (usesLeft), and never a count of turns.
 */
const untimed = (kind: string): boolean => UNTIMED.has(kind);
const stacksOf = (c: { kind: string; rounds?: number; amount?: number }): number =>
  STACKED.has(c.kind) ? (c.amount ?? 1) : untimed(c.kind) ? usesLeft({ rounds: c.rounds ?? 0, amount: c.amount }) : 0;
/** Conditions shown with a number of their own (the condition's `amount`): their stacks, or the AP a Reeling takes. And what it is when not said. */
const COUNTED: Record<string, number> = { bleeding: 1, burning: 1, drowning: 1, reeling: REELING_AP };
const countOf = (c: { kind: string; rounds: number; amount?: number }): number | undefined =>
  c.kind in COUNTED ? (c.amount ?? COUNTED[c.kind]) : untimed(c.kind) ? usesLeft(c) : undefined;
/** The turns a condition has left, as shown: none for one that keeps whatever the turns do (untimed). */
const turnsOf = (c: { kind: string; rounds: number }): number => (untimed(c.kind) ? 0 : c.rounds);

/** A condition's name as shown in a unit's card: with its number (stacks, or a Reeling's AP) and its turns left, where it has them. */
const condLabel = (c: Unit["conditions"][number]) => (
  <>{CONDITION_INFO[c.kind].name}{countOf(c) !== undefined ? ` ${countOf(c)}` : ""}{turnsOf(c) > 0 && <> <span className="zone-cond-time">⌛{c.rounds}</span></>}</>
);

/** The conditions on a unit, as badges over its head: in CONDITION_INFO's colours, with turns left (turnsOf), and its number (stacks, or a Reeling's AP) where it has one. */
const badgesOf = (u: Unit) => shownConditions(u).map((c) => ({ kind: c.kind, color: CONDITION_INFO[c.kind].color, rounds: turnsOf(c), ...(countOf(c) !== undefined ? { stacks: countOf(c) } : {}) }));
/**
 * The conditions on a unit that are shown as such (a badge, a line in its card). Not a shield (Bolstered): that is
 * shown where the HP is, on every bar and in the card, and nowhere as a condition of its own.
 */
const shownConditions = (u: { conditions: Unit["conditions"] }) => u.conditions.filter((c) => c.kind !== "bolstered");

/** How a lit torch is drawn in a hand (figures.ts drawTorch). */
const TORCH_IN_HAND = { icon: "torch", ref: "torch", rarity: "common" as const };

/** The breath after several have been struck at once, before the next thing is shown. */
const AFTER_MANY = 340;
/**
 * The time between one leap of a chain of lightning and the next. Longer than what the clock waits between the
 * blows of one use (a hit, a fall and a condition at the most: see dwell), so every leap comes the same time apart.
 */
const CHAIN_HOP_MS = 360;
/**
 * The pace of turns. A beat as a turn begins, before whoever has it does anything, so it is seen whose it is; and
 * a beat after the last thing done in a turn, before the next begins, so its end is seen too.
 */
const TURN_BEAT = 520;
const TURN_END_BEAT = 420;
/**
 * An enemy far from every hero that only walks on its turn (one roused from across the map, on its way) is not
 * waited on: its turn passes in this long, the walk still playing as the next turn begins.
 */
const MARCH_FAR = 8;
const MARCH_MS = 260;
/** How long a unit takes over one hex of a walk, as the picture plays it (dwell's own figure for a step). */
const WALK_MS = 400;

/**
 * How low on the view a shot it frames may be shown (render/fightCamera.ts), from -1 (its bottom edge) to 1 (its
 * top): a little above the fight's own panels along the bottom, where they cross the middle of it (the turn bar,
 * and on a narrow screen the combat log over that). Undefined with nothing to measure.
 */
function shotFloor(canvas: HTMLCanvasElement | undefined): number | undefined {
  const view = canvas?.getBoundingClientRect();
  if (!view || view.height === 0) return undefined;
  const left = view.left + view.width * 0.2;
  const right = view.right - view.width * 0.2;
  const tops = [...document.querySelectorAll(".fight-turn, .fight-log")]
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.height > 0 && r.right > left && r.left < right)
    .map((r) => r.top);
  if (tops.length === 0) return undefined;
  return 1 - (2 * (Math.min(...tops) - 10 - view.top)) / view.height;
}

/**
 * Which events are a turn that is only a far-off enemy walking. It is told by what the enemy does: a walk (one `moved`, or
 * several on end) by an enemy that ends far from every hero, when it did nothing before the walk and what follows
 * is somebody else's doing, so nothing came of it either. `where` gives where each unit stands at the end of what
 * is being shown.
 */
function marches(events: ZoneEvent[], where: { id: string; side: string; pos: HexPos; down?: boolean }[]): boolean[] {
  const out = events.map(() => false);
  const heroes = where.filter((u) => u.side === "hero" && !u.down);
  const far = (id: string) => {
    const u = where.find((o) => o.id === id);
    return !!u && u.side === "enemy" && heroes.every((h) => hexDistance(h.pos, u.pos) > MARCH_FAR);
  };
  /** Whoever did this, if it is a thing done on a turn. */
  const doer = (ev: ZoneEvent | undefined) => (ev && (ev.t === "moved" || ev.t === "used" || ev.t === "jumped" || ev.t === "blinked") ? ev.id : null);
  /** Whoever last did anything, since a round or a hero's turn began. */
  let last: string | null = null;
  for (let i = 0; i < events.length; ) {
    const ev = events[i];
    if (ev.t !== "moved") {
      last = ev.t === "turn" || ev.t === "began" || ev.t === "round" || ev.t === "fight_start" ? null : (doer(ev) ?? last);
      i += 1;
      continue;
    }
    let end = i + 1;
    while (end < events.length && events[end].t === "moved" && doer(events[end]) === ev.id) end++;
    const after = events[end];
    const alone = last !== ev.id && (!after || after.t === "turn" || after.t === "began" || after.t === "round" || after.t === "fight_end" || (doer(after) !== null && doer(after) !== ev.id));
    if (alone && far(ev.id)) for (let k = i; k < end; k++) out[k] = true;
    last = ev.id;
    i = end;
  }
  // The start of a marcher's turn, with nothing coming of it before it sets off, is part of its march.
  events.forEach((ev, i) => {
    if (ev.t === "began" && out[i + 1] && doer(events[i + 1]) === ev.id) out[i] = true;
  });
  return out;
}
/** A wave on its way: who sent it from where, when on the playback's timeline, and when it really set off. */
type Wave = { from: THREE.Vector3; at: number; rolled: Promise<number> };

/** What an attack is called, for its look and sound: an ability's name, or an enemy attack's own. */
/** What a blow or a heal came of, by name: an ability, or a passive of something held (Static Charge, Second Wind). */
/** A lifebuoy's red, as it is thrown. */
const BUOY_COLOR = "#e0443a";

const blowName = (what: string) =>
  ABILITIES[what]?.name ?? ENEMY_ABILITIES[what]?.name ?? (passiveDef(what) ? passiveDef(what)!.name : Object.hasOwn(TRAITS, what) ? TRAITS[what as GearTrait].name : what);

/** One thing taken out of something searched, in a few words: "12 gold", "2 bone", "a fine charter". */
function lootLine(item: LootSpot["loot"][string][number]): string {
  switch (item.t) {
    case "gold": return `${item.n} gold`;
    case "res": return `${item.n} ${label("resource", item.kind).toLowerCase()}`;
    case "use": return `${item.n === 1 ? (/^[aeiou]/i.test(THROWABLES[item.kind].name) ? "an" : "a") : item.n} ${THROWABLES[item.kind].name.toLowerCase()}${item.n === 1 ? "" : "s"}`;
    case "gear": return item.item.name;
    case "stone": return `a ${charterName(item.stone).toLowerCase()}${item.stone.length > 0 ? ` (${item.stone.map((id) => modName(id)).join(", ")})` : ""}`;
    case "blueprint": return "a blueprint";
    default: return item.grant.label;
  }
}

type CrewPlaces = Awaited<ReturnType<typeof api.crewPlaces>>["members"];

/**
 * Something great hauled up onto her rail (EnemyDef `climbs`), in the world's units: how far out from the middle of the
 * hexes it comes up on its body's front lies (her rail), and where its body is from there (out, and up), for its arms on
 * her mast to run from.
 */
const ABOARD_RAIL = 0.9;
const ABOARD_BODY = { out: 0.8, up: 1.1 };
/** The white of the sea thrown up where something great goes under, or comes up. */
const SEA_FOAM = "#d8eef5";
/** How far a great arm must have stretched out to what it holds before its coils show round them (WorldRenderer.holdReached). */
const HOLD_REACHED = 0.95;

export function ZoneView({ code, me, refresh, onLeave }: { code: string; me: Me; refresh(): Promise<unknown>; onLeave(): void }) {
  const mount = useRef<HTMLDivElement>(null);
  const renderer = useRef<WorldRenderer | null>(null);
  const layer = useRef<TacticsLayer | null>(null);
  const spells = useRef<SpellFx | null>(null);
  /** The particle system, the player of each ability's own move (render/moves), and the condition looks (render/conditions): all drawn beside the spells. */
  const particles = useRef<ParticleFx | null>(null);
  const movers = useRef<MovePlayer | null>(null);
  const looks = useRef<ConditionLooks | null>(null);
  /** The map as the effects need it: the middle of a hex's top, `lift` above it. */
  const mapNow = useRef<ZoneViewState["map"] | null>(null);
  /** Your own hero's id, as the map last said: your lines of chat are marked as yours in the log. */
  const youNow = useRef("");
  const point = (pos: HexPos, lift = 0) => {
    const { x, z } = hexToWorld(pos);
    return new THREE.Vector3(x, tileTop(mapNow.current ? tileAt(mapNow.current, pos) : undefined) + lift, z + (lift > 0 ? 0.25 : 0));
  };
  const [picture, setPicture] = useState<Picture | null>(null);
  /** The picture on screen, for effects that last as long as something shown in it (vines round the Slowed). */
  const shownNow = useRef<Picture | null>(null);
  /** Where each one Fettered has its chain drawn to (by unit, "q,r"), to draw it again when the spot moves. */
  const chainedAt = useRef(new Map<string, string>());
  shownNow.current = picture;
  /** The fight's log (zone/CombatLog.tsx): everything said and every roll, oldest first, for as long as the map is open. */
  const [log, setLog] = useState<LogEntry[]>([]);
  // Shut on a phone, where an open log would cover the fight. There it is not drawn at all while shut: a button in the
  // camera's rail opens it (`rail`), as it does the emote wheel.
  const [logOpen, setLogOpen] = useState(() => !window.matchMedia(PHONE_QUERY).matches);
  const phone = useMedia(PHONE_QUERY);
  /** The camera column's places for the view's own buttons (WorldRenderer `rail`, and `pinned`: out when it is folded), once the renderer is made. */
  const [rail, setRail] = useState<{ rail: HTMLElement; pinned: HTMLElement } | null>(null);
  /** On a phone the panel on what is under the finger (the magnifier's) is put away until its button asks for it. */
  const [looking, setLooking] = useState(false);
  // The same function every time, so the log is drawn again only when it has something new to show.
  const toggleLog = useCallback(() => setLogOpen((o) => !o), []);
  const logSeq = useRef(0);
  /** Add to the log. `id` is given here; the last few hundred lines are kept. */
  const logAdd = (entry: LogEntry extends infer E ? (E extends { id: number } ? Omit<E, "id"> : never) : never) =>
    setLog((l) => [...l, { ...entry, id: ++logSeq.current } as LogEntry].slice(-400));
  /** What is being searched: a fallen enemy, an open chest or the spoils (a LootSpot's id), with its window open. */
  const [looting, setLooting] = useState<string | null>(null);
  /** The same, for what hears the map's news between renders. */
  const lootingNow = useRef(looting);
  lootingNow.current = looting;
  /** Something clicked to be searched from further off than arm's length: the hero is walking up to it, and looks once there. */
  const lootNext = useRef<string | null>(null);
  /** The landing (the longboat) clicked from further off than beside it: the hero is walking up to it, and leaves once there. Its hex. */
  const gateNext = useRef<HexPos | null>(null);
  const [roll, setRoll] = useState<Roll | null>(null);
  /** What is being announced across the screen (zone/TurnBanner.tsx): a fight breaking out, whose turn it is, how it ended. */
  const [bannerShow, setBannerShow] = useState<TurnBannerShow | null>(null);
  const bannerSeq = useRef(0);
  const announce = (kind: TurnBannerShow["kind"], title: string, sub?: string) => setBannerShow({ id: ++bannerSeq.current, kind, title, ...(sub ? { sub } : {}) });
  /** The last enemy in a cave has fallen: ask whether to climb out now. */
  const [clearedAsk, setClearedAsk] = useState(false);
  /** A place on the crew's atlas has been cleared and its bounty paid: ask whether to go back to the atlas. */
  const [chartAsk, setChartAsk] = useState(false);
  const [pick, setPick] = useState<Pick | null>(null);
  const [hover, setHover] = useState<HexPos | null>(null);
  const voyageNow = useRef<VoyageHooks | null>(null);
  // The hex under the pointer as soon as the renderer says, before the state catches up: for spotSeen.
  const hoverNow = useRef<HexPos | null>(null);
  /** The last hex the pointer was over: the dev toolbox's Animations tab plays at it (the pointer has left the map to press a button there). */
  const lastHover = useRef<HexPos | null>(null);
  /** The dev toolbox's turn of a pushed target: each press of a forced-movement move turns the way they are sent by half a hex direction. */
  const devTurn = useRef(0);
  /**
   * Exactly where on the ground the pointer is (fractions of a hex, see RendererCallbacks.onHoverSpot), for an ability
   * whose shape turns with it (clusterHexes). Only taken when the hexes it would cover change, so it does not draw the
   * view again on every move of the mouse.
   */
  const [pointerSpot, setPointerSpot] = useState<Lean | null>(null);
  const spotSeen = useRef<(at: Lean | null) => void>(() => {});
  /** What the spot taken last covers, for spotSeen: kept while nothing it depends on changes. */
  const lastCover = useRef<{ key: string; z: unknown; cover: string } | null>(null);
  /** Where in the hex `at` the pointer is, for a shape that turns with it. */
  const leanIn = (at: HexPos | undefined): Lean | undefined => (at && pointerSpot ? { q: pointerSpot.q - at.q, r: pointerSpot.r - at.r } : undefined);
  // Alt (Option) held: the card for whoever is under the pointer says what each effect on them does, in full.
  const closer = useHeldKey("Alt");
  // Whoever of the party was selected before coming onto the map is played first (party.ts).
  const [playAs, setPlayAs] = useState<string | null>(actingHero);
  /** More of your own selected to walk with the one being played, out of a fight: shift-click on the roster, or P for everyone. */
  const [group, setGroup] = useState<string[]>([]);
  /** The bar's eighteen slots, by key (zone/hotbar.ts), and the slot whose contents are being chosen. */
  const [bar, setBar] = useState<string[]>([]);
  const [barMenu, setBarMenu] = useState<number | null>(null);
  /** The crew and where each of them is, asked for every few seconds; and who the trade table is open with. */
  const [crew, setCrew] = useState<CrewPlaces>([]);
  const [tradeWith, setTradeWith] = useState<string | null>(null);
  /** The sea bag, open over the map. */
  const [bag, setBag] = useState(false);
  /** The logbook, opened from the HUD or the bag: read-only for class abilities on a map (`onIsland`) unless the dev toolbox opens them (slotsOnMap), but stat points can be spent. */
  const [book, setBook] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** Whoever the picture is showing act right now (an enemy mid-turn, while the server already waits on you). */
  const [spot, setSpot] = useState<string | null>(null);
  /** The enemy's turn is still being shown, though the server may already be waiting on you: not yours to play yet. */
  const [watching, setWatching] = useState(false);
  /** The label that rides beside the pointer: moved by hand, so the whole view is not drawn again for every pixel. */
  const cursor = useRef<HTMLDivElement>(null);
  /** Where the pointer last went down, on the screen: a menu opened by the click it began is put there. */
  const pointerAt = useRef({ x: 0, y: 0 });
  /** More than one there to aim at on the hex clicked: which of them is meant, asked in a little menu at the pointer. */
  /** The which-one menu: `over` when x, y is the point above the figures' heads it hangs from, else the pointer it opens beside. */
  const [whichOne, setWhichOne] = useState<{ pos: HexPos; ids: string[]; x: number; y: number; over?: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    const ask = () => api.crewPlaces().then((r) => live && setCrew(r.members), () => undefined);
    ask();
    const t = setInterval(ask, 6000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 3500);
    return () => clearTimeout(t);
  }, [note]);
  /** Go to where a crewmate is: their map (beside them), or the Harbor if they are not out on one. */
  const teleportTo = (id: string) => {
    api.teleport(id).then(async (went) => {
      const to = went.zone;
      if (!to) return onLeave();
      if (!(await joinOk(went))) return;
      try {
        sessionStorage.setItem("gq.zone.near", id);
      } catch {
        // Storage is off: they arrive at the map's start.
      }
      location.hash = `zone/${to}`;
    }, (e: Error) => setNote(e.message));
  };
  const names = useRef(new Map<string, string>());
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  /** The update being played out (zone/playback.ts): its clock stops while a blow is on its way. */
  const playing = useRef<Playback | null>(null);
  const settled = useRef<Picture | null>(null);
  /** An update is being played out, its last step (the picture it ends on) still to come. */
  const replaying = useRef(false);
  /** Updates that came while another was being played out, in the order they came: each is played out in turn (playNext). */
  const backlog = useRef<Queued[]>([]);
  /**
   * The fight as it was, held while an update that ends it is played out: the fight's UI (the turn bar, the order,
   * the log) stays up until the end is shown, not from the moment the answer comes. Null: the state's own is shown.
   */
  const [heldFight, setHeldFight] = useState<ZoneState["encounter"]>(null);
  /** Units with a move still to be shown from the update being played out: nothing is shown ahead for them until it has been. */
  const owed = useRef(new Set<string>());
  /**
   * The walks and leaps of the update being played out that the renderer has not been given yet, in order. If the
   * playback is cut short (another update arrives), they are given to it then: a unit whose picture is moved to
   * where it ended with no walk to get there is seen to jump across the map.
   */
  const unwalked = useRef(new Set<() => void>());
  /**
   * What has been done and shown but not yet answered (zone/ahead.ts), in the order sent: kept in a ref for
   * the connection's handlers, which must read the newest, and in state for everything drawn from it.
   */
  const aheadNow = useRef<Ahead[]>([]);
  const [ahead, setAheadShown] = useState<Ahead[]>([]);
  const setAhead = (next: Ahead[]) => {
    aheadNow.current = next;
    setAheadShown(next);
  };
  /** Walks shown ahead that did not happen as shown: each hero is sent back to where they really got to. */
  const takeBack = (told: { walk: { unit: string; back: HexPos | null } | null; recall: { unit: string; to: HexPos }[] }) => {
    for (const r of told.recall) renderer.current?.stopWalkAt(r.unit, r.to);
    if (told.walk?.back) renderer.current?.stopWalkAt(told.walk.unit, told.walk.back);
  };
  /**
   * The hero whose last walk out of a fight may still be called off part of the way, by clicking somewhere else while it
   * plays (walkTo): nothing has come of it but the walk, as far as has been heard. The server has the last word.
   */
  const strolling = useRef(new Set<string>());
  /**
   * A walk shown setting off from part of the way along the one before (walkTo) was answered: if the server did not
   * call the one before off there after all, the hero walks the rest of it first, and the server's walk goes on from its end.
   */
  const uncut = (entry: Ahead | null, events: readonly ZoneEvent[], ok: boolean) => {
    if (entry?.kind !== "walk" || !entry.cut || entry.off) return;
    if (ok && events.some((ev) => ev.t === "moved" && ev.id === entry.unit && ev.cut)) return;
    renderer.current?.stopWalkAt(entry.unit, entry.from);
    renderer.current?.walkUnit(entry.unit, entry.cut);
  };
  const dev = useZoneDev();

  // ---------- the connection, and playing out what happened ----------

  const zone = useZone(code, { onRefused: (n) => {
    // Refused: whatever was shown for it is taken back, and the bar has its Action again.
    const told = settle(aheadNow.current, n, false, []);
    takeBack(told);
    uncut(told.entry, [], false);
    setAhead(told.ahead);
  }, onVoteEnded: (why) => setNote(why), onAbandoned: (place) => {
    // The crew has let this map go: home to the Harbor, with no map to sail back out to.
    letGo.current = true;
    goHome.current();
    setNote(`${place} is let go: the crew starts it afresh next time.`);
  }, onSaid: (id, who, text) => {
    // Over the speaker's head for a few seconds, and in the log for good.
    renderer.current?.say(id, text);
    logAdd({ k: "chat", who, text, ...(id === youNow.current ? { mine: true } : {}) });
  }, onUpdate: (next, events, prev, ack) => {
    for (const u of next.units) names.current.set(u.id, u.name);
    mapNow.current = next.map;
    youNow.current = next.you;
    // The answer to something of your own that was shown ahead of it: what of that stood, and what is taken back.
    // Settled as it comes, even if it is played out later: the state believed (believe) is the newest the server
    // has sent with what is still unanswered on top, and an answered thing left on top would be counted twice.
    const told = ack !== undefined ? settle(aheadNow.current, ack, true, events) : null;
    if (told) {
      takeBack(told);
      uncut(told.entry, events, true);
      setAhead(told.ahead);
      // Something came of a walk (a band took notice, the ground acted): it is not to be called off part of the way.
      const entry = told.entry;
      if (entry?.kind === "walk" && !events.every((ev) => ev.t === "moved" && ev.id === entry.unit)) strolling.current.delete(entry.unit);
    }
    // An update with nothing to show (a pack sent again, someone away or back) does not wait its turn: it is where
    // the picture ends up once the one being shown has played out (its last step takes settled.current).
    if (events.length === 0 && !told && replaying.current && backlog.current.length === 0) {
      settled.current = { units: next.units, surfaces: next.surfaces, pois: next.map.pois };
      return;
    }
    // In a fight, one that comes while another is being shown waits for it to finish (playNext), and the one being
    // shown goes a little faster for each waiting: turns are seen one after another. Out of one, nothing waits its
    // turn (a group walking together is a walk each, and all set off at once): each cuts short the one before, as
    // does each when too many are behind, or in a hidden tab that draws nothing; only the last is played out in full.
    const fighting = !!next.encounter || (!!prev && !!asState(prev).encounter);
    backlog.current.push({ next, events, prev, told });
    if (!replaying.current || !fighting || document.hidden || backlog.current.length > BACKLOG_MAX) {
      while (backlog.current.length > 0) playOut(backlog.current.shift()!);
    } else playing.current?.rate(paceBehind(backlog.current.length));
  } });

  /** The next update waiting to be played out, if any, now that the one before it has been. */
  function playNext() {
    const item = backlog.current.shift();
    if (item) playOut(item);
  }

  /** Play out one update from the server: what happened in it, shown in turn, on its own clock (zone/playback.ts). */
  function playOut({ next, events, prev, told }: Queued) {
    // What a voyage plays of its own (a harpoon's flight, and its catch hauled in).
    voyageNow.current?.onEvents(events);
    const name = (id: string | null | undefined) => (id ? (names.current.get(id) ?? (isCrateId(next, id) ? "the crate" : "Someone")) : "Something");
    setHeldFight(prev && asState(prev).encounter && !next.encounter && events.some((ev) => ev.t === "fight_end") ? asState(prev).encounter : null);
    // Anything still playing from the last update is finished at once.
    for (const t of timers.current) clearTimeout(t);
    timers.current = [];
    playing.current?.stop();
    // Nor is any shot still in the air waited for: the view lets it go.
    renderer.current?.shotsDone();
    // Whoever it had not yet shown walking sets off now, to where it took them: cut short, but nobody skips ground.
    for (const go of unwalked.current) go();
    unwalked.current.clear();
    const play = playback();
    play.rate(paceBehind(backlog.current.length));
    playing.current = play;
    owed.current.clear();
    const end: Picture = { units: next.units, surfaces: next.surfaces, pois: next.map.pois };
    let from = settled.current;
    settled.current = end;
    const walked = told?.walk ?? null;
    if (walked && walked.kept > 0 && told?.entry?.kind === "walk" && from) {
      // As much of the walk as stood is already on screen: the picture starts from there, with no step back first.
      const there = told.entry.path[walked.kept - 1];
      from = { ...from, units: from.units.map((u) => (u.id === walked.unit ? { ...u, pos: there } : u)) };
      if (prev && events.length > 0) setPicture(from);
    }
    /** How much of a walk shown ahead has already played, in ms: it comes off the wait for the walk's own events. */
    let played = walked ? performance.now() - walked.at : 0;
    /** Your own action's name went up over the hero at the click: it is not put up a second time. */
    let named = told?.entry?.kind === "act" && told.entry.named ? told.entry.unit : null;
    if (!prev || !from || events.length === 0) {
      // Nothing to play out: whatever was being shown is over.
      replaying.current = false;
      setSpot(null);
      setWatching(false);
      setPicture(end);
      return playNext();
    }
    replaying.current = true;
    const yours = (id: string) => next.units.some((u) => u.id === id && (ownHero(next, u.id) || ownHero(next, u.controller)));
    /** One of yours is in the fight: the view follows whoever's turn it is, and frames their shots (render/fightCamera.ts). */
    const inFight = !!next.encounter && next.encounter.order.some(yours);
    // The turn has passed to the enemy in this: it is watched through before the turn is yours again.
    setWatching(!!next.encounter && events.some((ev) => ev.t === "turn"));
    const { many, last } = runs(events);
    const marching = marches(events, next.units);
    /** When the last far-off marcher's walk will have finished playing. */
    let marchEnd = 0;
    const cards = cardsFor(events, many);
    const carried = new Set([...cards.values()]);
    const outcomes = outcomesFor(events, (id) => [...next.units, ...from.units].find((u) => u.id === id)?.side);

    const draft: Picture = structuredClone(from);
    /** The thing last used, whose blows the hits and misses after it are. */
    /** `hopAt`: when the last bolt of a chain landed (performance.now), for the next to leap on from it. */
    let use: { id: string; what: string; look: ReturnType<typeof fxFor>; last: THREE.Vector3 | null; wave?: Wave; hopAt?: number; move?: { def: MoveDef; run: MoveRun } } | null = null;
    /** Whether the events being shown come of an ability that has a move of its own (render/moves): what they do to its targets is shown together, as the move strikes them. */
    let inMove = false;
    /** Run `go` when a wave rolling from `wave.from` reaches `to` (at once if there is no wave). */
    const whenReached = (wave: Wave | undefined, to: THREE.Vector3, go: () => void) => {
      if (!wave) return go();
      void wave.rolled.then((t0) => {
        const due = t0 + wave.from.clone().setY(0).distanceTo(to.clone().setY(0)) * WAVE_PACE * 1000 - performance.now();
        if (due <= 0) go();
        else timers.current.push(setTimeout(go, due));
      });
    };
    const find = (id: string) => draft.units.find((u) => u.id === id);
    /**
     * A use or a blow from `id` at a unit or a hex further off than a hand reaches, in a fight of yours: what has the
     * view draw back to take in both ends of it (unless they are on screen already), to be run as it is shown. What
     * that returns lets it go, once what came of it has been seen. Null for anything nearer, and outside a fight.
     */
    const shotFrom = (id: string, at: HexPos | null | undefined, target?: string | null) => {
      const user = find(id);
      if (!inFight || !user || !at || target === id || hexDistance(user.pos, at) <= 1) return null;
      const to = target ?? at;
      return () => renderer.current?.frameShot(id, [to], shotFloor(renderer.current?.canvas));
    };
    const lines: string[] = [];
    /** Who last struck each one, so one that goes down falls away from them. */
    const struck = new Map<string, string>();
    let at = 0;
    const later = (run: () => void) => play.at(at, run);
    /**
     * Hold the clock, from now on the timeline, until each of these units' figures is where the picture being drawn
     * has it now (the draft): a walk, a leap or a fling of theirs is seen to finish before what comes next is shown.
     * The times on the timeline are guesses at how long each takes; this is the figure itself. So a blow or a spell
     * is never played at a hex its target has yet to walk into.
     */
    const arrive = (ids: Iterable<string | null | undefined>) => {
      const where = [...new Set(ids)].flatMap((id) => {
        const u = id ? find(id) : undefined;
        return u && !u.lost ? [{ id: u.id, at: u.pos }] : [];
      });
      if (where.length === 0) return;
      later(() => {
        const view = renderer.current;
        if (!view) return;
        const go = play.hold(ARRIVE_MAX_MS);
        view.whenThere(where, () => go());
      });
    };
    /** Whoever the last thing shown was done by, so a new actor can be announced once as their turn comes up. */
    let acting: string | null = null;
    /**
     * One striking at someone as they leave its reach (a "reaction" event), until its blow (the one "used" after it) is
     * shown: that blow is out of its turn, so it is not announced as one, and whoever was acting still is.
     */
    let reacting: string | null = null;
    const nowActing = (id: string, afar = false) => {
      if (id === acting) return;
      acting = id;
      // One still marching in from across the map is not announced, and the view stays where the fight is.
      if (afar) return;
      const unit = find(id);
      const foe = unit?.side === "enemy";
      const where = unit?.pos;
      later(() => {
        setSpot(id);
        // An enemy's turn is heard and announced, and the view goes to it and, in a fight of yours, stays with it
        // wherever it goes. Your own is announced by its own event.
        if (foe && next.encounter) {
          sounds.zone("turn.enemy");
          if (inFight) renderer.current?.watch(id);
          else if (where) renderer.current?.lookAt(where, true);
          announce("enemy", `${unit?.name ?? "The enemy"}'s turn`);
          logAdd({ k: "turn", name: unit?.name ?? "The enemy", side: "enemy" });
        } else if (inFight) {
          // A hero acting (back to them after an enemy's strike as they passed it, say): the view goes with them again.
          renderer.current?.watch(id);
        }
      });
    };
    /** The last of each run's falls: several struck down at once fall together, and the last of them is waited for. */
    const lastFall = new Set<number>();
    events.forEach((ev, i) => {
      if (ev.t !== "down") return;
      if (!many[i]) return void lastFall.add(i);
      let k = i + 1;
      while (k < events.length && !CAUSES.has(events[k].t) && events[k].t !== "down") k++;
      if (k >= events.length || events[k].t !== "down" || !many[k]) lastFall.add(i);
    });
    /** Whether an attack roll has come up since the last thing anyone set out to do (CAUSES): the saves after it are not given cards of their own. */
    let attacked = false;
    for (const [i, ev] of events.entries()) {
      // (A shove's driving them back is still the attack's doing: catching the edge after it is one of its saves.)
      if (CAUSES.has(ev.t) && ev.t !== "shoved") attacked = false;
      if (CAUSES.has(ev.t) && ev.t !== "shoved") inMove = false;
      // What is not a far-off march waits for the marchers before it to finish their walks: nothing is cut short.
      if (!marching[i] && marchEnd > at) at = marchEnd;
      // Nor is it shown till whoever it is done by or to, and whoever was last acting, has got where they are going.
      if (!marching[i]) arrive([...involved(ev), acting]);
      // Whatever a move or a condition's look is listening for (ctx.onEvent) is told as this is shown.
      later(() => {
        movers.current?.deliver(ev);
        looks.current?.deliver(ev);
      });
      /** Run once the picture has caught up with this event (see the end of the loop). */
      let afterShown: (() => void) | null = null;
      /** A shot of this event's that the view has drawn back to frame (shotFrom): let go once it is all seen. */
      let framed: (() => void) | undefined;
      const say = (line: string, tone?: "good" | "bad" | "dim", mods?: RollMod[]) => later(() => logAdd({ k: "note", text: line, ...(tone ? { tone } : {}), ...(mods?.length ? { mods } : {}) }));
      const sideOf = (id: string | null | undefined): "hero" | "enemy" | "none" => (id ? (find(id)?.side ?? next.units.find((u) => u.id === id)?.side ?? "none") : "none");
      const view = renderer.current;
      /** The unit makes its gesture (a cast, or a bow drawn), and `go`, what leaves its hand, runs as the gesture ends: at once with no view to draw it. */
      const cast = (id: string, name: string, x: number, z: number, go: () => void, thrown = false) => (view ? view.cast(id, name, x, z, go, thrown) : go());
      const reacts = ev.t === "used" && ev.id === reacting;
      const doing = ev.t === "began" || ev.t === "stood" || ev.t === "reeled" || ev.t === "vigor" || ev.t === "moved" || ev.t === "used" || ev.t === "jumped" || ev.t === "blinked";
      if (doing) reacting = null;
      if (doing && !reacts && next.encounter?.order.includes(ev.id)) {
        // A turn begins with its `began`, before anything its start does (a Healing Aura, the ground). So the pace of
        // an enemy's turns is kept here: a beat after the last thing the one before it did, its turn is announced, and
        // a beat more before anything of it is shown. (Not for one marching in from afar, and not for a hero, whose player sets the pace.)
        const fresh = ev.id !== acting && !marching[i] && find(ev.id)?.side === "enemy";
        if (fresh && acting !== null) at += TURN_END_BEAT;
        nowActing(ev.id, marching[i]);
        if (fresh) at += TURN_BEAT;
        // A hero's turn beginning with something of its own (a Healing Aura, the ground): the view goes to them first.
        else if (ev.t === "began" && !marching[i] && find(ev.id)?.side === "hero" && events[i + 1] && !CAUSES.has(events[i + 1].t)) at += BEGIN_PAN_MS;
      }
      /** How many of this walk's first hexes were shown ahead of the answer, and are walked (or being walked) already. */
      const already = ev.t === "moved" && walked && ev.id === walked.unit ? (walked.shown.get(i) ?? 0) : 0;
      // A move that is shown later than now is owed: until it has been, the picture is behind where the unit really is.
      const owe = (id: string) => {
        if (at === 0) return;
        owed.current.add(id);
        later(() => owed.current.delete(id));
      };
      if (ev.t === "moved") {
        const u = find(ev.id);
        if (u) u.pos = ev.path[ev.path.length - 1];
        const rest = ev.path.slice(already);
        if (rest.length > 0) {
          // Given to the renderer at its time, or at once should this playback be cut short before then (see unwalked).
          // A walk that calls off the one before it part of the way sets off from there (unless that is already shown).
          const go = () => {
            if (ev.cut && already === 0) renderer.current?.stopWalkAt(ev.id, ev.cut);
            renderer.current?.walkUnit(ev.id, rest);
          };
          unwalked.current.add(go);
          later(() => unwalked.current.delete(go) && go());
          owe(ev.id);
        }
      } else if (ev.t === "jumped") {
        const u = find(ev.id);
        if (u) u.pos = ev.to;
        // A leap, not a walk; the view sounds it, timed to the landing. The leap of a Lunge is held for its blow,
        // which carries the leaper there itself (signatureMoves.ts wolfLunge), and the blow's sound is its own.
        const lunge = lungeBlow(events, i, find);
        // A dash (a Cave Bat's Fell Swoop) is its ability's own move, played as it goes (WorldRenderer.dashUnit).
        const dash = ev.dash;
        const go = () =>
          renderer.current
            ? lunge
              ? renderer.current.lungeFrom(ev.id)
              : dash
                ? renderer.current.dashUnit(ev.id, ev.to, dash.name, dash.through)
                : renderer.current.leapUnit(ev.id, ev.to)
            : lunge || dash || sounds.zone("jump");
        unwalked.current.add(go);
        later(() => unwalked.current.delete(go) && go());
        owe(ev.id);
      } else if (ev.t === "blinked") {
        const u = find(ev.id);
        const was = u ? u.pos : null;
        if (u) u.pos = ev.to;
        // Phase Treads: thinned to a shimmer, a streak across, and back in with a ring of light.
        if (ev.phase) {
          later(() => {
            sounds.zone("jump");
            const fx = spells.current;
            if (was && fx) {
              fx.flash(point(was, 0.5), PHASE_COLOR, 0.9);
              fx.ring(point(was, 0.05), 0.8, PHASE_COLOR, 0.4);
              fx.burst(point(was, 0.5), PHASE_COLOR, 10);
            }
            // A beat later the streak crosses, and they are there.
            window.setTimeout(() => {
              const fx = spells.current;
              if (was && fx) fx.beam(point(was, 0.6), point(ev.to, 0.6), PHASE_COLOR, 0.12);
              // A faint trail of afterimages strung out behind them, fading toward where they land.
              view?.afterimages(ev.id, ev.to, PHASE_COLOR);
              view?.blinkUnit(ev.id, ev.to);
              if (!fx) return;
              fx.flash(point(ev.to, 0.5), PHASE_COLOR, 1.2);
              fx.ring(point(ev.to, 0.05), 1.1, PHASE_COLOR, 0.6);
              fx.burst(point(ev.to, 0.5), "#f3e8ff", 8);
            }, 180);
          });
        } else {
          // Gone in a puff and there: no walk, no leap. Smoke where they were, and where they come out.
          later(() => {
            sounds.zone("jump");
            if (was) spells.current?.puff(point(was, 0.3));
            view?.blinkUnit(ev.id, ev.to);
            spells.current?.puff(point(ev.to, 0.3));
          });
        }
        owe(ev.id);
      } else if (ev.t === "dived") {
        // Under the water and up across her (a Kraken's Dive): a heave of sea where it goes down, and where it comes up.
        const u = find(ev.id);
        if (u) u.pos = ev.to;
        later(() => {
          view?.diveUnit(ev.id, ev.to);
          const fx = spells.current;
          const splash = (p: HexPos) => {
            const at = point(p, 0.15);
            fx?.ring(at, 1.4, SEA_FOAM, 0.6);
            fx?.burst(at, SEA_FOAM, 12);
            sounds.sea("splash", { x: at.x, z: at.z });
          };
          splash(ev.from);
          window.setTimeout(() => splash(ev.to), DIVE.s * 1000 * 0.55);
        });
        say(`${name(ev.id)} dives under her, and comes up on her other side.`);
        owe(ev.id);
      } else if (ev.t === "fell") {
        // Over an edge and down: the knock that sent them is already under way, and the harm of it follows.
        later(() => view?.floatOver(ev.id, ev.levels >= 3 ? "A long fall!" : "Falls!", "#ffb070"));
        say(`${name(ev.id)} falls ${ev.levels} levels.`, "bad");
      } else if (ev.t === "held") {
        later(() => {
          view?.floatOver(ev.id, "Catches the edge!", "#9fe8ff");
          view?.floor(ev.id);
        });
        say(`${name(ev.id)} catches the edge, and does not go over.`);
      } else if (ev.t === "sunk") {
        const u = find(ev.id);
        const gone = u?.side === "enemy";
        // An enemy that goes in is not seen again: it is off the picture from here.
        if (u && gone) u.lost = ev.pit;
        owe(ev.id);
        later(() => {
          sounds.zone("shove", view?.whereIs(ev.id));
          view?.sink(ev.id, ev.into, !!gone, (at) => {
            sounds.surface(ev.pit === "lava" ? "fire" : "water", { x: at.x, z: at.z });
            if (ev.pit !== "void") spells.current?.ring(at, 2.2, ev.pit === "lava" ? "#ff8a3a" : "#7dd3fc");
          });
        });
        const where = ev.pit === "lava" ? "into the lava" : ev.pit === "water" ? "into the deep water" : "over the edge";
        say(gone ? `${name(ev.id)} goes ${where}, and is gone.` : `${name(ev.id)} goes ${where}, and is hauled back to the brink, down.`, gone ? "good" : "bad");
      } else if (ev.t === "looked") {
        // Your own look into something (or one of your party's): its window opens. Anyone else's is their own business.
        if (ownHero(next, ev.id)) {
          const found = next.loot?.find((s) => s.id === ev.spot);
          // Nothing there (it had nothing on it, or someone has had it all already): said, with no window opened on nothing.
          // A body is searched with those beside it (lootGroup): nothing on any of them.
          if (found && lootGroup(next, found).every((s) => lootIn(s, ev.id)?.length === 0)) later(() => setNote(`There is nothing ${found.kind === "body" ? "on" : "in"} it.`));
          else later(() => setLooting(ev.spot));
        }
      } else if (ev.t === "took") {
        // Said to everyone, with where it came out of: a body or a chest is first come, first served, and the rest should know what has gone.
        const from = next.loot?.find((s) => s.id === ev.spot);
        const where = !from ? "" : from.kind === "spoils" ? " from their share of the spoils" : from.kind === "chest" ? ` from ${from.chest === "hoard" ? "the hoard" : from.chest === "vault" ? "the strongbox" : "the chest"}` : from.kind === "crate" ? " from a broken crate" : ` from the fallen ${from.name}`;
        say(`${name(ev.id)} takes ${ev.items.map(lootLine).join(", ")}${where}.`, "good");
        // Someone else has had the last of what you were looking into: its window shuts, and this is why.
        if (from && !ownHero(next, ev.id) && lootingNow.current === ev.spot && sharedLoot(from) && from.shared?.length === 0) setNote(`${name(ev.id)} took the last of it.`);
        later(() => view?.pickups(ev.id, ev.items.map((item) => ({ text: `+${lootLine(item)}`, color: item.t === "gold" ? "#ffd23f" : item.t === "gear" ? "#c4b5fd" : item.t === "stone" ? "#7fd0ff" : "#e8dcc0" }))));
        if (ownHero(next, ev.id)) later(() => void refresh());
      } else if (ev.t === "seen") {
        const u = find(ev.id);
        if (u) u.conditions = u.conditions.filter((c) => c.kind !== "unseen");
        later(() => view?.floatOver(ev.id, "Seen!", CONDITION_INFO.unseen.color));
        say(`${name(ev.id)} gives themselves away.`);
      } else if (ev.t === "heavy") {
        // Something tried to move one bigger than a hex, or one who holds what keeps them put: it stays put, and says why.
        const why = ev.why;
        later(() => view?.floatOver(ev.id, why ? `${why}!` : "Too Heavy!", "#e6e1d6"));
        say(why ? `${name(ev.id)} holds their ground (${why}).` : `${name(ev.id)} is too heavy to move.`);
      } else if (ev.t === "shoved") {
        const u = find(ev.target);
        const to = ev.to;
        if (u && to) u.pos = to;
        // Swept away by a wave: not till it reaches them. Everything after waits too, so the picture never has them
        // at the end of the line before the wave gets there.
        const wave = use && use.id === ev.id ? use.wave : undefined;
        // (The clock stood still through the gesture that sent it: only its roll across the ground is waited for.)
        if (wave) at = Math.max(at, wave.at + point(ev.from).setY(0).distanceTo(wave.from.clone().setY(0)) * WAVE_PACE * 1000);
        owe(ev.target);
        later(() => {
          // Flung back and off their feet; with nowhere to go, flattened where they stand. Hauled in on a line, they stay on their feet.
          sounds.zone("shove", view?.whereIs(ev.target));
          if (to && ev.flung) view?.fling(ev.target, to);
          else if (to) view?.knock(ev.target, ev.path ?? to, !ev.pulled);
          else view?.floor(ev.target, undefined, ev.id);
          if (!ev.pulled) timers.current.push(setTimeout(() => sounds.zone("fall", view?.whereIs(ev.target)), ev.flung ? 800 : 260 + 180 * Math.max(0, (ev.path?.length ?? 1) - 1)));
        });
        // One forced movement is one event, however far it goes (combat.ts Force): said once.
        say(ev.flung && to ? `${name(ev.target)} is thrown up into the air.` : !to ? `${name(ev.id)} shoves ${name(ev.target)}, who has nowhere to go and falls.` : ev.pulled ? `${name(ev.id)} hauls ${name(ev.target)} in.` : wave ? `${name(ev.target)} is swept away.` : `${name(ev.id)} shoves ${name(ev.target)} back.`);
      } else if (ev.t === "used") {
        // Getting away has a line of its own (fled).
        if (ev.again) say(`The ground heaves: ${name(ev.id)}'s ${ev.name}.`);
        else if (ev.what !== "flee") say(`${name(ev.id)}: ${ev.name}${ev.target ? ` on ${name(ev.target)}` : ""}.`);
        const user = find(ev.id);
        const from = user ? point(user.pos, 0.9) : null;
        const thrown = ev.what.startsWith("throw:") ? (ev.what.slice(6) as Throwable) : null;
        // An enemy's ability (by its id, as a hero's is): it may have a move of its own (zone/ownMoves.ts).
        const foeMove = !!ENEMY_ABILITIES[ev.what];
        const look = fxFor(ev.what, foeMove && !ev.target);
        // Where each target of this use stood, so lightning can run from one to the next.
        // A wave strikes each one as it reaches them: when it set off is known once the gesture has let it go.
        let rolled: (t: number) => void = () => {};
        const wave = look.kind === "wave" && from ? { from, at, rolled: new Promise<number>((done) => (rolled = done)) } : undefined;
        use = { id: ev.id, what: ev.what, look, last: from, wave };
        // What it covers, for the things that come up out of the ground or roll across it.
        const covered = user && ABILITIES[ev.what] ? abilityArea(asState({ ...next, units: draft.units }), user, ev.what, ev.at, ev.target, ev.lean, ev.hexes, ev.leans) : [];
        // An ability with a move of its own (render/moves/<id>.ts) plays that in place of its usual look. Everything it
        // does to its targets then waits on the move's own say of when each is struck (Strikes), and is shown together.
        const moveDef = !foeMove && !thrown && !ev.tossed && ev.what !== "join" && !ev.what.startsWith("drink:") && user && ABILITIES[ev.what] && movers.current && renderer.current ? moveFor(ev.what) : undefined;
        if (moveDef && user && movers.current) {
          const results = resultsOf(events, i, ev.what, CAUSES);
          const call = effectOf(tacticOf(ev.what), "callAlly")?.call;
          // What it leaves on the ground (Siren's Call's siren, a Stone Wall, a Depth Charge's mine) is kept out of sight
          // on every hex it was laid on until the move hands over to it (MoveDef laysImage).
          const laid = ev.hexes?.length ? ev.hexes : ev.at ? [ev.at] : [];
          const holdAt = moveDef.laysImage && laid.length ? laid : null;
          if (holdAt) layer.current?.holdImage(holdAt);
          const run = movers.current.prepare(
            moveDef,
            moveInputFor({
              renderer: renderer.current!,
              point,
              ability: { id: ev.what, name: ev.name, color: look.color },
              user,
              units: draft.units,
              results,
              covered,
              aimed: ev.at ?? null,
              aimedAt: ev.target,
              picked: ev.hexes ?? (ev.at ? [ev.at] : []),
              shoves: shovesFrom(events, i, CAUSES),
              leapsTo: leapOf(events, i, ev.id, CAUSES),
              groundAt: (h) => ({ biome: tileAt(next.map, h)?.biome ?? "", surface: draft.surfaces[posKey(h)]?.kind ?? null }),
              summons: summonsFrom(events, i, ev.id, CAUSES, (id, nth) => next.units.find((u) => u.id === id)?.kind ?? (call ? SUMMON_CALLS[call][nth] : undefined)),
              shield: (uid) => shownNow.current?.units.find((u) => u.id === uid && u.hp > 0)?.conditions.find((c) => c.kind === "bolstered")?.amount ?? 0,
              holds: (id, kind) => !!shownNow.current?.units.find((u) => u.id === id && u.hp > 0)?.conditions.some((c) => c.kind === kind),
              ...(holdAt ? { revealImage: () => layer.current?.revealImage(holdAt) } : {}),
            }),
          );
          use.move = { def: moveDef, run };
          inMove = true;
        }
        // Whoever stands where it lands has got there before it is shown (see arrive).
        const aimed = ev.at ? [...covered, ev.at] : covered;
        arrive(draft.units.filter((u) => u.hp > 0 && aimed.some((p) => p.q === u.pos.q && p.r === u.pos.r)).map((u) => u.id));
        // Constellation: the lines of starlight, from the star it was cast at through each ally in turn, as they stood when it was cast.
        const links = user && ev.at && effectOf(tacticOf(ev.what), "starStrike") ? constellationLinks(asState({ ...next, units: draft.units }), user, ev.at).map((l) => [point(l.from, 0.9), point(l.to.pos, 0.9)] as const) : [];
        const said = named === ev.id;
        if (said) named = null;
        // A thunderclap that does no harm has no blow to ride on (Roar of Thunder Stuns and throws): it is played
        // here, at whoever it is aimed at, and what it does to them waits till it reaches them.
        const struckBy = look.kind === "thunder" && ev.target && !ABILITIES[ev.what]?.damage ? find(ev.target) : undefined;
        const clap = struckBy ? point(struckBy.pos, 0.8) : null;
        const gesture = cast;
        /**
         * When what comes of it would be shown had nothing been waited for: once it has landed, that pause is spent.
         * Not for a wave, whose reach along the ground is timed from when it set off (see shoved).
         */
        const due = wave ? undefined : at + dwell(ev, many[i], events[i + 1]);
        // Shot or cast at someone or somewhere out of a hand's reach: the view takes in both ends from the wind-up on.
        const shot = shotFrom(ev.id, ev.target ? find(ev.target)?.pos : ev.at, ev.target);
        later(() => {
          framed = shot?.();
          const fxs = spells.current;
          if (!said) view?.floatOver(ev.id, ev.name, "#fff1c9");
          if (!fxs || !from || !user) return;
          // Joining a shanty: a few notes in its colour rise off the one who joins, and nothing is swung at the Bard.
          if (ev.what === "join") {
            const bard = ev.target ? find(ev.target) : undefined;
            const kind = bard ? shantyOf(bard)?.kind : undefined;
            if (kind) fxs.chime(point(user.pos, 0.05), CONDITION_INFO[kind].color, SONG_MOOD[kind] ?? "lively");
            return;
          }
          // What comes of it (the blows it lands, the ground it changes, whoever it moves) waits till it leaves the
          // hand or the blow comes down, and, flung or fallen from the sky, till it lands: the clock stops till then.
          const release = play.hold();
          let held = false;
          /** `go`, as the gesture lets it go, and the clock on after it. */
          const thenOn = (go: () => void) => {
            held = true;
            return () => {
              go();
              release(due);
            };
          };
          /** Something in flight: the clock waits on till the function returned is called as it lands. */
          const landing = () => {
            const down = play.hold();
            return () => down(due);
          };
          const cast: typeof gesture = (id, name, x, z, go, thrown) => gesture(id, name, x, z, thenOn(go), thrown);
          // Nothing let go of (a guard, a blessing, a drink): the clock goes on as soon as it is shown.
          queueMicrotask(() => {
            if (!held) release();
          });
          if (thrown && ev.at) {
            sounds.zone("throw", view?.whereIs(ev.id));
            const land = point(ev.at, 0.05);
            cast(
              ev.id,
              ev.name,
              land.x,
              land.z,
              () => {
                const down = landing();
                fxs.launch("flask", from, land, THROW_COLOR[thrown], () => {
                  down();
                  sounds.zone("shatter", { x: land.x, z: land.z });
                  fxs.ring(land, 2.4, THROW_COLOR[thrown]);
                  // Acid leaves nothing lying on the ground: it eats into it, fizzing and fuming, and is spent.
                  if (thrown === "acid") fxs.fizz(land, THROW_COLOR.acid);
                });
              },
              true,
            );
            return;
          }
          // A buoy thrown to a fallen ally out of arm's reach (the Lifebuoy): it sails over, and they are hauled up as it lands.
          const caught = ev.tossed && ev.target ? find(ev.target) : undefined;
          if (caught) {
            sounds.zone("throw", view?.whereIs(ev.id));
            const land = point(caught.pos, 0.3);
            cast(ev.id, ev.name, land.x, land.z, () => {
              const down = landing();
              fxs.launch("buoy", from, land, BUOY_COLOR, down);
            }, true);
            return;
          }
          if (ev.what.startsWith("drink:")) return fxs.motes(point(user.pos, 0.3), "#7dff9a");
          // An ability with a move of its own: the caster's gesture, then the move. The clock waits (landing) for the
          // first target the move strikes; each hit, miss and heal after waits for its own target's strike (see hit).
          const mv = use?.id === ev.id && use.what === ev.what ? use.move : undefined;
          if (mv) {
            const strikes = mv.run.strikes;
            // A blow is swung by hand as usual, and the move plays over it as it lands (see hit): nothing to start here.
            if (mv.def.gesture === "blow") return;
            const down = landing();
            strikes.onFirst(() => down());
            const start = () => mv.run.start();
            const gesture = mv.def.gesture ?? "cast";
            // Toward what it is aimed at, or the middle of what it covers, or whoever it reaches.
            const toward = ev.at ? point(ev.at, 0.05) : covered[0] ? point(covered[0], 0.05) : (ev.target ? find(ev.target) : undefined) ? point(find(ev.target!)!.pos, 0.05) : from;
            if (!view || gesture === "none") start();
            else if (gesture === "burst") view.burst(ev.id, ev.name, mv.def.magic ?? false, thenOn(start));
            else cast(ev.id, ev.name, toward.x, toward.z, start);
            return;
          }
          // A star brought down on one target falls on where they stand.
          const struck = look.kind === "meteor" && !ev.at && ev.target ? find(ev.target)?.pos : undefined;
          const aim = ev.at ? point(ev.at, 0.05) : struck ? point(struck, 0.05) : null;
          // An enemy ability with a move of its own is played as that, whatever its usual look (zone/ownMoves.ts): round
          // its user, or at the spot it is thrown at, now; one at a single target, as the blow is told (see hit).
          const own = foeMove && view?.ownsMove(ev.id, ev.name, ev.what) ? ownRoute(ev.name, user?.kind, ev.what) : null;
          // Its second part (an Earthquake's heave) goes off from the middle of where its user stood when it was first
          // used: from the ground it cracked, not from wherever it is now.
          const centre = ev.again && ev.at && user ? span(user, ev.at).map((p) => point(p)).reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(span(user, ev.at).length) : undefined;
          // A call for more of its side (a Brood Swarm): where each it calls will stand, for its move to bring them there.
          // Where each was called, not where it is by the end of this: it may take its turn and walk off in it.
          const calls = events.flatMap((e) => (e.t === "summoned" && e.by === ev.id ? [point(e.at)] : []));
          if (own === "burst" && view) return void view.burst(ev.id, ev.name, false, thenOn(() => {}), !!ev.again, centre, calls);
          // One thrown onto a clump of hexes (`area`: an Acid Splash, an Immolate) lands in the middle of the clump, not
          // on the hex it was aimed at, which is at one edge of it.
          const spread = spreadOf(enemyAbilityNamed(ev.name, user?.kind, ev.what));
          const area = spread?.shape === "cluster" ? spread.size : undefined;
          const clump = own === "at" && area && ev.at && user ? clusterHexes({ map: next.map }, user.pos, ev.at, area) : [];
          const middle = clump.length > 0 ? clump.map((p) => point(p, 0.05)).reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(clump.length) : aim;
          if (own === "at" && view && middle) return view.moveAt(ev.id, ev.name, middle, landing());
          // A dash is played as its user is seen to go, from the dash it is told by (see jumped).
          if (own === "blow" || own === "dash") return;
          if (links.length > 0) {
            const last = links[links.length - 1][1];
            const star = links[0][0];
            cast(ev.id, ev.name, star.x, star.z, () => {
              // The star comes out first, the lines run from it one after another, and it fades once the last is drawn.
              fxs.star(star, look.color, 0.25 + links.length * 0.14 + 0.35);
              links.forEach(([a, b], i) => timers.current.push(setTimeout(() => fxs.beam(a, b, look.color), 250 + i * 140)));
            });
            return;
          }
          // Stars brought down on several picked one by one (Star Cluster): one on each, close behind each other.
          if (look.kind === "meteor" && ev.hexes && ev.hexes.length > 0) {
            const spots = ev.hexes.map((p) => point(p, 0.05));
            cast(ev.id, ev.name, spots[0].x, spots[0].z, () => {
              const down = landing();
              spots.forEach((spot, i) =>
                timers.current.push(
                  setTimeout(() => fxs.launch("meteor", from, spot, look.color, () => {
                    if (i === 0) down();
                    fxs.ring(spot, 1.8, look.color);
                  }), i * 160),
                ),
              );
            });
          } else if (look.kind === "meteor" && aim) {
            cast(ev.id, ev.name, aim.x, aim.z, () => {
              const down = landing();
              fxs.launch("meteor", from, aim, look.color, () => {
                down();
                fxs.ring(aim, 2.6, look.color);
              });
            });
          } else if (look.kind === "storm" && aim) {
            cast(ev.id, ev.name, aim.x, aim.z, () => {
              fxs.strike(aim, look.color);
              fxs.ring(aim, 2.6, look.color);
            });
          } else if (look.kind === "rain" && aim) {
            cast(ev.id, ev.name, aim.x, aim.z, () => fxs.gather(aim, look.color));
          } else if (look.kind === "lob" && aim) {
            cast(ev.id, ev.name, aim.x, aim.z, () => {
              const down = landing();
              fxs.launch("bolt", from, aim, look.color, () => {
                down();
                fxs.ring(aim, 2.4, look.color);
              });
            });
          } else if (look.kind === "beam" && covered.length > 0) {
            const end = point(covered[covered.length - 1], 0.9);
            cast(ev.id, ev.name, end.x, end.z, () => fxs.beam(from, end, look.color));
          } else if (look.kind === "spot" && ev.target) {
            // The Black Spot: no blow to ride on (it does no harm of itself). Pressed on as the hand points, and held
            // over whoever carries it for as long as the picture shows them carrying it.
            const marked = ev.target;
            const on = find(marked);
            if (on) {
              const at = point(on.pos, 0.8);
              cast(ev.id, ev.name, at.x, at.z, () =>
                fxs.spot(
                  {
                    key: `spot:${marked}`,
                    follow: () => renderer.current?.unitHead(marked) ?? null,
                    holding: () => !!shownNow.current?.units.find((u) => u.id === marked && u.hp > 0)?.conditions.some((c) => c.kind === "black_spot"),
                  },
                  look.color,
                ),
              );
            }
          } else if (look.kind === "beacon" || look.kind === "aura") {
            // An aura taken up: played or cast, a ring out over its reach, and then its beams (a Beacon) or its ring (a
            // Healing Aura) on the user, following them, for as long as the picture shows them carrying it.
            view?.bless(ev.id, null);
            const holder = ev.id;
            const kind = look.kind === "beacon" ? "beacon" : "healing_aura";
            const holding = () => !!shownNow.current?.units.find((u) => u.id === holder && u.hp > 0)?.conditions.some((c) => c.kind === kind);
            timers.current.push(
              setTimeout(() => {
                fxs.ring(point(user.pos, 0.05), 3.4, look.color, 0.7);
                if (look.kind === "beacon") fxs.beacon({ key: `beacon:${holder}`, follow: () => renderer.current?.unitHead(holder) ?? null, holding }, look.color);
                else fxs.aura({ key: `healing_aura:${holder}`, follow: () => renderer.current?.unitFeet(holder) ?? null, holding }, look.color);
              }, 260),
            );
          } else if (look.kind === "bolster") {
            // A great ward: up round the user and every ally within reach of it.
            view?.bless(ev.id, null);
            const shielded = draft.units.filter((u) => u.side === user.side && u.hp > 0 && hexDistance(u.pos, user.pos) <= 2).map((u) => u.pos);
            timers.current.push(
              setTimeout(() => {
                fxs.ring(point(user.pos, 0.05), 3.4, look.color, 0.6);
                for (const p of shielded) fxs.ward(point(p, 0.3), look.color);
              }, 260),
            );
          } else if (look.kind === "nova") {
            // Flame bursts off them as the blow comes down.
            const go = () => fxs.nova(point(user.pos, 0.05), look.color);
            if (view) view.burst(ev.id, ev.name, false, thenOn(go));
            else go();
          } else if (look.kind === "sweep" && covered.length > 0) {
            // One wide swing through the hexes beside them, from one end of them to the other.
            const middle = point(user.pos);
            const angles = covered.map((p) => {
              const q = point(p);
              return Math.atan2(q.z - middle.z, q.x - middle.x);
            });
            const across = angles.reduce((v, a) => v.add(new THREE.Vector2(Math.cos(a), Math.sin(a))), new THREE.Vector2());
            const mid = Math.atan2(across.y, across.x);
            const half = Math.max(...angles.map((a) => Math.abs(Math.atan2(Math.sin(a - mid), Math.cos(a - mid))))) + 0.45;
            const go = () => fxs.sweep(point(user.pos, 0.8).setZ(middle.z), mid - half, mid + half, look.color, 1.35);
            if (view) view.burst(ev.id, ev.name, false, thenOn(go));
            else go();
          } else if (look.kind === "way" && ev.target) {
            // A path of light laid to them; the heal itself shows as it lands.
            const them = find(ev.target);
            view?.bless(ev.id, them ? point(them.pos) : null);
            if (them) timers.current.push(setTimeout(() => fxs.way(point(user.pos, 0.05), point(them.pos, 0.05), look.color), 260));
          } else if (look.kind === "snuff") {
            // Every light put out at once: a crescent moon over each that was lit.
            const lit = covered.map((p) => point(p));
            const toward = lit[0] ?? point(user.pos);
            cast(ev.id, ev.name, toward.x, toward.z, () => lit.forEach((p, i) => timers.current.push(setTimeout(() => fxs.snuff(p, look.color), i * 70))));
          } else if (look.kind === "gust" && covered.length > 0) {
            const over = covered.map((p) => point(p, 0.05));
            const mid = over[Math.floor(over.length / 2)];
            cast(ev.id, ev.name, mid.x, mid.z, () => fxs.gust(point(user.pos, 0.05), over, look.color));
          } else if (look.kind === "chart" && aim) {
            cast(ev.id, ev.name, aim.x, aim.z, () => fxs.chart(from, aim, look.color));
          } else if (look.kind === "starfire") {
            // Starfire on whoever it is for, for as long as the picture shows them carrying it.
            const holder = ev.target ?? ev.id;
            const them = find(holder);
            view?.bless(ev.id, holder !== ev.id && them ? point(them.pos) : null);
            const holding = () => !!shownNow.current?.units.find((u) => u.id === holder && u.hp > 0)?.conditions.some((c) => c.kind === "north_star");
            timers.current.push(
              setTimeout(() => fxs.starfire({ key: `star:${holder}`, follow: () => renderer.current?.unitHead(holder) ?? null, holding }, look.color, ev.what === "north_star"), 260),
            );
          } else if (look.kind === "smuggle") {
            // What it smuggles tossed to the ally, and one popped into the user's own hand (both, if they keep both): a
            // fire bomb drawn as a bomb, anything else as a flask of its colour.
            const item = effectOf(tacticOf(ev.what), "smuggle")?.item ?? "fire";
            const flask = item === "fire" ? undefined : THROWABLES[item].color;
            const ally = ev.target && ev.target !== ev.id ? find(ev.target) : null;
            view?.bless(ev.id, ally ? point(ally.pos) : null);
            timers.current.push(
              setTimeout(() => {
                const hand = point(user.pos, 0.9);
                fxs.smuggle(hand, hand, flask);
                if (ally) fxs.smuggle(hand, point(ally.pos, 0.9), flask);
              }, 260),
            );
          } else if (look.kind === "aim") {
            fxs.focus(point(user.pos, 0.05), look.color);
          } else if (look.kind === "taunt") {
            // A bellow, and a "!" over every enemy beside them that hears it.
            const near = draft.units.filter((u) => u.side !== user.side && u.hp > 0 && hexDistance(u.pos, user.pos) === 1).map((u) => u.id);
            const go = () => {
              fxs.shout(point(user.pos, 0.05), look.color);
              for (const id of near) {
                const head = view?.unitHead(id);
                if (head) fxs.exclaim(head, look.color);
              }
            };
            // The roar goes at once: a bellow has no wind-up, and it must come before the "Taunted" it causes. The
            // figure throws its arms wide and roars alongside it (its own gesture, not a blow).
            view?.roar(ev.id, ev.name);
            go();
          } else if (look.kind === "charge" && ev.target) {
            // Thrown bodily at them: the blow is the user's own weight, and it slams.
            const them = find(ev.target);
            if (them && view) {
              const at = point(them.pos, 0.8);
              view.strikeAt(ev.id, at, ev.name, thenOn(() => fxs.slam(at, look.color)));
            }
          } else if (look.kind === "whirl") {
            // Pull of the Deep: cast at the hexes aimed at, and one whirlpool opens over the middle of all of them, wide
            // enough to take them in.
            if (aim) {
              const spots = covered.map((p) => point(p, 0.05));
              const middle = spots.length > 0 ? spots.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(spots.length) : aim;
              const reach = Math.max(0, ...spots.map((p) => p.clone().sub(middle).setY(0).length()));
              cast(ev.id, ev.name, middle.x, middle.z, () => fxs.whirl(middle, look.color, Math.max(1.6, reach + 1)));
            }
            else {
              const go = () => fxs.whirl(point(user.pos, 0.05), look.color);
              if (view) view.burst(ev.id, ev.name, true, thenOn(go));
              else go();
            }
          } else if (look.kind === "omen" && aim) {
            cast(ev.id, ev.name, aim.x, aim.z, () => fxs.omen(aim, look.color));
          } else if (look.kind === "song") {
            // A shanty struck up: played, the song rolls out, and its notes keep coming off the singer for as long as
            // the picture shows them singing it.
            const mood = SONG_MOOD[ev.what] ?? "lively";
            const sing = () => {
              fxs.song(point(user.pos, 0.05), look.color, mood);
              fxs.serenade(
                {
                  key: `song:${ev.id}`,
                  follow: () => renderer.current?.unitFeet(ev.id) ?? null,
                  holding: () => !!shownNow.current?.units.find((u) => u.id === ev.id && u.hp > 0)?.conditions.some((c) => c.kind === ev.what),
                },
                look.color,
                mood,
              );
            };
            if (view) view.burst(ev.id, ev.name, true, thenOn(sing));
            else sing();
          } else if (look.kind === "blast" && covered.length > 0) {
            const line = covered.map((p) => point(p, 0.9)).sort((a, b) => a.distanceTo(from) - b.distanceTo(from));
            const end = line[line.length - 1];
            cast(ev.id, ev.name, end.x, end.z, () => fxs.blast(from, end, look.color));
          } else if (look.kind === "chorus" && aim) {
            cast(ev.id, ev.name, aim.x, aim.z, () => fxs.chorus(from, aim, look.color));
          } else if (clap) {
            cast(ev.id, ev.name, clap.x, clap.z, () => {
              const down = landing();
              fxs.thunder(from, clap, look.color, down);
            });
          } else if (look.kind === "blare") {
            // A chord blared from the squeeze box: the burst goes as the bellows close.
            const go = () => fxs.blare(point(user.pos, 0.05), look.color);
            if (view) view.burst(ev.id, ev.name, true, thenOn(go));
            else go();
          } else if (look.kind === "splash" && covered.length > 0) {
            // Lobbed onto the middle of what it covers: what it does to them waits till it bursts there.
            const spots = covered.map((p) => point(p));
            const middle = spots.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(spots.length);
            cast(ev.id, ev.name, middle.x, middle.z, () => {
              const down = landing();
              fxs.splash(from, spots, look.color, down);
            });
          } else if (look.kind === "wave" && covered.length > 0) {
            const line = covered.map((p) => point(p)).sort((a, b) => a.distanceTo(from) - b.distanceTo(from));
            const end = line[line.length - 1];
            cast(ev.id, ev.name, end.x, end.z, () => {
              rolled(performance.now());
              fxs.wave(from, line, look.color);
            });
          } else if (look.kind === "erupt" && (covered.length > 0 || ev.target)) {
            // Over all it covers; or, struck at one (thorns, kelp), up out of the ground under them, and staying
            // wound round them, wherever they go, for as long as the picture shows them Slowed (or Stunned) by it.
            const under = covered.length > 0 ? covered : [find(ev.target!)?.pos].filter((p): p is HexPos => !!p);
            const caught = covered.length === 0 ? ev.target : undefined;
            const bind = caught
              ? {
                  key: caught,
                  follow: () => renderer.current?.unitFeet(caught) ?? null,
                  holding: () => !!shownNow.current?.units.find((u) => u.id === caught && u.hp > 0)?.conditions.some((c) => c.kind === "slowed" || c.kind === "stunned"),
                }
              : undefined;
            if (under.length > 0) cast(ev.id, ev.name, point(under[0]).x, point(under[0]).z, () => fxs.erupt(under.map((p) => point(p)), look.color, look.style, bind));
          } else if (look.kind === "ring") {
            // Struck all round (a song, played): the ring goes out as the blow lands.
            const ring = () => fxs.ring(point(user.pos, 0.05), foeMove ? 3.6 : covered.length > 6 ? 3.6 : 1.9, look.color);
            if (view) view.burst(ev.id, ev.name, ["int", "wis"].includes(ABILITIES[ev.what]?.stat ?? ""), thenOn(ring));
            else ring();
          } else if (look.kind === "bless") {
            // A guard is braced behind; a heal or a blessing is played or cast, toward whoever it is for.
            const whom = ev.target && ev.target !== ev.id ? find(ev.target) : null;
            if (ev.what === "block" || ev.what === "against_the_waves" || ev.what === "stand_strong" || ev.what === "endure") view?.brace(ev.id);
            else view?.bless(ev.id, whom ? point(whom.pos) : null);
            // A heal shows as it lands (see heal). Anything else shows on whoever it is for as the gesture ends:
            // a guard as a ward round them, a slip out of sight as smoke, a call as water where it is called to.
            if (ABILITIES[ev.what]?.heal) return;
            const on = point((whom ?? user).pos, 0.3);
            timers.current.push(
              setTimeout(() => {
                if (GUARDS.has(ev.what)) {
                  fxs.ward(on, look.color);
                  // Against the Waves (the axe, id against_the_waves): the sea breaking on them.
                  if (ev.what === "against_the_waves") fxs.breaker(on, look.color);
                }
                else if (ev.what === "sneak") {
                  // Everyone it hides goes in smoke: the user, and every ally beside them.
                  for (const u of draft.units.filter((x) => x.side === user.side && x.hp > 0 && hexDistance(x.pos, user.pos) <= 1)) fxs.puff(point(u.pos, 0.3));
                } else if (ev.what === "smugglers_route") fxs.puff(on);
                else if (aim && SUMMONS.has(ev.what)) fxs.erupt([aim], look.color, "water");
                else fxs.motes(on, look.color, !!look.notes);
                // A jig: their feet made light.
                if (ev.what === "hornpipe") fxs.jig(point((whom ?? user).pos, 0.05), look.color);
              }, 260),
            );
          }
        });
      } else if (ev.t === "roll") {
        const rolled = ev.roll;
        if (rolled.kind === "attack") attacked = true;
        const entry = { k: "roll" as const, who: name(rolled.id), side: sideOf(rolled.id), roll: rolled, ...(rolled.target ? { target: name(rolled.target) } : {}) };
        if (ev.roll.kind === "initiative") {
          // Each fighter's roll comes up over their head, one after another.
          later(() => {
            sounds.zone("roll");
            view?.floatOver(ev.roll.id, ev.roll.label === "Tie-break" ? `tie: ${ev.roll.total}` : String(ev.roll.total), "#ffe9a8");
            logAdd(entry);
          });
        } else if (!carried.has(ev.roll)) {
          // One of several struck at once has no card of its own: the numbers over their heads say how each fared.
          // One a blow decides comes up as that blow lands (see hit), not before the swing. A save against what an
          // attack did (an effect it leaves, an edge after a shove) is not queued after the attack's card: the attack's
          // is the one shown. Every one is in the log.
          const afterAttack = attacked && rolled.kind === "save";
          later(() => {
            logAdd(entry);
            if (many[i] || afterAttack) return;
            sounds.zone("roll");
            setRoll(ev.roll);
          });
        }
      } else if (ev.t === "hit" || ev.t === "miss") {
        const hit = ev.t === "hit";
        if (hit && ev.actor && ev.actor !== ev.target) struck.set(ev.target, ev.actor);
        const target = find(ev.target);
        const actor = ev.actor ? find(ev.actor) : undefined;
        if (hit && target) target.hp = Math.max(0, target.hp - ev.amount);
        const blocked = hit && ev.blocked ? ev.blocked : 0;
        if (blocked && target) {
          // The shield takes what it can, then a form's own HP the rest (as the rules do: engine.ts damage).
          let left = blocked;
          for (const held of [target.conditions.find((c) => c.kind === "bolstered"), formOf(target)]) {
            if (!held || left <= 0) continue;
            const took = Math.min(held.amount ?? 0, left);
            held.amount = (held.amount ?? 0) - took;
            left -= took;
            if (!held.amount) target.conditions = target.conditions.filter((c) => c !== held);
          }
        }
        const card = cards.get(i);
        const how = outcomes.get(i);
        // A weak hit hurts, but nothing else comes of it: what an attack's picture does once it has got through waits on this.
        const through = hit && ev.dice?.weak !== "hit";
        const marked = !hit
          ? () => view?.floatOver(ev.target, ev.saved ? "unharmed" : "miss", "#c9d1e0")
          : blocked && ev.amount === 0
            ? () => view?.floatOver(ev.target, `blocked ${blocked}`, "#9ec9ff")
            : () => view?.floatOver(ev.target, blocked ? `-${ev.amount} (${blocked} blocked)` : `-${ev.amount}`, ev.crit ? "#ffd23f" : ev.dice?.weak ? "#d9a3a0" : "#ff6b6b");
        const what = blowName(ev.what);
        // How this blow gets there: thrown or struck all at once (the picture is already playing), flown, or dealt by hand.
        const mine = use && use.id === ev.actor ? use : null;
        // Weather (a Coral Field, a Snowstorm) hurting whoever is in it, or coral armor cutting whoever strikes it, is the
        // weather's or the coral's doing, not a blow by whoever made it: the victim
        // flinches, and nobody swings (when the field is first grown, the cast's own look plays as usual). So too on its
        // maker's own turn, from something else they did: a Depth Charge's mine going off as the Warden shoves someone into
        // it is the mine's blast (its own detonation look), not the Warden swinging at each one it catches.
        // And the shock of a blow on someone beside them (a Club Smash's pulse) is that one blow's doing: they are
        // jolted as it reaches them, and it is not swung again for each.
        // An enemy's move of its own (zone/ownMoves.ts): one at a single target is played as this blow, struck by hand
        // whatever its usual look (WorldRenderer.attack plays it); one round its user or at a spot was played as it was
        // used, and whoever it catches just flinches.
        const own = ev.actor && !(hit && ev.splash) && actor?.side === "enemy" && view?.ownsMove(ev.actor, what, ev.what) ? ownRoute(what, actor?.kind, ev.what) : null;
        // A retort (a slime's Acid Armor) from one that cannot play it (it has just been killed): the victim just flinches.
        // A field round an enemy biting whoever is in it (a Blizzard Aura) is the field's doing: nobody swings.
        const fielded = actor?.side === "enemy" && !!effectOf(enemyAbilityNamed(what, actor.kind, ev.what), "field");
        // What a trait of the striker's gear does of itself (Riposte, Arc of Lightning: TraitDef `reactions`) is not swung
        // at: whoever it reaches just flinches. Thorns has barbs of its own (BARBS).
        const traitHit = Object.hasOwn(TRAITS, ev.what) && !BARBS[ev.what];
        const passive = ((!mine || mine.what !== ev.what) && (!!effectOf(tacticOf(ev.what), "weather") || ev.what === "coral_armor")) || fielded || traitHit || (!own && RETORTS.has(ev.what)) || (hit && !!ev.splash) || own === "burst" || own === "at" || own === "dash";
        // Barbs out of armor (Barnacle Mail's Thorns) bite back at whoever struck its wearer: they burst out of the
        // wearer into the striker, and the wearer does not swing.
        const barbed = hit && !mine && ev.actor && ev.actor !== ev.target ? BARBS[ev.what] : undefined;
        // A blow turned aside (Deflect) is told as a hit by whoever turned it: a glint bounces off them onto the one it
        // lands on, and they do not swing.
        const glanced = hit && !mine && ev.actor && ev.actor !== ev.target ? RICOCHETS[ev.what] : undefined;
        // A knock into a wall (`shove`, whoever pushed) and a hero's Shove gone wide are not swung; an enemy's Shove gone
        // wide is (its id is the hero action's: an enemy only misses with "shove" when it is its own Shove).
        const knocked = ev.what === "shove" && (hit || actor?.side !== "enemy");
        const kind = barbed ? "barbs" : glanced ? "ricochet" : passive ? "ground" : own === "blow" ? "melee" : !ev.actor || ev.actor === ev.target || ev.what.startsWith("throw:") || knocked || ev.what === "fall" ? "none" : mine?.move && ev.what === mine.what ? (mine.move.def.gesture === "blow" ? "melee" : "move") : (mine?.look.kind ?? "melee");
        // The log's line for it: the roll that decided it (if it has a card), then what it did.
        const logged = () => {
          if (card) logAdd({ k: "roll", who: name(card.id), side: sideOf(card.id), roll: card, ...(card.target ? { target: name(card.target) } : {}) });
          if (ev.t === "hit") logAdd({ k: "hit", ...(ev.actor ? { actor: name(ev.actor) } : {}), side: sideOf(ev.actor), target: name(ev.target), what: ev.what === "fall" ? "the fall" : what, amount: ev.amount, ...(ev.dice ? { dice: ev.dice } : {}), ...(ev.crit ? { crit: true } : {}), ...(ev.blocked ? { blocked: ev.blocked } : {}), ...(ev.cut ? { cut: ev.cut } : {}), ...(ev.weak ? { weak: ev.weak } : {}) });
          else logAdd({ k: "miss", actor: name(ev.actor), side: sideOf(ev.actor), target: name(ev.target), what, ...(ev.saved ? { saved: true } : {}) });
        };
        const color = mine?.look.color ?? "#dfe9ff";
        const to = target ? point(target.pos, 0.8) : null;
        const from = actor ? point(actor.pos, 0.9) : null;
        const chained = mine?.last ?? from;
        if (mine && to) mine.last = to;
        // Anything that flies to them from further off than a hand reaches: the view takes in both ends till it lands.
        const shot = ev.actor && kind !== "melee" && kind !== "none" && kind !== "ground" && kind !== "barbs" ? shotFrom(ev.actor, target?.pos, ev.target) : null;
        later(() => {
          framed = shot?.();
          const fxs = spells.current;
          // Whatever comes of the blow (the health it costs, the line in the log, the roll's card, and everything
          // after it) waits till it lands or goes wide: the clock stops until it does.
          const release = play.hold();
          const mark = () => {
            marked();
            logged();
            if (card) {
              sounds.zone("roll");
              setRoll(card);
            }
            release();
          };
          // A class or weapon ability's blow is drawn in its own colour (a torch's swing in fire, a sea slash in sea).
          if (kind === "melee") {
            // And what the blow leaves besides its slash (FLOURISH): a shield on the striker hit or miss; sparks, or a
            // challenge taken up, on a hit.
            const flourish = mine ? FLOURISH[mine.what] : undefined;
            const landedBlow = () => {
              mark();
              // A move played over the blow (gesture "blow") begins as it lands; the blow was its strike.
              if (mine?.move && ev.what === mine.what) {
                mine.move.run.strikes.strikeAll();
                mine.move.run.start();
              }
              if (!fxs || !flourish) return;
              if (flourish === "shield" && actor) fxs.ward(point(actor.pos, 0.3), mine!.look.color);
              else if (through && flourish === "sparks" && to) fxs.sparks(to);
              else if (through && flourish === "brand" && target) fxs.brand(point(target.pos));
              else if (through && flourish === "coins" && to && actor) fxs.coins(to, () => view?.unitHead(ev.actor!)?.add(new THREE.Vector3(0, -0.6, 0)) ?? null);
              else if (through && flourish === "cross" && to) fxs.cross(to, mine!.look.color);
              else if (through && flourish === "thud" && to) fxs.slam(to, mine!.look.color);
              else if (through && flourish === "goad") {
                const head = view?.unitHead(ev.target);
                if (head) fxs.exclaim(head, mine!.look.color);
              }
            };
            if (!view) return mark();
            return view.blow(ev.actor!, ev.target, what, { crit: hit && ev.crit, landed: hit, onImpact: landedBlow, color: mine && ABILITIES[mine.what] ? mine.look.color : undefined, how });
          }
          if (kind === "move" && mine?.move) {
            // The move strikes each target on its own say (all together, for an area): the flinch, the number over their
            // head, the log's line and the sound come as it does. The clock is held (release) till then.
            mine.move.run.strikes.when(ev.target, () => {
              view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
              mark();
            });
            return;
          }
          if (fxs && from && to && barbed) {
            fxs.barbs(from, to, barbed, () => {
              view?.landed(ev.target, what, hit, false, ev.actor, how);
              mark();
            });
            return;
          }
          if (fxs && from && to && glanced) {
            fxs.ricochet(from, to, glanced, () => {
              view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
              mark();
            });
            return;
          }
          if (fxs && from && to && target && kind === "drench") {
            // A bolt of seawater, bursting on them and spraying whoever stands beside them.
            const end = hit ? to : to.clone().add(new THREE.Vector3(0.7, 0.5, 0.5));
            const beside = draft.units.filter((u) => u.side === target.side && u.id !== target.id && u.hp > 0 && hexDistance(u.pos, target.pos) === 1).map((u) => point(u.pos, 0.6));
            cast(ev.actor!, what, to.x, to.z, () =>
              fxs.launch("bolt", from, end, color, () => {
                view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
                mark();
                if (hit) fxs.drench(end, color, through ? beside : []);
              }),
            );
            return;
          }
          if (fxs && from && to && target && kind === "harpoon") {
            // Fired from the gun on a line: on a hit, Harpoon Shot's line goes taut and hauls them in, Barbed Line's barb
            // is reeled home; a miss stands in the ground beyond them.
            const haul = mine?.what === "harpoon_shot";
            const end = hit ? to : point(target.pos, 0.05).add(to.clone().sub(from).setY(0).normalize().multiplyScalar(1.1));
            const muzzle = () => view?.unitHead(ev.actor!)?.add(new THREE.Vector3(0, -0.6, 0)) ?? null;
            const caught = () => view?.unitFeet(ev.target)?.add(new THREE.Vector3(0, 0.6, 0)) ?? null;
            cast(ev.actor!, what, to.x, to.z, () =>
              fxs.harpoon(
                from,
                end,
                muzzle,
                !hit ? "stuck" : haul && through ? "haul" : "reel",
                () => {
                  view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
                  mark();
                },
                caught,
              ),
            );
            return;
          }
          if (fxs && from && to && target && kind === "hook") {
            // Thrown on a line from the hand, and yanked back home along it.
            const end = hit ? to : point(target.pos, 0.05).add(to.clone().sub(from).setY(0).normalize().multiplyScalar(0.6));
            const hand = () => view?.unitHead(ev.actor!)?.add(new THREE.Vector3(0, -0.7, 0)) ?? null;
            cast(
              ev.actor!,
              what,
              to.x,
              to.z,
              () =>
                fxs.hook(from, end, hand, () => {
                  view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
                  mark();
                }),
              true,
            );
            return;
          }
          if (fxs && from && to && target && kind === "pike") {
            // Hurled; on a hit, a rope stays strung from the thrower's hand to them as they are hauled in. A miss
            // flies past them and sticks in the ground beyond.
            const past = to.clone().sub(from).setY(0).normalize().multiplyScalar(1.1);
            const end = hit ? to : point(target.pos, 0.05).add(past);
            // The thrower's end at their hand; the caught end low on whoever it struck, from their feet, so it goes
            // down with them if they are knocked flat (their head's height does not, while they fall).
            const chest = (id: string) => () => view?.unitHead(id)?.add(new THREE.Vector3(0, -0.7, 0)) ?? null;
            const low = (id: string) => () => view?.unitFeet(id)?.add(new THREE.Vector3(0, 0.45, 0)) ?? null;
            cast(
              ev.actor!,
              what,
              to.x,
              to.z,
              () =>
                fxs.pike(
                  from,
                  end,
                  () => {
                    view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
                    mark();
                  },
                  through ? { hand: chest(ev.actor!), caught: low(ev.target) } : undefined,
                  !hit,
                ),
              true,
            );
            return;
          }
          if (fxs && from && to && (kind === "arrow" || kind === "bolt")) {
            // A miss flies wide of the mark.
            const end = hit ? to : to.clone().add(new THREE.Vector3(0.7, 0.5, 0.5));
            cast(ev.actor!, what, to.x, to.z, () =>
              fxs.launch(kind, from, end, color, () => {
                view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
                mark();
              }),
            );
            return;
          }
          if (fxs && from && to && (kind === "thunder" || kind === "blade" || kind === "sound")) {
            const end = hit ? to : to.clone().add(new THREE.Vector3(0.7, 0.5, 0.5));
            const land = () => {
              view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
              mark();
            };
            cast(ev.actor!, what, to.x, to.z, () =>
              kind === "thunder" ? fxs.thunder(from, end, color, land) : kind === "blade" ? fxs.blade(from, end, color, land) : fxs.sound(from, end, color, SOUND_KIND[mine?.what ?? ""] ?? "plain", land),
            );
            return;
          }
          if (fxs && from && to && target && (kind === "drain" || kind === "hex" || kind === "drown" || kind === "flask" || kind === "sink")) {
            // A curse flies (a bolt, or a flask of bilge breaking on them), or black water falls on them; what it
            // leaves (life drained, a sigil, a drowning spiral) follows if it took.
            const ground = point(target.pos, 0.05);
            const end = hit ? to : to.clone().add(new THREE.Vector3(0.7, 0.5, 0.5));
            const land = () => {
              view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
              mark();
            };
            const after = () => {
              land();
              if (kind === "drain" && hit) fxs.siphon(end, from, color);
              else if (!through) return;
              else if (kind === "hex") fxs.sigil(point(target.pos), color);
              else if (kind === "drown") fxs.drown(point(target.pos), color);
            };
            cast(ev.actor!, what, to.x, to.z, () => {
              if (kind === "sink") fxs.sink(hit ? end : end.clone().setY(end.y - 0.3), color, land);
              else if (kind === "flask") fxs.launch("flask", from, hit ? ground : ground.clone().add(new THREE.Vector3(0.7, 0, 0.5)), color, land);
              else fxs.launch("bolt", from, end, color, after);
            });
            return;
          }
          if (fxs && chained && to && target && kind === "spark") {
            const bolt = () => {
              // Lightning comes down out of the sky onto each one struck (wide of it on a miss), and arcs on from the last.
              const ground = point(target.pos, 0.05);
              fxs.strike(hit ? ground : ground.clone().add(new THREE.Vector3(0.6, 0, 0.5)), color);
              if (chained !== from) fxs.spark([chained, to], color);
              if (mine) mine.hopAt = performance.now();
              view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
              mark();
            };
            // Only the first is cast. The lightning leaps on from it by itself, each leap CHAIN_HOP_MS after the one
            // before (any chain-shaped spark: Chain Lightning, or whatever else leaps from foe to foe).
            if (chained === from || mine?.hopAt === undefined) cast(ev.actor!, what, to.x, to.z, bolt);
            else timers.current.push(setTimeout(bolt, Math.max(0, mine.hopAt + CHAIN_HOP_MS - performance.now())));
            return;
          }
          whenReached(kind === "wave" && to ? mine?.wave : undefined, to ?? new THREE.Vector3(), () => {
            if (kind === "ground") view?.landed(ev.target, what, hit, false, null, how);
            else if (kind !== "none") view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
            // Nothing swung or flew (a bomb thrown, a shove): its blow has no sound, but what its roll came to does.
            else if (how) sounds.rolled(how, to ? { x: to.x, z: to.z } : undefined);
            mark();
          });
        });
      } else if (ev.t === "heal") {
        const u = find(ev.target);
        if (u) u.hp = Math.min(u.maxHp, u.hp + ev.amount);
        later(() => {
          logAdd({ k: "heal", ...(ev.actor ? { actor: name(ev.actor) } : {}), target: name(ev.target), what: blowName(ev.what.replace(/^(drink|throw):/, "")), amount: ev.amount, ...(ev.dice ? { dice: ev.dice } : {}), ...(ev.regen ? { regen: true as const } : {}) });
          const healed = find(ev.target);
          const heard = () => sounds.heal(blowName(ev.what), view?.whereIs(ev.target));
          // A wave of healing heals each as it reaches them.
          const go = () => {
            if (healed) spells.current?.motes(point(healed.pos, 0.3), use?.look.kind === "bless" || use?.look.kind === "way" || use?.look.kind === "starfire" || use?.look.kind === "splash" ? use.look.color : "#7dff9a", !!use?.look.notes);
            view?.glint(ev.target, "#7dff9a");
            view?.floatOver(ev.target, `+${ev.amount}`, "#7dff9a");
          };
          const mv = use?.move && use.id === ev.actor && use.what === ev.what ? use.move : undefined;
          if (mv) {
            // Healed as the move reaches them (all together, for an area).
            const release = play.hold();
            mv.run.strikes.when(ev.target, () => {
              heard();
              go();
              release();
            });
            return;
          }
          heard();
          if (use?.wave && healed) whenReached(use.wave, point(healed.pos), go);
          else go();
        });
      } else if (ev.t === "tick") {
        const u = find(ev.target);
        if (u) u.hp = Math.max(0, u.hp - ev.amount);
        const what = ev.kind in SURFACE_INFO ? SURFACE_INFO[ev.kind as keyof typeof SURFACE_INFO].name : CONDITION_INFO[ev.kind as keyof typeof CONDITION_INFO].name;
        later(() => {
          sounds.tick(ev.kind, view?.whereIs(ev.target));
          view?.floatOver(ev.target, `-${ev.amount}`, "#ffa94d");
        });
        // As a hit with no one behind it (as a fall is), so a shield's share and a weakness show as on any hit.
        later(() => logAdd({ k: "hit", side: "none", target: name(ev.target), what, amount: ev.amount, ...(ev.cut ? { cut: ev.cut } : {}), ...(ev.weak ? { weak: ev.weak } : {}) }));
      } else if (ev.t === "condition" && ev.spent) {
        // One use of it spent (a lucky roll, a Frenzied attack): its badge counts down now, and goes with the last.
        const u = find(ev.target);
        const held = u?.conditions.find((c) => c.kind === ev.kind);
        if (u && held) {
          if (ev.amount) held.amount = ev.amount;
          else u.conditions = u.conditions.filter((c) => c !== held);
        }
      } else if (ev.t === "condition") {
        const u = find(ev.target);
        const held = u?.conditions.find((c) => c.kind === ev.kind);
        if (u && !held) u.conditions.push({ kind: ev.kind, rounds: ev.rounds, ...(ev.amount !== undefined ? { amount: ev.amount } : {}), ...(ev.at ? { at: ev.at } : {}) });
        if (held) held.rounds = Math.max(held.rounds, ev.rounds);
        // Fettered again somewhere else: its chain goes to the new spot.
        if (held && ev.at) held.at = ev.at;
        if (held && ev.amount !== undefined) held.amount = ev.amount;
        // A shield is no condition to be named: it goes up on the HP bars (and the ward's own effect plays), and the log says how big.
        if (ev.kind === "bolstered") {
          later(() => sounds.effect(ev.kind, view?.whereIs(ev.target)));
          say(`${name(ev.target)} has a shield of ${ev.amount ?? 0}.`, undefined, ev.mods);
        } else {
          const count = stacksOf({ kind: ev.kind, rounds: ev.rounds, amount: ev.amount });
          const stacks = count > 1 ? ` ×${count}` : "";
          const spurred = !!SPURS[ev.kind];
          const target = ev.target;
          later(() => {
            // Spurred on (a Frenzy from a Howl): a glow of its colour round their whole body, pulsing.
            if (spurred) renderer.current?.bodyGlow(target, CONDITION_INFO[ev.kind].color);
            sounds.effect(ev.kind, view?.whereIs(ev.target));
            view?.floatOver(ev.target, `${CONDITION_INFO[ev.kind].name}${stacks}`, CONDITION_INFO[ev.kind].color);
          });
          say(`${name(ev.target)} is ${CONDITION_INFO[ev.kind].name}${stacks}.`);
        }
      } else if (ev.t === "down" || ev.t === "up") {
        const u = find(ev.id);
        if (u) u.down = ev.t === "down";
        if (u && ev.t === "down") u.hp = 0;
        if (u && ev.t === "down") {
          const by = struck.get(ev.id);
          // Once the picture has them down: they fall then, limp and away from the blow, and nothing more is shown
          // till they are down on the ground (the last of several struck down at once, for them all). The pause
          // after a fall is spent falling.
          const due = at + dwell(ev, many[i], events[i + 1]);
          const wait = lastFall.has(i);
          afterShown = () => {
            sounds.down({ side: u.side, kind: u.kind }, view?.whereIs(ev.id));
            const release = wait ? play.hold() : null;
            if (!view) return release?.();
            view.fell(ev.id, by, release ? () => release(due) : undefined);
          };
        }
        say(ev.t === "down" ? `${name(ev.id)} is down.` : `${name(ev.id)} is back up.`);
      } else if (ev.t === "stood") {
        // Up off the ground before it does anything else: the picture has it on its feet from here.
        const u = find(ev.id);
        if (u) u.conditions = u.conditions.filter((c) => c.kind !== "prone");
        later(() => view?.floatOver(ev.id, "Gets up", CONDITION_INFO.prone.color));
        say(`${name(ev.id)} gets up.`);
      } else if (ev.t === "reeled") {
        // Shaken by a heavy blow: the turn starts short.
        const u = find(ev.id);
        if (u) u.conditions = u.conditions.filter((c) => c.kind !== "reeling");
        later(() => view?.floatOver(ev.id, `Reeling −${ev.ap} AP`, CONDITION_INFO.reeling.color));
        say(`${name(ev.id)} is Reeling and has ${ev.ap} less AP this turn.`, find(ev.id)?.side === "hero" ? "bad" : "good");
      } else if (ev.t === "vigor") {
        // Vigor (Go for it!, Imbue Vigor): the turn starts with more to spend. It stays on until its turns run out.
        later(() => view?.floatOver(ev.id, `+${ev.ap} AP`, CONDITION_INFO.vigor.color));
        say(`${name(ev.id)} has Vigor and ${ev.ap} more AP this turn.`, find(ev.id)?.side === "hero" ? "good" : "bad");
      } else if (ev.t === "laughed") {
        // Tomfoolery: every hero who saw it fall laughs, each a stack of Fumbling on it.
        later(() => {
          for (const id of ev.by) view?.floatOver(id, "Ha!", CONDITION_INFO.fumbling.color);
        });
        say(`${ev.by.map(name).join(", ")} ${ev.by.length === 1 ? "laughs" : "laugh"} at ${name(ev.at)}.`);
      } else if (ev.t === "skip") {
        say(`${name(ev.id)} is ${CONDITION_INFO[ev.kind].name} and loses the turn.`);
      } else if (ev.t === "choked") {
        later(() => view?.floatOver(ev.id, "No breath", CONDITION_INFO.drowning.color));
        say(`${name(ev.id)} chokes on seawater and loses its Action.`);
      } else if (ev.t === "weather") {
        say(ev.kind === "wall" ? "A wall goes up." : ev.kind === "mine" ? `${name(ev.by)} sets a mine.` : ev.kind === "quake" ? `The ground round ${name(ev.by)} cracks, and keeps shaking.` : ev.kind ? `${WEATHER_INFO[ev.kind].name} gathers.` : "The weather clears.");
      } else if (ev.t === "surface") {
        for (const p of ev.hexes) {
          if (ev.kind) draft.surfaces[posKey(p)] = { kind: ev.kind, rounds: 1, by: null };
          else delete draft.surfaces[posKey(p)];
        }
        if (ev.kind && ev.hexes[0]) later(() => sounds.surface(ev.kind!, hexToWorld(ev.hexes[0])));
      } else if (ev.t === "detonated") {
        // A mine set off (a Depth Charge): a flash, debris and a ring of water thrown out over the hexes beside it.
        const at = ev.hexes[0] ? point(ev.hexes[0], 0.3) : null;
        // An ability whose file says how it goes off (render/moves `detonation`) plays that instead, over the hex and the six round it.
        const goesOff = detonationFor(ev.what);
        const maker = find(ev.by);
        const mine = ev.hexes[0];
        const round = [[1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1]] as const;
        const covered = mine ? [mine, ...round.map(([q, r]) => ({ q: mine.q + q, r: mine.r + r }))] : [];
        // It goes off once whoever was knocked, shoved or pulled into it has got there: every figure round it is waited for.
        arrive(draft.units.filter((u) => u.hp > 0 && covered.some((p) => p.q === u.pos.q && p.r === u.pos.r)).map((u) => u.id));
        if (goesOff && maker && mine && movers.current && renderer.current) {
          const run = movers.current.prepare(
            goesOff,
            moveInputFor({
              renderer: renderer.current,
              point,
              ability: { id: ev.what, name: ABILITIES[ev.what]?.name ?? ev.what, color: WEATHER_INFO[ev.kind].color },
              user: maker,
              units: [],
              results: new Map(),
              covered,
              aimed: mine,
              picked: [mine],
              holds: () => false,
            }),
          );
          later(() => run.start());
        } else
        later(() => {
          const fxs = spells.current;
          sounds.zone("burst", ev.hexes[0] && hexToWorld(ev.hexes[0]));
          if (!fxs || !at) return;
          fxs.flash(at, "#ffb347", 2.2);
          fxs.burst(at, "#ff7a2a", 14);
          fxs.splat(at, "#8fd3ff", 1.6);
          fxs.ring(at, 2.6, "#cfe8ff", 0.6);
        });
        say(`${name(ev.by)}'s ${blowName(ev.what)} goes off!`);
      } else if (ev.t === "burst") {
        later(() => sounds.zone("burst", ev.hexes[0] && hexToWorld(ev.hexes[0])));
        say("The poison goes up in flame.");
      } else if (ev.t === "reaction") {
        reacting = ev.id;
        later(() => sounds.zone("reaction", view?.whereIs(ev.id)));
        say(`${name(ev.id)} strikes at ${name(ev.target)} as they leave reach.`);
      } else if (ev.t === "alert") {
        // A band is in the fight: why it came in the log (zone/joinCause.ts), and a word over each of its heads.
        const words = JOIN_WORDS[ev.why.kind];
        const band = bandName(ev.units.map(name));
        if (words.line) say(words.line(band, ev.units.length > 1, name(joinCauseUnit(ev.why)), next.options.biome === "caves"), "bad");
        later(() => {
          for (const id of ev.units) view?.floatOver(id, words.float, "#ffb070");
        });
      } else if (ev.t === "hull_crushed") {
        // Something beside her crushed her hull itself (a Kraken's Crushing Hold): how much, in the log.
        say(`${name(ev.id)}'s ${ev.name} takes ${ev.hull} off her hull.`, "bad");
      } else if (ev.t === "fight_start") {
        // The view goes to the middle of it, and the screen says a fight is on while the dice come up.
        const fighters = ev.units.map(find).filter((u): u is Unit => !!u);
        const mid = fighters.length > 0 ? { q: fighters.reduce((n, u) => n + u.pos.q, 0) / fighters.length, r: fighters.reduce((n, u) => n + u.pos.r, 0) / fighters.length } : null;
        const centre = mid ? fighters.reduce((best, u) => (Math.hypot(u.pos.q - mid.q, u.pos.r - mid.r) < Math.hypot(best.pos.q - mid.q, best.pos.r - mid.r) ? u : best)).pos : null;
        later(() => {
          sounds.zone("initiative");
          announce("fight", "Combat", "Roll for initiative");
          logAdd({ k: "head", text: "Combat begins" });
          if (centre) view?.lookAt(centre, true);
        });
      } else if (ev.t === "fight_join") {
        // Why they came in, as a band's coming is told (zone/joinCause.ts).
        const words = HERO_JOIN_WORDS[ev.why.kind];
        const other = heroJoinUnit(ev.why);
        if (words.line) say(words.line(name(ev.id), name(other), find(other ?? "")?.side === find(ev.id)?.side));
        later(() => view?.floatOver(ev.id, words.float, "#9fe8ff"));
      } else if (ev.t === "round") {
        later(() => logAdd({ k: "head", text: `Round ${ev.n}` }));
      } else if (ev.t === "turn") {
        if (ev.ids.some(yours)) {
          const mine = next.units.find((u) => ev.ids.includes(u.id) && yours(u.id));
          later(() => {
            sounds.zone("turn.yours");
            announce("yours", "Your turn", mine && (mine.id !== next.you || (next.party?.length ?? 0) > 0) ? mine.name : undefined);
            logAdd({ k: "turn", name: mine?.name ?? "You", side: "hero" });
            setSpot(null);
            setWatching(false);
            if (mine) view?.watch(mine.id);
          });
        } else if (inFight && ev.ids[0]) {
          // Another player's turn: the view goes with their hero as it goes with an enemy.
          const theirs = ev.ids[0];
          later(() => view?.watch(theirs));
        }
      } else if (ev.t === "fled") {
        later(() => {
          sounds.flee(true, view?.whereIs(ev.id));
          view?.floatOver(ev.id, "Got away", "#ffd98a");
          if (yours(ev.id)) announce("round", "You got away");
        });
        say(`${name(ev.id)} gets away from the fight.`);
      } else if (ev.t === "fight_end") {
        later(() => {
          // The fight's UI goes now, as the end is shown (heldFight).
          setHeldFight(null);
          // Whatever a move left lasting (a ring that stayed while a condition did) and every condition's look is over with it.
          movers.current?.endLasting();
          looks.current?.clear();
          // Nobody's turn is followed now (following your own hero, if it is on, takes over).
          view?.watch(null);
          // Getting away was heard as it happened: no stinger for a fight nobody won.
          if (ev.outcome !== "fled") sounds.stinger(ev.outcome);
          announce(ev.outcome === "victory" ? "victory" : ev.outcome === "defeat" ? "defeat" : "round", ev.outcome === "victory" ? "Victory" : ev.outcome === "defeat" ? "Defeated" : "Got away", ev.outcome === "victory" ? "Search the fallen" : ev.outcome === "defeat" ? "You wake where you started" : undefined);
        });
        say(ev.outcome === "victory" ? "The fight is won." : ev.outcome === "defeat" ? "The fight is lost. You wake where you started." : "Nobody is left in the fight: it is over. The enemy go back to their posts and bind their wounds; those that fell stay fallen.");
      } else if (ev.t === "spoils") {
        const found = [
          ...(ev.gold ? [`${ev.gold} gold`] : []),
          ...Object.entries(ev.resources).filter(([, n]) => n).map(([kind, n]) => `${n} ${label("resource", kind).toLowerCase()}`),
          ...(ev.item ? [ev.item] : []),
          ...(ev.potions ? [ev.potions === 1 ? "a healing potion" : `${ev.potions} healing potions`] : []),
          ...(ev.torches ? [ev.torches === 1 ? "a torch" : `${ev.torches} torches`] : []),
          ...(ev.blueprint ? ["a blueprint"] : []),
          ...(ev.furnishing ? [ev.furnishing] : []),
          ...(ev.stone ? [`a ${charterName(ev.stone).toLowerCase()} (${ev.stone.map((id) => modName(id)).join(", ")}) for the crew's case`] : []),
        ];
        // A crate pays no XP: only what was in it is told.
        if (ev.xp > 0) say(`${name(ev.id)} earns ${ev.xp} XP${found.length > 0 ? ` and takes ${found.join(", ")}` : ""}.`);
        else if (found.length > 0) say(`${name(ev.id)} takes ${found.join(", ")}.`);
        // And over their head, one thing at a time: gold first, then the XP, then whatever else.
        const pops = [
          ...(ev.gold ? [{ text: `+${ev.gold} gold`, color: "#ffd23f" }] : []),
          ...(ev.xp > 0 ? [{ text: `+${ev.xp} XP`, color: "#ffe27a", xp: ev.xp }] : []),
          ...Object.entries(ev.resources).filter(([, n]) => n).map(([kind, n]) => ({ text: `+${n} ${label("resource", kind).toLowerCase()}`, color: "#e8dcc0" })),
          ...(ev.item ? [{ text: `+${ev.item}`, color: "#c4b5fd" }] : []),
          ...(ev.potions ? [{ text: ev.potions === 1 ? "+1 healing potion" : `+${ev.potions} healing potions`, color: "#ff8a8a" }] : []),
          ...(ev.torches ? [{ text: ev.torches === 1 ? "+1 torch" : `+${ev.torches} torches`, color: "#ffb070" }] : []),
          ...(ev.blueprint ? [{ text: "+a blueprint", color: "#9fd8ff" }] : []),
          ...(ev.furnishing ? [{ text: `+${ev.furnishing}`, color: "#9fd8ff" }] : []),
          ...(ev.stone ? [{ text: `+${charterName(ev.stone)}`, color: "#7fd0ff" }] : []),
        ];
        if (pops.length > 0) later(() => view?.pickups(ev.id, pops));
        // Your own level, XP and materials as the server now has them (the hero acted as: the others are read on switching to them).
        if (ownHero(next, ev.id)) later(() => void refresh());
      } else if (ev.t === "cleared") {
        later(() => {
          announce("cleared", "Cleared", "Nothing else stirs here");
          // A cave: offer the way out (or a while longer to open what is left).
          if (next.options.biome === "caves") setClearedAsk(true);
        });
        say("Nothing else stirs here.");
      } else if (ev.t === "bounty") {
        // A place on the atlas, cleared: its bounty has just been shared out (the spoils before this).
        later(() => {
          announce("cleared", `${next.options.name ?? "It"} is cleared`, "Its spoils are yours to take");
          setClearedAsk(false);
          setChartAsk(true);
        });
        say(`${next.options.name ?? "This place"} is cleared, and the routes beyond it are open. Its spoils are heaped up for the taking.`, "good");
        const heap = next.loot?.find((s) => s.id === ev.spot);
        if (heap) later(() => view?.lookAt(heap.pos, true));
      } else if (ev.t === "key") {
        // On the ring: over whoever found it, or (from a beaten band) your own hero, as the ring is everyone's.
        const finder = ev.id ?? next.you;
        later(() => view?.pickups(finder, [{ text: "+1 key", color: "#ffd98a" }]));
        say(ev.from === "chest" ? `${ev.id ? name(ev.id) : "Someone"} finds a key in it. (${ev.keys} on the ring)` : `A key falls from the beaten band. (${ev.keys} on the ring)`);
      } else if (ev.t === "foraged") {
        say(`${name(ev.id)} picks the glowing mushrooms.`);
      } else if (ev.t === "door") {
        say(ev.how === "key" ? `${name(ev.id)} unlocks the door.` : ev.how === "opened" ? `${name(ev.id)} opens the door.` : ev.how === "forced" ? `${name(ev.id)} forces the door: it gives way with a crash.` : `${name(ev.id)} throws a shoulder at the door: it holds.`);
      } else if (ev.t === "bell_goer") {
        say(`${name(ev.id)} makes for the alarm bell! Stop it before it rings.`, "bad");
      } else if (ev.t === "bell") {
        const bell = draft.pois.find((p) => p.id === ev.poi);
        if (bell) bell.cleared = true;
        const bellAt = bell?.pos;
        later(() => {
          // The camera swings over to it; then it swings hard, and waves of sound pulse out from it.
          if (bellAt) view?.lookAt(bellAt, true);
          timers.current.push(setTimeout(() => ringOut(ev.poi), bellAt ? BELL_PAN_MS : 0));
        });
        say(`${name(ev.id)} rings the alarm bell!`, "bad");
      } else if (ev.t === "roused") {
        // The bell has rung: the rest of the place has heard it and is on its way. Each one hops, startled, with a "!".
        later(() => {
          for (const id of ev.units) {
            view?.hop(id, Math.random() * 0.2);
            const head = view?.unitHead(id);
            if (head) spells.current?.exclaim(head, "#ff4d4d");
          }
        });
        say(`The alarm is up. The whole place is roused: ${ev.units.length} more ${ev.units.length === 1 ? "is" : "are"} coming.`, "bad");
      } else if (ev.t === "opened") {
        const chest = draft.pois.find((p) => p.id === ev.poi);
        if (chest) chest.cleared = true;
        later(() => {
          const top = chest ? view?.poiSpot(chest) : null;
          sounds.zone("chest_open", top ? { x: top.x, z: top.z } : undefined);
          view?.openChest(ev.poi);
          // The glints spill out once the lid is a little way up.
          if (top) timers.current.push(setTimeout(() => spells.current?.spill(top, ev.loot === "hoard"), 110));
        });
        say(`${name(ev.id)} opens ${ev.loot === "hoard" ? "the hoard" : ev.loot === "vault" ? "the strongbox" : "a chest"}.`);
      } else if (ev.t === "crate_hit") {
        const box = draft.pois.find((p) => p.id === ev.poi);
        if (box) box.hp = Math.max(0, crateHp(box) - ev.amount);
        const shown = box ? { ...box } : null;
        // A blow by hand, a shot or a spark is shown reaching it; a blast, a bomb or the fire under it is already playing.
        const mine = use && use.id === ev.actor ? use : null;
        const look = !ev.actor || ev.what === "fire" || ev.what.startsWith("throw:") ? null : (mine?.look.kind ?? "melee");
        const what = blowName(ev.what);
        const actor = ev.actor ? find(ev.actor) : undefined;
        const from = actor ? point(actor.pos, 0.9) : null;
        later(() => {
          const fxs = spells.current;
          const at = shown ? view?.poiSpot(shown) : null;
          // The crate's damage, and what follows, wait for the blow to reach it.
          const release = play.hold();
          const impact = () => {
            release();
            sounds.zone("crate_hit", at ? { x: at.x, z: at.z } : undefined);
            view?.shakePoi(ev.poi, ev.amount >= 6 ? 1.4 : 1);
            view?.floatAt(ev.poi, `-${ev.amount}`, ev.what === "fire" ? "#ffa94d" : "#ff6b6b");
            if (at) fxs?.splinters(at, 5);
          };
          if (!at || !from || !look) return impact();
          if (look === "melee") return view ? view.strikeAt(ev.actor!, at, what, impact) : impact();
          if (fxs && (look === "arrow" || look === "bolt")) return cast(ev.actor!, what, at.x, at.z, () => fxs.launch(look, from, at, mine?.look.color ?? "#dfe9ff", impact));
          if (fxs && look === "spark") return cast(ev.actor!, what, at.x, at.z, () => { fxs.strike(at, mine?.look.color ?? "#dfe9ff"); impact(); });
          if (fxs && look === "thunder") return cast(ev.actor!, what, at.x, at.z, () => fxs.thunder(from, at, mine?.look.color ?? "#facc15", impact));
          if (fxs && look === "blade") return cast(ev.actor!, what, at.x, at.z, () => fxs.blade(from, at, mine?.look.color ?? "#dff4ff", impact));
          if (fxs && look === "sound") return cast(ev.actor!, what, at.x, at.z, () => fxs.sound(from, at, mine?.look.color ?? "#ffd23f", SOUND_KIND[mine?.what ?? ""] ?? "plain", impact));
          impact();
        });
        say(`The crate takes ${ev.amount}${ev.what === "fire" ? " from the fire" : ""}.`);
      } else if (ev.t === "crate_broken") {
        const box = draft.pois.find((p) => p.id === ev.poi);
        const whole = box ? { ...box, cleared: false } : null;
        if (box) Object.assign(box, { cleared: true, hp: 0 });
        later(() => {
          const at = whole ? view?.poiSpot(whole) : null;
          sounds.zone("crate_break", at ? { x: at.x, z: at.z } : undefined);
          if (at) spells.current?.splinters(at, 18, true);
        });
        say(ev.id ? `${name(ev.id)} breaks the crate open.` : "The crate burns through and falls apart.");
      } else if (ev.t === "paid") {
        say(`${name(ev.id)} pays ${ev.gold} gold.`);
        later(() => view?.pickups(ev.id, [{ text: `-${ev.gold} gold`, color: "#ffd23f" }]));
        if (ownHero(next, ev.id)) later(() => void refresh());
      } else if (ev.t === "stowed") {
        say(ev.place === "storage" ? `${ev.item} goes home to the storage chest: the pack is full.` : `${ev.item} is crammed into the pack, over what it holds.`);
      } else if (ev.t === "lit") {
        say(`${name(ev.id)} lights a torch.`);
      } else if (ev.t === "torch_out") {
        say(`${name(ev.id)}'s torch gutters out.`);
      } else if (ev.t === "took_torch") {
        if (ev.stowed) later(() => view?.pickups(ev.id, [{ text: "+1 torch", color: "#ffb070" }]));
        say(ev.stowed ? `${name(ev.id)} puts out a torch and stows it in the pack.` : `${name(ev.id)} picks up a burning torch.`);
      } else if (ev.t === "torch_stowed") {
        later(() => view?.pickups(ev.id, [{ text: "+1 torch", color: "#ffb070" }]));
        say(`${name(ev.id)} puts out the torch and stows it in the pack.`);
      } else if (ev.t === "light" && !ev.on) {
        // Gone from the ground because someone took it up is not burning out.
        const taken = events.some((e) => e.t === "took_torch" && e.at.q === ev.at.q && e.at.r === ev.at.r);
        if (!taken) say("A torch on the ground burns out.");
      } else if (ev.t === "joined") {
        say(`${name(ev.id)} arrives.`);
      } else if (ev.t === "summoned") {
        // In the picture from now, on the hex it was called to (its walk from there, if it takes a turn in this, is told
        // after), and otherwise as it is at the end of this (it is gone again by then if it fell in it).
        const called = next.units.find((u) => u.id === ev.id);
        if (called && !find(ev.id)) draft.units.push({ ...structuredClone(called), pos: { ...ev.at } });
        // One flung from afar (KinCall `onto`: a Kraken's Squid Toss) is thrown, not called.
        const caller = find(ev.by);
        say(`${name(ev.by)} ${caller && hexDistance(caller.pos, ev.at) > 1 ? "throws" : "calls"} a ${name(ev.id)}.`);
      } else if (ev.t === "dismissed") {
        draft.units = draft.units.filter((u) => u.id !== ev.id);
        say(`The ${name(ev.id)} is gone.`);
      }
      // What the picture shows once this event has been seen.
      const shown: Picture = structuredClone(draft);
      const then = afterShown as (() => void) | null;
      later(() => {
        setPicture(shown);
        then?.();
        // (Run after everything this event held the clock for: the blow has landed, the spell has come down.)
        framed?.();
      });
      let wait = dwell(ev, many[i], events[i + 1], ev.t === "roll" && carried.has(ev.roll));
      // What a move does to everyone it reaches is shown at once, not a beat apart: each waits on its own strike (hit, heal).
      if (inMove && many[i] && ev.t !== "used") wait = 0;
      // An enemy's move of its own that brings something only seen once it lands (SignatureMove `holds`) is waited out.
      if (ev.t === "used") {
        const by = draft.units.find((u) => u.id === ev.id);
        const move = by ? ownMove(ev.name, by, ev.what) : undefined;
        if (move?.holds) wait = Math.max(wait, move.holds * 1000);
      }
      // A Lunge's leap is waited on as part of its blow, not by itself.
      if (lungeBlow(events, i, find)) wait = 0;
      // Turns keep a pace that can be followed (TURN_BEAT), but nobody waits on an enemy still marching in from afar.
      if (marching[i]) {
        // Its walk plays on while the next turn begins; whatever is not marching waits for the last of them to arrive.
        if (ev.t === "moved") marchEnd = Math.max(marchEnd, at + ev.path.length * WALK_MS);
        wait = ev.t === "turn" ? 0 : Math.min(wait, MARCH_MS);
      } else {
        if (marchEnd > at) at = marchEnd;
        // A walk is waited for to its last step, however long: nobody is seen to skip ground.
        if (ev.t === "moved") wait = Math.max(wait, (ev.path.length - already) * WALK_MS);
      }
      if (marching[i]) {
        // (nothing more for a marcher)
      } else if (ev.t === "turn") wait += TURN_BEAT;
      else if (events[i + 1]?.t === "turn" && ev.t !== "round" && ev.t !== "fight_start" && ev.t !== "fight_join") wait += TURN_END_BEAT;
      if (ev.t === "moved" && already > 0) {
        // The part of this walk shown ahead has been playing since the click: only what is left of it is waited for.
        const spent = Math.min(played, (wait * already) / ev.path.length);
        wait -= spent;
        played -= spent;
      }
      at += wait + (many[i] && last[i] ? AFTER_MANY : 0);
    }
    void lines;
    if (marchEnd > at) at = marchEnd;
    later(() => {
      // Where it all stands now: this update's end, or a later one's that had nothing to show (see the top).
      setPicture(settled.current ?? end);
      replaying.current = false;
      setSpot(null);
      setWatching(false);
      playNext();
    });
  }
  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
      playing.current?.stop();
      backlog.current = [];
    },
    [],
  );

  // The connection dropped with answers still owed: they will not come. What was shown for them is taken
  // back, and the state the new connection is sent says where everything really is.
  useEffect(() => {
    if (zone.status === "open" || aheadNow.current.length === 0) return;
    takeBack({ walk: null, recall: giveUp(aheadNow.current) });
    setAhead([]);
  }, [zone.status]);
  // And an answer that never comes at all is not waited on for ever.
  useEffect(() => {
    if (ahead.length === 0) return;
    const oldest = ahead[0].n;
    const t = setTimeout(() => {
      if (aheadNow.current[0]?.n !== oldest) return;
      takeBack({ walk: null, recall: giveUp(aheadNow.current) });
      setAhead([]);
    }, AHEAD_WAIT_MS);
    return () => clearTimeout(t);
  }, [ahead]);

  // The state as it is believed to be: the server's last, with what has been done since and not yet answered.
  const state = useMemo(() => (zone.state ? believe(zone.state, ahead) : null), [zone.state, ahead]);
  /** The fight's round now, for what lasts so many rounds (an arm round her mast: Unit `grip`). */
  const roundNow = useRef(-1);
  roundNow.current = state?.encounter?.round ?? -1;
  /** Her deck at sea, for where her masts are drawn (a grip's coils go round the drawn mast, not its hex). */
  const shipNow = useRef(state?.options.voyage);
  shipNow.current = state?.options.voyage;
  /** Whoever the view has been told holds something (WorldRenderer.setHolding), so each is told when it lets go. */
  const holdersNow = useRef(new Set<string>());
  /** The map as it is, for where something great hauls itself aboard (voyage.ts boardingHexes). */
  const deckNow = useRef(state?.map);
  deckNow.current = state?.map;
  // The fight as shown: the one just ended, held till its end has been played out (heldFight), else the state's.
  const enc = heldFight ?? state?.encounter ?? null;
  // Which of your own you are playing: your hero, one of your party, or a stand-in or creature whose turn it is.
  // In the combat sandbox (dev toolbox), every hero in the fight is yours to play too.
  const sandboxed = (u: Unit) => !!state?.sandbox && !!state.encounter?.order.includes(u.id);
  const mine = useMemo(() => state?.units.filter((u) => u.side === "hero" && (ownHero(state, u.id) || ownHero(state, u.controller) || sandboxed(u))) ?? [], [state]);
  // The Maps tab (dev toolbox) can change these: it is told who they are and what they have.
  const mineKey = mine.map((u) => `${u.id}:${u.kind}:${u.level}:${u.outfit?.main_hand?.ref}:${u.abilities.join(",")}`).join("|");
  useEffect(() => {
    setZoneDev({ heroes: mine.filter((u) => !u.summon && !!state && (ownHero(state, u.id) || ownHero(state, u.controller))).map((u) => ({ id: u.id, name: u.name, classId: u.kind, level: u.level, weapon: u.outfit?.main_hand?.ref, abilities: u.abilities })) });
  }, [mineKey]);
  const flags = { aiOff: !!state?.aiOff, undying: !!state?.undying, calmSea: !!state?.calmSea, timerOff: !!state?.timerOff, heroesIdle: !!state?.heroesIdle, sandbox: !!state?.sandbox };
  useEffect(() => setZoneDev({ flags }), [flags.aiOff, flags.undying, flags.calmSea, flags.timerOff, flags.heroesIdle, flags.sandbox]);
  // In the sandbox, anyone in the fight may act whenever the dev likes.
  const ready = (u: Unit) => !!enc && !u.down && (sandboxed(u) || (enc.acting.includes(u.id) && !enc.done.includes(u.id)));
  const act = mine.find((u) => u.id === playAs && (!enc || !enc.order.includes(u.id) || ready(u))) ?? mine.find(ready) ?? mine.find((u) => u.id === state?.you) ?? mine[0];
  // An ability as the hero being played has it: its range, reach, cost and the rest grown by their stats and level (abilityscale.ts).
  const tacticNow = (ability: string) => (act ? tacticFor(act, ability) : tacticOf(ability));
  // The hero of yours being played (party.ts): `act` itself, or whose stand-in or creature it is. Their sheet, bag and
  // share of the loot are what the screen shows, and what they carry comes out of their own pack.
  const selfId = !state ? "" : act && ownHero(state, act.id) ? act.id : act && act.controller && ownHero(state, act.controller) ? act.controller : state.you;
  const self = state?.units.find((u) => u.id === selfId);
  useEffect(() => {
    if (state) actAs(selfId !== state.you ? selfId : null);
  }, [selfId, state?.you]);
  // What the hero carries comes out of their pack: when the count on the map changes, the pack is read again.
  const carried = JSON.stringify(self?.items ?? null);
  useEffect(() => {
    if (carried !== "null") void refresh();
  }, [carried]);
  const fighting = !!act && !!enc?.order.includes(act.id);
  // Each condition's look (render/conditions) on whoever carries it in the picture on screen, for as long as the fight lasts.
  useEffect(() => {
    looks.current?.sync(!fighting || !picture ? [] : picture.units.map((u) => ({ id: u.id, alive: u.hp > 0 && !u.down, shield: u.conditions.find((c) => c.kind === "bolstered")?.amount ?? 0, conditions: shownConditions(u).map((c) => ({ kind: c.kind, stacks: countOf(c) ?? 1, rounds: turnsOf(c) })) })));
  }, [picture, fighting]);
  // The rest of the group who walk with the one being played: only out of a fight, and only those up and out of one.
  const followers = !act || fighting ? [] : mine.filter((u) => u.id !== act.id && group.includes(u.id) && !u.down && !enc?.order.includes(u.id));
  /** A roster click: plain plays that one alone, shift adds them to the group, alt (Option on a Mac) takes them out of it. */
  const pickHero = (id: string, how: "only" | "add" | "drop" = "only") => {
    if (how === "only") {
      setPlayAs(id);
      return setGroup([]);
    }
    if (how === "add") return setGroup((g) => (g.includes(id) ? g : [...g, id]));
    // Taking the one being played out of the group: the next of it leads instead.
    if (id === act?.id) {
      const next = followers[0];
      if (!next) return;
      setPlayAs(next.id);
      return setGroup((g) => g.filter((x) => x !== id && x !== next.id));
    }
    setGroup((g) => g.filter((x) => x !== id));
  };
  /** P: everyone of yours selected, to walk together. */
  const selectAll = useRef(() => {});
  selectAll.current = () => setGroup(mine.filter((u) => u.id !== act?.id).map((u) => u.id));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)))) return;
      if (e.key === "p" || e.key === "P") selectAll.current();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  // While an enemy's turn is still being shown the turn is not yet yours to play, though the server already
  // waits on you: what they did is seen through, and the health it cost is on the bars, before you answer it.
  const myTurn = !!act && fighting && ready(act) && !watching;
  /** A unit as the picture shows it now: its health moves as each blow and heal lands, not ahead of them. */
  const seen = (u: Unit) => picture?.units.find((x) => x.id === u.id) ?? u;
  const budget = act && enc ? enc.budgets[act.id] : undefined;
  // The enemy the combat sandbox has the dev playing, if any (zone/SandboxEnemy.tsx): it is who walks, and whose way is shown.
  const foe = sandboxFoe(state ? asState(state) : null, dev);
  const mover = foe ?? act;
  // The sandbox's enemy's tier, open to change (its tier plaque on the bar).
  const [tierOf, setTierOf] = useState<string | null>(null);
  const moverBudget = foe ? enc?.budgets[foe.id] : budget;
  // Whether the one who walks may walk now: the enemy being played always may.
  const moverTurn = foe ? true : myTurn;
  // The turn bar keeps what it last showed on your turn while what came after it is watched through: the fresh AP of
  // your next turn go up when that turn is seen to start, not the moment the server has dealt them.
  const heldBudget = useRef<{ id: string; budget: Budget } | null>(null);
  if (myTurn && act && budget) heldBudget.current = { id: act.id, budget };
  const shownBudget = watching && act && budget && heldBudget.current?.id === act.id ? heldBudget.current.budget : budget;

  // The bar is the one this class was last left with, made to fit the abilities in hand.
  const barFor = act ? `${act.kind}|${act.abilities.join(",")}` : "";
  useEffect(() => {
    if (act) setBar(loadBar(act.kind, act.abilities));
    setBarMenu(null);
  }, [barFor]);
  const arrange = (next: string[]) => {
    setBar(next);
    if (act) saveBar(act.kind, next);
  };

  // The combat sandbox (dev toolbox) is no fight to score: the map's own sound plays on.
  // A fight takes the sound of where it is: at sea, under the rocks (no sky to hear), or out on the land.
  const underground = state?.options.biome === "caves" || !!(state?.scene && siteInside(state.scene.site));
  const inFight = mine.some((u) => enc?.order.includes(u.id)) && !state?.sandbox;
  useAudioScene(state?.options.voyage ? (inFight ? "sea_battle" : "voyage") : underground ? (inFight ? "cave_battle" : "caverns") : inFight ? "battle" : "island");

  // ---------- the renderer ----------

  /** A click on a hex, on the figure `unit` if one was clicked; `chosen` when the figure was picked from the which-one menu. */
  const click = useRef<(pos: HexPos, unit?: string, chosen?: boolean) => void>(() => {});
  useEffect(() => {
    const view = new WorldRenderer(
      mount.current!,
      {
        onHexClick: (pos, _place, unit) => click.current(pos, unit),
        onHover: (p) => {
          hoverNow.current = p;
          if (p) lastHover.current = p;
          setHover(p);
        },
        onHoverSpot: (at) => spotSeen.current(at),
        // A right-click on the map lets go of the pick; a right-drag only turns the view and keeps it.
        // Laying hexes one at a time, it takes back the last one laid instead, and lets go once none are left.
        onRightClick: () => setPick((p) => (p?.kind === "ability" && p.placed?.length ? { ...p, placed: p.placed.slice(0, -1), leans: p.leans?.slice(0, -1), targets: p.targets?.slice(0, -1) } : null)),
      },
      { grow: true },
    );
    renderer.current = view;
    setRail({ rail: view.rail, pinned: view.pinned });
    layer.current = new TacticsLayer(view);
    spells.current = new SpellFx(view);
    particles.current = new ParticleFx(view);
    movers.current = new MovePlayer(view, spells.current, particles.current);
    looks.current = new ConditionLooks(view, spells.current, particles.current, (kind) => CONDITION_INFO[kind as keyof typeof CONDITION_INFO]?.color ?? "#ffffff");
    return () => {
      looks.current?.dispose();
      looks.current = null;
      movers.current?.dispose();
      movers.current = null;
      particles.current?.dispose();
      particles.current = null;
      layer.current?.dispose();
      layer.current = null;
      spells.current?.dispose();
      spells.current = null;
      renderer.current = null;
      setRail(null);
      view.dispose();
    };
  }, []);
  // The setting for a camera that never moves of itself (Settings, Interface).
  const cameraHeld = useSyncExternalStore(cameraStill.subscribe, cameraStill.get);
  useEffect(() => renderer.current?.setStill(cameraHeld), [cameraHeld]);
  // The dev toolbox's sea: pushed all the way to one kind of weather's, or left to the sky.
  useEffect(() => renderer.current?.pushSea(dev.sea ? SEA_STATES[dev.sea] : null), [dev.sea]);

  // The dev toolbox's way in: while this zone is on screen it can send dev actions and arm a tool.
  const send = zone.send;
  // A ship at sea: its drift field, its stations and its strip (zone/Voyage.tsx). Nothing, on any other map.
  // How the voyage strip leaves the map: the map's own way home (`leave`, below), once it is known.
  const goHome = useRef<() => void>(() => {});
  const voyage = useVoyage(renderer, state, self, send, code, () => goHome.current());
  // (The update handler is made once: it reaches the voyage's latest through this.)
  voyageNow.current = voyage;
  useEffect(() => {
    setZoneDev({ open: { code, send: (op) => send({ type: "dev", dev: op }) } });
    return () => setZoneDev({ open: null, tool: null, heroes: [], flags: NO_FLAGS, picked: null });
  }, [code, send]);

  /** An alarm bell rung where it stands: it swings, waves of sound pulse out of it, and its toll is heard. */
  const ringOut = (poiId: string) => {
    const view = renderer.current;
    if (!view) return;
    view.ringBell(poiId);
    const top = view.poiPoint(poiId, new THREE.Vector3(0, 0.95, 0));
    if (top) spells.current?.alarm(top);
    // Heard across the whole map, not from where it stands: it is an alarm, and it is often far from your hero.
    sounds.zone("bell");
  };

  // In a dev build, the state and a way to act on it, for the console.
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__gqZone = { state: zone.state, believed: state, ahead, send, layer: layer.current, view: renderer.current, fx: spells.current, click: (pos: HexPos) => click.current(pos) };
  }, [zone.state, state, ahead, send]);

  // The dev toolbox's Animations tab (zone/fxDev.ts): every ability's move and every condition's look, played on request
  // from your hero at the last hex hovered. Purely visual: nothing goes to the server and no rule is touched.
  const devFx = useRef<FxDevHandle | null>(null);
  devFx.current = {
    aim: () => {
      const at = lastHover.current;
      return `${act ? act.name : "no hero of yours on the map"}, ${at ? `hex ${at.q},${at.r}` : "no hex hovered yet (move the pointer over the map)"}`;
    },
    playMove: (id) => {
      const view = renderer.current;
      const mover = movers.current;
      const def = moveFor(id);
      if (!view || !mover || !def) return "Nothing to play it on.";
      if (!state || !act) return "No hero of yours on the map.";
      const z = asState(state);
      const user = z.units.find((u) => u.id === act.id) ?? act;
      const at = lastHover.current ?? undefined;
      let covered: HexPos[];
      try {
        covered = abilityArea(z, user, id, at, undefined, undefined, at ? [at] : [], at ? [null] : []);
      } catch {
        covered = at ? [at] : [];
      }
      const ability = ABILITIES[id];
      // A summon: the creatures it would call, on the hexes they would take (what the fight's own events tell it).
      const call = effectOf(tacticOf(id), "callAlly")?.call;
      const spots = call && at ? summonSpots(z, user, call, at) : null;
      const summons = call && spots ? spots.map((hex, n) => ({ id: `dev${n}`, kind: SUMMON_CALLS[call][n] ?? "", at: hex })) : [];
      const wanted = (u: { side: string }) => (ability?.heal ? u.side === user.side : u.side !== user.side);
      const reached = z.units.filter((u) => u.hp > 0 && u.id !== user.id && wanted(u) && [...covered, ...(at ? [at] : [])].some((p) => p.q === u.pos.q && p.r === u.pos.r));
      const results = new Map(reached.map((u) => [u.id, { outcome: ability?.heal ? ("healed" as const) : ("hit" as const), crit: false, damage: 0, healed: 0 }]));
      const name = ability?.name ?? id;
      // A move that forces its target along (a push) is told, as in a fight, the hexes it crossed, which the toolbox works out
      // here: the hovered enemy, or else the nearest, sent along a line (lineThrough) that turns by 30 degrees each press, or
      // toward the hovered hex when that is not the enemy's own. (No rule is run: only the line and the hexes it is open on.)
      const pushed = effectOf(tacticOf(id), "push");
      const shoves = new Map<string, { from: HexPos; to: HexPos | null; path: HexPos[] }>();
      if (pushed && !ability?.heal) {
        const foe = reached[0] ?? z.units.filter((u) => u.hp > 0 && u.side !== user.side).sort((a, b) => hexDistance(a.pos, user.pos) - hexDistance(b.pos, user.pos))[0];
        if (foe) {
          if (!reached.includes(foe)) {
            reached.push(foe);
            results.set(foe.id, { outcome: "hit" as const, crit: false, damage: 0, healed: 0 });
          }
          const turn = devTurn.current++ % 12;
          const a = HEX_DIRS[Math.floor(turn / 2)];
          const b = HEX_DIRS[(Math.floor(turn / 2) + (turn % 2)) % 6];
          const toward = at && !sameHex(at, foe.pos) ? at : { q: foe.pos.q + (a.q + b.q) * 3, r: foe.pos.r + (a.r + b.r) * 3 };
          const path: HexPos[] = [];
          for (const h of lineThrough(foe.pos, toward, pushed.hexes)) {
            if (!tileAt(z.map, h) || z.units.some((u) => u.hp > 0 && u.id !== foe.id && sameHex(u.pos, h))) break;
            path.push(h);
          }
          if (path.length > 0) shoves.set(foe.id, { from: foe.pos, to: path[path.length - 1]!, path });
        }
      }
      const startedAt = performance.now();
      const run = mover.prepare(
        def,
        moveInputFor({
          renderer: view,
          point,
          ability: { id, name, color: fxFor(id, false).color },
          user,
          units: reached,
          results,
          covered,
          aimed: at ?? null,
          picked: at ? [at] : [],
          groundAt: (h) => ({ biome: tileAt(z.map, h)?.biome ?? "", surface: (shownNow.current?.surfaces ?? z.surfaces)[posKey(h)]?.kind ?? null }),
          summons,
          shoves,
          told: false,
          // (No shield is really laid here: the toolbox shows one for five seconds, then breaks it.)
          shield: (uid) => (uid === (reached[0] ?? user).id && performance.now() - startedAt < 5000 ? 1 : 0),
          holds: (uid, kind) => !!shownNow.current?.units.find((u) => u.id === uid && u.hp > 0)?.conditions.some((c) => c.kind === kind),
          strikes: new Strikes(),
        }),
      );
      // What the playback does as each target is struck, so the timing can be judged: the flinch and the sound of landing.
      for (const u of reached) run.strikes.when(u.id, () => (ability?.heal ? view.glint(u.id, "#7dff9a") : view.landed(u.id, name, true, false, user.id)));
      const toward = point(at ?? user.pos, 0.05);
      const start = () => run.start();
      const gesture = def.gesture ?? "cast";
      if (gesture === "none") start();
      else if (gesture === "burst") view.burst(user.id, name, def.magic ?? false, start);
      else if (gesture === "blow" && reached[0]) view.blow(user.id, reached[0].id, name, { landed: true, onImpact: () => (run.strikes.strikeAll(), start()) });
      else if (gesture === "blow") start();
      else view.cast(user.id, name, toward.x, toward.z, start);
      return `${name}: played from ${user.name}${at ? ` at hex ${at.q},${at.r}` : ""}, covering ${covered.length} hex${covered.length === 1 ? "" : "es"} and ${reached.length} ${reached.length === 1 ? "unit" : "units"}.`;
    },
    applyLook: (kind, stacks) => {
      const at = lastHover.current;
      const on = (state ? asState(state).units.find((u) => u.hp > 0 && at && u.pos.q === at.q && u.pos.r === at.r) : undefined) ?? act;
      if (!on || !looks.current) return "No unit to put it on.";
      looks.current.force(on.id, kind, Math.max(1, stacks));
      return `${CONDITION_INFO[kind as keyof typeof CONDITION_INFO]?.name ?? kind}: on ${on.name}, ×${Math.max(1, stacks)}.`;
    },
    removeLook: (kind) => {
      const at = lastHover.current;
      const on = (state ? asState(state).units.find((u) => u.hp > 0 && at && u.pos.q === at.q && u.pos.r === at.r) : undefined) ?? act;
      if (!on || !looks.current) return "No unit to take it off.";
      looks.current.remove(on.id, kind);
      return `${kind}: taken off ${on.name}.`;
    },
    clearLooks: () => {
      looks.current?.clearForced();
      return "Every look put on by hand is taken off.";
    },
  };
  useEffect(() => {
    setFxDev({ aim: () => devFx.current!.aim(), playMove: (id) => devFx.current!.playMove(id), applyLook: (k, n) => devFx.current!.applyLook(k, n), removeLook: (k) => devFx.current!.removeLook(k), clearLooks: () => devFx.current!.clearLooks() });
    return () => setFxDev(null);
  }, []);

  const picking = !!pick || !!dev.tool;
  const reach = useMemo(() => {
    if (!state || !mover || mover.down || picking || (fighting && !moverTurn)) return new Map();
    return zoneReach(asState(state), mover, moverBudget ? moveLeft(moverBudget) : FREE_WALK, undefined, courseFor(asState(state), mover, moverBudget));
  }, [state, mover, picking, fighting, moverTurn, moverBudget]);
  // The course charted for this turn's walk (Chart a Course), and the hexes only it brings within reach: shown apart, in the mark's red.
  const course = state && act && budget ? courseFor(asState(state), act, budget) : undefined;
  const courseOnly = useMemo(() => {
    if (!state || !act || !budget || !course || reach.size === 0) return [];
    const plain = zoneReach(asState(state), act, moveLeft(budget));
    return [...reach.values()].filter((r) => r.stop && !plain.has(posKey(r.pos))).map((r) => r.pos);
    // `reach` is remade whenever the state, the hero or the budget changes, and `course` is new each render: reach alone keys it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reach]);

  useEffect(() => {
    const view = renderer.current;
    if (!view || !state || !picture) return;
    const inFight = (id: string) => !!enc?.order.includes(id);
    const turn = (id: string) => !!enc && enc.acting.includes(id) && !enc.done.includes(id);
    // A hero whose walk was shown ahead of the server stands where it was shown ending, until the answer says otherwise.
    const shownAt = standing(ahead);
    const scene: RenderState = {
      code: `zone:${code}`,
      ...(state.options.biome === "caves" ? { kind: "caverns" as const } : {}),
      you: act?.id ?? state.you,
      // Chests and crates as the picture has them: thrown open, or knocked about and broken, as each is shown.
      // The spoils of a place cleared stand as an open hoard where they were heaped.
      map: { ...state.map, pois: [...picture.pois, ...(state.loot ?? []).filter((s) => s.kind === "spoils").map((s) => ({ id: s.id, kind: "cache" as const, pos: s.pos, hidden: false, cleared: true, usedBy: [], enemies: [], loot: "hoard" as const }))] },
      // What lies round the land: the sea, or a void it floats over.
      backdrop: (state.scene?.backdrop as BackdropKind | undefined) ?? "sea",
      // A lit torch is held in the off hand, where a shield would be.
      // One in a form (Water Elemental Form) is drawn as the form, and what is left of its HP shows as a shield.
      // (It has no outfit then: the figure builder dresses anyone who has one as a person, never as a creature.)
      heroes: picture.units.filter((u) => u.side === "hero").map((u) => ({ id: u.id, classId: formOf(u)?.kind ?? u.kind, pos: shownAt.get(u.id) ?? u.pos, name: u.name, outfit: formOf(u) ? undefined : u.torch ? { ...u.outfit, off_hand: TORCH_IN_HAND } : u.outfit, torch: !!u.torch || u.conditions.some((c) => c.kind === "beacon") || carriesLantern(u), effects: badgesOf(u), level: u.level, hp: u.hp, maxHp: u.maxHp, shield: shieldOf(u) + (formOf(u)?.amount ?? 0), down: u.down, ...(u.summon ? { fleeting: true } : {}), prone: u.conditions.some((c) => c.kind === "prone"), unseen: u.conditions.some((c) => c.kind === "unseen"), active: turn(u.id) })),
      // What the dark hides is not drawn: out of a fight the server does not even send it.
      // The fallen lie where they fell, to be searched (the picture's own, while it still has them, are drawn over these).
      // One lost to a pit is not drawn at all.
      units: [
        ...(state.loot ?? []).filter((s) => s.kind === "body" && s.unit && !picture.units.some((u) => u.id === s.id)).map((s) => ({ id: s.id, kind: s.unit!, pos: s.pos, name: s.name, down: true })),
        ...picture.units.filter((u) => u.side === "enemy" && !u.lost && !state.dark?.includes(u.id)).map((u) => ({ id: u.id, kind: u.kind, pos: u.pos, name: u.name, hp: inFight(u.id) || u.hp < u.maxHp ? u.hp / u.maxHp : undefined, down: u.down, prone: u.conditions.some((c) => c.kind === "prone"), active: u.id === spot, hostile: inFight(u.id), effects: badgesOf(u) })),
      ],
      // Lit tiles are a turn's movement; walking freely, nothing is lit.
      freeRoam: !fighting,
      // At sea: the open sea round her, and the camera starting as low as it goes, looking out over her deck.
      ...(state.options.voyage ? { openSea: true, lowView: true } : {}),
      // Underground, light comes only from torches (held, or lying where they were thrown) and fire.
      lights: state.options.biome === "caves" ? Object.keys(state.lights ?? {}).map((k) => { const [q, r] = k.split(",").map(Number); return { q, r }; }) : undefined,
      reach,
    };
    view.setState(scene);
    layer.current?.setMap(state.map);
    layer.current?.setSurfaces(picture.surfaces);
    layer.current?.setWeather(state.weather ?? []);
    layer.current?.setCharts(state.units.flatMap((u) => { const mark = u.down ? undefined : chartOf(u); return mark ? [mark] : []; }));
  }, [state, picture, reach, act?.id, fighting, code, enc, spot, ahead]);
  // The combat view (render/cutaway.ts): the renderer is told whether your hero is in a fight, once that is known.
  // It turns the view on and off round the fight, and has the button and the key (V) for switching it by hand.
  const known = !!state;
  useEffect(() => {
    if (known) renderer.current?.setCombat(fighting, code);
  }, [known, fighting, code]);
  // Hold to confirm (Options, on a touch screen): in a fight, a tap on the map only shows the hex until it is held.
  const holdOn = useSyncExternalStore(holdTap.subscribe, holdTap.get);
  useEffect(() => {
    renderer.current?.setHoldToTap(fighting && holdOn);
  }, [fighting, holdOn]);

  // What lasts as long as something on the map does, drawn whenever it is shown and nothing draws it yet (so too after
  // a reload, for a latecomer, or once it comes back into view): the dread round one with a Terror Aura (an `aura`
  // ability, for as long as it stands), a field round one that raised it (a Slowing Field's ring, a Blizzard Aura's
  // storm: FIELD_LOOKS), and the chain holding one Fettered to their spot.
  useEffect(() => {
    const keep = () => {
      const fxs = spells.current;
      const shown = shownNow.current;
      if (!fxs || !shown) return;
      // Asked of the picture on screen when it is called, not this one: an effect started now asks it for as long as it
      // lasts, and has to see its bearer fall.
      const standing = (id: string) => shownNow.current?.units.find((u) => u.id === id && u.hp > 0 && !u.down);
      for (const u of shown.units) {
        if (u.down || u.hp <= 0) continue;
        const id = u.id;
        const follow = () => renderer.current?.unitFeet(id) ?? null;
        for (const ability of u.side === "enemy" ? u.abilities : []) {
          const aura = ENEMY_ABILITIES[ability]?.aura;
          const key = `dread:${id}:${ability}`;
          if (!aura || fxs.holds(key) || !follow()) continue;
          fxs.dread({ key, follow, holding: () => !!standing(id) }, DREAD.color, DREAD.deep, (aura.radius + 0.5) * Math.sqrt(3));
        }
        for (const kind of FIELD_KINDS) {
          const reach = u.conditions.find((c) => c.kind === kind)?.amount;
          const key = `field:${id}:${kind}`;
          if (reach === undefined || fxs.holds(key) || !follow()) continue;
          const bind = { key, follow, holding: () => !!standing(id)?.conditions.some((c) => c.kind === kind) };
          const color = CONDITION_INFO[kind].color;
          if (FIELD_LOOKS[kind] === "storm") fxs.storm(bind, color, fieldReach(reach));
          else fxs.aura(bind, color, fieldReach(reach));
        }
        // One chain for each of them, ever: fettered again somewhere else, a new one is driven in there, and drawing it
        // takes the old one away (SpellFx.fetter, under the same key).
        const held = u.conditions.find((c) => c.kind === "fettered" && c.at);
        const spot = held?.at;
        const key = `fetter:${id}`;
        const where = spot ? `${spot.q},${spot.r}|${held?.by ?? ""}` : "";
        if (spot && (!fxs.holds(key) || chainedAt.current.get(id) !== where) && follow()) {
          chainedAt.current.set(id, where);
          const bind = { key, follow, holding: () => !!standing(id)?.conditions.some((c) => c.kind === "fettered") };
          // Held by an arm (a Kraken's Constrict): its coils round them, reaching from where it stands. Else a chain to a stake.
          const holder = held?.by;
          // Its coils show only once the arm has stretched right out to them (WorldRenderer.holdReached), not while it is still reaching.
          if (held?.look === "coil" && holder) fxs.coil({ ...bind, ready: () => (renderer.current?.holdReached(holder) ?? 1) >= HOLD_REACHED }, COIL);
          else fxs.fetter(bind, point(spot), FETTER.iron, FETTER.glow);
        }
      }
    };
    // Whoever holds someone in its coils (a Kraken's arm) stays reached out to them until they are free or it wears off.
    // (Who was told to hold is kept from one picture to the next, so one let go between them is told so: holdersNow.)
    const holders = holdersNow.current;
    const keepHolds = () => {
      const shown = shownNow.current;
      const view = renderer.current;
      if (!shown || !view) return;
      // Who holds what: a hero in its coils, or her mast it has wrapped itself round (Mast Grip, while it lasts); and
      // one hauled up onto her rail by its arms on her mast (EnemyDef `climbs`), what it is hauled to.
      type Point = { x: number; y: number; z: number };
      const now = new Map<string, { at: Point; from?: Point }>();
      for (const u of shown.units) {
        const c = !u.down && u.hp > 0 ? u.conditions.find((c) => c.kind === "fettered" && c.look === "coil" && c.by) : undefined;
        const feet = c?.by ? view.unitFeet(u.id) : null;
        if (c?.by && feet) now.set(c.by, { at: { x: feet.x, y: feet.y, z: feet.z } });
      }
      const round = roundNow.current;
      const grips = (u: (typeof shown.units)[number]) => !u.down && !!u.grip && round <= u.grip.until;
      /** Where each band's climber has its body, hauled up on her rail: its arms on her mast run from there. */
      const bodies = new Map<string, Point>();
      const deck = deckNow.current;
      for (const u of shown.units) {
        if (u.down || !u.group || !ENEMIES[u.kind]?.climbs || !deck || !shown.units.some((o) => o.group === u.group && grips(o))) continue;
        // To the rail where it comes aboard (the middle of the hexes it comes up on), at her deck's height.
        const landing = boardingHexes(deck, u.pos).map((p) => hexToWorld(p));
        if (landing.length === 0) continue;
        const mid = landing.reduce((m, p) => ({ x: m.x + p.x / landing.length, z: m.z + p.z / landing.length }), { x: 0, z: 0 });
        const me = hexToWorld(u.pos);
        const len = Math.hypot(me.x - mid.x, me.z - mid.z) || 1;
        const [dx, dz] = [(me.x - mid.x) / len, (me.z - mid.z) / len];
        const top = view.groundAt(mid.x, mid.z)?.top ?? 0;
        const rail = { x: mid.x + dx * ABOARD_RAIL, y: top, z: mid.z + dz * ABOARD_RAIL };
        now.set(u.id, { at: rail });
        bodies.set(u.group, { x: rail.x + dx * ABOARD_BODY.out, y: top + ABOARD_BODY.up, z: rail.z + dz * ABOARD_BODY.out });
      }
      const fxs = spells.current;
      for (const u of shown.units) {
        if (!grips(u) || !u.grip || now.has(u.id)) continue;
        // A mast is stepped between two rows (voyage.ts mastSteps): halfway between the hexes either side of it.
        const step = shipNow.current ? mastSteps(shipNow.current).find((m) => m.aft.q === u.grip!.at.q && m.aft.r === u.grip!.at.r) : undefined;
        const a = hexToWorld(u.grip.at);
        const b = step ? hexToWorld(step.fore) : a;
        const at = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
        const mast = { x: at.x, y: view.groundAt(a.x, a.z)?.top ?? 0, z: at.z };
        // The arm reaches for the middle of its coils, not the deck at the mast's foot: from the water where it stands, or
        // from its band's body hauled up on her rail.
        const body = u.group ? bodies.get(u.group) : undefined;
        now.set(u.id, { at: { ...mast, y: mast.y + 0.58 }, ...(body ? { from: body } : {}) });
        // Its coils round the mast, for as long as it holds on.
        const key = `grip:${u.id}`;
        const id = u.id;
        if (fxs && !fxs.holds(key)) {
          const gripping = () => {
            const me = shownNow.current?.units.find((x) => x.id === id && !x.down);
            return !!me?.grip && roundNow.current <= me.grip.until;
          };
          fxs.coil({ key, follow: () => new THREE.Vector3(mast.x, mast.y + 0.35, mast.z), holding: gripping, ready: () => (renderer.current?.holdReached(id) ?? 1) >= HOLD_REACHED }, COIL);
        }
      }
      for (const [by, { at, from }] of now) view.setHolding(by, at, from);
      for (const by of holders) if (!now.has(by)) view.setHolding(by, null);
      holders.clear();
      for (const by of now.keys()) holders.add(by);
    };
    const keepAll = () => {
      keep();
      keepHolds();
    };
    keepAll();
    const every = setInterval(keepAll, 700);
    return () => clearInterval(every);
  }, [picture]);

  // ---------- what a pick reaches, and what it would cover ----------

  const z = state ? asState(state) : null;
  // The enemy the combat sandbox has the dev playing, if any (zone/SandboxEnemy.tsx).
  // Your hero looks toward the pointer only while it is them being played.
  const elsewhere = !!foe || (!!act && !!state && act.id !== state.you);
  useEffect(() => renderer.current?.setGazeHeld(elsewhere), [elsewhere]);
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

  const overlays = useMemo<Overlay[]>(() => {
    const out: Overlay[] = [];
    if (!state || !z || !act) return out;
    // Where each band that has noticed nobody can see: a thin red outline, its dashes crawling round, so the way past
    // it can be told. Walk into it in plain sight and the band turns on you.
    for (const group of Object.keys(state.groups)) {
      if (state.groups[group].alerted) continue;
      const members = state.units.filter((u) => u.group === group && !u.down);
      if (members.length === 0) continue;
      const seen = state.map.tiles.filter((t) => members.some((m) => gapTo(m, t) <= ALERT_RANGE && sees(state.map, nearOf(m, t), t)));
      out.push({ hexes: seen, color: "#ff3b3b", line: 0.7, march: true });
    }
    // A fight under way that the hero being played is out of: how near it they can come before it draws them in, in the
    // same red as a band's sight. Within ALERT_RANGE of anyone standing in it; for one who fled it, only an enemy in it
    // within FLEE_RANGE brings them back (zone.ts drawnIn).
    const fight = state.encounter;
    if (fight && !fight.order.includes(act.id) && !act.down) {
      const fled = !!fight.fled?.includes(act.id);
      const fighters = state.units.filter((u) => fight.order.includes(u.id) && !u.down && (!fled || u.side !== act.side));
      const range = fled ? FLEE_RANGE : ALERT_RANGE;
      const near = state.map.tiles.filter((t) => fighters.some((f) => gapTo(f, t) <= range));
      if (near.length > 0) out.push({ hexes: near, color: "#ff3b3b", line: 0.7, march: true });
    }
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
    // How far each aura reaches (a shanty, a Paladin's Beacon or Healing Aura): a dashed outline of its colour round its
    // bearer (what is being aimed is drawn solid), and nothing over the ground inside, so allies can see where to stand to have it and where they would lose it.
    for (const u of state.units) {
      if (u.down) continue;
      const song = shantyOf(u);
      if (song) out.push({ hexes: zoneBlast(state.map, u.pos, shantyRadius(song)), color: CONDITION_INFO[song.kind].color, line: 0.6, dashed: true });
      for (const kind of ["beacon", "healing_aura"] as const) if (u.conditions.some((c) => c.kind === kind)) out.push({ hexes: zoneBlast(state.map, u.pos, AURAS.range + auraReachOf(u)), color: CONDITION_INFO[kind].color, line: 0.6, dashed: true });
      // A field (a Slowing Field, a Blizzard Aura): as far as it reaches from any of its bearer's hexes.
      for (const kind of FIELD_KINDS) {
        const field = u.conditions.find((c) => c.kind === kind)?.amount;
        if (field) out.push({ hexes: state.map.tiles.filter((t) => gapTo(u, t) <= field), color: CONDITION_INFO[kind].color, line: 0.6, dashed: true });
      }
      // A Terror Aura (an enemy's passive `aura`), in a fight: as far as it reaches.
      for (const ability of fighting && u.side === "enemy" ? u.abilities : []) {
        const aura = ENEMY_ABILITIES[ability]?.aura;
        if (aura) out.push({ hexes: state.map.tiles.filter((t) => gapTo(u, t) <= aura.radius), color: DREAD.color, line: 0.6, dashed: true });
      }
    }
    if (!pick && courseOnly.length > 0) out.push({ hexes: courseOnly, color: "#ff4d4d", fill: 0.12, line: 0.7, dashed: true });
    // What there is still to search (for you): a gold ring round each, once no fight is on.
    if (!pick && !fighting) {
      const left = (state.loot ?? []).filter((s) => (lootIn(s, selfId)?.length ?? 1) > 0);
      if (left.length > 0) out.push({ hexes: left.map((s) => s.pos), color: "#ffd23f", fill: 0.06, line: 0.75, dashed: true });
    }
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
  }, [state, z, act, pick, hover, pointerSpot, dev.tool, foe, dev.anywhere, courseOnly, fighting, mover, reach, picking]);
  // The pointer moved on the ground: taken (setPointerSpot) only when it would change what an ability being aimed covers.
  spotSeen.current = (at) => {
    const over = hoverNow.current;
    if (!at || !over || !z || !act || pick?.kind !== "ability") return;
    const cover = (s: Lean | null) => (s ? abilityArea(z, act, pick.id, over, undefined, { q: s.q - over.q, r: s.r - over.r }) : []).map(posKey).sort().join(" ");
    // What the spot taken now covers is the same until the hex, the ability, the lean or the zone changes: kept, so each move of the pointer works out only its own.
    const key = `${over.q},${over.r}|${pick.id}|${act.id}|${pointerSpot ? `${pointerSpot.q},${pointerSpot.r}` : ""}`;
    let was = lastCover.current;
    if (!was || was.key !== key || was.z !== z) was = lastCover.current = { key, z, cover: cover(pointerSpot) };
    if (cover(at) !== was.cover) {
      lastCover.current = null;
      setPointerSpot(at);
    }
  };
  useEffect(() => layer.current?.setOverlays(overlays), [overlays]);

  // ---------- what a move would cost, at the pointer ----------

  // Further than this turn's movement reaches: how far it would be, so the way can be shown in red.
  // It is the same from every hex out there, so it is worked out when the pointer leaves the reach, not for each hex it then crosses.
  const hoverBeyond = !!hover && !reach.has(posKey(hover));
  const far = useMemo(() => {
    if (!z || !mover || !moverBudget || !moverTurn || picking || !hoverBeyond) return null;
    return zoneReach(z, mover, moveLeft(moverBudget) + 18, undefined, courseFor(z, mover, moverBudget));
  }, [z, mover, moverBudget, moverTurn, picking, hoverBeyond, reach]);
  /**
   * The card by the pointer (what a step there costs, what to pick) goes where the pointer is over the map itself, and
   * only there: a finger's hex stays shown after it lifts, and the card with it, by that hex, not wherever the next
   * press lands (a slot on the bar). A finger has no move before it, so its press places the card.
   */
  const placeCursor = (e: { clientX: number; clientY: number; target: EventTarget }) => {
    if (!cursor.current || !mount.current?.contains(e.target as Node) || (e.target as Element).tagName !== "CANVAS") return;
    cursor.current.style.transform = `translate(${e.clientX + 18}px, ${e.clientY + 14}px)`;
  };
  const moveTip = useMemo(() => {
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
  }, [state, enc, mover, moverBudget, moverTurn, picking, hover, reach, far]);
  useEffect(() => layer.current?.setPath(moveTip && !moveTip.none ? moveTip.steps : []), [moveTip]);
  /** What to click next, for an ability aimed in two clicks (a blink). */
  const aimHint = (() => {
    if (pick?.kind === "ability" && tacticNow(pick.id).shape === "placed") {
      const left = (tacticNow(pick.id).places ?? 1) - (pick.placed?.length ?? 0);
      const name = ABILITIES[pick.id]?.name ?? "it";
      if (tacticNow(pick.id).clumps)
        return pick.placed?.length
          ? `Up to ${left} more area${left === 1 ? "" : "s"}. Enter or ${name} again to go with these; right-click takes the last back`
          : `Pick up to ${left} area${left === 1 ? "" : "s"}, one at a time`;
      if (tacticNow(pick.id).picks === "foes")
        return pick.placed?.length
          ? `Up to ${left} more ${left === 1 ? "enemy" : "enemies"}. Enter or ${name} again to go with these; right-click takes the last back`
          : `Pick up to ${left} ${left === 1 ? "enemy" : "enemies"}, one at a time`;
      return pick.placed?.length
        ? `${left} more hex${left === 1 ? "" : "es"}, each touching one laid. Enter or ${ABILITIES[pick.id]?.name ?? "it"} again to go with these; right-click takes the last back`
        : `Pick ${left} hex${left === 1 ? "" : "es"}, one at a time, each touching one laid`;
    }
    if (pick?.kind === "ability" && effectOf(tacticNow(pick.id), "push")?.aimed) return pick.first ? "Pick the way to throw them (click them again to pick another)" : "Pick an enemy";
    if (pick?.kind !== "ability" || !effectOf(tacticNow(pick.id), "blink")) return null;
    const first = pick.first ? state?.units.find((u) => u.id === pick.first)?.name : undefined;
    if (tacticNow(pick.id).shape === "self") return first ? `Taking ${first} (click yourself to go alone): pick where to go` : "Pick where to go alone, or an ally beside you to take along first";
    return first ? "Pick where to go after the blow, or yourself to stay" : "Pick an enemy beside you";
  })();

  // A marker over whoever's turn it is: gold for yours, pale for a crewmate's, red for the enemy's.
  useEffect(() => {
    const marks: { id: string; color: string }[] = [];
    if (enc && state) {
      if (spot) marks.push({ id: spot, color: state.units.find((u) => u.id === spot)?.side === "enemy" ? "#ff4d4d" : "#fff1c9" });
      else for (const id of enc.acting) if (!enc.done.includes(id)) marks.push({ id, color: mine.some((u) => u.id === id) ? "#ffd23f" : "#fff1c9" });
    }
    // Out of a fight, a group selected to walk together: a marker over each of them, gold over the one being played.
    if (!fighting && act && followers.length > 0) {
      marks.push({ id: act.id, color: "#ffd23f" });
      for (const u of followers) marks.push({ id: u.id, color: "#7dff9a" });
    }
    layer.current?.setTurnMarkers(marks);
  }, [enc, state, spot, mine, fighting, act?.id, followers.map((u) => u.id).join()]);

  // A big red arrow over the enemy running for the alarm bell, while the bell is still there to ring.
  const bellGoer = enc?.bell?.goer && state?.map.pois.some((p) => p.kind === "bell" && !p.cleared) && state.units.some((u) => u.id === enc.bell!.goer && !u.down) ? enc.bell.goer : null;
  useEffect(() => layer.current?.setBellGoer(bellGoer), [bellGoer]);

  // The line of a shot, a spell or a throw to where the pointer is: pale when it can be made, red when it cannot.
  useEffect(() => {
    const aimed = (() => {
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
      return { from, to, height: SpellFx.arcHeight(aimKind(pick.id) === "arrow" ? "arrow" : "bolt", distance) + (tactic.shape === "blast" ? 0.6 : 0), color: wrong ? "#ff6b6b" : "#fff1c9" };
    })();
    layer.current?.setArc(aimed);
    // Charting a course: a compass rose glowing over the hex the mark would go on.
    const charting = !!z && !!act && pick?.kind === "ability" && !!effectOf(tacticNow(pick.id), "chart") && !!hover;
    layer.current?.setCompass(charting ? { from: act!.pos, at: hover!, wrong: !!checkAbility(z!, act!, pick!.id, { at: hover! }) } : null);
  }, [z, act, pick, hover]);

  // Who the picked ability would land on, if clicked where the pointer is: outlined whole, so a blow that reaches
  // further than its hex shows (a Kraken's arm over the deck, struck from beside the friend it holds).
  useEffect(() => {
    const view = renderer.current;
    if (!view) return;
    const ability = pick?.kind === "ability" ? pick.id : null;
    const there = z && act && ability && hover ? unitOn(hover) : undefined;
    const tactic = ability ? tacticOf(ability) : undefined;
    const aimsAt = !!z && !!act && !!ability && !!there && !!tactic && tactic.shape !== "blast" && tactic.shape !== "self" && there.id !== act.id && !there.down;
    view.setAimGlow(aimsAt && !checkAbility(z, act, ability, { target: there.id }) ? there.id : null);
  }, [z, act, pick, hover]);
  useEffect(() => () => renderer.current?.setAimGlow(null), []);

  // ---------- acting ----------

  /** Whether the turn has this left to spend. Out of a fight everything is free. */
  const canPay = (cost: number) => !fighting || (myTurn && (budget?.ap ?? 0) >= cost);

  /**
   * Send a walk, and show at once as much of it as can be foreseen (zone/ahead.ts): the hero sets off at the
   * click, along the way the server will find. Nothing is shown ahead for a hero who still has a move to be
   * played out, or whose earlier walk was called off: where they really stand is not yet on screen.
   *
   * Out of a fight, a click while the hero is still walking (and nothing came of that walk) calls it off: they stop
   * on the hex they are stepping onto, and set off from there for the new one. The server says whether it stands.
   */
  const walkTo = (to: HexPos) => {
    if (!act || !state) return;
    // What the enemy did is still being shown: nothing is sent into the middle of it. (The server already waits on
    // you and would take it, and its answer would cut short everything not yet shown.)
    if (fighting && watching) return;
    const shown: Ahead[] = [];
    walkOne(act, to, shown);
    // The rest of the group, out of a fight: never where a band that has noticed nobody would see them (only the lead
    // may walk into sight). Each goes to the free hex nearest where the lead is going, or, if the lead's way goes into
    // sight, nearest the last hex of it before that: they follow right up to the edge. Their walks are sent `wary`, so
    // the server finds them a way round as well.
    const claimed: HexPos[] = [to];
    const s = asState(state);
    const leadWay = followers.length > 0 ? (pathIn(zoneReach(s, act, FREE_WALK, undefined, courseFor(s, act, null)), to) ?? []) : [];
    for (const f of followers) {
      const watched = watchedHexes(s, f);
      watched.delete(posKey(f.pos));
      let aim = to;
      let before = act.pos;
      for (const p of leadWay) {
        if (watched.has(posKey(p))) {
          aim = before;
          break;
        }
        before = p;
      }
      const theirs = zoneReach(s, f, FREE_WALK, watched, courseFor(s, f, null));
      const spot = [...theirs.values()]
        .filter((r) => r.stop && !claimed.some((c) => sameHex(c, r.pos)))
        .sort((a, b) => hexDistance(a.pos, aim) - hexDistance(b.pos, aim) || a.cost - b.cost)[0];
      if (!spot) continue;
      claimed.push(spot.pos);
      if (!sameHex(spot.pos, f.pos)) walkOne(f, spot.pos, shown, true);
    }
    if (shown.length > 0) setAhead([...aheadNow.current, ...shown]);
  };
  /** One hero's walk (walkTo), with what can be foreseen of it put in `shown`. `wary`: round where a band would see them (ZoneAction move). */
  const walkOne = (unit: Unit, to: HexPos, shown: Ahead[], wary = false) => {
    if (!state) return;
    const view = renderer.current;
    const unsure = owed.current.has(unit.id) || aheadNow.current.some((a) => a.kind === "walk" && a.off && a.unit === unit.id);
    const free = !state.encounter?.order.includes(unit.id) && strolling.current.has(unit.id);
    const left = !unsure && free && view ? view.walkLeft(unit.id) : [];
    const held = (pos: HexPos) => state.units.some((u) => u.id !== unit.id && !(u.down && u.side === "enemy") && covers(u, pos));
    const cut = left.length > 1 && !held(left[0]) ? left[0] : null;
    const from = cut ? { ...state, units: state.units.map((u) => (u.id === unit.id ? { ...u, pos: cut } : u)) } : state;
    const seen = unsure ? null : foreseeWalk(from, unit.id, to, wary);
    const n = zone.send({ type: "move", unit: unit.id, to, ...(cut ? { from: cut } : {}), ...(wary ? { wary } : {}) });
    strolling.current.add(unit.id);
    if (n === null) return;
    if (cut) view?.stopWalkAt(unit.id, cut);
    if (!seen) return;
    view?.walkUnit(unit.id, seen.path);
    shown.push({ n, kind: "walk", unit: unit.id, from: cut ?? unit.pos, path: seen.path, cost: seen.cost, at: performance.now(), ...(cut ? { cut: left.slice(1) } : {}) });
  };

  /**
   * Send something whose result is the server's to say, and show at once that it has been asked for: what it
   * costs comes off the bar, its slot is shown taken, the hero turns to what it is aimed at, and (`name`) its
   * name goes up over them. None of what comes of it is shown until the answer says. `sure` is false when the
   * client can already see it will be refused: then it is only sent, for the server to say why.
   */
  const declare = (action: ZoneSend, sure: boolean, shown: { cost: number; gain?: "disengage"; slot?: string; name?: string; toward?: HexPos | null }) => {
    // (Nor into the middle of an enemy's turn still being shown: see walkTo.)
    if (!act || (fighting && watching)) return;
    // Done something besides walking: the walk before it is no longer to be called off.
    strolling.current.delete(act.id);
    const n = zone.send(action);
    if (n === null || !sure || !canPay(shown.cost)) return;
    const view = renderer.current;
    if (shown.toward && !sameHex(shown.toward, act.pos)) {
      const spot = point(shown.toward);
      view?.ready(act.id, spot.x, spot.z);
    }
    if (shown.name) view?.floatOver(act.id, shown.name, "#fff1c9");
    setAhead([...aheadNow.current, { n, kind: "act", unit: act.id, cost: fighting ? shown.cost : null, gain: shown.gain, slot: shown.slot, named: !!shown.name }]);
  };
  /** Where something aimed at a unit, a crate or a hex is aimed. */
  const aimedAt = (aim: { target?: string; at?: HexPos; hexes?: HexPos[] }) => aim.at ?? aim.hexes?.[0] ?? state?.units.find((u) => u.id === aim.target)?.pos ?? state?.map.pois.find((p) => p.id === aim.target)?.pos ?? null;

  const use = (ability: string, aim: { target?: string; at?: HexPos; hexes?: HexPos[]; leans?: (Lean | null)[]; targets?: string[] } = {}) => {
    if (!act || !z) return;
    const sure = !checkAbility(z, act, ability, aim) && !(fighting && (act.cooldowns[ability] ?? 0) > 0);
    // Aimed at a hex: where in it, for a shape that turns with the pointer (what was lit up is what is sent).
    const lean = leanIn(aim.at);
    declare({ type: "use", unit: act.id, ability, ...aim, ...(lean ? { lean } : {}) }, sure, { cost: tacticNow(ability).cost, slot: `ab:${ability}`, name: ABILITIES[ability]?.name, toward: aimedAt(aim) });
    setPick(null);
  };
  const common = (what: CommonAction, aim: { target?: string; at?: HexPos } = {}) => {
    if (!act || !z) return;
    const sure = !checkCommon(z, act, what, aim, fighting ? (budget ?? null) : null);
    declare({ type: "common", unit: act.id, what, ...aim }, sure, { cost: commonCostFor(act, what, what === "jump" && isBlink(z, act, aim.at)), gain: what === "disengage" ? what : undefined, slot: `do:${what}`, name: COMMON_ACTIONS[what].name, toward: aimedAt(aim) });
    setPick(null);
  };
  /** The small things done to what is beside you (a chest, a door, a torch, mushrooms): the cost shows at once, and the hero turns to it. */
  const reachFor = (action: ZoneSend, cost: number, toward: HexPos | null) => declare(action, true, { cost, toward });
  const endTurn = () => {
    if (!act) return;
    const n = zone.send({ type: "end_turn", unit: act.id });
    if (n !== null) setAhead([...aheadNow.current, { n, kind: "end", unit: act.id }]);
  };
  // Dev switch "heroes take no turns": a turn of yours ends of itself, a moment after everything before it has been shown
  // (not on a timer of the server's, which would cut short the enemy turns still playing). Not in the sandbox.
  const idleTurn = !!z?.heroesIdle && !z.sandbox && myTurn;
  useEffect(() => {
    if (!idleTurn) return;
    const t = setTimeout(endTurn, IDLE_TURN_MS);
    return () => clearTimeout(t);
  }, [idleTurn, act?.id, enc?.turnNo]);
  /** Whether it has nothing to aim, and goes off as soon as it is chosen. A blink is aimed, at where to go; a creature
   *  called, at where it stands. */
  const atOnce = (ability: string) => {
    const tactic = tacticNow(ability);
    return (tactic.shape === "self" && !effectOf(tactic, "blink") && !effectOf(tactic, "callAlly")) || tactic.shape === "adjacent" || tactic.shape === "burst";
  };
  const choose = (ability: string) => {
    if (atOnce(ability)) return use(ability);
    // Chosen again with hexes laid: it goes off on those, fewer than it could take.
    if (pick?.kind === "ability" && pick.id === ability && pick.placed?.length) return use(ability, laidAim(pick));
    setPick((p) => (p?.kind === "ability" && p.id === ability ? null : { kind: "ability", id: ability }));
  };

  /** Look into something lootable from where your own hero stands (the server says no from too far off, or in a fight). */
  const search = (spot: LootSpot) => {
    if (!state) return;
    lootNext.current = null;
    // What is known to be in it already: a body's or a chest's once anyone has looked, the spoils' once you have.
    const known = lootIn(spot, selfId);
    if (known?.length === 0 && lootGroup(state, spot).every((s) => lootIn(s, selfId)?.length === 0)) return setNote(sharedLoot(spot) ? `There is nothing left ${spot.kind === "body" ? "on" : "in"} it.` : "You have taken all of your share.");
    if (known) setLooting(spot.id);
    zone.send({ type: "loot", unit: selfId, spot: spot.id });
  };

  click.current = (pos, clicked, chosen) => {
    // On a voyage a tap on the water is a harpoon's, not a walk's: unless something is being aimed or placed, or someone
    // is there (a squid come up beside her stands on the water, and a click on it is an attack).
    const someoneThere = !!z && unitsAt(z, pos).some((u) => !u.lost && !u.down);
    if (!clicked && !pick && !dev.tool && !someoneThere && voyage.click(pos)) return;
    // Any click is a new order: a walk up to the landing (or to something to search) that was under way no longer ends there.
    gateNext.current = null;
    lootNext.current = null;
    setWhichOne(null);
    if (!state || !act) return;
    // The combat sandbox: any enemy in the fight is the dev's to play too (zone/SandboxEnemy.tsx). A click on one picks
    // it; with one picked, a click aims the ability armed for it, or walks it to open ground, or (on a hero) goes back to them.
    if (state.sandbox && !pick && z && (!dev.tool || dev.tool.tool === "strike")) {
      const there = unitsAt(z, pos).filter((u) => !u.lost && !u.down && !state.dark?.includes(u.id));
      if (dev.tool?.tool === "strike" && foe) {
        const attack = unitStrike(z, foe, dev.tool.ability);
        if (!attack) return setZoneDev({ tool: null });
        const target = there.find((u) => u.side !== foe.side);
        dev.open?.send({ op: "strike", unit: foe.id, ability: attack.id, ...(strikeAim(attack) === "unit" ? (target ? { target: target.id } : {}) : { at: pos }), ...(dev.anywhere ? { anywhere: true } : {}) });
        return setZoneDev({ tool: null });
      }
      const enemyThere = there.find((u) => u.side === "enemy" && enc?.order.includes(u.id));
      if (enemyThere) return setZoneDev({ picked: enemyThere.id, tool: null });
      if (foe) {
        const heroThere = there.find((u) => u.side === "hero" && mine.some((m) => m.id === u.id));
        if (heroThere) {
          setZoneDev({ picked: null });
          return pickHero(heroThere.id);
        }
        zone.send({ type: "move", unit: foe.id, to: pos });
        return;
      }
    }
    const want = pick?.kind === "ability" ? aimsAt(tacticNow(pick.id)) : pick?.kind === "common" ? (pick.what === "help" ? "friend" : "foe") : "any";
    // Aiming at someone on a hex where more than one could be meant: ask which, rather than guess.
    if (!chosen && z && !dev.tool) {
      const tactic = pick?.kind === "ability" ? tacticNow(pick.id) : null;
      const atUnit = pick?.kind === "ability"
        ? effectOf(tactic, "blink") ? !!effectOf(tactic, "blink")!.carry || !pick.first : !effectOf(tactic, "callAlly") && (tactic!.shape === "single" || tactic!.shape === "chain" || tactic!.shape === "ally" || tactic!.shape === "unit" || (tactic!.shape === "placed" && tactic!.picks === "foes"))
        : pick?.kind === "common" && pick.what !== "jump";
      if (atUnit) {
        // (A blink that carries someone along takes an ally it could carry, or yourself to go alone; one that strikes takes an enemy.)
        const suits = (u: Unit) => (effectOf(tactic, "blink")?.carry ? u.id === act.id || carriable(u) : want === "either" ? u.id !== act.id && !u.down : want === "friend" ? u.side === act.side : u.side !== act.side && !u.down);
        const ids = unitsAt(z, pos).filter((u) => !u.lost && !state.dark?.includes(u.id) && suits(u)).map((u) => u.id);
        if (ids.length > 1) {
          // The menu hangs over their heads, so both of them stay in sight; by the pointer if they are not on screen.
          const above = renderer.current?.screenAboveUnits(ids);
          const stage = mount.current?.getBoundingClientRect();
          return setWhichOne({ pos, ids, ...(above && stage ? { x: stage.left + above.x, y: stage.top + above.y, over: true } : pointerAt.current) });
        }
      }
    }
    const there = unitFor(pos, want, clicked);
    if (dev.tool?.tool === "spawn") return dev.open?.send({ op: "spawn", kinds: dev.tool.kinds, at: pos, ...(dev.tool.tier !== undefined ? { tier: dev.tool.tier } : {}) });
    if (dev.tool?.tool === "paint") return dev.open?.send({ op: "paint", kind: dev.tool.surface, hexes: dev.tool.wide ? zoneBlast(state.map, pos, 1) : [pos] });
    if (dev.tool?.tool === "place") return dev.open?.send({ op: "place", unit: foe?.id ?? act.id, at: pos });
    if (!pick) {
      // A click on a torch burning on the ground right beside you takes it up; from further off, it is walked to.
      if (state.lights?.[posKey(pos)] && hexDistance(pos, act.pos) <= 1) return reachFor({ type: "pickup", unit: act.id, at: pos }, ITEM_AP.pickup, pos);
      // A click on a locked door works it from beside it (a key if there is one, else a shoulder), or walks up to it first.
      const door = state.map.pois.find((p) => p.kind === "gate" && !p.cleared && p.pos.q === pos.q && p.pos.r === pos.r);
      if (door) {
        if (hexDistance(door.pos, act.pos) <= 1) return reachFor({ type: "unlock", unit: act.id, poi: door.id }, ITEM_AP.unlock, door.pos);
        const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, door.pos) === 1).sort((a, b) => a.cost - b.cost)[0];
        if (beside) walkTo(beside.pos);
        return;
      }
      // A click on the landing, out of a fight, is the way back to the ship and town: from beside it, or a walk up to
      // it first and through it on getting there, with nothing more to click.
      if (tileAt(state.map, pos)?.prop === "landing" && !state.encounter?.order.includes(act.id)) {
        if (hexDistance(pos, act.pos) <= 1) return leave();
        const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, pos) === 1).sort((a, b) => a.cost - b.cost)[0];
        if (beside) {
          if (act.id === selfId) gateNext.current = pos;
          walkTo(beside.pos);
        }
        return;
      }
      // A click on a chest opens it from beside it, or walks up to it first.
      const chest = state.map.pois.find((p) => p.kind === "cache" && !p.cleared && p.pos.q === pos.q && p.pos.r === pos.r);
      if (chest) {
        if (hexDistance(chest.pos, act.pos) <= 1) return reachFor({ type: "open", unit: act.id, poi: chest.id }, ITEM_AP.open, chest.pos);
        const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, chest.pos) === 1).sort((a, b) => a.cost - b.cost)[0];
        if (beside) walkTo(beside.pos);
        return;
      }
      // A click on a crate breaks at it with your own blow, if anything of yours reaches it; else it walks you up to it.
      const box = crateOn(pos);
      if (box) {
        const blow = crateBlow(asState(state), act, box.id);
        if (blow) return use(blow, { target: box.id });
        const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, box.pos) === 1).sort((a, b) => a.cost - b.cost)[0];
        if (beside && beside.cost > 0) walkTo(beside.pos);
        return;
      }
      // A click on something to search (a fallen enemy, a chest standing open, the spoils) looks into it from
      // beside it, or walks up to it first and looks on getting there. In the middle of a fight there is no
      // searching at all: a click there is a click on the ground, and walks you onto it like any other.
      const spot = fighting ? undefined : lootOn(pos);
      if (spot && !(there && !there.down && there.side === "enemy")) {
        if (act.id !== selfId) return setNote("Only your own hero can search it.");
        if (hexDistance(spot.pos, act.pos) <= 1) return search(spot);
        const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, spot.pos) <= 1).sort((a, b) => a.cost - b.cost)[0];
        if (beside) {
          lootNext.current = spot.id;
          walkTo(beside.pos);
        }
        return;
      }
      // A click on an enemy means "go up to it": the nearest hex beside it that can be reached.
      if (there && there.side === "enemy" && !there.down) {
        const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, there.pos) === 1).sort((a, b) => a.cost - b.cost)[0];
        if (beside && beside.cost > 0) walkTo(beside.pos);
        return;
      }
      // A click on glowing mushrooms picks them from beside them (or among them), or walks up to them first.
      const patch = state.map.pois.find((p) => p.kind === "glowcap" && !p.cleared && p.pos.q === pos.q && p.pos.r === pos.r);
      if (patch) {
        if (hexDistance(patch.pos, act.pos) <= 1) return reachFor({ type: "forage", unit: act.id, poi: patch.id }, ITEM_AP.forage, patch.pos);
        const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, patch.pos) <= 1).sort((a, b) => a.cost - b.cost)[0];
        if (beside) walkTo(beside.pos);
        return;
      }
      return walkTo(pos);
    }
    if (pick.kind === "ability" && effectOf(tacticNow(pick.id), "push")?.aimed) {
      // Dashed Upon the Rocks: the enemy first, then the way to throw them (a click back on them puts them down again).
      if (!pick.first) {
        if (there && !checkAbility(asState(state), act, pick.id, { target: there.id })) setPick({ ...pick, first: there.id });
        return;
      }
      const first = state.units.find((u) => u.id === pick.first);
      if (!first || sameHex(pos, first.pos)) return setPick({ ...pick, first: undefined });
      return use(pick.id, { target: pick.first, at: pos });
    }
    if (pick.kind === "ability" && effectOf(tacticNow(pick.id), "blink")) {
      const self = tacticNow(pick.id).shape === "self";
      const onSelf = pos.q === act.pos.q && pos.r === act.pos.r;
      if (self) {
        // Smuggler's Route: who goes first (an ally beside you comes along; yourself, or that ally again, and you go alone), then where to.
        if (there && carriable(there) && effectOf(tacticNow(pick.id), "blink")!.carry) return setPick({ ...pick, first: pick.first === there.id ? undefined : there.id });
        if (onSelf) return setPick({ ...pick, first: undefined });
        return use(pick.id, { at: pos, ...(pick.first ? { target: pick.first } : {}) });
      }
      // Tactical Retreat: the enemy first, then where to go after the blow; yourself to stay put.
      if (!pick.first) {
        if (there && !checkAbility(asState(state), act, pick.id, { target: there.id })) setPick({ ...pick, first: there.id });
        return;
      }
      return use(pick.id, onSelf ? { target: pick.first } : { target: pick.first, at: pos });
    }
    if (pick.kind === "ability" && tacticNow(pick.id).shape === "placed") {
      // A hex laid is taken back with a click on it; any other is laid, if it may be, and the last one laid sets it off.
      // Foes picked one at a time: the foe clicked (asked which, where two share a hex), and a click on one picked takes it back.
      const placed = pick.placed ?? [];
      const leans = placed.map((_, i) => pick.leans?.[i] ?? null);
      const foes = tacticNow(pick.id).picks === "foes";
      const targets = foes ? placed.map((_, i) => pick.targets?.[i] ?? "") : undefined;
      const laidAt = foes ? (there ? targets!.indexOf(there.id) : -1) : placed.findIndex((p) => sameHex(p, pos));
      if (laidAt >= 0) return setPick({ ...pick, placed: placed.filter((_, i) => i !== laidAt), leans: leans.filter((_, i) => i !== laidAt), targets: targets?.filter((_, i) => i !== laidAt) });
      const moreTargets = targets && there ? [...targets, there.id] : undefined;
      const wrong = checkAbility(z ?? asState(state), act, pick.id, { hexes: [...placed, pos], ...(moreTargets ? { targets: moreTargets } : {}) });
      if (wrong) return setNote(wrong);
      const next = { ...pick, placed: [...placed, pos], leans: [...leans, leanIn(pos) ?? null], ...(moreTargets ? { targets: moreTargets } : {}) };
      if (next.placed.length >= (tacticNow(pick.id).places ?? 1)) return use(pick.id, laidAim(next));
      return setPick(next);
    }
    if (pick.kind === "ability") {
      const shape = tacticNow(pick.id).shape;
      if (effectOf(tacticNow(pick.id), "callAlly")) return use(pick.id, { at: pos });
      if (shape === "blast" || shape === "line" || shape === "arc" || shape === "cone") return use(pick.id, { at: pos });
      // An ally ability goes only on an ally clicked (yourself among them, on your own hex): open ground is no one,
      // and the pick stays up to be aimed again.
      if (shape === "ally") return there ? use(pick.id, { target: there.id }) : setNote(tacticNow(pick.id).others ? "Pick an ally." : "Pick an ally, or yourself.");
      if (shape === "unit") return there && there.id !== act.id ? use(pick.id, { target: there.id }) : setNote("Pick an ally or an enemy.");
      const box = crateOn(pos);
      if (there) use(pick.id, { target: there.id });
      else if (box && (shape === "single" || shape === "chain")) use(pick.id, { target: box.id });
      else if (shape === "single" || shape === "chain") setNote("Pick an enemy.");
    } else if (pick.kind === "item") {
      // Clicked on yourself, something drinkable is drunk and a torch is lit to hold; anywhere else it is thrown there.
      const onSelf = pos.q === act.pos.q && pos.r === act.pos.r;
      const def = THROWABLES[pick.item];
      if (def.drink && onSelf) declare({ type: "drink", unit: act.id, item: pick.item }, itemsHeld(act, pick.item) > 0, { cost: ITEM_AP.drink, slot: `it:${pick.item}`, name: def.name });
      else if (def.light && onSelf && !act.torch) declare({ type: "light", unit: act.id }, (act.items.torch ?? 0) > 0, { cost: ITEM_AP.light, slot: `it:${pick.item}` });
      else declare({ type: "throw", unit: act.id, item: pick.item, at: pos }, !checkThrow(asState(state), act, pick.item, pos), { cost: ITEM_AP.throw, slot: `it:${pick.item}`, name: def.name, toward: pos });
      setPick(null);
    } else if (pick.what === "jump") common("jump", { at: pos });
    else if (there) common(pick.what, { target: there.id });
    else setNote(want === "friend" ? "Pick an ally." : "Pick an enemy.");
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Escape shuts the which-one menu first, and only then lets go of the pick.
      if (e.key === "Escape" && whichOne) {
        e.stopPropagation();
        setWhichOne(null);
      } else if (e.key === "Escape" && pick) {
        e.stopPropagation();
        setPick(null);
      } else if (e.key === "Enter" && pick?.kind === "ability" && pick.placed?.length) {
        // Hexes laid one at a time: it goes off on those laid so far.
        e.stopPropagation();
        e.preventDefault();
        use(pick.id, laidAim(pick));
      }
    };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, [pick, whichOne]);
  // A pick does not outlive the turn it was made on, or the unit it was made for.
  useEffect(() => setPick(null), [act?.id, myTurn]);
  // Nor does the which-one menu outlive the pick it was asked for.
  useEffect(() => setWhichOne(null), [pick, act?.id, myTurn]);
  // A figure lit from the menu goes dark with it.
  useEffect(() => {
    if (!whichOne) renderer.current?.setUnitGlow(null);
  }, [whichOne]);
  // Walked up to something to search it: once there (and the walk answered), look into it. A fight breaking out calls it off.
  const ownAt = self?.pos;
  const ownFighting = !!state && !!enc?.order.includes(selfId);
  useEffect(() => {
    const id = lootNext.current;
    if (!id || !state || !ownAt) return;
    const spot = state.loot?.find((s) => s.id === id);
    if (!spot || ownFighting) return void (lootNext.current = null);
    if (ahead.length === 0 && hexDistance(ownAt, spot.pos) <= 1) search(spot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownAt?.q, ownAt?.r, ownFighting, ahead.length, state?.loot]);
  // The window shuts when its hero walks off, a fight starts, or what it was open on is gone.
  useEffect(() => {
    if (!looting || !state) return;
    const spot = state.loot?.find((s) => s.id === looting);
    // (Or once it has been emptied: there is nothing more to look at.)
    const group = spot ? lootGroup(state, spot) : [];
    if (!spot || !ownAt || ownFighting || !group.some((s) => hexDistance(ownAt, s.pos) <= 1) || group.every((s) => lootIn(s, selfId)?.length === 0)) setLooting(null);
  }, [looting, state, ownAt, ownFighting]);
  // With something open to search, the sea bag is open beside it: what is taken goes there.
  useEffect(() => {
    if (looting) setBag(true);
  }, [looting]);
  useEffect(() => {
    if (!zone.error) return;
    const t = setTimeout(zone.clearError, 3500);
    return () => clearTimeout(t);
  }, [zone.error, zone.clearError]);

  /** The crew let this map go (abandonHere): leaving it does not leave it to sail back out to. */
  const letGo = useRef(false);
  /** Back up to the Harbor: out of a cave, standing at its mouth. From a place on the atlas, back to the atlas. */
  const leave = () => {
    if (state?.options.tier) {
      // Off an atlas map by the longboat it was come ashore in: back aboard the ship, at her pier in the Harbor, which will take you out again.
      try {
        sessionStorage.setItem("gq.harborAt", `${HARBOR_SHIP.q},${HARBOR_SHIP.r}`);
        if (letGo.current || zoneCleared(asState(state))) sessionStorage.removeItem("gq.atlas.zone");
        else sessionStorage.setItem("gq.atlas.zone", code);
      } catch {
        // Storage is off: the middle of the square it is.
      }
    } else if (state?.options.biome === "caves") {
      try {
        sessionStorage.setItem("gq.harborAt", `${HARBOR_CAVE.q},${HARBOR_CAVE.r}`);
      } catch {
        // Storage is off: the usual spot it is.
      }
    }
    onLeave();
  };
  goHome.current = leave;
  /**
   * Abandon this map: asked first. Alone on it, that is done at once; with crewmates here, it is put to a vote of the crew
   * on the map (the room counts it: vote.ts), and carrying it takes everyone home (`onAbandoned`, above).
   */
  const abandonHere = async () => {
    // Who is here is asked afresh (the list kept is up to a few seconds old): it decides whether this is a vote or done at once.
    const here = await api.crewPlaces().then((r) => r.members, () => crew);
    const others = here.some((m) => m.zone?.code === code && m.id !== selfId && !mine.some((u) => u.id === m.id));
    if (await confirmAbandon(state?.options.name ?? `Map ${code}`, others)) zone.ballot("call");
  };
  // Walked up to the landing to leave by it: once beside it and standing still (and the walk answered), away,
  // with nothing more to click. A fight breaking out calls it off, and so does any other click (see `click`).
  const leaveNow = useRef(leave);
  leaveNow.current = leave;
  useEffect(() => {
    const gate = gateNext.current;
    if (!gate || !state || !ownAt) return;
    if (ownFighting) return void (gateNext.current = null);
    if (ahead.length > 0 || hexDistance(ownAt, gate) > 1) return;
    const you = selfId;
    const through = () => {
      if (gateNext.current !== gate) return clearInterval(tick);
      // Still on the way: the walk is being played, or is waiting its turn to be.
      if (owed.current.has(you) || renderer.current?.isWalking(you)) return;
      clearInterval(tick);
      gateNext.current = null;
      leaveNow.current();
    };
    // (Not looked at in the same moment the answer came: the walk it brought may not have been handed to the renderer yet.)
    const first = setTimeout(through, 0);
    const tick = setInterval(through, 60);
    return () => {
      clearTimeout(first);
      clearInterval(tick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownAt?.q, ownAt?.r, ownFighting, ahead.length]);
  // The landing lights up under the pointer (a glowing outline, and a hand for the pointer) whenever a click on it
  // would take the hero to it and through: out of a fight, with nothing picked to aim. Like the town's.
  const overGate = !!hover && !!state && !!act && !pick && !dev.tool && tileAt(state.map, hover)?.prop === "landing" && !state.encounter?.order.includes(act.id);
  // On a ship, a gun or the helm lights up under the pointer the same way: a click walks your hero to it.
  const overStation = !overGate && !!hover && !!state?.options.voyage && !!act && !pick && !dev.tool && !state.voyage?.outcome
    ? stationsOn(state.options.voyage).find((s) => s.pos.q === hover.q && s.pos.r === hover.r && !(act.pos.q === s.pos.q && act.pos.r === s.pos.r))
    : undefined;
  useEffect(() => {
    renderer.current?.setGlow(overGate ? hover : overStation ? { stand: overStation.id } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overGate, overStation?.id, hover?.q, hover?.r]);
  /**
   * Going somewhere from the middle of a fight (off the map, or to a crewmate): the hero flees it first, and
   * goes once the server has them out of it, or stays if it says no. Nobody leaves a hero behind in a fight.
   * It is meant for that moment only: if they are not out of it soon after (an enemy came close enough to draw
   * them straight back in), it is dropped, and does not go off whenever the fight happens to end.
   */
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  useEffect(() => {
    if (!leaving) return;
    if (!fighting) {
      setLeaving(null);
      leaving.go();
    } else if (zone.error) setLeaving(null);
  }, [leaving, fighting, zone.error]);
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setLeaving(null), LEAVING_WAIT_MS);
    return () => clearTimeout(t);
  }, [leaving]);

  if (!state || !act) {
    return (
      <div className="run zone-view">
        <div className="stage" ref={mount} />
        <div className="centre"><div className="panel">{zone.error ?? "Finding the way…"}{zone.error && <p><button onClick={onLeave}>Back to the Harbor</button></p>}</div></div>
      </div>
    );
  }

  // ---------- the bar ----------

  const costName = (cost: number) => `${cost} AP`;
  /** Why the AP are not there for something that costs `cost`, in words. */
  const short = (cost: number) => `That takes ${cost} AP, and you have ${budget?.ap ?? 0} left.`;
  // Getting away: on your turn, with the AP for it, and no enemy in the fight within FLEE_RANGE.
  const fleeCost = commonCost("flee");
  const fleeBlock = !fighting ? "That is for a fight." : !myTurn ? "Wait for your turn." : !canPay(fleeCost) ? short(fleeCost) : checkCommon(asState(state), act, "flee", {}, budget ?? null);
  // Disengage is once a fight.
  const disengaged = !!state.encounter?.disengaged?.includes(act.id);
  /** From the middle of a fight: flee it, then `go` once out of it. */
  const fleeThen = (go: () => void) => {
    zone.clearError();
    setLeaving({ go });
    common("flee");
  };
  const fleeAndLeave = () => fleeThen(leave);
  /** The slots something was just done from, and not yet answered: each is shown taken until it is. */
  const taken = new Set(ahead.flatMap((a) => (a.kind === "act" && a.slot ? [a.slot] : [])));
  /** Everything that could be on the bar, by key, as it stands right now. */
  const entries: Record<string, HudSlot> = {};
  for (const id of act.abilities) {
    const def = ABILITIES[id];
    const tactic = tacticNow(id);
    const wait = act.cooldowns[id] ?? 0;
    // Paid from the party's gold between them, which is what `me` has (server/purse.ts). The server has the last word.
    const price = goldPrice(act, id);
    const poor = price > (me.character?.gold ?? 0);
    const reachText = reachLabel(tactic);
    // As this hero would roll it now: the ability's range grown by their stats, and what the moment adds.
    const dice = def.damage ? `${rangeText(damageRoll(asState(state), act, def))} damage` : def.heal ? `heals ${rangeText(healShown(act, def))}` : "";
    entries[`ab:${id}`] = {
      id: `ab:${id}`,
      icon: { ...abilityIcon(id), flat: true },
      name: def.name,
      line: [costName(tactic.cost), price > 0 ? `${price} gold` : "", cooldownText(tactic.cooldown ?? 0), reachText, dice].filter(Boolean).join(" · "),
      more: [def.blurb, !fighting && onlyInFights(def) ? FIGHTS_ONLY : "", poor ? `You have ${me.character?.gold ?? 0} gold.` : ""].filter(Boolean).join(" "),
      // Where each of its numbers comes from, with what the hero wears named piece by piece.
      // A summon's, the creatures it calls too: their numbers and how they grow with yours.
      detail: () => (
        <>
          <BreakdownList lines={abilityBreakdown(act, id, { state: asState(state), sources: extraSources(me.inventory.map(toOwned).filter((i) => i.equipped), act.passives ?? []) })} />
          <SummonList summons={summonBreakdown(act, id)} />
        </>
      ),
      wait: wait || undefined,
      picked: (pick?.kind === "ability" && pick.id === id) || taken.has(`ab:${id}`),
      // One for fights alone (onlyInFights) is shown spent out of one, while no fight is on for it to reach a friend in.
      spent: !canPay(tactic.cost) || poor || (fighting && wait > 0) || (!fighting && onlyInFights(def) && !state.encounter),
      // Hold to confirm, in a fight: what goes off at once is held to use, as a hex is held to act on.
      hold: holdOn && fighting && atOnce(id),
      run: () => choose(id),
    };
  }
  for (const what of Object.keys(COMMON_ICON) as CommonAction[]) {
    const cost = commonCostFor(act, what);
    const needsFight = what === "disengage" || what === "flee";
    entries[`do:${what}`] = {
      id: `do:${what}`,
      icon: { ...COMMON_ICON[what], flat: true },
      name: COMMON_ACTIONS[what].name,
      line: costName(cost),
      more: what === "flee" && myTurn && fleeBlock ? `${COMMON_ACTIONS[what].blurb} ${fleeBlock}` : what === "disengage" && disengaged ? `${COMMON_ACTIONS[what].blurb} You have already disengaged this fight.` : COMMON_ACTIONS[what].blurb,
      picked: (pick?.kind === "common" && pick.what === what) || taken.has(`do:${what}`),
      spent: !canPay(cost) || (needsFight && !fighting) || (what === "flee" && !!fleeBlock) || (what === "disengage" && disengaged),
      hold: holdOn && fighting && needsFight,
      run: () => (needsFight ? common(what) : setPick((p) => (p?.kind === "common" && p.what === what ? null : { kind: "common", what }))),
    };
  }
  for (const item of Object.keys(ITEM_ICON) as Throwable[]) {
    const def = THROWABLES[item];
    // What Contraband smuggled in is used before the pack's own.
    const have = itemsHeld(act, item);
    // A torch lit in the hand can be thrown with none left in the pack.
    const held = !!def.light && (act.torch ?? 0) > 0;
    entries[`it:${item}`] = {
      id: `it:${item}`,
      icon: ITEM_ICON[item],
      name: held ? `${def.name} (lit, ${act.torch} rounds left)` : def.name,
      line: def.drink ? `Throw it (${ITEM_AP.throw} AP), or click yourself to drink it (${ITEM_AP.drink} AP)` : def.light ? (held ? `Throw the lit torch down where it should burn (${ITEM_AP.throw} AP)` : `Throw it lit (${ITEM_AP.throw} AP), or click yourself to light it to hold (${ITEM_AP.light} AP)`) : `Throw it (${ITEM_AP.throw} AP)`,
      more: def.blurb,
      count: have,
      picked: (pick?.kind === "item" && pick.item === item) || taken.has(`it:${item}`),
      // Thrown for more AP than a potion is drunk, or a torch lit, for: those can still be done with too few left to throw.
      spent: (have <= 0 && !held) || !(canPay(ITEM_AP.throw) || ((!!def.drink || (!!def.light && !held)) && canPay(ITEM_AP.drink))),
      run: () => setPick((p) => (p?.kind === "item" && p.item === item ? null : { kind: "item", item })),
    };
  }
  // Playing an enemy in the combat sandbox: its abilities are the bar, in its own order.
  const foeSlots = foe && z ? sandboxSlots(z, foe, dev) : null;
  const slots = foeSlots ? Array.from({ length: BAR_SLOTS }, (_, i) => foeSlots[i] ?? null) : Array.from({ length: BAR_SLOTS }, (_, i) => entries[bar[i] ?? ""] ?? null);

  // Whoever is being shown acting, while the enemy's turn plays out; otherwise whoever the server waits on.
  // (Those sharing the turn who have ended theirs are not waited on; with nobody left, the turn is passing on.)
  const still = enc ? enc.acting.filter((id) => !enc.done.includes(id)) : [];
  const waitingFor = enc && !myTurn ? (watching && spot ? (names.current.get(spot) ?? "someone") : still.length > 0 ? still.map((id) => names.current.get(id) ?? "someone").join(" and ") : "the next turn") : undefined;
  // A torch is lit into a hand, or put away from one, freely out of a fight; in one, for AP on your turn.
  const handFree = canPay(ITEM_AP.light);
  const handWhy = fighting && !myTurn ? "Wait for your turn." : !handFree ? short(ITEM_AP.light) : undefined;
  const stowTorch = act && act.torch && !act.down && canPay(ITEM_AP.stow) ? () => reachFor({ type: "stow", unit: act.id }, ITEM_AP.stow, null) : undefined;
  // A torch burning on the ground within reach, to pick up.
  const torchBeside = act && state.lights ? Object.keys(state.lights).map((k) => { const [q, r] = k.split(",").map(Number); return { q, r }; }).find((p) => hexDistance(p, act.pos) <= 1) : undefined;
  // A locked door within reach, and the keys on the party's ring.
  const doorBeside = act ? state.map.pois.find((p) => p.kind === "gate" && !p.cleared && hexDistance(p.pos, act.pos) <= 1) : undefined;
  const keys = state.keys ?? 0;
  const keysText = keys === 1 ? "1 key" : `${keys} keys`;
  // A cave's chests, and its way out.
  const caves = state.options.biome === "caves";
  const chestBeside = act ? state.map.pois.find((p) => p.kind === "cache" && !p.cleared && hexDistance(p.pos, act.pos) <= 1) : undefined;
  const chestName = (p: { loot?: string }, cap = false) => {
    const n = p.loot === "hoard" ? "the hoard" : p.loot === "vault" ? "the strongbox" : "the chest";
    return cap ? n.charAt(0).toUpperCase() + n.slice(1) : n;
  };
  const chestGuarded = (p: { guard?: string }) => !!p.guard && state.units.some((u) => u.group === p.guard && !u.down);
  // A crate beside you, and what of yours would break at it.
  const crateBeside = act ? state.map.pois.find((p) => p.kind === "crate" && !p.cleared && hexDistance(p.pos, act.pos) <= 1) : undefined;
  const crateHit = crateBeside ? crateBlow(asState(state), act, crateBeside.id) : null;
  // Glowing mushrooms within reach, to pick.
  const glowBeside = act ? state.map.pois.find((p) => p.kind === "glowcap" && !p.cleared && hexDistance(p.pos, act.pos) <= 1) : undefined;
  // The way out: the cave's mouth, or (should a cave ever come without one) where heroes arrive.
  const mouthAt = state.map.pois.find((p) => p.kind === "landing")?.pos ?? state.start;
  const atMouth = caves && !!act && hexDistance(mouthAt, act.pos) <= 1;
  const place: ReactNode = pick
    ? <>{pick.kind === "ability" ? ABILITIES[pick.id].name : pick.kind === "item" ? THROWABLES[pick.item].name : COMMON_ACTIONS[pick.what].name} <span className="muted">· {pick.kind === "item" && THROWABLES[pick.item].drink ? "click where to throw it, or yourself to drink it" : pick.kind === "item" && THROWABLES[pick.item].light && !act?.torch ? "click where to throw it, or yourself to light it to hold" : "click a target on the map"}, or Esc to put it back</span></>
    : dev.tool
      ? <>Dev tool <span className="muted">· {dev.tool.tool === "spawn" ? "click a hex to place the group" : dev.tool.tool === "place" ? `click a hex to put ${foe?.name ?? act?.name ?? "them"} there` : dev.tool.tool === "strike" ? `click to aim ${foe?.name ?? "its"}'s ${ENEMY_ABILITIES[dev.tool.ability]?.name ?? "ability"}, or Esc` : "click hexes to paint"}</span></>
      : (!enc || !fighting) && doorBeside
        ? <>A locked door <span className="muted">· {keys > 0 ? `${keysText} on the ring: one opens it` : "no key: it can be forced, but not quietly"}</span></>
      : (!enc || !fighting) && chestBeside
        ? <>{chestName(chestBeside, true)} <span className="muted">· {chestGuarded(chestBeside) ? "its guards still stand over it" : "right beside you"}</span></>
        : (!enc || !fighting) && atMouth
          ? <>The way out <span className="muted">· the cave mouth, back up to the Harbor</span></>
          : enc && !fighting && enc.fled?.includes(act.id)
            ? <>Got away <span className="muted">· the fight goes on; an enemy in it coming within {FLEE_RANGE} hexes brings you back</span></>
          : !enc || !fighting
        ? <>Exploring <span className="muted">· click a hex to walk{enc ? ". A fight is on nearby: walk in to join it" : ""}</span></>
        : myTurn
          ? <>{mine.length > 1 ? `${act.name}'s turn` : "Your turn"} <span className="muted">· round {enc.round}</span></>
          : <>Round {enc.round} <span className="muted">· waiting for {waitingFor}</span></>;

  // ---------- what is under the pointer ----------

  const under = unitOn(hover);
  // Whoever else is on the same hex (two of a side can share one; the two sides never do).
  const alsoHere = hover && z && under ? unitsAt(z, hover).filter((u) => !u.lost && u.id !== under.id) : [];
  // The "hold Alt" hint goes on the first card with effects only, not on each.
  const hintFor = under ? [under, ...alsoHere].find((u) => shownConditions(u).length > 0)?.id : undefined;
  // One creature's part of the hover card: name and numbers, its effects (each in full while Alt is held),
  // an enemy's moves and its passive. Used for the one under the pointer and for anyone sharing its hex.
  const unitCard = (u: NonNullable<typeof under>) => u.down && u.side === "enemy" ? (
    // A fallen enemy is out of it: nothing about it matters now but that it is down.
    <><strong>{u.name}</strong> <span className="muted">· down</span></>
  ) : (
    <>
      <strong>{u.name}</strong> <span className="muted">{u.side === "enemy" ? ` · Tier ${unitTier(u)}` : ""} · {u.hp}/{u.maxHp} HP{shieldOf(u) > 0 ? ` + ${shieldOf(u)} shield` : ""} · Defence {defenceOf(u, state)}{u.down ? " · down" : ""}</span>
      {shownConditions(u).length > 0 && (closer ? (
        // Held Alt: each effect on its own line, with what it does to them, in their numbers.
        <div className="zone-conds-full">
          {shownConditions(u).map((c) => (
            <div key={c.kind} className="zone-cond-full">
              <span className="zone-cond" style={{ color: CONDITION_INFO[c.kind].color }}>{condLabel(c)}</span>
              <span className="muted">{conditionText(c, (id) => names.current.get(id))}</span>
            </div>
          ))}
        </div>
      ) : (
        <div>
          {shownConditions(u).map((c) => <span key={c.kind} className="zone-cond" style={{ color: CONDITION_INFO[c.kind].color }} title={conditionText(c, (id) => names.current.get(id))}>{condLabel(c)}</span>)}
          {u.id === hintFor && <span className="zone-cond-hint muted">hold {altName} for more</span>}
        </div>
      ))}
      {u.side === "enemy" && <div className="muted">{u.abilities.map((id) => ENEMY_ABILITIES[id]?.name ?? id).join(", ")}</div>}
      {/* What it is weak to and how it mends (EnemyDef weakTo, regen), as the bestiary says it. */}
      {u.side === "enemy" && ENEMIES[u.kind.split("|")[0]] && enemyTraits(ENEMIES[u.kind.split("|")[0]], unitTier(u)).map((t) => (
        <div key={t.id} className="zone-tip-trait" title={t.text}>
          <strong>{t.name}</strong> <span className="muted">· {t.text}</span>
        </div>
      ))}
      {/* Its passive that bites back (EnemyDef retort), with what it hurts for at its level. */}
      {u.side === "enemy" && ENEMIES[u.kind]?.retort && (() => {
        const retort = ENEMIES[u.kind]!.retort!;
        return <div className="muted"><strong>{retort.name}</strong>: {retort.blurb} ({rangeText(retortDamage(retort, unitTier(u), modsOf(asState(state).options).edge))})</div>;
      })()}
      {/* Ground that does nothing to it (EnemyDef groundImmune). */}
      {u.side === "enemy" && ENEMIES[u.kind]?.groundImmune?.length ? (
        <div className="muted"><strong>Unharmed by</strong>: {ENEMIES[u.kind]!.groundImmune!.map((k) => SURFACE_INFO[k].name.toLowerCase()).join(", ")} on the ground</div>
      ) : null}
    </>
  );
  const ground = hover ? tileAt(state.map, hover) : undefined;
  // What a shove would do to whoever is under the pointer, while Shove is picked and they are in arm's length.
  const shoving = pick?.kind === "common" && pick.what === "shove" && under && under.side !== act.side && !under.down && (strikes(state.map, act.pos, under.pos) || inArmsReach(state.map, act.pos, under.pos, shoveOf(act).range));
  const shoveInto = shoving ? shiftInto(asState(state), under.pos, shoveDest(act.pos, under.pos), under) : null;
  const shoveBlocked = shoving && !shoveInto;
  // What stands on the hex, whether it is a pit, and what there is to search on it.
  const hoverProp = propOf(ground);
  const hoverPit = hover && ground ? pitAt(state.map, hover) : null;
  const hoverLoot = lootOn(hover);
  /** How far down the biggest drop beside a hex is, when it is one someone could be shoved over (two levels or more): 0 otherwise. */
  const edgeBelow = (pos: HexPos): number => {
    const here = tileAt(state.map, pos)?.elev ?? 0;
    const drops = [[1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1]].map(([q, r]) => tileAt(state.map, { q: pos.q + q, r: pos.r + r })).filter((t) => !!t && t.biome !== "water" && !propOf(t)?.blocks).map((t) => here - (t!.elev ?? 0));
    const most = Math.max(0, ...drops);
    return most >= 2 ? most : 0;
  };
  // What is open to be searched, why nothing can be taken from it just now (if so), and how much is left on the map for you.
  const lootSpot = looting ? state.loot?.find((s) => s.id === looting) : undefined;
  const lootBlocked = lootSpot && self ? checkLoot(asState(state), self, lootSpot) : null;
  // What is open: the body clicked and every other beside it (lootGroup), in the one window.
  const lootSpots = lootSpot ? lootGroup(state, lootSpot) : [];
  // What is in them: everyone's, if it is a body or a chest (and going as others take it); your own share of the spoils.
  // Each thing with the one it is in, and where in that one's list it is.
  const lootRows = lootSpots.flatMap((spot) => (lootIn(spot, selfId) ?? []).map((item, at) => ({ spot, item, at })));
  const lootItems = lootRows.map((r) => r.item);
  /** Take one thing, from whichever it is in, named by its own number: a click that lands after someone else's never takes whatever has moved into its place. */
  const takeOne = (index: number, uid = lootItems[index]?.uid) => {
    const row = lootRows[index];
    if (row) zone.send({ type: "take", unit: selfId, spot: row.spot.id, ...(uid !== undefined ? { uid } : { index: row.at }) });
  };
  const takeAll = () => {
    for (const spot of lootSpots) if ((lootIn(spot, selfId)?.length ?? 0) > 0) zone.send({ type: "take", unit: selfId, spot: spot.id });
  };
  // Several searched at once: each name, with how many of it ("Giant Spider x2 · Dire Wolf").
  const lootTitle = (() => {
    const count = new Map<string, number>();
    for (const s of lootSpots) count.set(s.name, (count.get(s.name) ?? 0) + 1);
    return [...count].map(([name, n]) => (n > 1 ? `${name} ×${n}` : name)).join(" · ");
  })();
  const leftToSearch = unlooted(state, selfId);
  // The crew who are online (on a map, this one or another, or in the Harbor) and not among your own here. Nobody offline.
  const crewOnline = crew.filter((m) => !mine.some((u) => u.id === m.id) && (m.zone || m.town));
  const spoilsSpot = state.loot?.find((s) => s.id === SPOILS_ID);
  const hoverTorch = hover ? state.lights?.[posKey(hover)] : undefined;
  const hoverDoor = hover ? state.map.pois.find((p) => p.kind === "gate" && p.pos.q === hover.q && p.pos.r === hover.r) : undefined;
  const hoverChest = hover ? state.map.pois.find((p) => p.kind === "cache" && p.pos.q === hover.q && p.pos.r === hover.r) : undefined;
  // A crate as the picture shows it, so its health drops as each blow is seen to land.
  const hoverCrate = hover ? (picture?.pois ?? state.map.pois).find((p) => p.kind === "crate" && p.pos.q === hover.q && p.pos.r === hover.r) : undefined;
  const hoverMouth = !!hover && caves && state.map.pois.some((p) => p.kind === "landing" && p.pos.q === hover.q && p.pos.r === hover.r);
  const hoverGlow = hover ? state.map.pois.find((p) => p.kind === "glowcap" && p.pos.q === hover.q && p.pos.r === hover.r) : undefined;
  const hoverBell = hover ? state.map.pois.find((p) => p.kind === "bell" && p.pos.q === hover.q && p.pos.r === hover.r) : undefined;
  const preview = under && z && pick?.kind === "ability" && under.side !== act.side ? previewAttack(z, act, pick.id, under) : null;
  const surface = hover ? state.surfaces[posKey(hover)] : undefined;
  const weather = hover ? (state.weather ?? []).filter((w) => w.hexes.some((p) => p.q === hover.q && p.r === hover.r)) : [];
  // Weather and a surface on the hovered hex, in one shape for the hover card (rounds left, unless it lasts).
  const hexEffects: { key: string; name: string; color: string; rounds?: number; blurb: string }[] = [
    ...weather.map((w, i) => ({ key: `w${i}`, name: WEATHER_INFO[w.kind].name, color: WEATHER_INFO[w.kind].color, rounds: weatherRule(w.kind).lasts ? undefined : w.rounds, blurb: WEATHER_INFO[w.kind].blurb })),
    // A surface's own line, and what whoever laid it grew it by (shown with it while Alt is held).
    ...(surface ? [{ key: "s", name: SURFACE_INFO[surface.kind].name, color: SURFACE_INFO[surface.kind].color, rounds: surface.lasting ? undefined : surface.rounds, blurb: [SURFACE_INFO[surface.kind].blurb, groundBonusText(surface)].filter(Boolean).join(" ") }] : []),
  ];

  // The shanties an ally is singing that the hero stands in and has not joined: each a call of its own over the turn bar.
  const joinCost = commonCost("join");
  const songCalls: SongCall[] = fighting && myTurn
    ? joinable(asState(state), act).map((s) => ({
        key: s.bard.id,
        bard: s.bard.name,
        song: CONDITION_INFO[s.song.kind].name,
        color: CONDITION_INFO[s.song.kind].color,
        cost: joinCost,
        ...(canPay(joinCost) ? {} : { blocked: `You have too few AP left for it (${budget?.ap ?? 0}).` }),
        // Its first line names the shanty, which the card says already.
        tip: joinTip(s.bard.name, s.song.kind, !!act.summon).split("\n").slice(1),
        onJoin: () => common("join", { target: s.bard.id }),
      }))
    : [];

  // What can be done right here, as buttons: over the rack out of a fight, over the turn bar in one.
  const quick = (
    <>
        {!fighting && !act.down && !phone && <EmoteWheel onEmote={zone.emote} />}
        {torchBeside && (!fighting || myTurn) && (
          <button className="small" disabled={!canPay(ITEM_AP.pickup)} title={fighting ? costName(ITEM_AP.pickup) : undefined} onClick={() => reachFor({ type: "pickup", unit: act.id, at: torchBeside }, ITEM_AP.pickup, torchBeside)}>
            {act.torch ? "Stow the torch" : "Pick up the torch"}
          </button>
        )}
        {doorBeside && (!fighting || myTurn) && (
          <button className="small primary" disabled={!canPay(ITEM_AP.unlock)} title={`${fighting ? `${costName(ITEM_AP.unlock)}. ` : ""}${keys > 0 ? "Uses a key off the ring" : `A roll of ${FORCE_DC} or better. Loud: the nearest band within earshot will come.`}`} onClick={() => reachFor({ type: "unlock", unit: act.id, poi: doorBeside.id }, ITEM_AP.unlock, doorBeside.pos)}>
            {keys > 0 ? "Unlock the door" : "Force the door"}
          </button>
        )}
        {chestBeside && (!fighting || myTurn) && (
          <button className="small primary" disabled={chestGuarded(chestBeside) || !canPay(ITEM_AP.open)} title={chestGuarded(chestBeside) ? "Its guards still stand over it" : fighting ? costName(ITEM_AP.open) : undefined} onClick={() => reachFor({ type: "open", unit: act.id, poi: chestBeside.id }, ITEM_AP.open, chestBeside.pos)}>
            Open {chestName(chestBeside)}
          </button>
        )}
        {glowBeside && (!fighting || myTurn) && (
          <button className="small" disabled={!canPay(ITEM_AP.forage)} title={fighting ? costName(ITEM_AP.forage) : "Mushrooms for the apothecary. Picked, they stop glowing."} onClick={() => reachFor({ type: "forage", unit: act.id, poi: glowBeside.id }, ITEM_AP.forage, glowBeside.pos)}>
            Pick the mushrooms
          </button>
        )}
        {/* At a cave's mouth, out of a fight, the way up is a button of its own (a map is left from the options menu,
            and fleeing a fight is on the hotbar). */}
        {atMouth && !fighting && !act.down && (
          <button className="small primary" title="Back up to the Harbor. The cave stays as you left it." onClick={leave}>Climb out</button>
        )}
        {crateBeside && (!fighting || myTurn) && (
          <button className="small" disabled={!crateHit || !canPay(tacticNow(crateHit).cost)} title={crateHit ? `${ABILITIES[crateHit].name}${fighting ? `, for ${costName(tacticNow(crateHit).cost)}` : ""}: every blow at a crate lands` : "Nothing you have reaches it"} onClick={() => crateHit && use(crateHit, { target: crateBeside.id })}>
            Break the crate
          </button>
        )}
    </>
  );

  return (
    <div
      className={`run zone-view ${picking ? "picking" : ""} ${fighting ? "in-fight" : ""} ${myTurn ? "my-turn" : ""}`}
      // A right-click off the map (on the hotbar, say) lets go of the pick. On the map the renderer says (onRightClick,
      // above), since only it knows whether the press turned the view, and this event comes before that is known.
      onContextMenu={(e) => {
        if (!pick) return;
        e.preventDefault();
        if (!mount.current?.contains(e.target as Node)) setPick(null);
      }}
      onPointerMove={(e) => placeCursor(e)}
      onPointerDownCapture={(e) => {
        placeCursor(e);
        pointerAt.current = { x: e.clientX, y: e.clientY };
        // A press anywhere but on the which-one menu lets it go (a click on the map then aims afresh).
        if (whichOne && !(e.target as Element).closest?.(".zone-which")) setWhichOne(null);
      }}
    >
      <div className="stage" ref={mount} />
      {voyage.hud}
      {/* The edge of the screen while a fight is on: red while you wait, gold when it is yours. */}
      <div className="zone-frame" aria-hidden />

      {/* More than one there to aim at on the hex clicked: which of them is meant. */}
      {whichOne && (
        <div
          className="zone-which panel"
          role="menu"
          aria-label="Which one?"
          style={whichOne.over
            // Centred over the heads, its foot just above the highest, and kept on screen.
            ? { left: Math.max(8, Math.min(whichOne.x - 95, innerWidth - 198)), top: Math.max(8, Math.min(whichOne.y - (34 + whichOne.ids.length * 30), innerHeight - 30 - whichOne.ids.length * 30)) }
            : { left: Math.min(whichOne.x + 8, innerWidth - 190), top: Math.min(whichOne.y + 8, innerHeight - 30 - whichOne.ids.length * 30) }}
          onPointerLeave={() => renderer.current?.setUnitGlow(null)}
        >
          <div className="zone-which-head">Which one?</div>
          {whichOne.ids.map((id) => {
            const u = state.units.find((x) => x.id === id);
            if (!u) return null;
            return (
              <button
                key={id}
                role="menuitem"
                className={`small zone-which-${u.side}`}
                onClick={() => click.current(whichOne.pos, id, true)}
                onPointerEnter={() => renderer.current?.setUnitGlow(id)}
                onFocus={() => renderer.current?.setUnitGlow(id)}
              >
                <span className="zone-which-name">{u.name}{u.id === act.id ? " (you)" : ""}</span>
                <span className="zone-which-hp">{u.down ? "down" : `${u.hp}/${u.maxHp}`}</span>
              </button>
            );
          })}
        </div>
      )}

      <TurnBanner show={bannerShow} />

      <div ref={cursor} className={`zone-cursor ${moveTip || aimHint ? "" : "off"} ${moveTip && (moveTip.none || moveTip.beyond || moveTip.taken) ? "bad" : ""}`} aria-hidden>
        {moveTip && (moveTip.none ? (
          <><strong>{moveTip.chained ? "Fettered" : "No way there"}</strong>{moveTip.why && <span className="zone-cursor-note">{moveTip.why}</span>}</>
        ) : (
          <>
            {/* Your own movement, and beside it (a course charted) the course's: what of each the way takes. */}
            <span className="zone-cursor-cost">
              {moveTip.ap !== null ? <><strong>{moveTip.ap} AP</strong> · {moveTip.cost} hex{moveTip.cost === 1 ? "" : "es"}</> : <><strong>{moveTip.cost}</strong> / {moveTip.left}</>}
              {moveTip.courseLeft > 0 && <span className="course" title="Charted course: movement for steps toward the red X"> · <strong>{moveTip.courseUsed}</strong> / {moveTip.courseLeft}</span>}
            </span>
            <span className="zone-cursor-note">{moveTip.beyond || moveTip.ap === null ? `${moveTip.cost - moveTip.left} too far` : moveTip.taken ? "someone is standing there" : `${moveTip.apLeft} AP left after`}</span>
            {moveTip.drawn > 0 && <span className="zone-cursor-warn">Draws {moveTip.drawn === 1 ? "an attack" : `${moveTip.drawn} attacks`} as you leave</span>}
            {moveTip.ground.map((k) => <span key={k} className="zone-cursor-warn" style={{ color: SURFACE_INFO[k].color }}>Through {SURFACE_INFO[k].name.toLowerCase()}</span>)}
          </>
        ))}
        {!moveTip && aimHint && <span className="zone-cursor-note">{aimHint}</span>}
      </div>

      {/* The order of turns along the top: one fighter to a turn, whoever's it is hung out below the rest. */}
      {enc && (
        <InitiativeStrip
          round={enc.round}
          units={enc.order.flatMap((id) => {
            const u = (picture?.units ?? state.units).find((x) => x.id === id);
            if (!u || u.lost) return [];
            const hidden = !!state.dark?.includes(id);
            return [{
              id, name: u.name, side: u.side, portrait: hidden ? "" : spriteDataUrl(u.kind, u.outfit, false, u.side === "hero" ? undefined : u.id), hp: seen(u).hp, maxHp: u.maxHp, shield: shieldOf(seen(u)), init: enc.init[id] ?? 0, ...(enc.tie?.[id] !== undefined && Number.isInteger(enc.tie[id]) ? { tie: enc.tie[id] } : {}),
              turn: spot ? id === spot : enc.acting.includes(id) && !enc.done.includes(id), spent: !spot && enc.acting.includes(id) && enc.done.includes(id), down: u.down, mine: mine.some((m) => m.id === id), ...(hidden ? { hidden } : {}),
            }];
          })}
          onPick={(id) => {
            const u = state.units.find((x) => x.id === id);
            if (!u) return;
            renderer.current?.lookAt(u.pos);
            // In the combat sandbox: their turn, now, and theirs to play.
            if (!state.sandbox || u.down) return;
            dev.open?.send({ op: "set_turn", unit: id });
            if (u.side === "enemy") return setZoneDev({ picked: id, tool: null });
            setZoneDev({ picked: null, tool: dev.tool?.tool === "strike" ? null : dev.tool });
            if (mine.some((m) => m.id === id)) pickHero(id);
          }}
        />
      )}

      {/* Everything that happens, and every roll: the whole fight, to read back through. */}
      {/* On a phone only while open: its button is in the camera's rail, with the emote wheel's. */}
      {(!phone || logOpen) && <CombatLog entries={log} open={logOpen} onToggle={toggleLog} onSay={zone.say} className={phone ? "sheet" : undefined} />}
      {phone && rail && createPortal(
        <>
          <button type="button" className="camera-log" title="Combat log" aria-label="Combat log" aria-pressed={logOpen} onClick={toggleLog}>
            <PixelIcon rows={SCROLL} size={20} />
          </button>
          {!act.down && <EmoteWheel onEmote={zone.emote} tab />}
        </>,
        rail.rail,
      )}
      {/* And the magnifier, pinned under the column's button: it shows and hides the panel on what was last tapped. */}
      {phone && rail && createPortal(
        <button type="button" className="camera-look" title="What is there" aria-label="Show what is under your finger" aria-pressed={looking} onClick={() => setLooking((on) => !on)}>
          <PixelIcon rows={MAGNIFIER} size={20} />
        </button>,
        rail.pinned,
      )}

      {lootSpot && me.character && (
        <LootPanel
          title={lootTitle}
          share={sharedLoot(lootSpot) ? "shared" : "own"}
          kind={lootSpot.kind}
          items={lootItems}
          sources={lootRows.map((r) => r.spot.id)}
          blocked={lootBlocked ?? undefined}
          onTake={(index) => takeOne(index)}
          onTakeAll={takeAll}
          onClose={() => setLooting(null)}
          viewer={{ classId: me.character.class_id, level: me.character.level }}
        />
      )}

      {clearedAsk && caves && !fighting && (
        // The last of them is down: point the way out (the mouth), or look round first.
        <div className="zone-ask">
          <div className="panel">
            <h3>The cave is clear</h3>
            <p>{unopened(state) > 0 ? `${unopened(state) === 1 ? "A chest is" : `${unopened(state)} chests are`} still unopened down here.` : "Everything down here has been found."} The way out is back at the cave mouth.</p>
            <p className="zone-ask-buttons">
              <button className="primary" onClick={() => { renderer.current?.lookAt(mouthAt); setClearedAsk(false); }}>Show the way out</button>
              <button onClick={() => setClearedAsk(false)}>Keep exploring</button>
            </p>
          </div>
        </div>
      )}

      {chartAsk && !fighting && (
        // Cleared: back to the atlas, where the routes beyond it are now open. A sea cave is left by its mouth.
        <div className="zone-ask">
          <div className="panel">
            <h3>{state.options.name ?? "This place"} is cleared</h3>
            <p>
              The routes beyond it are open on the atlas, and its spoils are heaped up for the taking.{" "}
              {leftToSearch > 0 ? `There ${leftToSearch === 1 ? "is one thing" : `are ${leftToSearch} things`} here you have not searched yet (each is ringed in gold): leave when you have what you came for.` : "You have searched everything here."}
              {caves && !atMouth ? " The way out is back at the cave mouth." : ""}
            </p>
            <p className="zone-ask-buttons">
              {spoilsSpot && (lootIn(spoilsSpot, selfId)?.length ?? 1) > 0 && <button className="primary" onClick={() => { renderer.current?.lookAt(spoilsSpot.pos); setChartAsk(false); }}>Show me the spoils</button>}
              {caves && !atMouth
                ? <button onClick={() => { renderer.current?.lookAt(mouthAt); setChartAsk(false); }}>Show the way out</button>
                : <button className={leftToSearch > 0 ? "" : "primary"} onClick={leave}>Back to the atlas</button>}
              <button onClick={() => setChartAsk(false)}>Stay a while</button>
            </p>
          </div>
        </div>
      )}

      {/* The roll that has just decided something, large, as it lands: the die, the sum and how it came out. */}
      <RollToast roll={roll} who={roll ? names.current.get(roll.id) : undefined} />

      {hover && ground && (!phone || looking) && (
        <div className="zone-tip panel">
          {/* A magnifying glass on its corner: this is what the pointer is over, looked at closely. */}
          <span className="zone-tip-glass" aria-hidden><PixelIcon rows={MAGNIFIER} size={13} /></span>
          {under ? (
            <>
              {unitCard(under)}
              {/* Everyone else on the hex gets the same card: stats, effects (in full on Alt), moves and passive. */}
              {alsoHere.map((u) => <div key={u.id} className="zone-tip-also">{unitCard(u)}</div>)}
              {/* Where a shove would send them: over an edge, into a pit, or only back a hex. */}
              {/* One that stands on more than one hex: nothing moves it. */}
              {span(under).length > 1 && (shoveInto || shoveBlocked) && <div className="muted">Too heavy to shove, pull or knock back.</div>}
              {shoveInto && span(under).length === 1 && <div style={{ color: shoveInto.how === "open" ? undefined : "#ffb070" }} className={shoveInto.how === "open" ? "muted" : ""}>{shoveInto.how === "pit" ? `Shoved from here they go ${shoveInto.pit === "lava" ? "into the lava" : shoveInto.pit === "water" ? "into deep water" : "off the edge of the land"}, and are lost, unless they catch the edge (they roll ${edgeDc(act)} or better).` : shoveInto.how === "drop" ? `Shoved from here they go over a drop of ${shoveInto.levels} levels (${shoveInto.levels - 1}d4 and Prone), unless they catch the edge (they roll ${edgeDc(act)} or better).` : (act.extras?.shove ?? 0) > 0 ? `Shoved from here they go back up to ${1 + act.extras!.shove!} hexes.` : "Shoved from here they go back a hex."}</div>}
              {shoveBlocked && span(under).length === 1 && <div className="muted">Shoved from here they have nowhere to go{heldAgainst(asState(state), shoveDest(act.pos, under.pos), under.side) ? " (one of yours is in the way)" : ""}: a knock, and Prone.</div>}
              {preview && (
                <div className="zone-chance">
                  <strong>{Math.round(preview.chance * 100)}% to hit</strong> <span className="muted">· d20 {preview.bonus >= 0 ? "+" : "−"} {Math.abs(preview.bonus)} against {preview.vs}</span>
                  {pick?.kind === "ability" && !!ABILITIES[pick.id]?.damage && <div className="muted">Short of that, a weak hit: {WEAK_SHARE * 100}% damage (nothing on a natural 1)</div>}
                  {preview.notes.map((n) => <div key={n} className="muted">{n}</div>)}
                </div>
              )}
            </>
          ) : hoverTorch ? (
            <>
              <strong>A burning torch</strong>{" "}
              <span className="muted">· {hoverTorch.rounds} round{hoverTorch.rounds === 1 ? "" : "s"} of light left{act && hexDistance(hover!, act.pos) <= 1 ? " · click to pick it up" : ""}</span>
            </>
          ) : hoverDoor ? (
            <>
              <strong>A locked door</strong>{" "}
              <span className="muted">· {hoverDoor.cleared ? "standing open" : keys > 0 ? `${keysText} on the ring` : "no key: force it (loud)"}{!hoverDoor.cleared && act && hexDistance(hoverDoor.pos, act.pos) <= 1 ? " · click to open it" : ""}</span>
            </>
          ) : hoverCrate ? (
            <>
              <strong>{hoverCrate.cleared ? "A broken crate" : "Crate"}</strong>{" "}
              <span className="muted">
                {hoverCrate.cleared
                  ? "· splinters, nothing left in it"
                  : `· ${crateHp(hoverCrate)}/${hoverCrate.maxHp ?? CRATE_HP} HP · ${pick?.kind === "ability" ? "every blow at it lands" : crateBlow(asState(state), act, hoverCrate.id) ? "click to break it open" : "click to walk up to it"}`}
              </span>
              {!hoverCrate.cleared && <div className="muted">Old boards: wood inside, and maybe a few coins, a potion or a torch.</div>}
            </>
          ) : hoverGlow ? (
            <>
              <strong>{hoverGlow.cleared ? "Picked mushrooms" : "Glowing mushrooms"}</strong>{" "}
              <span className="muted">· {hoverGlow.cleared ? "only the stalks are left" : `pick them for mushrooms · ${hexDistance(hoverGlow.pos, act.pos) <= 1 ? "click to pick them" : "click to walk up to them"}`}</span>
              {!hoverGlow.cleared && <div className="muted">They light the rock round them until they are picked.</div>}
            </>
          ) : hoverChest ? (
            <>
              <strong>{chestName(hoverChest, true)}</strong>{" "}
              <span className="muted">· {hoverChest.cleared ? "emptied" : chestGuarded(hoverChest) ? "guarded: its band still stands" : hexDistance(hoverChest.pos, act.pos) <= 1 ? "click to open it" : "click to walk up to it"}</span>
            </>
          ) : hoverBell ? (
            <>
              <strong>Alarm bell</strong>{" "}
              <span className="muted">· {hoverBell.cleared ? "rung: it rings no more" : `an enemy beside it can ring it, for ${BELL_AP} AP`}</span>
              {!hoverBell.cleared && <div className="muted">Rung, it calls every band in the place that hasn't noticed you into the fight.</div>}
            </>
          ) : hoverMouth ? (
            <>
              <strong>The cave mouth</strong> <span className="muted">· the way out, back up to the Harbor</span>
            </>
          ) : (
            <>
              <strong>{hoverProp ? hoverProp.name : hoverPit === "lava" ? "Lava" : ground.biome === "plains" ? "Open ground" : ground.biome === "forest" ? "Trees" : ground.biome === "undergrowth" ? "Thick undergrowth" : ground.biome === "cave" ? "Cave floor" : ground.biome === "rock" ? "Rock" : ground.biome === "water" ? "Deep water" : ground.biome === "paved" ? "Paved stone" : ground.biome === "dock" ? "Planking" : ground.biome === "sand" ? "Sand" : "Ground"}</strong>
              <span className="muted">
                {(ground.elev ?? 0) > 0 ? ` · ${ground.elev} up` : ""}
                {hoverProp ? `${hoverProp.blocks ? " · bars the way" : ""}${hoverProp.hides ? " · blocks the view" : ""}` : ground.biome === "undergrowth" ? " · 2 to cross" : ground.biome === "rock" ? " · blocks the way and the view" : ""}
                {hoverPit ? " · nobody walks in: whoever is knocked in is lost, unless they catch the edge" : ""}
              </span>
              {hoverProp && <div className="muted">{hoverProp.blurb}</div>}
              {overGate && <div style={{ color: "#ffd23f" }}>{hexDistance(hover, act.pos) <= 1 ? "Click to step through" : "Click to walk up to it and step through"}</div>}
              {ground.ladder ? <div className="muted">A ladder stands here: the way up the cliff beside it (a step more for each level climbed).</div> : null}
              {hoverLoot && <div style={{ color: "#ffd23f" }}>{hoverLoot.name} <span className="muted">· {(lootIn(hoverLoot, selfId)?.length ?? 1) > 0 ? (fighting ? "to be searched once the fight is over" : hexDistance(hoverLoot.pos, act.pos) <= 1 ? "click to search" : "click to walk up and search") : sharedLoot(hoverLoot) ? "nothing left in it" : "you have emptied it"}</span></div>}
              {hover && act && !under && edgeBelow(hover) > 0 && <div className="muted">An edge: {edgeBelow(hover)} levels down on one side. Whoever is shoved off it falls.</div>}
            </>
          )}
          {/* What lies on the hex itself (weather, a surface), under its own divider: shown like a creature's effects,
              names and rounds left, and what each does only while Alt is held. */}
          {hexEffects.length > 0 && (
            <div className="zone-tip-also">
              {closer ? (
                <div className="zone-conds-full">
                  {hexEffects.map((e) => (
                    <div key={e.key} className="zone-cond-full">
                      <span className="zone-cond" style={{ color: e.color }}>{e.name}{e.rounds !== undefined && <> <span className="zone-cond-time">⌛{e.rounds}</span></>}</span>
                      <span className="muted">{e.blurb}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div>
                  {hexEffects.map((e) => <span key={e.key} className="zone-cond" style={{ color: e.color }} title={e.blurb}>{e.name}{e.rounds !== undefined && <> <span className="zone-cond-time">⌛{e.rounds}</span></>}</span>)}
                  {hintFor === undefined && <span className="zone-cond-hint muted">hold {altName} for more</span>}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {zone.vote && selfId && <AbandonVote vote={zone.vote} you={state?.you ?? selfId} place={state?.options.name ?? `Map ${code}`} ballot={zone.ballot} />}
      {zone.error && <div className="toast">{zone.error}</div>}
      {note && !zone.error && <div className="toast note">{note}</div>}

      {/* Your party (and any stand-in or creature of yours) first, with their health: click one to play them. Then whoever
          of the crew is online, here or elsewhere. The party is changed in town. */}
      <div className="zone-crew roster-panel crew-cards party-roster">
        <CrewRoster
          you={selfId}
          heading={<>{mine.length > 1 ? "Your party" : "You"}{crewOnline.length > 0 ? <> · {crewOnline.filter((m) => m.zone?.code === code).length} of the crew here</> : null}</>}
          members={[
            ...mine.map((u): RosterMember => ({ id: u.id, name: u.name, classId: u.kind, level: u.level, here: true, outfit: u.outfit, hp: { now: seen(u).hp, max: u.maxHp, shield: shieldOf(seen(u)) || undefined } })),
            ...crewOnline.map((m): RosterMember => ({ id: m.id, name: m.name, classId: m.classId, level: m.level, here: m.zone?.code === code, outfit: state.units.find((u) => u.id === m.id)?.outfit, tags: m.zone?.fighting ? ["in a fight"] : m.zone && m.zone.code !== code ? ["on another map"] : m.town ? ["in the Harbor"] : undefined })),
          ]}
          foldId="zone"
          avatarsOnPhone
          party={{
            ids: mine.map((u) => u.id),
            acting: act.id,
            onPick: pickHero,
            selected: followers.map((u) => u.id),
            blocked: (id) => {
              const u = mine.find((x) => x.id === id);
              return !u ? undefined : u.down ? `${u.name} is down.` : enc?.order.includes(u.id) && !ready(u) ? `It is not ${u.name}'s turn.` : undefined;
            },
          }}
          menu={(m) => {
            if (mine.some((u) => u.id === m.id)) return [];
            const where = crew.find((x) => x.id === m.id)?.zone;
            return [
              { label: "Trade", run: () => setTradeWith(m.id) },
              {
                label: where ? "Teleport to them" : "Go to the Harbor",
                blocked: where?.fighting && where.code !== code ? "In a fight" : where?.code === code ? "Already on this map" : !where && caves && !atMouth ? "Walk back to the cave mouth to leave" : fighting && fleeBlock ? `You are in a fight. ${fleeBlock}` : undefined,
                // From the middle of a fight of your own, you flee it first.
                run: () => (fighting ? fleeThen(() => teleportTo(m.id)) : teleportTo(m.id)),
              },
            ];
          }}
        />
      </div>
      {book && me.character && <Logbook key={me.player.id} me={me} onIsland slotsLocked={!dev.slotsOnMap} refresh={() => refresh().then(() => zone.resheet(dev.slotsOnMap))} onClose={() => setBook(false)} />}
      {me.character && <Trading me={me} partners={crew.filter((m) => m.id !== selfId)} withId={tradeWith} onWith={setTradeWith} refresh={refresh} nudge={zone.trades} />}
      {bag && !tradeWith && me.character && (
        <InventoryScreen
          // Whose bag it is: another of the party selected opens theirs in its place.
          key={me.player.id}
          // A lit torch is shown in the off hand's slot, and put away from there. Your own hero's only: the bag is theirs.
          torch={act.id === selfId && act.torch ? { rounds: act.torch, stow: stowTorch, why: handWhy } : undefined}
          me={me}
          onIsland
          // Gear changed here is gear changed on the map: the server reads the hero again (and leaves them be in a fight).
          refresh={() => refresh().then(() => zone.resheet())}
          onClose={() => setBag(false)}
          onLogbook={() => { setBag(false); setBook(true); }}
          gearLocked={enc?.order.includes(selfId) ? "A fight is on: what you are wearing stays as it is until it is over." : undefined}
          // Something dragged out of what is being searched and dropped on the bag is taken.
          onLootDrop={lootSpot && !lootBlocked ? (index, uid) => takeOne(index, uid) : undefined}
          usable={{
            use: (item) => {
              setBag(false);
              setPick({ kind: "item", item });
            },
            // The bag is your own hero's: a stand-in you are playing carries its own.
            blocked: (item) =>
              act.id !== selfId ? `This is ${self?.name ?? "your hero"}'s pack. Play them to use what is in it.`
              : itemsHeld(act, item) <= 0 ? "You have none left."
              : !entries[`it:${item}`]?.spent ? undefined
              : fighting && !myTurn ? "It is not your turn."
              : `You have too few AP left for it this turn (${budget?.ap ?? 0}).`,
          }}
        />
      )}

      {foe && tierOf === foe.id && <SandboxTier key={foe.id} foe={foe} onClose={() => setTierOf(null)} />}

      {barMenu !== null && (
        <div className="zone-barmenu panel" role="dialog" aria-label="Choose what goes in this slot">
          <div className="zone-barmenu-head">
            <strong>Slot {barMenu < 9 ? barMenu + 1 : `Shift ${barMenu - 8}`}</strong>
            <span className="muted">Pick what goes here. Drag slots on the bar to swap them.</span>
            <button className="link" onClick={() => setBarMenu(null)}>Close</button>
          </div>
          <div className="zone-barmenu-list">
            {barChoices(act.abilities).map((key) => {
              const entry = entries[key];
              if (!entry) return null;
              return (
                <button key={key} className={`zone-barmenu-item ${bar[barMenu] === key ? "selected" : ""}`} title={entry.more} onClick={() => { arrange(assignSlot(bar, barMenu, key)); setBarMenu(null); }}>
                  <Icon name={entry.icon.name} color={entry.icon.color} size={27} flat={entry.icon.flat} />
                  <span>{entry.name}{entry.count !== undefined ? ` × ${entry.count}` : ""}</span>
                </button>
              );
            })}
            <button className="zone-barmenu-item" onClick={() => { arrange(assignSlot(bar, barMenu, "")); setBarMenu(null); }}><span>Leave it empty</span></button>
          </div>
        </div>
      )}

      {/* In a fight: the turn's Action Points and movement, whose turn it is, and the way to end it, over the bar. */}
      {enc && fighting && (
        <TimedTurnBar
          myTurn={myTurn}
          actor={act.name}
          waitingFor={waitingFor}
          round={enc.round}
          ap={shownBudget?.ap ?? 0}
          apMax={AP_MAX}
          apTurn={act.summon ? SUMMON_AP_TURN : AP_TURN}
          apCost={!myTurn ? null : pick ? (pick.kind === "ability" ? tacticNow(pick.id).cost : pick.kind === "item" ? ITEM_AP.throw : commonCostFor(act, pick.what, pick.what === "jump" && !!hover && isBlink(asState(state), act, hover))) : moveTip && !moveTip.none ? moveTip.ap : null}
          move={shownBudget?.move ?? 0}
          stride={shownBudget?.stride ?? 0}
          moveCost={myTurn && moveTip && !moveTip.none ? moveTip.cost : null}
          course={shownBudget?.course !== undefined && courseMarks(asState(state), act).length > 0 ? { now: shownBudget.course, max: Math.max(shownBudget.course, CHART.speed) } : undefined}
          deadline={enc.deadline}
          onEnd={myTurn ? endTurn : undefined}
          extra={<>{pick || dev.tool ? <span className="hud-place">{place}</span> : null}{quick}</>}
          songs={songCalls}
        />
      )}

      <HudBar
        me={me}
        place={enc && fighting ? undefined : place}
        hp={foe ? { now: seen(foe).hp, max: foe.maxHp, shield: shieldOf(seen(foe)) } : { now: seen(act).hp, max: act.maxHp, shield: shieldOf(seen(act)) }}
        // The keys the party has found, on its one ring.
        chips={keys > 0 ? <span className="hud-chip" title="Keys to locked doors: any key opens any door">{keysText}</span> : undefined}
        slots={slots}
        // The combat sandbox's enemy being played: who it is, in the bottom row (its abilities are the top).
        slotsBelow={foe ? <SandboxEnemy foe={foe} /> : undefined}
        plaque={foe ? { tag: "T", n: unitTier(foe), name: `${foe.name}, tier ${unitTier(foe)}`, line: "Click to change its tier", onClick: () => setTierOf((open) => (open === foe.id ? null : foe.id)) } : undefined}
        onSlotMove={foe ? undefined : (from, to) => arrange(moveSlot(bar, from, to))}
        onSlotMenu={foe ? undefined : (index) => setBarMenu((open) => (open === index ? null : index))}
        // The off hand takes a lit torch: put one there to light it.
        torch={{
          rounds: act.torch ?? null,
          carried: act.items.torch ?? 0,
          light: !act.torch && (act.items.torch ?? 0) > 0 && !act.down && handFree ? () => reachFor({ type: "light", unit: act.id }, ITEM_AP.light, null) : undefined,
          stow: stowTorch,
          why: handWhy,
        }}
        // While the trade table is open it has the bag beside it already.
        onBag={() => !tradeWith && setBag((open) => !open)}
        onBook={() => !tradeWith && setBook((open) => !open)}
        // In a fight the emote wheel hangs off the side of the hotbar (out of one it is with the quick buttons).
        emote={fighting && !act.down && !phone ? <EmoteWheel onEmote={zone.emote} tab /> : undefined}
        menu={<OptionsMenu mainMenuBlocked={fighting ? "You're in a fight: win it or flee first." : caves && !atMouth ? "Walk back to the cave mouth first." : undefined} title={state.options.name ?? `Map ${code}`} subtitle={<>{state.options.biome} · {state.options.size}{state.options.tier ? ` · ${state.options.tier} ${state.options.tier === 1 ? "ring" : "rings"} out` : ""}</>} actions={[caves
          ? {
              label: "Climb out",
              icon: LEAVE,
              hint: !atMouth ? "The way out is the cave mouth: walk back to it to leave." : !fighting ? "Back up to the Harbor. The cave stays as you left it." : fleeBlock ? `In a fight: you can leave once you could flee it. ${fleeBlock}` : "Flee the fight and climb back up to the Harbor.",
              disabled: !atMouth || (fighting && !!fleeBlock),
              run: fighting ? fleeAndLeave : leave,
            }
          : {
              label: "Leave the map",
              icon: LEAVE,
              hint: !fighting ? "Back to the Harbor. The map stays as you left it." : fleeBlock ? `In a fight: you can leave once you could flee it. ${fleeBlock}` : "Flee the fight and go back to the Harbor.",
              disabled: fighting && !!fleeBlock,
              run: fighting ? fleeAndLeave : leave,
            },
        // A map the crew's own, not one from the dev toolbox: let go of it, to start the place afresh another time.
        ...(state.options.tier || state.options.voyage || caves
          ? [{
              label: crew.some((m) => m.zone?.code === code && m.id !== selfId && !mine.some((u) => u.id === m.id)) ? "Vote to abandon" : caves ? "Abandon the cave" : "Abandon this map",
              icon: LEAVE,
              tone: "danger" as const,
              hint: fighting || state.encounter ? "You can't let it go in a fight: see it through, or flee it first." : caves && !atMouth ? "Walk back to the cave mouth first." : "Give this map up and go back to the Harbor. With crewmates here, the crew votes on it. The place stays on the atlas, but is started afresh next time.",
              disabled: fighting || !!state.encounter || !!zone.vote || (caves && !atMouth),
              run: () => void abandonHere(),
            }]
          : [])]} />}
      >
        {enc && fighting ? null : quick}
      </HudBar>
    </div>
  );
}
