// The shanties being sung that a hero could join, and what joining each would give.

import { COMMON_ACTIONS, CONDITION_INFO, joinable, commonCost, type Unit, type ShantyKind, type ZoneView as ZoneViewState, GUARDED_CUT_PCT } from "@heylets/world";
import { type SongCall } from "./TurnBar";
import { asState } from "./viewShared";

/** What joining each shanty gives: the one who joins, then everyone in it until the Bard's next turn. */
const JOIN_LIFT: Record<ShantyKind, [string, string]> = {
  lively_shanty: ["You: advantage on your next attack", "Everyone in it: +1 to hit"],
  dour_shanty: [`You: Guarded (${GUARDED_CUT_PCT}% less damage)`, "Everyone in it: +1 Defence"],
  windgod_shanty: ["You: Disengage (no blows drawn moving away)", "Everyone in it: +1 movement for each AP"],
  revitalizing_shanty: ["You: healed at once", "Everyone in it: +1 to the shanty's regeneration"],
};

/** What joining a shanty does, in a few lines, for the Join button's tooltip. */
function joinTip(bard: string, kind: ShantyKind, summoned = false): string {
  const who = bard.split(" ")[0];
  const lift = JOIN_LIFT[kind];
  // A creature called into the fight gets its own lift, and nothing for the rest.
  if (summoned) return [`Join ${who}'s ${CONDITION_INFO[kind].name}`, `${COMMON_ACTIONS.join.cost} AP · once per shanty`, lift[0].replace(/^You/, "It"), "Called into the fight: the shanty reaches no further, and nobody else gets more of it"].join("\n");
  return [`Join ${who}'s ${CONDITION_INFO[kind].name}`, `${COMMON_ACTIONS.join.cost} AP · once per shanty`, lift[0], `${lift[1]}, until ${who}'s next turn`, "The shanty reaches 1 hex further"].join("\n");
}

/** The shanties an ally is singing that the hero stands in and has not joined: each a call of its own over the turn bar. */
export function songsToJoin({ state, act, ap, canPay, join }: { state: ZoneViewState; act: Unit; ap: number; canPay(cost: number): boolean; join(bard: string): void }): SongCall[] {
  const joinCost = commonCost("join");
  return joinable(asState(state), act).map((s) => ({
    key: s.bard.id,
    bard: s.bard.name,
    song: CONDITION_INFO[s.song.kind].name,
    color: CONDITION_INFO[s.song.kind].color,
    cost: joinCost,
    ...(canPay(joinCost) ? {} : { blocked: `You have too few AP left for it (${ap}).` }),
    // Its first line names the shanty, which the card says already.
    tip: joinTip(s.bard.name, s.song.kind, !!act.summon).split("\n").slice(1),
    onJoin: () => join(s.bard.id),
  }));
}
