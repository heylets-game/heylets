// The ways off a map: by its landing (walked up to and gone through), from the menu, by fleeing the fight first, or by
// the crew letting it go. And where in the Harbor each of them comes out.

import { useEffect, useRef, useState } from "react";
import { hexDistance, type HexPos } from "@heylets/core";
import { HARBOR_CAVE, HARBOR_SHIP, zoneCleared, type ZoneView as ZoneViewState } from "@heylets/world";
import { api } from "../api";
import { asState } from "./viewShared";
import { confirmAbandon } from "../abandonMap";

export type CrewPlaces = Awaited<ReturnType<typeof api.crewPlaces>>["members"];

interface Leaving {
  code: string;
  state: ZoneViewState | null;
  /** The hero of yours being played, where they stand, and whether they are in a fight. */
  selfId: string;
  ownAt: HexPos | undefined;
  inFight: boolean;
  /** Whether the one being played (them, or a creature of theirs) is in a fight, and is seen to be. */
  fighting: boolean;
  shownFighting: boolean;
  /** Everything done has been answered by the server. */
  settled: boolean;
  /** What the server last refused, if anything. */
  error: string | null;
  crew: CrewPlaces;
  isMine(id: string): boolean;
  onLeave(): void;
  /** Put abandoning the map to the crew on it. */
  ballot(): void;
  /** Whether this unit is still on the way: the walk is being played, or is waiting its turn to be. */
  stillWalking(unit: string): boolean;
}

/** How long a leave asked for mid-fight waits for the Flee before it is given up. */
const LEAVING_WAIT_MS = 6000;

export function useLeaving({ code, state, selfId, ownAt, inFight, fighting, shownFighting, settled, error, crew, isMine, onLeave, ballot, stillWalking }: Leaving) {
  /** The landing (the longboat) clicked from further off than beside it: the hero is walking up to it, and leaves once there. Its hex. */
  const gateNext = useRef<HexPos | null>(null);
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
  /**
   * Abandon this map: asked first. Alone on it, that is done at once; with crewmates here, it is put to a vote of the crew
   * on the map (the room counts it: vote.ts), and carrying it takes everyone home (useZone `onAbandoned`).
   */
  const abandonHere = async () => {
    // Who is here is asked afresh (the list kept is up to a few seconds old): it decides whether this is a vote or done at once.
    const here = await api.crewPlaces().then((r) => r.members, () => crew);
    const others = here.some((m) => m.zone?.code === code && m.id !== selfId && !isMine(m.id));
    if (await confirmAbandon(state?.options.name ?? `Map ${code}`, others)) ballot();
  };
  // Walked up to the landing to leave by it: once beside it and standing still (and the walk answered), away,
  // with nothing more to click. A fight breaking out calls it off, and so does any other click on the map.
  const leaveNow = useRef(leave);
  leaveNow.current = leave;
  useEffect(() => {
    const gate = gateNext.current;
    if (!gate || !state || !ownAt) return;
    if (inFight) return void (gateNext.current = null);
    if (!settled || hexDistance(ownAt, gate) > 1) return;
    const you = selfId;
    const through = () => {
      if (gateNext.current !== gate) return clearInterval(tick);
      // Still on the way: the walk is being played, or is waiting its turn to be.
      if (stillWalking(you)) return;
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
  }, [ownAt?.q, ownAt?.r, inFight, settled]);
  /**
   * Going somewhere from the middle of a fight (off the map, or to a crewmate): the hero flees it first, and
   * goes once the server has them out of it, or stays if it says no. Nobody leaves a hero behind in a fight.
   * It is meant for that moment only: if they are not out of it soon after (an enemy came close enough to draw
   * them straight back in), it is dropped, and does not go off whenever the fight happens to end.
   */
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  useEffect(() => {
    if (!leaving) return;
    // (Once out of it, and seen to be: getting away is played out before the map is left.)
    if (!fighting && !shownFighting) {
      setLeaving(null);
      leaving.go();
    } else if (error) setLeaving(null);
  }, [leaving, fighting, shownFighting, error]);
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setLeaving(null), LEAVING_WAIT_MS);
    return () => clearTimeout(t);
  }, [leaving]);

  return {
    leave,
    abandonHere,
    /** Leave on getting to the landing at this hex, or (null) no longer. */
    leaveOnArrival: (gate: HexPos | null) => void (gateNext.current = gate),
    /** The crew has let the map go: there is nothing to sail back out to. */
    letGone: () => void (letGo.current = true),
    /** Go once out of the fight: the caller flees it. */
    goOnceOut: (go: () => void) => setLeaving({ go }),
  };
}
