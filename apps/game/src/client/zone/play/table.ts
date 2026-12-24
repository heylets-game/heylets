// How each event is shown, by its type. A new event in ZoneEvent does not compile until it has its handler here.

import { blows } from "./blows";
import { ground } from "./ground";
import { loot } from "./loot";
import type { Handlers } from "./playing";
import { turns } from "./turns";
import { used } from "./used";
import { walking } from "./walking";

/** For an event with nothing of its own to show: the picture moving on by it is all there is to see. */
const quiet = () => {};

export const HANDLERS: Handlers = {
  ...walking,
  ...used,
  ...blows,
  ...ground,
  ...turns,
  ...loot,
  // A turn beginning is paced by the loop (zone/playOut.tsx), and what its start does is told by events of its own.
  began: quiet,
  changed: quiet,
  // What only happens on a voyage, which plays its own (zone/Voyage.tsx onEvents).
  harpooned: quiet,
  steered: quiet,
  hull_struck: quiet,
  cleared_body: quiet,
  blew_up: quiet,
  boarded: quiet,
  cannon: quiet,
  patched: quiet,
  blasted: quiet,
  voyage_over: quiet,
};
