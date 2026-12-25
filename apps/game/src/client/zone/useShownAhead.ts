// What has been done and shown at the click, before the server has answered (zone/ahead.ts): kept in the order sent, put
// right as each answer comes, and taken back when one is refused or never comes at all.

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { type HexPos } from "@heylets/core";
import { onlyWalked, type ZoneEvent } from "@heylets/world";
import { WorldRenderer } from "../render/WorldRenderer";
import { giveUp, settle, type Ahead, type Settled } from "./ahead";

/** How long something shown ahead of the server waits for its answer before it is taken back as lost. */
const AHEAD_WAIT_MS = 6000;

export function useShownAhead(renderer: MutableRefObject<WorldRenderer | null>) {
  /**
   * In the order sent: kept in a ref for the connection's handlers, which must read the newest, and in state for everything drawn from it.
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
  return {
    ahead,
    aheadNow,
    setAhead,
    takeBack,
    strolling,
    /** Show these as well, sent just now. */
    show: (...more: Ahead[]) => setAhead([...aheadNow.current, ...more]),
    /** The server refused the thing sent as `n`: whatever was shown for it is taken back, and the bar has its Action again. */
    refused: (n: number) => {
      const told = settle(aheadNow.current, n, false, []);
      takeBack(told);
      uncut(told.entry, [], false);
      setAhead(told.ahead);
    },
    /** The answer to the thing sent as `n`, with what came of it: what of it stood, for the playing out. */
    answered: (n: number, events: readonly ZoneEvent[]): Settled => {
      const told = settle(aheadNow.current, n, true, events);
      takeBack(told);
      uncut(told.entry, events, true);
      setAhead(told.ahead);
      // Something came of a walk (a band took notice, the ground acted): it is not to be called off part of the way.
      const entry = told.entry;
      if (entry?.kind === "walk" && !onlyWalked(events, entry.unit)) strolling.current.delete(entry.unit);
      return told;
    },
  };
}
export type ShownAhead = ReturnType<typeof useShownAhead>;

/** Answers that will not come are not waited for: the connection dropped, or it has been too long. */
export function useUnanswered({ ahead, aheadNow, setAhead, takeBack }: ShownAhead, status: string) {
  // The connection dropped with answers still owed: they will not come. What was shown for them is taken
  // back, and the state the new connection is sent says where everything really is.
  useEffect(() => {
    if (status === "open" || aheadNow.current.length === 0) return;
    takeBack({ walk: null, recall: giveUp(aheadNow.current) });
    setAhead([]);
  }, [status]);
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
}
