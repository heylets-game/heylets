// What the handlers of one update's events are given: the clock, the picture being moved on, and what of the view
// they draw, sound and write through. playOut (zone/playOut.tsx) makes one for each update and walks the events;
// each event's own showing is a handler in zone/play/<area>.ts, gathered by zone/play/table.ts.

import { hexDistance, type HexPos } from "@heylets/core";
import { type Roll, type RollMod, type Shown, type ZoneEvent, type ZoneView } from "@heylets/world";
import type { Dispatch, MutableRefObject, RefObject, SetStateAction } from "react";
import * as THREE from "three";
import type { sounds } from "../../audio/gameSounds";
import type { Outcome } from "../../audio/names";
import { HandOver } from "../../render/fx/handOver";
import type { ConditionLooks } from "../../render/fx/lookFx";
import type { MovePlayer, MoveRun } from "../../render/fx/movePlayer";
import type { MoveDef } from "../../render/moves/types";
import { WAVE_PACE, type SpellFx } from "../../render/SpellFx";
import type { TacticsLayer } from "../../render/TacticsLayer";
import type { WorldRenderer } from "../../render/WorldRenderer";
import type { LogEntry } from "../CombatLog";
import type { Asides, Playback } from "../playback";
import { ARRIVE_MAX_MS, raisedBy, shotFloor, type Queued, type Wave } from "../playHelpers";
import type { TurnBannerShow } from "../TurnBanner";
import type { VoyageHooks } from "../Voyage";

// The playback asks no more of each of these than is listed here, so that a test can stand in for them.

/** The renderer, as far as playing a fight out goes. */
export type PlayView = Pick<
  WorldRenderer,
  | "canvas" | "shotsDone" | "frameShot" | "whenThere" | "watch" | "lookAt" | "floatOver" | "floatAt" | "pickups" | "whereIs" | "unitHead" | "unitFeet" | "unitAnchors"
  | "stopWalkAt" | "walkUnit" | "lungeFrom" | "dashUnit" | "leapUnit" | "diveUnit" | "blinkUnit" | "hideUnit" | "afterimages" | "knock" | "haul" | "fling" | "floor" | "sink" | "fell" | "hop"
  | "cast" | "burst" | "blow" | "landed" | "strikeAt" | "canPerform" | "bless" | "brace" | "roar" | "bodyGlow" | "glint" | "openChest" | "poiSpot" | "shakePoi"
>;
export type PlaySpells = Pick<
  SpellFx,
  | "aura" | "barbs" | "beacon" | "beam" | "blade" | "blare" | "blast" | "brand" | "breaker" | "burst" | "chart" | "chime" | "chorus" | "coins" | "cross" | "drench" | "drown" | "erupt"
  | "exclaim" | "fizz" | "flash" | "focus" | "gather" | "gust" | "harpoon" | "hook" | "jig" | "launch" | "motes" | "nova" | "omen" | "pike" | "puff" | "ricochet" | "ring" | "serenade"
  | "shout" | "sigil" | "sink" | "siphon" | "slam" | "smuggle" | "snuff" | "song" | "sound" | "spark" | "sparks" | "spill" | "splash" | "splat" | "splinters" | "spot" | "star"
  | "starfire" | "strike" | "sweep" | "thunder" | "ward" | "wave" | "way" | "whip" | "whirl"
>;
export type PlayLayer = Pick<TacticsLayer, "stand">;
export type PlayMovers = Pick<MovePlayer, "deliver" | "prepare" | "endLasting">;
export type PlayLooks = Pick<ConditionLooks, "deliver" | "clear">;
export type PlaySounds = Pick<typeof sounds, "zone" | "sea" | "surface" | "effect" | "tick" | "heal" | "down" | "flee" | "stinger" | "rolled">;

/** A log line without its id (the log numbers its own). */
export type LogLine = LogEntry extends infer E ? (E extends { id: number } ? Omit<E, "id"> : never) : never;

/**
 * What playing out an update reaches for in the view: the renderer and its effect players, the clocks and queues of
 * playback (kept in refs, as an update can arrive while another plays), and the few things it sets in the view's state.
 * The view builds one each render; nothing here is owned by playOut.
 */
export interface PlayCtx {
  renderer: RefObject<PlayView>;
  layer: RefObject<PlayLayer>;
  spells: RefObject<PlaySpells>;
  movers: RefObject<PlayMovers>;
  looks: RefObject<PlayLooks>;
  voyageNow: RefObject<Pick<VoyageHooks, "onEvents">>;
  /** The picture on screen now, for what is drawn from where it is. */
  shownNow: MutableRefObject<Shown | null>;
  names: MutableRefObject<Map<string, string>>;
  /** What goes on beside the playback, and the clock both run on (zone/playback.ts). */
  asides: MutableRefObject<Asides>;
  playing: MutableRefObject<Playback | null>;
  /** The moves still waiting to give way to what they leave on the ground (render/fx/handOver.ts). */
  handOvers: MutableRefObject<Set<HandOver>>;
  settled: MutableRefObject<Shown | null>;
  replaying: MutableRefObject<false | readonly ZoneEvent[]>;
  backlog: MutableRefObject<Queued[]>;
  owed: MutableRefObject<Set<string>>;
  unwalked: MutableRefObject<Set<() => void>>;
  lootingNow: MutableRefObject<string | null>;
  /** What the fight is heard with: the game's own sounds, unless a test stands in. */
  sounds?: PlaySounds;
  /** Where a hex is in the world, lifted by `lift`. */
  point(pos: HexPos, lift?: number): THREE.Vector3;
  logAdd(entry: LogLine): void;
  announce(kind: TurnBannerShow["kind"], title: string, sub?: string): void;
  ringOut(poiId: string): void;
  refresh(): Promise<unknown>;
  setPicture: Dispatch<SetStateAction<Shown | null>>;
  setSpot: Dispatch<SetStateAction<string | null>>;
  setWatching: Dispatch<SetStateAction<boolean>>;
  setRoll: Dispatch<SetStateAction<Roll | null>>;
  setNote: Dispatch<SetStateAction<string | null>>;
  setClearedAsk: Dispatch<SetStateAction<boolean>>;
  setLooting: Dispatch<SetStateAction<string | null>>;
}

/**
 * The thing last used, whose blows the hits and misses after it are.
 * `def`: the move it is played as, and `run`, that being played, for one played once as it is used (one that is played for
 * each blow is made ready as each is told).
 * `last`: where the last one struck by it stood, and `hopAt`: when the last bolt of a chain landed there (on the playback's
 * clock: Playing.now), for a move that leaps from one to the next (MoveDef `leaps`).
 */
export type Use = { id: string; what: string; color: string; def: MoveDef; run?: MoveRun; last: THREE.Vector3 | null; wave?: Wave; hopAt?: number };

/** A forced movement being slid through (its `shoved` event, WorldRenderer.knock): when it set off, when it is over, and whose it is. */
export type Slide = { ev: Extract<ZoneEvent, { t: "shoved" }>; start: number; end: number };

/**
 * What is of the one event being handled, and no other. There is a new one for each, so a handler that needs any of
 * it later (in a `later`, or a callback) takes it out of `p.beat` at once: by then `p.beat` is another event's.
 */
export interface Beat {
  /** Where the event is in `events`. */
  i: number;
  /** The renderer as it was when the event was handled. */
  view: PlayView | null;
  /** How many of this walk's first hexes were shown ahead of the answer, and are walked (or being walked) already. */
  already: number;
  /** It happened on a hex a forced movement was passing, and is shown as the figure gets there. */
  onTheWay: boolean;
  /** Where one blinking stood, and a crate about to break, as they were before the picture moved on by this event. */
  stoodAt: HexPos | null;
  whole: Shown["pois"][number] | null;
  /** Run once the picture has caught up with this event (see the end of the loop). A handler sets it. */
  afterShown: (() => void) | null;
  /** A shot of this event's that the view has drawn back to frame (shotFrom): let go once it is all seen. */
  framed: (() => void) | undefined;
  /** The unit makes its gesture (a cast, or a bow drawn), and `go`, what leaves its hand, runs as the gesture ends: at once with no view to draw it. */
  cast(id: string, name: string, x: number, z: number, go: () => void, thrown?: boolean): void;
}

/** One update being played out: what the loop and the handlers share. */
export interface Playing {
  ctx: PlayCtx;
  sounds: PlaySounds;
  /** The state the update ends in, and its events. */
  next: ZoneView;
  events: ZoneEvent[];
  /** The clock it is shown on, which stops while a blow is on its way (zone/playback.ts). */
  play: Playback;
  /** Where the loop has got to on that clock, in ms: what is queued now is shown then. */
  at: number;
  /** When the last far-off marcher's walk will have finished playing. */
  marchEnd: number;
  /** The picture, moved on by each event as the loop reaches it: ahead of what is on screen. */
  draft: Shown;
  /** By event index: which land on several at once, which is the last of such a run, and which are a far-off enemy's walk (playHelpers). */
  many: boolean[];
  last: boolean[];
  marching: boolean[];
  /** The roll each blow decides and how it came out, by the blow's index, and the rolls so carried. */
  cards: Map<number, Roll>;
  carried: Set<Roll>;
  outcomes: Map<number, Outcome>;
  /** The last of each run's falls: several struck down at once fall together, and the last of them is waited for. */
  lastFall: Set<number>;
  /** One of yours is in the fight: the view follows whoever's turn it is, and frames their shots (render/fightCamera.ts). */
  inFight: boolean;
  /** The walk of this update already shown ahead, if one was, and how much of it has played, in ms: it comes off the wait for the walk's own events. */
  walked: { unit: string; shown: ReadonlyMap<number, number> } | null;
  played: number;
  /** Your own action's name went up over the hero at the click: it is not put up a second time. */
  named: string | null;
  use: Use | null;
  /** Whether the events being shown come of a move that strikes all it reaches together (not one told `inTurn`): they are shown together, as it does. */
  inMove: boolean;
  /** Who last struck each one, so one that goes down falls away from them. */
  struck: Map<string, string>;
  /** Whoever the last thing shown was done by, so a new actor can be announced once as their turn comes up. */
  acting: string | null;
  /**
   * One striking at someone as they leave its reach (a "reaction" event), until its blow (the one "used" after it) is
   * shown: that blow is out of its turn, so it is not announced as one, and whoever was acting still is.
   */
  reacting: string | null;
  /** Whether an attack roll has come up since the last thing anyone set out to do (CAUSES): the saves after it are not given cards of their own. */
  attacked: boolean;
  /** The events told after a slide with an `along` are shown as the figure reaches the hex they happened at. */
  slide: Slide | null;
  /** Whoever the last thing shown moved by force: what comes next waits till they have got there, whoever it is about. */
  forced: string[];
  /** The moves of these events that lead into what they leave on the ground, by the index of its `weather` event. */
  leading: Map<number, HandOver>;
  beat: Beat;

  /** Show `run` when the clock reaches where the loop has got to. */
  later(run: () => void): void;
  /**
   * Run `run` after `ms`, in time with a gesture or an effect already going (Asides): not stopped by a hold nor hurried, as
   * they are not. Dropped if the update is cut short, unless `keep`.
   */
  beside(run: () => void, ms: number, keep?: boolean): void;
  /** The time now, as `beside` counts it, in ms. */
  now(): number;
  /** A line of the log, told when the clock gets there. */
  say(line: string, tone?: "good" | "bad" | "dim", mods?: RollMod[]): void;
  find(id: string): Shown["units"][number] | undefined;
  name(id: string | null | undefined): string;
  sideOf(id: string | null | undefined): "hero" | "enemy" | "none";
  yours(id: string): boolean;
  point(pos: HexPos, lift?: number): THREE.Vector3;
  /** A move shown later than now is owed: until it has been, the picture is behind where the unit really is. */
  owe(id: string): void;
  /**
   * Hold the clock, from now on the timeline, until each of these units' figures is where the picture being drawn
   * has it now (the draft): a walk, a leap or a fling of theirs is seen to finish before what comes next is shown.
   * The times on the timeline are guesses at how long each takes; this is the figure itself. So a blow or a spell
   * is never played at a hex its target has yet to walk into.
   */
  arrive(ids: Iterable<string | null | undefined>): void;
  /** Run `go` when a wave rolling from `wave.from` reaches `to` (at once if there is no wave). */
  whenReached(wave: Wave | undefined, to: THREE.Vector3, go: () => void): void;
  /** When on the playback's own timeline `wave` reaches `to`, on the ground. */
  reachedAt(wave: Wave, to: THREE.Vector3): number;
  /**
   * A use or a blow from `id` at a unit or a hex further off than a hand reaches, in a fight of yours: what has the
   * view draw back to take in both ends of it (unless they are on screen already), to be run as it is shown. What
   * that returns lets it go, once what came of it has been seen. Null for anything nearer, and outside a fight.
   */
  shotFrom(id: string, at: HexPos | null | undefined, target?: string | null): (() => (() => void) | undefined) | null;
  /** A move for `by`, used at `i`, that leads into what it leaves: where it is to give way, if it left anything. */
  leadsInto(i: number, by: string): HandOver | undefined;
}

/** What an event's handler is: how that event is shown. It queues on the clock what is to be seen, and draws nothing there and then. */
export type Handlers = { [T in ZoneEvent["t"]]: (ev: Extract<ZoneEvent, { t: T }>, p: Playing) => void };

/** What of a Playing is the same whatever is in the update: made of its other fields. */
type Ways = "later" | "beside" | "now" | "say" | "find" | "sideOf" | "point" | "owe" | "arrive" | "reachedAt" | "whenReached" | "shotFrom" | "leadsInto";

/** `of`, given its ways. (Handlers take them off it and call them bare, so none of them reaches for `this`.) */
export function withWays(of: Omit<Playing, Ways>): Playing {
  const p = of as Playing;
  return Object.assign(p, {
    later(run) {
      p.play.at(p.at, run);
    },
    beside(run, ms, keep) {
      p.ctx.asides.current.after(ms, run, keep);
    },
    now() {
      return p.ctx.asides.current.clock.now();
    },
    say(line, tone, mods) {
      p.later(() => p.ctx.logAdd({ k: "note", text: line, ...(tone ? { tone } : {}), ...(mods?.length ? { mods } : {}) }));
    },
    find(id) {
      return p.draft.units.find((u) => u.id === id);
    },
    sideOf(id) {
      return id ? (p.find(id)?.side ?? p.next.units.find((u) => u.id === id)?.side ?? "none") : "none";
    },
    point(pos, lift) {
      return p.ctx.point(pos, lift);
    },
    owe(id) {
      if (p.at === 0) return;
      const { owed } = p.ctx;
      owed.current.add(id);
      p.later(() => owed.current.delete(id));
    },
    arrive(ids) {
      const where = [...new Set(ids)].flatMap((id) => {
        const u = id ? p.find(id) : undefined;
        return u && !u.lost ? [{ id: u.id, at: u.pos }] : [];
      });
      if (where.length === 0) return;
      p.later(() => {
        const view = p.ctx.renderer.current;
        if (!view) return;
        const go = p.play.hold(ARRIVE_MAX_MS);
        view.whenThere(where, () => go());
      });
    },
    reachedAt: (wave, to) => wave.at + wave.from.clone().setY(0).distanceTo(to.clone().setY(0)) * WAVE_PACE * 1000,
    whenReached(wave, to, go) {
      if (!wave) return go();
      void wave.rolled.then((t0) => {
        const due = t0 + wave.from.clone().setY(0).distanceTo(to.clone().setY(0)) * WAVE_PACE * 1000 - p.now();
        if (due <= 0) go();
        else p.beside(go, due);
      });
    },
    shotFrom(id, at, target) {
      const user = p.find(id);
      if (!p.inFight || !user || !at || target === id || hexDistance(user.pos, at) <= 1) return null;
      const to = target ?? at;
      const { renderer } = p.ctx;
      return () => renderer.current?.frameShot(id, [to], shotFloor(renderer.current?.canvas));
    },
    leadsInto(i, by) {
      const k = raisedBy(p.events, i, by);
      if (k < 0) return undefined;
      const handOver = new HandOver();
      p.leading.set(k, handOver);
      p.ctx.handOvers.current.add(handOver);
      return handOver;
    },
  } satisfies Pick<Playing, Ways>);
}
