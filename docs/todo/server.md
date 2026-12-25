# Server

- A hero's presence on a map (`clearPresence` in `apps/game/src/server/zones.ts`) is not cleared again if the database is
  away when they are seen off: the row stays until they next enter the Harbor, or 12 hours. Until then the crew list shows
  them out there, and changing their abilities or retiring them is refused. Have the zone room's alarm try it again.
- `webSocketClose` in `apps/game/src/server/zone-room.ts` rejects if a vote is open while the database is away
  (`settleVote` loads the zone). The alarm counts the vote again, so it is only a logged error.
