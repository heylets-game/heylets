// The bridge between the dev toolbox's Animations tab and the fight on screen. The toolbox sits beside every view
// and knows nothing of what is open; a zone, while it is on screen, registers what it can play here, and the tab
// lists every ability's move and every condition's look (render/moves, render/conditions) and plays them on
// request. All of it is visual: nothing is sent to the server and the rules are not touched.

import { useSyncExternalStore } from "react";

/** What the zone on screen can play on request. */
export interface FxDevHandle {
  /** What an animation would be played on now, in words: your hero, the last hex the pointer was over, and the enemies there. */
  aim(): string;
  /** Play an ability's move from your hero at the last hex hovered (and on whoever stands in what it covers). Says what happened. */
  playMove(abilityId: string): string;
  /** Put a condition's look on the unit at the last hex hovered (your hero if none there), with `stacks`. Says what happened. */
  applyLook(kind: string, stacks: number): string;
  /** Take a condition's look off that unit. */
  removeLook(kind: string): string;
  /** Take every look put on by hand away. */
  clearLooks(): string;
}

let handle: FxDevHandle | null = null;
const listeners = new Set<() => void>();

/** A zone offers what it can play (or, on closing, null). */
export function setFxDev(next: FxDevHandle | null): void {
  handle = next;
  for (const tell of listeners) tell();
}

export function useFxDev(): FxDevHandle | null {
  return useSyncExternalStore(
    (tell) => {
      listeners.add(tell);
      return () => listeners.delete(tell);
    },
    () => handle,
  );
}
