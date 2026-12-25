// Playing out one update from the server: what happened in it, shown event by event on its own clock. Here is what
// every event shares (what waits for what, the picture moving on, the pace, the end of the update); how each one is
// shown is its handler's (zone/play/table.ts).

import { applyEvent, isCrateId, shownDiff, shownOf, type Shown, type ZoneEvent } from "@heylets/world";
import { flushSync } from "react-dom";
import { sounds } from "../audio/gameSounds";
import { involved, AFTER_MANY, BEGIN_PAN_MS, CAUSES, MARCH_MS, TURN_BEAT, TURN_END_BEAT, WALK_MS, cardsFor, dwell, lungeBlow, marches, nextShown, outcomesFor, paceBehind, runs, shoveReaches, sweepsOn, type Queued } from "./playHelpers";
import { ownMove } from "./ownMoves";
import { playback } from "./playback";
import { rollStrip } from "./rollStrip";
import { HANDLERS } from "./play/table";
import { withWays, type Beat, type PlayCtx, type Playing } from "./play/playing";
import { ownHero } from "./viewShared";

export type { LogLine, PlayCtx } from "./play/playing";

/** The next update waiting to be played out, if any, now that the one before it has been. */
export function playNextIn(c: PlayCtx) {
  const item = c.backlog.current.shift();
  if (item) playOut(item, c);
}

/** Play out one update from the server: what happened in it, shown in turn, on its own clock (zone/playback.ts). */
export function playOut({ next, events, prev, told }: Queued, c: PlayCtx) {
  const { renderer, layer, movers, looks, voyageNow, names, asides, playing, handOvers, settled, replaying, backlog, owed, unwalked, announce, logAdd, setPicture, setSpot, setWatching } = c;
  const playNext = () => playNextIn(c);
  // What a voyage plays of its own (a harpoon's flight, and its catch hauled in).
  voyageNow.current?.onEvents(events);
  const name = (id: string | null | undefined) => (id ? (names.current.get(id) ?? (isCrateId(next, id) ? "the crate" : "Someone")) : "Something");
  // Anything still playing from the last update is finished at once. (Played to its end, the last of its effects still come.)
  if (replaying.current) asides.current.drop();
  playing.current?.stop();
  // Nor is any shot still in the air waited for: the view lets it go.
  renderer.current?.shotsDone();
  // Whoever it had not yet shown walking sets off now, to where it took them: cut short, but nobody skips ground.
  for (const go of unwalked.current) go();
  unwalked.current.clear();
  const { clock } = asides.current;
  const play = playback(clock);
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
  const played = walked ? clock.now() - walked.at : 0;
  /** Your own action's name went up over the hero at the click: it is not put up a second time. */
  const named = told?.entry?.kind === "act" && told.entry.named ? told.entry.unit : null;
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
  replaying.current = events;
  const yours = (id: string) => next.units.some((u) => u.id === id && (ownHero(next, u.id) || ownHero(next, u.controller)));
  // The turn has passed to the enemy in this: it is watched through before the turn is yours again.
  setWatching(!!next.encounter && events.some((ev) => ev.t === "turn"));
  const { many, last } = runs(events);
  const cards = cardsFor(events, many);
  const p = withWays({
    ctx: c,
    sounds: c.sounds ?? sounds,
    next,
    events,
    play,
    name,
    yours,
    at: 0,
    marchEnd: 0,
    draft: structuredClone(from),
    many,
    last,
    marching: marches(events, next.units),
    cards,
    carried: new Set(cards.values()),
    outcomes: outcomesFor(events, (id) => [...next.units, ...from.units].find((u) => u.id === id)?.side),
    lastFall: new Set(),
    inFight: !!next.encounter && next.encounter.order.some(yours),
    walked,
    played,
    named,
    use: null,
    inMove: false,
    struck: new Map(),
    acting: null,
    reacting: null,
    attacked: false,
    slide: null,
    forced: [],
    leading: new Map(),
    // (Set for each event before anything of it is looked at.)
    beat: undefined as unknown as Beat,
  });
  events.forEach((ev, i) => {
    if (ev.t !== "down") return;
    if (!many[i]) return void p.lastFall.add(i);
    let k = i + 1;
    while (k < events.length && !CAUSES.has(events[k].t) && events[k].t !== "down") k++;
    if (k >= events.length || events[k].t !== "down" || !many[k]) p.lastFall.add(i);
  });
  for (const [i, ev] of events.entries()) playEvent(p, i, ev);
  if (p.marchEnd > p.at) p.at = p.marchEnd;
  p.later(() => {
    // In a dev build: the events should have brought the picture to where this update ends, and where they have not,
    // something is drawn that no event tells (docs/shown-state.md). Not asked once something newer has come in.
    if (import.meta.env.DEV && settled.current === end) {
      const apart = shownDiff(p.draft, shownOf(next));
      if (apart.length > 0) console.warn(`[shown] after ${events.map((e) => e.t).join(" ")}:\n${apart.join("\n")}`);
    }
    // Where it all stands now: this update's end, or a later one's that had nothing to show (see the top).
    setPicture(settled.current ?? end);
    replaying.current = false;
    setSpot(null);
    setWatching(false);
    playNext();
  });

  function playEvent(p: Playing, i: number, ev: ZoneEvent) {
    const { marching, draft } = p;
    // (A shove's driving them back is still the attack's doing: catching the edge after it is one of its saves.)
    if (CAUSES.has(ev.t) && ev.t !== "shoved") p.attacked = false;
    if (CAUSES.has(ev.t) && ev.t !== "shoved") p.inMove = false;
    // What is not a far-off march waits for the marchers before it to finish their walks: nothing is cut short.
    if (!marching[i] && p.marchEnd > p.at) p.at = p.marchEnd;
    // What happened on the hex a forced movement was passing (an `along` event) is shown as the figure reaches it,
    // after the slide's own start and not before the last such thing: so the slide plays once, unbroken.
    const onTheWay = ev.along !== undefined && p.slide !== null && p.slide.ev.target === ev.along.target && !marching[i];
    if (onTheWay) p.at = Math.max(p.at, p.slide!.start + shoveReaches(p.slide!.ev, ev.along!.at));
    // Nor is it shown till whoever it is done by or to, and whoever was last acting, has got where they are going
    // (not the one sliding, who is on their way and is not waited for: that is the slide's own time).
    if (!marching[i]) p.arrive([...involved(ev).filter((id) => !onTheWay || id !== p.slide!.ev.target), p.acting, ...(onTheWay ? [] : p.forced)]);
    // One wave takes all it reaches: the rules move the furthest first, and the next is not kept till they have slid.
    const sweeping = !!p.use?.wave && (ev.t === "roll" || ev.t === "hit" || ev.t === "miss" || (ev.t === "shoved" && ev.id === p.use.id)) && sweepsOn(events, i, p.use.id);
    if (!onTheWay) p.forced = sweeping ? [] : ev.t === "shoved" ? [ev.target] : ev.t === "dragged" ? [ev.id, ev.target] : ev.t === "sunk" ? [ev.id] : [];
    // Whatever a move or a condition's look is listening for (ctx.onEvent) is told as this is shown.
    p.later(() => {
      movers.current?.deliver(ev);
      looks.current?.deliver(ev);
    });
    const view = renderer.current;
    /** How many of this walk's first hexes were shown ahead of the answer, and are walked (or being walked) already. */
    const already = ev.t === "moved" && walked && ev.id === walked.unit ? (walked.shown.get(i) ?? 0) : 0;
    const beat: Beat = {
      i,
      view,
      already,
      onTheWay,
      stoodAt: null,
      whole: null,
      afterShown: null,
      framed: undefined,
      cast: (id, name, x, z, go, thrown = false) => (view ? view.cast(id, name, x, z, go, thrown) : go()),
    };
    p.beat = beat;
    const follows = nextShown(events, i);
    /** The next one with a place of its own on a slide, if that is what comes next. */
    const alongside = nextShown(events, i, true);
    const reacts = ev.t === "used" && ev.id === p.reacting;
    const doing = ev.t === "began" || ev.t === "stood" || ev.t === "reeled" || ev.t === "vigor" || ev.t === "moved" || ev.t === "used" || ev.t === "jumped" || ev.t === "blinked";
    if (doing) p.reacting = null;
    if (doing && !reacts && next.encounter?.order.includes(ev.id)) {
      // A turn begins with its `began`, before anything its start does (a Healing Aura, the ground). So the pace of
      // an enemy's turns is kept here: a beat after the last thing the one before it did, its turn is announced, and
      // a beat more before anything of it is shown. (Not for one marching in from afar, and not for a hero, whose player sets the pace.)
      const fresh = ev.id !== p.acting && !marching[i] && p.find(ev.id)?.side === "enemy";
      if (fresh && p.acting !== null) p.at += TURN_END_BEAT;
      nowActing(p, ev.id, marching[i]);
      if (fresh) p.at += TURN_BEAT;
      // A hero's turn beginning with something of its own (a Healing Aura, the ground): the view goes to them first.
      else if (ev.t === "began" && !marching[i] && p.find(ev.id)?.side === "hero" && follows && !CAUSES.has(follows.t)) p.at += BEGIN_PAN_MS;
    }
    // The picture moves on by this event, here and nowhere else (docs/shown-state.md). What was so before it, where
    // that is still needed, is taken first.
    beat.stoodAt = ev.t === "blinked" ? (p.find(ev.id)?.pos ?? null) : null;
    const boxed = ev.t === "crate_broken" ? draft.pois.find((poi) => poi.id === ev.poi) : undefined;
    beat.whole = boxed ? { ...boxed, cleared: false } : null;
    applyEvent(draft, ev, next);
    (HANDLERS[ev.t] as (ev: ZoneEvent, p: Playing) => void)(ev, p);
    // What the picture shows once this event has been seen.
    const shown: Shown = structuredClone(draft);
    const then = beat.afterShown;
    const leads = p.leading.get(i);
    const hexes = ev.t === "weather" ? ev.hexes : [];
    p.later(() => {
      if (leads) {
        // Drawn there and then, the wall or whatever it is already up, and the move's figure gone in the same frame.
        layer.current?.stand(hexes);
        flushSync(() => setPicture(shown));
        leads.show();
        handOvers.current.delete(leads);
      } else setPicture(shown);
      then?.();
      // (Run after everything this event held the clock for: the blow has landed, the spell has come down.)
      beat.framed?.();
    });
    let wait = dwell(ev, many[i], follows, ev.t === "roll" && (p.carried.has(ev.roll) || !rollStrip.get()));
    // A slide with things happening along it is not waited for here: each of them is placed on it, and the last carries the clock to its end.
    if (ev.t === "shoved" && ev.to && alongside?.along?.target === ev.target) wait = 0;
    if (onTheWay && p.slide && alongside?.along?.target !== ev.along!.target) wait = Math.max(wait, p.slide.end - p.at);
    // What a move does to everyone it reaches is shown at once, not a beat apart: each waits on its own strike (hit, heal).
    if (p.inMove && many[i] && ev.t !== "used") wait = 0;
    if (sweeping) wait = 0;
    // An enemy's move of its own that brings something only seen once it lands (SignatureMove `holds`) is waited out.
    if (ev.t === "used") {
      const by = draft.units.find((u) => u.id === ev.id);
      const move = by ? ownMove(ev.name, by, ev.what) : undefined;
      if (move?.holds) wait = Math.max(wait, move.holds * 1000);
    }
    // A Lunge's leap is waited on as part of its blow, not by itself.
    if (lungeBlow(events, i, p.find)) wait = 0;
    // Turns keep a pace that can be followed (TURN_BEAT), but nobody waits on an enemy still marching in from afar.
    if (marching[i]) {
      // Its walk plays on while the next turn begins; whatever is not marching waits for the last of them to arrive.
      if (ev.t === "moved") p.marchEnd = Math.max(p.marchEnd, p.at + ev.path.length * WALK_MS);
      wait = ev.t === "turn" ? 0 : Math.min(wait, MARCH_MS);
    } else {
      if (p.marchEnd > p.at) p.at = p.marchEnd;
      // A walk is waited for to its last step, however long: nobody is seen to skip ground.
      if (ev.t === "moved") wait = Math.max(wait, (ev.path.length - already) * WALK_MS);
    }
    if (marching[i]) {
      // (nothing more for a marcher)
    } else if (ev.t === "turn") wait += TURN_BEAT;
    else if (follows?.t === "turn" && ev.t !== "changed" && ev.t !== "round" && ev.t !== "fight_start" && ev.t !== "fight_join") wait += TURN_END_BEAT;
    if (ev.t === "moved" && already > 0) {
      // The part of this walk shown ahead has been playing since the click: only what is left of it is waited for.
      const spent = Math.min(p.played, (wait * already) / ev.path.length);
      wait -= spent;
      p.played -= spent;
    }
    p.at += wait + (many[i] && p.last[i] ? AFTER_MANY : 0);
  }

  /** Whoever is doing something now: the first of it announces their turn. */
  function nowActing(p: Playing, id: string, afar = false) {
    if (id === p.acting) return;
    p.acting = id;
    // One still marching in from across the map is not announced, and the view stays where the fight is.
    if (afar) return;
    const unit = p.find(id);
    const foe = unit?.side === "enemy";
    const where = unit?.pos;
    p.later(() => {
      setSpot(id);
      // An enemy's turn is heard and announced, and the view goes to it and, in a fight of yours, stays with it
      // wherever it goes. Your own is announced by its own event.
      if (foe && next.encounter) {
        p.sounds.zone("turn.enemy");
        if (p.inFight) renderer.current?.watch(id);
        else if (where) renderer.current?.lookAt(where, true);
        announce("enemy", `${unit?.name ?? "The enemy"}'s turn`);
        logAdd({ k: "turn", name: unit?.name ?? "The enemy", side: "enemy" });
      } else if (p.inFight) {
        // A hero acting (back to them after an enemy's strike as they passed it, say): the view goes with them again.
        renderer.current?.watch(id);
      }
    });
  }
}
