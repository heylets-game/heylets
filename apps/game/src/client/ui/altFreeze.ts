// Holding Alt keeps a tooltip or card up. What a hover panel shows is whatever the pointer is over just now; with Alt
// held the panel instead stays as it was when the key went down, whatever the pointer does, so the player can move
// onto it and scroll it (an Alt view can be long: AltMore). Let go, and the pointer's own say is back at once.
//
// Anything with a hover panel uses it the same way: pass the hover state through `useAltFrozen`, draw the panel from
// the value it hands back, and give the panel `frozenClass(frozen)` (it takes the pointer, scrolls and is kept off the
// map's wheel: altFreeze.css) and `onWheel={keepWheel}`.

import type { WheelEvent } from "react";
import { useRef } from "react";
import { useHeldKey } from "../heldKey";
import "./altFreeze.css";

/**
 * `value` (what a panel is to show: its hover state, or the card itself), or while Alt is held the value it had when
 * the key went down. Pressed with nothing showing (`null` or `undefined`) nothing is kept, and the panel goes on
 * following the pointer. `frozen`: whether the value is being kept.
 */
export function useAltFrozen<T>(value: T): { value: T; frozen: boolean } {
  const held = useHeldKey("Alt");
  const kept = useRef<{ value: T } | null>(null);
  if (!held) kept.current = null;
  else if (!kept.current && value != null) kept.current = { value };
  return kept.current ? { value: kept.current.value, frozen: true } : { value, frozen: false };
}

/** The class for a panel that is being kept (altFreeze.css): the pointer can be put on it, and it scrolls. */
export const frozenClass = (frozen: boolean): string => (frozen ? "alt-frozen" : "");

/** For a panel's `onWheel`: turning the wheel over it scrolls it and goes no further (not on to the map's zoom). */
export const keepWheel = (e: WheelEvent): void => e.stopPropagation();
