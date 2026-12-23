// The shown state: everything about a map that is drawn, as it stood at one moment of what is being played out.
//
// The server answers an action with where everything ended up and the events that got it there. The screen plays the
// events out one at a time, so for a while what is on it is behind the truth. All of what is drawn is read from a
// `Shown`, moved on by each event as that event is seen (applyEvent), and never from the truth: see docs/shown-state.md.

import type { Poi } from "../map";
import type { Encounter, GroundSurface, LootSpot, Unit, Weather, ZoneView } from "./types";

export interface Shown {
  units: Unit[];
  surfaces: Record<string, GroundSurface>;
  weather: Weather[];
  /** Torches lying lit on the ground, by hex. */
  lights: NonNullable<ZoneView["lights"]>;
  /** Which bands have noticed the party. */
  groups: ZoneView["groups"];
  encounter: Encounter | null;
  loot: LootSpot[];
  /** Who in the fight the dark hides. */
  dark: string[];
  pois: Poi[];
}

/** What is drawn of a state, once all that led to it has been seen. It shares the state's own objects: clone it before changing it. */
export const shownOf = (view: ZoneView): Shown => ({
  units: view.units,
  surfaces: view.surfaces,
  weather: view.weather ?? [],
  lights: view.lights ?? {},
  groups: view.groups,
  encounter: view.encounter,
  loot: view.loot ?? [],
  dark: view.dark ?? [],
  pois: view.map.pois,
});
