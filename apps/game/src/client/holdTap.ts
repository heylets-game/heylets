// "Hold to confirm in fights": on a touch screen, a quick tap on a hex in a
// fight only shows where it would take you, and holding a finger still on it
// for a moment is what moves or acts. So the map can be dragged about without
// a stray tap walking your hero off. Off until chosen; remembered on this device.
//
// With it off, whatever is aimed in a fight (or goes off at once from the bar) still never goes unseen: holding a
// finger down shows what it would do, letting go does it, and sliding off calls it off. On the map a quick tap is the
// same thing done fast: it acts. On the bar, what goes off at once has to be held first (SEEN_MS), and a slot's card
// is up only while the slot is held (ui/Hud.tsx).

/**
 * What a finger's press does in a fight: "tap" acts on any tap; "release" shows while it is down and acts on letting
 * go; "hold" acts by itself once held long enough ("Hold to confirm in fights").
 */
export type FingerPress = "tap" | "release" | "hold";

/** How long a finger rests on a slot of the bar before its card shows, and before letting go of one that goes off at once uses it. */
export const SEEN_MS = 200;

const KEY = "gq.holdTap";

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

let current = read();
const listeners = new Set<() => void>();

export const holdTap = {
  get: () => current,
  set(next: boolean) {
    if (next === current) return;
    current = next;
    try {
      if (next) localStorage.setItem(KEY, "1");
      else localStorage.removeItem(KEY);
    } catch {
      // Private windows and blocked storage: the setting lasts until the page closes.
    }
    for (const fn of listeners) fn();
  },
  /** Calls `fn` whenever the setting changes; returns the way to stop. */
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

/** Whether this device has a touch screen, for offering the setting at all. */
export function touchScreen(): boolean {
  try {
    return navigator.maxTouchPoints > 0 || matchMedia("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}
