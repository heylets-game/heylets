// The updates from the server on their way to the screen: what is being played out, what waits its turn behind it, and
// what each has still to show. How one is played out is zone/playOut.tsx.

import { useEffect, useRef, type MutableRefObject } from "react";
import { shownOf, type Shown, type ZoneEvent } from "@heylets/world";
import type { HandOver } from "../render/fx/handOver";
import { asides, type Playback } from "./playback";
import { BACKLOG_MAX, paceBehind, waitsItsTurn, type Queued } from "./playHelpers";
import { playOut, type PlayCtx } from "./playOut";

export function usePlayedOut(shownNow: MutableRefObject<Shown | null>) {
  const names = useRef(new Map<string, string>());
  /** What goes on beside it, in time with the figures (zone/playback.ts). */
  const beside = useRef(asides());
  /** The update being played out (zone/playback.ts): its clock stops while a blow is on its way. */
  const playing = useRef<Playback | null>(null);
  /** Moves waiting to give way to what they leave on the ground (zone/playOut.tsx). */
  const handOvers = useRef(new Set<HandOver>());
  const settled = useRef<Shown | null>(null);
  /** The events of the update being played out, its last step (the picture it ends on) still to come; false: none is. */
  const replaying = useRef<false | readonly ZoneEvent[]>(false);
  /** Updates that came while another was being played out, in the order they came: each is played out in turn (playNext). */
  const backlog = useRef<Queued[]>([]);
  /** Units with a move still to be shown from the update being played out: nothing is shown ahead for them until it has been. */
  const owed = useRef(new Set<string>());
  /**
   * The walks and leaps of the update being played out that the renderer has not been given yet, in order. If the
   * playback is cut short (another update arrives), they are given to it then: a unit whose picture is moved to
   * where it ended with no walk to get there is seen to jump across the map.
   */
  const unwalked = useRef(new Set<() => void>());
  useEffect(
    () => () => {
      beside.current.drop(true);
      playing.current?.stop();
      backlog.current = [];
    },
    [],
  );
  /** Take in an update: play it out now, or have it wait for the one being shown. */
  const take = ({ next, events, prev, told }: Queued, play: PlayCtx) => {
    // An update with nothing to show (a pack sent again, someone away or back) does not wait its turn: it is where
    // the picture ends up once the one being shown has played out (its last step takes settled.current).
    if (events.length === 0 && !told && replaying.current && backlog.current.length === 0) {
      settled.current = shownOf(next);
      return;
    }
    // In a fight, one that comes while another is being shown waits for it to finish (playNext), and the one being
    // shown goes a little faster for each waiting: turns are seen one after another. Out of one, nothing waits its
    // turn (a group walking together is a walk each, and all set off at once): each cuts short the one before, as
    // does each when too many are behind, or in a hidden tab that draws nothing; only the last is played out in full.
    const waits = waitsItsTurn({ next, prev }, shownNow.current, replaying.current);
    backlog.current.push({ next, events, prev, told });
    if (!replaying.current || !waits || document.hidden || backlog.current.length > BACKLOG_MAX) {
      while (backlog.current.length > 0) playOut(backlog.current.shift()!, play);
    } else playing.current?.rate(paceBehind(backlog.current.length));
  };
  return { names, playing, owed, take, queue: { names, asides: beside, playing, handOvers, settled, replaying, backlog, owed, unwalked } };
}
