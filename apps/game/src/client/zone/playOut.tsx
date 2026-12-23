// Playing out one update from the server: what happened in it, shown event by event on its own clock.

import { hexDistance, posKey, type HexPos } from "@heylets/core";
import { ABILITIES, SPURS, CONDITION_INFO, ENEMY_ABILITIES, effectOf, SUMMON_CALLS, spreadOf, clusterHexes, SURFACE_INFO, WEATHER_INFO, THROWABLES, abilityArea, shantyOf, constellationLinks, crateHp, formOf, isCrateId, tacticOf, tileAt, covers, span, big, lootIn, lootGroup, sharedLoot, strikes, type FieldKind, type Roll, type RollMod, type Throwable, type Unit, type ZoneEvent, type ZoneState, shownOf, type Shown, modName, charterName, TRAITS } from "@heylets/world";
import { sounds } from "../audio/gameSounds";
import { FIELD_WHIPS, gaitOf } from "../render/signatureMoves";
import * as THREE from "three";
import { SpellFx, WAVE_PACE } from "../render/SpellFx";
import { blinkLookFor } from "../render/fx/blinkLooks";
import { TacticsLayer } from "../render/TacticsLayer";
import { type VoyageHooks } from "./Voyage";
import { DIVE, WorldRenderer, hexToWorld } from "../render/WorldRenderer";
import { label } from "../labels";
import { BARBS, FLOURISH, GUARDS, RICOCHETS, SONG_MOOD, SOUND_KIND, SUMMONS, THROW_COLOR, fxFor } from "./abilityFx";
import { HERO_JOIN_WORDS, JOIN_WORDS, bandName, heroJoinUnit, joinCauseUnit } from "./joinCause";
import { RETORTS, enemyAbilityNamed, ownMove, ownRoute } from "./ownMoves";
import { playback, type Playback } from "./playback";
import { MovePlayer, type MoveRun } from "../render/fx/movePlayer";
import { ConditionLooks } from "../render/fx/lookFx";
import { detonationFor, moveFor } from "../render/moves";
import type { MoveDef } from "../render/moves/types";
import { leapOf, moveInputFor, resultsOf, shovesFrom, summonsFrom } from "./moveInput";
import { Strikes } from "../render/fx/strikes";
import { type LogEntry } from "./CombatLog";
import { type TurnBannerShow } from "./TurnBanner";
import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { flushSync } from "react-dom";
import { HandOver } from "../render/fx/handOver";
import { involved, AFTER_MANY, ARRIVE_MAX_MS, BEGIN_PAN_MS, BELL_PAN_MS, BUOY_COLOR, CAUSES, CHAIN_HOP_MS, MARCH_MS, SEA_FOAM, TURN_BEAT, TURN_END_BEAT, WALK_MS, blowName, cardsFor, dwell, lungeBlow, marches, outcomesFor, paceBehind, raisedBy, runs, shotFloor, shoveLands, shoveReaches, type Queued, type Wave } from "./playHelpers";
import { asState, lootLine, ownHero, stacksOf } from "./viewShared";

/** A log line without its id (the log numbers its own). */
export type LogLine = LogEntry extends infer E ? (E extends { id: number } ? Omit<E, "id"> : never) : never;

/**
 * What playing out an update reaches for in the view: the renderer and its effect players, the clocks and queues of
 * playback (kept in refs, as an update can arrive while another plays), and the few things it sets in the view's state.
 * The view builds one each render; nothing here is owned by playOut.
 */
export interface PlayCtx {
  renderer: MutableRefObject<WorldRenderer | null>;
  layer: MutableRefObject<TacticsLayer | null>;
  spells: MutableRefObject<SpellFx | null>;
  movers: MutableRefObject<MovePlayer | null>;
  looks: MutableRefObject<ConditionLooks | null>;
  voyageNow: MutableRefObject<VoyageHooks | null>;
  /** The picture on screen now, for what is drawn from where it is. */
  shownNow: MutableRefObject<Shown | null>;
  names: MutableRefObject<Map<string, string>>;
  timers: MutableRefObject<ReturnType<typeof setTimeout>[]>;
  playing: MutableRefObject<Playback | null>;
  /** The moves still waiting to give way to what they leave on the ground (render/fx/handOver.ts). */
  handOvers: MutableRefObject<Set<HandOver>>;
  settled: MutableRefObject<Shown | null>;
  replaying: MutableRefObject<boolean>;
  backlog: MutableRefObject<Queued[]>;
  owed: MutableRefObject<Set<string>>;
  unwalked: MutableRefObject<Set<() => void>>;
  lootingNow: MutableRefObject<string | null>;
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
  setChartAsk: Dispatch<SetStateAction<boolean>>;
  setLooting: Dispatch<SetStateAction<string | null>>;
}

/** The next update waiting to be played out, if any, now that the one before it has been. */
export function playNextIn(c: PlayCtx) {
  const item = c.backlog.current.shift();
  if (item) playOut(item, c);
}

/** Play out one update from the server: what happened in it, shown in turn, on its own clock (zone/playback.ts). */
export function playOut({ next, events, prev, told }: Queued, c: PlayCtx) {
  const { renderer, layer, spells, movers, looks, voyageNow, shownNow, names, timers, playing, handOvers, settled, replaying, backlog, owed, unwalked, lootingNow, point, logAdd, announce, ringOut, refresh, setPicture, setSpot, setWatching, setRoll, setNote, setClearedAsk, setChartAsk, setLooting } = c;
  const playNext = () => playNextIn(c);
  // What a voyage plays of its own (a harpoon's flight, and its catch hauled in).
  voyageNow.current?.onEvents(events);
  const name = (id: string | null | undefined) => (id ? (names.current.get(id) ?? (isCrateId(next, id) ? "the crate" : "Someone")) : "Something");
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
  const end = shownOf(next);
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
  // A move of the last one still waiting to give way (it was cut short): shown as it stood at that one's end, and let go.
  if (handOvers.current.size > 0) {
    const stood = from ?? end;
    flushSync(() => setPicture(stood));
    for (const h of handOvers.current) h.show();
    handOvers.current.clear();
  }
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

  const draft: Shown = structuredClone(from);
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
  /**
   * The forced movement being slid through (its `shoved` event, WorldRenderer.knock): when it set off, when it is over,
   * and whose it is. The events told after it with an `along` are shown as the figure reaches the hex they happened at.
   */
  let slide: { ev: Extract<ZoneEvent, { t: "shoved" }>; start: number; end: number } | null = null;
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
  /** The moves of these events that lead into what they leave on the ground, by the index of its `weather` event. */
  const leading = new Map<number, HandOver>();
  /** A move for `by`, used at `i`, that leads into what it leaves: where it is to give way, if it left anything. */
  const leadsInto = (i: number, by: string) => {
    const k = raisedBy(events, i, by);
    if (k < 0) return undefined;
    const handOver = new HandOver();
    leading.set(k, handOver);
    handOvers.current.add(handOver);
    return handOver;
  };
  for (const [i, ev] of events.entries()) {
    // (A shove's driving them back is still the attack's doing: catching the edge after it is one of its saves.)
    if (CAUSES.has(ev.t) && ev.t !== "shoved") attacked = false;
    if (CAUSES.has(ev.t) && ev.t !== "shoved") inMove = false;
    // What is not a far-off march waits for the marchers before it to finish their walks: nothing is cut short.
    if (!marching[i] && marchEnd > at) at = marchEnd;
    // What happened on the hex a forced movement was passing (an `along` event) is shown as the figure reaches it,
    // after the slide's own start and not before the last such thing: so the slide plays once, unbroken.
    const onTheWay = ev.along !== undefined && slide !== null && slide.ev.target === ev.along.target && !marching[i];
    if (onTheWay) at = Math.max(at, slide!.start + shoveReaches(slide!.ev, ev.along!.at));
    // Nor is it shown till whoever it is done by or to, and whoever was last acting, has got where they are going
    // (not the one sliding, who is on their way and is not waited for: that is the slide's own time).
    if (!marching[i]) arrive([...involved(ev).filter((id) => !onTheWay || id !== slide!.ev.target), acting]);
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
          renderer.current?.walkUnit(ev.id, rest, gaitOf(ev.via));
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
      // How it looks is its own ability's, or Phase Treads', or else a puff of smoke (render/fx/blinkLooks.ts).
      const look = blinkLookFor(ev);
      later(() =>
        look.play({
          id: ev.id,
          from: was,
          to: ev.to,
          fx: () => spells.current,
          view,
          point,
          sound: () => sounds.zone("jump"),
          after: (run, ms) => void window.setTimeout(run, ms),
        }),
      );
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
      // The slide runs once, start to finish, with whatever the hexes on its way do shown as it passes them (events after it
      // marked `along`, played above): the clock stays at its start while they are, and is carried to its end after the last.
      if (to) slide = { ev, start: at, end: at + dwell(ev, many[i], events[i + 1]) };
      later(() => {
        // Flung back and off their feet; with nowhere to go, flattened where they stand. Hauled in on a line, they stay on their feet.
        sounds.zone("shove", view?.whereIs(ev.target));
        if (to && ev.flung) view?.fling(ev.target, to);
        else if (to) view?.knock(ev.target, ev.path ?? to, !ev.pulled);
        else view?.floor(ev.target, undefined, ev.id);
        if (!ev.pulled) timers.current.push(setTimeout(() => sounds.zone("fall", view?.whereIs(ev.target)), shoveLands(ev)));
      });
      // One forced movement is one event, however far it goes (combat.ts Force): said once.
      say(ev.flung && to ? `${name(ev.target)} is thrown up into the air.` : !to ? `${name(ev.id)} shoves ${name(ev.target)}, who has nowhere to go and falls.` : ev.pulled ? `${name(ev.id)} hauls ${name(ev.target)} in.` : wave ? `${name(ev.target)} is swept away.` : `${name(ev.id)} shoves ${name(ev.target)} back.`);
    } else if (ev.t === "dragged") {
      // Backs away along `path` with `target` hauled along behind it over `trail`, both at once and neither struck at.
      const user = find(ev.id);
      const hauled = find(ev.target);
      if (user) user.pos = ev.path[ev.path.length - 1];
      if (hauled) hauled.pos = ev.trail[ev.trail.length - 1];
      const go = () => {
        // The one dragging walks (scrabbling, by its ability's gait); the one dragged is slid along on their feet, heels dug in.
        view?.walkUnit(ev.id, ev.path, gaitOf(ev.via));
        view?.knock(ev.target, ev.trail, false);
        sounds.zone("shove", view?.whereIs(ev.target));
      };
      unwalked.current.add(go);
      later(() => unwalked.current.delete(go) && go());
      owe(ev.id);
      owe(ev.target);
      say(`${name(ev.id)} drags ${name(ev.target)} away.`);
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
        const handOver = moveDef.handsOver ? leadsInto(i, ev.id) : undefined;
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
            ...(handOver ? { handOver } : {}),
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
        // Everyone it catches: whoever is told struck by it, or saving against it, before its user does anything else.
        const rest = events.slice(i + 1);
        const upTo = rest.findIndex((e) => e.t === "used");
        const caughtBy = [...new Set((upTo < 0 ? rest : rest.slice(0, upTo)).flatMap((e) => ("target" in e && "actor" in e && "what" in e && e.actor === ev.id && e.what === ev.what && typeof e.target === "string" ? [e.target] : [])))];
        if (own === "at" && view && middle) return view.moveAt(ev.id, ev.name, middle, landing(), caughtBy);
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
      // A blow of its own that leaves something lasting (a wall of vines) leads into it (SignatureMove `handsOver`).
      const left = own === "blow" && actor && ev.actor && ownMove(what, actor, ev.what)?.handsOver ? leadsInto(i, ev.actor) : undefined;
      const weather = left ? events[raisedBy(events, i, ev.actor!)] : undefined;
      const lays = left && weather?.t === "weather" ? { hexes: weather.hexes, handOver: (hide: () => void) => left.offer(hide) } : undefined;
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
          return view.blow(ev.actor!, ev.target, what, { crit: hit && ev.crit, landed: hit, onImpact: landedBlow, color: mine && ABILITIES[mine.what] ? mine.look.color : undefined, how, ...(lays ? { lays } : {}) });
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
          // A field that lashes (FIELD_WHIPS: Lashing Tendrils): a whip of it cracks from its bearer to whoever it catches.
          const whip = fielded ? FIELD_WHIPS[effectOf(enemyAbilityNamed(what, actor?.kind, ev.what), "field")?.field as FieldKind] : undefined;
          if (whip && fxs && from && to) fxs.whip(point(actor!.pos, 0.35), point(target!.pos, 0.55), whip.color, whip.strand);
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
      // A move leading into it has the clock wait till it is ready to give way.
      const leads = leading.get(i);
      if (leads)
        later(() => {
          const release = play.hold();
          leads.whenReady(() => release());
        });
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
    const shown: Shown = structuredClone(draft);
    const then = afterShown as (() => void) | null;
    const leads = leading.get(i);
    const hexes = ev.t === "weather" ? ev.hexes : [];
    later(() => {
      if (leads) {
        // Drawn there and then, the wall or whatever it is already up, and the move's figure gone in the same frame.
        layer.current?.stand(hexes);
        flushSync(() => setPicture(shown));
        leads.show();
        handOvers.current.delete(leads);
      } else setPicture(shown);
      then?.();
      // (Run after everything this event held the clock for: the blow has landed, the spell has come down.)
      framed?.();
    });
    let wait = dwell(ev, many[i], events[i + 1], ev.t === "roll" && carried.has(ev.roll));
    // A slide with things happening along it is not waited for here: each of them is placed on it, and the last carries the clock to its end.
    if (ev.t === "shoved" && ev.to && events[i + 1]?.along?.target === ev.target) wait = 0;
    if (onTheWay && slide && events[i + 1]?.along?.target !== ev.along!.target) wait = Math.max(wait, slide.end - at);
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
