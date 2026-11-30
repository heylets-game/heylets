// A vote the people on a map take together: someone calls it, everyone there answers yes or no, and a strict
// majority of those still there carries it. Pure rules; the room that holds the vote (apps/game zone-room.ts) says
// who is there and what carrying it does. `kind` names what is being voted on, so another sort of vote (a rematch,
// a kick) can use the same rules and the same messages.

/** How long a vote stays open if nobody settles it. */
export const VOTE_MS = 45_000;

export type VoteKind = "abandon";

export interface Vote {
  kind: VoteKind;
  /** Who called it: their yes is counted from the start. */
  by: string;
  /** When it closes if it is still open. */
  ends: number;
  yes: string[];
  no: string[];
}

export type VoteResult = "open" | "passed" | "failed";

/** A vote just called: the caller is for it. */
export function callVote(kind: VoteKind, by: string, now: number, ms = VOTE_MS): Vote {
  return { kind, by, ends: now + ms, yes: [by], no: [] };
}

/** One elector's answer, taking back any they gave before. */
export function castVote(vote: Vote, voter: string, yes: boolean): Vote {
  return { ...vote, yes: [...vote.yes.filter((id) => id !== voter), ...(yes ? [voter] : [])], no: [...vote.no.filter((id) => id !== voter), ...(yes ? [] : [voter])] };
}

/**
 * Where a vote stands among `electors`, the people there now (an answer from someone who has left is not counted).
 * Passed once more than half of them say yes; failed once half or more say no (a majority can no longer be made) or
 * the time is up; open until then. Nobody there cannot carry anything.
 */
export function voteResult(vote: Vote, electors: readonly string[], now: number): VoteResult {
  const here = new Set(electors);
  const yes = vote.yes.filter((id) => here.has(id)).length;
  const no = vote.no.filter((id) => here.has(id)).length;
  if (here.size === 0) return "failed";
  if (yes * 2 > here.size) return "passed";
  if (no * 2 >= here.size || now >= vote.ends) return "failed";
  return "open";
}
