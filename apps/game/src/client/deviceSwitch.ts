// A setting that is on or off, remembered on this device: the shape every switch in Settings.tsx reads and writes
// (get, set, subscribe, so useSyncExternalStore can watch it). Only a switch that is not at its default is stored,
// so changing a default later reaches everyone who never touched it.

export interface DeviceSwitch {
  get(): boolean;
  set(on: boolean): void;
  /** Calls `fn` whenever the setting changes; returns the way to stop. */
  subscribe(fn: () => void): () => void;
}

/**
 * A switch kept in localStorage under `key`. `fallback`: an older key it was once kept under (stored as "1" for on),
 * read only while `key` has never been written, so a renamed setting keeps what the player chose.
 */
export function deviceSwitch(key: string, byDefault: boolean, fallback?: string): DeviceSwitch {
  const read = (): boolean => {
    try {
      const stored = localStorage.getItem(key);
      if (stored !== null) return stored === "1";
      if (fallback && localStorage.getItem(fallback) !== null) return localStorage.getItem(fallback) === "1";
    } catch {
      // Blocked storage: the default.
    }
    return byDefault;
  };
  let on = read();
  const listeners = new Set<() => void>();
  return {
    get: () => on,
    set(next) {
      if (next === on) return;
      on = next;
      try {
        if (on === byDefault) localStorage.removeItem(key);
        else localStorage.setItem(key, on ? "1" : "0");
        if (fallback) localStorage.removeItem(fallback);
      } catch {
        // Private windows and blocked storage: the setting lasts until the page closes.
      }
      for (const fn of listeners) fn();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
