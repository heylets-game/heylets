// Letting go of a map the crew has begun, from anywhere that offers it (the map's game menu, the Harbor's, the
// atlas): ask first, then tell the server. On the map itself the crew on it votes instead (zone/AbandonVote.tsx). The place stays on the atlas, and setting out for it again makes a fresh
// map (server/atlas.ts abandonMap has the rules: not in a fight, not with a crewmate still out there).

import { api } from "./api";
import { ask } from "./ui/Ask";

/** What the player is asked before a map is let go. */
export const abandonQuestion = (place: string) =>
  `Abandon ${place}? The place stays on the atlas for the crew to set out for again, but on a fresh map: this one is let go with whatever is left on it, and a charter set into it is not given back.`;

/** What the player is asked before calling the crew on a map to vote on abandoning it. */
export const voteQuestion = (place: string) =>
  `Call a vote to abandon ${place}? If most of the crew on it agree, everyone goes back to the Harbor and the place is started afresh next time (a charter set into it is not given back).`;

/** Ask whether to abandon the map (`vote`: by a vote of the crew on it, not at once). */
export const confirmAbandon = (place: string, vote = false): Promise<boolean> =>
  ask(vote ? voteQuestion(place) : abandonQuestion(place), vote ? { yes: "Call the vote", no: "Not now" } : { yes: "Abandon it", no: "Keep it" });

/** Ask, then let the map go: false if the player thought better of it. Throws the server's words if it is refused. */
export async function abandonMap(code: string, place: string): Promise<boolean> {
  if (!(await confirmAbandon(place))) return false;
  await api.abandonMap(code);
  return true;
}
