// What is in hand out of the bag, and what the pointer is on: lifting a thing with a click or a drag, carrying it after
// the pointer, where on a grid it would be set down, and letting go of it. A finger, which has no hover, reads a thing's
// card by pressing and holding it.

import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { PACK_COLS, PACK_ROWS, type Slot, type Charter } from "@heylets/world";
import { under, type Spot } from "../ui/packLayout";
import { type Stack } from "../ui/Slots";
import { uiZoom } from "../uiScale";
import { countKey, firstKey, shapeOf, type Held, type Point, type Verdict, type Zone } from "./things";
import { gridCell } from "./PackGrid";
import { type BagContents } from "./useContents";

/**
 * On a touchscreen a thing dragged rides this far above the fingertip (in CSS pixels, beyond half its own height),
 * so the finger does not hide it or the outline of where it will go.
 */
const FINGER_LIFT = 30;
/** How far a press has to travel before it is a drag and not a tap: a fingertip wobbles more than a mouse. */
const DRAG_START = { mouse: 6, touch: 10 };
/** A finger has no hover: a thing pressed this long (ms) opens its card over the whole screen, until it is closed. */
const HOLD_TO_READ = 300;

/** What letting go does where it is not a grid's own business: over the figure, a tab of the town chest with no squares, a party member, the atlas's slot. */
interface LetGo {
  onSlot(): void;
  onTown(): void;
  onParty(to: string, thing: Stack, from: Held["from"]): void;
  onCharter(stone: Charter): void;
}

/** `bu`: the bag's own squares, in CSS pixels. */
export function useInHand({ bag, bu, unequip }: { bag: BagContents; bu: number; unequip(id: number): void }) {
  const { wornStacks, stacksOf, layoutOf, shapesOf, rememberIn, moveIn, moveOut, rules, kept, packHeld, chestRows } = bag;
  /** What is in hand: lifted out of the pack or the chest, or off the figure. */
  const [held, setHeld] = useState<Held | null>(null);
  const [hover, setHover] = useState<{ zone: Zone | "worn" | "theirs"; key: string } | null>(null);
  const hoverNow = useRef(hover);
  hoverNow.current = hover;
  /** Whether the pointer now on the screen is a finger, whose card waits for a press and hold. */
  const finger = useRef(false);
  /** The thing a finger pressed and held: its card, over the whole screen, until its X is tapped. */
  const [sheet, setSheetState] = useState<{ zone: Zone | "worn" | "theirs"; key: string } | null>(null);
  /** The card was opened by the press still under way: its lift is not a tap on the thing. */
  const sheetByPress = useRef(false);
  const setSheet = (open: typeof sheet) => {
    sheetByPress.current = !!open;
    setSheetState(open);
  };
  const holdTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The square under the pointer, and which grid it is in. */
  const [cell, setCell] = useState<(Spot & { zone: Zone }) | null>(null);
  const float = useRef<HTMLDivElement>(null);
  /** A press on a thing that may turn into a drag: where it began, and whether it has moved far enough to count. */
  const press = useRef<{ stack: Stack; from: Held["from"]; x: number; y: number; dragging: boolean } | null>(null);
  /** The newest of the handlers a release calls, so the window's listeners need not be re-made every render: the screen fills these in as it is drawn. */
  const letGo = useRef<LetGo>({ onSlot: () => undefined, onTown: () => undefined, onParty: () => undefined, onCharter: () => undefined });
  const setDownNow = useRef<(at: Point) => void>(() => undefined);

  // A finger reads a thing's card by pressing and holding it: the card opens over the whole screen, and stays open
  // until its X is tapped. The thing stays where it lies (the lift is not a tap). A quick tap picks it up, as a click
  // does, with no card.
  useEffect(() => {
    // Heard before any element's own handlers: a finger's hover, set as it lands, is not shown until it has held.
    const over = (e: PointerEvent) => {
      finger.current = e.pointerType === "touch";
    };
    const down = (e: PointerEvent) => {
      over(e);
      clearTimeout(holdTimer.current);
      if (finger.current) holdTimer.current = setTimeout(() => !press.current?.dragging && hoverNow.current && setSheet(hoverNow.current), HOLD_TO_READ);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      clearTimeout(holdTimer.current);
      if (!sheetByPress.current) return;
      sheetByPress.current = false;
      setHover(null);
      press.current = null;
      // The lift would otherwise count as a tap on the thing, and pick it up.
      const swallow = (ev: MouseEvent) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", swallow, { capture: true }), 0);
    };
    // A long press is a right click to some phones: on a thing it is only the press that reads its card.
    const menu = (e: MouseEvent) => {
      if (!finger.current || !(e.target as Element | null)?.closest?.(".pack-item, .doll-slot, .town-place")) return;
      e.preventDefault();
      e.stopPropagation();
    };
    addEventListener("pointerover", over, { capture: true });
    addEventListener("pointerdown", down, { capture: true });
    addEventListener("pointerup", up, { capture: true });
    addEventListener("pointercancel", up, { capture: true });
    addEventListener("contextmenu", menu, { capture: true });
    return () => {
      clearTimeout(holdTimer.current);
      removeEventListener("pointerover", over, { capture: true });
      removeEventListener("pointerdown", down, { capture: true });
      removeEventListener("pointerup", up, { capture: true });
      removeEventListener("pointercancel", up, { capture: true });
      removeEventListener("contextmenu", menu, { capture: true });
    };
  }, []);

  // What is in hand follows the pointer.
  useEffect(() => {
    /** Where a thing dragged is: on the pointer, or, dragged by a finger, held up above it where it can be seen. */
    const aimAt = (e: PointerEvent, s: Stack): Point =>
      e.pointerType !== "touch" ? e : { clientX: e.clientX, clientY: e.clientY - ((shapeOf(s).h * bu) / 2 + FINGER_LIFT) * uiZoom() };
    /** The square under a finger, found here: a touch goes on being sent to the thing it first pressed, so no grid hears it move. */
    const touchCell = (at: Point) => {
      const grid = document.elementFromPoint(at.clientX, at.clientY)?.closest<HTMLElement>(".pack-grid-2");
      const zone = grid?.dataset.zone;
      const spot = grid && (zone === "pack" || zone === "chest") ? gridCell(grid, at.clientX, at.clientY) : null;
      setCell((was) => (!spot ? null : was && was.zone === zone && was.x === spot.x && was.y === spot.y ? was : { ...spot, zone: zone as Zone }));
    };
    const move = (e: PointerEvent) => {
      const p = press.current;
      // A press that has travelled a little is a drag: the thing comes up off the grid.
      if (p && !p.dragging && Math.hypot(e.clientX - p.x, e.clientY - p.y) > DRAG_START[e.pointerType === "touch" ? "touch" : "mouse"]) {
        p.dragging = true;
        lift(p.stack, p.from, aimAt(e, p.stack));
      }
      const carried = p?.dragging ? p.stack : held?.stack;
      if (!carried) return;
      const at = p?.dragging ? aimAt(e, carried) : e;
      if (e.pointerType === "touch") touchCell(at);
      if (!float.current) return;
      const z = uiZoom();
      float.current.style.left = `${at.clientX / z}px`;
      float.current.style.top = `${at.clientY / z}px`;
    };
    const up = (e: PointerEvent) => {
      const p = press.current;
      press.current = null;
      if (!p?.dragging) return;
      // Let go over a grid or a slot and it is set down there; anywhere else and it goes back.
      const at = aimAt(e, p.stack);
      const under = document.elementFromPoint(at.clientX, at.clientY);
      const slot = under?.closest<HTMLElement>(".doll-slot")?.dataset.slot as Slot | undefined;
      if (slot) letGo.current.onSlot();
      else if (under?.closest(".pack-grid-2")) setDownNow.current(at);
      else if (under?.closest("[data-town-drop]")) letGo.current.onTown();
      else if (under?.closest("[data-party-drop]")) {
        // Out of the pack onto a party member's box, or their card on the view: theirs now.
        letGo.current.onParty(under.closest<HTMLElement>("[data-party-drop]")!.dataset.partyDrop!, p.stack, p.from);
        setHeld(null);
      } else {
        // A charter let go over the slot of a place on the atlas goes into it.
        if (p.stack.t === "stone" && under?.closest("[data-stone-slot]")) letGo.current.onCharter(p.stack.stone);
        setHeld(null);
      }
      // The release would otherwise count as a click on whatever is under it.
      const swallow = (ev: MouseEvent) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", swallow, { capture: true }), 0);
    };
    // A charter picked up (not dragged) and then clicked onto the atlas's slot goes into it, too.
    const click = (e: MouseEvent) => {
      // Something picked up out of the pack and clicked onto a party member's box or card goes to them.
      const box = held && e.target instanceof Element ? e.target.closest<HTMLElement>("[data-party-drop]") : null;
      if (box && held) {
        e.stopPropagation();
        e.preventDefault();
        letGo.current.onParty(box.dataset.partyDrop!, held.stack, held.from);
        setHeld(null);
        return;
      }
      if (held?.stack.t !== "stone" || !(e.target instanceof Element) || !e.target.closest("[data-stone-slot]")) return;
      e.stopPropagation();
      e.preventDefault();
      letGo.current.onCharter(held.stack.stone);
      setHeld(null);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
    addEventListener("click", click, { capture: true });
    return () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
      removeEventListener("click", click, { capture: true });
    };
  }, [held, bu]);
  // A thing in hand that is no longer where it was lifted from (sold, stowed, traded away, its chest shut) is let go of.
  useEffect(() => {
    if (!held) return;
    const from = held.from === "worn" ? wornStacks : stacksOf(held.from);
    if (!from.some((s) => s.key === held.stack.key)) setHeld(null);
  });
  const lift = (stack: Stack, from: Held["from"], e: Point) => {
    setHeld({ stack, from });
    setHover(null);
    clearTimeout(holdTimer.current);
    setSheet(null);
    // Put the picture under the pointer at once, before it next moves.
    requestAnimationFrame(() => {
      if (!float.current) return;
      const z = uiZoom();
      float.current.style.left = `${e.clientX / z}px`;
      float.current.style.top = `${e.clientY / z}px`;
    });
  };

  // Where the thing in hand would be set down: centred on the pointer's square, kept inside that grid.
  const heldShape = held ? shapeOf(held.stack) : null;
  const aim = (() => {
    if (!held || !heldShape || !cell) return null;
    const z = cell.zone;
    const rows = z === "chest" ? chestRows : PACK_ROWS;
    const at = { x: Math.max(0, Math.min(PACK_COLS - heldShape.w, cell.x - Math.floor((heldShape.w - 1) / 2))), y: Math.max(0, Math.min(rows - heldShape.h, cell.y - Math.floor((heldShape.h - 1) / 2))) };
    const across = held.from !== z;
    // Coming from elsewhere it is a newcomer here, whatever shares its name: nothing under it is "itself".
    const hits = under(shapesOf(z), layoutOf(z).spots, across ? { ...heldShape, key: "" } : heldShape, at.x, at.y);
    const verdict: Verdict =
      heldShape.h > rows ? "bad"
      // Within a grid a thing may change places with one other (not a decoration, which stays put).
      : !across ? (hits.length === 0 ? "ok" : hits.length === 1 && !hits[0].startsWith("decor:") ? "swap" : "bad")
      : hits.length > 0 ? "bad"
      // Off the figure it goes into the pack; between the grids there has to be the room on the other side.
      : held.from === "worn" ? (z === "pack" ? "ok" : "bad")
      : z === "chest" ? (rules.inProblem(held.stack) ? "bad" : "ok")
      : rules.outProblem(held.stack) ? "bad" : "ok";
    return { zone: z, at, hits, verdict };
  })();
  const targetIn = (z: Zone) => (aim && aim.zone === z && heldShape ? { at: aim.at, w: heldShape.w, h: heldShape.h, verdict: aim.verdict } : null);

  const setDown = (e: Point) => {
    if (!held || !aim || aim.verdict === "bad") return;
    const { zone, at, hits } = aim;
    const s = held.stack;
    if (held.from === "worn") {
      rememberIn("pack", { [s.key]: at });
      setHeld(null);
      if (s.t === "gear") void unequip(s.item.id);
    } else if (held.from === zone) {
      if (aim.verdict === "swap") {
        const other = stacksOf(zone).find((o) => o.key === hits[0])!;
        rememberIn(zone, { [s.key]: at }, [other.key]);
        lift(other, zone, e);
      } else {
        rememberIn(zone, { [s.key]: at });
        setHeld(null);
      }
    } else {
      // Across to the other grid: it lies where it was put, if it is a thing of its own or the first of its kind there.
      if (s.t === "gear") rememberIn(zone, { [s.key]: at });
      else if ((s.t === "mat" || s.t === "stone") && !(zone === "chest" ? kept : packHeld)[countKey(s)]) rememberIn(zone, { [firstKey(s)]: at });
      setHeld(null);
      if (zone === "chest") moveIn(s);
      else moveOut(s);
    }
  };
  setDownNow.current = setDown;

  /** What a grid needs to hear from the things on it. */
  const gridHandlers = (zone: Zone) => ({
    onCell: (at: Spot | null) => setCell((was) => (at ? (was?.zone === zone && was.x === at.x && was.y === at.y ? was : { ...at, zone }) : was?.zone === zone ? null : was)),
    onSetDown: setDown,
    onHover: (key: string | null) => setHover(key ? { zone, key } : null),
    onPress: (s: Stack, e: Point) => { press.current = { stack: s, from: zone, x: e.clientX, y: e.clientY, dragging: false }; },
    onPick: (s: Stack, e: Point) => lift(s, zone, e),
  });
  const putBack = (e: ReactMouseEvent) => {
    if (!held) return;
    e.preventDefault();
    setHeld(null);
  };

  return { held, setHeld, hover, setHover, finger, sheet, setSheet, float, press, lift, heldShape, targetIn, letGo, gridHandlers, putBack };
}
export type InHand = ReturnType<typeof useInHand>;
