// A step of the rules as a client is sent it, for playing out without a server: the scenes here, and the playback's tests.

import { eventsSent, hiddenEnemies, zoneView, type ZoneEvent, type ZoneState, type ZoneView } from "@heylets/world";
import { VIEWER, type Seen } from "../../../../packages/world/src/test/replay";
import type { Queued } from "../../src/client/zone/playHelpers";

export type { Queued };

/** One step of a fight as the client is given it. */
export function makeQueued({ before, after, events }: Seen): Queued {
  const view = (state: ZoneState) => {
    const hidden = hiddenEnemies(state);
    return { hidden, view: JSON.parse(JSON.stringify(zoneView(state, VIEWER, hidden))) as ZoneView };
  };
  const next = view(after);
  return { next: next.view, prev: view(before).view, events: JSON.parse(JSON.stringify(eventsSent(after, next.hidden, events))) as ZoneEvent[], told: null };
}
