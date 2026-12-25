// The card that rides beside the pointer over the map: what a step there would cost, why there is no way, or what to
// click next for something aimed in two clicks.

import { useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import { type ReactNode } from "react";
import { posKey, type HexPos } from "@heylets/core";
import { type ZoneState, SURFACE_INFO, courseFor, moveLeft, zoneReach, type Budget, type Unit, type ZoneView as ZoneViewState } from "@heylets/world";
import { uiZoom } from "../uiScale";
import { moveTipFor, type Pick } from "./aiming";

interface Stepping {
  mount: RefObject<HTMLDivElement | null>;
  state: ZoneViewState | null;
  z: ZoneState | null;
  enc: ZoneViewState["encounter"] | null;
  /** Who walks (the one being played, or the combat sandbox's enemy), with what they have left to walk on, and whether they may now. */
  mover: Unit | undefined;
  moverBudget: Budget | undefined;
  moverTurn: boolean;
  /** Something is being aimed or placed: a click is no walk. */
  picking: boolean;
  pick: Pick | null;
  hover: HexPos | null;
  reach: ReturnType<typeof zoneReach>;
  /** What to click next, when there is something to say of it here. */
  hint: ReactNode;
}

export function useStepCard({ mount, state, z, enc, mover, moverBudget, moverTurn, picking, pick, hover, reach, hint }: Stepping) {
  /** Moved by hand, so the whole view is not drawn again for every pixel. */
  const cursor = useRef<HTMLDivElement>(null);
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
  const place = (e: { clientX: number; clientY: number; target: EventTarget; pointerType: string }) => {
    if (!mount.current?.contains(e.target as Node) || (e.target as Element).tagName !== "CANVAS") return;
    cursorAt.current = { x: e.clientX, y: e.clientY, finger: e.pointerType === "touch" };
    layCursor();
  };
  /** Where the card goes: under a mouse's pointer, over a finger (which would cover it), and always on the screen whole. */
  const cursorAt = useRef<{ x: number; y: number; finger: boolean } | null>(null);
  const layCursor = () => {
    const el = cursor.current;
    const at = cursorAt.current;
    if (!el) return;
    el.style.visibility = at ? "" : "hidden";
    if (!at) return;
    const box = el.getBoundingClientRect();
    const x = at.finger ? at.x - box.width / 2 : at.x + 18;
    const y = at.finger ? at.y - box.height - 44 : at.y + 14;
    // The view is zoomed by the UI scale: screen pixels are turned back into its own.
    const zoom = uiZoom();
    el.style.transform = `translate(${Math.max(6, Math.min(innerWidth - box.width - 6, x)) / zoom}px, ${Math.max(6, Math.min(innerHeight - box.height - 6, y)) / zoom}px)`;
  };
  const moveTip = useMemo(() => moveTipFor({ state, enc, mover, moverBudget, moverTurn, picking, hover, reach, far }), [state, enc, mover, moverBudget, moverTurn, picking, hover, reach, far]);
  // What it says has changed, and its size with it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(layCursor, [moveTip, pick, hover]);
  const card = (
    <div ref={cursor} className={`zone-cursor ${moveTip || hint ? "" : "off"} ${moveTip && (moveTip.none || moveTip.beyond || moveTip.taken) ? "bad" : ""}`} aria-hidden>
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
      {/* (By finger it is with the aim's buttons, in reach and always in sight.) */}
      {!moveTip && hint && <span className="zone-cursor-note">{hint}</span>}
    </div>
  );
  /** The card goes to no place at all: what is pointed at was not pointed at with the pointer. */
  const unplace = () => {
    cursorAt.current = null;
  };
  return { moveTip, card, place, unplace };
}
