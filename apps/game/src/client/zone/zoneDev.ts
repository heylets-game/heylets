// The bridge between the dev toolbox and the zone on screen. The toolbox
// sits beside every view and knows nothing of what is open; a zone, while
// it is open, registers itself here so the toolbox's Maps tab can send it
// dev actions and arm a tool that takes its next clicks on the map (place
// a group, paint a surface).

import { useSyncExternalStore } from "react";
import type { DevOp, SurfaceKind } from "@heylets/world";

/**
 * A tool that takes clicks on the map until it is put down. `place`: each click puts the one being played straight on that hex (the enemy
 * picked, in the sandbox, if there is one). `strike`: the combat sandbox's enemy ability, armed: the next click aims it.
 */
export type ZoneDevTool = { tool: "spawn"; kinds: string[]; tier?: number } | { tool: "paint"; surface: SurfaceKind | null; wide: boolean } | { tool: "place" } | { tool: "strike"; unit: string; ability: string };

export interface ZoneDevState {
  /** The zone on screen, if there is one. */
  open: { code: string; seed?: string; send(op: DevOp): void } | null;
  tool: ZoneDevTool | null;
  /** The heroes on the map that are yours to play (yourself, and stand-ins), for the Maps tab to change. */
  heroes: KitHero[];
  /** The map's dev switches as they stand, for the Maps tab's checkboxes. */
  flags: ZoneDevFlags;
  /** In the combat sandbox, the enemy being played (clicked on the map), by id: drawn ringed on the map. */
  picked: string | null;
  /** The sandbox's enemy abilities reach anywhere: no range or line of sight asked. */
  anywhere: boolean;
  /**
   * The open sea pushed to one kind of weather's (render/seaState.ts SEA_STATES), whatever the sky is doing: for
   * seeing a ship in heavy seas. Null: the sea the weather makes. This viewer's alone (WorldRenderer.pushSea).
   */
  sea: "fair" | "overcast" | "rain" | "storm" | null;
  /**
   * Every voyage is over as soon as it is open: she is through her stretch at once (DevOp `through`), and where she was
   * bound for, landfall is made there straight away (Voyage.tsx). This viewer's, remembered on this device (setDevSwitch).
   */
  skipVoyages: boolean;
  /**
   * The logbook opened on a map lets the hero's class ability slots and passives be changed, as in the Harbor. A change
   * reaches the map as the hero is read again (outside a fight, and not for a hero given a dev kit). This viewer's,
   * remembered on this device (setDevSwitch).
   */
  slotsOnMap: boolean;
}


export interface ZoneDevFlags {
  aiOff: boolean;
  undying: boolean;
  /** No squid or boarders on a voyage (ZoneState calmSea). */
  calmSea: boolean;
  timerOff: boolean;
  heroesIdle: boolean;
  sandbox: boolean;
}

export const NO_FLAGS: ZoneDevFlags = { aiOff: false, undying: false, calmSea: false, timerOff: false, heroesIdle: false, sandbox: false };

export interface KitHero {
  id: string;
  name: string;
  classId: string;
  level: number;
  /** The weapon in hand, by id, if it is one of the class weapons. */
  weapon?: string;
  abilities: string[];
}

/** The viewer's own switches, each remembered on this device under its key. */
const SWITCH_KEYS = { skipVoyages: "gq.dev.skipVoyages", slotsOnMap: "gq.dev.slotsOnMap" } as const;
type DevSwitch = keyof typeof SWITCH_KEYS;
/** A switch of this viewer's, remembered on this device. */
const recall = (key: string): boolean => {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
};
const remember = (key: string, on: boolean) => {
  try {
    if (on) localStorage.setItem(key, "1");
    else localStorage.removeItem(key);
  } catch {
    // Blocked storage: it lasts until the page is closed.
  }
};

let state: ZoneDevState = { open: null, tool: null, heroes: [], flags: NO_FLAGS, picked: null, anywhere: false, sea: null, skipVoyages: recall(SWITCH_KEYS.skipVoyages), slotsOnMap: recall(SWITCH_KEYS.slotsOnMap) };
const listeners = new Set<() => void>();

export function setZoneDev(next: Partial<ZoneDevState>): void {
  state = { ...state, ...next };
  for (const tell of listeners) tell();
}

// Escape puts an armed tool down rather than opening the game's menu. Listened for as this module loads, ahead of
// the menu's own listener on the same target, so stopping it here keeps the menu shut.
if (typeof window !== "undefined") {
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape" || !state.tool) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      setZoneDev({ tool: null });
    },
    true,
  );
}

/** Turn one of the viewer's own switches (SWITCH_KEYS) on or off, and remember it on this device. */
export function setDevSwitch(name: DevSwitch, on: boolean): void {
  remember(SWITCH_KEYS[name], on);
  setZoneDev({ [name]: on });
}

export function useZoneDev(): ZoneDevState {
  return useSyncExternalStore(
    (tell) => {
      listeners.add(tell);
      return () => listeners.delete(tell);
    },
    () => state,
  );
}
