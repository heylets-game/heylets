// What playing out an update leans on: how its events group, how long each is dwelt on, and the pace and look constants.

import { shoveReachesMs } from "../render/shoveTiming";
import { hexDistance, type HexPos } from "@heylets/core";
import { ABILITIES, ENEMY_ABILITIES, type Roll, type Shown, type Throwable, type ZoneEvent, type ZoneView as ZoneViewState, passiveDef, TRAITS, type GearTrait } from "@heylets/world";
import type { Fighter, Outcome, RollMoment } from "../audio/names";
import * as THREE from "three";
import { blinkLookFor } from "../render/fx/blinkLooks";
import { gaitOf } from "../render/moves/enemies";
import { DIVE, pitTime, WorldRenderer } from "../render/WorldRenderer";
import { ownMove } from "./ownMoves";
import { type Settled } from "./ahead";
import { playback } from "./playback";
import { moveFor } from "../render/moves";
import type { MoveDef } from "../render/moves/types";

/** The things that are done, as against what comes of them: each starts a new run of results. */
/** The shimmer of a blink through Phase Treads, and the hexes only a blink reaches. */
export const PHASE_COLOR = "#b98cff";

export const CAUSES = new Set<ZoneEvent["t"]>(["began", "stood", "reeled", "vigor", "used", "moved", "jumped", "blinked", "shoved", "dragged", "reaction", "turn", "round", "fight_start", "fight_end"]);

/**
 * The next event after `i` that is seen for itself: a `changed` tells what is seen with what is around it, and may stand
 * between any two. `along`: but for one told on the way of a slide, which is shown as the slide passes it.
 */
export const nextShown = (events: ZoneEvent[], i: number, along = false): ZoneEvent | undefined => events.slice(i + 1).find((ev) => ev.t !== "changed" || (along && ev.along !== undefined));

/**
 * Which events land on several at once, and which is the last of its run. What comes of one thing done
 * (a blast, a flask, a round of fire underfoot) is every event up to the next thing done; when that
 * reaches more than one fighter they are all shown together, a beat apart, and not one after another.
 */
export function runs(events: ZoneEvent[]): { many: boolean[]; last: boolean[] } {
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
export function cardsFor(events: ZoneEvent[], many: boolean[]): Map<number, Roll> {
  const cards = new Map<number, Roll>();
  for (const [k, { roll, at }] of decidingRolls(events)) if (!many[at]) cards.set(k, roll);
  return cards;
}

/**
 * The roll that decided each blow, by the blow's index, and the roll's own index: an attack's roll or a save against
 * harm, the next hit or miss on whoever it was rolled against before anything else is done or rolled.
 */
export function decidingRolls(events: ZoneEvent[]): Map<number, { roll: Roll; at: number }> {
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
export const MOMENT_RANK: Record<RollMoment, number> = { perfect: 3, fumble: 2, made: 1 };

/**
 * How each blow's roll came out, for its sound (audio/names.ts Outcome), by the blow's index: whether it landed weakly,
 * and what its d20 came to that is worth a sound over it (a save made, a natural 1 to hit, a natural 20 on a save). That
 * is laid over one blow only of everything one move does, the most telling (MOMENT_RANK): a blast five heroes save
 * against is heard once, not five times over. `sideOf`: whose side a unit is on.
 */
export function outcomesFor(events: ZoneEvent[], sideOf: (id: string) => Fighter["side"] | undefined): Map<number, Outcome> {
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
 * the same run and has a move of its own that carries the leaper there through the air (MoveDef `carries`): then the
 * leap is not drawn by itself. Any other leaping blow is leapt first, as a Jump, then struck.
 */
export function lungeBlow(events: ZoneEvent[], i: number, unitOf: (id: string) => { kind: string } | undefined): boolean {
  const ev = events[i];
  if (ev.t !== "jumped" || !ev.lunge) return false;
  const leaper = unitOf(ev.id);
  if (!leaper) return false;
  for (let k = i + 1; k < events.length && !CAUSES.has(events[k].t); k++) {
    const next = events[k];
    if ((next.t === "hit" || next.t === "miss") && next.actor === ev.id && next.target === ev.lunge) {
      return !!(ownMove(next.what, leaper, next.what) ?? (ABILITIES[next.what] ? moveFor(next.what) : undefined))?.carries;
    }
  }
  return false;
}

/** What ends the doing of one thing, for what it leaves on the ground: the next thing anyone does. */
const PAST_IT = new Set<ZoneEvent["t"]>(["used", "reaction", "moved", "turn", "round", "began", "fight_end"]);

/**
 * Where in `events` the weather is that what was done at `i` by `by` left on the ground (a wall, a siren, a mine):
 * the event's index, or -1 if it left none. A move that leads into it hands over there (MoveDef `handsOver`).
 */
export function raisedBy(events: ZoneEvent[], i: number, by: string): number {
  for (let k = i + 1; k < events.length && !PAST_IT.has(events[k].t); k++) {
    const ev = events[k];
    if (ev.t === "weather" && ev.by === by && ev.kind && ev.hexes.length > 0) return k;
  }
  return -1;
}

/** An update from the server waiting to be played out, its answer to anything of your own already settled. */
export type Queued = { next: ZoneViewState; events: ZoneEvent[]; prev: ZoneViewState | null; told: Settled | null };

/**
 * Whether an update that comes while another is being shown waits for it: in a fight, turns are seen one after another.
 * Asked of the fight as `shown` too, which goes on after the server's is over: the ground's next tick, or someone walking
 * off, is not to cut short the end of it (the last ones falling, Victory or Defeated). And of the update being `played`:
 * a fight begun and won by one blow is on neither the server's side nor the screen while the blow is still landing.
 */
export const waitsItsTurn = ({ next, prev }: Pick<Queued, "next" | "prev">, shown: Pick<Shown, "encounter"> | null, played: false | readonly ZoneEvent[] = false): boolean =>
  !!next.encounter || !!prev?.encounter || !!shown?.encounter || (played && played.some((e) => e.t === "fight_start"));

/**
 * Whether the one being played is kept from walking and acting by what is still being shown: `watching` the enemy's turns,
 * or the fight's `ending`, over for the server and not yet on screen. The server would take it, but where they really stand
 * is not where they are drawn, and what is shown of it would jump there and back.
 */
export const heldBack = (o: { fighting: boolean; shownFighting: boolean; watching: boolean }): "watching" | "ending" | null =>
  o.fighting ? (o.watching ? "watching" : null) : o.shownFighting ? "ending" : null;

/** Whether one of a group may walk along with the one being played: up, and out of any fight, the server's and the one still drawn (see heldBack). */
export const walksAlong = (u: { id: string; down?: boolean }, ...fights: ({ order: string[] } | null | undefined)[]): boolean => !u.down && !fights.some((f) => f?.order.includes(u.id));

/** The most updates kept waiting behind the one being played out: past that, they are cut short to catch up. */
export const BACKLOG_MAX = 3;

/** How fast an update is played out with `behind` more waiting after it: a half again for each, up to two and a half times. */
export const paceBehind = (behind: number) => Math.min(2.5, 1 + 0.5 * behind);

/** Whether the one wave `by` sent at `i` or before has yet to sweep someone else away after it: they do not wait on each other. */
export function sweepsOn(events: ZoneEvent[], i: number, by: string): boolean {
  for (const ev of events.slice(i + 1)) {
    if (ev.t === "shoved" && ev.id === by) return true;
    if (CAUSES.has(ev.t)) return false;
  }
  return false;
}

/** The units a thing that happened is done by or to: its `id`, `actor` and `target`, whichever it has. */
export function involved(ev: ZoneEvent): string[] {
  const e = ev as { id?: unknown; actor?: unknown; target?: unknown };
  return [e.id, e.actor, e.target].filter((x): x is string => typeof x === "string");
}

/**
 * How long into a forced movement's slide (a `shoved` event) the figure is on the hex `path[along]` of it, in ms: what
 * happens there (an event after it marked `along`) is shown then. From the pace the renderer drives the figure at
 * (render/shoveTiming.ts, which WorldRenderer.knock and fling use too), so it is when the figure really gets there.
 */
export const shoveReaches = (ev: Extract<ZoneEvent, { t: "shoved" }>, along: number): number => shoveReachesMs(ev, along);

/** How long a slide takes to be over, and a beat more for the figure to land: the fall is heard then, and what follows waits for it. */
export const shoveLands = (ev: Extract<ZoneEvent, { t: "shoved" }>): number => shoveReachesMs(ev, (ev.path?.length ?? 1) - 1) + 130;

/**
 * The longest the playback waits for figures to get where they are going (WorldRenderer.whenThere) before it goes
 * on without them: a walk the renderer has fallen far behind on is not waited on for ever.
 */
export const ARRIVE_MAX_MS = 4000;

/** How long the view is given to go over to a hero whose turn begins with something of its own (a Healing Aura), in ms. */
export const BEGIN_PAN_MS = 450;

/** How long the camera is given to pan over to the alarm bell before it is seen to ring, in ms. */
export const BELL_PAN_MS = 500;

/**
 * How long the picture dwells on each thing that happened, in ms. `many`: it is one of several that
 * land together. `next`: what follows, so that going down or catching fire comes on the heels of the blow.
 * `carried`: a roll with no time of its own, for it is shown with a blow, or not at all (rollStrip.ts).
 */
export function dwell(ev: ZoneEvent, many: boolean, next: ZoneEvent | undefined, carried = false): number {
  const follows = (id: string) => !!next && ((next.t === "down" && next.id === id) || (next.t === "condition" && !next.spent && next.target === id));
  switch (ev.t) {
    // Not a thing done: what it tells is seen with what is around it.
    case "changed": return 0;
    case "moved": return Math.min(2400, (ev.path.length * 400) / (gaitOf(ev.via)?.hurry ?? 1));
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
    // Backing away with one hauled along: as long as the walk of its hexes, the user's scrabbling a little hurried.
    case "dragged": return Math.min(2400, (ev.path.length * 400) / (gaitOf(ev.via)?.hurry ?? 1)) + 200;
    case "shoved": return Math.max(ev.flung ? 900 : 400, shoveLands(ev) + 140);
    // Gone in: an enemy is gone as it goes under; a hero is seen all the way under, before they are told down.
    case "sunk": return ev.hauled ? 1000 * pitTime(ev.pit) : 500;
    // The crouch, the leap and the landing: what follows waits for the feet to come down.
    case "jumped": return 700;
    case "blinked": return blinkLookFor(ev).ms;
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

/** How a lit torch is drawn in a hand (figures.ts drawTorch). */
export const TORCH_IN_HAND = { icon: "torch", ref: "torch", rarity: "common" as const };

/** The breath after several have been struck at once, before the next thing is shown. */
export const AFTER_MANY = 340;
/**
 * The time between one leap of a chain of lightning and the next. Longer than what the clock waits between the
 * blows of one use (a hit, a fall and a condition at the most: see dwell), so every leap comes the same time apart.
 */
export const CHAIN_HOP_MS = 360;
/**
 * The pace of turns. A beat as a turn begins, before whoever has it does anything, so it is seen whose it is; and
 * a beat after the last thing done in a turn, before the next begins, so its end is seen too.
 */
export const TURN_BEAT = 520;
export const TURN_END_BEAT = 420;
/**
 * An enemy far from every hero that only walks on its turn (one roused from across the map, on its way) is not
 * waited on: its turn passes in this long, the walk still playing as the next turn begins.
 */
export const MARCH_FAR = 8;
export const MARCH_MS = 260;
/** How long a unit takes over one hex of a walk, as the picture plays it (dwell's own figure for a step). */
export const WALK_MS = 400;

/**
 * How low on the view a shot it frames may be shown (render/fightCamera.ts), from -1 (its bottom edge) to 1 (its
 * top): a little above the fight's own panels along the bottom, where they cross the middle of it (the turn bar,
 * and on a narrow screen the combat log over that). Undefined with nothing to measure.
 */
export function shotFloor(canvas: HTMLCanvasElement | undefined): number | undefined {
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
export function marches(events: ZoneEvent[], where: { id: string; side: string; pos: HexPos; down?: boolean }[]): boolean[] {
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
    const after = nextShown(events, end - 1);
    const alone = last !== ev.id && (!after || after.t === "turn" || after.t === "began" || after.t === "round" || after.t === "fight_end" || (doer(after) !== null && doer(after) !== ev.id));
    if (alone && far(ev.id)) for (let k = i; k < end; k++) out[k] = true;
    last = ev.id;
    i = end;
  }
  // The start of a marcher's turn, with nothing coming of it before it sets off, is part of its march.
  events.forEach((ev, i) => {
    if (ev.t !== "began") return;
    const next = nextShown(events, i);
    if (next && doer(next) === ev.id && out[events.indexOf(next)]) out[i] = true;
  });
  // And what changes with no event of its own, beside a march, is not what the march is waited for.
  events.forEach((ev, i) => {
    if (ev.t === "changed" && out[i - 1]) out[i] = true;
  });
  return out;
}
/** A wave on its way: who sent it from where, when on the playback's timeline, and when it really set off. */
export type Wave = { from: THREE.Vector3; at: number; rolled: Promise<number> };

/** What an attack is called, for its look and sound: an ability's name, or an enemy attack's own. */
/** What a blow or a heal came of, by name: an ability, or a passive of something held (Static Charge, Second Wind). */
/** The colour of each thing thrown, in the air and where it breaks. */
export const THROW_COLOR: Record<Throwable, string> = { healing: "#ff6b6b", poison: "#84cc16", fire: "#ff7a2a", oil: "#8a7f6a", water: "#38bdf8", acid: "#f0e44a", slime: "#65a30d", torch: "#ffb070" };
/** A lifebuoy's red, as it is thrown. */
export const BUOY_COLOR = "#e0443a";

export const blowName = (what: string) =>
  ABILITIES[what]?.name ?? ENEMY_ABILITIES[what]?.name ?? (passiveDef(what) ? passiveDef(what)!.name : Object.hasOwn(TRAITS, what) ? TRAITS[what as GearTrait].name : what);


/**
 * Something great hauled up onto her rail (EnemyDef `climbs`), in the world's units: how far out from the middle of the
 * hexes it comes up on its body's front lies (her rail), and where its body is from there (out, and up), for its arms on
 * her mast to run from.
 */
export const ABOARD_RAIL = 0.9;
export const ABOARD_BODY = { out: 0.8, up: 1.1 };
/** The white of the sea thrown up where something great goes under, or comes up. */
export const SEA_FOAM = "#d8eef5";
/** How far a great arm must have stretched out to what it holds before its coils show round them (WorldRenderer.holdReached). */
export const HOLD_REACHED = 0.95;
